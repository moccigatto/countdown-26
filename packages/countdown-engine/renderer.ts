export type Renderer = ReturnType<typeof createRenderer>

export function createRenderer(pixelRatio: number) {

    const canvas = document.createElement("canvas")

    const ctx = canvas.getContext("2d")!

    function resize() {

        const h = canvas.clientHeight * pixelRatio
        const w = canvas.clientWidth * pixelRatio
        if (h !== canvas.height ||
            w !== canvas.width
        ) {
            canvas.width = w
            canvas.height = h
        }
    }

    /**
     * Scale a fixed-size scene to fit entirely within the current viewport.
     * This keeps 16:9 sequences composed for 1280×720 looking correct at
     * 1920×1080 and on narrower or taller screens without cropping.
     */
    function fitScene(sceneWidth: number, sceneHeight: number) {
        const scale = Math.min(canvas.width / sceneWidth, canvas.height / sceneHeight)

        return {
            scale,
            offsetX: (canvas.width - sceneWidth * scale) / 2,
            offsetY: (canvas.height - sceneHeight * scale) / 2
        }
    }

    return {
        canvas,
        ctx,
        resize,
        fitScene
    }
}
