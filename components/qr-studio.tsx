"use client"

import { useRef, useState, type FormEvent } from "react"
import { ArrowRight, Heart, QrCode } from "lucide-react"
import { PaintBoard } from "@/components/paint-board"
import { ThemeToggle } from "@/components/theme-provider"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { sketchSample } from "@/lib/sketch-script"
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer"
import { createTemplate, type Template } from "@/lib/qr-board"
import {
  generateLettering,
  type Artwork,
  type WritingStyle,
} from "@/lib/qr-lettering"
import "@fontsource/kalam/700.css"

function validUrl(value: string) {
  try {
    return /^https?:\/\//i.test(value) && !!new URL(value).hostname
  } catch {
    return false
  }
}

const guideKey = "qr-studio:guide-seen"

export function QrStudio() {
  const [design, setDesign] = useState<{
    board: Template
    text: string
    copies: number
    style: WritingStyle
    art: Artwork | null
  } | null>(null)
  const board = design?.board
  const [message, setMessage] = useState("")
  const [repeat, setRepeat] = useState(true)
  const [style, setStyle] = useState<WritingStyle>("sketch")
  const text = message.trim()
  const characters = Array.from(text).length
  const repeats = characters
    ? Math.min(16, Math.max(1, Math.round(48 / (characters + 1))))
    : 1
  const copies = repeat ? repeats : 1
  const [generating, setGenerating] = useState(false)
  const [textError, setTextError] = useState("")
  const [editing, setEditing] = useState(true)
  const [value, setValue] = useState("")
  const unchanged =
    design?.board.url === value.trim() &&
    design.text === text &&
    design.copies === copies &&
    (!text || design.style === style)
  const [error, setError] = useState("")
  const [showIntro, setShowIntro] = useState(false)
  const checkedGuide = useRef(false)

  // Wait until the drawer has taken focus so it won't dismiss the guide.
  function handleDrawerTransition(open: boolean) {
    if (!open || checkedGuide.current || design?.art) return
    checkedGuide.current = true
    try {
      if (localStorage.getItem(guideKey) === "1") return
      localStorage.setItem(guideKey, "1")
    } catch {
      // The ref still prevents repeats if storage is unavailable.
    }
    setShowIntro(true)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (generating) return
    const url = value.trim()
    setTextError("")
    if (!validUrl(url))
      return setError("Enter a full URL starting with http:// or https://.")
    if (characters > 100)
      return setTextError(
        "Use 100 characters or fewer so the lettering stays legible."
      )
    if (!unchanged) {
      const template = createTemplate(url)
      if (!template)
        return setError("This URL is too long. Try a shorter link.")
      if (text) {
        setGenerating(true)
        try {
          const art = await generateLettering(
            template,
            Array(copies).fill(text).join(" "),
            style
          )
          if (!art)
            return setTextError(
              "Couldn’t generate readable lettering. Try a shorter message or link."
            )
          setDesign({ board: art.board, text, copies, style, art })
        } catch (cause) {
          console.error(cause)
          return setTextError(
            "Couldn’t render the lettering. Try again or leave the message blank."
          )
        } finally {
          setGenerating(false)
        }
      } else setDesign({ board: template, text, copies, style, art: null })
      setShowIntro(false)
    }
    setEditing(false)
  }

  return (
    <>
      {editing && (
        <form
          noValidate
          onSubmit={submit}
          className="flex w-full max-w-sm flex-col gap-8 py-12"
        >
          <div className="absolute top-4 right-4">
            <ThemeToggle />
          </div>
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="relative mb-2" aria-hidden>
              <QrCode className="size-16" />
              <Heart className="absolute -right-1 -bottom-1 size-9 rotate-12 rounded-full bg-background fill-current p-1" />
            </div>
            <h1 className="text-3xl font-semibold tracking-tight">
              Draw your QR code
            </h1>
            <p className="text-sm text-balance text-muted-foreground">
              Draw by hand or type a message to turn it into QR art. Scanning
              opens your link.
            </p>
          </div>
          <FieldGroup>
            <Field data-invalid={!!error} data-disabled={generating}>
              <FieldLabel htmlFor="url">Website URL</FieldLabel>
              <Input
                id="url"
                disabled={generating}
                autoCapitalize="none"
                spellCheck={false}
                type="url"
                placeholder="https://example.com"
                value={value}
                onChange={(event) => {
                  setValue(event.target.value)
                  setError("")
                }}
                aria-invalid={!!error}
                aria-describedby={error ? "url-error" : undefined}
              />
              <FieldError id="url-error">{error}</FieldError>
            </Field>
            <Field data-invalid={!!textError} data-disabled={generating}>
              <FieldLabel htmlFor="message">
                Message on the QR code (optional)
              </FieldLabel>
              <Input
                id="message"
                placeholder="Hi! Check out my website"
                value={message}
                disabled={generating}
                aria-invalid={!!textError}
                aria-describedby={textError ? "message-error" : "message-help"}
                onChange={(event) => {
                  setMessage(event.target.value)
                  setTextError("")
                }}
              />
              <p id="message-help" className="text-sm text-muted-foreground">
                Up to 100 characters. Leave blank to draw by hand.
              </p>
              <FieldError id="message-error">{textError}</FieldError>
            </Field>
            {text && (
              <Field data-disabled={generating}>
                <FieldLabel id="lettering-style">Handwriting style</FieldLabel>
                <ToggleGroup
                  aria-labelledby="lettering-style"
                  disabled={generating}
                  className="grid w-full grid-cols-2"
                  variant="outline"
                  value={[style]}
                  onValueChange={([next]) => {
                    if (next === "brush" || next === "sketch") setStyle(next)
                  }}
                >
                  <ToggleGroupItem value="brush" className="h-11">
                    <span
                      aria-hidden
                      className="font-[Kalam] text-xl font-bold"
                    >
                      Aa
                    </span>
                    Brush
                  </ToggleGroupItem>
                  <ToggleGroupItem value="sketch" className="h-11">
                    <span aria-hidden>
                      <svg
                        viewBox="-2 -2 23 16"
                        width="24"
                        height="20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d={sketchSample.upper} />
                        <path
                          d={sketchSample.lower}
                          transform="translate(12 0) rotate(-6)"
                        />
                      </svg>
                    </span>
                    Sketch
                  </ToggleGroupItem>
                </ToggleGroup>
              </Field>
            )}
            {repeats > 1 && (
              <Field orientation="horizontal" data-disabled={generating}>
                <Switch
                  id="repeat"
                  checked={repeat}
                  onCheckedChange={setRepeat}
                  disabled={generating}
                />
                <FieldLabel htmlFor="repeat">
                  Repeat to fill the code ({repeats}×)
                </FieldLabel>
              </Field>
            )}
            {board && (
              <Alert>
                <AlertDescription>
                  Changing the link, message or layout replaces your drawing.
                </AlertDescription>
              </Alert>
            )}
            <div className="flex gap-2">
              {board && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={generating}
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
              )}
              <Button
                type="submit"
                size="lg"
                className="flex-1"
                disabled={generating}
              >
                {generating
                  ? "Checking QR art…"
                  : unchanged
                    ? "Resume drawing"
                    : text
                      ? "Generate QR art"
                      : board
                        ? "Create new template"
                        : "Create template"}
                <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          </FieldGroup>
        </form>
      )}
      {board && (
        <Drawer
          open={!editing}
          onOpenChange={(open) => setEditing(!open)}
          onOpenChangeComplete={handleDrawerTransition}
        >
          <DrawerContent
            keepMounted
            className="h-dvh max-h-dvh data-[swipe-direction=down]:rounded-none"
          >
            <DrawerTitle className="sr-only">QR Studio</DrawerTitle>
            <div
              data-base-ui-swipe-ignore=""
              className="flex min-h-0 flex-1 flex-col"
            >
              <PaintBoard
                key={JSON.stringify([
                  board.url,
                  design.text,
                  design.copies,
                  design.style,
                ])}
                board={board}
                art={design.art}
                showIntro={showIntro}
                dismissIntro={() => setShowIntro(false)}
                onChangeUrl={() => {
                  setValue(board.url)
                  setMessage(design.text)
                  setStyle(design.style)
                  setRepeat(design.copies > 1 || !design.text)
                  setTextError("")
                  setError("")
                  setEditing(true)
                }}
              />
            </div>
          </DrawerContent>
        </Drawer>
      )}
    </>
  )
}
