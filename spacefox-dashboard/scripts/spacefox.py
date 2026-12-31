#!/usr/bin/env python3
"""SpaceFox dashboard helper: discover a house, build the dashboard config, install it safely.

Stdlib only. Talks to Home Assistant's WebSocket API with either
  HA_URL (for example http://homeassistant.local:8123) and HA_TOKEN (a long-lived access token), or
  SUPERVISOR_TOKEN, which is set inside Home Assistant add-ons (Claude Code add-on, Terminal and SSH).

  spacefox.py discover                      what the card would find: rooms, people, alarm, door, energy...
  spacefox.py build   plan.json [--yaml]    print the dashboard config (JSON, or YAML for the raw config editor)
  spacefox.py install plan.json [--dry-run] add the card resource, create the dashboard, save its views
  spacefox.py remove  <url_path>            delete a dashboard this script made (refuses any other)

plan.json: {"dashboard": "spacefox-home", "title": "SpaceFox", "icon": "mdi:rocket-launch-outline",
            "resource": "/local/spacefox-dashboard-card.js", "card": { ...card options, see references/config.md }}

Install never touches an existing dashboard unless every card on it is a SpaceFox card, so a user's own
dashboards cannot be overwritten by mistake.
"""
import base64, json, os, re, socket, ssl, struct, sys
from urllib.parse import urlparse

CARD = 'custom:spacefox-dashboard-card'
PAGES = [('home', 'Home', 'mdi:home-outline'), ('climate', 'Climate', 'mdi:thermometer'), ('energy', 'Energy', 'mdi:lightning-bolt-outline'),
         ('security', 'Security', 'mdi:shield-outline'), ('system', 'System', 'mdi:cog-outline')]
OUTDOOR = re.compile(r'outside|outdoor|garden|yard|patio|balcon|balkon|exterior|ext[eé]rieur|terra[cs]|garten|au(ss|ß)en|jardi|jardí|giardin|esterno|tuin|buiten|varanda|veranda', re.I)


