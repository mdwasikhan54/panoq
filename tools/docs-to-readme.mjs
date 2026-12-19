// Renders the marked sections of README.md from the docs sources in
// apps/site/src/content/docs/*.md, so the README and the site never
// drift apart. Run: pnpm docs-readme (or node tools/docs-to-readme.mjs)
// Markers in README.md look like:
//   <!-- BEGIN PANOQ DOCS:features --> ... <!-- END PANOQ DOCS:features -->
// Idempotent: running it twice produces the same README.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docsDir = resolve(root, 'apps/site/src/content/docs');
const readmePath = resolve(root, 'README.md');

let readme = await readFile(readmePath, 'utf8');
const marker = (name) => new RegExp(`<!-- BEGIN PANOQ DOCS:${name} -->\n?([\\s\\S]*?)<!-- END PANOQ DOCS:${name} -->`, 'm');

for (const name of ['features', 'install-chrome', 'install-firefox', 'install-android', 'use-cases', 'faq']) {
  const doc = (await readFile(resolve(docsDir, `${name}.md`), 'utf8')).trim();
  const match = readme.match(marker(name));
  if (!match) throw new Error(`README.md is missing the PANOQ DOCS:${name} markers`);
  readme = readme.replace(match[0], `<!-- BEGIN PANOQ DOCS:${name} -->\n${doc}\n<!-- END PANOQ DOCS:${name} -->`);
  console.log(`rendered ${name} (${doc.split('\n').length} lines)`);
}
await writeFile(readmePath, readme);
console.log('README.md updated from docs.');
