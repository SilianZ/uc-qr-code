import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  WebMOutputFormat,
  canEncodeVideo,
} from "mediabunny"
import { painter, touchUp, type Stroke } from "@/lib/brush"
import { composite, layer, type Target, type Template } from "@/lib/qr-board"

import { drawLettering, type Lettering } from "@/lib/qr-lettering"

export type Action = Stroke | { fixes: Target[] } | Lettering | "clear"

export function drawAction(
  ink: CanvasRenderingContext2D,
  board: Template,
  action: Action,
  count?: number
) {
  if (action === "clear") ink.clearRect(0, 0, board.side, board.side)
  else if ("outline" in action) drawLettering(ink, board, action, count)
  else if ("fixes" in action)
    touchUp(
      ink,
      board.cell,
      count === undefined ? action.fixes : action.fixes.slice(0, count)
    )
  else
    painter(ink, action, board).render(
      count === undefined ? action.points : action.points.slice(0, count)
    )
}

// Weight continuous strokes by distance so a slowly sampled curve and a fast
// straight line play at the same speed. Dots and touch-ups appear one by one.
function timing(action: Action, { cell, side }: Template) {
  if (action === "clear") return { length: 0, count: 0 }
  if ("outline" in action)
    return { length: side * action.lineCount, count: side }
  if ("fixes" in action)
    return {
      length: action.fixes.length * cell * 0.45,
      count: action.fixes.length,
    }
  const { points, tool, width } = action
  if (tool === "dots")
    return { length: points.length * width * 1.6, count: points.length }
  const distances = new Float64Array(points.length)
  let length = cell * 0.35
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y
    )
    distances[i] = length
  }
  return { length, count: points.length, distances }
}

// One committed layer and one unfinished stroke, independent of frame count.
export function createReplay(
  board: Template,
  actions: Action[],
  output: CanvasRenderingContext2D
) {
  const timeline = actions.map((action) => timing(action, board))
  const length = timeline.reduce((sum, entry) => sum + entry.length, 0)
  const ink = layer(board.side)
  const partial = layer(board.side)
  let index = 0
  let offset = 0
  let count = 0
  return (fraction: number) => {
    const distance = fraction * length
    let changed = fraction === 0
    while (
      index < timeline.length &&
      distance >= offset + timeline[index].length
    ) {
      drawAction(ink, board, actions[index])
      offset += timeline[index++].length
      count = 0
      changed = true
    }
    let source = ink.canvas
    if (index < timeline.length && distance > offset) {
      const current = timeline[index]
      const previous = count
      if (current.distances) {
        while (
          count < current.count &&
          current.distances[count] <= distance - offset
        )
          count++
      } else
        count = Math.ceil(
          (current.count * (distance - offset)) / current.length
        )
      if (!changed && previous === count) return false
      partial.clearRect(0, 0, board.side, board.side)
      partial.drawImage(ink.canvas, 0, 0)
      drawAction(partial, board, actions[index], count)
      source = partial.canvas
    }
    composite(output, board, source)
    return true
  }
}

export const holdMs = 3000
export type FrameRate = 30 | 60

export async function encodeReplay(
  board: Template,
  actions: Action[],
  seconds: number,
  fps: FrameRate,
  signal: AbortSignal,
  progress: (percent: number) => void
) {
  const config = {
    width: board.size,
    height: board.size,
    quality: QUALITY_HIGH,
    frameRate: fps,
  }
  const mp4 = await canEncodeVideo("avc", config)
  if (!mp4 && !(await canEncodeVideo("vp9", config))) return null
  signal.throwIfAborted()
  const target = new BufferTarget()
  const output = new Output({
    format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(),
    target,
  })
  const ctx = layer(board.size)
  const video = new CanvasSource(ctx.canvas, {
    codec: mp4 ? "avc" : "vp9",
    quality: QUALITY_HIGH,
  })
  output.addVideoTrack(video, { frameRate: fps })
  const draw = createReplay(board, actions, ctx)
  const drawFrames = seconds * fps
  const frames = drawFrames + (holdMs * fps) / 1000
  try {
    await output.start()
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted()
      if (i <= drawFrames) draw(i / drawFrames)
      // Keep the hold at the same constant frame rate without repainting it.
      await video.add(i / fps, 1 / fps)
      if (i % 5 === 0) progress(Math.floor((100 * i) / frames))
    }
    await output.finalize()
    return new Blob([target.buffer!], {
      type: mp4 ? "video/mp4" : "video/webm",
    })
  } finally {
    if (output.state !== "finalized") await output.cancel()
  }
}
