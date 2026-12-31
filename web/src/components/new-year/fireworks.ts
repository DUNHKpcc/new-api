/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
// Start time (seconds), position in the viewport, size and shell colour.
// The opening pair gives way to smaller blooms, then a gold willow finale.
const program = [
  [0.58, 0.13, 0.32, 0.94, 'gold'],
  [0.91, 0.85, 0.27, 1.1, 'peony'],
  [1.37, 0.205, 0.23, 0.5, 'peony'],
  [2.12, 0.91, 0.55, 0.76, 'gold'],
  [2.74, 0.08, 0.53, 1.02, 'peony'],
  [3.14, 0.74, 0.24, 0.72, 'gold'],
  [3.88, 0.22, 0.34, 0.74, 'gold'],
  [4.43, 0.91, 0.39, 0.9, 'peony'],
  [4.86, 0.105, 0.26, 1.2, 'willow'],
  [5.08, 0.8, 0.26, 1.13, 'willow'],
  [5.23, 0.51, 0.38, 0.8, 'gold'],
] as const

const palettes = {
  gold: ['#ec8b1c', '#ffb42d', '#fa9a21', '#ffcc55'],
  peony: ['#ed544c', '#ff8661', '#f14a43', '#ffac31'],
  willow: ['#ffbc33', '#ee9618', '#f7a130', '#ffcd53'],
}

function makeShell([time, x, y, size, kind]: (typeof program)[number]) {
  const willow = kind === 'willow'
  const count = Math.round(108 * size)
  const rotation = Math.random() * Math.PI
  const sparks = Array.from({ length: count }, (_, i) => {
    // A bright outer shell with sparks at different depths inside it.
    const angle = rotation + ((i + Math.random() * 0.65) * Math.PI * 2) / count
    const inner = i % 3 === 0
    const speed = inner
      ? 0.28 + Math.random() * 0.44
      : 0.8 + Math.random() * 0.31
    const palette = inner ? palettes.gold : palettes[kind]
    return {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color: palette[i % palette.length],
      life: (willow ? 1.53 : 1.0) + Math.random() * 0.78,
      weight: 0.64 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
      gravity: (willow ? 0.92 : 0.51) + Math.random() * 0.34,
    }
  })
  return { time, x, y, size, willow, sparks }
}

type Context = CanvasRenderingContext2D

