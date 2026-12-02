import { createEngine } from "countdown-engine"
import { imgToPoints } from "./svgparse.ts"

const { renderer, run, math, input } = createEngine()
const { ctx, canvas } = renderer

const trailCount = 245
const trail = Array(trailCount)
const maxTrailSpeed = 1500
const minTrailSpacing = -5
const maxTrailSpacing = -15
const trailSpacingSmoothing = 0
const mouseFollowRange = 800
const introStartOffsetPx = 120
const introTravelDistancePx = 200
const introSpeedPxPerSecond = 90

const svgImage = new Image()
svgImage.src = "./assets/CURVE.svg"

svgImage.onload = () => {
  console.log(svgImage)
}

let points = [];
let distances = []

let posAlongLine = 0;
let velocityAlongLine = 0;
let trailSpacing = minTrailSpacing;
let introRemaining = introTravelDistancePx;
let introStarted = false;

imgToPoints(svgImage, 12).then(pts=>{

  points = pts[0];

  let dist = 0;
  distances.push(0);
  for(let i = 1; i < points.length; i++) {
    dist += math.dist(points[i].x,  points[i].y , points[i-1].x, points[i-1].y);
    distances.push(dist);
  }

  posAlongLine = distances[distances.length - 1];
})

function getPointAtDistance( d) {
  
  if (d <= 0) return points[0];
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

export function closestPointOnLine(line, x, y) {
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

function update(dt) {

  const scale = canvas.width/1280 ;
  
  if(distances.length > 0 && points.length > 1)
  {
    const totalPathDistance = distances[distances.length - 1];
    if(!introStarted) {
      posAlongLine = totalPathDistance + introStartOffsetPx / scale;
      introStarted = true;
    }

    if(introRemaining > 0) {
      const step = Math.min(introRemaining, introSpeedPxPerSecond * dt);
      introRemaining -= step;
      posAlongLine -= step / scale;
      if(introRemaining === 0) {
        posAlongLine = totalPathDistance
          + (introStartOffsetPx - introTravelDistancePx) / scale;
      }
    } else {
      const closestPoint = closestPointOnLine(
        points,
        input.getX()/scale, 
        input.getY()/scale);
      const targetPositionOnLine = math.lerp(
        distances[closestPoint.index],
        distances[closestPoint.index + 1],
        closestPoint.t
      );

      if(Math.abs(targetPositionOnLine - posAlongLine) * scale <= mouseFollowRange) {
        const force = (targetPositionOnLine - posAlongLine) * 10;
        velocityAlongLine += force * dt;
      }

      velocityAlongLine *= 0.95; // damping  
      posAlongLine += velocityAlongLine * dt;
      posAlongLine = math.clamp(posAlongLine, 0, totalPathDistance);
    }
  }

  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  if(points.length > 1)
  {
    ctx.beginPath()
    ctx.moveTo(points[0].x * scale, points[0].y * scale)
    for(let i = 1; i < points.length; i++) {
      const pt = points[i]
      ctx.lineTo(pt.x * scale, pt.y * scale)
    }
    ctx.strokeStyle = "white"
    ctx.lineWidth = 5
    ctx.stroke()

    const speed = Math.abs(velocityAlongLine) * scale
    const targetSpacing = math.mapClamped(
      speed,
      0,
      maxTrailSpeed,
      minTrailSpacing,
      maxTrailSpacing
    )
    trailSpacing = math.lerp(
      trailSpacing,
      targetSpacing,
      1 - Math.exp(-trailSpacingSmoothing * dt)
    )
    const spacing = trailSpacing / scale
    for(let i = 0; i < trailCount; i++) {
      const trailDistance = posAlongLine - spacing * (i + 1)
      trail[i] = trailDistance >= 0
        ? getPointAtDistance(trailDistance)
        : undefined
    }

    ctx.fillStyle = "red"
    for(let i = trailCount - 1; i >= 0; i--) {
      const trailPoint = trail[i]
      if(!trailPoint) continue

      ctx.beginPath()
      ctx.arc(trailPoint.x * scale, trailPoint.y * scale, 64, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const point = getPointAtDistance( posAlongLine)
  if(point)
  {
    ctx.beginPath()
    ctx.arc(point.x * scale, point.y * scale, 64, 0, Math.PI * 2)
    ctx.fillStyle = "red"
    ctx.fill()
  }
}

run(update)


