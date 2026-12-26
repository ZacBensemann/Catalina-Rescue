import {briefingKeys} from './ControlHints.ts';
import { MAX_ROOM_PLAYERS } from '../net/MultiplayerProtocol.ts';

type Brief = [title: string, orders: string, action: string];

export function milfordBrief(start:string,touch:boolean,shared=false):Brief{
  const key=briefingKeys();
  const crew=shared?'Choose Wingman to fly the same aircraft type as the host. ':'';
  const nav=touch?'Tap NAV to cycle destinations.':`${key('destination')} cycles destinations on the chart.`;
  if(start==='cold'||start==='runway'){
    const setup=shared?'Wingmen fly the host’s aircraft type. Wait for a gap. ':'';
    const wind='Short Runway 29. To avoid a tailwind, set wind to 0 kt or from 320°.';
    const cold=touch?'Tap Start engine, then Release brake.'
      :`${key('engine')} starts the engine. ${key('parking')} releases the parking brake.`;
    const roll='Use 50% flaps and full power toward the water.';
    return ['Milford Sound · NZMF',setup+wind+' '+(start==='cold'?cold+' '+roll:roll+' '+nav),'Fly NZMF'];
  }
  const route=start==='air'?'Follow the glide cues down the fiord to Runway 11.'
    :start==='peaks'?'Circle Mitre Peak for a view down the fiord.'
    :start==='falls'?'Follow the cliff face past Stirling Falls.'
    :'Explore Piopiotahi between Mitre Peak and Stirling Falls.';
  return ['Milford Sound · NZMF',crew+route+' '+nav,'Fly NZMF'];
}

export function wanakaBrief(start:string,touch:boolean,shared:boolean):Brief{
  const key=briefingKeys();
  const crew=shared?'Choose Wingman to fly the same aircraft type as the host. ':'';
  const nav=touch?'Tap NAV to cycle destinations.':`${key('destination')} cycles destinations on the chart.`;
  const cold=touch?'Tap Start engine, then Release brake. Add power to roll.'
    : `Start the engine with ${key('engine')}, then release the parking brake with ${key('parking')}.`;
  const route=start==='air'?'Follow the glide cues to Runway 11. ':start==='hawea'?'Explore Lake Hāwea. '
    :'Follow the shore of Glendhu Bay or climb past Roys Peak. ';
  return ['Wānaka · NZWF',crew+(start==='cold'?cold:route+nav),'Fly NZWF'];
}

export function fjordBrief(shared:boolean):Brief{
  const orders='Fly below 300 m over the recon boat. Hide behind cliffs as you escape down the valley.';
  return ['Fjord Pursuit',orders+(shared?' Join as Wingman.':''),'Start pursuit'];
}

export function alpineBrief(practice:boolean,shared:boolean):Brief{
  const search=practice?'Start on final approach. ':
    'Spend 2 s within 400 m of the ridge marker, 70–460 m above it. ';
  const pickup='Land on the lake. Stay within 75 m of the raft below 13 kt for 4 s to rescue three hikers.';
  const crew=shared && !practice?' Different pilots can scout and collect.':'';
  return ['Mountain Rescue',search+pickup+crew,practice?'Practise pickup':'Start rescue'];
}

export const incidentBriefs={
  Random:'The incident is picked at launch.',
  Standard:'Three pickups with no extra hazards.',
  'Heavy lift':'Larger groups need longer takeoff runs.',
  Ashfall:'Drifting ash reduces visibility.',
  Aftershocks:'Expect more frequent surges.',
};

// Guest plans are sent on selection changes, never every second. The live
// countdown stays in the guest's room panel alongside this limit.
export function arenaTimePlan(hasLimits:boolean, minutes:string, betaSeconds?:number):string {
  if(betaSeconds===0)return 'Beta ended';
  const timed=hasLimits && minutes!=='0';
  const limit=minutes+(minutes==='1'?' minute':' minutes');
  if(betaSeconds!==undefined)return timed ? limit+' + overtime until beta ends' : 'Until beta ends';
  return timed ? limit+' + overtime' : hasLimits ? 'No time limit' : '';
}

