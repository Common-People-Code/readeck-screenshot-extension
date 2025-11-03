<!-- 
SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>

SPDX-License-Identifier: GPL-3.0-only
-->
<script>
  "use strict"

  import {tick} from "svelte"
  import {logIn, createClient, getInfo, getToken} from "../lib/readeck-api"
  import {
    getRedirectURL,
    newState,
    pkceVerifier,
    oauthPrompt,
  } from "../lib/oauth"
  import {
    grantApiPermission,
    saveSettings,
    token,
    serverURL,
    loadProfile,
    oauthToken,
  } from "../lib/store"

  let username = ""
  let password = ""
  let server = ""
  let error = ""
  let serverInfo = null

  serverURL.subscribe((value) => {
    server = value
  })

  $: canLogin = server != "" && username != "" && password != ""
  $: oauthAvailabe =
    serverInfo !== null && (serverInfo.features || []).includes("oauth")

  /**
   * connect checks for the /api/info route on the submited URL.
   * Any response will do (old readeck instances don't have this route)
   * and it helps knowing whether a server supports OAuth or not.
   *
   * When the server supports OAuth, we immediately start
   * the authorization process.
   */
  async function connect() {
    error = ""
    let url
    try {
      url = new URL(server)
    } catch (e) {}

    if (url === undefined && server != "") {
      try {
        url = new URL(`https://${server}`)
      } catch (e) {
        error = "Invalid server address"
        return
      }
    }

    if (!["http:", "https:"].includes(url.protocol)) {
      error = "Invalid server address"
      return
    }

    if (!url.pathname.endsWith("/")) {
      url.pathname += "/"
    }
    url.search = ""

    serverURL.set(null)
    serverURL.set(url.toString())
    await saveSettings()
    serverInfo = await getInfo(server)

    // If the server supports oauth, jump directly to
    // the authorization process.
    await tick()
    if (oauthAvailabe) {
      await authorize()
    }
  }

  /**
   * authorize performs the OAuth authorization process
   * and retrieves a new API token.
   */
  async function authorize() {
    error = ""

    // prepare client (create, fetch and/or update)
    let client
    try {
      let rsp = await createClient()
      if (!rsp.ok) {
        throw new Error(rsp.error)
      }
      client = rsp.json
    } catch (e) {
      error = e.message
      return
    }

    // prepare authorization URL
    const {verifier, challenge} = await pkceVerifier()
    const state = newState()
    const redirectURI = getRedirectURL()

    const authURL = new URL("authorize", server)
    authURL.searchParams.set("client_id", client.client_id)
    authURL.searchParams.set("code_challenge_method", "S256")
    authURL.searchParams.set("code_challenge", challenge)
    authURL.searchParams.set("redirect_uri", redirectURI)
    authURL.searchParams.set("scope", "bookmarks:read bookmarks:write")
    authURL.searchParams.set("state", state)

    // ask for authorization
    let oauthResponse = await oauthPrompt(authURL.toString())

    if (oauthResponse === null) {
      return
    }

    if (!!oauthResponse.error) {
      if (oauthResponse.error != "access_denied") {
        error = oauthResponse.error_description
      }
      return
    }

    if (oauthResponse.state != state) {
      error = "Invalid authorization state"
      return
    }

    const rsp = await getToken(oauthResponse.code, verifier)
    if (rsp.ok) {
      token.set(rsp.json.access_token)
      serverURL.set(server)
      oauthToken.set(true)
      await saveSettings()
      await loadProfile()
    } else {
      error = rsp.error
    }

    return
  }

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
        oauthToken.set(false)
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

<div class="px-3 pb-8">
  <h2 class="mb-2 text-lg font-semibold">Welcome to Readeck!</h2>
  <p class="mb-4">Please log-in to your Readeck server.</p>

  <form
    on:submit|preventDefault={async () => {
      if (serverInfo === null) {
        await connect()
      } else if ((serverInfo.features || []).includes("oauth")) {
        await authorize()
      } else {
        await apiLogin()
      }
    }}>
    {#if error}
      <div
        class="p-4 my-8 bg-red-100 border border-red-800 text-red-800 rounded"
        role="alert">
        <strong>Error:</strong>
        {error}
      </div>
    {/if}

    <div>
      <div class="mb-2">
        <label for="server" class="font-semibold">Server Address</label>
        <div class="w-full form-input flex">
          <input
            type="text"
            id="server"
            class="grow -mx-2 pl-2 bg-gray-light text-gray-dark disabled:bg-transparent disabled:text-gray-700"
            disabled={serverInfo !== null}
            bind:value={server} />
          <button
            type="button"
            class="-my-1 p-1 border rounded border-blue-700 bg-blue-50 text-blue-700 hf:bg-blue-700 hf:text-white"
            class:hidden={serverInfo === null}
            on:click={() => {
              serverInfo = null
            }}>Change</button>
        </div>
      </div>
    </div>

    {#if serverInfo !== null && !oauthAvailabe}
      <!-- Legacy authentication -->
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
    {/if}

    <div class="mt-6">
      <button
        type="submit"
        disabled={!(serverInfo === null || oauthAvailabe || canLogin)}
        class="w-full btn">Connect to Readeck</button>
    </div>
  </form>
</div>
