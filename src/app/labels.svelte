<!-- 
SPDX-FileCopyrightText: © 2023 Olivier Meunier <olivier@neokraft.net>

SPDX-License-Identifier: GPL-3.0-only
-->
<script>
  "use strict"

  /** @type {Array<string>} Label list */
  export let labels = []

  /** @type {Array<string>} Existing labels for autocomplete */
  export let options = []

  /** @type {boolean} The element is disabled */
  export let disabled = false

  /** @type {string} Current label value */
  let label = ""

  /** @type {HTMLElement} Input element */
  let inputElement

  /** @type {HTMLElement} Option list wrapper */
  let listElement

  /** @type {boolean} Option list is visible */
  let listVisible = false

  let optionMouseDown = false

  /** @type {Array<HTMLElement>} List of autocomplete elements (button) */
  let _optionRefs = []

  $: optionRefs = _optionRefs.filter(Boolean)
  $: optionList = options.reduce((acc, cur) => {
    if (cur.toLowerCase().includes(label.toLowerCase())) {
      acc.push(cur)
    }
    return acc
  }, [])

  /**
   * onInputKeyUp handles the keyup event on the input field.
   *
   * @param {KeyboardEvent} evt Event
   */
  function onInputKeyUp(evt) {
    switch (evt.key) {
      case "Enter":
        const selected = getSelected()
        if (selected) {
          evt.preventDefault()
          pushLabel(selected.dataset["value"])
        } else if (label) {
          evt.preventDefault()
          pushLabel(label)
        }

        break
      case "Escape":
        evt.preventDefault()
        listVisible = false
        break
    }
  }

  /**
   * onInputKeyDown handles the keydown event on the input field.
   *
   * @param {KeyboardEvent} evt Event
   */
  function onInputKeyDown(evt) {
    let moveStep

    switch (evt.key) {
      case "ArrowDown":
        moveStep = 1
        break
      case "PageDown":
        moveStep = 5
        break
      case "ArrowUp":
        moveStep = -1
        break
      case "PageUp":
        moveStep = -5
        break
      case "Backspace":
        if (!label) {
          label = `${labels[labels.length - 1] || ""} `
          labels = labels.slice(0, -1)
        }
        break
    }

    if (moveStep !== undefined) {
      evt.preventDefault()
      listVisible = true
      moveSelection(moveStep)
    }
  }

  /**
   * onInputChange handles the input event ont the input field.
   *
   * @param {InputEvent} evt Event
   */
  function onInputChange(evt) {
    optionRefs.forEach((e) => e.removeAttribute("aria-selected"))
    listVisible = true
  }

  /**
   * onInputBlur handles the blur event ont the input field.
   *
   * @param {FocusEvent} evt Event
   */
  function onInputBlur(evt) {
    if (!optionMouseDown) {
      listVisible = false
    }
  }

  /**
   * onListMouseDown handles the mousedown event on the option list.
   *
   * @param {MouseEvent} evt Event
   */
  function onListMouseDown(evt) {
    optionMouseDown = true
    evt.target.addEventListener(
      "mouseup",
      () => {
        optionMouseDown = false
      },
      {once: true},
    )
  }

  /**
   * moveSelection select the next or previous option in the autocomplete list.
   *
   * @param {number} step Number of steps to move the selection.
   */
  function moveSelection(step) {
    if (optionRefs.length == 0) {
      return
    }
    const selected = getSelected()
    const idx = optionRefs.indexOf(selected)

    const sibling =
      optionRefs[idx + step] ||
      (step > 0 ? optionRefs[0] : optionRefs[optionRefs.length - 1])

    if (!!selected) {
      selected.removeAttribute("aria-selected")
    }
    sibling.setAttribute("aria-selected", "true")
    sibling.scrollIntoView({behavior: "smooth", block: "center"})
  }

  /**
   * pushLabel adds a label to the list.
   *
   * @param {string} value Label
   */
  function pushLabel(value) {
    if (!value || value.trim() == "") {
      return
    }

    labels = [...labels, value.trim()].filter((v, i, self) => {
      return self.indexOf(v) === i
    })
    label = ""
    inputElement.focus()
    listVisible = false
  }

  /**
   * removeLabel removes a label from the list.
   *
   * @param {string} label Label to remove
   */
  function removeLabel(label) {
    labels = labels.filter((v) => v != label)
    inputElement.focus()
  }

  /**
   * getSelected returns the selected element, if any
   *
   * @returns {HTMLElement} Selected element
   */
  function getSelected() {
    return optionRefs.find((e) => e.getAttribute("aria-selected") == "true")
  }
