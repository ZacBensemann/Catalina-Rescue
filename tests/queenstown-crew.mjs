import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';

const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.\w+$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(url.endsWith('.css'))return {shortCircuit:true,format:'module',source:''};
    if(!url.endsWith('.ts'))return next(url,ctx);
    return {shortCircuit:true,format:'module',source:stripTypeScriptTypes(
      readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  }
});
const {CrewLink}=await import('../src/ui/CrewLink.ts');
const {modeLabel}=await import('../src/game/FlightLabels.ts');
const {PublicFlights}=await import('../src/ui/PublicFlights.ts');
const {multiplayer:net}=await import('../src/net/MultiplayerClient.ts');
hooks.deregister();

function station(t,id){
  function element(){
    const attrs=new Map();
    return {dataset:{},classList:{toggle(){}},children:[],append(...children){this.children.push(...children)},
      get childElementCount(){return this.children.length},
      replaceChildren(...children){this.children=children},querySelectorAll(){return this.children},
      removeAttribute:k=>attrs.delete(k),
      getAttribute:k=>attrs.get(k),setAttribute:(k,v)=>attrs.set(k,v)};
  }
  const players=[{id:'lead',host:true,seat:'pilot'},{id:'wing',seat:'wingman'},
    {id:'navigator',seat:'ops',aircraftId:'wing'}];
  const before={_playerId:net._playerId,_room:net._room,_status:net._status};
  Object.assign(net,{_playerId:id,_room:{hostId:'lead',players},_status:'in_room'});
  t.after(()=>Object.assign(net,before));
  const events=[];
  t.mock.method(net,'sendGameEvent',(...msg)=>events.push(msg));
  globalThis.document={createElement:element,createDocumentFragment:element};
  t.after(()=>{delete globalThis.document});
  const fields=new Map();
  const field=selector=>{
    if(!fields.has(selector))fields.set(selector,element());
    return fields.get(selector);
  };
  const link=Object.assign(Object.create(CrewLink.prototype),{
    field,canyonRace:false,raceWaiting:false,received:performance.now(),nextUpdate:0
  });
  return {link,field,events};
}

test('Queenstown locked crew cards follow the host choice without exposing kit or Pacific votes',t=>{
  const {link,field}=station(t,'wing');
  for(const kit of ['lead','wing'])field('#link-names').append({dataset:{kit}});
  const plan={choice:'coop-queenstown',brief:'Queenstown',map:'queenstown',queenstown:true,wingMode:'locked'};
  for(const leadKit of ['Cessna 172','PBY Catalina']){
    link.preview({...plan,leadKit});
    assert.equal(field('#link-briefing').dataset.map,'queenstown');
    for(const selector of ['#link-kit','#link-arena-loadout','#link-ballot'])assert.equal(field(selector).hidden,true);
    assert.ok(field('#link-wingman p').textContent.includes(leadKit));
    for(const card of field('#link-names').children)assert.equal(card.textContent,leadKit);
  }
  link.preview({map:'tasman',choice:'coop-tasman',wingMode:'locked',brief:'Liferaft drill'});
  assert.match(field('#link-wingman p').textContent,/Catalina rescuer/);
});

test('wing instruments identify the alpine chart, ASL altitude and accepted waypoint',t=>{
  const {link,events}=station(t,'wing');
  link.update({missionState:'playing',objectives:[],speedKnots:102,altitudeMeters:200,hullRatio:1,
    airfield:{queenstown:true,model:'Cessna 172',clock:'11:00',hint:'Lake Wakatipu',destination:8,asl:510}});
  assert.equal(events.length,1);
  const [[kind,msg,to]]=events;
  assert.equal(kind,'instruments');
  assert.equal(to,'navigator');
  assert.equal(msg.queenstown,true);
  assert.equal(msg.navigation,true);
  assert.equal(msg.destination,8);
  assert.match(msg.flight,/510 m ASL/);
  assert.match(msg.sortie,/Queenstown/);
  assert.match(msg.goal,/Lake Wakatipu/);
});

