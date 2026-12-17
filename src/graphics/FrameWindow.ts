// All times come from the pilot clock. A displayed frame supersedes older frames
// even if the browser skipped decoding them. No device clock sync is needed.
export class FrameWindow {
  private pending: number[] = [];
  private slow = 0;
  private fast = 0;
  compact = false;

  available(now: number) {
    if (this.pending.length && now - this.pending[0] >= 900) {
      // Lost frames / background tab. Probe at low resolution until feedback resumes.
      this.pending.length = 0;
      this.compact = true;
      this.fast = 0;
    }
    return this.pending.length < (this.compact ? 2 : 3);
  }

  sent(stamp: number) {
    this.pending.push(stamp);
  }

  displayed(stamp: number, now: number) {
    const i = this.pending.indexOf(stamp);
    if (i < 0) return;
    this.pending.splice(0, i + 1);
    const elapsed = now - stamp;
    this.slow = elapsed > 220 ? this.slow + 1 : 0;
    this.fast = elapsed < 150 ? this.fast + 1 : 0;
    if (this.slow >= 2) this.compact = true;
    if (this.fast >= 12) this.compact = false;
  }
}
