// SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only
"use strict"

import browser from "webextension-polyfill"
import {writable, get} from "svelte/store"

import {imageTypes, allowedSchemes} from "../consts"

/** writable store with the current tab ID */
export const currentId = writable()

export const States = Object.freeze({
  Initial: 0,
  Start: 1,
  Loading: 2,
  Ready: 3,
  Saving: 4,
  Done: 5,
  Error: 6,
})

/**
 * navigateTo opens a new browser tab with the event's target URL.
 *
 * @param {Event} evt Triggering event
 */
export function navigateTo(evt) {
  evt.preventDefault()
  browser.tabs.create({url: evt.target.href})

  // Close the action window on android
  browser.runtime.getPlatformInfo().then((info) => {
    if (info.os == "android") {
      window.close()
    }
  })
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

    /** @type {number} */
    this.state = States.Initial

    /** @type {number} */
    this.progress = 0

    /** @type {boolean} */
    this.isArticle = undefined

    /** @type {boolean} */
    this.isImage = false

    /** @type {string} */
    this.contentType = ""

    /** @type {string} */
    this.title = ""

    /** @type {Array<string>} */
    this.labels = []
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
    if (this.port !== null) {
      this.canSave = true
    }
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

// eslint-disable-next-line jsdoc/require-returns
/**
 * createStore returns a readable store that contains a list of writable stores.
 * Each item is a TabItem made writable so we can subscribe to individual
 * tab item and perform changes on them when needed.
 */
function createStore() {
  const {subscribe, update} = writable([])

  return {
    subscribe,

    /**
     * add adds a new writable TabItem to the store.
     * The entry is a writable store. If it already exists, it's
     * updated with the new tab.
     *
     * @param {browser.Tabs.Tab} tab Browser tab
     */
    add: async (tab) => {
      if (!tab.id) {
        return
      }
      let item

      // Retrieve existing item, if any
      subscribe((items) => {
        item = items.find((x) => get(x).tab.id == tab.id)
      })()

      if (!item) {
        // If it's a new item, create it and push it to the list
        item = writable(new TabItem(tab))
        update((items) => {
          items.push(item)
          return items
        })
      } else {
        // Otherwise, update the linked tab
        item.update((value) => {
          value.tab = tab
          value.setInfo()
          return value
        })
      }

      // Connect and update
      const v = get(item)
      await v.connect()
      item.update(() => v)
    },

    /**
     * delete removes a tab from the store by a given id.
     *
     * @param {number} id Tab ID
     */
    delete: (id) => {
      update((items) => items.filter((x) => get(x).tab.id != id))
    },

    /**
     * byId returns a sub store containing the tab item identified by its id.
     *
     * @param {number} id Tab ID
     * @returns {import("svelte/store").Writable<TabItem>} Promise of TabItem
     */
    byId: (id) => {
      let value
      subscribe((items) => {
        value = items.find((x) => get(x).tab.id == id)
      })()
      if (!!value) {
        return value
      }
      return null
    },
  }
}

export const tabItems = createStore()

// Start the tab listeners and initialize tab list in the store.
;(async () => {
  // Our extension sidebar has one different instance per window.
  // We can then limit the tabs we work on to the current window only.
  let currentWindow = 1 // windows API is not available on Android, 1 seems to be the default
  if (browser.windows !== undefined) {
    currentWindow = (await browser.windows.getCurrent()).id
  }

  // Add new tabs to the list
  browser.tabs.onCreated.addListener(async (tab) => {
    if (currentWindow != tab.windowId) {
      return
    }
    await tabItems.add(tab)
  })

  // Remove closed tabs from the list
  browser.tabs.onRemoved.addListener((tabId, {windowId}) => {
    if (currentWindow != windowId) {
      return
    }
    tabItems.delete(tabId)
  })

  // Update tab changes
  browser.tabs.onUpdated.addListener(async (_tabId, _changeInfo, tab) => {
    if (currentWindow != tab.windowId) {
      return
    }
    await tabItems.add(tab)
  })

  // Remove tab when detached (to a new window)
  browser.tabs.onDetached.addListener((tabId, {oldWindowId}) => {
    if (currentWindow != oldWindowId) {
      return
    }
    tabItems.delete(tabId)
  })

  // Set the active tab
  browser.tabs.onActivated.addListener(({tabId, windowId}) => {
    if (currentWindow != windowId) {
      return
    }
    currentId.set(tabId)
  })

  // Load the initial tablist
  const tabs = await browser.tabs.query({currentWindow: true})
  tabs.forEach(async (tab) => {
    await tabItems.add(tab)
    if (tab.active) {
      currentId.set(tab.id)
    }
  })
})()
