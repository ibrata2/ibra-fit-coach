import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setPreview, getPreview, removePreview, clearPreviews, assessSample } from '../photos.mjs';

test('photo previews retain only active Blob URLs and revoke on replace/clear', async () => {
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  const revoked = [];
  URL.revokeObjectURL = url => { revoked.push(url); revoke(url); };
  try {
    const file = new File([new Uint8Array([1,2,3])], 'fixture.jpg', { type: 'image/jpeg' });
    const original = setPreview('front', file);
    const replacement = setPreview('front', file);
    const back = setPreview('back', new File([new Uint8Array([1])], 'fixture.heic'));
    assert.notEqual(original, replacement);
    assert.deepEqual(revoked, [original]);
    assert.equal(getPreview('front'), replacement);
    assert.equal(getPreview('right'), null);
    assert.throws(() => setPreview('front', new File(['unsupported'], 'fixture.svg', { type: 'image/svg+xml' })));
    assert.equal(getPreview('front'), replacement);
    removePreview('front');
    assert.deepEqual(revoked, [original, replacement]);
    assert.equal(getPreview('front'), null);
    assert.equal(getPreview('back'), back);
    clearPreviews();
    assert.deepEqual(revoked, [original, replacement, back]);
    assert.equal(getPreview('back'), null);
    assert.equal(URL.createObjectURL, create);
  } finally {
    clearPreviews();
    URL.revokeObjectURL = revoke;
  }
});

test('quality check flags actual geometry, darkness and contrast without body labels', () => {
  const dark = new Uint8Array([35, 35, 35, 255, 40, 40, 40, 255]);
  const bright = new Uint8Array([240, 240, 240, 255, 229, 229, 229, 255]);
  const flat = new Uint8Array([117, 117, 117, 255, 119, 119, 119, 255]);
  const balanced = new Uint8Array([80, 80, 80, 255, 160, 160, 160, 255]);
  assert.match(assessSample(180, 100, dark).join(' '), /أكبر.*بالطول.*ضعيفة/);
  assert.match(assessSample(480, 640, bright).join(' '), /ساطعة/);
  assert.match(assessSample(480, 640, flat).join(' '), /التباين ضعيف/);
  assert.deepEqual(assessSample(480, 640, balanced), []);
});
