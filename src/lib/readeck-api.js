// SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"
import browser from "webextension-polyfill"
import {get} from "svelte/store"
import {getClientInfo} from "./oauth"
import {clientInfo, serverURL, token, tokenID} from "./store"

/**
 * getInfo returns the Readeck server information.
 *
 * @param {*} url Readeck instance URL
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function getInfo(url) {
  const rsp = await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: url,
    path: "api/info",
    params: {
      method: "get",
    },
  })

  const res = {version: null, features: []}
  if (!rsp.ok) {
    return res
  }
  return {
    ...res,
    version: rsp.json?.version?.canonical,
    features: rsp.json?.features || [],
  }
}

/**
 * logIn attempts to log-in with the provided credentials.
 * It returns a simplified response.
 *.
 * @async
 * @param {string} url      Readeck server URL
 * @param {string} username Username
 * @param {string} password Password
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function logIn(url, username, password) {
  const info = await getClientInfo()

  return await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: url,
    path: "api/auth",
    params: {
      method: "post",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        username: username,
        password: password,
        application: info.client_name,
        roles: ["scoped_bookmarks_r", "scoped_bookmarks_w"],
      }),
    },
  })
}

/**
 * checkUser tries to connect with the store's token and returns
 * a simplified response.
 *
 * @async
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function checkUser() {
  return await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: get(serverURL),
    path: "api/profile",
    params: {
      method: "get",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${get(token)}`,
      },
    },
  })
}

/**
 * getToken retrieves an API token given an authorization code and
 * a PKCE verifier.
 *
 * @async
 * @param {string} code Authorization code
 * @param {string} verifier PKCE verifier
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function getToken(code, verifier) {
  return await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: get(serverURL),
    path: "api/oauth/token",
    params: {
      method: "post",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        code: code,
        code_verifier: verifier,
        grant_type: "authorization_code",
      }),
    },
  })
}

/**
 * createClient creates a new OAuth client.
 *
 * @async
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function createClient() {
  const info = await getClientInfo()

  return await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: get(serverURL),
    path: "api/oauth/client",
    params: {
      method: "post",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(info),
    },
  })
}

/**
 * getClient retrieves the registered OAuth client information.
 *
 * @async
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function getClient() {
  const info = get(clientInfo)
  if (!info || !info.client_id) {
    return
  }

  return await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: get(serverURL),
    path: `api/oauth/client/${info.client_id}`,
    params: {
      method: "get",
      headers: {
        Authorization: `Bearer ${info.registration_access_token}`,
      },
    },
  })
}

/**
 * updateClient updates a registered OAuth client.
 *
 * @async
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function updateClient() {
  const info = get(clientInfo)
  if (!info || !info.client_id) {
    return
  }
  const newInfo = await getClientInfo()

  return await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: get(serverURL),
    path: `api/oauth/client/${info.client_id}`,
    params: {
      method: "put",
      headers: {
        Authorization: `Bearer ${info.registration_access_token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        ...info,
        ...newInfo,
      }),
    },
  })
}

/**
 * deleteClient removes a registered OAuth client.
 *
 * @async
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function deleteClient() {
  const info = get(clientInfo)
  if (!info || !info.client_id) {
    return
  }

  return await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: get(serverURL),
    path: `api/oauth/client/${info.client_id}`,
    params: {
      method: "delete",
      headers: {
        Authorization: `Bearer ${info.registration_access_token}`,
      },
    },
  })
}

/**
 * deleteToken removes the current user token from Readeck.
 *
 * @async
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function deleteToken() {
  if (!get(tokenID)) {
    return
  }
  return await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: get(serverURL),
    path: `api/profile/tokens/${get(tokenID)}`,
    params: {
      method: "delete",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${get(token)}`,
      },
    },
  })
}

/**
 * revokeToken revokes an OAuth token from Readeck.
 *
 * @async
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function revokeToken() {
  if (!get(token) || !get(clientInfo)) {
    return
  }
  const info = get(clientInfo)

  return await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: get(serverURL),
    path: "api/oauth/revoke",
    params: {
      method: "post",
      headers: {
        Authorization: `Bearer ${info.registration_access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        token: get(token),
      }),
    },
  })
}

/**
 * savePage sends the page to Readeck.
 *
 * @async
 * @param {import("../content-script/content-script").PageObj} page Page object
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function savePage(page) {
  return await browser.runtime.sendMessage({
    type: "save-page",
    serverURL: get(serverURL),
    path: "api/bookmarks",
    params: {
      method: "post",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${get(token)}`,
      },
    },
    page,
  })
}

/**
 * getBookmark retrieves a bookmark by its ID.
 *
 * @param {string} id Bookmark ID
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function getBookmark(id) {
  return await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: get(serverURL),
    path: `api/bookmarks/${id}`,
    params: {
      method: "get",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${get(token)}`,
      },
    },
  })
}

/**
 * updateBookmark performs an update of a given bookmark.
 *
 * @param {string} id Bookmark ID
 * @param {object} params Patch parameters
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function updateBookmark(id, params) {
  return await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: get(serverURL),
    path: `api/bookmarks/${id}`,
    params: {
      method: "PATCH",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${get(token)}`,
      },
      body: JSON.stringify(params),
    },
  })
}

/**
 * getLabels returns all the existing labels.
 *
 * @returns {Promise<import("../background").ApiResult>} A promise of the API call result
 */
export async function getLabels() {
  return await browser.runtime.sendMessage({
    type: "readeck-api",
    serverURL: get(serverURL),
    path: "api/bookmarks/labels",
    params: {
      method: "get",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${get(token)}`,
      },
    },
  })
}
