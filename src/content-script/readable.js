// SPDX-FileCopyrightText: Copyright (c) 2010 Arc90 Inc
//
// SPDX-License-Identifier: Apache-2.0

/*
 * This code is heavily based on Arc90's readability.js (1.7.1) script
 * available at: http://code.google.com/p/arc90labs-readability
 */
"use strict"

import {imageTypes, textTypes} from "../consts"

var REGEXPS = {
  // NOTE: These two regular expressions are duplicated in
  // Readability.js. Please keep both copies in sync.
  unlikelyCandidates:
    /-ad-|ai2html|banner|breadcrumbs|combx|comment|community|cover-wrap|disqus|extra|footer|gdpr|header|legends|menu|related|remark|replies|rss|shoutbox|sidebar|skyscraper|social|sponsor|supplemental|ad-break|agegate|pagination|pager|popup|yom-remote/i,
  okMaybeItsACandidate: /and|article|body|column|content|main|shadow/i,
}

const blockedHosts = [
  "amazon.com",
  "github.com",
  "mail.google.com",
  "pinterest.com",
  "reddit.com",
  "twitter.com",
  "youtube.com",
  "app.slack.com",
]

/**
 * isArticle returns the result of isProbablyReaderable after performing some checks
 * on the document or its URL.
 *
 * Partialy based on Firefox code:
 * https://github.com/mozilla/gecko-dev/blob/master/toolkit/components/reader/Readerable.js
 *
 * @param {Document} doc HTML Document
 * @returns {boolean} true when Document may be an article
 */
export function isArticle(doc) {
  // text/plain and images can be saved
  if ([].concat(textTypes, imageTypes).includes(doc.contentType)) {
    return true
  }

  // Don't check non HTML documents
  if (!(doc instanceof HTMLDocument)) {
    return false
  }

  const {protocol, host, pathname} = doc.location

  // Non http(s) is not an article
  if (!["http:", "https:"].includes(protocol)) {
    return false
  }

  if (pathname == "/") {
    return false
  }

  const trimedHost = host.replace(/^www\./, "")
  if (blockedHosts.some((h) => trimedHost.endsWith(h))) {
    switch (trimedHost) {
      case "github.com":
        // Allow github on non-project pages
        if (pathname.includes("/projects") || pathname.includes("/issues")) {
          return false
        }
        break
      case "reddit.com":
        // A reddit post is ok
        if (pathname.includes("/comments/")) {
          return true
        }
        return false
      case "youtube.com":
        // Youtube videos are seen as articles
        if (pathname.startsWith("/watch")) {
          return true
        }
        break
      default:
        return false
    }
  }

  // Some other not blocked hosts
  switch (trimedHost) {
    case "ted.com":
      if (pathname.startsWith("/talks/")) {
        return true
      }
      break
  }

  return isProbablyReaderable(doc, (node) => {
    return node.clientHeight > 0 && node.clientWidth > 0
  })
}

/**
 * isNodeVisible returns true when a node is considered visible.
 *
 * @param {HTMLElement} node HTML Element
 * @returns {boolean} true when the node is visible
 */
function isNodeVisible(node) {
  // Have to null-check node.style and node.className.indexOf to deal with SVG and MathML nodes.
  return (
    (!node.style || node.style.display != "none") &&
    !node.hasAttribute("hidden") &&
    //check for "fallback-image" so that wikimedia math images are displayed
    (!node.hasAttribute("aria-hidden") ||
      node.getAttribute("aria-hidden") != "true" ||
      (node.className &&
        node.className.indexOf &&
        node.className.indexOf("fallback-image") !== -1))
  )
}

/* eslint-disable jsdoc/no-defaults */
/**
 * isProbablyReaderable decides whether or not the document is reader-able without parsing the whole thing.
 *
 * @param {Document} doc HTML document
 * @param {object} options Configuration object.
 * @param {number} [options.minContentLength=140] The minimum node content length used to decide if the document is readerable.
 * @param {number} [options.minScore=20] The minumum cumulated 'score' used to determine if the document is readerable.
 * @param {Function} [options.visibilityChecker=isNodeVisible] The function used to determine if a node is visible.
 * @returns {boolean} Whether or not we suspect Readability.parse() will suceeed at returning an article object.
 */
function isProbablyReaderable(doc, options = {}) {
  // For backward compatibility reasons 'options' can either be a configuration object or the function used
  // to determine if a node is visible.
  if (typeof options == "function") {
    options = {visibilityChecker: options}
  }

  var defaultOptions = {
    minScore: 20,
    minContentLength: 140,
    visibilityChecker: isNodeVisible,
  }
  options = Object.assign(defaultOptions, options)

  var nodes = doc.querySelectorAll("p, pre, article")

  // Get <div> nodes which have <br> node(s) and append them into the `nodes` variable.
  // Some articles' DOM structures might look like
  // <div>
  //   Sentences<br>
  //   <br>
  //   Sentences<br>
  // </div>
  var brNodes = doc.querySelectorAll("div > br")
  if (brNodes.length) {
    var set = new Set(nodes)
    ;[].forEach.call(brNodes, function (node) {
      set.add(node.parentNode)
    })
    nodes = Array.from(set)
  }

  var score = 0
  // This is a little cheeky, we use the accumulator 'score' to decide what to return from
  // this callback:
  return [].some.call(nodes, function (node) {
    if (!options.visibilityChecker(node)) {
      return false
    }

    var matchString = node.className + " " + node.id
    if (
      REGEXPS.unlikelyCandidates.test(matchString) &&
      !REGEXPS.okMaybeItsACandidate.test(matchString)
    ) {
      return false
    }

    if (node.matches("li p")) {
      return false
    }

    var textContentLength = node.textContent.trim().length
    if (textContentLength < options.minContentLength) {
      return false
    }

    score += Math.sqrt(textContentLength - options.minContentLength)

    if (score > options.minScore) {
      return true
    }
    return false
  })
}
