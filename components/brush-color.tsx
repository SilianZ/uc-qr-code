import { useState } from "react"
import { Check, Palette } from "lucide-react"
import { HexColorPicker } from "react-colorful"
import { Button } from "@/components/ui/button"
import { Hint } from "@/components/hint"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { isDarkInk } from "@/lib/qr-guides"

function parseHex(text: string) {
  const hex = text.trim().replace(/^#/, "").toLowerCase()
  if (/^[a-f\d]{3}$/.test(hex)) return "#" + hex.replace(/./g, "$&$&")
  return /^[a-f\d]{6}$/.test(hex) ? `#${hex}` : null
}

export function BrushColor({
  color,
  custom,
  disabled,
  onSelect,
}: {
  color: string
  custom: boolean
  disabled: boolean
  onSelect: (color: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(color)
  const draft = parseHex(text)
  const selected = draft ?? color

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setText(color)
        setOpen(next)
      }}
    >
      <Hint label="Custom color">
        <PopoverTrigger
          disabled={disabled}
          aria-label="Custom color"
          render={
            <Button
              variant="outline"
              size="icon-lg"
              className="rounded-full transition-none"
            />
          }
        >
          {custom ? (
            <span
              className="grid size-7 shrink-0 place-items-center rounded-full"
              style={{
                backgroundColor: color,
                color: isDarkInk(color) ? "white" : "black",
              }}
            >
              <Check aria-hidden />
            </span>
          ) : (
            <Palette data-icon="inline-start" />
          )}
        </PopoverTrigger>
      </Hint>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="max-h-[var(--available-height)] max-w-[calc(100vw-2rem)] overflow-y-auto"
      >
        <PopoverHeader>
          <PopoverTitle>Custom color</PopoverTitle>
        </PopoverHeader>
        <HexColorPicker
          color={selected}
          onChange={setText}
          className="w-full!"
        />
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!draft) return
            onSelect(draft)
            setOpen(false)
          }}
        >
          <FieldGroup className="gap-3">
            <Field data-invalid={!draft}>
              <FieldLabel htmlFor="brush-hex">Hex color</FieldLabel>
              <div className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="size-8 shrink-0 rounded-md border"
                  style={{ backgroundColor: selected }}
                />
                <Input
                  id="brush-hex"
                  spellCheck={false}
                  autoComplete="off"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  aria-invalid={!draft}
                  aria-describedby="color-hint"
                />
              </div>
              {!draft ? (
                <FieldError id="color-hint">
                  Enter a hex color like #246 or #224466.
                </FieldError>
              ) : (
                <p
                  id="color-hint"
                  role="status"
                  className="text-xs text-muted-foreground"
                >
                  {isDarkInk(draft)
                    ? "Dark enough to cover black dots."
                    : "Too light for black dots. Use for decoration."}
                </p>
              )}
            </Field>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!draft}>
                Use color
              </Button>
            </div>
          </FieldGroup>
        </form>
      </PopoverContent>
    </Popover>
  )
}
