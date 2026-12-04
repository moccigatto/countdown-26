import "./sketch.css"
import { createAudio } from "./audio.ts"
import { createRenderer } from "./renderer.ts"
import { createInput } from "./input.ts"
import { createLoop, type Loop } from "./loop.ts"
import { createIframeClient } from "./iframeClient.ts"
import * as math from "./math.ts"

/** Called every frame with the time since the last frame, in seconds */
export type UpdateFunction = (deltaTime: number) => void

export type Engine = ReturnType<typeof createEngine>

export function createEngine() {

    const pixelRatio = window.devicePixelRatio
    const transitionDuration = 600

    const renderer = createRenderer(pixelRatio)
    document.body.appendChild(renderer.canvas)
    renderer.resize()

    const fadeInOverlay = document.createElement("div")
    Object.assign(fadeInOverlay.style, {
        position: "fixed",
        inset: "0",
        zIndex: "2147483647",
        backgroundColor: "white",
        opacity: "1",
        pointerEvents: "none",
        transition: `opacity ${transitionDuration}ms linear`
    })
    document.body.appendChild(fadeInOverlay)

    const audio = createAudio()
    const input = createInput(pixelRatio)

    const iframeClient = createIframeClient()

    let activeLoop: Loop | undefined
    let fadeInStarted = false

    /** Start the update loop. Can only be called once. */
    function run(updateFunction: UpdateFunction) {

        if (activeLoop !== undefined) {
            throw new Error("Loop already started")
        }

        activeLoop = createLoop((dt) => {

            if (iframeClient.getState() === iframeClient.STATE.WAITING)
                return

            renderer.resize()
            renderer.ctx.reset()

            updateFunction(dt)
            if (!fadeInStarted) {
                fadeInStarted = true
                void fadeInOverlay.offsetWidth
                fadeInOverlay.style.opacity = "0"
                window.setTimeout(() => fadeInOverlay.remove(), transitionDuration)
            }
            input.update()
        })
    }

    let finished = false
    let finishing = false

    /** Stop the loop and tell the sequence to continue with the next sketch */
    function finish() {
        if (finished || finishing)
            return

        finishing = true

        if (activeLoop) {
            activeLoop.stop()
            activeLoop = undefined
        }

        const overlay = document.createElement("div")
        Object.assign(overlay.style, {
            position: "fixed",
            inset: "0",
            zIndex: "2147483647",
            backgroundColor: "white",
            opacity: "0",
            pointerEvents: "none",
            transition: `opacity ${transitionDuration}ms linear`
        })
        document.body.appendChild(overlay)

        void overlay.offsetWidth
        overlay.style.opacity = "1"
        window.setTimeout(() => {
            if (finished)
                return

            finished = true
            iframeClient.sendFinishSignal()
        }, transitionDuration)
    }

    window.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && iframeClient.getState() === iframeClient.STATE.RUNNING) {
            event.preventDefault()
            finish()
        }
    }, { capture: true })

    return {
        renderer,
        audio,
        input,
        finish,
        run,
        math,
        pixelRatio
    }
}
