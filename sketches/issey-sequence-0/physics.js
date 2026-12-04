import Matter from "matter-js"

export function createSequencePhysics(canvas) {
  const commonSvgSize = Math.min(300, canvas.width / 8, canvas.height / 5)
  const initialObjectCount = 30
  const gravityPxPerSecondSquared = 1000
  const magnetRange = commonSvgSize * 1
  const maximumMagnetForce = 0.01
  const maximumGrabSpeed = commonSvgSize * 30
  const magnetCaptureDistance = 40
  const magnetAlignmentTolerance = 1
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
      poles: [{ x: 24.5, y: 182 }, { x: 150.5, y: 182 }],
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
      poles: [{ x: 24.5, y: 182 }, { x: 150.5, y: 182 }],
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

  function moveMagnetToClearSpawn(magnet) {
    const body = magnet.body
    const otherBodies = objects
      .filter(object => object !== magnet)
      .map(object => object.body)
    const margin = Math.min(commonSvgSize * 0.75, canvas.width / 2, canvas.height / 2)
    const gridStep = Math.max(12, commonSvgSize * 0.2)
    const candidates = []
    const offsetX = Math.random() * gridStep
    const offsetY = Math.random() * gridStep
    let bestPosition
    let bestAngle
    let fewestCollisions = Infinity
    let bestClearance = -Infinity

    for(let y = margin + offsetY; y <= canvas.height - margin; y += gridStep) {
      for(let x = margin + offsetX; x <= canvas.width - margin; x += gridStep) {
        candidates.push({ x, y })
      }
    }

    for(const position of candidates) {
      const angleOffset = Math.random() * Math.PI / 4
      Matter.Body.setPosition(body, position)
      for(let orientation = 0; orientation < 8; orientation++) {
        const angle = angleOffset + orientation * Math.PI / 4
        Matter.Body.setAngle(body, angle)

        const collisionCount = Matter.Query.collides(body, otherBodies).length
        if(collisionCount === 0) return

        let clearance = Infinity
        for(const otherBody of otherBodies) {
          const dx = Math.max(
            0,
            body.bounds.min.x - otherBody.bounds.max.x,
            otherBody.bounds.min.x - body.bounds.max.x
          )
          const dy = Math.max(
            0,
            body.bounds.min.y - otherBody.bounds.max.y,
            otherBody.bounds.min.y - body.bounds.max.y
          )
          clearance = Math.min(clearance, Math.hypot(dx, dy))
        }

        if(collisionCount < fewestCollisions
          || (collisionCount === fewestCollisions && clearance > bestClearance)) {
          fewestCollisions = collisionCount
          bestClearance = clearance
          bestPosition = position
          bestAngle = angle
        }
      }
    }

    Matter.Body.setPosition(body, bestPosition)
    Matter.Body.setAngle(body, bestAngle)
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
    const isDraggableMagnet = kind === "magnet"
    const bodyOptions = {
      density: 0.001,
      friction: isDraggableMagnet ? 0 : 0.2,
      frictionStatic: isDraggableMagnet ? 0 : 0.3,
      frictionAir: isDraggableMagnet ? 0 : 0.008,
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

    Matter.Sleeping.set(magnet1.body, false)
    Matter.Sleeping.set(magnet2.body, false)
    const targetAngle = getDockTargetAngle(contacts)
    alignMagnet(magnet1.body, targetAngle, frameDt)
    alignMagnet(magnet2.body, targetAngle, frameDt)

    if(averageDistance === 0) return

    const magnitude = maximumMagnetForce * magnetRange / (magnetRange + averageDistance)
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

  function updateMagnetGrab(pointerX, pointerY, frameDt) {
    if(!magnet1 || magnetsConnected) return

    const body = magnet1.body
    const dx = pointerX - body.position.x
    const dy = pointerY - body.position.y
    const distance = Math.hypot(dx, dy)
    if(distance === 0) {
      Matter.Body.setVelocity(body, { x: 0, y: 0 })
      return
    }

    const maxDistance = maximumGrabSpeed * frameDt
    const amount = distance > maxDistance ? maxDistance / distance : 1
    Matter.Body.setVelocity(body, {
      x: dx * amount,
      y: dy * amount
    })
  }

  function connectMagnets() {
    const bodyA = magnet1.body
    const bodyB = magnet2.body
    Matter.Body.setAngle(bodyB, bodyA.angle)
    const poleA = magnet1.geometry.poles[0]
    const poleB = magnet2.geometry.poles[0]
    const cosine = Math.cos(bodyA.angle)
    const sine = Math.sin(bodyA.angle)
    const localDx = poleA.x - poleB.x
    const localDy = poleA.y - poleB.y
    Matter.Body.setPosition(bodyB, {
      x: bodyA.position.x + localDx * cosine - localDy * sine,
      y: bodyA.position.y + localDx * sine + localDy * cosine
    })
    if(getFootContacts().some(
      contact => contact.distance > magnetAlignmentTolerance
    )) return

    Matter.Body.setVelocity(bodyA, { x: 0, y: 0 })
    Matter.Body.setVelocity(bodyB, { x: 0, y: 0 })
    Matter.Body.setAngularVelocity(bodyA, 0)
    Matter.Body.setAngularVelocity(bodyB, 0)
    Matter.Body.setStatic(bodyA, true)
    Matter.Body.setStatic(bodyB, true)
    magnetsConnected = true
    removeWalls()
    for(const object of objects) {
      Matter.Sleeping.set(object.body, false)
    }
  }

  function tryConnectMagnets() {
    if(!magnet1 || magnetsConnected) return

    const contacts = getFootContacts()
    if(contacts.some(contact => contact.distance <= magnetCaptureDistance)) {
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

    updateMagnetGrab(pointerX, pointerY, frameDt)
    applyMagneticAttraction(frameDt)
    Matter.Engine.update(engine, frameDt * 1000)
    tryConnectMagnets()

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
  moveMagnetToClearSpawn(magnet2)

  return {
    commonSvgSize,
    objects,
    update,
    get magnetsConnected() {
      return magnetsConnected
    }
  }
}
