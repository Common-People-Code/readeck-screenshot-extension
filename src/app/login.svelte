<!-- 
SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>

SPDX-License-Identifier: GPL-3.0-only
-->
<script>
  "use strict"

  import {logIn} from "../lib/readeck-api"
  import {
    grantApiPermission,
    saveSettings,
    token,
    serverURL,
    loadProfile,
  } from "../lib/store"

  let username = ""
  let password = ""
  let server = ""
  let error = ""

  serverURL.subscribe((value) => {
    server = value
  })

  $: canLogin = server != "" && username != "" && password != ""

  /**
   * apiLogin calls Readeck API to log the user in. It retrieves
   * an API token that is kept in the extension's storage.
   */
  async function apiLogin() {
    let hasPermission = await grantApiPermission(server)
    if (!hasPermission) {
      return
    }

    try {
      let r = await logIn(server + "/", username, password)
      server = r.url.replace(/api\/auth$/, "")

      if (r.ok) {
        token.set(r.json.token)
        serverURL.set(server)
        await saveSettings()
        await loadProfile()
      } else if (r.status == 403) {
        error = "Invalid username and/or password"
      } else {
        error = "Unable to connect to server"
      }
    } catch (e) {
      console.error(e)
      error = "Could not connect to the server"
    }
  }
</script>

<div class="px-3">
  <h2 class="mb-2 text-lg font-semibold">Welcome to Readeck!</h2>
  <p class="mb-4">Please log-in to your Readeck server.</p>

  {#if error}
    <div class="p-2 bg-red-100 border border-red-800 text-red-800 rounded-md">
      <strong>Error:</strong>
      {error}
    </div>
  {/if}

  <form class="my-2" on:submit|preventDefault={apiLogin} disabled={!canLogin}>
    <div class="mb-2">
      <label for="username" class="font-semibold">Username</label>
      <input
        type="text"
        id="username"
        class="w-full form-input"
        bind:value={username} />
    </div>
    <div class="mb-2">
      <label for="password" class="font-semibold">Password</label>
      <input
        type="password"
        id="password"
        class="w-full form-input"
        bind:value={password} />
    </div>
    <div class="mb-6">
      <label for="server" class="font-semibold">Server URL</label>
      <input
        type="server"
        id="server"
        class="w-full form-input"
        bind:value={server} />
    </div>

    <div>
      <button type="submit" class="w-full btn" disabled={!canLogin}
        >Login</button>
    </div>
  </form>
</div>
