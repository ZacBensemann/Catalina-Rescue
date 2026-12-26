import type {PacificMap} from '../world/PacificMaps';

// Northbound finals. Leave 900 m aft of the initial deck centre,
// plus 500 m beyond the final bow position for a missed trap.
const starts:Record<PacificMap,{x:number,z:number}>={
  lagoon:{x:280,z:1400}, // East of the tender, between the southern islands.
  spires:{x:0,z:2000},
  coral:{x:0,z:2300}, // Stay south of the palm reef.
  reach:{x:-320,z:700},
  fjord:{x:0,z:-875}, // Start beyond the tender in the north channel.
  rift:{x:900,z:390}, // Cross the valley where the two headlands recede.
};

/** Initial deck centre in metres, speed along -Z (m/s) and safe travel (m). */
export function carrierRoute(map:PacificMap='lagoon'){
  return {...starts[map],speed:7,distance:700};
}
