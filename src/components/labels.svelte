<script>
  // SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
  //
  // SPDX-License-Identifier: GPL-3.0-only
  "use strict"

  import "boxicons/svg/solid/bxs-x-circle.svg"

  export let labels = []
  export let disabled = false

  let label
  let labelElement

  /**
   * addLabel adds a label to the list.
   *
   * @param {Event} evt Event
   */
  function addLabel(evt) {
    evt.preventDefault()
    if (!label || label.trim() == "") {
      return
    }

    labels = [...labels, label.trim()]
      .filter((v, i, self) => {
        return self.indexOf(v) === i
      })
      .toSorted()
    label = ""
    labelElement.focus()
  }

  /**
   * removeLabel removes a label from the list.
   *
   * @param {string} label Label to remove
   */
  function removeLabel(label) {
    labels = labels.filter((v) => v != label)
    labelElement.focus()
  }
</script>

<form on:submit="{addLabel}" class="">
  <ul class="inline mb-2">
    {#each labels as label}
      <li
        class="inline-flex items-center text-sm bg-gray-100 py-1 px-1.5 mr-1 mb-1 border rounded-md">
        {label}
        <button
          type="button"
          disabled="{disabled}"
          class="ml-1 fill-gray-600 enabled:hf:fill-red-700 rounded-full"
          on:click="{() => removeLabel(label)}">
          <span class="h-4 w-4">
            <icon-bxs-x-circle></icon-bxs-x-circle>
          </span>
        </button>
      </li>
    {/each}
  </ul>
  <p class="flex gap-1 group">
    <input
      type="text"
      id="label"
      size="10"
      disabled="{disabled}"
      bind:value="{label}"
      bind:this="{labelElement}"
      placeholder="Add a label"
      class="form-input flex-grow" />
    <button
      type="submit"
      disabled="{disabled}"
      class="btn text-sm whitespace-nowrap font-normal bg-gray-200 enabled:group-hfw:bg-primary enabled:hf:bg-primary-dark"
      >Add label</button>
  </p>
</form>
