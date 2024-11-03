<!-- 
SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>

SPDX-License-Identifier: GPL-3.0-only
-->
<svelte:options immutable={true} />

<script context="module">
  const icons = {
    info: require("boxicons/svg/regular/bx-info-circle.svg"),
    "close-circle": require("boxicons/svg/solid/bxs-x-circle.svg"),
    close: require("boxicons/svg/regular/bx-x.svg"),
    "chevron-down": require("boxicons/svg/regular/bx-chevron-down.svg"),
    "chevron-up": require("boxicons/svg/regular/bx-chevron-up.svg"),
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
</script>

{#if icons[name] === undefined}
  <span class="text-red-600">--missing-icon--</span>
{:else}
  <span
    class="inline leading-none relative h-[1em] top-[-0.08em] [&_svg]:inline [&_svg]:h-[1em] [&_svg]:w-[1em] {className}"
    bind:this={container}>
  </span>
{/if}
