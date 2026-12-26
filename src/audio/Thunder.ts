// A snapped pressure wave and several low reflections. Schedule propagation
// on the audio clock so the rumble follows the bolt even at low frame rates.
export function thunder(ctx:AudioContext,noise:AudioBuffer,output:AudioNode,distance:number,pan:number){
  const arrival=ctx.currentTime+Math.min(6,Math.max(0,distance)/343);
  const near=1/(1+Math.max(0,distance)/620);
  const direction=Math.max(-1,Math.min(1,pan));
  const gain=ctx.createGain();
  gain.gain.value=Math.sqrt(near);
  gain.connect(output);
  const sources:AudioBufferSourceNode[]=[];
  function layer(lag:number,rate:number,hz:number,endHz:number,side:number,peaks:number[]){
    const source=ctx.createBufferSource();
    source.buffer=noise;
    source.loop=true;
    source.playbackRate.value=rate;
    const start=arrival+lag,end=start+peaks[peaks.length-2];
    const filter=ctx.createBiquadFilter();
    filter.type='lowpass';
    filter.Q.value=rate<.7?5:1;
    filter.frequency.setValueAtTime(hz,start);
    filter.frequency.exponentialRampToValueAtTime(endHz,end);
    const level=ctx.createGain();
    level.gain.setValueAtTime(0,start);
    for(let i=0;i<peaks.length;i+=2)level.gain.linearRampToValueAtTime(peaks[i+1],start+peaks[i]);
    const stereo=ctx.createStereoPanner();
    stereo.pan.value=side;
    source.connect(filter).connect(level).connect(stereo).connect(gain);
    source.start(start,Math.random()*noise.duration);
    source.stop(end+.01);
    sources.push(source);
    return source;
  }
  layer(0,1.24,250+near*4100,140,direction,[.004,.94,.022,.62,.049,.25,.066,.71,.11,.29,.27,0]);
  layer(.031,.87,95+near*620,74,direction*.9,[.046,1.2,.17,.47,.23,.85,.55,.21,.64,.49,1.18,0]);
  layer(.39,.49,220,52,-direction*.73,[.1,.36,.41,.86,.75,.18,1.37,.51,1.65,.29,2.69,0]);
  const roll=layer(.075,.32,147,38,direction*.51,[.14,1.29,.52,.63,.73,1.21,1.3,.43,
    1.68,.81,2.2,.34,2.77,.51,3.49,.12,3.95,.28,5.1,0]);
  roll.onended=()=>gain.disconnect();
  return ()=>{
    const now=ctx.currentTime;
    gain.gain.setTargetAtTime(0,now,.008);
    for(const s of sources)s.stop(now+.055);
  };
}
