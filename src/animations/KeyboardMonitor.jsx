import { useEffect, useRef } from 'react'
import p5 from 'p5'
import { createKit, asciiChar, CELL_COUNT, SCREEN_START, SCREEN_LEN } from './machine/kit'

const KEY = 24 // the keyboard drops each keypress here
const CUR = 25 // address of the next free screen cell

// The CPU here is still hard-wired to one job: move each key onto the screen.
// Each rising clock edge runs one of these steps.
const STEPS = [
  'check KEY',
  'read cursor',
  'write to screen',
  'move cursor',
  'clear KEY',
]

export default function KeyboardMonitor() {
  const containerRef = useRef(null)

  useEffect(() => {
    const container = containerRef.current

    const sketch = (p) => {
      const kit = createKit(p, { hz: 6 })
      const cells = new Array(CELL_COUNT).fill(0)
      cells[CUR] = SCREEN_START

      let step = 0
      let a = 0
      let b = 0
      let mar = null
      let alu = '—'
      let last = 'waiting for the first clock edge'
      let flash = null

      p.setup = () => {
        p.createCanvas(container.offsetWidth, container.offsetHeight)
        p.frameRate(60)
        p.textFont('sans-serif')
      }

      function write(addr, value) {
        cells[addr] = value
        flash = { addr, start: p.millis() }
        kit.send(value, 'cpu', 'ram')
      }

      function tick() {
        switch (step) {
          case 0:
            mar = KEY
            a = cells[KEY]
            kit.send(a, 'ram', 'cpu')
            alu = '—'
            if (a === 0) {
              last = 'check KEY: nothing typed yet — check again next cycle'
            } else {
              last = `check KEY: '${asciiChar(a)}' is waiting`
              step = 1
            }
            break
          case 1:
            mar = CUR
            b = cells[CUR]
            kit.send(b, 'ram', 'cpu')
            last = `read cursor: next free screen cell is ${b}`
            step = 2
            break
          case 2:
            mar = b
            write(b, a)
            last = `write to screen: RAM[${b}] ← '${asciiChar(a)}' — the monitor picks it up`
            step = 3
            break
          case 3: {
            let next = b + 1
            alu = `${b} + 1 = ${next}`
            if (next === SCREEN_START + SCREEN_LEN) { next = SCREEN_START; alu += ` → wrap ${next}` }
            mar = CUR
            write(CUR, next)
            last = `move cursor: RAM[${CUR}] ← ${next}`
            step = 4
            break
          }
          case 4:
            mar = KEY
            alu = '—'
            step = 0
            // if another key landed while we were busy, leave it for the next round
            if (cells[KEY] !== a) {
              kit.send(cells[KEY], 'ram', 'cpu')
              last = 'clear KEY: a new key arrived meanwhile — keep it'
              break
            }
            write(KEY, 0)
            last = 'clear KEY: ready for the next keypress'
            break
        }
      }

      function keypress(code) {
        if (code === null) return
        cells[KEY] = code
        flash = { addr: KEY, start: p.millis() }
        kit.send(code, 'kbd', 'ram')
      }

      function regionOf(i) {
        if (i >= SCREEN_START) return 'screen'
        if (i === KEY || i === CUR) return 'data'
        return null
      }

      function textOf(i) {
        const v = cells[i]
        if (i === CUR) return `${v}`
        return v === 0 ? '·' : asciiChar(v)
      }

      p.draw = () => {
        kit.begin()
        kit.header('KEYBOARD & MONITOR', last)
        kit.drawLegend(['data', 'screen'])

        kit.drawBus()
        let hover = kit.drawClock(tick)
        kit.drawRam(cells, {
          regionOf,
          textOf,
          flash,
          highlights: [
            { addr: KEY, color: [110, 220, 190], tag: 'KEY' },
            { addr: CUR, color: [110, 220, 190], tag: 'CUR' },
            { addr: mar, color: [255, 232, 150], tag: 'MAR' },
          ],
        })
        hover = kit.drawKeyboard() || hover
        kit.drawCpu('CPU — hard-wired: key → screen', [
          { title: 'STEP', value: STEPS[step], sub: `next: ${step + 1} of 5`, active: true },
          { title: 'MAR', value: mar === null ? '—' : `${mar}`, sub: 'address' },
          { title: 'ALU', value: alu, sub: '' },
          { title: 'A', value: `${a}`, sub: a ? asciiChar(a) : 'key' },
          { title: 'B', value: `${b}`, sub: 'cursor' },
        ])
        kit.drawMonitor(cells, cells[CUR] - SCREEN_START)
        kit.drawTransferDot()
        kit.end()
        p.cursor(hover ? p.HAND : p.ARROW)
      }

      p.mousePressed = () => {
        if (kit.mousePressed()) return
        keypress(kit.keyFromClick())
      }
      p.mouseDragged = () => kit.mouseDragged()
      p.mouseReleased = () => kit.mouseReleased()
      p.keyPressed = () => {
        const code = kit.keyFromTyping()
        if (code === null) return
        keypress(code)
        return false // stop space from scrolling the page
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
