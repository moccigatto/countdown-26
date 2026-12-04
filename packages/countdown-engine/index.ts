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

    const renderer = createRenderer(pixelRatio)
    document.body.appendChild(renderer.canvas)
    renderer.resize()

    const audio = createAudio()
    const input = createInput(pixelRatio)

    const iframeClient = createIframeClient()

    let activeLoop: Loop | undefined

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
            input.update()
        })
    }

    let finished = false

    /** Stop the loop and tell the sequence to continue with the next sketch */
    function finish() {

        if (activeLoop) {
            activeLoop.stop()
            activeLoop = undefined
        }

        if (!finished) {
            iframeClient.sendFinishSignal()
            finished = true
        }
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
