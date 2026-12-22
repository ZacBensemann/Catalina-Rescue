type Team = 'red'|'blue';
export function flagLaunch(bases:Record<Team,{x:number,z:number}>,team:Team,slot:number):
  {x:number,y:number,z:number,yaw:number};
