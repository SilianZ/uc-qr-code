import { useLayoutEffect, useRef, useState } from "react"
import { Check, Download, Pause, Play, RotateCcw } from "lucide-react"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  createReplay,
  encodeReplay,
  holdMs,
  type Action,
  type FrameRate,
} from "@/lib/drawing-replay"
import type { Template } from "@/lib/qr-board"

function timecode(seconds: number) {
  return `0:${String(Math.floor(seconds)).padStart(2, "0")}`
}

export function DrawingAnimation({
  board,
  actions,
  verified,
}: {
  board: Template
  actions: Action[]
  verified: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const job = useRef<AbortController | null>(null)
  const [seconds, setSeconds] = useState(5)
  const [fps, setFps] = useState<FrameRate>(60)
  const [position, setPosition] = useState(0)
  const total = seconds + holdMs / 1000
  const [playing, setPlaying] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState("")
  const elapsed = useRef(0)
  const draw = useRef<((fraction: number) => boolean) | null>(null)
  const start = useRef(0)

  // The renderer commits finished strokes incrementally. Rewind only when
  // seeking backward; the scan hold needs no additional canvas work.
  function seek(next: number) {
    if (!draw.current || (next < seconds && next < elapsed.current)) {
      draw.current = createReplay(
        board,
        actions,
        canvas.current!.getContext("2d")!
      )
    }
    if (next <= seconds || elapsed.current < seconds) {
      draw.current(Math.min(1, next / seconds))
    }
    elapsed.current = next
    setPosition(Math.floor(next * 10) / 10)
  }

  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext("2d")!
    draw.current = createReplay(board, actions, ctx)
    draw.current(0)
    return () => job.current?.abort()
  }, [board, actions])

  useLayoutEffect(() => {
    if (!playing) return
    start.current = performance.now() - elapsed.current * 1000
    let frame: number
    function tick(now: number) {
      const next = Math.max(
        elapsed.current,
        Math.min(total, (now - start.current) / 1000)
      )
      if (elapsed.current < seconds) draw.current!(Math.min(1, next / seconds))
      elapsed.current = next
      setPosition(Math.floor(next * 10) / 10)
      if (next >= total) setPlaying(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, seconds, total, board, actions])

  async function download() {
    const controller = new AbortController()
    job.current = controller
    setError("")
    setProgress(0)
    try {
      const blob = await encodeReplay(
        board,
        actions,
        seconds,
        fps,
        controller.signal,
        setProgress
      )
      if (controller.signal.aborted) return
      if (!blob) {
        setError(
          fps === 60
            ? "60 fps is unavailable in this browser. Try 30 fps."
            : "Video encoding is unavailable in this browser. Try a current browser with WebCodecs support."
        )
        return
      }
      const link = document.createElement("a")
      link.href = URL.createObjectURL(blob)
      link.download =
        blob.type === "video/mp4" ? "qr-drawing.mp4" : "qr-drawing.webm"
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 0)
    } catch {
      if (!controller.signal.aborted)
        setError("Couldn’t generate the video. Try a shorter duration.")
    } finally {
      job.current = null
      setProgress(null)
    }
  }

  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-10">
      <section
        aria-label="Video preview"
        className="flex w-full max-w-[max(16rem,calc(100svh-31rem))] min-w-0 flex-col gap-3 justify-self-center lg:max-w-[max(22rem,calc(100svh-14rem))]"
      >
        <canvas
          ref={canvas}
          aria-label="Drawing animation"
          width={board.size}
          height={board.size}
          className="aspect-square w-full rounded-xl ring-1 ring-border"
        />
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="outline"
              aria-label={playing ? "Pause" : "Play"}
              onClick={() => {
                if (elapsed.current >= total) seek(0)
                setPlaying(!playing)
              }}
            >
              {playing ? <Pause /> : <Play />}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Restart animation"
              onClick={() => {
                seek(0)
                start.current = performance.now()
                setPlaying(true)
              }}
            >
              <RotateCcw />
            </Button>
          </div>
          <span id="playback-position" className="sr-only">
            Playback position
          </span>
          <Slider
            className="min-w-0 flex-1"
            aria-labelledby="playback-position"
            min={0}
            max={total}
            step={0.1}
            value={[position]}
            onValueChange={(v) => {
              setPlaying(false)
              seek(typeof v === "number" ? v : v[0])
            }}
          />
          <span className="min-w-16 shrink-0 text-right text-xs">
            {timecode(position)}{" "}
            <span className="text-muted-foreground">/ {timecode(total)}</span>
          </span>
        </div>
      </section>
      <Card className="max-sm:[--card-spacing:--spacing(3)]">
        <CardHeader>
          <CardTitle>Video settings</CardTitle>
          <CardDescription>
            {board.size} × {board.size} px · {total} seconds
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:gap-5">
          <Separator />
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span id="duration" className="font-medium">
                Drawing duration
              </span>
              <output>{seconds}s</output>
            </div>
            <Slider
              aria-labelledby="duration"
              disabled={progress !== null}
              min={1}
              max={12}
              value={[seconds]}
              onValueChange={(v) => {
                const next = typeof v === "number" ? v : v[0]
                elapsed.current =
                  elapsed.current >= seconds
                    ? next + (elapsed.current - seconds)
                    : (elapsed.current * next) / seconds
                setPosition(Math.floor(elapsed.current * 10) / 10)
                setSeconds(next)
              }}
            />
            <p className="text-xs text-muted-foreground">
              The final frame stays visible for {holdMs / 1000} seconds.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <span id="frame-rate" className="font-medium">
              Frame rate
            </span>
            <ToggleGroup
              aria-labelledby="frame-rate"
              className="w-full"
              variant="outline"
              spacing={0}
              disabled={progress !== null}
              value={[String(fps)]}
              onValueChange={([value]) => {
                if (!value) return
                setFps(value === "60" ? 60 : 30)
                setError("")
              }}
            >
              {([30, 60] as const).map((rate) => (
                <ToggleGroupItem
                  key={rate}
                  className="flex-1"
                  value={String(rate)}
                >
                  {fps === rate && <Check aria-hidden />}
                  {rate} fps
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          {!verified && (
            <p className="text-sm text-muted-foreground">
              Download is available once your drawing scans.
            </p>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </CardContent>
        <CardFooter>
          {progress === null ? (
            <Button className="w-full" disabled={!verified} onClick={download}>
              <Download data-icon="inline-start" />
              Download video
            </Button>
          ) : (
            <Button
              className="w-full"
              variant="outline"
              onClick={() => job.current?.abort()}
            >
              Cancel export · {progress}%
            </Button>
          )}
        </CardFooter>
      </Card>
    </div>
  )
}
