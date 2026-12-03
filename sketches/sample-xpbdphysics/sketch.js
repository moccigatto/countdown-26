import { createEngine } from "countdown-engine"
import {DragManager } from "countdown-utils"
import { XpbdPhysics, XpbdLinkMode } from "./xpbdPhysics"

const { renderer, input, math, run, finish, } = createEngine()
const { ctx, canvas } = renderer


// simulation scale: the canvas is 4 meters tall
const physics = new XpbdPhysics({ pixelsPerMeter: canvas.height / 4 })
// physical values are in real units: m/s², kg, N. Positions and sizes are in pixels
physics.gravityY = 9.81
// more substeps = stiffer and more accurate, but slower
physics.substeps = 16

const dragManager = new DragManager()


/*

// TWO CONNECTED OBJECTS
const b1 = physics.createBody({
  positionX: canvas.width / 2,
  positionY: 0,
  isFixed: true
})

const b2 = physics.createBody({
  positionX: canvas.width / 2,
  positionY: canvas.height / 2
})

const link2 = physics.createLink({
  bodyA: b1,
  bodyB: b2,
  mode: XpbdLinkMode.Pull
})

makeDraggable(b2)
*/


// STEM: a straight chain standing up from the floor (2.8 m tall), it bends when dragged and springs back
const stem = physics.createChain({

  startPositionX: canvas.width * 0.35,
  startPositionY: canvas.height,
  endPositionX: canvas.width * 0.35,
  endPositionY: canvas.height * 0.3,
  elementCount: 10,
  bodyOptions: {
    mass: 1,             // kg
    drag: 10,
    radius: 50
  },
  angleOptions: {
    angle: 0,            // 0 = straight
    compliance: 1e-6,    // 0 = rigid, larger = bendier (try 1e-4 or 1e-2)
    // or allow some free bending between two limits:
    // minAngle: -0.2,
    // maxAngle: 0.2,
    damping:999
  }
})

// two fixed bodies anchor the direction of the stem, a single one would act like a hinge
stem.bodies[0].isFixed = true
stem.bodies[1].isFixed = true
for (const body of stem.bodies.slice(2))
  makeDraggable(body)


// ROPE: a chain without angle constraints hanging from the top, slightly stretchy
const rope = physics.createChain({

  startPositionX: canvas.width * 0.65,
  startPositionY: 0,
  endPositionX: canvas.width * 0.65 + 40,
  endPositionY: canvas.height / 2,
  elementCount: 16,
  linkOptions: {
    compliance: 1e-4     // 0 = rigid, larger = stretchier. Stretch (m) = force (N) * compliance
  },
  bodyOptions: {
    drag: 0.1,
    radius: 50
  }
})

rope.bodies[0].isFixed = true
for (const body of rope.bodies.slice(1))
  makeDraggable(body)


function makeDraggable(body) {

  dragManager.createDragObject({
    target: body,
    onStartDrag: o => {
      o.isFixed = true
    },
    onStopDrag: o => {
      // the body keeps the velocity it was dragged with, so it can be thrown
      o.isFixed = false
    }
  })
}

run(update)


function update(deltaTime) {

  physics.bounds = {
    bottom: canvas.height,
    bounce: 0.3,
    friction: 0.5
  }

  dragManager.update(input.getX(), input.getY(), input.isPressed())
  physics.update(deltaTime)

  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.lineWidth = 30
  ctx.strokeStyle = "black"
  ctx.lineJoin = "round"
  ctx.lineCap = "round"

  drawChain(stem.bodies)
  drawChain(rope.bodies)

  // debug visualization
  //physics.displayDebug(ctx)
}

function drawChain(bodies) {

  ctx.beginPath()
  ctx.moveTo(bodies[0].positionX, bodies[0].positionY)
  for (const body of bodies) {
    ctx.lineTo(body.positionX, body.positionY)
  }
  ctx.stroke()
}
