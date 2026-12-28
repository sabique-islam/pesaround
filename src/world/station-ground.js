// Station ground datum (run 178): terrain at a station's entrance feet is
// not the station-centre datum the box is built from. Measured against the
// baked terrain: Electronic City A feet sit -7.33 m (NW) and +4.29 m (SE)
// from baseY, Beratena Agrahara A feet -1.98/-2.58 m, its B foot -2.78 m.
// Flights, columns, lifts and totems built from baseY floated metres above
// the street or buried into it. Everything that reaches the ground spans
// from its own local ground instead; stair rises stay walkable (the player
// step is 0.45 m) however far the ground falls away.

// Stair flight from local ground up to a deck: enough steps that no single
// rise exceeds 0.28 m, never fewer than the flat-ground flight had.
export function groundFlight(groundY, topY, minSteps = 30) {
  const drop = topY - groundY;
  const steps = Math.max(minSteps, Math.ceil(drop / 0.28));
  return { steps, rise: drop / steps };
}

// Vertical span (column, lift shaft, totem pole, pier) from local ground
// to its top, sunk 0.3 m so a slope cannot open a gap under the footing.
export function spanToGround(groundY, topY) {
  const base = groundY - 0.3;
  return { height: topY - base, centre: (topY + base) / 2, base };
}
