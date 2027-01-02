// Coverage burn 2026-12-29: .github/workflows/deploy.yml itself. The live-check script has tests, but nothing
// checked the workflow around it: that tests gate the deploy, that only main ships, and that a failed live
// check rolls production back. The steps' own shell scripts run here with fake curl / node / sleep first
// on PATH; nothing touches Cloudflare. A reworded step name fails loudly in step().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const YML = fs.readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
const STEPS = YML.split(/^ {4}steps:\n/m)[1].split(/^ {6}- /m).slice(1).map((s) => {
  const block = /^ {8}run: \|\n((?: {10}.*\n?|\s*\n)+)/m.exec(s);
  return {
    name: /^(?:name|run|uses): (.*)$/m.exec(s)[1],
    if: /^ {8}if: (.*)$/m.exec(s)?.[1] ?? null,
    run: block ? block[1].replace(/^ {10}/gm, '') : /^\s*run: (.*)$/m.exec(s)?.[1] ?? null,
  };
});
const at = (name) => { const i = STEPS.findIndex((s) => s.name === name); assert.ok(i >= 0, `no step "${name}" in deploy.yml`); return i; };
const step = (name) => STEPS[at(name)];

const PREV = 'Previous production deployment (rollback target)', LIVE = 'Live == this build', BACK = 'Roll production back';
const API = 'https://api.cloudflare.com/client/v4/accounts/acct/pages/projects/openteacher';

// Runs a step the way GitHub does (bash -e), with `fakes` as commands. Each fake logs its arguments.
function run(t, name, fakes, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-yml-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [cmd, body] of Object.entries(fakes)) fs.writeFileSync(path.join(dir, cmd), `#!/bin/bash\necho "${cmd} $*" >> "${dir}/calls"\n${body}\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'step.sh'), step(name).run);
  const r = spawnSync('bash', ['-e', path.join(dir, 'step.sh')], { encoding: 'utf8', cwd: dir, env: {
    PATH: `${dir}:${path.dirname(process.execPath)}:/usr/bin:/bin`, GITHUB_ENV: path.join(dir, 'env'), GITHUB_SHA: 'abc123',
    CLOUDFLARE_API_TOKEN: 'tok', CLOUDFLARE_ACCOUNT_ID: 'acct', PROJECT: 'openteacher', OUT: 'dist', ORIGIN: 'https://site.test', ...env } });
  const read = (f) => (fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : '');
  return { code: r.status, out: r.stdout + r.stderr, env: read('env'), calls: read('calls').split('\n').filter(Boolean) };
}

test('order: tests, build, rollback target, deploy, live check, rollback', () => {
  const order = ['npm ci', 'Tests (gate)', 'npm run build', 'Live-check seam test', PREV, 'Deploy to Cloudflare Pages', LIVE, BACK].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.equal(step('Tests (gate)').run, 'npm test');
  for (const s of STEPS.slice(0, at(PREV))) assert.ok(s.if === null || s.name === 'Credentials present', `"${s.name}" must run on every push`);
  assert.doesNotMatch(YML, /continue-on-error/);
});

test('only main with PROD_DEPLOY on reaches production', () => {
  assert.match(YML, /^ {6}PROD: \$\{\{ github\.ref == 'refs\/heads\/main' && vars\.PROD_DEPLOY == 'on' \}\}$/m);
  for (const s of STEPS.filter((x) => /wrangler|api\.cloudflare\.com/.test(x.run ?? ''))) assert.match(s.if ?? '', /env\.PROD == 'true'/, s.name);
  assert.equal(step(BACK).if, "failure() && env.PROD == 'true' && env.PREV_ID != ''");
  assert.equal(step('Auto-deploy off').if, "github.ref == 'refs/heads/main' && env.PROD != 'true'");
});

test('rollback target: the live deployment id is kept; none yet is allowed; an API failure stops before the deploy', (t) => {
  const ok = run(t, PREV, { curl: `echo '{"result":{"canonical_deployment":{"id":"dep-1"}}}'` });
  assert.equal(ok.code, 0, ok.out);
  assert.equal(ok.env, 'PREV_ID=dep-1\n');
  assert.ok(ok.calls[0].endsWith(API), ok.calls[0]);
  const first = run(t, PREV, { curl: `echo '{"result":{"canonical_deployment":null}}'` });
  assert.deepEqual([first.code, first.env], [0, 'PREV_ID=\n']);
  const down = run(t, PREV, { curl: 'exit 22' });
  assert.notEqual(down.code, 0, 'no known target, no deploy');
});

test('live check: waits for a slow Pages rollout, and gives up red after 18 tries', (t) => {
  const slow = run(t, LIVE, { sleep: '', node: `[ "$(grep -c '^node' "$(dirname "$0")/calls")" -ge 4 ]` });
  assert.equal(slow.code, 0, slow.out);
  assert.equal(slow.calls.filter((c) => c === 'node .github/deploy/live-check.mjs dist https://site.test').length, 4);
  const never = run(t, LIVE, { sleep: '', node: 'exit 1' });
  assert.equal(never.code, 1);
  assert.equal(never.calls.filter((c) => c.startsWith('node')).length, 18);
});

test('rollback: posts to the previous deployment and says so; a refused rollback is not reported as done', (t) => {
  const ok = run(t, BACK, { curl: '' }, { PREV_ID: 'dep-1' });
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.calls[0], /-X POST/);
  assert.ok(ok.calls[0].endsWith(`${API}/deployments/dep-1/rollback`), ok.calls[0]);
  assert.match(ok.out, /::error::production rolled back to dep-1/);
  const refused = run(t, BACK, { curl: 'exit 22' }, { PREV_ID: 'dep-1' });
  assert.notEqual(refused.code, 0);
  assert.doesNotMatch(refused.out, /rolled back/);
});

test('never a false green: missing credentials and auto-deploy off both end red, whatever is live', (t) => {
  assert.equal(run(t, 'Credentials present', {}).code, 1);
  for (const live of ['exit 0', 'exit 1']) assert.equal(run(t, 'Auto-deploy off', { node: live }).code, 1);
});
