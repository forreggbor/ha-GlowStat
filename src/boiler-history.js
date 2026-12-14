/**
 * Boiler history sheet of glowstat-heating-card: one week at a time with a runtime column per day,
 * and for the selected day the boiler periods and what every zone did.
 * The data comes from the history log of SmartHeatZones where the overview announces one, and from
 * the recorder outside the times that log covers.
 * The heating card mixes these methods in, so this file must be bundled before it.
 */

/** Weeks offered at least by the switcher (a bit more than 90 days of history). */
const GS_BH_WEEKS = 14;

/** Version of the SmartHeatZones history contract (`history_schema`) this sheet reads. */
const GS_BH_LOG_SCHEMA = 1;

Object.assign(GS_I18N.en, {
  bh_title: 'Boiler history', bh_this: 'This week', bh_last: 'Last week', bh_ago: '{n} weeks ago', bh_week: 'Week {n}',
  bh_prev: 'Previous week', bh_next: 'Next week', bh_back: 'Back to the current week', bh_pick: 'Choose a week',
  bh_average: 'Daily average: {d}', bh_runtime: 'runtime', bh_longest: 'longest', bh_avg_run: 'average run',
  bh_boiler: 'Boiler', bh_zones: 'Who asked for heat?', bh_temp: 'temp.', bh_tap: 'Tap a period', bh_nodata: 'no data',
  bh_error: 'The history could not be loaded',
});
Object.assign(GS_I18N.hu, {
  bh_title: 'Kazán előzmények', bh_this: 'Ez a hét', bh_last: 'Múlt hét', bh_ago: '{n} héttel ezelőtt', bh_week: '{n}. hét',
  bh_prev: 'Előző hét', bh_next: 'Következő hét', bh_back: 'Vissza az aktuális hétre', bh_pick: 'Hét kiválasztása',
  bh_average: 'Napi átlag: {d}', bh_runtime: 'üzemidő', bh_longest: 'leghosszabb', bh_avg_run: 'átlag üzemidő',
  bh_boiler: 'Kazán', bh_zones: 'Ki kért hőt?', bh_temp: 'hőm.', bh_tap: 'Koppints egy sávra', bh_nodata: 'nincs adat',
  bh_error: 'Az előzmény nem tölthető be',
});

const GS_BH_CSS = `
  .bhit { display: block; width: 100%; padding: 7px 0; margin: -7px 0; border: 0; background: none; cursor: pointer; }
  .bh-switch { display: grid; grid-template-columns: 40px 1fr 40px; gap: 8px; }
  .bh-nav { border: 1px solid var(--divider-color); background: var(--secondary-background-color); border-radius: 12px; font-size: 22px; cursor: pointer; }
  .bh-nav:disabled { opacity: 0.3; cursor: default; }
  .bh-week { position: relative; display: grid; justify-items: center; padding: 6px; border-radius: 12px; background: color-mix(in srgb, var(--primary-color) 14%, transparent); }
  .bh-week span { font-size: 12px; color: var(--secondary-text-color); }
  .bh-pick { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
  .bh-back { border: 0; background: none; color: var(--primary-color); cursor: pointer; font-size: 12.5px; }
  .bh-cols { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
  .bh-col { display: grid; grid-template-rows: 112px auto auto; justify-items: center; gap: 1px; padding: 4px 0; border: 0; border-radius: 10px; background: none; cursor: pointer; font-size: 11px; color: var(--secondary-text-color); }
  .bh-col .stack { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 3px; height: 100%; width: 100%; }
  .bh-col .bar-v { display: block; width: 70%; max-width: 34px; border-radius: 6px; background: rgba(var(--h-heat), 0.55); }
  .bh-col.on { background: var(--secondary-background-color); color: var(--primary-text-color); font-weight: 700; }
  .bh-col.on .bar-v { background: rgb(var(--h-heat)); }
  .bh-col:disabled { opacity: 0.45; cursor: default; }
  .bh-sum { text-align: right; font-size: 12.5px; color: var(--secondary-text-color); margin-top: -4px; }
  .bh-day { border-top: 1px solid var(--divider-color); padding-top: 12px; font-weight: 700; }
  .bh-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
  .bh-cards div { background: var(--secondary-background-color); border-radius: 12px; padding: 8px 10px; }
  .bh-cards b { display: block; font-size: 16px; }
  .bh-cards span, .bh-axis, .bh-tip { font-size: 11.5px; color: var(--secondary-text-color); }
  .bh-row { display: grid; grid-template-columns: 76px 1fr 72px; gap: 8px; align-items: center; font-size: 12px; }
  .bh-row > :first-child { color: var(--secondary-text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bh-row > :last-child { text-align: right; }
  .bh-row .tl { height: 14px; border-radius: 7px; }
  .bh-row .seg { border: 0; padding: 0; min-width: 3px; cursor: pointer; }
  .bh-axis { display: flex; justify-content: space-between; }
  .bh-tip { text-align: center; min-height: 16px; }
  .bh-row svg { width: 100%; height: 32px; overflow: visible; }
  .bh-row svg path { fill: none; stroke: rgb(var(--h-idle)); stroke-width: 2; vector-effect: non-scaling-stroke; }
  .bh-zones { border-top: 1px solid var(--divider-color); padding-top: 12px; display: grid; gap: 10px; }
  .bh-zones h3 { margin: 0; font-size: 12.5px; }
  .bh-error { color: var(--error-color, #ef5350); font-size: 13px; }
`;

