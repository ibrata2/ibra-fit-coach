import { goals, settings, validateProfile, chooseGoal, buildPlan, meals, food } from './planner.mjs';
import { ANGLES, getPreview, setPreview, removePreview, clearPreviews, reviewPreview } from './photos.mjs';
import { disposePoseEngine, formCueCodes, addFormCues } from './pose.mjs';

const get = id => document.getElementById(id);
const storageKey = 'ibra-fit-coach-v01';
const form = get('plan-form');
const formError = get('form-error');
const suggestion = get('suggestion');
const blank = () => ({ profile: null, goal: null, done: [] });
let state = blank();
let proposal = null;
const reviews = new Map();
const checking = new Map();
let applying = false;
let sessionCues = [];
let sessionVersion = 0;

function safe(value) {
  return String(value).replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
}

function showStorageWarning() { get('storage-warning').hidden = false; }
function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)); }
  catch { showStorageWarning(); }
}

function profileFromForm() {
  const data = new FormData(form);
  return {
    age: Number(data.get('age')),
    height: Number(data.get('height')),
    weight: Number(data.get('weight')),
    gear: data.get('gear'),
    level: data.get('level'),
    days: Number(data.get('days')),
    goal: data.get('goal'),
    priority: data.get('priority'),
  };
}

function updateGoalControls() {
  const auto = get('goal').value === 'auto';
  get('priority-wrap').hidden = !auto;
  get('priority').disabled = !auto;
  get('priority').required = auto;
  get('submit-plan').textContent = auto ? 'اقترحلي هدف' : 'طلّع كورسي';
}

function hideProposal() {
  proposal = null;
  suggestion.hidden = true;
}

async function apply(profile, goal) {
  if (applying) return;
  applying = true;
  const started = sessionVersion;
  const submit = get('submit-plan');
  submit.disabled = true;
  hideProposal();
  try {
    const reviewsInProgress = [...checking.values()];
    get('applying-note').hidden = !reviewsInProgress.length;
    if (reviewsInProgress.length) await Promise.allSettled(reviewsInProgress);
    if (sessionVersion !== started) return;
    const same = JSON.stringify(profile) === JSON.stringify(state.profile) && goal === state.goal;
    sessionCues = formCueCodes(Object.fromEntries([...reviews].map(([angle, review]) => [angle, review.pose])));
    state = { profile, goal, done: same ? state.done : [] };
    save();
    render();
    get('plan-title').focus();
  } finally {
    get('applying-note').hidden = true;
    submit.disabled = false;
    applying = false;
  }
}

function dayView(day, index) {
  const done = state.done.includes(index);
  const details = day.moves ? `<details><summary>عرض التمارين (${day.moves.length})</summary><ol class="moves">${day.moves.map(
    ({ name, cue, sets, reps }) => `<li><b>${safe(name)}</b> <bdi>${sets} × ${reps}</bdi><small>${safe(cue)}</small></li>`
  ).join('')}</ol></details>` : '';
  const cues = day.cues?.length ? `<div class="form-cues">${day.cues.map(cue => `<p><b>${safe(cue.title)}.</b> ${safe(cue.text)}</p>`).join('')}</div>` : '';
  return `<article class="day ${day.kind}"><span class="day-num">اليوم ${index + 1}</span><h4>${safe(day.title)}</h4><p>${safe(day.intro)}</p>${cues}${details}
  ${day.kind === 'rest' ? '' : `<label class="done"><input type="checkbox" data-day="${index}" ${done ? 'checked' : ''}> أنجزت اليوم ${index + 1}</label>`}</article>`;
}

function renderProgress(plan) {
  const completed = state.done.filter(i => plan.days[i]?.kind !== 'rest' && !!plan.days[i]).length;
  get('progress').innerHTML = `<span>${completed} من ${plan.activeDays} أيام مكتملة</span><progress max="${plan.activeDays}" value="${completed}" aria-label="إنجاز الأسبوع"></progress>`;
}

