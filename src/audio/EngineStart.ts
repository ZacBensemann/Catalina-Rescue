// One mono cue per context. The starter needs no scheduling from the render loop
// while the first scene is compiling. Its highest harmonic is below 3 kHz.
const cues = new WeakMap<AudioContext, AudioBuffer>();

function makeCue(ctx: AudioContext) {
  const rate = 24000, tau = 2 * Math.PI;
  const buffer = ctx.createBuffer(1, rate * 1.8, rate);
  const samples = buffer.getChannelData(0);
  function rise(t: number, from: number, to: number) {
    const x = Math.min(1, Math.max(0, (t - from) / (to - from)));
    return x * x * (3 - 2 * x);
  }
  let motor = 0, shaft = 0, seed = 1987, hiss = 0, rumble = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    hiss += .42 * (seed / 2147483648 - 1 - hiss);
    rumble += .075 * (hiss - rumble);

    // Inertia starter spins up, dips under compression, then disengages.
    motor += tau / rate * (95 + 235 * (1 - Math.exp(-4 * t))
      - 78 * rise(t, .52, .65) + 6 * Math.sin(41 * t));
    const whirr = rise(t, 0, .085) * (1 - rise(t, .61, .98))
      * (.035 * Math.sin(motor) + .019 * Math.sin(2 * motor)
         + .012 * Math.sin(5 * motor) + .097 * (hiss - rumble));

    // Two missed starts followed by sustained firing. Short, pitched exhaust
    // transients keep the first few strokes audible on small speakers.
    let cough = 0;
    for (const at of [.53, .72, .85]) {
      const age = t - at;
      if (age >= 0 && age < .18) {
        cough += rise(age, 0, .005) * Math.exp(-28 * age)
          * (.19 * Math.sin(tau * (98 - 180 * age) * age) + .42 * hiss);
      }
    }
    const rev = rise(t, .79, 1.55);
    shaft += tau / rate * (19 + 69 * rev + 1.7 * Math.sin(31 * t));
    const chop = .8 + .2 * Math.sin(shaft / 3);
    const running = rise(t, .82, 1.12) * (1 - rise(t, 1.38, 1.8)) * chop
      * (.094 * Math.sin(shaft / 2) + .125 * Math.sin(shaft)
         + .061 * Math.sin(2 * shaft) + .032 * Math.sin(4 * shaft)
         + .23 * rumble + .053 * hiss);
    samples[i] = whirr + cough + running;
  }
  return buffer;
}

export function startEngine(ctx: AudioContext, output: GainNode): () => void {
  const buffer = cues.get(ctx) ?? makeCue(ctx);
  cues.set(ctx, buffer);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(output);
  const release = () => {
    source.onended = null;
    source.disconnect();
  };
  source.onended = release;
  source.start();
  return () => {
    if (!source.onended) return;
    source.stop();
    release();
  };
}
