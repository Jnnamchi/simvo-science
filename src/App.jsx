import { useState } from 'react'
import Sidebar from './components/Sidebar'
import MoldSimulation from './animations/MoldSimulation'
import LightRefractor from './animations/LightRefractor'
import CPUClock from './animations/CPUClock'
import Byte from './animations/Byte'
import RAM from './animations/RAM'
import ALU from './animations/ALU'
import Computer from './animations/Computer'
import KeyboardMonitor from './animations/KeyboardMonitor'
import StoredProgram from './animations/StoredProgram'
import OperatingSystem from './animations/OperatingSystem'
import './App.css'

const animations = [
  {
    id: 'slime-mold',
    label: 'Slime Mold',
    category: 'Biology',
    component: MoldSimulation,
  },
  {
    id: 'light-refractor',
    label: 'Light Refraction',
    category: 'Physics',
    component: LightRefractor,
  },
  {
    id: 'byte',
    label: 'Byte / ASCII',
    category: 'Computing',
    component: Byte,
  },
  {
    id: 'ram',
    label: 'RAM',
    category: 'Computing',
    component: RAM,
  },
  {
    id: 'alu',
    label: 'ALU',
    category: 'Computing',
    component: ALU,
  },
  {
    id: 'cpu-clock',
    label: 'CPU Clock Cycle',
    category: 'Computing',
    component: CPUClock,
  },
  {
    id: 'computer',
    label: 'CPU + RAM Bus',
    category: 'Computing',
    component: Computer,
  },
  {
    id: 'keyboard-monitor',
    label: 'Keyboard & Monitor',
    category: 'Computing',
    component: KeyboardMonitor,
  },
  {
    id: 'stored-program',
    label: 'Stored Program',
    category: 'Computing',
    component: StoredProgram,
  },
  {
    id: 'operating-system',
    label: 'Operating System',
    category: 'Computing',
    component: OperatingSystem,
  },
]

export default function App() {
  const [activeId, setActiveId] = useState('slime-mold')

  const active = animations.find(a => a.id === activeId)
  const ActiveComponent = active?.component

  return (
    <div className="app">
      <Sidebar animations={animations} activeId={activeId} onSelect={setActiveId} />
      <main className="main">
        {ActiveComponent && <ActiveComponent key={activeId} />}
      </main>
    </div>
  )
}
