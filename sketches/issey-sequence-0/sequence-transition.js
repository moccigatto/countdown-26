const transitionDuration = 1000
const transitionStartDelay = 50

function createOverlay(opacity) {
  const overlay = document.createElement("div")
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483647",
    backgroundColor: "white",
    opacity: String(opacity),
    pointerEvents: "none",
    transition: `opacity ${transitionDuration}ms linear`
  })
  return overlay
}

/** Add a white fade at the beginning and end of a sketch sequence. */
export function createWhiteTransition(finish) {
  const fadeIn = createOverlay(1)
  document.body.appendChild(fadeIn)

  let hasStarted = false
  const startFadeIn = () => {
    if(hasStarted) return
    hasStarted = true
    fadeIn.style.opacity = "0"
    window.setTimeout(() => fadeIn.remove(), transitionDuration)
  }

  if(window.self === window.top) {
    window.setTimeout(startFadeIn, transitionStartDelay)
  } else {
    window.addEventListener("message", (event) => {
      if(event.data === "started") {
        window.setTimeout(startFadeIn, transitionStartDelay)
      }
    })
  }

  let isFinishing = false

  return () => {
    if(isFinishing) return
    isFinishing = true

    const fadeOut = createOverlay(0)
    document.body.appendChild(fadeOut)
    window.setTimeout(() => {
      fadeOut.style.opacity = "1"
      window.setTimeout(finish, transitionDuration)
    }, transitionStartDelay)
  }
}
