import { dist, lerp, map } from "countdown-engine/math"

/**
 * 2D particle physics using XPBD (extended position based dynamics, "small steps" variant):
 * every frame is split into substeps, each substep moves the bodies and then solves every constraint once.
 * Constraints use compliance (inverse stiffness): 0 is rigid, larger values are softer,
 * and the result doesn't depend on frame rate or substep count.
 *
 * Units: everything you draw is in pixels (positions, velocities in px/s, radius, link distance),
 * everything physical is in SI units (gravity in m/s², mass in kg, forces in N, compliance in m/N and rad/(N·m)).
 * `pixelsPerMeter`, set when creating the simulation, converts between the two.
 *
 * Start bodies in a state that satisfies the rigid constraints: a rigid constraint that is far off
 * snaps into place within one substep, which turns into a big jump in velocity.
 * To move towards a different angle or length smoothly, give the constraint some compliance.
 *
 * Soft constraints are springs: without damping they keep oscillating (only the bodies' drag slows them down).
 * Constraint damping only resists how fast the constraint is stretching or bending, it doesn't slow down the bodies otherwise.
 */

export const XpbdLinkMode = {
    Push: "push",
    Pull: "pull",
    PushAndPull: "push_and_pull"
} as const

export type XpbdLinkModeType = typeof XpbdLinkMode[keyof typeof XpbdLinkMode]

export interface XpbdBody {
    /** px */
    positionX: number
    positionY: number
    /** px/s */
    velocityX: number
    velocityY: number
    /** Position before the current substep (internal) */
    prevPositionX?: number
    prevPositionY?: number
    /** m/s², accumulated by addForce, cleared every frame */
    accelerationX: number
    accelerationY: number
    /** kg */
    mass: number
    /** Fixed bodies are not moved by the simulation, but can be moved by code (e.g. dragging) */
    isFixed: boolean
    /** Air resistance: fraction of velocity lost per second, roughly */
    drag: number
    /** px */
    radius: number
}

export interface XpbdLink {
    mode: XpbdLinkModeType
    bodyA: XpbdBody
    bodyB: XpbdBody
    /** m/N. 0 = rigid, larger = stretchier. Stretch (m) = force (N) * compliance */
    compliance: number
    /** N·s/m. Resists stretching speed, only has an effect if compliance > 0 */
    damping: number
    /** px */
    distance: number
}

/**
 * Keeps the bend angle at `bodyB` (the joint) between `minAngle` and `maxAngle`.
 * The bend angle is the signed angle (radians) from the direction A→B to the direction B→C:
 * 0 means A, B and C lie on a straight line, positive values bend clockwise on screen (y down).
 */
export interface XpbdAngleConstraint {
    bodyA: XpbdBody
    bodyB: XpbdBody
    bodyC: XpbdBody
    /** rad/(N·m). 0 = rigid, larger = bendier. Bend (radians) = torque (N·m) * compliance */
    compliance: number
    /** N·m·s/rad. Resists bending speed, only has an effect if compliance > 0 */
    damping: number
    minAngle: number
    maxAngle: number
}

export interface XpbdBodyOptions {
    /** px */
    positionX?: number
    positionY?: number
    /** px/s */
    velocityX?: number
    velocityY?: number
    /** kg, defaults to 1 */
    mass?: number
    drag?: number
    isFixed?: boolean
    radius?: number
}

export interface XpbdLinkOptions {
    bodyA: XpbdBody
    bodyB: XpbdBody
    /** Rest length in px. Defaults to the current distance between the bodies */
    distance?: number
    mode?: XpbdLinkModeType
    /**
     * m/N. 0 = rigid (default), larger = stretchier. Stretch (m) = force (N) * compliance,
     * e.g. 0.001: hanging 1 kg on the link stretches it by about 1 cm
     */
    compliance?: number
    /**
     * N·s/m, defaults to 0. Stops the link from bouncing like a spring, only has an effect if compliance > 0.
     * No bounce at all (critical damping) ≈ 2 * √(mass / compliance), e.g. 200 for 1 kg and compliance 1e-4
     */
    damping?: number
}

