export type Input = ReturnType<typeof createInput>

export function createInput(pixelRatio: number) {

    let inputX = 0
    let inputY = 0
    let wasPressed = false
    let isPressed = false
    let pressedThisFrame = false
    let releasedThisFrame = false
    let canceledThisFrame = false
    let inputStarted = false

    function updatePointerPosition(event: PointerEvent) {
        inputX = event.clientX
        inputY = event.clientY
        inputStarted = true
    }

    window.addEventListener("pointerdown", event => {
        if (!event.isPrimary)
            return

        updatePointerPosition(event)
        if (!isPressed)
            pressedThisFrame = true
        isPressed = true
        if (event.target instanceof Element)
            event.target.setPointerCapture(event.pointerId)
    })
    window.addEventListener("pointerup", event => {
        if (!event.isPrimary)
            return

        updatePointerPosition(event)
        if (isPressed)
            releasedThisFrame = true
        isPressed = false
    })
    window.addEventListener("pointercancel", event => {
        if (event.isPrimary) {
            isPressed = false
            canceledThisFrame = true
        }
    })
    window.addEventListener("pointermove", event => {
        if (event.isPrimary)
            updatePointerPosition(event)
    })

    function update() {
        wasPressed = isPressed
        pressedThisFrame = false
        releasedThisFrame = false
        canceledThisFrame = false
    }

    return {
        update,
        /** Pointer x position in canvas pixels */
        getX: () => inputX * pixelRatio,
        /** Pointer y position in canvas pixels */
        getY: () => inputY * pixelRatio,
        /** True while the button is held down */
        isPressed: () => isPressed,
        /** True only in the frame the button was pressed */
        isDown: () => pressedThisFrame || isPressed && !wasPressed,
        /** True only in the frame the button was released */
        isUp: () => releasedThisFrame || !isPressed && wasPressed && !canceledThisFrame,
        /** True once the pointer has moved at least once */
        hasStarted: () => inputStarted
    }
}
