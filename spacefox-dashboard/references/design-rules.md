# SpaceFox design rules

Read this before changing how the card looks. These rules are why every SpaceFox dashboard reads the same. Each one exists because the alternative was tried and looked worse.

## Contents
1. Purpose
2. Colour
3. Type
4. Space and shape
5. Motion
6. Interaction
7. Light mode
8. Gotchas

## 1. Purpose

The house runs itself. The dashboard is for:
- seeing how the house and its automations are doing
- taking a few quick actions
- diving in to troubleshoot or read trends

It follows from that:

- **Home is an open, check, toggle, close page.** Depth lives on the other pages.
- **The Home headline is for safety and live events only:** alarm, door, doorbell. Chores and readings are chips, so the headline never cries wolf.
- **Automated devices are shown, not driven.** Examples are curtains and blinds on a schedule. No phone-remote clones, and no buttons that repeat what an automation already does.
- **Say each thing once per page.** No duplicated information.

## 2. Colour

Material You, not glass. No blur, no glows, no gradients behind content. State shows as tonal tints.

**Surfaces are neutral grey and cards stay plain.** Never tint a card or tile background: colour goes on icons, values and text.

| Token | Dark | Light | Means |
|---|---|---|---|
| `--bg` | `#0e0f10` | `#e4e6e9` | page |
| `--panel` | `#232528` | `#f8f9fa` | card |
| `--panel2` / `--panel3` | `#2c2f33` / `#373a3f` | `#eef0f2` / `#e0e3e7` | tile inside a card, hover step |
| `--line` | `#3a3d42` | `#d0d4d9` | hairlines, tracks |
| `--text` / `--muted` / `--faint` | `#e8e8e8` / `#aeb0b3` / `#95989c` | `#1b1c1e` / `#55595f` / `#676b71` | text roles |
| `--accent` | `#ffb59e` | `#bf410f` | chrome only: selected nav pill, focus, selection. **Never data or status.** |
| `--good` | `#98d69e` | `#309f47` | OK, nothing to do |
| `--mid` (= `--warn`) | `#e4b572` | `#bf7200` | attention, or warm |
| `--bad` | `#f39097` | `#d55665` | bad, or worse |
| `--lamp` | `#e8d58a` | `#a38900` | a light is on, and nothing else |
| `--moon` | `#a9c3f2` | `#638bd5` | night, cool |
| `--cold` / `--cool` / `--hot` | `#92a9dd` / `#9bb7d4` / `#e67a85` | `#587bd3` / `#548bc0` / `#d55665` | temperature bands |
| `--c-1` … `--c-4` | `#c3b0fd` `#63d5be` `#7fc5ff` `#eea2d4` | `#8f6edb` `#009c80` `#008cdf` `#c35aa4` | which room (identity only) |
| `--p-work` / `--p-away` | `#57d1e3` / `#cfbaa3` | `#009aaf` / `#9e805e` | person at work / away (home uses `--good`) |
| `--elec` / `--gas` / `--cost` | `#d3da8f` / `#cfa0ea` / `#92c9c5` | `#7b8500` / `#9a4cc6` / `#009b95` | Energy page series only; lime and purple, so they never match a room |

**Rules:**

- **Every colour means one thing everywhere.** Green never marks a room, and a room colour never marks a status. That is why there are only four room colours: a fifth would collide with a status hue. More rooms repeat them, and the room `color` option overrides.
- **Grey is for text.** OK states are green, not grey.
- **Temperature uses its own scale:**
  - below 18 °C is cold blue
  - 18–24 °C is comfortable (plain text, a green line on charts)
  - 24 °C and up is warm amber
  - 26 °C and up is hot
- **No pure `#000` or `#fff` anywhere.**
- **Contrast:** text needs 4.5:1 and marks need 3:1, in both themes. Check with a script, not by eye.

## 3. Type

Use exactly three sizes, each with one meaning:

| Token | Size | Used for |
|---|---|---|
| `--fs-t` | 19 px | page and card titles, room names |
| `--fs-b` | 14 px | text and data |
| `--fs-s` | 12 px | info and detail |

