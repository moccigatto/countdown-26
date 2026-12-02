import { createEngine } from "countdown-engine"
import { imgToPoints } from "./svgparse.ts"

const { renderer, run, math, input, finish } = createEngine()
const { ctx, canvas } = renderer

const trailCount = 500
const trailSpacing = -5
const targetDotCount = 5
const targetDotEndFraction = 0.7
const targetDotRadius = 12
const targetClickRadius = 32
const pathOffsetX = 40
const hoverPathRadius = 32
const mouseFollowRange = 800
const targetApproachRate = 2.5
const hoverApproachRate = 1.3
const hoverStopRate = 5
const finalBlackDelay = 1
const introStartOffsetPx = 120
const introTravelDistancePx = 200
const introSpeedPxPerSecond = 90

const svgImage = new Image()
svgImage.src = "./assets/CURVE.svg"

let points = [];
let distances = []

let posAlongLine = 0;
let velocityAlongLine = 0;
let introRemaining = introTravelDistancePx;
let introStarted = false;
let completedTargetDots = Array(targetDotCount).fill(false);
let visibleTargetDot = -1;
let movingToTargetDot = false;
let completionDelayRemaining = null;
let wormIsBlack = false;

imgToPoints(svgImage, 12).then(pts=>{

  points = pts[0];

  let dist = 0;
  distances.push(0);
  for(let i = 1; i < points.length; i++) {
    dist += math.dist(points[i].x,  points[i].y , points[i-1].x, points[i-1].y);
    distances.push(dist);
  }

})

function getPointAtDistance( d) {
  if(d <= 0) return points[0];
  const lastIndex = points.length - 1;
  const lastDistance = distances[lastIndex];
  if (d >= lastDistance) {
    const end = points[lastIndex];
    if (d === lastDistance) return end;

    // Extend the final tangent for the off-screen intro.
    const previous = points[lastIndex - 1];
    const segmentLength = lastDistance - distances[lastIndex - 1];
    if (segmentLength <= 0) return end;

    const extraDistance = d - lastDistance;
    return {
      x: end.x + (end.x - previous.x) / segmentLength * extraDistance,
      y: end.y + (end.y - previous.y) / segmentLength * extraDistance
    };
  }

  let i = 0;
  while (distances[i] < d) {
    i++;
  }

  if(i == 0)
    return points[0];

  const p1 = points[i - 1];
  const p2 = points[i];
  const d1 = distances[i - 1];
  const d2 = distances[i];
  
  const t = (d - d1) / (d2 - d1);
  return {
    x: math.lerp(p1.x, p2.x, t),
    y: math.lerp(p1.y, p2.y, t)
  };
}

function closestPointOnLine(line, x, y) {
  let best = { x: line[0].x, y: line[0].y, dist: Infinity, index: 0, t: 0 };

  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lenSq)) : 0;
    const px = a.x + t * dx, py = a.y + t * dy;
    const d = (x - px) ** 2 + (y - py) ** 2;
    if (d < best.dist) best = { x: px, y: py, dist: d, index: i, t };
  }

  best.dist = Math.sqrt(best.dist);
  return best;
}

function getTargetDotDistance(index, totalPathDistance) {
  const fraction = index / (targetDotCount - 1);
  return totalPathDistance * targetDotEndFraction * fraction;
}

function getNextAvailableTargetDot() {
  for(let i = targetDotCount - 1; i >= 0; i--) {
    if(!completedTargetDots[i]) return i;
  }

  return -1;
}

