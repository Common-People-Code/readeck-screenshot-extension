// SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"
import browser from "webextension-polyfill"
import {get} from "svelte/store"
import {serverURL, token, tokenID} from "./store"

/**
 * logIn attempts to log-in with the provided credentials.
 * It returns a simplified response.
 *.
 @ @async
 * @param {string} url      Readeck server URL
 * @param {string} username Username
 * @param {string} password Password
 * @returns {Promise<import("../background").apiResult>}
 */
async function logIn(url, username, password) {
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
        application: "browser-extension",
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
 * @returns {Promise<import("../background").apiResult>}
 */
async function checkUser() {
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
 * deleteToken removes the current user token from Readeck
 *
 * @async
 * @returns {Promise<import("../background").apiResult>}
 */
async function deleteToken() {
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
 *
 * @param {*} page
 * @param {*} resources
 * @returns
 */
async function savePage(page, resources) {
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
    resources,
  })
}

async function getBookmark(id) {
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

export {checkUser, logIn, deleteToken, savePage, getBookmark}
