// Shared drawing + hardware pieces for the "build a computer" diagrams
// (Keyboard & Monitor, Stored Program, Operating System). Each diagram owns its
// own CPU logic; this module owns the parts that look and behave the same.

export const BYTE_WEIGHTS = [128, 64, 32, 16, 8, 4, 2, 1]
export const ROWS = 8
export const COLS = 8
export const CELL_COUNT = ROWS * COLS

// memory map shared by all three diagrams
export const SCREEN_START = 48 // rows 6–7 of RAM are read directly by the monitor
export const SCREEN_LEN = 16

const CONTROL_NAMES = [
  'NUL', 'SOH', 'STX', 'ETX', 'EOT', 'ENQ', 'ACK', 'BEL',
  'BS', 'TAB', 'LF', 'VT', 'FF', 'CR', 'SO', 'SI',
  'DLE', 'DC1', 'DC2', 'DC3', 'DC4', 'NAK', 'SYN', 'ETB',
  'CAN', 'EM', 'SUB', 'ESC', 'FS', 'GS', 'RS', 'US',
]

export function asciiChar(value) {
  if (value === 32) return 'SPACE'
  if (value > 32 && value < 127) return String.fromCharCode(value)
  if (value < 32) return CONTROL_NAMES[value]
  if (value === 127) return 'DEL'
  return 'EXT'
}

export function toBinary(value) {
  return BYTE_WEIGHTS.map(w => (value & w ? '1' : '0')).join('')
}

// ---- layout, in logical units; the kit scales it to fit the canvas ----
export const W = 990
export const H = 640

const BUS_SPACE = 4
const busOffset = (k) => (3.5 - k) * BUS_SPACE

export const RING = { x: 150, y: 80, w: 600, h: 340 }
export const CLOCK_BOX = { x: 190, y: 130, w: 200, h: 240 }
export const RAM_BOX = { x: 440, y: 118, w: 270, h: 280 }
export const KBD_BOX = { x: 120, y: 460, w: 300, h: 150 }
export const CPU_BOX = { x: 450, y: 460, w: 330, h: 150 }
export const MONITOR = { x: 800, y: 150, w: 170, h: 120 }

const GRID = { x: RAM_BOX.x + 15, y: RAM_BOX.y + 30, cell: 30 }
const LOOP = { x: 240, y: 170, size: 100 }
const SLIDER = { x1: 220, x2: 360, y: 322 }
const THUMB_R = 8
const HZ_MIN = 1
const HZ_MAX = 100

const STUBS = {
  ram: { side: 'top', along: RAM_BOX.x + RAM_BOX.w / 2, edge: RAM_BOX.y },
  kbd: { side: 'bottom', along: KBD_BOX.x + KBD_BOX.w / 2, edge: KBD_BOX.y },
  cpu: { side: 'bottom', along: CPU_BOX.x + CPU_BOX.w / 2, edge: CPU_BOX.y },
}
const CLOCK_STUB_X = CLOCK_BOX.x + CLOCK_BOX.w / 2

const KEY_ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']
const KEY_W = 24
const KEY_H = 22
const KEY_GAP = 3

export const Y = [255, 232, 150]

// colours for the labelled regions of RAM
export const REGION_STYLES = {
  program: { fill: [30, 44, 78], stroke: [130, 180, 255], name: 'PROGRAM' },
  os: { fill: [48, 34, 76], stroke: [190, 150, 255], name: 'OS' },
  user: { fill: [30, 44, 78], stroke: [130, 180, 255], name: 'USER PROGRAM' },
  data: { fill: [22, 50, 48], stroke: [110, 220, 190], name: 'DATA' },
  screen: { fill: [58, 46, 24], stroke: [255, 200, 120], name: 'SCREEN' },
}

