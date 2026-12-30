import {
  composite,
  createTemplate,
  layer,
  checkScan,
  scanArtwork,
  type Template,
  type Point,
} from "@/lib/qr-board"

import {
  illustrate,
  letterContours,
  fitLettering,
  type Illustration,
} from "@/lib/letter-strokes"
import { sketchMetrics, writeSketch } from "@/lib/sketch-script"
import { dataPositions } from "@/lib/qr-payload"

export type WritingStyle = "brush" | "sketch"

const font = '700 128px "Kalam", sans-serif'
type Line = { text: string; x: number; y: number; sx: number; sy: number }
export type Lettering = {
  omitted: Set<number>
  seed: number
  outline: Path2D
  pen: Path2D | null
  accents: Path2D
  radius: number
  lineCount: number
}
export type Artwork = {
  board: Template
  lettering: Lettering
  scan: "Scan passed" | "Full size only"
}

// Reserve complete rows of the line box, including ascenders and descenders.
// A finder or alignment square splits the available width into free runs.
function lineBoxes(board: Template, top: number, bottom: number) {
  const {
    cell,
    modules: { size: n },
    locked,
  } = board
  const pad = cell * 0.34
  const boxes = []
  let start = 0
  for (let col = 0; col <= n; col++) {
    let blocked = col === n
    for (
      let row = Math.floor(top / cell);
      !blocked && row < Math.ceil(bottom / cell);
      row++
    ) {
      blocked = !!locked[row * n + col]
    }
    if (!blocked) continue
    if (col - start >= 5) {
      boxes.push({
        x: start * cell + pad,
        y: top + pad,
        w: (col - start) * cell - 2 * pad,
        h: bottom - top - 2 * pad,
      })
    }
    start = col + 1
  }
  return boxes
}

