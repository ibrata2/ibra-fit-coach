import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

test('service worker caches all actual app files, opens offline and does not intercept cross-origin requests', async () => {
  const root = new URL('../', import.meta.url);
  const scope = 'https://example.test/ibra-fit-coach/';
  const handlers = new Map();
  const buckets = new Map([['unrelated', new Map()], ['ibra-fit-coach-v0.0.1', new Map()]]);
  let claimed = false;
  let skipped = false;

  await runInNewContext(await readFile(new URL('sw.js', root), 'utf8'), {
    URL, Request,
    self: {
      registration: { scope },
      clients: { claim: () => { claimed = true; } },
      skipWaiting: () => { skipped = true; },
      addEventListener: (type, callback) => handlers.set(type, callback),
    },
    caches: {
      open: async name => {
        if (!buckets.has(name)) buckets.set(name, new Map());
        const items = buckets.get(name);
        return {
          addAll: async requests => {
            for (const request of requests) {
              const path = request.url.slice(scope.length) || 'index.html';
              items.set(request.url, await readFile(new URL(path, root)));
            }
          },
          match: async key => items.get(key),
        };
      },
      keys: async () => [...buckets.keys()],
      delete: async name => buckets.delete(name),
    },
    fetch: () => { throw new Error('Offline'); },
  });

  const emit = (event, args = {}) => {
    let queued;
    handlers.get(event)({
      waitUntil: promise => { queued = promise; },
      respondWith: promise => { queued = promise; },
      ...args,
    });
    return queued;
  };

  await emit('install');
  assert.ok(skipped);
  await emit('activate');
  assert.ok(claimed);
  assert.ok(buckets.has('unrelated'));
  assert.ok(!buckets.has('ibra-fit-coach-v0.0.1'));

  const page = await emit('fetch', { request: { url: scope, method: 'GET', mode: 'navigate' } });
  assert.match(page.toString(), /IBRA FIT COACH/);
  const image = await emit('fetch', { request: { url: scope + 'assets/icon-512.png', method: 'GET' } });
  assert.equal(image.readUInt32BE(16), 512);
  const manifest = await emit('fetch', { request: { url: scope + 'manifest.webmanifest', method: 'GET' } });
  assert.equal(JSON.parse(manifest).display, 'standalone');
  assert.equal(emit('fetch', { request: { url: 'https://outside.test/', method: 'GET' } }), undefined);
  assert.equal(emit('fetch', { request: { url: scope, method: 'POST' } }), undefined);
});
