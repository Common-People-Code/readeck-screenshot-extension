// SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"
import browser from "webextension-polyfill"

/**
 * @typedef apiResult
 * @type {Object}
 * @property {boolean} ok true if the response was successfull
 * @property {string} error error message
 * @property {int} status response status code
 * @property {string} url response URL
 * @property {Object} headers response headers
 * @property {any} json response payload
 */

/**
 * readeckApiCall performs a call to the Readeck API and returns
 * a simplified response.
 *
 * @async
 * @param {string} url URL
 * @param {Object} params fetch parameters
 * @returns {Promise<apiResult>} simplified response
 */
async function readeckApiCall(url, params) {
  let args = {
    redirect: "follow",
    ...params,
    mode: "cors",
    cache: "no-cache",
    credentials: "omit",
  }

  try {
    let response = await fetch(url, args)

    let error = null
    if (response.status == 401 || response.status == 403) {
      error = "Unauthorized access to Readeck"
    } else if (response.status == 422) {
      error = "Transfered data is not valid"
    } else if (!response.ok) {
      error = `Invalid status code ${response.status}`
    }

    return {
      ok: response.ok,
      error,
      status: response.status,
      url: response.url,
      headers: Object.fromEntries(response.headers.entries()),
      json: await response.json(),
    }
  } catch (e) {
    return {
      ok: false,
      error: "Network error",
      status: 0,
      headers: {},
      json: null,
    }
  }
}

/**
 * savePage sends the page and all its media to Readeck.
 *
 * @async
 * @param {string} url URL
 * @param {Object} params fetch parameters
 * @param {Object} page page information
 * @param {array} resources resource list
 * @returns {Promise<apiResult>} simplified response
 */
async function savePage(url, params, page, resources) {
  const form = new FormData()
  form.append("url", page.url)
  form.append("title", page.title)

  if (page.fromSelection === true) {
    form.append("feature_find_main", false)
  }

  if (Array.isArray(page.labels)) {
    for (let label of page.labels) {
      form.append("labels", label)
    }
  }

  // Add main resource (the page)
  form.append(
    "resource",
    new Blob([
      JSON.stringify({url: page.url, headers: page.headers}),
      "\n",
      page.content,
    ]),
  )

  resources.forEach((x) => {
    const b = base64ToArrayBuffer(x.body)
    form.append(
      "resource",
      new Blob([
        JSON.stringify({url: x.url, headers: x.headers}),
        "\n",
        new Blob([b.buffer]),
      ]),
    )
  })

  return await readeckApiCall(url, {
    ...params,
    body: form,
  })
}

/**
 * fetchResource fetches an URL and returns its binary content.
 *
 * @param {string} src URL
 * @returns {Object} response object
 */
async function fetchResource(src) {
  const timeout = 8000
  const controller = new AbortController()
  const id = setTimeout(controller.abort, timeout)

  let rsp = await fetch(src, {
    credentials: "same-origin",
    signal: controller.signal,
  })
  clearTimeout(id)

  let headers = Object.fromEntries(rsp.headers.entries())
  const body = await rsp.arrayBuffer()

  return {
    url: src,
    headers,
    body: arrayBufferToBase64(body),
  }
}

/**
 * arrayBufferToBase64 converts an ArrayBuffer to a base64 string.
 *
 * @param {ArrayBuffer} buffer input buffer
 * @returns {string} base64 encoded value
 */
function arrayBufferToBase64(buffer) {
  const byteNumbers = new Uint8Array(buffer)
  let byteCharacters = ""
  for (let i = 0; i < byteNumbers.byteLength; i++) {
    byteCharacters += String.fromCharCode(byteNumbers[i])
  }
  return btoa(byteCharacters)
}

/**
 * base64ToArrayBuffer converts a base64 string to an ArrayBuffer
 *
 * @param {string} data base64 input string
 * @returns {ArrayBuffer} decoded buffer
 */
function base64ToArrayBuffer(data) {
  const byteCharacters = atob(data)
  const byteNumbers = new Array(byteCharacters.length)
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i)
  }
  return new Uint8Array(byteNumbers)
}

browser.runtime.onMessage.addListener(async (message) => {
  let url
  switch (message.type) {
    case "readeck-api":
      url = new URL(message.path, message.serverURL)
      return await readeckApiCall(url.toString(), message.params)
    case "save-page":
      url = new URL(message.path, message.serverURL)
      return await savePage(
        url.toString(),
        message.params,
        message.page,
        message.resources,
      )
    case "fetch-resource":
      return await fetchResource(message.url)
  }
})

browser.action.onClicked.addListener(() => {
  browser.sidebarAction.toggle()
})