function battleOrders(teams: boolean, contact: boolean, limit: string, minutes: string, offline: boolean, beta=false) {
  const orders: string[] = [];
  if (teams) {
    if(limit==='flags'){
      orders.push('Fly through the enemy base at 10–1000 m to steal their flag. Fly through your base to score.',
        'Both flags can be in flight. Shoot down the enemy flag carrier to recover yours.',
        'First to 3 captures wins. After 5 minutes, the team with more captures wins. Ties end in a draw.');
      if(beta)orders.push('The beta clock can end play early.');
    }else{
      const control = limit === 'control' || limit === 'rotating';
      if (limit === 'rotating') orders.push('Island Hop has three sectors. Follow the active zone as it moves every 30 seconds.');
      orders.push(control
        ? 'Hold the zone for 60 seconds total. Bots count. Six uninterrupted seconds open a closer airfield. Contested zones pause scoring.'
        : limit === '0' ? 'No kill limit.' : `First team to ${limit} ${limit === '1' ? 'kill' : 'kills'} wins.`);
      if(beta)orders.push(minutes==='0' ? 'The beta clock ends play.'
        : `Up to ${minutes} ${minutes==='1'?'minute':'minutes'} plus overtime. The beta clock ends play even in a tie.`);
      else orders.push(minutes === '0' ? 'No time limit.'
        : `At ${minutes} ${minutes === '1' ? 'minute' : 'minutes'}, the team with more ${control ? 'control time' : 'kills'} wins. Tied? Next lead wins overtime.`);
    }
    orders.push(offline ? 'You fly for Red. Friendly fire is off.'
      : 'Host starts Red. New pilots balance human teams, joining Red on ties. Friendly fire is off.');
  } else {
    orders.push(offline ? 'Every bot is an opponent. Score as many kills as you can.'
      : 'Every other pilot is a target. Join as Wingman.');
    if(Number(limit)>0)orders.push('First to '+limit+' kills wins.');
    else if(minutes!=='0' && limit==='0'){
      orders.push('At '+minutes+(minutes==='1'?' minute':' minutes')+', most kills wins. Tied? Next lead wins overtime.');
    }
    if(beta)orders.push('The beta clock ends play even in a tie.');
  }
  if (contact) orders.push('Enemy collisions damage both aircraft. Slow wingtip grazes can be survived. No kill credit.');
  orders.push(offline ? 'Choose Respawn after 3 seconds. Pause to end the battle and log your flight.'
    : `Choose Respawn after 3 seconds. Change aircraft and guns before returning. Pilots replace bots at ${MAX_ROOM_PLAYERS} seats.`);
  return orders.join(' ');
}

