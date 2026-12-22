#!/usr/bin/env python3
"""Thumbnail and exact length of a YouTube video, looked up by title and channel.

Argument: base64 of SmartTube's media description ("title, channel • views • date, null").
Prints {"pic": url, "len": seconds}, empty when title and channel do not both match.
The key comes from secrets.yaml. The cache holds hashes, never titles. Google allows
100 searches a day, so misses are cached too.
"""
import base64, hashlib, html, json, os, re, sys, time, unicodedata, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, ".cache", "youtube_art.json")
DAY = 86400


def api(path, key, **q):
    req = urllib.request.Request(f"https://www.googleapis.com/youtube/v3/{path}?{urllib.parse.urlencode(q)}",
                                 headers={"X-Goog-Api-Key": key})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.load(r)


def plain(s):
    return "".join(c for c in unicodedata.normalize("NFKD", html.unescape(s)).lower() if c.isalnum())


def lookup(title, channel, key):
    # Title only, no emoji: adding the channel or an emoji made YouTube return unrelated videos.
    q = "".join(c for c in title if unicodedata.category(c) not in ("So", "Sk", "Cf", "Mn")).strip() or title
    items = api("search", key, part="snippet", type="video", maxResults=25, q=q).get("items", [])
    hit = next((i for i in items if plain(i["snippet"]["title"]) == plain(title)
                and plain(i["snippet"]["channelTitle"]) == plain(channel)), None)
    if not hit:
        return {"pic": "", "len": 0}
    vid = hit["id"]["videoId"]
    found = api("videos", key, part="contentDetails", id=vid).get("items", [])
    m = re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", found[0]["contentDetails"].get("duration", "") if found else "")
    d, h, mi, s = (int(x or 0) for x in m.groups()) if m else (0, 0, 0, 0)
    return {"pic": f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg", "len": d * DAY + h * 3600 + mi * 60 + s}


def main():
    text = base64.b64decode(sys.argv[1]).decode() if len(sys.argv) > 1 else ""
    m = re.match(r"^(.*), ([^•]*?) •", text)
    if not m:
        return {"pic": "", "len": 0}
    title, channel = m.groups()
    k, now = hashlib.sha256(f"{title}|{channel}".encode()).hexdigest()[:24], time.time()
    try:
        with open(CACHE) as f:
            cache = json.load(f)
    except (OSError, ValueError):
        cache = {}
    c = cache.get(k)
    if c and now - c["t"] < (30 * DAY if c["pic"] else DAY):
        return {"pic": c["pic"], "len": c["len"]}
    with open(os.path.join(ROOT, "secrets.yaml")) as f:
        key = re.search(r"^youtube_api_key:\s*[\"']?([^\"'\s#]+)", f.read(), re.M)
    if not key:
        return {"pic": "", "len": 0, "error": "no key"}
    try:
        out = lookup(title, channel, key[1])
    except Exception as e:  # quota or network: not cached, but the sensor asks once per video
        return {"pic": "", "len": 0, "error": f"{type(e).__name__} {getattr(e, 'code', '')}".strip()}
    cache[k] = {"t": now, **out}
    cache = dict(sorted(cache.items(), key=lambda x: -x[1]["t"])[:300])
    with open(CACHE + ".tmp", "w") as f:
        json.dump(cache, f)
    os.replace(CACHE + ".tmp", CACHE)
    return out


print(json.dumps(main()))
