import { createEngine } from "countdown-engine"

const { renderer, input, run, math } = createEngine()
const { ctx, canvas } = renderer

const notchCount = 10
const circleRadius = 100
let addedCircleCount = 0
let mouseAnchorY
let circleAnchorY
let currentY
let previousMouseY
let pressStartX
let pressStartY
let isDragging = false
let progress = 0;
let speed = 0;
const svgObject = new Image()
svgObject.src = new URL("./assets/Frame 3.svg", import.meta.url).href
const svgObjectX = canvas.width * 0.75
const svgObjectY = canvas.height / 2
const svgObjectScale = 1

function drawCircle(x, y, radius) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fillStyle = "red"
  ctx.strokeStyle = "white"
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
    previousMouseY = mouseY
    pressStartX = input.getX()
    pressStartY = mouseY
    isDragging = false
  }

  if(input.isPressed() || input.isUp()) {
    const dragDistance = Math.hypot(
      input.getX() - pressStartX,
      mouseY - pressStartY
    )
    if(dragDistance >= 8 * window.devicePixelRatio) isDragging = true
  }
  if(input.isUp() && !isDragging && addedCircleCount < 5) addedCircleCount++

  const targetY = circleAnchorY + (mouseY - mouseAnchorY) * 0.5 ** addedCircleCount
  const constrainedY = Math.max(top, Math.min(targetY, top + travelRange))
  const progressSensitivity = 0.5/ Math.max(addedCircleCount, 1)

  if(input.isPressed() && isDragging && mouseY < previousMouseY) {
    speed += 2* deltaTime * progressSensitivity;
  }
  else{
    speed -= 10 * deltaTime;
  }
  previousMouseY = mouseY
  progress += speed* deltaTime;
  progress = math.clamp(progress, 0, 1);
  if(progress === 0 || progress === 1){
    speed = 0;
  }
  

  currentY = constrainedY

  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.strokeStyle = "black"
  ctx.lineWidth = 50

  const legLengthMin = 100
  const legLengthMax = 500
  const currentLegLength = math.lerp(legLengthMin, legLengthMax, progress)
  const kneeOffset = math.lerp(-200, 0, progress) // math.map()
  ctx.save();
  ctx.translate(canvas.width / 2+100, canvas.height / 2+200)

  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(kneeOffset, -currentLegLength/2)
  ctx.lineTo(30, -currentLegLength)
  ctx.quadraticCurveTo(0, -currentLegLength-200, -100, -currentLegLength-200)
  ctx.lineWidth = 50 //how to change the line width of the curve only?

  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(-120, -currentLegLength-230, 80, 0, Math.PI * 2)
  ctx.fillStyle = "black"
  ctx.fill()

  for(let i = 0; i <= addedCircleCount; i++)
    drawCircle(-50, -currentLegLength-250, circleRadius * 0.75 ** i)

  ctx.restore();

  if(svgObject.complete && svgObject.naturalWidth > 0) {
    const width = svgObject.naturalWidth * svgObjectScale
    const height = svgObject.naturalHeight * svgObjectScale
    ctx.drawImage(
      svgObject,
      svgObjectX - width-1000 ,
      svgObjectY - height+330,
      width/2,
      height/2
    )
  }
}

run(update)
