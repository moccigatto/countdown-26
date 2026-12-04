export type Input = ReturnType<typeof createInput>

export function createInput(pixelRatio: number) {

    let inputX = 0
    let inputY = 0
    let wasPressed = false
    let isPressed = false
    let inputStarted = false

    window.addEventListener("mousedown", () => {
        isPressed = true
    })
    window.addEventListener("mouseup", () => {
        isPressed = false
    })
    window.addEventListener("mouseenter", e => {
        inputX = e.clientX
        inputY = e.clientY
        inputStarted = true
    })
    window.addEventListener("mousemove", e => {
        inputX = e.clientX
        inputY = e.clientY
        inputStarted = true
    })

    function update() {
        wasPressed = isPressed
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
        isDown: () => isPressed && !wasPressed,
        /** True only in the frame the button was released */
        isUp: () => !isPressed && wasPressed,
        /** True once the pointer has moved at least once */
        hasStarted: () => inputStarted
    }
}
