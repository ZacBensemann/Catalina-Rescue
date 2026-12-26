export type EngineControls={pitch:number,cooling:number};
export const engineSettings={manual:false,pitch:1,cooling:.5};

function ratio(input:unknown,fallback:number){
  return typeof input==='number' && Number.isFinite(input)?Math.min(1,Math.max(0,input)):fallback;
}

// This object is shared by the settings dialog and the local pilot's controls.
// Never replace it while a running flight references its current lever positions.
export function setEngineSettings(data:unknown){
  const value=data as Partial<typeof engineSettings>|undefined;
  engineSettings.manual=value?.manual===true;
  engineSettings.pitch=ratio(value?.pitch,1);
  engineSettings.cooling=ratio(value?.cooling,.5);
}

// Keep the same engine note and visual RPM in automatic and fully fine pitch.
export function propRpmScale(propFine?:number){
  return .78+.22*ratio(propFine,1);
}
