import type { Point, Template } from "@/lib/qr-board"

// Single-pen paths: baseline 12, waist 4. Width is independent of the nib.
const glyphs: Record<string, [number, string]> = {
  A: [9, "M0 12 Q2 5 4 0 Q7 5 9 12 M2 8 L7 7.6"],
  B: [8, "M0 1 Q1 6 .4 12 M0 1 C9 -3 9 4 1 6 C11 4 10 13 .5 12"],
  C: [8, "M8 2 C2 -4 -5 14 8 11"],
  D: [8, "M.3 0 L0 12 M.3 0 C10 0 11 11 .3 12"],
  E: [7, "M7 0 L.7 .5 Q0 6 .3 12 L7 11.6 M.4 6 L5.6 5.6"],
  F: [7, "M.5 12 L0 .5 L7 0 M0 6 L5 5.7"],
  G: [9, "M8 1 C-1 -3 -3 13 5 12 Q9 12 8.5 7 L5 7"],
  H: [8, "M1 0 Q1 6 0 12 M8 0 L8 12 M.7 6.5 L8 6"],
  I: [4, "M0 0 L4 0 M2 0 L1.6 12 M0 12 L4 12"],
  J: [7, "M6 0 C7 14 4 14 0 10"],
  K: [8, "M.5 0 L0 12 M8 0 L.3 7 L8 12"],
  L: [7, "M.5 0 Q0 6 0 12 L7 11.3"],
  M: [11, "M0 12 L.4 0 L5 8 L10 0 Q10 6 11 12"],
  N: [9, "M0 12 L.5 0 L8 12 L9 0"],
  O: [9, "M5 .4 C-1 -1 -2 13 4 12 C10 12 11 0 5 .4"],
  P: [8, "M0 12 L.4 .5 C10 -2 11 7 .4 7"],
  Q: [9, "M4 0 C-2 1 -1 13 4 12 C11 11 10 0 4 0 M5 9 L9 13"],
  R: [9, "M.4 12 L0 .6 C9 -3 10 6 .5 6 Q4 6 9 12"],
  S: [8, "M7 1 C2 -2 -3 3 4 6 C12 9 5 14 0 11"],
  T: [9, "M0 .5 L9 0 M4 0 L4.6 12"],
  U: [9, "M0 0 C-1 16 9 16 9 0"],
  V: [9, "M0 0 L4 12 Q6 5 9 0"],
  W: [12, "M0 0 L2 12 L6 4 L9 12 L12 0"],
  X: [8, "M0 0 L8 12 M8 0 L0 12"],
  Y: [9, "M0 0 Q2 5 5 6 M9 0 Q5 6 4 12"],
  Z: [8, "M0 .4 L8 0 L0 12 L8 11.5"],
  a: [7, "M6 6 C4 1 -2 11 1 12 Q4 13 6 5 L7 12"],
  b: [7, "M1 0 L0 12 C1 2 9 3 7 9 Q5 13 0 12"],
  c: [7, "M6.5 5 C1 1 -4 14 7 11"],
  d: [7, "M6 6 C1 1 -3 14 3 12 Q7 11 7 0 L6 12"],
  e: [7, "M.3 8 C8 9 8 3 4 4 C-2 5 -1 14 7 11"],
  f: [6, "M6 1 Q1 -3 1.5 12 M0 6 L5 5"],
  g: [7, "M6 5 C1 1 -2 12 2 11 Q6 10 7 4 C7 15 5 19 0 15"],
  h: [7, "M.2 0 L0 12 C0 3 7 1 7 12"],
  i: [2, "M1.5 5 L.3 12 M1.7 1.5 L1.6 1.7"],
  j: [4, "M4 5 Q4 18 0 16 M4 1 L4 1.2"],
  k: [7, "M.5 0 L0 12 M6 4 Q3 8 .3 8 L7 12"],
  l: [2, "M1 0 Q0 9 1 12"],
  m: [11, "M0 5 L.3 12 C1 2 5 2 5 11 C6 1 10 2 11 12"],
  n: [7, "M0 5 L.2 12 C2 3 7 1 7 12"],
  o: [8, "M4.5 4 C0 4 -2 13 4 12 C10 12 8 4 4.5 4"],
  p: [7, "M.4 4 L0 16 M.3 8 C6 -2 12 12 .4 11"],
  q: [7, "M6 5 C1 2 -2 13 2 12 Q5 12 7 5 L6 16"],
  r: [6, "M0 5 L.4 12 Q1 4 6 4"],
  s: [6, "M6 5 C2 2 -2 7 3 8 C9 10 4 13 0 11.5"],
  t: [6, "M3 1 Q2 13 5 12 M0 5 L6 4.7"],
  u: [7, "M1 4 C-3 16 6 13 7 4 L6.6 12"],
  v: [7, "M0 4 L2.7 12 L7 4"],
  w: [10, "M0 4 L1.5 12 L5 6 L7 12 L10 4"],
  x: [7, "M0 4 L7 12 M7 4 L0 12"],
  y: [7, "M0 4 Q1 11 5 11 M7 4 Q5 12 1 16"],
  z: [7, "M0 5 L7 4 L0 12 L7 11.5"],
  "0": [7, "M4 0 C-1 0 -2 12 3 12 C8 12 9 0 4 0"],
  "1": [4, "M0 3 L4 0 L3 12"],
  "2": [7, "M0 3 C3 -3 12 0 0 12 L7 11.6"],
  "3": [7, "M0 1 C7 -2 9 4 3 6 C10 6 7 14 0 11"],
  "4": [8, "M4 0 L0 8 L8 8 M6 3 L6 12"],
  "5": [7, "M7 0 L1 0 L0 6 C9 2 10 14 0 12"],
  "6": [7, "M6 0 C-1 2 -2 13 4 12 C10 11 7 3 0 7"],
  "7": [7, "M0 1 L7 0 L2 12"],
  "8": [7, "M4 6 C-5 1 6 -3 7 2 C8 6 -2 7 0 11 C3 15 12 10 4 6"],
  "9": [7, "M6 2 C1 -3 -3 7 3 7 Q6 7 7 1 L5 12"],
  "!": [3, "M3 0 L1 8 M0 11.7 L0 12"],
  "?": [7, "M0 2 C4 -3 11 2 4 6 L3 8 M3 12 L3 11.8"],
  ".": [1, "M0 12 L.2 11.7"],
  ",": [2, "M2 11 L0 14"],
  ":": [1, "M0 5 L0 5.2 M0 11 L0 11.2"],
  "'": [2, "M1 0 L0 3"],
  "-": [5, "M0 7 L5 6.7"],
  "/": [6, "M6 0 L0 12"],
  "&": [10, "M9 12 Q-2 3 3 1 C8 -2 7 4 2 6 C-4 10 5 17 9 6"],
  "@": [
    13,
    "M8 5 C5 2 2 10 6 9 Q8 8 8 4 C6 12 13 10 13 6 C13 -3 0 -2 0 7 Q1 14 10 12",
  ],
  "#": [10, "M4 0 L1 12 M9 0 L6 12 M0 5 L10 4 M0 9 L10 8"],
  "+": [8, "M0 7 L8 7 M4 3 L4 11"],
  "(": [4, "M4 0 Q-3 6 4 14"],
  ")": [4, "M0 0 Q7 6 0 14"],
  "’": [2, "M2 0 L0 3"],
  " ": [4, ""],
}

