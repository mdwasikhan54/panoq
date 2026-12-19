// Smoke test for the Firefox (and Chrome) builds: builds both targets
// and checks the manifests + the files the extension cannot run
// without. Run from the repo root: `node tools/smoke-firefox.mjs`.
// Exit code 0 = pass, 1 = fail.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ext = resolve(import.meta.dirname, '..', 'apps', 'extension');
let failures = 0;

function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

function build(browser) {
  console.log(`\nBuilding ${browser}...`);
  execSync(`./node_modules/.bin/wxt build -b ${browser} --mode development`, {
    cwd: ext,
    stdio: 'pipe',
  });
}

function manifest(browser) {
  return JSON.parse(readFileSync(resolve(ext, '.output', `${browser}-mv3-dev`, 'manifest.json'), 'utf8'));
}

function mustExist(browser, rel) {
  const p = resolve(ext, '.output', `${browser}-mv3-dev`, rel);
  check(`${browser}: ${rel} exists`, existsSync(p));
}

build('firefox');
const ff = manifest('firefox');
check('firefox: manifest_version is 3', ff.manifest_version === 3, `got ${ff.manifest_version}`);
check('firefox: gecko id set', ff.browser_specific_settings?.gecko?.id === 'panoq@mdwasikhan54.github.io');
check('firefox: strict_min_version is 128.0', ff.browser_specific_settings?.gecko?.strict_min_version === '128.0');
check('firefox: no data collection declared', JSON.stringify(ff.browser_specific_settings?.gecko?.data_collection_permissions) === '{"required":[]}');
check('firefox: no Chrome key leaks in', !('key' in ff));
check('firefox: action present', 'action' in ff);
check('firefox: background present', 'background' in ff);
mustExist('firefox', 'background.js');
mustExist('firefox', 'content-scripts/wrap.js');
mustExist('firefox', 'content-scripts/wrap-bridge.js');
mustExist('firefox', 'models/gesture_recognizer.task');
mustExist('firefox', 'models/selfie_segmenter.tflite');
mustExist('firefox', 'inference-host.html');

build('chrome');
const ch = manifest('chrome');
check('chrome: manifest_version is 3', ch.manifest_version === 3, `got ${ch.manifest_version}`);
check('chrome: pinned key present', typeof ch.key === 'string' && ch.key.length > 0);
check('chrome: no gecko settings leak in', !('browser_specific_settings' in ch));
mustExist('chrome', 'background.js');
mustExist('chrome', 'models/gesture_recognizer.task');

console.log(failures === 0 ? '\nSmoke test: ALL PASS' : `\nSmoke test: ${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
