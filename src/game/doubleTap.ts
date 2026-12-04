/* Double-tap detector: the second press within `ms` of the first fires once, then it re-arms. */
export const DOUBLE_TAP_MS = 320;
export class DoubleTap {
  private last = -1e9;
  constructor(private ms = DOUBLE_TAP_MS) {}
  /** Record a press at time `t` (ms). Returns true when it completes a double tap. */
  tap(t: number): boolean {
    if (t - this.last <= this.ms) { this.last = -1e9; return true; }
    this.last = t; return false;
  }
  reset() { this.last = -1e9; }
}
