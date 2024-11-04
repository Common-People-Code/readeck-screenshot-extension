// SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only
"use strict"

import browser from "webextension-polyfill"
import {get, writable} from "svelte/store"

import {imageTypes, allowedSchemes} from "../consts"

/** @type {import("svelte/store").Writable<TabItem>} */
export const currentTab = writable()

/**
 * navigateTo opens a new browser tab with the event's target URL.
 *
 * @param {Event} evt Triggering event
 */
export function navigateTo(evt) {
  evt.preventDefault()
  browser.tabs.create({url: evt.target.href})

  // Close the action window
  window.close()
}

/**
 * TabItem contains a tab's information and the scripting port
 * to communicate with it.
 *
 * @class
 */
export class TabItem {
  constructor(tab) {
    /** @type {browser.Tabs.Tab} */
    this.tab = tab

    /** @type {boolean} */
    this.canSave = false

    /** @type {browser.Runtime.Port | null} */
    this.port = null
  }

  /**
   * id is the attached tab's ID.
   *
   * @returns {number | undefined} Tab's ID
   */
  get id() {
    return this.tab.id
  }

  /**
   * url is the attached tab's URL.
   *
   * @returns {string | undefined} Tab's ID
   */
  get url() {
    return this.tab.url
  }

  /**
   * loaded is true when the tab is fully loaded.
   *
   * @returns {boolean} true when the tab is loaded.
   */
  get loaded() {
    return this.tab.status == "complete"
  }

  /**
   * sendCommand sends a command to the tab's content script
   * and returns its response.
   *
   * @param {string} name Command name
   * @param {object | undefined} options Command options
   * @returns {Promise<any>} Command result
   */
  sendCommand(name, options) {
    let message = {
      type: "command",
      id: Math.random().toString(36).substring(2, 9),
      name,
      options,
    }
    const port = this.port

    return new Promise(async (resolve, reject) => {
      /**
       * onMessage get the response from the content-script and
       * resolves or rejects the promise.
       *
       * @param {object} m Response message
       * @returns {any} Command result
       */
      async function onMessage(m) {
        if (m.type != "result" || m.id !== message.id) {
          return
        }
        port.onMessage.removeListener(onMessage)

        if (m.result.error) {
          reject(m.result.error)
          return
        }

        resolve(m.result)
      }

      port.onMessage.addListener(onMessage)
      port.postMessage(message)
    })
  }

  /**
   * setInfo (re)sets the tab information. It clears some information that
   * would be updated later when the component catches changes.
   *
   * @param {object | undefined} info Information object
   * @param {string} [info.contentType] Content-Type
   * @param {string} [info.title] Title
   * @returns {TabItem} This instance
   */
  setInfo(info) {
    this.title = ""
    this.contentType = ""
    this.isArticle = undefined
    this.isImage = false
    this.labels = []

    if (!info) {
      return this
    }

    this.contentType = info.contentType
    this.title = info.title

    if (imageTypes.includes(this.contentType)) {
      this.isImage = true
      this.title = ""
    }

    if (this.title == "") {
      this.title = new URL(this.tab.url).pathname.split("/").slice(-1)[0]
      this.title = this.title.replace(/\.(.*)$/, "").replace(/[_-]+/g, " ")
    }

    return this
  }

  /**
   * connect creates the communication port for passing commands and receive events.
   *
   * @returns {Promise<void>}
   */
  async connect() {
    try {
      // A tab without a URL is a tab we don't have permission to work on.
      // We can stop here.
      if (!this.url) {
        throw new Error("no URL")
      }
      // We're not interrested in not fully loaded tabs.
      if (this.tab.status != "complete") {
        throw new Error("not loaded")
      }

      // Only allow http(s)
      if (!allowedSchemes.includes(new URL(this.url).protocol)) {
        throw new Error("invalid scheme")
      }
    } catch (e) {
      return
    } finally {
      // Allways disconnect the previous active content script.
      this.disconnect()
    }

    const tabId = this.tab.id

    this.port = await new Promise(async (resolve) => {
      const onConnect = (p) => {
        if (p.sender.tab && p.sender.tab.id == tabId) {
          resolve(p)
        }
      }

      browser.runtime.onConnect.addListener(onConnect)

      // Load content script
      try {
        const res = await browser.scripting.executeScript({
          files: ["/dist/content-script.js"],
          target: {tabId: this.tab.id},
        })
        if (res.length == 0) {
          browser.runtime.onConnect.removeListener(onConnect)
          resolve(null)
        }
      } catch (e) {
        this.disconnect()
        resolve(null)
      }
    })
    this.canSave = this.port !== null
  }

  /**
   * disconnect closes the communication port and reset the item's properties to an initial state.
   */
  disconnect() {
    if (this.port !== null) {
      this.port.disconnect()
    }
    this.port = null
    this.canSave = false
    this.state = 0
    this.progress = 0
  }
}

// Start the tab listener
;(async () => {
  browser.tabs.onActivated.addListener(async ({tabId}) => {
    const tab = await browser.tabs.get(tabId)
    let item = get(currentTab)
    if (item === undefined) {
      item = new TabItem(tab)
    } else {
      item.tab = tab
    }
    await item.connect()
    currentTab.update(() => item)
  })

  browser.tabs.onUpdated.addListener(async (tabId) => {
    const tab = await browser.tabs.get(tabId)
    let item = get(currentTab)
    item.tab = tab
    await item.connect()
    currentTab.update(() => item)
  })

  // Initialize current tab
  const tabs = await browser.tabs.query({
    active: true,
    currentWindow: true,
  })
  if (tabs.length > 0) {
    const item = new TabItem(tabs[0])
    currentTab.set(item)
    await item.connect()
    currentTab.update(() => item)
  }
})()
