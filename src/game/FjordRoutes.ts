type Point={x:number,y:number,z:number,name:string,radius:number};
type Route={name:string,start:{x:number,y:number,z:number,heading:number},points:Point[]};

// Metres east, south and above sea level, relative to NZMF. Keep a little
// room to cut the corners once the next turn is called inside each radius.
function mark(name:string,x:number,z:number,y=120,radius=400):Point{
  return {x,y,z,name,radius};
}
function course(name:string,x:number,z:number,y:number,points:Point[]):Route{
  const first=points[0];
  return {name,start:{x,y,z,heading:Math.atan2(x-first.x,z-first.z)},points};
}

// Introduce lock-breaking on the open course before the narrow hairpin.
export function fjordLockSeconds(routeIndex:number){
  return routeIndex===0?4:routeIndex===1?3:2.5;
}

export const fjordRoutes:Route[]=[
  course('Sound to Sea',-1350,-2250,175,[
    mark('Recon boat',-2320,-3960,115,490),
    mark('Mitre Peak',-3650,-5120,145),
    mark('Stirling Falls',-4580,-6470,110,365),
    mark('Seal Rock',-6050,-7170,125,370),
    mark('Outer narrows',-7190,-7650,150,365),
    mark('Dale Point',-8730,-7900,140,510),
    mark('West channel',-9240,-9930,100,430),
    mark('St Anne’s Point',-10050,-11700,125,475),
    mark('Tasman Sea',-12600,-13500,155,550)
  ]),
  course('Homeward Run',-11700,-14150,190,[
    mark('Recon boat',-10320,-12900,130,520),
    mark('Sound entrance',-9100,-10800,100,480),
    mark('Dale Point',-8860,-8090,145,480),
    mark('Outer narrows',-7000,-7560,150,365),
    mark('Seal Rock',-5830,-7110,110,370),
    mark('The Lion',-4700,-6360,120,400),
    mark('Mitre Peak',-3220,-4670,140,420),
    mark('Inner sound',-1900,-3520,120,400),
    mark('Bowen approach',-1040,-1490,110,450)
  ]),
  course('Stirling Switchback',-9200,-10030,195,[
    mark('Recon boat',-8850,-8330,105,390),
    mark('Dale Point',-8100,-7880,135,355),
    mark('Seal Rock',-6260,-7320,130,360),
    mark('Stirling Falls',-4620,-6590,115,355),
    mark('The Lion',-3680,-5230,130,350),
    mark('West bank',-2580,-3410,145,430),
    mark('South turn',-1610,-2910,155,420),
    mark('East bank',-1080,-3920,140,450),
    mark('Return bend',-1720,-4630,110,430),
    mark('Mitre Peak',-3150,-4950,130,390),
    mark('Stirling return',-4560,-6470,120,375),
    mark('Seal Rock return',-6070,-7170,110,365),
    mark('Outer narrows',-7330,-7650,140,350),
    mark('Dale escape',-8730,-7940,120,365),
    mark('Open channel',-9190,-10100,125,490)
  ])
];
