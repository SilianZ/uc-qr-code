import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react"
import {
  Check,
  CircleCheck,
  Download,
  Ellipsis,
  Eraser,
  WandSparkles,
  Highlighter,
  Link2,
  Clapperboard,
  Pencil,
  QrCode,
  Redo2,
  Trash2,
  Undo2,
} from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { BrushColor } from "@/components/brush-color"
import { DrawingAnimation } from "@/components/drawing-animation"
import { ThemeToggle } from "@/components/theme-provider"
import { drawAction, type Action } from "@/lib/drawing-replay"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Card,
  CardHeader,
  CardContent,
  CardFooter,
  CardTitle,
  CardDescription,
} from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  settlePath,
  touchUp,
  painter,
  type Stroke,
  type Tool,
} from "@/lib/brush"
import {
  drawPaper,
  inspectInk,
  placement,
  type Progress,
} from "@/lib/qr-guides"
import {
  checkScan,
  composite,
  layer,
  type Point,
  type Template,
} from "@/lib/qr-board"
import { cn } from "@/lib/utils"

type Scan =
  | "Draw to start"
  | "In progress"
  | "Scan passed"
  | "Full size only"
  | "Checking…"
  | "Not readable"
  | "Scan check unavailable"
const tools = [
  ["pen", Pencil, "Pen", "1"],
  ["marker", Highlighter, "Marker", "2"],
  ["dots", Ellipsis, "Dots", "3"],
  ["eraser", Eraser, "Eraser", "4"],
] as const
const colors = {
  Black: "#101014",
  Navy: "#2555be",
  Violet: "#783be5",
  Raspberry: "#db215f",
  Teal: "#008878",
  Amber: "#e67b00",
}
type Gesture = {
  id: number
  stroke: Stroke
  changed: boolean
  sample: (point: Point) => boolean
  render: (points: Point[], from?: Point[], amount?: number) => void
}

