// The laptop edition: the same game rules with richer pictures. Any file src/laptop/<path> takes the place of
// src/<path> in its build; everything else is shared. The usual build never looks in src/laptop.
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

export function laptop(root) {
  const src = join(root, 'src'), over = join(src, 'laptop');
  return {
    name: 'laptop',
    setup(build) {
      build.onResolve({ filter: /^\.\.?\// }, (args) => {
        const base = resolve(args.resolveDir || dirname(args.importer), args.path);
        const file = [base, base + '.ts', join(base, 'index.ts')].find((f) => /\.\w+$/.test(f) && existsSync(f));
        if (!file) return undefined;
        const rel = relative(src, file);
        if (rel.startsWith('..') || rel.startsWith('laptop')) return undefined;
        const mine = join(over, rel);
        // (the file that takes another's place may still import the one it replaces)
        return existsSync(mine) && resolve(args.importer) !== mine ? { path: mine } : undefined;
      });
    },
  };
}