export function createKit(p, { hz: startHz = 4 } = {}) {
  const kit = {}

  // ---------------- view ----------------
  function view() {
    const s = Math.min(p.width / W, p.height / H, 1.6)
    return { s, ox: (p.width - W * s) / 2, oy: (p.height - H * s) / 2 }
  }
  kit.mouse = () => {
    const { s, ox, oy } = view()
    return { x: (p.mouseX - ox) / s, y: (p.mouseY - oy) / s }
  }
  kit.begin = () => {
    p.background(16, 19, 30)
    const { s, ox, oy } = view()
    p.push()
    p.translate(ox, oy)
    p.scale(s)
  }
  kit.end = () => p.pop()

  // ---------------- primitives ----------------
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
  kit.wire = wire

  kit.box = (b, glow = 0) => {
    p.fill(26, 33, 52)
    p.stroke(130, 180, 240, 200 + glow * 55)
    p.strokeWeight(1.5 + glow)
    p.rect(b.x, b.y, b.w, b.h, 4)
  }

  const label = (text, x, y, size = 9, col = [180, 220, 255, 220]) => {
    p.noStroke()
    p.fill(...col)
    p.textSize(size)
    p.textAlign(p.CENTER, p.CENTER)
    p.text(text, x, y)
  }
  kit.label = label

  kit.header = (title, sub) => {
    label(title, W / 2, 18, 13, [180, 220, 255, 230])
    if (sub) label(sub, W / 2, 42, 9, [175, 186, 212, 230])
  }

  // ---------------- bus ----------------
  // bus = { value, src, dst, start } — src/dst are 'ram' | 'kbd' | 'cpu'
  kit.bus = null

  kit.send = (value, src, dst) => {
    kit.bus = { value, src, dst, start: p.millis() }
  }

  kit.drawBus = () => {
    const bus = kit.bus
    const bits = BYTE_WEIGHTS.map(w => !!bus && (bus.value & w) !== 0)

    // stubs first so the ring lines stay continuous over them
    Object.entries(STUBS).forEach(([key, s]) => {
      const active = bus && (bus.src === key || bus.dst === key)
      BYTE_WEIGHTS.forEach((_, k) => {
        const o = busOffset(k)
        const a = s.along + (k - 3.5) * BUS_SPACE
        const ringY = s.side === 'top' ? RING.y - o : RING.y + RING.h + o
        wire(active && bits[k], a, s.edge, a, ringY)
      })
    })

    // the clock drives a single control line
    wire(kit.clockHigh(), CLOCK_STUB_X, CLOCK_BOX.y, CLOCK_STUB_X, RING.y - busOffset(0))
    label('CLK', CLOCK_STUB_X + 14, RING.y + 26, 7, [175, 186, 212, 230])

    BYTE_WEIGHTS.forEach((_, k) => {
      const o = busOffset(k)
      const x1 = RING.x - o, y1 = RING.y - o
      const x2 = RING.x + RING.w + o, y2 = RING.y + RING.h + o
      wire(bits[k], x1, y1, x2, y1)
      wire(bits[k], x2, y1, x2, y2)
      wire(bits[k], x2, y2, x1, y2)
      wire(bits[k], x1, y2, x1, y1)
    })

    p.textFont('monospace')
    label(bus ? `BUS  ${toBinary(bus.value)}  (${bus.value})` : 'BUS  idle',
      RING.x + RING.w - 80, RING.y + RING.h + 26, 9)
    p.textFont('sans-serif')
  }

  // distance of a ring point measured clockwise from the top-left corner
  const PERIM = 2 * (RING.w + RING.h)
  function ringDist(key) {
    const s = STUBS[key]
    if (s.side === 'top') return s.along - RING.x
    return RING.w + RING.h + (RING.x + RING.w - s.along)
  }
  function ringPoint(key) {
    const s = STUBS[key]
    return { x: s.along, y: s.side === 'top' ? RING.y : RING.y + RING.h }
  }
  const CORNERS = [
    { d: 0, x: RING.x, y: RING.y },
    { d: RING.w, x: RING.x + RING.w, y: RING.y },
    { d: RING.w + RING.h, x: RING.x + RING.w, y: RING.y + RING.h },
    { d: 2 * RING.w + RING.h, x: RING.x, y: RING.y + RING.h },
  ]

  // the short way round the ring from src to dst, via whichever corners it passes
  function transferPath(src, dst) {
    const da = ringDist(src), db = ringDist(dst)
    const fwd = (db - da + PERIM) % PERIM
    const goFwd = fwd <= PERIM / 2
    const span = goFwd ? fwd : PERIM - fwd
    const mids = CORNERS
      .map(c => ({ c, t: goFwd ? (c.d - da + PERIM) % PERIM : (da - c.d + PERIM) % PERIM }))
      .filter(({ t }) => t > 0 && t < span)
      .sort((a, b) => a.t - b.t)
      .map(({ c }) => c)
    const edge = (key) => ({ x: STUBS[key].along, y: STUBS[key].edge })
    return [edge(src), ringPoint(src), ...mids, ringPoint(dst), edge(dst)]
  }

  function glowDot(x, y) {
    p.noStroke()
    p.fill(...Y, 50); p.ellipse(x, y, 30, 30)
    p.fill(255, 240, 185, 120); p.ellipse(x, y, 16, 16)
    p.fill(255, 252, 230, 255); p.ellipse(x, y, 7, 7)
  }

  kit.drawTransferDot = () => {
    const bus = kit.bus
    if (!bus || bus.src === bus.dst) return
    const t = Math.min(1, (p.millis() - bus.start) / Math.max(120, (1000 / kit.hz) * 0.8))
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
    glowDot(p.lerp(pts[i].x, pts[i + 1].x, f), p.lerp(pts[i].y, pts[i + 1].y, f))
  }

  // ---------------- clock ----------------
  let loopProgress = 0
  let propagatingOn = true
  let sliderT = (startHz - HZ_MIN) / (HZ_MAX - HZ_MIN)
  let sliderDragging = false
  kit.hz = startHz
  kit.clockHigh = () => propagatingOn

  function pointOnSquare(t) {
    const s = LOOP.size
    const d = (((t % 1) + 1) % 1) * s * 4
    if (d < s) return { x: LOOP.x + d, y: LOOP.y }
    if (d < 2 * s) return { x: LOOP.x + s, y: LOOP.y + (d - s) }
    if (d < 3 * s) return { x: LOOP.x + s - (d - 2 * s), y: LOOP.y + s }
    return { x: LOOP.x, y: LOOP.y + s - (d - 3 * s) }
  }

  // advances the NOT-gate loop and calls onTick once per rising edge
  kit.drawClock = (onTick) => {
    kit.box(CLOCK_BOX)
    label('CLOCK', CLOCK_BOX.x + CLOCK_BOX.w / 2, CLOCK_BOX.y + 13)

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
    loopProgress += loopLen * kit.hz / 60
    if (loopProgress >= loopLen) {
      const laps = Math.floor(loopProgress / loopLen)
      loopProgress -= laps * loopLen
      let edges = 0
      for (let i = 0; i < laps; i++) {
        propagatingOn = !propagatingOn
        if (propagatingOn) edges++
      }
      for (let i = 0; i < Math.min(edges, 8); i++) onTick()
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

    const g = pointOnSquare(centerD / perim)
    const baseX = g.x - GATE_HALF + 2, apexX = g.x + GATE_HALF - 7, triH = 11
    p.fill(30, 36, 54)
    p.stroke(160, 210, 255, 220)
    p.strokeWeight(1.4)
    p.triangle(baseX, g.y - triH, baseX, g.y + triH, apexX, g.y)
    p.ellipse(g.x + GATE_HALF - 3, g.y, 6, 6)
    label('NOT', g.x, g.y - triH - 7, 7, [160, 210, 255, 200])

    // speed slider
    const m = kit.mouse()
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
    label(`${Math.round(kit.hz)} Hz`, (SLIDER.x1 + SLIDER.x2) / 2, SLIDER.y - 17, 11)
    label('CLOCK SPEED', (SLIDER.x1 + SLIDER.x2) / 2, SLIDER.y + 20, 7, [150, 160, 188, 255])
    return over || sliderDragging
  }

  // ---------------- RAM ----------------
  // opts: regionOf(i) -> key of REGION_STYLES | null
  //       textOf(i)   -> string shown in the cell (defaults to ASCII)
  //       highlights  -> [{ addr, color }] outlines, later entries win
  //       flash       -> { addr, start }
  kit.drawRam = (cells, opts = {}) => {
    const { regionOf = () => null, textOf, highlights = [], flash } = opts
    kit.box(RAM_BOX)
    label('RAM — 64 × 8-BIT', RAM_BOX.x + RAM_BOX.w / 2, RAM_BOX.y + 15)
    const { x: gx, y: gy, cell } = GRID
    const flashT = flash ? Math.max(0, 1 - (p.millis() - flash.start) / 350) : 0

    for (let i = 0; i < CELL_COUNT; i++) {
      const r = Math.floor(i / COLS), c = i % COLS
      const x = gx + c * cell, y = gy + r * cell
      const region = REGION_STYLES[regionOf(i)]
      const base = region ? region.fill : [30, 37, 56]
      const f = flash && flash.addr === i ? flashT : 0

      p.fill(base[0] + f * 90, base[1] + f * 80, base[2] + f * 20)
      if (region) p.stroke(...region.stroke, 150)
      else p.stroke(160, 210, 255, 110)
      p.strokeWeight(1)
      p.rect(x + 1.5, y + 1.5, cell - 3, cell - 3, 3)

      const v = cells[i]
      const text = textOf ? textOf(i) : (v === 0 ? '·' : asciiChar(v))
      p.noStroke()
      if (v === 0 && text === '·') p.fill(150, 158, 180, 200); else p.fill(245, 250, 255, 255)
      p.textSize(text.length > 2 ? 7 : (text.length > 1 ? 9 : 13))
      p.textAlign(p.CENTER, p.CENTER)
      p.text(text, x + cell / 2, y + cell / 2 + 1)
    }

    highlights.forEach(({ addr, color, tag }) => {
      if (addr === null || addr === undefined || addr < 0 || addr >= CELL_COUNT) return
      const x = gx + (addr % COLS) * cell, y = gy + Math.floor(addr / COLS) * cell
      p.noFill()
      p.stroke(...color, 255)
      p.strokeWeight(1.8)
      p.rect(x + 1, y + 1, cell - 2, cell - 2, 3)
      if (tag) {
        p.noStroke(); p.fill(...color, 255); p.textSize(6)
        p.textAlign(p.LEFT, p.TOP)
        p.text(tag, x + 3, y + 2)
      }
    })

    // row labels on the right
    for (let r = 0; r < ROWS; r++) {
      label(`${r * COLS}`, gx + COLS * cell + 8, gy + r * cell + cell / 2, 6, [150, 160, 188, 220])
    }
  }

  // a single centred row of colour swatches, under the header
  kit.drawLegend = (keys, y = 58) => {
    const itemW = 110
    const x0 = W / 2 - (keys.length * itemW) / 2
    keys.forEach((k, i) => {
      const st = REGION_STYLES[k]
      const x = x0 + i * itemW
      p.fill(...st.fill); p.stroke(...st.stroke, 200); p.strokeWeight(1)
      p.rect(x, y - 5, 10, 10, 2)
      p.noStroke(); p.fill(190, 200, 225); p.textSize(8)
      p.textAlign(p.LEFT, p.CENTER)
      p.text(st.name, x + 16, y)
    })
  }

  // assembly listing in the right-hand column. lines: [{ addr, text, note, region }]
  kit.drawListing = (lines, activeAddr, y0 = 300) => {
    const x = MONITOR.x, w = MONITOR.w
    const lh = 13
    const h = 24 + lines.length * lh
    p.fill(20, 26, 42); p.stroke(130, 180, 240, 140); p.strokeWeight(1)
    p.rect(x, y0, w, h, 4)
    label('PROGRAM IN RAM', x + w / 2, y0 + 11, 7, [140, 170, 210, 230])
    p.textFont('monospace')
    lines.forEach((ln, i) => {
      const y = y0 + 24 + i * lh + lh / 2
      const st = REGION_STYLES[ln.region] || REGION_STYLES.program
      const active = ln.addr === activeAddr
      if (active) {
        p.noStroke(); p.fill(...Y, 45)
        p.rect(x + 3, y - lh / 2, w - 6, lh, 2)
      }
      p.noStroke()
      p.textAlign(p.LEFT, p.CENTER)
      p.textSize(8)
      p.fill(...st.stroke, active ? 255 : 170)
      p.text(String(ln.addr).padStart(2, ' '), x + 6, y)
      p.fill(active ? 255 : 225, active ? 245 : 232, active ? 210 : 245)
      p.text(ln.text, x + 22, y)
      if (ln.note) {
        p.fill(150, 160, 188, active ? 255 : 200)
        p.textSize(7)
        p.text(ln.note, x + 80, y)
      }
    })
    p.textFont('sans-serif')
  }

  kit.button = (b, text) => {
    const m = kit.mouse()
    const over = m.x >= b.x && m.x <= b.x + b.w && m.y >= b.y && m.y <= b.y + b.h
    p.fill(30, 36, 54); p.stroke(175, 190, 220, over ? 255 : 190); p.strokeWeight(1.3)
    p.rect(b.x, b.y, b.w, b.h, 4)
    label(text, b.x + b.w / 2, b.y + b.h / 2 + 1, 8, [225, 235, 250, 255])
    return over
  }
  kit.inside = (b) => {
    const m = kit.mouse()
    return m.x >= b.x && m.x <= b.x + b.w && m.y >= b.y && m.y <= b.y + b.h
  }

  // ---------------- keyboard ----------------
  let lastKey = null // { code, start }

  function keyRects() {
    const rects = []
    KEY_ROWS.forEach((row, r) => {
      const rowW = row.length * (KEY_W + KEY_GAP) - KEY_GAP
      const x0 = KBD_BOX.x + (KBD_BOX.w - rowW) / 2
      ;[...row].forEach((ch, i) => {
        rects.push({ code: ch.charCodeAt(0), text: ch, x: x0 + i * (KEY_W + KEY_GAP), y: KBD_BOX.y + 26 + r * (KEY_H + 4), w: KEY_W, h: KEY_H })
      })
    })
    rects.push({ code: 32, text: 'SPACE', x: KBD_BOX.x + 70, y: KBD_BOX.y + 26 + 3 * (KEY_H + 4), w: 160, h: KEY_H })
    return rects
  }
  const KEYS = keyRects()

  function keyAt(m) {
    return KEYS.find(k => m.x >= k.x && m.x <= k.x + k.w && m.y >= k.y && m.y <= k.y + k.h)
  }

  kit.drawKeyboard = () => {
    kit.box(KBD_BOX)
    label('KEYBOARD — click or type', KBD_BOX.x + KBD_BOX.w / 2, KBD_BOX.y + 12, 8, [140, 170, 210, 230])
    const m = kit.mouse()
    const hoverKey = keyAt(m)
    KEYS.forEach(k => {
      const lit = lastKey && lastKey.code === k.code ? Math.max(0, 1 - (p.millis() - lastKey.start) / 300) : 0
      p.fill(30 + lit * 120, 36 + lit * 110, 54 + lit * 40)
      if (lit > 0) p.stroke(...Y, 255)
      else p.stroke(175, 190, 220, hoverKey === k ? 255 : 170)
      p.strokeWeight(1.2)
      p.rect(k.x, k.y, k.w, k.h, 3)
      label(k.text, k.x + k.w / 2, k.y + k.h / 2 + 1, k.text.length > 1 ? 8 : 10, [225, 235, 250, 255])
    })
    return !!hoverKey
  }

  // returns the ASCII code of the key the user just clicked/typed, or null
  kit.keyFromClick = () => {
    const k = keyAt(kit.mouse())
    if (!k) return null
    lastKey = { code: k.code, start: p.millis() }
    return k.code
  }
  kit.keyFromTyping = () => {
    const ch = p.key
    if (typeof ch !== 'string' || ch.length !== 1) return null
    const up = ch.toUpperCase()
    if (!/[A-Z0-9 ]/.test(up)) return null
    const code = up.charCodeAt(0)
    lastKey = { code, start: p.millis() }
    return code
  }

  // ---------------- monitor ----------------
  // the monitor has its own cable straight into the screen rows of RAM — it
  // re-reads them constantly, independently of the CPU and bus
  kit.drawMonitor = (cells, cursor = null) => {
    const sy = GRID.y + 7 * GRID.cell // boundary between rows 6 and 7
    const my = MONITOR.y + MONITOR.h / 2
    const pts = [
      { x: RAM_BOX.x + RAM_BOX.w, y: sy },
      { x: 780, y: sy },
      { x: 780, y: my },
      { x: MONITOR.x, y: my },
    ]
    // dark underlay so the cable visibly passes over the bus
    p.strokeCap(p.SQUARE)
    for (let i = 0; i < pts.length - 1; i++) {
      p.stroke(16, 19, 30); p.strokeWeight(12)
      p.line(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y)
    }
    for (let i = 0; i < pts.length - 1; i++) {
      p.stroke(255, 200, 120, 200); p.strokeWeight(5)
      p.line(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y)
      p.stroke(16, 19, 30); p.strokeWeight(2)
      p.line(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y)
    }
    p.strokeCap(p.ROUND)

    // refresh dots flowing from RAM to the monitor
    const lens = []
    let total = 0
    for (let i = 0; i < pts.length - 1; i++) {
      const l = p.dist(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y)
      lens.push(l); total += l
    }
    for (let n = 0; n < 3; n++) {
      let d = ((p.millis() / 900 + n / 3) % 1) * total
      let i = 0
      while (i < lens.length - 1 && d > lens[i]) { d -= lens[i]; i++ }
      const f = d / lens[i]
      p.noStroke(); p.fill(255, 220, 160, 230)
      p.ellipse(p.lerp(pts[i].x, pts[i + 1].x, f), p.lerp(pts[i].y, pts[i + 1].y, f), 4, 4)
    }
    label('VIDEO', 780, (sy + my) / 2, 7, [255, 200, 120, 230])

    // bezel + stand
    p.fill(26, 33, 52); p.stroke(130, 180, 240, 220); p.strokeWeight(1.5)
    p.rect(MONITOR.x, MONITOR.y, MONITOR.w, MONITOR.h, 6)
    p.fill(26, 33, 52)
    p.quad(MONITOR.x + 70, MONITOR.y + MONITOR.h, MONITOR.x + 100, MONITOR.y + MONITOR.h,
      MONITOR.x + 110, MONITOR.y + MONITOR.h + 18, MONITOR.x + 60, MONITOR.y + MONITOR.h + 18)
    label('MONITOR', MONITOR.x + MONITOR.w / 2, MONITOR.y - 10, 9)

    const scr = { x: MONITOR.x + 10, y: MONITOR.y + 10, w: MONITOR.w - 20, h: MONITOR.h - 20 }
    p.fill(8, 12, 18); p.stroke(255, 200, 120, 90); p.strokeWeight(1)
    p.rect(scr.x, scr.y, scr.w, scr.h, 3)

    const cw = scr.w / 8
    const rh = scr.h / 2
    p.textFont('monospace')
    for (let i = 0; i < SCREEN_LEN; i++) {
      const v = cells[SCREEN_START + i]
      const cx = scr.x + (i % 8) * cw + cw / 2
      const cy = scr.y + Math.floor(i / 8) * rh + rh / 2
      if (v > 32 && v < 127) {
        p.noStroke(); p.fill(255, 236, 190, 255); p.textSize(20)
        p.textAlign(p.CENTER, p.CENTER)
        p.text(String.fromCharCode(v), cx, cy)
      }
      if (cursor === i && Math.floor(p.millis() / 450) % 2 === 0) {
        p.noStroke(); p.fill(255, 236, 190, 220)
        p.rect(cx - 6, cy + 11, 12, 2)
      }
    }
    p.textFont('sans-serif')
  }

  // ---------------- CPU panels ----------------
  // panels: [{ title, value, sub }] laid out in a grid inside CPU_BOX
  kit.drawCpu = (title, panels, cols = 3) => {
    kit.box(CPU_BOX)
    label(title, CPU_BOX.x + CPU_BOX.w / 2, CPU_BOX.y + 12, 8, [140, 170, 210, 230])
    const gap = 8
    const rows = Math.ceil(panels.length / cols)
    const pw = (CPU_BOX.w - 20 - gap * (cols - 1)) / cols
    const ph = (CPU_BOX.h - 30 - gap * (rows - 1)) / rows
    panels.forEach((pn, i) => {
      const x = CPU_BOX.x + 10 + (i % cols) * (pw + gap)
      const y = CPU_BOX.y + 24 + Math.floor(i / cols) * (ph + gap)
      p.fill(20, 26, 42); p.stroke(130, 180, 240, pn.active ? 255 : 140); p.strokeWeight(pn.active ? 1.5 : 1)
      p.rect(x, y, pw, ph, 3)
      label(pn.title, x + pw / 2, y + 9, 7, [140, 170, 210, 230])
      label(pn.value, x + pw / 2, y + ph / 2 + 2, pn.value.length > 10 ? 9 : 12, [245, 250, 255, 255])
      if (pn.sub) label(pn.sub, x + pw / 2, y + ph - 8, 7)
    })
  }

  // ---------------- input ----------------
  kit.mousePressed = () => {
    const m = kit.mouse()
    const thumbX = SLIDER.x1 + sliderT * (SLIDER.x2 - SLIDER.x1)
    if (Math.abs(m.x - thumbX) < THUMB_R + 8 && Math.abs(m.y - SLIDER.y) < THUMB_R + 8) {
      sliderDragging = true
      return true
    }
    return false
  }
  kit.mouseDragged = () => {
    if (!sliderDragging) return
    const m = kit.mouse()
    sliderT = Math.max(0, Math.min(1, (m.x - SLIDER.x1) / (SLIDER.x2 - SLIDER.x1)))
    kit.hz = HZ_MIN + sliderT * (HZ_MAX - HZ_MIN)
  }
  kit.mouseReleased = () => { sliderDragging = false }

  return kit
}
