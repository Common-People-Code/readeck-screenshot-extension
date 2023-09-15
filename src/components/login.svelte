<script>
  // SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
  //
  // SPDX-License-Identifier: GPL-3.0-only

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

<div>
  <p class="mb-4">
    Welcome to Readeck!<br />
    Please log-in to your Readeck server.
  </p>

  {#if error}
    <div class="p-2 bg-red-100 border border-red-800 text-red-800 rounded-md">
      <strong>Error:</strong>
      {error}
    </div>
  {/if}

  <form class="my-2" on:submit|preventDefault="{apiLogin}">
    <div class="mb-2">
      <label for="username" class="font-semibold">Username</label>
      <input
        type="text"
        id="username"
        class="w-full p-1 border rounded"
        bind:value="{username}" />
    </div>
    <div class="mb-2">
      <label for="password" class="font-semibold">Password</label>
      <input
        type="password"
        id="password"
        class="w-full p-1 border rounded"
        bind:value="{password}" />
    </div>
    <div class="mb-6">
      <label for="server" class="font-semibold">Server URL</label>
      <input
        type="server"
        id="server"
        class="w-full p-1 border rounded"
        bind:value="{server}" />
    </div>

    <div>
      <button
        type="submit"
        class="w-full bg-primary hover:bg-primary-dark text-white font-semibold p-2 text-base rounded"
        >Login</button>
    </div>
  </form>
</div>
