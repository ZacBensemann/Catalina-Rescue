/** Grade only active gameplay. Hysteresis keeps GPU reallocations infrequent. */
export class FrameBudget {
  private elapsed = 0;
  private count = 0;
  private longFrames = 0;
  private lastLongFrame = 0;
  private previousStutter = false;
  private cool = 0;
  private stable = 0;
  private automatic = true;
  // Defer expensive passes before taking the scene below its normal scale.
  private pressure = 0;
  private readonly initialRatio: number;
  get allowBloom(){return this.pressure===0;}
  get allowShadows(){return this.pressure<2;}
  get allowEffects(){return this.pressure<3;}
  ratio: number;

  readonly ceiling: number;
  constructor(ceiling: number, pixels = 0) {
    this.ceiling=ceiling;
    // Avoid allocating several 4K half-float render targets before the
    // first useful timing sample. Fast devices can climb back to full scale.
    this.initialRatio=pixels>0?Math.min(ceiling, Math.sqrt(2304000 / pixels)):ceiling;
    this.ratio=this.initialRatio;
  }

  configure(auto: boolean) {
    if (auto === this.automatic) return false;
    this.automatic = auto;
    this.beginFlight();
    return this.change(auto ? this.initialRatio : this.ceiling,0);
  }

  /** Keep the current render settings while the new scene settles for one second. */
  beginFlight(): void {
    this.count = this.elapsed = this.stable = 0;
    this.longFrames = this.lastLongFrame = 0;
    this.previousStutter = false;
    this.cool = 1;
  }

  private change(value: number, pressure=this.pressure) {
    if (value === this.ratio && pressure===this.pressure) return false;
    this.pressure=pressure;
    this.ratio = value;
    this.cool = 2;
    this.stable = 0;
    return true;
  }

  sample(seconds: number) {
    if (!this.automatic || !Number.isFinite(seconds) || seconds <= 0 || seconds > 0.4) return false;
    if (this.cool > 0) {
      this.cool -= seconds;
      return false;
    }
    this.count++;
    this.elapsed += seconds;
    if (seconds > .05) {
      this.longFrames++;
      this.lastLongFrame = seconds;
    }
    if (this.elapsed < 1.5 || this.count < 10) return false;
    const fps = this.count / this.elapsed;
    // One shader compilation can spoil an otherwise fluid window. Never
    // excuse adjacent stutters or count a filtered average toward recovery.
    const isolated = this.longFrames === 1 && !this.previousStutter &&
      (this.count - 1) / (this.elapsed - this.lastLongFrame) >= 58;
    this.previousStutter = this.longFrames > 0;
    this.elapsed = this.count = this.longFrames = this.lastLongFrame = 0;
    // Reallocating all render targets costs several frames. After three
    // smooth seconds, confirm a modest slowdown for one more window before
    // paying that cost. Never delay a serious drop or a second bad sample.
    const confirm = this.stable >= 2 && fps >= 49.99 && fps < 56;
    this.stable = fps >= 58 ? this.stable + 1 : 0;
    if (confirm) return false;
    const floor=this.ceiling < 1 ? Math.max(this.ceiling * .7, Math.min(this.ceiling,.55)) : .75;
    if (fps < 56 && !isolated) {
      if(this.ratio>floor)return this.change(Math.max(floor, this.ratio - (fps < 40 ? .25 : .125)));
      if(this.pressure<3)return this.change(this.ratio,this.pressure+1);
      // Last resort for sustained slow frames. Never increase scale under load.
      if(this.ratio>.5)return this.change(Math.max(.5,this.ratio-.125));
    }
    if (this.stable >= 8) {
      if(this.ratio<floor)return this.change(Math.min(floor,this.ratio+.125));
      if(this.pressure)return this.change(Math.min(this.ceiling,this.ratio+.125),this.pressure-1);
      return this.change(Math.min(this.ceiling, this.ratio + .125));
    }
    return false;
  }
}
