/** Grade only active gameplay. Hysteresis keeps GPU reallocations infrequent. */
export class FrameBudget {
  private elapsed = 0;
  private count = 0;
  private cool = 0;
  private stable = 0;
  private automatic = true;
  ratio: number;

  readonly ceiling: number;
  constructor(ceiling: number) { this.ratio = this.ceiling = ceiling; }

  configure(auto: boolean) {
    if (auto === this.automatic) return false;
    this.automatic = auto;
    this.count = this.elapsed = this.stable = 0;
    this.cool = 1;
    return this.change(this.ceiling);
  }

  private change(value: number) {
    if (value === this.ratio) return false;
    this.ratio = value;
    this.cool = 2;
    this.stable = 0;
    return true;
  }

  sample(seconds: number) {
    if (!this.automatic || seconds <= 0 || seconds > 0.4) return false;
    if (this.cool > 0) {
      this.cool -= seconds;
      return false;
    }
    this.count++;
    this.elapsed += seconds;
    if (this.elapsed < 1.5 || this.count < 10) return false;
    const fps = this.count / this.elapsed;
    this.elapsed = this.count = 0;
    this.stable = fps >= 58 ? this.stable + 1 : 0;
    if (fps < 51) {
      const floor = this.ceiling < 1 ? Math.max(this.ceiling * .7, Math.min(this.ceiling,.55)) : .75;
      return this.change(Math.max(floor, this.ratio - (fps < 36 ? 0.25 : 0.125)));
    }
    if (this.stable >= 8) return this.change(Math.min(this.ceiling, this.ratio + 0.125));
    return false;
  }
}
