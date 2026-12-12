// SPDX-FileCopyrightText: © 2026 Matt Hall
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"

import browser from "webextension-polyfill"

// Chrome allows about 2 captureVisibleTab() calls per second.
const CAPTURE_INTERVAL_MS = 600

// Limits that keep the image a sane size.
const MAX_PAGE_HEIGHT_CSS = 30000 // stop scrolling past this (endless pages)
const MAX_FRAMES = 60
const MAX_IMAGE_WIDTH = 1600 // output pixels
const MAX_IMAGE_HEIGHT = 30000 // output pixels (canvas limit is about 32767)
const JPEG_QUALITY = 0.85

/**
 * sleep waits for the given time.
 *
 * @param {number} ms milliseconds
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

/**
 * dataURLToBitmap decodes a data URL into an ImageBitmap.
 *
 * @param {string} dataURL image data URL
 * @returns {Promise<ImageBitmap>} bitmap
 */
async function dataURLToBitmap(dataURL) {
  const blob = await (await fetch(dataURL)).blob()
  return await createImageBitmap(blob)
}

/**
 * blobToDataURL encodes a blob as a data URL.
 *
 * @param {Blob} blob blob
 * @returns {Promise<string>} data URL
 */
function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/**
 * captureFullPage scrolls the tab, captures each screen and stitches
 * the captures into one JPEG.
 *
 * @param {import("./tab").TabItem} tabItem current tab
 * @param {(value: number) => void} onProgress progress callback (0 to 1)
 * @returns {Promise<{dataURL: string, width: number, height: number}>} screenshot
 */
export async function captureFullPage(tabItem, onProgress) {
  const windowId = tabItem.tab.windowId
  const info = await tabItem.sendCommand("shotPrepare")

  /** @type {Array<{y: number, dataURL: string}>} */
  const frames = []
  let lastCapture = 0
  let height = Math.min(info.totalHeight, MAX_PAGE_HEIGHT_CSS)

  try {
    let wanted = 0
    while (frames.length < MAX_FRAMES) {
      const pos = await tabItem.sendCommand("shotScroll", {
        y: wanted,
        hideFixed: frames.length > 0,
      })

      // Pages that load more content while scrolling grow; follow them,
      // up to the limit.
      height = Math.min(Math.max(height, pos.totalHeight), MAX_PAGE_HEIGHT_CSS)

      const wait = CAPTURE_INTERVAL_MS - (Date.now() - lastCapture)
      if (wait > 0) {
        await sleep(wait)
      }
      const dataURL = await browser.tabs.captureVisibleTab(windowId, {
        format: "png",
      })
      lastCapture = Date.now()
      frames.push({y: pos.y, dataURL})

      if (typeof onProgress == "function") {
        onProgress(Math.min(1, (pos.y + info.viewportHeight) / height))
      }

      // Done when the bottom of this frame reaches the end of the page,
      // or when the page refused to scroll further.
      const bottom = pos.y + info.viewportHeight
      if (bottom >= height || pos.y < wanted) {
        height = Math.min(height, bottom)
        break
      }
      wanted = pos.y + info.viewportHeight
    }
  } finally {
    await tabItem.sendCommand("shotRestore")
  }

  return await stitch(frames, info, height)
}

/**
 * stitch draws every frame on one canvas and returns a JPEG data URL.
 *
 * @param {Array<{y: number, dataURL: string}>} frames captures
 * @param {object} info page measurements from shotPrepare
 * @param {number} height page height to draw, in CSS pixels
 * @returns {Promise<{dataURL: string, width: number, height: number}>} image
 */
