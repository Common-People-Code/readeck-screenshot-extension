// SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"
import browser from "webextension-polyfill"
import {getArticleMetadata} from "./metadata"
import {isArticle} from "./readable"
import {shotPrepare, shotScroll, shotRestore} from "./screenshot"

const port = browser.runtime.connect({name: "readeck-cs"})
const rxSrcsetURL = /\s*([^,]\S*[^,](?:\s+[^,]+)?)\s*(?:,|$)/g

let overlay = null

/**
 * @typedef PageObj
 * @type {object}
 * @property {string} url Page URL
 * @property {string} title Article Title
 * @property {object} metadata Article Metadata
 * @property {object} headers HTTP headers
 * @property {string} content HTMLcontent
 * @property {Array<string>} labels Labels
 * @property {boolean} fromSelection Content comes from a selection
 * @property {Array<string>} prefetch Resources to fetch
 */

/**
 * sendProgress sends the progress value to the popup message port.
 *
 * @param {number} value Progress value
 */
function sendProgress(value) {
  port.postMessage({type: "progress", value})
}

/**
 * loadImage force an image to load by removing its "loading" attribute.
 *
 * @param {HTMLImageElement} img Image element
 * @returns {Promise<void>}
 */
async function loadImage(img) {
  if (img.complete) {
    return
  }
  return await new Promise((r) => {
    img.addEventListener("load", r)
    img.addEventListener("error", r)
    img.removeAttribute("loading")
  })
}

/**
 * getSelection copies all the selected contents into a new HTML document.
 * The content is copied into a section with class "main" so it will be seen
 * as the article content by Readeck content extractor.
 *
 * @returns {Document} A document containing cloned contents of the selection
 */
function getSelection() {
  // Prepare a document to copy the selection into
  const doc = new Document()
  const html = document.createElement("html")
  const body = document.createElement("body")
  const section = document.createElement("section")
  section.setAttribute("class", "main")
  body.appendChild(section)
  html.appendChild(document.head.cloneNode(true))
  html.appendChild(body)
  doc.appendChild(html)

  const selection = window.getSelection()
  for (let i = 0; i < selection.rangeCount; i++) {
    const range = selection.getRangeAt(i)
    if (range.collapsed) continue
    let originalContainer = range.commonAncestorContainer
    if (originalContainer.nodeType == Node.TEXT_NODE) {
      originalContainer = originalContainer.parentNode
    }
    // For each range, we create a shallow clone of the parent container, so we keep
    // its attributes, then we fill it with the selection content.
    const container = originalContainer.cloneNode(false)
    container.appendChild(range.cloneContents())
    if (section.firstChild != null) {
      section.appendChild(document.createElement("hr"))
    }
    section.appendChild(container)
  }

  return doc
}

/**
 * isSelection returns true when at least one selection is present
 * on the page.
 *
 * @returns {boolean} Selection status
 */
function isSelection() {
  const selection = window.getSelection()
  if (selection.type.toLowerCase() != "range" || selection.isCollapsed) {
    return false
  }
  for (let i = 0; i < selection.rangeCount; i++) {
    const range = selection.getRangeAt(i)
    if (!range.collapsed) return true
  }
  return false
}

/**
 * shadowHosts yields each element under node that is a host to a shadow DOM.
 *
 * @param {Node} node The top of the DOM tree to search
 * @yields {[number, Element]}
 */
function* shadowHosts(node) {
  const tw = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT, (el) => {
    if (el instanceof SVGSVGElement) return NodeFilter.FILTER_REJECT
    else if (el.shadowRoot != null) return NodeFilter.FILTER_ACCEPT
    else return NodeFilter.FILTER_SKIP
  })
  for (let i = 0; tw.nextNode(); i++) {
    yield [i, tw.currentNode]
  }
}

/**
 * shadowRoots recursively yields each shadow root under node.
 *
 * @param {Node} node The top of the DOM tree to search
 * @yields {ShadowRoot}
 */
function* shadowRoots(node) {
  for (const [_, el] of shadowHosts(node)) {
    yield el.shadowRoot
    yield* shadowRoots(el.shadowRoot)
  }
}

/**
 * cloneShadowDOM deep-copies the shadow DOM from root and populates target with it.
 *
 * @param {Element} target The target element to copy shadow DOM into
 * @param {ShadowRoot} root The shadow root node to copy the contents of
 */
