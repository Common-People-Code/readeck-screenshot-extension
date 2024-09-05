// SPDX-FileCopyrightText: Copyright (c) Antoine Boulanger (https://github.com/ABXlink)
//
// SPDX-License-Identifier: ISC

// Source: https://github.com/nativew/esbuild-plugin-svg

const fs = require("fs")
const path = require("path")

const pluginSvg = (options = {}) => ({
  name: "svg",
  setup(build) {
    const {customElement = false, namespace = "icon"} = options
    const loader = customElement ? "js" : "text"

    build.onLoad({filter: /\.svg$/}, async (args) => {
      const fileName = path.basename(args.path, ".svg")
      let contents = await fs.promises.readFile(args.path, "utf8")

      if (customElement) {
        contents = `
					class SvgIcon extends HTMLElement {
						connectedCallback() {
							this.innerHTML = \`${contents}\`;
						}
					}
					window.customElements.define('${namespace ? `${namespace}-` : ""}${fileName}', SvgIcon);
					export default SvgIcon;
				`
      }

      return {contents, loader}
    })
  },
})

module.exports = pluginSvg
