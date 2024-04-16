<script>
  // SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
  //
  // SPDX-License-Identifier: GPL-3.0-only

  "use strict"

  import {onMount} from "svelte"
  import {writable} from "svelte/store"
  import browser from "webextension-polyfill"

  import {loadSettings, logout, token, serverURL} from "../lib/store"
  import Login from "./login.svelte"
  import Save from "./save.svelte"

  const hasPermissions = writable()

  let server = ""
  serverURL.subscribe((value) => {
    server = value
  })

  onMount(async () => {
    hasPermissions.subscribe((value) => {
      if (value) {
        loadSettings()
      }
    })
    hasPermissions.set(
      await browser.permissions.contains({
        origins: ["http://*/*", "https://*/*"],
      }),
    )
  })

  async function grantPermissions() {
    hasPermissions.set(
      await browser.permissions.request({
        origins: ["http://*/*", "https://*/*"],
      }),
    )
  }

  function navigateTo(evt) {
    evt.preventDefault()
    browser.tabs.create({url: evt.target.href})
    window.close()
  }
</script>

<div class="h-full flex flex-col bg-gray-50">
  <div class="border-b p-4 flex items-center gap-2 bg-gray-100">
    <div class="flex-grow inline-flex gap-2">
      <img src="./logo.svg" alt="" width="24" height="24" />
      <h1 class="font-bold text-xl">Readeck</h1>
    </div>
    {#if $token}
      <span>
        <button
          class="font-semibold bg-gray-200 hf:bg-gray-300 px-2 py-1 rounded"
          on:click="{logout}">
          Logout
        </button>
      </span>
    {/if}
  </div>

  <div class="min-h-[200px] grow px-4 py-8 flex flex-col place-content-center">
    {#if !$hasPermissions}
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
        on:click="{grantPermissions}"
        class="w-full bg-primary hover:bg-primary-dark text-white font-semibold p-2 text-base rounded"
        >Grant Permissions</button>
    {:else if !$token}
      <!-- If there's not configured token, the user must log-in -->
      <Login />
    {:else}
      <Save />
    {/if}
  </div>

  {#if $token}
    <div class="border-t-gray-200 border-t p-4 text-center">
      <a
        href="{server}"
        on:click="{navigateTo}"
        class="text-primary font-semibold hf:text-primary-dark"
        >Go to your instance</a>
    </div>
  {/if}
</div>
