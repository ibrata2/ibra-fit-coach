import { detectPose } from './pose.mjs';

export const ANGLES = { front: 'قدّام', back: 'ورا', left: 'الجانب الأيسر', right: 'الجانب الأيمن' };
const urls = new Map();
const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

// One temporary object URL per angle. No persistent storage or network calls.
export function getPreview(angle) { return urls.get(angle) ?? null; }
export function setPreview(angle, file) {
  if (!Object.hasOwn(ANGLES, angle)) throw new Error('ما معروف اتجاه الصورة.');
  const heifWithoutType = !file.type && /\.hei[cf]$/i.test(file.name || '');
  if ((!allowed.has(file.type) && !heifWithoutType) || !file.size || file.size > 15 * 1024 * 1024) {
    throw new Error('اختار JPG أو PNG أو WebP بحجم أقل من 15 ميغابايت. HEIC يشتغل إذا متصفحك يدعمه.');
  }
  const next = URL.createObjectURL(file);
  removePreview(angle);
  urls.set(angle, next);
  return next;
}
export function removePreview(angle) {
  const url = urls.get(angle);
  if (url) URL.revokeObjectURL(url);
  urls.delete(angle);
}
export function clearPreviews() {
  for (const angle of urls.keys()) removePreview(angle);
}

export function assessSample(width, height, rgba) {
  const flags = [];
  if (width < 240 || height < 320) flags.push('جرّب صورة أوضح وأكبر');
  if (height <= width) flags.push('خلّي الكاميرا بالطول وخلي مساحة كافية بالإطار');
  let sum = 0, squares = 0;
  const count = rgba.length / 4;
  for (let i = 0; i < rgba.length; i += 4) {
    const value = .2126 * rgba[i] + .7152 * rgba[i+1] + .0722 * rgba[i+2];
    sum += value;
    squares += value * value;
  }
  const mean = sum / count;
  const spread = Math.sqrt(Math.max(0, squares / count - mean * mean));
  if (mean < 65) flags.push('الإضاءة ضعيفة، جرّب ضو يكفي');
  else if (mean > 225) flags.push('الصورة ساطعة، جرّب ضو أهدأ');
  else if (spread < 18) flags.push('التباين ضعيف، جرّب خلفية أوضح');
  return flags;
}

export async function reviewPreview(url, angle, isCurrent = () => true) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const { naturalWidth: width, naturalHeight: height } = img;
  if (!width || !height) throw new Error('Unreadable image.');
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 64 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return { flags: [], reviewed: false, pose: { status: 'unavailable' } };
  try {
    context.fillStyle = '#808080';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    const sample = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const flags = assessSample(width, height, sample);
    let pose = { status: 'too-small' };
    if (width >= 180 && height >= 250 && isCurrent()) {
      const frame = document.createElement('canvas');
      const limit = Math.min(1, 720 / Math.max(width, height));
      frame.width = Math.max(1, Math.round(width * limit));
      frame.height = Math.max(1, Math.round(height * limit));
      try {
        const pixels = frame.getContext('2d');
        if (!pixels) throw new Error('Canvas unavailable.');
        pixels.fillStyle = '#808080';
        pixels.fillRect(0, 0, frame.width, frame.height);
        pixels.drawImage(img, 0, 0, frame.width, frame.height);
        pose = await detectPose(frame, angle, isCurrent);
      } catch {
        pose = { status: 'unavailable' };
      } finally {
        frame.getContext('2d')?.clearRect(0, 0, frame.width, frame.height);
        frame.width = frame.height = 0;
      }
    }
    return { flags, reviewed: true, pose };
  } catch {
    return { flags: [], reviewed: false, pose: { status: 'unavailable' } };
  } finally {
    context.clearRect(0, 0, canvas.width, canvas.height);
    canvas.width = canvas.height = 0;
    img.removeAttribute('src');
  }
}
