import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

const declaration = source.match(/const normalizeReviewItem = [\s\S]+?\n};/)[0];
const normalize = new Function('cleanUrl', 'removeEmptyValuesDeep', declaration + '; return normalizeReviewItem')((v) => v, (v) => v);
const row = (reviewCreateTime) => normalize({ rawReview: { id: 'R1', reviewCreateTime }, productContext: { productId: 'P1' } });
test('invalid and missing timestamps do not drop the review', () => {
  for (const t of [1e20, null, undefined, ' ', false, 'invalid']) {
    assert.equal(row(t).review_id, 'R1');
    assert.equal(row(t).review_time_iso, undefined);
  }
});
test('valid numeric, string and epoch timestamps retain their meaning', () => {
  assert.equal(row(1700000000).review_time_iso, '2023-11-14T22:13:20.000Z');
  assert.equal(row('1700000000').review_time_iso, '2023-11-14T22:13:20.000Z');
  assert.equal(row(0).review_time_iso, '1970-01-01T00:00:00.000Z');
});
