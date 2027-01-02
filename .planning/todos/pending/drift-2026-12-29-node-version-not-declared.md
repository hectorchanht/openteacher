# Tests need Node 26 and nothing in the repo says so locally

Priority: low
Source: `.planning/audits/drift-2026-12-29.md` D11

## Evidence

package.json has no `engines` and there is no `.nvmrc`. deploy.yml pins 26 (6209ca4: `node --test test/` needs directory expansion). Run on 2026-12-29: Node 22 reports 1 test, 1 fail; Node 26.11.1 passes.

## Why it matters

On an older Node the suite looks broken instead of unsupported.

## Suggested fix

Add `engines.node` and `.nvmrc`, or use the glob `test/*.test.mjs`.
