import { createEngine } from "countdown-engine"
import { createSequencePhysics } from "./physics.js"
import { createWhiteTransition } from "../sequence-transition.js"

const { renderer, input, run, finish, audio } = createEngine()
const finishWithFade = createWhiteTransition(finish)
const { ctx, canvas } = renderer
const sceneWidth = 1280
const sceneHeight = 720
const physics = createSequencePhysics({ width: sceneWidth, height: sceneHeight })
const clipFlashDuration = 3
const finishDelayDuration = 2
const snapSound = await audio.load("assets/405665__anthousai__metal-bowl-hit-with-wooden-spoon-01.wav")
let clipFlashElapsed = null
let clipFlashTriggered = false
let finishDelayElapsed = null

function drawTopUShape(height, outline = false) {
  ctx.beginPath()
  ctx.moveTo(87.5, 0)
  ctx.bezierCurveTo(135.8, 0, 175, 39.2, 175, 87.5)
  ctx.lineTo(175, height)
  ctx.lineTo(126, height)
  ctx.lineTo(126, 87.5)
  ctx.bezierCurveTo(126, 66.2, 108.8, 49, 87.5, 49)
  ctx.bezierCurveTo(66.2, 49, 49, 66.2, 49, 87.5)
  ctx.lineTo(49, height)
  ctx.lineTo(0, height)
  ctx.lineTo(0, 87.5)
  ctx.bezierCurveTo(0, 39.2, 39.2, 0, 87.5, 0)
  ctx.closePath()
  ctx.fill()
  if(outline) {
    
    ctx.lineWidth = 4
    ctx.lineJoin = "round"
    ctx.stroke()
  }
}

function drawShape(assetId, magnetsConnected) {
  const isMagnet = assetId === "magnet" || assetId === "magnet2"
  ctx.fillStyle = magnetsConnected && isMagnet ? "#ff0000" : "black"

  if(assetId === "object" || assetId === "magnet" || assetId === "magnet2") {
    drawTopUShape(
      assetId === "object" ? 137.5 : 175,
      assetId === "magnet2" && !magnetsConnected
    )
    if(assetId === "magnet" || assetId === "magnet2") {
      ctx.fillStyle = magnetsConnected || assetId === "magnet" ? "#ff0000" : "black"
      ctx.fillRect(0, 169, 49, 26)
      ctx.fillRect(126, 169, 49, 26)
      if(assetId === "magnet2" && !magnetsConnected) {
        ctx.lineWidth = 4
        ctx.strokeRect(0, 169, 49, 26)
        ctx.strokeRect(126, 169, 49, 26)
      }
    }
    return
  }

  ctx.beginPath()
  if(assetId === "object2") {
    ctx.moveTo(87.5, 175)
    ctx.bezierCurveTo(39.2, 175, 0, 135.8, 0, 87.5)
    ctx.lineTo(0, 0)
    ctx.lineTo(49, 0)
    ctx.lineTo(49, 87.5)
    ctx.bezierCurveTo(49, 108.8, 66.2, 126, 87.5, 126)
    ctx.bezierCurveTo(108.8, 126, 126, 108.8, 126, 87.5)
    ctx.lineTo(126, 52.5)
    ctx.lineTo(175, 52.5)
    ctx.lineTo(175, 87.5)
    ctx.bezierCurveTo(175, 135.8, 135.8, 175, 87.5, 175)
    ctx.closePath()
    ctx.fill()
    return
  }

  if(assetId === "object3") {
    ctx.moveTo(175, 87.5)
    ctx.bezierCurveTo(175, 135.8, 135.8, 175, 87.5, 175)
    ctx.lineTo(0, 175)
    ctx.lineTo(16.8, 126)
    ctx.lineTo(87.5, 126)
    ctx.bezierCurveTo(108.8, 126, 126, 108.8, 126, 87.5)
    ctx.bezierCurveTo(126, 66.2, 108.8, 49, 87.5, 49)
    ctx.lineTo(43.2, 49)
    ctx.lineTo(60, 0)
    ctx.lineTo(87.5, 0)
    ctx.bezierCurveTo(135.8, 0, 175, 39.2, 175, 87.5)
    ctx.closePath()
    ctx.fill()
    return
  }

  if(assetId === "object4") {
    ctx.arc(87, 87, 87, 0, Math.PI * 2)
    ctx.moveTo(125, 87.5)
    ctx.arc(86.5, 87.5, 38.5, 0, Math.PI * 2)
    ctx.fill("evenodd")
    return
  }

  if(assetId === "object5") {
    ctx.moveTo(87.5, 175)
    ctx.bezierCurveTo(39.2, 175, 0, 135.8, 0, 87.5)
    ctx.lineTo(0, 0)
    ctx.lineTo(49, 0)
    ctx.lineTo(49, 87.5)
    ctx.bezierCurveTo(49, 87.5, 66.2, 87.5, 87.5, 87.5)
    ctx.bezierCurveTo(108.8, 87.5, 126, 87.5, 126, 87.5)
    ctx.lineTo(126, 0)
    ctx.lineTo(175, 0)
    ctx.lineTo(175, 87.5)
    ctx.bezierCurveTo(175, 135.8, 135.8, 175, 87.5, 175)
    ctx.closePath()
    ctx.fill()
    return
  }

  if(assetId === "object6") {
    ctx.fillRect(0, 0, 49, 181)
  }
}

function drawObject(object) {
  const body = object.body
  if(body.position.y < -physics.commonSvgSize
    || body.position.y > sceneHeight + physics.commonSvgSize) return

  ctx.save()
  ctx.translate(body.position.x, body.position.y)
  ctx.rotate(body.angle)
  ctx.translate(-object.geometry.centerOfMass.x, -object.geometry.centerOfMass.y)
  ctx.scale(object.geometry.scale, object.geometry.scale)
  ctx.translate(-object.geometry.width / 2, -object.geometry.height / 2)
  if(object.geometry.flipY) {
    ctx.translate(0, object.geometry.height)
    ctx.scale(1, -1)
  }
  drawShape(object.assetId, physics.magnetsConnected)
  ctx.restore()
}

function update(dt) {
  const scale = Math.min(canvas.width / sceneWidth, canvas.height / sceneHeight)
  const offsetX = (canvas.width - sceneWidth * scale) / 2
  const offsetY = (canvas.height - sceneHeight * scale) / 2
  physics.update(
    dt,
    (input.getX() - offsetX) / scale,
    (input.getY() - offsetY) / scale
  )
  if(finishDelayElapsed !== null) {
    finishDelayElapsed += Math.max(dt, 0)
    if(finishDelayElapsed >= finishDelayDuration) {
      finishDelayElapsed = null
      finishWithFade()
    }
  }
  if(physics.magnetsConnected && !clipFlashTriggered) {
    clipFlashTriggered = true
    clipFlashElapsed = 0
    snapSound.play({ rate: 0.95 + Math.random() * 0.1 })
  }

  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.save()
  ctx.translate(offsetX, offsetY)
  ctx.scale(scale, scale)
  for(const object of physics.objects) {
    if(physics.magnetsConnected
      && object.kind !== "magnet"
      && object.kind !== "magnet2") continue
    drawObject(object)
  }
  ctx.restore()

  if(clipFlashElapsed !== null) {
    const progress = Math.min(clipFlashElapsed / clipFlashDuration, 1)
    const opacity = (1 - progress) ** 2
    ctx.fillStyle = `rgba(255, 255, 255, ${opacity})`
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    clipFlashElapsed += dt
    if(progress >= 1) {
      clipFlashElapsed = null
      finishDelayElapsed = 0
    }
  }
}

run(update)
