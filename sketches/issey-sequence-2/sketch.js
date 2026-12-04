import { createEngine } from "countdown-engine"
import { solveLeg } from "./ik.ts"
import { createWhiteTransition } from "../issey-sequence-0/sequence-transition.js"

const { renderer, input, run, math, finish, audio, pixelRatio } = createEngine()
const finishWithFade = createWhiteTransition(finish)
const { ctx, canvas } = renderer

const sceneWidth = 1280
const sceneHeight = 720
const contentZoom = 0.5
const notchCount = 10
const circleRadius = 120
const maximumWeight = 5
const finalAnimationDuration = 1.8
const finishDelayDuration = 2
const throwReleaseProgress = 0.55
const throwFlightDuration = 0.4
const handReleaseDistance = 150
const armFollowSpeedPxPerSecond = 900
const armUpperLength = 180
const armLowerLength = 200
let addedCircleCount = 0
let mouseAnchorY
let circleAnchorY
let currentY
let previousMouseY
let pressStartX
let pressStartY
let isDragging = false
let progress = 0;
let speed = 0;
let finalAnimationStarted = false
let finalAnimationElapsed = 0
let finishDelayElapsed = 0
let throwReleasePosition
let handPosition
let handReleasePosition
let handsReleased = false
let handsReleasedAtProgress = 0
let previousProgress = progress
let gaspCooldown = 0

const svgObject = new Image()
svgObject.src = new URL("./assets/Frame 3.svg", import.meta.url).href
const svgObjectX = sceneWidth * 0.75
const svgObjectY = sceneHeight / 2
const svgObjectScale = 1
const gaspSounds = await Promise.all([
  audio.load("assets/gasp1.wav"),
  audio.load("assets/gasp2.wav")
])
const dumbellSound = await audio.load("assets/829195__j1987__dumbell.wav")

function drawCircle(x, y, radius) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fillStyle = "red"
  ctx.strokeStyle = "white"
  ctx.lineWidth = 4
  ctx.fill()
  ctx.stroke()
}

function easeFastSlowFast(value) {
  if(value <= 0.5) return 0.5 * (1 - (1 - 2 * value) ** 4)
  return 0.5 + 0.5 * (2 * value - 1) ** 4
}

function smootherStep(value) {
  const t = Math.max(0, Math.min(1, value))
  return t ** 3 * (t * (t * 6 - 15) + 10)
}

function cubicBezierPoint(start, control1, control2, end, t) {
  const inverse = 1 - t
  return {
    x: inverse ** 3 * start.x
      + 3 * inverse ** 2 * t * control1.x
      + 3 * inverse * t ** 2 * control2.x
      + t ** 3 * end.x,
    y: inverse ** 3 * start.y
      + 3 * inverse ** 2 * t * control1.y
      + 3 * inverse * t ** 2 * control2.y
      + t ** 3 * end.y
  }
}

