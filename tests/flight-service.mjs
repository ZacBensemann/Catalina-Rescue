import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FlightService,soleSurvivor} from '../src/game/FlightService.ts';

const sky={altitude:450,clearance:450,speed:50,contact:'air',disabled:false,idle:false,wing:0,storm:0};
const fly=(s,n,fields={})=>{for(let k=0;k<n;k++)s.sample(.1,{...sky,...fields});};
const results=(s,context={})=>s.finish(context)??{};
const awards=s=>results(s).awards??[];

test('Only airborne ground speed below 30 m of clearance counts, even above high terrain',()=>{
  const s=new FlightService();
  fly(s,20,{contact:'taxi',clearance:1});
  fly(s,20,{contact:'water',clearance:1});
  fly(s,20,{clearance:30});
  fly(s,20,{clearance:29,altitude:3077});
  s.sample(5,{...sky,clearance:10});
  assert.deepEqual(results(s),{lowMetres:100,peakMetres:3077});
});

test('Touchdown requires flight and separate takeoff before a second landing',()=>{
  const s=new FlightService();
  fly(s,20,{contact:'runway',idle:true});
  fly(s,100,{idle:true});
  fly(s,10,{contact:'runway',idle:true});
  fly(s,20,{clearance:1});
  fly(s,5,{contact:'water'});
  assert.deepEqual(awards(s),['glide']);
  assert.equal(results(s).landings,1);
  fly(s,20,{disabled:true});
  fly(s,30,{contact:'water',disabled:true});
  assert.equal(results(s).landings,1,'high-speed water pass');
  fly(s,2,{contact:'water',speed:8,disabled:true});
  assert.equal(results(s).landings,2);
  assert.ok(awards(s).includes('prayer'));
});

test('Interruptions reset glides, damage and landings without losing prior metrics',()=>{
  const s=new FlightService();
  fly(s,290,{idle:true,wing:55,altitude:600});
  s.interrupt();
  fly(s,5,{contact:'water',disabled:true});
  fly(s,20,{idle:true,wing:60});
  assert.deepEqual(results(s),{peakMetres:600});
  fly(s,280,{wing:50});
  assert.deepEqual(awards(s),['wing']);
});

test('Only a completed deck stop earns Deckhand, once through servicing and launch',()=>{
  const s=new FlightService();
  fly(s,5,{contact:'taxi'});
  assert.deepEqual(awards(s),[]);
  fly(s,120,{contact:'deck'});
  fly(s,30,{contact:'taxi'});
  assert.deepEqual(results(s),{awards:['deck'],landings:1});
});

test('A full storm traverse requires entering, travelling a kilometre and exiting safely',()=>{
  const s=new FlightService();
  fly(s,195,{storm:.8});
  fly(s,10,{storm:.1});
  assert.deepEqual(awards(s),[]);
  fly(s,200,{storm:.8});
  assert.deepEqual(awards(s),[]);
  fly(s,1,{storm:.2});
  assert.deepEqual(awards(s),['storm']);
});

test('Personal rescue and mission awards require the relevant result',()=>{
  const s=new FlightService();
  assert.deepEqual(awards(s),[]);
  assert.deepEqual(results(s,{humanRescue:true,fullCrew:true,emergency:true}).awards,['ditch','guardian','crew']);
});

test('Sole survivor needs a team, at least one fallen ally and no surviving allies',()=>{
  const lead={id:'a',team:'blue',hp:40,deaths:0},ally={id:'b',team:'blue',hp:0,deaths:1};
  assert.equal(soleSurvivor(lead,[lead,ally]),true);
  assert.equal(soleSurvivor(lead,[lead]),false);
  assert.equal(soleSurvivor(lead,[lead,{...ally,deaths:0}]),false);
  assert.equal(soleSurvivor(lead,[lead,{...ally,hp:40}]),false);
  assert.equal(soleSurvivor({...lead,hp:0},[ally]),false);
  assert.equal(soleSurvivor({...lead,team:undefined},[ally]),false);
});