test('Ops navigates the selected wing, preserves focus, and clears alpine destinations on region change',t=>{
  const {link,field,events}=station(t,'navigator');
  link.destinations('queenstown',0);
  const grid=field('#link-destinations');
  assert.equal(grid.children.length,9);
  assert.equal(grid.children[0].textContent,'NZQN');
  const last=grid.children[8];
  assert.equal(last.textContent,'Lake Wakatipu');
  last.onclick();
  assert.deepEqual(events,[['waypoint',{index:8,queenstown:true},'wing']]);
  assert.equal(last.getAttribute('aria-pressed'),'false');
  link.destinations('queenstown',8);
  assert.equal(grid.children[8],last);
  assert.equal(last.getAttribute('aria-pressed'),'true');
  link.returnedToRoom=true;
  last.onclick();
  assert.equal(events.length,1);
  link.returnedToRoom=false;
  net.players.find(p=>p.id==='navigator').aircraftId='lead';
  link.destinations('tasman',0);
  assert.equal(grid.children.length,8);
  assert.equal(grid.children[0].textContent,'NZMK');
  grid.children[1].onclick();
  assert.deepEqual(events[1],['waypoint',{index:1},'lead']);
});

test('Wānaka wing follows the host aircraft and shares NZWF instruments without Queenstown waypoints',t=>{
  const {link,field,events}=station(t,'wing');
  link.preview({choice:'coop-wanaka',brief:'Wānaka',map:'wanaka',wanaka:true,wingMode:'locked',leadKit:'Cessna 172'});
  assert.equal(field('#link-briefing').dataset.map,'wanaka');
  assert.match(field('#link-wingman p').textContent,/Cessna 172 over Wānaka/);
  for(const selector of ['#link-kit','#link-arena-loadout','#link-ballot'])assert.equal(field(selector).hidden,true);
  link.update({missionState:'playing',objectives:[],speedKnots:102,altitudeMeters:510,hullRatio:1,
    shipX:1800.24,shipZ:-15800.2,headingDeg:8.4,
    airfield:{wanaka:true,model:'Cessna 172',clock:'11:00',hint:'Lake Hāwea',destination:6,asl:787}});
  const [[kind,msg,to]]=events;
  assert.equal(kind,'instruments');
  assert.equal(to,'navigator');
  assert.equal(msg.wanaka,true);
  assert.equal(msg.queenstown,undefined);
  assert.equal(msg.navigation,true);
  assert.equal(msg.destination,6);
  assert.deepEqual(msg.chartFix,[1800,-15800,8]);
  assert.match(msg.flight,/787 m ASL/);
  assert.match(msg.sortie,/Wānaka · NZWF/);
  assert.match(msg.goal,/Lake Hāwea/);
});

test('Ops sends Wānaka landmark selections only while the NZWF chart is active',t=>{
  const {link,field,events}=station(t,'navigator');
  link.destinations('wanaka',6);
  const grid=field('#link-destinations');
  assert.equal(grid.children[0].textContent,'NZWF');
  const lake=grid.children[6];
  assert.equal(lake.textContent,'Lake Hāwea');
  assert.equal(lake.getAttribute('aria-pressed'),'true');
  lake.onclick();
  link.destinations('queenstown',8);
  lake.onclick();
  assert.equal(grid.children[0].textContent,'NZQN');
  assert.deepEqual(events,[['waypoint',{index:6,wanaka:true},'wing']]);
});

test('public directory labels live Wānaka flights and routes the join to the selected listing',async t=>{
  const {field}=station(t,'wing');
  const joined=[];
  const directory=Object.assign(Object.create(PublicFlights.prototype),{
    results:field('results'),refresh:field('refresh'),status:field('status'),list:field('list'),revision:0,
    browse:async()=>[{map:'wanaka',mode:'free',active:true,players:2,capacity:16,listing:'opaque'}],
    join:id=>joined.push(id)
  });
  await directory.load();
  const [title,info,button]=directory.list.children[0].children[0].children;
  assert.equal(title.textContent,'Free flight · Live');
  assert.equal(info.textContent,'Wānaka · NZWF · 2 / 16 pilots');
  button.onclick();
  assert.deepEqual(joined,['opaque']);
});

test('Wānaka battles replace shared flight cards without showing Lagoon voting or rescuer instructions',t=>{
  const {link,field}=station(t,'wing');
  link.preview({choice:'coop-wanaka',map:'wanaka',wanaka:true,wingMode:'locked',leadKit:'Cessna 172'});
  for(const choice of ['arena','teams','coop-tag']){
    const tag=choice==='coop-tag';
    link.preview({map:'lagoon',choice,wanaka:true,tasmanArena:true,wingMode:tag?'locked':'arena',
      selectable:true,leadKit:'F4U Corsair'});
    assert.equal(field('#link-briefing').dataset.map,'wanaka');
    assert.equal(field('#link-ballot').hidden,true);
    assert.equal(field('#link-arena-loadout').hidden,tag);
    assert.doesNotMatch(field('#link-wingman p').textContent,/host chooses|rescuer|Cessna/);
  }
  link.preview({map:'lagoon',choice:'coop-tag',queenstown:true,tasmanArena:true,wingMode:'locked'});
  assert.equal(field('#link-briefing').dataset.map,'queenstown');
});