function cloneShadowDOM(target, root) {
  // Avoid assigning to target.innerHTML since that triggers a warning from webext lint.
  new DOMParser()
    .parseFromString(
      root.getHTML({
        shadowRoots: [...shadowRoots(root)],
      }),
      "text/html",
    )
    .querySelector("body")
    .childNodes.forEach((el) => {
      if (!(el instanceof HTMLStyleElement)) target.appendChild(el)
    })
}

/**
 * getPage returns the page information ready to send to the worker process.
 *
 * @returns {Promise<PageObj>} The page information
 */
async function getPage() {
  let url = new URL(document.location.href)
  url.hash = ""

  /** @type {PageObj} */
  const page = {
    url: url.toString(),
    title: document.title,
    metadata: {},
    headers: {},
    content: "",
    labels: [],
    fromSelection: false,
    prefetch: [],
  }

  /**
   * Add page resource to prefetch list
   *
   * @param {string} href The href string to expand to a URL
   */
  function addPrefetch(href) {
    if (href.startsWith("data:")) return
    /** @type {URL} */
    let u
    try {
      u = new URL(href, document.baseURI)
    } catch {
      return
    }
    if (u.protocol != "http:" && u.protocol != "https:") return
    u.hash = ""
    const prefetchUrl = u.toString()
    if (prefetchUrl == page.url || page.prefetch.includes(prefetchUrl)) return
    page.prefetch.push(prefetchUrl)
  }

  // Load all lazy images
  let count = 0
  const allImages = Array.from(document.images)
  await Promise.all(
    Array.from(allImages).map((img) =>
      loadImage(img).then(() => {
        sendProgress(parseInt((++count * 50) / allImages.length))
      }),
    ),
  )

  // Tag all the shadow host nodes with a unique attribute so that after cloning
  // the whole document, we can map each copy to its equivalent in the original DOM.
  for (const [i, el] of shadowHosts(document)) {
    el.setAttribute("data-readeck-shadow-host", i)
  }

  /** @type {Map<number, Element>} */
  const imageMap = new Map()
  let imageIndex = 0
  for (const el of imageNodes(document)) {
    el.setAttribute("data-readeck-image", imageIndex)
    imageMap.set(imageIndex, el)
    imageIndex++
  }

  // Retrieve a copy of the document
  /** @type {Document} */
  let doc
  if (isSelection()) {
    doc = getSelection()
    page.fromSelection = true
  } else {
    doc = document.cloneNode(true)
  }

  // In the copy of the document, find all elements that are copies of shadow
  // hosts from the original document, and make sure that they contain the
  // serialized HTML representation of their original shadow DOM.
  try {
    doc.querySelectorAll("[data-readeck-shadow-host]").forEach((el) => {
      const hostId = el.getAttribute("data-readeck-shadow-host")
      const host = document.querySelector(
        `[data-readeck-shadow-host="${hostId}"]`,
      )
      cloneShadowDOM(el, host.shadowRoot)
    })
  } catch (e) {
    console.error(`error serializing shadow DOM: ${e}`)
  }

  // Clean up temporary attributes from the original document.
  document
    .querySelectorAll("[data-readeck-shadow-host]")
    .forEach((el) => el.removeAttribute("data-readeck-shadow-host"))

  for (const el of imageMap.values()) {
    el.removeAttribute("data-readeck-image")
  }

  sendProgress(60)

  // Remove the content-type metadata
  doc.querySelectorAll("head>meta[http-equiv]").forEach((e) => {
    if (e.getAttribute("http-equiv").toLowerCase() == "content-type") {
      e.remove()
    }
  })

  // Prepare the document by applying some readability filters.
  page.metadata = getArticleMetadata(document)
  page.title = page.metadata.title

  // Collect some links from document head
  doc.querySelectorAll("link").forEach((x) => {
    if (
      x.href &&
      (/icon/i.exec(x.rel) || x.type == "application/json+oembed")
    ) {
      addPrefetch(x.href)
    }
  })

  // Oh, we've got links in some meta tags as well...
  doc.querySelectorAll("meta").forEach((x) => {
    if (
      x.content &&
      (x.getAttribute("property") == "og:image" || x.name == "twitter:image")
    ) {
      addPrefetch(x.content)
    }
  })

  // Fix all img elements' attributes and collect their URL list
  Array.from(doc.images).forEach((x) => {
    fixImage(x)
    if (x.src) addPrefetch(x.src)
  })

  // Final pass normalizing various image types
  doc.querySelectorAll("[data-readeck-image]").forEach((el) => {
    const original = imageMap.get(Number(el.getAttribute("data-readeck-image")))
    if (!original) {
      console.error("failed to find original image for %o", el)
    }

    if (original instanceof HTMLObjectElement) {
      // Handle <object type="image/*" data="...">
      addPrefetch(original.data)
    } else if (original instanceof HTMLCanvasElement) {
      // Convert <canvas> to <img src>
      const newEl = doc.createElement("img")
      try {
        newEl.setAttribute("src", original.toDataURL("image/png"))
      } catch (err) {
        console.error("failed serializing canvas to image: %o", err)
        return
      }
      el.replaceWith(newEl)
      el = newEl
    }

    // Read rendered dimensions of the source image from the original document
    const {clientWidth, clientHeight} = original
    if (clientWidth > 0) {
      el.setAttribute("data-readeck-width", clientWidth)
    }
    if (clientHeight > 0) {
      el.setAttribute("data-readeck-height", clientHeight)
    }
  })

  // Set the finall document
  page.content = doc.documentElement.outerHTML

  // Always set the content-type encoding to utf-8
  page.headers["content-type"] = "text/html; charset=utf-8"

  return page
}

