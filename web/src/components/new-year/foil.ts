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
// The relief is generated once from the actual lettering. No remote font,
// static logo replacement or per-frame text filters are involved.
export function paintFoil(canvas: HTMLCanvasElement, text: string) {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context || !text || text.length > 80) return
  const font =
    '700 96px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif'
  context.font = font
  const width = Math.ceil(context.measureText(text).width) + 10
  if (width > 1950) return
  const height = 120
  canvas.width = width
  canvas.height = height
  context.font = font
  context.lineJoin = 'round'
  context.lineWidth = 2
  context.textBaseline = 'middle'
  context.strokeText(text, 5, height / 2)
  context.fillText(text, 5, height / 2)
  const pixels = context.getImageData(0, 0, width, height)
  const rgba = pixels.data

  // A two-pass distance field gives each stroke a rounded cross-section,
  // including the inner edges of letters like D and P.
  const d = new Float32Array(width * height)
  for (let i = width + 1; i < d.length - width - 1; i++) {
    const alpha = rgba[i * 4 + 3] / 255
    if (alpha === 0) continue
    d[i] = Math.min(
      8,
      d[i - 1] + alpha,
      d[i - width] + alpha,
      d[i - width - 1] + 1.414,
      d[i - width + 1] + 1.414
    )
  }
  for (let i = d.length - width - 2; i > width; i--) {
    if (d[i]) {
      d[i] = Math.min(
        d[i],
        d[i + 1] + 1,
        d[i + width] + 1,
        d[i + width + 1] + 1.414,
        d[i + width - 1] + 1.414
      )
    }
  }

  for (let i = width * 2 + 2; i < d.length - width * 2 - 2; i++) {
    if (!d[i]) continue
    const depth = d[i] / 8
    const slope = (1 - depth) * 0.26
    const dx = (d[i - 2] - d[i + 2]) * slope
    const dy = (d[i - width * 2] - d[i + width * 2]) * slope
    const grain = Math.sin(i * 73.85) * Math.sin(i * 0.717) * 0.045
    const light = dy + dx * 0.46 + grain
    const reflection = Math.max(0, 1 - Math.abs(light + 0.55) * 5.4)
    const bounce = Math.max(0, 1 - Math.abs(light - 0.68) * 6.2)
    const gloss = reflection ** 2 * 0.95 + bounce ** 2 * 0.76
    const shade = 0.44 + depth * 0.5 - light * 0.55 + grain
    rgba[i * 4] = 133 + shade * 120 + gloss * 90
    rgba[i * 4 + 1] = 66 + shade * 126 + gloss * 126
    rgba[i * 4 + 2] = 4 + shade * 52 + gloss * 188
  }
  context.putImageData(pixels, 0, 0)
  canvas.dataset.ready = ''
}
