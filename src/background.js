// SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"
import {get} from "svelte/store"
import browser from "webextension-polyfill"

import {allowedSchemes} from "./consts"
import {loadSettings, serverURL, token} from "./lib/store"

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
    mode: "same-origin",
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
    } else if (response.status == 413) {
      // Sum the values. That's not the full size, but it's going to be close.
      const total = args.body.values().reduce((acc, cur) => {
        return acc + (cur instanceof File ? cur.size : cur.length)
      }, 0)
      error = `Page is too large to upload (about ${(total / 1024 / 1024).toFixed(2)}MB)`
    } else if (!response.ok) {
      error = `Invalid status code ${response.status}`
    }

    return {
      ok: response.ok,
      error,
      status: response.status,
      url: response.url,
      headers: Object.fromEntries(response.headers.entries()),
      json:
        response.ok && response.status != 204 ? await response.json() : null,
    }
  } catch (e) {
    console.error(e)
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

  if (page.fromSelection === true || page.keepAsShown === true) {
    form.append("feature_find_main", false)
  }

  if (Array.isArray(page.labels)) {
    for (let label of page.labels) {
      form.append("labels", label)
    }
  }

  if (page.content) {
    // Add main resource (the page)
    form.append(
      "resource",
      new Blob([
        JSON.stringify({url: page.url, headers: page.headers}),
        "\n",
        page.content,
      ]),
    )
  } else {
    // Image save, either via context menu ("set-image") or while
    // viewing an image in a separate browser tab
    page.prefetch.push(page.url)
  }

  // Add the full-page screenshot parts, if any. Their URLs are made up; the
  // page copy has <img> tags pointing to them, and Readeck takes the files
  // from this upload.
  for (const shot of page.screenshots || []) {
    if (!shot || !shot.url || !shot.dataURL) {
      continue
    }
    try {
      const blob = await (await fetch(shot.dataURL)).blob()
      form.append(
        "resource",
        new Blob([
          JSON.stringify({
            url: shot.url,
            headers: {"content-type": blob.type || "image/jpeg"},
          }),
          "\n",
          blob,
        ]),
      )
    } catch (e) {
      console.error(e)
    }
  }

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
    headers: {
      Accept:
        "text/*,application/*,image/jpeg,image/png,image/svg+xml,image/*;q=0.8,image/webp;q=0.7,*/*;q=0.5",
    },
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
 * openPopup opens the addon's popup and waits for its connection port.
 * Once it's ready it calls the onReady callback with the obtained port.
 *
 * @param {function(browser.Runtime.Port):void} onReady Called when popup is ready
 */
function openPopup(onReady) {
  browser.action.openPopup()
  const f = (port) => {
    if (port.name != "readeck-popup") {
      return
    }
    if (typeof onReady == "function") {
      onReady(port)
    }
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
  const tab = await browser.tabs.get(tabId)
  try {
    if (tab.status != "complete") {
      return
    }

    await loadSettings()
    const origin = new URL(get(serverURL)).origin
    const t = !!get(token)
    const res = await browser.scripting.executeScript({
      target: {tabId: tabId, allFrames: false},
      args: [allowedSchemes, origin, t],
      func: (s, o, t) => {
        if (t && o == window.location.origin) {
          window.postMessage("readeck-ready", window.location.origin)
        }
        return s.includes(window.location.protocol)
      },
    })
    canSave = res[0].result
  } catch (e) {
    //
  } finally {
    if (!canSave) {
      browser.action.disable(tabId)
    } else {
      browser.action.enable(tabId)
    }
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
        openPopup((port) => {
          port.postMessage({id: "save-page"})
        })
        break
    }
  })
}

// Create the context menu
if (browser.contextMenus !== undefined) {
  browser.runtime.onInstalled.addListener(async () => {
    await browser.contextMenus.removeAll()
    const p = browser.contextMenus.create({
      id: "readeck",
      visible: true,
      title: "Readeck",
      contexts: ["page", "link", "image", "selection"],
    })
    browser.contextMenus.create({
      parentId: p,
      id: "open-readeck",
      title: "Open...",
      visible: true,
      contexts: ["page", "link", "image", "selection"],
    })
    browser.contextMenus.create({
      parentId: p,
      id: "save-page",
      title: "Save this page",
      visible: true,
      contexts: ["page"],
    })
    browser.contextMenus.create({
      parentId: p,
      id: "save-selection",
      title: "Save this selection",
      visible: true,
      contexts: ["selection"],
    })
    browser.contextMenus.create({
      parentId: p,
      id: "save-image",
      title: "Save this image",
      visible: true,
      contexts: ["image"],
    })
  })

  browser.contextMenus.onClicked.addListener((info) => {
    switch (info.menuItemId) {
      case "open-readeck":
        /* eslint-disable-next-line no-case-declarations */
        let onReady
        if (info.mediaType == "image") {
          onReady = (port) => {
            port.postMessage({
              id: "set-image",
              url: info.srcUrl,
            })
          }
        }
        openPopup(onReady)
        break
      case "save-selection":
      case "save-page":
        openPopup((port) => {
          port.postMessage({id: "save-page"})
        })
        break
      case "save-image":
        openPopup((port) => {
          port.postMessage({
            id: "set-image",
            url: info.srcUrl,
          })
          port.postMessage({id: "save-page"})
        })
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

browser.runtime.onInstalled.addListener((details) => {
  if (details.reason == "install") {
    browser.runtime.openOptionsPage()
  }
})
