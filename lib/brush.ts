import {
  clearRadius,
  layer,
  type Point,
  type Template,
  type Target,
} from "@/lib/qr-board"

export type Tool = "pen" | "marker" | "dots" | "eraser"
export type Brush = { tool: Tool; color: string; width: number }
export type Stroke = Brush & { points: Point[] }

export function sampler({ width, tool }: Brush, stamp: (point: Point) => void) {
  const spacing = width * (tool === "dots" ? 1.6 : 0.25)
  let last: Point | undefined
  let remaining = spacing
  return (point: Point) => {
    if (!last) stamp(point)
    else {
      const dx = point.x - last.x
      const dy = point.y - last.y
      const length = Math.hypot(dx, dy)
      while (remaining <= length) {
        stamp({
          x: last.x + (dx * remaining) / length,
          y: last.y + (dy * remaining) / length,
        })
        remaining += spacing
      }
      remaining -= length
    }
    last = point
  }
}

export function createStamp({ width, color, tool }: Brush) {
  const mask = layer(width)
  const radius = width / 2
  mask.fillStyle = color
  mask.ellipse(
    radius,
    radius,
    radius,
    tool === "marker" ? radius / 2 : radius,
    Math.PI / 4,
    0,
    Math.PI * 2
  )
  mask.fill()
  return mask.canvas
}

// The radius is less than half a cell, so only the containing cell can win.
function attach(
  point: Point,
  board: Template,
  tool: Tool,
  previous?: Point
): Point {
  const { cell, modules, locked, side } = board
  const { x, y } = point
  if (tool === "eraser" || x < 0 || y < 0 || x >= side || y >= side)
    return point
  const col = Math.floor(x / cell)
  const row = Math.floor(y / cell)
  if (locked[row * modules.size + col] || !modules.get(row, col)) return point

  let dx = (col + 0.5) * cell - x
  let dy = (row + 0.5) * cell - y
  // Keep a continuous line on a row of targets instead of repeatedly
  // pulling it away from and then back toward the pointer between dots.
  if (previous) {
    const vx = Math.abs(x - previous.x)
    const vy = Math.abs(y - previous.y)
    const across = vx > 2 * vy
    const down = vy > 2 * vx
    if (across || down) {
      const nextCol = across ? col - Math.sign(dx) : col
      const nextRow = down ? row - Math.sign(dy) : row
      if (
        nextCol >= 0 &&
        nextCol < modules.size &&
        nextRow >= 0 &&
        nextRow < modules.size &&
        !locked[nextRow * modules.size + nextCol] &&
        modules.get(nextRow, nextCol)
      ) {
        if (across) dx = 0
        else dy = 0
      }
    }
  }
  const distance = Math.hypot(dx, dy) / cell
  if (distance >= 0.48) return point
  // Ease into the target instead of jumping when entering its capture radius.
  const t = Math.min(1, (0.48 - distance) / 0.2)
  const pull = t * t * (3 - 2 * t)
  return { x: x + dx * pull, y: y + dy * pull }
}

// Test the entire raster stamp, including a narrow white gutter. Painting
// first and masking the locked cells afterward leaves flat, sliced-off ends.
function fits(x: number, y: number, width: number, board: Template) {
  const { side, cell, modules, locked } = board
  const pad = Math.ceil(cell / 16)
  const left = Math.round(x - width / 2) - pad
  const top = Math.round(y - width / 2) - pad
  const right = left + width + 2 * pad - 1
  const bottom = top + width + 2 * pad - 1
  if (left < 0 || top < 0 || right >= side || bottom >= side) return false
  for (
    let row = Math.floor(top / cell);
    row <= Math.floor(bottom / cell);
    row++
  ) {
    for (
      let col = Math.floor(left / cell);
      col <= Math.floor(right / cell);
      col++
    ) {
      if (locked[row * modules.size + col]) return false
    }
  }
  return true
}

export function stampWidth(
  x: number,
  y: number,
  width: number,
  board: Template
) {
  if (fits(x, y, width, board)) return width
  // A broad brush must still be able to cover a target in the outermost row.
  if (width <= board.cell - 2 * Math.ceil(board.cell / 16)) return 0
  let low = board.cell / 2
  if (!fits(x, y, low, board)) return 0
  let high = width
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2)
    if (fits(x, y, mid, board)) low = mid
    else high = mid
  }
  return low
}

