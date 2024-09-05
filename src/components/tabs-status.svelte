<script>
  // SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>
  //
  // SPDX-License-Identifier: GPL-3.0-only
  "use strict"

  import "boxicons/svg/solid/bxs-x-circle.svg"

  import Progress from "./progress.svelte"
  import {savePage, getBookmark} from "../lib/readeck-api"
  import {serverURL} from "../lib/store"
  import {States, navigateTo} from "../lib/tabs"

  export let store = undefined

  let bookmarkLink
  let error
  let closeTimeout
  let item
  $: item = $store

  $: {
    if ($store.state == States.Start) {
      save()
    }
  }

  function close() {
    $store.state = States.Initial
    bookmarkLink = undefined
    error = undefined
    if (closeTimeout) {
      clearTimeout(closeTimeout)
      closeTimeout = undefined
    }
  }

  async function save() {
    try {
      const {page, resources} = await loadPage()
      page.title = $store.title
      page.labels = $store.labels

      const id = await saveToReadeck({page, resources})
      await checkBookmark(id)

      $store.state = States.Done
      closeTimeout = setTimeout(close, 10000)
    } catch (e) {
      $store.state = States.Error
      error = e.message
      return
    }
  }

  async function loadPage() {
    $store.state = States.Loading

    try {
      $store.port.onMessage.addListener((m) => {
        if (m.type == "progress") {
          $store.progress = m.value
        }
      })

      // Load page
      const page = await $store.sendCommand("getPage")

      // Load resources
      let resources = []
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
                $store.progress =
                  50 + parseInt(50 * (counter / page.prefetch.length))
              }
            }),
          )
        ).filter((x) => x !== null)
      }

      $store.state = States.Ready
      return {page, resources}
    } catch (e) {
      console.error("readeck - loading page", e)
      throw new Error("Cannot load page")
    }
  }

  async function saveToReadeck({page, resources}) {
    $store.state = States.Saving
    const rsp = await savePage(page, resources)
    if (rsp.error) {
      throw new Error(rsp.error)
    }
    return rsp.headers["bookmark-id"]
  }

  async function checkBookmark(id) {
    let rsp = await getBookmark(id)
    if (rsp.error) {
      throw new Error(rsp.error)
    }

    if (rsp.json.loaded) {
      bookmarkLink = new URL(
        `bookmarks/${rsp.headers["bookmark-id"]}`,
        $serverURL,
      ).toString()
      return
    }

    await new Promise((resolve) => {
      setTimeout(async () => {
        await checkBookmark(id)
        resolve()
      }, 1000)
    })
  }
</script>

{#if item.state > States.Initial}
  <div
    class="mb-2 border rounded {item.state == States.Done
      ? 'bg-green-100'
      : ''} {item.state == States.Error ? 'bg-red-100' : ''}">
    <div class="p-2 flex gap-2 items-center">
      {#if item.state != States.Error}
        <p class="grow truncate">
          {#if item.state == States.Loading}
            Loading
          {:else if item.state == States.Saving}
            Saving
          {:else if item.state == States.Done}
            <strong>🎉 Saved!</strong>
          {/if}
          {item.url}
          {#if bookmarkLink}
            <br />
            <a
              href="{bookmarkLink}"
              on:click="{navigateTo}"
              class="text-primary hf:text-primary-dark text-base font-semibold"
              >Open in Readeck</a>
          {/if}
        </p>
      {:else}
        <p class="grow text-red-600 font-semibold">Error: {error}</p>
      {/if}

      {#if item.state >= States.Done}
        <button
          type="button"
          class="fill-gray-600 hf:fill-red-700"
          on:click="{close}">
          <span class="h-4 w-4">
            <icon-bxs-x-circle></icon-bxs-x-circle>
          </span>
        </button>
      {/if}
    </div>
    <Progress progress="{item.progress}"></Progress>
  </div>
{/if}