// Compare balanced word wraps across possible line counts. The middle line
// can span the whole symbol while the first few occupy the narrow neck.
function composeLines(
  ctx: CanvasRenderingContext2D,
  board: Template,
  text: string,
  style: WritingStyle
) {
  const { side, cell } = board
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" })
  const words = text.split(/\s+/).flatMap((word) => {
    const letters = Array.from(segmenter.segment(word), (part) => part.segment)
    const parts: { value: string; space: boolean }[] = []
    const step = Math.ceil(letters.length / Math.ceil(letters.length / 14))
    for (let i = 0; i < letters.length; i += step)
      parts.push({ value: letters.slice(i, i + step).join(""), space: i === 0 })
    return parts
  })
  const metrics = new Map<
    string,
    Pick<
      TextMetrics,
      | "actualBoundingBoxLeft"
      | "actualBoundingBoxRight"
      | "actualBoundingBoxAscent"
      | "actualBoundingBoxDescent"
    >
  >()
  ctx.font = font
  let best = -Infinity
  type PlacedLine = Line & {
    top: number
    bottom: number
    left: number
    right: number
  }
  let lines: PlacedLine[] = []
  const neck = 8 * cell
  const foot = side - (board.modules.size === 21 ? 8 : 9) * cell
  const layouts = [
    [neck, foot],
    [neck, (neck + foot) / 2, foot],
    [0, neck, side],
    [neck, foot, side],
  ]
  const boundaries = [neck, foot]
  if (style === "sketch") {
    // Stack short words in the neck and leave a full-width headline
    // between the finders, with two roomy lines below it.
    layouts.push(
      [0, neck / 3, (neck * 2) / 3, neck, foot, (foot + side) / 2, side],
      [0, neck / 2, neck, foot, (foot + side) / 2, side]
    )
  }
  for (let count = 3; count <= Math.min(words.length, 10); count++) {
    const cuts = Array.from({ length: count + 1 }, (_, i) => {
      const y = (side * i) / count
      const snap = boundaries.find(
        (v) => Math.abs(v - y) <= Math.min(cell * 1.6, (side / count) * 0.36)
      )
      return snap ?? y
    })
    layouts.push(cuts)
  }
  for (const cuts of layouts) {
    if (words.length === 1 && cuts.length > 2) continue
    const boxes = cuts.slice(1).flatMap((y, i) => lineBoxes(board, cuts[i], y))
    // Prefer filling both sides of interior alignment marks. If there
    // are too few words, keep the widest areas in reading order.
    if (boxes.length > words.length) {
      const largest = new Set(
        [...boxes].sort((a, b) => b.w * b.h - a.w * a.h).slice(0, words.length)
      )
      for (let i = boxes.length - 1; i >= 0; i--)
        if (!largest.has(boxes[i])) boxes.splice(i, 1)
    }
    const count = boxes.length
    type Wrap = { score: number; lines: PlacedLine[] }
    let wraps = new Map<number, Wrap>([[0, { score: 0, lines: [] }]])
    for (const [row, box] of boxes.entries()) {
      const next = new Map<number, Wrap>()
      for (const [start, prev] of wraps) {
        let phrase = ""
        for (
          let end = start + 1;
          end <= words.length - (count - row - 1);
          end++
        ) {
          const word = words[end - 1]
          phrase += (phrase && word.space ? " " : "") + word.value
          if (row === count - 1 && end !== words.length) continue
          let m = metrics.get(phrase)
          if (!m) {
            m =
              (style === "sketch" ? sketchMetrics(phrase) : null) ??
              ctx.measureText(phrase)
            metrics.set(phrase, m)
          }
          const w = m.actualBoundingBoxRight + m.actualBoundingBoxLeft
          const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
          if (w <= 0 || h <= 0) continue
          const sy = Math.min(
            box.h / h,
            (box.w / w) * (style === "sketch" ? 1.46 : 1.2)
          )
          const sx = Math.min(
            box.w / w,
            sy * (style === "sketch" ? 1.45 : 1.12)
          )
          if (sx <= 0 || sy <= 0) break
          // Favor legible letters and full lines over empty space.
          const fill = (w * sx) / box.w
          const score =
            prev.score +
            phrase.replace(/\s/g, "").length *
              (Math.log(Math.sqrt(sx * sy)) + 0.45 * Math.log(fill))
          if ((next.get(end)?.score ?? -Infinity) >= score) continue
          const line = {
            text: phrase,
            left: box.x - cell * 0.34,
            right: box.x + box.w + cell * 0.34,
            top: box.y - cell * 0.34,
            bottom: box.y + box.h + cell * 0.34,
            x: box.x + (box.w - w * sx) / 2 + m.actualBoundingBoxLeft * sx,
            y: box.y + (box.h - h * sy) / 2 + m.actualBoundingBoxAscent * sy,
            sx,
            sy,
          }
          next.set(end, { score, lines: [...prev.lines, line] })
        }
      }
      wraps = next
    }
    const result = wraps.get(words.length)
    if (result && result.score > best) {
      best = result.score
      lines = result.lines
    }
  }
  return lines
}

function strokeSketch(
  ctx: CanvasRenderingContext2D,
  pen: Path2D,
  width: number
) {
  ctx.lineWidth = width
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.strokeStyle = "black"
  ctx.stroke(pen)
}

function drawLetters(
  ctx: CanvasRenderingContext2D,
  lines: Line[],
  style: WritingStyle,
  width: number,
  board?: Template
) {
  const pen = style === "sketch" ? new Path2D() : null
  const paths: Point[][] = []
  ctx.lineWidth = width
  ctx.font = font
  ctx.fillStyle = "black"
  for (const [row, line] of lines.entries()) {
    ctx.save()
    ctx.translate(line.x, line.y)
    ctx.scale(line.sx, line.sy)
    if (pen && sketchMetrics(line.text)) {
      writeSketch(ctx, line.text, row, pen, paths, board)
    } else ctx.fillText(line.text, 0, 0)
    ctx.restore()
  }
  if (pen && !board) strokeSketch(ctx, pen, width)
  return paths
}

export function shuffleLettering(
  ctx: CanvasRenderingContext2D,
  board: Template,
  action: Lettering,
  attempt: number
) {
  // Step through both character pools without repeating the previous cast.
  const seed = action.seed + 11 * attempt
  ctx.clearRect(0, 0, board.side, board.side)
  ctx.fill(action.outline)
  if (action.pen) strokeSketch(ctx, action.pen, 2 * action.radius)
  const { accents, loose } = illustrate(ctx, board, action.radius, seed)
  for (const [id, mark] of loose)
    if (!action.omitted.has(id)) accents.addPath(mark)
  strokeSketch(ctx, accents, action.radius * (action.pen ? 2 : 1.85))
  return { ...action, seed, accents }
}

