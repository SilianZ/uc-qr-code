import QRCode, { type BitMatrix } from "qrcode"
import jsQR from "jsqr"
import { payloadMap } from "@/lib/qr-payload"

export function guideRadius(cell: number) {
  return Math.max(1, Math.round(cell * 0.15))
}

export function clearRadius(cell: number) {
  return guideRadius(cell) + Math.max(1, cell * 0.055) / 2 + 1
}

export type Point = { x: number; y: number }
export type Target = Point & { dark: boolean }
export type Template = {
  url: string
  modules: BitMatrix
  payload: Uint8Array
  side: number
  cell: number
  margin: number
  size: number
  targets: Target[]
  locked: Uint8Array
  markers: Path2D
  sketchMarkers: Path2D
}

// Draw each edge in local module units. The middle of each side stays
// close to the nominal boundary so a scan still sees the 1:1:3:1:1 runs.
function sketchRing(
  path: Path2D,
  x: number,
  y: number,
  width: number,
  cell: number,
  seed: number
) {
  const radius = Math.min(0.72, width * 0.27)
  const amplitude = Math.min(0.18, width * 0.055)
  const ring = new Path2D()
  ring.moveTo(radius, 0)
  for (let edge = 0; edge < 4; edge++) {
    const phase = seed + edge * 2.3
    const point = (u: number, v: number): [number, number] => {
      switch (edge) {
        case 0:
          return [u, v]
        case 1:
          return [width - v, u]
        case 2:
          return [width - u, width - v]
        default:
          return [v, width - u]
      }
    }
    const bow = amplitude * Math.sin(phase)
    const drift = amplitude * Math.cos(phase)
    // Keep the central scan lines straight and centered. Even a small
    // offset here can move the decoder's sampling grid across the artwork.
    const half = width / 2
    const flat = Math.min(0.65, width * 0.12)
    ring.bezierCurveTo(
      ...point(radius + (half - flat - radius) * 0.35, bow * 1.75),
      ...point(half - flat - (half - flat - radius) * 0.35, 0),
      ...point(half - flat, 0)
    )
    ring.lineTo(...point(half + flat, 0))
    ring.bezierCurveTo(
      ...point(half + flat + (half - flat - radius) * 0.35, 0),
      ...point(width - radius - (half - flat - radius) * 0.35, drift * 1.75),
      ...point(width - radius, drift)
    )
    ring.quadraticCurveTo(...point(width + drift, bow), ...point(width, radius))
  }
  ring.closePath()
  path.addPath(ring, new DOMMatrix().scale(cell).translate(x, y))
}

export function createTemplate(
  url: string,
  maskPattern: QRCode.QRCodeMaskPattern = 6
): Template | null {
  let symbol: QRCode.QRCode | undefined
  try {
    // Use the smallest possible grid and the same mask as the handwritten example.
    const options = { maskPattern }
    const compact = QRCode.create(url, {
      ...options,
      errorCorrectionLevel: "L",
    })
    symbol = compact
    for (const level of ["M", "Q", "H"] as const) {
      const candidate = QRCode.create(url, {
        ...options,
        errorCorrectionLevel: level,
      })
      if (candidate.version !== compact.version) break
      symbol = candidate
    }
  } catch (error) {
    if (!(error instanceof Error && error.message.includes("too big")))
      throw error
    if (!symbol) return null
  }
  const { modules } = symbol
  const n = modules.size
  const cell = Math.min(32, 2 * Math.floor(1200 / (n + 8)))
  const side = n * cell
  const margin = 4 * cell
  const size = side + 2 * margin
  const markers = new Path2D()
  const sketchMarkers = new Path2D()
  // Three concentric squares, filled even-odd. Keep every module center
  // unchanged, including the single dark center of an alignment pattern.
  function addMarker(col: number, row: number, span: 5 | 7) {
    for (let inset = 0; inset < 3; inset++) {
      const width = (span - 2 * inset) * cell
      const radius = cell * (span === 7 ? 0.85 : 0.55) * (1 - inset * 0.2)
      const x = col + inset,
        y = row + inset
      markers.roundRect(x * cell, y * cell, width, width, radius)
      // Keep locator centers and the small alignment targets exact. They
      // anchor the perspective transform used to sample the rest of the QR.
      if (span === 7 && inset < 2) {
        sketchRing(
          sketchMarkers,
          x,
          y,
          span - 2 * inset,
          cell,
          1.3 + col * 0.73 + row * 1.17 + inset * 2.1
        )
      } else {
        sketchMarkers.roundRect(x * cell, y * cell, width, width, radius)
      }
    }
  }
  addMarker(0, 0, 7)
  addMarker(n - 7, 0, 7)
  addMarker(0, n - 7, 7)
  const locked = new Uint8Array(n * n)
  const targets: Target[] = []
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const finder =
        (row < 8 && (col < 8 || col >= n - 8)) || (row >= n - 8 && col < 8)
      // Outside the format strips the only reserved interior cells are alignment
      // squares. Row/column 7 distinguish those crossing a timing track.
      const alignment =
        (row >= 9 && col >= 9 && modules.isReserved(row, col)) ||
        (row >= 4 &&
          row <= 8 &&
          col >= 9 &&
          col < n - 8 &&
          modules.isReserved(7, col)) ||
        (col >= 4 &&
          col <= 8 &&
          row >= 9 &&
          row < n - 8 &&
          modules.isReserved(row, 7))
      if (finder || alignment) {
        locked[row * n + col] = 1
        if (
          alignment &&
          !locked[(row - 1) * n + col] &&
          !locked[row * n + col - 1]
        ) {
          addMarker(col, row, 5)
        }
        continue
      }
      targets.push({
        x: (col + 0.5) * cell,
        y: (row + 0.5) * cell,
        dark: !!modules.get(row, col),
      })
    }
  }
  return {
    url,
    modules,
    payload: payloadMap(symbol),
    cell,
    side,
    margin,
    size,
    targets,
    locked,
    markers,
    sketchMarkers,
  }
}

export function layer(size: number) {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = size
  return canvas.getContext("2d", { willReadFrequently: true })!
}

export function composite(
  clean: CanvasRenderingContext2D,
  board: Template,
  ink: HTMLCanvasElement
) {
  clean.fillStyle = "white"
  clean.fillRect(0, 0, board.size, board.size)
  clean.drawImage(ink, board.margin, board.margin)
  clean.save()
  clean.translate(board.margin, board.margin)
  clean.fillStyle = "black"
  clean.fill(board.markers, "evenodd")
  clean.restore()
}

export function scanArtwork(canvas: HTMLCanvasElement, board: Template) {
  if (!checkScan(canvas, board.url)) return null
  const small = layer(Math.max(320, (board.modules.size + 8) * 8))
  small.imageSmoothingQuality = "high"
  small.drawImage(canvas, 0, 0, small.canvas.width, small.canvas.height)
  if (!checkScan(small.canvas, board.url)) return "Full size only"
  // Dense symbols can pass at eight pixels per module but fail when a
  // phone fits the PNG into a narrow preview.
  if (small.canvas.width > 320) {
    small.canvas.width = small.canvas.height = 320
    small.imageSmoothingQuality = "high"
    small.drawImage(canvas, 0, 0, 320, 320)
    if (!checkScan(small.canvas, board.url)) return "Full size only"
  }
  return "Scan passed"
}

export function checkScan(canvas: HTMLCanvasElement, url: string): boolean {
  const { width, height } = canvas
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height)
  return (
    jsQR(data, width, height, { inversionAttempts: "dontInvert" })?.data === url
  )
}
