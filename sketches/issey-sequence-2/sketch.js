import { createEngine } from "countdown-engine"

const { renderer, input, run, math } = createEngine()
const { ctx, canvas } = renderer

const notchCount = 10
const circleRadius = 100
let addedCircleCount = 0
let mouseAnchorY
let circleAnchorY
let currentY
let progress = 0;
let speed = 0;

function drawCircle(x, y, radius) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fillStyle = "white"
  ctx.strokeStyle = "black"
  ctx.lineWidth = 4
  ctx.fill()
  ctx.stroke()
}

function update(deltaTime) {
  const travelRange = canvas.height / 5
  const top = (canvas.height - travelRange) / 2
  const notchSpacing = travelRange / notchCount
  const centerY = canvas.height / 2
  const mouseY = input.hasStarted() ? input.getY() : centerY

  if(currentY === undefined) {
    mouseAnchorY = mouseY
    circleAnchorY = currentY = centerY
  }

  if(input.isDown()) {
    mouseAnchorY = mouseY
    circleAnchorY = currentY
    addedCircleCount++
  }

  const targetY = circleAnchorY + (mouseY - mouseAnchorY) * 0.5 ** addedCircleCount
  const constrainedY = Math.max(top, Math.min(targetY, top + travelRange))

  if(input.isPressed()) {
    speed += 2* deltaTime;
  }
  else{
    speed -= 2 * deltaTime;
  }
  progress += speed* deltaTime;
  progress = math.clamp(progress, 0, 1);
  if(progress === 0 || progress === 1){
    speed = 0;
  }
  
  //const notch = Math.round((constrainedY - top) / notchSpacing)
  //currentY = top + notch * notchSpacing
  currentY = constrainedY

  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.strokeStyle = "black"
  ctx.lineWidth = 35

  const legLengthMin = 100
  const legLengthMax = 500
  const currentLegLength = math.lerp(legLengthMin, legLengthMax, progress)
  const kneeOffset = math.lerp(-200, 0, progress) // math.map()
  ctx.save();
  ctx.translate(canvas.width / 2+200, canvas.height / 2-100)

  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(kneeOffset, -currentLegLength/2)
  ctx.lineTo(0, -currentLegLength)
  ctx.quadraticCurveTo(0, -currentLegLength-200, -200, -currentLegLength-200)
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.stroke()

  for(let i = 0; i <= addedCircleCount; i++)
    drawCircle(-200, -200-currentLegLength, circleRadius * 0.75 ** i)


  ctx.restore();
}

run(update)
