import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] || join(repo, 'build', 'frontend'));
const files = {
  'LICENSE': '8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8',
  'vision_bundle.mjs': 'de83c48ff329717a27aeb528d5ef5f47f077c628a5302dc483aca5b513e7464b',
  'pose_landmarker_lite.task': '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
  'wasm/vision_wasm_internal.js': '6f6b86509cf9e163ea1cfec7edc8cf53732699c04781e4c21c557c1ba402310e',
  'wasm/vision_wasm_internal.wasm': 'cb3ec20026a9aecc2a81a93c25630ceb5389297ddb7a5f0bd61dd09cde606b9b',
  'wasm/vision_wasm_nosimd_internal.js': '9f8fc960e363f0fb2f42f7937b97ae9cf9a5630490f71031fa90caa9bb121938',
  'wasm/vision_wasm_nosimd_internal.wasm': '924274fcd5ac8985f6570a8573e7971b7bd2d580ba1b8f3beb0ba8f95db6347c',
};
const modelURL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const packageURL = 'https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.32.tgz';
const packageSha = 'b362a2b56aafcce7857047c25dc8fd69612fd8e75018e264717d24290e7815c1';

function verify(bytes, expected, label) {
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== expected) throw new Error('SHA-256 mismatch: ' + label);
  return bytes;
}
async function fetchVerified(url, expected) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`Download failed [${response.status}]: ${url}`);
  return verify(Buffer.from(await response.arrayBuffer()), expected, url);
}
async function copy(p) {
  await mkdir(dirname(join(out, p)), { recursive: true });
  await copyFile(join(repo, p), join(out, p));
}

await mkdir(out, { recursive: true });
if ((await readdir(out)).length) throw new Error('Output directory must be empty: ' + out);
const assetPath = join(out, 'vendor', 'mediapipe');
const cached = process.env.FIT_VENDOR_DIR;
let temp;
try {
  let upstream = cached;
  if (!cached) {
    temp = await mkdtemp(join(tmpdir(), 'ibra-mediapipe-'));
    const archive = join(temp, 'tasks-vision.tgz');
    const [bundle, model] = await Promise.all([
      fetchVerified(packageURL, packageSha),
      fetchVerified(modelURL, files['pose_landmarker_lite.task']),
    ]);
    await writeFile(archive, bundle);
    const entries = Object.keys(files).filter(p => p !== 'pose_landmarker_lite.task' && p !== 'LICENSE').map(p => 'package/' + p);
    const { status, error, stderr } = spawnSync('tar', ['-xzf', archive, '-C', temp, ...entries], { encoding: 'utf-8' });
    if (status !== 0) throw new Error('Could not unpack pinned MediaPipe SDK: ' + (error?.message || stderr));
    upstream = join(temp, 'package');
    await writeFile(join(upstream, 'pose_landmarker_lite.task'), model);
    await copyFile(join(repo, 'third_party', 'mediapipe', 'LICENSE'), join(upstream, 'LICENSE'));
  }
  for (const [p, sha] of Object.entries(files)) {
    const dest = join(assetPath, p);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, verify(await readFile(join(upstream, p)), sha, p));
  }
  for (const p of ['index.html', 'style.css', 'manifest.webmanifest', 'sw.js']) await copy(p);
  for (const item of await readdir(repo, { withFileTypes: true })) {
    if (item.isFile() && item.name.endsWith('.mjs')) await copy(item.name);
  }
  for (const p of ['app-icon.png', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) await copy('assets/' + p);
  await writeFile(join(assetPath, 'SHA256SUMS'), Object.entries(files).map(([p, sha]) => `${sha}  ${p}`).join('\n') + '\n');
  console.log('Packaged frontend and verified all local inference assets:', out);
} finally {
  if (temp) await rm(temp, { recursive: true, force: true });
}
