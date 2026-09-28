import { useEffect, useRef } from 'react'
import p5 from 'p5'

const WEIGHTS = [128, 64, 32, 16, 8, 4, 2, 1]

const CONTROL_NAMES = [
  'NUL', 'SOH', 'STX', 'ETX', 'EOT', 'ENQ', 'ACK', 'BEL',
  'BS', 'TAB', 'LF', 'VT', 'FF', 'CR', 'SO', 'SI',
  'DLE', 'DC1', 'DC2', 'DC3', 'DC4', 'NAK', 'SYN', 'ETB',
  'CAN', 'EM', 'SUB', 'ESC', 'FS', 'GS', 'RS', 'US',
]

function asciiInfo(value) {
  if (value === 32) return { char: 'SPACE', printable: true }
  if (value > 32 && value < 127) return { char: `'${String.fromCharCode(value)}'`, printable: true }
  if (value < 32) return { char: CONTROL_NAMES[value], printable: false }
  if (value === 127) return { char: 'DEL', printable: false }
  return { char: 'EXT', printable: false }
}

export default function Byte() {
  const containerRef = useRef(null)

  useEffect(() => {
    const container = containerRef.current

    const sketch = (p) => {
      const TRAVEL_MS = 500 // time for the signal to travel the length of a wire

      const wires = WEIGHTS.map(() => ({ state: 'off', travelStart: 0 }))

      function boxGeom() {
        const boxW = Math.min(p.width * 0.6, 480)
        const boxH = Math.min(p.height * 0.82, 580)
        return {
          bx: p.width / 2 - boxW / 2,
          by: p.height / 2 - boxH / 2,
          boxW,
          boxH,
        }
      }

      function rowsGeom() {
        const { bx, by, boxW, boxH } = boxGeom()
        const top = by + 46
        const bottom = by + boxH - 116
        const rowH = (bottom - top) / WEIGHTS.length
        const swX = bx + 46
        const x2 = bx + boxW - 70
        return { bx, by, boxW, boxH, top, rowH, swX, x2 }
      }

      function rowY(i) {
        const { top, rowH } = rowsGeom()
        return top + rowH * (i + 0.5)
      }

      p.setup = () => {
        p.createCanvas(container.offsetWidth, container.offsetHeight)
        p.frameRate(60)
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

      function drawSwitch(x, y, on, hover) {
        const R = 13
        p.noStroke()
        p.fill(30, 36, 54)
        p.ellipse(x, y, R * 2, R * 2)

        if (on) {
          p.noStroke()
          p.fill(255, 232, 150, 70)
          p.ellipse(x, y, R * 2.8, R * 2.8)
        }

        p.noFill()
        if (on) p.stroke(255, 232, 150, 255); else p.stroke(175, 190, 220, hover ? 255 : 200)
        p.strokeWeight(1.5)
        p.ellipse(x, y, R * 2, R * 2)

        p.noStroke()
        if (on) p.fill(255, 248, 215, 255); else p.fill(190, 200, 225, hover ? 240 : 170)
        p.ellipse(x, y, 6, 6)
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

      // the far end of the wire is what actually "reads" the bit — it stays
      // high until the off-signal has finished travelling down the line
      function signalOn(w) {
        return w.state === 'on' || w.state === 'turning_off'
      }

      function byteValue() {
        let v = 0
        wires.forEach((w, i) => { if (signalOn(w)) v += WEIGHTS[i] })
        return v
      }

      function switchHovered(i) {
        const { swX } = rowsGeom()
        const y = rowY(i)
        return p.dist(p.mouseX, p.mouseY, swX, y) < 20
      }

      p.draw = () => {
        p.background(16, 19, 30)

        const { bx, by, boxW, boxH, swX, x2 } = rowsGeom()

        // chip box
        p.noFill()
        p.stroke(120, 165, 225, 210)
        p.strokeWeight(1.5)
        p.rect(bx, by, boxW, boxH, 4)

        // title
        p.noStroke()
        p.fill(160, 210, 255, 200)
        p.textSize(13)
        p.textAlign(p.CENTER)
        p.text('BYTE REGISTER', p.width / 2, by + 26)

        let anyHover = false

        wires.forEach((w, i) => {
          const y = rowY(i)
          const hover = switchHovered(i)
          if (hover) anyHover = true

          // weight label above switch
          p.noStroke()
          p.fill(150, 160, 188)
          p.textSize(10)
          p.textAlign(p.CENTER)
          p.text(WEIGHTS[i], swX, y - 22)

          const wireStartX = swX + 16

          if (w.state === 'off') {
            dimLine(wireStartX, y, x2, y)
          } else if (w.state === 'on') {
            glowLine(wireStartX, y, x2, y, 255, 232, 150, 1.6)
          } else if (w.state === 'turning_on') {
            const elapsed = p.millis() - w.travelStart
            const frac = Math.min(1, elapsed / TRAVEL_MS)
            const frontX = p.lerp(wireStartX, x2, frac)
            dimLine(frontX, y, x2, y)
            if (frontX > wireStartX) glowLine(wireStartX, y, frontX, y, 255, 232, 150, 1.6)
            drawPulse(frontX, y, true)
            if (frac >= 1) w.state = 'on'
          } else if (w.state === 'turning_off') {
            const elapsed = p.millis() - w.travelStart
            const frac = Math.min(1, elapsed / TRAVEL_MS)
            const frontX = p.lerp(wireStartX, x2, frac)
            dimLine(wireStartX, y, frontX, y)
            if (frontX < x2) glowLine(frontX, y, x2, y, 255, 232, 150, 1.6)
            drawPulse(frontX, y, false)
            if (frac >= 1) w.state = 'off'
          }

          // the switch itself flips instantly — only the signal on the wire lags
          drawSwitch(swX, y, w.state === 'on' || w.state === 'turning_on', hover)

          // bit value readout at the end of the wire (reflects what has actually arrived)
          const lit = signalOn(w)
          p.noStroke()
          p.fill(lit ? 255 : 150, lit ? 232 : 158, lit ? 150 : 185, 255)
          p.textSize(13)
          p.textAlign(p.LEFT)
          p.text(lit ? '1' : '0', x2 + 14, y + 4)
        })

        p.cursor(anyHover ? p.HAND : p.ARROW)

        // readout panel
        const value = byteValue()
        const binary = wires.map(w => (signalOn(w) ? '1' : '0')).join('')
        const info = asciiInfo(value)

        const binaryY = by + boxH - 92
        const asciiY = by + boxH - 52
        const decHexY = by + boxH - 18

        p.noStroke()
        p.fill(210, 235, 255, 230)
        p.textSize(20)
        p.textAlign(p.CENTER)
        p.textFont('monospace')
        p.text(binary, p.width / 2, binaryY)
        p.textFont('sans-serif')

        p.fill(240, 248, 255, 245)
        p.textSize(30)
        p.textStyle(p.BOLD)
        p.text(info.char, p.width / 2, asciiY)
        p.textStyle(p.NORMAL)

        p.fill(160, 210, 255, 190)
        p.textSize(12)
        p.text(`DEC ${value}   ·   HEX 0x${value.toString(16).toUpperCase().padStart(2, '0')}`, p.width / 2, decHexY)
      }

      p.mousePressed = () => {
        wires.forEach((w, i) => {
          if (switchHovered(i)) {
            const switchIsOn = w.state === 'on' || w.state === 'turning_on'
            w.state = switchIsOn ? 'turning_off' : 'turning_on'
            w.travelStart = p.millis()
          }
        })
      }

      p.windowResized = () => {
        p.resizeCanvas(container.offsetWidth, container.offsetHeight)
      }
    }

    const instance = new p5(sketch, container)
    return () => instance.remove()
  }, [])

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
}
