import { createEngine } from "countdown-engine"
import { DragManager } from "countdown-utils"
import { bendAngle, XpbdPhysics } from "./xpbdPhysics"

const { renderer, input, run, finish, audio } = createEngine()
const { ctx, canvas } = renderer

const physics = new XpbdPhysics({
	pixelPerMeter: 1000,
})
physics.gravityY = 20

const dragManager = new DragManager()
const circleRadius = 50
const swingLength = 700
const shortSwingLength = 350
const shortSwingOffsetX = 90
const shortSwingOffsetY = Math.sqrt(shortSwingLength ** 2 - shortSwingOffsetX ** 2)
const segmentLength = swingLength / 2
const shortSegmentLength = shortSwingLength / 2
const angleTolerance = 3 * Math.PI / 180
const contractionDuration = 2.5
const redCircleTargetAngle = -Math.PI * 3 / 4
const randomJointTurn = () => (Math.random() - 0.5) * Math.PI
const randomActivationDelay = () => 1 + Math.random() * 4
const articulationSound = await audio.load("assets/sound 1.wav")
const releaseSound = await audio.load("assets/sound 2.wav")

const circle = physics.createBody({
  positionX: canvas.width / 2,
  positionY: canvas.height / 2,
  isFixed: true,
  radius: circleRadius
})

const longJointTurn = randomJointTurn()
const longSwingJoint = physics.createBody({
  positionX: circle.positionX,
  positionY: circle.positionY + segmentLength,
  drag: 0.1,
  radius: 10
})

const swingEnd = physics.createBody({
  positionX: longSwingJoint.positionX + Math.sin(longJointTurn) * segmentLength,
  positionY: longSwingJoint.positionY + Math.cos(longJointTurn) * segmentLength,
  drag: 0.1
})

const shortInitialAngle = Math.atan2(shortSwingOffsetX, shortSwingOffsetY)
const shortJointTurn = randomJointTurn()
const shortSwingJoint = physics.createBody({
  positionX: circle.positionX + Math.sin(shortInitialAngle) * shortSegmentLength,
  positionY: circle.positionY + Math.cos(shortInitialAngle) * shortSegmentLength,
  drag: 0.1,
  radius: 10
})

const shortSwingEnd = physics.createBody({
  positionX: shortSwingJoint.positionX
    + Math.sin(shortInitialAngle + shortJointTurn) * shortSegmentLength,
  positionY: shortSwingJoint.positionY
    + Math.cos(shortInitialAngle + shortJointTurn) * shortSegmentLength,
  drag: 0.1
})

physics.createLink({
  bodyA: circle,
  bodyB: longSwingJoint,
  distance: swingLength / 2,
  stiffness: 1
})

physics.createLink({
  bodyA: longSwingJoint,
  bodyB: swingEnd,
  distance: swingLength / 2,
  stiffness: 1
})

physics.createLink({
  bodyA: circle,
  bodyB: shortSwingJoint,
  distance: shortSegmentLength,
  stiffness: 1
})

physics.createLink({
  bodyA: shortSwingJoint,
  bodyB: shortSwingEnd,
  distance: shortSegmentLength,
  stiffness: 1
})

const articulationConstraints = [
  physics.createAngleConstraint({
    bodyA: circle,
    bodyB: longSwingJoint,
    bodyC: swingEnd,
    minAngle: -Math.PI,
    maxAngle: Math.PI,
    compliance: 0.0001,
    damping: 10
  }),
  physics.createAngleConstraint({
    bodyA: circle,
    bodyB: shortSwingJoint,
    bodyC: shortSwingEnd,
    minAngle: -Math.PI,
    maxAngle: Math.PI,
    compliance: 0.0001,
    damping: 10
  })
]

const redCircleAngleConstraint = physics.createAngleConstraint({
  bodyA: swingEnd,
  bodyB: circle,
  bodyC: shortSwingEnd,
  minAngle: -Math.PI,
  maxAngle: Math.PI,
  compliance: 0.0001,
  damping: 10
})

const constraintActivationOrder = [
  { constraint: redCircleAngleConstraint, angle: redCircleTargetAngle },
  { constraint: articulationConstraints[0], angle: 0 },
  { constraint: articulationConstraints[1], angle: 0 }
]
let activationIndex = 0
let timeUntilActivation = randomActivationDelay()
let contractionTime = 0
let assemblyDropped = false

function activateNextConstraint() {
  const activation = constraintActivationOrder[activationIndex]
  activation.constraint.minAngle = activation.angle
  activation.constraint.maxAngle = activation.angle
  if(articulationConstraints.includes(activation.constraint)) {
    articulationSound.play({ rate: 0.95 + Math.random() * 0.1 })
  }
  activationIndex += 1
  if(activationIndex < constraintActivationOrder.length) {
    timeUntilActivation = randomActivationDelay()
  }
}

function isFullyContracted() {
  const angles = [
    [bendAngle(swingEnd, circle, shortSwingEnd), redCircleTargetAngle],
    [bendAngle(circle, longSwingJoint, swingEnd), 0],
    [bendAngle(circle, shortSwingJoint, shortSwingEnd), 0]
  ]

  return angles.every(([current, target]) =>
    Math.abs(Math.atan2(Math.sin(current - target), Math.cos(current - target)))
      <= angleTolerance
  )
}

dragManager.createDragObject({ target: circle })

function update(dt) {
  physics.bounds = {
    left: 0,
    right: canvas.width,
    top: 0,
    ...(assemblyDropped ? {} : { bottom: canvas.height })
  }

  if(activationIndex < constraintActivationOrder.length) {
    timeUntilActivation -= dt
    if(timeUntilActivation <= 0) activateNextConstraint()
  }

  if(!assemblyDropped) {
    dragManager.update(input.getX(), input.getY(), input.isPressed())
  }
  physics.update(dt)

  if(!assemblyDropped && activationIndex === constraintActivationOrder.length) {
    contractionTime = isFullyContracted()
      ? contractionTime + Math.max(dt, 0)
      : 0

    if(contractionTime >= contractionDuration) {
      assemblyDropped = true
      circle.isFixed = false
      releaseSound.play({ rate: 0.95 + Math.random() * 0.1 })
    }
  }

  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.beginPath()
  ctx.moveTo(circle.positionX, circle.positionY)
  ctx.lineTo(longSwingJoint.positionX, longSwingJoint.positionY)
  ctx.lineTo(swingEnd.positionX, swingEnd.positionY)
  ctx.strokeStyle = "black"
  ctx.lineWidth = circleRadius * 2
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(circle.positionX, circle.positionY)
  ctx.lineTo(shortSwingJoint.positionX, shortSwingJoint.positionY)
  ctx.lineTo(shortSwingEnd.positionX, shortSwingEnd.positionY)
  ctx.stroke()

  drawArticulation(longSwingJoint.positionX, longSwingJoint.positionY)
  drawArticulation(shortSwingJoint.positionX, shortSwingJoint.positionY)

  drawCircle(circle.positionX, circle.positionY, circleRadius, "red", "white")
  drawCircle(
    circle.positionX,
    circle.positionY,
    circleRadius / 2,
    "red",
    "white"
  )

  if(assemblyDropped
    && physics.bodies.every(body => body.positionY - body.radius > canvas.height)) {
    finish()
  }
}

function drawArticulation(x, y) {
  ctx.beginPath()
  ctx.arc(x, y, 10, 0, Math.PI * 2)
  ctx.fillStyle = "white"
  ctx.fill()
  ctx.strokeStyle = "black"
  ctx.lineWidth = 2
  ctx.stroke()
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
