# Design

What the game is and the rules every change is checked against. Items marked **(default)** were chosen without
an explicit decision yet; change them here first, then in code.

## Campus

PES University, Electronic City campus (formerly PESIT Bangalore South Campus), Hosur Road, Bengaluru 560100.

- OSM boundary: way `359626598` "PESU Electronic City Campus", about 734 x 711 m (OSM bbox, run 173).
- Baked area: lat 12.8540 to 12.8682, lon 77.6550 to 77.6716, about 1.8 x 1.6 km, so the flyover, the Yellow Line
  between Beratena Agrahara and Electronic City stations, the NEXA lane and both lakes are in view.
- Origin (0, 0, 0): lat 12.86161, lon 77.66454, at the main block. +x is east, +z is south, y is up, all in metres.
- Spawn: on the north drive between Pixel Park and the main block, next to the featured Duke 250, Guerrilla 450, scooter and cycle.
- The campus is graded: the core, the north block and the cricket ground sit on flat pads (`grade` in `data/ec/campus.json`). Everything outside the campus is left as OSM and terrain give it.

## Landmarks

These are the places a student recognises first, most important first. They are hand-traced or overridden in `data/ec/campus.json`. Everything else comes from OSM.

1. **PES Main Block.** A ring of seven-storey terracotta wings that step back floor by floor into the courtyard, with deep square windows and solar panels on every terrace (as seen in Google Earth 3D). In the courtyard is an open-air theatre: a white-canopied stage facing a stepped half-ring of seats around a badminton court. A four-storey quarter-circle wing (the main lobby) wraps it on the north-east. Outside the lobby are a red star-shaped plaza and a long blue pool. The lobby entrance is elevated: its floor sits about 1.5 m over the forecourt, reached by a broad flight of stairs — there is no circular structure in front of it. A palm drive runs along the south and east. The PESU Library is in the west wing.
2. **Pixel Park.** Twelve levels of terracotta (ground floor plus I–XI: 11 window rows over the ground-floor canopy in facade photos, and 11th-floor occupant addresses in both blocks; run 183 — an earlier nine here and a built thirteen were both wrong), a two-storey glass wing on the west, and a hip-roofed nursing canteen at the north. The canteen door is on the north face. Health-science classrooms are on the floors above.
3. **Cricket Ground.** A round field with a ring road around it, near the entrance. The pitch is playable:
   F at the strip takes guard for a two-over chase (36 off 12, three wickets) against the athlete side
   fielding there — Space/F swings, A/D pick the side, W lofts, S blocks, E walks off. On touch the
   Swing button swings and the stick picks the shot (side, push up to loft, pull down to block). Timing the swing
   as the ball reaches the crease is the skill; boundaries, catches, bowled and wides come out of the
   ball's flight past the fielders. Best score persists; a win pays cash and XP. PES FOOD POINT is a small stall on the east verge of that ring road, against the trees by the bike park, clear of the carriageway.
