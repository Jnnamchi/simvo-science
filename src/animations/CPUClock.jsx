import { useEffect, useRef } from 'react'
import p5 from 'p5'

export default function CPUClock() {
  const containerRef = useRef(null)

  useEffect(() => {
    const container = containerRef.current

    const sketch = (p) => {
      let loopProgress = 0     // distance travelled by the pulse since it last left the gate
      let propagatingOn = true // true = an ON pulse is currently travelling out of the gate

      const HZ_MIN = 1
      const HZ_MAX = 100
      let sliderT = 0       // 0 = 1 Hz, 1 = 100 Hz
      let hz = HZ_MIN

      const SLIDER_W = 200
      const THUMB_R = 9
      let sliderDragging = false

      function sliderGeom() {
        const boxSize = Math.min(p.width, p.height) * 0.55
        const cy = p.height / 2 + boxSize / 2 + 52
        const x1 = p.width / 2 - SLIDER_W / 2
        const x2 = p.width / 2 + SLIDER_W / 2
        return { x1, x2, cy, thumbX: x1 + sliderT * SLIDER_W }
      }

      p.setup = () => {
        p.createCanvas(container.offsetWidth, container.offsetHeight)
        p.frameRate(60)
      }

      function getSquare() {
        const size = Math.min(p.width, p.height) * 0.28
        return {
          x: p.width / 2 - size / 2,
          y: p.height / 2 - size / 2,
          size,
        }
      }

      function pointOnSquare(sq, t) {
        const perim = sq.size * 4
        let d = ((t % 1) + 1) % 1 * perim
        const s = sq.size
        if (d < s)     return { x: sq.x + d,               y: sq.y }
        if (d < 2 * s) return { x: sq.x + s,               y: sq.y + (d - s) }
        if (d < 3 * s) return { x: sq.x + s - (d - 2 * s), y: sq.y + s }
                       return { x: sq.x,                    y: sq.y + s - (d - 3 * s) }
      }

      function glowLine(x1, y1, x2, y2, r, g, b, w) {
        p.stroke(r, g, b, 40); p.strokeWeight(w * 8); p.line(x1, y1, x2, y2)
        p.stroke(r, g, b, 90); p.strokeWeight(w * 4); p.line(x1, y1, x2, y2)
        p.stroke(r, g, b, 255); p.strokeWeight(w * 1.4); p.line(x1, y1, x2, y2)
      }

      function dimLine(x1, y1, x2, y2) {
        p.stroke(150, 162, 192, 230)
        p.strokeWeight(1.5)
        p.line(x1, y1, x2, y2)
      }

      function drawPulse(x, y, energized) {
        p.noStroke()
        if (energized) {
          p.fill(255, 232, 150, 45); p.ellipse(x, y, 26, 26)
          p.fill(255, 240, 185, 110); p.ellipse(x, y, 14, 14)
          p.fill(255, 252, 230, 255); p.ellipse(x, y, 6, 6)
        } else {
          p.fill(170, 180, 205, 35); p.ellipse(x, y, 26, 26)
          p.fill(185, 195, 218, 80); p.ellipse(x, y, 14, 14)
          p.fill(210, 218, 235, 230); p.ellipse(x, y, 6, 6)
        }
      }

      // NOT gate sitting on the top edge, input on the left, inverted output on the right
      function drawNotGate(cx, cy, halfWidth) {
        const baseX = cx - halfWidth + 2
        const apexX = cx + halfWidth - 7
        const triH = 13

        p.noStroke()
        p.fill(30, 36, 54)
        p.beginShape()
        p.vertex(baseX, cy - triH)
        p.vertex(baseX, cy + triH)
        p.vertex(apexX, cy)
        p.endShape(p.CLOSE)

        p.noFill()
        p.stroke(160, 210, 255, 200)
        p.strokeWeight(1.5)
        p.beginShape()
        p.vertex(baseX, cy - triH)
        p.vertex(baseX, cy + triH)
        p.vertex(apexX, cy)
        p.endShape(p.CLOSE)

        const bubbleX = cx + halfWidth - 3
        p.fill(30, 36, 54)
        p.stroke(160, 210, 255, 200)
        p.strokeWeight(1.5)
        p.ellipse(bubbleX, cy, 7, 7)

        p.noStroke()
        p.fill(160, 210, 255, 160)
        p.textSize(9)
        p.textAlign(p.CENTER)
        p.text('NOT', cx, cy - triH - 8)
      }

      function drawSlider() {
        const { x1, x2, cy, thumbX } = sliderGeom()
        const over = Math.abs(p.mouseX - thumbX) < THUMB_R + 6 &&
                     Math.abs(p.mouseY - cy)     < THUMB_R + 6

        // Track background
        p.strokeCap(p.ROUND)
        p.stroke(95, 108, 138, 230)
        p.strokeWeight(5)
        p.line(x1, cy, x2, cy)

        // Active fill (left of thumb)
        if (sliderT > 0) {
          p.stroke(160, 210, 255, 110)
          p.strokeWeight(5)
          p.line(x1, cy, thumbX, cy)
        }

        // Thumb body
        p.noStroke()
        p.fill(30, 36, 54)
        p.ellipse(thumbX, cy, THUMB_R * 2, THUMB_R * 2)

        // Thumb ring
        p.noFill()
        p.stroke(175, 190, 220, over || sliderDragging ? 255 : 200)
        p.strokeWeight(1.5)
        p.ellipse(thumbX, cy, THUMB_R * 2, THUMB_R * 2)

        // Thumb inner dot
        p.noStroke()
        p.fill(210, 220, 240, over || sliderDragging ? 255 : 200)
        p.ellipse(thumbX, cy, 4, 4)

        // Hz readout above slider
        p.noStroke()
        p.fill(160, 210, 255, 200)
        p.textSize(14)
        p.textAlign(p.CENTER)
        p.text(`${Math.round(hz)} Hz`, p.width / 2, cy - THUMB_R - 12)

        // Min / max end labels
        p.fill(150, 160, 188)
        p.textSize(10)
        p.textAlign(p.LEFT)
        p.text(`${HZ_MIN} Hz`, x1, cy + THUMB_R + 16)
        p.textAlign(p.RIGHT)
        p.text(`${HZ_MAX} Hz`, x2, cy + THUMB_R + 16)

        // Center label
        p.textAlign(p.CENTER)
        p.text('CLOCK SPEED', p.width / 2, cy + THUMB_R + 16)
      }

      p.draw = () => {
        p.background(16, 19, 30)

        const sq = getSquare()
        const perim = sq.size * 4

        // Chip box
        const boxSize = Math.min(p.width, p.height) * 0.55
        const bx = p.width / 2 - boxSize / 2
        const by = p.height / 2 - boxSize / 2
        p.noFill()
        p.stroke(120, 165, 225, 210)
        p.strokeWeight(1.5)
        p.rect(bx, by, boxSize, boxSize, 4)

        // The NOT gate sits centered on the top edge; the wire loop runs from
        // its output pin, clockwise around the square, back to its input pin.
        const GATE_HALF = 16
        const centerD = sq.size / 2
        const outputD = centerD + GATE_HALF
        const loopLen = perim - GATE_HALF * 2

        function loopPointAt(loopPos) {
          const d = (outputD + loopPos) % perim
          return pointOnSquare(sq, d / perim)
        }

        // corners crossed while travelling the loop, expressed in loop-relative distance
        const cornerLoopPos = [0, sq.size, 2 * sq.size, 3 * sq.size]
          .map(cd => ((cd - outputD) + perim * 2) % perim)
          .filter(lp => lp > 0.5 && lp < loopLen - 0.5)
          .sort((a, b) => a - b)

        function drawLoopSpan(loopStart, loopEnd, bright) {
          if (loopEnd <= loopStart) return
          const stops = [
            loopStart,
            ...cornerLoopPos.filter(bp => bp > loopStart + 0.01 && bp < loopEnd - 0.01),
            loopEnd,
          ]
          for (let i = 0; i < stops.length - 1; i++) {
            const pt1 = loopPointAt(stops[i])
            const pt2 = loopPointAt(stops[i + 1])
            if (bright) glowLine(pt1.x, pt1.y, pt2.x, pt2.y, 255, 232, 150, 1.5)
            else dimLine(pt1.x, pt1.y, pt2.x, pt2.y)
          }
        }

        // Advance the pulse: one full lap (a single on OR off pulse) takes 1/hz seconds
        const speed = loopLen * hz / 60
        loopProgress += speed
        if (loopProgress >= loopLen) {
          // at high Hz a single frame can cover several laps — unwrap them all
          // and only flip the gate's state an odd number of times
          const laps = Math.floor(loopProgress / loopLen)
          loopProgress -= laps * loopLen
          if (laps % 2 === 1) propagatingOn = !propagatingOn
        }

        // behind the front: the state just pushed by the gate. Ahead: the state left over from before.
        drawLoopSpan(0, loopProgress, propagatingOn)
        drawLoopSpan(loopProgress, loopLen, !propagatingOn)

        const frontPt = loopPointAt(loopProgress)
        drawPulse(frontPt.x, frontPt.y, propagatingOn)

        const gatePt = pointOnSquare(sq, centerD / perim)
        drawNotGate(gatePt.x, gatePt.y, GATE_HALF)

        drawSlider()
      }

      p.mousePressed = () => {
        const { x1, cy, thumbX } = sliderGeom()
        if (Math.abs(p.mouseX - thumbX) < THUMB_R + 8 &&
            Math.abs(p.mouseY - cy)     < THUMB_R + 8) {
          sliderDragging = true
        }
      }

      p.mouseDragged = () => {
        if (!sliderDragging) return
        const { x1 } = sliderGeom()
        sliderT = Math.max(0, Math.min(1, (p.mouseX - x1) / SLIDER_W))
        hz = HZ_MIN + sliderT * (HZ_MAX - HZ_MIN)
      }

      p.mouseReleased = () => { sliderDragging = false }

      p.windowResized = () => {
        p.resizeCanvas(container.offsetWidth, container.offsetHeight)
      }
    }

    const instance = new p5(sketch, container)
    return () => instance.remove()
  }, [])

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
}
