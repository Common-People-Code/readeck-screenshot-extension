// SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

"use strict"

function manifest(browser) {
  browser = browser || "firefox"
  let pkg = require("./package.json")

  const result = {
    manifest_version: 3,
    name: "readeck",
    version: pkg.version,
    description: pkg.description,
    author: `${pkg.author.name} <${pkg.author.email}>`,
    permissions: ["activeTab", "scripting", "storage"],
    host_permissions: ["http://*/*", "https://*/*"],
    background: {},
    content_scripts: [],
    content_security_policy: {
      extension_pages: "script-src 'self'",
    },
    action: {
      default_title: "Readeck",
      default_icon: {
        48: "icon48.png",
      },
      default_area: "navbar",
    },
    commands: setCommands(browser, {
      save: {
        description: "Save the current page to Readeck",
        suggested_key: {
          default: "Alt+Shift+W",
        },
      },
    }),
    icons: {
      48: "icon48.png",
      96: "icon96.png",
    },
  }

  switch (browser) {
    case "firefox":
      result.background.scripts = ["dist/background.js"]
      result.browser_specific_settings = {
        gecko: {
          id: "readeck@readeck.com",
          strict_min_version: "115.0",
        },
        gecko_android: {
          strict_min_version: "115.0",
        },
      }
      result.sidebar_action = {
        default_title: "Readeck",
        default_icon: {
          48: "icon48.png",
        },
        default_panel: "sidebar/index.html",
      }
      break
    case "chrome":
      result.background.service_worker = "dist/background.js"
      result.permissions.push("sidePanel")
      result.side_panel = {
        default_path: "sidebar/index.html",
      }
      break
  }

  return result
}

function setCommands(browser, commands) {
  const action = {
    description: "Toggle Readeck",
    suggested_key: {
      default: "Alt+Shift+R",
    },
  }

  switch (browser) {
    case "firefox":
      return {_execute_sidebar_action: action, ...commands}
    case "chrome":
      return {_execute_action: action, ...commands}
  }
}

module.exports = manifest
