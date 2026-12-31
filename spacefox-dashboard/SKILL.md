---
name: spacefox-dashboard
description: Builds a SpaceFox-style Home Assistant dashboard for any house from its own areas and entities. SpaceFox is a calm dark-first dashboard with a Home page, room pages, Climate, Energy, Security and System. The skill finds the rooms, lights, sensors, people, alarm, door, cameras and energy sources, asks a few preference questions, and installs everything as a NEW dashboard, so existing dashboards stay untouched. It also holds the design rules (colours, three font sizes, layout, motion) for changing or extending the card later. Use it whenever someone wants a new, nicer, modern or "SpaceFox" Home Assistant dashboard built from their own devices, wants to restyle or extend a SpaceFox dashboard, or asks what goes where on one, even if they don't say "SpaceFox".
---

# SpaceFox dashboard

SpaceFox is one custom card, `assets/spacefox-dashboard-card.js`, used once per view. Each view tells the card which page to draw. The card reads the house from Home Assistant's own registries, so most houses need very little config.

**What this skill does:**
1. Finds what the house has.
2. Asks the owner a few questions.
3. Writes the config.
4. Installs a new dashboard beside the existing ones.

Change the card's code only when someone asks for something the card cannot do yet. Before any change, read `references/design-rules.md`, because those rules keep the look consistent.

## Ground rules

- **Never edit, replace or delete a dashboard the owner made.** Only an empty dashboard or one made entirely of SpaceFox cards may be written to.
  - Pick a `url_path` that is not in discover's `dashboards` list. It must contain a hyphen, for example `spacefox-home`.
  - `spacefox.py install` and `remove` refuse any other dashboard. Don't work around that.
  - If the owner asks for the new design at an existing dashboard's URL, install it at a new URL first. Once they're happy, they back up the old dashboard's raw config and delete it themselves; then rebuild the plan with that URL, install, and `remove` the temporary one. It has to be a rebuild, because every card stores its dashboard's URL for links between pages. Bookmarks to the old dashboard's view paths break at the swap, so say so.
- **Ask before you change Home Assistant.** Before installing, say exactly what will change:
  - one file copied to `www/`
  - one dashboard resource added
  - one new dashboard created
- **Never print the owner's access token**, and never write it to a file inside the skill folder.
- **The card never controls automated devices on its own.** It shows state and offers quick actions. Anything that runs by itself belongs in the owner's automations.

## Step 1: find what you can reach

Pick the first path that works:

| Path | When | How |
|---|---|---|
| **A. Script** | Claude can run Python, and the owner can give `HA_URL` plus a long-lived access token (Profile, Security, Long-lived access tokens). Or Claude runs inside an HA add-on, where `SUPERVISOR_TOKEN` is already set. | `python3 scripts/spacefox.py discover` |
| **B. HA tools** | An HA MCP server is connected. | Use its tools to list areas, entities (with `device_class`), people, and the Energy settings. Build the same picture as `discover`. |
| **C. Manual** | Neither of the above. | Ask the owner to paste the area list, or a screenshot of Settings, Areas. Ask them to copy files and paste YAML. Give numbered steps. |

Ask the owner to set the token as an environment variable in their own terminal, so it never enters the chat. If they paste it into chat anyway, use it, don't repeat it, and suggest revoking it after the install.

## Step 2: discover

`discover` prints JSON with:
- the rooms, each with its temperature, humidity, CO₂, lights, fans, covers, media players and cameras
- outdoor areas and outdoor temperature candidates
- people and presence candidates
- weather, alarm, doors, doorbells, security sensors and cameras
- Energy sources
- timestamp sensors holding future times (event candidates)
- existing dashboards and any SpaceFox resource

Read it, then sort out what needs a decision:

- **A room with two temperature or humidity sensors.** The card averages them (CO₂ shows the highest, battery the lowest) and Climate draws each one. Ask whether one is misplaced (a radiator valve, a sunny sill); if so, pin the other as `temperature:` in that room's entry.
- **Several doors.** The card takes the first door sensor it finds, which could be a fridge or a shed. Ask which one is the front door and set `door:`.
- **Areas in other languages.** Outdoor areas and bedrooms are recognised by name in English, German, French, Spanish, Portuguese, Italian and Dutch. Anything else needs `exclude_areas`, `outside` and `night_room`.
- **Devices unplugged on purpose.** List them in `offline_ignore`, so they are not reported as faults.
- **Lights without an area.** The card only shows lights that have an area. Suggest the owner assigns one in Settings, Areas, or leave them out. Light groups belong without an area, so a group isn't counted twice.
- **Outdoor temperature.** Prefer a real outdoor sensor over a weather-service figure. Never pick a mean, dew point, wind chill or "feels like" value.
- **Presence.** `person.*` is used by default. If the owner already has steadier per-person presence sensors (Wi-Fi plus GPS, for example), use those as `presence:`.
- **Events for the day arc.** A pet feeder's next feed, a phone's next alarm and a bin day are good. Backup schedules and update checks are noise. Leave them out.

## Step 3: ask (at most three questions)

Ask only what changes the result, and put your pick first. Typical questions:

1. **Rooms:** which rooms, in what order? Default: every indoor area with anything to show, in registry order. An area added later appears by itself (it opens inside the current view as `?room=<area>`), so leaving `rooms` out keeps the dashboard following Home Assistant; `exclude_areas` drops areas instead.
2. **Name and place:** the dashboard name and `url_path`, and whether it shows in the sidebar. Default: "SpaceFox", `spacefox-home`, shown.
3. **Locale and units:** only if the discovered hints look wrong, for example a UK house set to USD.

Theme is not a question. Dark is the default, and each person can switch to light from the button on Home. Date order and 12 or 24 hours aren't questions either: the card follows each viewer's own HA profile. The card's own words are in English only, so tell an owner who uses Home Assistant in another language.

**Not supported yet:** thermostats (`climate.*`), locks, vacuums, solar, home batteries, grid export, water (Energy shows grid electricity and gas only) and alarms other than `alarm_control_panel`. Say so when discovery finds them, rather than leaving them out silently. A thermostat's temperature sensor still works as a room reading.

## Step 4: write the plan

Write `plan.json` in a scratch folder, never inside the skill. Every card option is in `references/config.md`. Keep the plan short: write a value only where discovery would pick wrong, found several candidates (Step 2), or the owner chose otherwise.

```json
{ "dashboard": "spacefox-home", "title": "SpaceFox", "icon": "mdi:rocket-launch-outline",
  "card": { "rooms": ["living_room", "kitchen", {"area": "bedroom", "temperature": "sensor.bedroom_temperature"}],
            "outside": "sensor.garden_temperature",
            "events": [{"entity": "sensor.feeder_next_feed", "name": "Cat feed", "icon": "mdi:cat"}] } }
```

Plan keys: `dashboard` (url_path, required), `title`, `icon`, `sidebar` (default true), `resource` (default `/local/spacefox-dashboard-card.js`) and `card`. Leave `card.rooms` out and the dashboard follows Home Assistant's areas, new ones included; each room opens inside the current view. List rooms to fix their order, names or sensors; `build` then makes one view per room, and a new area has to be added by hand.

`python3 scripts/spacefox.py build plan.json` prints the dashboard config (one panel view per page and per room). Add `--yaml` to get YAML for path C.

## Step 5: install (after the owner says yes)

**Path A:**
1. Run `python3 scripts/spacefox.py build plan.json` and ask for one approval covering all three changes: the file copy, the resource and the new dashboard (name and URL).
2. Copy `assets/spacefox-dashboard-card.js` to `<config>/www/spacefox-dashboard-card.js`.
   - In the Claude Code add-on, `<config>` is `/homeassistant`; in most other add-ons it is `/config`.
   - From another computer, Claude can't copy it: the owner does, with Samba, SSH or the File editor add-on. A `www/` folder created just now needs an HA restart before it is served.
3. Run `python3 scripts/spacefox.py install plan.json --dry-run`. It refuses until the file is served, so a resource never points at nothing.
4. Run `python3 scripts/spacefox.py install plan.json`. It adds or updates the resource `/local/spacefox-dashboard-card.js?v=<n>`, creates the dashboard, and saves the views.

**Path B or C:** give the owner these steps.
1. Copy the JS file into `www/`, the folder inside the config folder. Create `www/` if it doesn't exist.
2. In Settings, Dashboards, Resources, add `/local/spacefox-dashboard-card.js` as a JavaScript module. Resources only show with Advanced mode on in the user profile.
3. In Settings, Dashboards, Add dashboard, choose "New dashboard from scratch" and give it the name and URL.
4. Open the new dashboard, then use the pencil, the three dots and Raw configuration editor. Replace everything with the YAML from `build --yaml`, then save.

## Step 6: check it, then report

Open `/<url_path>/home` (with a browser tool, or ask the owner for screenshots) and check:
- Home, one room page, Climate, and Energy or Security if they show
- a phone width (about 390 px)
- light mode

Look for errors in the browser console that start with `spacefox`.

Report:
- the dashboard link
- what was found and what was left out (lights without an area, a hidden page)
- the one-line way to undo it: delete the dashboard in Settings, Dashboards, or run `spacefox.py remove <url_path>`

`remove` deletes only dashboards made entirely of SpaceFox cards. It leaves the resource and the file in place, because another SpaceFox dashboard may still use them.

## Updating an installed card

To update, copy the new JS over the old file and run `install` again with the same plan. It bumps the resource version so browsers fetch the new file. Owners on the phone app may need to pull down to refresh, or restart the app.

## Changing or extending the card

Read `references/design-rules.md` before changing the card's look. Read `references/layout.md` before moving anything between pages. Then follow these rules:

- **CSS:** add rules inside the `const CSS` template. The `<style>` fallback only runs where constructable stylesheets are missing.
- **Colour:** use tokens only, defined for both themes. A hard-coded colour won't follow light mode.
- **Titles from a TV:** video titles, artwork and progress for SmartTube and Nuvio on an Android TV need extra setup in Home Assistant. Read `references/tv-titles.md`, and set it up only when the owner asks.
- **New entities:** a new kind of thing to show (a robot vacuum, say) gets discovery in `configure()` and an override option in `references/config.md`. Never hard-code an entity ID in page code.
- **Testing:** `node --check` the file, run `node scripts/test-houses.js` (it renders every page for ten invented homes, from an empty install to ten rooms, °F and another language), reinstall it, and look at desktop, phone and light mode before calling it done.
