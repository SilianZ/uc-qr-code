declare module "qrcode/lib/core/error-correction-code.js" {
  import type { ErrorCorrectionLevel } from "qrcode"
  export function getBlocksCount(
    version: number,
    level: ErrorCorrectionLevel
  ): number
  export function getTotalCodewordsCount(
    version: number,
    level: ErrorCorrectionLevel
  ): number
}

declare module "qrcode/lib/core/utils.js" {
  export function getSymbolTotalCodewords(version: number): number
}
