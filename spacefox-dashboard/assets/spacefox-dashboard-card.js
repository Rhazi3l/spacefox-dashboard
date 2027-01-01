// SpaceFox dashboard card: a whole Home Assistant dashboard (Home, room pages, Climate, Energy, Security, System)
// drawn by one custom card per view from the logged-in hass object. No token. The only outside request is Cinemeta, for posters,
// and only while a title from the optional TV titles set-up plays (references/tv-titles.md).
// Rooms, lamps, sensors, people, alarm, door and cameras are discovered from Home Assistant's registries;
// the card config only overrides (see references/config.md in the spacefox-dashboard skill).
const VERSION = '1.9.1';
let SELF = 'dashboard-spacefox', AREAS = [], OUTSIDE = null, ROOMS = {}, PEOPLE = [], MEDIA_HOME = [], ALARM = null, DOOR = null, DOOR_CAM = null, BELL = null;
let CAMERAS = [], CAM_EV = {}, WEATHER = null, WEATHER2 = null, BAT_LOW = 15, BAT_IGNORE = [], OFF_IGNORE = [], STALE = 24, LOCALE = 'en-GB', CURRENCY = 'GBP', H12 = undefined, TF = false;
const camWord = (t = '') => (/person/.test(t) ? 'Person seen' : /motion/.test(t) ? 'Movement' : /animal|pet/.test(t) ? 'Animal seen' : /vehicle/.test(t) ? 'Vehicle seen' : '');
const LOG_IDS = () => [ALARM, DOOR, BELL, ...PEOPLE.map((p) => p[2]), ...Object.keys(CAM_EV)].filter(Boolean);
let NIGHT_ROOM = null, EVENTS = [], SEC_SENSORS = [], LAMP = {}, ALARM_MODES = [], CFG_KEY = '';
// Colours are theme tokens (dark and light values live in CSS), so SVG takes them through style="", never presentation attributes.
const ACCENT = 'var(--accent)', TEAL = 'var(--cost)', MAG = 'var(--gas)', LINE = 'var(--line)';
// Electricity has its own sky blue: yellow means "mid" status and lit lamps. Room colours are used for no status or data.
const ELEC = 'var(--elec)', GAS = MAG, COST = TEAL;
const ROOM_COLORS = 4; // more rooms repeat the four; a room's color option picks any token or hex
// [state, label, service, supported_features bit]; only the modes the panel supports are offered.
const ALARM_ALL = [['disarmed', 'Off', 'alarm_disarm', 0], ['armed_home', 'Home', 'alarm_arm_home', 1], ['armed_away', 'Away', 'alarm_arm_away', 2], ['armed_night', 'Night', 'alarm_arm_night', 4], ['armed_vacation', 'Vacation', 'alarm_arm_vacation', 32]];
const MODE_WORD = { disarmed: 'Alarm off', armed_home: 'Home mode on', armed_away: 'Away mode on', armed_night: 'Night mode on', armed_vacation: 'Vacation mode on', arming: 'Alarm arming', pending: 'Alarm about to sound', triggered: 'Alarm triggered' };
const ALARM_EV = { triggered: ['mdi:alarm-light-outline', 'Alarm triggered'], armed_home: ['mdi:shield-home-outline', 'Home mode on'], armed_away: ['mdi:shield-lock-outline', 'Away mode on'], armed_night: ['mdi:shield-moon-outline', 'Night mode on'], armed_vacation: ['mdi:shield-airplane-outline', 'Vacation mode on'], disarmed: ['mdi:shield-off-outline', 'Alarm off'] };
const SEC_WORD = { door: ['mdi:door', 'Open', 'Closed'], garage_door: ['mdi:garage', 'Open', 'Closed'], window: ['mdi:window-closed-variant', 'Open', 'Closed'], opening: ['mdi:door', 'Open', 'Closed'], motion: ['mdi:motion-sensor', 'Motion', 'Clear'], occupancy: ['mdi:home-account', 'Occupied', 'Clear'], presence: ['mdi:account', 'Present', 'Clear'] };
const TVISH = (id, s) => ['tv', 'receiver'].includes(s?.attributes.device_class) || /(^|_)tv(_|$)|playstation|xbox|console|apple_tv|shield|roku|fire_tv/.test(id);
const slug = (id) => id.replace(/_/g, '-');
const rn = (n) => (n <= 4 ? Math.max(1, n) : n <= 6 ? 3 : 4); // room cards per desktop row: equal cards, no lone gaps
const cT = (c) => (TF ? c * 1.8 + 32 : c); // a Celsius threshold in the display unit
const TU = () => (TF ? '°F' : '°C');

// Build everything from the registries and the card config. Cheap to call on every render: it only
// rebuilds when the config, the entity registry or the area registry changes.
function configure(hass, c) {
  const key = JSON.stringify(c);
  if (CFG_KEY === key && configure.e === hass.entities && configure.a === hass.areas) return;
  configure.e = hass.entities; configure.a = hass.areas; CFG_KEY = key;
  const S = hass.states, E = hass.entities || {}, D = hass.devices || {}, A = hass.areas || {};
  const areaOf = (id) => { const e = E[id]; return e ? e.area_id || D[e.device_id]?.area_id || null : null; };
  const ids = Object.keys(S).filter((id) => !E[id]?.hidden && !E[id]?.entity_category);
  const dc = (id) => S[id]?.attributes.device_class, fn = (id) => S[id]?.attributes.friendly_name || id;
  const of = (domain, test = () => true) => ids.filter((id) => id.startsWith(domain + '.') && test(id));
  const sib = (id, test) => (id && E[id]?.device_id ? ids.find((x) => x !== id && E[x]?.device_id === E[id].device_id && test(x)) || null : null);
  const ent = (x) => (typeof x === 'string' ? { entity: x } : x);
  SELF = c.dashboard || SELF;
  LOCALE = c.locale || hass.locale?.language || LOCALE;
  CURRENCY = c.currency || hass.config?.currency || 'GBP';
  H12 = c.time_format === 12 ? true : c.time_format === 24 ? false : hass.locale?.time_format === '12' ? true : hass.locale?.time_format === '24' ? false : undefined;
  if (H12 === undefined) H12 = !!new Intl.DateTimeFormat(hass.locale?.time_format === 'system' ? undefined : LOCALE, { hour: 'numeric' }).resolvedOptions().hour12;
  TF = (c.temperature_unit || hass.config?.unit_system?.temperature) === '°F';
  BAT_LOW = c.battery_low ?? 15; BAT_IGNORE = c.battery_ignore || []; OFF_IGNORE = c.offline_ignore || []; STALE = c.stale_after ?? 24;
  const outdoor = (aid) => !!aid && /outside|outdoor|garden|yard|patio|balcon|balkon|exterior|ext[eé]rieur|terra[cs]|garten|au(ss|ß)en|jardi|jardí|giardin|esterno|tuin|buiten|varanda|veranda/i.test(`${aid} ${A[aid]?.name || ''}`.replace(/wintergarten/gi, '')); // a Wintergarten is indoors
  const skip = new Set(c.exclude_areas || []);
  const listed = (c.rooms || Object.keys(A).filter((aid) => !outdoor(aid) && !skip.has(aid))).map((r) => (typeof r === 'string' ? { area: r } : r));
  // A sensor on a device that is mainly something else (a fan, a TV, a lamp) measures that device, not the room.
  const appl = new Set(Object.keys(E).filter((id) => /^(light|fan|climate|media_player|cover|switch|vacuum|humidifier|water_heater)\./.test(id) && E[id].device_id).map((id) => E[id].device_id));
  AREAS = []; ROOMS = {}; VIRT.clear();
  for (const r of listed) {
    const a = A[r.area]; if (!a && !r.name) continue;
    const ex = new Set(r.exclude || []), inA = (domain, test = () => true) => of(domain, (id) => areaOf(id) === r.area && !ex.has(id) && test(id));
    const name = r.name || a?.name || r.area;
    // Several sensors of one kind combine into a virtual one (mean, highest or lowest); a room option pins one instead.
    const pick = (key, agg, l) => { if (l.length < 2) return l[0] || null; const v = `sf.${r.area}_${key}`; VIRT.set(v, { ids: l, agg, name: `${name} ${agg === 'mean' ? 'average' : agg === 'max' ? 'highest' : 'lowest'}` }); return v; };
    const meas = (cls) => inA('sensor', (id) => dc(id) === cls && S[id].attributes.state_class === 'measurement' && !appl.has(E[id]?.device_id));
    const temp = r.temperature ?? pick('temp', 'mean', meas('temperature')), hum = r.humidity ?? pick('hum', 'mean', meas('humidity')), co2 = r.co2 ?? pick('co2', 'max', meas('carbon_dioxide'));
    const devs = new Set([temp, hum, co2].flatMap((x) => VIRT.get(x)?.ids || [x]).map((x) => E[x]?.device_id).filter(Boolean));
    const bat = r.battery ?? pick('bat', 'min', Object.keys(S).filter((x) => x.startsWith('sensor.') && dc(x) === 'battery' && devs.has(E[x]?.device_id)));
    const short = (id) => fn(id).replace(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+`, 'i'), '') || fn(id);
    const lights = (r.lights || inA('light')).map((id) => [id, short(id)]);
    if (!c.rooms && !temp && !hum && !co2 && !lights.length && !inA('media_player').length && !inA('fan').length && !inA('cover').length && !inA('camera').length) continue; // discovery: skip areas with nothing to show
    const view = r.view || slug(r.area);
    AREAS.push({ id: r.area, name, view, icon: r.icon || a?.icon || 'mdi:texture-box', temp, hum, co2, bat, color: r.color || `var(--c-${(AREAS.length % ROOM_COLORS) + 1})` });
    ROOMS[view] = { area: r.area, camera: r.camera ?? inA('camera')[0] ?? null, lights,
      fans: (r.fans || inA('fan')).map((id) => [id, short(id)]),
      covers: (r.covers || inA('cover', (id) => [undefined, 'curtain', 'blind', 'shade', 'shutter', 'awning'].includes(dc(id)))).map((id) => [id, short(id)]),
      media: (r.media || inA('media_player')).map((id) => [id, short(id), '']) };
  }
  PEOPLE = (c.people || of('person')).map(ent).map((p) => { const id = p.entity || p.person; return [p.name || fn(id), p.presence || null, id]; });
  WEATHER = c.weather ?? of('weather')[0] ?? null; WEATHER2 = c.weather_backup ?? null;
  OUTSIDE = c.outside ?? of('sensor', (id) => dc(id) === 'temperature' && S[id].attributes.state_class === 'measurement' && (outdoor(areaOf(id)) || (!areaOf(id) && /outdoor|outside|exterior|garden/i.test(`${id} ${fn(id)}`))) && !/mean|average|dew|chill|apparent|feels|heat_index|_min|_max/i.test(id))[0] ?? null;
  ALARM = c.alarm === false ? null : c.alarm ?? of('alarm_control_panel')[0] ?? null;
  ALARM_MODES = ALARM ? ALARM_ALL.filter(([, , , bit]) => !bit || (S[ALARM]?.attributes.supported_features & bit)) : [];
  DOOR = c.door === false ? null : c.door ?? of('binary_sensor', (id) => dc(id) === 'door')[0] ?? null;
  BELL = c.doorbell === false ? null : c.doorbell ?? of('event', (id) => dc(id) === 'doorbell')[0] ?? null;
  DOOR_CAM = c.door_camera ?? sib(BELL, (x) => x.startsWith('camera.')) ?? sib(DOOR, (x) => x.startsWith('camera.'));
  CAMERAS = (c.cameras || of('camera')).map(ent).map((x) => [x.entity, x.name || fn(x.entity)]);
  if (DOOR_CAM && !CAMERAS.some(([id]) => id === DOOR_CAM)) CAMERAS.unshift([DOOR_CAM, fn(DOOR_CAM)]);
  CAM_EV = Object.fromEntries(CAMERAS.map(([id]) => [sib(id, (x) => x.startsWith('event.') && x !== BELL && (dc(x) === 'motion' || /motion|person/.test(x))), id]).filter(([e]) => e)); // a camera's own motion or person event
  MEDIA_HOME = (c.media_groups || []).map((id) => [fn(id), id]);
  NIGHT_ROOM = c.night_room === false ? null : AREAS.find((a) => (c.night_room ? a.id === c.night_room : /bed|schlaf|chambre|dormitor|quarto|slaapkamer|camera.da.letto|sovrum|soverom|habitaci/i.test(`${a.id} ${a.name}`))) || null;
  EVENTS = (c.events || []).map(ent).map((x) => ({ entity: x.entity, name: x.name || fn(x.entity), icon: x.icon || S[x.entity]?.attributes.icon || 'mdi:calendar-clock', state: x.state || 'on' }));
  SEC_SENSORS = c.security_sensors || of('binary_sensor', (id) => ['door', 'window', 'garage_door', 'opening', 'motion'].includes(dc(id)) && E[id]?.platform !== 'mobile_app').slice(0, 8);
  LAMP = Object.fromEntries(Object.values(ROOMS).flatMap((r) => r.lights));
}

// Energy sources from Home Assistant's own Energy settings, read once. Grid sources are either one
// stat_energy_from per source (newer cores) or a flow_from list (older ones); both are read.
let EN = null, EN_LOADING = null;
function loadEnergy(hass, c = {}) {
  if (EN !== null) return Promise.resolve(EN);
  if (c.energy === false) { EN = false; return Promise.resolve(EN); }
  // Explicit statistic ids skip the Energy settings (which some cores keep admin-only).
  if (c.energy && typeof c.energy === 'object') { const e = c.energy, l = (x) => [].concat(x || []); EN = { elec: l(e.electricity), gas: l(e.gas), elecCost: l(e.electricity_cost), gasCost: l(e.gas_cost), unit: { elec: e.electricity_unit || 'kWh', gas: e.gas_unit || 'kWh' } }; return Promise.resolve(EN); }
  if (EN_LOADING) return EN_LOADING;
  EN_LOADING = Promise.all([hass.callWS({ type: 'energy/get_prefs' }), hass.callWS({ type: 'energy/info' }).catch(() => ({}))]).then(async ([p, info]) => {
    const cs = info?.cost_sensors || {}, out = { elec: [], gas: [], elecCost: [], gasCost: [] };
    const add = (k, stat, cost) => { if (!stat) return; out[k].push(stat); const c = cost || cs[stat]; if (c) out[k + 'Cost'].push(c); };
    for (const src0 of p?.energy_sources || []) {
      if (src0.type === 'grid') { add('elec', src0.stat_energy_from, src0.stat_cost); for (const f of src0.flow_from || []) add('elec', f.stat_energy_from, f.stat_cost); }
      if (src0.type === 'gas') add('gas', src0.stat_energy_from, src0.stat_cost);
    }
    if (!out.elec.length && !out.gas.length) { EN = false; return EN; }
    const meta = await hass.callWS({ type: 'recorder/get_statistics_metadata', statistic_ids: [...out.elec, ...out.gas] }).catch(() => []);
    const u = (l) => (meta || []).find((m) => l.includes(m.statistic_id))?.statistics_unit_of_measurement || 'kWh';
    EN = { ...out, unit: { elec: u(out.elec), gas: u(out.gas) } };
    return EN;
  }).catch((e) => { console.warn('spacefox: energy settings', e); EN = false; return EN; }).finally(() => { EN_LOADING = null; for (const c of LIVE) c._render(); });
  return EN_LOADING;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const link = (p) => `/${SELF}/${p}`;
const ms = (t) => (typeof t === 'number' ? (t < 1e12 ? t * 1000 : t) : Date.parse(t));
const hhmm = (t) => new Date(t).toLocaleTimeString(LOCALE, { hour: H12 ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: H12 ? 'h12' : 'h23' });
const dayLabel = (t) => new Date(t).toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit' });
const money = (v) => (v === null || v === undefined ? '–' : new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY }).format(v));
// A unit price: pence or cents read better than 0.2650, so two-decimal minor units where the currency has them.
const rate = (v) => { const minor = { GBP: 'p', EUR: 'c', USD: '¢', AUD: 'c', CAD: '¢', NZD: 'c' }[CURRENCY]; return minor ? `${(v * 100).toFixed(2)}${minor}` : new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY, maximumFractionDigits: 4 }).format(v); };
// Five bands per reading, high to low. Temperature and humidity are bad at both ends; CO₂ only gets worse going up.
const BANDS = {
  temp: [[26, 'Hot', 'bad', 'var(--hot)'], [24, 'Warm', 'mid', 'var(--mid)'], [18, 'Comfortable', 'ok', 'var(--text)'], [16, 'Cool', 'mid', 'var(--cool)'], [-99, 'Cold', 'bad', 'var(--cold)']],
  hum: [[70, 'Very humid', 'bad', 'var(--hot)'], [60, 'Humid', 'mid', 'var(--mid)'], [40, 'Normal', 'ok', 'var(--text)'], [30, 'Dry', 'mid', 'var(--mid)'], [-99, 'Very dry', 'bad', 'var(--hot)']],
  co2: [[1500, 'Poor air', 'bad', 'var(--hot)'], [1200, 'Open a window', 'bad', 'var(--bad)'], [1000, 'Stuffy', 'mid', 'var(--mid)'], [800, 'OK', 'ok', 'var(--text)'], [-99, 'Fresh', 'ok', 'var(--text)']],
};
const level = (kind, v) => { if (v === null || v === undefined) return null; if (kind === 'temp' && TF) v = (v - 32) / 1.8; const bs = BANDS[kind], b = bs.findIndex(([min]) => v >= min); return { kind, b, word: bs[b][1], tone: bs[b][2], color: bs[b][3] }; };
const LEVELS = { temp: (v) => level('temp', v), hum: (v) => level('hum', v), co2: (v) => level('co2', v) };
const tone = (l) => (l ? l.tone : '');
// Tone for a reading tile: none while in range, so only off readings carry colour.
const rtone = (l) => (l && l.tone !== 'ok' ? l.tone : '');
const lineTemp = (v) => (v === null || v === undefined ? 'var(--muted)' : (v = TF ? (v - 32) / 1.8 : v) < 18 ? 'var(--cold)' : v < 24 ? 'var(--good)' : 'var(--warn)');
const gone = (v) => v === undefined || v === null || ['unavailable', 'unknown'].includes(v);
// A panel to scroll to once the next room page draws ({ page, key }).
let SCROLL = null;
// Page data kept between visits (cards are rebuilt when views change), so charts draw at once and refresh quietly.
const CACHE = new Map();
const GO = { history: ['mdi:chart-timeline-variant', 'History'], log: ['mdi:format-list-bulleted', 'Log'], settings: ['mdi:cog-outline', 'Settings'], open: ['mdi:open-in-new', 'Open'] };
// Set when Home or another page pushed the open room page, so the card's back button can go back instead of adding history.
let PUSHED = false;
// Average into n equal time buckets: 5-minute or raw readings become one smooth point per bucket.
const thin = (pts, n) => {
  if (pts.length <= n) return pts;
  const t0 = pts[0].t, span = pts[pts.length - 1].t - t0 || 1, b = [];
  for (const p of pts) { const i = Math.min(n - 1, Math.floor(((p.t - t0) / span) * n)), o = b[i] || (b[i] = { t: 0, v: 0, c: 0 }); o.t += p.t; o.v += p.v; o.c += 1; }
  const out = b.filter(Boolean).map((o) => ({ t: o.t / o.c, v: o.v / o.c }));
  out[out.length - 1] = pts[pts.length - 1];
  return out;
};
// Monotone cubic path through [x, y] points: smooth, and never overshoots a real reading.
const curve = (P) => {
  const f = (p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`, n = P.length;
  if (n < 3) return P.map((p, i) => `${i ? 'L' : 'M'}${f(p)}`).join('');
  const dx = [], m = [], tg = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = P[i + 1][0] - P[i][0]; m[i] = dx[i] ? (P[i + 1][1] - P[i][1]) / dx[i] : 0; }
  tg[0] = m[0]; tg[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) tg[i] = m[i - 1] * m[i] <= 0 || !dx[i - 1] || !dx[i] ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  let d = `M${f(P[0])}`;
  for (let i = 0; i < n - 1; i++) { const h = dx[i] / 3; d += `C${f([P[i][0] + h, P[i][1] + tg[i] * h])} ${f([P[i + 1][0] - h, P[i + 1][1] - tg[i + 1] * h])} ${f(P[i + 1])}`; }
  return d;
};
const nearest = (pts, t) => pts.reduce((b, p) => (Math.abs(p.t - t) < Math.abs(b.t - t) ? p : b), pts[0]);
// Patch the live DOM towards fresh markup instead of replacing it. Camera cards stay connected
// (re-attaching one restarts its stream, and on a cloud camera every restart can be an API call), and so do focus and hover.
function morph(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.hasAttribute('data-k')) return;
  const pick = a.tagName === 'SELECT' ? b.querySelector('option[selected]')?.value : null;
  const ac = [...a.childNodes], bc = [...b.childNodes];
  bc.forEach((n, i) => { const o = ac[i]; if (o && o.nodeType === n.nodeType && o.nodeName === n.nodeName) morph(o, n); else if (o) a.replaceChild(n, o); else a.appendChild(n); });
  for (let i = bc.length; i < ac.length; i++) if (!ac[i].classList?.contains('tip')) ac[i].remove();
  if (a.tagName === 'INPUT') a.value = b.getAttribute('value') ?? '';
  if (pick !== null && pick !== undefined) a.value = pick;
}
function rel(t) {
  const d = (ms(t) - Date.now()) / 1000, a = Math.abs(d);
  if (!Number.isFinite(d)) return '–';
  const [n, u] = a < 60 ? [0, 'now'] : a < 3600 ? [Math.round(a / 60), 'min'] : a < 86400 ? [Math.round(a / 3600), 'h'] : a < 1209600 ? [Math.round(a / 86400), 'd'] : [Math.round(a / 604800), 'w'];
  if (u === 'now') return 'just now';
  return d > 0 ? `in ${n} ${u}` : `${n} ${u} ago`;
}

