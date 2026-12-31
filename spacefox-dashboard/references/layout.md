# What goes where

Read this before moving anything between pages. Each page answers one question. If something answers a different question, it belongs on a different page.

## Nav

The nav bar holds six buttons: Home, Rooms, Climate, Energy, Security and System. It floats at the bottom and is visible on every page and every screen size. Rooms swaps the bar in place to the rooms plus a Menu button; there is no pop-up. Phones in portrait show short room names, landscape shows full names; the main bar in landscape is icons plus the active label.
- Energy hides when no energy source is set up.
- Security hides when there is no alarm or door.

## Home: "Is everything all right, and what's on?"

1. **Hero card.** One row on desktop: the left column, then playing, alarm, door and weather tiles side by side.
   - **Left column, top down:**
     - the theme button, then the headline: "Good morning", "Good afternoon" or "Good evening" (no name: the people sit right under it), replaced by the alarm, door or doorbell headline while that state lasts
     - people as small square tiles: initial, name, and the place under the name; a tap opens the person's details with their map
     - On now chips: "N lights on" slides open a list of the lamps that are on, by name only (tap one to switch it off), with one All off button: one line on desktop, wrapped on a phone; fans that are running
     - on the same line, issues, worst first, three at most and then "+N more": rooms too hot, cold, humid or stuffy; low batteries; offline devices
   - **Right side (desktop):** Now playing (only while something plays; players with a real title and named TV apps first; a paused player leaves at once; cover beside the title, with a progress bar where the length is known ([tv-titles.md](tv-titles.md)), and under it only the buttons that player supports: previous and next, or, for a player that can seek but has neither (podcasts, audiobooks), back 15 s and forward 30 s with a progress bar; tapping it opens Home Assistant's pop-up, or, for a TV title, the card's own sheet with the large cover, title, progress, volume steps and playback buttons), then alarm, door and weather as three equal centred tiles: icon on top, one bold line ("Alarm off", "6° Cloudy"), one muted line ("Since 07:28", the high and low). The rain line appears only when rain is coming.
   - **Phone:** two columns. Alarm and door on the left, weather on the right. The playing tile spans both: a 94 px cover on the left (video thumbnails wider), title above the buttons on the right, buttons centred under the progress bar. **Phone landscape:** one row (people, playing, alarm and door stacked, weather) and four room cards across; people tiles get smaller so both fit side by side.
2. **Cameras.** One slim row of buttons, icon and name (icon over name on a phone), up to four across. One tap opens that camera large and playing in a sheet; closing the sheet stops it. Cameras are on Home and not on Security because seeing them is what many people open the app for, and Home is the fewest taps. With local cameras that give still images and have no stream limit, the buttons could become live tiles. Hidden without cameras.
3. **Room cards.** Equal cards, one row of up to four on desktop and two per row on phones. Each shows:
   - room name and icon in the room colour
   - one line of readings: temperature, humidity, CO₂ only when it's off, curtains as Open, Closed or their position in %
   - the Lights switch, or "Lights offline" when no lamp can be reached
   - The whole card opens the room page.
4. **Day arc.** The sun's path over a rolling 24 hours with now in the middle: day fill in the accent colour, night fill in moon blue. Pins mark the last 12 hours and the next 12 (6 and 6 on a phone in portrait). Pins closer than 34 px on screen merge into one, showing the most urgent icon; hovering or focusing it lists every event in a tooltip that shows and hides at once. Beside the arc (or below it on a phone) are Earlier and Coming up lists of time, icon and label: 5 and 4 rows, 3 and 3 on a phone, and beside the list the arc grows to its height. Anything past, pin or row, opens the logbook at that time; anything coming up opens where it can be dealt with.

## Room page: "What's happening in this room?"

**Title bar:**
- room icon and name; the card draws its own back button only when kiosk mode hides Home Assistant's header (otherwise the header's back arrow is used)
- reading pills: temperature, humidity, CO₂ and curtains
- a speaker pill while music plays; any media text that doesn't fit (song, artist, TV or console state) scrolls to its end and back

**Panels in two balanced columns, Lights first:**
- Lights: every lamp, with a switch and brightness
- Fans
- Screens: TVs and consoles, with power and volume
- Speakers
- Curtains and blinds: position, open, stop, close
- Camera: starts on a tap

## Climate: "How warm, how humid, how fresh?"

- **Glance tiles:**
  - indoor average, with its 24 h change
  - outside, with how much colder or warmer it is
  - humidity range
  - worst CO₂
- **Temperature chart:** 24 h, 48 h or 7 days. Every room in its colour, outside bold, the comfortable band shaded, reference lines at 24 and 26 °C.
- **Room cards:** a summary line; temperature, humidity and CO₂ meters on their scales; a 24 h sparkline coloured by band, on one scale for every room, with its lowest and highest; the summary line names the warmest and coldest room.
- **Nights card:** the sleeping room's mean temperature between 23:00 and 07:00 for the last 7 nights, as dots.

## Energy: "Am I using more or less than last year?"

- **This month:**
  - a headline percentage against the same days last year
  - with gas and an outdoor sensor, one line comparing this month's gas with the months before it, adjusted for the weather (needs a week of data; hidden when gas doesn't follow the temperature)
  - a spend gauge with a month-end projection tick
  - the electricity and gas split
  - a table against a year before: month to date, the last 3 months, 12 months
  - prices worked out from the cost series
- **Use and Cost charts:** week, month, year or 2 years. Lines for days, stacked bars for months, peaks named above the chart.

## Security: "Is the house secure?"

Two columns on desktop: alarm and counts on the left set the height, activity on the right scrolls inside it. They stack on a phone in that order.

- **Alarm card:** the mode selector (only supported modes; arming Away while someone is home takes a second tap) and the sensor checks. The Doorbell check opens the front door sheet with its camera playing.
- **Last 48 hours:** how often the door opened, the doorbell rang, a camera saw a person and the alarm changed. Each count opens its logbook.
- **Activity:** alarm, door, doorbell, people, and person or movement events from the cameras, grouped by day, one line per event (what, then where), scrolling inside the card. A camera or doorbell row opens that camera. Sound events are left out.

Cameras are on Home. Do not repeat them here.

## System: "Does anything need fixing?"

- **Glance tiles:** low batteries, offline devices (those offline since a restart are named apart until 3 h pass), updates, and log errors (admins) or automations run in 24 h (everyone else).
  When every one of them is zero, a single green All clear tile replaces them, so a healthy house reads as one line.
- **Panels:**
  - Needs attention
  - Log errors
  - Automations in the last 24 h (long names wrap to two lines instead of being cut)
  - Quiet automations: automations that didn't run in 7 days, and ones turned off

## Adding something new

Pick its page by the question it answers.
- If it is a reading, add it to the room's reading line, and to Home only when it's off.
- If it is a device, give it a panel on its room page; Home gets a chip only while it runs.
- If it is a chore, show a chip on Home only when it's due.

Keep each addition to one place per page.
