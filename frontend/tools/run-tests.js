import {
  existsSync,
  readdirSync,
} from 'node:fs';
import {
  spawnSync,
} from 'node:child_process';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'),
  dir = path.join(root, 'test');
const files = existsSync(dir)
  ? readdirSync(dir)
      .filter((name) => name.endsWith('.test.js'))
      .sort()
      .map((name) => `test/${name}`)
  : [];
if (!files.length) {
  console.error('No test files found (test/*.test.js).');
  process.exit(1);
}
const run = spawnSync(
  process.execPath,
  ['--test', '--test-reporter=spec', ...files],
  {
    cwd: root,
    encoding: 'utf8',
  },
);
process.stdout.write(run.stdout);
process.stderr.write(run.stderr);
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const empty = files.filter((file) =>
  new RegExp(`^[✔✖] ${escape(file)} \\(`, 'm').test(run.stdout),
);
const count = Number(run.stdout.match(/^ℹ tests (\d+)$/m)?.[1] ?? 0);
if (empty.length) {
  console.error(`Test files without tests: ${empty.join(', ')}`);
  process.exit(1);
}
if (count === 0) {
  console.error('No tests were discovered.');
  process.exit(1);
}
process.exit(run.status ?? 1);