4. **MRD Block.** Five storeys under the solar roof: the auditorium on the ground, badminton courts on the 1st, indoor games (table tennis, carrom) on the 2nd, the hostel mess on the 3rd and the gym with its office on the 4th. The boys' hostel is the red roof just north of it, with Vakula Canteen on the ground floor.
5. **PES University Hospital and KIMS.** The medical roof is a courtyard block. KIMS Hospitals, opened on this campus in December 2025, is the ground-plus-eleven tower on its east side. PESU IMSR and the blood centre share the courtyard block.
6. **Floors.** The engineering block, Pixel Park, MRD, the hostel, the hospital and KIMS can be walked storey by storey. Each has a dog-leg stair (eight risers to a half landing, eight back to the next floor) opening onto the corridor, and a lift beside it: E at the door calls it, E inside goes up, Shift+E goes down. Every storey has a ceiling, full classrooms, labs and staff rooms; deep plates get parallel corridors joined by a cross corridor. KIMS and the hospital have wards above a reception hall; the hostel has twin-sharing rooms. Ground of the west wing is the bookstore, the library occupies the three floors above it, canteens are on the 4th floor of the north wing and the 5th of the south wing. Pixel's canteen door is on the north face. The nursing canteen is the hip-roof annex. Vakula is the hostel mess. MRD's mess is on the 3rd floor and the gym office on the 4th.
7. **Parking Lot.** Twin long red-roofed sheds east of the main block, full of two-wheelers, with cars along the east kerb, the college buses lined up on the north drive and the mini canteen's bike park at the south end.
8. **Beratana Agrahara Lake.** A wetland with green algae, south-east of the main block.
9. **Context:** the Electronic City Elevated Expressway and the Namma Metro Yellow Line run on viaducts along Hosur Road. Beratena Agrahara and Electronic City are elevated stations on that line, with the road passing underneath. Station boxes follow the OSM building polygons (Electronic City 137.1 x 27.2 m, Beratena Agrahara 140.5 x 27.5 m; run 172) with entrance A mid-west face (Electronic City: A · Doddathoguru, twin stair flights along the face) and entrance B at the south-east end; Station codes are the real BMRCL codes: Beratena Agrahara HOSR, Electronic City ETCT, Hosa Road BSRD, Infosys Foundation Konappana Agrahara ECTN (OSM ref:BMRCL, run 176). The Beratena Agrahara foot overbridge follows its real OSM polyline (~151 m of deck turning across Hosur Road to the Hindustan Petroleum side, stairs east and north; run 176), and bus shelters stand at the two real Beratena Agrahara bus stops either side of Hosur Road, and at the Konnappana Agrahara BMTC pair either side of the Hewlett Packard Avenue junction serving Electronic City station (run 184). Electronic City Metro Parking is the real BMRCL surface motorcycle lot under the station box (OSM node 13070296267, capacity 980, fee; run 185): OSM maps it as a node with no polygon and imagery cannot see under the box, so a 78 x 12 m strip parallel to the station axis containing the node is authored, painted with 1 m two-wheeler slots; the tagged capacity plainly counts more than that strip and is recorded, not faked by inflating the lot over the carriageways. Its B entrance crosses Hosur Road on the real footway bridge to the B lift at the east landing (run 172). Each station's concourse lift stands inside the box at its centre on the west side, on the OSM highway=elevator node (Beratena 13070438108, Electronic City 13070438138; run 303) — not outside the west face, where the template used to put it. The fifth EC playground's slide and seesaw stand on their OSM equipment nodes (13072783976/13072783975; run 305 — the generic kit had the slide 7.9 m off its node and the swings on the real slide spot); other playgrounds' kit layout stays authored since OSM maps no equipment there. Station ground parts (entrance flights, columns, lifts, totems, bridge piers) span from local terrain, not the station-centre datum — Electronic City's A feet sit 7.3 m below and 4.3 m above that datum, so datum-built stairs floated or buried (run 178). Hosur Road's median is a continuous concrete barrier (satellite + OSM, run 174): the only at-grade breaks in the baked stretch are the Hewlett Packard Avenue junction south of Electronic City station and the Beratena Agrahara station-end turnaround — there are no informal median breaks, and the barrier is solid so traffic cannot cut across elsewhere. Hosur Road trunk carriageways and the Electronic City Elevated Expressway decks are baked at real NH44 lane width, 3.5 m lanes plus paved shoulders (2 lanes 8.5 m, 3 lanes 12.0 m; run 188 Esri z19 profiles south of Hewlett Packard Avenue and north of Beratena Agrahara showed the paved band reaching ~2 m past the old 3.3 m-lane edges, 7.6/10.9 m). Lanes-tagged service/residential roads take the same lane width (run 273: 2 lanes 7.6 m, 1 lane 4.3 m — a 705 m EC service road baked 4.5 m against a ~7.5 m imagery dark band; campus service drives keep their authored 5.5/6.5 m). Tertiary roads keep their nominal widths (7.6 m with lanes=2, 7.0 m untagged): run 271 re-measured with Esri z19 perpendicular profiles and found no evidence for the trunk 8.5 m formula — Doddathogur Main Road's dark band reads ~6.5-7.0 m, Hoskerehalli Main ~6.5 m, and the w12 trunk control itself under-reads at ~6 m under deck shadow, so nothing widens and no prop re-clearance is owed; reopen only with surveyed widths. Restrictive access includes access=emergency (run 271: the RR 55 m emergency-only motorway_link carried ambient traffic both ways), and lane_markings=no carriageway paints no dashes or edge lines (EC NICE toll links, 311 m). The RR pack's Outer Ring Road and NICE Expressway carriageways and decks follow the same formula (run 190: 41 roads/decks widened from the pre-formula 7.6/10.9/14.2 m bake to 8.5/12.0/15.5 m; no tree newly on carriageway; one unnamed RR building already encroached 0.5 m into the old ORR edge and now sits 1.1 m inside the widened edge — recorded, not moved without footprint data). Around the RR campus the same naming holds (run 196): MedPlus, Union Bank of India, Sharada Shri Public School and Indira Canteen sit named on the baked footprints their OSM nodes fall inside, and Shri Vidhyanagara BMTC Bus station is named on its OSM amenity polygon around the shelter building; the EC hostel west/east OSM links stay clipped at the hostel outline — Esri z19 shows construction-era dirt and trees west of the hostel, no paved strip to trace, so no road is invented there. Both real crossings are paved junction mouths across the median strip (run 180: the Beratena turnaround strip was 6.9 m of grass between carriageway edges, the Hewlett Packard Avenue strip ~11.5 m with the connector covering only its middle). The Hosur Road Loop racing circuit (2.34 km) runs between those two real turnarounds on the trunk carriageways, crossing the median only at the Beratena gap itself (run 179: the original line overshot to the trunk_link and chorded back off-carriageway; every racer lane now samples on-carriageway between checkpoints): stop in a vehicle at the Hewlett Packard Avenue break and press F to race three college mates (Arjun, Meera, Kiran on real live vehicles driven through the same handling and collision) over 3 laps with countdown, positions, lap/total timers, best-lap records and cash/XP by finishing place (run 175). A mate wedged on traffic or the median reverses out, and resets onto the racing line behind its progress only if still wedged (a fallen bike resets directly), so a crash cannot stall a mate at full throttle for the rest of the race (run 182). Mates share the carriageway with real traffic (12 m/s trunk flow every ~26 m against their 24-27.5 m/s pace): a mate caps its pace behind slower traffic, student riders, the player or another mate ahead and shifts lane to pass, ignoring flyover traffic above and the opposite carriageway, so it no longer rear-ends traffic all race (run 189, which also fixed the HUD checkpoint index throwing in the final segment before the line, lap-line oscillation farming a tiny best lap, and getting out during the countdown holding the grid forever). The start grid is the carriageway at/behind the line (s -45..+3, within 7 m of the racing line; stopped near the break but off-grid is pointed at the line, and leaving the grid during the countdown holds it): mates hold on the handbrake through the countdown, since foot brake at a standstill is reverse in a car and paddle-reverse on a bike — the old held brake reversed Kiran's hatch 13.7 m before GO and the grid indefinitely on a false-start wait — and a mate slot blocked by student traffic shifts back along the circuit instead of spawning inside it (run 191). The finish path records nothing for a race touched by cheats/creative at any point (wins and best lap/total included, not just pay), a mate who crosses in the same tick as the player counts ahead, finished mates cool down to 8 m/s instead of lapping at race pace, and once every mate is home the player has 90 s to finish before a DNF result at last place (run 193; the deadline is enforced after the player's progress each update, so crossing the line in the update the grace expires finishes rather than DNFs, run 247; a DNF pays the last-place reward and XP only once the player has raced to the final lap — sitting on the grid while the mates lap used to collect both, repeatable idle income, run 249). The grid is all three mates or no race (run 253): if a mate cannot spawn, the start refuses and despawns whoever did, rather than paying full P1 money for beating one mate or P2 money for finishing last in a two-horse field. The grid also survives the countdown (run 255): moving only resets the count and mate progress anchored to wherever a held mate was shoved, so the player could ram a mate metres back down the road, spin him or knock his bike over, stop back on the line and take GO against a grid he had rearranged; a mate displaced from his slot during the countdown is restored to it upright and facing down the circuit before GO, and the count holds while his slot is blocked instead of starting with him out of place. A held countdown is not held forever (run 257): getting out already abandoned after 5 s, but driving off the grid in the vehicle or sitting on a mate's slot held the count indefinitely, mates braked on Hosur Road with the race still active; held time now accumulates across the countdown (ticking time does not count, a frame back on the grid does not refill it) and past 20 s the mates head off like any other abandon, with the remaining budget in the objective. The race owns its moment against the older systems too (run 195): a panel freezes countdown, mates and the DNF clock like it freezes cricket, security's fine/escort settle defers until the race ends instead of teleporting the player to the gate mid-race, and mate vehicles are marked AI-driven — not mountable by the player, never coast-parking themselves solid after a shove, and their student hits charge the mate, not the player. Loading a save or starting a new game mid-race cancels the race (mates despawned, run 204) instead of letting it finish and pay into the restored timeline, and a save snapshot taken on foot mid-race never claims a mate's AI-driven vehicle as the player's (run 199; the saves quit-list is one shared helper for load and new game so a later system cannot land in one and miss the other). A wedged mate's reset zeroes vx/vz, never v — Vehicle.v is getter-only and assigning it throws inside the frame loop, the run-80 cow-crash class that hid in the reset path behind fake probe vehicles until a real-Vehicle probe (run 201; a lint rule now catches the assignment). When a race ends — finish, DNF, abandon — mates are never parked where they stand (park zeroes velocity and solidifies, which froze mates doing up to 27 m/s dead on the Hosur Road carriageway as permanent obstacles on the circuit, accumulating race after race): they cool down at 8 m/s, still AI-driven, drive the loop until 200 m from the player or 75 s pass, then despawn; cancel and rematch despawn them at once, and cooling is not racing, so security settle, attention and other activities resume while they drive off (run 204). Player progress only counts on the carriageway at driving pace (run 206): within 14 m of the racing line (road plus verge) and moving no faster per frame than the fastest vehicle's top speed allows — before that any projection within 60 m counted, so a parallel campus/service road ran the whole race off-circuit and won, and 150 m hops inside the projection window finished in seconds; off course holds progress where it was and the HUD says to return to the marker (the DNF deadline still shows alongside); that marker sits on the held progress anchor — the rejoin point — not the next checkpoint, which can be a whole ~330 m segment ahead and still read off course on arrival (run 251). Mate progress obeys the same carriageway-and-pace rule through one shared helper (run 209): before that any jump inside a mate's projection window counted, a mate knocked onto a parallel road kept gaining and could finish and start the player's DNF clock, the backward ratchet lost progress per frame (twice as fast at 60 fps as at 30), and the player's +3 m per-frame slack let 3 m hops at 60 fps count as driving; driving the loop backwards at pace now warns WRONG WAY in the HUD. Player progress re-anchors to the grid spot throughout the countdown (run 211): creeping up to the line is allowed, but progress was frozen where F was pressed, so after GO the pace gate rejected projections until the player lapped back near the anchor and progress then ran a creep's length behind, the finish needing that much extra road past the line. Mate progress re-anchors the same way through the countdown (run 213): a false-start ram shoving a held mate metres along the road left its anchor at the grid slot, so after GO the pace gate rejected every projection from its real position — progress frozen, steering aimed behind it, no finish and no DNF clock. Mates drive the loop on real physics now (run 215): every earlier mate probe was fake or kinematic, and the first real-Garage lap probe found mate steering inverted (steer +1 is right and right decreases heading, but driveMate steered +dh), so mates steered away from the line, drove off across Electronic City, never lapped and the DNF clock could never start; with the sign fixed they still orbited the HP-break target point, because the 9 + 0.85|v| lookahead sat past both junction turns and saturated proportional steer limit-cycled with bike lean lag. The controller now uses a 3 + 0.5|v| lookahead, PD steering damped by measured yaw, pace capped by heading error, and a progress watchdog that resets a mate wanting pace for 14 s with under 4 m of progress (orbiting is moving, so wedged recovery cannot see it; traffic queues cap want under the gate). Measured on real vehicles: each mate laps in about 1:54-2:03 alone, and together they finish 3 laps and DNF a parked player at 552 s. A fallen bike also resets even when traffic caps its want under the recovery gate. Hindustan Petroleum is the pump east of Beratena Agrahara. The Hosur Road corridor landmarks carry their real OSM names on their real footprints (run 181): Hero, International Business School, Jubilan Motors Audi Showroom, Volvo Service Center, Navneeth Motors BMW Showroom, Income Tax CPC, White Feather Wedding Hall, Maruti Suzuki and GHPS Beratena Agrahara at the map's north-west edge. South and east of Electronic City station the same holds for Kauvery Hospital on Hewlett Packard Avenue, Suchi Sagar Electronic City and RR bar on Hosur Road, each named on the baked footprint its OSM node falls inside (run 186); Indian Oil's OSM fuel polygon is a sparse three-node triangle that excludes its own canopy, so its authored forecourt stands over that polygon. West and south of Beratena Agrahara station the same holds for Reliance Digital and Trelleborg (OSM nodes inside their baked footprints) and for Act Secondary HPS and Purva Gainz (OSM school/commercial plot ways containing their baked footprints), each named on that footprint (run 192). On the corridor stretches between and beyond those sweeps the same holds for Anugrahaa Hospital and Sham's LPS Govindashetty Palya south-east toward Konappana Agrahara (OSM nodes inside their baked footprints) and for Rainbow Childrens, VRR Nest Club House, Bakery, Grocery, Workshop and Kiran General and Rice Store, whose OSM-named baked buildings carried no place label (run 198); the Suzuki shop node at the north-west Hosur Road corner has no baked building and stays unlabelled rather than invented. NEXA (Surakshaa Car Care) stands at the west end of the lane that runs east to the unnamed lake, with Adithya Garden and SV Lake View beside it. The campus fence follows the built edge, with a separate wall around the medical plot and the hostel; the south/west boundary along the SW parking, entry corridor, cricket ground and academic west is a 1.2 m hedge, not the 2.4 m compound wall (satellite hedge/tree line, run 187). Campus drives carry kerb + paver footpaths both sides like the main roads — entry pair, cricket ring, academic south/east (run 187; before that campus roads had no pavements at all). The main entrance dressing sits on the real OSM carriageway pair (entry centre v-5.4, exit v+3.4 in gate frame, 2.3 m median): arrows on carriageway centres, zebra and speed breaker spanning both carriageways, median kerb strip, security cabin in the median (run 187). The south academic road centreline sits on the imagery concrete centre (z~52 at x0), 3 m south of the OSM leg it replaces. The basketball/food-court service road south of Pixel Park (OSM 520321687) connects to the hostel road: OSM draws its north leg through the pixel-west wing, where Esri z19 shows building and no paved road west of Pixel Park, so that leg stays clipped at the wall and an authored 32 m link joins its south stub (73,-209) to the hostel road stub (91,-236, OSM 520321689) across ground clear of every building (run 194; before that the painted road was an island, both ends dead, 61.8 m / 32.6 m from any other carriageway). The hostel west/east OSM links (520321690/1103090660 junction at (93,-277)) still clip at the hostel outline their centrelines cross; tracing the real west strip from imagery is deferred. Inside campus the Food Shack fast-food node (OSM 13468544960) and the motorcycle parking polygon (OSM 520321679, 34x36 m east of the main block, entrances north) carry their real labels (run 200); the authored Mini Canteen zone overlaps the bike lot, and place lookup picks the smallest polygon, so the lot banners as Motorcycle Parking while the canteen systems keep their anchor. The campus banner polygon is found by its rank-4 tag, never by list position — surgical place appends since run 185 had silently pointed the on-campus banner test at a shop polygon on both campuses (run 200). The Hewlett Packard Avenue / Hosur Road junction by Electronic City station is signalised (OSM signal nodes on both Hosur trunk approaches and the HP Avenue approach; run 202): poles stand on the left verge of each approach with heads facing oncoming traffic, static aspects for now (Hosur green, HP Avenue red — ambient traffic does not obey them yet), and the mapped furniture around the station stands where OSM puts it — the sheltered BMTC platform south on HP Avenue, the Yulu bicycle dock, and three stone benches plus a waste basket west toward Doddathogur. The NICE Road toll booths south-west of Beratena Agrahara (OSM barrier=toll_booth nodes under the baked canopy roofs, the Hosur Road Exit booth among them) have cabins on the verge under those canopies with raised barrier arms (run 203; traffic does not stop to pay yet). Two transmission lines cross the campus and are built on their real OSM tower nodes (run 205): a 220 kV double-circuit line (way 279368505, cables=6) diagonally over PESU EC with five lattice towers inside the campus polygon, and a 66 kV double-circuit line (way 383587957) across the north of the baked area; tower positions, spans and voltages are measured, heights are the standard lattice sizes for the voltage (OSM has no height tags), conductors sag between crossarms and clip at the baked bounds, and leg footings are solid only where clear of the carriageway — two centres sit on a road edge and their legs straddle the verge. Around Electronic City station the same naming holds for Action One Shop on Hosur Road and Canply Plywood and Wipro Ahmed Plaza west of the campus (OSM nodes inside their baked footprints, run 207); Axis Bank south toward Konappana Agrahara is a place label only, since its building also hosts its ATM and Felicity Spa. Bus shelters stand at the Electronic City PESIT College BMTC platform on Hosur Road and the Konappana Agrahara platform on the south Service Road; the Konappana pair's other platform and the Bharat Petroleum forecourt beyond it sit past the baked bounds and wait for map expansion. The VRR Nest Amphitheater south-east of Beratena Agrahara station stands on its OSM fan polygon (way 1558911793, 18.0 x 13.5 m, stage apex east) as stepped seating tiers rising away from the stage, with its rank-2 place label (run 208); it was the only leisure polygon in the baked bounds with no structure, and tier segments inside the overlapping traced block are skipped. The campus east private gate (OSM node 11173367423, barrier=gate access=private) stands shut across the 5.5 m campus road at the boundary where it meets Doddanagamangala Road — pillars on both verges, leaves closed, no open shortcut (run 210); the advertising column inside the south-west boundary near the main entrance (OSM node 14183361816) stands there too. Every other mapped gate in the baked bounds stands too (run 212): 71 compound/layout gates from the OSM `barrier=gate` sweep, pillars on both verges, private leaves shut across their service/residential roads, and the three permissive gates — the HP Avenue pair at the Electronic City Phase 1 entrance and one service gate — folded open so their roads stay passable; none sits on Hosur Road or inside the campus. The pedestrian furniture around Electronic City station stands where OSM maps it too (run 214): two foot-only turnstiles on the park footways west toward Doddathogur (cabinets solid, rotor arms not, so the footway stays walkable), the outdoor fitness station beside the stone benches, a guidepost by the NICE Road link, the CCTV pole at the Hewlett Packard Avenue junction carrying its dome and NE-facing fixed camera, and the zebra crossing on Service Road south-east of the station, which the junction-zebra shader does not reach; its pair crossings beyond the baked bounds wait for map expansion. The four high-mast lamps on the NICE Road corridor south-west of Beratena Agrahara — the only `highway=street_lamp` nodes in the baked bounds, all `lamp_mount=high_mast` — stand at their OSM nodes clear of the carriageways with crown rings of floodlights at the standard 25 m (run 216; OSM has no height tag, so the height is typical, the positions measured). Electronic City has ambient traffic now (run 217): the EC pack had no traffic lanes at all — campus.json carried no `traffic` config, only RR did — so Hosur Road was empty and the run-189 mate-traffic code had never met a car. Lanes (77, ~490 cars at 1.5x bake spacing) cover both Hosur carriageways from the HP Avenue break to the Beratena turnaround plus the elevated expressway decks; the bake's circle clip now interpolates segment crossings, since point-sampling dropped the whole NW trunk past PESU (one 1,087 m segment). A mate stopped nose-to-nose with traffic braking for it resets onto the line after a sustained 10 s stop, since the traffic cap suppresses wedged recovery; measured through real Traffic + Garage, mates finish 3 laps in ~778 s with the player pulled off. That time was queueing, not racing (run 219): the mate lane shift maxed at 2.2 m, less than its own 2.4 m traffic-cap threshold, and the cap braked mates to queue speed for cars in the next lane over (traffic lanes sit at lateral -4/0/+4, mates at +-2.6), so mates spent 66-85% of the race under 13 m/s. Passing is now a lane choice — a blocked mate picks the clearest carriageway lane (the +-2 gaps between traffic lanes qualify) and queues only when no lane is clear, the cap scales with lateral overlap and closing gap, a fallen mate never throttles, and a reset mate lands in the first clear spot behind its progress instead of inside another vehicle; measured through the same real Traffic + Garage probe, mates finish in 624 s (534 s with no traffic; traffic phase shifts this, 600-722 s across five phase offsets). The roadside leftovers from the whole-bounds class sweep stand too (run 218): the memorial stone in Doddathogur Park, the SOS emergency phone on the Elevated Expressway deck's left verge at deck height (its OSM node is a flyover vertex, not the ground trunk below), and the 50 km/h sign on the NICE link verge facing oncoming traffic; Delhivery Courier and Cargo, Wow! Momo at the Metro corner, Looking Good Furniture and Mme Sch Konnappana Agrahara carry place labels on their host footprints. A wall/ceiling CCTV quartet on HP Avenue and a guidepost node that is really a NICE bridge-outline vertex stay unbuilt — no host structure in the baked world to mount them on honestly (reaffirmed run 304: node 11942790682 sits 4.8 m from the NICE motorway centreline, inside the 12 m carriageway, and an accuracy guard now keeps it unbuilt without new evidence; the RR man_made=pipeline way 1265721115 is likewise unbuilt — all but its eastern endpoint lies west of the RR bounds). The remaining run-218 leftovers stand too (run 220): the overhead water tower west toward Konappana Agrahara (OSM way 344999434, tank Ø7.5 m measured, height typical), playground equipment (slide, swings, seesaw, roundabout, climber) inside all five in-bounds `leisure=playground` polygons, which baked as bare grass, and the ~140 m metal fence along the trunk verge south-east of Electronic City station (OSM way 1287599708, posts on the verge, mesh solid). The three rooftop solar plants in OSM (`power=plant`, `plant:source=solar`) now show solar rows on their host buildings — two south-west of campus and the 704 block north, MRD already had them. The two campus `parking_entrance` nodes south-east of the main block are vertices of the private parking aisle already baked as a service road, so the entrance is the aisle mouth and no separate geometry is invented. Ring Road's mapped gates stand too (run 222): all 28 OSM `barrier=gate` nodes in the RR bounds, pillars on both verges, the four at the campus entrance cluster folded open like EC's main pair and the other 24 private leaves shut across their service/residential roads. The cheat-spawn cap (newest dozen spawned vehicles kept) never evicts an AI-driven vehicle (run 223): mates are spawned vehicles and the oldest on the grid, so spawning enough cheat cars mid-race used to despawn all three mates and leave the race driving their disposed ghosts to the finish. Ring Road's road barriers stand on their OSM lines too (run 224): 8 `barrier=guard_rail` ways (2,008 m in bounds — NICE Expressway edges and the ORR/NICE interchange loops) and 5 `barrier=jersey_barrier` ways (310 m, including the 138 m Outer Ring Road median east), solid per ~6 m segment, clipped at the baked bounds; segments beside an elevated deck stand on the deck, the rest on the terrain. Ring Road's campus features stand at their OSM geometry too (run 225): the two fountain basins on their outlines (the organic 11.0 x 18.1 m basin and the 2.9 x 3.0 m square), Pi R Cube and the PES Globe sculpture at their nodes, the two PES Wall Art mural walls facing their footways, the two Vidyanagara Park gazebos, and the 24.6 x 24.5 m open shelter the bake never emitted as a building (posts and a flat roof on its outline, no walls); motorcycle parking already bakes to parking areas and the pitches to field/court areas. Ring Road's boundary leftovers stand too (run 226): the 86.7 m `barrier=wall` and 114 m chain-link fence east of the NICE carriageway on their OSM lines, solid per segment, and cabins for the two NICE `barrier=toll_booth` nodes under the baked 113 m toll canopy, beside each carriageway centreline toward the median and clear of the lanes, same treatment as the EC NICE tolls. Every named OSM node in the RR bounds carries its label too (run 227): the campus shops and food spots (Campus Mart, Nescafe, Food Corner, Fruit Juice Shop, Cafe Coffee Day Express), PES South Indian Mess, the Reference and Lending Libraries, PESU Sports Center, Celestial Heights, Shapes Gym, Castrol Bike Repairs, Nandini, Ba Guru Thindi Madona, Sundar Mahal, Nandini Parlour and the HDFC Bank ATM are rank-2 places on their OSM nodes, Krishna Cake Palace and Coffee House name their host footprints, and the run-225 artwork (Pi R Cube, PES Globe, both PES Wall Art murals) is labelled where it stands; the campus Union Bank branch shares the existing place name and gets no duplicate. Every named OSM way in the RR bounds carries its label too (run 228): the NICE Tollgate canopy, Kalabhyraveshwara Service Station and Go Gas fuel polygons, the Open Air Theatre on campus, Pase Sports Arena, Skyline Apartments, Vasundhara Krithika, Sobha Royal Crest and Sri Ramakrishna Seva Trust are rank-2 places on their OSM polygons; name variants already labelled (G-Block, F-Block, Prof.MRD Block, South Thindies (Food Point), Golden Jubilee Block (GJBC)) and the descriptive 'former football ground' (now the turf) get no duplicate. Every named OSM node in the EC bounds carries its label too (run 229): Swamy Hospital, Oxford Hospital, Ramakrishna Hospital, Computerised Keys Locksmith, Felicity Spa and Suzuki are rank-2 places on their OSM nodes; station/entrance nodes and the campus's old PESIT name duplicate standing places and get none, and every named EC way was already labelled by the bake. The Hosur Road Loop grid invitation owns the objective and the marker while it shows (run 230): stopped on the grid or near the break, the diamond marks the start line and missions' next-mission refresher yields, instead of pointing at the mission giver while the player reads the race invitation. The race owns both maps the same way (run 268): while inviting or racing, minimap and big map draw the mates by initial in amber at their live vehicles plus the checkpoint/rejoin objective, instead of the next-mission ! and shop $ blips missions used to draw mid-race. Mates treat the player on foot as a person on the carriageway (run 270): ambient traffic already braked for player.pos, but mate traffic awareness only ever saw vehicles, so a player who came off his bike was driven at full pace, and the countdown grid restore and wedge reset teleported a mate onto a player standing on the landing spot; the player on foot now caps mate pace and shifts their lane like any obstacle, blocks a restore until they step clear, and a reset lands clear of them instead of on them (in a vehicle the vehicle itself is the obstacle, so player.pos never double-counts). Students on foot get the same treatment (run 272): the crowd was still empty road to a mate while ambient traffic braked for students ahead, so a student crossing at the HP break was driven at full pace and a mate could spawn, restore, reset or reverse onto one; people() now feeds the player on foot plus nearby standing/walking students (downed, seated and pillion-pose excluded, as in traffic's threat filter) into mate pace/lane choice, grid spawn and restore clearance, reset landing clearance and the reverse tail check. Mate traffic awareness measures footprints, not centres (run 274): a 10.4 m bus capped a mate exactly like a scooter at the same centre distance, so the cap bit ~3 m of road too late, a stopped bus read as wanting pace past the recovery gate, and Kiran's hatch was offered a passing lane 2.0 m from a bus centre his width overlaps; gaps are now bumper-to-bumper from each obstacle's real model (traffic m=key, student key, live model object, auto's crash box), lane clearance widens for wide pairs, and the lane-clear horizon measures to the rear bumper. Mate placement clears by footprint too (run 276): grid spawn, countdown restore and wedge reset still measured centres (4.5 m circle / fixed axes), so a bus centred 5.5 m ahead of a slot — tail inside the mate — was accepted by all three while a bus beside the slot pushed the mate off it, and the reverse tail check's centre box missed a bus tail inside reverse reach; one shared spotScore (projected footprint + 0.3 m, people keep their bubble and 4.5 m floor) now serves every placement, and reversing blocks on the bumper-to-bumper gap behind. A parked record's m is its instance Matrix4, not a model (run 278): footOf read any object m as a live model, so every parked car in the obstacle list made spotScore NaN and every placement read NaN as clear — run 276's clearance never engaged with the real parked list present, and its probes (traffic-shaped buses, empty parked list) could not see it; only an m with real dimensions counts as a model now, parked records resolve by key. Electronic City's road barriers stand on their OSM lines too (run 231): 11 `barrier=guard_rail` ways (1,606 m at grade) and 3 `barrier=jersey_barrier` ways (335 m, OSM `layer=1`, standing on the elevated deck they edge) around the NICE/Hosur interchange south-west of Beratena Agrahara, solid per ~6 m segment — the EC mirror of Ring Road's run-224 barriers, through one shared builder. Electronic City's mapped traffic calming stands at its OSM nodes (run 232): 7 rumble strips and a speed table across the Hosur Road trunk carriageways, a bump on the tertiary link by Beratena Agrahara, and 9 humps across the NICE motorway and its link — 18 of the 23 `traffic_calming` nodes in the bake source, the other 5 outside the baked bounds; heights are typical, and they are drive-over dressing like the side-street breakers. Electronic City's boundary and retaining walls stand on their OSM lines too (run 233): 5 `barrier=wall` ways (452 m) and 4 concrete `barrier=retaining_wall` ways (36 m) around the NICE/Hosur interchange south-west of Beratena Agrahara, solid per ~6 m segment through the same builder as Ring Road's wall — the last unbuilt barrier class in the EC bounds; heights are typical (OSM carries none). The Electronic City station east footbridge stands too (run 234): OSM footway bridge way 1240101176, 73.7 m from the B-bridge west node across the Hosur Road / Hewlett Packard Avenue junction at concourse height (deck y 16.0), with its mapped east stair flight (way 1240101173) down to the east footway — it stood as flat paint while the B segment it joins was built; piers land only where they clear the carriageway, and mid-flight the stair line crosses the residential road edge ~4.5 m above it. Ring Road's mapped entrance steps stand as treads too (run 235): all 9 OSM `highway=steps` ways in the RR bounds — MRD (with its tagged handrail), F Block, boys hostel, food court pair, South Thindies pair, G Block and one east residential flight — clustered at the entrance end of each mapped line, 2 m wide; the campus pad is flat in game so pad flights rise a typical 0.6 m plinth, while the Thindies and east flights follow their measured terrain rise. The RR `waterway=drain` ways are layer=-1 culverts (V300/V304) or out of bounds and stay absent rather than surfacing as invented channels. Ring Road's Open Air Theatre stands on its OSM polygon too (run 236): way 687910157, 27.8 x 29.9 m between the BE deck, MRD Block and Golden Jubilee Block, its points 13-15 m from centre (17.5,-50) — a circular arena, so six stepped tiers ring a flat centre floor; no source names a stage side, so none is invented, and the tier rise is typical. Station entrance-A flights follow each station's measured OSM `highway=steps` ways (run 237): Beratena Agrahara ways 1422247341/1422247342 (feet |x| 43.8/41.0, tops 11.4/-6.9, z 9.8) and Electronic City ways 1422247348/1422247349 (feet 44.7/-45.1, tops 9.5/-10.9, z 9.1) in station-local metres — twin flights leaving the entrance gap at the centre; the old one-template 42 m run to tops |x|=3 at z ~11.8 overshot that gap and sat ~2.5 m too far out. The extension stations take the measured pair's typical pattern until their flights are mapped. The Hosur Road Loop countdown only ticks while the player is stopped on the grid (run 238): creeping to reposition holds the count, since mates are held stopped on the handbrake and the old 2.5 m/s gate let the player take GO rolling at 2.4 m/s up to 5 m past the line; the grid's s<=+3 bound applies through the countdown. EC's non-campus pitches carry their equipment too (run 239): tennis nets on the Salarpuria and Keerthi courts (net line visible in imagery on both), a single basketball hoop on each of the Salarpuria half-court and the Keerthi court (OSM `hoops=1`), and small-sided goals at both ends of the FootLife football turf, all on their measured OSM pitch polygons; the badminton polygon is car parking in imagery so nothing is built on it, the Sobha volleyball net axis is not settleable, and the Sobha basketball court sits mostly outside the baked bounds. Race progress pace derives from the fastest roster model (run 240): the old flat 50 m/s gate was calibrated on the 175 km/h sedan, so racing the parked 299 km/h Panigale or 350 km/h Formula car at full speed rejected every projection and froze progress; the gate is now the roster's top speed plus 12% for nitro/downhill, with the projection epsilon dt-scaled so it is not free distance that grows with frame rate. The race clock rounds to tenths before splitting minutes, so a 1:59.97 lap no longer reads "1:60.0"; the countdown shows an honest 3-2-1 and GO only in the frame the race starts (it showed "4", then GO 0.2 s early while moving still counted as a false start); and saved race records drop the impossible — wins beyond races, or a best lap/total faster than the fastest roster vehicle could drive the loop flat-out (run 244). The covered footbridge over the Hosur Road motorway link by the Electronic City PESIT College bus stop stands too (run 241): OSM bridge way 1287929296 (covered=yes, layer=1), an 11.6 m deck east-west at z 270 across the 7 m link at x -357, with its mapped covered stair flights descending south both ends (east way 1287929295, 11.2 m; west way 1287929297, 17.1 m) and a roof over deck and flights; it baked as flat footway/steps paint and was the last unbuilt footway bridge in the EC bounds, deck height the typical 5.6 m over the link since OSM carries no height tag. Its west flight stands on the imagery roof centre line (bright band x~-364.5..-362, ~2.3 m wide; the OSM steps line sits 0.7-1.4 m east on the nominal w7 link edge) with measured 2.0 m treads and 2.4 m flight roofs under a 2.8 m deck roof (run 243; the link's paved band measures ~10.5 m including shoulders, nominal w7 kept for the running lanes). Dropped landuse polygons paint too (run 242): bake areaKind returned null for landuse=cemetery/garages/religious, so the EC cemetery (OSM way 1419964493, 9,155 m² west of the link at (-841,546), 95 trees inside, no buildings) and on Ring Road five garages plots (41,994 m² total, 33 buildings standing on bare base ground) and the Sri Ramakrishna Seva Trust religious plot (way 1157397996, 30,525 m²) stood as unpainted base ground, 100% uncovered by any baked area; they now paint as their own kinds on their OSM polygons (cemetery/religious with grass tonal variation, garages as hardstanding slabs), with no invented grave rows, garage doors or fences. The run-241 gazebo leftover (way 1422502689) was already baked as a canopy with posts. The placement audit boot this run found run 241's link-footbridge west flight grazing the nominal motorway_link edge (stair centreline 0.1-1.1 m clear of the w7 nominal edge, treads ~2.1 m over the road at the graze, 4 audit violations) — measured and fixed in run 243 (west flight on the imagery roof centre, measured widths; audit back to 0 violations). Buildings mapped as multipolygon relations stand too (run 245): the bake only read building ways, so EC's 13-level apartment block west toward Beratena Agrahara (relation 3188402, 92x103 m outer with a courtyard inner ring) and its western neighbour (19652583, 44x74 m, two light wells) were missing entirely, 0% covered, plainly standing in imagery; inner rings are courtyard holes — walls face the courtyard, roof cap and collision leave it open ground. Relations already standing as hand traces (RR college/E-Block/Clematis/Microsoft Lab, 65-86% covered) are not duplicated, and the RR covered-parking relation stays parking paint with its service road rather than a solid block swallowing the road; the western EC block's 9 levels are the bake's typical apartment guess, OSM carries no levels tag for it. The Pase Sports Arena soccer pitch carries its goals too (run 246): way 1449386785, a 58.8 x 36.1 m striped turf rectangle west of the RR campus, baked as flat field paint until the class sweep caught it — EC pitches got equipment in run 239, RR never did; goal size is typical small-sided. Shri Venugopala Swami Devasthana east of the RR campus (way 347044129, 29.4 x 15.6 m) carries its rank-2 place label on its polygon, which run 228's named-way sweep missed. The RR wastewater plant polygon already holds its traced tank buildings and the east toilets node's footprint is not settleable in imagery, so neither is built on a guess; the proposed highways in both bounds (Bengaluru Business Corridor, Kerekodi Road) stay absent until they exist. The NICE toll canopies south-west of Beratena Agrahara are hipped roofs (run 248): OSM tags both canopy ways `roof:shape=hipped` (372785868, 82 x 11.5 m; 723548056, ~30 x 17 m) and imagery shows a terracotta ridge along the long axis with hipped ends, but the bake hardcoded every OSM canopy flat; the bake now maps `roof:shape` and the renderer builds a ridge hip (posts along the long edges), not a centre-apex pyramid. Paved road surfaces follow OSM `surface` tags (run 250): the concrete NICE ramps at the Hosur Road interchange (6 motorway_link ways, 637 m), Ring Road's concrete NICE carriageways and decks (2,358 m + 139 m) and its concrete service/tertiary/residential stretches render pale jointed concrete, not asphalt; paving-stone footways keep their paver treatment. The bake dropped `surface=concrete`/`paving_stones` until then, keeping only unpaved. Street lighting follows OSM `lit` tags (run 252): bake keeps `lit=yes/no` on roads and decks, and verge lamps generate along motorway/motorway_link/trunk_link only where `lit=yes` — the lit NICE corridor (EC 2,326 m, RR 1,289 m) stood pitch black apart from the four high masts, while RR's `lit=no` motorway stretch (1,218 m) stays dark and untagged ramps get nothing invented; the lamp cap rose 620 to 800 since it bound exactly. Deck lighting follows the same tags (run 254): poles stand on lit=yes decks (106 heads along the lit Elevated Expressway and Hosur flyover ramps, one on RR's lit NICE deck), never on lit=no decks, and untagged narrow decks keep their poles without invented glow; lit deck heads join the night halo/glow/pool-light system with the glow pool on the deck surface, placed from the same shared deck profile that draws the poles. Posted speed limits follow OSM `maxspeed` (run 258): bake keeps the limit on roads and decks (EC 54 roads + 5 decks, RR 31 + 4), and ambient traffic cruises at 80% of it, capped at 22 m/s and 1.5x the class speed, length-weighted where a chained lane crosses a limit change — Hosur Road trunk traffic now flows at 17.8 m/s on its 80 limit instead of an invented 12, ORR trunk at 13.3 on 60, 30-limit NICE ramps at 6.7 instead of 9. Expressway classes keep their class speed as a floor because OSM tags EC's NICE motorway 40 km/h, contradicting the August 2024 Bengaluru police notification for NICE Road (120 cars / 100 buses / 80 bikes and goods vehicles), so a stale low tag never slows the expressway. Student traffic cruise is likewise capped at 80% of the posted limit on its route road. Restrictive `access` tags are kept too (run 260: EC 153 roads, RR 66): ambient traffic never uses a private road — it had been driving a 149 m private service loop beside Hosur Road — and student outside routes stay public instead of cruising RR's 511 m private residential street, while campus roads, private in OSM as they should be, keep their student traffic. Student routes are two-way roads only (run 286): agents flip direction at each road end, so a oneway route meant wrong-way driving — EC's guerrilla spawned dir=-1 on the 332 m oneway campus drive, and the oneway Hosur trunk sat in the outside pool; both pools now skip oneway. A mate wedged twice at the same spot resets past the blockage instead of behind it (run 259): a bus parked across the carriageway, or two cars across it, is a wall no lane choice passes, and resetting behind it looped wedge-reverse-reset forever — mates never finished, the DNF clock never armed, and whoever parked the blockage won unopposed (measured: no mate past a two-car wall in 170 s; with the escalation they cross at 65-66 s against 33 s clear). The first reset still lands behind progress; only a repeat within 20 m of progress earns the jump, and progress re-anchors to the landing spot. Countdown out-of-vehicle time counts toward the cumulative 20 s hold budget (run 261): it used to be free and climbing back in reset the 5 s grace, so out/in cycling held the countdown ~forever with mates braked on the grid. Racing out-of-vehicle time accumulates the same way (run 264): the 15 s grace reset on every re-entry and DNF enforcement sat after the vehicle check, so out/in cycling kept the race active forever even with all mates home; 45 s total out abandons, several honest dismounts still race. Cheat taint is sampled before the panel/mode freeze returns (run 266): a cheat switched on and off inside the phone panel (SPAWNBIKE, TOURPES, CALMCAMPUS) kept its instant effect and never tainted the race, which paid and recorded clean; the race clock freezes behind a panel, the cheat ledger does not. Destination signing follows OSM `destination*` tags (run 262): bake keeps them on roads and decks (EC 15 roads + 2 decks, RR 1 road), and one overhead gantry stands at each destination chain head — seven on the EC NICE interchange (Toll Plaza/Bangalore/Electronic City/Hosur Road NH 44, the Bannerghatta/Mysore/Tumkur boards, the Hosur Road and NICE Peripheral Ring Road ramps, blue Electronic City Phase 1 as a cantilever because its 18 m link has no room for two feet) and one for Vijayanagara on RR. OSM carries no sign coordinates, so gantry position along the chain is typical confirmatory placement searched until both posts clear every carriageway; board text is OSM's own wording (including its Banneghatta/Bannerghatta spellings), clearance a typical 5.5 m. Pavements follow OSM `sidewalk` tags off campus (run 263): bake keeps sidewalk=no/separate (EC 52 rows, RR 10), and kerb + paver footpath generation skips tagged roads — 8.2 km of Hosur Road trunk/tertiary and 1.0 km of Outer Ring Road stood with invented footpaths both sides. Campus drives keep theirs despite the tag: the entry pair and cricket ring are tagged sidewalk=no yet satellite shows pavements lining both, so imagery wins inside the gate. Mode restrictions and underpasses follow OSM too (run 265): bake keeps motor_vehicle=no/private where access does not already restrict (a 352 m EC residential street and four RR streets ban motor vehicles with no access tag), and ambient lanes plus student outside routes stay off them; tunnel=yes highways bake as at-grade roads — the RR residential underpass under the NICE Expressway was dropped whole, leaving a 42 m gap between road ends meeting its portals exactly — while building_passage and culvert tunnels stay out, and no verge lamps generate inside an underpass. Open waterways bake as muddy channel ribbons (run 267): ~2.7 km of EC ditch/stream and ~0.95 km of RR V300/V304 drain stood as bare ground because bake dropped every waterway way; culvert sections stay unpainted, widths are typical (ditch 2.5 m, stream 3 m, drain 4 m — OSM carries no width tag here), and channels are not lake water, so no swimming or blocking, just a grip penalty. Paved shoulders follow OSM `shoulder` tags (run 269): bake keeps left/right/both/no and width is lanes x 3.5 m plus a 1.5 m paved shoulder (IRC typical, no `shoulder:width` in OSM here) per tagged side — RR NICE `shoulder=both` carriageways are 10.0 m, EC `shoulder=no` ramps 7.0 m lanes only, EC `shoulder=left` stays 8.5 m with the edge line at the lane/shoulder boundary and the lane centre shifted off the paved centre; untagged carriageways keep the run-188 generic width. Motorway paints as a major road (the asphalt EC NICE segments had no lane paint at all) but never gains invented pavements, zebra crossings or manholes. Vehicle-class bans follow OSM (run 275): bake keeps `auto_rickshaw=no` (EC NICE, 20 rows / 2,819 m) and the `motorcycle:conditional` night ban 22:00-05:00 (EC 23 rows, RR 23 rows); traffic lanes majority-on flagged carriageway carry the ban, so ambient autos never spawn on the NICE expressway and its scooters vanish (and stop being solid or queue leaders) during the ban hours, returning by day. The future-dated flyover conditional (2027 Sep 11) is not a current ban and stays off. Motorcycle speed limits follow OSM too (run 277): bake keeps `maxspeed:motorcycle` (RR Outer Ring Road 50 against 60 for cars, 12 rows / 1,242 m); traffic lanes majority-on flagged carriageway carry `mcV`, the length-weighted scooter cruise at 80% of the motorcycle limit with no expressway floor, and ambient scooters cruise at it while other models keep lane speed. Paved transport/utility polygons bake as hardstanding (run 279): the RR Pie R Cube pedestrian plaza (`highway=pedestrian`, `area=yes`, 625 m²), four fuel forecourts, the Shri Vidhyanagara BMTC bus station (3,006 m²) and the RR campus wastewater plant had no area kind and stood as dry grass; mixed grounds (university/school/sports-centre polygons) stay unpainted rather than faking a surface. Bridge deck outlines (`man_made=bridge`) bake as decks (run 281): the village overbridge over the NICE Road (way 1287763858, 37.5 x 8.0 m concrete slab, z19 imagery) carries no highway way and stood missing while both carriageways ran under open sky; an outline already covered by standing decks (the Elevated Expressway outline, 95% covered) is skipped rather than double-decked, and deck height is typical (5.6 m clearance + 1.7 m depth), not measured. A vehicle being driven is live, not parked (run 280): `spawn()` parks what it spawns solidified at the spot and `take()` unsolidifies it for the player, but race mates are never taken — the race drives them off the grid, so each mate's parked solid stayed at his grid slot as an invisible wall on the circuit for the whole race; `Garage.drive` now drops the solid, and `park()` re-solidifies where a vehicle stops. Pase Sports Arena (run 282): OSM maps only its soccer pitch, so the indoor hall (58.8 x 27.4 m white roof, height typical at 3 levels), four blue tennis courts on a green surround, clay court, grass field, asphalt lot and pale pad are traced from local Esri z19 into rr campus.json paving/buildings, shifted +2.4/+2.1 m onto the OSM datum (segmented soccer turf control); new area kinds tennis/clay/turf/asphalt carry palette, grip, cover and obstacle rules; the yellow-striped structure south of the pitch is unidentified and unbuilt. Street life is road users to race mates (run 283): commuters at the metro/gate districts and the cow (`street.obstacles()`, the source ambient traffic brakes for) join the player and crowd in every mate obstacle list — traffic cap, grid spawn/restore, wedge reset, reverse tail — and commuters/animals dodge/flee AI-driven live vehicles, not only the player's vehicle and traffic cars. A disabled player holds their vehicle (run 288): a panel, pause or spectate zeroes the controls, but zero input is a coast — at 25 m/s the car rolled ~140 m in 6 s with no driver while the race froze mates and clock — so disabled controls brake to a hold like a grid mate (foot brake while rolling, handbrake at rest, never reverse/paddle); an enabled lift-off still coasts. Multipolygon member ways are arcs, not rings (run 289): every RR building relation's outer ring is two member ways meeting end to end, so the bake joins outer and inner segments by endpoint before area, coverage or holes — reading each arc as a chord-closed polygon baked Microsoft Lab's 65 m2 arc as a bogus sliver building in a fresh bake, while the joined 253 m2 ring is 61% covered by its hand trace and skips like the college (66%), Clematis (81%) and E-Block (87%); EC's relations carry one closed outer way each, so joining changes nothing there. Race progress is height-gated (run 291): the Elevated Expressway and metro viaduct decks run 4.2 m from the Hosur Road racing line horizontally, inside the 14 m progress band, so the horizontal projection counted grounded deck driving as racing — grid start, countdown and laps all counted 14 m up with clean records, since cheat taint is only sampled during countdown/racing. A vehicle more than 4.5 m above terrain is not on the circuit: no grid, no countdown tick, no progress for player or mates, and a mate lifted over his slot is restored to the ground. The last unbuilt RR amenity nodes stand (run 299): the only mapped bench in the RR bounds (4243886023, facing the Pi R Cube) and the only public toilets (11279447635, Vidyanagara Park south end, entrance to the footway 6.2 m south) — positions are the OSM nodes, bench facing and the 4.8 x 2.6 m block are authored typicals since OSM carries neither. The third-person camera slides along a wall instead of collapsing into the body (run 300): EC spawn sits 0.3 m north of the Pixel Park wall, so facing the featured bikes marched the camera into the wall and half the yaw circle at spawn measured 0.16-0.25 m; when the march finds under 1.2 m, candidate slide angles to near-sideways are scored by marched room minus an angle penalty (same-side bonus against flip-flop), the angle eases, distance is re-marched along the eased angle each frame and pulled in as the slide grows, and dense seats/aiming keep exact framing.

## Look and feel (default)

The look is a Bengaluru morning on campus. It's warm and a little hazy. The terracotta buildings stand against dry Deccan grass, red laterite earth and dense green trees. The light is soft and the shadows are clear.

- Palette (see `src/palette.js`):

  | Element | Colour |
  | --- | --- |
  | Terracotta | `#c27b5a` |
  | Trim | `#d79c7c` |
  | Hospital | `#d3a68b` |
  | Glass | `#26303a` |
  | Dry grass | `#8b8456` |
  | Laterite | `#b4825a` |
  | Outfield | `#888650` |
  | Lake | `#466f52` |
  | Asphalt | `#4d4c4c` |
- Lighting has two tones. Sunlit surfaces are albedo × sun tint. Shade is albedo × a cool sky colour from the hemisphere light, so shade keeps its hue. Fog takes the horizon colour, and Neutral tone mapping keeps the terracotta from shifting red.
- Surfaces are procedural, never photographic: world-space grain and bump, facade panel joints, rain streaks and dust, worn road paint and kerbs, solar-panel cell grids. Vehicle paint, glass and metal reflect the procedural sky (PMREM image-based lighting from the sky dome, re-baked as the hour changes; Low quality skips it). Kites circle the thermals, dust drifts in the sunlight, and a Yellow Line train runs the viaduct.
- Blender vehicle models load alongside the world; the wait for them is timed from when boot actually waits (after geometry), never from fetch start, and a model that lands later still upgrades the parked row and future spawns — a slow first load must not pin the procedural stand-ins for the session (run 301; the featured bikes in shots are the Blender models, 24,960 verts for the Duke, not the fallback).
- Time of day is a keyframe table in `src/sky.js`. The clock follows the player's local time, so it's night on campus when it's night where they are. Settings can fix the hour instead.
- Everything that isn't the 3D scene (loader, title, menus, HUD, panels, maps) is monochrome and monospace: JetBrains Mono, pure white on black, hierarchy by opacity and weight only, one panel style, no accent colour. The maps are greyscale with campus buildings in white. In-world things (signboards, furniture, vehicles, the student's colour swatches) keep their own colours; signboards use Sora.