function render() {
  if (!state.profile) {
    get('plan-output').hidden = true;
    get('food-output').hidden = true;
    get('food-empty').hidden = false;
    return;
  }
  const plan = addFormCues(buildPlan(state.profile, state.goal), sessionCues);
  get('plan-output').hidden = false;
  renderPhotoSummary();
  get('plan-title').textContent = goals[plan.goal];
  get('plan-settings').textContent = `${plan.activeDays} أيام نشاط · ${settings.gear[state.profile.gear]}`;
  get('profile-summary').textContent = `الطول ${state.profile.height} سم · الوزن المسجّل ${state.profile.weight} كغم${state.profile.age >= 65 ? ' · خطة بداية خفيفة، اسأل مختص عن تمارين التوازن المناسبة إلك.' : ''}`;
  renderProgress(plan);
  get('week').innerHTML = plan.days.map(dayView).join('');
  const guidance = food[plan.goal];
  get('food-empty').hidden = true;
  get('food-output').hidden = false;
  get('food-output').innerHTML = `<section class="food-tip"><h3>${safe(goals[plan.goal])}</h3><p>${safe(guidance.summary)}</p><ul>
  ${guidance.tips.map(t => `<li>${safe(t)}</li>`).join('')}</ul></section><h3>مثال يوم واحد</h3>
  <div class="meal-grid">${meals.map(([name, detail]) => `<article class="meal"><h4>${safe(name)}</h4><p>${safe(detail)}</p></article>`).join('')}</div>
  <p class="hint">بدّل اللي ما يناسبك بحكم الحساسية أو تفضيلاتك. الأمثلة مو حمية علاجية وما بيها مقادير إلزامية.</p>`;
}

form.addEventListener('input', () => { hideProposal(); formError.hidden = true; });
get('goal').addEventListener('change', updateGoalControls);
form.addEventListener('submit', e => {
  e.preventDefault();
  const profile = profileFromForm();
  const error = validateProfile(profile);
  if (error) {
    formError.textContent = error;
    formError.hidden = false;
    return;
  }
  formError.hidden = true;
  const selected = chooseGoal(profile);
  if (profile.goal !== 'auto') { apply(profile, selected.goal); return; }
  proposal = { profile, goal: selected.goal };
  get('suggestion-title').textContent = `أقترح: ${goals[selected.goal]}`;
  get('suggestion-reason').textContent = selected.reason;
  suggestion.hidden = false;
  get('accept').focus();
});
get('accept').addEventListener('click', () => { if (proposal) apply(proposal.profile, proposal.goal); });
get('dismiss').addEventListener('click', () => { hideProposal(); get('goal').focus(); });
get('week').addEventListener('change', e => {
  if (!e.target.matches('[data-day]') || !state.profile) return;
  const index = Number(e.target.dataset.day);
  const plan = buildPlan(state.profile, state.goal);
  if (!plan.days[index] || plan.days[index].kind === 'rest') return;
  const done = new Set(state.done);
  if (e.target.checked) done.add(index); else done.delete(index);
  state.done = [...done];
  save();
  renderProgress(plan);
});

function showTab(id, moveFocus = false) {
  if (!['workout','nutrition','photos'].includes(id)) return;
  for (const btn of document.querySelectorAll('.tabs button')) {
    const active = btn.dataset.tab === id;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    get(btn.dataset.tab).hidden = !active;
  }
  if (id === 'photos') renderPhotos();
  if (moveFocus) document.querySelector(`[data-tab="${id}"]`).focus();
}

document.querySelector('.tabs').addEventListener('click', e => {
  if (e.target.matches('[data-tab]')) showTab(e.target.dataset.tab);
});
get('open-photo-check').addEventListener('click', () => showTab('photos', true));
get('return-to-workout').addEventListener('click', () => showTab('workout', true));
get('nutrition').addEventListener('click', e => {
  if (e.target.matches('[data-open]')) showTab(e.target.dataset.open, true);
});

