// Renders the shared card for invented homes and fails on errors, NaN/undefined text or unescaped names. No Home Assistant needed.
// Usage: node test-houses.js [card.js]   (default: ../assets/spacefox-dashboard-card.js)
const fs = require('fs');
const file = process.argv[2] || require('path').join(__dirname, '../assets/spacefox-dashboard-card.js');
const SRC = fs.readFileSync(file, 'utf8') + '\n;globalThis.__T={C:SpacefoxDashboardCard,configure,loadEnergy,get(){return {OFF_IGNORE,hhmm,AREAS,ROOMS,PEOPLE,ALARM,DOOR,BELL,WEATHER,OUTSIDE,NIGHT_ROOM,CAMERAS,EN,EVENTS}}};';
const now = Date.now(), iso = (h) => new Date(now - h * 36e5).toISOString();
const S = (s, a = {}, h = 30) => ({ state: String(s), attributes: a, last_changed: iso(h), last_updated: iso(h) });
const T = (v, n, u = '°C') => S(v, { friendly_name: n, device_class: 'temperature', state_class: 'measurement', unit_of_measurement: u });
const H = (v, n) => S(v, { friendly_name: n, device_class: 'humidity', state_class: 'measurement', unit_of_measurement: '%' });
const BASE = { 'sun.sun': S('above_horizon', { elevation: 12, next_rising: new Date(new Date().setHours(31, 0)).toISOString(), next_setting: new Date(new Date().setHours(42, 0)).toISOString() }), 'zone.home': S('1', { friendly_name: 'Home' }) };
const WX = (u, t) => S('partlycloudy', { friendly_name: 'Weather', temperature: t, temperature_unit: u, supported_features: 3 });
const house = (o) => ({ admin: true, lang: 'en', cur: 'GBP', unit: '°C', card: {}, areas: {}, st: {}, ent: {}, energy: null, ...o });
const big = () => { const areas = {}, st = {}, ent = {};
  for (let i = 1; i <= 10; i++) { areas[`room_${i}`] = `Room number ${i} with a rather long name`; const p = `room_${i}`;
    for (const [k, v] of [[`sensor.${p}_t`, T(17 + i, 'Temp')], [`sensor.${p}_h`, H(30 + i * 4, 'Hum')], [`sensor.${p}_c`, S(500 + i * 150, { friendly_name: 'CO2', device_class: 'carbon_dioxide', state_class: 'measurement', unit_of_measurement: 'ppm' })],
      [`light.${p}_a`, S(i % 2 ? 'on' : 'off', { friendly_name: 'Lamp A', brightness: 120 })], [`light.${p}_b`, S('unavailable', { friendly_name: 'Lamp B' })], [`cover.${p}`, S('open', { friendly_name: 'Blind', device_class: 'blind', current_position: 40, supported_features: 15 })],
      [`fan.${p}`, S('on', { friendly_name: 'Fan', percentage: 33 })], [`camera.${p}`, S('idle', { friendly_name: `Camera ${i}` })],
      [`media_player.${p}`, S(i === 1 ? 'playing' : 'idle', { friendly_name: 'Speaker', media_title: 'A song', media_artist: 'Someone', supported_features: 152461, volume_level: 0.3 })]]) { st[k] = v; ent[k] = { area_id: p }; } }
  return house({ areas, ent, st: { ...st, 'weather.w': WX('°C', 9), 'person.a': S('home', { friendly_name: 'A' }), 'person.b': S('Office', { friendly_name: 'B' }), 'person.c': S('not_home', { friendly_name: 'C' }), 'person.d': S('unknown', { friendly_name: 'D' }),
    'alarm_control_panel.x': S('armed_night', { friendly_name: 'Alarm', supported_features: 63, code_format: 'number' }), 'binary_sensor.d': S('on', { friendly_name: 'Front', device_class: 'door' }), 'event.bell': S(iso(3), { friendly_name: 'Bell', device_class: 'doorbell' }) }, energy: 'both' }); };