</script>

<div class="relative">
  <div
    class="form-input pr-0.5 min-h-11 focus-within:border-primary flex gap-1">
    <ul class="grow flex gap-1 flex-wrap items-center overflow-hidden">
      {#each labels as label}
        <li
          class="flex gap-1 items-center bg-blue-100 rounded max-w-full"
          title={label}>
          <span class="pl-2 truncate">{label}</span>
          <button
            type="button"
            class="py-[0.1rem] border-l border-blue-200 fill-red-900 enabled:hf:fill-red-700 enabled:hf:bg-blue-200 enabled:hf:ring-0 rounded-r"
            disabled={disabled}
            on:click|preventDefault={() => removeLabel(label)}>
            <span class="icon-[bx--x] text-xl"></span>
          </button>
        </li>
      {/each}
      <li class="grow">
        <input
          class="w-full bg-transparent"
          type="text"
          id="label"
          size="5"
          disabled={disabled}
          autocomplete="off"
          bind:value={label}
          bind:this={inputElement}
          on:keyup={onInputKeyUp}
          on:keydown={onInputKeyDown}
          on:input={onInputChange}
          on:blur={onInputBlur} />
      </li>
    </ul>
    {#if options.length > 0}
      <div class="flex items-center border-l">
        <button
          type="button"
          tabindex="-1"
          class="fill-gray-500 hf:fill-primary"
          title="toggle label list"
          on:click={() => {
            listVisible = !listVisible
            inputElement.focus()
          }}>
          {#if listVisible}
            <span class="icon-[bx--chevron-up] text-lg"></span>
          {:else}
            <span class="icon-[bx--chevron-down] text-lg"></span>
          {/if}
        </button>
      </div>
    {/if}
  </div>

  {#if listVisible}
    <!-- svelte-ignore a11y-no-static-element-interactions -->
    <div
      class="absolute z-50 border shadow-md bg-gray-light min-w-full max-w-full rounded"
      on:mousedown={onListMouseDown}>
      <ul
        class="max-h-44 overflow-y-auto"
        role="listbox"
        tabindex="-1"
        bind:this={listElement}>
        {#each optionList as option, i}
          <!-- svelte-ignore a11y-role-has-required-aria-props -->
          <!-- svelte-ignore a11y-click-events-have-key-events -->
          <li
            role="option"
            class="block w-full max-w-full text-left p-1 truncate cursor-default hf:bg-primary hf:text-white aria-selected:bg-primary aria-selected:text-white"
            data-value={option}
            bind:this={_optionRefs[i]}
            on:click={() => pushLabel(option)}>
            {option}
          </li>
        {/each}
      </ul>
      {#if !!label}
        <!-- svelte-ignore a11y-interactive-supports-focus -->
        <!-- svelte-ignore a11y-click-events-have-key-events -->
        <span
          role="button"
          class="flex flex-wrap gap-1 w-full border-t p-2 items-center justify-center text-primary hf:text-primary-dark"
          on:click={() => pushLabel(label)}>
          Add <strong class="truncate">{label}</strong>
          (or press
          <span class="inline-block p-0.5 rounded border bg-gray-50">Enter</span
          >)
        </span>
      {/if}
    </div>
  {/if}
</div>