// Route a whole crossing to one side. Pushing each sample radially would
// send opposite halves of a straight stroke back through the same circle.
function avoidCircles(path: Point[], board: Template, brush: Brush) {
  const { cell, side, modules, locked } = board
  const gap = Math.min(cell * 0.47, clearRadius(cell) + brush.width / 2 + 1)
  const dotted = brush.tool === "dots"
  for (let i = 0; i < path.length; i++) {
    const p = path[i]
    if (p.x < 0 || p.y < 0 || p.x >= side || p.y >= side) continue
    const col = Math.floor(p.x / cell)
    const row = Math.floor(p.y / cell)
    if (locked[row * modules.size + col] || modules.get(row, col)) continue
    const x = (col + 0.5) * cell
    const y = (row + 0.5) * cell
    const distance = Math.hypot(p.x - x, p.y - y)
    if (distance >= gap) continue

    if (dotted || path.length === 1) {
      // An isolated stamp takes the shortest way out, toward the board on ties.
      const angle = distance
        ? Math.atan2(p.y - y, p.x - x)
        : Math.atan2(side / 2 - y, side / 2 - x)
      for (const turn of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
        const px = x + gap * Math.cos(angle + turn)
        const py = y + gap * Math.sin(angle + turn)
        if (!stampWidth(px, py, brush.width, board)) continue
        path[i] = { x: px, y: py }
        break
      }
      continue
    }

    const start = i
    while (
      i + 1 < path.length &&
      Math.hypot(path[i + 1].x - x, path[i + 1].y - y) < gap
    )
      i++
    const a = path[Math.max(0, start - 1)]
    const b = path[Math.min(path.length - 1, i + 1)]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    let nx = length ? (a.y - b.y) / length : 0
    let ny = length ? (b.x - a.x) / length : 1
    // Favor the side the user approached from. For a center hit choose a
    // consistent side, so reversing the stroke doesn't change its route.
    const offset = (a.x - x) * nx + (a.y - y) * ny
    const tie =
      Math.abs(ny) >= Math.abs(nx)
        ? ny * (side / 2 - y || 1)
        : nx * (side / 2 - x || 1)
    if ((Math.abs(offset) < 0.5 ? tie : offset) < 0) {
      nx = -nx
      ny = -ny
    }
    // Near a finder or the paper edge, take the open side of the circle.
    if (
      !stampWidth(x + nx * gap, y + ny * gap, brush.width, board) &&
      stampWidth(x - nx * gap, y - ny * gap, brush.width, board)
    ) {
      nx = -nx
      ny = -ny
    }
    for (let j = start; j <= i; j++) {
      const q = path[j]
      const along = (q.x - x) * ny - (q.y - y) * nx
      const across = Math.sqrt(Math.max(0, gap * gap - along * along))
      path[j] = {
        x: x + along * ny + across * nx,
        y: y - along * nx + across * ny,
      }
    }
  }
}

// Pair corresponding samples before and after smoothing so the animation
// moves each part of the stroke locally, regardless of pointer event rate.
export function settlePath(stroke: Stroke, board: Template) {
  const { points, tool } = stroke
  const raw: Point[] = []
  if (tool === "dots") {
    // Each dot has one destination. Never respace the dots during the morph.
    points.forEach(sampler(stroke, (point) => raw.push(point)))
  } else {
    const spacing = board.cell / 10
    raw.push(points[0])
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1]
      const dx = points[i].x - start.x
      const dy = points[i].y - start.y
      const steps = Math.ceil(Math.hypot(dx, dy) / spacing)
      for (let j = 1; j <= steps; j++) {
        raw.push({
          x: start.x + (dx * j) / steps,
          y: start.y + (dy * j) / steps,
        })
      }
    }
  }

  // A forward and backward pass suppress jitter without a trailing lag.
  const smooth = raw.slice()
  const radius = board.cell * 0.16
  function filter(i: number, previous: number) {
    const p = raw[i]
    const distance = Math.hypot(p.x - raw[previous].x, p.y - raw[previous].y)
    const weight = Math.exp(-distance / radius)
    smooth[i] = {
      x: smooth[i].x + (smooth[previous].x - smooth[i].x) * weight,
      y: smooth[i].y + (smooth[previous].y - smooth[i].y) * weight,
    }
  }
  for (let i = 1; i < smooth.length - 1; i++) filter(i, i - 1)
  for (let i = smooth.length - 2; i > 0; i--) filter(i, i + 1)
  const aligned = smooth.map((p, i) =>
    attach(p, board, tool, tool === "dots" ? undefined : smooth[i - 1])
  )
  avoidCircles(aligned, board, stroke)
  const moved = aligned.some(
    (p, i) => Math.abs(p.x - raw[i].x) > 0.5 || Math.abs(p.y - raw[i].y) > 0.5
  )
  return { raw, aligned, moved }
}

