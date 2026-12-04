import { createEngine } from "countdown-engine"
import { imgToPoints } from "./svgparse.ts"
import { createWhiteTransition } from "../issey-sequence-0/sequence-transition.js"

const { renderer, run, math, input, finish, audio, pixelRatio } = createEngine()
const finishWithFade = createWhiteTransition(finish)
const { ctx, canvas } = renderer

const sceneWidth = 1280
const sceneHeight = 720
const contentZoom = 0.7

const trailCount = 300
const trailSpacing = -5
const targetDotCount = 5
const targetDotEndFraction = 0.7
const targetDotRadius = 12
const targetClickRadius = 32
const pathOffsetX = 40
const hoverPathRadius = 32
const cursorStopProximityPx = 160
const autoSpeedPxPerSecond = 90
const targetRushSpeedPxPerSecond = 1200
const speedNoiseIntervalSeconds = 0.16
const minimumSpeedMultiplier = 0.4
const speedMultiplierRange = 1.2
const minTargetRushDurationSeconds = 0.2
const maxTargetRushDurationSeconds = 0.8
const hoverStopRate = 5
const pressedTargetDotDelaySeconds = 1.5
const finalPointDelaySeconds = 2
const shrinkDurationSeconds = 1
const wormBaseRadius = 35
const introStartOffsetPx = 120
const firstTargetDelaySeconds = 5

const svgImage = new Image()
svgImage.src = "./assets/CURVE.svg"
const eatSound = await audio.load("assets/eat.wav")

let points = [];
let distances = []

let posAlongLine = 0;
let velocityAlongLine = 0;
let wormDirection = -1;
let introStarted = false;
let completedTargetDots = Array(targetDotCount).fill(false);
let visibleTargetDot = -1;
let targetDotDelayRemaining = firstTargetDelaySeconds;
let pressedTargetDots = [];
let pointerWasDown = false;
let movingToTargetDot = false;
let movingTargetDistance = null;
let movingTargetStartDistance = null;
let movingTargetElapsed = 0;
let movingTargetDuration = 0;
let movingTargetDotIndex = -1;
let completionDelayRemaining = null;
let wormShrinking = false;
let wormShrinkElapsed = 0;
let rushEyeScale = 1;
let speedNoiseElapsed = 10
let previousSpeedMultiplier = 3
let nextSpeedMultiplier = 3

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

function updateSpeedMultiplier(dt) {
  speedNoiseElapsed += dt
  while(speedNoiseElapsed >= speedNoiseIntervalSeconds) {
    speedNoiseElapsed -= speedNoiseIntervalSeconds
    previousSpeedMultiplier = nextSpeedMultiplier
    nextSpeedMultiplier = minimumSpeedMultiplier
      + Math.random() * speedMultiplierRange
  }

  const progress = speedNoiseElapsed / speedNoiseIntervalSeconds
  const easedProgress = progress * progress * (3 - 2 * progress)
  return math.lerp(previousSpeedMultiplier, nextSpeedMultiplier, easedProgress)
}

