import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react"
import type { Point } from "@/lib/qr-board"

const fit = { scale: 1, x: 0, y: 0 }
const center = { x: 0, y: 0 }
const minScale = 0.25
const maxScale = 8

type Contact = PointerEvent<HTMLCanvasElement>

// Coordinates are fractions of the unscaled paper, relative to its center.
function position(
  canvas: HTMLCanvasElement,
  event: MouseEvent | Contact,
  { height, edge }: { height: number; edge: number }
) {
  const rect = canvas.getBoundingClientRect()
  return {
    x: (event.clientX - rect.left - rect.width / 2) / edge,
    y: (event.clientY - rect.top - height / 2) / edge,
  }
}

function transform(view: typeof fit, factor: number, from: Point, to = from) {
  const scale = Math.max(minScale, Math.min(maxScale, view.scale * factor))
  if (scale <= 1) return { ...fit, scale }
  const limit = (scale - 1) / 2
  const clamp = (value: number) => Math.max(-limit, Math.min(limit, value))
  const ratio = scale / view.scale
  return {
    scale,
    x: clamp(to.x + (view.x - from.x) * ratio),
    y: clamp(to.y + (view.y - from.y) * ratio),
  }
}

export function useBoardZoom(
  paper: RefObject<HTMLCanvasElement | null>,
  drawing: boolean
) {
  const [view, setView] = useState(fit)
  const viewport = useRef({ height: 0, edge: 0 })
  const [hand, setHand] = useState(false)
  const contacts = useRef(new Map<number, Point>())
  const navigating = useRef(false)
  const pan = hand && view.scale > 1

  useEffect(() => {
    const canvas = paper.current!
    function wheel(event: WheelEvent) {
      event.preventDefault()
      if (drawing || contacts.current.size) return
      const anchor = position(canvas, event, viewport.current)
      const delta = event.deltaY * (event.deltaMode === 0 ? 1 : 16)
      setView((old) => transform(old, Math.exp(-delta * 0.002), anchor))
    }
    canvas.addEventListener("wheel", wheel, { passive: false })
    return () => canvas.removeEventListener("wheel", wheel)
  }, [paper, drawing])

  function start(event: Contact) {
    const points = contacts.current
    if (event.pointerType === "pen") {
      points.clear()
      navigating.current = false
      return false
    }
    if (event.pointerType !== "touch" && !pan && event.button !== 1)
      return false
    if (points.size >= 2) return true
    points.set(
      event.pointerId,
      position(event.currentTarget, event, viewport.current)
    )
    if (points.size === 2 || pan || event.button === 1)
      navigating.current = true
    return navigating.current
  }

  function move(event: Contact) {
    const points = contacts.current
    const prev = points.get(event.pointerId)
    if (!prev) return navigating.current || event.pointerType === "touch"
    const next = position(event.currentTarget, event, viewport.current)
    points.set(event.pointerId, next)
    if (!navigating.current) return false
    if (points.size === 1) {
      setView((old) => transform(old, 1, prev, next))
    } else {
      // Each pointer event moves one end of the pinch. Keep the other fixed.
      for (const [id, anchor] of points) {
        if (id === event.pointerId) continue
        const before = Math.hypot(prev.x - anchor.x, prev.y - anchor.y)
        const after = Math.hypot(next.x - anchor.x, next.y - anchor.y)
        if (before && after) {
          const mid = (p: Point) => ({
            x: (p.x + anchor.x) / 2,
            y: (p.y + anchor.y) / 2,
          })
          const from = mid(prev),
            to = mid(next)
          setView((old) => transform(old, after / before, from, to))
        }
      }
    }
    return true
  }

  function end(id: number) {
    contacts.current.delete(id)
    // A finger left after a pinch can pan but must never resume drawing.
    if (!contacts.current.size) navigating.current = false
  }

  return {
    scale: view.scale,
    view,
    viewport,
    pan,
    start,
    move,
    end,
    togglePan: () => setHand(!pan),
    zoom: (factor: number) => setView((old) => transform(old, factor, center)),
    setScale: (scale: number) => {
      if (scale <= 1) setHand(false)
      setView((old) => transform(old, scale / old.scale, center))
    },
    reset: () => {
      setView(fit)
      setHand(false)
    },
    minScale,
    maxScale,
    atMin: view.scale === minScale,
    atMax: view.scale === maxScale,
  }
}