class WS:
    """Minimal WebSocket client (RFC 6455) for Home Assistant: text frames, masking, fragmentation, TLS."""

    def __init__(self):
        if os.environ.get('HA_URL') and os.environ.get('HA_TOKEN'):
            u = urlparse(os.environ['HA_URL']); tls = u.scheme == 'https'
            host, port, path, token = u.hostname, u.port or (443 if tls else 80), (u.path.rstrip('/') + '/api/websocket'), os.environ['HA_TOKEN']
        elif os.environ.get('SUPERVISOR_TOKEN'):
            host, port, path, token, tls = 'supervisor', 80, '/core/websocket', os.environ['SUPERVISOR_TOKEN'], False
        else:
            sys.exit('Set HA_URL and HA_TOKEN (a long-lived access token from your HA profile), or run inside an add-on.')
        raw = socket.create_connection((host, port), timeout=60)
        self.s = ssl.create_default_context().wrap_socket(raw, server_hostname=host) if tls else raw
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f'GET {path} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
                        f'Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n').encode())
        head = b''
        while b'\r\n\r\n' not in head:
            chunk = self.s.recv(1)
            if not chunk: sys.exit('Connection closed during the handshake.')
            head += chunk
        if b' 101 ' not in head.split(b'\r\n')[0]: sys.exit(f'WebSocket handshake refused: {head.splitlines()[0].decode(errors="replace")}')
        self.n = 0
        if self.recv().get('type') != 'auth_required': sys.exit('Unexpected first message from Home Assistant.')
        self.send({'type': 'auth', 'access_token': token})
        if self.recv().get('type') != 'auth_ok': sys.exit('Authentication failed: check the token.')

    def _read(self, n):
        b = b''
        while len(b) < n:
            c = self.s.recv(n - len(b))
            if not c: raise ConnectionError('socket closed')
            b += c
        return b

    def send(self, obj):
        data = json.dumps(obj).encode(); mask = os.urandom(4); n = len(data)
        hdr = bytes([0x81]) + (bytes([0x80 | n]) if n < 126 else bytes([0x80 | 126]) + struct.pack('!H', n) if n < 65536 else bytes([0x80 | 127]) + struct.pack('!Q', n))
        self.s.sendall(hdr + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def recv(self):
        buf = b''
        while True:
            b0, b1 = self._read(2); op, n = b0 & 0x0F, b1 & 0x7F
            if n == 126: n = struct.unpack('!H', self._read(2))[0]
            elif n == 127: n = struct.unpack('!Q', self._read(8))[0]
            payload = self._read(n)
            if op == 9: self.s.sendall(bytes([0x8A, 0x80]) + os.urandom(4)); continue  # ping -> pong
            if op == 8: raise ConnectionError('closed by server')
            buf += payload
            if b0 & 0x80: return json.loads(buf)

    def call(self, msg, ok_missing=False):
        self.n += 1; self.send({**msg, 'id': self.n})
        while True:
            r = self.recv()
            if r.get('id') == self.n and r.get('type') == 'result':
                if not r.get('success'):
                    if ok_missing: return None
                    raise RuntimeError(f"{msg['type']}: {r.get('error', {}).get('message')}")
                return r.get('result')


def discover(ws):
    states = {s['entity_id']: s for s in ws.call({'type': 'get_states'})}
    ents = {e['entity_id']: e for e in ws.call({'type': 'config/entity_registry/list'})}
    devs = {d['id']: d for d in ws.call({'type': 'config/device_registry/list'})}
    areas = ws.call({'type': 'config/area_registry/list'})
    usable = [i for i in states if not (ents.get(i, {}).get('hidden_by') or ents.get(i, {}).get('entity_category'))]
    area_of = lambda i: (ents.get(i) or {}).get('area_id') or devs.get((ents.get(i) or {}).get('device_id'), {}).get('area_id')
    dc = lambda i: states[i]['attributes'].get('device_class')
    name = lambda i: states[i]['attributes'].get('friendly_name', i)
    dom = lambda d: [i for i in usable if i.startswith(d + '.')]
    meas = lambda i: states[i]['attributes'].get('state_class') == 'measurement'
    rooms, outdoor = [], []
    for a in areas:
        aid = a['area_id']; mine = [i for i in usable if area_of(i) == aid]
        pick = lambda cls: [i for i in mine if i.startswith('sensor.') and dc(i) == cls and meas(i)]
        r = {'area': aid, 'name': a['name'], 'icon': a.get('icon'), 'temperature': pick('temperature'), 'humidity': pick('humidity'),
             'co2': pick('carbon_dioxide'), 'lights': [i for i in mine if i.startswith('light.')], 'fans': [i for i in mine if i.startswith('fan.')],
             'covers': [i for i in mine if i.startswith('cover.') and dc(i) in (None, 'curtain', 'blind', 'shade', 'shutter', 'awning')], 'media': [i for i in mine if i.startswith('media_player.')],
             'cameras': [i for i in mine if i.startswith('camera.')]}
        (outdoor if OUTDOOR.search(re.sub('wintergarten', '', f"{aid} {a['name']}", flags=re.I)) else rooms).append(r)
    unassigned_lights = [i for i in dom('light') if not area_of(i)]
    prefs = ws.call({'type': 'energy/get_prefs'}, ok_missing=True) or {}
    srcs = [s.get('type') for s in prefs.get('energy_sources', [])]
    ts_future = [i for i in dom('sensor') if dc(i) == 'timestamp' and states[i]['state'] not in ('unknown', 'unavailable') and states[i]['state'] > __import__('datetime').datetime.now(__import__('datetime').timezone.utc).isoformat()]
    dash = ws.call({'type': 'lovelace/dashboards/list'})
    res = ws.call({'type': 'lovelace/resources'}, ok_missing=True) or []
    cfg = ws.call({'type': 'get_config'})
    return {
        'rooms': rooms, 'outdoor_areas': outdoor, 'lights_without_area': unassigned_lights,
        'people': [{'entity': i, 'name': name(i), 'state': states[i]['state']} for i in dom('person')],
        'presence_candidates': [i for i in dom('binary_sensor') if dc(i) in ('presence', 'occupancy') and 'home' in i],
        'weather': dom('weather'), 'alarm': dom('alarm_control_panel'),
        'doors': [i for i in dom('binary_sensor') if dc(i) == 'door'], 'doorbells': [i for i in dom('event') if dc(i) == 'doorbell'],
        'security_sensors': [i for i in dom('binary_sensor') if dc(i) in ('door', 'window', 'garage_door', 'opening', 'motion') and (ents.get(i) or {}).get('platform') != 'mobile_app'],
        'cameras': dom('camera'), 'media_players': dom('media_player'),
        'outdoor_temperature': [i for i in dom('sensor') if dc(i) == 'temperature' and meas(i) and OUTDOOR.search(f"{area_of(i) or ''} {i} {name(i)}") and not re.search(r'mean|average|dew|chill|apparent|feels|heat_index|_min|_max', i)],
        'energy_sources': srcs, 'event_candidates': ts_future,
        'dashboards': [d['url_path'] for d in dash], 'spacefox_resources': [r['url'] for r in res if 'spacefox' in r.get('url', '')],
        'locale_hints': {'unit_system': cfg.get('unit_system', {}).get('temperature'), 'currency': cfg.get('currency'), 'country': cfg.get('country'), 'time_zone': cfg.get('time_zone')},
    }


def build(plan):
    url = plan['dashboard']
    if '-' not in url: sys.exit('Home Assistant needs a hyphen in a dashboard url_path, for example "spacefox-home".')
    card = {**plan.get('card', {}), 'dashboard': url}
    rooms = [r if isinstance(r, dict) else {'area': r} for r in card.get('rooms', [])]
    # Without rooms the card follows Home Assistant's areas by itself, and each room opens inside the current view.
    view = lambda path, title, page, icon, sub=True: {'type': 'panel', 'title': title, 'path': path, 'icon': icon, **({'subview': True} if sub else {}), 'cards': [{'type': CARD, **card, 'page': page}]}
    views = [view('home', 'Home', 'home', 'mdi:home-outline', False)]
    views += [view(p, t, p, i) for p, t, i in PAGES[1:-1]]
    views += [view(r.get('view') or r['area'].replace('_', '-'), r.get('name') or r['area'].replace('_', ' ').title(), r.get('view') or r['area'].replace('_', '-'), r.get('icon') or 'mdi:texture-box') for r in rooms]
    views.append(view('system', 'System', 'system', 'mdi:cog-outline'))
    return {'title': plan.get('title', 'SpaceFox'), 'views': views}


def to_yaml(o, ind=0):
    pad = '  ' * ind
    if isinstance(o, dict):
        if not o: return '{}'
        out = []
        for k, v in o.items():
            if isinstance(v, (dict, list)) and v: out.append(f'{pad}{k}:\n{to_yaml(v, ind + 1)}')
            else: out.append(f'{pad}{k}: {to_yaml(v, 0) if isinstance(v, (dict, list)) else json.dumps(v)}')
        return '\n'.join(out)
    if isinstance(o, list):
        if not o: return '[]'
        out = []
        for v in o:
            if isinstance(v, dict) and v:
                inner = to_yaml(v, ind + 1).split('\n'); inner[0] = f'{pad}- ' + inner[0].lstrip()
                out.append('\n'.join(inner))
            else: out.append(f'{pad}- {json.dumps(v) if not isinstance(v, list) else to_yaml(v, 0)}')
        return '\n'.join(out)
    return json.dumps(o)


def owned(ws, url):
    cfg = ws.call({'type': 'lovelace/config', 'url_path': url}, ok_missing=True)
    cards = [c for v in (cfg or {}).get('views', []) for c in v.get('cards', [])]
    return all(c.get('type') == CARD for c in cards)  # an empty dashboard counts: nothing to lose


def card_file_check(res_url):
    """Refuse to point a resource at nothing: the card file must already be served."""
    name = res_url.split('?')[0].rsplit('/', 1)[-1]
    if os.environ.get('HA_URL'):
        from urllib.request import urlopen
        try:
            with urlopen(os.environ['HA_URL'].rstrip('/') + res_url.split('?')[0], timeout=10) as r: ok = r.status == 200
        except Exception: ok = False
        if not ok: sys.exit(f'{res_url} is not served yet: copy {name} into the www folder of the HA config first (restart HA if www/ was just created). Nothing was changed.')
    elif not any(os.path.exists(f'{d}/www/{name}') for d in ('/homeassistant', '/config')):
        sys.exit(f'{name} is not in the www folder of the HA config yet: copy it there first. Nothing was changed.')


def install(ws, plan, dry):
    url, res_url = plan['dashboard'], plan.get('resource', '/local/spacefox-dashboard-card.js')
    cfg = build(plan); steps = []
    card_file_check(res_url)
    existing = {d['url_path']: d for d in ws.call({'type': 'lovelace/dashboards/list'})}
    if url in existing and not owned(ws, url):
        sys.exit(f'"{url}" already exists and is not a SpaceFox dashboard. Pick another url_path; nothing was changed.')
    res = ws.call({'type': 'lovelace/resources'}, ok_missing=True)
    if res is None: steps.append(('manual', f'Add the resource {res_url} (JavaScript module) in Settings > Dashboards > Resources: this install uses YAML resources.'))
    else:
        mine = [r for r in res if r['url'].split('?')[0] == res_url]
        steps.append(('resource_update', mine[0]['id']) if mine else ('resource_create', None))
    steps.append(('dashboard_keep', url) if url in existing else ('dashboard_create', url))
    steps.append(('config_save', url))
    if dry:
        print(json.dumps({'would_do': steps, 'views': [v['path'] for v in cfg['views']]}, indent=1)); return
    import time
    ver = plan.get('version') or str(int(time.time()))
    for kind, arg in steps:
        if kind == 'resource_create': ws.call({'type': 'lovelace/resources/create', 'res_type': 'module', 'url': f'{res_url}?v={ver}'})
        elif kind == 'resource_update': ws.call({'type': 'lovelace/resources/update', 'resource_id': arg, 'res_type': 'module', 'url': f'{res_url}?v={ver}'})
        elif kind == 'dashboard_create': ws.call({'type': 'lovelace/dashboards/create', 'url_path': url, 'title': plan.get('title', 'SpaceFox'), 'icon': plan.get('icon', 'mdi:rocket-launch-outline'), 'show_in_sidebar': plan.get('sidebar', True), 'require_admin': False, 'mode': 'storage'})
        elif kind == 'config_save': ws.call({'type': 'lovelace/config/save', 'url_path': url, 'config': cfg})
        elif kind == 'manual': print('MANUAL STEP:', arg)
    print(f'Installed: /{url}/home ({len(cfg["views"])} views)')


def remove(ws, url):
    d = [x for x in ws.call({'type': 'lovelace/dashboards/list'}) if x['url_path'] == url]
    if not d: sys.exit(f'No dashboard "{url}".')
    if not owned(ws, url): sys.exit(f'"{url}" holds cards that are not SpaceFox cards; refusing to delete it.')
    ws.call({'type': 'lovelace/dashboards/delete', 'dashboard_id': d[0]['id']})
    print(f'Deleted dashboard {url}. The card resource and the JS file were left in place.')


if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or a[0] not in ('discover', 'build', 'install', 'remove'): sys.exit(__doc__)
    if a[0] == 'build':
        out = build(json.load(open(a[1])))
        print(to_yaml(out) if '--yaml' in a else json.dumps(out, indent=1)); sys.exit()
    ws = WS()
    if a[0] == 'discover': print(json.dumps(discover(ws), indent=1))
    elif a[0] == 'install': install(ws, json.load(open(a[1])), '--dry-run' in a)
    elif a[0] == 'remove': remove(ws, a[1])
