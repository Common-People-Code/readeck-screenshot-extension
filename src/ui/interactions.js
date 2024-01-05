// SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

const plugin = require("tailwindcss/plugin")

module.exports = plugin(function ({addVariant, config, e}) {
  addVariant("hf", ["&:hover", "&:focus"])
  addVariant("group-hfw", [
    ":merge(.group):hover &",
    ":merge(.group):focus &",
    ":merge(.group):focus-within &",
  ])
})
