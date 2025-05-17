// SPDX-FileCopyrightText: © 2025 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"
import browser from "webextension-polyfill"

browser.runtime
  .sendMessage({
    type: "ping",
    from: window.location.href,
  })
  .catch(() => {})
  .then((r) => {
    if (r === true) {
      const e = document.createElement("meta")
      e.setAttribute("name", "x-readeck-extension")
      e.setAttribute("content", "installed")
      document.querySelector("head").appendChild(e)
    }
  })