function drawRocket(
  ctx: Context,
  age: number,
  x: number,
  y: number,
  height: number,
  direction: number
) {
  const trail = Math.min(height * 0.09, 72) * direction
  for (let i = 0; i < 26; i++) {
    const t = (i * 0.009 - age) / 0.58
    if (t > 1) break
    const px = x + trail * t + Math.sin(i * 5.3) * i * 0.1
    const py = y + (height - y) * t ** 1.6
    ctx.globalAlpha = (1 - i / 26) ** 2 * 0.86
    ctx.fillStyle = i < 5 ? '#eba021' : '#ffc551'
    ctx.beginPath()
    ctx.arc(px, py, i ? 1.45 - i / 32 : 2.5, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawShell(
  ctx: Context,
  shell: ReturnType<typeof makeShell>,
  elapsed: number,
  width: number,
  height: number,
  radius: number
) {
  const age = elapsed - shell.time
  if (age < -0.58 || age > 2.32) return
  const x = width * shell.x
  const y = height * shell.y
  const r = radius * shell.size
  if (age < 0) {
    drawRocket(ctx, age, x, y, height, shell.x < 0.5 ? 1 : -1)
    return
  }

  if (age < 0.48) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r * (0.19 + age))
    glow.addColorStop(0, '#fffbd9')
    glow.addColorStop(0.22, '#ffca68bd')
    glow.addColorStop(1, '#ffa21400')
    ctx.globalAlpha = (1 - age / 0.48) ** 2
    ctx.fillStyle = glow
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }

  // Analytic drag and gravity keep the trails independent of frame rate.
  const spread = 1 - Math.exp(-2.65 * age)
  const drop = r * (age - spread / 2.65) * 0.53
  for (const spark of shell.sparks) {
    const progress = age / spark.life
    if (progress >= 1) continue
    const brightness = Math.min(1, (1 - progress) * 1.55)
    const vx = spark.vx * r
    const vy = spark.vy * r
    const px = x + vx * spread
    const py = y + vy * spread + spark.gravity * drop
    const tail = Math.min(
      age,
      (shell.willow ? 0.69 : 0.36) + spark.phase * 0.029
    )
    ctx.strokeStyle = ctx.fillStyle = spark.color
    ctx.beginPath()
    ctx.moveTo(px, py)
    for (let i = 1; i <= 4; i++) {
      const t = age - (tail * i) / 6
      const distance = 1 - Math.exp(-2.65 * t)
      ctx.lineTo(
        x + vx * distance,
        y + vy * distance + spark.gravity * r * (t - distance / 2.65) * 0.53
      )
    }
    ctx.globalAlpha = brightness * 0.56
    ctx.lineWidth = spark.weight * (1 - progress * 0.6)
    ctx.stroke()

    // Broken gold embers drift down from the older part of the trail.
    for (let i = 0; i < 5; i++) {
      const t = age - tail * (0.65 + i * 0.084 + spark.phase * 0.004)
      const distance = 1 - Math.exp(-2.65 * t)
      const jitter = Math.sin(i * 10 + spark.phase) * 2.5
      ctx.globalAlpha = brightness * (0.62 - i * 0.105)
      ctx.fillRect(
        x + vx * distance + jitter,
        y + vy * distance + spark.gravity * r * (t - distance / 2.65) * 0.53,
        spark.weight,
        spark.weight
      )
    }

    const glint = Math.sin(age * 19 + spark.phase * 9)
    const size = spark.weight * (1.03 + 0.37 * glint)
    ctx.globalAlpha = brightness * 0.17
    ctx.beginPath()
    ctx.arc(px, py, size * 2.7, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = brightness
    ctx.beginPath()
    ctx.arc(px, py, size, 0, Math.PI * 2)
    ctx.fill()
    if (glint > 0.94 && spark.weight > 1.08) {
      ctx.fillRect(px - 0.6, py - size * 3.2, 1.2, size * 6.4)
      ctx.fillRect(px - size * 2.2, py - 0.6, size * 4.4, 1.2)
      ctx.fillStyle = '#fff9c4'
      ctx.fillRect(px - 1, py - 1, 2, 2)
    }
  }
}

export function playFireworks(canvas: HTMLCanvasElement, finish: () => void) {
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    finish()
    return
  }
  const shells = program.map(makeShell)
  let frame = 0
  let width = 0
  let height = 0
  const resize = () => {
    const bounds = canvas.parentElement?.getBoundingClientRect()
    // The viewport canvas spans the full screen. Aim the shells within the
    // exposed area when the sidebar or top bar takes up part of that space.
    const left = Math.max(0, bounds?.left ?? 0)
    const top = Math.max(0, bounds?.top ?? 0)
    width = Math.max(0, canvas.clientWidth - left)
    height = Math.max(0, canvas.clientHeight - top)
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5)
    canvas.width = Math.round(canvas.clientWidth * ratio)
    canvas.height = Math.round(canvas.clientHeight * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, left * ratio, top * ratio)
    ctx.beginPath()
    ctx.rect(0, 0, width, height)
    ctx.clip()
    ctx.lineCap = 'round'
  }
  resize()
  window.addEventListener('resize', resize)
  const start = performance.now()
  const draw = (now: number) => {
    const elapsed = (now - start) / 1000
    ctx.clearRect(0, 0, width, height)
    if (elapsed >= 7.4) {
      finish()
      return
    }
    const radius = Math.min(width * 0.33, height * 0.244, 280)
    if (!radius) {
      finish()
      return
    }
    for (const shell of shells) {
      drawShell(ctx, shell, elapsed, width, height, radius)
    }
    frame = requestAnimationFrame(draw)
  }
  frame = requestAnimationFrame(draw)
  return () => {
    window.removeEventListener('resize', resize)
    cancelAnimationFrame(frame)
    canvas.width = canvas.height = 0
  }
}
