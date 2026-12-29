import { stampWidth, type Brush } from "@/lib/brush"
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

export function drawPaper(
  canvas: HTMLCanvasElement,
  board: Template,
  ink: HTMLCanvasElement,
  progress: Progress | null
) {
  const { side, cell, targets } = board
  const ctx = canvas.getContext("2d")!
  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, side, side)
  ctx.globalAlpha = progress ? 0.68 : 1
  ctx.drawImage(ink, 0, 0)
  ctx.globalAlpha = 1
  ctx.drawImage(board.markers, 0, 0)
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
