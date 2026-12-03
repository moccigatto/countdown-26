import { createEngine } from "countdown-engine"
import { DragManager } from "countdown-utils"
import {XpbdPhysics}  from "./xpbdPhysics"

const { renderer, input, run } = createEngine()
const { ctx, canvas } = renderer

const physics = new XpbdPhysics({
	pixelPerMeter: 1000,
})
physics.gravityY = 109.81

const dragManager = new DragManager()
const circleRadius = 50
const swingLength = 500
const shortSwingLength = 260
const shortSwingOffsetX = 90
const shortSwingOffsetY = Math.sqrt(shortSwingLength ** 2 - shortSwingOffsetX ** 2)
const angleTolerance = 3 * Math.PI / 180
let eventTriggered = false

const circle = physics.createBody({
  positionX: canvas.width / 2,
  positionY: canvas.height / 2,
  isFixed: true,
  radius: circleRadius
})

const swingEnd = physics.createBody({
  positionX: circle.positionX,
  positionY: circle.positionY + swingLength,
  drag: 0.1
})

const shortSwingEnd = physics.createBody({
  positionX: circle.positionX + shortSwingOffsetX,
  positionY: circle.positionY + shortSwingOffsetY,
  drag: 0.1
})

physics.createLink({
  bodyA: circle,
  bodyB: swingEnd,
  distance: swingLength,
  stiffness: 1
})

physics.createLink({
  bodyA: circle,
  bodyB: shortSwingEnd,
  distance: shortSwingLength,
  stiffness: 1
})

physics.createAngleConstraint({
	  bodyA: swingEnd,
	  bodyB: circle,
	  bodyC: shortSwingEnd,
	  angle: -Math.PI * 3 / 4,
	  compliance: 0.0001,
	  damping: 10
})

dragManager.createDragObject({ target: circle })

function update(dt) {
  physics.bounds = {
    left: 0,
    right: canvas.width,
    top: 0,
    bottom: canvas.height
  }

  if(!eventTriggered) {
    dragManager.update(input.getX(), input.getY(), input.isPressed())
  }
  physics.update(dt)

  if(!eventTriggered) {
    const longAngle = Math.atan2(
      swingEnd.positionX - circle.positionX,
      swingEnd.positionY - circle.positionY
    )
    const shortAngle = Math.atan2(
      shortSwingEnd.positionX - circle.positionX,
      shortSwingEnd.positionY - circle.positionY
    )
    const relativeAngle = Math.atan2(
      Math.sin(shortAngle - longAngle),
      Math.cos(shortAngle - longAngle)
    )

    if(Math.abs(longAngle) <= angleTolerance
      && Math.abs(Math.abs(relativeAngle) - Math.PI / 4) <= angleTolerance) {
      eventTriggered = true
      for(const body of physics.bodies) {
        body.isFixed = true
      }
    }
  }

  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.beginPath()
  ctx.moveTo(circle.positionX, circle.positionY)
  ctx.lineTo(swingEnd.positionX, swingEnd.positionY)
  ctx.strokeStyle = "black"
  ctx.lineWidth = circleRadius * 2
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(circle.positionX, circle.positionY)
  ctx.lineTo(shortSwingEnd.positionX, shortSwingEnd.positionY)
  ctx.stroke()

  const fillColor = eventTriggered ? "black" : "red"
  const strokeColor = eventTriggered ? "black" : "white"
  drawCircle(circle.positionX, circle.positionY, circleRadius, fillColor, strokeColor)
  drawCircle(
    circle.positionX,
    circle.positionY,
    circleRadius / 2,
    fillColor,
    strokeColor
  )
}

function drawCircle(x, y, radius, fillColor, strokeColor) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fillStyle = fillColor
  ctx.fill()
  ctx.strokeStyle = strokeColor
  ctx.lineWidth = 5
  ctx.stroke()
}

run(update)
finish()
