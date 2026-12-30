import Image from "next/image"
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react"
import {
  Check,
  CircleCheck,
  ChevronDown,
  Download,
  Shuffle,
  Ellipsis,
  Eraser,
  WandSparkles,
  Highlighter,
  Hand,
  Minus,
  Plus,
  Grid2X2,
  MoveHorizontal,
  PanelBottomClose,
  PanelBottomOpen,
  SquarePen,
  Clapperboard,
  Pencil,
  QrCode,
  Redo2,
  Trash2,
  Undo2,
} from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Progress as CoverageBar } from "@/components/ui/progress"
import { toast, Toaster } from "@/components/ui/toast"
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverDescription,
} from "@/components/ui/popover"
import { Button, buttonVariants } from "@/components/ui/button"
import { BrushColor } from "@/components/brush-color"
import { Hint } from "@/components/hint"
import { DrawingAnimation } from "@/components/drawing-animation"
import { ThemeToggle } from "@/components/theme-provider"
import { drawAction, type Action } from "@/lib/drawing-replay"
import { useBoardZoom } from "@/hooks/use-board-zoom"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Field, FieldLabel } from "@/components/ui/field"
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
  createPaperRenderer,
  type Transition,
  inspectInk,
  placement,
  type Progress,
} from "@/lib/qr-guides"
import {
  scanArtwork,
  composite,
  layer,
  type Point,
  type Template,
} from "@/lib/qr-board"
import { shuffleLettering, type Artwork } from "@/lib/qr-lettering"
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

function UrlDataMark() {
  return (
    <svg aria-hidden width="14" height="14" viewBox="0 0 14 14">
      <rect
        x="1"
        y="1"
        width="12"
        height="12"
        rx="2"
        fill="#bef4e3"
        stroke="#299c80"
      />
    </svg>
  )
}

type Gesture = {
  id: number
  pointerType: string
  stroke: Stroke
  changed: boolean
  sample: (point: Point) => boolean
  render: (points: Point[], from?: Point[], amount?: number) => void
}

