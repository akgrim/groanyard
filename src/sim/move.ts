/* Player movement feel, in the deterministic sim so host, client prediction and tests agree to the bit.
   The velocity eases toward the stick input instead of jumping: about 80 ms to full speed, about 70 ms to a stop. */
export const MOVE_ACCEL_S = 0.08;   // seconds from standing still to full speed (tweak here; 0.06-0.10 feels right)
export const MOVE_DECEL_S = 0.07;   // seconds from full speed to standing still
export const MOVE_TURN_BOOST = 1.5; // reversing / sharp turns ramp this much faster, so changing direction never feels floaty

/** One tick of velocity easing toward (tx, ty). `speed` is the full speed the input maps to this tick. */
export function stepVelocity(vx: number, vy: number, tx: number, ty: number, speed: number, dt: number): [number, number] {
  const dx = tx - vx, dy = ty - vy, dl = Math.hypot(dx, dy);
  if (dl < 1e-6) return [tx, ty];
  const speeding = Math.hypot(tx, ty) >= Math.hypot(vx, vy) - 1e-6;
  // dot of current and wanted direction: < 0.5 means a sharp turn or reversal
  const cm = Math.hypot(vx, vy), tm = Math.hypot(tx, ty);
  const sharp = cm > 1 && tm > 1 && (vx * tx + vy * ty) / (cm * tm) < 0.5;
  const rate = speed / Math.max(0.01, speeding ? MOVE_ACCEL_S : MOVE_DECEL_S) * (sharp ? MOVE_TURN_BOOST : 1);
  const step = rate * dt;
  if (dl <= step) return [tx, ty];
  return [vx + dx / dl * step, vy + dy / dl * step];
}

export const STICK_DEADZONE = 0.08; // fraction of full stick travel ignored around the centre
export const STICK_CURVE = 1.15;    // >1 = finer control near the centre; 1 = linear
/** Shape a stick vector (length 0..1): small deadzone, then a gentle response curve; direction is untouched. */
export function shapeStick(x: number, y: number): [number, number] {
  const m = Math.hypot(x, y); if (m <= STICK_DEADZONE) return [0, 0];
  const t = Math.min(1, (m - STICK_DEADZONE) / (1 - STICK_DEADZONE)), out = Math.pow(t, STICK_CURVE);
  return [x / m * out, y / m * out];
}