export interface XpbdAngleConstraintOptions {
    bodyA: XpbdBody
    /** The joint */
    bodyB: XpbdBody
    bodyC: XpbdBody
    /** Target bend angle in radians, sets both minAngle and maxAngle. Defaults to the current bend angle */
    angle?: number
    /** Start of the allowed range in radians. Defaults to `angle` */
    minAngle?: number
    /**
     * End of the allowed range in radians. Defaults to `angle`.
     * The range goes forward from minAngle to maxAngle, so minAngle: 2.8, maxAngle: -2.8 is a small range around PI (folded back)
     */
    maxAngle?: number
    /**
     * rad/(N·m). 0 = rigid (default), larger = bendier. Bend (radians) = torque (N·m) * compliance,
     * torque = force (N) * arm length (m).
     * E.g. a 2 m arm of 10 bodies with 1 kg each under earth gravity: 1e-4 barely sags, 1e-3 sags clearly, 1e-2 is floppy
     */
    compliance?: number
    /**
     * N·m·s/rad, defaults to 0. Stops the joint from wobbling, only has an effect if compliance > 0.
     * No wobble at all (critical damping) ≈ 2 * √(inertia / compliance), inertia ≈ mass (kg) * arm length² (m²) of what the joint swings
     */
    damping?: number
}

export interface XpbdChainOptions {
    startPositionX: number
    startPositionY: number
    endPositionX: number
    endPositionY: number
    elementCount: number
    bodyOptions?: XpbdBodyOptions
    linkOptions?: Omit<XpbdLinkOptions, "bodyA" | "bodyB">
    /** If set, an angle constraint is added at every inner body of the chain */
    angleOptions?: Omit<XpbdAngleConstraintOptions, "bodyA" | "bodyB" | "bodyC">
}

export interface XpbdBounds {
    left?: number
    right?: number
    top?: number
    bottom?: number
    /** 0 = no bounce, 1 = perfect bounce. Defaults to 0.5 */
    bounce?: number
    /** Friction coefficient when sliding along a bound. Defaults to 0.5 */
    friction?: number
}

export interface XpbdPhysicsOptions {
    /** Simulation scale: how many pixels are one meter. Defaults to 100 */
    pixelsPerMeter?: number
}

export class XpbdPhysics {

    /** Simulation scale: how many pixels are one meter */
    readonly pixelsPerMeter: number
    links: XpbdLink[] = []
    angleConstraints: XpbdAngleConstraint[] = []
    bodies: XpbdBody[] = []
    /** More substeps = stiffer and more accurate, but slower */
    substeps = 16
    /** m/s², e.g. 9.81 for earth */
    gravityX = 0
    gravityY = 0
    /** px */
    bounds: XpbdBounds | undefined

    constructor({ pixelsPerMeter }: XpbdPhysicsOptions = {}) {

        this.pixelsPerMeter = pixelsPerMeter ?? 100
    }

    /** Converts meters to pixels */
    toPixels(meters: number) {

        return meters * this.pixelsPerMeter
    }

    /** Converts pixels to meters */
    toMeters(pixels: number) {

        return pixels / this.pixelsPerMeter
    }

    createChain({ startPositionX, startPositionY, endPositionX, endPositionY, elementCount, bodyOptions, linkOptions, angleOptions }: XpbdChainOptions) {

        const bodies: XpbdBody[] = []
        const links: XpbdLink[] = []
        const angleConstraints: XpbdAngleConstraint[] = []
        for (let i = 0; i < elementCount; i++) {

            const t = map(i, 0, elementCount - 1, 0, 1)
            const x = lerp(startPositionX, endPositionX, t)
            const y = lerp(startPositionY, endPositionY, t)
            const b = this.createBody({
                ...bodyOptions,
                positionX: x,
                positionY: y,
            })

            bodies.push(b)

            if (i > 0) {
                const link = this.createLink({
                    ...linkOptions,
                    bodyA: bodies[i - 1],
                    bodyB: bodies[i]
                })
                links.push(link)
            }

            if (angleOptions && i > 1) {
                angleConstraints.push(this.createAngleConstraint({
                    ...angleOptions,
                    bodyA: bodies[i - 2],
                    bodyB: bodies[i - 1],
                    bodyC: bodies[i]
                }))
            }
        }
        return {
            bodies,
            links,
            angleConstraints
        }
    }

