import { useEffect, useRef } from 'react'
import p5 from 'p5'
import { createKit, asciiChar, CELL_COUNT, SCREEN_START } from './machine/kit'
import { createCpu, assemble, codeCellText, formatInstr } from './machine/cpu'

const KEY = 24
const CUR = 25
const PROGRAM_START = 0

// the same job as the Keyboard & Monitor diagram — but now it's a list of
// instructions stored in RAM rather than wiring inside the CPU
const PROGRAM = [
  ['LDA', KEY, 'key pressed?'],
  ['JZ', 0, 'no → check again'],
  ['LDB', CUR, 'B = cursor'],
  ['STAB', 0, 'screen[B] = key'],
  ['INC', CUR, 'move cursor'],
  ['CLR', KEY, 'key handled'],
  ['JMP', 0, 'start over'],
]
const PROGRAM_END = PROGRAM_START + PROGRAM.length * 2

export default function StoredProgram() {
  const containerRef = useRef(null)

  useEffect(() => {
    const container = containerRef.current

    const sketch = (p) => {
      const kit = createKit(p, { hz: 8 })
      const cells = new Array(CELL_COUNT).fill(0)
      assemble(cells, PROGRAM_START, PROGRAM)
      cells[CUR] = SCREEN_START
      const cpu = createCpu(p, kit, cells)
      cpu.last = 'waiting for the first clock edge'

      p.setup = () => {
        p.createCanvas(container.offsetWidth, container.offsetHeight)
        p.frameRate(60)
        p.textFont('sans-serif')
      }

      function keypress(code) {
        if (code === null) return
        cells[KEY] = code
        cpu.flash = { addr: KEY, start: p.millis() }
        kit.send(code, 'kbd', 'ram')
      }

      function regionOf(i) {
        if (i >= PROGRAM_START && i < 16) return 'program'
        if (i >= 24 && i < 32) return 'data'
        if (i >= SCREEN_START) return 'screen'
        return null
      }

      function textOf(i) {
        if (regionOf(i) === 'program') return codeCellText(cells, i, PROGRAM_START)
        if (i === CUR) return `${cells[i]}`
        return cells[i] === 0 ? '·' : asciiChar(cells[i])
      }

      // listing is read back out of RAM, so it always matches what's stored
      function listing() {
        const lines = []
        for (let addr = PROGRAM_START; addr < PROGRAM_END; addr += 2) {
          const note = PROGRAM[(addr - PROGRAM_START) / 2][2]
          lines.push({ addr, text: formatInstr(cells[addr], cells[addr + 1]), note, region: 'program' })
        }
        return lines
      }

      p.draw = () => {
        kit.begin()
        kit.header('STORED PROGRAM — FETCH, THEN EXECUTE', cpu.last)
        kit.drawLegend(['program', 'data', 'screen'])

        kit.drawBus()
        let hover = kit.drawClock(cpu.tick)
        kit.drawRam(cells, {
          regionOf,
          textOf,
          flash: cpu.flash,
          highlights: [
            { addr: KEY, color: [110, 220, 190], tag: 'KEY' },
            { addr: CUR, color: [110, 220, 190], tag: 'CUR' },
            ...cpu.highlights(),
          ],
        })
        hover = kit.drawKeyboard() || hover
        kit.drawCpu(`CPU — next edge: ${cpu.phase.toUpperCase()}`, cpu.panels())
        kit.drawMonitor(cells, cells[CUR] - SCREEN_START)
        kit.drawListing(listing(), cpu.currentAddr())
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
        return false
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
