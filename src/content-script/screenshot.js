// SPDX-FileCopyrightText: © 2026 Matt Hall
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"

// Page-side helpers for the full-page screenshot.
// The popup drives the capture: it asks this script to scroll, then grabs
// the visible part of the tab with tabs.captureVisibleTab().

/** @type {{scrollX: number, scrollY: number, scrollBehavior: string} | null} */
let saved = null

/** @type {Array<{el: HTMLElement, value: string, priority: string}>} */
let hidden = []

/**
 * pageHeight returns the full scrollable height of the page in CSS pixels.
 *
 * @returns {number} height
 */
function pageHeight() {
  const d = document.documentElement
  const b = document.body
  return Math.max(
    d.scrollHeight,
    d.offsetHeight,
    b ? b.scrollHeight : 0,
    b ? b.offsetHeight : 0,
  )
}

/**
 * nextFrame waits for the browser to paint, plus a short delay
 * so lazy-loaded content has a chance to show up.
 *
 * @param {number} delay extra delay in ms
 * @returns {Promise<void>}
 */
function nextFrame(delay) {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setTimeout(resolve, delay))
    })
  })
}

/**
 * hideFixedElements hides fixed and sticky elements, so headers and
 * banners don't repeat on every slice of the screenshot.
 */
function hideFixedElements() {
  if (hidden.length > 0) {
    return
  }
  for (const el of document.body.querySelectorAll("*")) {
    const pos = getComputedStyle(el).position
    if (pos === "fixed" || pos === "sticky") {
      hidden.push({
        el,
        value: el.style.getPropertyValue("visibility"),
        priority: el.style.getPropertyPriority("visibility"),
      })
      el.style.setProperty("visibility", "hidden", "important")
    }
  }
}

/**
 * showFixedElements restores what hideFixedElements() hid.
 */
function showFixedElements() {
  for (const {el, value, priority} of hidden) {
    if (value) {
      el.style.setProperty("visibility", value, priority)
    } else {
      el.style.removeProperty("visibility")
    }
  }
  hidden = []
}

/**
 * shotPrepare saves the scroll position, scrolls to the top and returns
 * the page measurements.
 *
 * @returns {Promise<object>} page measurements in CSS pixels
 */
export async function shotPrepare() {
  const d = document.documentElement
  saved = {
    scrollX: window.scrollX,
    scrollY: window.scrollY,
    scrollBehavior: d.style.scrollBehavior,
  }
  d.style.scrollBehavior = "auto"
  window.scrollTo(0, 0)
  await nextFrame(150)

  return {
    totalHeight: pageHeight(),
    viewportWidth: d.clientWidth || window.innerWidth,
    viewportHeight: window.innerHeight,
    windowWidth: window.innerWidth,
  }
}

/**
 * shotScroll scrolls to the given position and returns where the page
 * actually landed (it stops early at the bottom of the page).
 *
 * @param {object} options options
 * @param {number} options.y wanted scroll position
 * @param {boolean} options.hideFixed hide fixed and sticky elements
 * @returns {Promise<object>} actual scroll position and current page height
 */
export async function shotScroll({y, hideFixed}) {
  if (hideFixed) {
    hideFixedElements()
  }
  window.scrollTo(0, y)
  await nextFrame(250)
  return {y: window.scrollY, totalHeight: pageHeight()}
}

/**
 * shotRestore puts the page back the way it was.
 *
 * @returns {Promise<boolean>} true
 */
export async function shotRestore() {
  showFixedElements()
  if (saved !== null) {
    window.scrollTo(saved.scrollX, saved.scrollY)
    document.documentElement.style.scrollBehavior = saved.scrollBehavior
    saved = null
  }
  return true
}
