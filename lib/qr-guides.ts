import {
  painter,
  stampWidth,
  touchUp,
  type Brush,
  type Stroke,
} from "@/lib/brush"
import type { Action } from "@/lib/drawing-replay"
import { drawLettering } from "@/lib/qr-lettering"
import {
  guideRadius,
  type Point,
  type Target,
  type Template,
} from "@/lib/qr-board"

export type Progress = { missed: Target[]; crossed: Target[] }

// Read a small neighborhood, not a single antialiased pixel. A guide is never
// evidence of a scan: only the decoder sees and verifies the entire drawing.
export function inspectInk(
  ink: CanvasRenderingContext2D,
  { side, cell, targets }: Template
): Progress {
  const { data } = ink.getImageData(0, 0, side, side)
  const delta = Math.max(1, Math.round(cell * 0.07))
  const missed: Target[] = []
  const crossed: Target[] = []
  for (const target of targets) {
    let dark = 0
    for (let y = target.y - delta; y <= target.y + delta; y += delta) {
      for (let x = target.x - delta; x <= target.x + delta; x += delta) {
        const i = (y * side + x) * 4
        const brightness = (data[i] + 2 * data[i + 1] + data[i + 2]) / 4
        if ((255 - brightness) * data[i + 3] > 127 * 255) dark++
      }
    }
    if (target.dark && dark < 7) missed.push(target)
    if (!target.dark && dark > 2) crossed.push(target)
  }
  return { missed, crossed }
}

type View = Point & { scale: number }
export type Transition = { stroke: Stroke; from: Point[]; amount: number }

// Cache only the visible ink, not a scale²-sized bitmap of the whole board.
// Scan checks and downloads continue to use the original export surface.
export function createPaperRenderer(board: Template) {
  const cache = document.createElement("canvas")
  const saved = cache.getContext("2d")!
  const payload = new Path2D()
  const { cell, modules, payload: map } = board
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size;) {
      if (!map[row * modules.size + col]) {
        col++
        continue
      }
      const start = col
      while (col < modules.size && map[row * modules.size + col]) col++
      // Round only exposed corners so adjacent rows still join flush.
      const above = (row - 1) * modules.size
      const below = (row + 1) * modules.size
      const radius = cell * 0.4
      payload.roundRect(start * cell, row * cell, (col - start) * cell, cell, [
        map[above + start] ? 0 : radius,
        map[above + col - 1] ? 0 : radius,
        map[below + col - 1] ? 0 : radius,
        map[below + start] ? 0 : radius,
      ])
    }
  }
  let previous: View | undefined
  let previousHeight = 0
  let firstAction: Action | undefined
  let lastAction: Action | undefined
  let count = 0

  return function drawPaper(
    canvas: HTMLCanvasElement,
    ink: HTMLCanvasElement,
    progress: Progress | null,
    view: View,
    availableHeight: number,
    edge: number,
    history: Action[],
    index: number,
    showPayload: boolean,
    live?: Stroke,
    transition?: Transition
  ) {
    const ctx = canvas.getContext("2d")!
    const { width, height } = canvas
    const scale = (edge * view.scale) / board.side
    const left = width / 2 + edge * (view.x - view.scale / 2)
    const top = availableHeight / 2 + edge * (view.y - view.scale / 2)
    ctx.resetTransform()
    ctx.clearRect(0, 0, width, height)
    if (scale > 1) {
      const end = transition ? index - 1 : index
      if (
        previous !== view ||
        previousHeight !== availableHeight ||
        cache.width !== width ||
        cache.height !== height ||
        count !== end ||
        firstAction !== history[0] ||
        lastAction !== history[end - 1]
      ) {
        if (cache.width !== width || cache.height !== height) {
          cache.width = width
          cache.height = height
        } else {
          saved.resetTransform()
          saved.clearRect(0, 0, width, height)
        }
        saved.setTransform(scale, 0, 0, scale, left, top)
        const start = end ? history.lastIndexOf("clear", end - 1) + 1 : 0
        for (let i = start; i < end; i++) {
          const action = history[i]
          if (action === "clear") continue
          if ("fixes" in action) touchUp(saved, board.cell, action.fixes)
          else if ("outline" in action) drawLettering(saved, board, action)
          else painter(saved, action, board, true).render(action.points)
        }
        previous = view
        previousHeight = availableHeight
        firstAction = history[0]
        lastAction = history[end - 1]
        count = end
      }
      ctx.drawImage(cache, 0, 0)
      ctx.setTransform(scale, 0, 0, scale, left, top)
      if (live) {
        const brush = painter(ctx, live, board, true)
        for (const point of live.points) brush.sample(point)
      } else if (transition) {
        const { stroke, from, amount } = transition
        painter(ctx, stroke, board, true).render(stroke.points, from, amount)
      }
    } else {
      ctx.setTransform(scale, 0, 0, scale, left, top)
      ctx.drawImage(ink, 0, 0)
    }
    ctx.fillStyle = "white"
    ctx.globalCompositeOperation = "destination-over"
    ctx.fillRect(0, 0, board.side, board.side)
    ctx.globalCompositeOperation = "source-over"
    if (progress) {
      ctx.fillStyle = "rgb(255 255 255 / 32%)"
      ctx.fillRect(0, 0, board.side, board.side)
    }
    ctx.fillStyle = "black"
    ctx.fill(board.markers, "evenodd")
    if (showPayload) {
      ctx.fillStyle = "rgb(38 217 162 / 30%)"
      ctx.fill(payload)
    }
    drawGuides(ctx, board, progress)
  }
}

