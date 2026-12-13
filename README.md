# Readeck + Screenshot (unofficial fork)

Fork of the official Readeck browser extension that adds a full-page screenshot to the end of each saved page. Not affiliated with Readeck.

## Install

Install this extension in Chrome from a downloaded zip. Takes about 3 minutes.

Before you start:

- Chrome on a desktop computer. Check: open `chrome://version`.
- A Readeck server you can sign in to.

Steps:

1. Open the [latest release](https://github.com/Common-People-Code/readeck-screenshot-extension/releases/latest).
2. Under **Assets**, download `readeck-screenshot-extension-<version>.zip`.
3. Unzip it. You get a folder named `Readeck Screenshot Extension`.
4. Move that folder somewhere it can stay, such as your Documents folder. Chrome loads the extension from it every time it starts, so don't delete it.
5. Open `chrome://extensions`.
6. Turn on **Developer mode** (top right).
7. Click **Load unpacked** and pick the `Readeck Screenshot Extension` folder.
8. If you also have the official Readeck extension, turn it off so you don't click the wrong icon.
9. The settings page opens. Enter your Readeck server URL and sign in.
10. Pin it: click the puzzle-piece icon, then the pin next to **Readeck + Screenshot**.

Check that it worked:

- `chrome://extensions` lists **Readeck + Screenshot**.
- Save a long article with **Add a full-page screenshot** checked. In Readeck, the end of the article shows a divider line, then the screenshot.

Update to a new version:

1. Download the new zip from the [latest release](https://github.com/Common-People-Code/readeck-screenshot-extension/releases/latest).
2. Unzip it and replace the old `Readeck Screenshot Extension` folder with the new one, in the same place.
3. In `chrome://extensions`, click the reload arrow on **Readeck + Screenshot**.

Chrome doesn't update unpacked extensions by itself. Your Readeck login is kept when you update this way.

| Problem | Cause | Fix |
|---|---|---|
| "Manifest file is missing or unreadable" | You picked the folder above the right one | Pick the folder that has `manifest.json` directly inside it. |
| The extension disappeared after a restart | The folder was moved or deleted | Put the folder back and repeat steps 5–7. |
| "Saved without a screenshot" in the popup | The capture failed | Click the extension icon (not the keyboard shortcut) and try again. Don't scroll or switch tabs while it says "Taking full-page screenshot". |
| Readeck saves only part of the page, shows "content script error", or drops the screenshot | Readeck's own handling for that site replaces what you saw (Reddit does this) | Check **Save the page as shown** before saving. It starts checked on reddit.com. It keeps the whole page, menus and comments included. On old.reddit.com the extension tidies the page itself: post, images, and comments only. |

## Make a release

For maintainers. Pushing a tag that starts with `v` builds the zip and attaches it to a new GitHub release.

```
git tag v2.6.3-screenshot.1
git push origin v2.6.3-screenshot.1
```

The build runs in GitHub Actions (`.github/workflows/release.yml`). The release shows up on the Releases page in about 2 minutes.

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
