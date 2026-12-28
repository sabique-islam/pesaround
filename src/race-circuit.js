// Hosur Road circuit (run 174): college-mate racing around Electronic
// City on real roads only. Satellite (Esri z19) + OSM graph verdict,
// 2026-12-28: the Hosur Road median is a continuous concrete barrier
// between Beratena Agrahara and Electronic City — there are no informal
// median breaks to invent. The two real turnarounds inside the existing
// map are the Hewlett Packard Avenue junction connectors south of
// Electronic City station and the Beratena Agrahara station-end
// turnaround (OSM trunk_link + service loop) at the north end. The lap
// is therefore: start/finish at the HP Avenue junction, north-west up
// the Hosur Road trunk past PESU and Beratena station, around the
// station-end turnaround, south-east back down the opposite
// carriageway, and around the HP Avenue break to close the lap.
// Every point below is a baked road node (or interpolated on a baked
// centreline); tools/accuracy-test.mjs proves each checkpoint sits on
// a drivable carriageway and the loop length stays honest.

export const CIRCUIT = {
  id: 'hosur-loop',
  campus: 'ec', // the points below are Electronic City's; on Ring Road they run through houses
  name: 'Hosur Road Loop',
  laps: 3,
  // [x, z, label] in race order; the loop closes back to the first point.
  points: [
    [-25.08, 632.08, 'Start/finish · Hewlett Packard Avenue break'],
    [-31.77, 622.63, 'HP Avenue junction'],
    [-50.22, 601.13, 'Hosur Road NW-bound'],
    [-117.5, 517.16, 'Electronic City station'],
    [-288.46, 290.43, 'Hosur Road NW-bound'],
    [-410.95, 133.17, 'PESU Electronic City'],
    [-615.55, -131.87, 'Hosur Road NW-bound'],
    [-729.74, -279.8, 'Beratena Agrahara turnaround'],
    [-715.66, -290.71, 'Beratena turnaround crossing'],
    [-681.76, -247.12, 'Beratena Agrahara station · SE-bound'],
    [-432.19, 76.97, 'PESU Electronic City'],
    [-344.58, 188.23, 'Hosur Road SE-bound'],
    [-18.93, 608.29, 'Electronic City station'],
    [-10.98, 618.6, 'HP Avenue break'],
  ],
};

/** Cumulative lengths and total lap length in metres. */
export function circuitLengths(points = CIRCUIT.points) {
  const seg = points.map((p, i) => {
    const q = points[(i + 1) % points.length];
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  });
  return { seg, total: seg.reduce((a, b) => a + b, 0) };
}

/** Position + heading at distance s along the closed loop (for AI mates). */
export function circuitPointAt(s, points = CIRCUIT.points) {
  const { seg, total } = circuitLengths(points);
  let d = ((s % total) + total) % total;
  for (let i = 0; i < points.length; i++) {
    if (d <= seg[i] || i === points.length - 1) {
      const p = points[i], q = points[(i + 1) % points.length];
      const t = seg[i] ? d / seg[i] : 0;
      return {
        x: p[0] + (q[0] - p[0]) * t,
        z: p[1] + (q[1] - p[1]) * t,
        heading: Math.atan2(q[0] - p[0], q[1] - p[1]),
        leg: i,
      };
    }
    d -= seg[i];
  }
}