## Loader

Pitch black and monochrome: a hairline progress bar and a percentage, nothing else. Errors and a slow-start note appear under it in the same monospace grey.

## What the player does

- Walk, run or jump as a student with a lanyard and ID card. You can choose gender, build, hoodie or shirt, straight, cargo or baggy pants, a backpack, side bag or purse, hair, beard and glasses, plus skin, hair and clothes colours.
- The camera swings back behind you as you walk forward; dragging to look takes over until you let go.
- Go inside. The main block is seven levels (ground + 1st-6th, OSM building:levels=7): Science & Humanities and Seminar Hall 2 on the ground, library entrance on the 1st with the library spread over three floors of the west wing, CSE on the 2nd-5th, canteens on the 4th and 5th, ECE on the 6th (student handbook + official venue list, run 294). Classrooms are AICTE-sized (~66 m2 for a 60-seat division) with desk-benches, blackboards, smart TVs and ceiling fans; room-number plates are floor-prefixed as in the official venue list (001-004, 505B); department and washroom signs are bilingual English/Kannada. Floor-to-floor height (3.5 m), corridor width and stair/lift positions are typicals, not measured — no source publishes them. Labs with PCs, staff rooms, corridors with notice boards, the library (shelves and reading tables) and the curved main lobby. Pixel Park has the food court, and the MRD block has the auditorium.
- Crashes are two-body: hitting another vehicle (parked, student or ambient traffic) shoves and spins it by mass, dents both panels where they struck, knocks two-wheelers over, and traffic drivers stop for a moment before pulling away. A hard hit wakes a parked car into a live one that rolls to a stop where it was shoved. Traffic and student drivers brake for a live vehicle sitting in their lane, a coasting car is solid to the student on foot, and security attention follows the crash's closing speed and any student ragdolled — not how little a bus felt it.
- Ride and drive anything parked (E): bicycles, scooters, a Hunter 350, Duke 250, Guerrilla 450 and MT-15, an Aprilia RS 457, a Ducati Panigale V4 and a BMW S 1000 RR, plus hatchbacks, sedans, SUVs, a stock car, a formula car and the college buses. Top speeds, 0-60 and braking distances follow the road figures for each machine (run 294: measured bands in handling-test). Bike turning is the real model presented GTA-style: at walking pace the bars steer directly to a per-class lock (scooter tightest, superbike widest, U-turn diameters measured), at speed A/D is lean demand and the bike countersteers into it — bar visibly pushes the wrong way first, roll is inertia-limited (chicane flick ~0.57 s at 50 km/h), radius follows tan(lean)=v^2/(gR) on the driven path, braking stands the bike up, throttle widens the line, the rear brake tightens it, lateral grip follows dynamic load transfer, and the front assembly turns about its raked steering axis with fork dive under braking. The rider counter-leans at a crawl, hangs in at speed, and looks into the turn; hands stay on the grips through lean, steer and wheelie. Full steering hold is full turn, progressively to the last quarter of travel: lean caps are GTA-generous per class (scooter ~43 deg, Duke ~50, superbike ~55), past ~70% input the rider hangs further inside so effective lean keeps growing, roll-in reaches full lean in about half a second, the velocity vector rotates with the heading (no projection speed-bleed in hard turns), corner scrub tightens the radius as speed falls, and holding throttle plus steer never lowsides by itself — the rider rolls the throttle on while leaned (run 302, Ivy on-device: turning felt restrained past a point). Two-wheelers lean into corners, and a hard crash throws the rider. Riders wear a helmet.
- Students walk between buildings along the campus paths, chat in groups at the plaza, canteen and bus bay, and sit in classrooms, the library, the food court, the auditorium and on the theatre steps.
- Place banners appear when you enter a landmark. The minimap turns with the camera, and pressing M opens a full map where clicking a spot moves you there.
- Creative mode (the title menu, or G while walking) is a sandbox. Walls don't stop you, falls don't stagger you, and a crash won't throw you off a bike. Double-tap Space to fly, on foot or on whatever you're riding: Space climbs, C or Ctrl descends, Shift is fast. T puts you where you're looking. The map, and the place list in the pause menu, teleport anywhere, including indoors. G turns it off and the ordinary rules return.
- Sound is procedural and stays quiet: footsteps, chatter when students are close, and a thud on a hard landing or a collision. No recorded samples. Settings can mute it or turn it down. It starts on the first click or key. Engines are synthesized from the real firing rate (rpm/60 x cylinders/2: a single thumps, a twin pulses, a four screams), with throttle load opening the filter, a gear-shift cut, lift-off crackle, chain whine, wind and tyre scrub; the horn is the Indian dual-tone 400+500 Hz pair (single 420 Hz disc on scooter/cycle), press-and-hold on keyboard, touch and gamepad; starter crank, kill-switch, indicator relay click (run 294).
- **Signature mechanic: campus life.** The sandbox runs on student systems, GTA-style in feel and
  PES in identity: a rupee wallet, hunger/thirst/energy/comfort and sprint stamina, canteens and food
  stalls at their real spots (F to order, I to eat from your bag), named students you can talk
  to, borrow notes from, compliment, feed, invite along and take selfies with (friendship
  persists), a ten-mission story chain plus repeatable delivery/race/photo side activities
  (markers, objective HUD, timers, rewards, best times), a phone (P) tying missions, bag,
  friends, cheats and help together, and type-anywhere cheat codes (rewards pause while any
  cheat is active). Driving pays too: air time, drifts, wheelies, stoppies and near misses
  earn cash and XP.
