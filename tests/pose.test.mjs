import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addFormCues, formCueCodes, summarizeLandmarks } from '../pose.mjs';

function body(points) {
  return Object.fromEntries(Object.entries(points).map(([id, p]) => [id, { x:p[0], y:p[1], visibility:p[2] ?? .99 }]));
}

test('front or back landmarks classify visible stance, not body size from whole-frame proportions', () => {
  const wellFramed = body({
    11:[.35,.22],12:[.65,.22],23:[.41,.47],24:[.59,.47],
    27:[.32,.88],28:[.68,.88],
  });
  assert.deepEqual(summarizeLandmarks(wellFramed,600,800,'front'), { status:'observed', stance:'wide' });
  const close = { ...wellFramed, 27:{...wellFramed[27],x:.44}, 28:{...wellFramed[28],x:.56} };
  assert.deepEqual(summarizeLandmarks(close,600,800,'back'), { status:'observed', stance:'close' });
  assert.deepEqual(summarizeLandmarks({ ...close, 28:{...close[28],visibility:.20} },600,800,'front'), { status:'incomplete' });
  assert.deepEqual(summarizeLandmarks(wellFramed,600,800,'left'), { status:'incomplete' });
});

test('side views distinguish neutral visible rotation from a flexed reference', () => {
  const upright = body({ 11:[.47,.20],12:[.49,.21],23:[.48,.46],24:[.50,.47],25:[.49,.68],27:[.50,.91] });
  const flexed = { ...upright, 11:{...upright[11],x:.35}, 12:{...upright[12],x:.37}, 25:{...upright[25],x:.66} };
  assert.deepEqual(summarizeLandmarks(upright,600,800,'left'), { status:'observed',side:'upright' });
  assert.deepEqual(summarizeLandmarks(flexed,600,800,'right'), { status:'observed',side:'flexed' });
});

test('uncertain or contradictory photos do not change course; corroborated pose only changes form cues', () => {
  const wide = { status:'observed', stance:'wide' };
  const close = { status:'observed', stance:'close' };
  const side = { status:'observed', side:'flexed' };
  assert.deepEqual(formCueCodes({front:wide,back:close,left:side}),[]);
  const codes = formCueCodes({front:wide,back:wide,left:side,right:side});
  assert.deepEqual(codes,['comfortable-stance','chair-rehearsal']);
  const baseline = { goal:'muscle', days:[{kind:'strength', moves:[{sets:2}]},{kind:'cardio'}] };
  const plan = addFormCues(baseline,codes);
  assert.equal(plan.goal,baseline.goal);
  assert.equal(plan.days[0].cues.length,2);
  assert.deepEqual(plan.days[0].moves,baseline.days[0].moves);
  assert.equal(plan.days[1],baseline.days[1]);
  assert.ok(!('cues' in baseline.days[0]));
});
