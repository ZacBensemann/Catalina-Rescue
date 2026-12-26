import {loadAlpineGrid,paintAlpineChart} from './AlpineChart.ts';

/** Shared read-only relief. Draw station markers on the caller's canvas. */
export async function loadAlpineRelief(wanaka:boolean,milford=false):Promise<HTMLCanvasElement>{
  return paintAlpineChart(await loadAlpineGrid(wanaka,milford),wanaka && !milford).chart;
}
