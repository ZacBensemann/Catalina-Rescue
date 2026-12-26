import {highlands} from '../../server/highlands.mjs';
import {lowlands} from '../../server/pacific-islands.mjs';
export type PacificMap='lagoon'|'spires'|'coral'|'reach'|'fjord'|'rift';
type Island={x:number,z:number,r:number,h:number,seed:number};
type MapDefinition={name:string,chart:string,description:string,islands:Island[]};

// Eight islands per region feed both the ocean shader and the terrain meshes.
export const pacificMaps:Record<PacificMap,MapDefinition>={
  lagoon:{
    name:'Island Fury',chart:'PACIFIC',description:'Volcanic peaks and sheltered bays',
    islands:lowlands.lagoon
  },
  spires:{
    name:'Twin Spires',chart:'SPIRES',description:'High cliffs along a narrow sea channel',
    islands:lowlands.spires
  },
  reach:{
    name:'Storm Reach',chart:'REACH',description:'An 8 km chain of volcanic ridges and open straits',
    islands:lowlands.reach
  },
  coral:{
    name:'Coral Crown',chart:'CORAL',description:'Low palm islands around a broad reef',
    islands:lowlands.coral
  },
  fjord:{
    name:'Fjord Run',chart:'FJORD',description:'Follow the north channel between steep coves and alpine peaks',
    islands:highlands.fjord
  },
  rift:{
    name:'Rift Valley',chart:'RIFT',description:'Turn east through green slopes and branching gullies to the sea',
    islands:highlands.rift
  }
};

export function readPacificMap(raw:unknown):PacificMap{
  return raw==='fjord'||raw==='rift'||raw==='reach'||raw==='coral'||raw==='spires'?raw:'lagoon';
}
