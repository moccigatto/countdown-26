import { createEngine } from "countdown-engine"
import { DragManager, VerletPhysics } from "countdown-utils"

const { renderer, input, run } = createEngine()
const { ctx, canvas } = renderer

const physics = new VerletPhysics()
physics.gravityY = 10000

const dragManager = new DragManager()
const circleRadius = 50
const swingLength = 500
const shortSwingLength = 260
const shortSwingOffsetX = 90
const shortSwingOffsetY = Math.sqrt(shortSwingLength ** 2 - shortSwingOffsetX ** 2)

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

dragManager.createDragObject({ target: circle })

function update(dt) {
  physics.bounds = {
    left: 0,
    right: canvas.width,
    top: 0,
    bottom: canvas.height
  }

  dragManager.update(input.getX(), input.getY(), input.isPressed())
  physics.update(dt)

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

  drawCircle(circle.positionX, circle.positionY, circleRadius)
  drawCircle(
    circle.positionX,
    circle.positionY,
    circleRadius / 2
  )
}

function drawCircle(x, y, radius) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fillStyle = "red"
  ctx.fill()
  ctx.strokeStyle = "white"
  ctx.lineWidth = 5
  ctx.stroke()
}

run(update)