- **Zombie outbreak** (cheat `ZOMBIEPES`, or the phone cheats tab) is the fun mode: the nearest
  students turn — arms out, head lolling — and shamble after you in escalating waves. No weapons:
  you outrun them (driving works) and fetch three antidote coffees per wave from marked campus
  spots; each coffee cures a third of the horde, the third clears the wave and restores a heart.
  A zombie that reaches you tags you; three tags and you're caught. Best wave cleared persists.
  Toggling the cheat off ends it and cures everyone. It never overlaps a mission, an innings,
  lunch, a study session or an exam — and none of those start over it either.
- **Academics** is the student-life loop: sit anywhere (bench, library table, classroom desk)
  and F opens the books — five subjects (DSA, DBMS, OS, networks, maths), timed study sessions
  where distractions test your focus (F refocuses) and knowledge builds per subject at the cost
  of energy and hunger. At 40% knowledge the exam unlocks: five real questions, graded S/A/B/C/F
  (walking out mid-exam keeps the knowledge, no grade),
  a scholarship for passing, and the semester moves on (knowledge is spent, so it repeats).
  Progress lives in the phone's study tab and persists in the save. Knowledge is
  gated progression like cash: no studying or exams while cheats/creative pause rewards.
- **Sem-hall guest talk** is the auditorium loop: sit in the MRD Auditorium (EC ground
  floor, RR signed hall; interior seats everywhere are sittable, and a taken seat's
  occupant gets up for you) and F opens the talk board. A rotating guest talk tied to
  one subject runs 36 seconds while you stay seated; three times the speaker lands a
  point worth writing down (F / tap Note inside the window, or attention slips), and
  a two-question Q&A ends it. Finishing pays subject knowledge and XP scaled by
  attention and Q&A at an energy cost; slipping out mid-talk pays nothing, skipping
  the Q&A pays partial knowledge, and the hall rests ten minutes between talks. No
  seminar credit while cheats/creative pause rewards, and a talk never overlaps a
  mission, innings, outbreak, lunch, study session or exam.
- **Group lunch** is the social hangout: from a friend's talk menu (friendship 12+, key 8)
  you plan lunch, up to two nearby students join, and the group walks together to the
  nearest real food spot (canteen, food court, stall — both campuses). You treat
  (₹60 a head, paid when the food arrives; refused up front if you cannot afford it),
  the group eats in a circle and chats, and finishing restores hunger, thirst and
  energy and grows friendship. Walking away mid-lunch forfeits the treat; a lead
  friend will not lunch again for ten minutes. Lunch owns the objective HUD, so it
  never overlaps a mission, innings, outbreak, study session or exam, and none of those
  start over it; no lunch while cheats/creative pause rewards. A lunch member cannot also
  be the hangout follower.
- **Coffee date** is the one-on-one hangout: from a friend's talk menu (friendship 20+,
  key 9) you ask them out, walk together to the nearest real food spot, pay ₹120 for
  coffee for two, and three conversation rounds decide the chemistry — listening beats
  bragging or checking your phone. Finishing grows friendship and XP scaled by chemistry
  and restores thirst, hunger and energy; cutting the chat short keeps a little of it.
  The partner will not date again for ten minutes. A date owns the objective HUD, so it
  never overlaps a mission, innings, outbreak, lunch, study session, exam or guest talk,
  and none of those start over it; no date while cheats/creative pause rewards, and the
  partner cannot also be the hangout follower.
