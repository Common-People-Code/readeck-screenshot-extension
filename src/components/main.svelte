<script>
  // SPDX-FileCopyrightText: © 2024 Olivier Meunier <olivier@neokraft.net>
  //
  // SPDX-License-Identifier: GPL-3.0-only
  "use strict"

  import {derived} from "svelte/store"
  import {tabItems, currentId, States} from "../lib/tabs"

  import CurrentTab from "./tabs-current.svelte"
  import TabStatus from "./tabs-status.svelte"

  $: isActive = derived($tabItems, (items) => {
    return items.some((x) => x.state > States.Initial)
  })
</script>

<div class="flex flex-col h-full">
  <div class="grow overflow-y-auto px-3">
    {#if !!$currentId}
      <CurrentTab id="{$currentId}"></CurrentTab>
    {/if}
  </div>

  {#if $isActive}
    <div class="flex flex-col gap-2 px-3 py-3 border-t">
      {#each $tabItems as item}
        <TabStatus store="{item}"></TabStatus>
      {/each}
    </div>
  {/if}
</div>
