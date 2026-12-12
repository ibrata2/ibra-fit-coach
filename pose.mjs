const base = new URL('./vendor/mediapipe/', import.meta.url);
let engine, starting;
let generation = 0;

async function startEngine() {
  if (engine) return engine;
  if (starting) return starting;
  const seen = generation;
  const load = (async () => {
    const { FilesetResolver, PoseLandmarker } = await import('./vendor/mediapipe/vision_bundle.mjs');
    const fileset = await FilesetResolver.forVisionTasks(new URL('wasm', base).href);
    const ready = await PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: new URL('pose_landmarker_lite.task', base).href, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numPoses: 2,
      minPoseDetectionConfidence: 0.58,
      minPosePresenceConfidence: 0.57,
      outputSegmentationMasks: false,
    });
    if (seen !== generation) {
      ready.close();
      throw new Error('Pose session ended.');
    }
    engine = ready;
    return engine;
  })();
  starting = load;
  try { return await load; }
  finally { if (starting === load) starting = null; }
}

export function disposePoseEngine() {
  generation++;
  const model = engine;
  engine = starting = null;
  try { model?.close(); } catch {}
}

export async function detectPose(canvas, view, isCurrent = () => true) {
  const model = await startEngine();
  if (!isCurrent()) return { status: 'ended' };
  const result = model.detect(canvas);
  if (!result.landmarks?.length) return { status: 'not-seen' };
  if (result.landmarks.length !== 1) return { status: 'multiple' };
  return summarizeLandmarks(result.landmarks[0], canvas.width, canvas.height, view);
}

function measured(landmarks, id, w, h) {
  const p = landmarks?.[id];
  const confidence = p?.visibility ?? 0;
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || confidence < .58 ||
      p.x < .025 || p.x > .975 || p.y < .025 || p.y > .975) return null;
  return { x: p.x * w, y: p.y * h, confidence };
}

const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const degrees = radians => radians * 180 / Math.PI;
function angleBetween(a, b, c) {
  const ab = length(a,b), cb = length(c,b);
  if (!ab || !cb) return NaN;
  const cosine = ((a.x-b.x)*(c.x-b.x)+(a.y-b.y)*(c.y-b.y))/(ab*cb);
  return degrees(Math.acos(Math.max(-1, Math.min(1, cosine))));
}

export function summarizeLandmarks(landmarks, w, h, view) {
  if (!(w>0 && h>0) || !['front','back','left','right'].includes(view)) return { status: 'incomplete' };
  const point = id => measured(landmarks, id, w, h);
  const ls = point(11), rs = point(12), lh = point(23), rh = point(24);
  const lk = point(25), rk = point(26), la = point(27), ra = point(28);
  if (view === 'front' || view === 'back') {
    if (![ls,rs,lh,rh,la,ra].every(Boolean)) return { status: 'incomplete' };
    const hipSpan = Math.abs(lh.x-rh.x);
    const torso = (length(ls,lh)+length(rs,rh))/2;
    const shoulderSpan = Math.abs(ls.x-rs.x);
    const leftOrder = Math.sign(ls.x-rs.x);
    if (torso < h*.11 || hipSpan < torso*.30 || shoulderSpan < torso*.57 ||
        Math.sign(lh.x-rh.x) !== leftOrder || Math.sign(la.x-ra.x) !== leftOrder) {
      return { status: 'angle' };
    }
    const ratio = Math.abs(la.x-ra.x)/hipSpan;
    if (ratio < .2 || ratio > 3.6) return { status: 'angle' };
    return { status: 'observed', stance: ratio < .78 ? 'close' : ratio > 1.42 ? 'wide' : 'middle' };
  }

  const sides = [[ls,lh,lk,la],[rs,rh,rk,ra]].filter(points => points.every(Boolean));
  if (!sides.length) return { status: 'incomplete' };
  sides.sort((a,b) => b.reduce((total,p) => total+p.confidence,0)-a.reduce((total,p) => total+p.confidence,0));
  const [shoulder, hip, knee, ankle] = sides[0];
  const torso = length(shoulder, hip);
  if (torso<h*.11 || (ls && rs && Math.abs(ls.x-rs.x)>torso*.48) ||
      (lh && rh && Math.abs(lh.x-rh.x)>torso*.45) || !(shoulder.y<hip.y && hip.y<knee.y && knee.y<ankle.y)) {
    return { status: 'angle' };
  }
  const lean = degrees(Math.atan2(Math.abs(shoulder.x-hip.x),Math.abs(shoulder.y-hip.y)));
  const kneeAngle = angleBetween(hip,knee,ankle);
  if (lean>52 || !Number.isFinite(kneeAngle) || kneeAngle<110) return { status: 'angle' };
  return { status: 'observed', side: lean>15 || kneeAngle<159 ? 'flexed' : 'upright' };
}

export function formCueCodes(observations) {
  const outputs = [];
  const front = observations.front, back = observations.back;
  const left = observations.left, right = observations.right;
  if (front?.status === 'observed' && back?.status === 'observed' && front.stance === back.stance) {
    if (front.stance === 'close') outputs.push('steadier-stance');
    else if (front.stance === 'wide') outputs.push('comfortable-stance');
  }
  if (left?.status === 'observed' && right?.status === 'observed' && left.side === right.side) {
    outputs.push(left.side === 'flexed' ? 'chair-rehearsal' : 'hip-hinge-rehearsal');
  }
  return outputs;
}

export const formCueCopy = {
  'steadier-stance': {
    title: 'جرّب تثبّت وقفتك قبل السكوات',
    text: 'قبل حمل الدمبل أو استخدام الجهاز، جرّب حركة السكوات بدون وزن. خلّي القدمين أقرب لعرض الحوض إذا هالوقفة أريح إلك، وثبّتهن على الأرض.',
  },
  'comfortable-stance': {
    title: 'جرّب وقفة أريح بدون وزن',
    text: 'قبل تمارين الرجل، قرّب القدمين شوي إذا ترتاح وجرّب نزلة قصيرة مسيطر عليها. مو لازم تغيّر الوقفة إذا وقفتك الحالية أريح.',
  },
  'chair-rehearsal': {
    title: 'ابدأ بتجربة جلوس وقيام',
    text: 'قبل تمارين الرجل، سوّي كم حركة قيام وجلوس بطيئة من كرسي ثابت، بدون وزن وبمدى مريح. خلّيها تجربة للحركة، مو اختبار للمفاصل.',
  },
  'hip-hinge-rehearsal': {
    title: 'جرّب حركة رجوع الحوض',
    text: 'قبل أول جولة مقاومة، جرّب حركة بدون وزن: اثنِ الركب شوي ورجّع الحوض لورا مع ظهر بوضع مريح. وقف قبل ما تحتاج تعوّض بالحركة.',
  },
};

export function addFormCues(plan, codes) {
  const cues = codes.filter(code => Object.hasOwn(formCueCopy, code)).map(code => formCueCopy[code]);
  if (!cues.length) return plan;
  return { ...plan, days: plan.days.map(day => day.kind === 'strength' ? { ...day, cues } : day) };
}