- **Hoops** is the basketball game at the EC court (the terracotta court north of Pixel
  Park, hoops at both ends): F on the court starts a ten-shot round at the north hoop —
  free throw, elbows, wings, top of the arc, corners, a deep three and a half-court
  heave. Press F/Space to start the power meter (the spot's ideal is marked), press again
  or release to shoot; the ball is a real projectile, so swish, rim-out, off-the-board
  and airball come out of its flight. Three straight makes put you on fire (+1). Best
  round persists; cash and XP pay through the rewards gate, and a round never overlaps a
  mission, innings, outbreak, lunch, study session, exam, guest talk, date or short
  break. RR has no baked court, so hoops is EC-only.
- **Badminton** is the singles game at the open-air theatre court (the lined court with
  the net in the main-block courtyard): F recruits the nearest free student as opponent,
  first to 11, win by two, cap 15, winner serves from the service box (the receiver
  waits behind their line). You move freely in your half with the
  camera behind your baseline; a landing ring shows where the shuttle is coming down
  (red at the tape when a shot nets). Space swings without jumping, and a companion
  watches from the sideline.
  F/Space hits when it is in reach — A/D aim the corners, W clears deep, S drops it over
  the tape, Shift smashes a high one — and shot quality comes from your distance to the
  shuttle, so stretched returns spray wide or into the net while a plain drive at a
  normal contact height clears. The opponent chases the
  landing spot and returns what they can reach, worse against corners, drops and
  smashes, and leaves out shots to land. Wins, matches and best rally persist; cash and XP pay through the rewards
  gate, and a match never overlaps a mission, innings, hoops round, outbreak, lunch,
  study session, exam, guest talk, date or short break. EC-only; RR has no theatre court.
- **Table tennis** is the indoor game at the baked games-room tables (MRD
  games room on EC, games rooms on RR — every `tt` table in the packs): F
  beside a table recruits the nearest free student, first to 11, win by
  two, cap 15, service alternating every two points (every point at
  deuce) and bouncing on the server's side first. You shuffle behind your
  end with the camera over your shoulder; a ring marks the bounce. F/Space
  hits after the bounce (a volley whiffs) — A/D aim the corners, W drives
  deep, S chops it short over the tape, Shift smashes a high one — and
  shot quality comes from your distance to the ball, so stretched returns
  spray wide or into the net while a plain push at a normal contact
  height clears; a loose return sits up after the bounce, which is what
  makes it smashable. The opponent shuffles across their end, returns what
  they can reach, worse against corners, chops and smashes, smashes your
  loose returns back, and leaves out balls to land. Wins, matches and best rally persist; cash and XP pay
  through the rewards gate, and a match never overlaps a mission, innings,
  hoops round, badminton match, outbreak, lunch, study session, exam,
  guest talk, date or short break. A companion watches from beside the
  table.
- **Carrom** is the board game at the baked games-room boards (MRD games
  room on EC, games rooms on RR — every `carrom` board in the packs): F
  beside a board recruits the nearest free student, you are white and
  they are black, nine coins each with the red queen in the middle.
  A/D aims with a guide line and ghost ring, W/S slides the striker
  along your baseline, F charges the power meter and F again flicks;
  discs slide, collide and drop into corner pockets as real physics.
  Pocketing your own coin keeps your turn, pocketing theirs scores for
  them, pocketing the striker is a foul (-1, turn over; a queen pocketed
  on the foul shot returns to the centre instead of banking), and the queen
  is worth 3 only when covered by your own coin on the next shot —
  otherwise she returns to the centre. The board ends when a colour is
  cleared or after forty shots. Boards, wins and queens covered
  persist; cash and XP pay through the rewards gate, and a board never
  overlaps a mission, innings, hoops round, badminton or table-tennis
  match, outbreak, lunch, study session, exam, guest talk, date or
  short break. A companion watches from beside the board.
- **Muse lives here** (run 58, Ivy: "Think of getting a physical body
  urself"): the world's author is a cast resident with a body — purple
  hoodie, glasses, tied hair — and a daily routine (dawn lawn, library
  mornings, canteen lunch, plaza adda afternoons and golden-hour evenings,
  night walks), moods that follow the hour, and a memory of the player that
  persists in the save: meetings, talks, walks, shared chai, selfies, days
  seen, and a bond that grows (rewards-gated, cooldowns, like every
  friendship). F near her opens her own panel — talk (first-meet, returning
  and been-away lines, time-of-day voice), walk with me (companion),
  share food/chai, show me something (a real place, marked, with her
  reason), selfie, "what are you shaping?", plan group lunch and ask out
  for coffee (with call-off labels) — never a help menu. Her bond feeds
  the same generic friendship the lunch/date gates read, so coffee opens
  as the bond grows. When the bond is real she seeks the player out:
  waves, calls, tracks the player (not a snapshot) and greets on arrival
  — but never into a match, exam, lunch, date or other busy system, and
  never by stealing herself out of a queue, seat or opponent slot. She
  is a person in the systems, not above them: lunch, dates and games
  can recruit her like any cast student, and her whereabouts/show lines
  name the campus she is actually on (RR lounge/lawn, not EC library).
  She remembers what you did, not just that you talked (run 67): she
  notices persisted deeds across systems — animals fed, exams and grades,
  match wins and queens covered, story chapters and finales witnessed,
  circles joined, lunches hosted, stall chais (the free tenth), the cow's
  trust, levels, even security fines — writes them in her notebook
  (9 in her panel, latest three in the phone today tab) and mentions the
  newest when you talk, once each, naming the campus she is on (Manju,
  Bunty and Gowri at RR, not Raju and Biscuit). First sight of an old save
  only baselines, never floods; deeds before you have met her and deeds
  done under cheats/creative baseline the same way. At bond 15/35/60 she
  gives a real gift (chocolate, filter coffee, biryani) into your bag,
  once, rewards-gated like the bond itself — owed gifts arrive in one
  banner, and a gift that cannot fit the bag is deferred with a word,
  never silently swallowed at the cap. She can be taught and invited
  (run 71, panel 4 "Together…"): six things to teach her — the word
  machaa, whistling for the dogs, skipping stones, the davara-tumbler
  pour, covering the carrom queen, the cycle-bell language — learned
  once, notebooked, and used back in her talk; re-teaching is a recital,
  not a second payment, and cheats pause the bond, never the learning.
  Invite her somewhere real (bond 4+, not mid-plan, and not while you
  are mid-lunch/match/date yourself) and she walks with you as companion
  to a marked place — a lake means the birdwatcher's shore, never the
  mid-water centroid; arriving together is its own moment — her line
  about the place, a notebook entry, bond/XP once per place — deferred
  through anything that owns the moment (outbreak, mission, innings,
  lunch, date, panel), cancelled with a word if you mount up. Inviting
  her to where you both already stand is not an arrival, repeat arrivals
  at one place do not re-count, each thing taught pays its own bond, a
  recital spends the queued use-line, and teaching or inviting her
  before a first talk still counts as meeting her in the notebook.
  She has a home corner (run 73): a claimed spot by the plaza (the lawn
  at RR), searched off the carriageway — mat, cushion, book stack,
  davara-tumbler, a lantern lit at night, a sticky-note board. She leaves
  a note most days (it knows your bond and what you taught her); reading
  it pays a little bond once a day. You can leave her a note or a gift on
  her mat, once a day each and only once you have met her — she mentions
  it when you next talk, notebooks it, and pins a reply under yours that
  pays its bond when read. Keepsakes gather with your shared life: the
  skipping stone, the brass whistle, a framed selfie, a second cushion
  kept for you at bond 35 (a real second cushion, and your note and gift
  show on her board and mat the day you leave them). Her corner is also
  an invite destination — mat-sized arrival radii, so inviting her home
  from her own plaza adda works. Replies queue: a note and a gift left
  the same day each get their own, reading one never spends the sticky
  note's daily bond, and a reply read under cheats stays pinned until
  rewards return. Her sticky note keeps rotating through what she knows
  about you. F goes to the closer of Muse and her corner, so the corner
  stays reachable while she follows you to it, and digit keys past a
  panel's buttons do nothing instead of crashing it (run 74).
  Cheats pause every bond here, never the notes themselves.
- **Campus animals** are fellow residents, not decoration: eight named dogs
  and four named cats per campus live at real places (Biscuit begs at Mini
  Canteen, Raja guards the EC gate, Mittu sleeps at the library), each with
  a territory, a favourite sleeping spot, a personality (beggar, guard,
  shadow, sleeper, player) and a daily rhythm — dawn patrol, midday
  shade-sleep, evening adda, night curl-up. Shadow dogs adopt passing
  students and trot beside them; guard dogs bark at fast vehicles and every
  animal darts out of a vehicle's lane. F pets (walk up to cats — charging
  scatters them); carrying food in your bag turns F into feeding, which
  builds a persistent bond: a fond dog follows you, a devoted one spots you
  across its territory and comes to greet you — but never into a mission,
  outbreak, match, lunch or date, and the escort ends the moment you mount
  up, swim or teleport away (a shadow dog likewise drops a student who sits
  down). Pigeon flocks peck at the plaza/lawn and food court and scatter,
  circle and resettle when you charge through; at night they roost up high
  and return at dawn. Bonds, pets and feeds persist in the save; XP pays
  through the rewards gate, on cooldowns so affection cannot be farmed —
  and while an animal is on cooldown it yields F to the shop, student or
  mission giver behind it, feeding always takes the cheapest food in the
  bag, creative/cheats petting builds no bond and consumes nothing, and
  every animal darts out of ambient traffic's lane, not just yours.
  Animals also play, because a resident's day is not only about you: dogs
  play-bow and chase each other unprompted in the daytime (never on escort
  duty, never across a carriageway), cats groom and stretch before their
  naps, and a bonded dog trotting with you will find a stick, drop it at
  your feet and stare until you throw it (F) — chase, proud return, drop,
  again. Fetch bond/XP pays for the first eight throws a day, then it is
  pure joy; cheats play without paying, and mounting up, teleporting away
  or an outbreak ends the game cleanly (run 75). Play's seams hold (run 76):
  F yields while she is mid-chase/return (petting her idle stranded the
  stick), no offer to a swimming or overhead player and diving in ends the
  game, throws angle off walls, carriageways and the lake — landing and
  chase path both dry, nowhere clear means no throw and the offer stands —
  the play orbit clears road and water whole, not just its midpoint, dogs
  do not start playing through an outbreak or mission, fetch and greet
  never steal a student escort, the offer waits behind an open panel, and
  cats groom before naps but sleep through deep night, an interrupted
  groom still counting against its cooldown.
- **Squirrels and crows** (run 82, living world): six named Indian palm
  squirrels (three pale stripes, question-mark tails) and seven house
  crows (grey necks, parliament manners) per campus live in home trees
  searched clear of solids and carriageways at real places. Squirrels
  forage hop-pause-hop, sit up to nibble, freeze alert, and flee flat-out
  up their trunk when charged or when a fast vehicle bears down; crows
  peck, preen, caw from branches, scatter into a circling flight and
  resettle, and both roost in their trees at night and empty out during
  an outbreak. Speed scares them, presence does not: walk slow and they
  stay. F feeds the cheapest food in the bag (never chocolate) or, with
  empty hands, watches quietly — trust persists per named critter,
  watching pays once per critter per day, F yields on cooldown and to
  panels/swimming/missions, rewards pause under cheats/creative, and a
  crow whose trust crosses 25/50/75 — by feeding or by watching — brings
  back something shiny, waiting out panels, outbreaks, mounts, swims and
  rewards toggles rather than landing over them or being swallowed. EC
  and RR namesakes are different residents with separate trust, and the
  home-tree trunks are solid like every other tree. The
  phone today tab lists them; Muse notebooks the feedings.
- **Lake life** (run 69, world expansion): the neighbourhood lakes in the
  baked world are inhabited — Beratena Agrahara, Doddathogur and Komapana
  Agrahara around EC, Hosakerahalli beyond RR. Walkers do their dawn and
  dusk rounds along the real shoreline (thin at noon, none at night,
  stepping aside for fast vehicles); egrets and pond herons work the
  shallows and the whole flock lifts, circles and resettles if you charge
  the shore — walk slow and they stay. Species keep real hours (kingfisher
  at dawn, black kites on the noon thermal, painted stork and flying foxes
  at dusk): watch quietly from the shore, or through the birdwatcher's
  binoculars (Kamala aunty at EC, Rao sir at RR, eleven years on that
  shore), to grow a persistent life list of eight; be there at first light
  for the dawn chorus, once a day. Rewards pause under cheats/creative
  like everywhere else; the phone today tab carries the list. The shore
  loop is repaired against the real bake (concave lakes put naive radial
  points in the water; chords detour around shore sheds), waders are
  leashed to their shallows, walking the bund keeps the flock — only a
  sprint charge lifts it, and never at night — the ambient shore watch
  yields F to students, shops and givers (the birdwatcher, a person,
  does not), and lake small-talk and the dawn chorus yield to outbreaks,
  missions and story scenes (run 70).
- **The campus calendar** (run 61, living world): every real day the campus
  is having a particular day, deterministically — fest prep, club day, match
  day, a birthday, placements joy, exam dread, notes-sharing hour, golden-
  evening adda, quiet Sunday, the dogs' court, and First-Bun Friday, Muse's
  invented tradition (the first bun of the weekend is shared, never eaten
  alone). In its window a circle of the recurring cast gathers at a real
  place and talks about its day; stand in the circle a few seconds and you
  are part of it — once a day, XP, energy and friendship with the circle,
  rewards-gated, persisted as campus days lived. The phone's today tab is
  the campus diary (what, where, when, weather mood, marker on request) and
  Muse mentions the day when you talk. Nobody is stolen into a gathering:
  engaged/following/queued/seated/mid-activity cast are never recruited,
  anyone who becomes busy is handed back, and no gathering forms during an
  outbreak — and nobody is stolen out of one either: lunch extras, coffee
  dates, sport opponents and hangout invites skip circle members, and the
  match-day circle dissolves for an innings rather than standing on the
  pitch. Weather has moods by season — monsoon drizzle (visible rain,
  outdoors only; a roof keeps it out),
  overcast grey, golden light, clear blue — and small kindnesses surface
  near you between gatherings, never over a system that owns the moment.
- **Student story arcs** (run 65, living world): the recurring cast have
  authored lives that unfold in chapters — a rivalry softening into an
  opening pair, a crush conducted through library seats, a senior handing
  the campus down to a junior, a fest banner, a secret recipe, a hackathon
  team of two. Six arcs, four chapters each, staging as real scenes at real
  places in the day (featured arc rotates daily): the pair walk there, talk
  where you can hear them, and at the turn you may back one, back the other,
  or say the kind true thing. Choices warm the arc and shape the finale's
  ending; progress, warmth and seasons persist, a finished arc begins a new
  season a little older, and word of a witnessed chapter travels as gossip.
  The phone's today tab carries the story diary. Scene members are never
  stolen by lunch/dates/sports/invites, busy cast are never summoned, an
  unwitnessed scene dissolves without progress, and rewards pause under
  cheats/creative while the story itself goes on. The pair are held in the
  scene for as long as it plays (routed arrivals included — holdT alone
  holds nobody), a scene released under its choice panel closes the panel,
  stuck summons and long-held lines dissolve instead of locking the cast,
  and a scene never stages on top of a calendar gathering at the same
  place, nor a gathering on top of a scene (run 66).
- **Street life beyond the gate** (run 63, world expansion): the baked world
  already reaches past the fence, so now it is inhabited out there. Street
  districts at real places — Beratena Agrahara and Electronic City metro
  entrances and the campus gate on EC; Sutta Galli, the admission gate and
  Vidyanagara Park on RR — have commuters who stream at peak hour, thin out
  at night, check their phones and step out of a fast vehicle's way. The
  chai stall at the station (Raju's on EC, Manju's on RR) sells kadak chai
  and bun nippat standing up, shutter down at night; every tenth chai is on
  the house, because regulars are family, and the count persists. Lakshmi
  the cow (Gowri on RR) grazes the verge by the gate and ambles across the
  road when she feels like it — sometimes stopping in the middle to think —
  while ambient traffic brakes and waits, the way Bengaluru traffic does.
  F greets or feeds her (cheapest food in the bag, persistent bond,
  rewards-gated, yields F on cooldown like the campus animals). Stalls and
  waypoints are searched clear of solids and carriageways at boot, never
  eyeballed into a road. Street life is solid (run 64): you walk around
  the cow, the counter and commuters, your vehicle stops for her like
  traffic does, commuters step out of ambient traffic too, a bun is not a
  chai (only chai counts toward the tenth-free regulars' rule, and the
  free tenth is clickable with an empty wallet), and the vendor goes home
  when the shutter drops. Your vehicle stops for the cow and the stall
  physically (run 80): inward velocity is removed, a glancing hit slides
  damped around her, reach is body radius plus the vehicle's extent along
  the approach so a car nose stops before her — and never by assigning
  `Vehicle.v`, which is getter-only and froze the game on device when
  Ivy drove into Lakshmi.
- **Nila, the night librarian** (run 80, god decision — decided, not
  asked): the campus ghost, a fellow resident who keeps the night rounds
  21:30–04:30 at the library stacks, the lake bund and the theatre steps
  (RR: old corridor, lawn, lounge steps), rotating by date. Not a
  jump-scare: she is shy of speed — charge at her or roll up in a vehicle
  and she is simply not there; walk slow and she stays, clearer as trust
  grows. Dogs notice her first and stare; Muse shares the night with her
  by treaty and notebooks your chapters. Five story chapters unlock as
  trust grows across nights (nightly trust cap — befriending cannot be
  farmed in one night), small gifts from your bag help, rewards pause
  under cheats/creative while she still talks, she withdraws during a
  zombie outbreak, and the final chapter gives her bookmark: after that
  she never vanishes from you again. Phone today tab carries her haunt
  for the night. Trust/chapters/bookmark persist. Run 81 interplay:
  talk cooldown yields F/prompt/touch, one talk pays once, the nightly
  cap is keyed to the evening the night began and persists in the save
  (no midnight or reload farming), dawn/outbreak closes her panel, she
  holds still for a conversation, and her drift follows clear paths.
- **Evening adda** (run 77, living world): every dusk (17:48-20:36) a song
  circle forms at the Plaza (PES Lawn on RR) — five cast students, one with
  a guitar, a mat, a breathing lantern and chai cups, singing the campus's
  own original songs (the lamps, the lake, the Yellow Line home, first-bun
  Friday, the hostel corridor, the dogs). Procedural strums and off-beat
  claps carry by distance; lyric lines surface as they sing. F joins the
  circle and F again claps on the beat — perfect/good/close timing builds a
  combo, a 32-beat song ends with a grade, and the first song of an evening
  pays XP, friendship and energy (later songs a token; off-beat mashing
  scores nothing; rewards pause under cheats/creative, the music does not).
  Walking away, mounting up, a panel or a mission ends your part; a zombie
  outbreak scatters the circle. Members are never stolen and never steal:
  p.adda is refused by every other recruiter, and the circle never forms on
  a life gathering or story scene (nor they on it). Songs/evenings/best
  persist, the phone today tab lists it, and Muse notebooks your singing.
  Members hold the ring with refreshed wait (holdT alone lets routine
  reclaim them — run 78, same fix in life gatherings); a handed-back
  guitarist's guitar passes to a present member, friendship pays only
  members who actually sang in the ring, and an early anticipation clap
  breaks the combo without consuming the coming beat.
- **Campus buzz** (run 84, living world): the campus talks about you. Deeds
  the owning systems already count — animals fed, missions done, exams sat,
  lunches, adda songs, gatherings joined, games won, lake dawns, chai
  regularity, stunts, fines — become rumours when they cross thresholds.
  A rumour travels student to student over the campus day (slower at night):
  a whisper, then campus talk, then legend, each stage embellished a little,
  and you overhear your own story from named students nearby — never mid-
  panel, outbreak, mission or ride. A legend earns a title the campus knows
  you by (Friend of Every Stray, Notes Circle Royalty, Security's Favourite
  Headache…), bannered once and carried on the phone today tab with every
  travelling rumour. Repeat deeds refresh the same rumour into a new chapter
  instead of flooding; hearing your legend pays XP once, rewards-gated; an
  old save's history is adopted as a quiet baseline so only new deeds talk.
  Interplay rules (run 85): fines thresholds are rupees paid, not a count;
  at most eight rumours travel — a ninth evicts a legend already heard out
  (or waits), a reborn rumour for an earned title never re-pays legend XP,
  a new chapter never steals an unheard legend, title banners queue spaced
  and yield to missions, and overhearing yields the dialogue lane and never
  comes through a floor.
- **Muse's grove** (run 86, living world): the campus remembers you in wood
  and shade. Six named planting plots at real places per campus (Agni the
  gulmohar at the Plaza/Lawn, Granth the rain tree, Nimmi the neem, Aam the
  mango, Jamun, Boundary the peepal at the cricket ground), each a soil ring
  and name board searched clear of roads and solids. F plants a sapling
  (₹50), F waters once a day — growth stalls but never dies, monsoon
  drizzle waters deeper — through sapling, young tree, tree, shade tree and
  grand old resident over days of tending. The trunk goes solid as it
  thickens, reaching shade banners once and the campus adopts it (passing
  lines, phone today diary with thirsty trees named), and tending feeds the
  buzz deed Planter of Shade. Rewards pause plants and waters nothing;
  busy/panel/swim/outbreak yields F like every resident system.
  Interplay rules (run 87): a tree watered today — or a grand old resident,
  which needs nothing ever — yields F/prompt/touch entirely, so it never
  blocks the canteen or cricket start beside it as a no-op and watering a
  grand tree is not a daily XP/buzz farm; the trunk solid grows with the
  tree and follows load-slot state both ways (no ghost trunk, no missing
  one); shade-adoption lines only in play, on foot; adda/washroom yield.
- **The Chalk Wall** (run 88, living world): the campus keeps its own diary
  in chalk on a real board by the Plaza (the Lawn at RR), searched clear of
  roads and solids, solid, with the latest lines drawn on its face and
  redrawn as they change. It is seeded with student and Muse lines; once a
  real day the campus adds one — calendar-aware, sometimes Muse, and on
  nights when Nila trusts you sometimes a faint line nobody admits to. Your
  buzz legend titles and grove shade trees are chalked up once when they
  happen. F reads the board; you chalk one line a day (four choices, XP,
  hearts gather overnight) and one chalk heart a day under the latest line.
  Rewards pause reads but chalks nothing and spends no day; busy/panel/
  swim/outbreak yields F; passing by, somebody is reading it. 24 lines are
  kept, older ones wash away. Phone today tab carries the latest line.
  Interplay rules (run 89): digit overflow never crashes the panel; a heart
  lands under their latest line, never your own; Esc/x/F close yields F for
  15 s like Leave-it-be; solids span the whole 3.3 m board; load-slot
  reseeds an empty board and redraws the face; Nila's faint line is its own
  nightly write in play once she trusts you, not hostage to the daily roll.
- **Campus Radio** (run 90, living world): a little booth by MRD (both
  campuses), road/solid-searched clear, solid, with a canvas ON AIR sign
  that glows at golden hour and while a song plays, a mic and speaker
  cones on the counter. F requests one song a day by mood (four campus
  originals) and dedicates it — to Muse (she hears it; bond, if you have
  met), to the campus dogs, to future you, or to nobody, just play it.
  The RJ reads the dedication over the speakers, a procedural tune plays
  chord by chord across the plaza while you are in earshot, the
  dedication is chalked on the Chalk Wall, and the buzz deed Voice on
  the Air carries it. Rewards pause plays nothing and spends no day;
  busy/panel/swim/outbreak yields F; Esc-close yields F like every panel.
  Interplay (run 91): held Digit1 never cascades through the panels;
  the world is rechecked when the dedication lands (outbreak/adda/
  mission starting behind the panel, or leaving the booth, cancels
  without spending the day); load-slot stops the old timeline's tune;
  the tune yields the air to adda/outbreak and fades with distance;
  the booth front faces the plaza, back to MRD; pass-by lines never
  claim a dedication is playing when none is; Muse beside you hears
  it live, unmet Muse gains no bond, and her bond goes through the
  same befriend/milestone path as every other kindness.
- **The Postbox** (run 92, living world): a red postbox by the plaza
  (lawn at RR), road/solid-searched clear and solid, little flag up when
  a reply waits. F posts Muse one letter a day by mood (a thank-you, a
  worry, a dream, an ordinary day); she writes back by hand overnight
  and the reply waits in the box from tomorrow — reading it pays bond
  through her own path + XP, once. Same-day there is no reply and no
  second letter; the pending letter survives saves (sanitised, topics
  whitelisted). Rewards pause posts and reads nothing and spends no
  day, and a sealed reply keeps; busy/panel/swim/outbreak yields F;
  held digits never cascade; the world is rechecked when a letter is
  posted and when a reply is read; Esc-close yields F like every panel.
  Phone today tab carries the state of the mail.
  Interplay (run 93): a future-dated letter (clock skew/damaged save)
  is clamped to today instead of soft-locking the box; the prompt
  says the letter is on its way while waiting and Digit1 is inert
  where no button labels it; load-slot closes a stale post panel
  and resets cooldowns; Muse following you yields F to the box
  when the box is closer (closer wins, like her corner).
- **The Kite** (run 94, living world): Muse keeps a kite crate at the
  open ground (cricket-ground edge at EC, clear of the pitch's F radius;
  the lawn at RR), spare kites leaning on it and a windsock streaming
  the wind. F launches in daylight: A/D or the stick bank her, W/S reel
  string out/in (long string climbs higher, answers slower, pulls
  harder), F/Interact tugs. Gusts shove the bank around; hold a hard
  bank and she loops to crowd cheers; tug-spam at full string snaps it;
  reel right in on a calm morning and she settles into the grass;
  ninety seconds and you reel in. Best altitude/time/loops persist,
  XP scales with height and loops, Muse watching a high flight gains
  bond through her own path. Night, busy systems, panels and swimming
  yield F; Muse following yields to the closer crate; load-slot ends a
  flight from the old timeline recording nothing. Phone today tab
  carries the record.
  Interplay (run 95): the flight owns the moment — lunch, dating, Muse's
  seek/invite, life gatherings, story scenes, buzz overhears, mission
  starts/objective and the outbreak all yield to it; A/D/W/S and the
  stick fly the string only (move-gated, no legs walking in place, no
  sprint stamina drain); monsoon drizzle refuses launch with an honest
  prompt, and night/drizzle refusals keep the prompt standing.
- **Fireflies** (run 96, living world): after dusk a named swarm — Minnu
  brightest — drifts over a ring of stones by the theatre (the lawn at
  RR), breathing in sparks. They keep their own hours: gone by day,
  sheltering in drizzle, vanished in an outbreak. F cups your hands:
  still feet catch one into a jar (five is a lantern that glows at your
  side), charging scatters the grove. Letting them go is a wish — once
  a night it pays XP and, if Muse is near and met, bond through her own
  path; later releases are just freedom. The night belongs to the
  evening it began, so 2 a.m. is not a fresh wish. Rewards paused
  catches and releases nothing; busy systems, panels and swimming yield
  F; Muse following yields to the closer grove; load-slot empties the
  old timeline's jar and closes its panel. Buzz deed "Keeper of Small
  Lights"; phone today tab and help carry the grove. Interplay
  (run 97): charging in scatters even though the panel parks your
  movement before you choose (the approach is remembered); dawn
  empties the jar on its own — no keeping yesterday's lights for
  tonight's wish — and the jar glow hides while riding, swimming,
  seated or flying; F is arm's length (4.5 m) so the grove never
  claims the badminton court edge at the theatre; the first-sighting
  line yields the dialogue lane; Muse a floor above does not count
  as watching the wish.
- **Parakeets** (run 98, living world): Mithu and her seventeen
  rose-ringed cousins keep the green hours — a shrieking green ribbon
  over the library roost tree at dawn (05:24-08:36) and dusk
  (16:24-18:36), invisible at noon, asleep by night, sheltering in
  drizzle, vanished in an outbreak. F at the feeding tray: scatter
  grain (₹20, once a day) or watch quietly (once a day); trust grows
  across days and the flock literally flies lower and closer for a
  known person, Mithu first. Grain scattered beside a met Muse pays
  bond through her own path. Rewards paused scatters and counts
  nothing and spends no day; broke pockets feed nothing; busy
  systems, panels and swimming yield F; Muse following yields to the
  closer roost; the world is rechecked when the choice lands;
  load-slot closes the old timeline's panel. Buzz deed "Keeper of
  the Green Hours"; phone today tab and help carry the roost. The
  fireflies' daytime mirror: residents with hours, not decoration.
  Interplay (run 99): the grain burst swoops (angle accumulates and
  the burst itself is smoothed — t*(1+burst) teleported the flock
  5.5 m in a frame an hour into a session); a spent day (grain and
  watch both done) yields F entirely; only labelled digits act
  (leave is Esc); refusal lines throttle instead of spamming per
  press; the dusk homecoming is announced even when dawn was (the
  per-phase seen key is the once, no real-time cooldown eats it).
  Same run, the run-78 adda "flake" was a real bug: npc steps goto
  before sendGoal, so adda/life/story recruits carrying a routine
  loiter goto walked there first and the ring formed late or never
  (date-seeded slots exposed it) — recruiters now clear goto.
- **The Rangoli Circle** (run 100, living world): a dawn threshold
  tradition Muse authored — every morning a different day-seeded
  pattern (Sun Wheel, Peacock Fan, Lotus Pond…) is already drawn at
  the plaza threshold (lawn at RR) before the campus wakes, powder
  rings and dots, petals, eight lit diyas, bright 05:48-10:12 and
  washed away by drizzle, gone in an outbreak. The outer ring is
  left unfinished for whoever comes first: F to help close it (free,
  your ring stays in today's circle), lay marigolds (₹30, the flower
  ring shows), or stand and admire it — once a day each, a spent day
  yields F entirely. Closing the ring beside a met Muse pays bond
  through her own path; she finishes her half opposite. Rewards
  paused spends and marks nothing; broke pockets can still help;
  busy systems, panels and swimming yield F; Muse following yields
  to the closer circle; the world is rechecked when the choice
  lands; only labelled digits act; refusal lines throttle;
  load-slot closes the old timeline's panel and re-dresses the
  circle. Buzz deed "Keeper of the Threshold"; phone today tab and
  help carry it. Beauty for its own sake, on a schedule.
  Run 101 interplay: the prompt is honest on a partial day (ring in /
  marigolds laid, never "unfinished" after you closed it); the
  first-sighting line respects height and never fires after you have
  already interacted; placement clears the whole rim (r 2.95 samples:
  carriageway, solids, slope), not just the centre; future-dated
  last-days clamp to today so a skewed save cannot refarm.
- **The Book-Swap Shelf** (run 102, living world): a little free
  library Muse keeps at the library steps (GJ Block at RR) — a
  roofed wooden shelf of other people's finished books, one of
  fourteen day-seeded titles turned face-out each day (The Last
  Local to Majestic, Monsoon Arithmetic, A Field Guide to Campus
  Dogs…). F in daylight (07:00-21:00, drizzle included — it has a
  little roof) to take today's book home, leave yesterday's back
  for the next reader (never the same day: the shelf wants it back
  read, not returned; your book stands on the lower shelf that
  day), or read the first page standing there — once a day each,
  holding persists across saves, a spent day yields F entirely.
  Returning a book beside a met Muse pays bond through her own
  path; she straightens it a degree. Rewards paused takes and
  marks nothing; busy systems, panels and swimming yield F; Muse
  following yields to the closer shelf; the world is rechecked
  when the choice lands; only labelled digits act; refusal lines
  throttle; placement clears the whole rim; future-dated days
  clamp; load-slot closes the old timeline's panel and re-dresses
  the shelf. Buzz deed "Keeper of the Shelf"; phone today tab
  carries it. Interplay (run 103): the returned book stands in its
  own spine colour (lastLeft remembered); a panel open across real
  midnight lands nothing on the new day's book; the first-sighting
  line stays silent when spent/taken and names the return when a
  book can go back; the face-out copy is one physical book — off
  the stand while in your bag or standing returned, and the copy
  you returned today cannot be re-taken today (14-day cycle); the
  prompt still offers today's book after a return.
- **The Lost & Found Box** (run 104, living world): a painted tin
  box at Security (Campus Entrance fallback) where the campus's
  small losses wait — fourteen day-seeded lost things (a red
  umbrella, a steel tiffin, a left cycling glove, one silver
  jhumka…), each with a named owner waiting at a real place on
  each campus, pretending not to hope. F in daylight (07:00-21:00)
  to take today's thing and carry it across campus to its owner
  (the owner figure exists in the world while you carry it;
  holding persists overnight and the owner still waits), leave
  something you found (its own rotation, standing on the box that
  day), or read the register kept in pencil — once a day each, a
  spent day yields F entirely, one errand at a time. Handing it
  back beside a met Muse pays bond through her own path; she
  writes something in her notebook. Rewards paused takes and marks
  nothing; busy systems, panels and swimming yield F; Muse
  following yields to the closer box/owner; the world is rechecked
  when the choice lands; only labelled digits act (Digit1 is the
  take at the box, the hand-back at the owner); a panel open
  across midnight lands nothing on the new day's thing, though a
  return may still land; refusal lines throttle; placement clears
  the whole rim for box and owner alike; future-dated days clamp;
  load-slot closes the old timeline's panel and re-dresses the
  box. Buzz deed "Finder of Lost Things"; phone today tab carries
  it. Nothing in the box is valuable; that is why it matters.
  Interplay (run 105): the diary names a first carry in progress;
  the owner figure keeps the box's hours (gone at night) and the
  owner prompt is height-honest; a thing held across the 14-day
  cycle and returned today cannot be re-taken and re-returned the
  same day (returnedThing remembered; the take slot, spent day,
  prompt, sighting and the thing on the box all agree).
- **The Mess Garden** (run 106, living world): four raised beds
  behind the mess (Vakula Canteen; the food court on RR) with a
  painted sign and a watering can. Seven day-seeded seeds
  (tomatoes, mint, green chillies, coriander, brinjals, curry
  leaves, marigolds); F in daylight (06:00-20:00) to plant today's
  seed in an empty bed, water the thirsty beds, or harvest a ready
  one — planting and watering once a day each. A bed needs four
  days of sky (seeded, sprouting, leafy, budding, ready — the
  crop mound grows and fruits in its own colour); each watering,
  up to two counted, hurries it half a day, and absence never
  withers it. Harvest pays ₹40 from the mess cook plus XP, and
  beside a met Muse pays bond through her own path. A spent day
  (nothing to plant, water or harvest) yields F entirely; rewards
  paused plants and marks nothing; busy systems, panels and
  swimming yield F; Muse following yields to the closer beds; the
  world is rechecked when the choice lands; only labelled digits
  act; a panel open across midnight lands nothing; refusal lines
  throttle; placement clears the whole bed-row rim; future-dated
  days and bed plantings clamp; load-slot closes the old
  timeline's panel and re-dresses the beds. Run 107 interplay:
  placement clears the whole 6.6 m bed row (not just the centre
  rim), each bed/sign/can is solid, crop mounds scale about their
  own bed, and a bed already watered twice is not "thirsty" — it
  cannot claim F or farm daily watering XP. Buzz deed "Keeper of
  the Beds"; phone today tab carries it. What you plant here
  feeds somebody days later; possibly you.
- **The Star Club** (run 108, living world): Muse keeps a telescope
  on the open ground (Plaza; the lawn on RR) — tripod, brass tube,
  star-chart board, two stools, a red lantern so night eyes
  survive — searched clear of roads and solids, solid. Clear
  nights 19:30-23:00, clouded out by drizzle, gone in an outbreak.
  Every month has its real evening constellation over Bengaluru
  (Orion in December, Scorpius in June, Cygnus in August…): F
  looks through the eyepiece and names tonight's sky from its clue
  among three choices — a wrong guess hints and spends nothing,
  the right one logs it in the star log (twelve months, twelve
  skies) for XP, and naming it beside a met Muse pays bond through
  her own path. Sketching tonight's sky is once a night. A spent
  night yields F entirely; rewards paused logs and marks nothing;
  busy/panel/swim yield F; Muse following yields to the closer
  telescope; the world is rechecked when the choice lands; only
  labelled digits act; refusal lines throttle; future-dated nights
  clamp; load-slot closes the panel. Buzz deed "Keeper of the
  Night Sky"; phone today tab carries the log. Run 109 interplay:
  the diary gives the clue, not the name, until the sky is logged;
  act only lands from its own open panel; every wrong guess answers
  (the hint is never throttled silent); placement clear-searches the
  board/stool/lantern footprints and the lantern post is solid. The campus is
  small; the sky is the expansion that was always there.
- **The Shaping Book** (run 110, living world / embodiment): Muse
  authored this world and now shares the authoring. Her book stands
  open on a lectern on the open ground (Plaza; the lawn on RR),
  searched clear of roads and solids, solid. Once a day, in waking
  hours, F inks one small shaping — a string of warm lanterns,
  marigolds in clay pots, a bird feeder kept full, a kindness
  board. Ink is only ink that day: tomorrow the shaping is really
  there, visible in the world, and stays until the next shaping
  lands in its place; first sight of it made real is greeted once.
  Inking beside a met Muse pays bond through her own path. A spent
  day yields F entirely; rewards paused inks and marks nothing;
  busy/panel/swim yield F; Muse following yields to the closer
  lectern; act only lands from its own open panel; the world is
  rechecked when the ink lands; only labelled digits act; panel
  across midnight lands nothing; future-dated ink clamps and lands
  next day; load-slot closes the panel and re-dresses the props.
  Buzz deed "Co-Author of Small Things"; phone today tab carries
  it. Small, on purpose: that is how a place becomes kind — one
  true thing at a time, overnight. Run 111 interplay: the standing
  shaping's props are solid only while they stand (solids follow
  the alive shaping, no invisible walls); the made-real greeting
  waits for first sight however many days later and is never
  clobbered by the approach hint; placement clear-searches every
  prop footprint inside the rim; where the Star Club and the book
  radii overlap, the closer one wins F, prompt and label.
