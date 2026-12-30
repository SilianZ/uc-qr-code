import type { Point, Template } from "@/lib/qr-board"
import { character } from "@/lib/doodle-characters"

// Trace the glyph silhouette once. Each directed edge keeps ink on the right,
// so inner counters (e.g. the hole of an O) wind opposite to the outer edge.
export function letterContours(ink: CanvasRenderingContext2D, board: Template) {
  const { side } = board
  const pixels = ink.getImageData(0, 0, side, side).data
  const edges = new Map<number, number>()
  const forks = new Map<number, number>()
  function edge(from: number, to: number) {
    if (edges.has(from)) forks.set(from, to)
    else edges.set(from, to)
  }
  const stride = side + 1
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4 + 3
      if (pixels[i] < 128) continue
      const p = y * stride + x
      if (!y || pixels[i - side * 4] < 128) edge(p, p + 1)
      if (x === side - 1 || pixels[i + 4] < 128) edge(p + 1, p + stride + 1)
      if (y === side - 1 || pixels[i + side * 4] < 128)
        edge(p + stride + 1, p + stride)
      if (!x || pixels[i - 4] < 128) edge(p + stride, p)
    }
  }
  const contours: number[][] = []
  for (const start of edges.keys()) {
    const points: number[] = []
    let p: number | undefined = start
    while (p !== undefined && edges.has(p)) {
      points.push(p)
      const next: number | undefined = edges.get(p)
      const other = forks.get(p)
      edges.delete(p)
      if (other !== undefined) {
        edges.set(p, other)
        forks.delete(p)
      }
      p = next
      if (p === start) break
    }
    if (p === start && points.length > 5) contours.push(points)
  }
  return contours
}

// Both sides of a letter move together. Search outwards for a small disk
// of the right shade, then smoothly carry that disk over the QR sample.
// Empty paper beyond the reach of a stroke is reserved for illustrations.
export function fitLettering(
  ctx: CanvasRenderingContext2D,
  board: Template,
  contours: number[][],
  paths: Point[][],
  radius: number
) {
  const { side, cell, targets } = board
  const stride = side + 1
  const loops = contours.map((contour) =>
    contour.map((p, i) => {
      const a = contour[(i + contour.length - 1) % contour.length],
        b = contour[(i + 1) % contour.length]
      return {
        x: ((a % stride) + (p % stride) + (b % stride)) / 3,
        y:
          (Math.floor(a / stride) +
            Math.floor(p / stride) +
            Math.floor(b / stride)) /
          3,
      }
    })
  )
  const strokes = paths.map((path) => path.map((p) => ({ ...p })))
  const all = [...loops, ...strokes]
  const reach = Math.floor(cell * 0.47)
  const offsets = []
  for (let y = -reach; y <= reach; y++)
    for (let x = -reach; x <= reach; x++) {
      const r2 = x * x + y * y
      if (r2 <= reach * reach) offsets.push({ x, y, r2 })
    }
  offsets.sort((a, b) => a.r2 - b.r2)
  const d = Math.max(1, Math.round(radius * 0.72))
  const diagonal = Math.round(d * 0.7)
  const disk = [
    0,
    d,
    -d,
    d * side,
    -d * side,
    diagonal * (side - 1),
    -diagonal * (side - 1),
    diagonal * (side + 1),
    -diagonal * (side + 1),
  ]
  let outline: Path2D, pen: Path2D | null
  for (let pass = 0; ; pass++) {
    outline = new Path2D()
    pen = strokes.length ? new Path2D() : null
    for (const [i, points] of all.entries()) {
      const closed = i < loops.length
      const path = closed ? outline : pen!
      const first = points[0],
        last = points[points.length - 1]
      if (closed) path.moveTo((first.x + last.x) / 2, (first.y + last.y) / 2)
      else path.moveTo(first.x, first.y)
      for (let j = 0; j < points.length - 1; j++) {
        const a = points[j],
          b = points[j + 1]
        path.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2)
      }
      if (closed) {
        path.quadraticCurveTo(
          last.x,
          last.y,
          (first.x + last.x) / 2,
          (first.y + last.y) / 2
        )
        path.closePath()
      } else path.lineTo(last.x, last.y)
    }
    ctx.clearRect(0, 0, side, side)
    ctx.fill(outline)
    if (pen) {
      ctx.lineWidth = 2 * radius
      ctx.lineCap = "round"
      ctx.lineJoin = "round"
      ctx.stroke(pen)
    }
    if (pass === 3) break
    const pixels = ctx.getImageData(0, 0, side, side).data
    const field = new Map<number, Point>()
    for (const { x, y, dark } of targets) {
      const i = y * side + x
      for (const offset of offsets) {
        if (dark && offset.r2 > (cell * 0.455) ** 2) break
        if (
          x + offset.x < d ||
          y + offset.y < d ||
          x + offset.x >= side - d ||
          y + offset.y >= side - d
        )
          continue
        const k = i + offset.y * side + offset.x
        if (!disk.every((delta) => pixels[(k + delta) * 4 + 3] > 127 === dark))
          continue
        if (offset.r2) field.set(i, offset)
        break
      }
    }
    if (!field.size) break
    for (const points of all) {
      for (const p of points) {
        // Blend neighboring offsets across module boundaries, so a long
        // stem doesn't kink where it crosses into the next cell.
        const cx = (Math.floor(p.x / cell) + 0.5) * cell
        const cy = (Math.floor(p.y / cell) + 0.5) * cell
        let dx = 0,
          dy = 0,
          total = 0
        for (let y = cy - cell; y <= cy + cell; y += cell) {
          for (let x = cx - cell; x <= cx + cell; x += cell) {
            if (x < 0 || x >= side || y < 0 || y >= side) continue
            const move = field.get(y * side + x)
            if (!move) continue
            const distance = Math.hypot(
              p.x - x - move.x * 0.65,
              p.y - y - move.y * 0.65
            )
            const t = Math.max(
              0,
              Math.min(1, (cell * 0.95 - distance) / (cell * 0.8))
            )
            const weight = t * t * (3 - 2 * t)
            dx += move.x * weight
            dy += move.y * weight
            total += weight
          }
        }
        p.x -= dx / Math.max(1, total)
        p.y -= dy / Math.max(1, total)
      }
    }
  }
  return { outline, pen }
}