function photoStatus(message) { get('photo-status').textContent = message; }

const poseNotes = {
  observed: 'ظهرت نقاط الوقفة بالصورة.',
  'not-seen': 'الوقفة مو واضحة. جرّب صورة لشخص واحد والجسم كامل.',
  multiple: 'ظهر أكثر من شخص. جرّب صورة إلك وحدك.',
  incomplete: 'بعض نقاط الوقفة مو واضحة؛ خلي الكتف والحوض والرجلين داخل الإطار.',
  angle: 'هاي اللقطة مو واضحة لهالاتجاه أو الوقفة متغيّرة؛ جرّب تعيدها.',
  'too-small': 'الصورة أصغر من المطلوب حتى نقرأ الوقفة.',
  unavailable: 'تحليل الوقفة ما اشتغل على هالجهاز أو النسخة. تگدر تكمل بدون صور.',
};
function photoNote(key) {
  if (checking.has(key)) return 'جاري تحليل الصورة على جهازك…';
  const review = reviews.get(key);
  if (!review?.reviewed) return poseNotes.unavailable;
  const notes = [poseNotes[review.pose?.status] ?? poseNotes.unavailable, ...review.flags];
  return notes.join(' · ');
}

function renderPhotoSummary() {
  const box = get('photo-summary');
  const selected = Object.entries(ANGLES).filter(([key]) => getPreview(key));
  box.hidden = !selected.length;
  if (!selected.length) { box.replaceChildren(); return; }
  const ready = selected.filter(([key]) => reviews.get(key)?.pose?.status === 'observed').length;
  const summary = sessionCues.length
    ? 'ضفنا تهيئة للحركة بأيام المقاومة بالاعتماد على الإشارات المتفقة من الصور المتقابلة.'
    : 'إذا ما توفرت صورتين متقابلتين بإشارات متفقة، الكورس يبقى على بياناتك بدون توصية من الصور.';
  box.innerHTML = `<h4>فحص الصور على جهازك</h4><p>${selected.length} من 4 صور معروضة · رصدنا نقاط الوقفة في ${ready}.</p>
    <ul>${selected.map(([key,name]) => `<li><b>${safe(name)}:</b> ${safe(photoNote(key))}</li>`).join('')}</ul>
    <p class="hint">${safe(summary)} الخطة الغذائية، أيام التدريب والمقاومة مو تشخيص من الصور.</p>
    <button type="button" class="danger" id="clear-keep-course">احذف الصور وخلي الكورس</button>`;
}

function renderPhotos() {
  const gallery = get('gallery');
  const previews = Object.entries(ANGLES).map(([key, name]) => ({ key, name, url: getPreview(key) }));
  get('clear-photos').disabled = previews.every(p => !p.url);
  gallery.innerHTML = previews.map(({ key, name, url }) => {
    const photo = url
      ? `<figure><img src="${safe(url)}" alt="معاينة من ${safe(name)}"><figcaption>${safe(photoNote(key))}</figcaption>
        <button type="button" class="danger" data-remove="${key}" aria-label="حذف معاينة ${safe(name)}">حذف المعاينة</button></figure>`
      : '<p>ماكو صورة معروضة.</p>';
    return `<article class="photo-card"><h3>${safe(name)}</h3>${photo}
    <label class="plain photo-pick">${url ? 'بدّل الصورة' : 'أضف صورة'}<input aria-label="اختار صورة ${safe(name)}" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" data-angle="${key}"></label></article>`;
  }).join('');
  renderPhotoSummary();
}

function wipeAngle(key) {
  removePreview(key);
  checking.delete(key);
  reviews.delete(key);
  if (!Object.keys(ANGLES).some(angle => getPreview(angle))) disposePoseEngine();
}

