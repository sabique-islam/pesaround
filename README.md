![PES Around](public/og.png)

> pes around and find out

Walk PES University's Electronic City campus in your browser. The campus is at real scale, built from open map data and drawn in a simple 3D style.

The main block, Pixel Park, the MRD block, the hospital, the round cricket ground, the lake and the flyover are all there. It's a static site made with three.js.

---

## Run it

```sh
npm install
npx playwright install chromium   # only for snapshots and checks
npm run dev                       # http://localhost:5173
```

---

Controls: WASD or arrow keys to move, Shift to run, Space to jump. Drag to look and scroll to zoom. E gets on or off a vehicle; then W/S is throttle and brake, A/D steers, Space is the handbrake and Shift boosts. M opens the map and Esc opens the menu. On phones, use the on-screen stick and the Ride button. Creative (title menu, or G) lets you walk through walls, fly yourself or a vehicle (double-tap Space, then Space up and C down), and teleport (T, or click the map). A quiet procedural soundtrack plays under everything; Settings can turn it down.

The time of day follows your local clock. You can walk into the main block (classrooms, labs, library, lobby), the Pixel Park food court and the MRD auditorium.

---

## Data

`public/data/world.json` is baked and committed, so you don't need to fetch anything to run the game. To rebuild it:

```sh
npm run data:fetch                 # OSM (Overpass) + terrain -> data/raw/
node tools/fetch-imagery.mjs 19    # reference imagery, git-ignored; used for roof colours and trees
npm run data:bake                  # -> public/data/world.json
```

Hand-traced buildings, names and overrides live in `data/campus.json`. Design decisions live in [DESIGN.md](DESIGN.md).

---

## Tools

| Command | What it does |
| --- | --- |
| `npm run check` | Boots the game headless, then walks, enters the library, rides a bike and drives a car; fails on errors |
| `node tools/drive-test.mjs 47.5 -58.5 2.4 name KeyW:2 KeyW+KeyA:1` | Rides the nearest vehicle with scripted keys and screenshots it |
| `node tools/earth-refs.mjs [view]` | Google Earth 3D reference captures of each campus view (`data/raw/ref/earth/`) |
| `node tools/gsat.mjs x,z 19 name` | Google Maps satellite with the local-metre grid over it |
| `npm run snap -- name:x=0&z=60&t=9` | Screenshots a viewpoint into `shots/` |
| `node tools/mosaic.mjs 19 -100,-100,100,100 ref --grid` | Imagery reference sheet with a local-metre grid |

---

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL). Elevation comes from AWS Terrain Tiles (SRTM, Copernicus). Esri World Imagery, Google Earth and Google Maps were used as reference for tracing, massing, roof colours and tree positions. No imagery or photos are shipped.

This is unofficial and is not affiliated with PES University.

See [CONTRIBUTING.md](.github/CONTRIBUTING.md).

---