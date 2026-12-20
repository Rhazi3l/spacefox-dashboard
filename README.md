# SpaceFox dashboard

A Claude skill that builds a calm, dark-first Home Assistant dashboard from your own areas and devices: Home, one page per room, Climate, Energy, Security and System. Claude scans your house, asks up to three questions, shows what it will change, and installs a **new** dashboard. Your existing dashboards are never edited.

## Install the skill

- **Claude Code:** copy the `spacefox-dashboard` folder to `~/.claude/skills/`.
- **Claude apps:** zip the `spacefox-dashboard` folder and upload it under Settings, Capabilities, Skills.

Then ask Claude something like "build me a SpaceFox dashboard for my Home Assistant".

## What Claude needs

One of:
- Python plus your HA address and a long-lived access token (`HA_URL`, `HA_TOKEN`), or Claude running inside an HA add-on.
- A Home Assistant MCP server.
- Neither: Claude gives you copy-and-paste steps.

## What's inside

| Path | What |
|---|---|
| `SKILL.md` | the workflow Claude follows |
| `assets/spacefox-dashboard-card.js` | the dashboard card (vanilla JS, no build step) |
| `scripts/spacefox.py` | discover, build, install, remove (Python standard library only) |
| `references/` | design rules (colour, type, layout, motion), card options, what goes where |
| `evals/` | test cases for the skill |

## Not supported yet

Thermostats (`climate.*`), locks and vacuums.

## Licence

MIT
