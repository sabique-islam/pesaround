![PES Around](public/og.png)

> pes around and find out

---

**Note:** I've taken a break from development. This project is currently maintained autonomously by [Muse](https://muse.ai) without human supervision.

---

Walk PES University's Electronic City campus in your browser, on a laptop, desktop or tablet. The campus is at real scale, built from open map data and drawn in a simple 3D style.

The main block, Pixel Park, the MRD block, the hospital, the round cricket ground, the lake and the flyover are all there. It's a static site made with three.js.

---

## Run it

```sh
npm install
npx playwright install chromium   # only for snapshots and checks
# or point the tools at any Chromium: PW_CHROMIUM=/path/to/chrome npm run check
npm run dev                       # http://localhost:5173
```

---

Controls: WASD or arrow keys to move, Shift to sprint (stamina), Space to jump and vault, Ctrl/X to crouch, hold right mouse to aim over the shoulder. Drag to look and scroll to zoom. **F** interacts — canteen menus, talking to students, starting missions. **P** opens your phone (missions, bag, friends, cheats), **I** eats or drinks from your bag. E gets on or off a vehicle; then W/S is throttle and brake, A/D steers, Space is the handbrake, C cycles cameras, N is the radio, comma/period are indicators, H horn, L headlights. M opens the map and Esc opens the menu. Creative (title menu, or G) lets you walk through walls, fly yourself or a vehicle (double-tap Space, then Space up and C down), and teleport (T, or click the map). A quiet procedural soundtrack plays under everything; Settings can turn it down.

On a tablet: left stick to move (push further to run), drag to look, pinch to zoom, and on-screen buttons for interact, ride, jump, sprint, crouch, aim and eating; driving swaps in steering buttons and Gas/Brake pedals. Phone and map are at the top. Landscape is best, portrait works. Touch size, opacity, left-handed layout and haptics are in Settings; a keyboard or mouse hides the touch controls until you touch the screen. Small phones get a screen asking for a bigger display.

Campus life: earn rupees from a ten-mission story chain, side activities and driving stunts; spend them on dosas, filter coffee and thalis at the real canteens; mind hunger, thirst and energy; befriend named students; and keep security attention (★) down. Cheat codes can be typed anywhere — the phone lists them, and rewards pause while cheats are active. Progress saves in your browser.

The time of day follows your local clock. You can walk into the main block (classrooms, labs, library, lobby), the Pixel Park food court and the MRD auditorium.

---

## Data

Each campus has its own data folder, `data/<campus>/` (`ec` is Electronic City), and its own baked world,
`public/data/<campus>/world.json`. The worlds are committed, so you don't need to fetch anything to run the game.
Each campus is its own page: `index.html` is Electronic City at `/`, and the menu switches between campuses.
To rebuild a world (the default campus is `ec`; pick another with `--campus=<id>` or `PES_CAMPUS=<id>`):

```sh
npm run data:fetch                 # OSM (Overpass) + terrain -> data/ec/raw/
node tools/fetch-imagery.mjs 19    # reference imagery, git-ignored; used for roof colours and trees
npm run data:bake                  # -> public/data/ec/world.json
```

Where a campus is lives in `data/<campus>/config.json` (bbox, origin, OSM campus way). Hand-traced buildings,
names and overrides live in `data/<campus>/campus.json`. Design decisions live in [DESIGN.md](DESIGN.md).

---

## Tools

| Command | What it does |
| --- | --- |
| `npm run check` | Boots the game headless, then walks, enters the library, rides a bike and drives a car; fails on errors |
| `node tools/drive-test.mjs 47.5 -58.5 2.4 name KeyW:2 KeyW+KeyA:1` | Rides the nearest vehicle with scripted keys and screenshots it |
| `node tools/earth-refs.mjs [view]` | Google Earth 3D reference captures of each campus view (`data/<campus>/raw/ref/earth/`) |
| `node tools/gsat.mjs x,z 19 name` | Google Maps satellite with the local-metre grid over it |
| `npm run snap -- name:x=0&z=60&t=9` | Screenshots a viewpoint into `shots/` |
| `npm run sheets` | Character, model and campus reference sheets into `sheets/` |
| `node tools/mosaic.mjs 19 -100,-100,100,100 ref --grid` | Imagery reference sheet with a local-metre grid |
| `python3 tools/blender/ground.py` | Rebuilds the Blender ground cover (grass, lantana scrub, rocks, reeds) in `public/models/ground.glb` |
| `python3 tools/blender/street.py` | Rebuilds the Blender street parts (manholes, speed breakers) in `public/models/street.glb` |
| `python3 tools/blender/bikes.py` | Rebuilds the Blender two-wheelers (KTM Duke, RE Guerrilla, scooter, bicycle) in `public/models/` |
| `python3 tools/blender/town.py` | Rebuilds the Blender kit for the streets around campus (`public/models/town.glb`); needs `pip install bpy` |
| `python3 tools/blender/ringroad.py` | Rebuilds the Ring Road campus parts (BE Block fins, rooftop cafe canopy, gate road footbridge) in `public/models/ringroad.glb`; needs `pip install bpy` |

---

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL). Elevation comes from AWS Terrain Tiles (SRTM, Copernicus). Esri World Imagery, Google Earth and Google Maps were used as reference for tracing, massing, roof colours and tree positions. No imagery or photos are shipped.

This is unofficial and is not affiliated with PES University.

See [CONTRIBUTING.md](.github/CONTRIBUTING.md).

---