/** Local midnight of the Monday `back` weeks before the week of `now`. */
function gsBhMonday(now, back) {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7) - back * 7);
}

/** Local midnight `n` days after `date` (safe across daylight saving changes). */
function gsBhAddDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

/** ISO 8601 week number of a local date. */
function gsBhWeekNumber(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}

/** "2026. dec. 7. – dec. 13." of the week starting at `monday`. */
function gsBhRange(L, monday) {
  const md = { month: 'short', day: 'numeric' };
  const first = monday.toLocaleDateString(L.language, { year: 'numeric', ...md });
  return `${first} – ${gsBhAddDays(monday, 6).toLocaleDateString(L.language, md)}`;
}

/**
 * On periods of a history inside [from, to], adjacent samples merged.
 * @param {Array<{state: string, last_changed: string}>} rows History rows.
 * @returns {Array<{start: number, end: number}>}
 */
function gsBhPeriods(rows, from, to) {
  const out = [];
  gsHeatSegments(rows, from, to).filter((g) => g.on).forEach((g) => {
    const last = out[out.length - 1];
    if (last && g.start <= last.end) last.end = g.end;
    else out.push({ start: g.start, end: g.end });
  });
  return out;
}

/**
 * Recorder rows with one track of the history log laid over them: inside the coverage of the log
 * only the log counts, outside it only the recorder.
 * @param {Array<object>} rows Recorder rows as `gsHeatRows` shapes them.
 * @param {{coverage: number[][], periods: Array<Array<number|boolean>>, samples?: Array<Array<number|null>>}|undefined} track
 * @param {number} asked When the log was requested (ms); after that time nothing is called unknown.
 */
function gsBhMerge(rows, track, asked) {
  if (!track || !track.coverage.length) return rows;
  const samples = track.samples || [];
  const old = rows.map((r) => ({ t: Date.parse(r.last_changed), r })).filter((p) => Number.isFinite(p.t)).sort((a, b) => a.t - b.t);
  const times = [...new Set([old.map((p) => p.t), track.coverage.flat(), track.periods.flatMap((p) => [p[0], p[1]]),
    samples.map((q) => q[0])].flat())].sort((a, b) => a - b);
  const inside = (list, t) => list.some((i) => t >= i[0] && t < i[1]);
  let o = -1;
  let q = -1;
  return times.map((t) => {
    while (o + 1 < old.length && old[o + 1].t <= t) o++;
    while (q + 1 < samples.length && samples[q + 1][0] <= t) q++;
    const at = new Date(t).toISOString();
    if (inside(track.coverage, t)) {
      // `lost` marks a time the log knows had no reading, where the temperature line has to break.
      return { state: inside(track.periods, t) ? 'on' : 'off', last_changed: at, cur: q < 0 ? null : samples[q][1], tgt: q < 0 ? null : samples[q][2], lost: q >= 0 && samples[q][1] === null };
    }
    if (o >= 0) return { ...old[o].r, last_changed: at };
    // The log was read moments ago: the end of its coverage there is not a gap, the last state runs on.
    return t < asked - 120000 ? { state: 'unknown', last_changed: at, cur: null, tgt: null, lost: true } : null;
  }).filter(Boolean);
}

