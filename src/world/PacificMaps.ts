export type PacificMap='lagoon'|'spires'|'coral';
type Island={x:number,z:number,r:number,h:number,seed:number};
type MapDefinition={name:string,chart:string,description:string,islands:Island[]};

// Eight islands per region feed both the ocean shader and the terrain meshes.
export const pacificMaps:Record<PacificMap,MapDefinition>={
  lagoon:{
    name:'Island Fury',chart:'PACIFIC',description:'Volcanic peaks and sheltered bays',
    islands:[
      { x: -460, z: -280, r: 165, h: 118, seed: 11 },
      { x: 520, z: -340, r: 185, h: 145, seed: 23 },
      { x: -160, z: -760, r: 205, h: 168, seed: 37 },
      { x: 640, z: 220, r: 150, h: 102, seed: 53 },
      { x: -680, z: 260, r: 170, h: 124, seed: 71 },
      { x: 240, z: -880, r: 145, h: 110, seed: 89 },
      { x: -780, z: -720, r: 175, h: 134, seed: 107 },
      { x: 840, z: -740, r: 165, h: 128, seed: 131 },
    ]
  },
  spires:{
    name:'Twin Spires',chart:'SPIRES',description:'High cliffs along a narrow sea channel',
    islands:[
      {x:-327,z:-102,r:198,h:264,seed:233},
      {x:346,z:12,r:192,h:286,seed:241},
      {x:-478,z:-537,r:219,h:202,seed:251},
      {x:674,z:-385,r:183,h:158,seed:269},
      {x:-391,z:395,r:173,h:142,seed:271},
      {x:525,z:476,r:211,h:179,seed:283},
      {x:-202,z:-1018,r:231,h:195,seed:293},
      {x:351,z:-1081,r:235,h:234,seed:307}
    ]
  },
  coral:{
    name:'Coral Crown',chart:'CORAL',description:'Low palm islands around a broad reef',
    islands:[
      {x:-42,z:-932,r:207,h:42,seed:311},
      {x:674,z:-825,r:169,h:36,seed:317},
      {x:804,z:-217,r:229,h:56,seed:331},
      {x:546,z:341,r:190,h:37,seed:337},
      {x:37,z:585,r:161,h:32,seed:347},
      {x:-518,z:407,r:216,h:51,seed:349},
      {x:-779,z:-165,r:202,h:45,seed:353},
      {x:-581,z:-724,r:177,h:38,seed:359}
    ]
  }
};

export function readPacificMap(raw:unknown):PacificMap{
  return raw==='coral'||raw==='spires'?raw:'lagoon';
}
