import { useEffect, useRef } from 'react'
import p5 from 'p5'

export default function MoldSimulation() {
  const containerRef = useRef(null)

  useEffect(() => {
    const container = containerRef.current

    const sketch = (p) => {
      let molds = []
      const num = 4000
      let d

      class Mold {
        constructor() {
          this.x = p.random(p.width / 2 - 20, p.width / 2 + 20)
          this.y = p.random(p.height / 2 - 20, p.height / 2 + 20)
          this.r = 0.5

          this.heading = p.random(360)
          this.vx = p.cos(this.heading)
          this.vy = p.sin(this.heading)
          this.rotAngle = 45

          this.rSensorPos = p.createVector(0, 0)
          this.lSensorPos = p.createVector(0, 0)
          this.fSensorPos = p.createVector(0, 0)
          this.sensorAngle = 45
          this.sensorDist = 10
        }

        update() {
          this.vx = p.cos(this.heading)
          this.vy = p.sin(this.heading)

          this.x = (this.x + this.vx + p.width) % p.width
          this.y = (this.y + this.vy + p.height) % p.height

          this.getSensorPos(this.rSensorPos, this.heading + this.sensorAngle)
          this.getSensorPos(this.lSensorPos, this.heading - this.sensorAngle)
          this.getSensorPos(this.fSensorPos, this.heading)

          let index, l, r, f
          index = 4 * (d * Math.floor(this.rSensorPos.y)) * (d * p.width) + 4 * (d * Math.floor(this.rSensorPos.x))
          r = p.pixels[index]

          index = 4 * (d * Math.floor(this.lSensorPos.y)) * (d * p.width) + 4 * (d * Math.floor(this.lSensorPos.x))
          l = p.pixels[index]

          index = 4 * (d * Math.floor(this.fSensorPos.y)) * (d * p.width) + 4 * (d * Math.floor(this.fSensorPos.x))
          f = p.pixels[index]

          if (f > l && f > r) {
            // keep heading
          } else if (f < l && f < r) {
            this.heading += p.random(1) < 0.5 ? this.rotAngle : -this.rotAngle
          } else if (l > r) {
            this.heading -= this.rotAngle
          } else if (r > l) {
            this.heading += this.rotAngle
          }
        }

        display() {
          p.noStroke()
          p.fill(255)
          p.ellipse(this.x, this.y, this.r * 2, this.r * 2)
        }

        getSensorPos(sensor, angle) {
          sensor.x = (this.x + this.sensorDist * p.cos(angle) + p.width) % p.width
          sensor.y = (this.y + this.sensorDist * p.sin(angle) + p.height) % p.height
        }
      }

      p.setup = () => {
        p.createCanvas(container.offsetWidth, container.offsetHeight)
        p.angleMode(p.DEGREES)
        d = p.pixelDensity()
        for (let i = 0; i < num; i++) molds[i] = new Mold()
      }

      p.draw = () => {
        p.background(0, 5)
        p.loadPixels()
        for (let i = 0; i < num; i++) {
          molds[i].update()
          molds[i].display()
        }
      }

      p.windowResized = () => {
        p.resizeCanvas(container.offsetWidth, container.offsetHeight)
        d = p.pixelDensity()
        molds = []
        for (let i = 0; i < num; i++) molds[i] = new Mold()
      }
    }

    const instance = new p5(sketch, container)
    return () => instance.remove()
  }, [])

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
}
