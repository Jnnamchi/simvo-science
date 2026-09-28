import { useEffect, useRef } from 'react'
import p5 from 'p5'

const BYTE_WEIGHTS = [128, 64, 32, 16, 8, 4, 2, 1]
const ROWS = 8
const COLS = 8
const CELL_COUNT = ROWS * COLS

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

function toBinary(value) {
  return BYTE_WEIGHTS.map(w => (value & w ? '1' : '0')).join('')
}

// the whole diagram is laid out in these logical units, then scaled to fit the canvas
const W = 860
const H = 610

// the bus is 8 parallel lines; bit k sits BUS_SPACE px outward from bit k+1
const BUS_SPACE = 4
const busOffset = (k) => (3.5 - k) * BUS_SPACE

const RING = { x: 150, y: 80, w: 600, h: 340 }
const CLOCK_BOX = { x: 190, y: 130, w: 200, h: 240 }
const RAM_BOX = { x: 440, y: 118, w: 270, h: 280 }
const INPUT_BOX = { x: 20, y: 140, w: 96, h: 220 }
const CPU_BOX = { x: 240, y: 458, w: 420, h: 112 }

const GRID = { x: RAM_BOX.x + 15, y: RAM_BOX.y + 30, cell: 30 }
const LOOP = { x: 240, y: 170, size: 100 }
const SLIDER = { x1: 220, x2: 360, y: 322 }

const CLOCK_STUB_X = CLOCK_BOX.x + CLOCK_BOX.w / 2
const RAM_STUB_X = RAM_BOX.x + RAM_BOX.w / 2
const INPUT_STUB_Y = INPUT_BOX.y + INPUT_BOX.h / 2
const CPU_STUB_X = CPU_BOX.x + CPU_BOX.w / 2

const Y = [255, 232, 150]

