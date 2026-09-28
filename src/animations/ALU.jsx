import { useEffect, useRef } from 'react'
import p5 from 'p5'

const BYTE_WEIGHTS = [128, 64, 32, 16, 8, 4, 2, 1]

const CONTROL_NAMES = [
  'NUL', 'SOH', 'STX', 'ETX', 'EOT', 'ENQ', 'ACK', 'BEL',
  'BS', 'TAB', 'LF', 'VT', 'FF', 'CR', 'SO', 'SI',
  'DLE', 'DC1', 'DC2', 'DC3', 'DC4', 'NAK', 'SYN', 'ETB',
  'CAN', 'EM', 'SUB', 'ESC', 'FS', 'GS', 'RS', 'US',
]

function asciiChar(value) {
  if (value === 32) return 'SPACE'
  if (value > 32 && value < 127) return String.fromCharCode(value)
  if (value < 32) return CONTROL_NAMES[value]
  if (value === 127) return 'DEL'
  return 'EXT'
}

function makeWire() {
  return { state: 'off', travelStart: 0 }
}

// the far end of a wire stays at the old level until the new signal arrives
function signalOn(w) {
  return w.state === 'on' || w.state === 'turning_off'
}

// the switch itself flips instantly; only the wire lags behind
function switchOn(w) {
  return w.state === 'on' || w.state === 'turning_on'
}