// Theme: 'dark' (default) or 'light', one per HA user (frontend user data, so it follows them across devices).
// A local copy per user paints the right colours on first render; every view is its own card instance, so it lives here.
const THEME_KEY = 'spacefox_theme';
let THEME = null, THEME_SYNCED = false, THEME_PICKED = false;
const LIVE = new Set();
let BOOT = 0; // when the app's first card appeared: only that one plays the entrance
// Android TV apps by package, for the playing tile: the streamer reports the open app, never a title. Launchers and the screensaver count as nothing on.
const TVAPP = { 'com.nuvio.tv': 'Nuvio', 'org.smarttube.beta': 'SmartTube', 'org.smarttube.stable': 'SmartTube', 'com.google.android.youtube.tv': 'YouTube', 'com.netflix.ninja': 'Netflix', 'com.disney.disneyplus': 'Disney+', 'com.amazon.amazonvideo.livingroom': 'Prime Video', 'com.plexapp.android': 'Plex' };
// How far into a video. The TV reports the position, never the length; a usual length comes from the lookup below.
const dur = (s) => (s < 3600 ? '' : `${Math.floor(s / 3600)} h `) + `${Math.floor(s % 3600 / 60)} min`;
const into = (s, len, exact) => s === null ? '' : len ? s < 60 ? `Just started · ${exact ? '' : 'about '}${dur(len)}` : `${s < 3600 && len < 3600 ? Math.floor(s / 60) : dur(s)} of ${exact ? '' : 'about '}${dur(len)}` : s < 60 ? 'Just started' : `${dur(s)} in`;
// Poster and usual length for a Nuvio title, from Cinemeta (Nuvio's own default catalogue, no key). Exact name only, a film
// also by year, so a wrong poster never shows. One lookup per title and device, kept 30 days; a miss is retried after a day.
const ART = new Map(), CINEMETA = 'https://v3-cinemeta.strem.io';
const artKey = (now) => `${now.title}|${now.year || ''}`;
const loadArt = async (now, done) => {
  const key = artKey(now), store = `sf-art:${key}`;
  if (ART.has(key)) return;
  ART.set(key, null);
  try { const c = JSON.parse(localStorage.getItem(store) || 'null'); if (c && Date.now() - c.t < (c.pic ? 30 : 1) * 864e5) { ART.set(key, c); done(); return; } } catch { /* storage blocked or stale */ }
  const get = async (u) => { const x = await fetch(CINEMETA + u, { signal: AbortSignal.timeout(15000), referrerPolicy: 'no-referrer' }); if (!x.ok) throw new Error(x.status); return x.json(); };
  const plain = (x) => String(x || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const type = now.ep ? 'series' : 'movie';
  try {
    const hit = ((await get(`/catalog/${type}/top/search=${encodeURIComponent(now.title)}.json`)).metas || []).find((m) => plain(m.name) === plain(now.title) && (now.ep || !now.year || String(m.releaseInfo || '').startsWith(now.year)));
    const run = hit ? String((await get(`/meta/${type}/${hit.id}.json`)).meta?.runtime || '') : '', h = run.match(/(\d+)\s*h/), m = run.match(/(\d+)\s*m/);
    const c = { t: Date.now(), pic: /^https:/.test(hit?.poster || '') ? hit.poster : '', len: ((h ? +h[1] * 60 : 0) + (m ? +m[1] : 0)) * 60 };
    ART.set(key, c); try { localStorage.setItem(store, JSON.stringify(c)); } catch { /* storage blocked */ }
    done();
  } catch { setTimeout(() => ART.delete(key), 3e5); /* offline: try again in 5 min */ }
};
const TVHOME = /launcher|projengmenu|dreamx/;
const TRANSPORT = [['mdi:skip-previous', 'media_previous_track', 'Previous', 16], ['', 'media_play_pause', '', 16385], ['mdi:skip-next', 'media_next_track', 'Next', 32]]; // icon, service, label, feature bits it needs
// Rooms with several sensors of one kind get a virtual entity (sf.<area>_temp ...): _st combines its members (mean, highest
// or lowest), _more and _hist open the members, _stats builds its history from theirs. One sensor is used as it is.
const VIRT = new Map();
const themeLocal = (uid, v) => { try { if (v) localStorage.setItem(`sf-theme:${uid}`, v); else return localStorage.getItem(`sf-theme:${uid}`); } catch { /* storage blocked */ } return null; };

class SpacefoxDashboardCard extends HTMLElement {
  setConfig(config) {
    this._config = config || {}; this._page = this._config.page || 'home'; CFG_KEY = '';
    const c = CACHE.get(this._page); if (c) Object.assign(this, { _data: c.data, _loadedAt: c.at, _range: c.range, _fuel: c.fuel, _eru: c.eru, _erc: c.erc });
  }
  _save() { CACHE.set(this._page, { data: this._data, at: this._loadedAt, range: this._range, fuel: this._fuel, eru: this._eru, erc: this._erc }); }
  getCardSize() { return 12; }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    if (SHEET) this.shadowRoot.adoptedStyleSheets = [SHEET];
    this._acts = []; this._cards = new Map(); this._watch = new Set(); this._prev = {}; this._data = {}; this._opt = new Map();
    const sr = this.shadowRoot;
    sr.addEventListener('click', (e) => { if (this._swallow && Date.now() - this._swallow < 700) { this._swallow = 0; e.stopPropagation(); e.preventDefault(); return; } if (this._held) { this._held = false; e.stopPropagation(); e.preventDefault(); return; } const el = e.target.closest('[data-a]'); if (el) { e.stopPropagation(); this._acts[+el.dataset.a]?.(); } });
    sr.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-a]:not(button)')) { e.preventDefault(); this._acts[+e.target.dataset.a]?.(); } });
    // Chart tooltips follow the mouse; on touch a tap shows the reading under the finger.
    const tipAt = (e) => {
      const el = e.target.closest?.('[data-h]');
      sr.querySelectorAll('.tip.on').forEach((t) => { if (!el || t.parentElement !== el) t.classList.remove('on'); });
      if (!el) return;
      const f = this._hov[+el.dataset.h], r = el.getBoundingClientRect();
      const hit = f && f(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
      let tip = el.querySelector(':scope>.tip');
      if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; tip.innerHTML = '<i></i><b></b><span></span>'; el.appendChild(tip); }
      if (!hit) { tip.classList.remove('on'); return; }
      tip.querySelector('span').innerHTML = hit.html;
      tip.style.left = `${hit.x * 100}%`;
      const dot = tip.querySelector(':scope>b'); dot.style.display = hit.y === null ? 'none' : ''; if (hit.y !== null) dot.style.top = `${hit.y * 100}%`;
      tip.classList.toggle('flip', hit.x > 0.6);
      tip.classList.add('on');
    };
    sr.addEventListener('pointermove', tipAt);
    // Day arc: pointing at a pin or a Coming up row lights up its twin.
    // A style rule, not a class: re-renders rewrite class attributes.
    const twin = (e, on) => { const k = e.target.closest?.('[data-ev]')?.dataset.ev; const hl = sr.querySelector('style.sf-twin') || sr.appendChild(Object.assign(document.createElement('style'), { className: 'sf-twin' })); if (k) hl.textContent = on ? `.cu[data-ev="${k}"]{background:var(--hover)}.arc .dt[data-ev="${k}"]{box-shadow:0 0 0 2px var(--pc,var(--accent));color:var(--text)}` : ''; };
    // Pointing at an arc pin finishes its reveal for good, so its tooltip is never drawn through the clip. A :hover rule
    // would restart the reveal when the pointer leaves, and the pin would vanish again.
    const reveal = (e) => e.target.closest?.('.arc .dt')?.getAnimations?.({ subtree: true }).forEach((a) => a.finish());
    sr.addEventListener('pointerover', (e) => { reveal(e); twin(e, true); }); sr.addEventListener('focusin', reveal); sr.addEventListener('pointerout', (e) => twin(e, false));
    sr.addEventListener('focusin', (e) => twin(e, true)); sr.addEventListener('focusout', (e) => twin(e, false));
    sr.addEventListener('pointerleave', () => sr.querySelectorAll('.tip.on').forEach((t) => t.classList.remove('on')));
    sr.addEventListener('change', (e) => { const el = e.target.closest('[data-c]'); if (el) this._acts[+el.dataset.c]?.(el.value); });
    sr.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') tipAt(e);
      if (e.target.matches('input[type=range]')) this._busy = true;
      const el = e.target.closest('[data-hold]'); clearTimeout(this._holdT); this._held = false;
      if (el) { const fn = this._acts[+el.dataset.hold]; this._holdT = setTimeout(() => { this._held = true; navigator.vibrate?.(15); fn?.(); }, 550); }
    });
    for (const ev of ['pointerup', 'pointercancel']) sr.addEventListener(ev, () => clearTimeout(this._holdT));
    // Long press, right-click or the menu key runs a hold action; the menu key has no pointerType and no click to swallow.
    sr.addEventListener('contextmenu', (e) => { const el = e.target.closest('[data-hold]'); if (!el) return; e.preventDefault(); if (!this._held) { clearTimeout(this._holdT); this._held = !!e.pointerType; this._acts[+el.dataset.hold]?.(); } });
    sr.addEventListener('input', (e) => { if (e.target.type === 'range') this._fill(e.target); });
    this._away = (e) => { if (this._roomsOpen && !e.composedPath().some((n) => n.classList?.contains('nav'))) { this._roomsOpen = false; this._swallow = e.composedPath().includes(this.shadowRoot) ? Date.now() : 0; this._render(); } };
    this._esc = (e) => { if (e.key !== 'Escape') return; if (this._roomsOpen) { this._roomsOpen = false; this._render(); } else if (this._sheet) this._closeSheet(); };
    this._up = () => { if (this._busy) { this._busy = false; setTimeout(() => this._render(), 400); } };
    this._loc = () => { if (this._hass && this.isConnected && this._pageKey() !== this._page) this._render(); this._camLink(); };
  }
  connectedCallback() {
    // The entrance (cards rise in, charts draw, gauges sweep) plays once, when the app is first opened. Later visits fade in.
    BOOT = BOOT || Date.now(); this._first = Date.now() - BOOT < 500;
    if (this._first) { this._enterUntil = Date.now() + 1800; this._rose = new WeakSet(); this._animUntil = Date.now() + 2600; clearTimeout(this._enterT); this._enterT = setTimeout(() => this._render(), 2700); }
    else this._fadeNext = true;
    LIVE.add(this); if (THEME) this.dataset.theme = THEME;
    window.addEventListener('pointerup', this._up); window.addEventListener('pointercancel', this._up); window.addEventListener('pointerdown', this._away, true); window.addEventListener('keydown', this._esc); window.addEventListener('location-changed', this._loc); window.addEventListener('popstate', this._loc);
    // Charts size their SVG from the card width, so redraw when the card crosses the phone width (rotation, sidebar).
    this._ro = this._ro || new ResizeObserver(([e]) => { this._dlFit(); const n = e.contentRect.width <= 700, w = this.clientWidth; if (n !== this._narrow || (this._cw && Math.abs(w - this._cw) > this._cw * 0.08)) { this._narrow = n; if (this._hass) this._render(); } });
    this._ro.observe(this);
    this._timer = setInterval(() => this._render(), 60000);
    this._loadTimer = setInterval(() => this._maybeLoad(this._page === 'energy' ? 36e5 : 0), 600000);
    if (this._hass) { this._render(); this._maybeLoad(6e4); this._camLink(); }
  }
  disconnectedCallback() {
    LIVE.delete(this); this._ro?.disconnect(); if (this._locked) { this._locked = false; document.documentElement.style.removeProperty('overflow'); }
    window.removeEventListener('pointerup', this._up); window.removeEventListener('pointercancel', this._up); window.removeEventListener('pointerdown', this._away, true); window.removeEventListener('keydown', this._esc); window.removeEventListener('location-changed', this._loc); window.removeEventListener('popstate', this._loc);
    clearInterval(this._timer); clearInterval(this._loadTimer); clearTimeout(this._pastT); clearTimeout(this._armT); clearTimeout(this._holdT); clearTimeout(this._retryT); clearTimeout(this._enterT); this._wrap?.classList.remove('enter', 'anim');
    this._save(); this._play = null; this._sheet = null; this._lay = null; this._busy = false; // cameras start stopped on every visit; a drag cut short must not block renders
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    for (const c of this._cards.values()) if (c) c.hass = hass;
    if (first) { this._initTheme(hass); configure(hass, this._config || {}); loadEnergy(hass, this._config || {}); }
    if (first) { this._render(); this._maybeLoad(6e4); if (this.isConnected) this._camLink(); return; }
    let changed = false;
    // Home arc and Security activity pick up a door, doorbell, alarm (or feeder) change a few seconds later.
    const live = this._loadedAt && ({ home: [[DOOR, BELL, ALARM, ...EVENTS.map((x) => x.entity)].filter(Boolean), () => this._loadPast()], security: [LOG_IDS(), () => this._load()] })[this._page];
    if (live) { const k = `${this._page}|${live[0].map((id) => hass.states[id]?.last_changed).join()}`; if (this._pastK?.startsWith(this._page + '|') && k !== this._pastK) { clearTimeout(this._pastT); this._pastT = setTimeout(live[1], 4000); } this._pastK = k; }
    // A pending override ends when the device reports anything new (or its own test says it arrived).
    for (const [id, o] of this._opt) { const s = hass.states[id]; if (!s || (o.done ? o.done(s) : s.last_updated !== o.lu)) { this._opt.delete(id); changed = true; } }
    for (const id of this._watch) if (hass.states[id] !== this._prev[id]) { changed = true; break; }
    if (changed && !this._pending) { this._pending = true; requestAnimationFrame(() => { this._pending = false; this._render(); }); }
  }

  _initTheme(hass) {
    if (!THEME) THEME = themeLocal(hass.user?.id || 'anon') === 'light' ? 'light' : 'dark';
    this.dataset.theme = THEME;
    if (THEME_SYNCED) return; THEME_SYNCED = true;
    hass.callWS({ type: 'frontend/get_user_data', key: THEME_KEY })
      .then((r) => { const v = r?.value; if (!THEME_PICKED && (v === 'light' || v === 'dark') && v !== THEME) this._setTheme(v, false); })
      .catch(() => { /* older core or refused: the local copy stands */ });
  }
  _setTheme(t, save = true) {
    THEME = t; if (save) THEME_PICKED = true; themeLocal(this._hass.user?.id || 'anon', t);
    for (const c of LIVE) { c.classList.add('theming'); c.dataset.theme = t; clearTimeout(c._thT); c._thT = setTimeout(() => c.classList.remove('theming'), 360); c._render(); }
    if (save) this._hass.callWS({ type: 'frontend/set_user_data', key: THEME_KEY, value: t }).catch((e) => console.warn('spacefox: theme kept on this device only', e));
  }
  _fill(r) { r.style.setProperty('--v', `${((r.value - (r.min || 0)) / ((r.max || 100) - (r.min || 0))) * 100}%`); }

  // ---------- data ----------
  _st(id) {
    const v = VIRT.get(id);
    if (v) { const xs = v.ids.map((x) => num(this._st(x)?.state)).filter((x) => x !== null), s0 = this._hass.states[v.ids[0]];
      const val = !xs.length ? null : v.agg === 'max' ? Math.max(...xs) : v.agg === 'min' ? Math.min(...xs) : xs.reduce((a, x) => a + x, 0) / xs.length;
      return { entity_id: id, state: val === null ? 'unavailable' : String(val), attributes: { ...(s0?.attributes || {}), friendly_name: v.name }, last_changed: v.ids.map((x) => this._hass.states[x]?.last_changed || '').sort().pop() }; }
    this._watch.add(id); const s = this._hass.states[id], o = this._opt.get(id);
    return o && s ? { ...s, state: o.state ?? s.state, attributes: { ...s.attributes, ...o.attrs }, pending: true } : s;
  }
  _name(id) { return LAMP[id] || this._hass.states[id]?.attributes.friendly_name || id; }
  _areaOf(id) { const e = this._hass.entities?.[id]; return e ? e.area_id || this._hass.devices?.[e.device_id]?.area_id || null : null; }
  // Lamps per area, as configure() found them (or the room config listed them).
  _areaLights(area) { return (Object.values(ROOMS).find((r) => r.area === area)?.lights || []).map(([id]) => id).filter((id) => this._hass.states[id]); }
  _isHome(p) { return p[1] ? this._on(p[1]) : this._st(p[2])?.state === 'home'; }
  _anyHome() { return PEOPLE.some((p) => this._isHome(p)); }
  _fmt(s, state) { return this._hass.formatEntityState ? this._hass.formatEntityState(s, state) : `${state ?? s.state}${s.attributes.unit_of_measurement ? ' ' + s.attributes.unit_of_measurement : ''}`; }
  _on(id) { return this._st(id)?.state === 'on'; }
  // The configured weather entity; the backup one while the first is unavailable.
  _wxId() { const g = WEATHER && this._st(WEATHER); return !WEATHER2 || (g && !gone(g.state)) ? WEATHER : WEATHER2; }

  async _history(ids, hours) {
    const res = await this._hass.callWS({ type: 'history/history_during_period', start_time: new Date(Date.now() - hours * 36e5).toISOString(),
      entity_ids: ids, minimal_response: true, no_attributes: true });
    const out = {};
    for (const [id, rows] of Object.entries(res)) out[id] = rows.map((p) => ({ t: ms(p.lu ?? p.lc), v: num(p.s) })).filter((p) => p.v !== null);
    return out;
  }
  // A 'change' query's first bucket comes back wrong,
  // so change queries start one bucket early and drop it.
  async _stats(ids, period, days, types, start, end) {
    const s0 = start || new Date(Date.now() - days * 864e5), early = new Date(s0);
    if (types[0] === 'change') { if (period === 'month') early.setMonth(early.getMonth() - 1); else early.setDate(early.getDate() - 1); }
    const res = await this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: early.toISOString(),
      ...(end ? { end_time: end.toISOString() } : {}), statistic_ids: this._ids(ids), period, types });
    const out = {};
    for (const [id, rows] of Object.entries(res)) out[id] = rows.map((r) => ({ t: ms(r.start), v: num(r[types[0]]) })).filter((r) => types[0] !== 'change' || r.t >= s0.getTime() - 36e5);
    // A virtual sensor's history: its members combined bucket by bucket.
    for (const id of ids) { const v = VIRT.get(id); if (!v) continue; const by = new Map();
      for (const m of v.ids) for (const q of out[m] || []) if (q.v !== null) (by.get(q.t) || by.set(q.t, []).get(q.t)).push(q.v);
      out[id] = [...by].sort((x, y) => x[0] - y[0]).map(([t, l]) => ({ t, v: v.agg === 'max' ? Math.max(...l) : v.agg === 'min' ? Math.min(...l) : l.reduce((a, x) => a + x, 0) / l.length })); }
    return out;
  }

  // A restart resets last_changed on every entity. For a state set in the first 5 min after one, the real time comes from history:
  // the start of the unbroken stretch in that state, ignoring gaps while Home Assistant or the sensor was offline.
  async _loadSince() {
    const boot = this._health().boot, ids = [DOOR, ALARM].filter((id) => { const x = this._hass.states[id]; return x && !gone(x.state) && ms(x.last_changed) < boot + 3e5; });
    if (!ids.length) return;
    const now = ids.map((id) => this._hass.states[id]), t0 = Date.now() - 10 * 864e5;
    const res = await this._hass.callWS({ type: 'history/history_during_period', start_time: new Date(t0).toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true });
    this._data.since = Object.fromEntries(now.map((x) => { let t = NaN;
      for (const q of (res[x.entity_id] || []).filter((y) => !gone(y.s)).reverse()) { if (q.s !== x.state) break; t = ms(q.lu ?? q.lc); }
      return [x.entity_id, { lc: x.last_changed, t: t > t0 + 1e3 ? t : NaN }]; }));
  }
  // When this state began, or NaN while that is not known.
  _since(x) { const lc = ms(x.last_changed), h = this._data.since?.[x.entity_id]; return lc >= this._health().boot + 3e5 ? lc : h?.lc === x.last_changed ? h.t : NaN; }

  _maybeLoad(age) { if (this._loading || Date.now() - (this._loadedAt || 0) <= age) return; this._loading = this._load().finally(() => { this._loading = null; }); }
  async _load() {
    const p = this._page, d = this._data;
    try {
      delete d.error;
      if (p === 'home') {
        // weather.get_forecasts returns the integration's cached forecasts.
        const wid = this._wxId(), fc = (type) => this._hass.callWS({ type: 'call_service', domain: 'weather', service: 'get_forecasts', service_data: { type }, target: { entity_id: wid }, return_response: true })
          .then((r) => r.response[wid].forecast).catch(() => null);
        [d.hourly, d.daily] = wid ? await Promise.all([fc('hourly'), fc('daily')]) : [null, null]; this._loadPast();
      } else if (p === 'climate') {
        const tids = [...AREAS.map((a) => a.temp), OUTSIDE].filter(Boolean);
        [d.week, d.short] = await Promise.all([this._stats(tids, 'hour', 7, ['mean']), this._stats(tids, '5minute', 2, ['mean'])]);
      } else if (p === 'energy') {
        const en = await loadEnergy(this._hass, this._config || {}); if (!en) { d.none = true; throw new Error('no-energy'); }
        const ids = ['elec', 'gas', 'elecCost', 'gasCost'].flatMap((k) => en[k]);
        const n = new Date(), y = n.getFullYear(), m = n.getMonth();
        [d.outDay, d.daily, d.lyDaily, d.monthly] = await Promise.all([OUTSIDE && EN.gas?.length ? this._stats([OUTSIDE], 'day', 200, ['mean']).catch(() => null) : null, this._stats(ids, 'day', 200, ['change']),
          this._stats(ids, 'day', 0, ['change'], new Date(Math.min(new Date(y - 1, m, 1), Date.now() - 396 * 864e5)), new Date(Math.max(new Date(y - 1, m + 1, 1), Date.now() - 364 * 864e5))), this._stats(ids, 'month', 0, ['change'], new Date(y - 2, m, 1))]);
      } else if (p === 'security') {
        const res = await this._hass.callWS({ type: 'logbook/get_events', start_time: new Date(Date.now() - 48 * 36e5).toISOString(),
          entity_ids: LOG_IDS() });
        await this._loadSince();
        // A sensor that drops out and returns, or a template reload, logs its old state again: keep real changes only.
        const SAME = [DOOR, ALARM, ...PEOPLE.map((p) => p[2])].filter(Boolean), hist = !SAME.length ? {} : await this._hass.callWS({ type: 'history/history_during_period', start_time: new Date(Date.now() - 48 * 36e5).toISOString(), entity_ids: SAME, minimal_response: true, no_attributes: true });
        const real = Object.fromEntries(SAME.map((id) => { const l = (hist[id] || []).filter((q) => !gone(q.s)); return [id, l.filter((q, i) => i && q.s !== l[i - 1].s).map((q) => ms(q.lu ?? q.lc))]; }));
        const kept = (e) => !real[e.entity_id] || !hist[e.entity_id] || real[e.entity_id].some((t) => Math.abs(t - ms(e.when)) < 1500);
        d.log = res.filter((e) => kept(e) && !gone(e.state) && (!CAM_EV[e.entity_id] || camWord(e.attributes?.event_type))).reverse();
      } else if (p === 'system' && this._hass.user?.is_admin) {
        d.logs = (await this._hass.callWS({ type: 'system_log/list' })).filter((e) => e.level === 'ERROR');
      }
    } catch (e) { if (e.message === 'no-energy') { this._loadedAt = Date.now(); this._render(); return; } console.warn('spacefox: load', e); d.error = String(e.message || e); d.retry = Date.now() + 3e5; clearTimeout(this._retryT); this._retryT = setTimeout(() => this._maybeLoad(0), 3e5); }
    if (!this._loadedAt && this._first) this._animUntil = Date.now() + 2600; this._loadedAt = Date.now(); this._save(); this._render();
  }

  // ---------- actions ----------
  _act(fn) { this._acts.push(fn); return this._acts.length - 1; }
  // Two-tap button for actions that cannot be undone: the first tap arms it for 4 s, the second runs it.
  _confirm(key, icon, label, fn, cls = 'chip') {
    const armed = this._arm === key;
    return `<button class="${cls} ${armed ? 'arm' : ''}" ${this._a(() => { clearTimeout(this._armT); if (armed) { this._arm = null; fn(); } else { this._arm = key; this._armT = setTimeout(() => { this._arm = null; this._render(); }, 4000); } this._render(); })}><ha-icon icon="${armed ? 'mdi:alert-circle-outline' : icon}"></ha-icon>${armed ? 'Tap to confirm' : label}</button>`;
  }
  // Alarm modes, shared by Home's alarm sheet and Security. Away while someone is home takes a second tap.
  _pickMode(k) {
    const s = this._st(ALARM), m = ALARM_MODES.find((x) => x[0] === k); if (!m || k === s?.state) return;
    clearTimeout(this._armT);
    if (k === 'armed_away' && this._anyHome() && this._arm !== 'away') { this._arm = 'away'; this._armT = setTimeout(() => { this._arm = null; this._render(); }, 4000); this._render(); return; }
    this._arm = null; this._render();
    if (s?.attributes.code_format) { this._more(ALARM); return; }
    this._call('alarm_control_panel.' + m[2], { entity_id: ALARM }).catch((e) => this._toast(`Couldn't change the alarm: ${e.message || e}`));
  }
  _modeSeg() {
    const alarm = this._st(ALARM)?.state, c = this._arm === 'away';
    return `<div class="seg big">${ALARM_MODES.map(([k, l]) => `<button class="${k === alarm ? 'sel' : ''} ${k === 'armed_away' && c ? 'arm' : ''}" aria-pressed="${k === alarm}" ${this._a(() => this._pickMode(k))}>${k === 'armed_away' && c ? 'Tap again' : esc(l)}</button>`).join('')}</div>
      ${c ? '<div class="muted small">Someone is home. Tap Away again to arm it anyway.</div>' : ''}`;
  }
  // Sheets (Home and Security): 'door' (status and the door camera), 'cam' (any other camera, this._camId), 'alarm' and 'tv'. A camera plays from the tap that opened its sheet and stops when it closes.
  // Cards rise in page order, top to bottom then left to right, whichever group they sit in: 60 ms apart, at most 480 ms.
  // Set once per animation through its timing, so a render during the entrance cannot restart or reshuffle it.
  _order() {
    const rise = [...this._wrap.querySelectorAll('.panel,.gx,.note,.hh-i,.room')].map((el) => [el.getBoundingClientRect(), el.getAnimations().find((a) => a.animationName === 'sfRise')]).filter(([r, a]) => a && r.height);
    rise.sort(([a], [b]) => (Math.abs(a.top - b.top) > 8 ? a.top - b.top : a.left - b.left))
      .forEach(([, a], i) => { if (!this._rose?.has(a)) { this._rose?.add(a); a.effect.updateTiming({ delay: Math.min(i, 8) * 60 }); } });
  }
  _openCam(id) { this._camId = id; this._openSheet(id === DOOR_CAM ? 'door' : 'cam', id); }
  // Link target of the doorbell notification: ?camera=door opens that camera once; the parameter then leaves the URL so a refresh does not start it again.
  _camLink() {
    const q = new URLSearchParams(location.search), c = q.get('camera'); if (!c || this._page !== 'home' || location.pathname.split('/').pop() !== 'home') return;
    q.delete('camera'); const rest = q.toString().replace(/=(?=&|$)/g, ''); history.replaceState(history.state, '', location.pathname + (rest ? `?${rest}` : ''));
    const id = `camera.${c}`; if (CAMERAS.some(([x]) => x === id)) this._openCam(id);
  }
  _openSheet(k, cam) {
    this._opener = this.shadowRoot.activeElement; this._sheet = k; this._arm = null; if (cam) (this._play || (this._play = new Set())).add(cam); this._render();
    requestAnimationFrame(() => this.shadowRoot.querySelector('.sheet .ibtn')?.focus());
  }
  _closeSheet() { if (this._sheet === 'door' && DOOR_CAM) this._play?.delete(DOOR_CAM); else if (this._sheet === 'cam') this._play?.delete(this._camId); this._sheet = null; this._arm = null; this._render(); if (this._opener?.isConnected) this._opener.focus({ preventScroll: true }); this._opener = null; }
  // Long-press target: a path, or entity ids opened together in the History panel.
  _seenHint() { try { localStorage.setItem('sf-hold-hint', '1'); } catch { /* ignore */ } this._render(); }
  _hist(h) { try { localStorage.setItem('sf-hold-hint', '1'); } catch { /* ignore */ } this._nav(typeof h === 'string' ? h : `/history?entity_id=${this._ids(h).join(',')}`); }
  _ids(l) { return [].concat(l).flatMap((x) => VIRT.get(x)?.ids || [x]).filter(Boolean); }
  _nav(path, replace = false) { history[replace ? 'replaceState' : 'pushState'](null, '', path); window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace } })); }
  // From a non-room page a room is pushed (browser back returns); room to room replaces.
  _room(view, key) { if (key) SCROLL = { page: view, key }; if (!ROOMS[this._page]) PUSHED = true; this._nav(this._roomLink(view), !!ROOMS[this._page]); }
  // A room with its own dashboard view opens there; any other room (a new area) opens inside the current view as ?room=<area>.
  _roomLink(view) {
    const r = this._root(), vs = r?.lovelace?.config?.views, a = AREAS.find((x) => x.view === view);
    return !a || !vs || vs.some((v) => v.path === view) ? link(view) : `${location.pathname}?room=${encodeURIComponent(a.id)}`;
  }
  // The page this card draws: its own, or the room named in ?room= when the URL is on this card's view.
  _pageKey() {
    const own = this._config?.page || 'home', q = location.pathname.split('/').pop() === own ? new URLSearchParams(location.search).get('room') : null;
    return (q && AREAS.find((a) => a.id === q)?.view) || own;
  }
  // Day arc axis: a sunrise or sunset label that would run into the edge labels, Now or each other is hidden.
  _dlFit() {
    const ls = [...this.shadowRoot.querySelectorAll('.arc .dl')]; if (!ls.length) return;
    ls.forEach((l) => { l.style.visibility = ''; });
    const box = (l) => l.getBoundingClientRect(), hit = (a, b) => a.left < b.right + 8 && b.left < a.right + 8;
    const kept = ls.filter((l) => !l.querySelector('.lw')).map(box);
    for (const l of ls.filter((x) => x.querySelector('.lw'))) { const b = box(l); if (kept.some((k) => hit(b, k))) l.style.visibility = 'hidden'; else kept.push(b); }
  }
  _root() { let n = this; while (n && n.tagName !== 'HUI-ROOT') n = n.parentNode || n.host; return n; }
  // Home Assistant's own header (and its back arrow) is hidden in kiosk mode: then room pages draw their own back button.
  _bareHeader() { const h = this._root()?.shadowRoot?.querySelector('.header'); return !h || getComputedStyle(h).display === 'none'; }
  _more(id) { if (VIRT.has(id)) { this._hist([id]); return; } this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: id }, bubbles: true, composed: true })); }
  _call(svc, data = {}, target) { const [d, s] = svc.split('.'); return this._hass.callService(d, s, data, target); }
  _toast(message) { this.dispatchEvent(new CustomEvent('hass-notification', { detail: { message }, bubbles: true, composed: true })); }
  // Optimistic UI: the control shows the new state at once, dimmed until the device reports back.
  // A rejected call reverts with a toast; silence for max ms reverts too (cloud devices can take seconds).
  _pend(ids, patch, { done, max = 2e4, quiet = false } = {}) {
    const t = Date.now();
    for (const id of ids) this._opt.set(id, { ...patch, lu: this._hass.states[id]?.last_updated, t, done });
    setTimeout(() => { const late = ids.filter((id) => this._opt.get(id)?.t === t); if (!late.length) return; late.forEach((id) => this._opt.delete(id));
      if (!quiet) this._toast(`${this._name(late[0])}${late.length > 1 ? ` and ${late.length - 1} more` : ''} didn't respond`); this._render(); }, max);
    this._render();
  }
  _send(ids, svc, data) { return this._call(svc, data).catch((e) => { ids.forEach((id) => this._opt.delete(id)); this._toast(`Couldn't switch ${this._name(ids[0])}: ${e.message || e}`); this._render(); }); }
  // Explicit on/off from the state shown, so a double tap cannot undo itself.
  _do(ids, on, domain) { ids = [].concat(ids); if (!ids.length) return; window.dispatchEvent(new CustomEvent('haptic', { detail: 'light' })); this._pend(ids, { state: on ? 'on' : 'off' }, { done: (x) => x.state === (on ? 'on' : 'off') }); this._send(ids, `${domain}.turn_${on ? 'on' : 'off'}`, { entity_id: ids }); }
  _h(fn) { this._hov.push(fn); return `data-h="${this._hov.length - 1}"`; }
  _a(fn) { return `data-a="${this._act(fn)}"`; }
  _c(fn) { return `data-c="${this._act(fn)}"`; }

  // ---------- primitives ----------
  _spark(points, { w = 260, h = 64, color = ACCENT, axis = true, unit = '', act, comfort = false, fmt, lab = hhmm, cls = '', dom } = {}) {
    const pts = thin((points || []).filter((p) => p.v !== null && Number.isFinite(p.t)), 72);
    if (pts.length < 2) return `<div class="spark empty ${this._loadedAt ? '' : 'sk'}"></div>`;
    const xs = pts.map((p) => p.t), vs = pts.map((p) => p.v);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), [lo, hi] = dom || [Math.min(...vs), Math.max(...vs)], pad = (hi - lo) * 0.12 || 0.3;
    const X = (t) => ((t - x0) / (x1 - x0 || 1)) * w, Y = (v) => h - ((v - lo + pad) / (hi - lo + 2 * pad)) * h;
    const d = curve(pts.map((p) => [X(p.t), Y(p.v)]));
    const r = fmt ? (v) => fmt(v) : (v) => (Math.abs(v) >= 100 ? Math.round(v) : v.toFixed(1)) + unit;
    const gid = 'g' + (this._gid = (this._gid || 0) + 1);
    const last = pts[pts.length - 1], fx = (t) => X(t) / w, fy = (v) => Y(v) / h;
    const sid = gid + 's', inv = (y) => lo - pad + ((h - y) / h) * (hi - lo + 2 * pad);
    const stroke = comfort ? `url(#${sid})` : color, dotC = comfort ? lineTemp(last.v) : color;
    const hov = this._h((f) => { const p = nearest(pts, x0 + f * (x1 - x0)); return { x: fx(p.t), y: fy(p.v), html: `${lab(p.t)} · <b>${r(p.v)}</b>` }; });
    return `<div class="spark ${cls} ${act ? 'click' : ''}" ${act ? this._a(act) : ''}><div class="sp-plot" ${hov} style="--c:${dotC}"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc(`Chart, ${lab(x0)} to ${lab(x1)}: from ${r(Math.min(...vs))} to ${r(Math.max(...vs))}, latest ${r(last.v)}`)}">
      <defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:${color};stop-opacity:.22"/><stop offset="1" style="stop-color:${color};stop-opacity:0"/></linearGradient>
      ${comfort ? `<linearGradient id="${sid}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="${h}">${Array.from({ length: 17 }, (_, i) => `<stop offset="${i / 16}" style="stop-color:${lineTemp(inv((i / 16) * h))}"/>`).join('')}</linearGradient>` : ''}</defs>
      ${[0, 0.5, 1].map((f) => `<line x1="0" x2="${w}" y1="${h * f}" y2="${h * f}" class="gl"/>`).join('')}
      <path d="${d}L${w},${h}L0,${h}Z" fill="url(#${comfort ? sid : gid})" ${comfort ? 'fill-opacity=".16"' : ''}/><path d="${d}" fill="none" style="stroke:${stroke}" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg></div>
      ${axis ? `<div class="axis"><span>${axis === 'range' ? '' : lab(x0)}</span><span>${axis === 'range' ? '' : lab(x1)}</span></div>` : ''}</div>`;
  }
  // Multi-series version of _spark: same gridlines, gradient fill and axis row.
  _lines(series, { w = 700, h = 240, refs = [], fmt = (v) => `${v.toFixed(1)}°`, key = 'temp', ticks, tick: tickFn, lab, cls = '', edges = false, band, init } = {}) {
    // Legend tap picks which series show (none picked = all; init = the first pick); hold opens that sensor's history.
    const sels = this._sels || (this._sels = {}), sel = sels[key] || (sels[key] = new Set(init || [])), on = (s) => !sel.size || sel.has(s.name);
    for (const n of [...sel]) if (!series.some((s) => s.name === n)) sel.delete(n);
    const legend = `<div class="legend">${series.map((s) => `<button class="lg ${sel.size && !on(s) ? 'off' : ''} ${sel.has(s.name) ? 'sel' : ''}" aria-pressed="${sel.has(s.name)}" title="Tap to show or hide · hold for history" ${this._a(() => { if (sel.has(s.name)) sel.delete(s.name); else sel.add(s.name); this._animUntil = Date.now() + 2600; this._render(); })}${s.id ? ` data-hold="${this._act(() => this._hist([s.id]))}"` : ''}><i style="background:${s.color}"></i>${esc(s.name)}</button>`).join('')}</div>`;
    const S = series.filter(on).map((s) => ({ ...s, p: thin(s.pts.filter((q) => q.v !== null), 200) })).filter((s) => s.p.length > 1), all = S.flatMap((s) => s.p);
    if (all.length < 2) return `<div class="chart empty ${this._loadedAt ? '' : 'sk'}">${this._loadedAt ? 'No data yet' : ''}</div>${legend}`;
    const x0 = Math.min(...all.map((p) => p.t)), x1 = Math.max(...all.map((p) => p.t)), vs = all.map((p) => p.v);
    const lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo) * 0.08 || 0.5;
    const X = (t) => ((t - x0) / (x1 - x0 || 1)) * w, Y = (v) => h - ((v - lo + pad) / (hi - lo + 2 * pad)) * h, pct = (v, of) => ((v / of) * 100).toFixed(2);
    // Ticks at midnight for a week, every 6 h for 48 h or less (midnight keeps its day name).
    const step = x1 - x0 > 3 * 864e5 ? 24 : 6, days = ticks ? [...new Set([...(edges ? [x0] : []), ...ticks.filter((t) => (edges && t >= x1) || (t > x0 + (x1 - x0) * (edges ? 0.16 : 0.04) && t < x1 - (x1 - x0) * (edges ? 0.12 : 0.06))), ...(edges ? [x1] : [])])] : []; if (!ticks) for (let t = new Date(x0).setMinutes(0, 0, 0); t < x1; t += 36e5) if (t > x0 && new Date(t).getHours() % step === 0) days.push(t);
    const tick = tickFn || ((t) => (new Date(t).getHours() ? hhmm(t) : new Date(t).toLocaleDateString(LOCALE, { weekday: 'short' })));
    const gid = 'l' + (this._gid = (this._gid || 0) + 1), R = refs.filter((v) => v > lo - pad && v < hi + pad);
    const hov = this._h((f) => { const t = x0 + f * (x1 - x0), rows = S.map((s) => ({ s, p: nearest(s.p, t) }));
      return { x: X(t) / w, y: null, html: `<em>${lab ? lab(t) : `${new Date(t).toLocaleDateString(LOCALE, { weekday: 'short' })} ${hhmm(t)}`}</em>${rows.map(({ s, p }) => `<div><i style="background:${s.color}"></i>${esc(s.name)} <b>${fmt(p.v)}</b></div>`).join('')}` }; });
    const line = (s) => curve(s.p.map((q) => [X(q.t), Y(q.v)]));
    return `<div class="chart lines ${cls}"><div class="plot" ${hov}>${R.map((v) => `<span class="reflbl" style="top:${pct(Y(v), h)}%">${fmt(v).replace('.0', '')}</span>`).join('')}<span class="ylbl" title="Highest">${fmt(hi)}</span><span class="ylbl lo" title="Lowest">${fmt(lo)}</span>
      <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc(`Chart. ${S.map((s) => { const v = s.p.map((q) => q.v); return `${s.name}: from ${fmt(Math.min(...v))} to ${fmt(Math.max(...v))}, latest ${fmt(v[v.length - 1])}`; }).join('. ')}`)}"><defs>${S.map((s, k) => `<linearGradient id="${gid}-${k}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:${s.color};stop-opacity:.22"/><stop offset="1" style="stop-color:${s.color};stop-opacity:0"/></linearGradient>`).join('')}</defs>
      ${[0, 0.5, 1].map((f) => `<line x1="0" x2="${w}" y1="${h * f}" y2="${h * f}" class="gl"/>`).join('')}
      ${R.map((v) => `<line x1="0" x2="${w}" y1="${Y(v)}" y2="${Y(v)}" class="ref"/>`).join('')}
      ${days.map((t) => `<line x1="${X(t)}" x2="${X(t)}" y1="0" y2="${h}" class="gl dash"/>`).join('')}
      ${band ? `<rect x="0" width="${w}" y="${Y(band[1]).toFixed(1)}" height="${(Y(band[0]) - Y(band[1])).toFixed(1)}" class="cband"/>` : ''}${S.map((s, k) => (S.length >= 3 && !s.bold ? '' : `<path d="${line(s)}L${X(s.p[s.p.length - 1].t).toFixed(1)},${h}L${X(s.p[0].t).toFixed(1)},${h}Z" fill="url(#${gid}-${k})"/>`)).join('')}
      ${S.map((s) => `<path d="${line(s)}" fill="none" style="stroke:${s.color}" stroke-width="${s.bold ? 2.2 : 1.8}" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>`).join('')}</svg></div>
      <div class="days">${days.map((t) => `<span style="left:${pct(X(t), w)}%${t <= x0 ? ';transform:none' : t >= x1 ? ';transform:translateX(-100%)' : ''}">${tick(t)}</span>`).join('')}</div>
      <div class="axis">${ticks ? '' : `<span>${lab ? lab(x0) : `${new Date(x0).toLocaleDateString(LOCALE, { weekday: 'short' })} ${hhmm(x0)}`}</span><span>${lab ? lab(x1) : hhmm(x1)}</span>`}</div>
      ${legend}</div>`;
  }
  _pills(rows, { w = 700, h = 170, key, keys, colors = [ACCENT], label = (t) => dayLabel(t), every = 1, fmt = (v) => v.toFixed(1), hi = rows.length - 1, bubbleKey, stack = false, names = [], unit = '', hiColor, deltas = false }) {
    keys = keys || [key];
    if ((this.clientWidth || innerWidth) <= 700) w = Math.min(w, 440);
    if (!rows.length) return `<div class="chart empty ${this._loadedAt ? '' : 'sk bars'}">${this._loadedAt ? 'No data yet' : ''}</div>`;
    const max = Math.max(0.0001, ...rows.map((r) => (stack ? keys.reduce((a, k) => a + (r[k] || 0), 0) : Math.max(...keys.map((k) => r[k] || 0)))));
    const slot = w / rows.length, n = stack ? 1 : keys.length, bw = Math.min(26, (slot * 0.62) / n), top = 26;
    const cid = 'c' + (this._gid = (this._gid || 0) + 1);
    const bars = stack ? keys.map((k, j) => `<linearGradient id="${cid}-g${j}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:${colors[j]};stop-opacity:.85"/><stop offset="1" style="stop-color:${colors[j]};stop-opacity:.5"/></linearGradient>`).join('') + rows.map((r, i) => {
      const tot = keys.reduce((a, k) => a + (r[k] || 0), 0), bh = Math.max(bw, (tot / max) * (h - top)), x = i * slot + slot / 2 - bw / 2, on = i === hi;
      let y = h;
      return `<clipPath id="${cid}-${i}"><rect x="${x.toFixed(1)}" y="${(h - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="${(bw / 2).toFixed(1)}"/></clipPath>
        <g clip-path="url(#${cid}-${i})" style="animation-delay:${i * 14}ms" class="stk">${keys.map((k, j) => { const sh = tot ? ((r[k] || 0) / tot) * bh : 0; y -= sh;
          return sh < 0.5 ? '' : `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${(sh + (j ? 0.5 : 0)).toFixed(1)}" style="fill:url(#${cid}-g${j})${on ? ';filter:brightness(1.25)' : ''}"/>`; }).join('')}</g>`;
    }).join('') : rows.map((r, i) => keys.map((k, j) => {
      const v = r[k] || 0, bh = Math.max(bw, (v / max) * (h - top)), x = i * slot + slot / 2 - (n * bw) / 2 + j * bw + (n > 1 ? (j ? 1 : -1) : 0);
      const on = i === hi;
      return `<rect x="${x.toFixed(1)}" y="${(h - bh).toFixed(1)}" width="${(bw - (n > 1 ? 2 : 0)).toFixed(1)}" height="${bh.toFixed(1)}" rx="${(bw / 2).toFixed(1)}" style="fill:${on && hiColor ? hiColor : colors[j]};fill-opacity:${on ? 1 : hiColor ? 0.55 : 0.32};animation-delay:${i * 14}ms"/>`;
    }).join('')).join('');
    const hr = rows[hi], hv = hr ? (bubbleKey ? hr[bubbleKey] || 0 : keys.reduce((a, k) => a + (hr[k] || 0), 0)) : 0, hx = Math.min(w - 36, Math.max(36, hi * slot + slot / 2));
    const hov = this._h((f) => { const i = Math.min(rows.length - 1, Math.floor(f * rows.length)), r = rows[i];
      return { x: (i * slot + slot / 2) / w, y: null, html: `<em>${label(r.t)}</em>${keys.map((k, j) => `<div><i style="background:${colors[j]}"></i>${esc(names[j] || '')} <b>${fmt(r[k] || 0)}${unit}</b></div>`).join('')}${stack && keys.length > 1 ? `<div class="tot">Total <b>${fmt(keys.reduce((a, k) => a + (r[k] || 0), 0))}${unit}</b></div>` : ''}` }; });
    const totOf = (r) => keys.reduce((a, k) => a + (r[k] || 0), 0);
    // Change on the bar before, above each bar (only when there is room for it).
    const dl = deltas ? rows.map((r, i) => { const a = totOf(r), b = r.ref || 0; if (!b) return ''; const pc = Math.round((a / b - 1) * 100), bh = Math.max(bw, (a / max) * (h - top));
      return `<text x="${(i * slot + slot / 2).toFixed(1)}" y="${(h - bh - 6).toFixed(1)}" class="tk dlt" text-anchor="middle">${pc > 0 ? '+' : pc < 0 ? '−' : ''}${Math.abs(pc)}%</text>`; }).join('') : '';
    const bubble = deltas ? dl : hr ? `<g class="bubble"><rect x="${hx - 34}" y="0" width="68" height="20" rx="10"/><text x="${hx}" y="14" text-anchor="middle">${fmt(hv)}</text></g>` : '';
    return `<div class="chart bars" ${hov}><svg viewBox="0 0 ${w} ${h + 18}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(`Bar chart. ${rows.map((r) => `${label(r.t)}: ${keys.map((k, j) => `${names[j] || ''} ${fmt(r[k] || 0)}${unit}`.trim()).join(', ')}`).join('. ')}`)}">
      <line x1="0" x2="${w}" y1="${h}" y2="${h}" class="gl dash"/>${bars}${bubble}
      ${rows.map((r, i) => ((hi - i) % every === 0 ? `<text x="${i * slot + slot / 2}" y="${h + 15}" class="tk ${i === hi ? 'on' : ''}" text-anchor="middle">${label(r.t)}</text>` : '')).join('')}</svg></div>`;
  }
  _wx(cond, size = 200) {
    const c = cond || 'cloudy';
    const sun = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r * 1.9}" fill="url(#wxglow)"/>
      <g class="rays" style="transform-origin:${x}px ${y}px">${Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return `<line x1="${(x + Math.cos(a) * r * 1.35).toFixed(1)}" y1="${(y + Math.sin(a) * r * 1.35).toFixed(1)}" x2="${(x + Math.cos(a) * r * 1.6).toFixed(1)}" y2="${(y + Math.sin(a) * r * 1.6).toFixed(1)}" stroke="#e1d08e" stroke-width="${(r / 7).toFixed(1)}" stroke-linecap="round" opacity=".75"/>`; }).join('')}</g>
      <circle cx="${x}" cy="${y}" r="${r}" fill="url(#wxsun)"/><circle cx="${x - r * 0.35}" cy="${y - r * 0.35}" r="${r * 0.28}" style="fill:var(--hi)" opacity=".25"/>`;
    const cloud = (dx, dy, k, dark, cls = '') => `<g transform="translate(${dx} ${dy}) scale(${k})"><g class="cloud ${cls}">
      <ellipse cx="53" cy="74" rx="34" ry="4" style="fill:var(--shade)" opacity=".25"/>
      <g fill="url(#${dark ? 'wxcloud2' : 'wxcloud'})"><circle cx="34" cy="50" r="15"/><circle cx="55" cy="40" r="21"/><circle cx="74" cy="53" r="13"/><rect x="19" y="48" width="69" height="20" rx="10"/></g>
      ${dark ? '' : '<path d="M40 31a21 21 0 0 1 30 2" stroke="#f4f5f6" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".7"/>'}</g></g>`;
    const drops = (n, snow, x0 = 32, x1 = 70) => Array.from({ length: n }, (_, i) => { const x = x0 + (i * (x1 - x0)) / Math.max(1, n - 1); return snow
      ? `<circle class="flake" style="animation-delay:${(i * 0.4).toFixed(1)}s" cx="${x}" cy="80" r="2.6" fill="#f4f4fa"/>`
      : `<path class="drop" style="animation-delay:${(i * 0.22).toFixed(2)}s" d="M${x} 75q-3 5 0 7q3-2 0-7z" fill="#92a9dd"/>`; }).join('');
    const bolt = '<path class="bolt" d="M55 62l-10 15h8l-5 13 14-18h-8l5-10z" fill="#e1d08e" stroke="#f0b48c" stroke-width="1" stroke-linejoin="round"/>';
    const fog = [70, 79, 88].map((y, i) => `<rect class="fogl" style="animation-delay:${i * 0.6}s" x="${22 + i * 5}" y="${y}" width="${56 - i * 8}" height="4" rx="2" fill="#c9c9d6" opacity=".55"/>`).join('');
    const moon = `<circle cx="50" cy="48" r="36" fill="url(#wxmoonglow)"/><path d="M60 18a30 30 0 1 0 22 46a25 25 0 1 1 -22 -46z" fill="url(#wxmoon)"/>
      ${[[22, 22], [80, 26], [26, 74], [84, 78], [14, 48]].map(([x, y], i) => `<circle class="star" style="animation-delay:${i * 0.5}s" cx="${x}" cy="${y}" r="1.4"/>`).join('')}`;
    const wind = `<g fill="none" stroke="#c9e6ff" stroke-width="4" stroke-linecap="round" opacity=".85"><path class="gust" d="M14 42h48a9 9 0 1 0-9-9"/><path class="gust" style="animation-delay:.6s" d="M14 56h60a9 9 0 1 1-9 9"/><path class="gust" style="animation-delay:1.2s" d="M22 70h28"/></g>`;
    const body = {
      sunny: sun(50, 50, 22), exceptional: sun(50, 50, 22), 'clear-night': moon,
      partlycloudy: sun(64, 34, 16) + cloud(-6, 10, 0.95),
      cloudy: cloud(16, -6, 0.75, true, 'slow') + cloud(-4, 10, 1),
      fog: cloud(0, -8, 1) + fog,
      rainy: cloud(0, -10, 1) + drops(4), pouring: cloud(0, -10, 1, true) + drops(6),
      snowy: cloud(0, -10, 1) + drops(4, true), hail: cloud(0, -10, 1) + drops(4, true), 'snowy-rainy': cloud(0, -10, 1) + drops(2, false, 32, 50) + drops(2, true, 58, 72),
      lightning: cloud(0, -12, 1, true) + bolt, 'lightning-rainy': cloud(0, -12, 1, true) + bolt + drops(2, false, 30, 74),
      windy: wind, 'windy-variant': cloud(4, -16, 0.8) + wind,
    }[c] || cloud(-4, 10, 1);
    return `<svg class="wx" viewBox="0 0 100 100" width="${size}" height="${size}" overflow="visible"><defs>
      <radialGradient id="wxsun" cx=".35" cy=".3"><stop offset="0" stop-color="#fff3c8"/><stop offset=".6" stop-color="#f3d58c"/><stop offset="1" stop-color="#f0b48c"/></radialGradient>
      <radialGradient id="wxglow"><stop offset="0" stop-color="#f3d58c" stop-opacity=".35"/><stop offset="1" stop-color="#f3d58c" stop-opacity="0"/></radialGradient>
      <radialGradient id="wxmoon" cx=".3" cy=".3"><stop offset="0" stop-color="#f3ecff"/><stop offset="1" stop-color="#b9a6f0"/></radialGradient>
      <radialGradient id="wxmoonglow"><stop offset="0" stop-color="#de9cbd" stop-opacity=".35"/><stop offset="1" stop-color="#de9cbd" stop-opacity="0"/></radialGradient>
      <linearGradient id="wxcloud" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fbfbfe"/><stop offset="1" stop-color="#b8b8c8"/></linearGradient>
      <linearGradient id="wxcloud2" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8a8a9c"/><stop offset="1" stop-color="#4a4a58"/></linearGradient></defs>${body}</svg>`;
  }
  _glance(items, hold = []) {
    let seen = true; try { seen = !!localStorage.getItem('sf-hold-hint'); } catch { /* storage blocked: no hint */ }
    const hint = !seen && hold.some(Array.isArray) ? `<div class="hint"><ha-icon icon="mdi:gesture-tap-hold"></ha-icon><span class="grow">Hold a tile to see its history</span><button class="chip" ${this._a(() => this._seenHint())}>Got it</button></div>` : '';
    const inner = (icon, value, label, ring, chg) => `<span class="gl-ico ${ring !== undefined && ring !== null ? 'ring' : ''}" ${ring !== undefined && ring !== null ? `style="--p:${Math.round(Math.max(0, Math.min(1, ring)) * 100)}%"` : ''}><ha-icon icon="${icon}"></ha-icon></span><span class="gl-txt"><span class="gl-v">${value}${chg ? `<span class="dchip" title="${esc(chg.title)}">${chg.txt}</span>` : ''}</span><span class="gl-l">${esc(label)}</span></span>`;
    return `<div class="slot">${hint}</div><section class="glance" aria-label="At a glance">${items.map((it, i) => it && [[...it.slice(0, 4), it[4] || (Array.isArray(hold[i]) ? () => this._hist(hold[i]) : null), ...it.slice(5)], hold[i]]).filter(Boolean).map(([[icon, value, label, tone, act, mini, ring, chg], h]) =>
      `<${act ? 'button' : 'div'} class="gx ${tone || ''}" ${act ? this._a(act) : ''}${h ? ` data-hold="${this._act(() => this._hist(h))}" title="Hold for history"` : ''}>${inner(icon, value, label, ring, chg)}${mini ? this._mini(mini) : ''}</${act ? 'button' : 'div'}>`).join('')}</section>`;
  }

  _mini(vals) {
    const v = vals.filter((x) => Number.isFinite(x)); if (v.length < 2) return '';
    const lo = Math.min(...v), hi = Math.max(...v), Y = (x) => 22 - ((x - lo) / (hi - lo || 1)) * 20;
    return `<svg class="gx-spark" viewBox="0 0 64 24" preserveAspectRatio="none"><path d="${v.map((x, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * 64).toFixed(1)},${Y(x).toFixed(1)}`).join('')}" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
  }
  // A reading on its scale: track, the comfortable band, and a marker (band colour when off).
  _scale(v, sc, l) {
    if (v === null || !sc) return ''; const [lo, hi, b0, b1] = sc, p = (x) => (Math.max(0, Math.min(1, (x - lo) / (hi - lo))) * 100).toFixed(1);
    return `<span class="scl" aria-hidden="true"><span class="scl-b" style="left:${p(b0)}%;width:${(p(b1) - p(b0)).toFixed(1)}%"></span><i style="left:${p(v)}%;${l && l.tone !== 'ok' ? `background:${l.color}` : ''}"></i></span>`;
  }
  // One plain sentence for a room: temperature first, then air only when it is off.
  // When a reading stopped: the last sign of life from any entity on the sensor's device, if over `stale_after` hours ago (24 by default, false = never). Several sensors count as stopped only when all have. Nothing is flagged while the app itself is out of date.
  _stale(l) {
    if (!STALE) return 0;
    const S = this._hass.states, E = this._hass.entities || {}, ids = this._ids(l).filter((id) => S[id] && !gone(S[id].state)); if (!ids.length) return 0;
    if (this._devE !== E) { this._devE = E; this._devM = new Map(); for (const e of Object.values(E)) if (e.device_id) (this._devM.get(e.device_id) || this._devM.set(e.device_id, []).get(e.device_id)).push(e.entity_id); }
    if (this._newS !== S) { this._newS = S; this._new = Object.values(S).reduce((a, x) => (x.last_updated > a ? x.last_updated : a), ''); }
    const seen = ids.map((id) => Math.max(...[id, ...(this._devM.get(E[id]?.device_id) || [])].filter((x) => S[x] && !gone(S[x].state)).map((x) => ms(S[x].last_updated))));
    const t = Math.max(...seen); return Date.now() - ms(this._new) < 6e5 && Date.now() - t > STALE * 36e5 ? t : 0;
  }
  _say(t, h, c) {
    const T = { Cold: 'Too cold', Cool: 'A little cool', Comfortable: 'Comfortable', Warm: 'A little warm', Hot: 'Too warm' }, H = { 'Very dry': 'very dry air', Dry: 'dry air', Humid: 'humid', 'Very humid': 'very humid' }, C = { Stuffy: 'stuffy', 'Open a window': 'open a window', 'Poor air': 'poor air' };
    const parts = [t !== null ? T[LEVELS.temp(t).word] : null, h !== null ? H[LEVELS.hum(h).word] : null, c !== null ? C[LEVELS.co2(c).word] : null].filter(Boolean);
    return parts.length ? parts.join(', ').replace(/^./, (x) => x.toUpperCase()) : 'No readings';
  }
  _short(a, id) { const n = this._hass.states[id]?.attributes.friendly_name || id; return n.replace(new RegExp(`^${a.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+`, 'i'), '') || n; }
  _rname(a, dim) { return `<div class="rname ${dim ? 'dim' : ''}"><ha-icon icon="${a.icon}"></ha-icon><span class="ellip" role="heading" aria-level="2">${esc(a.name)}</span></div>`; }
  _ring(frac, size, inner, { color = ACCENT, track = LINE, width = 6 } = {}) {
    const r = size / 2 - 6, f = Math.max(0, Math.min(1, frac || 0)), h = size / 2;
    return `<div class="ring" style="width:${size}px;height:${size}px" data-track="${track}" data-w="${width}"><svg viewBox="0 0 ${size} ${size}">${this._ticks((x) => (x < f ? color : null), { n: 48, full: true, cx: h, cy: h, r0: r - 6, r1: r + 3 })}</svg>
      <div class="ring-in">${inner}</div></div>`;
  }
  // Half-circle gauge: grey track, an optional shaded band (the comfortable range), a fill or a marker for the value,
  // and an optional tick (for example where the month is heading). Fractions are 0..1 of the scale.
  // Ticked arc: n radial marks over a half (or full) circle; col(i / n) gives each mark its colour, or null for the track.
  _ticks(col, { n = 40, full = false, cx = 50, cy = 50, r0 = 34, r1 = 46 } = {}) {
    return Array.from({ length: n }, (_, i) => { const f = full ? i / n : i / (n - 1), a = full ? -Math.PI / 2 + f * 2 * Math.PI : Math.PI - f * Math.PI, c = col(f), [x0, y0, x1, y1] = [r0, r1].flatMap((r) => [cx + r * Math.cos(a), cy - r * Math.sin(a)]);
      return `<line x1="${x0.toFixed(1)}" y1="${(full ? cy + r0 * Math.sin(a) : y0).toFixed(1)}" x2="${x1.toFixed(1)}" y2="${(full ? cy + r1 * Math.sin(a) : y1).toFixed(1)}" class="gk ${c ? 'on' : ''}" style="${c ? `stroke:${c};` : ''}--i:${i}"/>`; }).join('');
  }
  _gauge(f, { band, fill = false, tick, color = 'var(--text)', inner = '', w = 120 } = {}) {
    const cl = (v) => Math.max(0, Math.min(1, v)), at = (v, r) => [50 - r * Math.cos(Math.PI * cl(v)), 50 - r * Math.sin(Math.PI * cl(v))].map((n) => n.toFixed(1));
    // Spend so far solid, the forecast rest of the month faint, the remaining scale as plain track.
    if (fill && !band) { const v = Math.max(0, Math.min(1, f || 0)), p = Math.max(v, Math.min(1, tick ?? v)), t1 = at(tick ?? 0, 30), t2 = at(tick ?? 0, 50);
      const L = Math.PI * 40, P = 'M10,50 A40,40 0 0 1 90,50', seg = (a, b) => `--da:${(L * (b - a)).toFixed(1)} ${L.toFixed(1)};--d0:0 ${L.toFixed(1)};stroke-dashoffset:${(-L * a).toFixed(1)}`;
      return `<div class="gauge" style="width:${w}px"><svg viewBox="0 0 100 56" aria-hidden="true"><path d="${P}" class="g-track"/>${p - v > 0.01 ? `<path d="${P}" class="g-fill" style="stroke:color-mix(in srgb,${color} 35%,transparent);${seg(v, p)}"/>` : ''}${v > 0.005 ? `<path d="${P}" class="g-fill" style="stroke:${color};${seg(0, v)}"/>` : ''}
        ${tick !== undefined && tick !== null ? `<line x1="${t1[0]}" y1="${t1[1]}" x2="${t2[0]}" y2="${t2[1]}" class="g-tick"/>` : ''}</svg><div class="g-in">${inner}</div></div>`; }
    const R = 40, L = Math.PI * R, P = 'M10,50 A40,40 0 0 1 90,50';
    const seg = (a, b) => `--da:${(L * (cl(b) - cl(a))).toFixed(1)} ${L.toFixed(1)};--d0:0 ${L.toFixed(1)};stroke-dashoffset:${(-L * cl(a)).toFixed(1)}`;
    const [mx, my] = at(f ?? 0, R), [t1x, t1y] = at(tick ?? 0, 32), [t2x, t2y] = at(tick ?? 0, 48);
    return `<div class="gauge" style="width:${w}px"><svg viewBox="0 0 100 56" aria-hidden="true"><path d="${P}" class="g-track"/>
      ${band ? `<path d="${P}" class="g-band" style="${seg(band[0], band[1])}"/>` : ''}${f !== null && f !== undefined && fill && f > 0.005 ? `<path d="${P}" class="g-fill" style="stroke:${color};${seg(0, f)}"/>` : ''}
      ${tick !== undefined && tick !== null ? `<line x1="${t1x}" y1="${t1y}" x2="${t2x}" y2="${t2y}" class="g-tick"/>` : ''}
      ${f !== null && f !== undefined && !fill ? `<circle cx="${mx}" cy="${my}" r="5" class="g-dot" style="fill:${color}"/>` : ''}</svg><div class="g-in">${inner}</div></div>`;
  }
  // Share of a whole on the same half-circle as _gauge: two rounded segments with a small gap.
  _split2(fa, ca, cb, inner, w = 150) {
    const L = Math.PI * 40, P = 'M10,50 A40,40 0 0 1 90,50', g = 0.035, a = Math.max(0, Math.min(1, fa || 0));
    const arc = (c, x, y) => (y - x > 0.01 ? `<path d="${P}" class="g-fill" style="stroke:${c};--da:${(L * (y - x)).toFixed(1)} ${L.toFixed(1)};--d0:0 ${L.toFixed(1)};stroke-dashoffset:${(-L * x).toFixed(1)}"/>` : '');
    return `<div class="gauge" style="width:${w}px"><svg viewBox="0 0 100 56" aria-hidden="true">${arc(ca, 0, a > 0.99 ? 1 : a - g)}${arc(cb, a < 0.01 ? 0 : a + g, 1)}</svg><div class="g-in">${inner}</div></div>`;
  }
  _check(icon, title, sub, ok, act) {
    return `<${act ? 'button' : 'div'} class="check" ${act ? this._a(act) : ''}><div class="ico"><ha-icon icon="${icon}"></ha-icon></div><div class="grow"><div class="h3 ellip">${esc(title)}</div><div class="muted tiny ellip">${esc(sub)}</div></div>${ok === false ? '<div class="tick bad" aria-label="Problem">✕</div>' : ok === true ? '<div class="tick good" aria-label="OK">✓</div>' : ''}</${act ? 'button' : 'div'}>`;
  }
  _stat(icon, val, label) {
    return `<div class="stat"><div class="ico"><ha-icon icon="${icon}"></ha-icon></div><div class="min0"><div class="mono">${esc(val)}</div><div class="muted tiny">${esc(label)}</div></div></div>`;
  }
  _seg(opts, sel, onPick) {
    return `<div class="seg">${opts.map(([k, l]) => `<button class="${k === sel ? 'sel' : ''}" aria-pressed="${k === sel}" ${onPick ? this._a(() => onPick(k)) : ''}>${esc(l)}</button>`).join('')}</div>`;
  }
  // "Go somewhere for more" buttons are icon-only, one icon per kind of destination, the same on every card:
  // history = a chart of past readings, log = a list of what happened, settings = where it is configured, open = another dashboard.
  _go(type, act, label) { const [icon, word] = GO[type]; return `<button class="chip ibtn" aria-label="${esc(label || word)}" title="${esc(word)}" ${this._a(act)}><ha-icon icon="${icon}"></ha-icon></button>`; }
  // Home headline on a normal day: a greeting by time of day (no name: the people tiles sit right under it). Anything that needs attention replaces it.
  _greet() { const h = new Date().getHours(); return `Good ${h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'afternoon' : 'evening'}`; }
  _head(icon, title, right = '', { count, all, info } = {}) {
    return `<div class="head"><ha-icon class="hico" icon="${icon}" style="color:${this._hc || ACCENT}"></ha-icon><div class="h2 grow" role="heading" aria-level="2">${esc(title)}${count !== undefined && count !== null ? `<span class="hcnt">${count}</span>` : ''}${info ? `<span class="info" tabindex="0" role="img" aria-label="${esc(info)}" title="${esc(info)}">i</span>` : ''}</div>${right}${all ? this._go(...all) : ''}</div>`;
  }
  // Activity of these entities since a time, in HA's own logbook (open to every user).
  _logbook(ids, hours) { this._nav(`/logbook?entity_id=${ids.join(',')}&start_date=${new Date(Date.now() - hours * 36e5).toISOString()}`); }
  _camera(id, label) {
    const cfg = { type: 'picture-entity', entity: id, camera_image: id, camera_view: 'live', show_name: false, show_state: false, fit_mode: 'cover' };
    const key = id;
    if (!this._cards.has(key)) {
      this._cards.set(key, null);
      window.loadCardHelpers().then((h) => { const el = h.createCardElement(cfg); el.hass = this._hass; this._cards.set(key, el); this._render(); });
    }
    const s = this._hass.states[id];
    return `<div class="camwrap"><div data-k="${key}" class="camslot"></div>
      <div class="cam-tag"><span class="dot ${s?.state === 'streaming' || s?.state === 'recording' ? 'live' : ''}"></span>${esc(label)}</div>
      <button class="cam-open" aria-label="Open ${esc(label)} camera" ${this._a(() => this._more(id))}><ha-icon icon="mdi:arrow-expand"></ha-icon></button></div>`;
  }
  // Streams start only on a tap (on a cloud camera each start can be an API call); the cross stops one.
  _camTile(id, n) {
    const s0 = this._st(id);
    return this._play?.has(id) ? `<div class="camcell">${this._camera(id, n)}<button class="cam-stop" aria-label="Stop ${esc(n)}" ${this._a(() => { this._play.delete(id); this._render(); })}><ha-icon icon="mdi:close"></ha-icon></button></div>`
      : `<button class="camoff" aria-label="Watch ${esc(n)}" ${this._a(() => { (this._play || (this._play = new Set())).add(id); this._render(); })}><ha-icon icon="mdi:play-circle-outline"></ha-icon><span>${esc(n)}</span>${s0 && !gone(s0.state) ? '' : '<span class="muted tiny">Offline</span>'}</button>`;
  }
  _navBar() {
    const al = this._st(ALARM)?.state, urgent = ['triggered', 'pending'].includes(al) || (!!al?.startsWith('armed') && this._on(DOOR));
    const btn = ([l, i, p]) => `<button ${this._a(() => { PUSHED = false; this._nav(link(p), true); })} class="${p === this._page ? 'active' : ''} ${p === 'security' && urgent ? 'urgent' : ''}" ${p === this._page ? 'aria-current="page"' : ''}><ha-icon icon="${i}"></ha-icon><span>${l}</span></button>`;
    // Rooms swaps the bar itself to the four rooms (no pop-up); the chevron, Escape or a tap elsewhere swaps it back.
    const inRoom = !!ROOMS[this._page];
    if (this._roomsOpen) return `<nav class="nav rooms-on ${AREAS.length > 5 ? 'many' : ''}" aria-label="Rooms"><button class="nav-x" aria-label="Back to the menu" ${this._a(() => { this._roomsOpen = false; this._render(); })}><ha-icon icon="mdi:chevron-left"></ha-icon><span>Menu</span></button>${AREAS.map((a, k) => `<button class="${a.view === this._page ? 'active' : ''}" style="--i:${k}" ${a.view === this._page ? 'aria-current="page"' : ''} ${this._a(() => { this._roomsOpen = false; this._room(a.view); })}><ha-icon icon="${a.icon}" style="color:${a.color}"></ha-icon><span class="nr-full">${esc(a.name)}</span><span class="nr-short">${esc(a.name.split(' ')[0])}</span></button>`).join('')}</nav>`;
    const rooms = `<div class="nav-rooms"><button class="${inRoom ? 'active' : ''}" aria-expanded="false" ${this._a(() => { this._roomsOpen = true; this._render(); requestAnimationFrame(() => this.shadowRoot.querySelector('.nav.rooms-on button.active, .nav.rooms-on button:nth-child(2)')?.focus({ preventScroll: true })); })}><ha-icon icon="mdi:floor-plan"></ha-icon><span class="nr-full">${inRoom ? esc(AREAS.find((a) => a.view === this._page)?.name || 'Rooms') : 'Rooms'}</span><span class="nr-short">Rooms</span></button></div>`;
    const NAV = [['Home', 'mdi:home-outline', 'home'], ['Climate', 'mdi:thermometer', 'climate'], EN !== false && ['Energy', 'mdi:lightning-bolt-outline', 'energy'],
      (ALARM || DOOR) && ['Security', 'mdi:shield-outline', 'security'], ['System', 'mdi:cog-outline', 'system']].filter(Boolean);
    return `<nav class="nav">${btn(NAV[0])}${AREAS.length ? rooms : ''}${NAV.slice(1).map(btn).join('')}</nav>`;
  }

  // ---------- reusable controls ----------
  _lightRow(id, name) {
    const s = this._st(id); if (!s) return '';
    const on = s.state === 'on', off = s.state === 'unavailable', bri = on && s.attributes.brightness ? Math.round(s.attributes.brightness / 2.55) : null;
    const dimmable = (s.attributes.supported_color_modes || []).some((m) => m !== 'onoff');
    return `<div class="row lrow ${on ? 'on' : ''}">
      <button class="grow min0 who" aria-label="${esc(name)} details" ${this._a(() => this._more(id))}><span class="ico round tog"><ha-icon icon="${on ? 'mdi:lightbulb-on' : 'mdi:lightbulb-outline'}"></ha-icon></span><span class="min0"><div class="h3 ellip">${esc(name)}</div><div class="muted tiny">${on ? (bri !== null ? `On · ${bri}%` : 'On') : off ? 'Unavailable' : 'Off'}</div></span></button>
      ${dimmable && on ? `<input type="range" min="1" max="100" value="${bri ?? 0}" class="mini" aria-label="${esc(name)} brightness" ${this._c((v) => { this._pend([id], { state: 'on', attrs: { brightness: Math.round(v * 2.55) } }); this._send([id], 'light.turn_on', { entity_id: id, brightness_pct: +v }); })}>` : ''}
      ${off ? '' : `<button class="sw ${on ? 'on' : ''} ${s.pending ? 'pend' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(name)}" ${this._a(() => this._do(id, !on, 'light'))}></button>`}</div>`;
  }
  // Home hero tile for what is playing: art, track, room, transport. Tap the track for volume and the rest; with
  // more than one player, the counter steps through them.
  // A soundbar on its TV input only says "TV", and says it for 10 min after the TV goes off (Sonos). It counts only
  // while a screen in its room is on with an app this card cannot name.
  _tvEcho(id) {
    if (this._st(id)?.attributes.source !== 'TV') return false;
    const room = Object.values(ROOMS).find((r) => r.media.some(([x]) => x === id))?.media || [];
    const tv = room.filter(([x]) => TVISH(x, this._hass.states[x])).map(([x]) => this._st(x)).filter((x) => x && !['off', 'standby', 'unavailable', 'unknown'].includes(x.state));
    return room.length > 1 && (!tv.length || tv.some((x) => x.state === 'playing' || this._tvApp(x.entity_id) || TVHOME.test(this._appId(x.entity_id))));
  }
  // The open app. Some Chromecasts name their own remote service instead; then the ADB title sensor knows the real one.
  _appId(id) { const a = this._st(id)?.attributes.app_id || ''; return a === 'com.google.android.tv.remote.service' ? this._st(id.replace(/^media_player\.(.+?)(_remote)?$/, 'sensor.$1_playing'))?.attributes.app_id || a : a; }
  _tvApp(id) { const s = this._st(id); return s && !gone(s.state) && s.state !== 'off' ? TVAPP[this._appId(id)] || '' : ''; }
  // Title and play state read off the streamer over ADB (sensor.<tv>_playing, optional, see references/tv-titles.md). Null when there is
  // no such sensor or it speaks for another app. Its text is "title, subtitle, null": Nuvio's subtitle starts S1:E1, YouTube's is "channel • views • date".
  _tvNow(id) {
    const s = this._st(id.replace(/^media_player\.(.+?)(_remote)?$/, 'sensor.$1_playing')), app = this._appId(id);
    if (!s || gone(s.state) || !app || s.attributes.app_id !== app) return null;
    const d = (s.attributes.description || '').replace(/(, null)+$/, ''), m = d.match(/^(.*?), (S\d+:?\s?E\d+.*)$/) || d.match(/^(.*), ([^,•]*) •.*$/) || (app === 'com.nuvio.tv' && d.match(/^(.+), (\d{4})$/)) || null;
    const now = { play: ['playing', 'buffering'].includes(s.state), paused: s.state === 'paused', title: m ? m[1] : d === 'null' ? '' : d, sub: m ? m[2] : '' }, pos = num(s.attributes.position);
    now.ep = /^S\d+:?\s?E\d+/.test(now.sub); now.year = /^\d{4}$/.test(now.sub) ? now.sub : '';
    if (app === 'com.nuvio.tv' && now.title && (now.play || now.paused)) { loadArt(now, () => this._render()); Object.assign(now, { pic: ART.get(artKey(now))?.pic, len: ART.get(artKey(now))?.len }); }
    else if (s.attributes.length) Object.assign(now, { pic: s.attributes.pic, len: s.attributes.length, exact: true }); // SmartTube: looked up by Home Assistant (scripts/youtube_art.py)
    if (!now.len || pos === null || pos > now.len * 1.1) now.len = 0; // an extra-long episode: no bar rather than a wrong one
    return { ...now, at: into(pos, now.len, now.exact), pct: now.len ? Math.min(100, Math.round(pos / now.len * 100)) : null };
  }
  // An open app counts as on while the room's soundbar hears the TV (it goes quiet 10 min after a pause); without one, while it is open.
  _tvOn(id) {
    if (!this._tvApp(id)) return false;
    const now = this._tvNow(id); if (now) return now.play;
    const bar = (Object.values(ROOMS).find((r) => r.media.some(([x]) => x === id))?.media || []).map(([x]) => this._st(x)).filter((x) => x?.attributes.source_list?.includes('TV'));
    return !bar.length || bar.some((x) => x.state === 'playing');
  }
  // Previous, play/pause and next, only where the player takes them (a PlayStation takes none).
  // Position in a podcast or other long item: a player that can seek (feature bit 2) but has no previous or next (16, 32), and reports position and length.
  _seekable(id) {
    const s = this._st(id), a = s?.attributes || {}, f = a.supported_features || 0, dur = num(a.media_duration), at = num(a.media_position);
    if (!(f & 2) || (f & 48) || !dur || at === null || !['playing', 'paused', 'buffering'].includes(s.state)) return null;
    const run = s.state === 'playing' && a.media_position_updated_at ? Math.max(0, (Date.now() - ms(a.media_position_updated_at)) / 1000) : 0, pos = Math.min(dur, at + run);
    return { pos, dur, pct: Math.round((pos / dur) * 100) };
  }
  _skip(id, by) {
    const k = this._seekable(id); if (!k) return;
    const to = Math.max(0, Math.min(k.dur - 1, k.pos + by));
    // Shown at once, so quick taps add up instead of starting from the old position.
    this._pend([id], { attrs: { media_position: to, media_position_updated_at: new Date().toISOString() } }, { quiet: true });
    this._call('media_player.media_seek', { entity_id: id, seek_position: to }).catch((e) => { this._opt.delete(id); this._toast(`Couldn't skip: ${e.message || e}`); this._render(); });
  }
  _transport(id, name) {
    const s = this._st(id), f = s?.attributes.supported_features || 0, on = s?.state === 'playing', any = s?.state === 'on'; // a streamer only says 'on', so its button is play-pause
    const jump = (by, i, l) => (this._seekable(id) ? `<button aria-label="${l} ${esc(name)}" title="${l}" ${this._a(() => this._skip(id, by))}><ha-icon icon="${i}"></ha-icon></button>` : '');
    return jump(-15, 'mdi:rewind-15', 'Back 15 seconds') + TRANSPORT.filter(([, , , bits]) => (f & bits) === bits).map(([i, svc, l]) => `<button aria-label="${l || (any ? 'Play or pause' : on ? 'Pause' : 'Play')} ${esc(name)}" ${this._a(() => this._call('media_player.' + svc, { entity_id: id }))}><ha-icon icon="${i || (any ? 'mdi:play-pause' : on ? 'mdi:pause' : 'mdi:play')}"></ha-icon></button>`).join('') + jump(30, 'mdi:fast-forward-30', 'Forward 30 seconds');
  }
  _npTile(media) {
    if (!media.length) return '';
    const i = (this._npi || 0) % media.length, [n, id] = media[i], s = this._st(id), a = s.attributes, playing = s.state === 'playing', tv = this._tvNow(id), pct = tv?.pct ?? this._seekable(id)?.pct, pic = a.entity_picture_local || a.entity_picture || tv?.pic;
    const ctl = this._transport(id, n) + (media.length > 1 ? `<button class="np-more" aria-label="Show the next player" ${this._a(() => { this._npi = i + 1; this._render(); })}>${i + 1}/${media.length}</button>` : '');
    return `<div class="hh-np"><button class="np-info" aria-label="${esc(n)} details" ${tv?.title ? 'aria-haspopup="dialog"' : ''} ${this._a(() => { if (tv?.title) { this._tvId = id; this._openSheet('tv'); } else this._more(id); })}><span class="np-art ${tv?.exact ? 'wide' : ''}">${pic ? `<img src="${esc(pic)}" alt="" referrerpolicy="no-referrer">` : `<ha-icon icon="${this._tvApp(id) ? 'mdi:television-play' : 'mdi:music'}"></ha-icon>`}</span>
      <span class="np-txt"><b class="np-t ellip mq"><span>${esc(a.media_title || tv?.title || this._tvApp(id) || this._fmt(s))}</span></b><span class="muted small ellip mq"><span>${esc((tv?.title ? [tv.at, tv.sub, this._tvApp(id), media.length > 1 && n] : [a.media_artist, n]).filter(Boolean).join(' · '))}</span></span>${pct != null ? `<span class="np-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>` : ''}</span></button>
      ${ctl ? `<div class="np-ctl mini-btns">${ctl}</div>` : ''}</div>`;
  }
  _mediaRow(id, name, ctl) {
    const s = this._st(id); if (!s) return '';
    const a = s.attributes, playing = s.state === 'playing', active = playing || ['paused', 'buffering'].includes(s.state);
    // Volume bar on every player that can set volume (feature bit 4); greyed out while it is off.
    const canVol = (a.supported_features & 4) && s.state !== 'unavailable', vol = Math.round((a.volume_level ?? 0) * 100), idle = a.volume_level === undefined;
    const tv = this._tvNow(id), sub = [tv?.play ? 'Playing' : tv?.paused ? 'Paused' : this._fmt(s), this._tvApp(id), a.media_title || tv?.title, a.media_artist || tv?.sub, tv?.at].filter(Boolean).join(' · ');
    const power = !(a.supported_features & 4) && (a.supported_features & 384) === 384 && s.state !== 'unavailable', isOn = !['off', 'standby', 'unavailable'].includes(s.state);
    return `<div class="media ${playing ? 'on' : ''}">
      <div class="row-top"><button class="grow min0 who" ${this._a(() => this._more(id))}><span class="ico round"><ha-icon icon="${playing ? 'mdi:music' : power ? 'mdi:television' : /playstation/.test(id) ? 'mdi:sony-playstation' : 'mdi:speaker'}"></ha-icon></span><span class="min0"><div class="h3 ellip mq"><span>${esc(name)}</span></div><div class="muted tiny ellip mq"><span>${esc(sub)}</span></div></span></button>
      ${active && this._transport(id, name) ? `<div class="mini-btns">${this._transport(id, name)}</div>` : ''}
      ${power ? `<button class="sw ${isOn ? 'on' : ''}" role="switch" aria-checked="${isOn}" aria-label="${esc(name)} power" ${this._a(() => this._call(`media_player.turn_${isOn ? 'off' : 'on'}`, { entity_id: id }))}></button>` : ''}</div>
      ${canVol && isOn ? `<div class="slider ${idle ? 'idle' : ''}"><ha-icon icon="mdi:volume-medium"></ha-icon><input type="range" min="0" max="100" value="${vol}" aria-label="${esc(name)} volume" ${idle ? 'disabled' : ''} ${this._c((v) => { this._pend([id], { attrs: { volume_level: v / 100 } }, { quiet: true }); this._send([id], 'media_player.volume_set', { entity_id: id, volume_level: v / 100 }); })}><span class="mono small">${idle ? '–' : vol}</span></div>` : ''}
    </div>`;
  }
  _fanRow(id, name) {
    const s = this._st(id); if (!s) return '';
    const on = s.state === 'on', off = s.state === 'unavailable', pct = Math.round(s.attributes.percentage || 0);
    return `<div class="media ${on ? 'on' : ''}"><div class="row-top">
      <button class="grow min0 who" aria-label="${esc(name)} details" ${this._a(() => this._more(id))}><span class="ico round tog"><ha-icon icon="mdi:fan${on ? '' : '-off'}"></ha-icon></span><span class="min0"><div class="h3">${esc(name)}</div><div class="muted tiny">${on ? `${pct}%` : off ? 'Unavailable' : 'Off'}</div></span></button>${off ? '' : `<button class="sw ${on ? 'on' : ''} ${s.pending ? 'pend' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(name)}" ${this._a(() => this._do(id, !on, 'fan'))}></button>`}</div>
      ${on ? `<div class="slider"><input type="range" min="0" max="100" step="${s.attributes.percentage_step || 1}" value="${on ? pct : 0}" aria-label="${esc(name)} speed" ${this._c((v) => { this._pend([id], { state: +v > 0 ? 'on' : 'off', attrs: { percentage: +v } }); this._send([id], 'fan.set_percentage', { entity_id: id, percentage: +v }); })}><span class="mono small">${pct}%</span></div>` : ''}</div>`;
  }
  // The room header only reports where the curtains or blinds are; a problem (out of step, offline) replaces
  // the position in the alert colour. Tap: all of them in History.
  _coversPill(ids) {
    const ss = ids.map((id) => this._st(id)).filter(Boolean); if (!ss.length) return '';
    const ps = ss.map((x) => x.attributes.current_position).filter((p) => p !== undefined), pos = ps.length ? Math.round(ps.reduce((x, y) => x + y, 0) / ps.length) : null;
    const moving = ss.some((x) => x.state === 'opening' || x.state === 'closing');
    const bat = Math.min(...ids.map((id) => num(this._st(id.replace('cover.', 'sensor.') + '_battery')?.state) ?? 100));
    const off = ss.some((x) => gone(x.state)), skew = ps.length > 1 && Math.max(...ps) - Math.min(...ps) > 10;
    const word = off ? 'Offline' : skew ? 'Out of step' : moving ? 'Moving' : pos === null ? this._fmt(ss[0]) : pos <= 5 ? 'Closed' : pos >= 95 ? 'Open' : `${pos}%`;
    const detail = `Curtains ${ss.map((x) => `${this._name(x.entity_id).replace(/ curtain$/i, '')} ${x.attributes.current_position ?? '?'}%`).join(', ')}${bat < 100 ? `, battery ${Math.round(bat)}%` : ''}`;
    return `<button class="rt-v" aria-label="${esc(detail)}" title="${esc(detail)} · tap for history" ${this._a(() => this._hist(ids))}><ha-icon icon="mdi:curtains${pos !== null && pos <= 5 ? '-closed' : ''}"></ha-icon><span class="mono" style="color:${off || skew ? 'color-mix(in oklab,var(--bad),var(--text) var(--tm))' : 'inherit'}">${esc(word)}</span></button>`;
  }

  _coverRow(id, name) {
    const s = this._st(id); if (!s) return '';
    const pos = s.attributes.current_position, canPos = (s.attributes.supported_features & 4) && pos !== undefined;
    const b = (icon, svc, l) => `<button aria-label="${l} ${esc(name)}" ${this._a(() => this._call('cover.' + svc, { entity_id: id }))}><ha-icon icon="${icon}"></ha-icon></button>`;
    return `<div class="media ${s.state === 'open' ? 'on' : ''}"><div class="row-top"><button class="grow min0 who" ${this._a(() => this._more(id))}><span class="ico round"><ha-icon icon="mdi:curtains${s.state === 'closed' ? '-closed' : ''}"></ha-icon></span><span class="min0"><div class="h3 ellip">${esc(name)}</div><div class="muted tiny">${gone(s.state) ? 'Offline' : pos !== undefined ? `${pos}% open` : esc(this._fmt(s))}</div></span></button>
      <div class="mini-btns">${b('mdi:arrow-up', 'open_cover', 'Open')}${b('mdi:stop', 'stop_cover', 'Stop')}${b('mdi:arrow-down', 'close_cover', 'Close')}</div></div>
      ${canPos ? `<div class="slider"><input type="range" min="0" max="100" value="${pos}" aria-label="${esc(name)} position" ${this._c((v) => { this._pend([id], { attrs: { current_position: +v } }, { quiet: true }); this._send([id], 'cover.set_cover_position', { entity_id: id, position: +v }); })}><span class="mono small">${pos}%</span></div>` : ''}</div>`;
  }

  // ---------- pages ----------
  _pageHome() {
    const st = (id) => this._st(id);
    const home = PEOPLE.filter((p) => this._isHome(p)).map(([n]) => n);
    const byArea = Object.fromEntries(AREAS.map((a) => [a.id, this._areaLights(a.id)])), lights = Object.values(byArea).flat();
    const onIds = lights.filter((id) => st(id).state === 'on'), lightsOn = onIds.length;
    // Needs attention: [icon, text, tone, action]. Each action goes where the problem can be dealt with.
    const alerts = [];
    for (const a of AREAS) {
      if (this._stale([a.temp, a.hum, a.co2])) continue;
      for (const [k, icon, u] of [['co2', 'mdi:molecule-co2', ' ppm'], ['temp', 'mdi:thermometer', '°'], ['hum', 'mdi:water-percent', '%']]) {
        const v = a[k] ? num(st(a[k])?.state) : null, l = LEVELS[k](v);
        if (l && (l.tone === 'bad' || (k === 'co2' && l.tone === 'mid'))) alerts.push([icon, `${a.name} ${k === 'temp' ? v.toFixed(1) : Math.round(v)}${u} · ${l.word.toLowerCase()}`, l.tone, () => this._more(a[k])]);
      }
    }
    const hl = this._health(), devN = hl.bat.length + hl.off.length;
    if (devN) alerts.push([hl.bat.length ? 'mdi:battery-low' : 'mdi:lan-disconnect', devN === 1 ? `${(hl.bat[0] || hl.off[0]).n} ${hl.bat.length ? 'battery low' : 'offline'}` : `${devN} devices need attention`, 'bad', () => this._nav(link('system'), true)]);
    const TN = ['bad', 'mid', '']; alerts.sort((x, y) => TN.indexOf(x[2]) - TN.indexOf(y[2]));
    const shown = this._allAl ? alerts : alerts.slice(0, 3), moreAl = alerts.length - 3;
    const w = WEATHER ? st(this._wxId()) : null, cur = num(w?.attributes.temperature), as = ALARM ? st(ALARM) : null, alarm = as?.state || 'unknown';
    // Now playing: every player in the house, whole-home groups first, and the app open on a TV. A paused player leaves at once.
    const seen = new Set(), media = [...MEDIA_HOME, ...Object.values(ROOMS).flatMap((r) => r.media.map(([id, n]) => [n, id]))].filter(([, id]) => {
      const m = st(id); if (seen.has(id) || !m || this._tvEcho(id) || !(m.state === 'playing' || this._tvOn(id))) return false;
      const track = m.attributes.media_title ? `${m.attributes.media_title}|${m.attributes.media_artist || ''}` : null; if (track && seen.has(track)) return false;
      seen.add(id); if (track) seen.add(track); return true; })
      .sort(([, x], [, y]) => { const real = (id) => { const m = st(id).attributes; return this._tvApp(id) || (m.media_title && m.media_title !== m.source) ? 0 : 1; }; return real(x) - real(y); }).slice(0, 4);
    const ds = DOOR ? st(DOOR) : null, door = ds?.state === 'on', doorOff = !!DOOR && gone(ds?.state), armed = alarm.startsWith('armed');
    const chime = BELL ? st(BELL) : null, rang = !!chime && !gone(chime.state) && Date.now() - ms(chime.state) < 6e5;
    const alarmHot = ['triggered', 'pending'].includes(alarm);
    const doorIssue = door && armed ? 'Door open while armed' : door ? 'Front door open' : doorOff ? 'Door sensor offline' : '';
    const alarmIssue = !ALARM ? '' : alarm === 'triggered' ? 'Alarm triggered' : alarm === 'pending' ? 'Alarm about to sound' : PEOPLE.length && !home.length && alarm === 'disarmed' ? 'Nobody home, alarm off' : gone(alarm) ? 'Alarm offline' : '';
    const issue = alarmHot ? [alarmIssue, 'alarm'] : doorIssue ? [doorIssue, 'door'] : alarmIssue ? [alarmIssue, 'alarm'] : null;
    // Headline: safety and live events only (alarm, door, doorbell). Chores and readings stay chips, so the title never cries wolf.
    const head = issue ? { t: issue[0], tone: 'bad', act: () => this._openSheet(issue[1]) } : rang ? { t: `Doorbell rang ${rel(chime.state)}`, tone: 'mid', act: () => (DOOR_CAM ? this._openCam(DOOR_CAM) : this._openSheet('door')) }
      : null;
    const r0 = (v) => (v === undefined || v === null ? '–' : Math.round(v)), day = this._data.daily?.[0];
    const mode = MODE_WORD[alarm] || (armed ? `Armed ${alarm.replace('armed_', '')}` : 'Alarm offline');
    const since = (t) => { const d0 = new Date().setHours(0, 0, 0, 0); return !Number.isFinite(t) ? '' : t >= d0 ? `Since ${hhmm(t)}` : t >= d0 - 864e5 ? `Since yesterday ${hhmm(t)}` : `Since ${dayLabel(t)}`; };
    const nsec = (ALARM ? 1 : 0) + (DOOR ? 1 : 0), hcols = ['minmax(0,1fr)', media.length && 'minmax(190px,240px)', nsec && 'minmax(190px,240px)', WEATHER && 'minmax(140px,170px)'].filter(Boolean).join(' ');
    return `<section class="panel hhero ${media.length ? 'has-np' : ''} ${nsec ? (nsec === 1 ? 'one-sec' : '') : 'no-sec'} ${WEATHER ? '' : 'no-wx'}" style="--hcols:${hcols}">
        <div class="hh-l"><div class="hh-hd">${head ? head.act ? `<button class="h2 hl ${head.tone}" ${this._a(head.act)}>${esc(head.t)}</button>` : `<div class="h2 hl">${esc(head.t)}</div>` : `<div class="h2 hl" role="heading" aria-level="1">${esc(this._greet())}</div>`}${(() => { const l = THEME === 'light'; return `<button class="thm" aria-label="Switch to ${l ? 'dark' : 'light'} mode" title="${l ? 'Dark' : 'Light'} mode" ${this._a(() => this._setTheme(l ? 'dark' : 'light'))}><ha-icon icon="${l ? 'mdi:weather-night' : 'mdi:white-balance-sunny'}"></ha-icon></button>`; })()}</div><div class="who">${PEOPLE.map(([n, id, pid]) => { const inH = this._isHome([n, id, pid]), z = st(pid)?.state, zn = !inH && z && !['not_home', 'home', 'unknown', 'unavailable'].includes(z) ? z.replace(/^.* - /, '') : '';
            const ic = inH ? 'mdi:home' : /work|office|school/i.test(zn) ? 'mdi:briefcase' : 'mdi:map-marker-outline', where = inH ? 'Home' : zn || 'Away';
            return `<button class="pw ${inH ? 'home' : /work|office|school/i.test(zn) ? 'work' : 'away'}" title="${esc(n)}: ${esc(where)}" aria-label="${esc(n)}: ${esc(where)}, show on the map" ${this._a(() => this._more(pid))}><span class="pp">${esc(n[0])}</span><span class="pw-t"><span class="pw-n">${esc(n)}</span><span class="pw-s"><ha-icon icon="${ic}"></ha-icon><span class="pw-w">${esc(where)}</span></span></span></button>`; }).join('')}</div>
          <div class="hh-top">${(() => { const on = [];
            if (lightsOn) on.push(['mdi:lightbulb-group', `${lightsOn} ${lightsOn === 1 ? 'light' : 'lights'} on`, () => { this._lsheet = !this._lsheet; this._render(); }, 'lt']);
            const fans = Object.entries(ROOMS).flatMap(([v, r]) => r.fans.filter(([id]) => st(id)?.state === 'on').map(([id]) => [v, id]));
            if (fans.length) on.push(['mdi:fan', fans.length === 1 ? `${this._name(fans[0][1])} on` : `${fans.length} fans on`, () => this._room(fans[0][0], 'fans')]);
            return on.length || alerts.length ? `<div class="now onnow">${on.map(([i, t, act, k]) => `<button class="nchip ${k || ''}" ${k ? `aria-expanded="${!!this._lsheet}"` : ''} ${this._a(act)}><ha-icon icon="${i}"></ha-icon>${esc(t)}${k ? '<ha-icon class="chev" icon="mdi:chevron-down"></ha-icon>' : ''}</button>`).join('')}${shown.map(([i, t, tn, act, tip]) => `<button class="nchip al ${tn}" ${tip ? `title="${esc(tip)}"` : ''} ${this._a(act)}><ha-icon icon="${i}"></ha-icon>${esc(t)}</button>`).join('')}${moreAl > 0 ? `<button class="nchip" aria-expanded="${!!this._allAl}" ${this._a(() => { this._allAl = !this._allAl; this._render(); })}>${this._allAl ? 'Show less' : `+${moreAl} more`}</button>` : ''}</div>` : ''; })()}</div></div>

        ${this._npTile(media)}
        ${ALARM ? `<button class="hh-i ${alarmIssue ? 'bad' : ''} ${alarmHot ? 'urgent' : ''}" aria-haspopup="dialog" ${this._a(() => this._openSheet('alarm'))}><ha-icon icon="${alarmHot ? 'mdi:shield-alert-outline' : armed ? 'mdi:shield-lock-outline' : 'mdi:shield-outline'}"></ha-icon><div><b>${esc(mode)}</b><span class="muted small">${as && !gone(alarm) ? since(this._since(as)) : ''}</span></div></button>` : ''}
        ${DOOR ? `<button class="hh-i ${doorIssue ? 'bad' : ''} ${door && armed ? 'urgent' : ''}" aria-haspopup="dialog" ${this._a(() => this._openSheet('door'))}><ha-icon icon="${door ? 'mdi:door-open' : 'mdi:door-closed'}"></ha-icon><div><b>${doorOff ? 'Door offline' : door ? 'Door open' : 'Door closed'}</b><span class="muted small">${rang ? `Doorbell ${rel(chime.state)}` : ds && !doorOff ? since(this._since(ds)) : ''}</span></div></button>` : ''}
        ${WEATHER ? `<button class="hh-i wx tall" ${this._a(() => this._more(this._wxId()))} aria-label="Weather details">${this._wx(w?.state, 60)}<div><span class="wx-l"><b class="wx-t">${r0(cur)}°</b><b>${w ? esc(this._fmt(w)) : ''}</b></span>${day ? `${this._rain() ? `<span class="muted small">${esc(this._rain())}</span>` : ''}<span class="muted small">High ${r0(day.temperature)}° · low ${r0(day.templow)}°</span>` : `<span class="muted small">Wind ${r0(w?.attributes.wind_speed)} ${esc(w?.attributes.wind_speed_unit || '')}</span>`}</div></button>` : ''}
      </section>
      ${this._lightSheet(byArea, onIds)}
      ${CAMERAS.length ? `<section class="panel cams" aria-label="Cameras" style="--cn:${CAMERAS.length === 5 || CAMERAS.length === 6 ? 3 : Math.min(4, CAMERAS.length)}">${CAMERAS.map(([id, n]) => { const off = gone(st(id)?.state);
        return `<button class="cbtn ${off ? 'off' : ''}" aria-haspopup="dialog" aria-label="Watch the ${esc(n.toLowerCase())} camera${off ? ' (offline)' : ''}" ${this._a(() => this._openCam(id))}><ha-icon icon="${id === DOOR_CAM ? 'mdi:doorbell-video' : off ? 'mdi:cctv-off' : 'mdi:cctv'}"></ha-icon><span>${esc(n)}</span></button>`; }).join('')}</section>` : ''}
      <div class="rooms home" style="--rn:${rn(AREAS.length)}">${AREAS.map((a) => {
        const all = byArea[a.id], al = all.filter((id) => st(id).state !== 'unavailable'), on = al.filter((id) => st(id).state === 'on'), lit = on.length > 0, pend = al.some((id) => st(id).pending);
        const tv = num(st(a.temp)?.state), hu = num(st(a.hum)?.state), chipsR = this._roomActive(a), old = this._stale([a.temp, a.hum, a.co2]);
        // The card opens the room. Its switch turns every lamp in the room on, or the lit ones off.
        const sw = al.length ? `<button class="rsw ${lit ? 'on' : ''} ${pend ? 'pend' : ''}" role="switch" aria-checked="${lit}" aria-label="${esc(a.name)} ${al.length > 1 ? 'lights' : 'light'}" ${this._a(() => this._do(lit ? on : al, !lit, 'light'))}><ha-icon icon="mdi:lightbulb${lit ? '-on' : '-outline'}"></ha-icon><span class="rsw-l">${al.length > 1 ? 'Lights' : 'Light'}</span><span class="rsw-n">${lit ? (al.length > 1 ? `${on.length} of ${al.length}<i class="xs"> on</i>` : 'on') : 'off'}</span><span class="sw ${lit ? 'on' : ''}"></span></button>` : all.length ? `<div class="rsw"><ha-icon icon="mdi:lightbulb-off-outline"></ha-icon><span class="rsw-n">${all.length > 1 ? 'Lights' : 'Light'} offline</span></div>` : '';
        return `<div class="panel room" style="--c:${a.color}"><button class="rlink" aria-label="Open ${esc(a.name)}" ${this._a(() => this._room(a.view))}></button>
          ${this._rname(a)}
          <div class="rm-vals">${[...(a.temp ? [['mdi:thermometer', 'Temperature', tv !== null ? tv.toFixed(1) : '–', '°', LEVELS.temp(tv)]] : []), ...(a.hum ? [['mdi:water-percent', 'Humidity', hu !== null ? Math.round(hu) : '–', '%', LEVELS.hum(hu)]] : []), ...(a.co2 && rtone(LEVELS.co2(num(st(a.co2)?.state))) ? [(() => { const c = num(st(a.co2)?.state); return ['mdi:molecule-co2', 'CO₂', Math.round(c), 'ppm', LEVELS.co2(c)]; })()] : []), ...(() => { const pos = (ROOMS[a.view]?.covers || []).map(([id]) => st(id)?.attributes.current_position).filter((p) => p !== undefined); if (!pos.length) return []; const p = Math.round(pos.reduce((x, y) => x + y, 0) / pos.length); return [[p > 5 ? 'mdi:curtains' : 'mdi:curtains-closed', 'Curtains', p <= 5 ? 'Closed' : p >= 95 ? 'Open' : `${p}%`, '', null]]; })()].map(([ic, nm, v, u, l]) => `<div title="${nm}"><ha-icon class="rv-ico" icon="${ic}" aria-label="${nm}"></ha-icon><span class="mono" style="color:${old && nm !== 'Curtains' ? 'var(--muted)' : l && l.tone !== 'ok' ? `color-mix(in oklab,${l.color},var(--text) var(--tm))` : 'inherit'}">${v}</span><span class="muted tiny">${u}</span></div>`).join('')}${old ? `<div class="muted small" title="The sensor has stopped reporting">${rel(old)}</div>` : ''}</div>
          <div class="room-foot">${sw}${chipsR.map(([i, t, k]) => `<button class="fchip" ${this._a(() => this._room(a.view, k))}><ha-icon icon="${i}"></ha-icon>${esc(t)}</button>`).join('')}</div></div>`;
      }).join('')}</div>
      <div class="slot">${this._dayPanel()}</div>`;
  }
  // Home sheets: the front door, the alarm and what the TV plays. Drawn last in the page so opening one never shifts the cards under it.
  _sheetHtml() {
    const k = this._sheet; if (!k || !['home', 'security'].includes(this._page)) return '';
    const x = `<button class="chip ibtn" aria-label="Close" ${this._a(() => this._closeSheet())}><ha-icon icon="mdi:close"></ha-icon></button>`;
    let inner;
    if (k === 'door') {
      const ds = DOOR ? this._st(DOOR) : null, v = ds?.state, chime = BELL ? this._st(BELL) : null;
      inner = `${this._head('mdi:doorbell-video', 'Front door', x)}
        <div class="grid-checks two">${this._check(v === 'on' ? 'mdi:door-open' : 'mdi:door-closed', 'Door', gone(v) ? 'Offline' : `${v === 'on' ? 'Open' : 'Closed'}${Number.isFinite(this._since(ds)) ? ` ${rel(this._since(ds))}` : ''}`, undefined, () => this._more(DOOR))}${BELL ? this._check('mdi:bell-outline', 'Doorbell', chime && !gone(chime.state) ? `Rang ${rel(chime.state)}` : 'No rings', undefined, () => this._more(BELL)) : ''}</div>
        ${DOOR_CAM ? this._camTile(DOOR_CAM, 'Front door') : ''}`;
    } else if (k === 'cam') {
      const n = CAMERAS.find(([id]) => id === this._camId)?.[1] || 'Camera';
      inner = `${this._head('mdi:cctv', n, x)}${this._camTile(this._camId, n)}`;
    } else if (k === 'tv') {
      // Home Assistant's own pop-up knows only the app, so a title read off the TV gets this one. It stays open (and says so) when playback ends.
      const id = this._tvId, name = Object.values(ROOMS).flatMap((r) => r.media).find(([m]) => m === id)?.[1] || 'TV', tv = this._tvNow(id), f = this._st(id)?.attributes.supported_features || 0;
      const vol = (f & 1024) ? [['mdi:volume-minus', 'volume_down', 'Volume down'], ['mdi:volume-plus', 'volume_up', 'Volume up']].map(([i, svc, l]) => `<button aria-label="${l} ${esc(name)}" ${this._a(() => this._call('media_player.' + svc, { entity_id: id }))}><ha-icon icon="${i}"></ha-icon></button>`) : ['', ''];
      inner = `${this._head('mdi:television-play', name, x)}
        <div class="tvs"><span class="tvs-art ${tv?.exact ? 'wide' : ''}">${tv?.pic ? `<img src="${esc(tv.pic)}" alt="" referrerpolicy="no-referrer">` : '<ha-icon icon="mdi:television-play"></ha-icon>'}</span>
          <div class="tvs-txt"><div class="h2">${esc(tv?.title || this._tvApp(id) || 'Nothing playing')}</div>${tv?.sub ? `<div>${esc(tv.sub)}</div>` : ''}
            ${tv?.title ? `<div class="muted small">${esc([tv.play ? 'Playing' : tv.paused ? 'Paused' : '', tv.at, this._tvApp(id)].filter(Boolean).join(' · '))}</div>` : ''}${tv?.pct != null ? `<span class="np-bar" aria-hidden="true"><i style="width:${tv.pct}%"></i></span>` : ''}
            <div class="mini-btns tvs-ctl">${vol[0]}${this._transport(id, name)}${vol[1]}</div></div></div>
        <div class="sh-foot"><span class="grow"></span><button class="chip" ${this._a(() => { this._closeSheet(); this._more(id); })}>More controls<ha-icon icon="mdi:chevron-right"></ha-icon></button></div>`;
    } else {
      inner = `${this._head('mdi:shield-home', 'Alarm', x)}${this._modeSeg()}
        <div class="sh-foot"><span class="grow"></span><button class="chip" ${this._a(() => { this._sheet = null; this._nav(link('security'), true); })}>Security<ha-icon icon="mdi:chevron-right"></ha-icon></button></div>`;
    }
    return `<div class="sheet-bg" aria-hidden="true" ${this._a(() => this._closeSheet())}></div><section class="panel sheet ${k === 'door' || k === 'cam' ? 'camsheet' : ''}" role="dialog" aria-modal="true" aria-label="${k === 'door' ? 'Front door' : k === 'cam' ? 'Camera' : k === 'tv' ? 'Playing on the TV' : 'Alarm'}">${inner}</section>`;
  }
  // Rain in plain words from the hourly forecast: Google gives a chance, Met.no gives millimetres.
  _rain() {
    const hr = (this._data.hourly || []).filter((f) => ms(f.datetime) + 36e5 > Date.now()).slice(0, 12);
    if (!hr.length) return '';
    const prob = hr.some((f) => f.precipitation_probability !== undefined && f.precipitation_probability !== null);
    const wet = (f) => (prob ? (f.precipitation_probability || 0) >= 50 : (f.precipitation || 0) >= 0.2), i = hr.findIndex(wet), at = (f) => hhmm(ms(f.datetime));
    if (i === 0) return prob ? 'Rain likely now' : 'Raining now';
    if (i > 0 && i < 3) return `${prob ? 'Rain likely' : 'Rain'} from ${at(hr[i])}`;
    if (i >= 3) return `Dry until ${at(hr[i])}`;
    const p = prob ? Math.max(...hr.slice(0, 3).map((f) => f.precipitation_probability || 0)) : 0;
    return p >= 30 ? `Chance of rain (${p}%)` : ''; // a dry day says nothing
  }
  // Every lamp by room: tap one to switch it, or turn them all off. Always in the page so it can slide open.
  // The lights that are on, by name, and one button to switch them all off. Tapping a lamp switches it off.
  _lightSheet(byArea, onIds) {
    const open = !!this._lsheet, lamps = AREAS.flatMap((a) => byArea[a.id].filter((id) => onIds.includes(id)));
    return `<div class="lsw ${open ? 'open' : ''}" ${open ? '' : 'inert'}><div class="lsw-in"><section class="panel lsheet"><div class="lt-lamps">${lamps.map((id) => `<button class="lamp on ${this._st(id).pending ? 'pend' : ''}" aria-label="Switch off ${esc(this._name(id))}" ${this._a(() => this._do(id, false, 'light'))}><i></i><span>${esc(LAMP[id] || this._name(id))}</span></button>`).join('')}</div>
      ${onIds.length ? `<button class="cta ghost" ${this._a(() => this._do(onIds, false, 'light'))}>All off</button>` : ''}</section></div></div>`;
  }
  // Chips for what is running in a room: [icon, text, panel on the room page]. Lights have their own switch.
  _roomActive(a) {
    const r = ROOMS[a.view], out = []; if (!r) return out;
    const fan = (r.fans || []).map(([id]) => this._st(id)).find((x) => x?.state === 'on');
    if (fan) out.push(['mdi:fan', `Fan ${Math.round(fan.attributes.percentage || 0)}%`, 'fans']);
    return out;
  }
  // What is coming within 24 h: every configured event entity whose state is a time still ahead (a feeder's next
  // feed, a phone's next alarm, a bin day). Nothing is invented from automations.
  _upcoming() {
    const now = Date.now();
    return EVENTS.map((x) => { const st0 = this._st(x.entity); return st0 && st0.attributes.device_class === 'timestamp' && !gone(st0.state) ? [ms(st0.state), x.icon, x.name, `e:${x.entity}`] : null; })
      .filter((e) => e && Number.isFinite(e[0]) && e[0] > now && e[0] - now < 864e5).sort((x, y) => x[0] - y[0]);
  }
  // What happened in the last 12 h: doorbell, front door opened, alarm changes and the configured events. Same-kind events
  // within 15 min merge into one marker. Read from history, so it costs no device or cloud calls.
  async _loadPast() {
    const t0 = Date.now() - 12 * 36e5, ids = [DOOR, BELL, ALARM, ...EVENTS.map((x) => x.entity)].filter(Boolean);
    if (!ids.length) { this._data.past = []; return; }
    try {
      await this._loadSince();
      const res = await this._hass.callWS({ type: 'history/history_during_period', start_time: new Date(t0).toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true });
      const ev = [], at = (p) => ms(p.lu ?? p.lc), seenTs = new Set();
      for (const [id, rows] of Object.entries(res)) rows.forEach((p, i) => {
        const t = at(p); if (gone(p.s)) return;
        if (id === DOOR && p.s === 'on' && t > t0 + 1e3) ev.push([t, 'mdi:door-open', 'Front door opened', 'door']);
        else if (id === BELL && i > 0) ev.push([t, 'mdi:doorbell', 'Doorbell rang', 'bell']);
        else if (id === ALARM && t > t0 + 1e3 && ALARM_EV[p.s] && !(rows[i - 1]?.s === 'triggered' && p.s.startsWith('armed'))) ev.push([t, ...ALARM_EV[p.s], 'alarm']);
        else { const x = EVENTS.find((e) => e.entity === id); if (!x) return;
          // A timestamp sensor ("last fed at") marks the time it holds; anything else marks each change to its state (or every event).
          if (this._hass.states[id]?.attributes.device_class === 'timestamp') { const v = ms(p.s); const kk = `${x.name}|${Math.round(v / 12e4)}`; if (v > t0 && v < Date.now() && !seenTs.has(kk)) { seenTs.add(kk); ev.push([v, x.icon, x.name, `e:${id}`]); } }
          else if ((id.startsWith('event.') ? i > 0 : p.s === x.state) && t > t0 + 1e3) ev.push([t, x.icon, x.name, `e:${id}`]); }
      });
      ev.sort((x, y) => x[0] - y[0]);
      const out = [];
      for (const e of ev) { const last = out.findLast((o) => o[2] === e[2]); if (last && e[0] - last[3] < 9e5) { last[4] += 1; last[3] = e[0]; } else out.push([e[0], e[1], e[2], e[0], 1, e[3]]); }
      this._data.past = out.map(([t, i, l, tl, n, k]) => [tl, i, n > 1 ? `${l} ×${n}` : l, k, t]);
    } catch (e) { console.warn('spacefox: past', e); }
    this._save(); this._render();
  }
  // Day arc over a rolling 24 h with now in the middle: the sun's path (above the line in daylight),
  // what happened in the last 12 h (small markers) and what is coming in the next 12 h.
  _dayPanel() {
    const sun = this._st('sun.sun')?.attributes || {}, now = Date.now(), D = this._narrow ? 432e5 : 864e5, t0 = now - D / 2, hh = D / 72e5; // phone portrait: 6 h either side, so pins spread out
    const tod = (t) => { const d = new Date(t); return (d.getHours() * 60 + d.getMinutes()) / 1440; };
    const rise = tod(ms(sun.next_rising)), set = tod(ms(sun.next_setting));
    if (!Number.isFinite(rise) || !Number.isFinite(set) || set <= rise) return '';
    // Sun height follows cos(hour angle): a smooth wave peaking at solar noon, crossing the line at sunrise and sunset.
    const W = 1000, H = 120, len = set - rise, noon = (rise + set) / 2, c = Math.cos(Math.PI * len), hi = 1 - c, lo = -1 - c;
    const yf = (f) => 10 + ((H - 20) * (hi - (Math.cos(2 * Math.PI * (f - noon)) - c))) / (hi - lo), B = 10 + ((H - 20) * hi) / (hi - lo);
    const X = (t) => ((t - t0) / D) * W, Y = (t) => yf(tod(t)), pc = (v, of) => ((v / of) * 100).toFixed(2);
    const K = 240, ts = Array.from({ length: K + 1 }, (_, i) => t0 + (D * i) / K);
    const all = ts.map((t, i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)},${Y(t).toFixed(1)}`).join('');
    let dayP = '', nightP = '', inDay = false, inNight = false;
    let dA = 0, nA = 0, prevUp = null; const cross = [];
    for (const t of ts) { const f = tod(t), up = f >= rise && f <= set; if (up) dA += Math.abs(B - Y(t)); else nA += Math.abs(B - Y(t)); if (prevUp !== null && up !== prevUp) cross.push([X(t) / W, up]); prevUp = up; }
    // Line colour blends over about an hour either side of sunrise and sunset (24 h across the width).
    const blend = 1 / 24, c0 = ts.length && (tod(ts[0]) >= rise && tod(ts[0]) <= set) ? 'var(--accent)' : 'var(--moon)';
    const lstops = `<stop offset="0" style="stop-color:${c0}"/>${cross.map(([x, up]) => `<stop offset="${Math.max(0, x - blend).toFixed(3)}" style="stop-color:${up ? 'var(--moon)' : 'var(--accent)'}"/><stop offset="${Math.min(1, x + blend).toFixed(3)}" style="stop-color:${up ? 'var(--accent)' : 'var(--moon)'}"/>`).join('')}`;
    // Equal ink for sun and moon whatever the season: each fill's strength scales with the other's share of the curve.
    const cl = (v, a, b) => Math.min(b, Math.max(a, v)), dOp = cl(0.36 * Math.sqrt((nA || 1) / (dA || 1)), 0.2, 0.55).toFixed(2), nOp = cl(0.24 * Math.sqrt((dA || 1) / (nA || 1)), 0.08, 0.3).toFixed(2);
    for (const t of ts) { const f = tod(t), up = f >= rise && f <= set, pt = `${X(t).toFixed(1)},${Y(t).toFixed(1)}`; if (up) dayP += `${inDay ? 'L' : 'M'}${pt}`; else nightP += `${inNight ? 'L' : 'M'}${pt}`; inDay = up; inNight = !up; }
    const area = (p) => p.split('M').filter(Boolean).map((g) => { const q = g.split('L'); return `M${g}L${q[q.length - 1].split(',')[0]},${B}L${q[0].split(',')[0]},${B}Z`; }).join('');
    // Upcoming events open where they can be dealt with.
    const go0 = { door: () => this._more(DOOR), bell: () => this._openSheet('door'), alarm: () => this._more(ALARM) }, go = (k) => go0[k] || (k?.startsWith('e:') ? () => this._more(k.slice(2)) : null);
    const pin = (t, cls, icon, title, k, n = 1) => { const at = `data-ev="${t}" class="${cls} ${Y(t) < H / 2 ? 'tb' : ''} ${X(t) < W * 0.25 ? 'tl' : X(t) > W * 0.75 ? 'tr' : ''}" style="left:${pc(X(t), W)}%;top:${pc(Y(t), H)}%;--pd:${(0.1 + (X(t) / W) * 1.6).toFixed(2)}s;--pc:${tod(t) >= rise && tod(t) <= set ? 'var(--accent)' : 'var(--moon)'}" data-tip="${esc(title)}"`, ic = `<ha-icon icon="${icon}"></ha-icon>`;
      const act = typeof k === 'function' ? k : go(k);
      return act ? `<button ${at} aria-label="${esc(title)}" ${this._a(act)}>${ic}</button>` : `<span ${at}>${ic}</span>`; };
    // What happened opens the logbook at that time (pin or row alike); what is coming up opens where it can be dealt with.
    const logAt = (a, b) => () => this._nav(`/logbook?start_date=${new Date(a).toISOString()}&end_date=${new Date(Math.min(b, Date.now())).toISOString()}`);
    // Pins closer than 34 px on screen (a pin and a gap) become one pin, placed at the first of them so pins stay 34 px apart: the most urgent icon, with every event in its
    // tooltip. Measured in pixels, so a phone groups more than a desktop and pins never overlap.
    // The arc's width comes from the card's (known before drawing) with the list at its widest, so pins are placed once
    // and never regrouped after the entrance; erring narrow only groups a little sooner.
    const cw = this.clientWidth; this._cw = cw;
    const apx = Math.max(240, cw - (this._narrow ? 60 : 105 + (cw >= 1600 ? 340 : 300))), near = (W * 34) / apx;
    const PRI = { alarm: 0, door: 1, bell: 2 }, pri = (e) => (e[2].startsWith('Alarm triggered') ? -1 : PRI[e[3]] ?? 9);
    const pins = (evs) => [...evs].sort((x, y) => x[0] - y[0]).reduce((gs, e) => { const g = gs[gs.length - 1]; if (g && X(e[0]) - X(g[0][0]) < near) g.push(e); else gs.push([e]); return gs; }, [])
      .map((g) => { const [, i, , k] = g.reduce((a, b) => (pri(b) < pri(a) ? b : a)), t = g[0][0], cls = t <= now ? 'dt past' : 'dt'; const gs = [...g].sort((x, y) => x[0] - y[0]), a0 = gs[0][0] - 3e5, a1 = gs[gs.length - 1][0] + 3e5;
        return pin(t, cls, i, [...gs.slice(0, 5).map(([u, , l]) => `${when(u)} ${l}`), ...(g.length > 5 ? [`+${g.length - 5} more, tap for the logbook`] : [])].join('\n'),
          gs[0][0] <= now ? logAt(a0, a1) : k, g.length); }).join('');
    const ahead = this._upcoming().filter(([t]) => t < now + D / 2), past = (this._data.past || []).filter(([t]) => t >= t0);
    const day0 = new Date(now).setHours(0, 0, 0, 0), marks = [];
    for (const d of [-1, 0, 1]) for (const [f, l] of [[rise, 'Sunrise'], [set, 'Sunset']]) { const dd = new Date(day0); dd.setDate(dd.getDate() + d); dd.setMinutes(Math.round(f * 1440)); const t = +dd; if (t > t0 + D * 0.1 && t < now + D * 0.4 && Math.abs(t - now) > D * 0.09) marks.push([t, l]); }
    const when = (t) => `${hhmm(t)}${new Date(t).getDate() !== new Date(now).getDate() ? (t > now ? ' tomorrow' : ' yesterday') : ''}`;
    const row = ([t, i, l, k], x) => { const act = t <= now ? logAt(t - 3e5, t + 3e5) : go(k), tag = act ? 'button' : 'div';
      return `<${tag} class="cu ${x ? 'x' : ''}" data-ev="${t}" ${act ? this._a(act) : ''}><b class="mono">${hhmm(t)}</b><ha-icon icon="${i}"></ha-icon><span class="ellip">${esc(l)}</span>${new Date(t).getDate() !== new Date(now).getDate() ? `<span class="muted small">${t > now ? 'tomorrow' : 'yesterday'}</span>` : ''}</${tag}>`; };
    return `<section class="panel day" aria-label="Last ${hh} hours and next ${hh} hours">
      <div class="arc"><div class="ap"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="dayf" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--accent);stop-opacity:${dOp}"/><stop offset="1" style="stop-color:var(--accent);stop-opacity:0"/></linearGradient><linearGradient id="arcl" gradientUnits="userSpaceOnUse" x1="0" x2="${W}" y1="0" y2="0">${lstops}</linearGradient><linearGradient id="nightf" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--moon);stop-opacity:0"/><stop offset="1" style="stop-color:var(--moon);stop-opacity:calc(${nOp} * var(--nk, 1))"/></linearGradient></defs>
        ${[0.25, 0.75].map((f) => `<line x1="${W * f}" x2="${W * f}" y1="0" y2="${H}" class="gl dash"/>`).join('')}
        <line x1="0" x2="${W}" y1="${B}" y2="${B}" class="hz"/>${dayP ? `<path d="${area(dayP)}" fill="url(#dayf)"/>` : ''}${nightP ? `<path d="${area(nightP)}" fill="url(#nightf)"/>` : ''}<line x1="${W / 2}" x2="${W / 2}" y1="4" y2="${H}" class="nowl"/><path d="${all}" class="night"/><path d="${all}" class="arcl" stroke="url(#arcl)"/></svg>
        ${pins([...past, ...ahead])}
        <span class="sun ${num(sun.elevation) > 0 ? 'up' : ''}" style="left:50%;top:${pc(Y(now), H)}%"></span></div>
        <span class="dl" style="left:0;transform:none">${hh} h ago</span>${marks.map(([t, l]) => `<span class="dl" style="left:${pc(X(t), W)}%"><span class="lw">${l} </span>${hhmm(t)}</span>`).join('')}<span class="dl now" style="left:50%">Now</span><span class="dl" style="left:auto;right:0;transform:none">in ${hh} h</span></div>
      <div class="coming">${past.length ? `<div class="eyebrow">Earlier</div>${((tr) => { const top = (n) => [...tr, ...past.filter((e) => !tr.includes(e)).slice(-(n - tr.length))], three = top(3); return top(5).sort((x, y) => x[0] - y[0]).map((e) => row(e, !three.includes(e))).join(''); })(past.filter((e) => e[2].startsWith('Alarm triggered')).slice(-1))}` : ''}
        <div class="eyebrow ${past.length ? 'pad' : ''}">Coming up</div>${ahead.length ? `<div class="rems">${ahead.slice(0, 4).map((e, i) => row(e, i > 2)).join('')}</div>` : `<div class="muted small">Nothing in the next ${hh} hours</div>`}</div>
    </section>`;
  }

  _pageSensors() {
    const st = (id) => this._st(id), d = this._data;
    const temps = AREAS.map((a) => num(st(a.temp)?.state)).filter((v) => v !== null);
    const avg = temps.length ? temps.reduce((s, v) => s + v, 0) / temps.length : null, out = (OUTSIDE ? num(st(OUTSIDE)?.state) : null) ?? (WEATHER ? num(st(this._wxId())?.attributes.temperature) : null);
    const tOf = (a) => num(st(a.temp)?.state), withT = AREAS.filter((a) => tOf(a) !== null);
    const warmest = withT.reduce((b, a) => (tOf(a) > tOf(b) ? a : b), withT[0]), coldest = withT.reduce((b, a) => (tOf(a) < tOf(b) ? a : b), withT[0]);
    const hums = AREAS.map((a) => num(st(a.hum)?.state)).filter((v) => v !== null);
    const co2r = AREAS.filter((a) => a.co2).map((a) => ({ a, v: num(st(a.co2)?.state) })).filter((x) => x.v !== null).sort((x, y) => y.v - x.v)[0], co2 = co2r ? co2r.v : null;
    const rng = this._range || '7d', since = Date.now() - (rng === '24h' ? 24 : 48) * 36e5;
    const live = (id, l) => { const v = num(st(id)?.state); return l.length && v !== null ? [...l, { t: Date.now(), v }] : l; }; // charts end at the current reading
    const pts = (id) => live(id, (rng === '7d' ? d.week?.[id] : d.short?.[id]?.filter((q) => q.t >= since)) || []);
    // The four small charts share one scale, so a 0.5° wobble does not look like a 3° rise.
    const day24 = Object.fromEntries(AREAS.map((a) => [a.id, live(a.temp, (d.short?.[a.temp] || []).filter((q) => q.v !== null && q.t > Date.now() - 864e5))]));
    const vs24 = Object.values(day24).flat().map((q) => q.v), dom = vs24.length ? [Math.min(...vs24), Math.max(...vs24)] : null;
    const span24 = (l) => (l.length ? ((v) => `${Math.min(...v).toFixed(1)}° – ${Math.max(...v).toFixed(1)}°`)(l.map((q) => q.v)) : '');
    // A room with several temperature sensors draws one line per sensor, named after it.
    const series = [...AREAS.flatMap((a) => (VIRT.get(a.temp)?.ids || [a.temp]).filter(Boolean).map((id, i, l) => ({ name: l.length > 1 ? `${a.name} · ${this._short(a, id)}` : a.name, color: a.color, pts: pts(id), id }))), ...(OUTSIDE ? [{ name: 'Outside', color: 'var(--text)', bold: true, pts: pts(OUTSIDE), id: OUTSIDE }] : [])];
    // 7-day trend lines and the change since this time yesterday, from the hourly means already loaded.
    const wk = (id) => d.week?.[id] || [], byT = new Map();
    const TA = AREAS.filter((a) => a.temp);
    for (const a of TA) for (const q of wk(a.temp)) (byT.get(q.t) || byT.set(q.t, []).get(q.t)).push(q.v);
    const indoor = [...byT].filter(([, v]) => v.length === TA.length).sort((x, y) => x[0] - y[0]).map(([t, v]) => ({ t, v: v.reduce((s, x) => s + x, 0) / v.length }));
    const ago = (pts2) => { const t = Date.now() - 864e5; return pts2.length ? pts2.reduce((b, q) => (Math.abs(q.t - t) < Math.abs(b.t - t) ? q : b)) : null; };
    const chg = (now2, pts2) => { const b = ago(pts2); if (now2 === null || !b || Math.abs(b.t - (Date.now() - 864e5)) > 2 * 36e5) return null; const x = now2 - b.v;
      return { txt: `${x > 0.05 ? '↑' : x < -0.05 ? '↓' : ''}${Math.abs(x).toFixed(1)}°<i> in 24 h</i>`, title: `${x >= 0 ? 'Up' : 'Down'} ${Math.abs(x).toFixed(1)}° since this time yesterday` }; };
    return `${this._glance([
        ['mdi:home-thermometer', avg !== null ? `${avg.toFixed(1)}°` : '–', 'Indoor average', '', null, null, null, chg(avg, indoor)],
        ['mdi:thermometer', out !== null ? `${out.toFixed(1)}°` : '–', avg !== null && out !== null ? `Outside · ${Math.round(Math.abs(avg - out))}° ${out <= avg ? 'colder' : 'warmer'}` : 'Outside', '', OUTSIDE ? () => this._more(OUTSIDE) : WEATHER ? () => this._more(this._wxId()) : null, null, null, OUTSIDE ? chg(out, wk(OUTSIDE)) : null],
        ['mdi:water-percent', hums.length ? `${Math.round(Math.min(...hums))}–${Math.round(Math.max(...hums))}%` : '–', 'Humidity range', hums.length ? [LEVELS.hum(Math.min(...hums)), LEVELS.hum(Math.max(...hums))].map(rtone).sort((x, y) => ['ok', 'mid', 'bad'].indexOf(y) - ['ok', 'mid', 'bad'].indexOf(x))[0] : '', null],
        ['mdi:molecule-co2', co2 !== null ? `${Math.round(co2)} ppm` : '–', co2r ? `${co2r.a.name} CO₂ · ${LEVELS.co2(co2).word.toLowerCase()}` : 'CO₂', rtone(LEVELS.co2(co2)), co2r ? () => this._more(co2r.a.co2) : null],
      ].map((x, i) => (i === 3 && !co2r ? null : x)), [TA.map((a) => a.temp), OUTSIDE ? [OUTSIDE] : null, AREAS.filter((a) => a.hum).map((a) => a.hum), AREAS.filter((a) => a.co2).map((a) => a.co2)])}
      <section class="panel">${this._head('mdi:chart-bell-curve', 'Temperature', `<div class="hbtns">${this._seg([['24h', '24 h'], ['48h', '48 h'], ['7d', '7 d']], rng, (k) => { this._range = k; this._animUntil = Date.now() + 2600; this._render(); })}${this._go('history', () => this._hist([...TA.map((a) => a.temp), OUTSIDE].filter(Boolean)), 'Temperature history')}</div>`)}${this._lines(series, { w: 1100, h: 190, refs: [24, 26].map(cT), band: [18, 24].map(cT), init: series.filter((x) => x.id !== OUTSIDE).map((x) => x.name) })}</section>
      <div class="rooms" style="--rn:${rn(AREAS.filter((a) => a.temp || a.hum || a.co2).length)}">${AREAS.filter((a) => a.temp || a.hum || a.co2).map((a) => {
        const tv = num(st(a.temp)?.state), hu = num(st(a.hum)?.state), bat = a.bat ? num(st(a.bat)?.state) : null;
        return `<section class="panel sroom" style="--c:${a.color}">
          <div class="room-head"><button class="rn-link" aria-label="Open ${esc(a.name)}" ${this._a(() => this._room(a.view))}>${this._rname(a)}</button>${bat !== null && bat < BAT_LOW ? `<span class="lvl bad">Battery ${Math.round(bat)}%</span>` : ''}<span class="grow"></span>${this._go('history', () => this._hist([a.temp, a.hum, a.co2].filter(Boolean)), `${a.name} history`)}</div>
          <div class="rsay muted small">${((old) => (old ? `No new reading for ${rel(old).replace(' ago', '')}` : esc(this._say(tv, hu, a.co2 ? num(st(a.co2)?.state) : null))))(this._stale([a.temp, a.hum, a.co2]))}${withT.length > 1 && a === warmest ? ' · warmest room' : withT.length > 1 && a === coldest ? ' · coldest room' : ''}</div>
          <div class="sr-vals" style="--n:${Math.min(3, [a.temp, a.hum, ...(a.co2 ? [a.co2] : [])].reduce((n, x) => n + (VIRT.get(x)?.ids.length || 1), 0))}">${(() => {
            const m0 = (id, v, unit, icon, l, sc) => `<button class="meter" title="${esc(this._st(id)?.attributes.friendly_name || '')}" ${this._a(() => this._more(id))}><span class="sr-mid" style="color:${this._stale(id) ? 'var(--muted)' : l && l.tone !== 'ok' ? `color-mix(in oklab,${l.color},var(--text) var(--tm))` : 'inherit'}"><ha-icon class="rv-ico" icon="${icon}"></ha-icon>${v}<small>${unit}</small></span>${this._scale(num(v), sc, l)}</button>`;
            // Several sensors of one kind: one meter each, so an odd one out shows.
            const m = (id, v, unit, icon, l, sc) => (VIRT.get(id)?.ids || [id]).map((x) => { if (x === id) return m0(id, v, unit, icon, l, sc); const n = num(st(x)?.state), r = unit === '°C' ? (n !== null ? n.toFixed(1) : '–') : n !== null ? Math.round(n) : '–';
              return m0(x, r, unit, icon, unit === '°C' ? LEVELS.temp(n) : unit === '%' ? LEVELS.hum(n) : LEVELS.co2(n), sc); }).join('');
            const c = a.co2 ? num(st(a.co2)?.state) : null;
            return (a.temp ? m(a.temp, tv !== null ? tv.toFixed(1) : '–', TU(), 'mdi:thermometer', LEVELS.temp(tv), [12, 30, 18, 24].map(cT)) : '') + (a.hum ? m(a.hum, hu !== null ? Math.round(hu) : '–', '%', 'mdi:water-percent', LEVELS.hum(hu), [20, 80, 40, 60]) : '')
              + (a.co2 ? m(a.co2, c !== null ? Math.round(c) : '–', 'ppm', 'mdi:molecule-co2', LEVELS.co2(c), [400, 2000, 400, 1000]) : '');
          })()}</div>
          ${a.temp ? `<div class="rbar-h"><span class="eyebrow">Last 24 h</span><span class="muted small">${span24(day24[a.id])}</span></div>` : ''}${a.temp ? this._spark(day24[a.id], { dom, color: a.color, unit: '°', h: 46, comfort: true, act: () => this._more(a.temp) }) : ''}
</section>`;
      }).join('')}</div>${this._nights()}`;
  }


  // The last 7 nights in the sleeping room, 23:00 to 07:00, each night's mean.
  _nights() {
    const bed = NIGHT_ROOM; if (!bed?.temp) return '';
    const pts = this._data.week?.[bed.temp] || [], d0 = new Date(); d0.setHours(23, 0, 0, 0); if (Date.now() < d0 - 16 * 36e5) d0.setDate(d0.getDate() - 1); // before 07:00 the latest night is still running
    const n = Array.from({ length: 7 }, (_, i) => { const s = d0.getTime() - (7 - i) * 864e5, v = pts.filter((q) => q.t >= s && q.t < s + 8 * 36e5).map((q) => q.v);
      return { s, v: v.length >= 4 ? v.reduce((a, x) => a + x, 0) / v.length : null }; }).filter((x) => x.s + 8 * 36e5 <= Date.now());
    const vs = n.map((x) => x.v).filter((v) => v !== null); if (!vs.length) return '';
    const mid = (Math.min(...vs) + Math.max(...vs)) / 2, half = Math.max(TF ? 3.6 : 2, (Math.max(...vs) - Math.min(...vs)) / 2 + 0.3); // at least 4 °C tall, so small differences look small
    return `<section class="panel">${this._head('mdi:weather-night', `${bed.name} nights`, '', { info: `Average ${bed.name} temperature from 23:00 to 07:00 for each of the last 7 nights`, all: ['history', () => this._hist(`/history?entity_id=${this._ids(bed.temp).join(',')}&start_date=${new Date(Date.now() - 7 * 864e5).toISOString()}`), `${bed.name} temperature history`] })}
      <div class="nights">${n.map((x) => { const l = x.v === null ? null : LEVELS.temp(x.v);
        return `<button class="night" style="--c:${bed.color}" title="${new Date(x.s).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'short' })} night, open its history" ${this._a(() => this._nav(`/history?entity_id=${this._ids(bed.temp).join(',')}&start_date=${new Date(x.s - 36e5).toISOString()}&end_date=${new Date(x.s + 9 * 36e5).toISOString()}`))}><div class="trk">${x.v === null ? '' : `<i style="bottom:${(10 + (80 * (x.v - mid + half)) / (2 * half)).toFixed(0)}%;${rtone(l) ? `--c:${l.color}` : ''}"></i>`}</div><b class="mono">${x.v === null ? '–' : `${x.v.toFixed(1)}°`}</b><span>${new Date(x.s).toLocaleDateString(LOCALE, { weekday: 'short' })}</span></button>`; }).join('')}</div></section>`;
  }
  _pageEnergy() {
    const d = this._data;
    if (EN === false || d.none) return `<section class="panel">${this._head('mdi:lightning-bolt-outline', 'Energy')}<div class="muted small">No electricity or gas is set up in Home Assistant's Energy settings yet. Add a source in Settings, Dashboards, Energy, and this page fills in.</div></section>`;
    if (!EN) return '<section class="panel"><div class="muted small">Loading…</div></section>';
    const HAS = ['elec', 'gas'].filter((k) => EN[k].length), HASC = EN.elecCost.length + EN.gasCost.length > 0, U = (k) => EN.unit[k] || 'kWh';
    const merge = (src) => {
      const m = new Map();
      for (const k of ['elec', 'gas', 'elecCost', 'gasCost']) for (const id of EN[k]) for (const r of (src || {})[id] || []) { const o = m.get(r.t) || { t: r.t }; o[k] = (o[k] || 0) + r.v; m.set(r.t, o); }
      return [...m.values()].sort((x, y) => x.t - y.t).map((r) => ({ ...r, cost: (r.elecCost || 0) + (r.gasCost || 0) }));
    };
    const K = ['elec', 'gas', 'elecCost', 'gasCost', 'cost'], sum = (rows) => Object.fromEntries(K.map((k) => [k, rows.reduce((a, r) => a + (r[k] || 0), 0)]));
    const allDays = merge(d.daily).filter((r) => r.elec !== undefined || r.gas !== undefined), days = allDays.slice(-30);
    const allMonths = merge(d.monthly);
    const now = new Date(), y = now.getFullYear(), mo = now.getMonth(), m0 = new Date(y, mo, 1).getTime();
    const latest = days[days.length - 1];
    const mtdRows = days.filter((r) => r.t >= m0), N = mtdRows.length ? new Date(latest.t).getDate() : 0;
    const lyAll = merge(d.lyDaily), lyMonth = lyAll.filter((r) => { const x = new Date(r.t); return x.getFullYear() === y - 1 && x.getMonth() === mo; });
    const thisM = sum(mtdRows), lyM = sum(lyMonth.filter((r) => new Date(r.t).getDate() <= N));
    const fuel = HAS.length === 1 ? HAS[0] : this._fuel || 'both', ck = HASC ? (fuel === 'both' ? 'cost' : fuel + 'Cost') : fuel === 'both' ? 'elec' : fuel, fcol = fuel === 'gas' ? GAS : fuel === 'elec' ? ELEC : COST;
    const kk = fuel === 'both' ? null : fuel;
    const fuelSeg = HAS.length < 2 ? '' : this._seg([['both', 'Both'], ['elec', 'Electricity'], ['gas', 'Gas']], fuel, (k) => { this._fuel = k; this._render(); });
    const pct = (a, b) => { if (!b) return null; const v = (a / b - 1) * 100; return Math.abs(v) < 10 ? Math.round(v * 10) / 10 : Math.round(v); };
    const dl = (v) => (v === null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}%`);
    const yoy = N ? pct(thisM[ck], lyM[ck]) : null;
    const dim = new Date(y, mo + 1, 0).getDate(), proj = N ? (thisM[ck] / N) * dim : null;
    // complete months only for the rolling year
    const done = allMonths.filter((m) => m.t < m0), last12 = sum(done.slice(-12));
    const mKey = (t) => { const x = new Date(t); return x.getFullYear() * 12 + x.getMonth(); };
    const byM = new Map(allMonths.map((m) => [mKey(m.t), m]));
    // Seasons: kWh per month over the last 12 complete months, with each fuel's peak and low month.
    const mn = (t) => new Date(t).toLocaleDateString(LOCALE, { month: 'short' });
    const peak = (f, rng, cost) => { const k = cost ? f + 'Cost' : f, days = rng === 'week' || rng === 'month';
      const rows = (rng === 'week' ? allDays.slice(-7) : rng === 'month' ? allDays.slice(-30) : done.slice(rng === 'year' ? -12 : -24)).filter((m) => m[k] > 0);
      if (rows.length < (rng === 'week' ? 4 : 6)) return '';
      const hi = rows.reduce((a, b) => (b[k] > a[k] ? b : a)), v = (x) => (cost ? money(x) : `${Math.round(x)} ${U(f)}`);
      const at = (t) => (rng === 'week' ? new Date(t).toLocaleDateString(LOCALE, { weekday: 'short' }) : days ? dm(t) : rng === '2y' ? new Date(t).toLocaleDateString(LOCALE, { month: 'short', year: '2-digit' }) : mn(t));
      return `<span><b>${f === 'gas' ? 'Gas' : 'Electricity'}</b> peak ${at(hi.t)}, ${v(hi[k])}</span>`; };
    const dm = (t) => new Date(t).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
    const fname = fuel === 'both' ? (HASC ? '' : 'Electricity ') : fuel === 'elec' ? 'Electricity ' : 'Gas ';
    // Prices are not stored anywhere; each day's cost is units x unit price + a daily standing charge, so two days on the
    // same tariff give both numbers. Each quarter gets the median of its day pairs, so a tariff change shows within a quarter.
    const price = (k) => {
      const q = (t) => { const x = new Date(t); return x.getFullYear() * 4 + Math.floor(x.getMonth() / 3); }, by = new Map();
      const ds = allDays.filter((r) => r[k] !== undefined && r[k + 'Cost'] !== undefined);
      for (let i = 1; i < ds.length; i++) { const a = ds[i - 1], b = ds[i]; if (q(a.t) !== q(b.t) || Math.abs(a[k] - b[k]) <= 1) continue;
        const u = (b[k + 'Cost'] - a[k + 'Cost']) / (b[k] - a[k]), o = by.get(q(b.t)) || by.set(q(b.t), { u: [], s: [], t: b.t, last: 0 }).get(q(b.t)); o.u.push(u); o.s.push(b[k + 'Cost'] - b[k] * u); o.last = b.t; }
      const med = (v) => v.sort((x, z) => x - z)[Math.floor(v.length / 2)];
      const qs = [...by.entries()].filter(([, o]) => o.u.length >= 3).sort((x, z) => x[0] - z[0]).map(([n, o]) => ({ unit: med(o.u), standing: med(o.s), from: new Date(Math.floor(n / 4), (n % 4) * 3, 1).getTime(), t: o.last }));
      const cur = qs[qs.length - 1], prev = qs[qs.length - 2];
      return cur ? { ...cur, prev } : null;
    };
    const lyFull = sum(lyMonth)[ck], gmax = (Math.max(lyFull || 0, proj || 0) || 1) * 1.1;
    const monthName = now.toLocaleDateString(LOCALE, { month: 'short' });
    // Gas against the weather: a straight line through this house's own heating days before this month (gas against that day's outdoor mean),
    // then this month's use against what the line gives for its temperatures. Too rough for single days, so it needs a week.
    const wx = (() => {
      if (kk === 'elec') return '';
      const T = new Map((d.outDay?.[OUTSIDE] || []).map((q) => [q.t, q.v])), P = allDays.filter((r) => r.gas !== undefined && (T.get(r.t) ?? null) !== null).map((r) => ({ t: r.t, x: T.get(r.t), y: r.gas }));
      const tr = P.filter((q) => q.t < m0 && q.t > m0 - 120 * 864e5 && q.x < (TF ? 60 : 15.5)), cur = P.filter((q) => q.t >= m0); if (tr.length < 40 || cur.length < 7 || cur.length < N * 0.8) return '';
      const mean = (f) => tr.reduce((a, q) => a + f(q), 0) / tr.length, mx = mean((q) => q.x), my = mean((q) => q.y), sxx = mean((q) => (q.x - mx) ** 2), sxy = mean((q) => (q.x - mx) * (q.y - my)), syy = mean((q) => (q.y - my) ** 2);
      const b = sxy / sxx; if (!(b < 0) || sxy ** 2 / (sxx * syy) < 0.4) return ''; // no clear link with the weather
      const exp = cur.reduce((a, q) => a + Math.max(0, my + b * (q.x - mx)), 0), v = Math.round((cur.reduce((a, q) => a + q.y, 0) / exp - 1) * 100); if (!Number.isFinite(v)) return '';
      const mon = (t) => new Date(t).toLocaleDateString(LOCALE, { month: 'short' }), a0 = mon(tr[0].t), a1 = mon(tr[tr.length - 1].t), base = a0 === a1 ? a0 : `${a0}–${a1}`;
      const tip = `At the rate you used gas in ${base}, this month's temperatures would have taken about ${Math.round(exp)} ${esc(U('gas'))}. Based on ${tr.length} days.`;
      return `<div class="small wxg">${Math.abs(v) <= 5 ? `Gas in line with ${base}` : `Gas ${Math.abs(v)}% ${v < 0 ? 'lower' : 'higher'} than ${base}`}, weather-adjusted<span class="info" tabindex="0" role="img" aria-label="${tip}" title="${tip}">i</span></div>`;
    })();
    const viz = N && HASC ? `<div class="viz2">
        <div class="vz">${this._gauge(thisM[ck] / gmax, { fill: true, color: fcol, tick: proj / gmax, w: 230, inner: `<b>${money(thisM[ck])}</b><span class="muted small">so far</span>` })}
          <div class="small">Heading for ${money(proj)} by month end</div><div class="muted small">${lyFull ? `${monthName} ${y - 1} was ${money(lyFull)}` : 'No full month last year'}</div></div>
        ${!kk && HAS.length > 1 ? `<div class="vz">${this._split2(thisM.elecCost / (thisM.cost || 1), ELEC, GAS, ((e) => `<b>${Math.round(Math.max(e, 1 - e) * 100)}%</b><span class="muted small">${e >= 0.5 ? 'electricity' : 'gas'}</span>`)(thisM.elecCost / (thisM.cost || 1)), 230)}
          <div class="legend inline"><span><i style="background:${ELEC}"></i>Electricity ${money(thisM.elecCost)}</span><span><i style="background:${GAS}"></i>Gas ${money(thisM.gasCost)}</span></div></div>` : ''}</div>` : '';
    const prices = HASC ? (kk ? [kk] : HAS).map((k) => [k, price(k)]).filter(([, p]) => p && p.unit > 0) : [];
    const range = N ? `${N === 1 ? '' : '1–'}${N} ${now.toLocaleDateString(LOCALE, { month: 'short' })}` : '';
    const FN = { elec: 'Electricity', gas: 'Gas' }, FC = { elec: ELEC, gas: GAS }, fuels = kk ? [kk] : HAS;
    const p3 = done.slice(-3), p3p = p3.map((m) => byM.get(mKey(m.t) - 12)).filter(Boolean), p12p = done.length >= 24 ? done.slice(-24, -12) : [];
    const yy = (t) => new Date(t).getFullYear(), my2 = (t) => new Date(t).toLocaleDateString(LOCALE, { month: 'short', year: '2-digit' });
    const spans = [[range, `${y} vs ${y - 1}`, thisM, N ? lyM : null], [p3.length === 3 ? `${mn(p3[0].t)}–${mn(p3[2].t)}` : '', p3.length === 3 ? `${yy(p3[2].t)} vs ${yy(p3[2].t) - 1}` : '', sum(p3), p3p.length === 3 ? sum(p3p) : null],
      [done.length >= 12 ? '12 months' : '', done.length >= 12 ? `${my2(done[done.length - 12].t)}–${my2(done[done.length - 1].t)}` : '', last12, p12p.length === 12 ? sum(p12p) : null]].filter(([l]) => l);
    const ln = (a, b, f, txt) => { const p = b ? pct(a[f], b[f]) : null; return `<span class="yv"><span class="mono">${txt(a[f])}</span><span class="delta ${p === null ? '' : p > 0 ? 'down' : 'up'}">${dl(p)}</span></span>`; };
    const cell = (a, b, k) => `<span class="ycell" title="${b ? `Year before ${Math.round(b[k])} ${U(k)}${HASC ? `, ${money(b[k + 'Cost'])}` : ''}` : 'No year before'}">${ln(a, b, k, (v) => `${Math.round(v)}<small class="muted"> ${U(k)}</small>`)}${HASC ? ln(a, b, k + 'Cost', (v) => money(v)) : ''}</span>`;
    const table = `<div class="ytable yt2" style="--n:${fuels.length}"><div class="yrow yh"><span></span>${fuels.map((k) => `<span>${FN[k]}</span>`).join('')}</div>${spans.map(([l, sub, a, b]) => `<div class="yrow"><span class="yp">${l}<small class="muted">${sub}</small></span>${fuels.map((k) => cell(a, b, k)).join('')}</div>`).join('')}</div>`;
    // Use and Cost charts. Both fuels: a line each. One fuel picked: that fuel against the year before (2 years shows two winters instead).
    const faint = (k) => `color-mix(in srgb, ${FC[k]} 40%, var(--panel))`, shift = (t) => { const x = new Date(t); x.setFullYear(x.getFullYear() + 1); return x.getTime(); };
    const hist = (cost, rng) => {
      const fk = (k) => (cost ? k + 'Cost' : k), vs = !!kk && rng !== '2y';
      if (rng === 'week' || rng === 'month') {
        const cur = allDays.slice(rng === 'week' ? -7 : -30), t0 = cur[0]?.t ?? 0, t1 = cur[cur.length - 1]?.t ?? 0;
        const prev = lyAll.map((r) => ({ ...r, t: shift(r.t) })).filter((r) => r.t >= t0 && r.t <= t1);
        const pts = (rows, k) => rows.filter((r) => r[fk(k)] !== undefined).map((r) => ({ t: r.t, v: r[fk(k)] }));
        return { s: fuels.flatMap((k) => [{ name: vs ? `${FN[k]}, last ${rng === 'week' ? '7' : '30'} days` : FN[k], color: FC[k], bold: true, pts: pts(cur, k) }, ...(vs ? [{ name: 'Year before', color: faint(k), pts: pts(prev, k) }] : [])]),
          lab: dm, tick: rng === 'week' ? (t) => new Date(t).toLocaleDateString(LOCALE, { weekday: 'short' }) : dm, ticks: rng === 'week' ? cur.map((r) => r.t) : cur.filter((r, i) => (cur.length - 1 - i) % 7 === 0).map((r) => r.t) };
      }
      const ms12 = done.slice(rng === 'year' ? -12 : -24);
      return { s: fuels.flatMap((k) => [{ name: FN[k], color: FC[k], bold: true, pts: ms12.map((m) => ({ t: m.t, v: m[fk(k)] ?? null })) }, ...(vs ? [{ name: 'Year before', color: faint(k), pts: ms12.map((m) => ({ t: m.t, v: byM.get(mKey(m.t) - 12)?.[fk(k)] ?? null })) }] : [])]),
        lab: my2, tick: rng === 'year' ? mn : my2, ticks: ms12.filter((m, i) => (ms12.length - 1 - i) % 3 === 0).map((m) => m.t) };
    };
    const chart = (cost) => {
      const prop = cost ? '_erc' : '_eru', rng = this[prop] || 'month', h = hist(cost, rng), bars = rng === 'year' || rng === '2y', ms = done.slice(rng === 'year' ? -12 : -24);
      return `<section class="panel ehist">${this._head(cost ? 'mdi:cash' : 'mdi:lightning-bolt-outline', cost ? 'Cost' : 'Use', this._seg([['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['2y', '2 years']], rng, (k) => { this[prop] = k; this._animUntil = Date.now() + 2600; this._render(); }), cost ? { info: 'Costs come from the price set for each source in Home Assistant\'s Energy settings.' } : {})}
        <div class="season one">${kk !== 'gas' && EN.elec.length ? peak('elec', rng, cost) : ''}${kk !== 'elec' && EN.gas.length ? peak('gas', rng, cost) : ''}</div>
        ${bars ? this._pills(ms.map((m) => { const py = byM.get(mKey(m.t) - 12), f = (k) => (cost ? k + 'Cost' : k); return { t: m.t, elec: m[f('elec')] || 0, gas: m[f('gas')] || 0, ref: py ? fuels.reduce((a, k) => a + (py[f(k)] || 0), 0) : 0 }; }), { w: 600, h: 150, keys: fuels, colors: fuels.map((k) => FC[k]), names: fuels.map((k) => FN[k]), stack: true, label: rng === 'year' ? mn : my2, every: rng === 'year' ? 1 : 3, fmt: cost ? (v) => money(v) : (v) => `${Math.round(v)}`, unit: cost ? '' : ` ${kk ? U(kk) : U('elec') === U('gas') || HAS.length < 2 ? U(HAS[0]) : ''}` }) + `<div class="legend">${fuels.map((k) => `<span class="lg"><i style="background:${FC[k]}"></i>${FN[k]}</span>`).join('')}</div>`
          : this._lines(h.s, { w: 600, h: 170, key: cost ? 'ecost' : 'euse', fmt: cost ? (v) => money(v) : (v) => `${Math.round(v)} ${kk ? U(kk) : U('elec') === U('gas') || HAS.length < 2 ? U(HAS[0]) : ''}`, lab: h.lab, ticks: h.ticks, tick: h.tick, cls: 'short', edges: true })}</section>`;
    };
    return `
    <section class="panel hero ehero">${this._head('mdi:lightning-bolt-outline', 'This month', `<div class="hbtns">${fuelSeg}${this._go('open', () => this._nav('/energy'), 'Open the Energy dashboard')}</div>`)}
      <div class="eh-grid ${prices.length ? '' : 'no-pr'}">
        <div class="eh-a">
        <h1>${!this._loadedAt ? 'Loading…' : yoy === null ? 'No comparison<br>yet this month' : `${fname}${yoy <= 0 ? `${Math.abs(yoy)}% less` : `${yoy}% more`} than<br>this time last year`}</h1>
        ${wx}${viz}</div>
        <div class="eh-b"><div class="eyebrow">Against the same time a year before</div>
          ${table}
</div>
        ${prices.length ? `<div class="eh-c"><div class="eyebrow">${prices.length && prices[0][1].from < new Date(y, Math.floor(mo / 3) * 3, 1).getTime() ? 'Last quarter\'s prices' : 'Prices now'}</div>
          ${prices.length ? `<div class="prices">${prices.map(([k, p]) => `<div class="price"><ha-icon icon="${k === 'elec' ? 'mdi:flash' : 'mdi:fire'}" style="color:${k === 'elec' ? ELEC : GAS}"></ha-icon><div><b class="mono">${rate(p.unit)}</b><span class="muted small"> per ${esc(U(k))}</span><div class="muted small">${k === 'elec' ? 'Electricity' : 'Gas'}${p.standing > 0.001 ? ` · ${rate(p.standing)} a day` : ''}</div>${p.prev ? `<div class="small">${((v) => `<span class="${v > 0 ? 'bad-t' : ''}">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%</span>`)((p.unit / p.prev.unit - 1) * 100)}<span class="muted"> since ${new Date(p.from).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' })}, was ${rate(p.prev.unit)}</span></div>` : ''}</div></div>`).join('')}</div>` : ''}
