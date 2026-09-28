import { useEffect, useRef } from 'react'
import p5 from 'p5'

const ROWS = 8
const COLS = 8
const CELL_COUNT = ROWS * COLS

const ROW_WEIGHTS = [4, 2, 1]
const COL_WEIGHTS = [4, 2, 1]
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

export default function RAM() {
  const containerRef = useRef(null)

  useEffect(() => {
    const container = containerRef.current

    const sketch = (p) => {
      const TRAVEL_MS = 480
      const FLASH_MS = 350

      const cells = new Array(CELL_COUNT).fill(0)
      const marRow = ROW_WEIGHTS.map(makeWire)
      const marCol = COL_WEIGHTS.map(makeWire)
      const inputBits = BYTE_WEIGHTS.map(makeWire)  // switch -> gate, stops there
      const latchWires = BYTE_WEIGHTS.map(makeWire) // gate -> write latch, always present
      let enabled = false     // SET is a held toggle now, not a momentary pulse
      let lastTarget = null  // { addr, value } - what we've already committed/started committing to
      let pendingWrite = null // { start, addr, value } - resolves once latchWires finish arriving
      let flash = null      // { addr, start }
      let latchFlash = null // { start } - brief glow on the write-latch box

      p.setup = () => {
        p.createCanvas(container.offsetWidth, container.offsetHeight)
        p.frameRate(60)
      }

      function layout() {
        const topY = 40
        const colDecH = 138     // tall enough to leave breathing room above the row decoder
        const rowDecW = 130     // wide enough to reach under MAR's row pins
        const attachGap = 6     // decoder-box <-> grid: stays tight, "directly attached"
        const marGapH = 34      // column decoder <-> MAR: open space to watch the pulse travel
        const marGapV = 34      // MAR <-> row decoder: open space to watch the pulse travel
        const marW = 100
        const wireGap = 44
        const inputGap = wireGap * 2 // input switches <-> gate: extra room to watch the pulse travel
        const jBoxW = 16
        const enableBoxW = 16
        const leftMargin = 24
        const rightMargin = 24

        const switchX = leftMargin + 8
        const enableBoxX = switchX + inputGap
        const jBoxX = enableBoxX + enableBoxW + wireGap
        const gx = jBoxX + jBoxW + attachGap
        const gy = topY + colDecH + attachGap

        const rightExtent = Math.max(marGapH + marW, attachGap + rowDecW)
        const availW = p.width - gx - rightExtent - rightMargin
        const availH = p.height - gy - 70
        const gridSize = Math.max(180, Math.min(availW, availH, 360))
        const cell = gridSize / COLS

        const colDecBox = { x: gx, y: topY, w: gridSize, h: colDecH }
        const rowDecBox = { x: gx + gridSize + attachGap, y: gy, w: rowDecW, h: gridSize }
        const marBox = {
          x: gx + gridSize + marGapH,
          y: topY,
          w: marW,
          h: colDecH + attachGap - marGapV,
        }

        const jBox = { x: jBoxX, y: gy, w: jBoxW, h: gridSize }
        const enableBox = { x: enableBoxX, y: gy, w: enableBoxW, h: gridSize }
        // SET is the commit pulse for the gate — press it to send whatever byte is
        // currently held there on into the write latch.
        const setSwitchPos = { x: enableBox.x + enableBox.w / 2, y: enableBox.y + enableBox.h + 22 }

        // -- center the whole diagram in the canvas, like the other animations --
        const contentLeft = 12
        const contentRight = gx + gridSize + Math.max(attachGap + rowDecW, marGapH + marW)
        const contentTop = topY - 34 // room for the title above the boxes
        const contentBottom = setSwitchPos.y + 28

        const offsetX = Math.max(0, (p.width - (contentRight - contentLeft)) / 2 - contentLeft)
        const offsetY = Math.max(0, (p.height - (contentBottom - contentTop)) / 2 - contentTop)

        const shiftBox = (b) => { b.x += offsetX; b.y += offsetY; return b }
        shiftBox(colDecBox); shiftBox(rowDecBox); shiftBox(marBox); shiftBox(jBox); shiftBox(enableBox)
        setSwitchPos.x += offsetX; setSwitchPos.y += offsetY

        return {
          gx: gx + offsetX,
          gy: gy + offsetY,
          cell, gridSize, marBox, rowDecBox, colDecBox, jBox, enableBox,
          switchX: switchX + offsetX,
          setSwitchPos,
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

      // dimmer than a fully-lit wire — used for "this row/col is selected" edges
      function midLine(x1, y1, x2, y2) {
        p.stroke(255, 232, 150, 200)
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

      // a short structural pin sticking out of a decoder box, reaching toward MAR.
      // Purely a static connector — it never implies "on" by itself; the wire
      // drawn on top of/through it is what actually shows signal state.
      function drawTab(x1, y1, x2, y2, thickness) {
        p.noFill()
        p.stroke(150, 190, 240, 170)
        p.strokeWeight(1)
        if (x1 === x2) {
          p.rect(x1 - thickness / 2, Math.min(y1, y2), thickness, Math.abs(y2 - y1))
        } else {
          p.rect(Math.min(x1, x2), y1 - thickness / 2, Math.abs(x2 - x1), thickness)
        }
        p.noFill()
        p.stroke(150, 190, 240, 210)
        p.ellipse(x2, y2, 5, 5)
      }

      const NUB_LEN = 12
      const PIN_INSET = 16
      const DOT_SPACE = 18 // identical spacing for both the ROW and COL pin groups

      // ROW pins sit inside MAR near its bottom edge (straight shot down into the
      // row decoder's tab); COL pins sit inside MAR near its left edge (straight shot
      // into the column decoder's tab) — separate edges means the wires never cross,
      // and insetting them keeps the dots off the box border and away from each other.
      function marSwitchPositions(marBox) {
        const rowY = marBox.y + marBox.h - PIN_INSET
        const rowCx = marBox.x + marBox.w / 2
        const rowXs = [rowCx - DOT_SPACE, rowCx, rowCx + DOT_SPACE]

        const colX = marBox.x + PIN_INSET
        const colCy = marBox.y + 44
        const colYs = [colCy, colCy + DOT_SPACE, colCy + DOT_SPACE * 2]

        return { rowY, rowXs, colX, colYs }
      }

      function inputSwitchYs(gy, gridSize) {
        const spacing = gridSize / BYTE_WEIGHTS.length
        return BYTE_WEIGHTS.map((_, i) => gy + (i + 0.5) * spacing)
      }

      function rowValue() {
        let v = 0
        marRow.forEach((w, i) => { if (signalOn(w)) v += ROW_WEIGHTS[i] })
        return v
      }
      function colValue() {
        let v = 0
        marCol.forEach((w, i) => { if (signalOn(w)) v += COL_WEIGHTS[i] })
        return v
      }

      p.draw = () => {
        p.background(16, 19, 30)
        const { gx, gy, cell, gridSize, marBox, rowDecBox, colDecBox, jBox, enableBox, switchX, setSwitchPos, titleY } = layout()

        p.noStroke()
        p.fill(180, 220, 255, 230)
        p.textSize(13)
        p.textAlign(p.CENTER, p.CENTER)
        p.text('RAM — 64 × 8-BIT', p.width / 2, titleY)

        const rVal = rowValue()
        const cVal = colValue()

        let jGlow = 0
        if (latchFlash) {
          jGlow = Math.max(0, 1 - (p.millis() - latchFlash.start) / FLASH_MS)
          if (jGlow <= 0) latchFlash = null
        }

        box(marBox, `MAR\nR${rVal} C${cVal}`)
        box(rowDecBox, `ROW\nDECODER\nR${rVal} active`)
        box(colDecBox, `COLUMN DECODER\nC${cVal} active`)
        box(jBox, null, jGlow)
        box(enableBox, null, enabled ? 0.5 : 0)
        smallLabel('WRITE', jBox.x + jBox.w / 2, jBox.y - 10)
        smallLabel('GATE', enableBox.x + enableBox.w / 2, enableBox.y - 10)

        // ---- MAR: row bits sit on the bottom edge (straight down into the row
        //           decoder); col bits sit on the left edge (straight into the
        //           column decoder) — separate edges means the wires never cross ----
        const { rowY, rowXs, colX, colYs } = marSwitchPositions(marBox)
        let anyHover = false

        ROW_WEIGHTS.forEach((_, i) => {
          const nubX = rowXs[i]
          const nubY = rowDecBox.y - NUB_LEN
          drawTab(nubX, rowDecBox.y, nubX, nubY, 8)
          drawWire(marRow[i], rowXs[i], rowY, nubX, nubY)
        })
        COL_WEIGHTS.forEach((_, i) => {
          const nubX = colDecBox.x + colDecBox.w + NUB_LEN
          const nubY = colYs[i]
          drawTab(colDecBox.x + colDecBox.w, nubY, nubX, nubY, 8)
          drawWire(marCol[i], colX, colYs[i], nubX, nubY)
        })

        ROW_WEIGHTS.forEach((w, i) => {
          const x = rowXs[i], y = rowY
          const hover = p.dist(p.mouseX, p.mouseY, x, y) < 14
          if (hover) anyHover = true
          p.noStroke(); p.fill(175, 186, 212); p.textSize(6)
          p.textAlign(p.CENTER, p.CENTER)
          p.text(w, x, y - 10)
          drawSwitch(x, y, switchOn(marRow[i]), hover, 7)
        })
        COL_WEIGHTS.forEach((w, i) => {
          const x = colX, y = colYs[i]
          const hover = p.dist(p.mouseX, p.mouseY, x, y) < 14
          if (hover) anyHover = true
          p.noStroke(); p.fill(175, 186, 212); p.textSize(6)
          p.textAlign(p.LEFT, p.CENTER)
          p.text(w, x + 9, y)
          drawSwitch(x, y, switchOn(marCol[i]), hover, 7)
        })

        // ---- decoder output lines: only the selected row/col line lights up ----
        for (let r = 0; r < ROWS; r++) {
          const y = gy + r * cell + cell / 2
          const x1 = rowDecBox.x
          if (r === rVal) midLine(x1, y, gx + gridSize, y)
          else dimLine(x1, y, gx + gridSize, y)
        }
        for (let c = 0; c < COLS; c++) {
          const x = gx + c * cell + cell / 2
          const y1 = colDecBox.y + colDecBox.h
          if (c === cVal) midLine(x, y1, x, gy)
          else dimLine(x, y1, x, gy)
        }

        // ---- row / col header labels: col numbers sit inside the column decoder
        //      box (just above the grid), row numbers sit inside the row decoder
        //      box (just right of the grid) ----
        p.textSize(9)
        p.textAlign(p.CENTER, p.CENTER)
        for (let c = 0; c < COLS; c++) {
          const active = c === cVal
          p.noStroke()
          p.fill(active ? 255 : 160, active ? 232 : 168, active ? 150 : 190, active ? 245 : 190)
          p.text(c, gx + c * cell + cell / 2, gy - 16)
        }
        for (let r = 0; r < ROWS; r++) {
          const active = r === rVal
          p.noStroke()
          p.fill(active ? 255 : 160, active ? 232 : 168, active ? 150 : 190, active ? 245 : 190)
          p.text(r, rowDecBox.x + 12, gy + r * cell + cell / 2)
        }

        // ---- grid cells ----
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            const i = r * COLS + c
            const x = gx + c * cell
            const y = gy + r * cell
            const value = cells[i]
            const isCell = r === rVal && c === cVal
            const inLine = !isCell && (r === rVal || c === cVal)

            let flashT = 0
            if (flash && flash.addr === i) {
              flashT = Math.max(0, 1 - (p.millis() - flash.start) / FLASH_MS)
              if (flashT <= 0) flash = null
            }

            p.noStroke()
            p.fill(30 + flashT * 90, 37 + flashT * 80, 56 + flashT * 20)
            p.rect(x + 1.5, y + 1.5, cell - 3, cell - 3, 3)

            p.noFill()
            let borderA = 130
            if (inLine) borderA = 160
            if (isCell) borderA = 240
            p.stroke(160, 210, 255, Math.min(255, borderA + flashT * 200))
            p.strokeWeight(isCell ? 1.6 : 1)
            p.rect(x + 1.5, y + 1.5, cell - 3, cell - 3, 3)

            if (isCell) {
              p.noFill()
              p.stroke(160, 210, 255, 55)
              p.strokeWeight(3)
              p.rect(x + 0.5, y + 0.5, cell - 1, cell - 1, 4)
            }

            p.noStroke()
            const label = asciiChar(value)
            const dim = value === 0
            p.fill(dim ? 150 : 225, dim ? 158 : 245, dim ? 180 : 255, dim ? 165 : 255)
            p.textSize(label.length > 1 ? Math.min(8, cell * 0.24) : Math.min(15, cell * 0.42))
            p.textAlign(p.CENTER, p.CENTER)
            p.text(dim ? '·' : label, x + cell / 2, y + cell / 2 + 1)
          }
        }

        // ---- input switches: each bit's wire travels right and stops at the gate ----
        const ys = inputSwitchYs(gy, gridSize)
        BYTE_WEIGHTS.forEach((_, i) => {
          drawWire(inputBits[i], switchX, ys[i], enableBox.x, ys[i])
        })
        BYTE_WEIGHTS.forEach((w, i) => {
          const hover = p.dist(p.mouseX, p.mouseY, switchX, ys[i]) < 13
          if (hover) anyHover = true
          p.noStroke(); p.fill(175, 186, 212); p.textSize(6)
          p.textAlign(p.CENTER, p.CENTER)
          p.text(w, switchX, ys[i] - 12)
          drawSwitch(switchX, ys[i], switchOn(inputBits[i]), hover, 7)
        })

        const heldBits = inputBits.map(signalOn)
        let heldValue = 0
        heldBits.forEach((b, i) => { if (b) heldValue += BYTE_WEIGHTS[i] })
        p.noStroke()
        p.fill(180, 220, 255, 200)
        p.textAlign(p.LEFT, p.CENTER)
        p.textSize(9)
        p.textFont('monospace')
        p.text(heldBits.map(b => (b ? '1' : '0')).join(''), switchX - 12, gy + gridSize + 20)
        p.textFont('sans-serif')
        p.textSize(8)
        p.text(`${heldValue} · ${asciiChar(heldValue)}`, switchX - 12, gy + gridSize + 34)
        p.fill(140, 170, 210, 220)
        p.textSize(7)
        p.text('INPUT', switchX - 12, gy - 12)

        // ---- SET: a commit pulse, not a held state — press it to send the byte
        //      currently held at the gate on into the write latch. ----
        const setHover = p.dist(p.mouseX, p.mouseY, setSwitchPos.x, setSwitchPos.y) < 16
        if (setHover) anyHover = true
        dimLine(enableBox.x + enableBox.w / 2, enableBox.y + enableBox.h, setSwitchPos.x, setSwitchPos.y - 11)
        drawSwitch(setSwitchPos.x, setSwitchPos.y, enabled, setHover, 11)
        p.noStroke()
        p.fill(180, 220, 255, 220)
        p.textAlign(p.CENTER, p.CENTER)
        p.textSize(8)
        p.text('SET', setSwitchPos.x, setSwitchPos.y + 20)

        p.cursor(anyHover ? p.HAND : p.ARROW)

        // ---- gate -> write latch: always-present wires, same as every other bus in
        //      this diagram. They only change when a write is triggered, and the
        //      cell itself updates once they've actually finished arriving ----
        BYTE_WEIGHTS.forEach((_, i) => {
          drawWire(latchWires[i], enableBox.x + enableBox.w, ys[i], jBox.x, ys[i])
        })

        // While SET is held, it behaves like a real write-enable line: any change in
        // the held byte OR the addressed register re-triggers a commit to wherever
        // the address currently points. Only an actual byte change needs the gate ->
        // latch wires to travel again — if the byte is already sitting at the latch,
        // moving the address just retargets it (immediately, or onto the write that's
        // already in flight) instead of paying the travel delay a second time.
        if (enabled) {
          const bits = inputBits.map(signalOn)
          let value = 0
          bits.forEach((b, i) => { if (b) value += BYTE_WEIGHTS[i] })
          const addr = rowValue() * COLS + colValue()

          if (!lastTarget || lastTarget.addr !== addr || lastTarget.value !== value) {
            lastTarget = { addr, value }

            if (pendingWrite && pendingWrite.value === value) {
              // same byte still traveling — just redirect it to the new address
              pendingWrite.addr = addr
            } else {
              const needsTravel = bits.some((target, i) => target !== switchOn(latchWires[i]))
              bits.forEach((target, i) => {
                if (target !== switchOn(latchWires[i])) toggleWire(latchWires[i])
              })

              if (needsTravel) {
                pendingWrite = { start: p.millis(), addr, value }
              } else {
                cells[addr] = value
                flash = { addr, start: p.millis() }
                latchFlash = { start: p.millis() }
                pendingWrite = null
              }
            }
          }
        }

        if (pendingWrite && p.millis() - pendingWrite.start >= TRAVEL_MS) {
          cells[pendingWrite.addr] = pendingWrite.value
          flash = { addr: pendingWrite.addr, start: p.millis() }
          latchFlash = { start: p.millis() }
          pendingWrite = null
        }

        p.textAlign(p.LEFT, p.BASELINE)
      }

      p.mousePressed = () => {
        const { marBox, gy, gridSize, switchX, setSwitchPos } = layout()
        const { rowY, rowXs, colX, colYs } = marSwitchPositions(marBox)

        ROW_WEIGHTS.forEach((_, i) => {
          if (p.dist(p.mouseX, p.mouseY, rowXs[i], rowY) < 14) toggleWire(marRow[i])
        })
        COL_WEIGHTS.forEach((_, i) => {
          if (p.dist(p.mouseX, p.mouseY, colX, colYs[i]) < 14) toggleWire(marCol[i])
        })

        const ys = inputSwitchYs(gy, gridSize)
        BYTE_WEIGHTS.forEach((_, i) => {
          if (p.dist(p.mouseX, p.mouseY, switchX, ys[i]) < 13) toggleWire(inputBits[i])
        })

        if (p.dist(p.mouseX, p.mouseY, setSwitchPos.x, setSwitchPos.y) < 16) {
          enabled = !enabled
          // force an immediate commit to whatever's currently held/addressed
          if (enabled) lastTarget = null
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