    createLink({ bodyA, bodyB, distance, mode, compliance, damping }: XpbdLinkOptions): XpbdLink {

        const link: XpbdLink = {
            mode: mode ?? XpbdLinkMode.PushAndPull,
            bodyA,
            bodyB,
            compliance: compliance ?? 0,
            damping: damping ?? 0,
            distance: distance ?? dist(bodyA.positionX, bodyA.positionY, bodyB.positionX, bodyB.positionY)
        }
        this.links.push(link)
        return link
    }

    destroyLink(link: XpbdLink) {

        const id = this.links.indexOf(link)
        if (id === -1) {
            console.warn("can't destroy link", link, " because it is not part of the physics engine anymore. Possibly it was destroyed earlier.")
            return
        }
        this.links.splice(id, 1)
    }

    createAngleConstraint({ bodyA, bodyB, bodyC, angle, minAngle, maxAngle, compliance, damping }: XpbdAngleConstraintOptions): XpbdAngleConstraint {

        const restAngle = angle ?? bendAngle(bodyA, bodyB, bodyC)
        const constraint: XpbdAngleConstraint = {
            bodyA,
            bodyB,
            bodyC,
            compliance: compliance ?? 0,
            damping: damping ?? 0,
            minAngle: minAngle ?? restAngle,
            maxAngle: maxAngle ?? restAngle
        }
        this.angleConstraints.push(constraint)
        return constraint
    }

    destroyAngleConstraint(constraint: XpbdAngleConstraint) {

        const id = this.angleConstraints.indexOf(constraint)
        if (id === -1) {
            console.warn("can't destroy angle constraint", constraint, " because it is not part of the physics engine anymore. Possibly it was destroyed earlier.")
            return
        }
        this.angleConstraints.splice(id, 1)
    }

    createBody({ positionX, positionY, velocityX, velocityY, mass, drag, isFixed, radius }: XpbdBodyOptions = {}): XpbdBody {

        const body: XpbdBody = {
            positionX: positionX ?? 0,
            positionY: positionY ?? 0,
            velocityX: velocityX ?? 0,
            velocityY: velocityY ?? 0,
            accelerationX: 0,
            accelerationY: 0,
            mass: mass ?? 1,
            isFixed: isFixed ?? false,
            drag: drag ?? 0,
            radius: radius ?? 0
        }
        this.bodies.push(body)
        return body
    }

    destroyBody(body: XpbdBody) {

        const id = this.bodies.indexOf(body)
        if (id === -1) {
            console.warn("can't destroy body", body, " because it is not part of the physics engine anymore. Possibly it was destroyed earlier.")
            return
        }
        this.bodies.splice(id, 1)
    }

    /** @param dt delta time in seconds */
    update(dt: number) {

        dt = Math.min(1 / 30, dt)
        if (dt <= 0)
            return

        const substeps = Math.max(1, Math.round(this.substeps))
        const h = dt / substeps
        // the solver works in pixels: accelerations are converted from m/s² to px/s²
        const ppm = this.pixelsPerMeter

        // fixed bodies may have been moved by code since the last frame (e.g. dragged):
        // remember where they came from, so they move smoothly through the substeps and keep their velocity when released
        const fixedBodies: { body: XpbdBody, fromX: number, fromY: number, toX: number, toY: number }[] = []
        for (const body of this.bodies) {
            if (!body.isFixed)
                continue
            const fromX = body.prevPositionX ?? body.positionX
            const fromY = body.prevPositionY ?? body.positionY
            body.velocityX = (body.positionX - fromX) / dt
            body.velocityY = (body.positionY - fromY) / dt
            fixedBodies.push({ body, fromX, fromY, toX: body.positionX, toY: body.positionY })
        }

        for (let step = 0; step < substeps; step++) {

            // move
            for (const body of this.bodies) {

                body.prevPositionX = body.positionX
                body.prevPositionY = body.positionY
                if (body.isFixed)
                    continue

                const dragMulti = Math.exp(-h * body.drag)
                body.velocityX = (body.velocityX + (body.accelerationX + this.gravityX) * ppm * h) * dragMulti
                body.velocityY = (body.velocityY + (body.accelerationY + this.gravityY) * ppm * h) * dragMulti
                body.positionX += body.velocityX * h
                body.positionY += body.velocityY * h
            }
            const t = (step + 1) / substeps
            for (const f of fixedBodies) {
                f.body.positionX = lerp(f.fromX, f.toX, t)
                f.body.positionY = lerp(f.fromY, f.toY, t)
            }

            // solve constraints
            for (const link of this.links)
                solveLink(link, h)
            for (const constraint of this.angleConstraints)
                solveAngleConstraint(constraint, h, ppm)
            if (this.bounds)
                this.solveBoundsPositions()

            // the velocity is whatever the bodies actually moved
            for (const body of this.bodies) {
                if (body.isFixed)
                    continue
                body.velocityX = (body.positionX - body.prevPositionX!) / h
                body.velocityY = (body.positionY - body.prevPositionY!) / h
            }
            if (this.bounds)
                this.solveBoundsVelocities(h)
        }

        for (const body of this.bodies) {
            body.prevPositionX = body.positionX
            body.prevPositionY = body.positionY
            body.accelerationX = 0
            body.accelerationY = 0
        }
    }

