// Packages the extension for manual distribution (no stores):
//   node tools/package.mjs [--target chrome|firefox] [--version x.y.z]
//
// 1. Pinned extension key: Chrome gives an unpacked extension a new ID
//    every install unless manifest.json carries a "key". The first run
//    generates an RSA-2048 key pair: the private key lives ONLY in
//    apps/extension/extension-key.pem (gitignored, mode 0600) and the
//    public key (base64 DER) in apps/extension/extension-key.json.
//    BACK THE PEM UP — losing it changes the extension ID for every
//    user. In CI the key comes from the PANOQ_EXTENSION_KEY secret
//    (the PEM contents); the script derives the public key from it.
// 2. Runs `wxt zip` for the target.
// 3. Verifies the zip (manifest + key, inference host, wasm, model,
//    no node_modules) and copies it to releases/<version>/ with a
//    SHA256SUMS entry.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extDir = resolve(root, 'apps/extension');
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const target = opt('--target', 'chrome');
if (!['chrome', 'firefox'].includes(target)) throw new Error(`unknown target: ${target}`);
const pkg = JSON.parse(await readFile(resolve(extDir, 'package.json'), 'utf8'));
const version = opt('--version', pkg.version);

// 1. Pinned key.
const pemPath = resolve(extDir, 'extension-key.pem');
const jsonPath = resolve(extDir, 'extension-key.json');
if (!existsSync(jsonPath)) {
  if (process.env.PANOQ_EXTENSION_KEY) {
    await writeFile(pemPath, process.env.PANOQ_EXTENSION_KEY, { mode: 0o600 });
    const priv = createPrivateKey(process.env.PANOQ_EXTENSION_KEY);
    const pubDer = createPublicKey(priv).export({ type: 'spki', format: 'der' });
    await writeFile(jsonPath, JSON.stringify({ key: Buffer.from(pubDer).toString('base64') }, null, 2) + '\n');
    console.log('Pinned extension key restored from PANOQ_EXTENSION_KEY.');
  } else {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    await writeFile(pemPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    const pubDer = publicKey.export({ type: 'spki', format: 'der' });
    await writeFile(jsonPath, JSON.stringify({ key: Buffer.from(pubDer).toString('base64') }, null, 2) + '\n');
    console.log('Generated a pinned extension key (apps/extension/extension-key.pem).');
    console.log('BACK IT UP — losing it changes the extension ID for every user.');
    console.log('The private key is gitignored and never committed.');
  }
} else {
  console.log('Pinned extension key found — the extension ID stays stable.');
}

// 2. Build + zip via WXT.
execSync(`pnpm --filter @panoq/extension exec wxt zip --browser ${target}`, { stdio: 'inherit', cwd: root });

// 3. Find the target zip in .output/ (WXT also emits a -sources.zip
// for Firefox — that is source code, not the extension).
const outDir = resolve(extDir, '.output');
const zips = (await readdir(outDir))
  .filter((f) => f.endsWith(`-${target}.zip`) && !f.includes('-sources'))
  .sort();
if (zips.length === 0) throw new Error('wxt zip produced no .zip file');
const zipPath = resolve(outDir, zips.at(-1));

// 4. Verify the zip contents.
const listing = execSync(`unzip -l "${zipPath}"`, { encoding: 'utf8' });
for (const need of ['manifest.json', 'inference-host.html', 'wasm/vision_wasm_internal.wasm', 'models/blaze_face_short_range.tflite']) {
  if (!listing.includes(need)) throw new Error(`zip is missing ${need}`);
}
if (listing.includes('node_modules')) throw new Error('zip contains node_modules');
const manifestText = execSync(`unzip -p "${zipPath}" manifest.json`, { encoding: 'utf8' });
const manifest = JSON.parse(manifestText);
// Stable identity: Chrome pins it with the manifest "key", Firefox
// with browser_specific_settings.gecko.id. Either one proves the ID
// survives a reinstall; requiring "key" for Firefox could never pass.
const stableId = manifest.key ?? manifest.browser_specific_settings?.gecko?.id;
if (!stableId) throw new Error('manifest.json has no pinned identity — the extension ID would change on reinstall');

// 5. Copy to releases/<version>/ + SHA256SUMS.
const relDir = resolve(root, 'releases', version);
await mkdir(relDir, { recursive: true });
const destName = `panoq-${version}-${target}.zip`;
const dest = resolve(relDir, destName);
await copyFile(zipPath, dest);
const hash = createHash('sha256').update(await readFile(dest)).digest('hex');
const sumsPath = resolve(relDir, 'SHA256SUMS');
const existing = existsSync(sumsPath) ? await readFile(sumsPath, 'utf8') : '';
const kept = existing.split('\n').filter((l) => l && !l.endsWith(destName));
await writeFile(sumsPath, [...kept, `${hash}  ${destName}`].join('\n') + '\n');
console.log(`Packaged: releases/${version}/${destName}`);
console.log(`SHA256: ${hash}`);
