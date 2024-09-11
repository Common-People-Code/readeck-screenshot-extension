<script>
  // SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>
  //
  // SPDX-License-Identifier: GPL-3.0-only
  "use strict"

  import browser from "webextension-polyfill"
  import {onMount} from "svelte"
  import "boxicons/svg/solid/bxs-error.svg"

  import Labels from "./labels.svelte"
  import {connected} from "../lib/store"
  import {tabItems, States} from "../lib/tabs"
  import {allowedTypes} from "../consts"

  let pageTitle = ""

  /** @type {number} */
  export let id

  /** @type {string} */
  export let title

  /** @type {Array<string>} */
  export let labels

  let disabled = false

  /** @type {import("svelte/store").Writable<import("../lib/tabs").TabItem>} */
  let item

  $: {
    if (!!id) {
      item = tabItems.byId(id)
    } else {
      item = undefined
    }
  }

  // Update page title from content script
  $: {
    if (!$item.title) {
      if (!!$item.port) {
        $item.sendCommand("getInfo").then((r) => {
          item.update((v) => v.setInfo(r))
        })
      }
    }
  }

  // Only allowed types can be saved
  $: $item.canSave = allowedTypes.includes($item.contentType)

  // Update page isArticle from content script
  $: {
    if ($item.isArticle === undefined) {
      if (!!$item.port) {
        $item.sendCommand("isArticle").then((r) => {
          $item.isArticle = r
        })
      }
    }
  }

  // Set title when tabTitle changes (this can still be changed before saving)
  $: pageTitle = $item.title
  $: title = pageTitle

  // Disable the form during saving or when the user is not connected
  $: disabled = !$connected || $item.state > 0

  onMount(() => {
    // Handle the save message
    browser.runtime.onMessage.addListener((message) => {
      if (message.type == "save-tab" && message.tabId == id) {
        save()
      }
    })
  })

  /**
   * save prepares the store item to be saved.
   * It does so by changing its state, which triggers the TabStatus component to
   * perform the necessary tasks.
   */
  async function save() {
    if (!$item || !$item.canSave || !$connected) {
      return
    }
    // We only need to set the state to "Start" so the TabStatus component
    // picks it up and launch the saving process.
    $item.title = title
    $item.labels = labels
    $item.state = States.Start
  }
</script>

{#if $item.canSave}
  <label for="title" class="block font-semibold">Title</label>
  <input
    disabled="{disabled}"
    type="text"
    id="title"
    class="w-full form-input"
    bind:value="{title}" />

  <div class="mt-2 mb-4">
    <label for="label" class="font-semibold">Labels</label>
    <Labels disabled="{disabled}" bind:labels="{labels}" />
  </div>

  {#if !$item.isArticle}
    <div
      class="flex gap-1 p-1 items-start my-6 bg-yellow-50 rounded border border-yellow-300 text-red-800">
      <span class="fill-yellow-700"><icon-bxs-error></icon-bxs-error></span>
      <p class="grow">
        This page doesn't seem to be an article. You may try to save a selection
        instead of the whole page if Readeck yields unexpected results.
      </p>
    </div>
  {/if}

  <button disabled="{disabled}" class="w-full btn" on:click="{save}"
    >Save this page</button>

  <div class="my-4">
    <h2 class="font-semibold text-base">Save the entire page</h2>
    <p>Click on the button above to retrieve and save this page to Readeck.</p>
  </div>

  <div class="mb-8">
    <h2 class="font-semibold text-base">Save selections</h2>
    <p>
      Alternatively, you can select one or several parts of the page to restrict
      what you want Readeck to save for you.
    </p>
  </div>
{:else if $item.loaded}
  <div
    class="p-4 bg-red-100 rounded border border-red-700 text-red-800 font-semibold">
    You cannot save this page
  </div>
{/if}
