// SPDX-FileCopyrightText: Copyright (c) 2010 Arc90 Inc
//
// SPDX-License-Identifier: Apache-2.0

// This code is an extract of some of readability's functions

"use strict"

/*
eslint-disable
  jsdoc/check-param-names,
  jsdoc/check-tag-names,
  jsdoc/no-multi-asterisks,
  jsdoc/no-undefined-types,
  jsdoc/require-jsdoc,
  jsdoc/require-param,
  jsdoc/require-param-description,
  jsdoc/require-param-type,
  jsdoc/require-returns,
*/

const REGEXPS = {
  normalize: /\s{2,}/g,
  tokenize: /\W+/g,

  jsonLdArticleTypes:
    /^Article|AdvertiserContentArticle|NewsArticle|AnalysisNewsArticle|AskPublicNewsArticle|BackgroundNewsArticle|OpinionNewsArticle|ReportageNewsArticle|ReviewNewsArticle|Report|SatiricalArticle|ScholarlyArticle|MedicalScholarlyArticle|SocialMediaPosting|BlogPosting|LiveBlogPosting|DiscussionForumPosting|TechArticle|APIReference$/,
}

const HTML_ESCAPE_MAP = {
  lt: "<",
  gt: ">",
  amp: "&",
  quot: '"',
  apos: "'",
}

/**
 * Iterate over a NodeList, which doesn't natively fully implement the Array
 * interface.
 *
 * @param  {NodeList} nodeList The NodeList.
 * @param  {Function} fn       The iterate function.
 * @return void
 */
function _forEachNode(nodeList, fn) {
  Array.prototype.forEach.call(nodeList, fn)
}

/**
 * Iterate over a NodeList, return true if any of the provided iterate
 * function calls returns true, false otherwise.
 *
 * @param  {NodeList} nodeList The NodeList.
 * @param  {Function} fn       The iterate function.
 * @return Boolean
 */
function _someNode(nodeList, fn) {
  return Array.prototype.some.call(nodeList, fn)
}

/**
 * Concat all nodelists passed as arguments.
 *
 * @return ...NodeList
 * @return Array
 */
function _concatNodeLists() {
  var slice = Array.prototype.slice
  var args = slice.call(arguments)
  var nodeLists = args.map(function (list) {
    return slice.call(list)
  })
  return Array.prototype.concat.apply([], nodeLists)
}

function _getAllNodesWithTag(node, tagNames) {
  if (node.querySelectorAll) {
    return node.querySelectorAll(tagNames.join(","))
  }
  return [].concat.apply(
    [],
    tagNames.map(function (tag) {
      var collection = node.getElementsByTagName(tag)
      return Array.isArray(collection) ? collection : Array.from(collection)
    }),
  )
}

/**
 * Converts some of the common HTML entities in string to their corresponding characters.
 *
 * @param {string} str a string to unescape.
 * @return {string} string without HTML entity.
 */
function _unescapeHtmlEntities(str) {
  if (!str) {
    return str
  }

  var htmlEscapeMap = HTML_ESCAPE_MAP
  return str
    .replace(/&(quot|amp|apos|lt|gt);/g, function (_, tag) {
      return htmlEscapeMap[tag]
    })
    .replace(
      /&#(?:x([0-9a-z]{1,4})|([0-9]{1,4}));/gi,
      function (_, hex, numStr) {
        var num = parseInt(hex || numStr, hex ? 16 : 10)
        return String.fromCharCode(num)
      },
    )
}

/**
 * Unescape HTML entities from any string values in a object.
 * We use it for badly formatted JSON-LD values.
 *
 * @param {string} str Source object
 * @return {any} Result object with escaped strings
 */
function _unescapeJSONldValue(str) {
  return new DOMParser().parseFromString(str, "text/html").documentElement
    .textContent
}

/**
 * Get the inner text of a node - cross browser compatibly.
 * This also strips out any excess whitespace to be found.
 *
 * @param Element
 * @param Boolean normalizeSpaces (default: true)
 * @return string
 **/
function _getInnerText(e, normalizeSpaces) {
  normalizeSpaces =
    typeof normalizeSpaces === "undefined" ? true : normalizeSpaces
  var textContent = e.textContent.trim()

  if (normalizeSpaces) {
    return textContent.replace(REGEXPS.normalize, " ")
  }
  return textContent
}

// compares second text to first one
// 1 = same text, 0 = completely different text
// works the way that it splits both texts into words and then finds words that are unique in second text
// the result is given by the lower length of unique parts
function _textSimilarity(textA, textB) {
  var tokensA = textA.toLowerCase().split(REGEXPS.tokenize).filter(Boolean)
  var tokensB = textB.toLowerCase().split(REGEXPS.tokenize).filter(Boolean)
  if (!tokensA.length || !tokensB.length) {
    return 0
  }
  var uniqTokensB = tokensB.filter((token) => !tokensA.includes(token))
  var distanceB = uniqTokensB.join(" ").length / tokensB.join(" ").length
  return 1 - distanceB
}