- **Nothing inside a card is bigger than its title.**
- **Hierarchy below the title comes from weight and colour**, not more sizes.
- **No uppercase, no letter-spacing, no italics.**
- **Status words** (Comfortable, Humid, Stuffy) appear on the Climate page and stay muted unless the reading is off.

## 4. Space and shape

- **Gap:** one gap token, `--gap: 12px`, between every card on every page. Phone room cards use 8 px.
- **Padding:** three tokens, the same on all four sides, and nothing else. No element sets its own padding.

  | Token | Used on | Desktop | Phone | Phone landscape |
  |---|---|---|---|---|
  | `--pad` | every card, glance tiles | 16 px | 14 px | 12 px |
  | `--pad-in` | tiles inside a card (alarm, door, weather, playing) | 12 px | 12 px | 10 px |
  | `--pill` | height of every pill and chip, with 12 px either side; icon-only chips are square | 36 px | 36 px | 32 px |
- **Radii:** two of them, `--r: 20px` for cards and `--r2: 14px` for tiles and controls.
- **Icons:** title and room icons sit inline before the text, with no tile behind them.
- **Equal room cards:** Home room cards are equal width and equal height within a row. On desktop they sit in one row of up to four; five or six rooms make rows of three. Each card has a labelled Lights switch: off turns every lamp in the room on, on turns the lit ones off. Fine control lives on the room page.
- **Phone:** the layout uses 2-column grids where content allows. All nav buttons stay visible on phones, so keep the nav to six buttons or fewer.
- **Phone landscape** (`orientation: landscape` and height ≤ 500 px) is designed, not inherited: the Home top card is one row, rooms sit four across, the nav shows icons plus the active label.

## 5. Motion

Motion is wanted and should be clearly noticeable, but it must never get in the way.

**The entrance plays once, when the app is opened.** Later pages fade in over 0.18 s:

| What | Animation | Duration and timing |
|---|---|---|
| Cards | `sfRise` | 0.9 s, in page order (top to bottom, then left to right) whatever group a card sits in: 60 ms apart, up to 0.48 s. `_order()` sets the delays from position; never use `nth-child` delays, which restart in every group |
| Line charts and sparklines | `sfReveal` | 1.6 s |
| Bars | `sfGrow` from the baseline | 1 s, 14 ms stagger per bar |
| Gauges and rings | `sfDash` | 1.8 s after 0.3 s; tick marks light one by one, 22 ms apart |
| Day arc | sun pops at 0.9 s; event pins pop left to right | delay grows along the arc |

**Easing:** `--ease: cubic-bezier(.2,.8,.2,1)` for everything that settles.

**State changes:**
- **Optimistic controls:** a tapped switch shows its new state at once, dimmed and pulsing (`sfPend`) until the device confirms. It reverts with a toast if the device doesn't respond.
- **Theme switch:** a 0.35 s cross-fade.
- **Sheets:** slide up (`sfSheet`).
- **Jump to a panel:** a 1.8 s outline flash in the page colour.

**Interaction motion has five tiers.** Anything new picks a tier; it never gets its own effect.

| Tier | Applies to | Does |
|---|---|---|
| 1. Lift | a card that is one tap target and opens something (Home room cards, Home alarm, door and weather tiles, glance tiles, Climate room cards) | rises 2 px on hover with a small spring (`--spring: cubic-bezier(.34,1.5,.64,1)`), sinks to 98.5% on press |
| 2. Press | pills, chips, buttons | shrinks to 97% while pressed; never lifts |
| 3. Rows | rows inside a card (activity, runs, options) | background highlight only |
| 4. Entrance | the first page after opening the app | the table above |
| 5. Loops | the weather icon, urgent alerts | the only things that move on their own |

A card that holds its own controls (the playing tile) never lifts; its buttons press.

**Weather icon:** gently alive. Sun rays turn slowly, clouds drift, rain falls, stars twinkle. This is the one looping animation, and it is small.

**Reduced motion:** `prefers-reduced-motion: reduce` turns all of it off: no entrance, no loops.

