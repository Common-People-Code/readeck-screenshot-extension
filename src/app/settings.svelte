<!-- 
SPDX-FileCopyrightText: © 2025 Olivier Meunier <olivier@neokraft.net>

SPDX-License-Identifier: GPL-3.0-only
-->
<script>
  "use strict"

  import browser from "webextension-polyfill"
  import {onMount} from "svelte"
  import {writable} from "svelte/store"

  import {loadSettings, loadProfile, token} from "../lib/store"
  import Login from "./login.svelte"
  import Preferences from "./preferences.svelte"

  /** @type {import("svelte/store").Writable<boolean>} True is extension has required permissions */
  const hasPermissions = writable()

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
   * grantPermissions grants the host permissions to the extension
   */
  async function grantPermissions() {
    hasPermissions.set(
      await browser.permissions.request({
        origins: ["http://*/*", "https://*/*"],
      }),
    )
  }

  /**
   * close closes the current tab (the preferences page)
   */
  async function close() {
    const tab = await browser.tabs.query({currentWindow: true, active: true})
    await browser.tabs.remove(tab[0].id)
  }
</script>

<div class="max-w-md min-h-screen mx-auto py-4 text-app-fg text-sm">
  <div class="p-3 bg-gray-100 border-b flex gap-2 items-center rounded-t-lg">
    <img alt="Readeck" src="logo.svg" class="h-7 w-7" />
    <span class="text-2xl">Readeck</span>
    <button
      class="ml-auto font-semibold bg-gray-200 hf:bg-gray-300 px-2 py-1 rounded"
      on:click={close}>close</button>
  </div>
  <div class="bg-app-bg px-3 rounded-b-lg">
    <div class="grow overflow-y-auto pt-4 flex flex-col place-content-start">
      {#if !$hasPermissions}
        <div class="px-3">
          <p class="mb-4">
            Readeck needs your permission to access data remotely on any
            website, for the following purposes:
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
        <Login />
      {:else}
        <Preferences />
      {/if}
    </div>
  </div>
</div>