async function stitch(frames, info, height) {
  const first = await dataURLToBitmap(frames[0].dataURL)

  // Device pixels per CSS pixel (2 on a Retina screen).
  const scale = first.width / info.windowWidth

  // Shrink if needed so the image stays within the size limits.
  const fullWidth = info.viewportWidth * scale
  const fullHeight = height * scale
  const factor = Math.min(
    1,
    MAX_IMAGE_WIDTH / fullWidth,
    MAX_IMAGE_HEIGHT / fullHeight,
  )

  const outWidth = Math.round(fullWidth * factor)
  const outHeight = Math.round(fullHeight * factor)
  const canvas = new OffscreenCanvas(outWidth, outHeight)
  const ctx = canvas.getContext("2d")
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, outWidth, outHeight)

  for (let i = 0; i < frames.length; i++) {
    const bmp = i == 0 ? first : await dataURLToBitmap(frames[i].dataURL)
    // Source: the frame without the scrollbar.
    const srcW = Math.min(bmp.width, Math.round(fullWidth))
    ctx.drawImage(
      bmp,
      0,
      0,
      srcW,
      bmp.height,
      0,
      Math.round(frames[i].y * scale * factor),
      Math.round(srcW * factor),
      Math.round(bmp.height * factor),
    )
    bmp.close()
  }

  const blob = await canvas.convertToBlob({
    type: "image/jpeg",
    quality: JPEG_QUALITY,
  })
  return {
    dataURL: await blobToDataURL(blob),
    width: outWidth,
    height: outHeight,
  }
}

/**
 * findMainContainer guesses the element holding the article, so the
 * screenshot lands inside what Readeck keeps.
 *
 * @param {Document} doc page copy
 * @returns {Element} container
 */
function findMainContainer(doc) {
  for (const sel of [
    '[itemprop="articleBody"]',
    "article",
    "main",
    '[role="main"]',
  ]) {
    const els = Array.from(doc.querySelectorAll(sel))
    if (els.length == 1) {
      return els[0]
    }
    if (els.length > 1) {
      // Several matches: keep the one with the most text.
      return els.reduce((a, b) =>
        (b.textContent || "").length > (a.textContent || "").length ? b : a,
      )
    }
  }

  // Fallback: the parent of the most paragraph text.
  const scores = new Map()
  for (const p of doc.querySelectorAll("p")) {
    const parent = p.parentElement
    if (!parent) continue
    scores.set(
      parent,
      (scores.get(parent) || 0) + (p.textContent || "").trim().length,
    )
  }
  let best = null
  let bestScore = 0
  for (const [el, score] of scores) {
    if (score > bestScore) {
      best = el
      bestScore = score
    }
  }
  return best || doc.body
}

/**
 * addScreenshotToHTML appends a figure with the screenshot at the end of
 * the article in the page copy.
 *
 * @param {string} html page copy (outerHTML of the document element)
 * @param {string} imageURL URL used for the screenshot resource
 * @param {{width: number, height: number}} size image size
 * @returns {string} updated HTML
 */
export function addScreenshotToHTML(html, imageURL, size) {
  const doc = new DOMParser().parseFromString(html, "text/html")
  const container = findMainContainer(doc)

  const figure = doc.createElement("figure")
  figure.setAttribute("data-readeck-screenshot", "")

  const img = doc.createElement("img")
  img.setAttribute("src", imageURL)
  img.setAttribute("alt", "Full-page screenshot")
  img.setAttribute("width", String(size.width))
  img.setAttribute("height", String(size.height))
  figure.appendChild(img)

  const caption = doc.createElement("figcaption")
  caption.textContent = `Full-page screenshot, captured ${new Date().toLocaleString()}`
  figure.appendChild(caption)

  // A rule marks where the article ends and the screenshot starts.
  container.appendChild(doc.createElement("hr"))
  container.appendChild(figure)
  return doc.documentElement.outerHTML
}

/**
 * screenshotURL makes up a URL for the screenshot resource. It doesn't need
 * to exist: Readeck takes the file from the upload.
 *
 * @param {string} pageURL page URL
 * @returns {string} URL
 */
export function screenshotURL(pageURL) {
  const u = new URL(pageURL)
  return `${u.origin}/__readeck-screenshot-${Date.now()}.jpg`
}