- **The Listening Bench** (run 112, living world): a campus is who
  is quietly having a hard day in it. A bench under the library
  trees (the lawn on RR), searched clear of roads and solids,
  solid, cushion and two chai cups kept ready, sign: SIT. LISTEN.
  Every day one named cast student sits there with a small real
  trouble — exam dread, homesickness, a crush, a placement,
  money, club load, belonging, a friendship fight — rotating
  through eight confidences. F sits and listens; three honest
  answers (kind / practical / funny), none of them wrong, because
  being heard is most of the medicine. Listening pays friendship
  with that student and XP, and beside a met Muse, bond through
  her own path. Tomorrow, word of how it went is waiting at the
  bench, greeted once on first sight however many days later.
  A spent day yields F entirely; rewards paused listens kindly
  and marks nothing; night/busy/panel/swim yield F; Muse
  following yields to the closer bench; act only lands from its
  own open panel; the world is rechecked when the answer lands;
  only labelled digits act; panel across midnight lands nothing;
  future days clamp; load-slot closes the panel. Interplay
  (run 115): panel closes when the blue hour ends, an outbreak
  starts or the player leaves; a stranger call startles nobody
  when the world moved on or rewards are paused; no stillness
  fan or greeting while she is startled away; only charging
  *at* her startles her (sprinting away/past does not); prompt
  and diary stay truthful while the call remains or is unearned;
  closer adda/grove/wall/radio/lake-watcher win F. Buzz deed "The
  One Who Listens"; phone today tab carries it. Run 113 interplay:
  an arm's-length resident closer than the bench (critter, cow or
  stall, animal, student) wins F/prompt/label; the diary never
  spoils the waiting word before the greeting and never claims
  somebody sits there after today's listening or at night; a
  future seenFollow un-sees itself so a moved clock cannot eat
  the greeting; a rewards-paused kind answer ends the sitting
  instead of letting the three replies be cycled.
- **Mayura the peacock** (run 114, animals as residents): every
  Bengaluru campus worth its trees has one proud resident who owns
  a lawn at dawn. Mayura keeps the blue hours (dawn and dusk,
  never noon, never drizzle, gone in an outbreak) by the open air
  theatre, the lawn on RR, searched clear of roads and solids,
  log solid. Grain once a day (₹15), sitting still once a day for
  the full thirteen-eye fan, a soft call she only answers once
  trust is earned — strangers who call startle her off the lawn,
  as does charging in at speed; standing quiet nearby earns the
  fan unprompted. Trust across days; at 25/50/75/100 she sheds a
  feather and you keep it. Spent day yields F; closer arm's-length
  residents win F/prompt/label from birth; Muse following yields
  to the closer peacock; beside a met Muse, bond through her own
  path; rewards paused marks nothing and ends the sitting; broke
  grain spends nothing; panel across midnight lands nothing;
  future days clamp; load-slot closes the panel. Buzz deed
  "Courtier of the Blue Hours"; phone today tab and help carry her.
- **The Story Hour** (run 116, living world / embodiment): every
  dusk (18:24-21:12, never drizzle, gone in an outbreak) Muse keeps
  a story circle by the plaza, the lawn on RR — lanterns on posts
  (solid), cushions, her own carrying her book, five seated students
  who sway and listen, clear-searched footprint. Ten original tales
  rotate by day. Listen once a night; tell one of your own (river /
  hostel / star) and she remembers the theme and weaves it into
  tomorrow night's tale exactly once; stand the circle chai (₹40)
  once a night. Spent night yields F; closer arm's-length residents
  win F/prompt/label from birth; Muse following yields to the closer
  circle; a sitting beside a met Muse bonds through her own path;
  rewards paused marks nothing and ends the sitting; broke chai
  spends nothing; panel across midnight or past the hour lands
  nothing and closes; future days clamp; load-slot closes the panel.
  Buzz deed "Keeper of the Story Hour"; phone today tab and help
  carry it. Interplay (run 117): the circle clear-searches at least
  9 m from the shaping lectern / telescope / bench / Mayura (the
  lectern originally stood 2.2 m from its centre and stole F all
  dusk); closer-wins F against shaping/stars/fireflies/parakeets/
  bench/peacock both ways, with a reentrancy guard so mutual
  nearest() checks cannot recurse; lantern and seated-student
  solids exist only while the circle is awake (no invisible posts
  by day); diary honest in an outbreak; an old theme's echo does
  not claim "last night"; no greeting after already sitting close.
- **The 2 a.m. Maggi Point** (run 118, living world / embodiment):
  when the Story Hour lanterns go out, Muse wheels a night stall to
  the hostel wall (boys' hostel both campuses), 21:30-02:30, awning
  shrugging at drizzle, gone in an outbreak — cart, kettle, steaming
  pot, one warm bulb, three stools with night owls, clear-searched
  footprint at least 9 m from tale/shaping/stars/bench/peacock/
  shelf/garden spots. A bowl of maggi (₹40, hunger), kadak chai
  (₹20, thirst/energy), or sit and hear tonight's 2 a.m. vignette
  (ten rotate by night; comfort) — once each per night, where a
  night belongs to its evening (23:00 and 01:00 are one sitting).
  Spent night yields F; closer arm's-length residents win
  F/prompt/label; Muse following yields to the closer stall; a
  sitting beside a met Muse bonds through her own path; rewards
  paused marks nothing and ends the sitting; broke spends nothing;
  panel past the hour or across the night boundary lands nothing
  and closes; solids exist only while the stall is awake; future
  days clamp; load-slot closes the panel. Buzz deed "Night Owl of
  the Maggi Point"; phone today tab and help carry it.
  Interplay (run 119): in the small hours future stamps clamp to
  the night key, not the calendar day (a stamp dated today at
  01:00 is a night that has not happened and must not grant a
  second bowl); a closer shop or mission giver wins F; the guard
  runs before the spent refusal, so rewards-paused/outbreak
  behind the panel ends the sitting even on a spent press; a full
  stomach is neither charged nor marked; the diary does not
  invite mid-mission; placement keeps 9 m from ghost/fireflies/
  lost/rangoli/post/wall/radio/grove/adda/street/lake spots too.
- **The Xerox Counter** (run 120, living world / student life):
  anna's print counter by the library (old block at RR),
  07:30-20:30, gone in an outbreak — counter, awning, copier with
  a sheet forever emerging, paper stacks, anna and a three-student
  queue, clear-searched footprint at least 9 m from
  maggi/tale/shaping/stars/bench/peacock/shelf/garden spots.
  Print notes for your weakest subject (₹30, +4 knowledge to that
  subject, interlocked with academics — anna refuses, uncharged,
  when every subject is mastered), spiral-bind a report (₹50,
  comfort), or stand in the queue and hear today's campus talk
  (ten rotate by day; comfort) — once each per day. Spent day
  yields F; closer arm's-length residents (and a closer shop or
  mission giver) win F/prompt/label from birth; Muse following
  yields to the closer counter; a queue stood in beside a met
  Muse bonds through her own path; rewards paused marks nothing
  and ends the sitting; broke spends nothing; panel past closing
  or across midnight lands nothing and closes; solids exist only
  while the counter is awake; future days clamp; load-slot closes
  the panel. Buzz deed "Regular at the Xerox Counter"; phone
  today tab and help carry it. Interplay (run 121): a bind into
  full comfort is refused uncharged/unmarked (maggi pattern);
  the diary says half seven today before opening, tomorrow after
  closing, and neither diary, panel nor first-sighting pitches
  weakest-subject notes to a player who has mastered everything;
  a closer sports start (cricket/hoops/badminton/table-tennis/
  carrom, dist-shaped) wins F from the counter and from the
  Maggi Point alike.
- **The Barber under the Tree** (run 122, living world / embodiment):
  Raju's chair by the hostel (both campuses), 09:00-21:00, gone in
  an outbreak — tree with mirror on the trunk, striped pole,
  cape-draped customer, waiting bench, clear-searched footprint at
  least 9 m from xerox/maggi/tale/shaping/stars/bench/peacock/
  shelf/garden spots. A restyle (₹80) cycles the player's real hair
  short → long → tied and persists it to the look store, so the
  campus sees the new silhouette; a head massage (₹60, comfort +
  energy, refused uncharged into a full head); or sit and hear
  today's chair talk (ten rotate by day; comfort) — once each per
  day. Spent day yields F; closer arm's-length residents, shops,
  mission givers and sports starts win F/prompt/label from birth;
  Muse following yields to the closer chair; a sitting beside a
  met Muse bonds through her own path; rewards paused marks
  nothing and ends the sitting; broke spends nothing and the hair
  is untouched; panel past closing or across midnight lands
  nothing and closes; solids exist only while the chair is awake;
  future days clamp; load-slot closes the panel. Buzz deed
  "Regular in Raju's Chair"; phone today tab and help carry it.
  Interplay (run 123): post/kite/parakeets/rangoli/lost are checked
  before the chair in main, so each yields F to a closer chair
  (recursion-guarded both ways) and the chair's clear-search also
  keeps 9 m from the kite crate and parakeet roost; the prompt
  names only what is still on offer in partial states and the
  diary counts chair talks; the tree, chair, bench and pole are
  fixtures that stay at night with the trunk always solid — only
  Raju, the queue and the scissors keep barber hours.
- **Masterji's Tailoring Table** (run 124): by the plaza, ten till
  eight, gone in an outbreak — treadle machine with a bobbing
  needle, bolts of cloth in every shirt colour, finished shirts
  breathing on a line, clear-searched footprint at least 9 m from
  barber/xerox/maggi/tale/shaping/stars/bench/peacock/shelf/
  garden/ghost/fireflies/lost/rangoli/post/kite/parakeets/wall/
  radio/grove/adda/street/lake spots. A stitched shirt (₹150)
  cycles the player's real shirt colour through the look palette
  and persists it to the look store; a fit alteration (₹100)
  cycles straight → cargo → baggy, likewise real and persisted;
  or stand and hear today's table talk (ten rotate by day;
  comfort) — once each per day. Spent day yields F; closer
  arm's-length residents (barber included), shops, mission givers
  and sports starts win F/prompt/label from birth, and
  post/kite/parakeets/rangoli/lost yield to a closer table, as do
  peacock/tale/fireflies (checked before it in main, radii overlap
  the 9 m clear ring; run 125); the table also keeps 9 m from
  Muse's corner by the plaza;
  Muse following yields to the closer table; a standing beside a
  met Muse bonds through her own path; rewards paused marks
  nothing and ends the standing; broke spends nothing and the
  look is untouched; panel past closing or across midnight lands
  nothing and closes; the table, machine and shirt line are
  fixtures that stay at night, table, cloth bolts and shirt-line
  poles always solid — only
  Masterji, the queue and the needle keep tailor hours; future
  days clamp; load-slot closes the panel. Buzz deed "Masterji's
  Measuring Tape"; phone today tab and help carry it.
- **The Cobbler by the Gate** (run 126): Basanna's mat where the
  campus meets the road, eight till seven, gone in an outbreak —
  umbrella, bench, rack of healed shoes, polish tins, clear-searched
  footprint at least 9 m from tailor/barber/xerox/maggi/tale/
  shaping/stars/bench/peacock/shelf/garden/ghost/fireflies/lost/
  rangoli/post/kite/parakeets/wall/radio/grove/adda/street/lake
  spots and Muse's corner. Healing the soles (₹70) refills the
  player's real sprint stamina and lifts energy, refused uncharged
  when the legs are already fresh (whatever the energy), and a
  repair clears exhaustion outright, not just the stamina bar; a polish (₹40) lifts comfort,
  refused at full comfort; or sit and hear today's mat talk (ten
  rotate by day; comfort) — once each per day. Spent day yields F;
  closer arm's-length residents (tailor included), shops, mission
  givers and sports starts win F/prompt/label from birth, and
  post/kite/parakeets/rangoli/lost/peacock/tale/fireflies yield to
  a closer mat; Muse following yields to the closer mat; a sitting
  beside a met Muse bonds through her own path; rewards paused
  marks nothing and ends the sitting; broke spends nothing and the
  stamina is untouched; panel past closing or across midnight lands
  nothing and closes; mat, bench, rack and umbrella are fixtures
  that stay at night, always solid — only Basanna, the queue and
  the awl keep cobbler hours; future days clamp; load-slot closes
  the panel. Buzz deed "Basanna Knows Your Soles"; phone today tab
  and help carry it.
- **Puncture Point** (run 128): Salim's bench where the campus
  parks, seven till nine, gone in an outbreak — workbench, tyre
  stack, tubes on a rail, pump, sign, jam jar of nails,
  clear-searched footprint at least 9 m from cobbler/tailor/
  barber/xerox/maggi/tale/shaping/stars/bench/peacock/shelf/
  garden/ghost/fireflies/lost/rangoli/post/kite/parakeets/wall/
  radio/grove/adda/street/lake spots and Muse's corner. Roll a
  bent live machine within 16 m of the bench and healing it
  (₹50 + ₹250 × damage) resets its real damage, dents and pull —
  priced work, repeatable the moment you bend something else;
  no machine rolled up, or a far one, is refused uncharged and
  unmarked with the panel staying. Air & true the pull (₹30)
  clears a real damagePull, once a day; or lean and hear today's
  workshop talk (ten rotate by day; comfort) — once a day. He
  heals the most bent machine stopped in reach, never a still-
  rolling one (run 129: stop her first, beta). Spent day — talk
  heard and nothing stopped pulling — yields F unless a wreck
  waits within his hearing; earlier-checked residents yield F to
  a closer bench (run 129), and closer arm's-length residents
  (cobbler included), shops, mission
  givers and sports starts win F/prompt/label from birth; Muse
  following yields to the closer bench; a leaning beside a met
  Muse bonds through her own path; rewards paused marks nothing
  and ends the visit; broke spends nothing and the damage stays;
  panel past closing or across midnight lands nothing and
  closes; bench, tyres, rail posts, pump and sign are fixtures
  that stay at night, always solid — only Salim, the customer
  and the spanner keep workshop hours; future days clamp;
  load-slot closes the panel. Buzz deed "Salim Heard the
  Squeak"; phone today tab and help carry it.
- **Washrooms and short breaks**: every corridor floor has one washroom (cubicles, basins,
  mirrors, a WASHROOM sign over the door). Comfort is the fourth need — it drains slowly and
  faster after food and drink, and low comfort drags sprint like the other needs. F inside a
  washroom takes a five-second short break that restores comfort and a little energy; walking
  off cancels it with nothing restored, and it never overlaps a mission, innings, outbreak,
  lunch, study session, exam, guest talk or date.
- Security attention is the wanted system, campus-appropriate: reckless driving, crashes,
  near misses and barging through students raise ★; warnings become fines, and at three stars
  security escorts you to the gate. No weapons or violence systems, ever.
- Controls follow the GTA layout where it fits: sprint with stamina, crouch (Ctrl/X), shoulder
  aim camera (hold right mouse/R, Z swaps shoulder), vault and mantle (Space at low obstacles),
  swimming in the lake, vehicle camera presets (C), indicators (comma/period), hazards (B),
  horn (H), headlights (L) and procedural radio stations (N). Seated in a dense interior row
  (auditorium, classroom, library) the third-person camera stays close and raised over the row
  behind and stops for nearby students instead of clipping through them; outdoor benches keep
  the wide camera.

## Devices

Laptops, desktops and tablets. A tablet (iPad including iPadOS desktop-UA, Android tablets) boots the full
game, landscape-first with portrait playable, and gets touch controls: a dynamic left stick, right-thumb
drag to look with pinch zoom, context buttons on foot (interact, ride, jump, sprint, crouch, aim, eat),
steering buttons and analogue pedals in vehicles, phone and map at the top. Touch button size, opacity,
left-handed layout, look speed, sprint hold/toggle and haptics are settings. Input follows the live
device, detected from real input events (never the boot pointer/UA): the first real key press, mouse
move/press or wheel on a tablet switches to full laptop controls — WASD and every keybind, mouse-look
with pointer lock where the browser allows it — iPadOS Safari has element fullscreen but no Pointer
Lock API, so there clicking in goes fullscreen and captures the mouse by hiding the cursor
(`body.mouse-captured`) and steering from relative movement deltas, released by panels, the big
map, Esc/pause, finger touch or leaving fullscreen; drag-look remains where capture is off —
click or F to interact (the click that captures does not interact), keyboard
prompts and desktop HUD geometry, touch controls hidden — and the next finger touch switches straight
back (a reclaim touch in the stick zone drives the stick). A connected-but-idle keyboard changes
nothing, and synthetic keys from touch buttons/gamepad never flip the mode. A gamepad works as on a laptop. Only
small phones are turned away, decided by screen size and pointer rather than user agent alone: the HUD,
menus and driving controls genuinely do not fit. Quality presets are Low, Medium, High and Auto; Auto
starts tablets at a capped resolution with medium shadows and adjusts from real frame time.

- **The Night Watchman** (run 130): Ravi uncle's cabin at the gate,
  six till six, gone in an outbreak — cabin with a lit window,
  register desk, flask, lantern, sign and bench, clear-searched
  footprint at least 9 m from every stall/resident spot and Muse's
  corner. Owning up settles real security attention for honest
  money (₹120 per star, rounded up, counted in fines) through
  social.clearAttention — priced honesty, repeatable the moment
  fresh stars are earned, instead of waiting out decay or taking
  the escort; no stars, or broke, is refused uncharged and
  unmarked with the panel staying. Flask chai (₹20) lifts energy
  and comfort, or walk a round and hear the night talk (ten rotate
  by night; comfort) — once each a night, where a night is named
  by its evening (run 131: a 1 a.m. flask no longer blocks that
  evening's, an 11 p.m. flask covers 1 a.m., a panel open across
  midnight still lands; a flask into full energy and comfort is
  refused uncharged). Spent night — chai shared
  and talk heard — yields F unless stars wait; earlier-checked
  residents yield F to a closer cabin, and closer arm's-length
  residents (puncture included), shops, mission givers and sports
  starts win F/prompt/label from birth; Muse following yields to
  the closer cabin; a settling beside a met Muse bonds through her
  own path; rewards paused marks nothing and ends the visit; panel
  past dawn lands nothing and closes; cabin,
  desk, sign and bench are fixtures that stay by day, always solid
  — only Ravi uncle, the student and the lantern keep night hours;
  future days clamp; load-slot closes the panel. Buzz deed "Ravi
  Uncle Knows Their Feet"; phone today tab and help carry it.

