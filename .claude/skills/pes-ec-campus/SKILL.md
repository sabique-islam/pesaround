---
name: pes-ec-campus
description: Work on PES EC Simulator, the walkable three.js model of PES University's Electronic City campus. Use when adding or fixing buildings, interiors, landmarks, props, trees, terrain, roads, lighting, vehicles, NPCs, the player, UI, or the data pipeline (OSM, terrain, Esri / Google Earth reference, campus.json), and when checking a change visually or for performance.
---

# PES EC campus

The game is a static Vite + three.js site. All world content is baked into `public/data/<campus>/world.json` (`ec` here) by
`tools/bake.mjs`. The design rules are in `DESIGN.md`; read them before changing the look, the landmarks or the UI.

## Map of the repo

| Path | Role |
| --- | --- |
| `tools/config.mjs` | picks the campus (`--campus=<id>` / `PES_CAMPUS`, default `ec`) and reads its `data/<id>/config.json`: bbox, origin, projection (local metres: +x east, +z south) |
| `src/campus.js` | the page's campus (`<html data-campus>`), its strings, and the campus switcher list |
| `tools/fetch-osm.mjs`, `fetch-terrain.mjs`, `fetch-imagery.mjs` | raw data -> `data/<campus>/raw/` (imagery is git-ignored, reference only) |
| `data/ec/campus.json` | hand knowledge: grading pads, removed/overridden OSM ids, traced buildings (with `terrace` step-backs), interiors, theatre/plaza/pool/garden, canopies, palms, props (lights, benches, signs, gates, masts), parking rows/areas, featured vehicles, crowds, places, spawn, flyby |
| `tools/bake.mjs` + `tools/bake-campus.mjs` | OSM + terrain + campus.json + imagery samples -> `public/data/<campus>/world.json` (grading, terraced bands, interiors, props, parked vehicles, nav graph, NPC spots) |
| `src/world/*` | terrain, painted ground, buildings + facade shader, interiors + furniture, props, decks, trees, spatial grid (walls, floors, ceilings, obstacles) |
| `src/vehicles.js`, `src/npc.js` | drivable vehicles (parked instances turn live on E) and the instanced student crowd |
| `src/sky.js` | time-of-day keyframes, sun, fog, sky dome |
| `src/player.js`, `src/ui.js`, `src/main.js` | student + camera, HUD/panels, boot + loop + `window.pes` debug API |

## Adding or fixing a building

1. Make a reference sheet around it: `node tools/mosaic.mjs 19 x0,z0,x1,z1 name --grid` (add `--world` to overlay
   what the bake currently produces). Read the PNG in `data/ec/raw/ref/`.
2. Read coordinates off the grid (labels are local metres). Roofs of tall buildings lean a few metres in the
   imagery; trace the base where shadows meet the ground.
3. Prefer fixing OSM-derived data with an override in `campus.json` (`osm.<id>`: name, levels, style, solar).
   Replace a wrong footprint by adding its id to `remove` and a traced `buildings` entry (`pts` or `arc`).
4. Styles: `pes` (terracotta, twin vertical slits), `pesGrid` (terracotta, deep square windows), `pesLight`, `beige`,
   `plain` (punched windows), `ribbon`, `shed`, `kiosk`, `glass`. Levels are 3.5 m. `terrace: { side, step, keep }`
   steps floors back on the given side(s); `roof: "hip"` puts a tiled hip roof on the top band.
5. Interiors: add an `interiors` entry for the building (`corridor` layout with room `uses`, or `hall` with a `use`:
   library, lobby, foodcourt, auditorium) and its `doors` as `[x, z, width]` on the outline. The bake cuts the openings,
   adds partitions, furniture, lights, fans, NPC seats and nav nodes.
6. `npm run data:bake`, then look at it (below). Names come from OSM and Google Maps listings; never invent one.

## Looking at a change

- `node tools/snap.mjs name:<query> --gpu` writes `shots/<name>.png`. Query keys: `x,z,yaw,pitch,dist` (player
  pose), `cam=x,y,z,tx,ty,tz` (free camera), `t=<hour>`, `q=<quality>`. Add `--bench` for GPU-synced ms/frame,
  `--title` to keep the real loop (title screen, or add `play` to the query for the HUD).
- Compare against the reference from the same viewpoint: `node tools/earth-refs.mjs <view>` (Google Earth 3D; add a
  view to `VIEWS` if needed), `tools/gsat.mjs` (newer satellite), Google Maps place photos. Street View has no
  coverage inside the campus. Write down the three biggest differences, fix them, snap again.
- Vehicles: `node tools/drive-test.mjs <x> <z> <yaw> <name> KeyW:2 KeyW+KeyA:1` mounts the nearest one and drives.
- Check more than one hour (`t=9.25`, `t=13`, `t=17.5`, `t=20`): a noon still hides problems.
- `npm run check -- --gpu` must pass before calling something done (boots, camera follow, walls, library interior,
  bike, car, crowd, no console errors). CI runs it against `dist/` under software GL.

## Rules

- Photos, map tiles and third-party models are reference only; nothing downloaded goes into the game or the repo
  except OSM/terrain-derived data. Keep the OSM credit visible.
- UI (anything that isn't the 3D scene) is monochrome and monospace: JetBrains Mono, white on black, hierarchy by
  opacity and weight, no accent colour (`src/style.css`). World colours live in `src/palette.js`.
- Budgets: ~10 ms/frame at spawn on a laptop at dpr 2; each change costs at most ~0.5 ms (bench before/after);
  landmark extras stay under ~20k triangles. Batch geometry by chunk, instance repeated things.
- One height function (`src/world/terrain.js`) for CPU and GPU; the bake uses the identical triangle split.