export type Illustration = {
  accents: Path2D
  clutter: number
  loose: Map<number, Path2D>
  spans: Map<number, { step: number; count: number }>
}

// Only decorate open paper. Never join a missed sample to the nearest
// glyph or punch through a stroke; those operations leave spurs and holes.
export function illustrate(
  ctx: CanvasRenderingContext2D,
  board: Template,
  radius: number,
  seed: number
): Illustration {
  const {
    cell,
    side,
    modules: { size: n },
    targets,
  } = board
  const pixels = ctx.getImageData(0, 0, side, side).data
  const accents = new Path2D()
  // Vary the flourishes even when the lettering leaves no room for faces.
  const direction = seed & 1 ? 1 : -1
  const free = new Uint8Array(n * n)
  const index = (x: number, y: number) => (y * side + x) * 4 + 3
  const reach = Math.ceil(cell * 0.33)
  for (const { x, y, dark } of targets) {
    if (!dark || pixels[index(x, y)] >= 128) continue
    let clear = true
    for (let v = -reach; v <= reach && clear; v++) {
      const span = Math.floor(Math.sqrt(reach * reach - v * v))
      for (let u = -span; u <= span; u++) {
        if (pixels[index(x + u, y + v)] >= 128) {
          clear = false
          break
        }
      }
    }
    if (clear) free[Math.floor(y / cell) * n + Math.floor(x / cell)] = 1
  }

  // A clear strip beneath a word can carry several dark samples in one
  // underline. Bow past light centers instead of cutting the line there.
  let previousUnderline = -3
  for (let row = 1; row < n; row++) {
    const y = (row + 0.5) * cell
    let start = -1,
      last = -1,
      hits = 0
    for (let col = 0; col <= n; col++) {
      const id = row * n + col
      let clear = col < n && !board.locked[id]
      const x = (col + 0.5) * cell
      if (clear) {
        for (let dx = -3; dx <= 3 && clear; dx++) {
          for (let dy = -2; dy <= 2; dy++) {
            if (
              pixels[
                index(
                  Math.round(x + (dx * cell) / 8),
                  Math.round(y + (dy * cell) / 5)
                )
              ] > 100
            ) {
              clear = false
              break
            }
          }
        }
      }
      if (clear && free[id]) {
        if (start < 0) start = col
        last = col
        hits++
      }
      if (clear && col - last < 3) continue
      if (row - previousUnderline >= 3 && hits >= 4 && last - start >= 6) {
        previousUnderline = row
        accents.moveTo((start + 0.5) * cell, y)
        for (let j = start; j <= last; j++) {
          const k = row * n + j
          const offset = free[k]
            ? 0
            : -Math.min(0.43, (2 * radius) / cell + 0.08)
          if (j > start) {
            const prev = free[k - 1]
              ? 0
              : -Math.min(0.43, (2 * radius) / cell + 0.08)
            const wiggle =
              offset || prev ? 0 : direction * (j % 2 ? 0.12 : -0.12)
            accents.bezierCurveTo(
              (j - 0.18) * cell,
              y + (prev + wiggle) * cell,
              (j + 0.18) * cell,
              y + (offset + wiggle) * cell,
              (j + 0.5) * cell,
              y + offset * cell
            )
          }
        }
        free.fill(0, row * n + start, row * n + last + 1)
      }
      start = last = -1
      hits = 0
    }
  }

  // Fit a few faces into blank pockets. The eyes carry two dark modules;
  // the outline runs between sample rows, never through a light center.
  const limit = 3
  let faceCount = 0
  const occupied = new Uint8Array(free.length)
  for (let row = 1; row < n - 1 && faceCount < limit; row++) {
    for (let col = 1; col < n - 2 && faceCount < limit; col++) {
      const id = row * n + col
      if (!free[id] || !free[id + 1]) continue
      const block = Boolean(free[id + n] && free[id + n + 1])
      if (
        occupied[id] ||
        occupied[id + 1] ||
        (!block &&
          (free[id + n] ||
            free[id + n + 1] ||
            free[id - n] ||
            free[id - n + 1]))
      )
        continue
      const x = (col + 0.5) * cell,
        y = (row + 0.5) * cell
      let clear = true
      const pad = Math.ceil(cell * (block ? 0.44 : 0.78))
      for (let v = -pad; clear && v <= (block ? cell : 0) + pad; v += 2) {
        for (let u = -pad; u <= cell + pad; u += 2) {
          if (
            pixels[index(x + u, y + v)] > 100 ||
            board.locked[
              Math.floor((y + v) / cell) * n + Math.floor((x + u) / cell)
            ]
          ) {
            clear = false
            break
          }
        }
      }
      if (!clear) continue
      accents.addPath(
        character(block, seed, faceCount),
        new DOMMatrix().translate(x, y).scale(cell / 10)
      )
      faceCount++
      if (block) free[id + n] = free[id + n + 1] = 0
      free[id] = free[id + 1] = 0
      for (let v = -1; v <= (block ? 2 : 1); v++)
        occupied.fill(1, id + v * n - 1, id + v * n + 3)
    }
  }

  // Join nearby samples along one flowing direction, not a collection
  // of unrelated icons. Reject any span that crosses lettering or a finder.
  const spans = []
  for (let id = 0; id < free.length; id++) {
    if (!free[id]) continue
    const row = Math.floor(id / n),
      col = id % n
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [-1, 1],
    ]) {
      let length = 1
      while (
        col + length * dx >= 0 &&
        col + length * dx < n &&
        free[id + length * (dy * n + dx)]
      ) {
        if (dx && dy) {
          const k = id + length * (dy * n + dx)
          if (
            board.locked[k - dx] ||
            board.locked[k - n] ||
            free[k - dx] ||
            free[k - n]
          )
            break
        }
        const x = Math.round((col + 0.5 + (length - 0.5) * dx) * cell)
        const y = Math.round((row + 0.5 + (length - 0.5) * dy) * cell)
        const pad = Math.ceil(radius * 1.5)
        if (
          pixels[index(x, y)] ||
          pixels[index(x + pad, y)] ||
          pixels[index(x - pad, y)] ||
          pixels[index(x, y + pad)] ||
          pixels[index(x, y - pad)]
        )
          break
        length++
      }
      if (length > 1) spans.push({ id, row, col, dx, dy, length })
    }
  }
  spans.sort((a, b) => b.length - a.length)
  const loose = new Map<number, Path2D>()
  const removableSpans = new Map<number, { step: number; count: number }>()
  let clutter = 0
  for (const { id, row, col, dx, dy, length } of spans) {
    const step = dy * n + dx
    if (!free[id]) continue
    let count = 1
    while (count < length && free[id + count * step]) count++
    if (count < 2) continue
    const x = (col + 0.5) * cell,
      y = (row + 0.5) * cell
    const line = new Path2D()
    clutter += dy ? 1.5 : 1
    line.moveTo(0, 0)
    for (let j = 1; j < count; j++) {
      const bend = direction * (count === 2 ? -0.32 : j % 2 ? -0.17 : 0.17)
      line.quadraticCurveTo(j - 0.5, bend, j, 0)
    }
    const mark = new Path2D()
    mark.addPath(
      line,
      new DOMMatrix([dx * cell, dy * cell, -dy * cell, dx * cell, x, y])
    )
    loose.set(id, mark)
    removableSpans.set(id, { step, count })
    for (let j = 0; j < count; j++) free[id + j * step] = 0
  }

  for (let id = 0; id < free.length; id++) {
    if (!free[id]) continue
    const x = ((id % n) + 0.5) * cell,
      y = (Math.floor(id / n) + 0.5) * cell
    clutter += 2
    const angle =
      Math.sin(Math.floor(id / n) * 2 + seed) * 0.38 - direction * 0.75
    const dx = Math.cos(angle) * cell * 0.1,
      dy = Math.sin(angle) * cell * 0.1
    const mark = new Path2D()
    mark.moveTo(x - dx, y - dy)
    mark.quadraticCurveTo(x - dy * 0.38, y + dx * 0.38, x + dx, y + dy)
    loose.set(id, mark)
  }
  return { accents, clutter, loose, spans: removableSpans }
}