export const sketchSample = { upper: glyphs.A[1], lower: glyphs.a[1] }
export function sketchMetrics(text: string) {
  let width = 0
  for (const ch of text) {
    const glyph = glyphs[ch]
    if (!glyph) return null
    width += glyph[0] + 3.8
  }
  const top = /[A-Z0-9!?bdfhijklt'’#@&()]/u.test(text) ? -2 : 2
  const bottom = /[gjpqy,]/u.test(text) ? 18 : 14
  return {
    actualBoundingBoxLeft: 16,
    actualBoundingBoxRight: (width - 2.5) * 8,
    actualBoundingBoxAscent: -8 * top,
    actualBoundingBoxDescent: 8 * bottom,
  }
}

// Keep pen lifts separate when deforming a glyph. Sample each original
// segment only once, before line scaling and per-letter rotation.
const samples = new Map<string, Point[][]>()
function sampleGlyph(path: string) {
  const cached = samples.get(path)
  if (cached) return cached
  const curve = document.createElementNS("http://www.w3.org/2000/svg", "path")
  const paths = path.split(/(?=M)/).map((part) => {
    curve.setAttribute("d", part)
    const length = curve.getTotalLength()
    const steps = Math.max(1, Math.ceil(length * 4))
    return Array.from({ length: steps + 1 }, (_, i) => {
      const { x, y } = curve.getPointAtLength((length * i) / steps)
      return { x, y }
    })
  })
  samples.set(path, paths)
  return paths
}

// Jitter is tied to the writing position, never the animation frame.
export function writeSketch(
  ctx: CanvasRenderingContext2D,
  text: string,
  line: number,
  pen: Path2D,
  paths: Point[][],
  board?: Template
) {
  ctx.scale(8, 8)
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  let i = 0
  for (const ch of text) {
    const [width, path] = glyphs[ch]
    const seed = ch.charCodeAt(0) * 13 + i * 71 + line * 29
    ctx.save()
    ctx.translate(width / 2, 7 + 0.7 * Math.sin(seed))
    ctx.rotate(0.105 * Math.sin(seed * 0.47))
    ctx.transform(
      1,
      0,
      -0.055 + 0.075 * Math.cos(seed),
      1 + 0.09 * Math.sin(seed * 0.32),
      0,
      0
    )
    ctx.translate(-width / 2, -7)
    // Transform only the centerline. Stroking under the glyph's transform
    // would stretch the nib along with the letter.
    const matrix = ctx.getTransform()
    ctx.resetTransform()
    const stroke = new Path2D()
    stroke.addPath(new Path2D(path), matrix)
    let ox = 0,
      oy = 0
    if (board && path) {
      // Nudge whole letters before adjusting their outlines. Counter hits
      // are expensive: correcting one later could break a thin pen stroke.
      const { cell, modules, locked } = board
      const center = matrix.transformPoint({ x: width / 2, y: 6 })
      const rx = (width / 2 + 3) * Math.abs(matrix.a) + 10 * Math.abs(matrix.c)
      const ry = 12 * Math.abs(matrix.d) + width * Math.abs(matrix.b)
      let best = Infinity
      const stepX = Math.min(cell * 0.09, Math.abs(matrix.a) * 0.48)
      const stepY = Math.min(cell * 0.14, Math.abs(matrix.d) * 0.8)
      for (let u = -1; u <= 1; u++) {
        for (let v = -2; v <= 2; v++) {
          let score = 0.12 * (u * u + v * v)
          for (
            let r = Math.max(0, Math.floor((center.y - ry) / cell));
            r < modules.size && r * cell < center.y + ry;
            r++
          ) {
            for (
              let c = Math.max(0, Math.floor((center.x - rx) / cell));
              c < modules.size && c * cell < center.x + rx;
              c++
            ) {
              const x = (c + 0.5) * cell - u * stepX,
                y = (r + 0.5) * cell - v * stepY
              if (!ctx.isPointInStroke(stroke, x, y)) continue
              score += locked[r * modules.size + c]
                ? 20
                : modules.get(r, c)
                  ? -1
                  : 4
            }
          }
          if (score < best) {
            best = score
            ox = u * stepX
            oy = v * stepY
          }
        }
      }
    }
    if (board && path) {
      for (const points of sampleGlyph(path)) {
        paths.push(
          points.map(({ x, y }) => ({
            x: matrix.a * x + matrix.c * y + matrix.e + ox,
            y: matrix.b * x + matrix.d * y + matrix.f + oy,
          }))
        )
      }
    } else pen.addPath(stroke)
    ctx.restore()
    ctx.translate(width + 3.8, 0)
    i++
  }
}
