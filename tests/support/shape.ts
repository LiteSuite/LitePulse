import type { Canvas, Rgb } from './canvas.ts'

/**
 * Draws a sign or a digit from the shape that a detector looks for. What the shape leaves open
 * stays as it is, as does everything that has no color here.
 */
export function drawShape(
  canvas: Canvas,
  shape: string[],
  [left, top]: [x: number, y: number],
  colors: { '#'?: Rgb; '.'?: Rgb },
): void {
  for (const [y, line] of shape.entries()) {
    for (const [x, part] of [...line].entries()) {
      const color = part === '#' || part === '.' ? colors[part] : undefined
      if (color) canvas.blend(left + x, top + y, color, 1)
    }
  }
}

/** Something behind the signs that changes all the time, like a game does. */
export function drawScenery(canvas: Canvas, time: number): void {
  for (let i = 0; i < 40; i++) {
    const x = (i * 97 + time * 60) % canvas.width
    const y = (i * 53 + time * 25) % canvas.height
    const shade = 40 + ((i * 37) % 90)
    canvas.fill(Math.floor(x), Math.floor(y), 30 + (i % 5) * 12, 25, [
      shade,
      shade + 10,
      shade - 10,
    ])
  }
}
