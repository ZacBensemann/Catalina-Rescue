type Confirmation = 'cover' | 'attack' | 'regroup' | 'defend' | 'auto';
export type RadioEvent = Confirmation | 'hit' | 'kill' | 'six' | 'tracking' | 'loss';
type Call = RadioEvent | 'patrol';
type Clips = Record<Call, readonly (readonly number[])[]>;

const confirmations: Record<Confirmation, number> = { cover: 2, attack: 2, regroup: 2, defend: 2, auto: 2 };
const priority: Record<Call, number> = {
  ...confirmations, patrol: 0, tracking: 1, loss: 3, hit: 4, six: 5, kill: 6,
};
const spacing: Record<Call, number> = { ...confirmations, patrol: 16, tracking: 21, loss: 12, hit: 10, six: 13, kill: 4 };

// Fetch in the lobby, before an offline sortie. Delay decompression until a
// flight needs radio. Both the voices and their squelch share the same track.
let sprite: { clips: Clips; bytes: Promise<ArrayBuffer | undefined> } | undefined;
export function prepareRadio(url: string, clips: Clips) {
  const bytes = fetch(url)
    .then(response => response.ok ? response.arrayBuffer() : undefined)
    .catch(() => undefined);
  sprite = { clips, bytes };
  return bytes;
}

export class RadioChatter {
  private active?: AudioBufferSourceNode;
  private pending?: RadioEvent;
  private expires = 0;
  private next = 0;
  private patrol = 0;
  private ready: Partial<Record<Call, number>> = {};
  private last: Partial<Record<Call, number>> = {};
  private readonly ctx: AudioContext;
  private readonly bus: GainNode;
  private readonly clips?: Clips;
  private buffer?: AudioBuffer;

  constructor(ctx: AudioContext, output: GainNode) {
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.connect(output);
    this.clips = sprite?.clips;
    // decodeAudioData takes ownership of the bytes. Preserve the original
    // in case another audio context needs the same sprite offline.
    sprite?.bytes.then(async data => {
      if (data) this.buffer = await ctx.decodeAudioData(data.slice(0));
    }).catch(() => { /* An unsupported codec leaves radio silent. */ });
  }

  update(event?: RadioEvent, volume = 1) {
    // The master bus already applies the slider, including during a clip.
    if (volume <= 0 || this.ctx.state !== 'running' || globalThis.document?.hidden) {
      this.stop();
      return;
    }
    const now = this.ctx.currentTime;
    if (!this.patrol) this.patrol = now + 4 + Math.random() * 4;
    if (this.pending && now > this.expires) this.pending = undefined;
    // Keep one fresh report. A kill can supersede an unspoken sighting.
    if (event && now >= (this.ready[event] ?? 0) &&
        (!this.pending || priority[event] > priority[this.pending] ||
         (event in confirmations && this.pending in confirmations))) {
      this.pending = event;
      this.expires = now + (event === 'kill' ? 3.5 : event in confirmations ? 2 : 1.8);
    }
    if (!this.buffer || this.active || now < this.next || (!this.pending && now < this.patrol)) return;
    const call = this.pending ?? 'patrol';
    this.pending = undefined;
    this.patrol = now + 16 + Math.random() * 15;
    const options = this.clips?.[call];
    if (!options?.length) return;
    const previous = options.length > 1 ? this.last[call] : undefined;
    let index = Math.floor(Math.random() * (options.length - (previous === undefined ? 0 : 1)));
    if (previous !== undefined && index >= previous) index++;
    const [start, length] = options[index];
    if (!Number.isFinite(start) || !Number.isFinite(length) || start < 0 ||
        length <= 0 || start >= this.buffer.duration) return;
    this.last[call] = index;
    this.ready[call] = now + spacing[call];
    this.bus.gain.value = call === 'patrol' ? .65 : 1;
    const source = this.active = this.ctx.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.bus);
    source.onended = () => {
      source.disconnect();
      if (this.active !== source) return;
      this.active = undefined;
      this.next = this.ctx.currentTime + 1.1;
    };
    source.start(now, start, Math.min(length, this.buffer.duration - start));
  }

  stop() {
    this.pending = undefined;
    this.patrol = 0;
    if (!this.active) return;
    const source = this.active;
    this.active = undefined;
    source.onended = null;
    source.stop();
    source.disconnect();
  }
}