const HOUSES = {
  'empty install': house({}),
  'no registry': house({ noreg: true, st: { 'light.x': S('on', { friendly_name: 'X' }) } }),
  'studio, lights only': house({ areas: { studio: 'Studio' }, st: { 'light.x': S('on', { friendly_name: 'X' }), 'person.a': S('home', { friendly_name: 'Ann' }) }, ent: { 'light.x': { area_id: 'studio' } } }),
  'US, °F, 12 h, electricity only': house({ lang: 'en-US', cur: 'USD', unit: '°F', h12: '12', energy: 'elec', areas: { den: 'Den', main_bedroom: 'Main Bedroom', back_yard: 'Back Yard' },
    st: { 'sensor.d1': T(71, 'Den', '°F'), 'sensor.d2': T(74, 'Den thermostat', '°F'), 'sensor.b': T(66, 'Bed', '°F'), 'sensor.bh': H(51, 'Bed'), 'sensor.y': T(38, 'Yard', '°F'), 'weather.w': WX('°F', 41), 'binary_sensor.fd': S('off', { friendly_name: 'Front Door', device_class: 'door' }), 'person.a': S('home', { friendly_name: 'Jo' }) },
    ent: { 'sensor.d1': { area_id: 'den' }, 'sensor.d2': { area_id: 'den' }, 'sensor.b': { area_id: 'main_bedroom' }, 'sensor.bh': { area_id: 'main_bedroom' }, 'sensor.y': { area_id: 'back_yard' } } }),
  'German, EUR, gas in m³, no costs, not admin': house({ admin: false, lang: 'de', cur: 'EUR', energy: 'nocost', areas: { schlafzimmer: 'Schlafzimmer', kuche: 'Küche', garten: 'Garten', wintergarten: 'Wintergarten' },
    st: { 'sensor.s': T(18.4, 'S'), 'light.k': S('off', { friendly_name: 'Küche Licht' }), 'sensor.g': T(3.1, 'Garten'), 'sensor.wg': T(16, 'Wintergarten') }, ent: { 'sensor.s': { area_id: 'schlafzimmer' }, 'light.k': { area_id: 'kuche' }, 'sensor.g': { area_id: 'garten' }, 'sensor.wg': { area_id: 'wintergarten' } } }),
  'gas only': house({ energy: 'gas', areas: { garden: 'Garden', hall: 'Hall' }, st: { 'sensor.g': T(6, 'Garden'), 'sensor.h': T(19.5, 'Hall') }, ent: { 'sensor.g': { area_id: 'garden' }, 'sensor.h': { area_id: 'hall', device_id: 'hs' } } }),
  'big, 10 rooms, all devices': big(),
};
{ const b = big(); HOUSES['everything unavailable'] = { ...b, st: Object.fromEntries(Object.entries(b.st).map(([k, v]) => [k, S('unavailable', { friendly_name: v.attributes.friendly_name, device_class: v.attributes.device_class, state_class: v.attributes.state_class })])) };
  HOUSES['every request fails'] = { ...big(), fail: true };
  const h = big(); for (const v of Object.values(h.st)) v.attributes.friendly_name = '<img src=x onerror=1>'; for (const k in h.areas) h.areas[k] = '<img src=x>'; HOUSES['HTML in names'] = h; }
const EXPECT = { 'US, °F, 12 h, electricity only': (g) => g.AREAS.length === 2 && g.OUTSIDE === 'sensor.y' && g.NIGHT_ROOM?.id === 'main_bedroom' && g.DOOR === 'binary_sensor.fd',
  'German, EUR, gas in m³, no costs, not admin': (g) => g.AREAS.length === 3 && g.OUTSIDE === 'sensor.g' && g.NIGHT_ROOM?.id === 'schlafzimmer', 'big, 10 rooms, all devices': (g) => g.AREAS.length === 10 && g.CAMERAS.length === 10 };