// A tab change and a rule change must give the pilot the same orders.
export function dispatchBrief(mode?: string, rule = 'coop', naval = '0', collisions = 'off',
                              limit = '0', minutes = '0', touch = false, offline = false, beta = false, low = false): Brief {
  switch (mode) {
    case 'dogfight': {
      if(rule==='quick')return ['Quick Play',
        beta && !offline ? 'Play five-minute rounds and vote between them until the beta ends.'
          : 'Fly five-minute rounds and vote on the next flight.',
        'Start Quick Play'];
      if(rule==='solo')return ['Solo dogfight',
        'No room needed. Destroy every enemy fighter to win. Choose AI wingmen or fly alone. Fly Again repeats your setup.',
        'Fly solo'];
      if (rule === 'arena' || rule === 'teams') {
        const orders = battleOrders(rule === 'teams', collisions === 'on', limit, minutes, offline, beta && !offline);
        const title = rule === 'arena' ? 'Free-for-all'
          : limit === 'flags' ? 'Flag Run'
          : limit === 'rotating' ? 'Island Hop'
          : limit === 'control' ? 'Hold the Sky' : 'Team battle';
        return [title, orders, offline ? 'Start battle' : 'Fly dogfight'];
      }
      const orders = rule === 'series'
        ? 'Win three rounds to take the match. Draws score nothing. Both aircraft return in 5 seconds with crews aboard.'
        : rule === 'duel'
        ? 'Host against one wingman. Both can bring crew. First aircraft lost ends the duel. Optional AI fighters hunt both pilots.'
        : 'Clear the skies over the islands. Choose enemy fighters and friendly escorts, then fly solo or bring a gunner.';
      const title = rule === 'series' ? 'First to 3' : rule === 'duel' ? 'Duel' : 'Co-op';
      return [title, orders, 'Fly dogfight'];
    }
    case 'free': {
      if(naval==='blackout')return ['Operation Blackout',
        (low?'Switch to bombs. ':'')+
        'Bomb radar, then sink two boats. Or bomb fuel, then scout two. Fly over the tender at 60–450 m to finish.',
        'Launch Blackout'];
      if(naval==='coastal')return ['Coastal Strike',
        (low?'Torpedo a gunboat and switch to bombs for the battery. ':'B-25 · High approach recommended. ')
        +'Sink any one gunboat and destroy the radar-guided shore battery in either order. No fighters. Overfly the tender at 60–450 m to finish.',
        'Launch Coastal Strike'];
      const breakwater='Sink a boat in 45 seconds for a strike or scout two patrols. '
        +'On strike, up to 6 fighters launch in pairs. Bomb the radar to stop reinforcements and earn 350 points. '
        +'Overfly the tender at 60–450 m to escape.';
      if(low && naval!=='0'){
        const attack=touch?'Tap Torpedo, then TORP to release.':'Select torpedoes with '+briefingKeys()('ordnance')+' and release with '+briefingKeys()('dropBomb')+'.';
        const strike=naval==='breakwater';
        return [strike?'Operation Breakwater':'Naval patrol',
          'Start at 43 m. '+attack+' Stay level at 8–85 m. '+(strike?breakwater:'Lead the gunboats and allow 60 m to arm.'),
          strike?'Launch Breakwater':'Launch patrol'];
      }
      if (naval === 'breakwater') return ['Operation Breakwater',breakwater,'Launch Breakwater'];
      const key=briefingKeys();
      const practice = naval === '3'
        ? (touch ? ' Three gunboats on patrol. Tap Bomb to attack.'
          : ` Three gunboats on patrol. Press ${key('dropBomb')} or tap Bomb to attack.`) : '';
      return [naval === '3' ? 'Naval patrol' : 'Open Pacific',
        (touch ? 'Start at 320 m. Drag the right stick to turn or climb. Hold Fire for a burst.'
          : `Start at 320 m. ${key('rollLeft')} / ${key('rollRight')} to roll, ${key('pitchUp')} to loop, ${key('yawLeft')} / ${key('yawRight')} for rudder. Fire with the mouse, ${key('fire')} or touch Fire.`) + practice,
        'Start free flight'];
    }
    case 'volcano':
      return ['Volcanic Evacuation',
        'Land short of each raft. Taxi within 80 m at 35 kt or less to board automatically. Save at least one group and fly over the tender below 100 m before time runs out.',
        'Launch rescue'];
    case 'circuit':
      return ['Lagoon Circuit',
        'Fly through gold, then follow the pale ring. Centre passes earn extra points. Use half flaps and hold about 82 kt in the turns.',
        'Race the circuit'];
    case 'wanaka': return wanakaBrief('runway',touch,false);
    case 'milford': return milfordBrief('bay',touch);
    case 'fjord': return fjordBrief(false);
    case 'tasman': {
      const key=briefingKeys();
      return ['Tasman Bay',
        touch ? 'Fly from Motueka to Abel Tasman or Māpua. Start airborne to practise the approach or choose the runway for takeoff.'
          : `Fly from Motueka to Abel Tasman or Māpua. ${key('engine')} engine · ${key('parking')} parking brake · ${key('groundBrake')} wheel brakes · ${key('throttleUp')} power · ${key('pitchUp')} rotate · ${key('destination')} destination.`,
        'Fly NZMK'];
    }
    default:
      return ['Orange Smoke',
        'Follow the smoke to the downed pilot. Hold below 48 m at 75 kt or less for the winch, then return to the tender.',
        'Fly rescue run \u00a0 →'];
  }
}
