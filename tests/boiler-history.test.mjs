/**
 * Behavior tests for the boiler history sheet of glowstat-heating-card: week switcher, daily
 * columns, day details, weekly total and average, and missing or failed data.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, click, mkHass, mount, text, tick } from './helpers.mjs';

const OV = 'sensor.smartheatzones_overview';

const overview = () => ({
  state: 'on',
  attributes: {
    schema: 1,
    boiler: { entity: 'switch.boiler', running: false, held_by: [], afterheat_zones: [], starts_today: 0, runtime_today_s: 0, afterheat_joins_today: 0, failed_action: null },
    zones: [{ name: 'Living', entity_id: 'climate.living', hvac_mode: 'heat', hvac_action: 'idle', preset: 'auto', current: 20, target: 21, relay_fault: [], reason: { code: 'target_reached', target: 21 } }],
    health: { groups: {} },
  },
});

/** ISO time of `day` days and `hour` hours after the local midnight in `startMs`. */
const at = (startMs, day, hour) => {
  const d = new Date(startMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + day, 0, hour * 60).toISOString();
};
const startOf = (path) => Date.parse(path.match(/history\/period\/([^?]+)/)[1]);

/** The boiler and the zone run on Tuesday 06-08 of whatever week is asked for. */
const week = (firstDay = 0) => (path) => {
  const s = startOf(path);
  const steps = [[firstDay, 0, false], [firstDay > 1 ? firstDay : 1, 6, true], [firstDay > 1 ? firstDay : 1, 8, false]];
  if (path.includes('switch.boiler')) return [steps.map(([d, h, on]) => ({ state: on ? 'on' : 'off', last_changed: at(s, d, h) }))];
  return [steps.map(([d, h, on]) => ({ state: 'heat', last_changed: at(s, d, h), attributes: { hvac_action: on ? 'heating' : 'idle', current_temperature: on ? 20 : 21, temperature: 21 } }))];
};

function setup(history) {
  const win = boot();
  const m = mkHass({ [OV]: overview() }, { history });
  const el = mount(win, 'glowstat-heating-card', { entity: OV, layout: 'list', show_eta: false }, m.hass);
  return { win, el, ...m };
}

/** Open the sheet from the boiler strip and wait for its history. */
async function openSheet(history) {
  const ctx = setup(history);
  await tick();
  click(ctx.win, ctx.el, '.boiler [data-boiler]');
  await tick();
  return ctx;
}
const q = (el, sel) => el.shadowRoot.querySelector(sel);
const all = (el, sel) => [...el.shadowRoot.querySelectorAll(sel)];

test('the boiler strip opens the card\'s own history sheet for the current week', async () => {
  const ctx = setup(week());
  const seen = [];
  ctx.win.document.addEventListener('hass-more-info', (e) => seen.push(e.detail));
  await tick();
  click(ctx.win, ctx.el, '.boiler [data-boiler]');
  await tick();
  assert.match(text(ctx.el, '.bh-week'), /Week \d+ · This week/);
  assert.equal(all(ctx.el, '.bh-col').length, 7);
  assert.equal(q(ctx.el, '.bh-nav[data-week="-1"]'), null);
  assert.equal(q(ctx.el, '.bh-next').disabled, true);
  assert.deepEqual(seen, []);
});

test('the previous week shows the day details, the weekly total and the daily average', async () => {
  const ctx = await openSheet(week());
  click(ctx.win, ctx.el, '.bh-prev');
  await tick();
  assert.match(text(ctx.el, '.bh-week'), /Last week/);
  assert.match(text(ctx.el, '.bh-sum'), /Daily average: 17 min/);
  click(ctx.win, ctx.el, '.bh-col[data-bhday="1"]');
  assert.match(text(ctx.el, '.bh-facts'), /2 h 0 min ?runtime ?2 h 0 min ?average run ?1 ?starts ?2 h 0 min ?longest/);
  assert.equal(all(ctx.el, '.bh-zone').length, 1);
  assert.ok(q(ctx.el, '.bh-zone .seg'));
  assert.ok(q(ctx.el, '.bh-zone svg path'));
  click(ctx.win, ctx.el, '.bh-boiler .seg');
  assert.match(text(ctx.el, '.bh-tip'), /06:00.*08:00.* · 2 h 0 min/);
});

test('days before the oldest recorded state read as no data and stay out of the average', async () => {
  const ctx = await openSheet(week(3));
  click(ctx.win, ctx.el, '.bh-prev');
  await tick();
  assert.equal(all(ctx.el, '.bh-col.nodata').length, 3);
  assert.match(text(ctx.el, '.bh-sum'), /Daily average: 30 min/);
});