/**
 * Get the article title
 *
 * @param {Document} doc HTML Document
 * @return string
 **/
function getArticleTitle(doc) {
  var curTitle = ""
  var origTitle = ""

  try {
    curTitle = origTitle = doc.title.trim()

    // If they had an element with id "title" in their HTML
    if (typeof curTitle !== "string")
      curTitle = origTitle = _getInnerText(doc.getElementsByTagName("title")[0])
  } catch (e) {
    /* ignore exceptions setting the title. */
  }

  var titleHadHierarchicalSeparators = false
  function wordCount(str) {
    return str.split(/\s+/).length
  }

  // If there's a separator in the title, first remove the final part
  if (/ [\|\-\\\/>»] /.test(curTitle)) {
    titleHadHierarchicalSeparators = / [\\\/>»] /.test(curTitle)
    curTitle = origTitle.replace(/(.*)[\|\-\\\/>»] .*/gi, "$1")

    // If the resulting title is too short (3 words or fewer), remove
    // the first part instead:
    if (wordCount(curTitle) < 3)
      curTitle = origTitle.replace(/[^\|\-\\\/>»]*[\|\-\\\/>»](.*)/gi, "$1")
  } else if (curTitle.indexOf(": ") !== -1) {
    // Check if we have an heading containing this exact string, so we
    // could assume it's the full title.
    var headings = _concatNodeLists(
      doc.getElementsByTagName("h1"),
      doc.getElementsByTagName("h2"),
    )
    var trimmedTitle = curTitle.trim()
    var match = _someNode(headings, function (heading) {
      return heading.textContent.trim() === trimmedTitle
    })

    // If we don't, let's extract the title out of the original title string.
    if (!match) {
      curTitle = origTitle.substring(origTitle.lastIndexOf(":") + 1)

      // If the title is now too short, try the first colon instead:
      if (wordCount(curTitle) < 3) {
        curTitle = origTitle.substring(origTitle.indexOf(":") + 1)
        // But if we have too many words before the colon there's something weird
        // with the titles and the H tags so let's just use the original title instead
      } else if (wordCount(origTitle.substr(0, origTitle.indexOf(":"))) > 5) {
        curTitle = origTitle
      }
    }
  } else if (curTitle.length > 150 || curTitle.length < 15) {
    var hOnes = doc.getElementsByTagName("h1")

    if (hOnes.length === 1) curTitle = _getInnerText(hOnes[0])
  }

  curTitle = curTitle.trim().replace(REGEXPS.normalize, " ")
  // If we now have 4 words or fewer as our title, and either no
  // 'hierarchical' separators (\, /, > or ») were found in the original
  // title or we decreased the number of words by more than 1 word, use
  // the original title.
  var curTitleWordCount = wordCount(curTitle)
  if (
    curTitleWordCount <= 4 &&
    (!titleHadHierarchicalSeparators ||
      curTitleWordCount !=
        wordCount(origTitle.replace(/[\|\-\\\/>»]+/g, "")) - 1)
  ) {
    curTitle = origTitle
  }

  return curTitle
}

/**
 * Try to extract metadata from JSON-LD object.
 * For now, only Schema.org objects of type Article or its subtypes are supported.
 * @return Object with any metadata that could be extracted (possibly none)
 */
function getJSONLD(doc) {
  var scripts = _getAllNodesWithTag(doc, ["script"])

  var metadata

  _forEachNode(scripts, function (jsonLdElement) {
    if (
      !metadata &&
      jsonLdElement.getAttribute("type") === "application/ld+json"
    ) {
      try {
        // Strip CDATA markers if present
        var content = jsonLdElement.textContent.replace(
          /^\s*<!\[CDATA\[|\]\]>\s*$/g,
          "",
        )
        var parsed = JSON.parse(content)
        if (
          !parsed["@context"] ||
          !parsed["@context"].match(/^https?\:\/\/schema\.org$/)
        ) {
          return
        }

        if (!parsed["@type"] && Array.isArray(parsed["@graph"])) {
          parsed = parsed["@graph"].find(function (it) {
            return (it["@type"] || "").match(REGEXPS.jsonLdArticleTypes)
          })
        }

        if (
          !parsed ||
          !parsed["@type"] ||
          !parsed["@type"].match(REGEXPS.jsonLdArticleTypes)
        ) {
          return
        }

        metadata = {}

        if (
          typeof parsed.name === "string" &&
          typeof parsed.headline === "string" &&
          parsed.name !== parsed.headline
        ) {
          // we have both name and headline element in the JSON-LD. They should both be the same but some websites like aktualne.cz
          // put their own name into "name" and the article title to "headline" which confuses Readability. So we try to check if either
          // "name" or "headline" closely matches the html title, and if so, use that one. If not, then we use "name" by default.

          var title = getArticleTitle(doc)
          var nameMatches = _textSimilarity(parsed.name, title) > 0.75
          var headlineMatches = _textSimilarity(parsed.headline, title) > 0.75

          if (headlineMatches && !nameMatches) {
            metadata.title = parsed.headline
          } else {
            metadata.title = parsed.name
          }
        } else if (typeof parsed.name === "string") {
          metadata.title = parsed.name.trim()
        } else if (typeof parsed.headline === "string") {
          metadata.title = parsed.headline.trim()
        }
        if (parsed.author) {
          if (typeof parsed.author.name === "string") {
            metadata.byline = parsed.author.name.trim()
          } else if (
            Array.isArray(parsed.author) &&
            parsed.author[0] &&
            typeof parsed.author[0].name === "string"
          ) {
            metadata.byline = parsed.author
              .filter(function (author) {
                return author && typeof author.name === "string"
              })
              .map(function (author) {
                return author.name.trim()
              })
              .join(", ")
          }
        }
        if (typeof parsed.description === "string") {
          metadata.excerpt = parsed.description.trim()
        }
        if (parsed.publisher && typeof parsed.publisher.name === "string") {
          metadata.siteName = parsed.publisher.name.trim()
        }
        if (parsed.keywords !== undefined && Array.isArray(parsed.keywords)) {
          metadata.keywords = parsed.keywords
        }
        return
      } catch (err) {
        console.error(err)
      }
    }
  })
  return metadata ? metadata : {}
}

