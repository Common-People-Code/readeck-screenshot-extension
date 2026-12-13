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
  import {slide} from "svelte/transition"
  import {
    captureFullPage,
    addScreenshotToHTML,
    screenshotURLs,
  } from "../lib/screenshot"
  import {cleanForSite} from "../lib/cleaners"

  const States = Object.freeze({
    Initial: 0,
    Saving: 1,
    Done: 2,
    Error: 3,
  })

  const SavingStates = Object.freeze({
    Screenshot: -1,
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
  let withScreenshot = true
  let saveAsShown = false

  // Sites where Readeck's own site handling throws away the page you see.
  // On these, "Save the page as shown" starts checked.
  const asShownSites = ["reddit.com"]

  /**
   * isAsShownSite tells if the URL's host is one of asShownSites
   * or a subdomain of one.
   *
   * @param {string} url page URL
   * @returns {boolean} true on a listed site
   */
  function isAsShownSite(url) {
    try {
      const host = new URL(url).hostname
      return asShownSites.some((d) => host == d || host.endsWith(`.${d}`))
    } catch (e) {
      return false
    }
  }
  let screenshotError = ""

  /** @type {Promise<import("../content-script/content-script").PageObj>} */
  let page

  $: disabled =
    !$connected || (state !== States.Initial && state !== States.Done)
  $: bookmarkLink = new URL(`bookmarks/${bookmarkID}`, $serverURL).toString()

  $: favoriteIcon = isMarked ? "icon-[bxs--heart]" : "icon-[bx--heart]"
  $: favoriteLabel = isMarked ? "Remove from favorites" : "Add to favorites"
  $: archiveIcon = isArchived ? "icon-[bxs--archive]" : "icon-[bx--archive]"
  $: archiveLabel = isArchived ? "Remove from archive" : "Add to archive"
  $: readIcon = isRead ? "icon-[bxs--check-circle]" : "icon-[bx--check-circle]"
  $: readLabel = isRead ? "Mark as unread" : "Mark as read"

  $: {
    if (
      isRead !== undefined ||
      isArchived !== undefined ||
      isMarked !== undefined ||
      title !== undefined ||
      labels !== undefined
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

      // we call update instead of updateBookmark,
      // so we can test there if bookmarkID is set and not
      // react to its own change (triggering an update right
      // after saving).
      update(params)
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

      saveAsShown = isAsShownSite($currentTab.url)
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
   * update updates a bookmark.
   *
   * @param {object} params Attributes to update
   */
  function update(params) {
    if (bookmarkID) {
      updateBookmark(bookmarkID, params)
    }
  }

  /**
   * save saves the page in Readeck
   */
  async function save() {
    state = States.Saving
    try {
      const payload = await page

      // Current page HTML content does not matter in single image mode
      if (isImage) payload.content = ""

      // When Readeck's cleanup is skipped, use our own cleaner for the
      // site, if there is one (old.reddit.com for now).
      if (saveAsShown && !isImage && !isSelection && payload.content) {
        const cleaned = cleanForSite(payload.url, payload.content)
        if (cleaned) {
          payload.content = cleaned
        }
      }

      // Full-page screenshot, added at the end of the article.
      // A failed screenshot never blocks the save.
      screenshotError = ""
      if (withScreenshot && !isImage && !isSelection && payload.content) {
        savingState = SavingStates.Screenshot
        try {
          const shot = await captureFullPage($currentTab, (v) => {
            progress = Math.round(v * 50)
          })
          const urls = screenshotURLs(payload.url, shot.parts.length)
          const parts = shot.parts.map((part, i) => ({...part, url: urls[i]}))
          payload.content = addScreenshotToHTML(
            payload.content,
            parts,
            saveAsShown,
          )
          payload.screenshots = parts.map(({url, dataURL}) => ({url, dataURL}))
        } catch (e) {
          console.error(e)
          screenshotError = e.message || `${e}`
        }
        savingState = SavingStates.Content
      }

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
      // Skips Readeck's cleanup and site scripts, so it keeps the page
      // exactly as the browser rendered it.
      payload.keepAsShown = saveAsShown && !isImage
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

<div class="flex-grow px-3 flex flex-col items-center">
  {#if $currentTab.canSave}
    {#if state == States.Error}
      <div class="grow flex flex-col justify-center">
        <h1 class="text-2xl text-center text-red-700">
          Something went wrong :-(
        </h1>
        <p class="my-4">The extension could not save this page.</p>
        <p class="font-semibold">{error}</p>
      </div>
    {:else}
      {#if state == States.Done && bookmarkID}
        <div transition:slide={{axis: "y", duration: 150}}>
          <h1 class="text-2xl text-center">Bookmark saved! 🎉</h1>
          {#if screenshotError}
            <p class="mt-2 text-center text-sm text-red-700">
              Saved without a screenshot: {screenshotError}
            </p>
          {/if}

          <p class="my-4 text-center">
            <a
              href={bookmarkLink}
              on:click={navigateTo}
              class="text-primary font-semibold hf:text-primary-dark"
              >Open in Readeck</a>
          </p>
        </div>
      {/if}

      <div class="w-full">
        <label for="title" class="block font-semibold">Title</label>

        <input
          disabled={disabled}
          type="text"
          id="title"
          class="w-full form-input min-h-11"
          value={title}
          on:keyup={({target: {value}}) => {
            if (state == States.Initial) {
              title = value
            } else {
              debounce(() => {
                title = value
              })
            }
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
          <Labels
            disabled={disabled}
            bind:labels={labels}
            options={$labelList} />
        </div>
      </div>

      {#if state == States.Initial && !isArticle && !isSelection && !isImage}
        <div
          class="flex gap-1 p-1 items-start mb-4 bg-blue-50 rounded shadow text-blue-800">
          <span class="text-blue-700">
            <span class="icon-[bx--info-circle] text-2xl"></span>
          </span>
          <p class="grow text-sm leading-snug">
            This page doesn't seem to be an article. You may try to save a
            selection instead of the whole page if Readeck yields unexpected
            results.
          </p>
        </div>
      {/if}

      {#if state == States.Initial && !isImage && !isSelection}
        <label class="flex gap-2 items-center mb-3">
          <input type="checkbox" bind:checked={withScreenshot} />
          Add a full-page screenshot
        </label>
        <label class="flex gap-2 items-center mb-3">
          <input type="checkbox" bind:checked={saveAsShown} />
          Save the page as shown (skip Readeck's cleanup)
        </label>
      {/if}

      {#if state == States.Initial}
        <button disabled={disabled} class="w-full btn" on:click={save}>
          {#if isImage}
            Save this image
          {:else if isSelection}
            Save this selection
          {:else}
            Save this page
          {/if}
        </button>
      {:else if state == States.Saving}
        <h2 class="font-semibold text-base text-center mb-2">
          Saving Bookmark
        </h2>
        <Progress progress={Math.min(100, progress)}></Progress>
        <p class="mt-2 text-center">
          {#if savingState == SavingStates.Screenshot}
            Taking full-page screenshot. Don't scroll.
          {:else if savingState == SavingStates.Content}
            Processing content
          {:else if savingState == SavingStates.Saving}
            Saving page.
          {:else if savingState == SavingStates.Saved}
            Bookmark saved.<br />
            Waiting for Readeck's link.
          {/if}
        </p>
      {/if}

      {#if state == States.Initial && !isSelection && !isImage}
        <div class="my-4">
          <h2 class="font-semibold text-base">Save the entire page</h2>
          <p>
            Click on the button above to retrieve and save this page to Readeck.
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

      {#if state == States.Done}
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
    {/if}
  {:else}
    <div class="grow flex items-center">
      <p class="font-semibold text-red-700">You cannot save this page</p>
    </div>
  {/if}
</div>
