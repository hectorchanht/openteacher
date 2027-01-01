<script>
  import { onMount, tick } from 'svelte';
  import { Button } from '@dawn-studio/astryx-svelte';
  import { store, reduced } from './state.svelte.js';
  import { PATHS, UI, loadLessons, groupLessons, openProgress, parseHash, hashFor } from './teachback.js';
  import TeachBackCard from './TeachBackCard.svelte';

  let { id } = $props(); // a key of PATHS
  const path = $derived(PATHS[id]);
  const u = $derived(UI[store.lang]);

  let view = $state({ status: 'closed', lessons: [] }); // closed | loading | ready | error
  let openId = $state(null);
  let missing = $state(null); // a lesson id the link asked for that is not published
  let entries = $state({});
  let keeps = $state(true);
  let progress;
  let section;

  const claimedCount = $derived(view.lessons.filter((l) => entries[l.id]?.claimed).length);

  async function load() {
    view = { status: 'loading', lessons: [] };
    const r = await loadLessons(path);
    if (r.error) {
      console.warn(`teach-back path ${id}: ${r.error}: ${r.detail}`);
      view = { status: 'error', error: r.error, lessons: [] };
      return;
    }
    entries = Object.fromEntries(r.lessons.map((l) => [l.id, progress.entry(id, l.id)]));
    view = { status: 'ready', lessons: r.lessons };
  }

  // Opens the path the address asks for: #path=<id>&lesson=<lesson id>.
  async function follow() {
    const link = parseHash(location.hash);
    if (link?.path !== id || view.status === 'loading') return;
    if (view.status !== 'ready') {
      section.scrollIntoView({ block: 'start' });
      await load();
      if (view.status !== 'ready') return;
    }
    const now = parseHash(location.hash) ?? link; // the address may have changed while loading
    const hit = view.lessons.some((l) => l.id === now.lesson);
    missing = now.lesson && !hit ? now.lesson : null;
    openId = hit ? now.lesson : null;
    await tick();
    const target = hit ? document.getElementById(`tb-${now.lesson}`) : section;
    target.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    if (hit) target.querySelector('.tb-row').focus({ preventScroll: true });
  }
  const retry = () => (parseHash(location.hash)?.path === id ? follow() : load());

  function toggle(lesson) {
    openId = openId === lesson ? null : lesson;
    missing = null;
    history.replaceState(null, '', hashFor(id, openId)); // the address bar is a link to this lesson
  }
  function change(lesson, c) {
    entries[lesson] = { ...entries[lesson], ...c };
    keeps = progress.set(id, lesson, c);
  }

  // Called by the page's "Reset my progress".
  export function dropClaims() {
    keeps = progress.dropClaims();
    for (const l of Object.keys(entries)) entries[l] = { ...entries[l], claimed: false };
  }

  onMount(() => {
    let ls = null;
    try { ls = window.localStorage; } catch (e) { /* blocked: openProgress says it keeps nothing */ }
    progress = openProgress(ls);
    keeps = progress.keeps;
    window.addEventListener('hashchange', follow);
    follow();
    return () => window.removeEventListener('hashchange', follow);
  });
</script>

<section class="path teachback" id="teachback-{id}" bind:this={section} aria-busy={view.status === 'loading'}>
  <h2>{u.title(path.name)}</h2>
  <p class="sub">{u.sub(path.name)}</p>

  {#if view.status === 'closed'}
    <Button variant="primary" size="lg" onclick={load}>{u.open(path.name)}</Button>
  {:else if view.status === 'loading'}
    <p class="sr-only" role="status">{u.loading}</p>
    <ul class="tb-list" aria-hidden="true">
      {#each [68, 54, 74, 88, 62, 70] as w}
        <li class="tb-item tb-skel"><span style="width:{w}%"></span></li>
      {/each}
    </ul>
  {:else if view.status === 'error'}
    <div class="tb-error" role="alert">
      <p>{u[view.error](path.name)}</p>
      <div class="tb-actions">
        <Button variant="primary" size="lg" onclick={retry}>{u.retry}</Button>
        <a href={path.home}>{u.visit(path.name)}</a>
      </div>
    </div>
  {:else}
    {#if missing}<p class="tb-missing" role="status">{u.missing(missing)}</p>{/if}
    <p class="tb-count">{u.count(claimedCount, view.lessons.length)}</p>
    {#each groupLessons(view.lessons) as run}
    {#if run.group}<h3 class="tb-group">{run.group[store.lang]}</h3>{/if}
    <ul class="tb-list">
      {#each run.lessons as lesson (lesson.id)}
        <TeachBackCard {lesson} name={path.name} lang={store.lang} entry={entries[lesson.id]} {keeps}
          open={openId === lesson.id} ontoggle={() => toggle(lesson.id)}
          onwords={(words) => change(lesson.id, { words })} onclaim={(claimed) => change(lesson.id, { claimed })} />
      {/each}
    </ul>
    {/each}
  {/if}
</section>
