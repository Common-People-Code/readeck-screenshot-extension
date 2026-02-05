// SPDX-FileCopyrightText: © 2025 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"

import browser from "webextension-polyfill"
import distInfo from "dist-info"

const alphabet =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"

/**
 * generateRandomString returns a random string.
 *
 * @param {number} l string length
 * @returns {string} random string
 */
export function generateRandomString(l) {
  let res = ""
  const buf = new Uint8Array(l)
  crypto.getRandomValues(buf)
  for (let i in buf) {
    res += alphabet[buf[i] % alphabet.length]
  }
  return res
}

/**
 * pkceVerifier returns an generated verifier and its challenge.
 *
 * @async
 * @returns {Promise<{verifier:string, challenge:string}>} PKCE verifier and challenge
 */
export async function pkceVerifier() {
  const verifier = generateRandomString(64)
  const b = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  )

  // base64 with url encoding and no padding
  const challenge = btoa(String.fromCharCode(...new Uint8Array(b)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "")

  return {verifier, challenge}
}

/**
 * newState returns a short random string for oauth state verification.
 *
 * @returns {string} Random string
 */
export function newState() {
  return `state.${generateRandomString(12)}`
}

/**
 * getRedirectURL returns the OAuth redirect URL.
 *
 * @returns {string} OAuth Redirect URL
 */
export function getRedirectURL() {
  return browser.runtime.getURL("oauth-callback.html")
}

/**
 * getClientInfo returns the extension OAuth client
 * information as it must be sent to the DCR endpoint.
 *
 * @async
 * @returns {Promise<{
 *   client_name: string,
 *   client_uri: string,
 *   redirect_uris: string[],
 *   software_id: string,
 *   software_version: string,
 * }>} Client information
 */
export async function getClientInfo() {
  let name = distInfo.name
  const platform = await browser.runtime.getPlatformInfo()
  if (!!platform && platform.os.toLowerCase() == "android") {
    name = `${name} for Android`
  }

  const manifest = browser.runtime.getManifest()

  const result = {
    client_name: `Readeck for ${name}`,
    client_uri: "https://readeck.org/en/extension",
    logo_uri: `data:image/png;base64,${distInfo.logo}`,
    redirect_uris: [getRedirectURL()],
    software_id: distInfo.id,
    software_version: manifest.version,
  }

  return result
}

/**
 * @typedef OauthCodeResponse
 * @type {object}
 * @property {string} error error code
 * @property {string} error_description error description
 * @property {string} code authorization code
 * @property {string} state authorization state
 */

/**
 * oauthPrompt opens the OAuth authorization page and returns
 * the result after redirection.
 *
 * Note: we could have used browser.identity instead but it's
 * not available on Firefox for Android, nor Safari,
 *
 * @param {*} url Authorization URL
 * @returns {Promise<OauthCodeResponse|null>} Oauth code or error
 */
export function oauthPrompt(url) {
  return new Promise(async (resolve, reject) => {
    const onMessage = async function (message, sender) {
      if (message.type == "oauth-redir") {
        browser.runtime.onMessage.removeListener(onMessage)
        resolve(message.params)
        await browser.tabs.remove(sender.tab.id)
      }
    }

    // Start the message listener and open the authorization page.
    // The redirected page (oauth-callback.html) will send a message
    // containing the query parameters we need for token creation.
    browser.runtime.onMessage.addListener(onMessage)
    await browser.tabs.create({
      active: true,
      url: url,
    })
  })
}
