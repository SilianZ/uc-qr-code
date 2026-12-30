import type { BitMatrix, QRCode } from "qrcode"
import {
  getBlocksCount,
  getTotalCodewordsCount,
} from "qrcode/lib/core/error-correction-code.js"
import { getSymbolTotalCodewords } from "qrcode/lib/core/utils.js"

// Follow node-qrcode's createData → createCodewords → setupData pipeline.
// Masking flips values, never positions. Mark both dark and light URL bits.
export function payloadMap({
  modules,
  segments,
  version,
  errorCorrectionLevel,
}: QRCode) {
  const blocks = getBlocksCount(version, errorCorrectionLevel)
  const words =
    getSymbolTotalCodewords(version) -
    getTotalCodewordsCount(version, errorCorrectionLevel)
  const bits = new Uint8Array(words * 8)
  const group = version < 10 ? 0 : version < 27 ? 1 : 2
  let offset = 0
  for (const segment of segments) {
    offset += 4 + segment.mode.ccBits[group]
    const end = offset + segment.getBitsLength()
    bits.fill(1, offset, end)
    offset = end
  }

  // Short blocks precede long ones. Only long blocks contribute a final byte.
  const shortSize = Math.floor(words / blocks)
  const shortBlocks = blocks - (words % blocks)
  const map = new Uint8Array(modules.size ** 2)
  let bit = 0
  for (const id of dataPositions(modules)) {
    if (bit === bits.length) break
    const word = bit >> 3
    const depth = Math.floor(word / blocks)
    const block = (word % blocks) + (depth === shortSize ? shortBlocks : 0)
    const start = block * shortSize + Math.max(0, block - shortBlocks)
    map[id] = bits[(start + depth) * 8 + (bit & 7)]
    bit++
  }
  return map
}

export function* dataPositions(modules: BitMatrix) {
  const n = modules.size
  let up = true
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right--
    for (let i = 0; i < n; i++) {
      const row = up ? n - 1 - i : i
      for (let col = right; col >= right - 1; col--) {
        if (modules.isReserved(row, col)) continue
        yield row * n + col
      }
    }
    up = !up
  }
}
