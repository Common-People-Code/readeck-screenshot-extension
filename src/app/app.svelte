<!-- 
SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>

SPDX-License-Identifier: GPL-3.0-only
-->
<script>
  "use strict"

  import browser from "webextension-polyfill"
  import {onMount} from "svelte"
  import {writable} from "svelte/store"

  import {
    loadSettings,
    loadProfile,
    serverURL,
    token,
    username,
    connected,
  } from "../lib/store"
  import {navigateTo} from "../lib/tab"
  import Save from "./save.svelte"

  /** @type {import("svelte/store").Writable<boolean>} True is extension has required permissions */
  const hasPermissions = writable()

  $: server = $serverURL
  $: domain = ((x) => {
    return new URL(x).host
  })($serverURL)

  // On anything else than android, set the popup size
  browser.runtime.getPlatformInfo().then((info) => {
    if (info.os != "android") {
      document.body.style.width = "375px"
      document.body.style.minHeight = "520px"
    }
  })

  onMount(async () => {
    hasPermissions.subscribe((value) => {
      if (value) {
        loadSettings()
        loadProfile()
      }
    })
    hasPermissions.set(
      await browser.permissions.contains({
        origins: ["http://*/*", "https://*/*"],
      }),
    )
  })

  /**
   * grantPermissions grants the host permissions to the extension.
   */
  async function grantPermissions() {
    hasPermissions.set(
      await browser.permissions.request({
        origins: ["http://*/*", "https://*/*"],
      }),
    )
  }

  /**
   * openPreferences opens the options page.
   */
  function openSettings() {
    browser.runtime.openOptionsPage()
    window.close()
  }
</script>

<div class="h-screen flex flex-col bg-app-bg text-app-fg text-sm">
  <div class="p-3 bg-gray-100 border-b flex gap-2 items-center text-2xl">
    <img alt="Readeck" src="../logo.svg" class="h-7 w-7" />
    Readeck
  </div>

  <div class="grow overflow-y-auto pt-4 flex flex-col place-content-start">
    {#if !$hasPermissions}
      <div class="px-3">
        <p class="mb-4">
          Readeck needs your permission to access data remotely on any website,
          for the following purposes:
        </p>

        <ul class="mb-4 list-disc list-inside">
          <li>Connect to Readeck</li>
          <li>Retrieve the current page information</li>
          <li>Fetch images</li>
        </ul>

        <p class="mb-4">This is only used to create a new bookmark.</p>

        <button
          on:click={grantPermissions}
          class="w-full bg-primary hover:bg-primary-dark text-white font-semibold p-2 text-base rounded"
          >Grant Permissions</button>
      </div>
    {:else if !$token}
      <!-- If there's no configured token, the user must log-in -->
      <div class="px-3 pt-16 pb-8">
        <h2 class="mb-4 text-center text-lg font-semibold">
          Welcome to Readeck!
        </h2>
        <p class="mb-12 text-center">
          To get started, please connect to Readeck.
        </p>
        <div>
          <button type="button" class="w-full btn" on:click={openSettings}
            >Connect to Readeck</button>
        </div>
      </div>
    {:else}
      <Save />
    {/if}
  </div>

  {#if $token}
    <div
      class="border-t-gray-200 bg-gray-100 border-t px-3 py-4 flex gap-2 items-center connected-on">
      {#if $connected}
        <span class="grow">
          Connected as <strong>{$username}</strong> on
          <a
            href={server}
            on:click={navigateTo}
            class="text-primary font-semibold hf:text-primary-dark break-anywhere"
            >{domain}</a>
        </span>
      {:else}
        <span class="grow">
          You are not connected to <a
            href={server}
            on:click={navigateTo}
            class="text-primary font-semibold hf:text-primary-dark break-anywhere"
            >{domain}</a>
        </span>
      {/if}
      <span>
        <button
          class="font-semibold bg-gray-200 hf:bg-gray-300 px-2 py-1 rounded"
          on:click={openSettings}>
          Settings
        </button>
      </span>
    </div>
  {/if}
</div>