export default function ALU() {
  const containerRef = useRef(null)

  useEffect(() => {
    const container = containerRef.current

    const sketch = (p) => {
      const TRAVEL_MS = 480

      const aBits = BYTE_WEIGHTS.map(makeWire)
      const bBits = BYTE_WEIGHTS.map(makeWire)
      const outBits = BYTE_WEIGHTS.map(makeWire)
      let subMode = false

      p.setup = () => {
        p.createCanvas(container.offsetWidth, container.offsetHeight)
        p.frameRate(60)
      }

      function layout() {
        const topY = 40
        const leftMargin = 40
        const regW = 110
        const switchGap = 24
        const firstSwitchOffset = 44
        const regH = firstSwitchOffset + switchGap * 7 + 40

        const gapAB = 26
        const aluGapH = 64
        const aluW = 150
        const outGapH = 54
        const outW = 190
        const outH = 230

        const aBox = { x: leftMargin, y: topY, w: regW, h: regH }
        const bBox = { x: leftMargin, y: topY + regH + gapAB, w: regW, h: regH }
        const aluBox = { x: aBox.x + regW + aluGapH, y: topY, w: aluW, h: regH * 2 + gapAB }
        const outBox = {
          x: aluBox.x + aluW + outGapH,
          y: aluBox.y + (aluBox.h - outH) / 2,
          w: outW,
          h: outH,
        }
        const opSwitchPos = { x: aluBox.x + aluBox.w / 2, y: aluBox.y + aluBox.h + 22 }
        const flagsY = outBox.y + outH + 34

        // -- center the whole diagram in the canvas, like the other animations --
        const contentLeft = leftMargin - 20
        const contentRight = outBox.x + outW
        const contentTop = topY - 34
        const contentBottom = Math.max(opSwitchPos.y + 28, flagsY + 24)

        const offsetX = Math.max(0, (p.width - (contentRight - contentLeft)) / 2 - contentLeft)
        const offsetY = Math.max(0, (p.height - (contentBottom - contentTop)) / 2 - contentTop)

        const shift = (b) => { b.x += offsetX; b.y += offsetY; return b }
        shift(aBox); shift(bBox); shift(aluBox); shift(outBox)
        opSwitchPos.x += offsetX; opSwitchPos.y += offsetY

        return {
          aBox, bBox, aluBox, outBox, opSwitchPos,
          flagsY: flagsY + offsetY,
          switchGap, firstSwitchOffset,
          titleY: topY - 24 + offsetY,
        }
      }

      function glowLine(x1, y1, x2, y2, r, g, b, w) {
        p.stroke(r, g, b, 40); p.strokeWeight(w * 8); p.line(x1, y1, x2, y2)
        p.stroke(r, g, b, 90); p.strokeWeight(w * 4); p.line(x1, y1, x2, y2)
        p.stroke(r, g, b, 255); p.strokeWeight(w * 1.4); p.line(x1, y1, x2, y2)
      }

      function dimLine(x1, y1, x2, y2) {
        p.stroke(150, 162, 192, 230)
        p.strokeWeight(1.4)
        p.line(x1, y1, x2, y2)
      }

      function drawPulse(x, y, energized) {
        p.noStroke()
        if (energized) {
          p.fill(255, 232, 150, 45); p.ellipse(x, y, 22, 22)
          p.fill(255, 240, 185, 110); p.ellipse(x, y, 12, 12)
          p.fill(255, 252, 230, 255); p.ellipse(x, y, 5, 5)
        } else {
          p.fill(170, 180, 205, 35); p.ellipse(x, y, 22, 22)
          p.fill(185, 195, 218, 80); p.ellipse(x, y, 12, 12)
          p.fill(210, 218, 235, 230); p.ellipse(x, y, 5, 5)
        }
      }

      function drawSwitch(x, y, on, hover, r = 8) {
        p.noStroke()
        p.fill(30, 36, 54)
        p.ellipse(x, y, r * 2, r * 2)
        if (on) {
          p.noStroke()
          p.fill(255, 232, 150, 70)
          p.ellipse(x, y, r * 2.8, r * 2.8)
        }
        p.noFill()
        if (on) p.stroke(255, 232, 150, 255); else p.stroke(175, 190, 220, hover ? 255 : 200)
        p.strokeWeight(1.4)
        p.ellipse(x, y, r * 2, r * 2)
        p.noStroke()
        if (on) p.fill(255, 248, 215, 255); else p.fill(190, 200, 225, hover ? 240 : 170)
        p.ellipse(x, y, 4, 4)
      }

      function drawLight(x, y, on, label) {
        p.noStroke()
        p.fill(30, 36, 54)
        p.ellipse(x, y, 20, 20)
        if (on) {
          p.fill(255, 232, 150, 70)
          p.ellipse(x, y, 30, 30)
        }
        p.noFill()
        if (on) p.stroke(255, 232, 150, 255); else p.stroke(175, 190, 220, 200)
        p.strokeWeight(1.4)
        p.ellipse(x, y, 20, 20)
        p.noStroke()
        if (on) p.fill(255, 248, 215, 255); else p.fill(190, 200, 225, 170)
        p.ellipse(x, y, 7, 7)
        p.fill(180, 220, 255, 200)
        p.textSize(8)
        p.textAlign(p.CENTER, p.CENTER)
        p.text(label, x, y + 18)
      }

      function toggleWire(w) {
        w.state = switchOn(w) ? 'turning_off' : 'turning_on'
        w.travelStart = p.millis()
      }

      function drawWire(w, x1, y1, x2, y2) {
        if (w.state === 'off') { dimLine(x1, y1, x2, y2); return }
        if (w.state === 'on') { glowLine(x1, y1, x2, y2, 255, 232, 150, 1.3); return }

        const elapsed = p.millis() - w.travelStart
        const frac = Math.min(1, elapsed / TRAVEL_MS)
        const fx = p.lerp(x1, x2, frac)
        const fy = p.lerp(y1, y2, frac)

        if (w.state === 'turning_on') {
          dimLine(fx, fy, x2, y2)
          if (frac > 0) glowLine(x1, y1, fx, fy, 255, 232, 150, 1.3)
          drawPulse(fx, fy, true)
          if (frac >= 1) w.state = 'on'
        } else {
          glowLine(fx, fy, x2, y2, 255, 232, 150, 1.3)
          if (frac > 0) dimLine(x1, y1, fx, fy)
          drawPulse(fx, fy, false)
          if (frac >= 1) w.state = 'off'
        }
      }

      function box(b, label, glow = 0) {
        p.fill(26, 33, 52)
        p.stroke(130, 180, 240, 200 + glow * 55)
        p.strokeWeight(1.5 + glow)
        p.rect(b.x, b.y, b.w, b.h, 4)
        if (label) {
          p.noStroke()
          p.fill(180, 220, 255, 200)
          p.textSize(9)
          p.textAlign(p.CENTER, p.CENTER)
          p.text(label, b.x + b.w / 2, b.y + b.h / 2)
        }
      }

      function smallLabel(text, cx, y) {
        p.noStroke()
        p.fill(180, 220, 255, 200)
        p.textSize(7)
        p.textAlign(p.CENTER, p.CENTER)
        p.text(text, cx, y)
      }

      function switchYs(regBox, firstSwitchOffset, switchGap) {
        return BYTE_WEIGHTS.map((_, i) => regBox.y + firstSwitchOffset + i * switchGap)
      }

      function bitsValue(bits) {
        let v = 0
        bits.forEach((w, i) => { if (signalOn(w)) v += BYTE_WEIGHTS[i] })
        return v
      }

      p.draw = () => {
        p.background(16, 19, 30)
        const { aBox, bBox, aluBox, outBox, opSwitchPos, flagsY, switchGap, firstSwitchOffset, titleY } = layout()

        p.noStroke()
        p.fill(180, 220, 255, 230)
        p.textSize(13)
        p.textAlign(p.CENTER, p.CENTER)
        p.text('ALU — 8-BIT ADD / SUBTRACT', p.width / 2, titleY)

        const aValue = bitsValue(aBits)
        const bValue = bitsValue(bBits)
        const operand2 = subMode ? ((~bValue & 0xFF) + 1) : bValue
        const rawSum = aValue + operand2
        const carry = (rawSum >> 8) & 1
        const result = rawSum & 0xFF

        // output bits always chase the live result — same "wires take time" language
        // as everywhere else, so the register visibly settles bit by bit
        const targetBits = BYTE_WEIGHTS.map((w) => (result & w) !== 0)
        targetBits.forEach((t, i) => { if (t !== switchOn(outBits[i])) toggleWire(outBits[i]) })

        box(aBox, null)
        box(bBox, null)
        box(aluBox, `ALU\nA ${subMode ? '−' : '+'} B`)
        box(outBox, null)

        smallLabel('A', aBox.x + aBox.w / 2, aBox.y + 14)
        smallLabel('B', bBox.x + bBox.w / 2, bBox.y + 14)

        let anyHover = false

        const aYs = switchYs(aBox, firstSwitchOffset, switchGap)
        const bYs = switchYs(bBox, firstSwitchOffset, switchGap)
        const switchX = aBox.x + aBox.w / 2

        BYTE_WEIGHTS.forEach((_, i) => {
          drawWire(aBits[i], switchX, aYs[i], aluBox.x, aYs[i])
        })
        BYTE_WEIGHTS.forEach((_, i) => {
          drawWire(bBits[i], switchX, bYs[i], aluBox.x, bYs[i])
        })

        BYTE_WEIGHTS.forEach((w, i) => {
          const hover = p.dist(p.mouseX, p.mouseY, switchX, aYs[i]) < 13
          if (hover) anyHover = true
          p.noStroke(); p.fill(175, 186, 212); p.textSize(6)
          p.textAlign(p.CENTER, p.CENTER)
          p.text(w, switchX, aYs[i] - 12)
          drawSwitch(switchX, aYs[i], switchOn(aBits[i]), hover, 7)
        })
        BYTE_WEIGHTS.forEach((w, i) => {
          const hover = p.dist(p.mouseX, p.mouseY, switchX, bYs[i]) < 13
          if (hover) anyHover = true
          p.noStroke(); p.fill(175, 186, 212); p.textSize(6)
          p.textAlign(p.CENTER, p.CENTER)
          p.text(w, switchX, bYs[i] - 12)
          drawSwitch(switchX, bYs[i], switchOn(bBits[i]), hover, 7)
        })

        // register readouts
        p.textAlign(p.CENTER, p.CENTER)
        p.fill(180, 220, 255, 200); p.textSize(9); p.textFont('monospace')
        p.text(BYTE_WEIGHTS.map((w) => (aValue & w ? '1' : '0')).join(''), aBox.x + aBox.w / 2, aBox.y + aBox.h - 24)
        p.text(BYTE_WEIGHTS.map((w) => (bValue & w ? '1' : '0')).join(''), bBox.x + bBox.w / 2, bBox.y + bBox.h - 24)
        p.textFont('sans-serif'); p.textSize(8)
        p.text(`${aValue} · ${asciiChar(aValue)}`, aBox.x + aBox.w / 2, aBox.y + aBox.h - 10)
        p.text(`${bValue} · ${asciiChar(bValue)}`, bBox.x + bBox.w / 2, bBox.y + bBox.h - 10)

        // ---- ALU core -> output: 8 wires, straight across since both boxes'
        //      entry points share the same y as the output's own row ----
        const outWireTop = outBox.y + 28
        const outWireBottom = outBox.y + outBox.h * 0.5
        const outYs = BYTE_WEIGHTS.map((_, i) => outWireTop + (i + 0.5) * ((outWireBottom - outWireTop) / 8))
        BYTE_WEIGHTS.forEach((_, i) => {
          drawWire(outBits[i], aluBox.x + aluBox.w, outYs[i], outBox.x, outYs[i])
        })

        const outValue = bitsValue(outBits)
        const zero = outValue === 0

        p.textAlign(p.CENTER, p.CENTER)
        p.fill(180, 220, 255, 200); p.textSize(9); p.textFont('monospace')
        p.text(BYTE_WEIGHTS.map((w) => (outValue & w ? '1' : '0')).join(''), outBox.x + outBox.w / 2, outBox.y + outBox.h * 0.62)
        p.textFont('sans-serif')
        p.fill(245, 250, 255, 245); p.textSize(26); p.textStyle(p.BOLD)
        p.text(asciiChar(outValue), outBox.x + outBox.w / 2, outBox.y + outBox.h * 0.78)
        p.textStyle(p.NORMAL)
        p.fill(180, 220, 255, 190); p.textSize(10)
        p.text(`DEC ${outValue}  ·  HEX 0x${outValue.toString(16).toUpperCase().padStart(2, '0')}`, outBox.x + outBox.w / 2, outBox.y + outBox.h * 0.93)
        p.fill(140, 170, 210, 220); p.textSize(8)
        p.text('OUT', outBox.x + outBox.w / 2, outBox.y + 14)

        // ---- OP select: instant toggle, like SET on the RAM diagram — it's a mode
        //      control, not a data bit that needs to travel ----
        const opHover = p.dist(p.mouseX, p.mouseY, opSwitchPos.x, opSwitchPos.y) < 16
        if (opHover) anyHover = true
        dimLine(aluBox.x + aluBox.w / 2, aluBox.y + aluBox.h, opSwitchPos.x, opSwitchPos.y - 11)
        drawSwitch(opSwitchPos.x, opSwitchPos.y, subMode, opHover, 11)
        p.noStroke()
        p.fill(180, 220, 255, 220)
        p.textSize(8)
        p.text(subMode ? 'SUB' : 'ADD', opSwitchPos.x, opSwitchPos.y + 20)

        // ---- flags ----
        drawLight(outBox.x + outBox.w * 0.35, flagsY, zero, 'ZERO')
        drawLight(outBox.x + outBox.w * 0.65, flagsY, carry === 1, 'CARRY')

        p.cursor(anyHover ? p.HAND : p.ARROW)
        p.textAlign(p.LEFT, p.BASELINE)
      }

      p.mousePressed = () => {
        const { aBox, bBox, opSwitchPos, switchGap, firstSwitchOffset } = layout()
        const switchX = aBox.x + aBox.w / 2
        const aYs = switchYs(aBox, firstSwitchOffset, switchGap)
        const bYs = switchYs(bBox, firstSwitchOffset, switchGap)

        BYTE_WEIGHTS.forEach((_, i) => {
          if (p.dist(p.mouseX, p.mouseY, switchX, aYs[i]) < 13) toggleWire(aBits[i])
        })
        BYTE_WEIGHTS.forEach((_, i) => {
          if (p.dist(p.mouseX, p.mouseY, switchX, bYs[i]) < 13) toggleWire(bBits[i])
        })

        if (p.dist(p.mouseX, p.mouseY, opSwitchPos.x, opSwitchPos.y) < 16) {
          subMode = !subMode
        }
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
