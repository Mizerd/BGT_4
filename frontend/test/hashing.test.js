import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sha256File,
  latestOnly,
  MAX_FILE_BYTES,
} from '../src/hashing.js';
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return {
    promise,
    resolve,
    reject,
  };
};
test('file hash is the SHA-256 digest of its bytes', async () => {
  assert.equal(
    await sha256File(new Blob(['abc'])),
    '0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
});
test('missing and oversized files are rejected before reading', async () => {
  await assert.rejects(sha256File(undefined), /Choose a file/);
  await assert.rejects(
    sha256File({
      size: MAX_FILE_BYTES + 1,
      arrayBuffer: () => assert.fail('file was read'),
    }),
    /100 MiB/,
  );
});
test('a slower earlier hash cannot overwrite the latest one', async () => {
  const hashing = latestOnly(),
    a = deferred(),
    b = deferred();
  const first = hashing.run(() => a.promise),
    second = hashing.run(() => b.promise);
  b.resolve('B');
  assert.deepEqual(await second, {
    value: 'B',
  });
  a.resolve('A');
  assert.equal(await first, null);
});
test('a superseded error is discarded, the latest error is reported', async () => {
  const hashing = latestOnly(),
    a = deferred(),
    b = deferred();
  const first = hashing.run(() => a.promise),
    second = hashing.run(() => b.promise);
  a.reject(new Error('old file'));
  assert.equal(await first, null);
  b.reject(new Error('new file'));
  await assert.rejects(second, /new file/);
});
test('pending lasts until the latest request settles', async () => {
  const hashing = latestOnly(),
    a = deferred(),
    b = deferred();
  assert.equal(hashing.pending, false);
  const first = hashing.run(() => a.promise),
    second = hashing.run(() => b.promise);
  a.resolve('A');
  await first;
  assert.equal(hashing.pending, true);
  b.resolve('B');
  await second;
  assert.equal(hashing.pending, false);
});
test('cancel discards a pending result and clears pending', async () => {
  const hashing = latestOnly(),
    a = deferred();
  const run = hashing.run(() => a.promise);
  hashing.cancel();
  assert.equal(hashing.pending, false);
  a.resolve('A');
  assert.equal(await run, null);
});
test('verification uses only the latest file, even if an earlier one finishes last', async () => {
  const verifying = latestOnly(),
    gate = deferred();
  const recorded = await sha256File(new Blob(['bb']));
  const slow = verifying.run(async () => {
    await gate.promise;
    return sha256File(new Blob(['a']));
  });
  const fast = verifying.run(() => sha256File(new Blob(['bb'])));
  assert.equal((await fast).value, recorded);
  gate.resolve();
  assert.equal(await slow, null);
});