function update(dt) {

  const scale = canvas.width/1280 ;
  if(completionDelayRemaining !== null) {
    completionDelayRemaining = Math.max(0, completionDelayRemaining - dt);
    if(completionDelayRemaining === 0) wormIsBlack = true;
  }
  
  if(distances.length > 0 && points.length > 1)
  {
    const totalPathDistance = distances[distances.length - 1];
    if(!introStarted) {
      posAlongLine = totalPathDistance + introStartOffsetPx / scale;
      introStarted = true;
    }
    if(visibleTargetDot === -1) {
      visibleTargetDot = getNextAvailableTargetDot();
    }

    if(introRemaining > 0) {
      const step = Math.min(introRemaining, introSpeedPxPerSecond * dt);
      introRemaining -= step;
      posAlongLine -= step / scale;
      if(introRemaining === 0) {
        posAlongLine = totalPathDistance
          + (introStartOffsetPx - introTravelDistancePx) / scale;
      }
    } else if(completionDelayRemaining !== null || wormIsBlack) {
      velocityAlongLine = 0;
    } else {
      if(input.isDown() && visibleTargetDot !== -1) {
        const target = getPointAtDistance(
          getTargetDotDistance(visibleTargetDot, totalPathDistance)
        );
        const clickX = input.getX() / scale - pathOffsetX;
        const clickY = input.getY() / scale;
        if(math.dist(clickX, clickY, target.x, target.y) <= targetClickRadius) {
          movingToTargetDot = true;
        }
      }

      if(movingToTargetDot) {
        const targetPositionOnLine = getTargetDotDistance(
          visibleTargetDot,
          totalPathDistance
        );
        const distanceToTarget = targetPositionOnLine - posAlongLine;
        const previousPosition = posAlongLine;
        const approach = 1 - Math.exp(-targetApproachRate * dt);
        posAlongLine += distanceToTarget * approach;
        posAlongLine = math.clamp(posAlongLine, 0, totalPathDistance);
        velocityAlongLine = dt > 0
          ? (posAlongLine - previousPosition) / dt
          : 0;

        if(Math.abs((targetPositionOnLine - posAlongLine) * scale) < 2) {
          posAlongLine = targetPositionOnLine;
          velocityAlongLine = 0;
          if(visibleTargetDot === 0) {
            completionDelayRemaining = finalBlackDelay;
          }
          completedTargetDots[visibleTargetDot] = true;
          visibleTargetDot = -1;
          movingToTargetDot = false;
        }
      } else {
        const closestPoint = closestPointOnLine(
          points,
          input.getX() / scale - pathOffsetX,
          input.getY() / scale
        );
        const targetPositionOnLine = math.lerp(
          distances[closestPoint.index],
          distances[closestPoint.index + 1],
          closestPoint.t
        );
        const isHoveringPath = closestPoint.dist * scale <= hoverPathRadius;
        const isPathPointNearWorm =
          Math.abs(targetPositionOnLine - posAlongLine) * scale <= mouseFollowRange;
        if(isHoveringPath && isPathPointNearWorm) {
          const previousPosition = posAlongLine;
          const approach = 1 - Math.exp(-hoverApproachRate * dt);
          posAlongLine += (targetPositionOnLine - posAlongLine) * approach;
          posAlongLine = math.clamp(posAlongLine, 0, totalPathDistance);
          velocityAlongLine = dt > 0
            ? (posAlongLine - previousPosition) / dt
            : 0;
        } else {
          const damping = Math.exp(-hoverStopRate * dt);
          const coastDistance = velocityAlongLine * (1 - damping) / hoverStopRate;
          const nextPosition = posAlongLine + coastDistance;
          posAlongLine = math.clamp(nextPosition, 0, totalPathDistance);
          velocityAlongLine = posAlongLine === nextPosition
            ? velocityAlongLine * damping
            : 0;
        }
      }
    }
  }

  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  if(points.length > 1)
  {
    ctx.beginPath()
    ctx.moveTo((points[0].x + pathOffsetX) * scale, points[0].y * scale)
    for(let i = 1; i < points.length; i++) {
      const pt = points[i]
      ctx.lineTo((pt.x + pathOffsetX) * scale, pt.y * scale)
    }
    ctx.strokeStyle = "black"
    ctx.lineWidth = 5
    ctx.stroke()

    if(visibleTargetDot !== -1 && distances.length > 1) {
      const targetDot = getPointAtDistance(
        getTargetDotDistance(visibleTargetDot, distances[distances.length - 1])
      );
      ctx.beginPath()
      ctx.arc(
        (targetDot.x + pathOffsetX) * scale,
        targetDot.y * scale,
        targetDotRadius * scale,
        0,
        Math.PI * 2
      )
      ctx.fillStyle = "black"
      ctx.fill()
    }

    const spacing = trailSpacing / scale
    ctx.fillStyle = wormIsBlack ? "black" : "red"
    for(let i = 0; i < trailCount; i++) {
      const trailDistance = posAlongLine - spacing * (i + 1)
      if(trailDistance < 0) continue
      const trailPoint = getPointAtDistance(trailDistance)

      ctx.beginPath()
      ctx.arc((trailPoint.x + pathOffsetX) * scale, trailPoint.y * scale, 80, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const point = getPointAtDistance( posAlongLine)
  if(point)
  {
    ctx.beginPath()
    ctx.arc((point.x + pathOffsetX) * scale, point.y * scale, 80, 0, Math.PI * 2)
    ctx.fillStyle = wormIsBlack ? "black" : "red"
    ctx.fill()

    ctx.save()
    ctx.translate((point.x + pathOffsetX) * scale, point.y * scale)
    for(const eyeX of [-10, 10]) {
      ctx.beginPath()
      ctx.arc(eyeX * scale, -12 * scale, 7 * scale, 0, Math.PI * 2)
      ctx.fillStyle = "white"
      ctx.fill()
    }
    ctx.restore()
  }

  if(wormIsBlack) finish()
}

run(update)

