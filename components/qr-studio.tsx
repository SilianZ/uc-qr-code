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
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer"
import { createTemplate, type Template } from "@/lib/qr-board"

function validUrl(value: string) {
  try {
    return /^https?:\/\//i.test(value) && !!new URL(value).hostname
  } catch {
    return false
  }
}

const guideKey = "qr-studio:guide-seen"

export function QrStudio() {
  const [board, setBoard] = useState<Template | null>(null)
  const [editing, setEditing] = useState(true)
  const [value, setValue] = useState("")
  const [error, setError] = useState("")
  const [showIntro, setShowIntro] = useState(false)
  const checkedGuide = useRef(false)

  // Wait until the drawer has taken focus so it won't dismiss the guide.
  function handleDrawerTransition(open: boolean) {
    if (!open || checkedGuide.current) return
    checkedGuide.current = true
    try {
      if (localStorage.getItem(guideKey) === "1") return
      localStorage.setItem(guideKey, "1")
    } catch {
      // The ref still prevents repeats if storage is unavailable.
    }
    setShowIntro(true)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const url = value.trim()
    if (!validUrl(url))
      return setError("Enter a full URL starting with http:// or https://.")
    if (url !== board?.url) {
      const template = createTemplate(url)
      if (!template)
        return setError("This URL is too long. Try a shorter link.")
      setBoard(template)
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
              Draw through the dots to turn your handwriting into a QR code.
              Short links need fewer dots.
            </p>
          </div>
          <FieldGroup>
            <Field data-invalid={!!error}>
              <FieldLabel htmlFor="url">Website URL</FieldLabel>
              <Input
                id="url"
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
            {board && (
              <Alert>
                <AlertDescription>
                  Creating a template for a different URL clears your drawing.
                </AlertDescription>
              </Alert>
            )}
            <div className="flex gap-2">
              {board && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
              )}
              <Button type="submit" size="lg" className="flex-1">
                {board ? "Create new template" : "Create template"}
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
                key={board.url}
                board={board}
                showIntro={showIntro}
                dismissIntro={() => setShowIntro(false)}
                onChangeUrl={() => {
                  setValue(board.url)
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
