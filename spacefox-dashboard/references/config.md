# Card options

Every view holds the same card config plus its own `page`. `spacefox.py build` writes `page` and `dashboard` for you. Everything else is optional: the card discovers it, and an option only overrides.

```yaml
type: custom:spacefox-dashboard-card
page: home                 # home | climate | energy | security | system | <room view>
dashboard: spacefox-home   # this dashboard's url_path, for links between pages
```

## Rooms

```yaml
rooms:                     # which areas, in this order. Default: every indoor area with anything to show
  - living_room            # an area_id on its own is enough
  - area: bedroom
    name: Bedroom          # default: the area name
    icon: mdi:bed          # default: the area icon
    view: bedroom          # the view path; default: area_id with - for _
    color: var(--c-4)      # default: --c-1..--c-4 in turn; any token or hex
    temperature: sensor.bedroom_temperature   # pins one sensor; default: every temperature sensor in the area, averaged
    humidity: sensor.bedroom_humidity
    co2: sensor.bedroom_co2                   # default: every CO₂ sensor in the area, highest shown
    battery: sensor.bedroom_sensor_battery    # default: the lowest battery among the room's climate sensors
    camera: camera.bedroom                    # default: the area's first camera
    lights: [light.bed, light.bedside]        # default: every light in the area
    fans: [fan.bedroom]                       # default: every fan in the area
    covers: [cover.bedroom_blind]             # default: curtains, blinds, shades, shutters
    media: [media_player.bedroom_speaker]     # default: every player; TVs and consoles go to Screens
    exclude: [light.night_light]              # drop entities from discovery
```

Without `rooms`, every area is a room, so a new area in Home Assistant gets a Home card, a Climate card and a room page by itself. Discovery skips areas whose name says outdoors (outside, garden, yard, patio, balcony, terrace, and the same words in German, French, Spanish, Portuguese, Italian and Dutch); their temperature sensor becomes the outdoor reading. An area listed in `rooms` is always shown, whatever its name. To leave other areas out, list them:

```yaml
exclude_areas: [garage, loft]
```

A room with several sensors of one kind combines them on Home and the room page: temperature and humidity averaged, CO₂ the highest, battery the lowest. Climate shows each sensor as its own line and meter. A sensor that belongs to a fan, TV, lamp or other appliance is ignored, since it measures the device rather than the room. Pin one with `temperature`, `humidity` or `co2` when the average misleads (a sensor by a radiator, say).

A room without its own dashboard view opens inside the current view (`?room=<area_id>`), so no view has to be added for it.

## People and presence

```yaml
people:                    # default: every person.* entity
  - entity: person.alex
    name: Alex             # default: the person's name
    presence: binary_sensor.alex_home   # optional; on = home. Default: the person's state is "home"
```

Places come from zones. A zone named like "Work" or "Office" or "School" shows the briefcase and the work colour; any other zone shows its name in the away colour.

## House-wide

| Option | Default | Notes |
|---|---|---|
| `weather` | first `weather.*` | hero tile, rain line, day forecast |
| `weather_backup` | none | used while `weather` is unavailable |
| `outside` | an outdoor-area temperature sensor | Climate's Outside line; without it the weather temperature is shown, with no history |
| `alarm` | first `alarm_control_panel.*` | `false` hides it. Only the modes the panel supports are offered |
| `door` | first door `binary_sensor` | the front door; `false` hides it |
| `doorbell` | first doorbell `event.*` | `false` hides it |
| `door_camera` | the doorbell's or door's sibling camera | opens in the door sheet |
| `cameras` | every `camera.*` | the camera row on Home; list of ids or `{entity, name}`. Keep names short ("Office"). A camera's own motion or person `event.*` is found by itself and listed in Security's activity |
| `security_sensors` | up to 8 door, window, garage or motion sensors | Security page checks |
| `media_groups` | none | whole-home speaker groups, shown first in Now playing |
| `night_room` | first area named like a bedroom (seven languages) | the Climate "nights" card; `false` hides it |
| `events` | none | day-arc events, see below |
| `energy` | read from HA's Energy settings | `false` hides Energy; or give statistic ids, see below |
| `battery_low` | 15 | % under which a battery is flagged |
| `battery_ignore` | none | battery entities never to flag. Phones and watches (Companion app) are always skipped |
| `offline_ignore` | none | one entity of each device never to report as offline, such as a fan unplugged for the winter |
| `stale_after` | 24 | hours of silence after which a room sensor's reading turns grey and shows its age; `false` turns it off. Lower it (3 suits most Zigbee sensors) when the sensors report often |
| `locale` | the user's HA language | dates, times and number format |
| `time_format` | the user's HA setting | 12 or 24 |
| `currency` | HA's currency | Energy money |
| `temperature_unit` | HA's unit system | `°C` or `°F`; bands are converted |

## Links that open a camera

`/<dashboard>/home?camera=<name>` opens that camera, playing, where `<name>` is the entity ID without `camera.`. The parameter leaves the URL once used. It is made for notifications: set it as `clickAction` (Android) or `url` (iPhone). Two useful automations, built only when the user asks, because they send notifications:

```yaml
alias: Doorbell
triggers:
  - trigger: state
    entity_id: event.front_door_chime
    not_from: [unknown, unavailable]   # a restart restores the event and must not ring
    not_to: [unknown, unavailable]
actions:
  - action: notify.mobile_app_phone
    data:
      title: Doorbell
      message: Someone is at the front door. Tap to see the camera.
      data: { tag: doorbell, channel: Doorbell, importance: high, priority: high, ttl: 0, clickAction: "/dashboard-spacefox/home?camera=front_door" }
```

For movement while away, trigger the same way on each camera's motion `event.*`, require everyone to be away, and let plain motion notify at most once every 15 minutes (pets), while a person always notifies:

```yaml
conditions:
  - condition: template
    value_template: >-
      {{ trigger.to_state.attributes.event_type == 'camera_person'
         or (trigger.to_state.attributes.event_type == 'camera_motion'
             and (this.attributes.last_triggered is none
                  or now() - this.attributes.last_triggered > timedelta(minutes=15))) }}
```

The event types above are the Nest integration's; other cameras name theirs differently. Nest cameras send only the events turned on in the Google Home app.

## Events (the day arc)

```yaml
events:
  - entity: sensor.feeder_next_feed     # a timestamp sensor holding a future time shows in Coming up
    name: Cat feed
    icon: mdi:cat
  - entity: sensor.feeder_last_feed     # a timestamp in the past marks Earlier
    name: Cat fed
    icon: mdi:cat
  - entity: binary_sensor.garage_door   # any other entity marks Earlier each time it turns to `state`
    name: Garage opened
    icon: mdi:garage-open
    state: 'on'
```

Door openings, doorbell rings and alarm changes are added on their own. The same event within 15 minutes becomes one row with a count ("Cat fed ×2"), and pins closer than 34 px on screen share one pin.

## Energy without the Energy settings

Use this when the Energy page should show statistics that aren't in the Energy settings. It also helps on cores where only admins can read those settings.

```yaml
energy:
  electricity: [sensor.grid_import_energy]
  electricity_cost: [sensor.grid_import_cost]
  gas: [sensor.gas_meter]
  gas_cost: []
  gas_unit: m³
```

Prices on the Energy page are worked out from pairs of days on the same tariff: unit price × units + a daily standing charge. They show only where the cost series allows it.
