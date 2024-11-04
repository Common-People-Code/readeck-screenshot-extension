<!-- 
SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>

SPDX-License-Identifier: GPL-3.0-only
-->
<svelte:options immutable={true} />

<script context="module">
  const icons = {
    "archive-off": require("boxicons/svg/regular/bx-archive.svg"),
    "archive-on": require("boxicons/svg/solid/bxs-archive.svg"),
    "close-circle": require("boxicons/svg/solid/bxs-x-circle.svg"),
    close: require("boxicons/svg/regular/bx-x.svg"),
    "chevron-down": require("boxicons/svg/regular/bx-chevron-down.svg"),
    "chevron-up": require("boxicons/svg/regular/bx-chevron-up.svg"),
    "favorite-off": require("boxicons/svg/regular/bx-heart.svg"),
    "favorite-on": require("boxicons/svg/solid/bxs-heart.svg"),
    info: require("boxicons/svg/regular/bx-info-circle.svg"),
  }
</script>

<script>
  "use strict"
  import {onMount} from "svelte"

  export let name
  let className = ""
  let container

  export {className as class}

  onMount(() => {
    const icon = new DOMParser().parseFromString(icons[name], "image/svg+xml")
    container.appendChild(icon.firstChild)
  })

  $: {
    if (name && container) {
      container.removeChild(container.firstChild)
      const icon = new DOMParser().parseFromString(icons[name], "image/svg+xml")
      container.appendChild(icon.firstChild)
    }
  }
</script>

{#if icons[name] === undefined}
  <span class="text-red-600">--missing-icon--</span>
{:else}
  <span
    class="inline leading-none relative h-[1em] top-[-0.08em] [&_svg]:inline [&_svg]:h-[1em] [&_svg]:w-[1em] {className}"
    bind:this={container}>
  </span>
{/if}
