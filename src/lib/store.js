// SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"
import browser from "webextension-polyfill"
import {writable, get, derived} from "svelte/store"

import {checkUser, deleteToken, revokeToken, getLabels} from "./readeck-api"

/** @type {import("svelte/store").Writable<string>} */
export const serverURL = writable("https://readeck.com/")

/** @type {import("svelte/store").Writable<boolean>} */
export const oauthToken = writable(false)

/** @type {import("svelte/store").Writable<string>} */
export const token = writable(null)

/** @type {import("svelte/store").Writable<string>} */
export const tokenID = writable(null)

/** @type {import("svelte/store").Writable<string>} */
export const username = writable(null)

/** @type {import("svelte/store").Writable<boolean>} */
export const online = writable(false)

/** @type {import("svelte/store").Writable<string>} */
export const connError = writable("")

/**
 * labelList is a readable store of labels that can be refreshed if needed.
 */
export const labelList = (() => {
  const {subscribe, set} = writable([])

  return {
    subscribe,
    refresh: async () => {
      set((await getLabels()).json.map((x) => x.name))
    },
  }
})()

export const connected = derived(
  [online, username],
  ([$online, $username]) => $online && !!$username,
)

online.subscribe(async (value) => {
  // Refresh the label list when we go online
  if (value) {
    connError.set("")
    await labelList.refresh()
  }
})

/**
 * loadSettings retrieves Readeck settings from the extension
 * storage and sets the store's values.
 *
 * @returns {Promise<void>}
 */
export async function loadSettings() {
  let r = await browser.storage.local.get("settings")
  if (typeof r.settings === "undefined") {
    return
  }

  token.set(r.settings.token)
  oauthToken.set(r.settings.oauthToken || false)

  if (r.settings.serverURL) {
    serverURL.set(r.settings.serverURL)
  }
}

/**
 * saveSettings saves the current extension's settings.
 *
 * @returns {Promise<void>}
 */
export async function saveSettings() {
  return await browser.storage.local.set({
    settings: {
      oauthToken: get(oauthToken),
      serverURL: get(serverURL),
      token: get(token),
    },
  })
}

/**
 * loadProfile loads the settings and check if the user can connect to Readeck
 */
export async function loadProfile() {
  online.set(false)
  username.set(null)
  tokenID.set(null)

  await loadSettings()

  if (!get(token)) {
    return
  }

  let rsp = await checkUser()
  if (!rsp.ok || rsp.status === 0) {
    connError.set(rsp.error)
    return
  }

  online.set(true)
  username.set(rsp.json.user.username)
  tokenID.set(rsp.json.provider.id)
}

/**
 * logout removes the user information from the extension storage.
 */
export async function logout() {
  await loadProfile()

  if (get(oauthToken)) {
    await revokeToken()
  } else if (get(tokenID)) {
    // Legacy logout
    await deleteToken()
  }

  tokenID.set(null)
  token.set(null)
  oauthToken.set(false)
  await saveSettings()
  username.set(null)
  online.set(false)
}

/**
 * grantApiPermission asks the browser for permission to access the current URL.
 * It's only usefull if a user denied it upon installation (which renders the whole
 * extension useless).
 *
 * @param {string} serverURL Server to connect to
 * @returns {Promise<boolean>} true if permission is granted
 */
export async function grantApiPermission(serverURL) {
  // The permission is {scheme}://{hostname}/*
  let url = new URL(serverURL)
  let hostPermission = `${url.protocol}//${url.hostname}/*`

  let granted = await browser.permissions.request({
    origins: [hostPermission],
  })

  if (!granted) {
    return false
  }

  return true
}
