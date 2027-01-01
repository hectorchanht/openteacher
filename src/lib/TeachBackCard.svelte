<script>
  // One lesson of a teach-back path. Everything about the lesson comes in from the live file.
  import { Button } from '@dawn-studio/astryx-svelte';
  import { UI, WORDS_MAX, lessonLabels } from './teachback.js';

  let { lesson, name, lang, entry, keeps, open, ontoggle, onwords, onclaim } = $props();
  const u = $derived(UI[lang]);
</script>

<li class="tb-item {open ? 'open' : ''}" id="tb-{lesson.id}">
  <svelte:element this={lesson.group ? 'h4' : 'h3'} class="tb-head">
    <button type="button" class="tb-row" aria-expanded={open} aria-controls="tb-body-{lesson.id}" onclick={ontoggle}>
      <span class="tb-title">{lesson.title[lang]}</span>
      {#if entry.claimed}
        <span class="tb-mark"><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="sr-only">{u.claimed}</span></span>
      {/if}
      <svg class="tb-chev" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6 8 10.5 12.5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
  </svelte:element>
  <div class="tb-body" id="tb-body-{lesson.id}" hidden={!open}>
    <p class="tb-prov">{lessonLabels(lesson, lang)} · {u.checked(lesson.checked)}</p>
    <p><a class="tb-read" href={lesson.url} target="_blank" rel="noopener">{u.read(name)}</a></p>
    <p class="tb-task">{u.task}</p>
    <label class="tb-words">
      <span class="sr-only">{u.wordsLabel}</span>
      <textarea rows="4" maxlength={WORDS_MAX} placeholder={u.wordsPh} value={entry.words} oninput={(e) => onwords(e.currentTarget.value)}></textarea>
    </label>
    <p class="tb-note">{keeps ? u.kept : u.notKept}</p>
    <div class="tb-claim" role="status">
      {#if entry.claimed}<p><strong>{u.claimed}</strong> {u.claimNote}</p>{/if}
    </div>
    {#if entry.claimed}
      <button type="button" class="reset" onclick={() => onclaim(false)}>{u.undo}</button>
    {:else}
      <Button variant="primary" size="lg" class="boss-cta" onclick={() => onclaim(true)}>{u.claim}</Button>
    {/if}
    <p class="tb-src-h">{u.sources}</p>
    <ul class="tb-src">
      {#each lesson.sources as s}
        <li><a href={s.url} target="_blank" rel="noopener">{s.title[lang]}</a></li>
      {/each}
    </ul>
  </div>
</li>