    private solveBoundsPositions() {

        const b = this.bounds!
        for (const body of this.bodies) {
            if (body.isFixed)
                continue
            if (b.left !== undefined && body.positionX < b.left + body.radius)
                body.positionX = b.left + body.radius
            if (b.right !== undefined && body.positionX > b.right - body.radius)
                body.positionX = b.right - body.radius
            if (b.top !== undefined && body.positionY < b.top + body.radius)
                body.positionY = b.top + body.radius
            if (b.bottom !== undefined && body.positionY > b.bottom - body.radius)
                body.positionY = b.bottom - body.radius
        }
    }

    /** Bounce and friction for bodies touching a bound */
    private solveBoundsVelocities(h: number) {

        const b = this.bounds!
        const bounce = b.bounce ?? 0.5
        const friction = b.friction ?? 0.5
        // don't bounce slow contacts, otherwise resting bodies jitter
        const minBounceSpeed = 2 * Math.hypot(this.gravityX, this.gravityY) * this.pixelsPerMeter * h

        for (const body of this.bodies) {
            if (body.isFixed)
                continue
            // normal pointing away from the bound, into the allowed area
            const contacts: [number, number][] = []
            if (b.left !== undefined && body.positionX <= b.left + body.radius)
                contacts.push([1, 0])
            if (b.right !== undefined && body.positionX >= b.right - body.radius)
                contacts.push([-1, 0])
            if (b.top !== undefined && body.positionY <= b.top + body.radius)
                contacts.push([0, 1])
            if (b.bottom !== undefined && body.positionY >= b.bottom - body.radius)
                contacts.push([0, -1])

            for (const [nx, ny] of contacts) {
                const prevX = body.prevPositionX!, prevY = body.prevPositionY!
                // velocity before this substep's corrections decides how hard the impact was
                const vn = body.velocityX * nx + body.velocityY * ny
                const incoming = ((body.positionX - prevX) * nx + (body.positionY - prevY) * ny) / h
                const impactSpeed = Math.min(incoming, vn)
                const newVn = impactSpeed < -minBounceSpeed ? -impactSpeed * bounce : 0
                const deltaVn = newVn - vn

                // coulomb friction: tangential speed is reduced in proportion to the normal impulse
                const tx = -ny, ty = nx
                const vt = body.velocityX * tx + body.velocityY * ty
                const newVt = Math.sign(vt) * Math.max(0, Math.abs(vt) - friction * Math.abs(deltaVn))

                body.velocityX = nx * newVn + tx * newVt
                body.velocityY = ny * newVn + ty * newVt
            }
        }
    }

