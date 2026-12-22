// Orders are scoped to an arena, a team and the issuing pilot's current life.
// A client may request an action, never supply another pilot or a target.
const modes=new Set(['attack','defend','regroup','cover','auto']);
const live=(r,now)=>r?.hp && r.pose && now-r.at<=750;
const attackable=(r,now)=>live(r,now) && !(r.shield>now);

export function issueOrder(a,pilot,order,now){
  const team=pilot.team;
  if(!a.teams || !team || pilot.bot || !modes.has(order) || now<a.nextOrder?.[team])return;
  if(order==='auto'){
    if(!a.orders?.[team])return;
    delete a.orders[team];
  }else{
    if(!live(pilot,now))return;
    let wing=false,target,best=Infinity;
    const p=pilot.pose,speed=Math.hypot(p[7],p[8],p[9]);
    for(const row of a.rows.values()){
      if(row.team===team){
        if(row.bot)wing=true;
        continue;
      }
      if(order!=='attack' || !attackable(row,now))continue;
      const x=row.pose[0]-p[0],y=row.pose[1]-p[1],z=row.pose[2]-p[2];
      const distance=Math.hypot(x,y,z);
      const dot=x*p[7]+y*p[8]+z*p[9];
      // Prefer a contact within 30 degrees of the nose, then nearest range.
      const cost=distance+(speed && dot>.866*speed*distance?0:1e6);
      if(cost<best){target=row;best=cost;}
    }
    if(!wing || (order==='attack' && !target))return;
    a.orders??={};
    a.orders[team]={order,pilot,life:pilot.life,until:now+30000,target:target?.id,targetLife:target?.life};
  }
  a.nextOrder??={};
  a.nextOrder[team]=now+500;
}

export function activeOrder(a,team,now){
  const c=a.orders?.[team];
  if(!c)return;
  const r=c.pilot,t=c.target && a.rows.get(c.target);
  if(a.winner || now>=c.until || a.rows.get(r.id)!==r || r.life!==c.life || !live(r,now) ||
     (c.target && (!attackable(t,now) || t.life!==c.targetLife || t.team===team))){
    delete a.orders[team];
    return;
  }
  return c;
}

export function orderSnapshot(a,now){
  if(!a.orders)return;
  let result;
  for(const team of ['red','blue']){
    const c=activeOrder(a,team,now);
    if(!c)continue;
    result??={};
    result[team]={order:c.order,leader:c.pilot.id,seconds:Math.ceil((c.until-now)/1000),target:c.target};
  }
  if(!result)a.orders=undefined;
  return result;
}
