// Metres east (+x) and south (+z) of the shared dogfight spawn. Each
// pair of inner headlands frames the approach to two wider mountain basins.
export const highlands={
  fjord:[
    {x:-2610,z:-470,r:1460,h:608,seed:421},
    {x:2640,z:290,r:1490,h:590,seed:431},
    {x:-3460,z:-4650,r:2620,h:1190,seed:443},
    {x:2950,z:-4150,r:2570,h:1060,seed:457},
    {x:-2860,z:4310,r:2490,h:1080,seed:467},
    {x:3440,z:4410,r:2590,h:1145,seed:479},
    {x:-6740,z:-3400,r:1920,h:1530,seed:487},
    {x:6740,z:3400,r:1970,h:1550,seed:499},
  ],
  rift:[
    {x:380,z:-2620,r:1480,h:595,seed:503},
    {x:-290,z:2690,r:1560,h:625,seed:521},
    {x:-4600,z:-3160,r:2690,h:1170,seed:541},
    {x:4560,z:-3510,r:2460,h:1210,seed:547},
    {x:-4540,z:3550,r:2530,h:1200,seed:563},
    {x:4660,z:2960,r:2640,h:1160,seed:571},
    {x:-3980,z:6630,r:1910,h:1560,seed:587},
    {x:3980,z:-6630,r:1880,h:1580,seed:599},
  ],
};

function smooth(a,b,x){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
}

// Shared continuous surface for terrain, chart and bot queries. Distances
// supplied here are offsets from the island centre, not world coordinates.
export function highlandHeight(map,island,lx,lz){
  const {x,z,r,h,seed}=island;
  const d2=lx*lx+lz*lz;
  if(d2>=1.06*1.06*r*r)return -8;
  const radial=Math.hypot(x+lx,z+lz);
  if(radial<=900)return -8;
  const fjord=map==='fjord';
  // u follows the main waterway. v increases inland on either bank.
  const u=(fjord?lz:lx)/r;
  const v=(fjord?lx*Math.sign(x):lz*Math.sign(z))/r;
  const phase=seed*.531;
  const bend=.085*Math.sin(5*u+phase)+.038*Math.sin(13*u-4*v+phase);
  const radius=Math.sqrt(d2)/r;
  const coast=radius+.062*Math.sin(7*v+3*u+phase)
    +.043*Math.cos(11*u-4*v-phase)+.022*Math.sin(24*u+19*v);
  // Broad shoulders with abrupt sea cliffs. Leave the shoreline and
  // the water corridor through the middle of each map in place.
  // Pull glacial toes back slightly to keep the Falls Reach pickup clear.
  const shelf=(1-(fjord ? smooth(.75,.972,coast) : smooth(.81,1,coast)))
    *(1-smooth(.93,1.06,radius));
  if(shelf<=0)return -8;

  // Spur crests break into smaller rock ribs towards the water. Anchor
  // relief at the central summit so nominal peak heights remain useful.
  const ridge=Math.abs(v-bend*smooth(0,.28,Math.abs(u)));
  const ribs=Math.abs(Math.sin(12*u+4*v+phase+3*bend));
  const rock=Math.abs(Math.sin(29*u-21*v+phase)*Math.cos(23*v+9*u));
  const shoulder=smooth(0,.42,Math.abs(u)+ridge);
  let relief;
  if(fjord){
    // Angular horns rise from fluted shoulders. Two satellite summits
    // sit beyond the saddles at different heights along each sound.
    const skew=.09*Math.sin(phase);
    const horn=Math.max(Math.abs(u+.44*v),Math.abs(u-.68*v),1.31*ridge);
    const north=Math.max(Math.abs(u+.63-skew),1.28*Math.abs(v-.19+skew));
    const south=Math.max(Math.abs(u-.62-skew),Math.abs(v+.08+skew));
    const crest=Math.max(1-1.12*horn,.92+skew*.58-1.21*north,.86-skew-1.46*south);
    const wall=.80-.17*radius-.15*ridge;
    relief=Math.max(crest,wall)-shoulder*(.083*ribs+.042*rock);
    // A broad glacial trough opens to the sound, narrowing to a high
    // saddle behind the watershed. The opposite spur has a hanging valley.
    const trough=Math.abs(u-.34-.087*Math.sin(6*v+phase));
    const inlet=(1-smooth(.043,.205,trough))*(1-smooth(-.45,.28,v));
    const fork=Math.abs(u+.42-.26*v-.055*Math.cos(11*v-phase));
    relief*=1-inlet;
    relief*=.24+.76*smooth(.026,.17,fork);
    const cirque=Math.abs(u-.36+.83*(v+.26)+bend*.48);
    relief*=1-.62*(1-smooth(.032,.152,cirque))*(1-smooth(-.47,-.2,v));
  }else{
    // Oblique fault gullies and a stepped escarpment, contrasting with
    // the rounded basin floors on the fjord chart.
    const fault=Math.abs(v-.39*u-.305-.043*Math.sin(10*u+phase));
    const spur=Math.abs(v+.58*u+.39+.055*Math.cos(13*u-phase));
    // A resistant capstone, lower wooded benches and undercut walls.
    // Erode the shelves along a tributary running into the main fault.
    const rim=coast+shoulder*(.048*ribs+.026*rock+.44*bend);
    relief=1-.20*smooth(.24,.34,rim)-.19*smooth(.54,.64,rim)
      -.20*smooth(.73,.81,rim)-shoulder*(.026*ribs+.017*rock+.045*radius);
    const branch=Math.abs(v+1.25*u-.025+.035*Math.sin(13*v+phase));
    const gorge=(1-smooth(.024,.132,branch))*smooth(.16,.31,v);
    relief*=1-Math.max(.92*(1-smooth(.031,.133,fault)),.78*gorge);
    relief*=.26+.74*smooth(.019,.116,spur);
  }
  // Match the bot climb envelope from the central bay. At 72 m/s the
  // upper bound gains 13.68 m/s, below sustained bot climb authority.
  const limit=Math.min(1650,300+.19*(radial-900));
  return Math.min(limit,(h+8)*shelf*Math.max(0,relief)-8);
}
