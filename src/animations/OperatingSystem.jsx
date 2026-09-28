import { useEffect, useRef } from 'react'
import p5 from 'p5'
import { createKit, asciiChar, CELL_COUNT, SCREEN_START, Y, MONITOR } from './machine/kit'
import { createCpu, assemble, codeCellText, formatInstr } from './machine/cpu'

// memory map
const OS_START = 0
const KEY = 28 // keyboard drops keypresses here
const IN = 29  // OS hands input to the program here
const OUT = 30 // program leaves output for the OS here
const CUR = 31 // next free screen cell
const USER_START = 32

// The OS is just another program: a loop that asks three questions forever.
const OS_PROGRAM = [
  ['LDA', USER_START, 'program loaded?'],
  ['JZ', 6, 'no → skip'],
  ['JMP', USER_START, 'yes → run it'],
  ['LDA', KEY, 'key pressed?'],
  ['JZ', 14, 'no → skip'],
  ['STA', IN, 'store as input'],
  ['CLR', KEY, 'key handled'],
  ['LDA', OUT, 'any output?'],
  ['JZ', 0, 'no → loop'],
  ['LDB', CUR, 'B = cursor'],
  ['STAB', 0, 'screen[B] = out'],
  ['INC', CUR, 'move cursor'],
  ['CLR', OUT, 'output handled'],
  ['JMP', 0, 'loop'],
]

// A user program the OS runs: shifts each letter by one (A → B, H → I …)
const USER_PROGRAM = [
  ['LDA', IN, 'any input?'],
  ['JZ', 6, 'no → back to OS'],
  ['ADD', 1, 'shift letter'],
  ['STA', OUT, 'hand to OS'],
  ['CLR', IN, 'input used'],
  ['JMP', 6, 'back to OS'],
]

const OS_END = OS_START + OS_PROGRAM.length * 2
const USER_END = USER_START + USER_PROGRAM.length * 2

// which of the OS's three questions a given address belongs to
function questionOf(addr) {
  if (addr === null) return -1
  if (addr >= USER_START) return 3
  if (addr < 6) return 0
  if (addr < 14) return 1
  if (addr < OS_END) return 2
  return -1
}

const QUESTIONS = [
  '① any instructions to run?',
  '② any input to store?',
  '③ anything to output?',
  '▶ running the user program',
]

const LOAD_BTN = { x: MONITOR.x, y: 296, w: MONITOR.w, h: 22 }

export default function OperatingSystem() {
  const containerRef = useRef(null)

  useEffect(() => {
    const container = containerRef.current

    const sketch = (p) => {
      const kit = createKit(p, { hz: 20 })
      const cells = new Array(CELL_COUNT).fill(0)
      assemble(cells, OS_START, OS_PROGRAM)
      assemble(cells, USER_START, USER_PROGRAM)
      cells[CUR] = SCREEN_START
      const cpu = createCpu(p, kit, cells)
      cpu.last = 'waiting for the first clock edge'
      let loaded = true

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

      function toggleProgram() {
        loaded = !loaded
        if (loaded) assemble(cells, USER_START, USER_PROGRAM)
        else for (let i = USER_START; i < USER_END; i++) cells[i] = 0
      }

      function regionOf(i) {
        if (i < KEY) return 'os'
        if (i < USER_START) return 'data'
        if (i < SCREEN_START) return 'user'
        return 'screen'
      }

      function textOf(i) {
        const r = regionOf(i)
        if (r === 'os') return codeCellText(cells, i, OS_START)
        if (r === 'user') return codeCellText(cells, i, USER_START)
        if (i === CUR) return `${cells[i]}`
        return cells[i] === 0 ? '·' : asciiChar(cells[i])
      }

      function listing() {
        const lines = []
        OS_PROGRAM.forEach(([, , note], k) => {
          const addr = OS_START + k * 2
          lines.push({ addr, text: formatInstr(cells[addr], cells[addr + 1]), note, region: 'os' })
        })
        USER_PROGRAM.forEach(([, , note], k) => {
          const addr = USER_START + k * 2
          lines.push({ addr, text: formatInstr(cells[addr], cells[addr + 1]), note: loaded ? note : '(empty)', region: 'user' })
        })
        return lines
      }

      function drawQuestions() {
        const q = questionOf(cpu.currentAddr())
        const xs = [190, 390, 590, 790]
        QUESTIONS.forEach((text, i) => {
          const on = i === q
          p.noStroke()
          p.fill(...(on ? Y : [150, 160, 188]), on ? 255 : 200)
          p.textSize(on ? 10 : 9)
          p.textStyle(on ? p.BOLD : p.NORMAL)
          p.textAlign(p.CENTER, p.CENTER)
          p.text(text, xs[i], 40)
        })
        p.textStyle(p.NORMAL)
        kit.label(cpu.last, 450, 626, 9, [175, 186, 212, 230])
      }

      p.draw = () => {
        kit.begin()
        kit.header('OPERATING SYSTEM — THE LOOP THAT RUNS EVERYTHING')
        drawQuestions()
        kit.drawLegend(['os', 'data', 'user', 'screen'])

        kit.drawBus()
        let hover = kit.drawClock(cpu.tick)
        kit.drawRam(cells, {
          regionOf,
          textOf,
          flash: cpu.flash,
          highlights: [
            { addr: KEY, color: [110, 220, 190], tag: 'KEY' },
            { addr: IN, color: [110, 220, 190], tag: 'IN' },
            { addr: OUT, color: [110, 220, 190], tag: 'OUT' },
            { addr: CUR, color: [110, 220, 190], tag: 'CUR' },
            ...cpu.highlights(),
          ],
        })
        hover = kit.drawKeyboard() || hover
        kit.drawCpu(`CPU — next edge: ${cpu.phase.toUpperCase()}`, cpu.panels())
        kit.drawMonitor(cells, cells[CUR] - SCREEN_START)
        hover = kit.button(LOAD_BTN, loaded ? 'UNLOAD USER PROGRAM' : 'LOAD USER PROGRAM') || hover
        kit.drawListing(listing(), cpu.currentAddr(), LOAD_BTN.y + LOAD_BTN.h + 6)
        kit.drawTransferDot()
        kit.end()
        p.cursor(hover ? p.HAND : p.ARROW)
      }

      p.mousePressed = () => {
        if (kit.mousePressed()) return
        if (kit.inside(LOAD_BTN)) { toggleProgram(); return }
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