function update(dt) {
  const sceneScale = Math.min(canvas.width / sceneWidth, canvas.height / sceneHeight)
  const offsetX = (canvas.width - sceneWidth * sceneScale) / 2
  const offsetY = (canvas.height - sceneHeight * sceneScale) / 2
  const scale = sceneScale * contentZoom
  const contentOffsetX = offsetX + sceneWidth * (sceneScale - scale) / 2
  const contentOffsetY = offsetY + sceneHeight * (sceneScale - scale) / 2
  const pointerX = (input.getX() - contentOffsetX) / scale
  const pointerY = (input.getY() - contentOffsetY) / scale
  const clickRadius = Math.max(targetClickRadius, 22 * pixelRatio / scale)
  const speedMultiplier = updateSpeedMultiplier(Math.max(dt, 0))
  const pointerDown = input.isDown();
  const pointerPressed = pointerDown && !pointerWasDown;
  pointerWasDown = pointerDown;

  if(completionDelayRemaining !== null) {
    completionDelayRemaining = Math.max(0, completionDelayRemaining - dt);
    if(completionDelayRemaining === 0) {
      completionDelayRemaining = null;
      wormShrinking = true;
    }
  }
  if(wormShrinking) {
    wormShrinkElapsed = Math.min(
      shrinkDurationSeconds,
      wormShrinkElapsed + Math.max(dt, 0)
    );
  }

  for(const dot of pressedTargetDots) {
    if(dot.remaining <= dt) {
      eatSound.play({ rate: 0.75 + Math.random() * 0.4 })
    }
  }
  pressedTargetDots = pressedTargetDots
    .map(dot => ({ ...dot, remaining: dot.remaining - dt }))
    .filter(dot => dot.remaining > 0);

  targetDotDelayRemaining = Math.max(0, targetDotDelayRemaining - dt);
  
  if(distances.length > 0 && points.length > 1)
  {
    const totalPathDistance = distances[distances.length - 1];
    if(!introStarted) {
      posAlongLine = totalPathDistance + introStartOffsetPx / scale;
      introStarted = true;
    }
    if(targetDotDelayRemaining === 0 && visibleTargetDot === -1) {
      visibleTargetDot = getNextAvailableTargetDot();
    }

    const closestPoint = closestPointOnLine(
      points,
      pointerX - pathOffsetX,
      pointerY
    );
    const isHoveringPath = closestPoint.dist * scale <= hoverPathRadius;
    const cursorPathPosition = math.lerp(
      distances[closestPoint.index],
      distances[closestPoint.index + 1],
      closestPoint.t
    );
    const isCursorNearWorm =
      Math.abs(cursorPathPosition - posAlongLine) * scale <= cursorStopProximityPx;

    if(pointerPressed && visibleTargetDot !== -1) {
      const clickedTargetDot = visibleTargetDot;
      const target = getPointAtDistance(
        getTargetDotDistance(clickedTargetDot, totalPathDistance)
      );
      const clickX = pointerX - pathOffsetX;
      const clickY = pointerY;
      if(math.dist(clickX, clickY, target.x, target.y) <= clickRadius) {
        completedTargetDots[clickedTargetDot] = true;
        pressedTargetDots.push({
          index: clickedTargetDot,
          remaining: pressedTargetDotDelaySeconds
        });
        movingTargetDotIndex = clickedTargetDot;
        movingTargetDistance = getTargetDotDistance(clickedTargetDot, totalPathDistance);
        movingTargetStartDistance = posAlongLine;
        movingTargetElapsed = 0;
        movingTargetDuration = math.clamp(
          Math.abs(movingTargetDistance - posAlongLine) * scale / targetRushSpeedPxPerSecond,
          minTargetRushDurationSeconds,
          maxTargetRushDurationSeconds
        );
        movingToTargetDot = true;
        wormDirection = movingTargetDistance >= posAlongLine ? 1 : -1;
        visibleTargetDot = getNextAvailableTargetDot();
      }
    }

    if(completionDelayRemaining !== null || wormShrinking) {
      velocityAlongLine = 0;
    } else if(movingToTargetDot) {
      const previousPosition = posAlongLine;
      movingTargetElapsed = Math.min(
        movingTargetDuration,
        movingTargetElapsed + Math.max(dt, 0) * speedMultiplier
      );
      const progress = movingTargetDuration > 0
        ? movingTargetElapsed / movingTargetDuration
        : 1;
      const rushDistance = movingTargetDistance - movingTargetStartDistance;
      const rushDirection = Math.sign(rushDistance) || wormDirection;
      const distancePx = Math.abs(rushDistance) * scale;
      const finalSlope = distancePx > 0
        ? Math.min(3, autoSpeedPxPerSecond * movingTargetDuration / distancePx)
        : 0;
      const easedProgress =
        (finalSlope - 2) * progress ** 3
        + (3 - finalSlope) * progress ** 2;
      posAlongLine = math.lerp(
        movingTargetStartDistance,
        movingTargetDistance,
        easedProgress
      );
      posAlongLine = math.clamp(posAlongLine, 0, totalPathDistance);
      velocityAlongLine = dt > 0
        ? (posAlongLine - previousPosition) / dt
        : 0;

      if(movingTargetElapsed >= movingTargetDuration) {
        posAlongLine = movingTargetDistance;
        velocityAlongLine = rushDirection
          * autoSpeedPxPerSecond
          * speedMultiplier
          / scale;
        movingToTargetDot = false;
        if(movingTargetDotIndex === 0) {
          completionDelayRemaining = finalPointDelaySeconds;
        }
        movingTargetDistance = null;
        movingTargetDotIndex = -1;
      }
    } else {
      const shouldStop = isHoveringPath && isCursorNearWorm;
      const targetVelocity = shouldStop
        ? 0
        : wormDirection * autoSpeedPxPerSecond * speedMultiplier / scale;
      const approach = 1 - Math.exp(-hoverStopRate * dt);
      velocityAlongLine += (targetVelocity - velocityAlongLine) * approach;
      posAlongLine += velocityAlongLine * dt;

      if(posAlongLine <= 0 && wormDirection < 0) {
        posAlongLine = 0;
        wormDirection = 1;
        velocityAlongLine = 0;
      } else if(posAlongLine >= totalPathDistance && wormDirection > 0) {
        posAlongLine = totalPathDistance;
        wormDirection = -1;
        velocityAlongLine = 0;
      }
    }
  }

  const targetEyeScale = movingToTargetDot ? 1.6 : 1
  rushEyeScale += (targetEyeScale - rushEyeScale) * (1 - Math.exp(-10 * dt))

  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.save()
  ctx.translate(contentOffsetX, contentOffsetY)
  const wormShrinkScale = wormShrinking
    ? 1 - wormShrinkElapsed / shrinkDurationSeconds
    : 1
  const wormRadius = wormBaseRadius * wormShrinkScale

  if(points.length > 1)
  {
    ctx.beginPath()
    ctx.moveTo((points[0].x + pathOffsetX) * scale, points[0].y * scale)
    for(let i = 1; i < points.length; i++) {
      const pt = points[i]
      ctx.lineTo((pt.x + pathOffsetX) * scale, pt.y * scale)
    }
    ctx.strokeStyle = "white"
    ctx.lineWidth = 5*scale
    ctx.stroke()

    const targetDotsToDraw = pressedTargetDots.map(dot => dot.index);
    if(visibleTargetDot !== -1) targetDotsToDraw.push(visibleTargetDot);
    for(const targetDotIndex of targetDotsToDraw) {
      const targetDot = getPointAtDistance(
        getTargetDotDistance(targetDotIndex, distances[distances.length - 1])
      );
      ctx.beginPath()
      ctx.arc(
        (targetDot.x + pathOffsetX) * scale,
        targetDot.y * scale,
        Math.max(targetDotRadius * scale, 10 * pixelRatio),
        0,
        Math.PI * 2
      )
      ctx.fillStyle = "black"
      ctx.fill()
    }

    const spacing = trailSpacing / scale
    ctx.fillStyle = "red"
    for(let i = 0; i < trailCount; i++) {
      const trailDistance = posAlongLine - spacing * (i + 1)
      if(trailDistance < 0) continue
      const trailPoint = getPointAtDistance(trailDistance)

      ctx.beginPath()
      ctx.arc(
        (trailPoint.x + pathOffsetX) * scale,
        trailPoint.y * scale,
        wormRadius * scale,
        0,
        Math.PI * 2
      )
      ctx.fill()
    }
  }

  const point = getPointAtDistance( posAlongLine)
  if(point)
  {
    // ctx.beginPath()
    // ctx.arc(
    //   (point.x + pathOffsetX) * scale,
    //   point.y * scale,
    //   wormRadius*scale,
    //   0,
    //   Math.PI * 2
    // )
    // ctx.fillStyle = "red"
    // ctx.fill()

    ctx.save()
    ctx.translate((point.x + pathOffsetX) * scale, point.y * scale)
    const eyeScale = rushEyeScale * wormShrinkScale
    for(const eyeX of [-10, 10]) {
      ctx.beginPath()
      ctx.arc(
        eyeX * scale,
        -12 * scale,
        7 * scale * eyeScale,
        0,
        Math.PI * 2
      )
      ctx.fillStyle = "white"
      ctx.fill()
    }
    ctx.restore()
  }

  ctx.restore()
  if(wormShrinking && wormShrinkElapsed >= shrinkDurationSeconds) finishWithFade()
}

run(update)

