// Writes dist/sw.js after the build: the list of every page and file of the school, which the shared Dawn Offline
// service worker (dawn-studio lib/dawn-offline) saves on the device, so the lessons open without a network.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// For crawlers and link previews; no page shows them.
const NOT_SAVED = /^(sw\.js|_headers|robots\.txt|sitemap\.xml|og[\w-]*\.png)$/;

export function offlineSw(dir) {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name).slice(join(dir, '/').length)).filter((f) => !NOT_SAVED.test(f) && !/(^|\/)\./.test(f)).sort();
  const libs = new Set(files.filter((f) => f.endsWith('.html')).flatMap((f) => readFileSync(join(dir, f), 'utf8').match(/https:\/\/dawnstudio\.app\/lib\/[^"' ]+\.(?:js|css)(?=")/g) || []));
  const list = [...files.map((f) => '/' + encodeURI(f.replace(/(^|\/)index\.html$/, '$1'))), ...[...libs].sort()];
  return `// Dawn Offline: what this site saves on the device. Written by offline.mjs at build time.
self.DAWN_OFFLINE = ${JSON.stringify(list, null, 2)};
importScripts('https://dawnstudio.app/lib/dawn-offline/v1/dawn-offline-sw.js');
`;
}
export const offline = (dir) => ({ name: 'dawn-offline', apply: 'build', closeBundle: () => writeFileSync(join(dir, 'sw.js'), offlineSw(dir)) });
