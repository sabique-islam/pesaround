# Ring Road campus (/rr): accuracy and speed report

Measured on master after step 7 (Dec 16, 2026). Reference imagery was used only to measure; none of it is in the repo.

## Building outlines against Google satellite (z20)

For every campus building, points every 1 m along each wall edge were checked against the strongest roof edge in the satellite image within 3 m along the wall's normal. The number is how far the edge in the game sits from that roof edge. Shadows, parapets and trees can pull the strongest edge off the real wall, so these are upper bounds.

- 22 campus buildings, 3016 edge samples.
- Median offset 0.54 m; 71% of samples within 1 m.

| Building | Samples | Median offset | Within 1 m |
|---|---|---|---|
| F Block | 215 | 1.00 m | 56% |
| Tech Park E Block | 164 | 0.88 m | 63% |
| Golden Jubilee Block (north wing) | 117 | 0.75 m | 58% |
| BE Block | 220 | 0.75 m | 62% |
| MRD Block (auditorium) | 112 | 0.75 m | 57% |
| MRD Block (main) | 156 | 0.75 m | 63% |
| PES Food Court | 76 | 0.50 m | 70% |
| Golden Jubilee Block (west) | 299 | 0.50 m | 69% |
| Golden Jubilee Block (east) | 233 | 0.50 m | 83% |
| Electrical (D) Block | 217 | 0.50 m | 71% |
| MRD Block (front) | 64 | 0.38 m | 75% |
| Mechanical Lab Complex | 167 | 0.25 m | 94% |
| G Block | 92 | 0.25 m | 67% |
| PES Boys Hostel (east) | 261 | 0.25 m | 87% |
| PES Boys Hostel (west) | 161 | 0.25 m | 83% |
| South Thindies | 46 | 0.25 m | 72% |
| High Performance Computing Lab | 55 | 0.25 m | 71% |
| Admission Enquiry | 38 | 0.25 m | 89% |
| BE Block (deck) | 118 | 0.25 m | 71% |
| 3 unnamed campus buildings | 205 | 0.50 to 2.00 m | 23 to 83% |

The tall blocks (BE, MRD, F) read worst because the satellite image is not orthorectified: their roofs lean a little away from their footprints.

## Speed against the EC campus

`node tools/perf.mjs --dist --only=high` (SwiftShader, 1280x720), `PERF_PAGE=rr.html` for /rr:

| | EC (/) | Ring Road (/rr) |
|---|---|---|
| Ready to play | 18.3 s | 7.8 s |
| Triangles drawn at spawn | 1.69 M | 1.19 M |
| Draw calls at spawn | 256 | 196 |
| GPU bench (4 frames) | 6090 ms | 2587 ms |

/rr is inside the EC budget on every measure, with interiors and ORR traffic on.

## Known gaps

- Interiors follow student guides for what is on which floor, not measured plans. Halls fill the whole floor plate (the GJB canteen and the hostel mess are larger than the real rooms), the MRD auditorium has one 3.5 m storey and no balcony, and there is no CoE basement.
- Wall colours of G Block, the hostels, the food court, the Mechanical shed, the HPC lab and South Thindies are bake defaults: no facade photos could be read (no Street View inside campus).
- The dark rectangle east of the turf (x -96 to -68, z -11 to 70) is left out until a photo shows whether it is a roofed court.
- MM Block was not found in OSM or on Google Maps, so it is not placed.
- The long strip on the east edge (x 115 to 134) is open two-wheeler parking, not a building: rows of bikes along both sides of a service lane.
