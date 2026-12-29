import QRCode, { type BitMatrix } from "qrcode"
import jsQR from "jsqr"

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
  side: number
  cell: number
  margin: number
  size: number
  targets: Target[]
  locked: Uint8Array
  markers: HTMLCanvasElement
}

export function createTemplate(url: string): Template | null {
  let modules: BitMatrix | undefined
  try {
    // Use the smallest possible grid and the same mask as the handwritten example.
    const options = { maskPattern: 6 } as const
    const compact = QRCode.create(url, {
      ...options,
      errorCorrectionLevel: "L",
    })
    modules = compact.modules
    for (const level of ["M", "Q", "H"] as const) {
      const candidate = QRCode.create(url, {
        ...options,
        errorCorrectionLevel: level,
      })
      if (candidate.version !== compact.version) break
      modules = candidate.modules
    }
  } catch (error) {
    if (!(error instanceof Error && error.message.includes("too big")))
      throw error
    if (!modules) return null
  }
  const n = modules.size
  const cell = Math.min(32, 2 * Math.floor(1200 / (n + 8)))
  const side = n * cell
  const margin = 4 * cell
  const size = side + 2 * margin
  const markers = layer(side)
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
        markers.fillStyle = modules.get(row, col) ? "black" : "white"
        markers.fillRect(col * cell, row * cell, cell, cell)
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
    cell,
    side,
    margin,
    size,
    targets,
    locked,
    markers: markers.canvas,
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
  clean.drawImage(board.markers, board.margin, board.margin)
}

export function checkScan(canvas: HTMLCanvasElement, url: string): boolean {
  const { width, height } = canvas
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height)
  return (
    jsQR(data, width, height, { inversionAttempts: "dontInvert" })?.data === url
  )
}