</div>` : ''}
      </div></section>
      <div class="${HASC ? 'grid2' : ''}">${chart(false)}${HASC ? chart(true) : ''}</div>`;
  }


  _pageSecurity() {
    const s = ALARM ? this._st(ALARM) : null, alarm = s?.state || 'unknown', armed = alarm.startsWith('armed');
    const home = PEOPLE.filter((p) => this._isHome(p)).map(([n]) => n);
    const chime = BELL ? this._st(BELL) : null, watch = () => { if (DOOR_CAM) this._openCam(DOOR_CAM); };
    const dayOf = (t) => { const d0 = new Date().setHours(0, 0, 0, 0); return t >= d0 ? 'Today' : t >= d0 - 864e5 ? 'Yesterday' : new Date(t).toLocaleDateString(LOCALE, { weekday: 'long' }); };
    const nm = (id) => this._hass.states[id]?.attributes.friendly_name || id;
    const sensors = [...new Set([DOOR, ...SEC_SENSORS].filter(Boolean))].map((id) => { const w = SEC_WORD[this._hass.states[id]?.attributes.device_class] || ['mdi:eye-outline', 'On', 'Off'];
      return [id, nm(id), w[0], (v) => (gone(v) ? 'Offline' : v === 'on' ? w[1] : w[2]), (v) => (gone(v) ? false : v !== 'on')]; });
    const label = { ...(ALARM ? { [ALARM]: 'Alarm' } : {}), ...(DOOR ? { [DOOR]: nm(DOOR) } : {}), ...(BELL ? { [BELL]: 'Doorbell' } : {}) };
    const when = (e) => (CAM_EV[e.entity_id] ? camWord(e.attributes?.event_type) : e.entity_id === BELL ? 'Rang' : e.entity_id.startsWith('person.') ? (e.state === 'home' ? 'Arrived home' : e.state === 'not_home' ? 'Left' : `At ${e.state}`) :
      e.entity_id === DOOR ? (e.state === 'on' ? 'Opened' : 'Closed') : e.entity_id === ALARM && MODE_WORD[e.state] ? MODE_WORD[e.state] : ((t) => t.charAt(0).toUpperCase() + t.slice(1))(String(e.state).replace(/_/g, ' ')));
    const sens = sensors.map(([id, n, i, f, ok]) => { const v = this._st(id)?.state; return this._check(i, n, f(v), ok(v) ? true : armed || gone(v) ? false : null, () => this._more(id)); }).join('')
      + (PEOPLE.length ? this._check('mdi:account-multiple', 'People', home.length === PEOPLE.length ? (PEOPLE.length === 1 ? `${home[0]} home` : 'Everyone home') : home.length ? `${home.join(', ')} home` : 'Nobody home', home.length ? true : null) : '')
      + (BELL ? this._check('mdi:bell-outline', 'Doorbell', chime && !gone(chime.state) ? `Rang ${rel(chime.state)}` : 'No rings', undefined, watch) : '');
    return `
    <div class="cols sec"><div class="vstack">
    <section class="panel salarm">${this._head(ALARM ? 'mdi:shield-home' : 'mdi:shield-outline', ALARM ? 'Alarm' : 'Sensors')}
        ${ALARM ? this._modeSeg() : ''}
        ${s?.attributes.code_format ? '<div class="muted tiny pad">Choosing a mode opens the keypad</div>' : ''}
        <div class="grid-checks">${sens}</div></section>
      <section class="panel seccnt">${this._head('mdi:counter', 'Last 48 hours')}<div class="afoot">${[[DOOR, 'mdi:door-open', 'Door opens', (e) => e.state === 'on'], [BELL, 'mdi:bell-outline', 'Doorbell rings', () => true], [Object.keys(CAM_EV), 'mdi:account-eye-outline', 'People on camera', (e) => /person/.test(e.attributes?.event_type)], [ALARM, 'mdi:shield-outline', 'Alarm changes', () => true]].filter(([id]) => id?.length).map(([id, ic, l, ok]) => {
          const ids = [].concat(id), n = this._data.log ? this._data.log.filter((e) => ids.includes(e.entity_id) && ok(e)).length : '–'; return `<button class="atile" ${this._a(() => this._logbook(ids, 48))}><ha-icon icon="${ic}"></ha-icon><b class="mono">${n}</b><span class="muted small">${l}</span></button>`; }).join('')}</div></section></div>
      <section class="panel">${this._head('mdi:history', 'Activity', '', { count: this._data.log ? this._data.log.length : null, all: ['log', () => this._logbook(LOG_IDS(), 48), 'Activity log'] })}
        <div class="timeline scroll fill">${(this._data.log || []).slice(0, 200).map((e, k, all) => { const t = ms(e.when), dh = !k || dayOf(t) !== dayOf(ms(all[k - 1].when)), cam = CAM_EV[e.entity_id];
          return `${dh ? `<div class="eyebrow tday">${dayOf(t)}</div>` : ''}<button class="ev" ${this._a(cam ? () => this._openCam(cam) : e.entity_id === BELL && DOOR_CAM ? watch : () => this._more(e.entity_id))}><span class="t mono">${hhmm(t)}</span><span class="dot ${e.entity_id !== ALARM ? '' : e.state === 'triggered' ? 'live' : 'accent'}"></span>
          <span class="evl ${e.entity_id === ALARM && e.state === 'triggered' ? 'trig' : ''}"><span class="h3">${esc(when(e))}</span><span class="muted small ellip">${esc((cam && CAMERAS.find(([id]) => id === cam)?.[1]) || (e.entity_id === ALARM ? '' : label[e.entity_id] || e.name) || '')}</span></span></button>`; }).join('') || `<div class="muted small">${this._data.log ? 'No activity in the last 48 hours' : 'Loading…'}</div>`}</div></section></div>`;
  }

  _pageRoom(key) {
    const r = ROOMS[key], a = AREAS.find((x) => x.view === key), st = (id) => this._st(id);
    this._hc = a.color;
    const tv = num(st(a.temp)?.state), hu = num(st(a.hum)?.state);
    const lamps = this._areaLights(r.area).map((id) => [id, this._name(id)]), lightsOn = lamps.filter(([id]) => this._on(id)).length;
    const lt = LEVELS.temp(tv), lh = LEVELS.hum(hu);
    const co = a.co2 ? num(st(a.co2)?.state) : null;
    const vals = [...(a.temp ? [[a.temp, tv !== null ? `${tv.toFixed(1)}°` : '–', lt, 'mdi:thermometer', 'Temperature']] : []), ...(a.hum ? [[a.hum, hu !== null ? `${Math.round(hu)}%` : '–', lh, 'mdi:water-percent', 'Humidity']] : []),
      ...(a.co2 ? [[a.co2, co !== null ? `${Math.round(co)} ppm` : '–', LEVELS.co2(co), 'mdi:molecule-co2', 'CO₂']] : [])];
    const cv = (r.covers || []).length ? this._coversPill(r.covers.map(([id]) => id)) : '';
    const mp = r.media.filter(([id]) => !TVISH(id, this._hass.states[id])).filter(([id]) => { const m = st(id); return m && !this._tvEcho(id) && m.state === 'playing'; }).map(([id, n]) => { const m = st(id), t = [m.attributes.media_artist, m.attributes.media_title].filter(Boolean).join(' - ');
      return `<button class="rt-v mp" aria-label="${esc(n)}${t ? `: ${esc(t)}` : ''}" title="${esc(n)}${t ? ` · ${esc(t)}` : ''}" ${this._a(() => this._more(id))}><ha-icon icon="${m.state === 'playing' ? 'mdi:play' : 'mdi:pause'}"></ha-icon><span class="ellip mq"><span>${esc(t || n)}</span></span></button>`; }).join('');
    const back = () => { if (PUSHED) { PUSHED = false; history.back(); } else this._nav(link('home'), true); };
    const glance = `<section class="rtitle">${this._bareHeader() ? `<button class="back" aria-label="Back" ${this._a(back)}><ha-icon icon="mdi:chevron-left"></ha-icon></button>` : ''}<ha-icon class="rt-ico" icon="${a.icon}" style="color:${a.color}"></ha-icon><div class="grow min0"><div class="h1 ellip" role="heading" aria-level="1">${esc(a.name)}</div></div>
      <div class="rt-vals">${mp}${vals.map(([id, v, l, ic, nm, old = this._stale(id)]) => `<button class="rt-v" aria-label="${nm} ${v}${old ? `, last reported ${rel(old)}` : ''}" title="${nm} · hold for history" ${this._a(() => this._more(id))} data-hold="${this._act(() => this._hist([id]))}"><ha-icon icon="${ic}"></ha-icon><span class="mono" style="color:${old ? 'var(--muted)' : l && l.tone !== 'ok' ? `color-mix(in oklab,${l.color},var(--text) var(--tm))` : 'inherit'}">${v}</span>${old ? `<span class="muted small">${rel(old)}</span>` : ''}</button>`).join('')}${cv}</div></section>`;
    return `${glance}
      ${(() => {
        const panels = [
          lamps.length && ['lights', 90 + 48 * lamps.length, `<section class="panel">${this._head('mdi:lightbulb-outline', lamps.length > 1 ? 'Lights' : 'Light', lamps.length > 1 && lightsOn ? `<div class="hbtns"><button class="chip" ${this._a(() => this._do(lamps.map(([id]) => id).filter((id) => this._on(id)), false, 'light'))}>All off</button></div>` : '')}
          <div class="stack">${lamps.map(([id, n]) => this._lightRow(id, n)).join('')}</div></section>`],
          (r.fans || []).length && ['fans', 110 + 70 * Math.ceil(r.fans.length / 2), `<section class="panel">${this._head('mdi:fan', 'Fans')}<div class="stack pair">${r.fans.map(([id, n]) => this._fanRow(id, n)).join('')}</div></section>`],
          r.media.some(([id]) => TVISH(id, this._hass.states[id])) && ['media', 170, `<section class="panel">${this._head('mdi:television', 'Screens')}<div class="stack pair">${r.media.filter(([id]) => TVISH(id, this._hass.states[id])).map(([id, n, c]) => this._mediaRow(id, n, c)).join('')}</div></section>`],
          r.covers.length > 1 && ['covers', 90 + 70 * r.covers.length, `<section class="panel">${this._head('mdi:curtains', 'Curtains and blinds')}<div class="stack">${r.covers.map(([id, n]) => this._coverRow(id, n)).join('')}</div></section>`],
          r.covers.length === 1 && ['covers', 160, `<section class="panel">${this._head('mdi:curtains', 'Curtains and blinds')}<div class="stack">${r.covers.map(([id, n]) => this._coverRow(id, n)).join('')}</div></section>`],
          r.media.some(([id]) => !TVISH(id, this._hass.states[id])) && ['speakers', 170, `<section class="panel">${this._head('mdi:speaker', 'Speakers')}<div class="stack pair">${r.media.filter(([id]) => !TVISH(id, this._hass.states[id])).map(([id, n, c]) => this._mediaRow(id, n, c)).join('')}</div></section>`],
          r.camera && ['cam', 440, `<section class="panel cam-last">${this._head('mdi:cctv', 'Camera')}${this._camTile(r.camera, a.name)}</section>`],
        ].filter(Boolean);
        this._panels = panels.map(([k, h]) => [k, h]); if (!this._lay) this._lay = this._split();
        const html = Object.fromEntries(panels.map(([k, , x]) => [k, x ? x.replace('<section ', `<section data-p="${k}" `) : '<div class="slot"></div>']));
        const cols = this._lay.split('|').map((c) => (c ? c.split(',').map((k) => html[k]) : []));
        return `<div class="masonry">${cols.map((c) => `<div class="vstack">${c.join('')}</div>`).join('')}</div>`;
      })()}
`;
  }

  // Batteries under battery_low (15% by default), devices fully unavailable for 3 h, pending updates. Phones and watches
  // (the Companion app) are left out: their batteries and Wi-Fi drops are not house problems.
  _health() {
    if (this._hlS === this._hass.states && Date.now() - this._hlT < 6e4) return this._hl;
    const S = this._hass.states, D = this._hass.devices || {}, dn = (d) => D[d]?.name_by_user || D[d]?.name || d;
    const ex = BAT_IGNORE, mob = (id) => this._hass.entities?.[id]?.platform === 'mobile_app';
    const bat = Object.values(S).filter((x) => x.attributes.device_class === 'battery' && !ex.includes(x.entity_id) && !mob(x.entity_id)
      && (x.entity_id.startsWith('sensor.') ? (num(x.state) ?? 101) < BAT_LOW : x.entity_id.startsWith('binary_sensor.') && x.state === 'on'))
      .map((x) => ({ id: x.entity_id, n: (x.attributes.friendly_name || x.entity_id).replace(/ Battery$/, ''), v: x.entity_id.startsWith('sensor.') ? `${Math.round(num(x.state))}%` : 'Low' }));
    const prim = new Set(['sensor', 'binary_sensor', 'light', 'cover', 'fan', 'lock', 'climate', 'switch', 'vacuum', 'media_player', 'humidifier', 'water_heater', 'valve', 'siren']), byDev = {};
    for (const e of Object.values(this._hass.entities || {})) if (e.device_id && S[e.entity_id] && prim.has(e.entity_id.split('.')[0])) (byDev[e.device_id] = byDev[e.device_id] || []).push(S[e.entity_id]);
    // The earliest last_changed is the last restart. It restarts the 3 h clock, so devices offline since then are listed apart.
    const boot = ms(Object.values(S).reduce((a, x) => (x.last_changed < a ? x.last_changed : a), '9')), newest = (l) => Math.max(...l.map((x) => ms(x.last_changed)));
    const dead = Object.entries(byDev).filter(([, l]) => !l.some((x) => mob(x.entity_id) || OFF_IGNORE.includes(x.entity_id)) && l.some((x) => x.state === 'unavailable')
      && l.every((x) => ['unavailable', 'unknown'].includes(x.state))), row = (v) => ([d, l]) => ({ id: l[0].entity_id, n: dn(d), v });
    const off = dead.filter(([, l]) => Date.now() - newest(l) > 108e5).map(row('Offline'));
    const wait = dead.filter(([, l]) => Date.now() - newest(l) <= 108e5 && newest(l) < boot + 3e5).map(row('Offline since restart'));
    const upd = Object.values(S).filter((x) => x.entity_id.startsWith('update.') && x.state === 'on').map((x) => ({ id: x.entity_id, n: x.attributes.title || x.attributes.friendly_name, v: x.attributes.latest_version || 'Update' }));
    this._hlS = S; this._hlT = Date.now(); this._hl = { bat, off, wait, upd, boot };
    return this._hl;
  }
  _pageReport() {
    const h = this._health(), admin = !!this._hass.user?.is_admin;
    const autos = Object.values(this._hass.states).filter((x) => x.entity_id.startsWith('automation.'));
    const lt = (x) => (x.attributes.last_triggered ? ms(x.attributes.last_triggered) : null), nm = (x) => x.attributes.friendly_name || x.entity_id;
    const recent = autos.filter((x) => lt(x) && Date.now() - lt(x) < 864e5).sort((p, q) => lt(q) - lt(p));
    const idle = autos.filter((x) => x.state === 'on' && (!lt(x) || Date.now() - lt(x) > 6048e5)).sort((p, q) => nm(p).localeCompare(nm(q)));
    const off = autos.filter((x) => x.state === 'off').sort((p, q) => nm(p).localeCompare(nm(q)));
    // Log errors since the last restart, grouped by logger (admins only: the log is admin-only in Home Assistant).
    const logs = Object.values((this._data.logs || []).reduce((g, e) => { const k = e.name, o = g[k] || (g[k] = { n: k.replace(/^homeassistant\.components\./, ''), c: 0, t: 0, m: '' });
      o.c += e.count || 1; if (e.timestamp * 1000 > o.t) { o.t = e.timestamp * 1000; o.m = (e.message || [])[0] || ''; } return g; }, {})).sort((x, y) => y.t - x.t);
    const cnt = (l) => (l.length ? `${l.length}` : 'None');
    const att = [...h.bat.map((x) => ['mdi:battery-alert-variant-outline', x]), ...[...h.off, ...h.wait].map((x) => ['mdi:lan-disconnect', x]), ...h.upd.map((x) => ['mdi:package-up', x])];
    const orow = (x, sub) => `<button class="orow" ${this._a(() => this._more(x.entity_id))}><span class="ellip">${esc(nm(x))}</span><span class="muted small">${sub}</span></button>`;
    // Everything at zero: one line says so instead of four tiles saying None.
    const clear = !h.bat.length && !h.off.length && !h.wait.length && !h.upd.length && (!admin || (this._data.logs && !logs.length));
    return `${clear ? this._glance([['mdi:check-circle-outline', 'All clear', `No low batteries, offline devices${admin ? ', updates or log errors' : ' or updates'}`, 'ok']]) : this._glance([
        ['mdi:battery-alert-variant-outline', cnt(h.bat), 'Low batteries', h.bat.length ? 'bad' : 'ok', h.bat.length ? () => this._jump('att') : null],
        h.wait.length && !h.off.length ? ['mdi:lan-disconnect', `${h.wait.length}`, 'Offline since restart', 'mid', () => this._jump('att')]
          : ['mdi:lan-disconnect', cnt(h.off), 'Offline devices', h.off.length ? 'bad' : 'ok', h.off.length ? () => this._jump('att') : null],
        ['mdi:package-up', cnt(h.upd), 'Updates', h.upd.length ? 'mid' : 'ok', h.upd.length ? () => this._jump('att') : null],
        admin ? ['mdi:text-box-remove-outline', !this._data.logs ? '–' : logs.length ? `${logs.reduce((n, x) => n + x.c, 0)}` : 'None', 'Log errors', logs.length ? 'mid' : 'ok', logs.length ? () => this._jump('logs') : null]
          : ['mdi:robot-outline', `${recent.length}`, 'Automations run, 24 h', '', null],
      ])}
    ${att.length ? `<section class="panel" data-p="att">${this._head('mdi:alert-outline', 'Needs attention')}<div class="grid-checks">${att.map(([i, x]) => this._check(i, x.n, x.v, undefined, () => this._more(x.id))).join('')}</div></section>` : ''}
    ${logs.length ? `<section class="panel" data-p="logs">${this._head('mdi:text-box-remove-outline', 'Log errors', this._go('log', () => this._nav('/config/logs'), 'Home Assistant logs'))}<div class="stack">${logs.slice(0, 8).map((x) => `<div class="logrow"><div class="h3 ellip">${esc(x.n)}</div><span class="muted small">${x.c}× · ${rel(x.t)}</span><div class="muted tiny ellip">${esc(x.m)}</div></div>`).join('')}</div></section>` : ''}
    <div class="cols auto">
      <section class="panel">${this._head('mdi:robot-outline', 'Automations, last 24 h', '', { count: recent.length || null, all: admin ? ['settings', () => this._nav('/config/automation/dashboard'), 'Automations in Settings'] : null })}
        <div class="stack">${recent.slice(0, 12).map((x) => orow(x, rel(lt(x)))).join('') || '<span class="muted small">None ran</span>'}</div>${recent.length > 12 ? `<div class="muted small pad">and ${recent.length - 12} more</div>` : ''}</section>
      <section class="panel">${this._head('mdi:sleep', 'Quiet automations', '', { count: (idle.length + off.length) || null })}
        <div class="eyebrow">Didn't run in 7 days</div>
        <div class="stack">${idle.map((x) => orow(x, lt(x) ? 'last ' + rel(lt(x)) : 'never')).join('') || '<span class="muted small">None</span>'}</div>
        ${off.length ? `<div class="eyebrow pad">Turned off</div><div class="stack">${off.map((x) => orow(x, 'off')).join('')}</div>` : ''}</section>
    </div>`;
  }

  // Two-column split of the room panels from fixed size estimates, so it never changes while the page is open:
  // a moved panel would shift the camera and restart its stream. Tries every split (at most 8 panels) and keeps the most even
  // one; panels keep their order within a column and the first one (Lights) stays top left.
  _split() {
    const P = this._panels; let best = null;
    for (let m = 0; m < 1 << P.length; m += 2) { const h = [0, 0]; P.forEach(([, x], i) => { h[(m >> i) & 1] += x + 12; }); const sc = Math.max(...h); if (!best || sc < best.sc) best = { sc, m }; }
    const cols = [[], []]; P.forEach(([k], i) => cols[(best.m >> i) & 1].push(k));
    return cols.map((c) => c.join()).join('|');
  }
  _render() {
    if (!this._hass || this._busy) return;
    configure(this._hass, this._config || {});
    const pk = this._pageKey();
    if (pk !== this._page) { // a room opened inside this view, or back to the view's own page
      this._save(); this._page = pk; this._lay = null; this._roomsOpen = false; this._sheet = null;
      const c = CACHE.get(pk); Object.assign(this, { _data: c?.data || {}, _loadedAt: c?.at || 0 });
      this._first = false; this._enterUntil = 0; this._animUntil = 0; this._fadeNext = true; window.scrollTo(0, 0); setTimeout(() => this._maybeLoad(6e4));
    }
    this._acts = []; this._hov = []; this._hc = null; this._watch = new Set(); this._gid = 0;
    const p = this._page;
    let body;
    try {
      body = p === 'home' ? this._pageHome() : p === 'climate' ? this._pageSensors() : p === 'energy' ? this._pageEnergy()
        : p === 'security' ? this._pageSecurity() : p === 'system' ? this._pageReport()
        : ROOMS[p] ? this._pageRoom(p) : `<section class="panel">Unknown page ${esc(p)}</section>`;
    } catch (e) { console.error('spacefox:', e); body = `<section class="panel">Something went wrong drawing this page: ${esc(e.message)}</section>`; }
    this.style.setProperty('--rc', this._hc || ACCENT);
    if (!this._wrap) { this.shadowRoot.innerHTML = `${SHEET ? '' : `<style>${CSS}
</style>`}<div class="wrap"></div>`; this._wrap = this.shadowRoot.querySelector('.wrap'); }
    const t = document.createElement('template');
    t.innerHTML = `<div class="wrap ${Date.now() < (this._animUntil || 0) ? 'anim' : ''} ${Date.now() < (this._enterUntil || 0) ? 'enter' : ''}"><div class="slot">${this._data.error ? `<div class="note warn" role="status" title="${esc(this._data.error)}"><ha-icon icon="mdi:alert-outline"></ha-icon><span class="grow">History did not load. Trying again at ${hhmm(this._data.retry)}</span><button class="chip" ${this._a(() => { clearTimeout(this._retryT); this._maybeLoad(0); })}>Retry</button></div>` : ''}</div>${body}<div class="slot">${this._sheetHtml()}</div>${this._navBar()}</div>`;
    morph(this._wrap, t.content.firstElementChild);
    if (this._fadeNext) { // a quick fade on arriving at a page; the menu bar stays still
      this._fadeNext = false;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) for (const el of this._wrap.children) if (!el.matches('.slot,.nav')) el.animate([{ opacity: 0 }, { opacity: 1 }], 180);
    }
    if (this._wrap.classList.contains('enter')) this._order();
    this.shadowRoot.querySelectorAll('input[type=range]').forEach((r) => this._fill(r));
    this.shadowRoot.querySelectorAll('[data-a]:not(button):not(.sheet-bg)').forEach((el) => { el.setAttribute('role', 'button'); el.tabIndex = 0; });
    // An open sheet is modal: the page behind it takes no focus or taps and does not scroll (the next render clears inert).
    // A song title too long for its pill scrolls to its end and back; the distance is re-measured each render.
    this._dlFit();
    for (const m of this.shadowRoot.querySelectorAll('.mq')) { const d = m.firstElementChild.scrollWidth - m.clientWidth; const on = d > 4; m.classList.toggle('run', on); if (on) { m.style.setProperty('--mq', `-${d}px`); m.style.setProperty('--mqt', `${Math.max(6, d / 25 + 4)}s`); } }
    const modal = !!this._sheet && ['home', 'security'].includes(p);
    if (modal) for (const el of this._wrap.children) if (!el.querySelector('.sheet')) el.inert = true;
    if (modal !== !!this._locked) { this._locked = modal; if (modal) document.documentElement.style.overflow = 'hidden'; else document.documentElement.style.removeProperty('overflow'); }
    this.shadowRoot.querySelectorAll('[data-k]').forEach((ph) => { const el = this._cards.get(ph.dataset.k); if (el && el.parentNode !== ph) ph.replaceChildren(el); });
    for (const id of this._watch) this._prev[id] = this._hass.states[id];
    if (SCROLL && SCROLL.page === p) { const k = SCROLL.key; SCROLL = null; setTimeout(() => this._jump(k), 200); }
  }
  // Scroll to a panel on this page and outline it briefly in the page colour.
  _jump(k) {
    const el = this.shadowRoot.querySelector(`[data-p="${k}"]`); if (!el) return;
    const rm = matchMedia('(prefers-reduced-motion: reduce)').matches, c = getComputedStyle(this).getPropertyValue('--rc').trim() || '#ffb59e';
    el.scrollIntoView({ behavior: rm ? 'auto' : 'smooth', block: 'start' });
    if (!rm) el.animate([{ boxShadow: `0 0 0 2px ${c}` }, { boxShadow: '0 0 0 2px transparent' }], { duration: 1800, easing: 'ease-out' });
  }
}