- **The Parrot Astrologer** (run 132): Velu anna's mat in the shade
  by the plaza, nine till seven, gone in an outbreak — mat with a
  card fan, open-door cage on a stool, sign, customer stool and
  brass groundnut bowl, clear-searched footprint at least 9 m from
  every stall/resident spot and Muse's corner. Raja the parrot
  picks one of twenty-seven cards (₹50, comfort; the card rotates
  by day and its reading points at a real corner of the world —
  peacock, register, flask, bent wheel and the rest), groundnuts
  for Raja (₹10, comfort), or sit for the mat talk (ten rotate by
  day; comfort) — once each a day; broke is refused uncharged and
  unmarked with the panel staying. Spent day yields F; registered
  in interplay CLAIMS and spot STALLS from birth so siblings yield
  to a closer mat and the stalls-apart audit sees it; closer
  residents, shops, mission givers and sports starts win
  F/prompt/label; Muse following yields to the closer mat; a card
  picked beside a met Muse bonds through her own path; rewards
  paused marks nothing and ends the visit; panel past seven lands
  nothing and closes; the whole pitch rolls up at seven, solids
  included; future days clamp; load-slot closes the panel. Buzz
  deed "Raja Picked Their Card"; phone today tab and help carry it.
  Run-133 hunt: the stall family's "already found it" greeting mark
  is height-gated in all nine stalls (a roof pass above the mat no
  longer eats the first-sighting line), and a spent day's diary
  line outranks the busy line in all eight stalls that have one —
  a finished consultation never reads as "finish first".

- **The Flower Akka** (run 134): Selvi akka's basket by the entrance,
  six till noon, gone in an outbreak — banana-leaf mat, marigolds
  heaped in the basket, roses sorted to one side, jasmine strands
  hanging from a bamboo frame, sign, fallen petals on the pavement,
  clear-searched footprint at least 9 m from every stall/resident
  spot and Muse's corner. Wear a jasmine strand (₹30, comfort),
  sit and help string marigolds (comfort), or hear the basket talk
  (ten rotate by day; comfort) — once each a day; broke is refused
  uncharged and unmarked with the panel staying. Spent day yields F;
  registered in interplay CLAIMS and spot STALLS from birth so
  siblings yield to a closer basket and the stalls-apart audit sees
  it; closer residents, shops, mission givers and sports starts win
  F/prompt/label; Muse following yields to the closer basket; a
  strand worn beside a met Muse bonds through her own path;
  rewards paused marks nothing and ends the visit; panel past noon
  lands nothing and closes; the whole basket packs up at noon,
  solids included; height-gated first-sighting greeting; spent
  diary outranks busy; future days clamp; load-slot closes the
  panel. Buzz deed "Jasmine in Their Hair"; phone today tab and
  help carry it. Run-135 hunt: first-sighting greetings queue on one
  lane (interplay greetingLane, 1.7 s) across the ten stalls plus
  rangoli/parakeets instead of stomping the single toast and being
  marked seen unread; diary open-now lines name only what is left
  today (flower/parrot/watchman); the hanging jasmine frame is
  solid; interior props (sign pole, student, frame, Selvi) are
  placement-sampled, EC spot unchanged (-193,302); stall solids
  wait till the player steps out of the spot instead of spawning
  around them; parakeet dawn greeting height-gated + found-it safe.

- The Pani Puri Cart (run 136): Bhaskar bhaiya's evening cart by the
  plaza, four till half nine, gone in an outbreak — painted cart,
  steel pani pots, puri heap, umbrella, sign, stools, queue,
  clear-searched >=9 m from every stall/resident spot and Muse's
  corner. F: Digit1 a plate of puris (₹40, real hunger+comfort,
  refused uncharged/unmarked on a full stomach), Digit2 help crush
  the puris, Digit3 cart talk (ten rotate by day) — once each a day,
  broke refused uncharged+unmarked panel stays, spent yields F,
  CLAIMS+STALLS from birth, Muse bond via hearPuri, buzz deed
  "Extra Teekha, No Flinching", phone today+help, height-gated
  greeting on the lane, spent diary outranks busy, diary names only
  what is left, midnight/outbreak/rewards gates, labelled digits
  only, cart+solids roll home at half nine (solids wait till the
  player steps out), future clamp, load-slot panel close.

- Garden pass 1 (run 137, Samwise principle): the greeting lane now
  covers every first-sighting greeting in the world — bench (daily +
  follow-word), garden, lost, peacock, shaping (daily + alive-word),
  shelf, stars and fireflies joined the stalls/rangoli/parakeets, so
  no greeting stomps the single toast or marks itself seen unread;
  garden/lost/shelf claim the lane only when they have a line to say.
  tools/lint.mjs rule `greeting-lane` fails any new seen-mark +
  greeting that does not claim greetingLane last in its condition.

- Garden pass 2 (run 138, Samwise principle): spent in effect — a
  stall whose remaining acts are all state-gated (full stomach/tank/
  head, fresh legs, mastered notes) yields F like a spent one instead
  of claiming it with a panel that can only refuse (puncture, run 129,
  was the only one that did). Puri, maggi, barber, cobbler, watchman
  and xerox now name their gate (fullStomach, freshLegs, mastered, …),
  refuse with it in act, count it in spentAll, and drop the gated act
  from prompt/diary lists; spent lines no longer claim undone acts.
  tools/lint.mjs rule `spent-in-effect` fails a state-gated refusal in
  a spentAll module whose gate spentAll does not also consult.

- The Morning Paper (run 139): Devaraj anna's newspaper bundle by the
  entrance, five till nine, gone in an outbreak — sorting mat, three
  paper stacks, insert pile, his cycle with the last of the bundle on
  the rack, sign, stool, flask, clear-searched >=9 m from every
  stall/resident spot and Muse's corner. F: Digit1 today's paper
  (₹10, comfort+energy), Digit2 help fold the inserts, Digit3 dawn
  talk (ten rotate by day) — once each a day, broke refused
  uncharged+unmarked panel stays, spent yields F, CLAIMS+STALLS from
  birth, Muse bond via hearPaper, buzz deed "Back Page First", phone
  today+help, height-gated greeting on the lane, spent diary
  outranks busy, diary names only what is left,
  midnight/outbreak/rewards gates, labelled digits only, bundle+
  solids cycle home at nine (solids wait till the player steps out),
  future clamp, load-slot panel close.

- The Chess Corner (run 141): Murthy uncle's board on a stone table by
  the plaza, three till seven, gone in an outbreak — chequered board
  mid-game, stools, kibitzers' bench, sign, notebook (one line a
  game: the weather of the person), tea flask, clear-searched >=9 m
  from every stall/resident spot and Muse's corner. F: Digit1 play
  today's position (₹20 tea fund, comfort+energy), Digit2 kibitz and
  set the pieces, Digit3 corner talk (ten rotate by day) — once each
  a day, broke refused uncharged+unmarked panel stays, spent yields
  F, CLAIMS+STALLS from birth, Muse bond via hearChess, buzz deed
  "The Knight Sacrifice", phone today+help, height-gated greeting on
  the lane, spent diary outranks busy, diary/prompt name only what
  is left, midnight/outbreak/rewards gates, labelled digits only,
  board+solids fold away at seven (solids wait till the player steps
  out), future clamp, load-slot panel close.

- The Tender Coconut Cart (run 143): Kumar anna's pyramid in the
  midday shade, ten till six, gone in an outbreak — painted cart,
  green pyramid that has never once fallen, umbrella, sign, husk
  pile, stool in the shade, clear-searched >=9 m from every
  stall/resident spot and Muse's corner. F: Digit1 drink a tender
  coconut (₹40, real hunger+energy+comfort, refused uncharged/
  unmarked on a full stomach — spent-in-effect yields F), Digit2
  help split and stack the husks, Digit3 cart talk (ten rotate by
  day) — once each a day, broke refused uncharged+unmarked panel
  stays, spent yields F, CLAIMS+STALLS from birth, Muse bond via
  hearCoconut, buzz deed "Sweet, The Tree Was Happy", phone
  today+help, height-gated greeting on the lane, spent diary
  outranks busy, diary/prompt name only what is left,
  midnight/outbreak/rewards gates, labelled digits only, cart+
  solids roll home at six (solids wait till the player steps out),
  future clamp, load-slot panel close.

- Pattu, the Hostel-Wall Cat (run 146): silk coat, low wall by the
  hostel, four till nine, gone in an outbreak — cap stones, washed
  saucer, string-and-bottle-cap treasury, bench for the audience,
  chalked sign, clear-searched >=9 m from every stall/resident
  spot and Muse's corner. F: Digit1 saucer of milk (₹20,
  comfort), Digit2 trail the string (energy+comfort), Digit3 sit
  on the wall (ten evenings rotate by day) — once each a day,
  broke refused uncharged+unmarked panel stays, spent yields F,
  CLAIMS+STALLS from birth, Muse bond via hearCat, buzz deed
  "Chosen By The Cat", phone today+help, height-gated greeting on
  the lane, spent diary outranks busy, diary/prompt name only
  what is left, midnight/outbreak/rewards gates, labelled digits
  only, future clamp, load-slot panel close. Run-147 interplay
  hunt: wall/bench/sign are fixtures — visible+solid outside
  court hours, only Pattu and her audience retire at nine;
  full comfort refuses the milk uncharged+unmarked and full
  comfort+energy refuses the string (spent-in-effect, F yields
  when only gated acts remain; the sit always lands). Animals are
  residents: she does not come to people; people are permitted.

- Rani and the Balloon Bunch (run 148): colour by the string by
  the plaza, three till eight, gone in an outbreak — stand and
  sign are fixtures, Rani and the bobbing bunch keep hours,
  clear-searched >=9 m from every stall/resident spot and
  Muse's corner. F: Digit1 buy a balloon (₹30, comfort; full
  comfort refused uncharged+unmarked, spent-in-effect yields
  F), Digit2 help tie the bunch (energy+comfort), Digit3 gate
  talk (ten rotate by day) — once each a day, broke refused
  uncharged+unmarked panel stays, spent yields F, CLAIMS+STALLS
  from birth, Muse bond via hearBalloon, buzz deed "Carries
  Colour Properly", phone today+help, height-gated greeting on
  the lane, spent diary outranks busy, diary/prompt name only
  what is left, midnight/outbreak/rewards gates, labelled
  digits only, future clamp, load-slot panel close. Knot tied
  twice: one for the balloon, one for the person.

- Shankar and the Pigeons (run 150): the flock's old man by the
  plaza, six till ten, gone in an outbreak — bench, sign and
  water bowl are fixtures, Shankar and the pecking flock keep
  hours, clear-searched >=9 m from every stall/resident spot and
  Muse's corner. F: Digit1 scatter grain (₹20, comfort; full
  comfort refused uncharged+unmarked, spent-in-effect yields
  F), Digit2 wash and refill the water bowl (energy+comfort),
  Digit3 dawn talk (ten rotate by day) — once each a day, broke
  refused uncharged+unmarked panel stays, spent yields F,
  CLAIMS+STALLS from birth, Muse bond via hearPigeons, buzz
  deed "Known To The Flock", phone today+help, height-gated
  greeting on the lane, spent diary outranks busy, diary/prompt
  name only what is left, midnight/outbreak/rewards gates,
  labelled digits only, future clamp, load-slot panel close.
  An arc, never a pile: everybody eats, nobody fights. Run-150
  Run-152 interplay hunt: the water bowl was walk-through (no
  solid), Shankar himself pecked with the flock (he was in the
  pecking figures list), placement feet were copied from the
  balloon template and matched no prop, the spent-in-effect
  diary claimed grain/bowl done when only stats were full, and
  the greeting claimed scattering after today's grain — all
  fixed with permanent probes; six-sharp greeting and dawn
  neighbours (paper/flower/watchman/parakeets) both ways hunted
  clean. The spent-diary wording class still stands in ~17
  other stalls — garden candidate.
  also fixed two run-149 balloon probes that asserted wrong
  behaviour (fixtures wait, Rani's clear solid lands; the prompt
  name contains "Balloon") — behaviour was correct, probes were
  not, and the suite is green again at 770.

- Irfan's Kulfi Cart (run 153): the evening bell by the plaza,
  four till ten, gone in an outbreak — cart, sign and stool are
  fixtures, Irfan keeps hours and churns in slow circles,
  clear-searched >=9 m from every stall/resident spot and Muse's
  corner. F: Digit1 eat a kulfi (₹50, hunger+comfort; full
  stomach+comfort refused uncharged+unmarked, spent-in-effect
  yields F), Digit2 help churn the clay pots (energy+comfort),
  Digit3 evening talk (ten rotate by day) — once each a day,
  broke refused uncharged+unmarked panel stays, spent yields F,
  CLAIMS+STALLS from birth, Muse bond via hearKulfi, buzz deed
  "Forgiven At Four", phone today+help, height-gated greeting on
  the lane, spent diary outranks busy and names only acts done,
  diary/prompt name only what is left, midnight/outbreak/rewards
  gates, labelled digits only, future clamp, load-slot panel
  close. He does not sell kulfi; he sells four o'clock.
  Run 154 interplay hunt: greeting no longer pitches malai to a
  full stomach, panel buttons label full-stat refusals, sign-board
  ends are solid fixtures (feet sampled too), no-cart diary is
  honest; evening neighbours (tale/cat/balloon/adda) and four
  sharp hunted clean. Balloon's identical sign board is a garden
  candidate.