/**
 * Attempts to get excerpt and byline metadata for the article.
 *
 * @param {Document} doc — HTML Document
 *
 * @return Object with optional "excerpt" and "byline" properties
 */
function getArticleMetadata(doc) {
  var metadata = {}
  var values = {}
  var metaElements = doc.getElementsByTagName("meta")

  // property is a space-separated list of values
  var propertyPattern =
    /\s*(dc|dcterm|og|twitter)\s*:\s*(author|creator|description|title|site_name)\s*/gi

  // name is a single value
  var namePattern =
    /^\s*(?:(dc|dcterm|og|twitter|weibo:(article|webpage))\s*[\.:]\s*)?(author|creator|description|keywords|title|site_name)\s*$/i

  // Find description tags.
  _forEachNode(metaElements, function (element) {
    var elementName = element.getAttribute("name")
    var elementProperty = element.getAttribute("property")
    var content = element.getAttribute("content")
    if (!content) {
      return
    }
    var matches = null
    var name = null

    if (elementProperty) {
      matches = elementProperty.match(propertyPattern)
      if (matches) {
        // Convert to lowercase, and remove any whitespace
        // so we can match below.
        name = matches[0].toLowerCase().replace(/\s/g, "")
        // multiple authors
        values[name] = content.trim()
      }
    }
    if (!matches && elementName && namePattern.test(elementName)) {
      name = elementName
      if (content) {
        // Convert to lowercase, remove any whitespace, and convert dots
        // to colons so we can match below.
        name = name.toLowerCase().replace(/\s/g, "").replace(/\./g, ":")
        values[name] = content.trim()
      }
    }
  })

  const jsonld = getJSONLD(doc)

  // Escape JSON-LD values
  for (let k of ["title", "byline", "excerpt", "siteName"]) {
    if (!!jsonld[k]) {
      jsonld[k] = _unescapeJSONldValue(jsonld[k])
    }
  }

  // get title
  metadata.title =
    jsonld.title ||
    values["dc:title"] ||
    values["dcterm:title"] ||
    values["og:title"] ||
    values["weibo:article:title"] ||
    values["weibo:webpage:title"] ||
    values["title"] ||
    values["twitter:title"]

  if (!metadata.title) {
    metadata.title = getArticleTitle(doc)
  }

  // get author
  metadata.byline =
    jsonld.byline ||
    values["dc:creator"] ||
    values["dcterm:creator"] ||
    values["author"]

  // get description
  metadata.excerpt =
    jsonld.excerpt ||
    values["dc:description"] ||
    values["dcterm:description"] ||
    values["og:description"] ||
    values["weibo:article:description"] ||
    values["weibo:webpage:description"] ||
    values["description"] ||
    values["twitter:description"]

  // get site name
  metadata.siteName = jsonld.siteName || values["og:site_name"]

  // in many sites the meta value is escaped with HTML entities,
  // so here we need to unescape it
  metadata.title = _unescapeHtmlEntities(metadata.title)
  metadata.byline = _unescapeHtmlEntities(metadata.byline)
  metadata.excerpt = _unescapeHtmlEntities(metadata.excerpt)
  metadata.siteName = _unescapeHtmlEntities(metadata.siteName)

  // get keywords
  metadata.keywords =
    jsonld.keywords ||
    ((values["keywords"] || "").split(/\s*,\s*/) || []).filter(
      (x) => x.trim() != "",
    )

  return metadata
}

module.exports = {
  getArticleMetadata,
}
