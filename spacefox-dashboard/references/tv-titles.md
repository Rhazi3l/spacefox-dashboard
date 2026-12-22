# Titles, posters and progress for a TV (optional)

By default the card only knows which app is open on an Android TV or Google TV box. With this setup the playing tile shows the title, episode or channel, artwork and how far in it is, for SmartTube and Nuvio. Tested on a Google TV Streamer. Other apps keep showing their name. Tapping the tile then opens a sheet with the large cover, the full title and the playback buttons; its More controls button opens Home Assistant's own pop-up, which only knows the app.

Offer it only when the owner has such a box and uses one of these apps. It is more work than the rest of the dashboard, so never set it up unasked. Agree each of these first:

- **USB debugging stays on.** Home Assistant holds a key with broad control of the TV; every other device still needs approval on the TV. The TV needs a fixed address.
- **Lookups leave the house.** Nuvio titles go from the browser to Cinemeta (Nuvio's default catalogue, no key), once per title and device every 30 days. SmartTube titles go from Home Assistant to Google, linked to the owner's API key.
- **Two config edits and a restart.**

## Set up

1. On the TV, turn on USB debugging. Wireless debugging is not needed when port 5555 answers.
2. Add the **Android Debug Bridge** integration (host, port 5555). The owner ticks "Always allow" on the TV. In its options set the screenshot interval to 0 and the app list off: the card uses neither.
3. Rename its media player to `media_player.living_room_tv_adb`. The TV's normal player (Android TV Remote integration) is `media_player.living_room_tv_remote` here and is the one the card lists. Leave the new device without an area, or the TV shows twice. The sensor must be the card's player without `media_player.` and `_remote`, plus `_playing`: here `sensor.living_room_tv_playing`.
4. Add the sensor below under `template:`, one block per TV, with that TV's names.
5. Leave viewing history out of the recorder:

```yaml
recorder:
  exclude:
    entity_globs:
      - media_player.*_tv_adb
      - sensor.*_tv_playing
```

6. For SmartTube artwork and length, copy `scripts/youtube_art.py` to `/config/scripts/`. The owner creates a YouTube Data API v3 key, restricted to that API, and puts it in `secrets.yaml` as `youtube_api_key` themselves: never ask for it in chat, never print it. Then add:

```yaml
shell_command:
  youtube_art: python3 /config/scripts/youtube_art.py {{ ((state_attr('media_player.' ~ room ~ '_tv_adb', 'adb_response') or '') | regex_findall('description=(.*)') | first | default('')) | base64_encode }}
```

   Without this step, leave the `shell_command.youtube_art` step out of the sensor.
7. Check the config, ask, then restart Home Assistant.

## The sensor

```yaml
template:
  - triggers:
      - trigger: state
        entity_id: media_player.living_room_tv_adb
        to: null
      - trigger: state
        entity_id: media_player.living_room_tv_remote
        attribute: app_id
      - trigger: time_pattern
        seconds: /30
        id: tick
    conditions:
      - condition: template
        value_template: >-
          {{ trigger.id != 'tick' or state_attr('media_player.living_room_tv_remote', 'app_id')
             in ['org.smarttube.beta', 'org.smarttube.stable', 'com.nuvio.tv', 'com.google.android.tv.remote.service'] }}
    actions:
      - variables:
          remote_app: "{{ state_attr('media_player.living_room_tv_remote', 'app_id') or '' }}"
          # Some Chromecasts name their own remote service as the open app, so the real one is read over ADB
          poll: >-
            {{ remote_app in ['org.smarttube.beta', 'org.smarttube.stable', 'com.nuvio.tv', 'com.google.android.tv.remote.service']
               and has_value('media_player.living_room_tv_adb') }}
      - if: "{{ poll }}"
        then:
          - action: androidtv.adb_command
            continue_on_error: true
            target:
              entity_id: media_player.living_room_tv_adb
            data:
              # `echo end`: an empty answer would leave the previous one in place
              command: "A=$(dumpsys window | grep -m1 mCurrentFocus | sed 's/.* u0 //; s/[/}].*//'); echo app=$A; dumpsys media_session | grep -A12 package=${A:-none} | grep -E 'state=Play|metadata:'; cut -d. -f1 /proc/uptime; echo end"
      - variables:
          out: "{{ (state_attr('media_player.living_room_tv_adb', 'adb_response') or '') if poll else '' }}"
          app: "{{ (out | regex_findall('app=([a-zA-Z0-9_.]+)') | first | default('')) if poll else remote_app }}"
          yt: null
      # Thumbnail and length, asked once per SmartTube video; no title in the call, so none reaches the recorder
      - if: >-
          {{ 'smarttube' in app and '•' in out and (out | regex_findall('description=(.*)') | first | default(''))
             != state_attr('sensor.living_room_tv_playing', 'description') }}
        then:
          - action: shell_command.youtube_art
            continue_on_error: true
            data:
              room: living_room
            response_variable: yt
    sensor:
      - name: Living Room TV Playing
        unique_id: living_room_tv_playing
        icon: mdi:television-play
        # playing, paused, ... or off (app open, nothing loaded); unknown = not one of these apps, or no ADB
        state: "{{ (out | regex_findall('state=([A-Z_]+)[(]') | first | default('off') | lower) if poll and app in ['org.smarttube.beta', 'org.smarttube.stable', 'com.nuvio.tv'] else none }}"
        attributes:
          app_id: "{{ app }}"
          description: "{{ out | regex_findall('description=(.*)') | first | default('') }}"
          # Seconds into the video now: the last reported position plus the time since, on the TV's own clock
          position: >-
            {% set p = out | regex_findall('[{]state=([A-Z_]+)[(].*?position=([0-9]+).*?speed=([0-9.]+), updated=([0-9]+)') | first | default(none) %}
            {% set up = out | regex_findall('(?m)^ *([0-9]+)$') | last | default(none) %}
            {{ (p[1] | int / 1000 + (([up | int - p[3] | int / 1000, 0] | max) * p[2] | float if p[0] == 'PLAYING' and up else 0)) | round | int if p else none }}
          pic: >-
            {{ (yt.stdout | from_json(default={})).get('pic', '') if yt and yt.stdout
               else this.attributes.get('pic', '') if out and this.attributes.get('description') == (out | regex_findall('description=(.*)') | first | default('')) else '' }}
          length: >-
            {{ (yt.stdout | from_json(default={})).get('len', 0) if yt and yt.stdout
               else this.attributes.get('length', 0) if out and this.attributes.get('description') == (out | regex_findall('description=(.*)') | first | default('')) else 0 }}
```

## Behaviour and limits

- The TV reports the position, never the length. A Nuvio length is the show's usual one ("12 of about 23 min") and the bar goes when an episode runs more than 10% over; a SmartTube length is exact ("9 of 14 min").
- Artwork needs an exact match: name for a show, name and year for a film, title and channel for a video. Otherwise the TV icon stays.
- Google allows 100 searches a day on a free key. Each video is asked once and kept 30 days, under a hash.
- Titles refresh every 30 seconds, sooner when the TV's state changes. A paused title leaves the tile.
- An empty ADB answer leaves the previous one in place, so the command always ends with `echo end`.
- Another app can keep an old paused session with a title, so the command reads only the open app's session.
- Home Assistant's own app for Android TV cannot read what other apps play.