/** True when the recorder knows the state for at least a part of [from, to]. */
function gsBhKnown(rows, from, to) {
  return gsBhPeriods((rows || []).map((r) => ({
    last_changed: r.last_changed, state: r.state === 'unavailable' || r.state === 'unknown' ? 'off' : 'on',
  })), from, to).length > 0;
}

const gsBhSeconds = (periods) => periods.reduce((sum, p) => sum + (p.end - p.start), 0) / 1000;

/**
 * The four cards of a time span starting at `from`: runtime, average run, starts and longest run.
 * `continued` holds the starts of periods that only carry on a run after a short gap.
 */
function gsBhCards(L, cls, periods, from, continued) {
  const seconds = gsBhSeconds(periods);
  const runs = [];
  periods.forEach((p) => {
    const carried = continued.has(p.start);
    if (carried && runs.length) runs[runs.length - 1].ms += p.end - p.start;
    // A run that goes on from before the span, or from before a gap, did not start in it.
    else runs.push({ ms: p.end - p.start, started: !carried && p.start > from });
  });
  const starts = runs.filter((r) => r.started).length;
  const longest = runs.reduce((m, r) => Math.max(m, r.ms), 0) / 1000;
  const card = (value, key) => `<div><b>${gsEsc(value)}</b> <span>${gsEsc(gsT(L, key))}</span></div>`;
  return `<div class="bh-cards ${cls}">${card(gsHeatDuration(seconds), 'bh_runtime')}${card(gsHeatDuration(runs.length ? seconds / runs.length : 0), 'bh_avg_run')}${card(String(starts), 'h_starts')}${card(gsHeatDuration(longest), 'bh_longest')}</div>`;
}

/** Band of a day with one tappable segment per period. */
function gsBhBand(L, periods, from, to) {
  const span = to - from;
  const clock = (t) => gsHeatClock(L, t);
  return `<div class="tl">${periods.map((p) => {
    const label = `${clock(p.start)}–${clock(p.end)} · ${gsHeatDuration((p.end - p.start) / 1000)}`;
    return `<button class="seg" data-bhtip="${gsEsc(label)}" aria-label="${gsEsc(label)}" style="left:${(((p.start - from) / span) * 100).toFixed(2)}%;width:${(((p.end - p.start) / span) * 100).toFixed(2)}%"></button>`;
  }).join('')}</div>`;
}

/** Temperature line of a zone across the day, broken where the log has no reading; '' without any. */
function gsBhTempLine(L, rows, from, to, now) {
  const end = Math.min(to, now);
  const pts = (rows || []).map((r) => ({ t: Date.parse(r.last_changed), v: r.cur === null || r.cur === undefined ? NaN : Number(r.cur), lost: r.lost }))
    .filter((p) => Number.isFinite(p.t) && (Number.isFinite(p.v) || p.lost) && p.t < end);
  const before = pts.filter((p) => p.t <= from).pop();
  const day = (before ? [{ t: from, v: before.v }] : []).concat(pts.filter((p) => p.t > from));
  const values = day.map((p) => p.v).filter(Number.isFinite);
  if (!values.length) return '';
  // Nothing new recorded means the value did not change, so the line runs on to the end of the day.
  day.push({ t: end, v: day[day.length - 1].v });
  const lo = Math.min(...values) - 0.2;
  const hi = Math.max(...values) + 0.2;
  const point = (t, v) => `${(((t - from) / (to - from)) * 100).toFixed(2)} ${(30 - ((v - lo) / (hi - lo)) * 28).toFixed(1)}`;
  let d = '';
  let last = NaN;
  day.forEach((p) => {
    if (Number.isFinite(p.v)) d += `${Number.isFinite(last) ? 'L' : 'M'}${point(p.t, p.v)}`;
    // The sensor was lost here: the previous value holds until now, then the line stops.
    else if (Number.isFinite(last)) d += `L${point(p.t, last)}`;
    last = p.v;
  });
  const shown = Number.isFinite(last) ? `${gsNum(L, last, 1)}°` : '–';
  return `<div class="bh-row"><span>${gsEsc(gsT(L, 'bh_temp'))}</span><svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"></path></svg><span>${gsEsc(shown)}</span></div>`;
}

