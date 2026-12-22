import test from 'node:test';
import assert from 'node:assert/strict';
import { drill } from './drill.mjs';

test('restores the checkpoint even after later writes', async () => {
  const r = await drill();
  assert.deepEqual(r.failures, []);
  assert.equal(r.actual.entries, 110);
  assert.equal(r.lostMinutes, 5);
});
for (const [mode, reason] of Object.entries({
  corrupt: 'checksum mismatch', stale: 'RPO exceeded', unbalanced: 'ledger imbalance'
})) {
  test(mode, async () => {
    const r = await drill(mode);
    assert.ok(r.failures.includes(reason));
    if (mode === 'corrupt') assert.equal(r.actual, null);
  });
}
