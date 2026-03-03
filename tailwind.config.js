// SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only

const colors = require("tailwindcss/colors")
const {addDynamicIconSelectors} = require("@iconify/tailwind")

const palette = {
  blue: {
    50: "#F2FBFC",
    100: "#E3F8FA",
    200: "#BDEAF0",
    300: "#97DBE6",
    400: "#55C1D4",
    500: "#1ba1bf",
    600: "#178DAD",
    700: "#0E6A8F",
    800: "#094E73",
    900: "#053657",
    950: "#021F38",
  },
  orange: {
    50: "#fff9eb",
    100: "#ffefc6",
    200: "#ffdd88",
    300: "#ffcb5c",
    400: "#ffae20",
    500: "#f98a07",
    600: "#dd6402",
    700: "#b74406",
    800: "#94330c",
    900: "#7a2c0d",
    950: "#461402",
  },
  red: {
    50: "#fef4f6",
    100: "#fce2e7",
    200: "#f8bdc8",
    300: "#f498a9",
    400: "#f0738a",
    500: "#ed4e6b",
    600: "#e9294c",
    700: "#d31638",
    800: "#a0112b",
    900: "#6d0b1d",
    950: "#540916",
  },
  gray: {
    50: "#fdfcfc",
    100: "#f8f7f6",
    200: "#ded9d3",
    300: "#c0b4aa",
    400: "#a7978b",
    500: "#968273",
    600: "#81695f",
    700: "#69544f",
    800: "#594946",
    900: "#4c3f3d",
    950: "#291f1f",
  },
}

const colorVar = (name) => {
  return ({opacityValue}) => {
    if (opacityValue) {
      return `rgb(var(--color-${name}) / ${opacityValue})`
    }
    return `rgb(var(--color-${name}))`
  }
}

const varPalette = (name) => {
  return [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].reduce(
    (acc, cur) => {
      acc[cur] = colorVar(`${name}-${cur}`)
      return acc
    },
    {},
  )
}

module.exports = {
  content: ["addon/**/*.html", "src/**/*"],
  theme: {
    colors: {
      inherit: "inherit",
      transparent: "transparent",
      current: "currentColor",
      black: colorVar("black"),
      white: colorVar("white"),
      app: {
        bg: colorVar("app-bg"),
        fg: colorVar("app-fg"),
      },
      gray: {
        ...varPalette("gray"),
        light: colorVar("gray-light"),
        dark: colorVar("gray-dark"),
      },
      red: varPalette("red"),
      green: varPalette("green"),
      blue: varPalette("blue"),
      yellow: varPalette("yellow"),
      primary: {
        ...varPalette("blue"),
        DEFAULT: colorVar("primary"),
        light: colorVar("primary-light"),
        dark: colorVar("primary-dark"),
      },
    },
  },

  plugins: [require("./src/ui/interactions"), addDynamicIconSelectors()],
}
