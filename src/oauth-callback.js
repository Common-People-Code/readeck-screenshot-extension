// SPDX-FileCopyrightText: © 2026 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"
import browser from "webextension-polyfill"

const params = Object.fromEntries(
  new URLSearchParams(window.location.search).entries(),
)

browser.runtime.sendMessage({
  type: "oauth-redir",
  params: params,
})