const ws = (h) => async (m) => {
  if (h.fail) throw new Error('refused');
  const pts = (ids, f) => Object.fromEntries((ids || []).map((id) => [id, f(id)]));
  if (m.type === 'energy/get_prefs') { const c = h.energy === 'nocost' ? null : 1; return { energy_sources: !h.energy ? [] : [...(h.energy === 'gas' ? [] : [{ type: 'grid', stat_energy_from: 'sensor.kwh', stat_cost: c && 'sensor.kwh_cost' }]), ...(h.energy === 'elec' ? [] : [{ type: 'gas', stat_energy_from: 'sensor.gas', stat_cost: c && 'sensor.gas_cost' }])] }; }
  if (m.type === 'energy/info') return { cost_sensors: {} };
  if (m.type === 'recorder/get_statistics_metadata') return m.statistic_ids.map((x) => ({ statistic_id: x, statistics_unit_of_measurement: x === 'sensor.gas' && h.energy === 'nocost' ? 'm³' : 'kWh' }));
  if (m.type === 'recorder/statistics_during_period') { const step = { '5minute': 3e5, hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6 }[m.period], a = m.period === 'day' ? new Date(m.start_time).setHours(0, 0, 0, 0) : Date.parse(m.start_time), b = m.end_time ? Date.parse(m.end_time) : now;
    return pts(m.statistic_ids, (id) => { const l = []; for (let t = a, i = 0; t < b; t += step, i++) { const v = h.energy === 'gas' ? 30 - 1.5 * (6 + Math.sin(t / 7776e5) * 3) : 5 + Math.sin(i * 2) * 2, base = parseFloat(h.st[id]?.state) || 20; l.push({ start: t, end: t + step, change: /cost/.test(id) ? v * 0.25 + 0.5 : v, sum: i * 5, state: v, mean: base + (h.energy === 'gas' ? Math.sin(t / 7776e5) * 3 : Math.sin(i / 9)), min: base - 1, max: base + 1 }); } return l; }); }
  if (m.type === 'history/history_during_period') return pts(m.entity_ids, (id) => Array.from({ length: 40 }, (_, i) => ({ s: h.st[id]?.state ?? 'unknown', lu: (now - (40 - i) * 36e5) / 1e3, a: {} })));
  if (m.type === 'logbook/get_events') return (m.entity_ids || []).flatMap((id) => [{ when: (now - 5e6) / 1e3, entity_id: id, state: h.st[id]?.state, name: h.st[id]?.attributes.friendly_name }]);
  if (m.type === 'system_log/list') { if (!h.admin) throw new Error('Unauthorized'); return [{ level: 'ERROR', name: 'a.b', count: 3, timestamp: now / 1e3 - 900, message: ['<img src=x>'] }]; }
  if (m.type === 'call_service') return { response: { [m.target.entity_id]: { forecast: Array.from({ length: 12 }, (_, i) => ({ datetime: iso(-i), condition: 'rainy', temperature: 10 + i, templow: 4, precipitation_probability: 60, precipitation: 1 })) } } };
  if (/user_data/.test(m.type)) return { value: null };
  throw new Error('unexpected request ' + m.type);
};
globalThis.HTMLElement = class { constructor() { this.dataset = {}; this.clientWidth = 1400; } attachShadow() { return (this.shadowRoot = { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, adoptedStyleSheets: [] }); } dispatchEvent() {} };
Object.assign(globalThis, { customElements: { define() {}, get() {} }, CSSStyleSheet: class { replaceSync() {} }, localStorage: { getItem() { return null; }, setItem() {} }, window: globalThis, location: { pathname: '/x-y/home', search: '' }, innerWidth: 1400 });
console.warn = console.error = () => {}; const info = console.info; console.info = () => {};
const text = (h) => h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '|').replace(/(\|\s*)+/g, ' | ');
(async () => { let bad = 0;
  for (const [name, h] of Object.entries(HOUSES)) {
    (0, eval)(`{${SRC}}`); const { C, configure, loadEnergy, get } = globalThis.__T;
    const st = Object.fromEntries(Object.entries({ ...BASE, ...h.st }).map(([k, v]) => [k, { entity_id: k, ...v }]));
    const hass = { states: st, user: { is_admin: h.admin, id: 'u' }, locale: { language: h.lang, time_format: h.h12 || 'language' }, config: { currency: h.cur, unit_system: { temperature: h.unit }, time_zone: 'UTC' }, themes: {},
      ...(h.noreg ? {} : { entities: Object.fromEntries(Object.keys(st).map((k) => [k, { entity_id: k, ...h.ent[k] }])), devices: {}, areas: Object.fromEntries(Object.entries(h.areas).map(([k, n]) => [k, { area_id: k, name: n }])) }),
      formatEntityState: (s, v) => v ?? s.state, callService() { throw new Error('the card called a service by itself'); }, callWS: ws(h) };
    configure(hass, h.card); await loadEnergy(hass, h.card); const g = get(), out = [];
    if (EXPECT[name] && !EXPECT[name](g)) out.push('DISCOVERY ' + JSON.stringify({ areas: g.AREAS.map((a) => a.id), out: g.OUTSIDE, night: g.NIGHT_ROOM?.id, door: g.DOOR }));
    if (h.h12 === '12' ? !/^12:05.AM$/.test(g.hhmm(new Date(2026, 0, 1, 0, 5))) : h.lang === 'de' && Intl.DateTimeFormat.supportedLocalesOf('de').length && g.hhmm(new Date(2026, 0, 1, 0, 5)) !== '00:05') out.push('time format ' + g.hhmm(new Date(2026, 0, 1, 0, 5)));
    // Rooms without their own view open inside the current one, as ?room=<area>.
    for (const a of g.AREAS) { const c = new C(); c.setConfig({ page: 'home' }); c._hass = hass; c._root = () => ({ lovelace: { config: { views: [{ path: 'home' }] } } });
      const url = c._roomLink(a.view); if (url !== `/x-y/home?room=${a.id}`) out.push('room link ' + url); location.search = url.slice(url.indexOf('?')); if (c._pageKey() !== a.view) out.push('room page ' + c._pageKey()); location.search = ''; }
    for (const p of ['home', 'climate', 'energy', 'security', 'system', ...g.AREAS.map((a) => a.view)]) { const c = new C(); c.setConfig({ page: p }); c._hass = hass; c._save = () => {}; c._render = () => {}; Object.assign(c, { _acts: [], _hov: [], _gid: 0, _first: false });
      const draw = () => ({ home: () => c._pageHome(), climate: () => c._pageSensors(), energy: () => c._pageEnergy(), security: () => c._pageSecurity(), system: () => c._pageReport() }[p] || (() => c._pageRoom(p)))();
      try { draw(); await c._load(); if (p === 'home') await c._loadPast?.(); c._acts = []; const raw = draw(), t = text(raw);
        const m = t.match(/[^|]*(NaN|undefined|null|Invalid Date|Infinity|\[object)[^|]*/g); if (m) out.push(`${p}: ${m.slice(0, 3)}`); if (/<img src=x/.test(raw)) out.push(`${p}: unescaped name`); if (/"[^"<>]*(NaN|undefined)[^"<>]*"/.test(raw)) out.push(`${p}: bad attribute ${raw.match(/.{60}(NaN|undefined).{40}/)?.[0]}`);
        if (p === 'energy' && h.energy === 'nocost' && new Date().getDate() > 1 && !/Electricity [^|]*(less|more)/.test(t)) out.push('energy: the headline must name its fuel');
        if (p === 'home' && name.startsWith('big') && !/\+\d+ more/.test(t)) out.push('home: long alert lists must fold');
        if (p === 'energy' && name === 'gas only' && new Date().getDate() > 9 && !/Gas in line with [^|]*, weather-adjusted/.test(t)) out.push('energy: no weather-adjusted gas line');
        if (c._data.error && !h.fail) out.push(`${p}: load error ${c._data.error}`); if (process.env.SHOW === name) console.log(p, t.slice(0, 900), '\n');
      } catch (e) { out.push(`${p}: ${e.message} ${(e.stack.split('\n')[1] || '').trim()}`); } }
    // A device that is wholly unavailable is reported, unless offline_ignore names one of its entities.
    { const n = (card) => { configure({ ...hass, devices: { x: { id: 'x', name: 'Fan' } }, entities: { ...hass.entities, 'fan.gone': { entity_id: 'fan.gone', device_id: 'x' } } }, card); const c = new C(); c._hass = { ...hass, devices: { x: { id: 'x', name: 'Fan' } }, entities: { ...hass.entities, 'fan.gone': { entity_id: 'fan.gone', device_id: 'x' } }, states: { ...st, 'fan.gone': { entity_id: 'fan.gone', ...S('unavailable', { friendly_name: 'Fan' }, 9) } } }; const r = c._health(); return [...r.off, ...r.wait].filter((x) => x.id === 'fan.gone').length; };
      const got = [n({ ...h.card, _: 1 }), n({ ...h.card, offline_ignore: ['fan.gone'] })].join(); if (got !== '1,0') out.push('offline_ignore ' + got); }
    // A sensor silent for longer than stale_after shows its age; a shorter silence, or stale_after: false, shows nothing.
    if (name === 'gas only') { const n = (card, hrs) => { configure(hass, card); const c = new C(), old = { ...st['sensor.h'], last_updated: iso(hrs) }; c._hass = { ...hass, states: { ...st, 'sensor.h': old, 'sensor.now': { entity_id: 'sensor.now', ...S('1', {}, 0) } } }; return c._stale?.(['sensor.h']) ? 1 : 0; };
      const got = [n({ _: 2 }, 30), n({ _: 3 }, 13), n({ stale_after: 3 }, 6), n({ stale_after: false }, 99)].join(); if (got !== '1,0,1,0') out.push('stale_after ' + got); }
    bad += out.length; console.log(out.length ? 'FAIL' : 'ok  ', name, out.length ? '\n   ' + out.join('\n   ') : ''); }
  process.exit(bad ? 1 : 0); })();