    /** Draw all links and bodies on top of the current frame, for debugging */
    displayDebug(ctx: CanvasRenderingContext2D) {

        ctx.save()
        ctx.resetTransform()

        ctx.strokeStyle = "rgba(0, 0, 255, 0.5)"
        ctx.lineWidth = 2
        ctx.beginPath()
        for (const link of this.links) {
            ctx.moveTo(link.bodyA.positionX, link.bodyA.positionY)
            ctx.lineTo(link.bodyB.positionX, link.bodyB.positionY)
        }
        ctx.stroke()

        // allowed range of each angle constraint: directions B→C may point to
        ctx.strokeStyle = "rgba(255, 0, 128, 0.6)"
        for (const c of this.angleConstraints) {
            const base = Math.atan2(c.bodyB.positionY - c.bodyA.positionY, c.bodyB.positionX - c.bodyA.positionX)
            const radius = 12
            ctx.beginPath()
            const span = angleSpan(c)
            if (span < 0.01) {
                const a = base + c.minAngle
                ctx.moveTo(c.bodyB.positionX, c.bodyB.positionY)
                ctx.lineTo(c.bodyB.positionX + Math.cos(a) * radius, c.bodyB.positionY + Math.sin(a) * radius)
            }
            else {
                ctx.moveTo(c.bodyB.positionX, c.bodyB.positionY)
                ctx.arc(c.bodyB.positionX, c.bodyB.positionY, radius, base + c.minAngle, base + c.minAngle + Math.min(span, TWO_PI))
                ctx.closePath()
            }
            ctx.stroke()
        }

        ctx.fillStyle = "rgb(0, 0, 255)"
        for (const body of this.bodies) {
            ctx.beginPath()
            ctx.arc(body.positionX, body.positionY, 4, 0, Math.PI * 2)
            ctx.fill()
        }
        ctx.restore()
    }

    /** Applies a force (N) for the current frame. Heavier bodies accelerate less */
    addForce(body: XpbdBody, x?: number, y?: number) {

        body.accelerationX += (x ?? 0) / body.mass
        body.accelerationY += (y ?? 0) / body.mass
    }
}

/** Signed angle (radians, -PI..PI) from the direction A→B to the direction B→C. 0 = straight */
export function bendAngle(bodyA: XpbdBody, bodyB: XpbdBody, bodyC: XpbdBody) {

    const abX = bodyB.positionX - bodyA.positionX
    const abY = bodyB.positionY - bodyA.positionY
    const bcX = bodyC.positionX - bodyB.positionX
    const bcY = bodyC.positionY - bodyB.positionY
    return Math.atan2(abX * bcY - abY * bcX, abX * bcX + abY * bcY)
}

const TWO_PI = Math.PI * 2

function positiveModulo(a: number, n: number) {

    return ((a % n) + n) % n
}

/** Size of the allowed range, going forward from minAngle to maxAngle */
function angleSpan(c: XpbdAngleConstraint) {

    const span = c.maxAngle - c.minAngle
    return span < 0 ? positiveModulo(span, TWO_PI) : span
}

function inverseMass(body: XpbdBody) {

    return body.isFixed ? 0 : 1 / body.mass
}

/**
 * XPBD step for one constraint, with one solve per substep (the lagrange multiplier starts at 0):
 * Δλ = (-C - γ ΔC) / ((1 + γ) Σ w |∇C|² + α̃)
 * with α̃ = compliance / h² (softness) and γ = compliance * damping / h (damping, unitless),
 * ΔC = how much the constraint changed during this substep (∇C · (x - previous x)).
 * See Macklin et al. 2016, "XPBD: Position-Based Simulation of Compliant Constrained Dynamics"
 */
function xpbdLambda(error: number, errorChange: number, weightSum: number, alphaTilde: number, gamma: number) {

    return (-error - gamma * errorChange) / ((1 + gamma) * weightSum + alphaTilde)
}

