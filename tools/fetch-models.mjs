// Fetches every model + wasm file listed in models.lock.json from its
// source URL, verifies size + sha256 against the lock, and writes it
// to each target path. Run: pnpm fetch-models
// A failed hash or size aborts the run before anything is written.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lock = JSON.parse(await readFile(resolve(root, 'models.lock.json'), 'utf8'));
const entries = [...lock.models, ...lock.wasm];

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

for (const entry of entries) {
  const res = await fetch(entry.source);
  if (!res.ok) throw new Error(`download failed: ${entry.source} (HTTP ${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length !== entry.bytes) {
    throw new Error(`size mismatch: ${entry.name} — got ${buf.length}, lock says ${entry.bytes}`);
  }
  if (sha256(buf) !== entry.sha256) {
    throw new Error(`sha256 mismatch: ${entry.name} — refusing to write`);
  }
  for (const target of entry.targets) {
    const path = resolve(root, target);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, buf);
    console.log(`ok ${target} (${buf.length} bytes, sha256 verified)`);
  }
}
console.log('All model + wasm files fetched and verified.');
