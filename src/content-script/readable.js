// SPDX-FileCopyrightText: Copyright (c) 2010 Arc90 Inc
//
// SPDX-License-Identifier: Apache-2.0

/*
 * This code is heavily based on Arc90's readability.js (1.7.1) script
 * available at: http://code.google.com/p/arc90labs-readability
 */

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
 * shouldCheckURI returns true if the URL can be checked for reader mode.
 * source: https://github.com/mozilla/gecko-dev/blob/master/toolkit/components/reader/Readerable.js
 *
 * @param {URL} uri
 * @returns {bool}
 */
export function shouldCheckURI(uri) {
  if (!["http:", "https:"].includes(uri.protocol)) {
    return false
  }

  if (uri.pathname == "/") {
    return false
  }

  if (blockedHosts.some((h) => uri.host.endsWith(h))) {
    // Allow github on non-project pages
    if (
      uri.host == "github.com" &&
      !uri.pathname.includes("/projects") &&
      !uri.pathname.includes("/issues")
    ) {
      return true
    }
    return false
  }

  return true
}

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

/**
 * Decides whether or not the document is reader-able without parsing the whole thing.
 * @param {Object} options Configuration object.
 * @param {number} [options.minContentLength=140] The minimum node content length used to decide if the document is readerable.
 * @param {number} [options.minScore=20] The minumum cumulated 'score' used to determine if the document is readerable.
 * @param {Function} [options.visibilityChecker=isNodeVisible] The function used to determine if a node is visible.
 * @return {boolean} Whether or not we suspect Readability.parse() will suceeed at returning an article object.
 */
export function isProbablyReaderable(doc, options = {}) {
  if (!(doc instanceof HTMLDocument)) {
    return false
  }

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
