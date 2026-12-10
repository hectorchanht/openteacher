<script>
  import { spring } from 'svelte/motion';
  import { fly } from 'svelte/transition';
  import { Theme } from '@dawn-studio/astryx-svelte';
  import { store, save, T, reduced, dur, fitSteps } from './lib/state.svelte.js';
  import { STEPS, SUBJECTS } from './lib/data.js';
  import ProgressMap from './lib/ProgressMap.svelte';
  import StepCard from './lib/StepCard.svelte';
  import BossGate from './lib/BossGate.svelte';

  const t = $derived(T());

  // One link segment per step in the progress map: seg j<last joins step j→j+1,
  // the last seg joins the final step→boss. Each fill is a spring 0..1 (draws itself alight).
  const LAST = STEPS.length - 1;
  const segDone = (j) => (j < LAST ? store.steps[j] && store.steps[j + 1] : store.steps[LAST] && store.boss);
  const fills = Array.from({ length: STEPS.length }, (_, j) =>
    spring(segDone(j) ? 1 : 0, { stiffness: 0.13, damping: 0.72, precision: 0.002 })
  );
  const fillVals = $state(STEPS.map(() => 0));
  fills.forEach((f, j) => f.subscribe((v) => (fillVals[j] = v)));
  $effect(() => {
    fills.forEach((f, j) => {
      if (reduced) f.set(segDone(j) ? 1 : 0, { hard: true });
      else f.set(segDone(j) ? 1 : 0);
    });
  });

  $effect(() => {
    document.documentElement.lang = store.lang === 'zh' ? 'zh-Hant' : 'en';
  });

  function setLang(l) {
    if (l !== store.lang) {
      store.lang = l;
      save();
    }
  }
  function reset() {
    store.steps = fitSteps(null);
    store.boss = false;
    save();
  }
</script>

<Theme theme="dawn" mode="dark">
<div class="wrap" id="top">
  <!--dawn-chrome:header-->
<header class="dawn-header" data-dawn-chrome="header" style="--dawn-accent:var(--accent);--dawn-max:none;--dawn-pad:0;--dawn-line:var(--line)">
  <div class="dawn-header__inner">
    <a class="dawn-header__brand" href="#top" aria-label="OpenTeacher home"><img src="/icon-192.png" alt="" width="32" height="32"><span>OpenTeacher</span> <span class="hall">{t.hall}</span></a>
    <div class="dawn-header__actions"><div class="lang-switch" role="group" aria-label="Language"><button type="button" aria-pressed={store.lang === 'en'} onclick={() => setLang('en')}>EN</button><button type="button" aria-pressed={store.lang === 'zh'} onclick={() => setLang('zh')}>繁中</button></div></div>
  </div>
</header>
<!--/dawn-chrome:header-->

  <div class="hero">
    <img class="mark" src="/icon-192.png" alt="OpenTeacher mark — Dawn sun over an open book">
    <h1>OpenTeacher</h1>
    <p class="promise">{t.promise}</p>
    <p class="measure">{@html t.measure}</p>
  </div>

  <ProgressMap {fillVals} />

  <section class="path">
    <h2>{t.pathTitle}</h2>
    <p class="sub">{t.pathSub}</p>
    {#key store.lang}
      <div>
        {#each STEPS as step, idx}
          <div in:fly={{ y: 18, duration: dur(480), delay: dur(idx * 80) }}>
            <StepCard {step} {idx} />
          </div>
        {/each}
      </div>
      <BossGate />
    {/key}
  </section>

  <section class="subjects">
    <h2>{t.subjTitle}</h2>
    <p class="sub">{t.subjSub}</p>
    <div class="chips">
      {#each SUBJECTS as s}
        <span class="chip">
          <span>{s.zh === s.en ? s.en : store.lang === 'zh' ? `${s.zh} · ${s.note.zh}` : `${s.en} · ${s.note.en}`}</span>
          <span class="tag">{t.coming}</span>
        </span>
      {/each}
    </div>
  </section>

  <p class="freenote"><span>{t.foot1}</span>
    · <button class="reset" type="button" onclick={reset}>{t.reset}</button></p>

  <!--dawn-chrome:footer-->
<footer class="dawn-footer" data-dawn-chrome="footer" style="--dawn-accent:var(--accent);--dawn-max:none;--dawn-pad:0;--dawn-line:var(--line)">
  <div class="dawn-footer__inner">
    <p class="dawn-footer__product"><strong>OpenTeacher</strong> · {t.footStudio}</p>
    <nav class="dawn-footer__links" aria-label="OpenTeacher"><a href="/canon/">Canon</a><a href="#top">Back to top</a></nav>
    <nav class="dawn-footer__fleet" aria-label="Dawn Studio"><a href="https://dawnstudio.app/">Dawn Studio</a><a href="https://dawnstudio.app/apps">Apps</a><a href="https://dawnstudio.app/games">Games</a><a href="https://dawnstudio.app/open">Open Series</a><a href="https://dawnstudio.app/blog">Blog</a><a href="https://dawnstudio.app/changelog">Changelog</a><a href="https://dawnstudio.app/privacy">Privacy</a></nav>
    <p class="dawn-footer__legal">© 2026 Dawn Studio · Built in the open by one human + AI</p>
  </div>
</footer>
<!--/dawn-chrome:footer-->
</div>
</Theme>
