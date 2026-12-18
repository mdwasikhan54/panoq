// Verifies every model + wasm file on disk against models.lock.json
// (size + sha256). No network. Run: pnpm verify-models
// CI runs this on every push so a corrupted or swapped model fails
// the build instead of shipping silently.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lock = JSON.parse(await readFile(resolve(root, 'models.lock.json'), 'utf8'));
const entries = [...lock.models, ...lock.wasm];

let failures = 0;
for (const entry of entries) {
  for (const target of entry.targets) {
    const path = resolve(root, target);
    let buf;
    try {
      buf = await readFile(path);
    } catch {
      console.error(`MISSING ${target}`);
      failures++;
      continue;
    }
    const hash = createHash('sha256').update(buf).digest('hex');
    if (buf.length !== entry.bytes || hash !== entry.sha256) {
      console.error(`MISMATCH ${target} (got ${buf.length} bytes, sha256 ${hash.slice(0, 12)}…)`);
      failures++;
    } else {
      console.log(`ok ${target}`);
    }
  }
}
if (failures > 0) {
  console.error(`${failures} model/wasm file(s) failed verification. Run: pnpm fetch-models`);
  process.exit(1);
}
console.log('All model + wasm files verified against models.lock.json.');
