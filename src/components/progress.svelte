<script>
  // SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
  //
  // SPDX-License-Identifier: GPL-3.0-only

  "use strict"

  export let progress = 0

  // for some reason a bind is needed for the
  // inline style to apply
  let p
</script>

<div class="w-full rounded-full bg-gray-400">
  <div
    bind:this="{p}"
    class="h-4 rounded-full bg-yellow-500"
    style:width="{progress}%">
  </div>
</div>
