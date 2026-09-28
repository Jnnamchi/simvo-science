// A tiny CPU whose instructions live in RAM. Every instruction is two bytes:
// [opcode, operand]. Each rising clock edge runs one phase:
//   FETCH   — IR ← RAM[IAR], RAM[IAR+1];  IAR ← IAR + 2
//   EXECUTE — do what IR says
import { SCREEN_START, SCREEN_LEN, asciiChar } from './kit'

export const OP = {
  LDA: 1,  // A ← RAM[n]
  STA: 2,  // RAM[n] ← A
  LDB: 3,  // B ← RAM[n]
  STAB: 4, // RAM[B] ← A        (operand unused)
  INC: 5,  // RAM[n] ← RAM[n] + 1   (screen pointers wrap back to the first screen cell)
  CLR: 6,  // RAM[n] ← 0
  JMP: 7,  // IAR ← n
  JZ: 8,   // if A = 0 then IAR ← n
  ADD: 9,  // A ← A + n
}

export const OP_NAMES = Object.fromEntries(Object.entries(OP).map(([k, v]) => [v, k]))

// assemble [[mnemonic, operand], ...] into bytes starting at `start`
export function assemble(cells, start, program) {
  program.forEach(([name, arg = 0], i) => {
    cells[start + i * 2] = OP[name]
    cells[start + i * 2 + 1] = arg
  })
}

export function formatInstr(op, arg) {
  const name = OP_NAMES[op]
  if (!name) return 'NOP'
  if (op === OP.STAB) return 'STAB'
  return `${name} ${arg}`
}

// what to print inside a RAM cell that holds code
export function codeCellText(cells, i, codeStart) {
  const v = cells[i]
  if ((i - codeStart) % 2 === 0) return v === 0 ? '·' : (OP_NAMES[v] || `${v}`)
  const op = cells[i - 1]
  if (op === 0 || op === OP.STAB) return '·'
  return `${v}`
}

export function createCpu(p, kit, cells) {
  const cpu = {
    iar: 0,
    ir: null,         // { op, arg, addr }
    a: 0,
    b: 0,
    mar: null,
    phase: 'fetch',   // the phase the NEXT clock edge will run
    alu: '—',
    last: '—',        // plain-English description of what the last edge did
    flash: null,
  }

  function write(addr, value) {
    cells[addr] = value & 0xFF
    cpu.flash = { addr, start: p.millis() }
    kit.send(value & 0xFF, 'cpu', 'ram')
  }

  function read(addr) {
    const v = cells[addr]
    kit.send(v, 'ram', 'cpu')
    return v
  }

  cpu.tick = () => {
    if (cpu.phase === 'fetch') {
      const addr = cpu.iar
      cpu.mar = addr
      cpu.ir = { op: cells[addr], arg: cells[(addr + 1) % 64], addr }
      kit.send(cpu.ir.op, 'ram', 'cpu')
      cpu.alu = `IAR ${addr} + 2 = ${(addr + 2) % 64}`
      cpu.iar = (addr + 2) % 64
      cpu.last = `FETCH  IR ← RAM[${addr}]  (${formatInstr(cpu.ir.op, cpu.ir.arg)})`
      cpu.phase = 'execute'
      return
    }

    const { op, arg } = cpu.ir
    cpu.phase = 'fetch'
    const pre = `EXECUTE  ${formatInstr(op, arg)}  ·  `
    switch (op) {
      case OP.LDA:
        cpu.mar = arg
        cpu.a = read(arg)
        cpu.alu = '—'
        cpu.last = pre + `A ← RAM[${arg}] = ${cpu.a}`
        break
      case OP.LDB:
        cpu.mar = arg
        cpu.b = read(arg)
        cpu.alu = '—'
        cpu.last = pre + `B ← RAM[${arg}] = ${cpu.b}`
        break
      case OP.STA:
        cpu.mar = arg
        write(arg, cpu.a)
        cpu.alu = '—'
        cpu.last = pre + `RAM[${arg}] ← A (${cpu.a})`
        break
      case OP.STAB:
        cpu.mar = cpu.b
        write(cpu.b, cpu.a)
        cpu.alu = '—'
        cpu.last = pre + `RAM[B = ${cpu.b}] ← A (${cpu.a})`
        break
      case OP.INC: {
        cpu.mar = arg
        let v = cells[arg] + 1
        cpu.alu = `${cells[arg]} + 1 = ${v}`
        if (v === SCREEN_START + SCREEN_LEN) { v = SCREEN_START; cpu.alu += ` → wrap ${v}` }
        write(arg, v)
        cpu.last = pre + `RAM[${arg}] ← ${v}`
        break
      }
      case OP.CLR:
        cpu.mar = arg
        write(arg, 0)
        cpu.alu = '—'
        cpu.last = pre + `RAM[${arg}] ← 0`
        break
      case OP.JMP:
        cpu.iar = arg
        kit.send(arg, 'cpu', 'cpu')
        cpu.alu = `IAR ← ${arg}`
        cpu.last = pre + `jump to ${arg}`
        break
      case OP.JZ:
        kit.send(cpu.a, 'cpu', 'cpu')
        if (cpu.a === 0) {
          cpu.iar = arg
          cpu.alu = `A = 0 → IAR ← ${arg}`
          cpu.last = pre + `A is 0, jump to ${arg}`
        } else {
          cpu.alu = `A ≠ 0 → carry on`
          cpu.last = pre + `A is ${cpu.a}, carry on`
        }
        break
      case OP.ADD: {
        const v = (cpu.a + arg) & 0xFF
        cpu.alu = `${cpu.a} + ${arg} = ${v}`
        cpu.a = v
        kit.send(v, 'cpu', 'cpu')
        cpu.last = pre + `A ← ${v}`
        break
      }
      default:
        cpu.alu = '—'
        cpu.last = `EXECUTE  empty cell — nothing to do`
    }
  }

  cpu.panels = () => [
    { title: 'IAR', value: `${cpu.iar}`, sub: 'next instruction', active: cpu.phase === 'fetch' },
    { title: 'IR', value: cpu.ir ? formatInstr(cpu.ir.op, cpu.ir.arg) : '—', sub: cpu.ir ? `from ${cpu.ir.addr}` : '', active: cpu.phase === 'execute' },
    { title: 'MAR', value: cpu.mar === null ? '—' : `${cpu.mar}`, sub: 'address' },
    { title: 'A', value: `${cpu.a}`, sub: cpu.a ? asciiChar(cpu.a) : '' },
    { title: 'B', value: `${cpu.b}`, sub: '' },
    { title: 'ALU', value: cpu.alu, sub: '' },
  ]

  // IR's address is the instruction currently being worked on
  cpu.currentAddr = () => (cpu.ir ? cpu.ir.addr : null)

  cpu.highlights = () => [
    { addr: cpu.iar, color: [175, 215, 255], tag: 'IAR' },
    { addr: cpu.mar, color: [255, 232, 150], tag: 'MAR' },
  ]

  return cpu
}
