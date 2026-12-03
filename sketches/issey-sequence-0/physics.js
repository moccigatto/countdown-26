import Matter from "matter-js"

export function createSequencePhysics(canvas) {
  const commonSvgSize = Math.min(300, canvas.width / 8, canvas.height / 5)
  const initialObjectCount = 20
  const gravityPxPerSecondSquared = 1000
  const magnetRange = commonSvgSize * 2
  const maximumMagnetForce = 0.2
  const magnetCaptureDistance = commonSvgSize * 0.7
  const magnetConnectDistance = commonSvgSize * 0.12
  const settledDuration = 0.2
  const magnetAppearanceTimeout = 1.5
  const objectCategory = 0x0001
  const groundCategory = 0x0002
  const wallCategory = 0x0004
  const objectCollisionMask = objectCategory | groundCategory | wallCategory

  const shapeDefinitions = {
    object: {
      width: 175,
      height: 138,
      colliders: [
        { x: 24.5, y: 93.25, width: 49, height: 88.5 },
        { x: 150.5, y: 93.25, width: 49, height: 88.5 },
        { x: 87.5, y: 24.5, width: 175, height: 49 }
      ]
    },
    object2: {
      width: 175,
      height: 175,
      colliders: [
        { x: 24.5, y: 43.75, width: 49, height: 87.5 },
        { x: 87.5, y: 150.5, width: 175, height: 49 },
        { x: 150.5, y: 70, width: 49, height: 35 }
      ]
    },
    object3: {
      width: 175,
      height: 175,
      colliders: [
        { x: 150.5, y: 87.5, width: 49, height: 175 },
        { x: 117.5, y: 24.5, width: 115, height: 49 },
        { x: 87.5, y: 150.5, width: 175, height: 49 }
      ]
    },
    object4: {
      width: 174,
      height: 174,
      circleRadius: 87,
      colliders: []
    },
    object5: {
      width: 175,
      height: 175,
      colliders: [
        { x: 24.5, y: 43.75, width: 49, height: 87.5 },
        { x: 150.5, y: 43.75, width: 49, height: 87.5 },
        { x: 87.5, y: 150.5, width: 175, height: 49 }
      ]
    },
    object6: {
      width: 49,
      height: 181,
      colliders: [{ x: 24.5, y: 90.5, width: 49, height: 181 }]
    },
    magnet: {
      width: 175,
      height: 195,
      poles: [{ x: 24.5, y: 195 }, { x: 150.5, y: 195 }],
      colliders: [
        { x: 24.5, y: 122, width: 49, height: 146 },
        { x: 150.5, y: 122, width: 49, height: 146 },
        { x: 87.5, y: 24.5, width: 175, height: 49 }
      ]
    },
    magnet2: {
      width: 175,
      height: 195,
      flipY: true,
      poles: [{ x: 24.5, y: 195 }, { x: 150.5, y: 195 }],
      colliders: [
        { x: 24.5, y: 122, width: 49, height: 146 },
        { x: 150.5, y: 122, width: 49, height: 146 },
        { x: 87.5, y: 24.5, width: 175, height: 49 }
      ]
    }
  }

  const engine = Matter.Engine.create({ enableSleeping: true })
  engine.gravity.y = gravityPxPerSecondSquared / 1000
  engine.gravity.scale = 0.001
  engine.positionIterations = 10
  engine.velocityIterations = 6
  engine.constraintIterations = 4

  const objects = []
  let magnet2 = null
  let magnet1 = null
  let walls = []
  let dockingConstraints = []
  let dockConstraints = []
  let dockingTargetAngle = null
  let magnetDocking = false
  let magnetsConnected = false
  let settledTime = 0
  let timeSinceStart = 0

  function createGeometry(assetId) {
    const definition = shapeDefinitions[assetId]
    if(!definition) throw new Error(`Unknown shape: ${assetId}`)

    const scale = commonSvgSize / Math.max(definition.width, definition.height)
    const flipY = definition.flipY ?? false
    const transformY = y => flipY ? definition.height - y : y
    const colliders = definition.colliders.map(collider => ({
      ...collider,
      y: transformY(collider.y)
    }))
    const totalArea = colliders.reduce(
      (sum, collider) => sum + collider.width * collider.height,
      0
    )
    const centerOfMass = totalArea
      ? {
          x: colliders.reduce(
            (sum, collider) =>
              sum + (collider.x - definition.width / 2) * collider.width * collider.height,
            0
          ) / totalArea * scale,
          y: colliders.reduce(
            (sum, collider) =>
              sum + (collider.y - definition.height / 2) * collider.width * collider.height,
            0
          ) / totalArea * scale
        }
      : { x: 0, y: 0 }
    const poles = (definition.poles ?? []).map(point => ({
      x: (point.x - definition.width / 2) * scale - centerOfMass.x,
      y: (transformY(point.y) - definition.height / 2) * scale - centerOfMass.y
    }))
    return {
      ...definition,
      colliders,
      flipY,
      scale,
      centerOfMass,
      circleRadius: definition.circleRadius ? definition.circleRadius * scale : null,
      poles
    }
  }

  const geometries = new Map(
    Object.keys(shapeDefinitions).map(assetId => [assetId, createGeometry(assetId)])
  )

  function createSpawnPositions(count) {
    const margin = Math.min(commonSvgSize * 0.75, canvas.width / 2, canvas.height / 2)
    const columns = Math.max(
      1,
      Math.floor((canvas.width - margin * 2) / (commonSvgSize * 1.35)) + 1
    )
    const rows = Math.ceil(count / columns)
    const columnSpacing = columns > 1
      ? (canvas.width - margin * 2) / (columns - 1)
      : 0
    const rowSpacing = rows > 1
      ? (canvas.height - margin * 2) / (rows - 1)
      : 0

    return Array.from({ length: count }, (_, index) => {
      const column = index % columns
      const row = Math.floor(index / columns)
      const xJitter = (Math.random() - 0.5)
        * Math.min(commonSvgSize * 0.2, columnSpacing * 0.15)
      const yJitter = (Math.random() - 0.5)
        * Math.min(commonSvgSize * 0.2, rowSpacing * 0.15)
      return {
        x: Math.max(
          margin,
          Math.min(canvas.width - margin, margin + column * columnSpacing + xJitter)
        ),
        y: Math.max(
          margin,
          Math.min(canvas.height - margin, margin + row * rowSpacing + yJitter)
        )
      }
    })
  }

  function createRandomMagnetPosition() {
    const margin = Math.min(commonSvgSize * 0.75, canvas.width / 2, canvas.height / 2)
    return {
      x: margin + Math.random() * (canvas.width - margin * 2),
      y: margin + Math.random() * (canvas.height - margin * 2)
    }
  }

  function createWalls() {
    const thickness = Math.max(40, commonSvgSize)
    walls = [
      Matter.Bodies.rectangle(
        canvas.width / 2,
        canvas.height + thickness / 2,
        canvas.width + thickness * 2,
        thickness,
        { isStatic: true, collisionFilter: { category: groundCategory, mask: objectCategory } }
      ),
      Matter.Bodies.rectangle(
        -thickness / 2,
        canvas.height / 2,
        thickness,
        canvas.height + thickness * 2,
        { isStatic: true, collisionFilter: { category: wallCategory, mask: objectCategory } }
      ),
      Matter.Bodies.rectangle(
        canvas.width + thickness / 2,
        canvas.height / 2,
        thickness,
        canvas.height + thickness * 2,
        { isStatic: true, collisionFilter: { category: wallCategory, mask: objectCategory } }
      ),
      Matter.Bodies.rectangle(
        canvas.width / 2,
        -thickness / 2,
        canvas.width + thickness * 2,
        thickness,
        { isStatic: true, collisionFilter: { category: wallCategory, mask: objectCategory } }
      )
    ]
    Matter.Composite.add(engine.world, walls)
  }

  function removeWalls() {
    Matter.Composite.remove(engine.world, walls)
    walls = []
  }

  function createBody(assetId, position, kind) {
    const geometry = geometries.get(assetId)
    const bodyOptions = {
      density: 0.001,
      friction: 0.2,
      frictionStatic: 0.3,
      frictionAir: 0.008,
      restitution: 0.55,
      collisionFilter: {
        category: objectCategory,
        mask: objectCollisionMask
      }
    }
    const body = geometry.circleRadius
      ? Matter.Bodies.circle(position.x, position.y, geometry.circleRadius, bodyOptions)
      : Matter.Body.create({
          parts: geometry.colliders.map(collider =>
            Matter.Bodies.rectangle(
              position.x + (collider.x - geometry.width / 2) * geometry.scale,
              position.y + (collider.y - geometry.height / 2) * geometry.scale,
              collider.width * geometry.scale,
              collider.height * geometry.scale,
              bodyOptions
            )
          ),
          ...bodyOptions
        })

    Matter.Body.setAngle(body, Math.random() * Math.PI * 2)
    const object = { body, geometry, assetId, kind }
    objects.push(object)
    Matter.Composite.add(engine.world, body)
    return object
  }

  function getWorldPoint(body, point) {
    const cosine = Math.cos(body.angle)
    const sine = Math.sin(body.angle)
    return {
      x: body.position.x + point.x * cosine - point.y * sine,
      y: body.position.y + point.x * sine + point.y * cosine
    }
  }

  function getFootContacts() {
    return magnet1.geometry.poles.map((pointA, index) => {
      const pointB = magnet2.geometry.poles[index]
      const worldA = getWorldPoint(magnet1.body, pointA)
      const worldB = getWorldPoint(magnet2.body, pointB)
      const dx = worldB.x - worldA.x
      const dy = worldB.y - worldA.y
      return {
        pointA,
        pointB,
        worldA,
        worldB,
        dx,
        dy,
        distance: Math.hypot(dx, dy)
      }
    })
  }

  function getAngleDifference(target, current) {
    return Math.atan2(Math.sin(target - current), Math.cos(target - current))
  }

  function getDockTargetAngle(contacts) {
    const dx = contacts.reduce((sum, contact) => sum + contact.dx, 0) / contacts.length
    const dy = contacts.reduce((sum, contact) => sum + contact.dy, 0) / contacts.length
    if(dx === 0 && dy === 0) return magnet1.body.angle

    return Math.atan2(dy, dx) - Math.PI / 2
  }

  function alignMagnet(body, targetAngle, frameDt) {
    if(frameDt <= 0) return

    const error = getAngleDifference(targetAngle, body.angle)
    const angularStep = Math.max(
      -0.16,
      Math.min(0.16, error * 0.06 - body.angularVelocity * 0.3)
    )
    const deltaMilliseconds = frameDt * 1000
    body.torque += angularStep * body.inertia / (deltaMilliseconds * deltaMilliseconds)
  }

  function applyMagneticAttraction(frameDt) {
    if(!magnet1 || magnetsConnected) return

    const contacts = getFootContacts()
    const averageDx = contacts.reduce((sum, contact) => sum + contact.dx, 0) / contacts.length
    const averageDy = contacts.reduce((sum, contact) => sum + contact.dy, 0) / contacts.length
    const averageDistance = Math.hypot(averageDx, averageDy)
    if(!magnetDocking && averageDistance > magnetRange) return

    Matter.Sleeping.set(magnet1.body, false)
    Matter.Sleeping.set(magnet2.body, false)
    const targetAngle = magnetDocking
      ? dockingTargetAngle
      : getDockTargetAngle(contacts)
    alignMagnet(magnet1.body, targetAngle, frameDt)
    alignMagnet(magnet2.body, targetAngle, frameDt)

    if(averageDistance === 0 || averageDistance >= magnetRange) return

    const magnitude = maximumMagnetForce * (1 - averageDistance / magnetRange)
    const force = {
      x: averageDx / averageDistance * magnitude,
      y: averageDy / averageDistance * magnitude
    }
    const faceA = {
      x: contacts.reduce((sum, contact) => sum + contact.worldA.x, 0) / contacts.length,
      y: contacts.reduce((sum, contact) => sum + contact.worldA.y, 0) / contacts.length
    }
    const faceB = {
      x: contacts.reduce((sum, contact) => sum + contact.worldB.x, 0) / contacts.length,
      y: contacts.reduce((sum, contact) => sum + contact.worldB.y, 0) / contacts.length
    }
    Matter.Body.applyForce(magnet1.body, faceA, force)
    Matter.Body.applyForce(magnet2.body, faceB, { x: -force.x, y: -force.y })
  }

  function updateMagnetGrab(pointerX, pointerY) {
    if(!magnet1 || magnetDocking) return

    Matter.Body.setPosition(magnet1.body, { x: pointerX, y: pointerY })
  }

  function connectMagnets() {
    const bodyA = magnet1.body
    const bodyB = magnet2.body
    const totalMass = bodyA.mass + bodyB.mass
    const sharedVelocity = {
      x: (bodyA.velocity.x * bodyA.mass + bodyB.velocity.x * bodyB.mass) / totalMass,
      y: (bodyA.velocity.y * bodyA.mass + bodyB.velocity.y * bodyB.mass) / totalMass
    }
    const angleCorrection = getAngleDifference(bodyA.angle, bodyB.angle)
    Matter.Body.setAngle(bodyB, bodyB.angle + angleCorrection)
    const contacts = getFootContacts()
    const offset = {
      x: contacts.reduce((sum, contact) => sum + contact.dx, 0) / contacts.length,
      y: contacts.reduce((sum, contact) => sum + contact.dy, 0) / contacts.length
    }
    Matter.Body.setPosition(bodyB, {
      x: bodyB.position.x - offset.x,
      y: bodyB.position.y - offset.y
    })
    Matter.Body.setVelocity(bodyA, sharedVelocity)
    Matter.Body.setVelocity(bodyB, sharedVelocity)
    Matter.Body.setAngularVelocity(bodyA, 0)
    Matter.Body.setAngularVelocity(bodyB, 0)
    Matter.Composite.remove(engine.world, dockingConstraints)
    dockingConstraints = []
    dockConstraints = getFootContacts().map(contact =>
      Matter.Constraint.create({
        bodyA,
        pointA: contact.pointA,
        bodyB,
        pointB: contact.pointB,
        length: 0,
        stiffness: 0.8,
        damping: 0.6
      })
    )
    Matter.Composite.add(engine.world, dockConstraints)
    magnetsConnected = true
    magnetDocking = false
    dockingTargetAngle = null
    removeWalls()
    for(const object of objects) {
      Matter.Sleeping.set(object.body, false)
    }
    Matter.Sleeping.set(bodyA, false)
    Matter.Sleeping.set(bodyB, false)
  }

  function updateMagnetDocking() {
    if(!magnet1 || magnetsConnected) return

    const contacts = getFootContacts()
    const targetAngle = magnetDocking
      ? dockingTargetAngle
      : getDockTargetAngle(contacts)
    if(!magnetDocking) {
      const feetAreClose = contacts.every(
        contact => contact.distance <= magnetCaptureDistance
      )
      const feetAreEven = Math.abs(contacts[0].distance - contacts[1].distance)
        <= commonSvgSize * 0.15
      if(!feetAreClose || !feetAreEven) return

      magnetDocking = true
      dockingTargetAngle = targetAngle
      dockingConstraints = contacts.map(contact =>
        Matter.Constraint.create({
          bodyA: magnet1.body,
          pointA: contact.pointA,
          bodyB: magnet2.body,
          pointB: contact.pointB,
          length: 0,
          stiffness: 0.04,
          damping: 0.5
        })
      )
      Matter.Composite.add(engine.world, dockingConstraints)
      return
    }

    const feetAreStillClose = contacts.every(
      contact => contact.distance <= commonSvgSize * 0.9
    )
    if(!feetAreStillClose) {
      Matter.Composite.remove(engine.world, dockingConstraints)
      dockingConstraints = []
      magnetDocking = false
      dockingTargetAngle = null
      return
    }

    const feetAreAligned = contacts.every(
      contact => contact.distance <= magnetConnectDistance
    )
    if(feetAreAligned) {
      connectMagnets()
    }
  }

  function createDraggableMagnet(pointerX, pointerY) {
    magnet1 = createBody("magnet", {
      x: pointerX,
      y: pointerY
    }, "magnet")
    Matter.Body.setPosition(magnet1.body, { x: pointerX, y: pointerY })
    Matter.Sleeping.set(magnet1.body, false)
  }

  function update(dt, pointerX, pointerY) {
    const frameDt = Math.min(Math.max(dt, 0), 1 / 60)
    timeSinceStart += frameDt

    updateMagnetGrab(pointerX, pointerY)
    applyMagneticAttraction(frameDt)
    Matter.Engine.update(engine, frameDt * 1000)
    updateMagnetDocking()

    if(!magnet1) {
      const settled = objects.every(object =>
        object.body.isSleeping
        || (object.body.speed < 0.2 && object.body.angularSpeed < 0.02)
      )
      settledTime = settled ? settledTime + frameDt : 0
      if(settledTime >= settledDuration || timeSinceStart >= magnetAppearanceTimeout) {
        createDraggableMagnet(pointerX, pointerY)
      }
    }
  }

  const spawnPositions = createSpawnPositions(initialObjectCount)
  createWalls()
  for(let i = 0; i < initialObjectCount; i++) {
    const assetIndex = Math.floor(Math.random() * 6)
    const assetId = assetIndex === 0 ? "object" : `object${assetIndex + 1}`
    createBody(assetId, spawnPositions[i], "object")
  }
  magnet2 = createBody("magnet2", createRandomMagnetPosition(), "magnet2")

  return {
    commonSvgSize,
    objects,
    update,
    get magnetsConnected() {
      return magnetsConnected
    }
  }
}
