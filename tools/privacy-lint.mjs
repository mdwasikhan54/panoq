// Panoq privacy gate: the extension and the mobile app must make zero
// network calls. This script fails CI if forbidden network APIs appear
// in runtime source (tests and docs are exempt).
// NOTE: apps/*/public/ is skipped — it holds vendored third-party
// assets, not our code (the MediaPipe wasm loader JS, which loads its
// .wasm from the extension's own URL via the platform loader, and the
// model binaries). Our own code under src/ and entrypoints/ is scanned.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const ROOTS = ['apps', 'packages'];
const EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const FORBIDDEN = [
  /fetch\s*\(/,
  /XMLHttpRequest/,
  /new\s+WebSocket\s*\(/,
  /navigator\.sendBeacon\s*\(/,
  /axios|@sentry|posthog|mixpanel|@amplitude|amplitude-js|firebase\/analytics|@segment/i,
];
const ALLOW = [/\.test\./, /__tests__\//, /\.stories\./];

const failures = [];
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (entry === 'node_modules' || entry === 'dist' || entry === 'public' || entry === '.output') continue;
      walk(p);
    } else if (EXTS.has(extname(p)) && !ALLOW.some((re) => re.test(p))) {
      const src = readFileSync(p, 'utf8');
      for (const re of FORBIDDEN) {
        if (re.test(src)) failures.push(`${p}: matches ${re}`);
      }
    }
  }
}
for (const root of ROOTS) walk(root);
if (failures.length) {
  console.error('privacy gate FAILED - network APIs found in runtime code:');
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log('privacy gate OK - no network APIs in runtime code.');
