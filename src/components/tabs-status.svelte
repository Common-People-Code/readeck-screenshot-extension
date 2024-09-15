<script>
  // SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>
  //
  // SPDX-License-Identifier: GPL-3.0-only
  "use strict"

  import Icon from "./icon.svelte"
  import Progress from "./progress.svelte"
  import {savePage, getBookmark} from "../lib/readeck-api"
  import {serverURL, labelList} from "../lib/store"
  import {States, navigateTo} from "../lib/tabs"

  /** @type {import("svelte/store").Writable<import("../lib/tabs").TabItem>} */
  export let store = undefined

  /** @type {string} Link to the created bookmark */
  let bookmarkLink

  /** @type {string} Error message when something goes wrong */
  let error

  /** @type {number} Timeout ID set after bookmark creation */
  let closeTimeout

  /** @type {string} Background class of status box */
  let bgClass

  /** @type {import("../lib/tabs").TabItem} */
  let item
  $: item = $store

  $: {
    if ($store.state == States.Start) {
      save()
    }
  }

  $: {
    switch ($store.state) {
      case States.Done:
        bgClass = "bg-green-100"
        break
      case States.Error:
        bgClass = "bg-red-100"
        break
      default:
        bgClass = ""
    }
  }

  /**
   * close closes the bookmark status box and reset all related information in the store.
   */
  function close() {
    $store.state = States.Initial
    bookmarkLink = undefined
    error = undefined
    if (closeTimeout) {
      clearTimeout(closeTimeout)
      closeTimeout = undefined
    }
  }

  /**
   * save loads the page and its resources then sends it to Readeck.
   */
  async function save() {
    try {
      const page = await loadPage()
      $store.state = States.Ready
      page.title = $store.title
      page.labels = $store.labels

      const id = await saveToReadeck(page)
      await checkBookmark(id)

      $store.state = States.Done
      closeTimeout = setTimeout(close, 10000)

      if (page.labels.length > 0) {
        await labelList.refresh()
      }
    } catch (e) {
      console.error(e)
      $store.state = States.Error
      error = e.message
      return
    } finally {
      $store.progress = 100
    }
  }

  /**
   * loadPage loads the page from the content script and returns a promise
   * with its properties.
   *
   * @async
   * @returns {Promise<import("../content-script/content-script").PageObj>} Promise of a page
   */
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
      page.isImage = $store.isImage
      return page
    } catch (e) {
      console.error("readeck - loading page", e)
      throw new Error("Cannot load page")
    }
  }

  /**
   * saveToReadeck saves the page to the connected Readeck instance.
   *
   * @param {import("../content-script/content-script").PageObj} page Page object
   * @returns {Promise<number>} Created Bookmark ID
   */
  async function saveToReadeck(page) {
    $store.state = States.Saving
    const rsp = await savePage(page)
    if (rsp.error) {
      throw new Error(rsp.error)
    }
    return rsp.headers["bookmark-id"]
  }

  /**
   * checkBookmark checks the loading status of a bookmark against Readeck API.
   * It performs the same request as long as the bookmark is not in a loaded state.
   *
   * @param {number} id Bookmark's ID
   * @returns {Promise<void>}
   */
  async function checkBookmark(id) {
    let rsp = await getBookmark(id)
    if (rsp.error) {
      throw new Error(rsp.error)
    }

    $store.progress += 2
    if (rsp.json.loaded) {
      bookmarkLink = new URL(
        `bookmarks/${rsp.headers["bookmark-id"]}`,
        $serverURL,
      ).toString()
      return
    }

    await new Promise((resolve, reject) => {
      setTimeout(async () => {
        try {
          await checkBookmark(id)
          resolve()
        } catch (e) {
          reject(e)
        }
      }, 1000)
    })
  }
</script>

{#if item.state > States.Initial}
  <div class="mb-2 border rounded {bgClass}">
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
          <Icon name="close-circle" class="text-lg"></Icon>
        </button>
      {/if}
    </div>
    <Progress progress="{Math.min(100, item.progress)}"></Progress>
  </div>
{/if}
