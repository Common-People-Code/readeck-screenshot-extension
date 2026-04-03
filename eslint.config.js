// SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

const eslint = require("@eslint/js")
const globals = require("globals")
const prettier = require("eslint-plugin-prettier/recommended")
const jsdoc = require("eslint-plugin-jsdoc")
const svelte = require("eslint-plugin-svelte")
const {defineConfig} = require("eslint/config")

module.exports = defineConfig([
  {
    files: ["*.js"],
    extends: [eslint.configs.recommended, prettier],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ["src/**/*.js"],
    extends: [
      eslint.configs.recommended,
      prettier,
      ...svelte.configs["flat/prettier"],
      jsdoc.configs["flat/recommended"],
    ],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        ...globals.browser,
      },
    },
    rules: {
      "no-console": ["error", {allow: ["error"]}],
      "no-debugger": process.env.NODE_ENV === "production" ? "warn" : "off",

      "no-unused-vars": [
        "error",
        {
          destructuredArrayIgnorePattern: "^_",
          caughtErrors: "none",
        },
      ],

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
    },
  },
  {
    files: ["src/ui/*.js"],
    extends: [eslint.configs.recommended, prettier],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
    },
  },
])
