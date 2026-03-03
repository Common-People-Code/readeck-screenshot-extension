<!-- 
SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>

SPDX-License-Identifier: GPL-3.0-only
-->
<script>
  "use strict"

  import browser from "webextension-polyfill"

  import {savePage, getBookmark, updateBookmark} from "../lib/readeck-api"
  import {currentTab} from "../lib/tab"
  import {connected, labelList, serverURL} from "../lib/store"
  import Labels from "./labels.svelte"
  import Progress from "./progress.svelte"
  import {imageTypes} from "../consts"
  import {navigateTo} from "../lib/tab"

  const States = Object.freeze({
    Initial: 0,
    Saving: 1,
    Done: 2,
    Error: 3,
  })

  const SavingStates = Object.freeze({
    Content: 0,
    Saving: 1,
    Saved: 2,
  })

  let state = States.Initial
  let title = ""
  let contentType = ""
  let isArticle = false
  let isImage = false
  let isSelection = false
  let keywords = []
  let labels = []
  let progress = 0
  let savingState = SavingStates.Content
  let bookmarkID = ""
  let isArchived = undefined
  let isMarked = undefined
  let isRead = undefined
  let error = ""
  let timer

  /** @type {Promise<import("../content-script/content-script").PageObj>} */
  let page

  $: disabled = !$connected || state != States.Initial
  $: bookmarkLink = new URL(`bookmarks/${bookmarkID}`, $serverURL).toString()

  $: favoriteIcon = isMarked ? "icon-[bxs--heart]" : "icon-[bx--heart]"
  $: favoriteLabel = isMarked ? "Remove from favorites" : "Add to favorites"
  $: archiveIcon = isArchived ? "icon-[bxs--archive]" : "icon-[bx--archive]"
  $: archiveLabel = isArchived ? "Remove from archive" : "Add to archive"
  $: readIcon = isRead ? "icon-[bxs--check-circle]" : "icon-[bx--check-circle]"
  $: readLabel = isRead ? "Mark as unread" : "Mark a read"

  $: {
    if (
      bookmarkID &&
      (isRead !== undefined ||
        isArchived !== undefined ||
        isMarked !== undefined ||
        title !== undefined ||
        labels !== undefined)
    ) {
      const params = {
        title,
        labels,
      }

      if (isRead !== undefined) {
        params["read_progress"] = isRead ? 100 : 0
      }
      if (isArchived !== undefined) {
        params["is_archived"] = isArchived
      }
      if (isMarked !== undefined) {
        params["is_marked"] = isMarked
      }

      updateBookmark(bookmarkID, params)
    }
  }

  $: {
    if (state != States.Saving) {
      progress = 0
    }

    if (state == States.Initial) {
      title = ""
      contentType = ""
      isArticle = false
      isImage = false
      isSelection = false
      isArchived = undefined
      isMarked = undefined
      labels = []
    }
  }

  /**
   * debounce calls the given function after some time.
   *
   * @param {() => void} fn Called function
   */
  function debounce(fn) {
    clearTimeout(timer)
    timer = setTimeout(fn, 750)
  }

  /**
   * getTitle returns a title, either the submited text or the URL's filename
   * without its extension.
   *
   * @param {string} text Original title
   * @param {string} url Resource URL
   * @returns {string} Title
   */
  function getTitle(text, url) {
    text = text.trim()
    if (text != "") {
      return text
    }
    text = new URL(url).pathname.split("/").slice(-1)[0]
    text = text.replace(/\.(.*)$/, "").replace(/[_-]+/g, " ")
    return decodeURIComponent(text)
  }

  // Watch current tab changes. (if switching tab while the popup is open)
  // This resets the state and start loading the page and images in the background.
  // That way, we just need to wait on the [page] promise beforing save the page in
  // Readeck.
  currentTab.subscribe(async () => {
    if ($currentTab.id && $currentTab.port) {
      state = States.Initial
      savingState = SavingStates.Content

      isArticle = await $currentTab.sendCommand("isArticle")
      isSelection = await $currentTab.sendCommand("isSelection")
      const info = await $currentTab.sendCommand("getInfo")

      contentType = info.contentType
      title = info.title
      keywords = info.keywords
      labels = []
      isImage = imageTypes.includes(contentType)

      // Don't use the browser's generated title for images
      if (isImage) {
        title = ""
      }

      // No title (image or text/plain), make one from the URL path
      title = getTitle(title, $currentTab.url)

      // Get the content in the background
      $currentTab.port.onMessage.addListener((m) => {
        if (m.type == "progress") {
          progress = m.value
        }
      })
      page = $currentTab.sendCommand("getPage")

      // Open a port that can be used by the background script
      // to trigger the save action directly.
      const port = await browser.runtime.connect({
        name: "readeck-popup",
      })
      port.onMessage.addListener(async (msg) => {
        switch (msg.id) {
          case "set-image":
            // Set the page to a new promise with the image's URL and title.
            title = getTitle("", msg.url)
            page = new Promise((resolve) => {
              resolve({
                url: msg.url,
                prefetch: [],
                title: title,
                metadata: {},
                headers: {},
                content: "",
                labels: [],
                fromSelection: false,
              })
            })
            isImage = true
            break
          case "save-page":
            await port.disconnect()
            save()
            break
        }
      })
    }
  })

  /**
   * save saves the page in Readeck
   */
  async function save() {
    state = States.Saving
    try {
      const payload = await page

      // Current page HTML content does not matter in single image mode
      if (isImage) payload.content = ""

      // Retrieve page's headers
      const pageRsp = await fetch(payload.url)
      for (let [k, v] of pageRsp.headers) {
        if (k.toLowerCase() in payload.headers) {
          continue
        }
        payload.headers[k.toLowerCase()] = v
      }
      progress = 75

      payload.title = title
      payload.labels = labels
      savingState = SavingStates.Saving
      const rsp = await savePage(payload)
      if (rsp.error) {
        throw new Error(rsp.error)
      }
      savingState = SavingStates.Saved
      const id = rsp.headers["bookmark-id"]
      await checkBookmark(id)
      state = States.Done
    } catch (e) {
      state = States.Error
      error = e.message
      console.error(e)
    } finally {
      progress = 100
    }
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
    progress += 5
    if (rsp.json.loaded) {
      bookmarkID = rsp.headers["bookmark-id"]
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

<div class="flex-grow px-3 flex flex-col justify-center items-center">
  {#if $currentTab.canSave}
    {#if state == States.Initial}
      <div class="w-full">
        <label for="title" class="block font-semibold">Title</label>
        <input
          disabled={disabled}
          type="text"
          id="title"
          class="w-full form-input min-h-11"
          bind:value={title} />

        <div class="mt-2 mb-4">
          <span class="flex gap-2">
            <label for="label" class="grow font-semibold">Labels</label>
            {#if keywords.length > 0}
              <button
                type="button"
                class="font-semibold text-primary hf:text-primary-dark"
                on:click={() => {
                  labels = [...new Set(labels.concat(keywords))]
                }}>
                <span class="icon-[mdi--tags]"></span>
                Use page keywords</button>
            {/if}
            {#if labels.length > 0}
              <button
                type="button"
                class="font-semibold text-red-900 hf:text-red-800"
                on:click={() => {
                  labels = []
                }}>
                <span class="icon-[bx--x-circle]"></span>
                Clear all</button>
            {/if}
          </span>
          <Labels
            disabled={disabled}
            bind:labels={labels}
            options={$labelList} />
        </div>

        {#if !isArticle && !isSelection && !isImage}
          <div
            class="flex gap-1 p-1 items-start my-6 bg-blue-50 rounded shadow text-blue-800">
            <span class="text-blue-700">
              <span class="icon-[bx--info-circle] text-2xl"></span>
            </span>
            <p class="grow">
              This page doesn't seem to be an article. You may try to save a
              selection instead of the whole page if Readeck yields unexpected
              results.
            </p>
          </div>
        {/if}

        <button disabled={disabled} class="w-full btn" on:click={save}>
          {#if isImage}
            Save this image
          {:else if isSelection}
            Save this selection
          {:else}
            Save this page
          {/if}
        </button>

        {#if !isSelection && !isImage}
          <div class="my-4">
            <h2 class="font-semibold text-base">Save the entire page</h2>
            <p>
              Click on the button above to retrieve and save this page to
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
        {/if}
      </div>
    {:else if state == States.Saving}
      <h1 class="mb-4 text-2xl text-center">Saving Bookmark</h1>
      <Progress progress={Math.min(100, progress)}></Progress>
      <p class="mt-4 text-lg text-center">
        {#if savingState == SavingStates.Content}
          Processing content
        {:else if savingState == SavingStates.Saving}
          Saving page.
        {:else if savingState == SavingStates.Saved}
          Bookmark saved.<br />
          Waiting for Readeck's link.
        {/if}
      </p>
    {:else if state == States.Done}
      <h1 class="text-2xl text-center">Bookmark saved! 🎉</h1>
      {#if bookmarkID}
        <p class="my-4 text-center">
          <a
            href={bookmarkLink}
            on:click={navigateTo}
            class="text-primary font-semibold hf:text-primary-dark"
            >Open in Readeck</a>
        </p>

        <div class="w-full">
          <label for="title" class="block font-semibold">Title</label>
          <input
            type="text"
            id="title"
            class="w-full form-input min-h-11"
            value={title}
            on:keyup={({target: {value}}) => {
              debounce(() => {
                title = value
              })
            }} />

          <div class="mt-2 mb-4">
            <span class="flex gap-2">
              <label for="label" class="grow font-semibold">Labels</label>
              {#if keywords.length > 0}
                <button
                  type="button"
                  class="font-semibold text-primary hf:text-primary-dark"
                  on:click={() => {
                    labels = [...new Set(labels.concat(keywords))]
                  }}>
                  <span class="icon-[mdi--tags]"></span>
                  Use page keywords</button>
              {/if}
              {#if labels.length > 0}
                <button
                  type="button"
                  class="font-semibold text-red-900 hf:text-red-800"
                  on:click={() => {
                    labels = []
                  }}>
                  <span class="icon-[bx--x-circle]"></span>
                  Clear all</button>
              {/if}
            </span>
            <Labels bind:labels={labels} options={$labelList} />
          </div>
        </div>

        <ul class="my-2 w-full flex flex-col gap-2">
          <li>
            <button
              on:click={() => (isRead = !isRead)}
              class="p-2 w-full border border-primary rounded text-primary hf:bg-primary hf:text-white">
              <span class={readIcon}></span>
              {readLabel}</button>
          </li>
          <li>
            <button
              on:click={() => (isMarked = !isMarked)}
              class="p-2 w-full border border-primary rounded text-primary hf:bg-primary hf:text-white">
              <span class={favoriteIcon}></span>
              {favoriteLabel}</button>
          </li>
          <li>
            <button
              on:click={() => (isArchived = !isArchived)}
              class="p-2 w-full border border-primary rounded text-primary hf:bg-primary hf:text-white">
              <span class={archiveIcon}></span>
              {archiveLabel}</button>
          </li>
        </ul>
      {/if}
    {:else if state == States.Error}
      <h1 class="text-2xl text-center text-red-700">
        Something went wrong :-(
      </h1>
      <p class="my-4">The extension could not save this page.</p>
      <p class="font-semibold">{error}</p>
    {/if}
  {:else}
    <p class="font-semibold text-red-700">You cannot save this page</p>
  {/if}
</div>
