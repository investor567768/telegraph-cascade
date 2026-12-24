// SPDX-License-Identifier: Apache-2.0
// The National Electricity Market by state, shared by Footprint and Detonate. The ACT is supplied within the New South
// Wales region. Western Australia and the Northern Territory run separate grids that AEMO's market notices do not cover.
export const GRID_REGIONS = { NSW: "NSW1", ACT: "NSW1", VIC: "VIC1", QLD: "QLD1", SA: "SA1", TAS: "TAS1" };
export const GRID_NAMES = { NSW1: "New South Wales and the ACT", VIC1: "Victoria", QLD1: "Queensland", SA1: "South Australia", TAS1: "Tasmania" };
export const statesIn = (region) => Object.keys(GRID_REGIONS).filter((s) => GRID_REGIONS[s] === region);

// A map position for the region's marker: its capital city. The failure itself is region-wide, not at this point.
const CAPITALS = { NSW1: ["Sydney", -33.8688, 151.2093, "NSW"], VIC1: ["Melbourne", -37.8136, 144.9631, "VIC"], QLD1: ["Brisbane", -27.4698, 153.0251, "QLD"], SA1: ["Adelaide", -34.9285, 138.6007, "SA"], TAS1: ["Hobart", -42.8821, 147.3272, "TAS"] };
export function regionPlace(region) {
  const [city, lat, lon, state] = CAPITALS[region];
  return { city, country: "Australia", lat, lon, region: state, basis: "Marker at the state capital. The simulated loss covers the grid region, not this point." };
}

// Where to draw "your sites": inside the state, because the service does not ask for addresses.
const INSIDE = { NSW: [-32.2, 147.6], ACT: [-35.45, 149.0], VIC: [-36.9, 143.6], QLD: [-23.8, 148.2], SA: [-32.6, 138.9], TAS: [-41.9, 146.6] };
export const statePlace = (state) => ({ city: null, country: "Australia", lat: INSIDE[state][0], lon: INSIDE[state][1], region: state, basis: "Drawn inside the state you selected. Your sites' actual locations are not known." });

// A real, partial loss of supply, kept beside the simulation so that its scale can be compared.
export const OBSERVED_LOSS = {
  region: "SA1",
  statement: "For scale: on 12 November 2026 AEMO reported about 28 MW disconnected in South Australia, 4.68% of the region's demand at the time.",
  evidence: [
    { quote: "AEMO has been advised disconnection of 28MW bulk electrical load.", url: "https://nemweb.com.au/Reports/CURRENT/Market_Notice/NEMITWEB1_MKTNOTICE_20261112.R146290", publisher: "AEMO", publishedAt: "2026-11-12", noticeId: 146290 },
    { quote: null, url: "https://nemweb.com.au/Reports/CURRENT/Market_Notice/NEMITWEB1_MKTNOTICE_20261112.R146292", publisher: "AEMO", publishedAt: "2026-11-12", noticeId: 146292 },
  ],
};
