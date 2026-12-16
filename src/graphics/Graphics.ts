export const presets = {
  mobile: {resolution:'auto', detail:'0.85', shadows:'off', effects:'off'},
  balanced: {resolution:'auto', detail:'1.25', shadows:'on', effects:'grade'},
  high: {resolution:'auto', detail:'1.75', shadows:'on', effects:'bloom'},
} as const;
export type Graphics = {preset:keyof typeof presets|'custom'; resolution:'auto'|'full'; detail:string; shadows:'on'|'off'; effects:'off'|'grade'|'bloom'};
export function defaultGraphics(): Graphics {
  const mobile=matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints>0;
  const preset=mobile?'mobile':'high';
  return {preset,...presets[preset]};
}

export function readGraphics(raw:Partial<Graphics>): Graphics {
  const defaults=defaultGraphics();
  const preset=raw.preset;
  if(preset==='mobile'||preset==='balanced'||preset==='high')return {preset,...presets[preset]};
  return {
    preset:'custom',
    detail:['0.65','0.85','1','1.25','1.75'].includes(raw.detail ?? '') ? raw.detail! : defaults.detail,
    resolution:raw.resolution==='full'?'full':'auto',
    shadows: raw.shadows==='off'||raw.shadows==='on'?raw.shadows:defaults.shadows,
    effects: raw.effects==='off'||raw.effects==='grade'||raw.effects==='bloom'?raw.effects:defaults.effects
  };
}