export function drawLettering(
  ctx: CanvasRenderingContext2D,
  board: Template,
  action: Lettering,
  rows = board.side
) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, board.side, rows)
  ctx.clip()
  ctx.fillStyle = "black"
  ctx.fill(action.outline)
  if (action.pen) strokeSketch(ctx, action.pen, 2 * action.radius)
  strokeSketch(ctx, action.accents, action.radius * (action.pen ? 2 : 1.85))
  ctx.restore()
}

// Each QR error-correction symbol is a byte. Spend a single symbol on
// several marks when possible. Treat each stray line as one indivisible
// path, even when its samples cross multiple codewords.
async function pruneMarks(
  { board, lettering }: Artwork,
  { accents: base, loose, spans }: Illustration,
  ink: CanvasRenderingContext2D,
  output: CanvasRenderingContext2D
) {
  const { modules } = board
  const wordAt = new Uint16Array(modules.size ** 2)
  let bit = 0
  for (const id of dataPositions(modules)) wordAt[id] = 1 + (bit++ >> 3)
  const batches = new Map<
    string,
    { ids: number[]; weight: number; cost: number }
  >()
  for (const id of loose.keys()) {
    const span = spans.get(id)
    const words = new Set<number>([wordAt[id]])
    if (span)
      for (let j = 1; j < span.count; j++) words.add(wordAt[id + j * span.step])
    if (words.has(0)) continue
    const key = [...words].sort((a, b) => a - b).join(",")
    const batch = batches.get(key) ?? { ids: [], weight: 0, cost: words.size }
    batch.ids.push(id)
    batch.weight += span ? span.count + 1 : 1
    batches.set(key, batch)
  }
  const groups = [...batches.values()]
    .sort((a, b) => b.weight / b.cost - a.weight / a.cost)
    .map((batch) => batch.ids)
  if (!groups.length) return
  const small = layer(320)
  small.imageSmoothingQuality = "high"
  const { omitted } = lettering
  async function remove(start: number, end: number) {
    for (let i = start; i < end; i++)
      for (const id of groups[i]) omitted.add(id)
    const accents = new Path2D(base)
    for (const [id, mark] of loose) if (!omitted.has(id)) accents.addPath(mark)
    ink.clearRect(0, 0, board.side, board.side)
    drawLettering(ink, board, { ...lettering, accents })
    composite(output, board, ink.canvas)
    small.drawImage(output.canvas, 0, 0, 320, 320)
    const passed =
      checkScan(small.canvas, board.url) &&
      scanArtwork(output.canvas, board) === "Scan passed"
    if (passed) lettering.accents = accents
    else
      for (let i = start; i < end; i++)
        for (const id of groups[i]) omitted.delete(id)
    const { promise, resolve } = Promise.withResolvers<void>()
    setTimeout(resolve, 0)
    await promise
    return passed
  }
  // Search largest groups first, then try the remaining words individually
  // on compact grids (some words may already contain a sampling error).
  let low = 0,
    high = groups.length + 1
  while (low + 1 < high) {
    const mid = (low + high) >> 1
    if (await remove(low, mid)) low = mid
    else high = mid
  }
  for (let i = high; i < Math.min(groups.length, high + 24); i++)
    await remove(i, i + 1)
}