/**
 * imageNodes yields each img, svg, canvas, and object element under the given
 * node, including those under shadow DOMs.
 *
 * @param {Node} node The top of the DOM tree to search
 * @yields {HTMLImageElement | SVGSVGElement | HTMLObjectElement | HTMLCanvasElement}
 */
function* imageNodes(node) {
  const tw = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT, (el) => {
    if (
      el instanceof HTMLObjectElement &&
      el.getAttribute("type")?.startsWith("image/") &&
      el.hasAttribute("data")
    ) {
      return NodeFilter.FILTER_ACCEPT
    }
    if (
      el.shadowRoot != null ||
      el instanceof SVGSVGElement ||
      el instanceof HTMLImageElement ||
      el instanceof HTMLCanvasElement
    ) {
      return NodeFilter.FILTER_ACCEPT
    } else {
      return NodeFilter.FILTER_SKIP
    }
  })
  while (tw.nextNode()) {
    if (tw.currentNode.shadowRoot != null) {
      yield* imageNodes(tw.currentNode.shadowRoot)
    } else {
      yield tw.currentNode
    }
  }
}

/**
 * fixImage simplifies an IMG element by renaming the data-src and data-srcset attributes
 * and find the best match in srcset if any.
 *
 * @param {HTMLImageElement} img HTML Image element
 */
function fixImage(img) {
  // Turn data-src and data-srcset to their real attributes
  for (let [k, v] of Object.entries({
    "data-src": "src",
    "data-srcset": "srcset",
  })) {
    if (img.hasAttribute(k)) {
      img.setAttribute(v, img.getAttribute(k))
      img.removeAttribute(k)
    }
  }

  if (!img.srcset) {
    return
  }

  // Find the best match in srcset
  let m = img.srcset.matchAll(rxSrcsetURL)
  if (!m) {
    return
  }

  let final = []
  for (let x of m) {
    let parts = x[1].split(/\s+/)
    let src = parts.shift()
    let z = 1
    if (parts.length > 0) {
      z = parseFloat(parts.shift())
      if (Object.is(NaN, z)) {
        continue
      }
    }

    if (z > 3072) {
      continue
    }

    final.push({src, z})
  }

  final = final.sort((a, b) => {
    return b.z - a.z
  })
  img.removeAttribute("srcset")
  if (final.length == 0) {
    return
  }

  img.setAttribute("src", final[0].src)
  img.removeAttribute("width")
  img.removeAttribute("height")
}

// Listen to messages from the addon popup
port.onMessage.addListener(async (m) => {
  if (m.type != "command" || !m.id || !m.name) {
    return
  }

  let result = {}
  try {
    switch (m.name) {
      case "getInfo":
        result = {
          contentType: document.contentType || "unknown",
          ...getArticleMetadata(document),
        }
        break
      case "isSelection":
        result = isSelection()
        break
      case "isArticle":
        result = isArticle(document)
        break
      case "getPage":
        try {
          result = await getPage()
        } catch (e) {
          console.error(e)
        }
        break
      case "shotPrepare":
        result = await shotPrepare()
        break
      case "shotScroll":
        result = await shotScroll(m.options)
        break
      case "shotRestore":
        result = await shotRestore()
        break
    }
  } catch (e) {
    result = {error: `${e}`}
  }
  port.postMessage({type: "result", id: m.id, result: result})
})

port.onDisconnect.addListener(() => {
  if (overlay !== null) {
    document.body.removeChild(overlay)
    overlay = null
  }
})