function wipeAll(keepCourseCues = false) {
  clearPreviews();
  checking.clear();
  reviews.clear();
  disposePoseEngine();
  if (!keepCourseCues) {
    sessionVersion++;
    sessionCues = [];
  }
}

get('gallery').addEventListener('change', e => {
  const file = e.target.files?.[0];
  if (!file) return;
  const key = e.target.dataset.angle;
  let preview;
  try {
    preview = setPreview(key, file);
  } catch (error) {
    photoStatus(error.message);
    e.target.value = '';
    return;
  }
  reviews.delete(key);
  const work = reviewPreview(preview, key, () => getPreview(key) === preview).then(result => {
    if (getPreview(key) !== preview) return;
    checking.delete(key);
    reviews.set(key, result);
    photoStatus('معاينة مؤقتة، الصورة ما انحفظت وما انرفعت.');
    renderPhotos();
  }, () => {
    if (getPreview(key) !== preview) return;
    wipeAngle(key);
    renderPhotos();
    photoStatus('متصفحك ما گدر يعرض هاي الصورة، جرّب نسخة JPG.');
  });
  checking.set(key, work);
  photoStatus('نحلّل الوقفة وجودة الصورة على جهازك فقط…');
  renderPhotos();
});
get('gallery').addEventListener('click', e => {
  if (!e.target.matches('[data-remove]')) return;
  wipeAngle(e.target.dataset.remove);
  photoStatus('انمسحت المعاينة فقط. الصورة الأصلية تبقى بمعرضك.');
  renderPhotos();
});
get('clear-photos').addEventListener('click', () => {
  wipeAll();
  render();
  renderPhotos();
  photoStatus('انمسحت كل المعاينات.');
});
get('photo-summary').addEventListener('click', e => {
  if (!e.target.matches('#clear-keep-course')) return;
  wipeAll(true);
  renderPhotos();
  get('plan-title').focus();
  photoStatus('انمسحت المعاينات، الكورس بقى.');
});
window.addEventListener('pagehide', () => {
  wipeAll();
  get('gallery').replaceChildren();
  photoStatus('');
  render();
});
window.addEventListener('pageshow', e => {
  if (!e.persisted) return;
  render();
  if (!get('photos').hidden) renderPhotos();
});

let installEvent;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; });
get('install').addEventListener('click', async () => {
  if (installEvent) {
    const event = installEvent;
    installEvent = null;
    try { await event.prompt(); return; } catch {}
  }
  get('install-dialog').showModal();
});

get('reset').addEventListener('click', () => get('reset-dialog').showModal());
get('confirm-reset').addEventListener('click', () => {
  let profileCleared = true;
  try { localStorage.removeItem(storageKey); } catch { profileCleared = false; }
  wipeAll();
  state = blank();
  form.reset();
  updateGoalControls();
  hideProposal();
  formError.hidden = true;
  render();
  if (!profileCleared) showStorageWarning();
  if (profileCleared) photoStatus('انمسحت الخطة والمعاينات من هذا المتصفح.');
  else photoStatus('المعاينات راحت؛ إذا الخطة ما انمسحت، امسح بيانات الموقع من إعدادات المتصفح.');
  get('reset-dialog').close();
  showTab('photos', true);
});

try {
  const raw = localStorage.getItem(storageKey);
  if (raw) {
    const data = JSON.parse(raw);
    if (!validateProfile(data.profile) && Object.hasOwn(goals, data.goal)) {
      state = {
        profile: data.profile,
        goal: data.goal,
        done: Array.isArray(data.done)
          ? [...new Set(data.done.filter(i => Number.isInteger(i) && i >= 0 && i < 7))]
          : [],
      };
      for (const [name, value] of Object.entries(data.profile)) {
        const field = form.elements.namedItem(name);
        if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) field.value = value ?? '';
      }
    }
  }
} catch { showStorageWarning(); }

updateGoalControls();
render();
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
