# Readeck + Screenshot (unofficial fork)

Fork of the official Readeck browser extension that adds a full-page screenshot to the end of each saved page. Not affiliated with Readeck.

# Readeck Browser Extension

[![License: GPL v3](https://img.shields.io/badge/License-GPL_v3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0)
[![Download For Firefox](https://img.shields.io/badge/firefox-download-FF7139?logo=firefoxbrowser&logoColor=white)](https://addons.mozilla.org/en-US/firefox/addon/readeck/)
[![Download For Chrome](https://img.shields.io/badge/chrome-download-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/readeck/jnmcpmfimecibicbojhopfkcbmkafhee)

[Readeck](https://codeberg.org/readeck/readeck) is a simple web application that lets you save the precious readable content of web pages you like and want to keep forever. \
See it as a bookmark manager and a read later tool.

More information on [https://codeberg.org/readeck/readeck](https://codeberg.org/readeck/readeck)

This is the browser extension that lets you save pages directly from your browser.

![](./screenshots/main.webp)

## Features

### Send the content as you see it

Sometimes, Readeck can't directly save an article. There can be many reasons for that; the service is blocked by a website or it's a subscription only website.

The extension solves these issues by sending the full content of the page you want to save, including images.

### Select content

In other occasions, you might need to save only a specific part of a page. If you select some text and click on the Readeck button, only the selected part will be sent to Readeck. \
You can even save multiple selections at once!

## Installation

### Firefox

You can install the Readeck Extension from the [Mozilla Addon Repository](https://addons.mozilla.org/en-US/firefox/addon/readeck/).

### Chrome, Chromium

You can install the Readeck Extention from the [Chrome Web Store](https://chromewebstore.google.com/detail/readeck/jnmcpmfimecibicbojhopfkcbmkafhee).

## Development

After checking out the repository, you need to download all dependencies:

```
npm ci
```

Then you can run the extension in either Firefox or Chrome depending on your preference:

```
make moz-run
```

```
make chrome-run
```

### Safari

Safari uses Apple's web extension converter.

In Safari, you need to go in: **Settings > Developer > Allow unsigned extensions**.
Convert the built extension into an Xcode project:

```
make safari-convert
```

After Xcode opens, select the target app (macOS or iOS) and run the project.
Allow the extension in **Settings > Extensions > Readeck**.
