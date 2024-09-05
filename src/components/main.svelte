<script>
  // SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>
  //
  // SPDX-License-Identifier: GPL-3.0-only
  "use strict"

  import {get} from "svelte/store"
  import {tabItems, currentId} from "../lib/tabs"

  import CurrentTab from "./tabs-current.svelte"
  import TabStatus from "./tabs-status.svelte"
</script>

<div class="flex flex-col h-screen">
  <div class="grow">
    {#if !!$currentId}
      <CurrentTab id="{$currentId}"></CurrentTab>
    {/if}
  </div>

  <div class="border-top mt-4 pt-4">
    {#each $tabItems as item}
      <TabStatus store="{item}"></TabStatus>
    {/each}
  </div>
</div>
