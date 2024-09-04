// SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"
import browser from "webextension-polyfill"
import {getArticleMetadata} from "./metadata"
import {isProbablyReaderable, shouldCheckURI} from "./readable"

const port = browser.runtime.connect({name: "readeck-cs"})
const rxSrcsetURL = /\s*([^,]\S*[^,](?:\s+[^,]+)?)\s*(?:,|$)/g

let overlay = null
let initialPosition = 0

/**
 * @typedef pageObj
 * @type {Object}
 * @property {string} url Page URL
 * @property {string} title Article Title
 * @property {Object} metadata Article Metadata
 * @property {Object} headers HTTP headers
 * @property {string} content HTMLcontent
 * @property {string[]} labels Labels
 * @property {boolean} fromSelection Content comes from a selection
 * @property {array} prefetch Resources to fetch
 */

/**
 * sendProgress sends the progress value to the popup message port.
 */
function sendProgress(value) {
  port.postMessage({type: "progress", value})
}

/**
 * resetScroll scroll back to the initial position.
 */
function resetScroll() {
  window.scroll({top: initialPosition})
}

/**
 * setupOverlay creates a shadow root element containing an overlay hidding the
 * page's content. It's only a helper to not show the scrolling.
 */
function setupOverlay() {
  // prepare an overlay for the not so nice scroller
  const content = document.createElement("div")
  content.style.all = "initial"
  content.style.position = "fixed"
  content.style.display = "flex"
  content.style.alignItems = "center"
  content.style.justifyContent = "center"
  content.style.zIndex = 999999999999999
  content.style.top = 0
  content.style.bottom = 0
  content.style.left = 0
  content.style.right = 0
  content.style.backgroundColor = "rgba(20,20,20, 0.95)"

  const div = document.createElement("div")
  div.style.color = "#fff"
  div.style.fontSize = "24px"
  div.style.fontFamily = "sans-serif"
  div.appendChild(document.createTextNode("getting the page ready..."))

  content.appendChild(div)

  overlay = document.createElement("div")
  const root = overlay.attachShadow({mode: "closed"})
  root.appendChild(content)
  document.body.appendChild(overlay)
}

/**
 * getDocument scrolls the page, sending a progress value and
 * returns a clone of the document.
 *
 * @returns {Document} A copy of the current page's document
 */
async function getDocument() {
  // Load lazy images
  document.body
    .querySelectorAll("img[loading=lazy]")
    .forEach((x) => x.removeAttribute("loading"))

  initialPosition = window.scrollY
  setupOverlay()
  try {
    await scrollDocument((i) => {
      // Progress is the initial progress (0%) until 50%.
      try {
        sendProgress(0 + parseInt(i * 0.5))
      } catch (e) {
        return
      }
    })

    if (overlay === null) {
      return
    }
  } finally {
    document.body.removeChild(overlay)
    overlay = null
    resetScroll()
  }

  return document.cloneNode(true)
}

/**
 * scrollDocument scrolls a document in order to trigger the intersection observers.
 * This, in turn, might trigger some JS based image lazy loading and provide
 * a more consistent document before further processing.
 *
 * @param {*} stepFn
 * @returns void
 */
async function scrollDocument(stepFn) {
  const limit = document.body.scrollHeight * 2

  let start = 0
  let offLimit = false
  let numStep = parseInt(document.body.scrollHeight / window.innerHeight)
  let curStep = 0

  while (!offLimit) {
    if (overlay === null) {
      resetScroll()
      return
    }

    // We are off-limit when we scrolled way more than twice the initial document height
    // (for infinite scroll) or when we reached the end.
    offLimit =
      window.scrollY >= limit ||
      window.innerHeight + Math.ceil(window.scrollY) >=
        document.body.scrollHeight - 2
    start += window.innerHeight

    window.scroll({top: start})
    await new Promise((resolve) => {
      setTimeout(() => resolve(), 30)
    })
    curStep++
    stepFn(parseInt(100 * Math.min(1, curStep / numStep)))
  }
}

/**
 * getSelection copies all the selected contents into a new HTML document.
 * The content is copied into a section with an ID "article" so it will be seen
 * as the article content by Readeck content extractor.
 *
 * @returns {Document} A Document instance containing the selection's content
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
    // For each range, we create a shallow clone of the parent container, so we keep
    // its attributes, then we fill it with the selection content.
    const container = range.commonAncestorContainer.parentNode.cloneNode(false)
    container.appendChild(range.cloneContents())
    if (i > 0) {
      section.appendChild(document.createElement("hr"))
    }
    section.appendChild(container)
  }

  sendProgress(50)
  cleanupDocument(doc)
  return doc
}

/**
 *
 * @param {Document} doc
 */
function cleanupDocument(doc) {
  doc.querySelectorAll("[class]").forEach((e) => {
    // Remove some classes so they won't be identified by Readeck later as
    // elements to remove
    for (let x of e.classList) {
      if (x.match(/footnote/)) {
        e.classList.remove(x)
      }
    }
  })
}

/**
 * getPage returns the page information ready to send to the worker process.
 *
 * @async
 * @returns {Promise<pageObj>} The page information
 */
async function getPage() {
  let url = new URL(document.location.href)
  url.hash = ""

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

  // Start fetching page headers (they're collected later)
  let rsp = fetch(url)

  // Retrieve a copy of the document
  const selection = window.getSelection()
  let doc
  if (selection.type.toLowerCase() == "range" && selection.rangeCount > 0) {
    doc = getSelection()
    page.fromSelection = true
  } else {
    doc = await getDocument()
  }

  if (!doc) {
    return
  }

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
    if (!x.href) {
      return
    }
    if (/icon/i.exec(x.rel)) {
      page.prefetch.push(x.href)
      return
    }

    if (x.type == "application/json+oembed") {
      page.prefetch.push(x.href)
    }
  })

  // Oh, we've got links in some meta tags as well...
  doc.querySelectorAll("meta").forEach((x) => {
    if (!x.content) {
      return
    }

    if (x.getAttribute("property") == "og:image") {
      try {
        page.prefetch.push(new URL(x.content, document.baseURI).toString())
      } catch (e) {
        //
      }
      return
    }

    if (x.name == "twitter:image") {
      try {
        page.prefetch.push(new URL(x.content, document.baseURI).toString())
      } catch (e) {
        //
      }
      return
    }
  })

  page.content = doc.documentElement.outerHTML

  // Collect image list
  Array.from(doc.images).forEach((x) => {
    fixImage(x)
    try {
      if (
        !x.src ||
        !["http:", "https:"].includes(new URL(x.src, document.baseURI).protocol)
      ) {
        return
      }
      page.prefetch.push(x.src)
    } catch (e) {
      //
    }
  })

  // Collect page headers
  rsp = await rsp
  page.headers = {}
  for (let [k, v] of rsp.headers) {
    k = k.toLowerCase()
    page.headers[k.toLowerCase()] = v
  }
  // Always set the content-type encoding to utf-8
  page.headers["content-type"] = "text/html; charset=utf-8"

  return page
}

function fixImage(img) {
  if (!img.srcset) {
    return
  }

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
    return a.z < b.z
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
      case "getTitle":
        result = {title: getArticleMetadata(document).title}
        break
      case "isArticle":
        result = shouldCheckURI(document.location)
        if (result) {
          result = isProbablyReaderable(document, (node) => {
            return node.clientHeight > 0 && node.clientWidth > 0
          })
        }
        break
      case "getPage":
        try {
          result = await getPage()
        } catch (e) {
          console.error(e)
        }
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
  console.debug("Readeck: disconnected")
})

console.debug("Readeck: connected")
