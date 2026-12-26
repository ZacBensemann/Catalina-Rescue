import { fighters, isFighter, type MissionConfig } from '../types.ts';
import { courses } from './LagoonCircuit.ts';

export function aircraftLabel(config: MissionConfig): string {
  const { model, region, sortie } = config;
  if (region === 'tasman' && (!model || model === 'cessna')) return 'Cessna 172';
  // Duels, circuits and rescue flights use the Catalina.
  if (!config.duel && isFighter(model) &&
      (region === 'tasman' || sortie === 'free' || sortie === 'dogfight')) {
    return fighters[model].label;
  }
  return 'PBY Catalina';
}

export const natureNames={
  cargo:'Island Freight',precision:'Precision Formation',
  fire:'Aerial Firefighting',hurricane:'Hurricane Hunter',search:'Search and Rescue',
  emergency:'Emergency Landing',canyon:'Canyon Run',tag:'Air Tag'
};

export function modeLabel(config: MissionConfig): string {
  if(config.tasmanArena){
    const region=config.wanaka?'Wānaka':config.queenstown?'Queenstown':'Tasman';
    const game=config.nature==='tag'?'Air Tag':config.arena?.teams || config.localArena?.teams?'Team Deathmatch':'Free-for-all';
    return region+' · '+game;
  }
  if (config.arena?.flags || config.localArena?.flags) return 'Flag Run';
  if (config.arena?.zone) return config.arena.zone.rotating ? 'Island Hop' : 'Hold the Sky';
  if (config.arena) return config.arena.teams ? 'Team Deathmatch' : 'Free-for-all';
  if (config.duel) return config.series ? 'Duel · First to 3' : 'Duel';
  if (config.alpineRescue) return config.alpineRescue.practice ? 'Mountain Rescue · Practice' : 'Mountain Rescue';
  if (config.skydive) return config.wanaka?'Wānaka Skydive':'Motueka Skydive';
  if (config.fjord) return 'Fjord Pursuit';
  if (config.milford) return 'Milford Sound · Piopiotahi';
  if (config.queenstown) return 'Queenstown · Lake Wakatipu';
  if (config.wanaka) return 'Wānaka · Southern Lakes';
  if (config.tasmanPilot) return 'Tasman rescue flight';
  if (config.region === 'tasman') return config.tasmanDrill?'Tasman liferaft drill':'Tasman Bay';
  if (config.qualification) return 'Carrier qualification';
  if (config.nature) return natureNames[config.nature];
  if (config.volcano) return 'Volcanic Evacuation';
  if (config.blackout) return 'Operation Blackout';
  if (config.breakwater) return config.coastalStrike?'Coastal Strike':'Operation Breakwater';
  if (config.sortie === 'circuit') return courses[config.pacificMap ?? 'lagoon'].name;
  if (config.sortie === 'dogfight') return 'Island Fury';
  if (config.sortie === 'free') return config.enemyGunboats ? 'Naval Practice' : 'Free Flight';
  return config.rescueRun ? 'Orange Smoke' : 'Custom Mission';
}
