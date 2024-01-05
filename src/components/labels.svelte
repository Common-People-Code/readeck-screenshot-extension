<script>
  // SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>
  //
  // SPDX-License-Identifier: GPL-3.0-only
  "use strict"

  export let labels = []
  let label
  let labelElement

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
          class="ml-1 fill-gray-600 hf:fill-red-700 rounded-full"
          on:click="{() => removeLabel(label)}">
          <span class="h-4 w-4">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              ><path
                d="M12 2C6.486 2 2 6.486 2 12s4.486 10 10 10 10-4.486 10-10S17.514 2 12 2zm4.207 12.793-1.414 1.414L12 13.414l-2.793 2.793-1.414-1.414L10.586 12 7.793 9.207l1.414-1.414L12 10.586l2.793-2.793 1.414 1.414L13.414 12l2.793 2.793z"
              ></path
              ></svg>
          </span>
        </button>
      </li>
    {/each}
  </ul>
  <p class="flex gap-2 group">
    <input
      type="text"
      id="label"
      size="20"
      bind:value="{label}"
      bind:this="{labelElement}"
      placeholder="Add a label"
      class="flex-grow p-2 w-full border rounded hf:border-primary" />
    <button
      type="submit"
      class="whitespace-nowrap bg-gray-200 text-white group-hfw:bg-primary text-sm p-2 rounded"
      >Add label</button>
  </p>
</form>