/** XPBD distance constraint */
function solveLink(link: XpbdLink, h: number) {

    const { bodyA, bodyB } = link
    const wA = inverseMass(bodyA)
    const wB = inverseMass(bodyB)
    if (wA + wB === 0)
        return

    const dx = bodyB.positionX - bodyA.positionX
    const dy = bodyB.positionY - bodyA.positionY
    const length = Math.hypot(dx, dy)
    if (length < 1e-9)
        return

    const error = length - link.distance
    if (link.mode === XpbdLinkMode.Push && error > 0)
        return
    if (link.mode === XpbdLinkMode.Pull && error < 0)
        return

    const nx = dx / length
    const ny = dy / length
    // link compliance (m/N) is the same in pixels: stretch in px = force * compliance * px per meter
    const alphaTilde = link.compliance / (h * h)
    const gamma = link.compliance * link.damping / h
    let errorChange = 0
    if (gamma > 0) {
        const relX = (bodyB.positionX - bodyB.prevPositionX!) - (bodyA.positionX - bodyA.prevPositionX!)
        const relY = (bodyB.positionY - bodyB.prevPositionY!) - (bodyA.positionY - bodyA.prevPositionY!)
        errorChange = relX * nx + relY * ny
    }
    const lambda = xpbdLambda(error, errorChange, wA + wB, alphaTilde, gamma)
    bodyA.positionX -= wA * lambda * nx
    bodyA.positionY -= wA * lambda * ny
    bodyB.positionX += wB * lambda * nx
    bodyB.positionY += wB * lambda * ny
}

/** Largest correction (radians) a single substep applies, so huge violations don't make bodies explode */
const MAX_ANGLE_STEP = 0.5

/** XPBD angle constraint: every free body is pushed along the direction that changes the angle fastest */
function solveAngleConstraint(c: XpbdAngleConstraint, h: number, pixelsPerMeter: number) {

    const { bodyA, bodyB, bodyC } = c

    const abX = bodyB.positionX - bodyA.positionX
    const abY = bodyB.positionY - bodyA.positionY
    const bcX = bodyC.positionX - bodyB.positionX
    const bcY = bodyC.positionY - bodyB.positionY
    const abLenSqr = abX * abX + abY * abY
    const bcLenSqr = bcX * bcX + bcY * bcY
    if (abLenSqr < 1e-10 || bcLenSqr < 1e-10)
        return

    const angle = Math.atan2(abX * bcY - abY * bcX, abX * bcX + abY * bcY)

    // the allowed range runs from minAngle forward to maxAngle, so it may cross PI
    const span = angleSpan(c)
    if (span >= TWO_PI)
        return
    const offset = positiveModulo(angle - c.minAngle, TWO_PI)
    if (offset <= span)
        return

    // outside: the error is the distance to the closer limit, back to maxAngle or forward to minAngle
    const toMax = span - offset
    const toMin = TWO_PI - offset
    let correction = -toMax < toMin ? toMax : toMin
    correction = Math.max(-MAX_ANGLE_STEP, Math.min(MAX_ANGLE_STEP, correction))

    // gradients: how the angle changes when each body moves (perpendicular to the arms)
    const gAX = -abY / abLenSqr, gAY = abX / abLenSqr
    const gCX = -bcY / bcLenSqr, gCY = bcX / bcLenSqr
    const gBX = -gAX - gCX, gBY = -gAY - gCY

    const wA = inverseMass(bodyA)
    const wB = inverseMass(bodyB)
    const wC = inverseMass(bodyC)
    const sum = wA * (gAX * gAX + gAY * gAY) + wB * (gBX * gBX + gBY * gBY) + wC * (gCX * gCX + gCY * gCY)
    if (sum < 1e-12)
        return

    // the gradients are per pixel, so the angle compliance (rad/(N·m)) is converted with 1 / ppm²
    const alphaTilde = c.compliance / (h * h * pixelsPerMeter * pixelsPerMeter)
    const gamma = c.compliance * c.damping / h
    let errorChange = 0
    if (gamma > 0) {
        errorChange =
            gAX * (bodyA.positionX - bodyA.prevPositionX!) + gAY * (bodyA.positionY - bodyA.prevPositionY!) +
            gBX * (bodyB.positionX - bodyB.prevPositionX!) + gBY * (bodyB.positionY - bodyB.prevPositionY!) +
            gCX * (bodyC.positionX - bodyC.prevPositionX!) + gCY * (bodyC.positionY - bodyC.prevPositionY!)
    }
    const lambda = xpbdLambda(-correction, errorChange, sum, alphaTilde, gamma)
    bodyA.positionX += lambda * wA * gAX
    bodyA.positionY += lambda * wA * gAY
    bodyB.positionX += lambda * wB * gBX
    bodyB.positionY += lambda * wB * gBY
    bodyC.positionX += lambda * wC * gCX
    bodyC.positionY += lambda * wC * gCY
}