export function painter(
  ink: CanvasRenderingContext2D,
  brush: Brush,
  board: Template,
  vector = false
) {
  const stamp = vector ? null : createStamp(brush)
  const radius = brush.width / 2
  let visible = false
  function paint({ x, y }: Point) {
    const erase = brush.tool === "eraser"
    const width = stampWidth(x, y, erase ? 1 : brush.width, board)
    if (!width) return
    visible = true
    // Keep the eraser at full width so it can remove ink right up to the gutter.
    const size = erase ? brush.width : width
    if (erase) ink.globalCompositeOperation = "destination-out"
    if (stamp) {
      ink.drawImage(
        stamp,
        Math.round(x - size / 2),
        Math.round(y - size / 2),
        size,
        size
      )
    } else {
      // The zoomed viewport can resolve fractions of a QR export pixel.
      ink.fillStyle = brush.color
      ink.beginPath()
      ink.ellipse(
        x,
        y,
        size / 2,
        size / (brush.tool === "marker" ? 4 : 2),
        Math.PI / 4,
        0,
        2 * Math.PI
      )
      ink.fill()
    }
    if (erase) ink.globalCompositeOperation = "source-over"
  }

  // Wide stamps and chords between samples can still graze a circle. Clip
  // only the new ink, never erase earlier strokes or change the live trace.
  let nearby: Point[] | undefined
  function protect(points: Point[], amount: number) {
    if (brush.tool === "eraser" || amount === 0) return false
    const r = clearRadius(board.cell)
    if (!nearby) {
      let left = Infinity,
        top = Infinity,
        right = -Infinity,
        bottom = -Infinity
      for (const p of points) {
        left = Math.min(left, p.x)
        right = Math.max(right, p.x)
        top = Math.min(top, p.y)
        bottom = Math.max(bottom, p.y)
      }
      const pad = radius + r + 1
      const { cell, modules, locked } = board
      const n = modules.size
      const lastRow = Math.min(n - 1, Math.floor((bottom + pad) / cell))
      const lastCol = Math.min(n - 1, Math.floor((right + pad) / cell))
      nearby = []
      for (
        let row = Math.max(0, Math.floor((top - pad) / cell));
        row <= lastRow;
        row++
      ) {
        for (
          let col = Math.max(0, Math.floor((left - pad) / cell));
          col <= lastCol;
          col++
        ) {
          if (!locked[row * n + col] && !modules.get(row, col)) {
            nearby.push({ x: (col + 0.5) * cell, y: (row + 0.5) * cell })
          }
        }
      }
    }
    if (!nearby.length) return false
    const mask = new Path2D()
    mask.rect(0, 0, board.side, board.side)
    for (const { x, y } of nearby) {
      mask.moveTo(x + r * amount, y)
      mask.arc(x, y, r * amount, 0, Math.PI * 2)
    }
    ink.save()
    ink.clip(mask, "evenodd")
    return true
  }

  // A tapered edge needs closer stamps than the full-width brush.
  const spacingBrush =
    brush.tool !== "dots" && brush.tool !== "eraser" && brush.width > board.cell
      ? { ...brush, width: board.cell / 2 }
      : brush
  const line = sampler(spacingBrush, paint)
  return {
    sample(point: Point) {
      line(point)
      return visible
    },
    // Finished dotted paths already contain individual stamp positions.
    render(points: Point[], from?: Point[], amount = 1) {
      const clipped = protect(points, amount)
      const draw = brush.tool === "dots" ? paint : sampler(spacingBrush, paint)
      for (let i = 0; i < points.length; i++) {
        const target = points[i]
        const start = from?.[i]
        const point = start
          ? {
              x: start.x + (target.x - start.x) * amount,
              y: start.y + (target.y - start.y) * amount,
            }
          : target
        draw(point)
        if (
          i > 0 &&
          i === points.length - 1 &&
          brush.tool !== "dots" &&
          brush.tool !== "eraser"
        )
          paint(point)
      }
      if (clipped) ink.restore()
    },
  }
}

export function touchUp(
  ink: CanvasRenderingContext2D,
  cell: number,
  targets: Target[]
) {
  ink.save()
  ink.fillStyle = "black"
  for (const { x, y, dark } of targets) {
    ink.globalCompositeOperation = dark ? "source-over" : "destination-out"
    ink.beginPath()
    ink.arc(x, y, cell * 0.24, 0, 2 * Math.PI)
    ink.fill()
  }
  ink.restore()
}
