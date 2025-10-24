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
  return browser.runtime.getURL("callback")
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
    const {protocol, hostname, pathname} = new URL(url)

    // First, open the authorization URL in a new tab.
    const currentTab = (
      await browser.tabs.query({currentWindow: true, active: true})
    )[0]
    const tab = await browser.tabs.create({
      active: true,
      url: url,
    })

    /**
     * This resolves to null if the user closes the tab without
     * accepting or denying.
     *
     * @param {number} tabId Tab ID
     */
    const onTabClose = function (tabId) {
      browser.tabs.onRemoved.removeListener(onTabClose)
      resolve(null)
    }

    /**
     * Request listener.
     * It waits for the redirection response from the authorization POST,
     * retrieves the query parameters and resolves the main promise.
     *
     * @param {browser.WebRequest.OnHeadersReceivedDetailsType} details request details
     */
    const onRequest = function (details) {
      if (details.method != "POST" || details.statusCode != 302) {
        return
      }

      browser.webRequest.onHeadersReceived.removeListener(onRequest)

      // Fetch the redirection
      const redir = details.responseHeaders.find(
        (x) => x.name.toLowerCase() == "location",
      )
      if (!redir) {
        console.error("no redirection", details)
        resolve(null)
      }

      browser.tabs.onRemoved.removeListener(onTabClose)
      browser.tabs.remove(tab.id)
      browser.tabs.update(currentTab.id, {active: true})

      resolve(Object.fromEntries(new URL(redir.value).searchParams))
    }

    // Our main listeners
    browser.tabs.onRemoved.addListener(onTabClose)
    browser.webRequest.onHeadersReceived.addListener(
      onRequest,
      {
        urls: [`${protocol}//${hostname}${pathname}*`],
        tabId: tab.id,
      },
      ["responseHeaders"],
    )
  })
}
