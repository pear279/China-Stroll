import { X } from "lucide-react"
import { useEffect, useRef, type ReactNode } from "react"
import { useLocale } from "../lib/i18n"

type BottomSheetProps = {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}

export function BottomSheet({ open, title, onClose, children }: BottomSheetProps) {
  const { t } = useLocale()
  const sheetRef = useRef<HTMLElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose }, [onClose])
  useEffect(() => {
    if (!open) return
    const sheet = sheetRef.current
    if (!sheet) return
    const opener = document.activeElement
    sheet.querySelector("button")?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return
      if (event.key === "Escape") {
        event.preventDefault()
        closeRef.current()
      }
      if (event.key !== "Tab") return
      const controls = [...sheet.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')]
        .filter((control) => control.tabIndex >= 0 && !control.matches(":disabled, [hidden], [hidden] *"))
      const boundary = event.shiftKey ? controls.at(0) : controls.at(-1)
      if (document.activeElement === boundary || !controls.includes(document.activeElement as HTMLElement)) {
        event.preventDefault()
        const next = event.shiftKey ? controls.at(-1) : controls.at(0)
        next?.focus()
      }
    }
    document.addEventListener("keydown", onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = previousOverflow
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [open])

  if (!open) return null

  return (
    <div
      className="bottom-sheet-backdrop"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section ref={sheetRef} className="bottom-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="bottom-sheet-handle" aria-hidden="true" />
        <div className="bottom-sheet-heading">
          <h2>{title}</h2>
          <button type="button" aria-label={t("common.close")} onClick={onClose}><X size={18} /></button>
        </div>
        <div className="bottom-sheet-body">{children}</div>
      </section>
    </div>
  )
}