export function PaintBoard({
  board: template,
  art,
  onChangeUrl,
  showIntro,
  dismissIntro,
}: {
  board: Template
  art: Artwork | null
  onChangeUrl: () => void
  showIntro: boolean
  dismissIntro: () => void
}) {
  const [board, setBoard] = useState(template)
  const { url, size, side, cell } = board
  const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"
  const [ink] = useState(() => {
    const ctx = layer(side)
    if (art) drawAction(ctx, board, art.lettering)
    return ctx
  })
  const [base] = useState(() => layer(side))
  const drawPaper = useMemo(() => createPaperRenderer(board), [board])
  const transition = useRef<Transition | null>(null)
  const settling = useRef<(() => void) | null>(null)
  const [output] = useState(() => layer(size))
  const [preview, setPreview] = useState<{
    progress: Progress
    url: string
  } | null>(null)
  const paper = useRef<HTMLCanvasElement>(null)
  const cursor = useRef<HTMLSpanElement>(null)
  const [view, setView] = useState(art ? "preview" : "draw")
  const [animation, setAnimation] = useState<Action[] | null>(null)
  const [guides, setGuides] = useState(true)
  const hint = useRef<HTMLSpanElement>(null)
  const loupe = useRef<HTMLCanvasElement>(null)
  const [dots] = useState(() => board.targets.filter((t) => t.dark))
  const [progress, setProgress] = useState<Progress>(() =>
    art ? inspectInk(ink, board) : { missed: dots, crossed: [] }
  )
  const [tool, setTool] = useState<Tool>("pen")
  const [color, setColor] = useState(colors.Black)
  const [width, setWidth] = useState(() => Math.round(cell * 0.33))
  const [drawing, setDrawing] = useState(false)
  const zoom = useBoardZoom(paper, drawing)
  const zoomPercent = Math.round(zoom.scale * 100)
  const { viewport } = zoom
  const toolbar = useRef<HTMLDivElement>(null)
  const [showPayload, setShowPayload] = useState(true)
  const [guideOpen, setGuideOpen] = useState(false)
  const [repairOpen, setRepairOpen] = useState(false)
  const [toolsVisible, setToolsVisible] = useState(true)
  const history = useRef<Action[]>(art ? [art.lettering] : [])
  const [index, setIndex] = useState(art ? 1 : 0)
  const [length, setLength] = useState(art ? 1 : 0)
  const [canClear, setCanClear] = useState(!!art)
  const [hasLettering, setHasLettering] = useState(!!art)
  const active = useRef<Gesture | null>(null)
  const frame = useRef(0)
  const timer = useRef(0)
  const [scan, setScan] = useState<Scan>(art?.scan ?? "Draw to start")
  const [exportFailed, setExportFailed] = useState(false)
  const verified =
    !drawing && (scan === "Scan passed" || scan === "Full size only")
  const failed = scan === "Not readable" || scan === "Scan check unavailable"
  const covered = dots.length - progress.missed.length
  const readable = useRef(!!art)
  const successToast = useRef<string | null>(null)

  useLayoutEffect(() => {
    composite(output, template, ink.canvas)
    return () => {
      cancelAnimationFrame(frame.current)
      clearTimeout(timer.current)
    }
  }, [ink, template, output])

  const previewUrl = preview?.progress === progress ? preview.url : undefined
  useEffect(() => {
    if (view !== "preview" || previewUrl) return
    let cancelled = false
    output.canvas.toBlob((blob) => {
      if (cancelled) return
      if (!blob) return setExportFailed(true)
      setPreview({ progress, url: URL.createObjectURL(blob) })
    }, "image/png")
    return () => {
      cancelled = true
    }
  }, [output, progress, view, previewUrl])

  useEffect(() => {
    if (previewUrl) return () => URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const redraw = useRef<() => void>(() => {})
  useLayoutEffect(() => {
    redraw.current = () => {
      if (!viewport.current.edge) return
      drawPaper(
        paper.current!,
        ink.canvas,
        guides ? progress : null,
        zoom.view,
        Math.round(viewport.current.height * window.devicePixelRatio),
        Math.round(viewport.current.edge * window.devicePixelRatio),
        history.current,
        index,
        showPayload,
        active.current?.stroke,
        transition.current ?? undefined
      )
    }
    redraw.current()
  }, [
    drawPaper,
    ink,
    guides,
    progress,
    zoom.view,
    index,
    showPayload,
    viewport,
  ])

  useLayoutEffect(() => {
    const canvas = paper.current!
    function resize() {
      const rect = canvas.getBoundingClientRect()
      const width = Math.round(rect.width * window.devicePixelRatio)
      const height = Math.round(rect.height * window.devicePixelRatio)
      if (!width || !height) return
      // Fit between the navigation and the floating dock. Only the camera
      // uses this space; the backing surface still spans the entire drawer.
      const dock = toolbar.current!.getBoundingClientRect()
      const available = dock.height ? dock.top - rect.top : rect.height
      const shortest = Math.min(rect.width, available)
      const edge = shortest - Math.min(32, shortest * 0.1)
      if (
        canvas.width === width &&
        canvas.height === height &&
        viewport.current.height === available &&
        viewport.current.edge === edge
      )
        return
      viewport.current = { height: available, edge }
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      redraw.current()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    observer.observe(toolbar.current!)
    window.addEventListener("resize", resize)
    resize()
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", resize)
    }
  }, [viewport])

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
    redraw.current()
  }

  function invalidate() {
    clearTimeout(timer.current)
    if (successToast.current) {
      toast.close(successToast.current)
      successToast.current = null
    }
    setScan("Checking…")
    setExportFailed(false)
  }

  function rescan(hasInk: boolean, target = board) {
    settling.current = null
    transition.current = null
    invalidate()
    cancelAnimationFrame(frame.current)
    frame.current = 0
    composite(output, target, ink.canvas)
    const next = inspectInk(ink, target)
    setProgress(next)
    if (!hasInk) {
      readable.current = false
      return setScan("Draw to start")
    }
    timer.current = window.setTimeout(() => {
      try {
        const result = scanArtwork(output.canvas, target)
        if (!result) {
          readable.current = false
          setScan(
            next.missed.length || next.crossed.length
              ? "In progress"
              : "Not readable"
          )
          return
        }
        const smallPassed = result === "Scan passed"
        setScan(result)
        if (!readable.current) {
          successToast.current = toast.add({
            type: "success",
            title: smallPassed
              ? "Your QR code scans!"
              : "Your QR code scans at full size",
            description: smallPassed
              ? "Open Preview to download the PNG."
              : "Keep it large and test it on your phone.",
          })
        }
        readable.current = true
      } catch {
        readable.current = false
        setScan("Scan check unavailable")
      }
    }, 150)
  }

  function changeMarkers(sketch: boolean) {
    const next = sketch
      ? { ...template, markers: template.sketchMarkers }
      : template
    setBoard(next)
    rescan(canClear, next)
  }

  function shuffle() {
    const actions = history.current
    const first = actions[0]
    if (first === "clear" || !("outline" in first)) return
    const candidate = layer(size)
    // Try on the scratch layer so a failed scan never replaces the preview.
    for (let attempt = 1; attempt <= 4; attempt++) {
      const next = shuffleLettering(base, board, first, attempt)
      for (let i = 1; i < index; i++) drawAction(base, board, actions[i])
      composite(candidate, board, base.canvas)
      const result = scanArtwork(candidate.canvas, board)
      if (!result || (scan === "Scan passed" && result !== "Scan passed"))
        continue
      actions[0] = next
      ink.clearRect(0, 0, side, side)
      ink.drawImage(base.canvas, 0, 0)
      output.drawImage(candidate.canvas, 0, 0)
      setScan(result)
      setProgress(inspectInk(ink, board))
      setExportFailed(false)
      return
    }
    toast.add({
      type: "error",
      title: "No readable variation found",
      description: "Your original drawing is unchanged.",
    })
  }

  function download() {
    if (!verified || active.current || !previewUrl) return
    const link = document.createElement("a")
    link.download = "qr-art.png"
    link.href = previewUrl
    link.click()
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
    if (!index || action === "clear")
      setHasLettering(action !== "clear" && "outline" in action)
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
    setHasLettering(
      next > 0 &&
        start === 0 &&
        actions[0] !== "clear" &&
        "outline" in actions[0]
    )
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

    if (event.repeat) return
    if (key === "+" || key === "=" || key === "-" || key === "h") {
      event.preventDefault()
      hidePointer()
      if (key === "h") {
        if (zoom.scale > 1) zoom.togglePan()
      } else zoom.zoom(key === "-" ? 1 / 1.5 : 1.5)
      return
    }
    if (event.shiftKey) return
    const brush = tools.find(([, , , shortcut]) => shortcut === key)
    if (!brush) return
    event.preventDefault()
    if (zoom.pan) zoom.togglePan()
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

  function hidePointer() {
    cursor.current!.hidden = true
    hint.current!.hidden = true
    loupe.current!.hidden = true
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const gesture = active.current
    if (gesture && gesture.id !== event.pointerId) return
    if (
      zoom.move(event) ||
      (!gesture && zoom.pan && event.pointerType !== "pen")
    )
      return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const { edge, height } = viewport.current
    const units = side / (edge * zoom.scale)
    const centerX = rect.left + rect.width / 2 + edge * zoom.view.x
    const centerY = rect.top + height / 2 + edge * zoom.view.y
    const toBoard = (sample: { clientX: number; clientY: number }) => ({
      x: side / 2 + (sample.clientX - centerX) * units,
      y: side / 2 + (sample.clientY - centerY) * units,
    })
    const point = toBoard(event)
    const pointer = cursor.current!
    pointer.hidden = event.pointerType === "touch"
    pointer.style.width = `${width / units}px`
    pointer.style.left = `${x}px`
    pointer.style.top = `${y}px`
    const message = guides
      ? placement(point, board, gesture?.stroke ?? { tool, color, width })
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
      const density = event.currentTarget.width / rect.width
      const span = Math.min(cell * 3, 60 * units)
      const sampleSize = (span * density) / units
      const mid = lens.width / 2
      lens.style.left = `clamp(44px, ${x}px, 100% - 44px)`
      lens.style.top = `${y < 130 ? y + 40 : y - 130}px`
      lens.style.borderColor = feedbackColor
      ctx.fillStyle = "white"
      ctx.fillRect(0, 0, lens.width, lens.height)
      ctx.drawImage(
        event.currentTarget,
        x * density - sampleSize / 2,
        y * density - sampleSize / 2,
        sampleSize,
        sampleSize,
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
          const sample = toBoard(samples[i])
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

  function cancelStroke() {
    const gesture = active.current
    active.current = null
    setDrawing(false)
    hidePointer()
    if (!gesture?.changed) return
    ink.clearRect(0, 0, side, side)
    ink.drawImage(base.canvas, 0, 0)
    rescan(canClear)
  }

  function begin(event: PointerEvent<HTMLCanvasElement>) {
    const pen = event.pointerType === "pen"
    const erasing = pen && (event.button === 5 || !!(event.buttons & 32))
    const middle = event.pointerType === "mouse" && event.button === 1
    if (!erasing && !middle && event.button !== 0) return
    const gesture = active.current
    if (
      gesture &&
      (gesture.pointerType !== "touch" || event.pointerType === "mouse")
    )
      return
    if (middle) event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const navigating = zoom.start(event)
    // A second finger converts the tentative stroke to a pinch. A stylus
    // takes precedence even when the palm touched the screen first.
    if (gesture) cancelStroke()
    if (navigating) return hidePointer()
    settling.current?.()
    base.clearRect(0, 0, side, side)
    base.drawImage(ink.canvas, 0, 0)
    const stroke: Stroke = {
      tool: erasing ? "eraser" : tool,
      color,
      width,
      points: [],
    }
    active.current = {
      id: event.pointerId,
      pointerType: event.pointerType,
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
    const finished = { ...stroke, points: aligned }
    record(finished)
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

    const tween = { stroke: finished, from: raw, amount: 0 }
    transition.current = tween
    settling.current = complete
    const start = performance.now()
    function tick(now: number) {
      const t = Math.max(0, (now - start) / 220)
      if (t >= 1) {
        complete()
        return
      }
      restore()
      tween.amount = t * t * (3 - 2 * t)
      render(aligned, raw, tween.amount)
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
    if (!gesture || gesture.id !== event.pointerId) {
      zoom.end(event.pointerId)
      return
    }
    if (event.type === "pointerup") move(event)
    zoom.end(event.pointerId)
    if (event.type !== "pointerup") return cancelStroke()
    active.current = null
    hidePointer()
    setDrawing(false)
    if (!gesture.changed) return
    if (gesture.stroke.tool === "eraser") commit(gesture.stroke)
    else settle(gesture)
  }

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
    <div className="flex min-h-0 flex-1 flex-col bg-background pt-[env(safe-area-inset-top)]">
      <Toaster />
      <header className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="flex shrink-0 items-center gap-2 font-semibold tracking-tight">
            <QrCode className="size-5" />
            <span className="sr-only md:not-sr-only">QR Studio</span>
          </h1>
          <div className="mx-1 flex h-5 shrink-0 md:mx-2">
            <Separator orientation="vertical" />
          </div>
          <Hint label={url}>
            <span className="max-w-md truncate text-sm">{url}</span>
          </Hint>
          <Hint label="Change URL">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Change URL"
              disabled={drawing}
              onClick={() => {
                if (animation) changeView("draw")
                onChangeUrl()
              }}
            >
              <SquarePen />
            </Button>
          </Hint>
        </div>
        <div className="flex items-center gap-1">
          <a
            href="https://github.com/SilianZ/uc-qr-code"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            GitHub
          </a>
          <ThemeToggle />
          {view === "draw" && (
            <Hint label={toolsVisible ? "Hide tools" : "Show tools"}>
              <Button
                variant="outline"
                size="icon"
                className="ml-1"
                aria-label={toolsVisible ? "Hide tools" : "Show tools"}
                aria-expanded={toolsVisible}
                aria-controls="drawing-tools"
                onClick={() => setToolsVisible(!toolsVisible)}
              >
                {toolsVisible ? <PanelBottomClose /> : <PanelBottomOpen />}
              </Button>
            </Hint>
          )}
        </div>
      </header>
      <Tabs
        value={view}
        onValueChange={(next) => changeView(String(next))}
        className="min-h-0 flex-1 gap-0"
      >
        <div>
          <div className="flex flex-col gap-3 px-4 pb-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6 sm:pb-4">
            <TabsList aria-label="QR studio" className="w-full sm:w-auto">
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
            <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground tabular-nums sm:w-96 sm:gap-3">
              <span className="shrink-0">
                {covered} / {dots.length} dots
              </span>
              <CoverageBar
                aria-label="Black dots covered"
                className="min-w-0 flex-1"
                value={covered}
                max={dots.length}
              />
              <span role="status" className="flex shrink-0 items-center gap-1">
                {verified && <CircleCheck className="size-4" />}
                {scan === "In progress" || scan === "Draw to start" ? (
                  progress.crossed.length ? (
                    <strong className="text-destructive">
                      {progress.crossed.length}{" "}
                      {progress.crossed.length === 1 ? "crossing" : "crossings"}
                    </strong>
                  ) : (
                    `${Math.floor((100 * covered) / dots.length)}%`
                  )
                ) : (
                  scan
                )}
              </span>
              {view === "draw" && showPayload && (
                <>
                  <div className="flex h-4">
                    <Separator orientation="vertical" />
                  </div>
                  <Hint label="Mint cells encode your URL, including the light bits.">
                    <span className="flex shrink-0 items-center gap-1 text-foreground">
                      <UrlDataMark />
                      URL data
                    </span>
                  </Hint>
                </>
              )}
            </div>
          </div>
          <Separator />
        </div>
        <TabsContent
          value="draw"
          keepMounted
          className={cn(
            "relative min-h-0 overflow-hidden bg-white",
            view !== "draw" && "hidden"
          )}
        >
          <canvas
            ref={paper}
            aria-label="Drawing canvas"
            className={cn(
              "absolute inset-0 size-full touch-none select-none",
              zoom.pan ? "cursor-grab active:cursor-grabbing" : "cursor-none"
            )}
            onContextMenu={(event) => event.preventDefault()}
            onPointerDown={begin}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={finish}
            onLostPointerCapture={finish}
            onPointerLeave={hidePointer}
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
              backgroundColor: tool === "eraser" ? "white" : color,
            }}
          />
          <div
            ref={toolbar}
            id="drawing-tools"
            hidden={!toolsVisible}
            role="group"
            aria-label="Drawing tools"
            className="absolute inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] mx-auto flex max-h-[65%] w-[calc(100%-2rem)] max-w-xl flex-col gap-2 overflow-y-auto rounded-2xl border bg-popover p-3 text-popover-foreground shadow-lg max-[375px]:w-[calc(100%-1rem)] max-[375px]:p-2 sm:bottom-[max(1.5rem,env(safe-area-inset-bottom))]"
          >
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1 max-[360px]:gap-0">
                <Hint label="Zoom out (−)">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Zoom out"
                    aria-keyshortcuts="-"
                    disabled={drawing || zoom.atMin}
                    onClick={() => zoom.zoom(1 / 1.5)}
                  >
                    <Minus />
                  </Button>
                </Hint>
                <Popover>
                  <Hint label="Adjust zoom">
                    <PopoverTrigger
                      aria-label={`Adjust zoom, ${zoomPercent}%`}
                      disabled={drawing}
                      render={
                        <Button variant="ghost" size="sm" className="w-16" />
                      }
                    >
                      <span className="tabular-nums">{zoomPercent}%</span>
                      <ChevronDown data-icon="inline-end" />
                    </PopoverTrigger>
                  </Hint>
                  <PopoverContent
                    side="top"
                    align="start"
                    sideOffset={10}
                    className="gap-4 p-4"
                  >
                    <PopoverHeader className="flex-row items-center justify-between">
                      <PopoverTitle id="zoom-label">Zoom</PopoverTitle>
                      <output className="tabular-nums">{zoomPercent}%</output>
                    </PopoverHeader>
                    <Slider
                      aria-labelledby="zoom-label"
                      min={zoom.minScale * 100}
                      max={zoom.maxScale * 100}
                      value={[zoomPercent]}
                      onValueChange={(value) => {
                        const percent =
                          typeof value === "number" ? value : value[0]
                        zoom.setScale(percent / 100)
                      }}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={zoom.scale === 1}
                      onClick={zoom.reset}
                    >
                      Reset to 100%
                    </Button>
                  </PopoverContent>
                </Popover>
                <Hint label="Zoom in (+)">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Zoom in"
                    aria-keyshortcuts="+ ="
                    disabled={drawing || zoom.atMax}
                    onClick={() => zoom.zoom(1.5)}
                  >
                    <Plus />
                  </Button>
                </Hint>
                <Hint label="Pan (H)">
                  <Button
                    variant={zoom.pan ? "secondary" : "ghost"}
                    className="w-8 sm:w-auto"
                    aria-pressed={zoom.pan}
                    aria-label="Pan"
                    aria-keyshortcuts="H"
                    disabled={drawing || zoom.scale <= 1}
                    onClick={zoom.togglePan}
                  >
                    <Hand />
                    <Kbd aria-hidden className="hidden sm:inline-flex">
                      H
                    </Kbd>
                  </Button>
                </Hint>
              </div>
              <div className="flex items-center gap-1 max-[360px]:gap-0">
                <Hint label={`Undo (${modifier}+Z)`}>
                  <Button
                    variant="ghost"
                    className="w-9 sm:w-auto"
                    aria-label="Undo"
                    aria-keyshortcuts="Control+Z Meta+Z"
                    disabled={drawing || !index}
                    onClick={() => replay(index - 1)}
                  >
                    <Undo2 />
                    <KbdGroup aria-hidden className="hidden sm:inline-flex">
                      <Kbd>{modifier}</Kbd>
                      <Kbd>Z</Kbd>
                    </KbdGroup>
                  </Button>
                </Hint>
                <Hint label={`Redo (${modifier}+Shift+Z)`}>
                  <Button
                    variant="ghost"
                    className="w-9 sm:w-auto"
                    aria-label="Redo"
                    aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y Meta+Y"
                    disabled={drawing || index === length}
                    onClick={() => replay(index + 1)}
                  >
                    <Redo2 />
                    <KbdGroup aria-hidden className="hidden sm:inline-flex">
                      <Kbd>{modifier}</Kbd>
                      <Kbd>Shift</Kbd>
                      <Kbd>Z</Kbd>
                    </KbdGroup>
                  </Button>
                </Hint>
                <Hint label="Clear drawing">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Clear drawing"
                    disabled={drawing || !canClear}
                    onClick={() => {
                      ink.clearRect(0, 0, side, side)
                      commit("clear")
                    }}
                  >
                    <Trash2 />
                  </Button>
                </Hint>
              </div>
            </div>
            <ToggleGroup
              aria-label="Tool"
              disabled={drawing}
              variant="outline"
              size="lg"
              spacing={2}
              className="grid w-full grid-cols-4 max-[375px]:gap-1"
              value={zoom.pan ? [] : [tool]}
              onValueChange={(values) => {
                if (zoom.pan) zoom.togglePan()
                if (values.length) setTool(values[0] as Tool)
              }}
            >
              {tools.map(([value, Icon, label, shortcut]) => (
                <Hint key={value} label={`${label} (${shortcut})`}>
                  <ToggleGroupItem
                    value={value}
                    aria-keyshortcuts={shortcut}
                    className="min-w-0 gap-1.5 max-[540px]:h-14 max-[540px]:flex-col max-[540px]:gap-1"
                  >
                    <Icon />
                    {label}
                    <Kbd aria-hidden className="hidden sm:inline-flex">
                      {shortcut}
                    </Kbd>
                  </ToggleGroupItem>
                </Hint>
              ))}
            </ToggleGroup>
            <Separator />
            <div className="grid grid-cols-4 items-center gap-1">
              <Popover>
                <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
                  <MoveHorizontal data-icon="inline-start" />
                  <span className="hidden sm:inline">Width</span>
                  <span className="sr-only sm:hidden">Brush width</span>
                  {width} px
                </PopoverTrigger>
                <PopoverContent
                  side="top"
                  align="start"
                  sideOffset={10}
                  className="p-4"
                >
                  <PopoverHeader className="flex-row items-center justify-between">
                    <PopoverTitle id="width-label">Brush width</PopoverTitle>
                    <output className="text-muted-foreground">
                      {width} px
                    </output>
                  </PopoverHeader>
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
                </PopoverContent>
              </Popover>
              <Popover>
                <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
                  <span
                    className="size-3.5 shrink-0 rounded-full ring-1 ring-foreground/20"
                    style={{ backgroundColor: color }}
                  />
                  Color
                </PopoverTrigger>
                <PopoverContent
                  side="top"
                  sideOffset={10}
                  className="w-[min(21rem,calc(100vw-1rem))]"
                >
                  <PopoverTitle>Ink color</PopoverTitle>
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
                        <Hint key={name} label={name}>
                          <ToggleGroupItem
                            aria-label={name}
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
                        </Hint>
                      ))}
                    </ToggleGroup>
                    <BrushColor
                      color={color}
                      custom={!Object.values(colors).includes(color)}
                      disabled={drawing}
                      onSelect={selectColor}
                    />
                  </div>
                </PopoverContent>
              </Popover>
              <Popover
                open={showIntro || guideOpen}
                onOpenChange={(open) => {
                  if (showIntro) dismissIntro()
                  else setGuideOpen(open)
                }}
              >
                <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
                  <Grid2X2
                    data-icon="inline-start"
                    className="max-[360px]:hidden"
                  />{" "}
                  Guides
                </PopoverTrigger>
                <PopoverContent
                  side="top"
                  sideOffset={10}
                  className="max-h-[var(--available-height)] overflow-y-auto p-4"
                >
                  {showIntro ? (
                    <>
                      <PopoverHeader>
                        <PopoverTitle>Your first QR drawing</PopoverTitle>
                        <PopoverDescription>
                          Draw through black dots and keep red circles clear.
                          Mint highlights the cells that encode your URL.
                        </PopoverDescription>
                      </PopoverHeader>
                      <p className="text-muted-foreground">
                        Pinch or scroll to zoom. When the code scans, open
                        Preview to download it.
                      </p>
                      <Button
                        size="sm"
                        className="self-end"
                        onClick={dismissIntro}
                      >
                        Got it
                      </Button>
                    </>
                  ) : (
                    <>
                      <PopoverTitle>QR information map</PopoverTitle>
                      <label className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <UrlDataMark />
                          Highlight URL data
                        </span>
                        <Switch
                          checked={showPayload}
                          onCheckedChange={setShowPayload}
                          disabled={drawing}
                        />
                      </label>
                      <p className="text-muted-foreground">
                        Mint cells encode the URL, including its light bits.
                        Headers, padding, error correction and scanner patterns
                        are unshaded. They still matter for scanning.
                      </p>
                      <Separator />
                      <label className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex items-center gap-2">
                          <span className="size-3 rounded-full border border-destructive" />
                          Dots and circles
                        </span>
                        <Switch
                          checked={guides}
                          onCheckedChange={toggleGuides}
                          disabled={drawing}
                        />
                      </label>
                    </>
                  )}
                </PopoverContent>
              </Popover>
              <Popover open={repairOpen} onOpenChange={setRepairOpen}>
                <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
                  <WandSparkles
                    data-icon="inline-start"
                    className="max-[360px]:hidden"
                  />{" "}
                  Repair
                </PopoverTrigger>
                <PopoverContent
                  side="top"
                  align="end"
                  sideOffset={10}
                  className="p-4"
                >
                  <PopoverTitle>Repair QR code</PopoverTitle>
                  <p className="text-muted-foreground">
                    {progress.missed.length} missing dots ·{" "}
                    {progress.crossed.length} crossings
                  </p>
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
                      setRepairOpen(false)
                    }}
                  >
                    <WandSparkles data-icon="inline-start" />
                    Fix missed dots &amp; crossings
                  </Button>
                </PopoverContent>
              </Popover>
            </div>
            {failed && feedback}
          </div>
        </TabsContent>
        <TabsContent
          value="preview"
          keepMounted
          className={cn(
            "mx-auto w-full max-w-[58rem] overflow-y-auto p-1",
            view !== "preview" && "hidden"
          )}
        >
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-10">
            <div className="aspect-square w-full">
              {previewUrl && (
                <Image
                  unoptimized
                  loading="eager"
                  src={previewUrl}
                  width={size}
                  height={size}
                  alt="QR code"
                  className="w-full rounded-xl ring-1 ring-border select-auto [-webkit-touch-callout:default]"
                />
              )}
            </div>
            <Card>
              <CardHeader>
                <CardTitle>QR image</CardTitle>
                <CardDescription>
                  {size} × {size} px · PNG
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <Field orientation="horizontal">
                  <FieldLabel htmlFor="sketch-markers">
                    Hand-drawn QR markers
                  </FieldLabel>
                  <Switch
                    id="sketch-markers"
                    checked={board.markers === template.sketchMarkers}
                    onCheckedChange={changeMarkers}
                  />
                </Field>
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
              <CardFooter className="flex-col gap-2">
                {hasLettering && (
                  <Button
                    variant="outline"
                    className="w-full"
                    disabled={!verified}
                    onClick={shuffle}
                  >
                    <Shuffle data-icon="inline-start" />
                    Shuffle doodles
                  </Button>
                )}
                <Button
                  className="w-full"
                  disabled={!verified || !previewUrl}
                  onClick={download}
                >
                  <Download data-icon="inline-start" />
                  Download PNG
                </Button>
              </CardFooter>
            </Card>
          </div>
        </TabsContent>
        <TabsContent
          value="animate"
          className="mx-auto w-full max-w-[58rem] overflow-y-auto p-1"
        >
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
