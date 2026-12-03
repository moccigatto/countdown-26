import Matter from "matter-js"

export function createSequencePhysics(canvas) {
  const commonSvgSize = Math.min(300, canvas.width / 8, canvas.height / 5)
  const initialObjectCount = 20
  const gravityPxPerSecondSquared = 1000
  const magnetRange = commonSvgSize * 5.5
  const maximumMagnetForce = 0.12
  const magnetCaptureDistance = commonSvgSize * 0.45
  const magnetReleaseDelay = 3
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
      grabPoint: { x: 87.5, y: 0 },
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
  let cursorConstraint = null
  let cursorOffset = null
  let dockingConstraints = []
  let dockConstraints = []
  let magnetDocking = false
  let magnetsConnected = false
  let magnetReleaseTime = 0
  let magnetHasDropped = false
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
    const grabPoint = definition.grabPoint
      ? {
          x: (definition.grabPoint.x - definition.width / 2) * scale - centerOfMass.x,
          y: (transformY(definition.grabPoint.y) - definition.height / 2) * scale
            - centerOfMass.y
        }
      : null

    return {
      ...definition,
      colliders,
      flipY,
      scale,
      centerOfMass,
      circleRadius: definition.circleRadius ? definition.circleRadius * scale : null,
      poles,
      grabPoint
    }
  }

  const geometries = new Map(
    Object.keys(shapeDefinitions).map(assetId => [assetId, createGeometry(assetId)])
  )

  function createSpawnPositions(count) {
    const columns = Math.max(1, Math.floor(canvas.width / (commonSvgSize * 1.35)))
    const columnWidth = canvas.width / columns

    return Array.from({ length: count }, (_, index) => {
      if(index === count - 1) {
        return {
          x: commonSvgSize / 2
            + Math.random() * Math.max(0, canvas.width - commonSvgSize),
          y: commonSvgSize * (0.75 + Math.random() * 1.75)
        }
      }

      const column = index % columns
      const row = Math.floor(index / columns)
      return {
        x: columnWidth * (column + 0.5) + (Math.random() - 0.5) * columnWidth * 0.25,
        y: -commonSvgSize * 1.5
          + row * commonSvgSize * 0.9
          + (Math.random() - 0.5) * commonSvgSize * 0.3
      }
    })
  }

  function createWalls() {
    const thickness = Math.max(40, commonSvgSize)
    const walls = [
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

  function createBody(assetId, position, kind) {
    const geometry = geometries.get(assetId)
    const bodyOptions = {
      density: 0.001,
      friction: 0.8,
      frictionStatic: 0.9,
      frictionAir: 0.012,
      restitution: 0.02,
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

  function getDockTargetAngle() {
    const centerA = getWorldPoint(magnet1.body, {
      x: -magnet1.geometry.centerOfMass.x,
      y: -magnet1.geometry.centerOfMass.y
    })
    const centerB = getWorldPoint(magnet2.body, {
      x: -magnet2.geometry.centerOfMass.x,
      y: -magnet2.geometry.centerOfMass.y
    })
    return centerB.y >= centerA.y ? 0 : Math.PI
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
    const targetAngle = getDockTargetAngle()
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

  function updateMagnetHover(pointerX, pointerY) {
    if(!magnet1 || magnetDocking || magnetsConnected) return

    const point = { x: pointerX, y: pointerY }
    if(!cursorConstraint && Matter.Query.point([magnet1.body], point).length) {
      const localPoint = magnet1.geometry.grabPoint
      const worldPoint = getWorldPoint(magnet1.body, localPoint)
      cursorOffset = {
        x: worldPoint.x - pointerX,
        y: worldPoint.y - pointerY
      }
      cursorConstraint = Matter.Constraint.create({
        bodyB: magnet1.body,
        pointA: worldPoint,
        pointB: localPoint,
        length: 0,
        stiffness: 0.9,
        damping: 0.2
      })
      Matter.Composite.add(engine.world, cursorConstraint)
      Matter.Sleeping.set(magnet1.body, false)
    }

    if(cursorConstraint) {
      cursorConstraint.pointA = {
        x: pointerX + cursorOffset.x,
        y: pointerY + cursorOffset.y
      }
    }
  }

  function removeGroundCollision(object) {
    for(const part of object.body.parts) {
      part.collisionFilter.mask &= ~groundCategory
    }
  }

  function connectMagnets() {
    const bodyA = magnet1.body
    const bodyB = magnet2.body
    const totalMass = bodyA.mass + bodyB.mass
    const sharedVelocity = {
      x: (bodyA.velocity.x * bodyA.mass + bodyB.velocity.x * bodyB.mass) / totalMass,
      y: (bodyA.velocity.y * bodyA.mass + bodyB.velocity.y * bodyB.mass) / totalMass
    }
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
    if(cursorConstraint) {
      Matter.Composite.remove(engine.world, cursorConstraint)
      cursorConstraint = null
      cursorOffset = null
    }
    for(const object of objects) {
      if(object.kind === "object") removeGroundCollision(object)
    }
  }

  function updateMagnetDocking() {
    if(!magnet1 || magnetsConnected) return

    const contacts = getFootContacts()
    const targetAngle = getDockTargetAngle()
    const angleA = Math.abs(getAngleDifference(targetAngle, magnet1.body.angle))
    const angleB = Math.abs(getAngleDifference(targetAngle, magnet2.body.angle))
    if(!magnetDocking) {
      const feetAreClose = contacts.every(
        contact => contact.distance <= magnetCaptureDistance
      )
      const feetAreEven = Math.abs(contacts[0].distance - contacts[1].distance)
        <= commonSvgSize * 0.15
      if(!feetAreClose || !feetAreEven || angleA > 0.2 || angleB > 0.2) return

      magnetDocking = true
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
      if(cursorConstraint) {
        Matter.Composite.remove(engine.world, cursorConstraint)
        cursorConstraint = null
        cursorOffset = null
      }
      return
    }

    const feetAreStillClose = contacts.every(
      contact => contact.distance <= commonSvgSize * 0.75
    )
    if(!feetAreStillClose || angleA > 0.45 || angleB > 0.45) {
      Matter.Composite.remove(engine.world, dockingConstraints)
      dockingConstraints = []
      magnetDocking = false
      return
    }

    const feetAreAligned = contacts.every(
      contact => contact.distance <= commonSvgSize * 0.025
    )
    if(feetAreAligned && angleA < 0.04 && angleB < 0.04) {
      connectMagnets()
    }
  }

  function createDraggableMagnet() {
    magnet1 = createBody("magnet", {
      x: canvas.width / 2,
      y: commonSvgSize / 2
    }, "magnet")
    Matter.Sleeping.set(magnet1.body, false)
  }

  function update(dt, pointerX, pointerY) {
    const frameDt = Math.min(Math.max(dt, 0), 1 / 60)
    timeSinceStart += frameDt

    updateMagnetHover(pointerX, pointerY)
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
        createDraggableMagnet()
      }
    }

    if(magnetsConnected && !magnetHasDropped) {
      magnetReleaseTime += frameDt
      if(magnetReleaseTime >= magnetReleaseDelay) {
        magnetHasDropped = true
        removeGroundCollision(magnet1)
        removeGroundCollision(magnet2)
      }
    }
  }

  const spawnPositions = createSpawnPositions(initialObjectCount + 1)
  createWalls()
  for(let i = 0; i < initialObjectCount; i++) {
    const assetIndex = Math.floor(Math.random() * 6)
    const assetId = assetIndex === 0 ? "object" : `object${assetIndex + 1}`
    createBody(assetId, spawnPositions[i], "object")
  }
  magnet2 = createBody("magnet2", spawnPositions[initialObjectCount], "magnet2")

  return {
    commonSvgSize,
    objects,
    update,
    get magnetsConnected() {
      return magnetsConnected
    }
  }
}
