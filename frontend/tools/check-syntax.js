import {
  readdir,
} from 'node:fs/promises';
import {
  spawnSync,
} from 'node:child_process';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
async function walk(dir) {
  for (const entry of await readdir(dir, {
    withFileTypes: true,
  })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory() && !['node_modules', '.git'].includes(entry.name))
      await walk(p);
    else if (entry.isFile() && entry.name.endsWith('.js')) {
      const result = spawnSync(process.execPath, ['--check', p], {
        encoding: 'utf8',
      });
      if (result.status !== 0) throw new Error(result.stderr);
      console.log('PASS ' + path.relative(root, p));
    }
  }
}
await walk(root);
