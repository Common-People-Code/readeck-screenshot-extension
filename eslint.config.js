// SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

const recommended = require("eslint-plugin-prettier/recommended")

module.exports = [
  recommended,
  {
    languageOptions: {
      ecmaVersion: 2019,
      sourceType: "module",
    },
    rules: {
      "no-console": ["error", {allow: ["error"]}],
      "no-debugger": process.env.NODE_ENV === "production" ? "warn" : "off",

      quotes: ["error", "double", {avoidEscape: true}],
      semi: ["error", "never"],
      "comma-dangle": [
        "error",
        {
          arrays: "always-multiline",
          objects: "always-multiline",
          imports: "always-multiline",
          exports: "always-multiline",
          functions: "always-multiline",
        },
      ],
      "comma-spacing": ["error", {before: false, after: true}],
      indent: ["error", 2, {SwitchCase: 1}],
    },
  },
]
