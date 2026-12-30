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

// Each visit to a module gets a single attachment, at closest approach.
// Pinning every nearby sample bunches up ink on the way in and out.
function visits(
  points: Point[],
  board: Template,
  radius: number,
  endpointRadius = radius
) {
  const { cell, modules, locked, side } = board
  const hits: {
    index: number
    center: Point
    distance: number
    dark: boolean
  }[] = []
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (p.x < 0 || p.y < 0 || p.x >= side || p.y >= side) continue
    const col = Math.floor(p.x / cell)
    const row = Math.floor(p.y / cell)
    if (locked[row * modules.size + col]) continue
    const x = (col + 0.5) * cell
    const y = (row + 0.5) * cell
    let distance = Math.hypot(p.x - x, p.y - y)
    // Pen landings and lifts may stop just short of the end of a row.
    const endpoint = i === 0 || i === points.length - 1
    if (distance >= (endpoint ? endpointRadius : radius)) continue
    let index = i
    while (i + 1 < points.length) {
      const q = points[i + 1]
      const d = Math.hypot(q.x - x, q.y - y)
      if (d >= radius) break
      i++
      if (d < distance) {
        distance = d
        index = i
      }
    }
    hits.push({
      index,
      center: { x, y },
      distance,
      dark: !!modules.get(row, col),
    })
  }
  return hits
}

// Minimize weighted position error + squared second differences along
// arc length. Each bend couples three neighbors, so the normal matrix has
// only two bands below the diagonal. Factor once for both coordinates.
function elasticFit(raw: Point[], board: Template, width: number) {
  const n = raw.length
  const diag = new Float64Array(n)
  const near = new Float64Array(n)
  const far = new Float64Array(n)
  const path = raw.map(({ x, y }) => ({ x, y }))
  const anchors = visits(
    raw,
    board,
    board.cell * 0.495,
    board.cell * 0.6
  ).filter((hit) => hit.dark)
  const gap = Math.min(
    board.cell * 0.47,
    clearRadius(board.cell) + width / 2 + 1
  )
  const bend = 100
  const constraints = new Map<number, Point>()

  function pin(i: number, x: number, y: number, weight: number) {
    diag[i] += weight
    path[i].x += weight * x
    path[i].y += weight * y
  }

  // Solve the unconstrained curve first. An outside corner can already
  // clear a light module after smoothing; don't detour around it twice.
  for (let pass = 0; pass < 5; pass++) {
    const contacts = pass
      ? visits(path, board, gap).filter((hit) => !hit.dark)
      : []
    if (pass && !contacts.length) break
    diag.fill(1)
    near.fill(0)
    far.fill(0)
    for (const {
      index: i,
      center: { x, y },
      distance,
    } of contacts) {
      const a = path[Math.max(0, i - 4)]
      const b = path[Math.min(n - 1, i + 4)]
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      let nx = length ? (a.y - b.y) / length : 0
      let ny = length ? (b.x - a.x) / length : 1
      const side = nx * (path[i].x - x) + ny * (path[i].y - y)
      const tie = nx * (board.side / 2 - x) + ny * (board.side / 2 - y)
      if ((Math.abs(side) < 0.5 ? tie || ny || nx : side) < 0) {
        nx = -nx
        ny = -ny
      }
      if ((i === 0 || i === n - 1) && distance > 0.5) {
        nx = (path[i].x - x) / distance
        ny = (path[i].y - y) / distance
      }
      if (
        !stampWidth(x + gap * nx, y + gap * ny, width, board) &&
        stampWidth(x - gap * nx, y - gap * ny, width, board)
      ) {
        nx = -nx
        ny = -ny
      }
      constraints.set(i, { x: x + gap * nx, y: y + gap * ny })
    }
    for (let i = 0; i < n; i++) {
      path[i].x = raw[i].x
      path[i].y = raw[i].y
    }
    pin(0, raw[0].x, raw[0].y, 3)
    pin(n - 1, raw[n - 1].x, raw[n - 1].y, 3)
    for (const { index, center } of anchors) pin(index, center.x, center.y, 70)
    for (const [i, p] of constraints) pin(i, p.x, p.y, 32)

    for (let i = 2; i < n; i++) {
      diag[i - 2] += bend
      diag[i - 1] += 4 * bend
      diag[i] += bend
      near[i - 1] -= 2 * bend
      near[i] -= 2 * bend
      far[i] = bend
    }
    for (let i = 0; i < n; i++) {
      if (i >= 2) {
        far[i] /= diag[i - 2]
        near[i] -= far[i] * near[i - 1]
        path[i].x -= far[i] * path[i - 2].x
        path[i].y -= far[i] * path[i - 2].y
      }
      if (i >= 1) {
        near[i] /= diag[i - 1]
        path[i].x -= near[i] * path[i - 1].x
        path[i].y -= near[i] * path[i - 1].y
      }
      diag[i] = Math.sqrt(diag[i] - near[i] ** 2 - far[i] ** 2)
      path[i].x /= diag[i]
      path[i].y /= diag[i]
    }
    for (let i = n - 1; i >= 0; i--) {
      const p = path[i]
      p.x /= diag[i]
      p.y /= diag[i]
      if (i >= 1) {
        path[i - 1].x -= near[i] * p.x
        path[i - 1].y -= near[i] * p.y
      }
      if (i >= 2) {
        path[i - 2].x -= far[i] * p.x
        path[i - 2].y -= far[i] * p.y
      }
    }
  }
  return path
}

function alignStamp(p: Point, board: Template, width: number) {
  const hit = visits([p], board, board.cell * 0.48)[0]
  if (!hit) return p
  if (hit.dark) return hit.center
  const gap = Math.min(
    board.cell * 0.47,
    clearRadius(board.cell) + width / 2 + 1
  )
  if (hit.distance >= gap) return p
  const { x, y } = hit.center
  const angle = Math.atan2(p.y - y, p.x - x)
  for (const turn of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
    const px = x + gap * Math.cos(angle + turn)
    const py = y + gap * Math.sin(angle + turn)
    if (stampWidth(px, py, width, board)) return { x: px, y: py }
  }
  return p
}

export function settlePath(stroke: Stroke, board: Template) {
  const { points, tool, width } = stroke
  if (tool === "eraser") return { raw: points, aligned: points, moved: false }
  // Uniform arc length keeps the fit independent of stylus event frequency.
  const raw: Point[] = []
  const dotted = tool === "dots"
  points.forEach(
    sampler(dotted ? stroke : { ...stroke, width: board.cell / 2 }, (p) =>
      raw.push(p)
    )
  )
  if (!dotted && raw.length) {
    const end = points[points.length - 1]
    const last = raw[raw.length - 1]
    if (Math.hypot(end.x - last.x, end.y - last.y) > board.cell / 16)
      raw.push(end)
    else raw[raw.length - 1] = end
  }
  const aligned =
    dotted || raw.length < 2
      ? raw.map((p) => alignStamp(p, board, width))
      : elasticFit(raw, board, width)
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
