<script>
  // SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
  //
  // SPDX-License-Identifier: GPL-3.0-only

  "use strict"

  import {onMount} from "svelte"
  import {loadProfile, logout, online, token, username} from "../lib/store"

  import Login from "./login.svelte"
  import Save from "./save.svelte"

  onMount(async () => {
    await loadProfile()
  })
</script>

<div class="h-full flex flex-col bg-gray-50">
  <div class="border-b p-4 flex items-center gap-2 bg-gray-100">
    <div class="flex-grow inline-flex gap-2">
      <img src="./logo.svg" alt="" width="24" height="24" />
      <h1 class="font-bold text-xl">Readeck</h1>
    </div>
    {#if $online}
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
    {#if !$token}
      <!-- If there's not configured token, the user must log-in -->
      <Login />
    {:else if $username}
      <!-- If we have a username, the user is connected -->
      <Save />
    {:else}
      <!-- token and no username, the user is not connected for some reason -->
      <p class="p-2 text-red-800 bg-red-100 border-2 border-red-800 rounded-md">
        {#if $online}
          Can't connect to Readeck with the current credentials.
        {:else}
          Can't connect to Readeck server.
        {/if}
      </p>
    {/if}
  </div>
</div>
