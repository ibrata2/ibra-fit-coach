import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateProfile, chooseGoal, buildPlan, settings, goals, food } from '../planner.mjs';

const profile = { age: 29, height: 173, weight: 73, gear: 'body', level: 'new', days: 3, goal: 'muscle', priority: '' };

test('input validation rejects minors, invalid measurements, and missing autosuggest priority', () => {
  for (const change of [{ age: 17 }, { height: 0 }, { weight: NaN }, { gear: 'missing' }, { days: 1 }, { goal: 'auto' }]) {
    assert.ok(validateProfile({ ...profile, ...change }));
  }
  assert.equal(validateProfile(profile), '');
  assert.equal(validateProfile({ ...profile, goal: 'auto', priority: 'unsure' }), '');
});

test('auto matches self-stated priorities, not pictures or body measurements', () => {
  const auto = { ...profile, goal: 'auto', priority: 'size' };
  assert.equal(chooseGoal(auto).goal, 'muscle');
  assert.equal(chooseGoal({ ...auto, level: 'regular' }).goal, 'bulk');
  assert.equal(chooseGoal({ ...auto, priority: 'less' }).goal, 'lean');
  assert.deepEqual(chooseGoal({ ...auto, weight: 195, height: 245 }), chooseGoal(auto));
  assert.equal(chooseGoal({ ...auto, weight: 195, priority: 'unsure' }).goal, 'muscle');
});

test('all paths honor selected days, include recovery, and vary movements by equipment', () => {
  const templates = new Set();
  for (const gear of Object.keys(settings.gear)) {
    for (const level of Object.keys(settings.level)) {
      for (const goal of Object.keys(goals)) {
        assert.ok(food[goal].tips.length);
        for (const days of [2,3,4,5]) {
          const week = buildPlan({ ...profile, gear, level, days, goal }, goal).days;
          assert.equal(week.length, 7);
          assert.equal(week.filter(d => d.kind !== 'rest').length, days);
          assert.ok(week.filter(d => d.kind === 'strength').length >= 2);
          for (let i = 0; i < 6; i++) assert.ok(week[i].kind !== 'strength' || week[i+1].kind !== 'strength');
          assert.equal(week[0].moves.length, 4);
          templates.add(week[0].moves[0].name);
        }
      }
    }
  }
  assert.equal(templates.size, 3);
});

test('65+ stays at beginner volume; no exercise is based on photo/weight assumptions', () => {
  const known = { ...profile, level: 'regular', goal: 'bulk' };
  assert.equal(buildPlan(known, 'bulk').days[0].moves[0].sets, 3);
  assert.equal(buildPlan({ ...known, age: 67 }, 'bulk').days[0].moves[0].sets, 2);
  assert.deepEqual(buildPlan({ ...known, weight: 90 }, 'bulk'), buildPlan(known, 'bulk'));
});