function drawGuides(
  ctx: CanvasRenderingContext2D,
  { cell, targets }: Template,
  progress: Progress | null
) {
  if (!progress) return
  const r = guideRadius(cell)
  ctx.lineWidth = Math.max(1, cell * 0.055)
  ctx.strokeStyle = "#f26873"
  ctx.beginPath()
  for (const { x, y, dark } of targets) {
    if (!dark) ctx.roundRect(x - r, y - r, 2 * r, 2 * r, r)
  }
  ctx.stroke()
  ctx.fillStyle = "#101014"
  ctx.beginPath()
  for (const { x, y } of progress.missed) {
    ctx.roundRect(x - r, y - r, 2 * r, 2 * r, r)
  }
  ctx.fill()
  ctx.strokeStyle = "#ed1748"
  ctx.lineWidth = Math.max(2, cell * 0.1)
  for (const { x, y } of progress.crossed) {
    ctx.beginPath()
    ctx.moveTo(x - r * 1.5, y - r * 1.5)
    ctx.lineTo(x + r * 1.5, y + r * 1.5)
    ctx.moveTo(x + r * 1.5, y - r * 1.5)
    ctx.lineTo(x - r * 1.5, y + r * 1.5)
    ctx.stroke()
  }
}

export function placement(
  { x, y }: Point,
  board: Template,
  { width, tool, color }: Brush
) {
  const { cell, locked, modules } = board
  const size = stampWidth(x, y, tool === "eraser" ? 1 : width, board)
  if (!size) return "Locked"
  const reach = (tool === "eraser" ? width : size) / 2 + cell * 0.07
  let hit = false
  const end = modules.size - 1
  for (
    let row = Math.max(0, Math.floor((y - reach) / cell));
    row <= Math.min(end, Math.floor((y + reach) / cell));
    row++
  ) {
    for (
      let col = Math.max(0, Math.floor((x - reach) / cell));
      col <= Math.min(end, Math.floor((x + reach) / cell));
      col++
    ) {
      if (locked[row * modules.size + col]) continue
      const dx = x - (col + 0.5) * cell
      const dy = y - (row + 0.5) * cell
      const distance =
        tool === "marker"
          ? Math.hypot(dx + dy, 2 * (dy - dx)) * Math.SQRT1_2
          : Math.hypot(dx, dy)
      if (distance > reach) continue
      if (!!modules.get(row, col) === (tool === "eraser"))
        return tool === "eraser" ? "Keep ink" : "Auto-avoid"
      hit = true
    }
  }
  if (!hit) return ""
  if (tool === "eraser") return "Erase here"
  return isDarkInk(color) ? "Cover dot" : "Too light"
}

export function isDarkInk(color: string) {
  const rgb = Number.parseInt(color.slice(1), 16)
  return ((rgb >> 16) + 2 * ((rgb >> 8) & 255) + (rgb & 255)) / 4 < 128
}
