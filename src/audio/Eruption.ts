// Share the engine's noise buffer. All changes to the sound after ignition
// are scheduled on the audio clock, including the scattered rock impacts.
export function eruption(ctx:AudioContext, noise:AudioBuffer, output:AudioNode, distance:number, pan:number){
  const near=1/(1+distance/950);
  // Shorten propagation across the larger islands so the blast still
  // accompanies the visible plume. High frequencies travel less far.
  const arrival=ctx.currentTime+Math.min(2.8,distance/343);
  const mix=ctx.createGain();
  mix.gain.value=Math.sqrt(near);
  mix.connect(output);
  const direction=Math.max(-1,Math.min(1,pan));
  const sources:AudioBufferSourceNode[]=[];
  function layer(type:BiquadFilterType, fromHz:number, toHz:number, q:number,
                 rate:number, bearing:number, envelope:[number,number][]){
    const source=ctx.createBufferSource();
    source.buffer=noise;
    source.loop=true;
    source.playbackRate.value=rate;
    const filter=ctx.createBiquadFilter();
    filter.type=type;
    filter.Q.value=q;
    const level=ctx.createGain();
    const start=arrival+envelope[0][0];
    const end=arrival+envelope[envelope.length-1][0];
    filter.frequency.setValueAtTime(fromHz,start);
    filter.frequency.exponentialRampToValueAtTime(toHz,end);
    level.gain.setValueAtTime(0,start);
    for(const [offset,gain] of envelope)level.gain.linearRampToValueAtTime(gain,arrival+offset);
    const stereo=ctx.createStereoPanner();
    stereo.pan.value=bearing;
    source.connect(filter).connect(level).connect(stereo).connect(mix);
    source.start(start,Math.random()*noise.duration);
    source.stop(end+.01);
    sources.push(source);
    return source;
  }

  // A sharp pressure front followed by much slower, uneven volcanic thunder.
  layer('lowpass',240+near*1550,78,3,.83,direction*.84,
    [[0,0],[.009,.97],[.058,.74],[.16,.22],[.22,.45],[.5,.21],[1.2,0]]);
  const tail=layer('lowpass',150,48,6,.44,direction*.38,
    [[0,0],[.065,1.42],[.33,.76],[.61,1.09],[1.2,.48],[1.57,.81],[2.3,.41],
     [2.75,.54],[3.5,.2],[4.1,.29],[5.8,0]]);
  // Diffuse return from the far side of the crater and the vent's air rush.
  layer('bandpass',310,86,.85,.61,-direction*.62,
    [[.28,0],[.36,.74],[.7,.21],[1.02,.51],[1.7,.14],[2.18,.32],[3.5,0]]);
  layer('bandpass',320+near*720,140,.7,1.13,direction*.55,
    [[.09,0],[.42,.33],[.78,.23],[1.31,.38],[2.3,.11],[2.7,.2],[4.6,0]]);
  if(distance<2000){
    const rocks:[number,number][]=[[.2,0]];
    for(let t=.26;t<3.2;t+=.055+Math.random()*.24){
      const strength=near*(.11+Math.random()*.25)*(1-t/3.5);
      rocks.push([t,0],[t+.002,strength],[t+.01,strength*.32],[t+.045,0]);
    }
    layer('bandpass',3200,670,1.7,1.37,direction*.75,rocks);
  }
  tail.onended=()=>mix.disconnect();
  return ()=>{
    const now=ctx.currentTime;
    mix.gain.setTargetAtTime(0,now,.008);
    for(const source of sources)source.stop(now+.05);
  };
}