function update(deltaTime) {
  const scale = Math.min(canvas.width / sceneWidth, canvas.height / sceneHeight)
  const offsetX = (canvas.width - sceneWidth * scale) / 2
  const offsetY = (canvas.height - sceneHeight * scale) / 2
  const pointerX = (input.getX() - offsetX) / scale
  const pointerY = (input.getY() - offsetY) / scale
  const scenePointerX = (pointerX - sceneWidth / 2) / contentZoom + sceneWidth / 2
  const scenePointerY = (pointerY - sceneHeight / 2) / contentZoom + sceneHeight / 2
  const travelRange = sceneHeight / 5
  const top = (sceneHeight - travelRange) / 2
  const notchSpacing = travelRange / notchCount
  const centerY = sceneHeight / 2
  const mouseY = input.hasStarted() ? scenePointerY : centerY

  if(currentY === undefined) {
    mouseAnchorY = mouseY
    circleAnchorY = currentY = centerY
  }

  if(input.isDown() && !finalAnimationStarted) {
    mouseAnchorY = mouseY
    circleAnchorY = currentY
    pressStartX = scenePointerX
    pressStartY = mouseY
    isDragging = false
  }

  if((input.isPressed() || input.isUp()) && !finalAnimationStarted) {
    const dragDistance = Math.hypot(
      scenePointerX - pressStartX,
      mouseY - pressStartY
    )
    if(dragDistance >= 8 * pixelRatio / (scale * contentZoom)) isDragging = true
  }
  if(input.isUp() && !isDragging && addedCircleCount < maximumWeight) {
    addedCircleCount++
    dumbellSound.play({ rate: 0.75 + Math.random() * 0.4 })
    if(addedCircleCount === maximumWeight) {
      finalAnimationStarted = true
      progress = 0
      speed = 0
    }
  }

  if(!finalAnimationStarted) {
    const targetY = circleAnchorY + (mouseY - mouseAnchorY) * 0.5 ** addedCircleCount
    const constrainedY = Math.max(top, Math.min(targetY, top + travelRange))
    const progressSensitivity = 0.1 / Math.max(addedCircleCount, 1)

    if(input.hasStarted() && previousMouseY !== undefined && mouseY < previousMouseY) {
      speed += 10 * deltaTime * progressSensitivity
    }
    else {
      speed -= 10 * deltaTime
    }
    if(input.hasStarted()) previousMouseY = mouseY
    progress += speed * deltaTime
    progress = math.clamp(progress, 0, 1)
    if(progress === 0 || progress === 1) speed = 0
    currentY = constrainedY
  } else {
    const nextElapsed = finalAnimationElapsed + Math.max(deltaTime, 0)
    finishDelayElapsed += Math.max(0, nextElapsed - finalAnimationDuration)
    finalAnimationElapsed = Math.min(nextElapsed, finalAnimationDuration)
    if(finishDelayElapsed >= finishDelayDuration) finishWithFade()
  }

  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.save()
  ctx.translate(offsetX, offsetY)
  ctx.scale(scale, scale)
  ctx.translate(sceneWidth / 2, sceneHeight / 2)
  ctx.scale(contentZoom, contentZoom)
  ctx.translate(-sceneWidth / 2, -sceneHeight / 2)

  ctx.strokeStyle = "black"
  ctx.lineWidth = 50

  const legLengthMin = 150
  const legLengthMax = 500
  const animationProgress = finalAnimationStarted
    ? math.clamp(finalAnimationElapsed / finalAnimationDuration, 0, 1)
    : 0
  const easedAnimationProgress = easeFastSlowFast(animationProgress)
  if(finalAnimationStarted) progress = easedAnimationProgress
  gaspCooldown = Math.max(0, gaspCooldown - Math.max(deltaTime, 0))
  if(progress !== previousProgress && gaspCooldown === 0) {
    gaspSounds[Math.floor(Math.random() * gaspSounds.length)].play({
      rate: 0.95 + Math.random() * 0.1
    })
    gaspCooldown = 3
  }
  previousProgress = progress
  const currentLegLength = math.lerp(legLengthMin, legLengthMax, progress)
  const waist = {
    x: math.lerp(30, -35, easedAnimationProgress),
    y: -currentLegLength + math.lerp(0, 370, easedAnimationProgress)
  }
  const curveControl1 = {
    x: waist.x + math.lerp(-20, 80, easedAnimationProgress),
    y: waist.y + math.lerp(-200 / 3, -180, easedAnimationProgress)
  }
  const curveControl2 = {
    x: waist.x + math.lerp(-190 / 3, -50, easedAnimationProgress),
    y: waist.y + math.lerp(-200, -160, easedAnimationProgress)
  }
  const head = {
    x: waist.x + math.lerp(-130, -150, easedAnimationProgress),
    y: waist.y + math.lerp(-200, -160, easedAnimationProgress)
  }
  const attachedWeight = { x: head.x + 50, y: head.y - 100 }
  const armPreparationProgress = finalAnimationStarted
    ? smootherStep(math.clamp(animationProgress / throwReleaseProgress, 0, 1))
    : 0
  const armTarget = {
    x: attachedWeight.x + 70 * armPreparationProgress,
    y: attachedWeight.y - 40 * armPreparationProgress
  }
  if(finalAnimationStarted
    && animationProgress >= throwReleaseProgress
    && throwReleasePosition === undefined) {
    throwReleasePosition = { x: armTarget.x, y: armTarget.y }
    handPosition = { ...throwReleasePosition }
  }
  let weight = armTarget
  if(throwReleasePosition) {
    const elapsedSinceRelease = Math.max(
      0,
      finalAnimationElapsed - throwReleaseProgress * finalAnimationDuration
    )
    const landingX = throwReleasePosition.x + sceneWidth * 0.2
    const flightProgress = math.clamp(elapsedSinceRelease / throwFlightDuration, 0, 1)

    if(elapsedSinceRelease < throwFlightDuration) {
      weight = {
        x: math.lerp(throwReleasePosition.x, landingX, flightProgress),
        y: math.lerp(throwReleasePosition.y, -circleRadius, flightProgress)
      }
    } else {
      const rollDuration = Math.max(
        finalAnimationDuration - throwReleaseProgress * finalAnimationDuration - throwFlightDuration,
        1e-6
      )
      const rollProgress = math.clamp(
        (elapsedSinceRelease - throwFlightDuration) / rollDuration,
        0,
        1
      )
      weight = {
        x: landingX + sceneWidth * 0.45 * rollProgress,
        y: -circleRadius
      }
    }
  }
  if(throwReleasePosition && !handsReleased) {
    const dx = weight.x - handPosition.x
    const dy = weight.y - handPosition.y
    const distance = Math.hypot(dx, dy)
    const followDistance = armFollowSpeedPxPerSecond * Math.max(deltaTime, 0)
    const followAmount = distance > 0 ? Math.min(1, followDistance / distance) : 0
    handPosition.x += dx * followAmount
    handPosition.y += dy * followAmount

    if(Math.hypot(weight.x - handPosition.x, weight.y - handPosition.y) >= handReleaseDistance) {
      handsReleased = true
      handsReleasedAtProgress = animationProgress
      handReleasePosition = { ...handPosition }
    }
  }
  const releaseArmsTarget = handsReleased
    ? handReleasePosition
    : throwReleasePosition ? handPosition : armTarget
  const armAlignment = handsReleased
    ? smootherStep(math.clamp(
      (animationProgress - handsReleasedAtProgress) / (1 - handsReleasedAtProgress),
      0,
      1
    ))
    : 0
  const alignedArmElbow = cubicBezierPoint(waist, curveControl1, curveControl2, head, 0.58)
  const alignedArmsTarget = cubicBezierPoint(waist, curveControl1, curveControl2, head, 0.16)
  const armsTarget = {
    x: math.lerp(releaseArmsTarget.x, alignedArmsTarget.x, armAlignment),
    y: math.lerp(releaseArmsTarget.y, alignedArmsTarget.y, armAlignment)
  }

  ctx.save();
  ctx.translate(sceneWidth / 2 + 80, sceneHeight / 2 + 300)

  ctx.beginPath()
  ctx.moveTo(0, 0)
  const result = solveLeg({ x: 0, y: 0 }, waist, legLengthMax / 2, legLengthMax / 2, 1)
  ctx.lineTo(result.knee.x, result.knee.y)
  ctx.lineTo(waist.x, waist.y)
  ctx.bezierCurveTo(
    curveControl1.x,
    curveControl1.y,
    curveControl2.x,
    curveControl2.y,
    head.x,
    head.y
  )
  ctx.moveTo(head.x, head.y)
  ctx.arc(head.x, head.y, 40, 0, Math.PI * 2)

  const tether = solveLeg(head, armsTarget, armUpperLength, armLowerLength, -1)
  const armElbow = {
    x: math.lerp(tether.knee.x, alignedArmElbow.x, armAlignment),
    y: math.lerp(tether.knee.y, alignedArmElbow.y, armAlignment)
  }
  ctx.moveTo(head.x, head.y)
  ctx.lineTo(armElbow.x, armElbow.y)
  ctx.lineTo(armsTarget.x, armsTarget.y)

  ctx.lineWidth = 50 

  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.stroke()

  for(let i = 0; i <= addedCircleCount; i++)
    drawCircle(weight.x, weight.y, circleRadius * 0.75 ** i)

  ctx.restore();

  if(svgObject.complete && svgObject.naturalWidth > 0) {
    const width = svgObject.naturalWidth * svgObjectScale
    const height = svgObject.naturalHeight * svgObjectScale
    ctx.drawImage(
      svgObject,
      svgObjectX - width-1000 ,
      svgObjectY - height+430 ,
      width/2,
      height/2
    )
  }
  ctx.restore()
}

run(update)
