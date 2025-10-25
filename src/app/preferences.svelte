<!-- 
SPDX-FileCopyrightText: © 2025 Olivier Meunier <olivier@neokraft.net>

SPDX-License-Identifier: GPL-3.0-only
-->
<script>
  "use strict"

  import {
    connected,
    connError,
    username,
    logout,
    token,
    tokenID,
    serverURL,
    saveSettings,
    loadProfile,
    clientInfo,
  } from "../lib/store"

  let _token = ""
  let _error = ""

  /**
   * credentialsUpdate updates the currently stored credentials.
   */
  async function credentialsUpdate() {
    if (!!_token.trim()) {
      token.set(_token)
    }
    await saveSettings()
    await loadProfile()
    _token = ""
  }
</script>

<div>
  <h2 class="text-base mb-2 font-semibold">
    Status:
    {#if $connected}
      <span class="text-green-700 font-bold">connected</span>
    {:else}
      <span class="text-red-700 font-bold">not connected</span>
    {/if}
  </h2>

  {#if $connected}
    <p class="mb-2">Your are connected to Readeck.</p>
    <table>
      <tr><td class="font-semibold">Username:</td> <td>{$username}</td></tr>
      {#if !$clientInfo}
        <tr><td class="font-semibold">Token ID:</td> <td>{$tokenID}</td></tr>
      {/if}
    </table>
  {:else}
    <p class="mb-2">
      You are not connected to Readeck with your current settings.
    </p>
    <p class="text-red-700">{$connError}</p>
  {/if}

  <h2 class="text-base mt-6 mb-2 font-semibold">Update parameters</h2>

  <form class="my-2" on:submit|preventDefault={credentialsUpdate}>
    {#if !!_error}
      <div class="bg-red-50 border border-red-700">
        {_error}
      </div>
    {/if}

    <div class="mb-4">
      <label for="server" class="font-semibold">Server URL</label>
      <input
        type="text"
        id="server"
        class="w-full form-input"
        bind:value={$serverURL} />
    </div>

    {#if !$clientInfo}
      <div class="mb-6">
        <label for="token" class="font-semibold">API Token</label>
        <input
          type="text"
          id="token"
          class="w-full form-input"
          bind:value={_token} />
        <p class="text-green-700">
          Leave this field empty to keep the current API token.
        </p>
      </div>
    {/if}

    <div>
      <button type="submit" class="w-full btn">Update</button>
    </div>
  </form>
  {#if $token}
    <h2 class="text-base mt-6 mb-2 font-semibold">Sign out</h2>
    <div class="my-4">
      <p class="mb-2">
        This will disconnect the extension and revoke its current permission to
        access Readeck.
      </p>
      <button
        class="w-full p-2 rounded border border-red-700 bg-red-100 text-red-700 font-semibold
        hf:bg-red-700 hf:text-white"
        on:click={logout}>Sign out</button>
    </div>
  {/if}
</div>
