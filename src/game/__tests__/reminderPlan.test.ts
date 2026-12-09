import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NIGHT_HOUR, NIGHT_WEEKDAY, planNights, REMINDER_IDS, WEEKS } from '../reminderPlan.ts';

test('four Friday 7 PM reminders, all in the future, unique ids', () => {
  const now = new Date(2026, 11, 9, 10, 0); // a Wednesday
  const p = planNights(now);
  assert.equal(p.length, WEEKS);
  assert.deepEqual(p.map((x) => x.id), REMINDER_IDS);
  for (const x of p) {
    assert.equal(x.at.getDay(), NIGHT_WEEKDAY);
    assert.equal(x.at.getHours(), NIGHT_HOUR);
    assert.ok(x.at > now);
  }
});

test('Friday after 7 PM starts next week', () => {
  const now = new Date(2026, 11, 11, 21, 0); // Friday night
  assert.equal(planNights(now)[0].at.getDate(), 18);
});

test('a round played earlier that day skips that night only', () => {
  const now = new Date(2026, 11, 11, 15, 0); // Friday afternoon
  const p = planNights(now, now.getTime());
  assert.equal(p.length, WEEKS);
  assert.equal(p[0].at.getDate(), 18);
});
