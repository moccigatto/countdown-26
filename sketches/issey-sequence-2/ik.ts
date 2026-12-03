type Vec2 = { x: number; y: number };

// Two-bone analytic IK (law of cosines).
// bend: 1 or -1 to pick which side the knee bends.
export function solveLeg(
  hip: Vec2,
  target: Vec2,
  l1: number,
  l2: number,
  bend: 1 | -1 = 1
): { knee: Vec2; foot: Vec2 } {
  const dx = target.x - hip.x, dy = target.y - hip.y;
  const d = Math.min(Math.max(Math.hypot(dx, dy), Math.abs(l1 - l2) + 1e-6), l1 + l2 - 1e-6);
  const base = Math.atan2(dy, dx);
  const a = Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d));
  const kneeAngle = base - bend * a;

  const knee: Vec2 = { x: hip.x + Math.cos(kneeAngle) * l1, y: hip.y + Math.sin(kneeAngle) * l1 };
  const foot: Vec2 = { x: hip.x + Math.cos(base) * d, y: hip.y + Math.sin(base) * d };
  return { knee, foot };
}