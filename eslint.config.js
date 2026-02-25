// SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

const prettier = require("eslint-plugin-prettier/recommended")
const jsdoc = require("eslint-plugin-jsdoc")
const svelte = require("eslint-plugin-svelte")

module.exports = [
  prettier,
  ...svelte.configs["flat/prettier"],
  jsdoc.configs["flat/recommended"],
  {
    languageOptions: {
      ecmaVersion: "latest",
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

      "jsdoc/tag-lines": 0,
      "jsdoc/require-description": 1,
      "jsdoc/reject-any-type": "off",
      "jsdoc/reject-function-type": "off",
      "jsdoc/no-undefined-types": [
        "error",
        {
          definedTypes: [
            "Document",
            "Event",
            "FocusEvent",
            "KeyboardEvent",
            "Element",
            "Node",
            "NodeListOf",
            "HTMLElement",
            "HTMLImageElement",
            "ShadowRoot",
            "SVGSVGElement",
            "HTMLObjectElement",
            "HTMLCanvasElement",
            "InputEvent",
            "MouseEvent",
            "URL",
          ],
        },
      ],
    },
  },
]
