// SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"
import browser from "webextension-polyfill"
import {allowedSchemes} from "./consts"

/**
 * @typedef ApiResult
 * @type {object}
 * @property {boolean} ok true if the response was successfull
 * @property {string} error error message
 * @property {number} status response status code
 * @property {string} url response URL
 * @property {object} headers response headers
 * @property {any} json response payload
 */

/**
 * readeckApiCall performs a call to the Readeck API and returns
 * a simplified response.
 *
 * @async
 * @param {string} url URL
 * @param {object} params fetch parameters
 * @returns {Promise<ApiResult>} simplified response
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
 * @param {object} params fetch parameters
 * @param {import("./content-script/content-script").PageObj} page page information
 * @returns {Promise<ApiResult>} simplified response
 */
async function savePage(url, params, page) {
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

  if (page.isImage) {
    // If the document is an image, we fetch it and replace its body and headers with
    // the request result. We then ensure the prefetch list is empty even though it
    // doesn't matter much.
    const rsp = await fetchResource(page.url)
    page.content = await rsp.body
    page.headers = rsp.headers
    page.prefetch = []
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

  // Add other resources, if any
  await Promise.all(
    page.prefetch.map((x) =>
      (async () => {
        try {
          const rsp = await fetchResource(x)

          // Only keep 2xx responses
          if (((rsp.status / 100) | 0) != 2) {
            return
          }

          form.append(
            "resource",
            new Blob([
              JSON.stringify({url: rsp.url, headers: rsp.headers}),
              "\n",
              rsp.body,
            ]),
          )
        } catch (e) {
          console.error(e)
        }
      })(),
    ),
  )

  return await readeckApiCall(url, {
    ...params,
    body: form,
  })
}

/**
 * fetchResource fetches an URL and returns its binary content.
 *
 * @param {string} src URL
 * @returns {object} response object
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

  return {
    status: rsp.status,
    url: src,
    headers,
    body: await rsp.blob(),
  }
}

/**
 * autoSave opens the addon's popup and listens (once) for its connection
 * port. Once connected, it sends a message for immediate saving.
 */
function autoSave() {
  browser.action.openPopup()
  const f = (port) => {
    if (port.name != "readeck-popup") {
      return
    }
    port.postMessage("saveNow")
    browser.runtime.onConnect.removeListener(f)
  }
  browser.runtime.onConnect.addListener(f)
}

/**
 * toggleAddon toggles the addon (action icon and context menu) when a page
 * can be saved.
 *
 * @param {number} tabId Tab ID
 */
async function toggleAddon(tabId) {
  let canSave = false
  try {
    const res = await browser.scripting.executeScript({
      target: {tabId: tabId, allFrames: false},
      args: [allowedSchemes],
      func: (s) => {
        return s.includes(document.location.protocol)
      },
    })
    canSave = res[0].result
  } catch (e) {}

  if (browser.contextMenus !== undefined) {
    browser.contextMenus.update("open-readeck", {visible: canSave})
    browser.contextMenus.update("save-to-readeck", {visible: canSave})
  }
  if (!canSave) {
    browser.action.disable(tabId)
  } else {
    browser.action.enable(tabId)
  }
}

browser.runtime.onMessage.addListener((message) => {
  switch (message.type) {
    case "readeck-api":
      return readeckApiCall(
        new URL(message.path, message.serverURL).toString(),
        message.params,
      )
    case "save-page":
      return savePage(
        new URL(message.path, message.serverURL).toString(),
        message.params,
        message.page,
      )
  }
})

if (browser.commands !== undefined) {
  browser.commands.onCommand.addListener((name) => {
    switch (name) {
      case "save":
        autoSave()
        break
    }
  })
}

// Create the context menu
if (browser.contextMenus !== undefined) {
  browser.runtime.onInstalled.addListener(async (details) => {
    await browser.contextMenus.removeAll()
    browser.contextMenus.create({
      id: "open-readeck",
      title: "Open...",
      visible: false,
    })
    browser.contextMenus.create({
      id: "save-to-readeck",
      title: "Save now...",
      visible: false,
    })
  })

  browser.contextMenus.onClicked.addListener((info) => {
    switch (info.menuItemId) {
      case "open-readeck":
        browser.action.openPopup()
        break
      case "save-to-readeck":
        autoSave()
        break
    }
  })
}

// Listen to tab changes so we can toggle the addon and context menu
browser.tabs.onActivated.addListener(async ({tabId}) => {
  toggleAddon(tabId)
})
browser.tabs.onUpdated.addListener((tabId) => {
  toggleAddon(tabId)
})
;(async () => {
  const tabs = await browser.tabs.query({active: true, currentWindow: true})
  if (tabs.length > 0) {
    toggleAddon(tabs[0].id)
  }
})()