test('Wānaka combat names and public listings distinguish all three modes',async t=>{
  const {field}=station(t,'wing');
  const modes=[['teams','Team battle','Team Deathmatch'],['ffa','Free-for-all','Free-for-all'],['tag','Air Tag','Air Tag']];
  const directory=Object.assign(Object.create(PublicFlights.prototype),{
    results:field('results'),refresh:field('refresh'),status:field('status'),list:field('list'),revision:0,
    browse:async()=>modes.map(([mode])=>({map:'wanaka',mode,active:true,players:2,capacity:16,listing:mode}))
  });
  await directory.load();
  for(const [i,[mode,title,label]] of modes.entries()){
    const [name,info]=directory.list.children[0].children[i].children;
    assert.equal(name.textContent,title);
    assert.match(info.textContent,/Wānaka · NZWF/);
    for(const key of ['arena','localArena']){
      const cfg={wanaka:true,tasmanArena:true,pacificMap:'lagoon'};
      if(mode==='tag')cfg.nature='tag';
      else cfg[key]={teams:mode==='teams'};
      assert.equal(modeLabel(cfg),'Wānaka · '+label);
    }
  }
});

test('Milford Sound indicators follow the host kit and report NZMF fixes to wing Ops',t=>{
  const {link,field,events}=station(t,'wing');
  link.preview({choice:'coop-milford',map:'milford',milford:true,wingMode:'locked',leadKit:'B-25 Mitchell',brief:'Stirling Falls'});
  assert.equal(field('#link-briefing').dataset.map,'milford');
  assert.match(field('#link-wingman p').textContent,/B-25 Mitchell over Milford Sound/);
  for(const selector of ['#link-kit','#link-arena-loadout','#link-ballot'])assert.equal(field(selector).hidden,true);
  link.update({missionState:'playing',objectives:[],speedKnots:162,altitudeMeters:320,hullRatio:1,
    shipX:-5140.12,shipZ:-7049.76,headingDeg:129.84,
    airfield:{milford:true,model:'B-25 Mitchell',clock:'14:00',hint:'Stirling Falls',destination:5,asl:320}});
  const [[kind,msg,to]]=events;
  assert.equal(kind,'instruments');
  assert.equal(to,'navigator');
  assert.equal(msg.milford,true);
  assert.equal(msg.wanaka,undefined);
  assert.equal(msg.queenstown,undefined);
  assert.equal(msg.destination,5);
  assert.equal(msg.navigation,true);
  assert.deepEqual(msg.chartFix,[-5140,-7050,130]);
  assert.match(msg.flight,/320 m ASL/);
  assert.match(msg.sortie,/Milford Sound · NZMF/);
  assert.match(msg.goal,/Stirling Falls/);
});

test('Ops switches from NZWF to NZMF, rejects stale Hāwea controls and follows the pilot selection',t=>{
  const {link,field,events}=station(t,'navigator');
  const grid=field('#link-destinations');
  link.destinations('wanaka',6);
  const lake=grid.children[6];
  link.destinations('milford',0);
  assert.equal(grid.children[0].textContent,'NZMF');
  assert.equal(grid.children.length,9);
  const falls=grid.children[5];
  assert.equal(falls.textContent,'Stirling Falls');
  lake.onclick();
  falls.onclick();
  assert.equal(falls.getAttribute('aria-pressed'),'false');
  link.destinations('milford',5);
  assert.equal(grid.children[5],falls);
  assert.equal(falls.getAttribute('aria-pressed'),'true');
  link.destinations('tasman',0);
  falls.onclick();
  assert.deepEqual(events,[['waypoint',{index:5,milford:true},'wing']]);
});

test('public Milford Sound flight advertises the correct airfield and joins by listing ID',async t=>{
  const {field}=station(t,'wing');
  const joined=[];
  const directory=Object.assign(Object.create(PublicFlights.prototype),{
    results:field('results'),refresh:field('refresh'),status:field('status'),list:field('list'),revision:0,
    browse:async()=>[{map:'milford',mode:'free',active:true,players:7,capacity:16,listing:'abc'}],
    join:id=>joined.push(id)
  });
  await directory.load();
  const [title,info,button]=directory.list.children[0].children[0].children;
  assert.equal(title.textContent,'Free flight · Live');
  assert.equal(info.textContent,'Milford Sound · NZMF · 7 / 16 pilots');
  button.onclick();
  assert.deepEqual(joined,['abc']);
});