const CSS = `
/* Tokens. Three type sizes (title, text, info), one gap, two radii. Neutral grey surfaces, pastel accents.
   Every colour is a token: the light theme overrides tokens only. Contrast checked (WCAG): text 4.5:1, marks 3:1, both themes. */
:host{display:block;container:sf/inline-size;background:var(--bg);min-height:calc(100vh - var(--header-height, 56px));min-height:calc(100dvh - var(--header-height, 56px));color-scheme:dark;font-family:system-ui,Roboto,"Segoe UI",sans-serif;color:var(--text)}
:host([data-theme=light]){color-scheme:light;--bg:#e4e6e9;--panel:#f8f9fa;--panel2:#eef0f2;--panel3:#e0e3e7;--line:#d0d4d9;--text:#1b1c1e;--muted:#55595f;--faint:#676b71;--on:#fbfbfc;--accent:#bf410f;--bad:#d55665;--mid:#bf7200;--lamp:#a38900;--p-work:#009aaf;--p-away:#9e805e;--tm:32%;--nk:2.6;--prev:#80858c;--c-1:#8f6edb;--c-2:#009c80;--c-3:#008cdf;--c-4:#c35aa4;--scrim:rgba(20,22,25,.35);--elec:#7b8500;--gas:#9a4cc6;--cost:#009b95;--blu:#587bd3;--hot:#d55665;--warn:#bf7200;--cool:#548bc0;--cold:#587bd3;--good:#309f47;--moon:#638bd5;--inv:#2e3034;--on-inv:#f4f5f6;--inv-muted:#aeb0b3;--tip-ring:rgba(255,255,255,.8);--hover:rgba(27,28,30,.05);--elev:0 1px 3px rgba(20,22,25,.08);--shadow-nav:0 4px 16px rgba(20,22,25,.12);--shadow-pop:0 8px 24px rgba(20,22,25,.14);--shadow-tip:0 4px 14px rgba(20,22,25,.18)}
*{box-sizing:border-box}
button{all:unset;cursor:pointer;box-sizing:border-box}
button,[role=button]{transition:transform .15s,background .2s,color .2s,filter .2s}
/* Page and cards */
.wrap{padding:24px 24px 110px;display:flex;flex-direction:column;gap:var(--gap);font-variant-numeric:tabular-nums;background:var(--bg)}
.panel{background:var(--panel);border-radius:var(--r);padding:18px;position:relative;overflow:hidden;display:block;min-width:0;container-type:inline-size}
.stack.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch}
.stack.pair>:last-child:nth-child(odd){grid-column:1/-1}
@container (max-width:520px){
  .stack.pair{grid-template-columns:minmax(0,1fr)}
}
.cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--gap)}
.cols.sec{align-items:stretch}
.cols.sec>.panel{display:flex;flex-direction:column}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:var(--gap)}
.rooms{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--gap);align-items:start}
.masonry{display:grid;grid-template-columns:1fr 1fr;gap:var(--gap);align-items:stretch}
.vstack>.panel:last-child{flex:1 1 auto;display:flex;flex-direction:column}
.vstack>.panel:last-child:not(.cam-last)>.head+*{margin-top:auto}
.vstack>.panel:last-child:not(.cam-last)>:last-child{margin-bottom:auto}
.vstack>.cam-last.cam-last:last-child{flex:0 0 auto}
.vstack{display:flex;flex-direction:column;gap:var(--gap);min-width:0}
/* Type */
h1{font-weight:600;font-size:var(--fs-t);line-height:1.3;margin:0 0 16px}
.h1{font-size:var(--fs-t);font-weight:600}
.h2{font-size:var(--fs-b);font-weight:600}
.h3{font-size:var(--fs-b);font-weight:600}
.eyebrow{font-size:var(--fs-s);color:var(--muted);margin-bottom:6px}
.muted{color:var(--muted)}
.small,.tiny{font-size:var(--fs-s)}
.pad{margin-top:12px}
.mono{font-weight:400}
.ellip{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.min0{min-width:0}
.grow{flex:1;min-width:0}
/* Card titles: coloured icon inline, no background */
.head{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.hico{--mdc-icon-size:22px;flex:none}
.rname{display:flex;align-items:center;gap:10px;font-size:var(--fs-b);font-weight:600;min-width:0}
.rname ha-icon{--mdc-icon-size:22px;color:var(--c);flex:none}
.room-head{display:flex;justify-content:space-between;align-items:center;gap:10px}
.room-head .sub{margin:4px 0 0 32px}
/* Glance strip: tonal tiles, coloured by tone; neutral tiles take the page colour on the icon */
.glance{display:flex;gap:var(--gap);overflow-x:auto;scrollbar-width:none;padding:2px}
.glance::-webkit-scrollbar{display:none}
.gx{flex:1 1 0;min-width:150px;display:flex;align-items:center;gap:12px;background:var(--panel);border-radius:var(--r);padding:12px 16px}
.gx.ok{--t:var(--good)}
.gx.bad{--t:var(--bad)}
.gx.mid,.gx.warm{--t:var(--mid)}
.gx.bad .gl-v,.gx.mid .gl-v,.gx.warm .gl-v{color:color-mix(in oklab,var(--t),var(--text) var(--tm))}
.gl-ico{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;flex:none;color:var(--t);background:color-mix(in srgb,var(--t) 20%,var(--panel))}
.gl-ico ha-icon{--mdc-icon-size:18px}
.gl-ico.ring{background:radial-gradient(closest-side,color-mix(in srgb,var(--t) 20%,var(--panel)) 80%,transparent 82%),conic-gradient(var(--t) var(--p),var(--panel3) 0)}
.gl-txt{display:flex;flex-direction:column;min-width:0}
.gl-v{font-size:var(--fs-b);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gl-l{font-size:var(--fs-s);color:var(--muted);line-height:1.3}
.gx-spark{width:64px;height:24px;margin-left:auto;flex:none}
/* Home */
.hhero{display:grid;grid-template-columns:minmax(0,1fr) repeat(2,minmax(200px,260px));align-items:stretch;gap:8px}
.hh-l{grid-row:span 2}
.hh-l{min-width:0}
.hh-l .h2{margin-top:2px;font-size:var(--fs-t)}
.now{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.season.one{white-space:normal;flex-wrap:wrap;gap:2px 16px}
.info{display:inline-grid;place-items:center;width:18px;height:18px;margin-left:8px;border:1px solid var(--line);border-radius:50%;font-size:var(--fs-s);font-weight:600;line-height:1;color:var(--muted);vertical-align:middle;cursor:help}
.info:hover,.info:focus-visible{color:var(--text);border-color:var(--muted)}
.cband{fill:var(--good);fill-opacity:.06}
.dwsup{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.dws{display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;background:var(--panel2);text-align:left}
.dws ha-icon{--mdc-icon-size:18px;color:var(--muted)}
.dws .h3{flex:1}
.dws.warn,.dws.warn ha-icon{color:color-mix(in oklab,var(--mid),var(--text) var(--tm))}
.dws:hover{background:var(--panel3)}
.rt-v.mp{max-width:240px;font-size:var(--fs-b)}
.rt-v.mp ha-icon{--mdc-icon-size:18px;color:var(--muted)}
.dwh{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.dwstrip{display:flex;justify-content:space-between;gap:4px;margin-top:14px}
.dwd{display:flex;flex-direction:column;align-items:center;gap:4px;flex:1}
.dwd i{width:12px;height:12px;border-radius:50%;background:var(--panel3)}
.dwd.on i{background:var(--c-kitchen)}
.dwd b{font-weight:400;font-size:var(--fs-s);color:var(--muted)}
.onnow .nchip{color:var(--text)}
.onnow .nchip ha-icon{color:var(--muted)}
.onnow .nchip.al ha-icon{color:var(--t)}
.dwfacts{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:14px;color:var(--muted);font-size:var(--fs-s)}
.dwfacts span{display:inline-flex;align-items:center;gap:6px}
.dwfacts ha-icon{--mdc-icon-size:16px}
.dwdue{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.due{text-align:right}
.cring{width:44px;height:44px;flex:none}
.cr-t,.cr-a{fill:none;stroke-width:4}
.cr-t{stroke:var(--panel3)}
.cr-a{stroke-linecap:round}
.cring ha-icon{--mdc-icon-size:24px;display:block}
.nchip{--t:var(--muted);display:flex;align-items:center;gap:6px;min-height:36px;padding:5px 12px 5px 9px;border-radius:999px;background:var(--panel2);font-size:var(--fs-s)}
.nchip ha-icon{--mdc-icon-size:16px;color:var(--t)}
.nchip.ok{--t:var(--good)}
.nchip.mid{--t:var(--mid)}
.nchip.bad{--t:var(--bad)}
.hh-i{--t:var(--muted);display:flex;align-items:center;gap:12px;text-align:left;padding:10px 16px;border-radius:var(--r2);min-width:0;background:var(--panel2)}
.hh-i.ok{--t:var(--good)}
.hh-i.bad{--t:var(--bad)}
.hh-i.wx{--t:var(--muted)}
.hh-i>ha-icon{--mdc-icon-size:28px;flex:none;color:var(--t)}
.hh-i>div{display:flex;flex-direction:column;gap:2px}
.hh-i b{font-weight:600;font-size:var(--fs-b);white-space:nowrap}
.hh-i .small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hh-i.wx svg{flex:none;overflow:visible}
.room{display:flex;flex-direction:column;cursor:pointer}
.rm-vals{display:flex;gap:18px;flex-wrap:wrap}
.rv-ico{--mdc-icon-size:16px;color:var(--muted);margin-right:3px;vertical-align:2px}
/* Lights */
.lt-lamps{display:flex;gap:6px;flex-wrap:wrap}
.lamp{display:flex;align-items:center;gap:6px;padding:4px 10px 4px 8px;border-radius:999px;background:var(--panel2);font-size:var(--fs-s);color:var(--muted)}
.lamp i{width:9px;height:9px;border-radius:50%;background:var(--faint)}
.lamp small{font-size:var(--fs-s);opacity:.75}
.lamp.on{color:var(--text)}
.lamp.on i{background:var(--lamp)}
.hbtns{display:flex;gap:8px;align-items:center}
/* Sensors */
.sroom{display:flex;flex-direction:column}
.sr-vals{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:6px;margin:12px 0 14px}
.sr-mid{font-size:var(--fs-t);line-height:1;font-weight:400}
.sr-mid small{font-size:var(--fs-b);color:var(--muted);margin-left:2px}
.lvl{display:inline-block;font-size:var(--fs-s);padding:2px 8px;border-radius:999px;margin-top:6px;background:var(--panel2);color:var(--muted);white-space:nowrap}
.lvl.ok{color:color-mix(in oklab,var(--good),var(--text) var(--tm))}
.lvl.mid{color:color-mix(in oklab,var(--mid),var(--text) var(--tm))}
.lvl.bad{color:color-mix(in oklab,var(--bad),var(--text) var(--tm))}
/* Energy */
.hero{display:flex;flex-direction:column}
.ytable{display:flex;flex-direction:column;margin-top:4px}
.yt2 .yrow{grid-template-columns:minmax(0,1fr) repeat(var(--n),minmax(0,1.4fr))}
.ycell{display:flex;flex-direction:column;gap:6px;white-space:nowrap}
.yv{display:flex;align-items:center;justify-content:space-between;gap:8px}
.yp{display:flex;flex-direction:column;gap:2px}
.yp small,.yv small{font-size:var(--fs-s)}
.yt2 .yrow:not(.yh){padding:12px 0}
.yt2 .yrow.yh span,.yt2 .yrow.yh span:last-child{text-align:left}
@container (max-width:520px){
  .yv small{display:none}
  .yt2 .yrow{grid-template-columns:78px repeat(var(--n),minmax(0,1fr));gap:8px}
  .yv{gap:4px}
}
.vz .gauge{max-width:100%}
.yrow{display:grid;grid-template-columns:1.2fr 1fr 1fr 74px;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--line);font-size:var(--fs-b)}
.yrow:last-child{border:0}
.yrow .delta{justify-self:end}
.yrow.yh{font-size:var(--fs-s);color:var(--muted);padding:0 0 6px}
.yrow.yh span:last-child{text-align:right}
.delta{font-size:var(--fs-s);padding:4px 10px;border-radius:999px;background:var(--panel3);color:var(--muted);white-space:nowrap}
.delta.up{color:color-mix(in oklab,var(--good),var(--text) var(--tm))}
.delta.down{color:color-mix(in oklab,var(--bad),var(--text) var(--tm))}
.grid-checks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.timeline{display:flex;flex-direction:column}
.timeline.scroll{max-height:400px;overflow:auto;overscroll-behavior:contain;padding-right:6px}
.ev{display:flex;gap:14px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)}
.ev:last-child{border:0}
.ev .t{width:44px;color:var(--muted);font-size:var(--fs-s)}
.runrow{display:grid;grid-template-columns:200px 1fr 36px;gap:12px;align-items:center;min-height:34px;padding:0 8px;margin:0 -8px;border-radius:10px;text-align:left}
.runbar{display:block;position:relative;height:8px;background:var(--panel2);border-radius:8px;overflow:hidden}
.runbar span{position:absolute;left:0;top:0;height:100%;background:var(--muted);border-radius:8px}
.runbar .nc{background:var(--prev)}
/* Shared controls */
.row,.media,.check,.feed{background:var(--panel2);border-radius:var(--r2);padding:10px 12px}
.row{display:flex;gap:12px;align-items:center}
.row.on .tog{background:color-mix(in srgb,var(--lamp) 20%,var(--panel2));color:var(--lamp)}
.media{display:flex;flex-direction:column;gap:10px}
.media.on .ico,.media .cv{color:var(--rc);background:color-mix(in srgb,var(--rc) 20%,var(--panel2))}
.row-top{display:flex;gap:12px;align-items:center;min-width:0}
.who{display:flex;gap:12px;align-items:center}
.check{display:flex;gap:12px;align-items:center}
.pet-top{display:grid;grid-template-columns:auto 1fr;gap:14px;align-items:center;margin-bottom:12px}
.pet-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.ptile{background:var(--panel2);border-radius:var(--r2);padding:12px;display:flex;flex-direction:column;gap:10px;justify-content:space-between}
.pt-top{display:flex;gap:10px;align-items:center;min-width:0}
.ptile .chip{background:var(--panel3);align-self:flex-start}
.ptile.warn .h3{color:color-mix(in oklab,var(--mid),var(--text) var(--tm))}
.ptile.warn .ico{color:var(--mid);background:color-mix(in srgb,var(--mid) 18%,var(--panel2))}
@container (max-width:520px){
  .pet-grid{grid-template-columns:1fr}
  .ptile{flex-direction:row;align-items:center}
}
.ico{width:40px;height:40px;border-radius:12px;background:var(--panel3);display:grid;place-items:center;color:var(--muted);flex:none}
.ico ha-icon{--mdc-icon-size:18px}
.ico.round{border-radius:50%}
.tick{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:var(--fs-s);flex:none;background:var(--panel3);color:var(--muted)}
.tick.bad{background:var(--bad);color:var(--on)}
.tick.good{background:color-mix(in srgb,var(--good) 22%,var(--panel3));color:color-mix(in oklab,var(--good),var(--text) var(--tm))}
.stack{display:flex;flex-direction:column;gap:8px;min-width:0}
.split{display:grid;grid-template-columns:auto 1fr;gap:18px;align-items:center}
.stat{display:flex;gap:10px;align-items:center;min-width:0}
.ring{position:relative;display:grid;place-items:center;flex:none}
.ring svg{position:absolute;inset:0}
.ring-in{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;text-align:center}
.note{display:flex;gap:12px;align-items:center;background:var(--panel2);border-radius:var(--r2);padding:10px 14px;font-size:var(--fs-s);max-width:320px;margin-bottom:8px}
.note ha-icon{--mdc-icon-size:18px;color:var(--accent);flex:none}
.note.warn{max-width:none}
.note.warn ha-icon{color:var(--bad)}
.seg{display:flex;background:var(--panel2);border-radius:999px;padding:4px;gap:2px;font-size:var(--fs-s)}
.seg>*{flex:1;padding:8px 6px;border-radius:999px;color:var(--muted);text-align:center}
.head .seg{flex:none}
.head .seg>*{white-space:nowrap;padding:6px 12px}
.seg .sel{font-weight:600}
.cta{align-self:flex-start;margin-top:16px;background:color-mix(in srgb,var(--accent) 22%,var(--panel));color:color-mix(in oklab,var(--accent),var(--text) var(--tm));border-radius:999px;padding:10px 20px;font-size:var(--fs-s);font-weight:600}
.cta.ghost{background:transparent;border:1px solid var(--line);color:var(--muted)}
.chips{display:flex;gap:8px;flex-wrap:wrap}
.chip.arm,.cta.arm{background:color-mix(in srgb,var(--bad) 16%,var(--panel));color:color-mix(in oklab,var(--bad),var(--text) var(--tm));border-color:transparent}
.hint{display:flex;align-items:center;gap:10px;background:var(--panel);border-radius:var(--r);padding:8px 8px 8px 16px;font-size:var(--fs-s);color:var(--muted)}
.hint>ha-icon{--mdc-icon-size:18px;color:var(--rc)}
.chip{display:flex;gap:6px;align-items:center;background:var(--panel2);border-radius:999px;padding:7px 12px;font-size:var(--fs-s);color:var(--muted)}
.chip ha-icon{--mdc-icon-size:16px}
.chip.on{background:var(--panel2);color:var(--text)}
.sw{width:40px;height:24px;border-radius:999px;background:var(--panel3);position:relative;flex:none}
.sw::after{content:"";position:absolute;left:4px;top:4px;width:16px;height:16px;border-radius:50%;background:var(--faint);transition:transform .22s var(--ease),background-color .22s,width .12s var(--ease)}
.sw.on{background:var(--inv)}
.sw.on::after{transform:translateX(16px);background:var(--on-inv)}
.lrow .sw.on{background:var(--lamp)}
.lrow .sw.on::after,.rsw .sw.on::after{background:var(--on)}
input[type=range]{--sc:var(--inv);margin:0;background:none}
input[type=range]::-webkit-slider-runnable-track{height:8px;border-radius:4px;background:linear-gradient(90deg,var(--sc) var(--v,0%),var(--panel3) var(--v,0%))}
input[type=range]::-moz-range-track{height:8px;border-radius:4px;background:linear-gradient(90deg,var(--sc) var(--v,0%),var(--panel3) var(--v,0%))}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;margin-top:-6px;width:20px;height:20px;border-radius:50%;background:var(--sc);border:4px solid var(--panel2)}
input[type=range]::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:var(--sc);border:4px solid var(--panel2)}
input.mini{width:96px;--sc:var(--lamp)}
.slider{display:flex;gap:10px;align-items:center;color:var(--muted)}
.slider input{flex:1}
.slider .mono{min-width:36px;text-align:right}
.slider.idle{opacity:.4}
.slider.idle input{cursor:default}
.slider ha-icon{--mdc-icon-size:16px}
.mini-btns{display:flex;gap:6px}
.mini-btns button{width:38px;height:38px;border-radius:50%;background:var(--panel3);display:grid;place-items:center}
.mini-btns ha-icon{--mdc-icon-size:16px}
div.track{height:4px;background:var(--panel3);border-radius:4px}
div.track>div{height:100%;background:var(--inv);border-radius:4px}
select{background:var(--panel3);color:var(--text);border:0;border-radius:12px;padding:9px 40px 9px 12px;font:inherit;font-size:var(--fs-s);width:100%;appearance:none;-webkit-appearance:none;text-overflow:ellipsis}
/* own arrow: the browser's sits against the edge and ignores the padding */
.pick{position:relative}.pick>ha-icon{position:absolute;right:12px;top:50%;transform:translateY(-50%);--mdc-icon-size:18px;color:var(--muted);pointer-events:none}
.dot{width:8px;height:8px;border-radius:50%;background:var(--faint);flex:none}
.dot.live{background:var(--bad)}
.dot.accent{background:var(--muted)}
/* Cameras */
.camwrap{position:relative;border-radius:16px;overflow:hidden;background:var(--shade);min-height:120px}
.camslot{display:block}
.cam-tag{position:absolute;left:12px;top:12px;display:flex;gap:6px;align-items:center;font-size:var(--fs-s);background:color-mix(in srgb,var(--shade) 65%,transparent);padding:5px 10px;border-radius:999px}
.cam-open{position:absolute;right:10px;top:10px;width:32px;height:32px;border-radius:50%;background:color-mix(in srgb,var(--shade) 65%,transparent);display:grid;place-items:center}
.cam-open ha-icon{--mdc-icon-size:16px}
/* Charts */
.spark{margin-top:6px}
.spark svg{width:100%;height:64px;display:block}
.sroom .spark svg{height:auto}
.spark.empty{border-radius:8px;background:repeating-linear-gradient(90deg,var(--panel2) 0 8px,transparent 8px 16px)}
.sp-plot,.plot,[data-h]{position:relative}
.gl{stroke:var(--line);stroke-width:.6;vector-effect:non-scaling-stroke}
.gl.dash{stroke-dasharray:3 4}
.axis{display:flex;justify-content:space-between;gap:6px;font-size:var(--fs-s);color:var(--muted);margin-top:4px}
.chart svg{width:100%;height:auto;display:block;overflow:visible}
.chart .tk{fill:var(--faint);font-size:var(--fs-s)}
.chart .tk.on{fill:var(--text);font-weight:600}
.chart.lines svg{height:200px}
.days{position:relative;height:16px;margin-top:4px}
.days span{position:absolute;transform:translateX(-50%);white-space:nowrap;font-size:var(--fs-s);color:var(--faint)}
.chart.empty{color:var(--muted);font-size:var(--fs-s);padding:30px 0}
.legend{display:flex;gap:4px 6px;flex-wrap:wrap;font-size:var(--fs-s);color:var(--muted);margin-top:10px}
.legend.inline{margin:0;gap:12px}
.legend i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px}
.lg{display:flex;align-items:center;padding:4px 10px;border-radius:999px;transition:opacity .2s,background .2s}
.lg.sel{background:var(--panel2);color:var(--text)}
.lg.off{color:var(--muted);text-decoration:line-through}.lg.off>:not(span){opacity:.45}
.bubble rect{fill:var(--inv)}
.bubble text{fill:var(--on-inv);font-size:var(--fs-s);font-weight:600}
.click{cursor:pointer;border-radius:10px}
.tip{position:absolute;top:0;bottom:0;width:0;pointer-events:none;opacity:0;transition:opacity .12s;z-index:5}
.tip.on{opacity:1}
.tip i{position:absolute;top:0;bottom:0;left:0;border-left:1px dashed color-mix(in srgb,var(--text) 30%,transparent)}
.tip b{position:absolute;left:0;width:9px;height:9px;border-radius:50%;background:var(--text);transform:translate(-50%,-50%);box-shadow:0 0 0 3px var(--tip-ring)}
.tip span{position:absolute;top:2px;left:8px;white-space:nowrap;background:var(--inv);color:var(--on-inv);font-size:var(--fs-s);padding:5px 10px;border-radius:10px;box-shadow:var(--shadow-tip);display:flex;flex-direction:column;gap:2px}
.tip.flip span{left:auto;right:8px}
.tip span b{position:static;width:auto;height:auto;background:none;box-shadow:none;transform:none;font-weight:600}
.tip span em{font-style:normal;color:var(--inv-muted)}
.tip span i{position:static;display:inline-block;width:7px;height:7px;border-radius:50%;border:0;margin-right:4px}
.tip span .tot{border-top:1px solid color-mix(in srgb,var(--on-inv) 15%,transparent);padding-top:2px}
.spark .tip span{top:-2px;padding:3px 8px;flex-direction:row;gap:3px}
/* Navigation: solid tonal bar, no blur */
.nav{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;gap:4px;background:var(--panel2);border-radius:999px;padding:6px;z-index:5;max-width:calc(100vw - 24px);box-shadow:var(--shadow-nav)}
.nav button{display:flex;gap:6px;align-items:center;padding:9px 14px;border-radius:999px;font-size:var(--fs-s);color:var(--muted);white-space:nowrap}
.nav ha-icon{--mdc-icon-size:18px}
.nav>button.active,.nav-rooms>button.active{color:var(--on);background:var(--rc)}
.nav button:focus-visible{outline-offset:-2px}
.nav-rooms{position:relative;display:flex}
.nr-short{display:none}
/* Interaction */
.gx,.panel,.chip,.lamp,.hh-i,.nav button,.mini-btns button,.seg>*,.sw,.cta{transition:background .2s,color .2s,filter .2s,transform .2s}
button,[data-a],input{touch-action:manipulation}
[data-hold]{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
[data-a]:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
/* Weather icon motion */
.wx .rays{animation:spin 40s linear infinite}
.wx .cloud{animation:drift 7s ease-in-out infinite alternate}
.wx .cloud.slow{animation-duration:11s}
.wx .drop{animation:fall 1.1s linear infinite}
.wx .flake{animation:fall 2.6s linear infinite}
.wx .bolt{animation:flash 3s infinite}
.wx .star{animation:twinkle 2.4s ease-in-out infinite}
.wx .fogl{animation:drift 5s ease-in-out infinite alternate}
.wx .gust{stroke-dasharray:160;animation:gust 3s ease-in-out infinite}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes drift{from{transform:translateX(-2px)}to{transform:translateX(3px)}}
@keyframes fall{from{transform:translateY(-4px);opacity:0}30%{opacity:1}to{transform:translateY(12px);opacity:0}}
@keyframes flash{0%,88%,100%{opacity:1}92%{opacity:.2}96%{opacity:1}}
@keyframes twinkle{50%{opacity:.25}}
@keyframes gust{0%{stroke-dashoffset:160}60%{stroke-dashoffset:0}100%{stroke-dashoffset:-160}}
@keyframes sfRise{from{opacity:0;translate:0 20px}}

@keyframes sfDash{from{stroke-dasharray:var(--d0)}}
.enter .panel,.enter .gx,.enter .note{animation:sfRise .9s var(--ease) both}
.anim .arc .ap svg{animation:sfReveal 1.6s cubic-bezier(.2,.8,.2,1) both}
.anim .arc .sun{animation:sfFadeIn .6s var(--ease) .9s both}
/* Pins reveal their circle (a clip, so nothing moves) and fade their icon in. A scale animation draws them as a blurred bitmap and sharpens them at the end, and growing the size shifts the icon by a pixel; both look like a jump. Fill is backwards, not both: a clip left on afterwards cuts the hover tooltip inside the pin to a circle. */
.anim .arc .dt{animation:sfPinIn .6s var(--ease) var(--pd,.9s) backwards}.anim .arc .dt ha-icon{animation:sfPinIcon .6s var(--ease) var(--pd,.9s) backwards}
@keyframes sfPinIn{from{opacity:0;clip-path:circle(4px)}to{clip-path:circle(150%)}}@keyframes sfPinIcon{from{opacity:0}50%{opacity:0}}
@keyframes sfReveal{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes sfGrow{from{transform:scaleY(0)}to{transform:scaleY(1)}}
@keyframes sfFade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.anim .spark svg,.anim .chart:not(.bars) svg{animation:sfReveal 1.6s cubic-bezier(.2,.8,.2,1) both}
.anim .bars rect,.anim .bars .stk{transform-box:fill-box;transform-origin:50% 100%;animation:sfGrow 1s cubic-bezier(.2,.8,.2,1) both}
.anim .bars .bubble,.anim .gl-v{animation:sfFade .9s ease-out both}
/* Responsive */
@container (max-width:380px){
  .row{flex-wrap:wrap}
  .row .mini{order:9;flex:1 1 100%;width:auto}
}
@container (max-width:560px){
  .grid-checks{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container (max-width:420px){
  .check{padding:10px;gap:8px}
  .check>*{min-width:0}
}
@container sf (max-width:1150px){
  .rooms{grid-template-columns:1fr 1fr}
  .cols{grid-template-columns:1fr}
}
@container sf (max-width:700px){
  .wrap{padding:12px 12px 96px}
  .panel{padding:16px}
  .glance{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));overflow:visible}
  .glance>.gx:last-child:nth-child(odd){grid-column:span 2}
  .gx{min-width:0;padding:10px 12px;gap:8px;align-items:flex-start}
  .gx .gl-ico,.gx-spark{display:none}
  .hhero{padding:14px}
  .hh-i{padding:10px;gap:8px}
  .hh-i>ha-icon{--mdc-icon-size:22px}
  .hh-i .small{white-space:normal}
  .rooms:has(.sroom){grid-template-columns:1fr}
  .room{padding:14px}
  .rm-vals{margin-top:10px}
  .rooms{grid-template-columns:1fr 1fr;align-items:stretch}
  .grid2{grid-template-columns:1fr}
  .masonry{display:flex;flex-direction:column;align-items:stretch}
  .masonry>.vstack{display:contents}
  .cam-last{order:99}
  .glance:has(>.gx:nth-child(3):last-child){grid-template-columns:repeat(3,minmax(0,1fr))}
  .glance:has(>.gx:nth-child(3):last-child)>.gx:last-child{grid-column:auto}
  .chart.lines svg{height:160px}
  .yrow{grid-template-columns:1fr 1fr 1fr 60px}
  .split{grid-template-columns:1fr;justify-items:center}
  .split>.stack{width:100%}
  .mini{width:70px}
}
/* Home headline, lights sheet, next row, room light chips, cameras on Security, climate extras, system logs */
.hh-l .who{display:flex}
.pp{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:var(--fs-s);border:1px solid var(--line);color:var(--muted)}
.pw{display:inline-flex;align-items:center;border-radius:999px;background:var(--panel2)}
.hl{display:block;margin-top:6px;font-size:var(--fs-t)}
.hl.bad{color:color-mix(in oklab,var(--bad),var(--text) var(--tm))}
.hl.mid{color:color-mix(in oklab,var(--mid),var(--text) var(--tm))}
.lsheet{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 16px}
.lsheet .cta{margin:0}
.camoff{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;aspect-ratio:16/9;background:var(--panel2);border-radius:16px}
.camoff ha-icon{--mdc-icon-size:36px;color:var(--accent)}
.camcell{position:relative}
.cam-stop{position:absolute;right:48px;top:10px;width:32px;height:32px;border-radius:50%;background:color-mix(in srgb,var(--shade) 65%,transparent);display:grid;place-items:center;z-index:2}
.cam-stop ha-icon{--mdc-icon-size:16px}
.ref{stroke:var(--text);stroke-opacity:.35;stroke-dasharray:4 4;vector-effect:non-scaling-stroke}
.ylbl{position:absolute;left:0;top:0;z-index:1;font-size:var(--fs-s);line-height:1.2;color:var(--muted);background:color-mix(in srgb,var(--panel) 80%,transparent);padding:1px 5px 1px 0;border-radius:4px;pointer-events:none}
.ylbl.lo{top:auto;bottom:0}
.reflbl{position:absolute;right:4px;transform:translateY(-115%);font-size:var(--fs-s);color:var(--faint);pointer-events:none}
.logrow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;padding:8px 0;border-top:1px solid var(--line)}
.logrow:first-child{border-top:0}
.logrow .tiny{grid-column:1/-1}
.slot{display:contents}
.room{position:relative}
.rlink{position:absolute;inset:0;border-radius:inherit;z-index:0}
.room>:not(.rlink){position:relative;z-index:1;pointer-events:none}
.room .rsw,.room .fchip{pointer-events:auto}
.rlink:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.wx .rays,.wx .cloud,.wx .drop,.wx .flake,.wx .bolt,.wx .star,.wx .fogl,.wx .gust{animation-iteration-count:2}
/* Press feedback, hover only on hover devices, 44 px touch targets, pending state */
@media (hover:hover){
  .lg:hover{background:var(--panel2)}
  .click:hover{background:var(--hover)}
  .nchip:hover{filter:brightness(1.12)}
  button.panel:hover,button.gx:hover,.chip:hover,.lamp:hover,.mini-btns button:hover,.hh-i:hover,.cta:hover,.seg>:hover{filter:brightness(1.12)}
  .nav button:hover{background:var(--panel3)}
  .nav button.active:hover{background:var(--rc)}
  .room:hover{transform:translateY(-2px)}
  .rsw:hover,.fchip:hover{filter:brightness(1.15)}
  .camoff:hover{filter:brightness(1.12)}
}
button:active,[role=button]:active{transform:scale(.97);transition-duration:80ms}
.room:has(>.rlink:active){transform:scale(.985)}
.rlink:active{transform:none}
.chip,.lamp,.nchip,.lg,.fchip,.seg>*{position:relative}
.chip::before,.lamp::before,.nchip::before,.lg::before,.fchip::before,.seg>::before{content:"";position:absolute;inset:-7px -2px}
.sw::before{content:"";position:absolute;inset:-10px -6px}
.cam-open::before,.cam-stop::before{content:"";position:absolute;inset:-6px}
.pend,.sw.pend{opacity:.6;animation:sfPend 1.2s ease-in-out infinite alternate}
/* Equal room cards, room switch, chips, lights sheet slide, day arc */
.rooms.home{align-items:stretch}
.room-foot{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-top:auto}
.rname.dim ha-icon{color:var(--faint)}
.rname ha-icon{transition:color .3s}
.rsw{display:flex;align-items:center;gap:8px;min-height:44px;min-width:0;padding:0 10px 0 12px;border-radius:999px;background:var(--panel2);color:var(--muted);font-size:var(--fs-s)}
.rsw>ha-icon{--mdc-icon-size:18px}
.rsw.on>ha-icon{color:var(--lamp)}
.rsw-l{color:var(--text)}
.rsw .sw{margin-left:auto}
.rsw .sw.on{background:var(--lamp)}
.fchip{display:flex;align-items:center;gap:8px;min-height:44px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 12px;border-radius:999px;background:var(--panel2);color:var(--muted);font-size:var(--fs-s)}
.fchip ha-icon{--mdc-icon-size:18px;color:var(--c);flex:none}
.hh-i.lt{position:relative}
.hh-i.lt.lit>ha-icon{color:var(--lamp)}
.hh-i .chev{--mdc-icon-size:18px;color:var(--faint);margin-left:auto;transition:transform .25s}
.hh-i.lt[aria-expanded=true] .chev{transform:rotate(180deg)}
.hh-i>div{min-width:0;justify-content:center}
/* Lights dropdown: a quick slide with a firm stop (a long soft tail ticks by a pixel as it settles), and the lamps fade in with it */
.lsw{display:grid;grid-template-rows:0fr;margin-top:calc(-1 * var(--gap));transition:grid-template-rows .18s cubic-bezier(.2,0,0,1),margin-top .18s cubic-bezier(.2,0,0,1)}
.lsw-in{opacity:0;transition:opacity .18s ease-out}.lsw.open .lsw-in{opacity:1}
.lsw.open{grid-template-rows:1fr;margin-top:0}
.lsw-in{min-height:0;overflow:hidden}
.lamp{min-height:32px}
.lamp.on{background:color-mix(in srgb,var(--lamp) 16%,var(--panel2))}
.day{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:24px;align-items:center;padding:14px 18px}
.arc{position:relative;padding-bottom:20px}
.ap svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.arc .hz{stroke:var(--line);stroke-width:1;stroke-dasharray:3 4;vector-effect:non-scaling-stroke}
.arc .night{fill:none;stroke-width:1.5;vector-effect:non-scaling-stroke}
.arc .sun,.arc .dt{position:absolute;transform:translate(-50%,-50%)}
.arc .sun{width:12px;height:12px;border-radius:50%;z-index:2}
.arc .dt ha-icon{--mdc-icon-size:15px;display:flex;width:var(--mdc-icon-size);height:var(--mdc-icon-size)}
.arc .dt{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;background:var(--panel2);box-shadow:0 0 0 2px var(--panel);color:var(--text);padding:0;line-height:0;z-index:3}
.arc .dl{position:absolute;bottom:0;transform:translateX(-50%);font-size:var(--fs-s);color:var(--faint)}
.coming{display:flex;flex-direction:column;gap:8px;min-width:0}
.coming .eyebrow{margin:0}
.cu{display:flex;align-items:center;gap:8px;min-width:0}
.cu b{font-weight:400;min-width:44px}
.cu ha-icon{--mdc-icon-size:16px;color:var(--muted);flex:none}
.cu .small{margin-left:auto;flex:none}
@container sf (max-width:1400px){
  .rooms.home{grid-template-columns:1fr 1fr}
}
@container sf (max-width:1150px){
  .hhero{grid-template-columns:1fr 1fr}
  .hh-l{grid-column:span 2;grid-row:auto}
}
@container sf (max-width:700px){
  .lsheet{flex-direction:column;align-items:stretch}
  .day{grid-template-columns:1fr;gap:12px;padding:14px}
  .room-foot{padding-top:10px;gap:6px;grid-template-columns:1fr}
  .rsw{padding:0 8px 0 10px;gap:6px}
}
/* Navigation and look */
.hh-i>div>.small:last-child{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
@container sf (min-width:701px){
  .day{grid-template-columns:minmax(0,1fr) fit-content(300px)}
}
.rtitle{display:flex;align-items:center;gap:10px;min-width:0;padding:2px 0}
.rtitle .h1{line-height:1.2}
.rt-ico{--mdc-icon-size:26px;flex:none}
.rt-vals{display:flex;gap:6px;flex:none}
.rt-v{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 12px;border-radius:999px;background:var(--panel);font-size:var(--fs-b)}
.rt-v ha-icon{--mdc-icon-size:18px;color:var(--muted)}
.hero .head{margin-bottom:6px}
.hero h1{margin:0 0 16px}
.hero .cta{margin-top:auto}
.cols>.hero{align-self:stretch}
.stk rect{stroke:var(--panel);stroke-width:2}
.panel>.camoff{width:100%}
.head .chip,.hbtns .chip{padding:0 14px;height:36px;line-height:1;align-items:center}
.head .seg{height:36px;box-sizing:border-box;align-items:stretch}
.head .seg>*{display:flex;align-items:center;justify-content:center}
@container sf (max-width:1150px){
  .nav button{flex-direction:column;gap:2px;padding:6px 10px;min-width:56px}
  .nav button>span{max-width:76px;overflow:hidden;text-overflow:ellipsis}
}
@container sf (max-width:700px){
  .nav{left:12px;right:12px;transform:none;max-width:none;gap:2px;bottom:calc(10px + env(safe-area-inset-bottom))}
  .nav>button,.nav-rooms{flex:1 1 0;min-width:0}
  .nav-rooms>button{width:100%}
  .nav button{min-width:0}
  .nav button>span{max-width:100%}
  .nr-full{display:none}
  .nr-short{display:inline}
  .wrap::after{content:"";position:fixed;left:0;right:0;bottom:0;height:96px;background:linear-gradient(transparent,var(--bg) 70%);pointer-events:none;z-index:4}
  .masonry [data-p=lights]{order:1}
  .masonry [data-p=media]{order:3}
  .masonry [data-p=fans]{order:4}
  .masonry [data-p=pets],.masonry [data-p=dw]{order:5}
  .masonry [data-p=dwh]{order:6}
  .rtitle{flex-wrap:wrap}
  .rt-vals{width:100%}
  .rt-v{flex:1;justify-content:center}
}
/* Sliding nav highlight, sized loading placeholders */
.chart.empty.sk{height:226px;padding:0;border-radius:12px;background:var(--panel2);animation:sfFade .6s ease-out both}
.chart.empty.sk.bars{height:118px}
.spark.empty{height:auto;aspect-ratio:260/46}
@container sf (max-width:700px){
  .chart.empty.sk{height:186px}
}
/* Arc with past events */
.arc .nowl{stroke:var(--line);stroke-width:1;vector-effect:non-scaling-stroke}
.arc .dt.past{width:20px;height:20px;background:var(--panel3);color:var(--muted)}
.arc .dt.past ha-icon{--mdc-icon-size:12px}
.arc .dl.now{color:var(--muted)}
.ap{position:relative;height:150px}
@container sf (min-width:1600px){
  .day{grid-template-columns:minmax(0,1fr) fit-content(340px)}
}
@container sf (max-width:700px){
  .ap{height:120px}
  .arc .lw{display:none}
}
.rsw-l,.rsw-n{white-space:nowrap}
@container (max-width:380px){
  .room-foot{grid-template-columns:1fr}
}
.sr-vals .rv-ico{--mdc-icon-size:18px;vertical-align:4px}
.rooms:has(.sroom){align-items:stretch}
.prices{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin:14px 0 6px}
.price{display:flex;gap:10px;align-items:center;background:var(--panel2);border-radius:14px}
.price ha-icon{--mdc-icon-size:20px;flex:none}
.price b{font-size:var(--fs-b);font-weight:600}
.cols.auto{align-items:stretch}
.cols.auto>.panel{display:flex;flex-direction:column}
.cols.auto>.panel:first-child>.stack{flex:1;justify-content:space-evenly}
.orow{display:flex;justify-content:space-between;gap:12px;align-items:center;min-height:34px;padding:0 8px;margin:0 -8px;border-radius:10px;text-align:left}
.orow>.ellip{min-width:0}
.orow .chev{--mdc-icon-size:18px;color:var(--muted);transition:transform .25s}
.orow[aria-expanded=true] .chev{transform:rotate(180deg)}
@media (hover:hover){
  .runrow:hover,.orow:hover{background:var(--panel2)}
}
.timeline.scroll.fill{flex:1 1 auto;height:0;min-height:240px;max-height:none}
@container sf (max-width:700px){
  .runrow{grid-template-columns:130px 1fr 30px}
}
@container (max-width:520px){
  .days:has(>span:nth-child(6))>span:nth-last-child(even):not(:first-child){display:none}
}

.h2,.rname{font-size:var(--fs-t)}
h1,.sr-mid{font-size:var(--fs-b)}
.gl-v,.grid-checks .h3{font-size:var(--fs-b)}
@container (max-width:220px){
  .rname ha-icon{display:none}
}
@container (max-width:520px){
  .head:has(>.hbtns .seg){flex-wrap:wrap}
  .head:has(>.hbtns .seg)>.h2{flex:1 0 auto}
  .head:has(>.hbtns .seg)>.hbtns{order:3;flex:1 1 100%}
  .head:has(>.hbtns .seg)>.hbtns .seg{flex:1}
}
.hcnt{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 7px;margin-left:8px;border-radius:11px;background:var(--panel2);color:var(--muted);font-size:var(--fs-s);font-weight:600;vertical-align:middle;line-height:1}
.eyebrow .hcnt{min-width:18px;height:18px;padding:0 5px;margin-left:6px}
.rems{display:flex;flex-direction:column;gap:6px}
.dchip{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:8px;background:var(--panel2);color:var(--muted);font-size:var(--fs-s);font-weight:400;vertical-align:middle;line-height:1.4}
.rbar-h{display:flex;justify-content:space-between;align-items:center;gap:8px}
.nights{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;margin-top:8px}
.night .trk{position:relative;width:100%;height:96px;border-radius:10px;background:linear-gradient(var(--line),var(--line)) center/100% 1px no-repeat var(--panel2)}
.night .trk i{position:absolute;left:50%;width:14px;height:14px;margin:0 0 -7px -7px;border-radius:50%;background:var(--c)}
.night{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0;padding:6px 2px;border-radius:12px}
.night:hover{background:var(--hover)}
.night b{font-weight:600;font-size:var(--fs-b)}
.night span{font-size:var(--fs-s);color:var(--muted)}
.chart.bars .tk.dlt{fill:var(--muted)}
@keyframes sfUp{from{transform:scaleY(0)}}
.gk{stroke:var(--panel3);stroke-width:2.4;stroke-linecap:round}
.ring .gk{stroke-width:2.2}
@keyframes sfTick{from{opacity:0}}
.enter .gk.on{animation:sfTick .25s ease-out both;animation-delay:calc(.3s + var(--i) * 22ms)}
.scl{position:relative;display:block;height:4px;border-radius:2px;background:var(--panel3);margin-top:8px;width:100%}
.scl-b{position:absolute;top:0;bottom:0;border-radius:2px;background:color-mix(in srgb,var(--muted) 45%,transparent)}
.scl i{position:absolute;top:-3px;width:3px;height:10px;margin-left:-1.5px;border-radius:2px;background:var(--text)}
.meter{display:flex;flex-direction:column;align-items:stretch}
.rsay{margin:2px 0 8px}
.afoot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px}
.atile{display:grid;grid-template-columns:auto 1fr;align-items:center;column-gap:8px;padding:10px 12px;border-radius:12px;background:var(--panel2)}
.atile ha-icon{--mdc-icon-size:18px;color:var(--muted);grid-row:span 2}
.atile b{font-size:var(--fs-b);font-weight:600}
.atile span{min-width:0;line-height:1.2}
.atile:hover{background:var(--panel3)}
.grid2>.ehist{display:flex;flex-direction:column}
.ehist>.chart{margin-top:auto}
.season{display:flex;flex-wrap:wrap;gap:4px 24px;margin:-2px 0 10px;color:var(--muted)}
.season b{font-weight:600;color:var(--text)}
.bad-t{color:color-mix(in oklab,var(--bad),var(--text) var(--tm))}
/* One chart style everywhere */
.spark.tall svg{height:150px}
.spark.tall .sp-plot{margin-top:4px}
.chart.lines.short svg{height:150px}
.arc .arcl{fill:none;stroke-width:1.8;vector-effect:non-scaling-stroke}
.arc .night{stroke:var(--faint);stroke-opacity:.6}
.arc .gl,.spark .gl,.chart .gl{stroke:var(--line);stroke-width:1;vector-effect:non-scaling-stroke;opacity:.6}
.arc .gl.dash{stroke-dasharray:2 4}
@container sf (max-width:700px){
  .spark.tall svg{height:120px}
  .chart.lines.short svg{height:130px}
}
.eh-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,.8fr);gap:28px;margin-top:6px}
.eh-grid>div{min-width:0}
.eh-c{display:flex;flex-direction:column;gap:8px}
.eh-c .prices{grid-template-columns:1fr;margin:4px 0;flex:1;grid-auto-rows:1fr}
.price{padding:12px 16px}
.eh-a h1{text-align:center}
.wxg{text-align:center;margin:-4px 0 10px}
.eh-b .ytable{margin-top:8px}
@container sf (max-width:1150px){
  .eh-grid{grid-template-columns:1fr 1fr}
  .eh-c{grid-column:span 2}
  .eh-c .prices{grid-template-columns:1fr 1fr}
}
@container sf (max-width:700px){
  .eh-grid{grid-template-columns:1fr}
  .eh-c{grid-column:auto}
  .eh-c .prices{grid-template-columns:1fr}
}
.salarm{display:flex;flex-direction:column;gap:var(--gap)}
.salarm .grid-checks{grid-template-columns:repeat(4,minmax(0,1fr));margin:0}
@container sf (max-width:1150px){
  .salarm .grid-checks{grid-template-columns:repeat(2,minmax(0,1fr))}
}
/* Gauges, donut, joined timeline, rain ticks */
.gauge{position:relative;flex:none}
.gauge svg{width:100%;display:block;overflow:visible}
.g-track,.g-band,.g-fill{fill:none;stroke-width:8;stroke-linecap:round}
.g-track{stroke:var(--panel3)}
.g-band{stroke:var(--faint);stroke-opacity:.35;stroke-linecap:butt}
.g-tick{stroke:var(--muted);stroke-width:2;stroke-linecap:round}
.g-dot{stroke:var(--panel);stroke-width:2.5}
.g-in{position:absolute;left:0;right:0;bottom:0;display:flex;flex-direction:column;align-items:center;text-align:center;line-height:1.25}
.g-in b{font-size:var(--fs-b);font-weight:600}
.viz2{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap;margin:14px 0 4px}
.eh-a{display:flex;flex-direction:column;justify-content:center}
.eh-a>.viz2{margin:0;justify-content:space-around}
.vz .legend{justify-content:center;flex-wrap:wrap;gap:4px 12px}
.vz .gauge .g-in{bottom:-4px}
.vz{display:flex;flex-direction:column;align-items:center;gap:6px;flex:1;min-width:150px;text-align:center;justify-content:flex-start}
.vz .gauge{margin-bottom:6px}
.timeline .ev::before{content:'';position:absolute;left:73px;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--line)}
.timeline .ev:first-child::before{top:50%}
.timeline .ev:last-child::before{bottom:50%}
.timeline .ev .dot{position:relative;z-index:1;width:10px;height:10px;box-shadow:0 0 0 3px var(--panel)}
/* Light theme (tokens above), theme toggle, motion */
:host([data-theme=light]) .panel,:host([data-theme=light]) .gx{box-shadow:var(--elev)}
:host([data-theme=light]) .nav{background:var(--panel)}
:host([data-theme=light]) .nav>button.active,:host([data-theme=light]) .nav-rooms>button.active,:host([data-theme=light]) .nav button.active:hover{background:color-mix(in srgb,var(--rc) 22%,var(--panel));color:var(--text)}
:host([data-theme=light]) .nav>button.active>ha-icon,:host([data-theme=light]) .nav-rooms>button.active>ha-icon{color:var(--rc)}
:host([data-theme=light]) .wx #wxcloud stop:first-child{stop-color:#e6e9ee}
:host([data-theme=light]) .wx #wxcloud stop:last-child{stop-color:#8d94a0}
:host([data-theme=light]) .wx #wxcloud2 stop:first-child{stop-color:#7d8490}
:host([data-theme=light]) .wx #wxcloud2 stop:last-child{stop-color:#4b515b}
:host([data-theme=light]) .wx .star{fill:#7a8089}
:host([data-theme=light]) .wx .flake{fill:#9aa3ae}
:host([data-theme=light]) .wx .drop{fill:var(--blu)}
:host([data-theme=light]) .wx .fogl{fill:#9aa1ab}
:host([data-theme=light]) .wx ellipse{opacity:.12}
@media (hover:hover){
  :host([data-theme=light]) :is(button.panel,button.gx,.chip,.lamp,.mini-btns button,.hh-i,.cta,.seg>:not(.sel),.rsw,.fchip,.camoff,.nchip):hover{filter:none;background-image:linear-gradient(var(--hover),var(--hover))}
}
.cam-tag,.cam-open,.cam-stop{color:var(--hi)}
.wx .star{fill:var(--hi)}
.thm{margin-left:2px;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;color:var(--muted);position:relative;flex:none;background:var(--panel2)}
.thm::before{content:"";position:absolute;inset:-6px}
@media (hover:hover){
  .thm:hover{color:var(--text)}
}
.thm ha-icon{--mdc-icon-size:18px;transition:transform .4s var(--ease)}
.thm:active ha-icon{transform:rotate(-30deg)}
.sw:active::after{width:20px}
.sw.on:active::after{transform:translateX(12px)}
.lamp i{transition:background-color .2s}
.g-fill,.g-band{stroke-dasharray:var(--da)}
.g-fill{transition:stroke-dasharray .6s var(--ease)}
@keyframes sfShimmer{from{background-position:150% 0}to{background-position:-50% 0}}
.chart.empty.sk,.spark.empty.sk{background:linear-gradient(90deg,var(--panel2) 30%,var(--panel3) 50%,var(--panel2) 70%) 0 0/200% 100%;animation:sfShimmer 1.4s ease-in-out infinite}
@keyframes sfPulse{0%,100%{opacity:1}50%{opacity:.35}}
@keyframes sfPend{from{opacity:.75}to{opacity:.45}}
.urgent>ha-icon,.nav button.urgent>ha-icon{animation:sfPulse 1.6s ease-in-out infinite}
.nav button.urgent:not(.active)>ha-icon{color:var(--bad)}
:host(.theming) *,:host(.theming) *::before,:host(.theming) *::after{transition:background-color .3s ease,color .3s ease,border-color .3s ease,fill .3s ease,stroke .3s ease,box-shadow .3s ease!important}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{animation:none!important;transition:none!important}
}
.rn-link{display:flex;align-items:center;gap:inherit;min-width:0}
.timeline .ev{position:relative;border:0;width:100%;padding-left:12px;text-align:left;border-radius:10px}
.timeline .ev:hover{background:var(--hover)}
.eyebrow.tday{padding:10px 0 2px 12px}
.eyebrow.tday:first-child{padding-top:0}
.chip.ibtn{width:36px;padding:0;justify-content:center}
.chip.ibtn ha-icon{--mdc-icon-size:18px}
.timeline .tday+.ev::before{top:50%}
.timeline .ev:has(+.tday)::before{bottom:50%}
.rtitle .rnow{margin:0;flex:0 1 auto;justify-content:flex-end}
@container sf (max-width:700px){
  .rtitle .rnow{order:3;width:100%;justify-content:flex-start}
}
.hhero.has-np{grid-template-columns:minmax(0,1fr) repeat(2,minmax(190px,240px)) minmax(140px,170px)}
.hh-np{grid-row:span 2;display:flex;flex-direction:column;justify-content:space-between;gap:10px;padding:12px;border-radius:var(--r2);background:var(--panel2);min-width:0}
.np-info{display:flex;flex-direction:column;align-items:flex-start;gap:8px;text-align:left;min-width:0}
.np-txt{display:flex;flex-direction:column;gap:2px;min-width:0;max-width:100%}
.np-art{width:48px;height:48px;border-radius:12px;overflow:hidden;display:grid;place-items:center;background:var(--panel3);color:var(--muted);flex:none}
.np-art img{width:100%;height:100%;object-fit:cover}
.np-t{font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.np-ctl{justify-content:center;align-items:center;gap:10px}
.np-more{width:auto!important;padding:0 8px;border-radius:999px!important;font-size:var(--fs-s);color:var(--muted)}
@container sf (max-width:1150px){
  .hhero.has-np{grid-template-columns:1fr 1fr}
  .hh-np{grid-column:span 2;grid-row:auto;flex-direction:row;align-items:center}
  .np-info{flex-direction:row;align-items:center;flex:1}
  .np-ctl{flex:none;gap:6px}
}
/* Four-tile Home hero, sheets, tappable arc, Away confirm, mist switch, Energy header on phones */
.nchip::before{inset:-4px -2px}
.sheet-bg{position:fixed;inset:0;z-index:8;background:var(--scrim);animation:sfFadeIn .2s ease-out both}
.sheet{overscroll-behavior:contain;position:fixed;z-index:9;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,calc(100vw - 24px));max-height:calc(100vh - 48px);max-height:calc(100dvh - 48px);overflow:auto;display:flex;flex-direction:column;gap:12px;box-shadow:var(--shadow-pop);animation:sfSheet .22s var(--ease) both}
.sheet .head{margin-bottom:0}
.sheet>.camoff,.sheet>.camcell{width:100%}
.sh-foot{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sh-foot .chip ha-icon{--mdc-icon-size:16px;margin-right:-4px}
.grid-checks.two{grid-template-columns:repeat(2,minmax(0,1fr))}
.seg.big{font-size:var(--fs-b)}
.seg.big>*{padding:12px 6px}
.seg>.arm{background:color-mix(in srgb,var(--bad) 16%,var(--panel));color:color-mix(in oklab,var(--bad),var(--text) var(--tm))}
@keyframes sfFadeIn{from{opacity:0}}
@keyframes sfSheet{from{opacity:0;transform:translate(-50%,-47%)}}
@keyframes sfSheetUp{from{opacity:0;transform:translateY(24px)}}
@container sf (max-width:700px){
  .sheet{left:0;right:0;top:auto;bottom:0;transform:none;width:auto;max-height:85vh;max-height:85dvh;border-radius:var(--r) var(--r) 0 0;padding-bottom:calc(18px + env(safe-area-inset-bottom));animation-name:sfSheetUp}
}
.arc button.dt{cursor:pointer}
.arc button.dt::before{content:"";position:absolute;inset:-8px;border-radius:50%}
.arc .dt:active{transform:translate(-50%,-50%) scale(.9)}
.arc .dt::before{content:"";position:absolute;inset:-9px}
div.cu{width:calc(100% + 12px);border-radius:8px;padding:2px 6px;margin:0 -6px;min-height:28px}
button.cu{width:calc(100% + 12px);border-radius:8px;padding:2px 6px;margin:0 -6px;min-height:28px;text-align:left}
@media (hover:hover){
  .arc button.dt:hover{filter:brightness(1.2)}
  button.cu:hover{background:var(--hover)}
}
@container (max-width:520px){
  :is(.ehero,.ehist) .head{flex-wrap:wrap}
  :is(.ehero,.ehist) .head .h2{flex:1 0 auto}
  :is(.ehero,.ehist) .head .hbtns{order:3;flex:1 1 100%}
  :is(.ehero,.ehist) .head .hbtns .seg{flex:1}
}
[data-p=att] .grid-checks{grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}
@container sf (max-width:700px){
  .rt-vals{flex-wrap:wrap}
  .rt-v{min-height:32px;padding:0 10px;gap:4px;font-size:var(--fs-b);white-space:nowrap}
  .rt-v ha-icon{--mdc-icon-size:16px}
  .rt-v.mp{order:-1;flex:1 0 100%;max-width:none;justify-content:flex-start;padding:0 14px}
  .season.one{white-space:normal;flex-wrap:wrap;gap:2px 16px}
  .atile{grid-template-columns:auto 1fr;padding:10px}
}
.hhero{grid-template-rows:auto auto;grid-auto-flow:column}
.hhero .hh-l{grid-row:1 / span 2}
.hhero .hh-i.tall{grid-row:1 / span 2;flex-direction:column;justify-content:center;text-align:center;gap:6px}
.hh-i.tall>div{align-items:center}
.hh-i.tall .small{white-space:normal}
.wx-t{font-size:var(--fs-t)!important;font-weight:600}
.pw{gap:6px;color:var(--text)}
.pw .pp{background:color-mix(in srgb,var(--pc) 30%,var(--panel2));border-color:transparent;color:var(--text)}
.pw ha-icon{--mdc-icon-size:16px;color:var(--pc)}
.pw-w{color:var(--muted)}
.pw.home{--pc:var(--good)}
.pw.work{--pc:var(--p-work)}
.pw.away{--pc:var(--p-away)}
.hh-l .who{gap:8px}
.hh-l .now{margin:0}
.nchip.lt>ha-icon:first-child{color:var(--lamp)}
.nchip .chev{--mdc-icon-size:16px;color:var(--faint);transition:transform .25s}
.nchip.lt[aria-expanded=true] .chev{transform:rotate(180deg)}
@container sf (max-width:1150px){
  .hhero .hh-l{grid-row:auto}
  .hhero .hh-i.tall{grid-row:auto;grid-column:span 2;flex-direction:row;text-align:left;justify-content:flex-start;gap:12px}
  .hh-i.tall>div{align-items:flex-start}
}
.hhero:not(.has-np){grid-template-columns:minmax(0,1fr) minmax(190px,240px) minmax(140px,170px)}
.hhero{padding:12px 14px}
.hh-i.tall{padding:10px 8px;gap:2px}
.hh-i.tall svg{margin:-6px 0 -4px}
.nav>button.active,.nav-rooms>button.active,.nav button.active:hover{background:color-mix(in srgb,var(--rc) 24%,var(--panel2));color:color-mix(in oklab,var(--rc),var(--text) var(--tm))}
.nav>button.active>ha-icon,.nav-rooms>button.active>ha-icon{color:var(--rc)}
.seg .sel{background:color-mix(in srgb,var(--rc) 24%,var(--panel2));color:color-mix(in oklab,var(--rc),var(--text) var(--tm))}
:host([data-theme=light]) .nav>button.active,:host([data-theme=light]) .nav-rooms>button.active,:host([data-theme=light]) .nav button.active:hover,:host([data-theme=light]) .seg .sel{background:color-mix(in srgb,var(--rc) 16%,var(--panel));color:color-mix(in oklab,var(--rc),var(--text) var(--tm))}
.gx{--t:var(--muted)}
.gx-spark{color:var(--faint)}
.arc .sun{background:var(--moon);box-shadow:0 0 0 3px var(--panel),0 0 12px 3px color-mix(in srgb,var(--moon) 45%,transparent)}
.arc .sun.up{background:var(--accent);box-shadow:0 0 0 3px var(--panel),0 0 12px 3px color-mix(in srgb,var(--accent) 45%,transparent)}
.hh-l{display:flex;flex-direction:column;gap:10px;align-self:stretch;justify-content:center;position:relative}
.nchip.ok{color:color-mix(in oklab,var(--good),var(--text) var(--tm))}
.nchip.ok ha-icon{color:var(--good)}
@container sf (max-width:1150px){
  .hhero .hh-i.wx.tall{grid-column:2;grid-row:span 2;flex-direction:column;text-align:center;justify-content:center;gap:2px}
  .hh-i.wx.tall>div{align-items:center}
  .hhero{grid-template-rows:none;grid-auto-flow:row dense}
  .hhero>.hh-i:not(.tall){grid-column:1}
  .hh-i.tall svg{width:56px;height:56px}
}
.hh-top{gap:8px}
.hh-top>.now{margin:0}
.hh-top>.hl{flex:1}
.hh-top>.thm{margin-left:auto;position:relative}
@container sf (min-width:1151px){
  .hh-np{padding:10px}
  .hh-np .np-art{width:40px;height:40px;border-radius:10px}
  .hh-np .np-ctl button{width:34px;height:34px}
  .hh-i{padding:8px 12px}
  .hh-i.tall{padding:8px}
  .hh-i.tall svg{margin:-8px 0 -6px}
  .hhero{padding:10px 14px}
}
.hh-top{display:flex;align-items:center;min-height:32px;flex-wrap:wrap}
.hh-top>.now{flex:0 1 auto}
.hh-top>.onnow{flex:1}
.room{padding:12px 14px}
.rm-vals{margin-top:6px}
.room-foot{padding-top:8px}
.pw-t,.pw-s{gap:6px}
.pw-s{gap:4px}
@container sf (max-width:700px){
  .rm-vals{gap:2px 5px;white-space:nowrap}
  .rm-vals .rv-ico{--mdc-icon-size:14px;margin-right:1px}
  .rm-vals>div{display:inline-flex;align-items:center;min-width:0;gap:1px}
  .rm-vals .tiny{margin-left:0}
  .rooms.home{gap:8px}
}
@container sf (max-width:1150px){
  .hhero:not(.has-np){grid-template-columns:1fr 1fr}
}
.enter .g-fill{animation:sfDash 1.8s var(--ease) .3s both}
@starting-style{
  .g-fill{stroke-dasharray:var(--d0)}
}
/* Landscape phones (short screens): icon-only nav, tighter page, lower day arc, sheets use the full height */
@media (orientation:landscape) and (max-height:500px){
  .wrap{padding:10px 16px 72px}
  .nav{bottom:calc(8px + env(safe-area-inset-bottom));padding:4px;gap:2px}
  .nav button{gap:6px;min-width:0}
  .nav button>span{display:none}
  .nav>button.active>span:not(.nr-short),.nav-rooms>button.active>.nr-full{display:inline}
  .ap{height:96px}
  .sheet{max-height:calc(100dvh - 16px)}
  .wrap::after{display:none}
}
/* People first, compact; status chips under them */
.pw{font-size:var(--fs-b);--pc:var(--muted);height:36px;padding:0 12px 0 5px;white-space:nowrap;min-width:0;max-width:100%}
.pw-t,.pw-s{display:inline-flex;align-items:center;min-width:0;overflow:hidden}
.pw-w{overflow:hidden;text-overflow:ellipsis}
.pw .pp{width:26px;height:26px}
.pw-n{font-weight:600}
.hh-l .who{flex-wrap:wrap;align-items:center;padding-right:40px}
.hh-l .who>.thm{position:absolute;right:0;top:0}
/* Day arc pins label themselves inside the card (the browser's own tooltip drew outside it) */
.arc .dt::after{content:attr(data-tip);position:absolute;left:calc(100% + 8px);bottom:-4px;white-space:pre;line-height:1.45;text-align:left;font-size:var(--fs-s);background:var(--inv);color:var(--on-inv);padding:5px 10px;border-radius:10px;box-shadow:var(--shadow-tip);opacity:0;pointer-events:none}
.arc .dt.tb::after{bottom:auto;top:-4px}
.arc .dt.tr::after{left:auto;right:calc(100% + 8px)}
.arc .dt:focus-visible::after{opacity:1}
.arc .dt:focus-visible,.arc .dt:hover{z-index:7}
/* Arc tooltips show and hide at once: a fade leaves two half-clear tooltips with pins showing through when the pointer moves quickly between pins. */
@media (hover:hover){
  .arc .dt:hover::after{opacity:1}
}
/* Energy chart headers keep the picker beside the title; very narrow cards put it on its own row for both */
.ehist .head{flex-wrap:nowrap}
.ehist .head .h2{white-space:nowrap}
@container (max-width:460px){
  .ehist .head .seg>*{padding:6px 7px}
}
@container (max-width:320px){
  .ehist .head{flex-wrap:wrap}
  .ehist .head .seg{order:3;flex:1 1 100%}
}
/* Landscape phones: the Home top card is one row (people, playing, alarm and door, weather) and the four rooms sit side by side */
@media (orientation:landscape) and (max-height:500px){
  .hhero.hhero.has-np{grid-template-columns:minmax(220px,1fr) minmax(130px,170px) minmax(140px,190px) minmax(100px,130px)}
  .hhero.hhero{grid-auto-flow:column;grid-template-rows:auto auto;grid-template-columns:minmax(0,1fr) minmax(160px,210px) minmax(120px,150px);padding:10px 12px}
  .pw{height:32px}
  .hh-l{gap:8px}
  .hh-top>*{white-space:nowrap}
  .hhero.hhero>.hh-l,.hhero.hhero>.hh-np,.hhero.hhero>.hh-i.wx.tall{grid-column:auto;grid-row:1 / span 2}
  .hhero.hhero>.hh-i:not(.tall){grid-column:auto}
  .hhero.hhero>.hh-np{flex-direction:column;align-items:stretch;justify-content:center;gap:8px}
  .hh-np .np-info{align-items:center}
  .hh-np .np-txt{align-items:stretch;width:100%;min-width:0}
  .hh-np .np-txt>*{max-width:100%}
  .hh-np .np-art{width:44px;height:44px}
  .hh-np .np-ctl{justify-content:center}
  .hh-np .np-info{flex-direction:column;text-align:center;gap:6px;flex:none}
  .hh-l .who .pw.pw{padding:5px 10px 5px 5px;gap:7px}
  .hh-l .who .pw.pw .pp{width:26px;height:26px;font-size:var(--fs-s)}
  .hh-l .who.who{gap:6px;flex-wrap:nowrap}
  .pw .pw-n{font-size:var(--fs-s)}
  .hhero.hhero>.hh-i.wx.tall{flex-direction:column;text-align:center;justify-content:center;gap:2px}
  .hh-i.wx.tall>div{align-items:center}
  .rooms.home{grid-template-columns:repeat(4,minmax(0,1fr))}
  .rm-vals{gap:2px 5px;white-space:nowrap}
  .rm-vals>div{display:inline-flex;align-items:center;gap:1px;min-width:0}
  .rm-vals .rv-ico{--mdc-icon-size:14px;margin-right:1px}
  .hh-top{gap:6px}
}
/* Rooms swaps the bar to the rooms in place */
.nav.rooms-on>button{animation:sfNavIn .24s var(--ease) both;animation-delay:calc(var(--i,0) * 35ms)}
.nav .nav-x{color:var(--muted)}
@keyframes sfNavIn{from{opacity:0;translate:10px 0}}
@container sf (max-width:700px){
  .nav.rooms-on>button{flex:1 1 0;min-width:0}
}
/* Long song titles scroll inside their pill */
.mq.run{text-overflow:clip;-webkit-mask:linear-gradient(90deg,transparent,#000 8px,#000 calc(100% - 8px),transparent);mask:linear-gradient(90deg,transparent,#000 8px,#000 calc(100% - 8px),transparent)}
.mq>span{display:inline-block}
.mq.run>span{animation:sfMq var(--mqt,8s) ease-in-out infinite;padding:0 8px}
@keyframes sfMq{0%,15%{transform:translateX(0)}50%,65%{transform:translateX(var(--mq))}100%{transform:translateX(0)}}
@media (prefers-reduced-motion:reduce){
  .mq.run>span{animation:none}
  .mq.run{text-overflow:ellipsis;-webkit-mask:none;mask:none}
}
.np-t.mq{display:block;max-width:100%}
/* Slimmer phone bar; in landscape the room bar shows full room names (there is room), portrait keeps short ones */
@container sf (max-width:700px){
  .nav{padding:3px}
  .nav button{padding:4px 2px;gap:0;line-height:1.2}
  .nav ha-icon{--mdc-icon-size:17px}
}
@media (orientation:landscape) and (max-height:500px){
  .nav.rooms-on button>.nr-full{display:inline}
  .nav.rooms-on button>.nr-short{display:none}
  .nav button{flex-direction:row;padding:6px 12px}
}
/* Motion rules. Every animation belongs to one of these five; anything new picks a tier, never a new effect.
   1 Lift: a card that is one tap target and opens something (Home room cards, alarm, door and weather tiles, glance tiles,
     alarm tiles, Climate room cards) rises 2px on hover with a small spring and sinks on press. A card holding its own
     controls (the playing tile) never lifts: its buttons press instead.
   2 Press: pills, chips and buttons shrink 3% while pressed. They never lift.
   3 Rows inside a card (activity, runs, options) only change background; a whole-width row that shrinks looks broken.
   4 Entrance: cards rise in once per page, staggered; charts and bars draw once. Never on refresh.
   5 Loops: only the weather icon and something urgent (alarm, open door). Nothing else moves on its own. */
.room,button.hh-i,button.gx,.atile,.sroom:has(.rn-link){transition:transform .35s var(--spring),background .2s,color .2s,filter .2s}
@media (hover:hover){
  :is(.room,button.hh-i,button.gx,.atile,.sroom:has(.rn-link)):hover{transform:translateY(-2px)}
}
.np-info:active{transform:scale(.97)}
:is(.room,.sroom):has(>:is(.rlink,.rn-link):active),:is(button.hh-i,button.gx,.atile):active{transform:scale(.985);transition-duration:.1s}
.rn-link:active{transform:none}
:is(.orow,.runrow,.ev,.night):active{transform:none}
.enter :is(.hh-i,.room){animation:sfRise .9s var(--ease) both}
/* Spacing rules. Three sizes, same on all four sides, everywhere:
   --pad   cards (every .panel, glance tiles): 16px desktop, 14px phone, 12px phone landscape
   --pad-in tiles inside a card (Home alarm, door, weather, playing; alarm tiles): 12px, 10px in phone landscape
   --pill  every pill and chip: 36px tall, 12px either side (32px in phone landscape); icon-only chips are square */
:host{-webkit-tap-highlight-color:transparent;--fs-t:19px;--fs-b:14px;--fs-s:12px;--hi:#f4f5f6;--shade:#0e0f10;--gap:12px;--r:20px;--r2:14px;--bg:#0e0f10;--panel:#232528;--panel2:#2c2f33;--panel3:#373a3f;--line:#3a3d42;--text:#e8e8e8;--muted:#aeb0b3;--faint:#95989c;--on:#18191b;--accent:#ffb59e;--bad:#f39097;--mid:#e4b572;--lamp:#e8d58a;--p-work:#57d1e3;--p-away:#cfbaa3;--prev:#7a7e84;--rc:var(--accent);--c-1:#c3b0fd;--tm:0%;--c-2:#63d5be;--c-3:#7fc5ff;--c-4:#eea2d4;--scrim:rgba(0,0,0,.55);--elec:#d3da8f;--gas:#cfa0ea;--cost:#92c9c5;--blu:#92a9dd;--hot:#e67a85;--warn:#e4b572;--cool:#9bb7d4;--cold:#92a9dd;--good:#98d69e;--moon:#a9c3f2;--inv:var(--text);--on-inv:var(--on);--inv-muted:#5f6267;--tip-ring:rgba(0,0,0,.4);--hover:rgba(255,255,255,.04);--elev:none;--shadow-nav:0 6px 20px rgba(0,0,0,.35);--shadow-pop:0 12px 30px rgba(0,0,0,.45);--shadow-tip:0 6px 18px rgba(0,0,0,.45);--ease:cubic-bezier(.2,.8,.2,1);--ha-card-background:transparent;--card-background-color:var(--panel);--primary-text-color:var(--text);--secondary-text-color:var(--muted);--divider-color:var(--line);--primary-color:var(--accent);--ha-card-box-shadow:none;--ha-card-border-width:0;--ha-card-border-radius:16px;--spring:cubic-bezier(.34,1.5,.64,1);--pad:16px;--pad-in:12px;--pill:36px}
@container sf (max-width:700px){
  .wrap{--pad:14px} /* on .wrap: a container query cannot restyle its own container (:host) */
}
@media (orientation:landscape) and (max-height:500px){
  :host{--pad:12px;--pad-in:10px;--pill:32px}
}
.panel.panel,.gx.gx,.hhero.hhero,.room.room{padding:var(--pad)}
.hh-i.hh-i,.hh-i.tall.tall,.hh-np.hh-np,.atile.atile{padding:var(--pad-in)}
:is(.rt-v,.nchip,.chip,.fchip,.lamp,.rsw){min-height:var(--pill);height:var(--pill);padding-top:0;padding-bottom:0;padding-left:12px;padding-right:12px}
.rtitle .rnow .nchip{font-size:var(--fs-b);min-height:var(--pill)}
.chip.ibtn.ibtn{width:var(--pill);padding:0}
/* Desktop top card: playing lies flat (picture beside the text) and the weather icon is smaller, so the card is no taller than it needs to be */
@container sf (min-width:1151px){
  .hh-np .np-info{flex-direction:row;align-items:center;gap:10px}
  .hh-np{justify-content:center;gap:10px}
  .hhero .hh-i.wx.tall{gap:2px;line-height:1.3}
}
/* Home top card left column reads top down: headline (greeting, or what needs attention) with the theme button, people tiles, then what is on */
.hh-l.hh-l{justify-content:flex-start;gap:10px}
.hh-l .who.who{padding-right:0}
.hh-hd{display:flex;align-items:center;gap:8px;min-height:32px}
.hh-hd .hl{flex:1;margin:0;text-align:left}
/* relative, not static: the button's enlarged tap area (::before) anchors to it; static let it cover half the card */
.hh-hd>.thm{position:relative;order:-1;margin:0}
.pw.pw{height:auto;min-height:0;padding:8px 14px 8px 8px;gap:10px;border-radius:var(--r2);align-items:center}
.pw.pw .pp{width:32px;height:32px;font-size:var(--fs-b)}
.pw .pw-t.pw-t{display:flex;flex-direction:column;align-items:flex-start;gap:1px;line-height:1.25}
.pw .pw-s{font-size:var(--fs-s)}
.pw .pw-s ha-icon{--mdc-icon-size:14px}
.hh-top:empty{display:none}
/* Desktop top card is one row: alarm and door sit side by side instead of stacked, so the card is only as tall as its tallest tile */
@container sf (min-width:1151px){
  .hhero.hhero.hhero>*{grid-row:1 / span 1;grid-column:auto}
  .hh-hd{min-height:28px}
  .hhero>.hh-i:not(.tall){flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:6px}
  .hhero>.hh-i:not(.tall)>div{align-items:center}
  .hhero.hhero{grid-auto-flow:column;grid-template-rows:auto;grid-template-columns:minmax(0,1fr) repeat(3,minmax(120px,150px))}
  .hhero.hhero.has-np{grid-template-columns:minmax(0,1fr) minmax(200px,250px) repeat(3,minmax(120px,150px))}
  .hh-np.hh-np .np-art{width:56px;height:56px;border-radius:12px}
  .hh-np.hh-np .np-ctl button{width:38px;height:38px}
  .hh-np.hh-np{gap:12px}
  .hh-np.hh-np .np-info{justify-content:center;align-self:stretch}
  .hhero .hh-i.wx.tall.tall{flex-direction:column;text-align:center;justify-content:center;gap:6px}
  .hhero .hh-i.wx.tall>div{align-items:center}
  .hhero .hh-i.wx.tall svg{width:40px;height:40px;margin:0;flex:none}
}
.hh-i .wx-l .wx-t.wx-t{font-size:inherit!important;line-height:inherit}
.wx-l{display:inline-flex;align-items:baseline;gap:5px;flex-wrap:wrap;justify-content:center}
/* Review fixes. Sliders keep an 8 px track inside a 28 px touch area; a narrow Climate glance keeps the value and drops "in 24 h" from its trend chip. */
input[type=range]{-webkit-appearance:none;appearance:none;cursor:pointer;height:28px}
.dchip i{font-style:normal}
@container sf (max-width:1000px){
  .dchip i{display:none}
}
@container sf (max-width:700px){
  .head>.muted.small{white-space:nowrap}
}
/* System: one All clear tile spans the row; automation names wrap to two lines instead of being cut */
.glance>.gx:only-child{grid-column:1 / -1}
.runrow .h3.ellip{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:1.25}
/* More than five rooms: the room bar scrolls sideways instead of squeezing the names */
.nav.rooms-on.many{overflow-x:auto;scrollbar-width:none}.nav.rooms-on.many::-webkit-scrollbar{display:none}.nav.rooms-on.many>button{min-width:60px;flex-shrink:0}
/* Arc beside its list: it grows to the list's height (its own height stays the floor) */
@container sf (min-width:701px){.day{align-items:stretch}.arc{display:flex;flex-direction:column}.ap{flex:1 1 auto}}
/* Phone: 3 Earlier and 3 Coming up rows (5 and 4 on wider screens) */
@container sf (max-width:700px){.cu.x{display:none}}
@media (orientation:landscape) and (max-height:500px){.cu.x{display:none}}
/* Phone room cards (portrait and landscape): the bulb says "lights", so the word goes and "1 of 3 on" plus the switch fit inside the padding */
@container sf (max-width:700px){.rooms.home .rsw-l{display:none}.rsw-n{min-width:0;overflow:hidden;text-overflow:ellipsis}}
@media (orientation:landscape) and (max-height:500px){.rooms.home .rsw-l{display:none}.rsw-n{min-width:0;overflow:hidden;text-overflow:ellipsis}}
/* Selected menu-bar label, dark: a stronger text mix so every room colour reaches 4.5:1 (32% gave 4.14 to 4.37) */
.nav>button.active,.nav-rooms>button.active,.nav button.active:hover{color:color-mix(in oklab,var(--rc),var(--text) 50%)}
@container sf (max-width:700px){.dwdue .dws{display:grid;grid-template-columns:auto minmax(0,1fr);gap:0 8px}.dwdue .dws ha-icon{grid-row:span 2}.due{text-align:left}}
.np-txt:has(.np-bar){flex:1 1 auto;width:100%}
.np-bar{display:block;width:100%;height:3px;margin-top:5px;border-radius:3px;background:var(--line);overflow:hidden}
.np-bar i{display:block;height:100%;border-radius:inherit;background:var(--muted);transition:width .4s ease}
@media (orientation:landscape) and (max-height:500px){.hh-np.hh-np .np-art.wide{width:78px}}
/* TV sheet: cover over text; side by side on a phone in landscape */
.tvs{display:flex;flex-direction:column;align-items:center;gap:16px;text-align:center}
.tvs-art{flex:none;width:170px;aspect-ratio:2/3;border-radius:var(--r2);overflow:hidden;display:grid;place-items:center;background:var(--panel3);color:var(--muted)}
.tvs-art.wide{width:min(100%,360px);aspect-ratio:16/9}
.tvs-art img{width:100%;height:100%;object-fit:cover;display:block}
.tvs-txt{width:100%;min-width:0;display:flex;flex-direction:column;gap:6px;overflow-wrap:anywhere}
.tvs-ctl{justify-content:center;gap:10px;margin-top:10px}
.tvs-ctl button{width:44px;height:44px}
.tvs-ctl ha-icon{--mdc-icon-size:20px}
@media (orientation:landscape) and (max-height:500px){
  .tvs{flex-direction:row;text-align:left}
  .tvs-art{width:120px}
  .tvs-art.wide{width:220px}
  .tvs-txt{flex:1}
  .tvs-ctl{justify-content:flex-start}
  /* The playing tile makes the row taller than the greeting and names: centre them in it */
  .hhero.has-np>.hh-l.hh-l{justify-content:center}
}
/* Playing tile covers: large enough to recognise before the pop-up opens */
.hh-np.hh-np.hh-np .np-art{width:60px;height:60px;border-radius:12px}
@container sf (min-width:1151px){.hh-np.hh-np.hh-np .np-art{width:72px;height:72px}}
@media (orientation:landscape) and (max-height:500px){.hh-np.hh-np.hh-np .np-art{width:56px;height:56px}.hh-np.hh-np.hh-np .np-art.wide{width:100px}}
/* Player buttons never squash into ovals; four of them fit the narrow landscape tile */
.hh-np.hh-np .np-ctl button{flex:none}
@media (orientation:landscape) and (max-height:500px){.hh-np.hh-np.hh-np .np-ctl{gap:5px}.hh-np.hh-np.hh-np .np-ctl button{width:32px!important;height:32px;padding:0}}
/* Phone, portrait: cover on the left, title above the buttons on the right. The buttons lie over the foot of the text column, so the whole tile still opens the pop-up. */
@media (orientation:portrait),(min-height:501px){@container sf (max-width:700px){
  .hh-np.hh-np.hh-np{--art:94px;position:relative;display:block}
  .hh-np.hh-np.hh-np:has(.np-art.wide){--art:clamp(94px,calc(100cqw - 204px),140px)}
  .hh-np.hh-np .np-info{width:100%;align-items:flex-start;gap:12px}
  .hh-np.hh-np.hh-np .np-art{width:var(--art);height:94px}
  .hh-np.hh-np .np-txt{flex:1 1 0;align-self:center}
  .hh-np.hh-np:has(.np-ctl) .np-txt{align-self:flex-start;padding-bottom:44px}
  .hh-np.hh-np.hh-np .np-ctl{position:absolute;left:calc(var(--pad-in) + var(--art) + 12px);right:var(--pad-in);bottom:var(--pad-in);justify-content:center;gap:6px;pointer-events:none}
  .hh-np.hh-np.hh-np .np-ctl button{pointer-events:auto;width:38px!important;height:38px;padding:0}
}}
/* Cameras on Home: one tap opens a camera large and playing. Nothing streams on the page itself. */
.cams{display:grid;grid-template-columns:repeat(var(--cn,4),minmax(0,1fr));gap:8px}
.cbtn{display:flex;align-items:center;justify-content:center;gap:10px;min-width:0;min-height:48px;padding:var(--pad-in);border-radius:var(--r2);background:var(--panel2);font-size:var(--fs-b);font-weight:600;text-align:center;transition:background .2s,transform .2s}
.cbtn span{min-width:0;max-width:100%;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.cbtn ha-icon{--mdc-icon-size:22px;flex:none;color:var(--muted)}
.cbtn.off{color:var(--muted)}
.cbtn:active{transform:scale(.985)}
@media (hover:hover){.cbtn:hover{background:var(--panel3)}}
@container sf (max-width:700px){.cbtn{flex-direction:column;gap:6px;padding:10px 2px;font-size:var(--fs-s)}}
@container sf (min-width:701px){.sheet.camsheet{width:min(960px,calc(100vw - 24px),calc((100dvh - 150px) * 16 / 9))}}
/* Security: alarm and counts beside the activity log. The left column sets the height and the log scrolls inside its card; stacked on a phone. */
.evl{flex:1;min-width:0;display:flex;align-items:baseline;gap:8px}
.evl .h3{flex:none;font-size:var(--fs-b)}
.cols.sec .ev{padding-block:6px;min-height:36px}
@media (pointer:coarse){.cols.sec .ev{min-height:42px}}
.cols.sec .seccnt.seccnt .afoot.afoot{flex:1 1 auto;margin:0;grid-template-columns:repeat(2,minmax(0,1fr))}
.seccnt .atile{align-content:center}
@container sf (min-width:701px){
  .cols.sec{grid-template-columns:minmax(0,2fr) minmax(0,3fr)}
  .cols.sec .salarm .grid-checks{grid-template-columns:minmax(0,1fr)}
  .cols.sec .salarm .grid-checks:has(>:nth-child(6)){grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container sf (max-width:700px){.cols.sec .timeline.scroll.fill{height:auto;max-height:400px}}
@media (orientation:landscape) and (max-height:500px){.cols.sec .timeline.scroll.fill{height:0;min-height:200px;max-height:none}}
.xs{font-style:normal}
.evl.trig .h3{color:color-mix(in oklab,var(--bad),var(--text) var(--tm))}
@container sf (max-width:700px){
  .salarm .check .ellip{white-space:normal;line-height:1.25}
  .rsw .xs{display:none}
}

.ev .t{width:auto;min-width:44px;white-space:nowrap}
@media (min-width:701px){.eh-grid.no-pr{grid-template-columns:1fr 1fr}}
@media (min-width:1151px){.hhero,.hhero.has-np,.hhero:not(.has-np){grid-template-columns:var(--hcols)}.hhero.one-sec>.hh-i:not(.tall){grid-row:1 / span 2}}
@media (min-width:1151px){.rooms{grid-template-columns:repeat(var(--rn,4),minmax(0,1fr))}}
@media (max-width:1150px){.rooms>.room:last-child:nth-child(odd){grid-column:1 / -1}.hhero.no-sec .hh-i.wx.tall{grid-column:1 / -1;grid-row:auto;flex-direction:row;text-align:left;justify-content:center;gap:12px}
  .hhero.no-wx>.hh-i:not(.tall){grid-column:auto}.hhero.one-sec:not(.no-wx)>.hh-i:not(.tall){grid-row:span 2}}
`;
// Parsed once and shared by every card instance; re-renders swap markup only.
const SHEET = (() => { try { const sh = new CSSStyleSheet(); sh.replaceSync(CSS); return sh; } catch { return null; } })();

if (!customElements.get('spacefox-dashboard-card')) customElements.define('spacefox-dashboard-card', SpacefoxDashboardCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'spacefox-dashboard-card', name: 'SpaceFox dashboard', description: 'A whole dashboard, one card per view, built from your areas.' });
console.info(`%c SPACEFOX %c ${VERSION} `, 'background:#ffb59e;color:#18191b;border-radius:4px 0 0 4px', 'background:#2c2f33;color:#e8e8e8;border-radius:0 4px 4px 0');