**Never:** big bounces (the lift spring is the only overshoot), scroll-triggered reveals, attention pulses on normal states, or motion on every re-render. Re-renders patch the DOM in place (`morph`), so nothing replays when a state changes.

## 6. Interaction

- **One way per function per card.** Where a toggle exists, it is the only on/off control; tapping the icon or name opens details.
- **Long press (or right-click) on a reading opens its history.**
- **Irreversible actions confirm with a second tap in place** ("Tap to confirm", which resets after 4 s). Never use a browser dialog.
- **Cameras start only on a tap**, because many cloud cameras charge an API call per stream start. Re-renders never restart a stream.
- **Focus rings use the accent.**
- **Buttons that go somewhere for more are icon-only, one icon per destination type, the same on every card** (`GO` map and `_go()` in the card): history chart `mdi:chart-timeline-variant`, log `mdi:format-list-bulleted`, settings `mdi:cog-outline`, another dashboard `mdi:open-in-new`. Each has a hover label and an aria-label naming the destination. Buttons that do something (All off) keep a text label.
- **Text that doesn't fit in media pills and rows scrolls** to its end and back, with faded edges; under reduced motion it ends in "…".

## 7. Light mode

- **Dark is the default.** Light is an opt-in toggle, remembered per Home Assistant user in frontend user data, so it follows them across devices.
- **Light mode uses two tiers of colour:**
  - Marks (lines, dots, icons) use the brighter light tokens.
  - Coloured text mixes the token towards `--text` with `color-mix(in oklab, var(--X), var(--text) var(--tm))`.
  - `--tm` is 32% in light mode and 0% in dark, so dark pastels stay as they are. One exception: the selected nav label in dark mixes in 50% text, because room colours on their own tint fall under 4.5:1.
- **Pale fills get a multiplier in light mode.** For example, the night half of the day arc uses `--nk: 2.6`.

## 8. Honest data

- **Side-by-side charts share one scale.** Separate scales make a 0.5° change in one room look like a 3° rise in another.
- **Small differences look small.** The nights card is dots on a scale at least 4 °C tall.
- **"Since" times survive a restart.** Home Assistant resets every `last_changed` when it restarts, so the card reads history for those.
- **The Security list keeps real changes only.** A template reload or a sensor dropping out logs the old state again.
- **Labels wrap.** Text is cut only where the full version is one tap away.
- **A frozen reading says so.** A sensor that stops reporting keeps its last value for ever, so after `stale_after` hours the value turns grey and shows its age, and it raises no alerts.
- **A comparison names what it compares with.** "11% lower than Sept–Nov", never "than expected": the months before can themselves be high.
- **Every chart has a text version** in its `aria-label`: range and latest value.
- **An offline lamp has no switch**, because the switch could not work.

## 9. Gotchas

These were each learned the hard way:

- **Rules outside `const CSS`:** CSS appended outside that template (for example before `</style>`) has no effect.
- **`position: static` on an element with an enlarged `::before` tap area:** the area escapes and swallows taps on its neighbours. Keep it `position: relative`.
- **Bare `1fr` grid columns:** they never shrink below their content, so one long title pushes the whole card past the screen. Write `minmax(0,1fr)`, and test at 360 px with a media player playing.
- **Native `select` arrows** ignore the padding. Wrap the select in `.pick`, which draws its own.
- **Dimming with `opacity`** drops text under 4.5:1. For an off state use `--muted` text and dim only the mark.
- **Zones:** person zones are often named "Name - Work". Strip the prefix before showing the place.
- **Media players:** a TV or console belongs in a room's Screens card. Speakers are what show as the small "playing" pill in the room header. A soundbar on its TV input can report "playing" for minutes after the TV goes off, so it only counts while a screen in its room is on with an app the card can't name (`_tvEcho()`). Android TV Remote reports the open app but no title or pause: the card names the app from the `TVAPP` list (add packages there) and ignores launchers.
- **Unscoped grid rules:** a desktop grid rule that isn't scoped to desktop leaks into phone layouts. Scope every layout rule to its breakpoint (1150 px and 700 px).