test('a failed history request is shown and logged', async () => {
  let broken = false;
  const good = week();
  const ctx = setup((path) => { if (broken) throw new Error('boom'); return good(path); });
  const logged = [];
  ctx.win.console.error = (...a) => logged.push(a.join(' '));
  await tick();
  broken = true;
  click(ctx.win, ctx.el, '.boiler [data-boiler]');
  await tick();
  assert.match(text(ctx.el, '.bh-error'), /could not be loaded/i);
  assert.ok(logged.some((l) => l.includes('history request failed')));
});

test('an overview update keeps the sheet and the selected week; the close button ends it', async () => {
  const ctx = await openSheet(week());
  click(ctx.win, ctx.el, '.bh-prev');
  await tick();
  const sheet = q(ctx.el, '.sheet');
  const next = overview();
  next.attributes.boiler.starts_today = 4;
  ctx.el.hass = { ...ctx.hass, states: { [OV]: next } };
  assert.equal(q(ctx.el, '.sheet'), sheet);
  click(ctx.win, ctx.el, '.sheet .x');
  assert.equal(q(ctx.el, '.sheet'), null);
  assert.match(text(ctx.el, '.bcount'), /4 starts/);
});

test('a sheet lost to an unavailable overview does not freeze the card', async () => {
  const ctx = await openSheet(week());
  ctx.el.hass = { ...ctx.hass, states: { [OV]: { state: 'unavailable', attributes: {} } } };
  click(ctx.win, ctx.el, '.bh-prev');
  await tick();
  assert.equal(q(ctx.el, '.sheet'), null);
  ctx.el.hass = { ...ctx.hass, states: { [OV]: overview() } };
  assert.ok(q(ctx.el, '.boiler'));
});

/** Climate rows as Home Assistant sends them: attribute changes move last_updated, last_changed stays. */
const attributeOnly = (path) => {
  const s = startOf(path);
  const rows = [[0, 0, false], [1, 4, true], [1, 5, false], [1, 23, true], [1, 23.5, false]];
  if (path.includes('switch.boiler')) return [rows.map(([d, h, on]) => ({ state: on ? 'on' : 'off', last_changed: at(s, d, h) }))];
  return [rows.map(([d, h, on]) => ({ state: 'heat', last_changed: at(s, -2, 0), last_updated: at(s, d, h), attributes: { hvac_action: on ? 'heating' : 'idle', current_temperature: on ? 22.5 : 23.5, temperature: 23 } }))];
};

test('zone periods and temperatures follow last_updated, where attribute changes are recorded', async () => {
  const ctx = await openSheet(attributeOnly);
  click(ctx.win, ctx.el, '.bh-prev');
  await tick();
  click(ctx.win, ctx.el, '.bh-col[data-bhday="1"]');
  assert.equal(all(ctx.el, '.bh-zone .seg').length, 2);
  assert.match(text(ctx.el, '.bh-zone .bh-row'), /1 h 30 min/);
  const line = q(ctx.el, '.bh-zone svg path').getAttribute('d');
  assert.equal(line.match(/L/g).length, 5);
  assert.match(line, /L100\.00 [0-9.]+$/);
});

test('the average run of the selected day stands right after its runtime', async () => {
  const ctx = await openSheet(attributeOnly);
  click(ctx.win, ctx.el, '.bh-prev');
  await tick();
  click(ctx.win, ctx.el, '.bh-col[data-bhday="1"]');
  assert.match(text(all(ctx.el, '.bh-facts div')[0]), /1 h 30 min ?runtime/);
  assert.match(text(all(ctx.el, '.bh-facts div')[1]), /45 min ?average run/);
  click(ctx.win, ctx.el, '.bh-col[data-bhday="2"]');
  assert.match(text(all(ctx.el, '.bh-facts div')[1]), /0 min ?average run/);
});

/** Two runs in the asked week: Tuesday 23:00 to Wednesday 01:00, and Thursday 10:00-10:30. */
const overMidnight = (path) => {
  const s = startOf(path);
  const rows = [[0, 0, false], [1, 23, true], [2, 1, false], [3, 10, true], [3, 10.5, false]];
  if (path.includes('switch.boiler')) return [rows.map(([d, h, on]) => ({ state: on ? 'on' : 'off', last_changed: at(s, d, h) }))];
  return [[]];
};

test('the whole week has its own four cards under the day columns', async () => {
  const ctx = await openSheet(overMidnight);
  click(ctx.win, ctx.el, '.bh-prev');
  await tick();
  const box = q(ctx.el, '.bh-weekfacts');
  assert.ok(box, 'weekly cards');
  assert.equal(box.previousElementSibling.className, 'bh-cols');
  assert.match(text(ctx.el, '.bh-weekfacts'), /2 h 30 min ?runtime ?1 h 15 min ?average run ?2 ?starts ?2 h 0 min ?longest/);
  click(ctx.win, ctx.el, '.bh-col[data-bhday="3"]');
  assert.match(text(ctx.el, '.bh-weekfacts'), /2 h 30 min ?runtime/);
  assert.match(text(ctx.el, '.bh-sum'), /Daily average: 21 min/);
});
