// SPDX-FileCopyrightText: © 2026 Matt Hall
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"

// Site cleaners rebuild a page copy into a simple, readable document before
// it goes to Readeck. They run only when "Save the page as shown" is on,
// because Readeck's own cleanup is skipped then.

/**
 * text returns the trimmed text of the first match, or "".
 *
 * @param {Element | Document} root search root
 * @param {string} sel CSS selector
 * @returns {string} text
 */
function text(root, sel) {
  const el = root.querySelector(sel)
  return el ? (el.textContent || "").trim() : ""
}

/**
 * escapeHTML escapes text for use in HTML.
 *
 * @param {string} s text
 * @returns {string} escaped text
 */
function escapeHTML(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

/**
 * ownChild returns the first child element of el matching sel, ignoring
 * matches inside nested comments.
 *
 * @param {Element} el parent
 * @param {string} sel CSS selector
 * @returns {Element | null} element
 */
function ownChild(el, sel) {
  for (const c of el.querySelectorAll(sel)) {
    if (c.closest(".thing") === el) {
      return c
    }
  }
  return null
}

/**
 * formatDate turns an ISO date into a short local date.
 *
 * @param {string} iso ISO date
 * @returns {string} date, or "" when invalid
 */
function formatDate(iso) {
  const d = new Date(iso)
  if (isNaN(d.getTime())) {
    return ""
  }
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

/**
 * oldRedditScore reads a score shown as "345 points" without the three
 * vote-state copies old Reddit keeps in the page.
 *
 * @param {Element} el post or comment element
 * @returns {string} score text, or ""
 */
function oldRedditScore(el) {
  const s = ownChild(el, ".score.unvoted")
  if (!s) return ""
  // The exact number is in the title attribute; the text may be "345 points".
  const t = (s.getAttribute("title") || "").trim()
  if (!/^-?\d+$/.test(t)) {
    return (s.textContent || "").trim()
  }
  const num = parseInt(t, 10)
  return `${num} ${Math.abs(num) == 1 ? "point" : "points"}`
}

/**
 * oldRedditComment renders one comment and its replies.
 *
 * @param {Element} c comment element (.thing.comment)
 * @param {number} depth nesting depth
 * @returns {string} HTML
 */
function oldRedditComment(c, depth) {
  if (c.classList.contains("morechildren")) return ""

  const author = c.getAttribute("data-author") || text(c, ".tagline .author")
  const time = ownChild(c, ".tagline time")
  const date = time ? formatDate(time.getAttribute("datetime") || "") : ""
  const score = oldRedditScore(c)
  const body = ownChild(c, ".usertext-body .md")
  const deleted = c.classList.contains("deleted") || !body

  const meta = [
    `<strong>${escapeHTML(author || "[deleted]")}</strong>`,
    score && escapeHTML(score),
    date && escapeHTML(date),
  ]
    .filter(Boolean)
    .join(" · ")

  let html = `<p>${meta}</p>`
  html += deleted ? "<p><em>[deleted]</em></p>" : body.innerHTML

  // Replies are in .child > .sitetable > .thing.comment
  const child = ownChild(c, ".child")
  if (child) {
    const replies = Array.from(
      child.querySelectorAll(":scope > .sitetable > .thing.comment"),
    )
      .map((r) => oldRedditComment(r, depth + 1))
      .join("")
    if (replies) {
      html += `<blockquote>${replies}</blockquote>`
    }
  }

  return depth == 0 ? `<section>${html}</section><hr>` : `<div>${html}</div>`
}

/**
 * cleanOldReddit rebuilds an old.reddit.com post page: title, post
 * details, text, images, then comments as nested quotes.
 *
 * @param {Document} doc page copy
 * @returns {string | null} HTML, or null when the page isn't a post
 */
function cleanOldReddit(doc) {
  const post = doc.querySelector(
    "#siteTable > .thing.link, #siteTable .thing.link",
  )
  if (!post) return null

  const titleLink = post.querySelector("a.title")
  const title = titleLink
    ? (titleLink.textContent || "").trim()
    : (doc.title || "").trim()
  const author =
    post.getAttribute("data-author") || text(post, ".tagline .author")
  const sub =
    post.getAttribute("data-subreddit") || text(doc, ".redditname a") || ""
  const time = post.querySelector(".tagline time")
  const date = time ? formatDate(time.getAttribute("datetime") || "") : ""
  const score = oldRedditScore(post)
  const comments = text(post, "a.comments")

  const meta = [
    sub && `r/${escapeHTML(sub)}`,
    author && `u/${escapeHTML(author)}`,
    score && escapeHTML(score),
    comments && escapeHTML(comments),
    date && escapeHTML(date),
  ]
    .filter(Boolean)
    .join(" · ")

  let html = `<h1>${escapeHTML(title)}</h1><p>${meta}</p>`

  // Link posts: show where the post points, when it's off Reddit.
  if (titleLink) {
    try {
      const u = new URL(titleLink.getAttribute("href") || "", doc.baseURI)
      if (!/(^|\.)reddit\.com$|(^|\.)redd\.it$/.test(u.hostname)) {
        html += `<p>Link: <a href="${escapeHTML(u.href)}">${escapeHTML(u.href)}</a></p>`
      }
    } catch (e) {
      // ignore bad links
    }
  }

  // Post text.
  const self = post.querySelector(".expando .usertext-body .md")
  if (self) {
    html += self.innerHTML
  }

  // Post images, once each, in page order. Gallery thumbnails and
  // full-size copies share a path, so compare without the query and keep
  // the widest copy (from the "width" URL parameter).
  /** @type {Map<string, {src: string, width: number}>} */
  const images = new Map()
  for (const img of post.querySelectorAll(".expando img, .media-preview img")) {
    const src = img.getAttribute("src") || ""
    if (!src || src.startsWith("data:")) continue
    const key = src.split("?")[0]
    let width = 0
    try {
      width = parseInt(new URL(src, doc.baseURI).searchParams.get("width"), 10)
    } catch (e) {
      // ignore bad URLs
    }
    width = isNaN(width) ? 0 : width
    const prev = images.get(key)
    if (!prev || width > prev.width) {
      images.set(key, {src, width})
    }
  }
  for (const {src} of images.values()) {
    html += `<figure><img src="${escapeHTML(src)}" alt=""></figure>`
  }

  // Comments.
  const top = Array.from(
    doc.querySelectorAll(".commentarea > .sitetable > .thing.comment"),
  )
  if (top.length > 0) {
    html += "<h2>Comments</h2>"
    html += top.map((c) => oldRedditComment(c, 0)).join("")
  }

  return `<html><head><title>${escapeHTML(title)}</title></head><body><article>${html}</article></body></html>`
}

/** @type {Array<{test: (host: string) => boolean, clean: (doc: Document) => string | null}>} */
const cleaners = [
  {
    test: (host) => host == "old.reddit.com",
    clean: cleanOldReddit,
  },
]

/**
 * cleanForSite runs the cleaner for the page's site, if there is one.
 *
 * @param {string} pageURL page URL
 * @param {string} html page copy
 * @returns {string | null} cleaned HTML, or null to keep the page as is
 */
export function cleanForSite(pageURL, html) {
  let host
  try {
    host = new URL(pageURL).hostname
  } catch (e) {
    return null
  }
  const cleaner = cleaners.find((c) => c.test(host))
  if (!cleaner) return null

  const doc = new DOMParser().parseFromString(html, "text/html")
  // Resolve relative links against the page.
  const base = doc.createElement("base")
  base.setAttribute("href", pageURL)
  doc.head.prepend(base)

  try {
    return cleaner.clean(doc)
  } catch (e) {
    console.error(e)
    return null
  }
}
