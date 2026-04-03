#!/usr/bin/make

# SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
#
# SPDX-License-Identifier: GPL-3.0-only

-include .makerc

ADDON := ./addon
SRC := ./src
FIREFOX_PROFILE := ./profile.firefox
CHROME_PROFILE := ./profile.chrome
SAFARI_PROJECT := ./safari
START_URL := https://longreads.com/

CHROME_CMD := $(shell command -v chrome || command -v chromium || command -v chromium-browser)

ESLINT  := npx eslint
GULP := npx gulp
PRETTIER := npx prettier
WEB_EXT := npx web-ext

.PHONY: all
all: clean lint source-build

.PHONY: lint
lint: source-lint source-build moz-lint

.PHONY: clean
clean:
	rm -f $(ADDON)/manifest.json
	rm -rf $(ADDON)/dist

.PHONY: release
release: export NODE_ENV=production
release: all
	${MAKE} release-firefox
	${MAKE} release-chrome
	${MAKE} release-sources

.PHONY: source-lint
source-lint:
	$(PRETTIER) -c *.js src
	$(ESLINT) *.js src

.PHONY: source-build
source-build:
	$(GULP)

.PHONY: source-watch
source-watch:
	$(GULP) watch

.PHONY: webext-run-firefox
webext-run-firefox:
	test -d $(FIREFOX_PROFILE) || mkdir $(FIREFOX_PROFILE)
	$(WEB_EXT) run -s $(ADDON) -p $(FIREFOX_PROFILE) \
		--keep-profile-changes \
		--devtools \
		--url $(START_URL)

.PHONY: webext-run-android
webext-run-android:
	$(WEB_EXT) run -s $(ADDON) \
		--target firefox-android \
		--adb-device $(ANDROID_DEVICE)

.PHONY: webext-run-chrome
webext-run-chrome:
	test -d $(CHROME_PROFILE) || mkdir $(CHROME_PROFILE)
	$(WEB_EXT) run -s $(ADDON) \
		--chromium-profile $(CHROME_PROFILE) \
		--chromium-binary $(CHROME_CMD) \
		--target chromium \
		--keep-profile-changes \
		--browser-console \
		--url $(START_URL)

.PHONY: moz-run
moz-run: source-build
	${MAKE} -j2 source-watch webext-run-firefox

.PHONY: moz-lint
moz-lint:
	$(WEB_EXT) lint -s $(ADDON)

.PHONY: chrome-run
chrome-run: export TARGET_BROWSER=chrome
chrome-run: source-build
	${MAKE} -j2 source-watch webext-run-chrome

.PHONY: release-sources
release-sources:
	test -d web-ext-artifacts || mkdir web-ext-artifacts
	set -e ;\
	dest=$(shell echo 'let x = require("./addon/manifest.json"); console.log(x.name + "-" + x.version)' | node -) ;\
	git archive --format zip \
		--output web-ext-artifacts/$$dest-sources.zip \
		$(shell git rev-parse --abbrev-ref HEAD) \
		. ":!./screenshots/"

.PHONY: release-firefox
release-firefox: export NODE_ENV=production
release-firefox: clean source-lint source-build moz-lint
	test -d web-ext-artifacts || mkdir web-ext-artifacts
	set -e ;\
	dest=$(shell echo 'let x = require("./addon/manifest.json"); console.log(x.name + "-" + x.version)' | node -) ;\
	unset WEB_EXT_FIREFOX_BINARY WEB_EXT_API_KEY WEB_EXT_API_SECRET ;\
	$(WEB_EXT) build -s $(ADDON) \
	--filename $$dest-firefox.zip \
	--overwrite-dest

.PHONY: release-chrome
release-chrome: export NODE_ENV=production
release-chrome: export TARGET_BROWSER=chrome
release-chrome: clean source-lint source-build
	test -d web-ext-artifacts || mkdir web-ext-artifacts
	set -e ;\
	dest=$(shell echo 'let x = require("./addon/manifest.json"); console.log(x.name + "-" + x.version)' | node -) ;\
	(cd $(ADDON) && zip -qr -9 -X ../web-ext-artifacts/$$dest-chrome.zip .) ;\
	echo "web-ext-artifacts/$$dest-chrome.zip writen"

.PHONY: safari-build
safari-build: export NODE_ENV=production
safari-build: export TARGET_BROWSER=safari
safari-build: clean source-lint source-build

.PHONY: safari-convert
safari-convert: safari-build
	xcrun safari-web-extension-converter "$(ADDON)" \
		--project-location "$(SAFARI_PROJECT)" \
		--app-name "Readeck" \
		--bundle-identifier "com.readeck.extension"