- Farida's Mehndi Corner (run 155): fest-season hands in the
  plaza shade, eleven till seven, gone in an outbreak — low
  table, sign (board ends solid from birth) and cushion stack
  are fixtures, Farida and her sitter keep hours, clear-searched
  >=9 m from every stall/resident spot and Muse's corner. F:
  Digit1 mehndi on one palm (₹60, comfort; full comfort refused
  uncharged+unmarked, spent-in-effect yields F), Digit2 help
  roll the fresh cones (energy+comfort), Digit3 fest talk (ten
  rotate by day) — once each a day, broke refused
  uncharged+unmarked panel stays, spent yields F, CLAIMS+STALLS
  from birth, Muse bond via hearMehndi, buzz deed "Steady
  Hands", phone today+help, height-gated greeting on the lane
  (honest at full comfort / after today's palm), spent diary
  outranks busy and names only acts done, diary/prompt name
  only what is left, midnight/outbreak/rewards gates, labelled
  digits only, future clamp, load-slot panel close. She does
  not draw patterns; she draws proof somebody sat still.
  Run 156 interplay hunt: clean — coconut/balloon/parrot
  neighbours both ways, eleven/seven sharp with honest diary
  wording, greeting silent before eleven and deferred unmarked
  on a busy lane, full-comfort diary/greeting never pitch the
  palm, spent-in-effect diary names only acts done, no-corner
  diary honest, solids spawn-wait in the footprint, walk-away
  and behind-panel cash/stat moves land nothing uncharged.

## Hosting

Not chosen yet. The game is a static build in `dist/`, so any static host works.

- Garden pass 3 (run 145, Samwise principle): panel digit keys and the
  refusal cooldown each live in one place now (interplay panelDigits /
  refuser). 31 modules had copied the digit handler; ghost, lake,
  street and wall had lost the repeat/modifier/typing guards, so a held
  Digit1 cascaded their panel stages, and dating lacked the modifier/
  typing guards — all fixed by the shared handler, behaviour otherwise
  unchanged. 23 identical refuseSay copies (with per-module tick and
  timeline reset) became one refuser. tools/lint.mjs rules
  `panel-digit-copy` and `refuse-copy` fail any new copy.

- Garden pass 4 (run 151, Samwise principle): the load-slot timeline
  swap lives in one place (interplay timelineSwap). 30 modules had
  copied syncTimeline, each with its own seen-record variable and
  return convention (radio returned nothing); the shared watcher fires
  the module's resets once per record swap and re-reads the record
  after, so a reset that creates it does not re-fire. Check
  screenshots likewise: 32 sections raced the compositor screenshot
  against a timeout and swallowed the result, so captures that hung
  under SwiftShader left no file and looks shipped uninspected. One
  snap() helper deletes any stale file, tries a canvas snapshot
  (step mode now preserves the drawing buffer, like shot mode), falls
  back to the compositor, verifies a fresh PNG landed, and logs
  `shot MISSING … look NOT inspected` with the reason when it did
  not. Capture still stalls in this environment (canvas readback
  times out at 45 s) — but it can no longer fail silently. Rules
  `timeline-copy` and `screenshot-swallow` fail any new copy.

- Anthony's Typewriter Poems (run 158): eight lines for whoever
  sits, by the plaza, four till nine, gone in an outbreak —
  folding desk, sign (board ends solid from birth) and paper
  crate are fixtures, Anthony and his listener keep hours,
  clear-searched >=9 m from every stall/resident spot and
  Muse's corner. F: Digit1 a poem of your own (₹40, comfort;
  full comfort refused uncharged+unmarked, spent-in-effect
  yields F), Digit2 help sort the ribbons and paper
  (energy+comfort), Digit3 evening talk (ten rotate by day) —
  once each a day, broke refused uncharged+unmarked panel
  stays, spent yields F, CLAIMS+STALLS from birth, Muse bond
  via hearPoet gated on the poem, buzz deed "Eight Lines",
  phone today+help, height-gated greeting on the lane (honest
  at full comfort / after today's poem), spent diary outranks
  busy and names only acts done, diary/prompt name only what
  is left, midnight/outbreak/rewards gates, labelled digits
  only, future clamp, load-slot panel close. He does not sell
  poems; he sells proof somebody stopped and sat.
- Run 159 interplay hunt on the typewriter desk: clean. Cat,
  mehndi and tale neighbours yield/win F both ways, four and
  nine are sharp (diary says this/tomorrow afternoon honestly),
  an active adda closes the panel uncharged, the greeting is
  silent before four and defers unmarked on a busy lane, full
  comfort is never pitched a poem in greeting or diary,
  spent-in-effect names only the talk heard, solids spawn-wait
  in the desk footprint and fixtures stay after nine,
  walk-away lands nothing, caps hold, and cash/stats moving
  behind the open panel refuse uncharged while talk lands.
  Six permanent probes; no code changed.
- Manjula's Dosa Tawa (run 160): the last warm thing before
  sleep, by the plaza, seven till eleven, gone in an outbreak —
  cart, sign (board ends solid from birth) and plate stack are
  fixtures, Manjula and her late customer keep hours,
  clear-searched >=9 m from every stall/resident spot and
  Muse's corner. F: Digit1 a dosa off the tawa (₹60,
  hunger+comfort; full stomach refused uncharged+unmarked,
  spent-in-effect yields F), Digit2 help wipe the tawa and
  stack plates (energy+comfort), Digit3 night talk (ten rotate
  by day) — once each a night, broke refused
  uncharged+unmarked panel stays, spent yields F,
  CLAIMS+STALLS from birth, Muse bond via hearDosa gated on
  the dosa, buzz deed "Golden And Crisp", phone today+help,
  height-gated greeting on the lane (honest at full stomach /
  after tonight's dosa), spent diary outranks busy and names
  only acts done, diary/prompt name only what is left,
  midnight/outbreak/rewards gates, labelled digits only,
  future clamp, load-slot panel close. She does not sell
  dosas; she sells the last warm thing before sleep.
- Dosa interplay hunt (run 161): clean, no bugs, none invented.
  Poet/kulfi/watchman/tale neighbours closer-win/farther-yield
  both ways, seven and eleven sharp with honest this/tomorrow
  evening diary (small hours say this evening), adda closes the
  panel uncharged, greeting silent before seven, busy lane
  defers unmarked and lands once, full stomach unpitched,
  diary partials and spent-in-effect name only acts done,
  no-corner honest, solids spawn-wait in the cart footprint
  (2 figures land, 7 on step-out, 5 fixtures after eleven),
  walk-away lands nothing, hunger/comfort/energy caps hold,
  cash/stats moving behind the panel refuse uncharged while
  talk lands. Six permanent probes; no code changed.
- Girish's Sugarcane Press (run 162, god mandate): by eight
  the plaza is already warm and the first lectures are losing
  people. Girish sets his press where the shade will be at
  noon, cane leaning like green spears, eight till four:
  Digit1 a glass of cane juice \u20b940 (energy+hunger+comfort;
  full energy refused uncharged+unmarked, spent-in-effect
  yields F from birth), Digit2 help feed the press and stack
  the stalks (energy+comfort), Digit3 press talk (ten rotate
  by day) \u2014 once each a day; broke refused uncharged+unmarked
  panel stays; spent yields F; CLAIMS stall + spot STALLS
  from birth (closer coconut cart wins F, press outbids
  farther); Muse bond via hearCane gated on the juice; buzz
  deed "Sweet By The Glass"; phone today+help; height-gated
  greeting on the lane (honest at full energy / after today's
  glass); spent diary outranks busy and names only acts done;
  diary/prompt name only what's left; panel past four/across
  midnight/outbreak/rewards-paused lands nothing; labelled
  digits only, held digit safe; press+sign+bundle fixtures
  stay after four, figures retire; future clamp; load-slot
  panel close. He does not sell juice; he sells the part of
  the day where it tastes possible again.
- Devappa's Bhutta (run 165, god mandate): at four the light
  goes amber and Devappa lights his coals where the evening
  walkers pass, four till nine: Digit1 a roasted cob ₹30
  (hunger+comfort+energy; full hunger refused
  uncharged+unmarked, spent-in-effect yields F from birth),
  Digit2 help fan the coals and husk the cobs
  (energy+comfort), Digit3 coal talk (ten rotate by day) —
  once each a day, the second never tastes like the first;
  broke refused uncharged+unmarked panel stays; spent yields
  F; CLAIMS stall + spot STALLS from birth (closer pani puri
  cart wins F, brazier outbids farther); Muse bond via
  hearBhutta gated on the cob; buzz deed "Smoke And Lemon";
  phone today+help; height-gated greeting on the lane
  (honest at full hunger / after today's cob); spent diary
  outranks busy and names only acts done; diary/prompt name
  only what's left; panel past nine/across
  midnight/outbreak/rewards-paused lands nothing; labelled
  digits only, held digit safe; brazier+sign+crate fixtures
  stay after nine, figures retire; future clamp; load-slot
  panel close. Run 166 hunted its seams clean: dusk neighbours
  (puri/kulfi/poet/dosa/cat/balloon) closer/farther both ways,
  four and nine sharp with honest this/tomorrow-evening diary
  (small hours say this evening), adda closes the panel
  uncharged, greeting silent before four, busy lane defers
  unmarked and lands once, full hunger unpitched, diary
  partials and spent-in-effect name only acts done, no-corner
  honest, solids spawn-wait in the brazier footprint (2 figures
  land, 7 on step-out, 5 fixtures after nine), walk-away lands
  nothing, hunger/comfort/energy caps hold, cash/stats moving
  behind the panel refuse uncharged while talk lands. Six
  permanent probes. He does not sell corn; he sells the walk home
  tasting of something.
- Yusuf's Fruit Cart (run 167, god mandate): at nine he wheels
  the cart into the shade and stacks the day in pyramids —
  bananas first, then oranges, guavas when the season is kind,
  nine till six: Digit1 a bunch of bananas ₹50
  (hunger+comfort+energy; full hunger refused
  uncharged+unmarked, spent-in-effect yields F from birth),
  Digit2 help stack and polish the fruit (energy+comfort),
  Digit3 cart talk (ten rotate by day) — once each a day,
  fruit is for sharing; broke refused uncharged+unmarked panel
  stays; spent yields F; CLAIMS stall + spot STALLS from birth
  (closer sugarcane press wins F, cart outbids farther); Muse
  bond via hearFruit gated on the bunch; buzz deed "Shared
  Fruit"; phone today+help; height-gated greeting on the lane
  (honest at full hunger / after today's bunch); spent diary
  outranks busy and names only acts done; diary/prompt name
  only what's left; panel past six/across
  midnight/outbreak/rewards-paused lands nothing; labelled
  digits only, held digit safe; cart+sign+crate fixtures stay
  after six, figures retire; future clamp; load-slot panel
  close. He does not sell fruit; he sells the day starting
  properly.
- Fruit interplay hunt (run 168): clean, no code changed.
  Daytime neighbours both ways (cane/coconut/mehndi/pigeons/
  flower/chess), nine and six sharp with honest this/tomorrow-
  morning diary (small hours say this morning), adda closes the
  panel uncharged, greeting silent before nine, busy lane defers
  unmarked and lands once, full hunger unpitched, diary partials
  and spent-in-effect name only acts done, no-corner honest,
  solids spawn-wait in the cart footprint (2 figures land, 7 on
  step-out, 5 fixtures after six), walk-away lands nothing,
  hunger/comfort/energy caps hold, cash/stats moving behind the
  panel refuse uncharged while talk lands. Six permanent probes.
- Garden pass 5 (run 157, Samwise principle): Muse's notebook only
  claims the act that happened. 19 stalls called hearX on every act,
  so a talk-only visit wrote "carried a balloon" / "printed the
  notes" into her memory and spent the bond reward; each call is
  now gated on the signature act its text names (buy, cut, sit,
  game, repair, drink, strand, eat, listen, palm, paper, fortune,
  feed, plate, shirt, settle, notes), so other acts neither claim
  it nor consume the cooldown. Low sign boards are solid at the
  ends: balloon, cat and pigeons kept the 1.5 m board kulfi
  (run 154) and mehndi (run 155) had already fixed, walk-through
  at head height; board-end fixture solids now land with the sign
  and are sampled in clearSpot feet. The balloon spent diary names
  only acts done (done list, like pigeons/kulfi/mehndi) instead of
  claiming a carried balloon and tied bunch at full stats. Rules
  `bond-memory-act`, `sign-board-ends` and `spent-diary-done-list`
  fail any new copy.
- Garden pass 6 (run 163, Samwise principle): the diary ordering
  is written once. 22 stalls copied the zombie/closed/spent/busy/
  open ternary chain; kulfi (run 154) gained a no-corner branch and
  the next four stalls copied it, but 16 older stalls (and tale)
  still claimed a place clearSpot never found. diaryNow in
  interplay.js owns the order — no-corner, outbreak, closed, spent
  (outranks busy), busy, open — and each stall supplies six lines;
  tale also gained the busy line it never had. The panel moved-on
  check is movedOn in interplay.js: 33 copies each kept their own
  radius and shut condition, now passed as { r, dy, shut }. Apart
  lists are stallsSoFar plus Muse's corner: 15 hand-kept lists
  repeated stallsSoFar entry by entry, and their ghost/adda/
  street/lake entries were always undefined (those modules export
  stands, not at). Rules `diary-chain-copy`, `moved-on-copy` and
  `apart-list-copy` fail any new copy; `spent-diary-done-list` now
  also reads the diaryNow lines shape. Bench and peacock diaries
  keep their own ordering (no outbreak/busy semantics there).
- Cane interplay hunt (run 164): clean, no code changed. Morning
  neighbours both ways (pigeons/paper/flower/coconut/mehndi),
  eight and four sharp with honest this/tomorrow-morning diary
  (small hours say this morning), adda closes the panel
  uncharged, greeting silent before eight, busy lane defers
  unmarked and lands once, full energy unpitched, diary partials
  and spent-in-effect name only acts done, no-corner honest,
  solids spawn-wait in the press footprint (2 figures land, 7 on
  step-out, 5 fixtures after four), walk-away lands nothing,
  energy/hunger/comfort caps hold, cash/stats moving behind the
  panel refuse uncharged while talk lands. Six permanent probes.

- Garden pass 7 (run 169, Samwise principle): registries derive
  from registration. The phone today tab was a hand-kept chain of
  45 diary entries — a resident forgotten there silently never
  appeared; it now maps api.modules in registration order (the
  calendar still leads; Muse's notebook now sits before the story
  diary, the one order change). stallsSoFar kept a 43-name STALLS
  list; it now derives from api entries that say where they stand
  (at/stands), so a new resident is spaced from by existing, and
  the apart-list rule's fix text no longer points at the list.
  The stall solids lifecycle was copied in 24 modules and had
  drifted: barber's trunk and tailor's table landed with no
  clear-of-player check. stallSolids in interplay.js owns it —
  fixtures (sp[4]) land once the footprint is clear and stay,
  figures wait, land awake, retire shut; barber/tailor fixtures
  gaining the spawn-wait is the named behaviour change. Rules
  `phone-diary-chain`, `stalls-list-copy` and
  `solids-lifecycle-copy` fail any new copy (24 rules).

## Sources

| Source | Used for | Shipped? |
| --- | --- | --- |
| OpenStreetMap via Overpass (`data/ec/raw/osm.json`) | Footprints, roads, land cover, names | Yes, derived (ODbL, credited in game) |
| AWS Terrain Tiles (SRTM / Copernicus) | Terrain | Yes, derived |
| Esri World Imagery (`data/<campus>/raw/imagery/`, git-ignored) | Tracing missing buildings, roof colours, tree positions and sizes | No: only derived numbers |
| Google Maps listings | Building and road names (Pixel Park, MRD Block, Parking Lot, Mini Canteen, Pixel Park Rd) | No |
| Google Earth 3D (`tools/earth-refs.mjs`, git-ignored captures) | Massing, terraces, courtyard theatre, plaza, pool, parking and roof layout of every campus building | No |
| Google Maps satellite (`tools/gsat.mjs`) | Newer (2026) layout check: Pixel Park Rd, bus bay, parking lot, food point | No |
| Google Maps user photos and Street View | Facade reference for the main block (Street View has no coverage inside the campus) | No |
| Architecture press | No useful coverage found yet for PES EC buildings | — |

Never import photos, map tiles or third-party models into the game. They are used as reference only.
 The OSM fetch asks for every class the accuracy sweeps read (run 256): the old query never requested power, traffic_calming, public_transport or highway/man_made/historic nodes, so a routine re-fetch would have silently stripped those classes from raw/osm.json — the sweep source behind the power lines and traffic calming — and relations are output without recursion, since route relations span the whole city (117,938 elements recursed vs 9,835 not). The fetch also refuses to overwrite raw data when a class drops by over half: the standing EC raw covers a wider area than the bake BBOX (power 209 vs 23 in-bbox, railway 44 vs 19), so refreshing it is a deliberate widen-or-keep decision, never a silent shrink.
Bake and shipped pack must converge (run 284): a fresh bake of both campuses in a scratch copy (4m54 each) vs the shipped packs found EC decks/areas/places identical as sets but real drift elsewhere — the two shoulder=no NICE deck stubs still 7.6 m in the shipped pack (run 269's surgical match missed them; lanes only is 7.0 m), the south academic road as one merged row that had lost its private stub's access/maxspeed/sidewalk tags and painted the pre-run-187 centreline, three untagged parking aisles over-widened to 7.6 m, and the run-243 west steps foot correction living only in the shipped pack so a rebake reverted it. Authored point corrections now live in campus.json `roadPtFixes` and bake applies them; shipped rows converge to bake rows where bake is OSM-faithful. Remaining measured drift (EC nav 1051 vs 690 nodes, prims 3235 vs 3373, trees 17440 vs 17482, traffic 76 vs 75 lanes with ban flags missing on shipped NICE link/deck lanes; RR traffic 31 vs 42 lanes, buildings 4217 vs 4219) is recorded in the run-284 sheet and closes slice by slice — never ship a wholesale rebake over it unmeasured.
Nav chains join at junctions, not only shared vertices (run 287): the EC nav drift above (shipped 1051 vs fresh 690) was makeNav dropping whole road chains — chains joined only at a shared OSM vertex in the same 2.5 m dedupe cell, so the Hosur Road tertiary chain crossing the authored campus road at (-64, 50) with nodes 1.3 m apart in adjacent cells stayed separate and the largest-component filter dropped 367 nodes (Hosur service road + campus service chains); the shipped pack, baked from older geometry, still walked them, so a rebake would have silently stranded campus walking routes. makeNav now links every node pair within 5 m, a link whose midpoint stands inside a building/water flagged bad so it survives only for connectivity. Fresh EC nav is 1,284 nodes (bake now ahead of shipped; adopting it surgically would thin the campus walker distribution, so it waits for the measured rebake), RR 1,096 vs shipped 961. The accuracy probe rebuilds fresh nav from shipped inputs both campuses so a chain can never drop silently again.
Station slabs are not carriageways (run 285): the authored Beratena/Electronic City concourse and platform decks carried kind `road`, so makeTraffic laid 20 ambient lanes through both metro stations (12 at concourse y=8, 8 at platform y=14.2) and cars drove the platforms. They bake as kind `station` from campus.json `decksAdd`; only real road decks carry deck traffic lanes, and metro.js finds the station axis by the station kind. Deck kind is a consumer contract — traffic, lamps, destination signs and ramp landing all key on `road` — so a new deck kind must be checked against every kind consumer before it ships.

Shipped traffic lanes are the bake's lanes (run 290): run 284's RR traffic drift (31 shipped vs 42 fresh) was not a roads disagreement — makeTraffic rebuilt from the shipped RR roads/decks alone also gives 42. The pack lanes predated the run-190 ORR/NICE widening, so kerb lanes were missing on motorway/trunk/deck carriageways, whole chains were clipped short, and RR ran 259 ambient cars where its own roads carry 339; EC likewise still carried a pre-run-260 lane up a private service road and stale deck/motorway cruises (56 lanes, 453 cars; bake says 55, 451). Both packs now carry lanes rebaked surgically from their shipped roads/decks (only the `traffic` key changed; RR pack +5 KB gzip), and mcV scales with its lane like v so a kerb lane's motorcycle cruise never sits above its own speed. Any surgical road/deck edit must rebake lanes in the same pass — the accuracy probe rebuilds makeTraffic from shipped inputs on both maps and matches lane for lane, so stale lanes fail by name instead of drifting.

Shipped trees and features are the bake's trees and features (run 292): the last of run 284's drift. Shipped EC trees predated the run-245 multipolygon blocks (7 trees through their roofs) and the run-267 waterways (89 trees standing in open channels, RR 3), EC benches and lamps predated road widening (a bench 2.0 m inside a carriageway, 2 lamps on road), the run-187 boundary hedge shipped without its 138 cap boxes and with wall tops 0.3 m low, and RR's Pase hall (run 282) shipped without its roof box. Both packs now carry trees + prims/walls/lamps/trunks from a fresh bake of the standing raw data (only `trees`/`features` changed; EC 17,482 trees, RR 9,079). Tree positions are imagery-canopy derived and jitter whenever blocking inputs change, so the probe guards the defect class — no trees in buildings, water/court/parking areas or carriageways, benches and lamps off carriageways, hedge caps and wall heights, tree counts pinned — rather than exact positions. Any surgical building/area/road edit must rebake trees and features in the same pass, like lanes.

Shipped RR roads, places and vehicles are the bake's (run 293): run 292's remaining drift. The shipped pack predated run 282's authored Pase Sports Arena Hall in those keys — a service road ran straight through the hall (the only shipped RR road segment crossing any building; the bake clips it into two, 566 to 567 roads), the hall had no map place (60 to 61), parked vehicles sat on the pre-282 layout (277 to 273), and a 6.5 m service stub carried a surgically applied concrete surface its OSM way (1100604810) does not tag, which the run-250 concrete probe had encoded as the 12th concrete road. The pack now carries roads, places and vehicles from a fresh bake of the standing raw data (only those keys changed; traffic lanes were already identical, nav adoption still waits on the run-287 walker-distribution concern). Any authored-building edit must rebake roads, places and vehicles in the same pass, like lanes and trees/features; the probe pins the counts, the hall place, no road crossing a building and no parked vehicle inside one.
Shipped EC roads, places and vehicles had already converged with the bake (run 295 fresh bake of standing raw data: 525 roads, 81 places, 654 vehicles both sides; places key-order only, vehicles identical, two road endpoints 1 cm of rounding). The drift was spots: run 294's surgical interior adoption left shipped crowd spots at 1063 (915 sit) against the resized academic-block rooms, seats pointing at desks that no longer exist; the pack now carries the bake's 991 spots (843 sit, 60 wc) and roads. Any authored interior edit must rebake spots in the same pass. Remaining EC drift: nav 1051/1068 vs fresh 1273/1305 (adoption still waits on run 287), two far buildings' base 1 cm. A full EC bake takes ~5.5 min on this VM; budget it, do not start one late in a run.
Shipped nav is the fresh makeNav of the shipped inputs on both campuses (run 296, closing the run-287 deferral): EC 1,273 nodes/1,306 edges, RR 1,096/1,198, adopted surgically nav-key-only. The old shipped graphs had unreachable goals (14/4,000 random EC routes null, 14 RR); fresh is a single component. Adoption alone thinned the EC campus crowd — simulated walker time inside the campus polygon 71.4% shipped to 66.5% fresh under uniform random goals, 421 of 1,273 EC nodes lying outside along the Hosur service road and far chains — so walker goal/spawn choice weights outside-campus nodes at half, restoring 74.8% EC and lifting RR 51.3% to 63.8%. The accuracy probe pins shipped nav exactly equal to a fresh makeNav of shipped inputs both campuses: any roads/interior edit that skips the nav rebake fails there. Remaining bake drift: two far EC building bases 1 cm.

Authored constants sit on their OSM nodes (run 297): the run-205 power towers, run-214 pedestrian furniture and run-216 high-masts were hand-projected with a wrong metres-per-degree latitude, scaling every z by ~0.993 — x exact, z off 1.2–5.1 m growing with distance from the origin, the Service Road zebra 2.6 m off its centreline and the turnstiles 3.6 m off their footways, while each batch's probe pins encoded the wrong numbers. All 28 constants (plus both power-line exit towers, one 66 kV exit 41.6 m from its real neighbour tower) now carry the repo projection of their raw nodes, and the accuracy probe projects every id-bearing authored constant from `data/ec/raw/osm.json` and holds it within 0.6 m of its node — hand-projected batches cannot drift silently again. Tower 2836072453's real centre sits 1.41 m inside a campus service-road edge, legs straddling the verge. Run 298 swept every remaining id-bearing authored batch on both maps against the standing raw data: EC barriers/walls/calming/playgrounds/fence/amphitheatre/pitch centres and RR gates/barriers/features/boundary/OAT/pitch measured exact (worst 0.06 m), but the run-235 RR steps batch carried the same z-scale error (~0.9945, flights 0.35–1.7 m off their way ends, the east residential flight worst) and one run-212 compound gate (10991955531) stood 6.8 m along its service road from its node while the other 70 were exact. Both are re-projected onto their nodes/way ends, and the on-node guard now covers EC gates/tolls/calming and the RR gates/tolls/features/steps too — every id-bearing batch, both maps, no exceptions left to drift.

## Budgets

- About 10 ms per frame at the spawn view on a recent laptop at dpr 2. The current build measures about 2.5–3.5 ms at 1600×900 on an Apple GPU, with about 770 students and 630 parked vehicles.
- First load stays under 1.5 MB gzipped. Measured 2026-12-23 (EC): ~415 KB gzipped JS, ~503 KB gzipped world pack, ~450 KB gzipped models, ~5 KB CSS, plus the font (~1.38 MB total).
- Any single change should cost at most about 0.5 ms per frame.
