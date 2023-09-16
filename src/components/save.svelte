<script>
  // SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
  //
  // SPDX-License-Identifier: GPL-3.0-only

  "use strict"

  import {onMount} from "svelte"
  import browser from "webextension-polyfill"

  import {savePage, getBookmark} from "../lib/readeck-api"
  import {noConfirmSave, serverURL} from "../lib/store"
  import Labels from "./labels.svelte"
  import Progress from "./progress.svelte"

  const States = Object.freeze({
    Initial: 0,
    Loading: 1,
    Ready: 2,
    Saving: 3,
    Done: 4,
    Error: 5,
  })

  let state = States.Initial
  let error = ""
  let port
  let page
  let resources
  let progress = 0

  let title = ""
  let bookmarkLink = ""

  onMount(async () => {
    // Prepare messaging port and inject content-script
    port = await new Promise(async (resolve) => {
      browser.runtime.onConnect.addListener((p) => {
        // Set messaging port
        resolve(p)
      })

      // Load content script
      const tab = await browser.tabs.query({active: true, currentWindow: true})
      await browser.scripting.executeScript({
        files: ["/dist/content-script.js"],
        target: {tabId: tab[0].id},
      })
    })

    port.onMessage.addListener((m) => {
      if (m.type == "progress") {
        progress = m.value
      }
    })

    if ($noConfirmSave === true) {
      await loadPage()
    }
  })

  async function loadPage() {
    state = States.Loading
    try {
      page = await sendCommand("getPage")
      title = page.title

      if (!page) {
        error = "Something went wrong"
        state = States.Error
        return
      }

      // Fetch all page's resources
      if (page.prefetch.length > 0) {
        let counter = 0
        resources = (
          await Promise.all(
            page.prefetch.map(async (x) => {
              try {
                return await browser.runtime.sendMessage({
                  type: "fetch-resource",
                  url: x,
                })
              } catch (e) {
                return null
              } finally {
                counter++
                progress = 50 + parseInt(50 * (counter / page.prefetch.length))
              }
            }),
          )
        ).filter((x) => x !== null)
      } else {
        resources = []
      }

      // The page is ready to save (we can show the save button)
      state = States.Ready
    } catch (e) {
      console.error("readeck", e)
      error = "Cannot load page"
      state = States.Error
      return
    }
  }

  async function save() {
    state = States.Saving

    try {
      const rsp = await savePage(page, resources)
      if (rsp.error) {
        throw new Error(rsp.error)
      }
      checkState(rsp.headers["bookmark-id"])
    } catch (e) {
      state = States.Error
      error = e.message
    }
  }

  async function checkState(id) {
    let rsp = await getBookmark(id)
    if (rsp.error) {
      state = States.Error
      error = e.message
      return
    }

    if (rsp.json.loaded) {
      state = States.Done
      bookmarkLink = new URL(
        `bookmarks/${rsp.headers["bookmark-id"]}`,
        $serverURL,
      ).toString()
      return
    }

    setTimeout(async () => {
      await checkState(id)
    }, 1000)
  }

  function navigateTo(evt) {
    evt.preventDefault()
    browser.tabs.create({url: evt.target.href})
    window.close()
  }

  // sendCommand sends a message to the content-script and waits
  // for a result message. This provides direct interaction with the
  // content script.
  function sendCommand(name, options) {
    let message = {
      type: "command",
      id: Math.random().toString(36).substring(2, 9),
      name,
      options,
    }

    return new Promise(async (resolve, reject) => {
      async function onMessage(m) {
        if (m.type != "result" || m.id !== message.id) {
          return
        }
        port.onMessage.removeListener(onMessage)

        if (m.result.error) {
          reject(m.result.error)
          return
        }

        resolve(m.result)
      }

      port.onMessage.addListener(onMessage)
      port.postMessage(message)
    })
  }
</script>

<div>
  {#if state == States.Initial}
    <p class="mb-6 text-center font-semibold">Welcome to Readeck!</p>
    <p class="mb-4">
      This extension lets you save the current page to Readeck.
    </p>

    <div class="mb-4">
      <h2 class="font-semibold text-base">Save the whole page</h2>
      <p>
        Click on the button bellow to retrieve and save the whole page to
        Readeck.
      </p>
    </div>

    <div class="mb-8">
      <h2 class="font-semibold text-base">Save selections</h2>
      <p>
        Alternatively, you can select one or several parts of the page to
        restrict what you want Readeck to save for you.
      </p>
    </div>

    <button
      class="w-full bg-primary hover:bg-primary-dark text-white font-semibold text-base p-2 rounded"
      on:click="{loadPage}">Let's go!</button>
    <p class="mt-4">
      <label class="inline-flex gap-2 items-center cursor-pointer">
        <input
          type="checkbox"
          class="cursor-pointer"
          bind:checked="{$noConfirmSave}" />
        Got it! Do not show me this in the future.
      </label>
    </p>
  {:else if state == States.Loading}
    <p class="mb-6 text-center">Getting the page ready…</p>
    <Progress progress="{progress}" />
  {:else if state == States.Ready}
    <p class="mb-4">
      <label for="title" class="block font-semibold">Title</label>
      <input
        type="text"
        id="title"
        class="w-full p-2 border rounded hf:border-primary"
        bind:value="{title}" />
    </p>

    <div class="mt-2 mb-4">
      <label for="label" class="font-semibold">Labels</label>
      <Labels bind:labels="{page.labels}" />
    </div>

    <button
      class="w-full bg-primary hf:bg-primary-dark text-white font-semibold text-base p-2 rounded"
      on:click="{save}">Save this page</button>
  {:else if state == States.Saving}
    <p class="text-center">Saving the page...</p>
  {:else if state == States.Done}
    <div
      class="p-4 font-semibold text-green-800 border border-green-800 bg-green-100 rounded-md">
      Page saved successfully!
    </div>
    <p class="mt-4 text-center">
      <a
        href="{bookmarkLink}"
        on:click="{navigateTo}"
        class="text-primary hf:text-primary-dark text-base font-semibold"
        >Open in Readeck</a>
    </p>
  {:else if state == States.Error}
    <div class="p-4 text-red-800 border-2 border-red-800 bg-red-200 rounded-md">
      <p>{error}</p>
    </div>
  {/if}
</div>