/** Sheet methods of the heating card. State lives in `this._bh` = {back, sel, tip} while it is open. */
const GS_BH_METHODS = {
  /** Open the sheet on the current week with today selected. */
  _openBoiler() {
    this._open = null;
    this._bh = { back: 0, sel: (new Date().getDay() + 6) % 7, tip: '' };
    this._loadWeek();
    this._paint();
    const close = this.shadowRoot.querySelector('.x');
    if (close) close.focus();
  },

  /** Switch to the week `back` weeks ago and select its last day that has started. */
  _goWeek(back) {
    const next = Math.min(this._bhWeeks() - 1, Math.max(0, back));
    this._bh = { back: next, sel: next ? 6 : (new Date().getDay() + 6) % 7, tip: '' };
    this._loadWeek();
    this._paint();
  },

  /** Number of weeks the switcher offers: as many as the retention of the log covers, once known. */
  _bhWeeks() {
    return Math.max(GS_BH_WEEKS, Math.ceil((this._retention || 0) / 7) + 1);
  },

  /** The boiler, every zone and the log flag of the overview, or null when there is no boiler entity. */
  _bhEntities() {
    const st = this._hass && this._hass.states[this._config.entity];
    const a = st && st.attributes;
    if (!a || !a.boiler || !a.boiler.entity || !Array.isArray(a.zones)) return null;
    return { boiler: a.boiler.entity, zones: a.zones, log: a.history_schema === GS_BH_LOG_SCHEMA };
  },

  /**
   * Request the history of the shown week that is not there yet. A finished week is loaded once,
   * the running one is refreshed, a failed request is retried after a minute.
   */
  _loadWeek() {
    const ents = this._bh && this._bhEntities();
    if (!ents) return;
    const hass = this._hass;
    const now = Date.now();
    const monday = gsBhMonday(now, this._bh.back);
    const nextMonday = gsBhAddDays(monday, 7).getTime();
    this._weeks = this._weeks || {};
    const end = Math.min(nextMonday, now);
    const load = (id, what, request, take) => {
      const key = `${monday.getTime()}|${id}`;
      const old = this._weeks[key];
      if (old && (old.busy || old.complete || now - old.t < (old.err ? GS_HEAT_RETRY_MS : GS_HEAT_REFRESH_MS))) return;
      const mine = { ...(old || {}), busy: true, t: now, err: false };
      this._weeks[key] = mine;
      Promise.resolve().then(request).then((r) => {
        take(mine, r);
        mine.complete = end >= nextMonday;
      }).catch((e) => {
        mine.err = true;
        console.error('GlowStat: heating history request failed for ' + what, e);
      }).finally(() => {
        mine.busy = false;
        mine.t = Date.now();
        if (this._bh) this._paint();
      });
    };
    [{ entity: ents.boiler, kind: 'boiler' }, ...ents.zones.map((z) => ({ entity: z.entity_id, kind: 'zone' }))].forEach((w) => {
      load(w.entity, w.entity,
        () => hass.callApi('GET', gsHeatHistoryUrl(w.entity, monday.getTime(), end, w.kind)),
        (mine, r) => { mine.data = gsHeatRows(w.kind, (r && r[0]) || []); });
    });
    if (!ents.log) return;
    const type = 'smartheatzones/history';
    load('log', type,
      () => hass.callWS({ type, start: monday.toISOString(), end: new Date(end).toISOString() }),
      (mine, r) => {
        if (!r || !r.boiler || !Array.isArray(r.zones)) throw new Error('unexpected answer: ' + JSON.stringify(r));
        mine.data = r;
        mine.asked = now;
        this._retention = r.retention_days;
      });
  },

  /** The whole sheet, or '' while it is closed. */
  _boilerSheetHtml(L) {
    const ents = this._bh && this._bhEntities();
    if (!ents) return '';
    const { back, sel, tip } = this._bh;
    const now = Date.now();
    const monday = gsBhMonday(now, back);
    const entry = (entity) => this._weeks[`${monday.getTime()}|${entity}`] || {};
    const boiler = entry(ents.boiler);
    const log = ents.log ? entry('log') : {};
    // Rows of one entity: the recorder's, overlaid with its track of the log when there is one.
    const rowsOf = (entity, track) => {
      const rows = entry(entity).data;
      return track ? gsBhMerge(rows || [], track, log.asked) : rows;
    };
    const zoneTrack = (entity) => log.data && log.data.zones.find((z) => z.entity_id === entity);
    const continued = new Set(((log.data && log.data.boiler.periods) || []).filter((p) => p[2]).map((p) => p[0]));
    const t = (key, value) => gsT(L, key).replace(/\{[nd]\}/, () => String(value));
    const title = (i) => t('bh_week', gsBhWeekNumber(gsBhMonday(now, i)));
    const age = back === 0 ? gsT(L, 'bh_this') : back === 1 ? gsT(L, 'bh_last') : t('bh_ago', back);
    const weeks = this._bhWeeks();
    const options = Array.from({ length: weeks }, (_, i) => (
      `<option value="${i}"${i === back ? ' selected' : ''}>${gsEsc(`${title(i)} · ${gsBhRange(L, gsBhMonday(now, i))}`)}</option>`)).join('');
    const switcher = `<div class="bh-switch">
      <button class="bh-nav bh-prev" data-week="${back + 1}" aria-label="${gsEsc(gsT(L, 'bh_prev'))}"${back >= weeks - 1 ? ' disabled' : ''}>‹</button>
      <div class="bh-week"><b>${gsEsc(`${title(back)} · ${age}`)} ▾</b><span>${gsEsc(gsBhRange(L, monday))}</span>
        <select class="bh-pick" aria-label="${gsEsc(gsT(L, 'bh_pick'))}">${options}</select></div>
      <button class="bh-nav bh-next"${back ? ` data-week="${back - 1}"` : ' disabled'} aria-label="${gsEsc(gsT(L, 'bh_next'))}">›</button></div>
      ${back ? `<button class="bh-back" data-week="0">${gsEsc(gsT(L, 'bh_back'))}</button>` : ''}`;
    const shell = (inner) => `<div class="sbg" data-close="1"><div class="sheet" role="dialog" aria-modal="true" aria-label="${gsEsc(gsT(L, 'bh_title'))}">
      <div class="sh"><h2>${gsEsc(gsT(L, 'bh_title'))}</h2><button class="x" data-close="1" aria-label="${gsEsc(gsT(L, 'h_close'))}">×</button></div>
      ${switcher}${inner}</div></div>`;
    const failed = boiler.err || log.err || ents.zones.some((z) => entry(z.entity_id).err);
    const error = failed ? `<div class="bh-error">⚠ ${gsEsc(gsT(L, 'bh_error'))}</div>` : '';
    // Waits for the log too, so the recorder alone does not flash "no data" where the log has some.
    const pending = ents.log && !log.data && !log.err;
    const boilerRows = pending ? undefined : rowsOf(ents.boiler, log.data && log.data.boiler);
    if (!boilerRows || (!boilerRows.length && !boiler.data)) return shell(error || `<div class="hint">${gsEsc(gsT(L, 'loading'))}</div>`);

    const days = Array.from({ length: 7 }, (_, i) => {
      const date = gsBhAddDays(monday, i);
      const from = date.getTime();
      const to = gsBhAddDays(monday, i + 1).getTime();
      const end = Math.min(to, now);
      const known = from < now && gsBhKnown(boilerRows, from, end);
      const periods = known ? gsBhPeriods(boilerRows, from, end) : [];
      return { date, from, to, end, known, periods, seconds: gsBhSeconds(periods), future: from >= now, today: from < now && to > now };
    });
    const max = Math.max(3600, ...days.map((d) => d.seconds));
    const hoursLabel = (s) => `${gsNum(L, s / 3600, 1)} h`;
    const columns = days.map((d, i) => `<button class="bh-col${i === sel ? ' on' : ''}${d.known || d.future ? '' : ' nodata'}" data-bhday="${i}" aria-pressed="${i === sel}"${d.future ? ' disabled' : ''}>
      <span class="stack">${d.known ? `<span>${gsEsc(hoursLabel(d.seconds))}</span><span class="bar-v" style="height:${((d.seconds / max) * 90).toFixed(1)}px"></span>` : `<span>${d.future ? '' : '–'}</span>`}</span>
      <span>${gsEsc(d.date.toLocaleDateString(L.language, { weekday: 'short' }))}</span><span>${d.date.getDate()}.</span></button>`).join('');
    const known = days.filter((d) => d.known);
    // The running day would pull the average down, so it counts only when it is all there is.
    const full = known.filter((d) => !d.today);
    const basis = full.length ? full : known;
    const average = basis.length ? basis.reduce((sum, d) => sum + d.seconds, 0) / basis.length : 0;
    const summary = known.length ? t('bh_average', gsHeatDuration(average)) : gsT(L, 'bh_nodata');
    // Taken over the whole week, so a run across midnight counts once.
    const weekFrom = monday.getTime();
    const weekCards = known.length
      ? gsBhCards(L, 'bh-weekfacts', gsBhPeriods(boilerRows, weekFrom, Math.min(gsBhAddDays(monday, 7).getTime(), now)), weekFrom, continued) : '';

    const day = days[sel];
    const heading = `<div class="bh-day">${gsEsc(day.date.toLocaleDateString(L.language, { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' }))}</div>`;
    const head = `<div class="bh-cols">${columns}</div>${weekCards}<div class="bh-sum">${gsEsc(summary)}</div>${error}${heading}`;
    if (!day.known) return shell(`${head}<div class="hint">${gsEsc(gsT(L, 'bh_nodata'))}</div>`);

    const row = (name, periods) => `<div class="bh-row"><span>${gsEsc(name)}</span>${gsBhBand(L, periods, day.from, day.to)}<span>${gsEsc(gsHeatDuration(gsBhSeconds(periods)))}</span></div>`;
    const axis = `<div class="bh-row"><span></span><div class="bh-axis">${[0, 6, 12, 18, 24].map((h) => `<span>${h}</span>`).join('')}</div><span></span></div>`;
    const zones = ents.zones.map((z) => {
      const data = rowsOf(z.entity_id, zoneTrack(z.entity_id));
      const body = data && gsBhKnown(data, day.from, day.end)
        ? row(z.name, gsBhPeriods(data, day.from, day.end)) + gsBhTempLine(L, data, day.from, day.to, now)
        : `<div class="bh-row"><span>${gsEsc(z.name)}</span><span>${gsEsc(gsT(L, data ? 'bh_nodata' : 'loading'))}</span><span></span></div>`;
      return `<div class="bh-zone">${body}</div>`;
    }).join('');
    return shell(`${head}
      ${gsBhCards(L, 'bh-facts', day.periods, day.from, continued)}
      <div class="bh-boiler">${row(gsT(L, 'bh_boiler'), day.periods)}${axis}</div>
      <div class="bh-tip">${gsEsc(tip || gsT(L, 'bh_tap'))}</div>
      <div class="bh-zones"><h3>${gsEsc(gsT(L, 'bh_zones'))}</h3>${zones}</div>`);
  },

  /** Handle a click inside the history sheet or on the boiler strip; true when it was one of them. */
  _onBoilerClick(find) {
    if (find('boiler')) { this._openBoiler(); return true; }
    if (!this._bh) return false;
    const week = find('week');
    if (week) { this._goWeek(Number(week.dataset.week)); return true; }
    const day = find('bhday');
    if (day) { this._bh.sel = Number(day.dataset.bhday); this._bh.tip = ''; this._paint(); return true; }
    const seg = find('bhtip');
    if (seg) {
      this._bh.tip = seg.dataset.bhtip;
      const tip = this.shadowRoot.querySelector('.bh-tip');
      if (tip) tip.textContent = this._bh.tip;
      return true;
    }
    return false;
  },
};
