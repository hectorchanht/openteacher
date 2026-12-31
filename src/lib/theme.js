import { applyTheme, nextTheme, readTheme } from '@dawn-studio/theme';

// Dark opens first; a saved choice wins. `colors` tints the browser bar and repeats the
// two values of --canvas in astryx-scope.css (test/theme.test.mjs keeps them equal).
export const THEME = { storageKey: 'dawn-theme', defaultTheme: 'dark', colors: { dark: '#0a0a0b', light: '#f5f0e6' } };

export const currentTheme = () => readTheme(THEME);

// Lucide sun and moon. The icon shows the theme a tap opens (theme-switch.css hides the other).
const svg = (cls, d) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS =
  svg('sun', '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>') +
  svg('moon', '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>');

// Turns a <button class="theme-switch"> into the switch; also usable as a Svelte action.
// `label` names the theme a tap opens: { dark, light }. `onchange` gets the new theme.
export function themeSwitch(button, params) {
  let { label, onchange } = params;
  const sync = () => {
    button.setAttribute('aria-label', label[nextTheme(currentTheme())]);
    button.title = button.getAttribute('aria-label');
  };
  const set = (theme) => { applyTheme(theme, THEME); sync(); onchange?.(theme); };
  const click = () => set(nextTheme(currentTheme()));
  // The other open tabs follow.
  const storage = (e) => { if (e.key === THEME.storageKey && label[e.newValue] && e.newValue !== currentTheme()) set(e.newValue); };
  button.innerHTML = ICONS;
  sync();
  button.addEventListener('click', click);
  window.addEventListener('storage', storage);
  return {
    update(p) { ({ label, onchange } = p); sync(); },
    destroy() { button.removeEventListener('click', click); window.removeEventListener('storage', storage); }
  };
}