export async function generateLettering(
  template: Template,
  text: string,
  style: WritingStyle
): Promise<Artwork | null> {
  await document.fonts.load(font, text)
  const { side, cell, url } = template
  // Keep the cast stable across mask trials, preview, and export.
  let seed = 0
  for (const ch of `${url}\n${text}\n${style}`)
    seed = Math.imul(seed ^ ch.codePointAt(0)!, 16777619)
  seed ^= seed >>> 16
  const ink = layer(side)
  const lines = composeLines(ink, template, text, style)
  if (!lines.length) return null
  const minRadius = Math.min(
    0.28,
    Math.max(0.13, (1.1 * (template.modules.size + 8)) / 320)
  )
  drawLetters(ink, lines, style, 2 * cell * minRadius)
  const pixels = ink.getImageData(0, 0, side, side).data
  // Favor masks with less ink outside the lettering, especially isolated
  // samples that can't share an underline or character with a neighbor.
  const masks = [0, 1, 2, 3, 4, 5, 6, 7] as const
  // Shift each line as a unit by at most a quarter cell. Score offsets
  // against the same raster rather than rasterizing hundreds of variants.
  const step = Math.max(1, Math.floor(cell / 8))
  const d = Math.round(cell * 0.12) * 4
  const candidates = masks
    .map((mask) => {
      const board = mask === 6 ? template : createTemplate(url, mask)!
      let score = 0
      for (const { x, y, dark } of board.targets) {
        if (!dark) continue
        const r = Math.floor(y / cell),
          c = Math.floor(x / cell)
        const { modules } = board
        const paired =
          (r && modules.get(r - 1, c)) ||
          (c && modules.get(r, c - 1)) ||
          (r + 1 < modules.size && modules.get(r + 1, c)) ||
          (c + 1 < modules.size && modules.get(r, c + 1))
        score += paired ? 1 : 2
      }
      const placed = lines.map((line) => {
        const targets = board.targets.filter(
          (t) =>
            t.y >= line.top &&
            t.y < line.bottom &&
            t.x >= line.left &&
            t.x < line.right
        )
        let best = Infinity,
          dx = 0,
          dy = 0
        for (let u = -2; u <= 2; u++) {
          for (let v = -2; v <= 2; v++) {
            let cost = 0.04 * (u * u + v * v)
            for (const { x, y, dark } of targets) {
              const i = ((y - v * step) * side + x - u * step) * 4 + 3
              const coverage =
                (pixels[i] +
                  pixels[i - d] +
                  pixels[i + d] +
                  pixels[i - d * side] +
                  pixels[i + d * side]) /
                (5 * 255)
              cost += dark ? -coverage * 2 : coverage * 3
            }
            if (cost < best) {
              best = cost
              dx = u * step
              dy = v * step
            }
          }
        }
        score += best
        return { ...line, x: line.x + dx, y: line.y + dy }
      })
      return { board, score, lines: placed }
    })
    .sort((a, b) => a.score - b.score)
  const output = layer(template.size)
  let best: Artwork | null = null
  let winningMarks: Illustration | undefined
  let bestCost = Infinity
  const radii = [
    minRadius,
    Math.min(0.3, minRadius + 0.05),
    Math.min(0.32, minRadius + 0.1),
  ]
  for (const { board, lines } of candidates) {
    ink.clearRect(0, 0, side, side)
    const paths = drawLetters(ink, lines, style, 2 * cell * minRadius, board)
    const contours =
      paths.length && lines.every((line) => sketchMetrics(line.text))
        ? []
        : letterContours(ink, board)
    for (const factor of radii) {
      const radius = cell * factor
      const { pen, outline } = fitLettering(ink, board, contours, paths, radius)
      const marks = illustrate(ink, board, radius, seed)
      const { clutter } = marks
      // Prefer a few complete drawings over scattered fragments. A wider
      // nib should not win just because it swallows more nearby marks.
      const cost = clutter + board.modules.size * 10 * (factor - minRadius)
      if (cost >= bestCost) break
      const accents = new Path2D(marks.accents)
      for (const mark of marks.loose.values()) accents.addPath(mark)
      const lettering = {
        omitted: new Set<number>(),
        seed,
        outline,
        pen,
        lineCount: lines.length,
        radius,
        accents,
      }
      ink.clearRect(0, 0, side, side)
      drawLettering(ink, board, lettering)
      composite(output, board, ink.canvas)
      const scan = scanArtwork(output.canvas, board)
      if (scan === "Scan passed") {
        best = { board, lettering, scan }
        bestCost = cost
        winningMarks = marks
        break
      }
      if (scan && !best) best = { board, lettering, scan }
    }
    // Keep the form responsive while comparing masks, even after a pass.
    const { promise, resolve } = Promise.withResolvers<void>()
    setTimeout(resolve, 0)
    await promise
  }
  if (best && winningMarks?.loose.size)
    await pruneMarks(best, winningMarks, ink, output)
  return best
}
