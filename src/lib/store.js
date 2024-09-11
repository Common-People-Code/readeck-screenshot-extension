// SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"
import browser from "webextension-polyfill"
import {writable, get, derived} from "svelte/store"

import {checkUser, deleteToken} from "./readeck-api"

/** @type {import("svelte/store").Writable<string>} */
export const serverURL = writable("https://readeck.com/")

/** @type {import("svelte/store").Writable<string>} */
export const token = writable(null)

/** @type {import("svelte/store").Writable<string>} */
export const tokenID = writable(null)

/** @type {import("svelte/store").Writable<string>} */
export const username = writable(null)

/** @type {import("svelte/store").Writable<boolean>} */
export const online = writable(false)

export const connected = derived(
  [online, username],
  ([$online, $username]) => $online && !!$username,
)

/**
 * loadSettings retrieves Readeck settings from the extension
 * storage and sets the store's values.
 *
 * @returns {Promise<void>}
 */
async function loadSettings() {
  let r = await browser.storage.local.get("settings")
  if (typeof r.settings === "undefined") {
    return
  }

  if (r.settings.serverURL) {
    serverURL.set(r.settings.serverURL)
  }
  if (r.settings.token) {
    token.set(r.settings.token)
  }
}

/**
 * saveSettings saves the current extension's settings.
 *
 * @returns {Promise<void>}
 */
async function saveSettings() {
  return await browser.storage.local.set({
    settings: {
      serverURL: get(serverURL),
      token: get(token),
    },
  })
}

/**
 * loadProfile loads the settings and check if the user can connect to Readeck
 */
async function loadProfile() {
  online.set(false)
  username.set(null)
  tokenID.set(null)

  await loadSettings()

  if (!get(token)) {
    return
  }

  let rsp = await checkUser()
  if (!rsp.ok && rsp.status === 0) {
    return
  }

  online.set(true)
  if (!rsp.ok) {
    return
  }

  username.set(rsp.json.user.username)
  tokenID.set(rsp.json.provider.id)
}

/**
 * logout removes the user information from the extension storage.
 */
async function logout() {
  await loadProfile()
  if (get(tokenID)) {
    await deleteToken()
    tokenID.set(null)
  }
  token.set(null)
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
async function grantApiPermission(serverURL) {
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

export {loadSettings, saveSettings, loadProfile, logout, grantApiPermission}