export default function Computer() {
  const containerRef = useRef(null)

  useEffect(() => {
    const container = containerRef.current

    const sketch = (p) => {
      const FLASH_MS = 350
      const HZ_MIN = 1
      const HZ_MAX = 100
      const THUMB_R = 8

      // ---- clock ----
      let loopProgress = 0
      let propagatingOn = true
      let sliderT = 3 / (HZ_MAX - HZ_MIN) // start at 4 Hz
      let hz = HZ_MIN + sliderT * (HZ_MAX - HZ_MIN)
      let sliderDragging = false

      // ---- machine state ----
      const cells = new Array(CELL_COUNT).fill(0)
      let input = 65 // 'A'
      let iar = 0            // 0 = COPY INPUT loop, 1 = RESET loop
      let addr = 0           // the address the program is working on
      let micro = 0          // 0 = load address into MAR, 1 = write the byte
      let mar = null
      let aluText = '—'
      let bus = null         // { value, src, dst, start }
      let flash = null       // { addr, start }
      let cycles = 0
      let lastStep = '—'     // what the most recent clock edge did, for the header readout

      p.setup = () => {
        p.createCanvas(container.offsetWidth, container.offsetHeight)
        p.frameRate(60)
        p.textFont('sans-serif')
      }

      function view() {
        const s = Math.min(p.width / W, p.height / H, 1.6)
        return { s, ox: (p.width - W * s) / 2, oy: (p.height - H * s) / 2 }
      }

      function mouse() {
        const { s, ox, oy } = view()
        return { x: (p.mouseX - ox) / s, y: (p.mouseY - oy) / s }
      }

      // ---------------- drawing primitives ----------------
      function glowLine(x1, y1, x2, y2, w = 1.3) {
        p.stroke(...Y, 35); p.strokeWeight(w * 5); p.line(x1, y1, x2, y2)
        p.stroke(...Y, 255); p.strokeWeight(w * 1.2); p.line(x1, y1, x2, y2)
      }

      function dimLine(x1, y1, x2, y2) {
        p.stroke(150, 162, 192, 230)
        p.strokeWeight(1.2)
        p.line(x1, y1, x2, y2)
      }

      function wire(on, x1, y1, x2, y2) {
        if (on) glowLine(x1, y1, x2, y2)
        else dimLine(x1, y1, x2, y2)
      }

      function box(b, glow = 0) {
        p.fill(26, 33, 52)
        p.stroke(130, 180, 240, 200 + glow * 55)
        p.strokeWeight(1.5 + glow)
        p.rect(b.x, b.y, b.w, b.h, 4)
      }

      function label(text, x, y, size = 9, col = [180, 220, 255, 220]) {
        p.noStroke()
        p.fill(...col)
        p.textSize(size)
        p.textAlign(p.CENTER, p.CENTER)
        p.text(text, x, y)
      }

      function drawSwitch(x, y, on, hover, r = 7) {
        p.noStroke()
        p.fill(30, 36, 54)
        p.ellipse(x, y, r * 2, r * 2)
        if (on) {
          p.fill(...Y, 70)
          p.ellipse(x, y, r * 2.8, r * 2.8)
        }
        p.noFill()
        if (on) p.stroke(...Y, 255); else p.stroke(175, 190, 220, hover ? 255 : 200)
        p.strokeWeight(1.4)
        p.ellipse(x, y, r * 2, r * 2)
        p.noStroke()
        if (on) p.fill(255, 248, 215, 255); else p.fill(190, 200, 225, hover ? 240 : 170)
        p.ellipse(x, y, 4, 4)
      }

      // ---------------- bus ----------------
      const busBits = () => BYTE_WEIGHTS.map(w => !!bus && (bus.value & w) !== 0)

      function drawRing() {
        const bits = busBits()
        BYTE_WEIGHTS.forEach((_, k) => {
          const o = busOffset(k)
          const x1 = RING.x - o, y1 = RING.y - o
          const x2 = RING.x + RING.w + o, y2 = RING.y + RING.h + o
          wire(bits[k], x1, y1, x2, y1)
          wire(bits[k], x2, y1, x2, y2)
          wire(bits[k], x2, y2, x1, y2)
          wire(bits[k], x1, y2, x1, y1)
        })
      }

      // an 8-line stub between a component edge and the matching ring line
      function drawStub(key, side, along, compEdge) {
        const active = bus && (bus.src === key || bus.dst === key)
        const bits = busBits()
        BYTE_WEIGHTS.forEach((_, k) => {
          const o = busOffset(k)
          const on = active && bits[k]
          const a = along + (k - 3.5) * BUS_SPACE
          if (side === 'top') wire(on, a, compEdge, a, RING.y - o)
          else if (side === 'bottom') wire(on, a, compEdge, a, RING.y + RING.h + o)
          else if (side === 'left') wire(on, compEdge, a, RING.x - o, a)
        })
      }

      // the clock only drives one control line onto the bus
      function drawClockStub(high) {
        wire(high, CLOCK_STUB_X, CLOCK_BOX.y, CLOCK_STUB_X, RING.y - busOffset(0))
        label('CLK', CLOCK_STUB_X + 14, RING.y + 26, 7, [175, 186, 212, 230])
      }

      // travelling dot showing which way the byte is moving this cycle
      function stubPoint(key) {
        if (key === 'input') return { x: INPUT_BOX.x + INPUT_BOX.w, y: INPUT_STUB_Y }
        if (key === 'ram') return { x: RAM_STUB_X, y: RAM_BOX.y }
        return { x: CPU_STUB_X, y: CPU_BOX.y }
      }
      function ringPoint(key) {
        if (key === 'input') return { x: RING.x, y: INPUT_STUB_Y }
        if (key === 'ram') return { x: RAM_STUB_X, y: RING.y }
        return { x: CPU_STUB_X, y: RING.y + RING.h }
      }

      // path along the ring from src to dst, going the short way round via the corners
      function transferPath(src, dst) {
        const tl = { x: RING.x, y: RING.y }, tr = { x: RING.x + RING.w, y: RING.y }
        const br = { x: RING.x + RING.w, y: RING.y + RING.h }
        const a = ringPoint(src), b = ringPoint(dst)
        let mid = []
        if (src === 'input' && dst === 'ram') mid = [tl]
        else if (src === 'cpu' && dst === 'ram') mid = [br, tr]
        return [stubPoint(src), a, ...mid, b, stubPoint(dst)]
      }

      function drawTransferDot() {
        if (!bus) return
        const period = 1000 / hz
        const t = Math.min(1, (p.millis() - bus.start) / Math.max(120, period * 0.8))
        if (t >= 1) return
        const pts = transferPath(bus.src, bus.dst)
        const lens = []
        let total = 0
        for (let i = 0; i < pts.length - 1; i++) {
          const l = p.dist(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y)
          lens.push(l); total += l
        }
        let d = t * total
        let i = 0
        while (i < lens.length - 1 && d > lens[i]) { d -= lens[i]; i++ }
        const f = lens[i] ? d / lens[i] : 0
        const x = p.lerp(pts[i].x, pts[i + 1].x, f)
        const y = p.lerp(pts[i].y, pts[i + 1].y, f)
        p.noStroke()
        p.fill(...Y, 50); p.ellipse(x, y, 30, 30)
        p.fill(255, 240, 185, 120); p.ellipse(x, y, 16, 16)
        p.fill(255, 252, 230, 255); p.ellipse(x, y, 7, 7)
      }

      // ---------------- program ----------------
      // One instruction step per rising clock edge:
      //   micro 0: ALU works out the address, MAR latches it and selects the RAM cell
      //   micro 1: the byte (INPUT, or 0 when resetting) crosses the bus into RAM[MAR]
      function tick() {
        cycles++
        if (micro === 0) {
          aluText = addr === 0 ? '0' : `${addr - 1} + 1 = ${addr}`
          mar = addr
          bus = { value: addr, src: 'cpu', dst: 'ram', start: p.millis() }
          lastStep = `${iar === 0 ? 'COPY' : 'RESET'} RAM[${addr}]  ·  MAR ← ${addr}`
          micro = 1
        } else {
          const value = iar === 0 ? input : 0
          cells[addr] = value
          flash = { addr, start: p.millis() }
          bus = { value, src: iar === 0 ? 'input' : 'cpu', dst: 'ram', start: p.millis() }
          lastStep = `${iar === 0 ? 'COPY' : 'RESET'} RAM[${addr}]  ·  RAM[MAR] ← ${iar === 0 ? 'INPUT' : '0'}`
          micro = 0
          addr++
          if (addr >= CELL_COUNT) {
            addr = 0
            iar = 1 - iar
          }
        }
      }

      // ---------------- clock ----------------
      function pointOnSquare(t) {
        const s = LOOP.size
        const d = (((t % 1) + 1) % 1) * s * 4
        if (d < s) return { x: LOOP.x + d, y: LOOP.y }
        if (d < 2 * s) return { x: LOOP.x + s, y: LOOP.y + (d - s) }
        if (d < 3 * s) return { x: LOOP.x + s - (d - 2 * s), y: LOOP.y + s }
        return { x: LOOP.x, y: LOOP.y + s - (d - 3 * s) }
      }

      function updateAndDrawClock() {
        const perim = LOOP.size * 4
        const GATE_HALF = 14
        const centerD = LOOP.size / 2
        const outputD = centerD + GATE_HALF
        const loopLen = perim - GATE_HALF * 2

        const loopPointAt = (lp) => pointOnSquare(((outputD + lp) % perim) / perim)
        const corners = [0, LOOP.size, 2 * LOOP.size, 3 * LOOP.size]
          .map(cd => ((cd - outputD) + perim * 2) % perim)
          .filter(lp => lp > 0.5 && lp < loopLen - 0.5)
          .sort((a, b) => a - b)

        const span = (a, b, bright) => {
          if (b <= a) return
          const stops = [a, ...corners.filter(c => c > a + 0.01 && c < b - 0.01), b]
          for (let i = 0; i < stops.length - 1; i++) {
            const p1 = loopPointAt(stops[i]), p2 = loopPointAt(stops[i + 1])
            wire(bright, p1.x, p1.y, p2.x, p2.y)
          }
        }

        // one lap = half a clock cycle; a rising edge (gate output going high) runs one step
        loopProgress += loopLen * hz / 60
        if (loopProgress >= loopLen) {
          const laps = Math.floor(loopProgress / loopLen)
          loopProgress -= laps * loopLen
          let edges = 0
          for (let i = 0; i < laps; i++) {
            propagatingOn = !propagatingOn
            if (propagatingOn) edges++
          }
          for (let i = 0; i < Math.min(edges, 8); i++) tick()
        }

        span(0, loopProgress, propagatingOn)
        span(loopProgress, loopLen, !propagatingOn)

        const front = loopPointAt(loopProgress)
        p.noStroke()
        if (propagatingOn) {
          p.fill(...Y, 45); p.ellipse(front.x, front.y, 20, 20)
          p.fill(255, 252, 230, 255); p.ellipse(front.x, front.y, 5, 5)
        } else {
          p.fill(170, 180, 205, 35); p.ellipse(front.x, front.y, 20, 20)
          p.fill(210, 218, 235, 230); p.ellipse(front.x, front.y, 5, 5)
        }

        // NOT gate on the top edge
        const g = pointOnSquare(centerD / perim)
        const baseX = g.x - GATE_HALF + 2, apexX = g.x + GATE_HALF - 7, triH = 11
        p.fill(30, 36, 54)
        p.stroke(160, 210, 255, 220)
        p.strokeWeight(1.4)
        p.triangle(baseX, g.y - triH, baseX, g.y + triH, apexX, g.y)
        p.ellipse(g.x + GATE_HALF - 3, g.y, 6, 6)
        label('NOT', g.x, g.y - triH - 7, 7, [160, 210, 255, 200])
      }

      function drawSlider(m) {
        const thumbX = SLIDER.x1 + sliderT * (SLIDER.x2 - SLIDER.x1)
        const over = Math.abs(m.x - thumbX) < THUMB_R + 6 && Math.abs(m.y - SLIDER.y) < THUMB_R + 6
        p.strokeCap(p.ROUND)
        p.stroke(95, 108, 138, 230); p.strokeWeight(4)
        p.line(SLIDER.x1, SLIDER.y, SLIDER.x2, SLIDER.y)
        if (sliderT > 0) {
          p.stroke(160, 210, 255, 150)
          p.line(SLIDER.x1, SLIDER.y, thumbX, SLIDER.y)
        }
        p.noStroke(); p.fill(30, 36, 54)
        p.ellipse(thumbX, SLIDER.y, THUMB_R * 2, THUMB_R * 2)
        p.noFill(); p.stroke(175, 190, 220, over || sliderDragging ? 255 : 200); p.strokeWeight(1.4)
        p.ellipse(thumbX, SLIDER.y, THUMB_R * 2, THUMB_R * 2)
        label(`${Math.round(hz)} Hz`, (SLIDER.x1 + SLIDER.x2) / 2, SLIDER.y - 17, 11)
        label('CLOCK SPEED', (SLIDER.x1 + SLIDER.x2) / 2, SLIDER.y + 20, 7, [150, 160, 188, 255])
        return over
      }

      // ---------------- components ----------------
      function drawRam() {
        const { x: gx, y: gy, cell } = GRID
        let flashT = 0
        if (flash) {
          flashT = Math.max(0, 1 - (p.millis() - flash.start) / FLASH_MS)
          if (flashT <= 0) flash = null
        }
        const selR = mar === null ? -1 : Math.floor(mar / COLS)
        const selC = mar === null ? -1 : mar % COLS

        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            const i = r * COLS + c
            const x = gx + c * cell, y = gy + r * cell
            const isSel = i === mar
            const inLine = !isSel && (r === selR || c === selC)
            const f = flash && flash.addr === i ? flashT : 0

            p.fill(30 + f * 90, 37 + f * 80, 56 + f * 20)
            if (isSel) p.stroke(...Y, 255)
            else p.stroke(160, 210, 255, inLine ? 190 : 120)
            p.strokeWeight(isSel ? 1.6 : 1)
            p.rect(x + 1.5, y + 1.5, cell - 3, cell - 3, 3)

            const v = cells[i]
            const text = asciiChar(v)
            p.noStroke()
            if (v === 0) p.fill(150, 158, 180, 200); else p.fill(245, 250, 255, 255)
            p.textSize(text.length > 1 ? 7 : 13)
            p.textAlign(p.CENTER, p.CENTER)
            p.text(v === 0 ? '·' : text, x + cell / 2, y + cell / 2 + 1)
          }
        }
      }

      function drawInput(m) {
        let anyHover = false
        const x = INPUT_BOX.x + 30
        BYTE_WEIGHTS.forEach((w, i) => {
          const y = INPUT_BOX.y + 34 + i * 20
          const hover = p.dist(m.x, m.y, x, y) < 10
          if (hover) anyHover = true
          p.noStroke(); p.fill(175, 186, 212); p.textSize(7)
          p.textAlign(p.LEFT, p.CENTER)
          p.text(w, x + 13, y)
          drawSwitch(x, y, (input & w) !== 0, hover)
        })
        label('INPUT', INPUT_BOX.x + INPUT_BOX.w / 2, INPUT_BOX.y + 13)
        p.textFont('monospace')
        label(toBinary(input), INPUT_BOX.x + INPUT_BOX.w / 2, INPUT_BOX.y + INPUT_BOX.h - 26, 9)
        p.textFont('sans-serif')
        label(`${input} · ${asciiChar(input)}`, INPUT_BOX.x + INPUT_BOX.w / 2, INPUT_BOX.y + INPUT_BOX.h - 12, 9)
        return anyHover
      }

      function drawCpu() {
        const panelW = 124, gap = 10, top = CPU_BOX.y + 26, h = 72
        const panels = [
          { title: 'IAR', lines: [`${iar}`, iar === 0 ? 'COPY INPUT' : 'RESET'] },
          { title: 'MAR', lines: [mar === null ? '—' : `${mar}`, mar === null ? '' : `R${Math.floor(mar / COLS)} C${mar % COLS}`] },
          { title: 'ALU', lines: [aluText, micro === 1 ? 'address' : 'idle'] },
        ]
        const startX = CPU_BOX.x + (CPU_BOX.w - (panelW * 3 + gap * 2)) / 2
        panels.forEach((pn, i) => {
          const b = { x: startX + i * (panelW + gap), y: top, w: panelW, h }
          p.fill(20, 26, 42)
          p.stroke(130, 180, 240, 140)
          p.strokeWeight(1)
          p.rect(b.x, b.y, b.w, b.h, 3)
          label(pn.title, b.x + b.w / 2, b.y + 12, 8, [140, 170, 210, 230])
          label(pn.lines[0], b.x + b.w / 2, b.y + 34, 14, [245, 250, 255, 255])
          label(pn.lines[1], b.x + b.w / 2, b.y + 56, 8)
        })
        label('ALU / MAR / IAR', CPU_BOX.x + CPU_BOX.w / 2, CPU_BOX.y + 13, 8, [140, 170, 210, 230])
      }

      // ---------------- frame ----------------
      p.draw = () => {
        p.background(16, 19, 30)
        const { s, ox, oy } = view()
        const m = mouse()
        p.push()
        p.translate(ox, oy)
        p.scale(s)

        label('CPU — COPY INPUT TO RAM, THEN RESET', W / 2, 18, 13, [180, 220, 255, 230])
        label(`${lastStep}   ·   cycle ${cycles}`, W / 2, 42, 9, [175, 186, 212, 230])

        // stubs go under the ring so the ring lines stay continuous
        drawStub('input', 'left', INPUT_STUB_Y, INPUT_BOX.x + INPUT_BOX.w)
        drawStub('ram', 'top', RAM_STUB_X, RAM_BOX.y)
        drawStub('cpu', 'bottom', CPU_STUB_X, CPU_BOX.y)
        drawClockStub(propagatingOn)
        drawRing()

        box(CLOCK_BOX)
        box(RAM_BOX)
        box(INPUT_BOX)
        box(CPU_BOX)

        label('CLOCK', CLOCK_BOX.x + CLOCK_BOX.w / 2, CLOCK_BOX.y + 13)
        label('RAM — 64 × 8-BIT', RAM_BOX.x + RAM_BOX.w / 2, RAM_BOX.y + 15)

        updateAndDrawClock()
        const sliderHover = drawSlider(m)
        drawRam()
        const inputHover = drawInput(m)
        drawCpu()
        drawTransferDot()

        // bus readout
        p.textFont('monospace')
        label(bus ? `BUS  ${toBinary(bus.value)}  (${bus.value})` : 'BUS  idle', RING.x + RING.w - 70, RING.y + RING.h + 28, 9)
        p.textFont('sans-serif')

        p.pop()
        p.cursor(sliderHover || inputHover || sliderDragging ? p.HAND : p.ARROW)
      }

      p.mousePressed = () => {
        const m = mouse()
        const thumbX = SLIDER.x1 + sliderT * (SLIDER.x2 - SLIDER.x1)
        if (Math.abs(m.x - thumbX) < THUMB_R + 8 && Math.abs(m.y - SLIDER.y) < THUMB_R + 8) {
          sliderDragging = true
          return
        }
        const x = INPUT_BOX.x + 30
        BYTE_WEIGHTS.forEach((w, i) => {
          const y = INPUT_BOX.y + 34 + i * 20
          if (p.dist(m.x, m.y, x, y) < 10) input ^= w
        })
      }

      p.mouseDragged = () => {
        if (!sliderDragging) return
        const m = mouse()
        sliderT = Math.max(0, Math.min(1, (m.x - SLIDER.x1) / (SLIDER.x2 - SLIDER.x1)))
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
