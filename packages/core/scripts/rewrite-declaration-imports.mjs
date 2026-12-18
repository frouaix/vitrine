import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const distPath = fileURLToPath(new URL('../dist/', import.meta.url));

async function rewriteDeclarations(directory) {
  const entries = await readdir(directory, { withFileTypes: true });

  for (const entry of entries) {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      await rewriteDeclarations(entryPath);
      continue;
    }

    if (!entry.name.endsWith('.d.ts')) continue;

    const declarations = await readFile(entryPath, 'utf8');
    const rewritten = declarations.replace(
      /(['"])(\.{1,2}\/[^'"]+)\.ts\1/g,
      (_match, quote, importPath) => `${quote}${importPath}.js${quote}`
    );
    if (rewritten !== declarations) await writeFile(entryPath, rewritten);
  }
}

await rewriteDeclarations(distPath);
