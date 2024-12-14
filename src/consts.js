// SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only
"use strict"

export const htmlTypes = ["text/html", "application/xhtml+xml"]

export const textTypes = ["text/plain"]

export const imageTypes = [
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/x-icon",
  "image/jpeg",
  "image/png",
  "image/tiff",
  "image/webp",
  "image/svg+xml",
]

export const allowedTypes = htmlTypes.concat(textTypes, imageTypes)

export const allowedSchemes = ["http:", "https:"]
