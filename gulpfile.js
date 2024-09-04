// SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
//
// SPDX-License-Identifier: GPL-3.0-only
"use strict"

const fs = require("fs")
const path = require("path")

const gulp = require("gulp")
const gulpEsbuild = require("gulp-esbuild")
const gulpHeader = require("gulp-header")
const gulpPostcss = require("gulp-postcss")
const gulpRename = require("gulp-rename")

const sveltePlugin = require("esbuild-svelte")
const svgPlugin = require("./esbuild/esbuild-svg")
const DEST = path.resolve("./addon")

// REUSE-IgnoreStart
const LICENSE_HEADER = [
  "SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>",
  "",
  "SPDX-License-Identifier: GPL-3.0-only",
]
// REUSE-IgnoreEnd

function js_bundle(done) {
  const files = [
    //
    "src/main.js",
    "src/background.js",
    "src/content-script.js",
  ]

  files.map((x) => {
    return gulp
      .src(x)
      .pipe(
        gulpEsbuild({
          sourcemap: false,
          outfile: path.basename(x),
          bundle: true,
          format: "iife",
          platform: "browser",
          logLevel: "warning",
          metafile: false,
          minifyIdentifiers: process.env.NODE_ENV == "production",
          minifyWhitespace: process.env.NODE_ENV == "production",
          plugins: [
            sveltePlugin(),
            svgPlugin({
              customElement: true,
            }),
          ],
        }),
      )
      .pipe(gulpHeader("//" + LICENSE_HEADER.join("\n//") + "\n"))
      .pipe(gulp.dest(path.join(DEST, "dist")))
  })

  done()
}

function css_bundle() {
  const processors = [
    //
    require("./src/ui/palettes.js"),
    require("postcss-import"),
    require("tailwindcss"),
  ]
  if (process.env.NODE_ENV == "production") {
    processors.push(require("cssnano"))
  }

  return gulp
    .src(["src/ui/index.css"])
    .pipe(gulpRename("bundle.css"))
    .pipe(gulpPostcss(processors))
    .pipe(gulp.dest(path.join(DEST, "dist")))
}

function write_manifest(done) {
  let pkg = require("./package.json")
  let manifest = require("./webext-manifest.json")
  manifest.version = pkg.version
  manifest.description = pkg.description
  manifest.author = `${pkg.author.name} <${pkg.author.email}>`

  if (process.env.TARGET_BROWSER == "chrome") {
    manifest.background = {
      service_worker: manifest.background.scripts[0],
    }
  }

  let dest = path.join(DEST, "manifest.json")

  fs.writeFile(dest, JSON.stringify(manifest, null, "  ") + "\n", done)
}

function watch_js() {
  gulp.watch(
    [
      //
      "addon/action/*",
      "webext-manifest.json",
      "src/**/*",
    ],
    gulp.series(js_bundle),
  )
}

function watch_css() {
  gulp.watch(
    [
      //
      "addon/action/*",
      "src/**/*",
    ],
    gulp.series(css_bundle),
  )
}

const full_build = gulp.series(
  gulp.parallel(js_bundle, css_bundle),
  write_manifest,
)

exports.js = js_bundle
exports.css = css_bundle
exports.manifest = write_manifest
exports.watch = gulp.series(full_build, gulp.parallel(watch_js, watch_css))

exports.default = full_build