export function PaintBoard({
  board,
  onChangeUrl,
}: {
  board: Template
  onChangeUrl: () => void
}) {
  const { url, size, side, cell } = board
  const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"
  const [ink] = useState(() => layer(side))
  const [base] = useState(() => layer(side))
  const settling = useRef<(() => void) | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const paper = useRef<HTMLCanvasElement>(null)
  const cursor = useRef<HTMLSpanElement>(null)
  const [view, setView] = useState("draw")
  const [animation, setAnimation] = useState<Action[] | null>(null)
  const [guides, setGuides] = useState(true)
  const hint = useRef<HTMLSpanElement>(null)
  const loupe = useRef<HTMLCanvasElement>(null)
  const [progress, setProgress] = useState<Progress>(() => ({
    missed: board.targets.filter((t) => t.dark),
    crossed: [],
  }))
  const [tool, setTool] = useState<Tool>("pen")
  const [color, setColor] = useState(colors.Black)
  const [width, setWidth] = useState(() => Math.round(cell * 0.33))
  const [drawing, setDrawing] = useState(false)
  const history = useRef<Action[]>([])
  const [index, setIndex] = useState(0)
  const [length, setLength] = useState(0)
  const [canClear, setCanClear] = useState(false)
  const active = useRef<Gesture | null>(null)
  const frame = useRef(0)
  const timer = useRef(0)
  const [scan, setScan] = useState<Scan>("Draw to start")
  const [exportFailed, setExportFailed] = useState(false)
  const verified =
    !drawing && (scan === "Scan passed" || scan === "Full size only")
  const failed = scan === "Not readable" || scan === "Scan check unavailable"

  useLayoutEffect(() => {
    composite(canvas.current!.getContext("2d")!, board, ink.canvas)
    return () => {
      cancelAnimationFrame(frame.current)
      clearTimeout(timer.current)
    }
  }, [ink, board])

  useLayoutEffect(() => {
    drawPaper(paper.current!, board, ink.canvas, guides ? progress : null)
  }, [board, ink, guides, progress])

  function changeView(next: string) {
    if (drawing || next === view) return
    settling.current?.()
    if (next === "animate") {
      const actions = history.current
      const start = actions.lastIndexOf("clear", index - 1) + 1
      setAnimation(actions.slice(start, index))
    } else setAnimation(null)
    setView(next)
  }

  function flush() {
    frame.current = 0
    drawPaper(paper.current!, board, ink.canvas, guides ? progress : null)
  }

  function invalidate() {
    clearTimeout(timer.current)
    setScan("Checking…")
    setExportFailed(false)
  }

  function rescan(hasInk: boolean) {
    settling.current = null
    invalidate()
    cancelAnimationFrame(frame.current)
    frame.current = 0
    composite(canvas.current!.getContext("2d")!, board, ink.canvas)
    const next = inspectInk(ink, board)
    setProgress(next)
    if (!hasInk) return setScan("Draw to start")
    timer.current = window.setTimeout(() => {
      try {
        if (!checkScan(canvas.current!, url)) {
          setScan(
            next.missed.length || next.crossed.length
              ? "In progress"
              : "Not readable"
          )
          return
        }
        const small = layer(Math.max(320, (board.modules.size + 8) * 8))
        small.imageSmoothingQuality = "high"
        small.drawImage(
          canvas.current!,
          0,
          0,
          small.canvas.width,
          small.canvas.height
        )
        setScan(checkScan(small.canvas, url) ? "Scan passed" : "Full size only")
      } catch {
        setScan("Scan check unavailable")
      }
    }, 150)
  }

  function download() {
    if (!verified || active.current) return
    setExportFailed(false)
    try {
      canvas.current!.toBlob((blob) => {
        if (!blob) return setExportFailed(true)
        const link = document.createElement("a")
        link.download = "qr-art.png"
        link.href = URL.createObjectURL(blob)
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 0)
      }, "image/png")
    } catch {
      setExportFailed(true)
    }
  }

  function selectColor(next: string) {
    setColor(next)
    if (tool === "eraser") setTool("pen")
  }

  function record(action: Action) {
    history.current.length = index
    history.current.push(action)
    setIndex(index + 1)
    setLength(index + 1)
    setCanClear(action !== "clear")
  }

  function commit(action: Action) {
    record(action)
    rescan(action !== "clear")
  }

  function replay(next: number) {
    ink.clearRect(0, 0, side, side)
    const actions = history.current
    const start = next ? actions.lastIndexOf("clear", next - 1) + 1 : 0
    for (let i = start; i < next; i++) {
      drawAction(ink, board, actions[i])
    }
    setIndex(next)
    setCanClear(next > start)
    rescan(next > start)
  }

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      active.current ||
      view !== "draw" ||
      paper.current?.closest("[hidden]")
    )
      return

    const target = event.target
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.closest(
          "input, textarea, select, [role=textbox], [data-slot=popover-content]"
        ))
    )
      return

    const key = event.key.toLowerCase()
    if (event.ctrlKey || event.metaKey) {
      if (key !== "z" && !(key === "y" && !event.shiftKey)) return
      event.preventDefault()
      const next = index + (event.shiftKey || key === "y" ? 1 : -1)
      if (next >= 0 && next <= length) replay(next)
      return
    }

    if (event.shiftKey || event.repeat) return
    const brush = tools.find(([, , , shortcut]) => shortcut === key)
    if (!brush) return
    event.preventDefault()
    setTool(brush[0])
    hint.current!.hidden = true
  })

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      handleShortcut(event)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const gesture = active.current
    if (!event.isPrimary || (gesture && gesture.id !== event.pointerId)) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const point = { x: (x * side) / rect.width, y: (y * side) / rect.height }
    const pointer = cursor.current!
    pointer.hidden = event.pointerType === "touch"
    pointer.style.left = `${x}px`
    pointer.style.top = `${y}px`
    const message = guides
      ? placement(point, board, { tool, color, width })
      : ""
    const label = hint.current!
    const lens = loupe.current!
    const touch = event.pointerType === "touch"
    const ok = message === "Cover dot" || message === "Erase here"
    const feedbackColor = !message ? "#262630" : ok ? "#087854" : "#b6163b"
    // Keep the sample under a fingertip visible without zooming the page.
    lens.hidden = !touch
    if (touch) {
      const ctx = lens.getContext("2d")!
      const span = cell * 3
      const mid = lens.width / 2
      lens.style.left = `clamp(44px, ${x}px, 100% - 44px)`
      lens.style.top = `${y < 130 ? y + 40 : y - 130}px`
      lens.style.borderColor = feedbackColor
      ctx.fillStyle = "white"
      ctx.fillRect(0, 0, lens.width, lens.height)
      ctx.drawImage(
        event.currentTarget,
        point.x - span / 2,
        point.y - span / 2,
        span,
        span,
        0,
        0,
        lens.width,
        lens.height
      )
      ctx.beginPath()
      ctx.arc(mid, mid, Math.max(4, (width * mid) / span), 0, 2 * Math.PI)
      ctx.strokeStyle = feedbackColor
      ctx.lineWidth = 4
      ctx.stroke()
    }
    label.hidden = !message || touch
    if (message && !touch) {
      label.style.backgroundColor = feedbackColor
      label.style.left = `clamp(50px, ${x}px, 100% - 50px)`
      label.style.top = `${y < 55 ? y + 28 : y - 48}px`
      if (label.textContent !== message) label.textContent = message
    }
    if (gesture) {
      // Browsers can batch an entire bend of a fast handwritten stroke.
      const samples = event.nativeEvent.getCoalescedEvents?.()
      if (samples && samples.length > 1) {
        for (let i = 0; i < samples.length - 1; i++) {
          const sample = {
            x: ((samples[i].clientX - rect.left) * side) / rect.width,
            y: ((samples[i].clientY - rect.top) * side) / rect.height,
          }
          gesture.stroke.points.push(sample)
          gesture.sample(sample)
        }
      }
      gesture.stroke.points.push(point)
      if (!gesture.sample(point)) return
      if (!gesture.changed) invalidate()
      gesture.changed = true
      if (!frame.current) frame.current = requestAnimationFrame(flush)
    }
  }

  function begin(event: PointerEvent<HTMLCanvasElement>) {
    if (!event.isPrimary || event.button !== 0 || active.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    settling.current?.()
    if (tool !== "eraser") {
      base.clearRect(0, 0, side, side)
      base.drawImage(ink.canvas, 0, 0)
    }
    const stroke: Stroke = { tool, color, width, points: [] }
    active.current = {
      id: event.pointerId,
      stroke,
      changed: false,
      ...painter(ink, stroke, board),
    }
    setDrawing(true)
    move(event)
  }

  function settle(gesture: Gesture) {
    const { stroke, render } = gesture
    const { raw, aligned, moved } = settlePath(stroke, board)
    record({ ...stroke, points: aligned })
    cancelAnimationFrame(frame.current)

    // Restore just the pre-stroke ink for each frame. Intermediate shapes
    // never become history entries or inputs to the scan check.
    function restore() {
      ink.clearRect(0, 0, side, side)
      ink.drawImage(base.canvas, 0, 0)
    }
    function complete() {
      restore()
      render(aligned)
      rescan(true)
    }
    if (
      !moved ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      complete()
      return
    }

    flush()
    settling.current = complete
    const start = performance.now()
    function tick(now: number) {
      const t = Math.max(0, (now - start) / 220)
      if (t >= 1) {
        complete()
        return
      }
      restore()
      render(aligned, raw, t * t * (3 - 2 * t))
      flush()
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }

  function toggleGuides(checked: boolean) {
    settling.current?.()
    setGuides(checked)
  }

  function finish(event: PointerEvent<HTMLCanvasElement>) {
    const gesture = active.current
    if (!gesture || gesture.id !== event.pointerId) return
    if (event.type === "pointerup") move(event)
    active.current = null
    cursor.current!.hidden = true
    hint.current!.hidden = true
    loupe.current!.hidden = true
    setDrawing(false)
    if (!gesture.changed) return
    if (gesture.stroke.tool === "eraser") commit(gesture.stroke)
    else settle(gesture)
  }

  const status = (
    <Badge
      role="status"
      aria-live="polite"
      variant={failed ? "destructive" : "secondary"}
    >
      {scan === "Scan passed" && <CircleCheck data-icon="inline-start" />}
      {scan}
    </Badge>
  )
  const feedback =
    failed || exportFailed ? (
      <Alert variant="destructive">
        <AlertDescription>
          {exportFailed
            ? "Couldn’t export the PNG. Try again."
            : failed && scan === "Not readable"
              ? "The centers match, but the QR still won’t scan. Thicken thin strokes or erase ink near the corners."
              : "Can’t check this code. Make an edit to try again."}
        </AlertDescription>
      </Alert>
    ) : null

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <QrCode className="size-6" />
          <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">
            QR Studio
          </span>
        </h1>
        <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <Link2 className="hidden size-4 shrink-0 sm:block" />
          <span className="max-w-md truncate" title={url}>
            {url}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={drawing}
            onClick={() => {
              if (animation) changeView("draw")
              onChangeUrl()
            }}
          >
            Change URL
          </Button>
          <ThemeToggle />
        </div>
      </header>
      <Tabs
        value={view}
        onValueChange={(next) => changeView(String(next))}
        className="gap-5"
      >
        <div>
          <div className="flex items-center justify-between">
            <TabsList
              variant="line"
              aria-label="QR studio"
              className="w-full sm:w-auto sm:gap-4"
            >
              <TabsTrigger value="draw">
                <Pencil />
                Draw
              </TabsTrigger>
              <TabsTrigger value="preview">
                <QrCode />
                Preview
              </TabsTrigger>
              <TabsTrigger value="animate" disabled={!canClear}>
                <Clapperboard />
                Animate
              </TabsTrigger>
            </TabsList>
            <div className="hidden sm:block">{status}</div>
          </div>
          <Separator />
        </div>
        <TabsContent
          value="draw"
          keepMounted
          className={cn(view !== "draw" && "hidden")}
        >
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-10">
            <section className="flex min-w-0 flex-col gap-3">
              <div
                className="flex items-center justify-between gap-2 text-xs sm:text-sm"
                aria-label="Drawing instructions"
              >
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-black ring-1 ring-muted-foreground" />
                  {progress.missed.length === 0
                    ? "All dots covered"
                    : `Cover ${progress.missed.length} black ${progress.missed.length === 1 ? "dot" : "dots"}`}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full border border-destructive" />
                  {progress.crossed.length ? (
                    <strong className="text-destructive">
                      Erase {progress.crossed.length}{" "}
                      {progress.crossed.length === 1 ? "cross" : "crosses"}
                    </strong>
                  ) : (
                    "Avoid red circles"
                  )}
                </span>
              </div>
              <div className="relative mx-auto aspect-square w-full overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-border">
                <div className="absolute inset-[5%]">
                  <canvas
                    ref={paper}
                    width={side}
                    height={side}
                    aria-label="Drawing canvas"
                    className="size-full cursor-none touch-none"
                    onPointerDown={begin}
                    onPointerMove={move}
                    onPointerUp={finish}
                    onPointerCancel={finish}
                    onLostPointerCapture={finish}
                    onPointerLeave={() => {
                      cursor.current!.hidden = true
                      hint.current!.hidden = true
                    }}
                  />
                  <canvas
                    ref={loupe}
                    aria-hidden
                    hidden
                    width={176}
                    height={176}
                    className="pointer-events-none absolute size-[88px] -translate-x-1/2 rounded-full border-2 shadow-lg"
                  />
                  <span
                    ref={hint}
                    hidden
                    className="pointer-events-none absolute -translate-x-1/2 rounded-md px-2 py-1 text-xs whitespace-nowrap text-white shadow-sm"
                  />
                  <span
                    ref={cursor}
                    hidden
                    className={cn(
                      "pointer-events-none absolute aspect-square min-w-1 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white ring-1 ring-black",
                      tool === "marker" && "scale-y-50 rotate-45"
                    )}
                    style={{
                      width: `${(100 * width) / side}%`,
                      backgroundColor: tool === "eraser" ? "white" : color,
                    }}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-keyshortcuts="Control+Z Meta+Z"
                    disabled={drawing || !index}
                    onClick={() => replay(index - 1)}
                  >
                    <Undo2 data-icon="inline-start" />
                    Undo
                    <KbdGroup aria-hidden className="hidden sm:inline-flex">
                      <Kbd>{modifier}</Kbd>
                      <Kbd>Z</Kbd>
                    </KbdGroup>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y Meta+Y"
                    disabled={drawing || index === length}
                    onClick={() => replay(index + 1)}
                  >
                    <Redo2 data-icon="inline-start" />
                    Redo
                    <KbdGroup aria-hidden className="hidden sm:inline-flex">
                      <Kbd>{modifier}</Kbd>
                      <Kbd>Shift</Kbd>
                      <Kbd>Z</Kbd>
                    </KbdGroup>
                  </Button>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={drawing || !canClear}
                  onClick={() => {
                    ink.clearRect(0, 0, side, side)
                    commit("clear")
                  }}
                >
                  <Trash2 data-icon="inline-start" />
                  Clear drawing
                </Button>
              </div>
            </section>
            <Card>
              <CardHeader>
                <CardTitle>Brush</CardTitle>
              </CardHeader>
              <CardContent
                aria-label="Brush settings"
                className="flex flex-col gap-5"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6 lg:flex-col lg:items-stretch lg:gap-3">
                  <ToggleGroup
                    aria-label="Tool"
                    disabled={drawing}
                    variant="outline"
                    spacing={1}
                    className="w-full sm:w-auto lg:w-full"
                    value={[tool]}
                    onValueChange={(values) => {
                      if (values.length) setTool(values[0] as Tool)
                    }}
                  >
                    {tools.map(([value, Icon, label, shortcut]) => (
                      <ToggleGroupItem
                        key={value}
                        value={value}
                        aria-keyshortcuts={shortcut}
                        className="h-14 flex-1 flex-col gap-1 px-1"
                      >
                        <span className="flex items-center gap-1">
                          <Icon data-icon="inline-start" />
                          <Kbd aria-hidden className="hidden sm:inline-flex">
                            {shortcut}
                          </Kbd>
                        </span>
                        {label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                  <div className="flex flex-1 flex-col gap-2 text-sm">
                    <div className="flex items-center justify-between">
                      <span id="width-label">Width</span>
                      <output className="text-muted-foreground">
                        {width} px
                      </output>
                    </div>
                    <Slider
                      disabled={drawing}
                      aria-labelledby="width-label"
                      min={1}
                      max={Math.round(cell * 1.5)}
                      value={[width]}
                      onValueChange={(v) =>
                        setWidth(typeof v === "number" ? v : v[0])
                      }
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <ToggleGroup
                    aria-label="Color"
                    className="flex-1 justify-between"
                    disabled={drawing}
                    spacing={1}
                    value={[color]}
                    onValueChange={(values) => {
                      if (values.length) selectColor(values[0])
                    }}
                  >
                    {Object.entries(colors).map(([name, hex]) => (
                      <ToggleGroupItem
                        key={name}
                        aria-label={name}
                        title={name}
                        value={hex}
                        className="size-9 rounded-full p-0 transition-none aria-pressed:ring-1 aria-pressed:ring-foreground max-[370px]:size-8"
                      >
                        <span
                          className="grid size-7 shrink-0 place-items-center rounded-full text-white ring-1 ring-foreground/20 ring-inset"
                          style={{ backgroundColor: hex }}
                        >
                          {color === hex && <Check aria-hidden />}
                        </span>
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                  <BrushColor
                    color={color}
                    custom={!Object.values(colors).includes(color)}
                    disabled={drawing}
                    onSelect={selectColor}
                  />
                </div>
                <Separator />
                <label className="flex items-center justify-between gap-2 text-sm">
                  Show guides
                  <Switch
                    checked={guides}
                    onCheckedChange={toggleGuides}
                    disabled={drawing}
                  />
                </label>
                <p className="text-sm text-muted-foreground">
                  Lift your pen to smooth the stroke and bend it around red
                  circles.
                </p>
                <div className="sm:hidden">{status}</div>
                {scan === "Not readable" || scan === "Scan check unavailable"
                  ? feedback
                  : null}
              </CardContent>
              <CardFooter>
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={
                    drawing ||
                    scan === "Checking…" ||
                    (!progress.missed.length && !progress.crossed.length)
                  }
                  onClick={() => {
                    const fixes = progress.missed.concat(progress.crossed)
                    touchUp(ink, cell, fixes)
                    commit({ fixes })
                  }}
                >
                  <WandSparkles data-icon="inline-start" />
                  Fix missed dots &amp; crossings
                </Button>
              </CardFooter>
            </Card>
          </div>
        </TabsContent>
        <TabsContent
          value="preview"
          keepMounted
          className={cn(view !== "preview" && "hidden")}
        >
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-10">
            <canvas
              ref={canvas}
              width={size}
              height={size}
              aria-label="QR code"
              className="aspect-square w-full rounded-xl ring-1 ring-border"
            />
            <Card>
              <CardHeader>
                <CardTitle>QR image</CardTitle>
                <CardDescription>
                  {size} × {size} px · PNG
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="sm:hidden">{status}</div>
                {feedback}
                {scan === "Full size only" ? (
                  <Alert>
                    <AlertDescription>
                      The PNG scans at full size, but the smaller test failed.
                      Check it on your phone before sharing.
                    </AlertDescription>
                  </Alert>
                ) : (
                  !failed && (
                    <p className="text-muted-foreground">
                      {verified
                        ? "Test with your phone before printing."
                        : scan === "Checking…"
                          ? "Checking the finished drawing…"
                          : "Return to Draw to cover the remaining dots before downloading."}
                    </p>
                  )
                )}
              </CardContent>
              <CardFooter>
                <Button
                  className="w-full"
                  disabled={!verified}
                  onClick={download}
                >
                  <Download data-icon="inline-start" />
                  Download PNG
                </Button>
              </CardFooter>
            </Card>
          </div>
        </TabsContent>
        <TabsContent value="animate">
          {animation && (
            <DrawingAnimation
              board={board}
              actions={animation}
              verified={verified}
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
