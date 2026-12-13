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
// Readeck copies JPEGs up to 1536 px wide as-is and re-encodes wider ones
// (internal/bookmarks/archive.go, extract.ImageSizeWide), so stay at 1536.
const MAX_IMAGE_WIDTH = 1536 // output pixels
// Readeck drops images over 30 million pixels (pkg/img/native.go), so a
// tall screenshot is cut into parts that each stay well under it.
const MAX_PART_PIXELS = 25000000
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
 * @returns {Promise<{parts: Array<ShotPart>, width: number, height: number}>} screenshot parts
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
 * Screenshot part, one JPEG.
 *
 * @typedef {{dataURL: string, width: number, height: number}} ShotPart
 */

/**
 * stitch draws the frames into one or more JPEG parts, top to bottom.
 * Each part stays under MAX_PART_PIXELS so Readeck keeps it.
 *
 * @param {Array<{y: number, dataURL: string}>} frames captures
 * @param {object} info page measurements from shotPrepare
 * @param {number} height page height to draw, in CSS pixels
 * @returns {Promise<{parts: Array<ShotPart>, width: number, height: number}>} image parts
 */
async function stitch(frames, info, height) {
  const first = await dataURLToBitmap(frames[0].dataURL)

  // Device pixels per CSS pixel (2 on a Retina screen).
  const scale = first.width / info.windowWidth
  const frameHeight = first.height
  first.close()

  // Only the width is reduced; tall pages are cut into parts instead.
  const fullWidth = info.viewportWidth * scale
  const factor = Math.min(1, MAX_IMAGE_WIDTH / fullWidth)
  const outWidth = Math.round(fullWidth * factor)
  const outHeight = Math.round(height * scale * factor)
  const partHeight = Math.floor(MAX_PART_PIXELS / outWidth)

  // Where each frame lands in the full image, in output pixels.
  const placed = frames.map((f) => ({
    dataURL: f.dataURL,
    top: Math.round(f.y * scale * factor),
    height: Math.round(frameHeight * factor),
  }))

  /** @type {Array<ShotPart>} */
  const parts = []
  for (let partTop = 0; partTop < outHeight; partTop += partHeight) {
    const h = Math.min(partHeight, outHeight - partTop)
    const canvas = new OffscreenCanvas(outWidth, h)
    const ctx = canvas.getContext("2d")
    ctx.fillStyle = "#fff"
    ctx.fillRect(0, 0, outWidth, h)

    // Draw only the frames that overlap this part. The canvas clips the rest.
    for (const f of placed) {
      if (f.top >= partTop + h || f.top + f.height <= partTop) {
        continue
      }
      const bmp = await dataURLToBitmap(f.dataURL)
      // Source: the frame without the scrollbar.
      const srcW = Math.min(bmp.width, Math.round(fullWidth))
      ctx.drawImage(
        bmp,
        0,
        0,
        srcW,
        bmp.height,
        0,
        f.top - partTop,
        Math.round(srcW * factor),
        f.height,
      )
      bmp.close()
    }

    const blob = await canvas.convertToBlob({
      type: "image/jpeg",
      quality: JPEG_QUALITY,
    })
    parts.push({
      dataURL: await blobToDataURL(blob),
      width: outWidth,
      height: h,
    })
  }

  return {parts, width: outWidth, height: outHeight}
}

/**
 * paragraphParent returns the element directly holding the most paragraph
 * text under root. Readeck's cleanup keeps roughly this element, so content
 * added inside it survives.
 *
 * @param {Element} root search root
 * @returns {Element | null} element
 */
function paragraphParent(root) {
  const scores = new Map()
  for (const p of root.querySelectorAll("p")) {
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
  return best
}

/**
 * findMainContainer guesses the element holding the article text, so the
 * screenshot lands inside what Readeck keeps.
 *
 * @param {Document} doc page copy
 * @returns {Element} container
 */
function findMainContainer(doc) {
  let root = doc.body
  for (const sel of [
    '[itemprop="articleBody"]',
    "article",
    "main",
    '[role="main"]',
  ]) {
    const els = Array.from(doc.querySelectorAll(sel))
    if (els.length > 0) {
      // Several matches: keep the one with the most text.
      root = els.reduce((a, b) =>
        (b.textContent || "").length > (a.textContent || "").length ? b : a,
      )
      break
    }
  }

  // Go down to the block that directly holds the paragraphs.
  return paragraphParent(root) || root
}

/**
 * addScreenshotToHTML appends a divider and a figure holding the screenshot
 * parts, in order, at the end of the article in the page copy.
 *
 * @param {string} html page copy (outerHTML of the document element)
 * @param {Array<{url: string, width: number, height: number}>} parts screenshot parts
 * @param {boolean} atPageEnd put it at the end of the page instead of the
 *   article (used when Readeck's cleanup is skipped)
 * @returns {string} updated HTML
 */
export function addScreenshotToHTML(html, parts, atPageEnd = false) {
  const doc = new DOMParser().parseFromString(html, "text/html")
  const container = atPageEnd ? doc.body : findMainContainer(doc)

  const figure = doc.createElement("figure")
  figure.setAttribute("data-readeck-screenshot", "")

  parts.forEach((part, i) => {
    const img = doc.createElement("img")
    img.setAttribute("src", part.url)
    img.setAttribute(
      "alt",
      parts.length > 1
        ? `Full-page screenshot, part ${i + 1} of ${parts.length}`
        : "Full-page screenshot",
    )
    img.setAttribute("width", String(part.width))
    img.setAttribute("height", String(part.height))
    img.setAttribute("style", "display:block;margin:0")
    figure.appendChild(img)
  })

  const caption = doc.createElement("figcaption")
  caption.textContent = `Full-page screenshot, captured ${new Date().toLocaleString()}`
  figure.appendChild(caption)

  // A rule marks where the article ends and the screenshot starts.
  container.appendChild(doc.createElement("hr"))
  container.appendChild(figure)
  return doc.documentElement.outerHTML
}

/**
 * screenshotURLs makes up one URL per screenshot part. They don't need to
 * exist: Readeck takes the files from the upload.
 *
 * @param {string} pageURL page URL
 * @param {number} count number of parts
 * @returns {Array<string>} URLs
 */
export function screenshotURLs(pageURL, count) {
  const u = new URL(pageURL)
  const stamp = Date.now()
  return Array.from(
    {length: count},
    (_, i) => `${u.origin}/__readeck-screenshot-${stamp}-${i + 1}.jpg`,
  )
}
