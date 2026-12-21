import type {ArenaModelId} from './weapons.mjs';
export type QuickPlayMode='ffa'|'teams'|'carrier'|'control'|'hop';
export type QuickPlayWeather='golden_clear'|'dynamic'|'tropical_squall';
export type QuickPlayOption={
  map:'lagoon'|'spires'|'coral'|'reach'|'fjord'|'rift';
  mode:QuickPlayMode;
  weather:QuickPlayWeather;
  model:ArenaModelId;
};
export type QuickPlayState={
  round:number;
  weather:QuickPlayWeather;
  mode:QuickPlayMode;
  vote?:{seconds:number,options:QuickPlayOption[],ballots:Record<string,number>};
};
