import { useEffect, useRef } from 'react'
import p5 from 'p5'

// Visible spectrum: color + refractive index for crown glass
const SPECTRUM = [
  { r: 255, g: 40,  b: 40,  n: 1.514 }, // red
  { r: 255, g: 140, b: 0,   n: 1.517 }, // orange
  { r: 255, g: 230, b: 0,   n: 1.519 }, // yellow
  { r: 80,  g: 220, b: 80,  n: 1.522 }, // green
  { r: 60,  g: 100, b: 255, n: 1.528 }, // blue
  { r: 160, g: 0,   b: 255, n: 1.535 }, // violet
]

export default function LightRefractor() {
  const containerRef = useRef(null)

  useEffect(() => {
    const container = containerRef.current

    const sketch = (p) => {
      let prism = {
        x: 0, y: 0, size: 160, angle: 0,
        mode: null,          // 'moving' | 'rotating'
        dragDx: 0, dragDy: 0,
        rotateStartAngle: 0,
        rotateStartMouseAngle: 0,
      }
      const HANDLE_R = 10  // rotation handle radius

      p.setup = () => {
        p.createCanvas(container.offsetWidth, container.offsetHeight)
        prism.x = p.width * 0.52
        prism.y = p.height * 0.5
      }

      // ── Geometry helpers ────────────────────────────────────────────────

      function getVerts() {
        const h = prism.size * Math.sqrt(3) / 2
        const raw = [
          { x: 0,              y: -h * 2 / 3 }, // top
          { x: -prism.size / 2, y:  h / 3 },    // bottom-left
          { x:  prism.size / 2, y:  h / 3 },    // bottom-right
        ]
        const cos = Math.cos(prism.angle), sin = Math.sin(prism.angle)
        return raw.map(v => ({
          x: prism.x + v.x * cos - v.y * sin,
          y: prism.y + v.x * sin + v.y * cos,
        }))
      }

      function dot2(a, b) { return a.x * b.x + a.y * b.y }
      function normalize(v) {
        const l = Math.sqrt(v.x * v.x + v.y * v.y)
        return l < 1e-10 ? { x: 0, y: 0 } : { x: v.x / l, y: v.y / l }
      }

      // Outward normal for edge a→b (away from triangle centroid cx,cy)
      function outwardNormal(a, b, cx, cy) {
        const edX = b.x - a.x, edY = b.y - a.y
        const l = Math.sqrt(edX * edX + edY * edY)
        let nx = edY / l, ny = -edX / l
        if (nx * (cx - a.x) + ny * (cy - a.y) > 0) { nx = -nx; ny = -ny }
        return { x: nx, y: ny }
      }

      // Ray–segment intersection: returns {t, x, y} or null
      function raySegHit(ox, oy, dx, dy, ax, ay, bx, by) {
        const edX = bx - ax, edY = by - ay
        const denom = dx * edY - dy * edX
        if (Math.abs(denom) < 1e-10) return null
        const t = ((ax - ox) * edY - (ay - oy) * edX) / denom
        const s = ((ax - ox) * dy   - (ay - oy) * dx)  / denom
        if (t > 1e-4 && s > -1e-4 && s < 1 + 1e-4)
          return { t, x: ox + t * dx, y: oy + t * dy }
        return null
      }

      // ── Snell's law (vector form) ────────────────────────────────────────
      // iDir: unit incident direction (into surface)
      // n:    unit normal pointing toward incident medium
      // n1, n2: refractive indices
      function refract(iDir, n, n1, n2) {
        const ratio = n1 / n2
        const cosI = -dot2(iDir, n)
        if (cosI < 0) return null // ray on wrong side
        const sin2T = ratio * ratio * (1 - cosI * cosI)
        if (sin2T > 1) return null // total internal reflection
        const cosT = Math.sqrt(1 - sin2T)
        return normalize({
          x: ratio * iDir.x + (ratio * cosI - cosT) * n.x,
          y: ratio * iDir.y + (ratio * cosI - cosT) * n.y,
        })
      }

      // Trace a single wavelength through the prism
      function traceRay(ox, oy, dx, dy, nGlass) {
        const verts = getVerts()
        const cx = (verts[0].x + verts[1].x + verts[2].x) / 3
        const cy = (verts[0].y + verts[1].y + verts[2].y) / 3
        const EDGES = [[0,1],[1,2],[2,0]]

        // 1. Entry intersection
        let entry = null, entryIdx = -1
        for (let i = 0; i < 3; i++) {
          const [a, b] = EDGES[i]
          const hit = raySegHit(ox, oy, dx, dy,
            verts[a].x, verts[a].y, verts[b].x, verts[b].y)
          if (hit && (entry === null || hit.t < entry.t)) { entry = hit; entryIdx = i }
        }
        if (!entry) return null

        const [eA, eB] = EDGES[entryIdx]
        const eNorm = outwardNormal(verts[eA], verts[eB], cx, cy)
        const insideDir = refract({ x: dx, y: dy }, eNorm, 1.0, nGlass)
        if (!insideDir) return null

        // 2. Exit intersection
        let exitHit = null, exitIdx = -1
        for (let i = 0; i < 3; i++) {
          if (i === entryIdx) continue
          const [a, b] = EDGES[i]
          const hit = raySegHit(entry.x, entry.y, insideDir.x, insideDir.y,
            verts[a].x, verts[a].y, verts[b].x, verts[b].y)
          if (hit && (exitHit === null || hit.t < exitHit.t)) { exitHit = hit; exitIdx = i }
        }
        if (!exitHit) return null

        const [xA, xB] = EDGES[exitIdx]
        const xNorm = outwardNormal(verts[xA], verts[xB], cx, cy)
        // Flip norm so it faces the inside (toward incident glass medium)
        const exitDir = refract(insideDir, { x: -xNorm.x, y: -xNorm.y }, nGlass, 1.0)
        if (!exitDir) return null

        return { entry, exitHit, insideDir, exitDir }
      }

      // ── Drawing helpers ─────────────────────────────────────────────────

      function glowLine(x1, y1, x2, y2, r, g, b, w) {
        p.stroke(r, g, b, 18); p.strokeWeight(w * 8); p.line(x1, y1, x2, y2)
        p.stroke(r, g, b, 45); p.strokeWeight(w * 4); p.line(x1, y1, x2, y2)
        p.stroke(r, g, b, 190); p.strokeWeight(w);   p.line(x1, y1, x2, y2)
      }

      function rayToEdge(x, y, dx, dy, r, g, b) {
        const ts = []
        if (Math.abs(dx) > 1e-10) { ts.push((0 - x) / dx); ts.push((p.width - x) / dx) }
        if (Math.abs(dy) > 1e-10) { ts.push((0 - y) / dy); ts.push((p.height - y) / dy) }
        const t = Math.min(...ts.filter(v => v > 0.1))
        if (!isFinite(t)) return
        glowLine(x, y, x + t * dx, y + t * dy, r, g, b, 1.5)
      }

      function inTriangle(px, py, verts) {
        function cross(ax, ay, bx, by, cx, cy) {
          return (ax - cx) * (by - cy) - (bx - cx) * (ay - cy)
        }
        const d1 = cross(px, py, verts[0].x, verts[0].y, verts[1].x, verts[1].y)
        const d2 = cross(px, py, verts[1].x, verts[1].y, verts[2].x, verts[2].y)
        const d3 = cross(px, py, verts[2].x, verts[2].y, verts[0].x, verts[0].y)
        return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))
      }

      // ── Draw ─────────────────────────────────────────────────────────────

      p.draw = () => {
        p.background(8, 8, 18)

        const laserY = p.height / 2
        const laserX = 30

        // Find where white laser first hits the prism
        const verts = getVerts()
        let firstHit = null
        for (let i = 0; i < 3; i++) {
          const [a, b] = [[0,1],[1,2],[2,0]][i]
          const hit = raySegHit(laserX, laserY, 1, 0,
            verts[a].x, verts[a].y, verts[b].x, verts[b].y)
          if (hit && (firstHit === null || hit.t < firstHit.t)) firstHit = hit
        }

        // Laser emitter indicator
        p.noStroke()
        p.fill(40, 40, 60)
        p.rect(6, laserY - 9, 14, 18, 3)
        p.fill(200, 200, 255, 180)
        p.ellipse(20, laserY, 5, 5)

        // White laser beam
        const beamEndX = firstHit ? firstHit.x : p.width
        glowLine(laserX, laserY, beamEndX, laserY, 255, 255, 255, 2)

        if (firstHit) {
          // Spectral rays
          for (const { r, g, b, n } of SPECTRUM) {
            const res = traceRay(laserX, laserY, 1, 0, n)
            if (!res) continue
            // Path inside the prism (faint white)
            p.stroke(255, 255, 255, 35)
            p.strokeWeight(1)
            p.line(res.entry.x, res.entry.y, res.exitHit.x, res.exitHit.y)
            // Exiting spectral ray
            rayToEdge(res.exitHit.x, res.exitHit.y, res.exitDir.x, res.exitDir.y, r, g, b)
          }
        }

        // Prism — glass look
        p.push()
        p.fill(160, 210, 255, 18)
        p.stroke(190, 225, 255, 170)
        p.strokeWeight(1.5)
        p.beginShape()
        for (const v of getVerts()) p.vertex(v.x, v.y)
        p.endShape(p.CLOSE)
        // Inner highlight along top edge
        const v = getVerts()
        p.stroke(255, 255, 255, 60)
        p.strokeWeight(1)
        p.line(v[0].x, v[0].y, v[1].x, v[1].y)
        p.pop()

        // Rotation handle at top vertex
        const handle = getVerts()[0]
        const overHandle = p.dist(p.mouseX, p.mouseY, handle.x, handle.y) < HANDLE_R + 4
        p.push()
        // glow ring
        p.noFill()
        p.stroke(100, 180, 255, overHandle || prism.mode === 'rotating' ? 180 : 70)
        p.strokeWeight(1)
        p.ellipse(handle.x, handle.y, HANDLE_R * 2 + 6, HANDLE_R * 2 + 6)
        // filled dot
        p.fill(overHandle || prism.mode === 'rotating' ? p.color(130, 200, 255) : p.color(80, 130, 200))
        p.noStroke()
        p.ellipse(handle.x, handle.y, HANDLE_R * 2, HANDLE_R * 2)
        // rotation arrow arc hint when hovered
        if (overHandle || prism.mode === 'rotating') {
          p.noFill()
          p.stroke(180, 220, 255, 160)
          p.strokeWeight(1.5)
          p.arc(handle.x, handle.y, HANDLE_R * 2 + 16, HANDLE_R * 2 + 16,
            prism.angle - 0.9, prism.angle + 0.9)
        }
        p.pop()

        // Cursor
        if (prism.mode === 'rotating' || overHandle) {
          p.cursor('crosshair')
        } else if (prism.mode === 'moving' || inTriangle(p.mouseX, p.mouseY, getVerts())) {
          p.cursor(prism.mode === 'moving' ? 'grabbing' : 'grab')
        } else {
          p.cursor(p.ARROW)
        }

        // UI hint
        p.noStroke()
        p.fill(70, 70, 95)
        p.textSize(12)
        p.textAlign(p.LEFT)
        p.text('drag body to move  ·  drag top handle to rotate', 16, p.height - 14)
      }

      // ── Interaction ───────────────────────────────────────────────────────

      p.mousePressed = () => {
        const handle = getVerts()[0]
        if (p.dist(p.mouseX, p.mouseY, handle.x, handle.y) < HANDLE_R + 4) {
          // Grab the rotation handle
          prism.mode = 'rotating'
          prism.rotateStartAngle = prism.angle
          prism.rotateStartMouseAngle = Math.atan2(p.mouseY - prism.y, p.mouseX - prism.x)
        } else if (inTriangle(p.mouseX, p.mouseY, getVerts())) {
          prism.mode = 'moving'
          prism.dragDx = p.mouseX - prism.x
          prism.dragDy = p.mouseY - prism.y
        }
      }

      p.mouseDragged = () => {
        if (prism.mode === 'rotating') {
          const mouseAngle = Math.atan2(p.mouseY - prism.y, p.mouseX - prism.x)
          prism.angle = prism.rotateStartAngle + (mouseAngle - prism.rotateStartMouseAngle)
        } else if (prism.mode === 'moving') {
          prism.x = p.mouseX - prism.dragDx
          prism.y = p.mouseY - prism.dragDy
        }
      }

      p.mouseReleased = () => { prism.mode = null }

      // Scroll still works as alternative
      p.mouseWheel = (event) => {
        prism.angle += event.delta * 0.004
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
