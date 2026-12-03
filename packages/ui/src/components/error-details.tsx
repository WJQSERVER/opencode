import { createSignal, onCleanup, type JSX } from "solid-js"
import { Icon } from "@opencode/ui/icon"
import { IconButton } from "@opencode/ui/icon-button"
import { Tooltip } from "@opencode/ui/tooltip"
import { useI18n } from "../context/i18n"

const COPY_FEEDBACK_MS = 2_000

/** A full error in a scrollable, selectable block, above the actions that resolve it. */
export function ErrorDetails(props: { error: string; children: JSX.Element }) {
  const i18n = useI18n()
  const [copied, setCopied] = createSignal(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  const copy = () => {
    void writeClipboard(props.error).then((written) => {
      if (!written) return
      setCopied(true)
      clearTimeout(timer)
      timer = setTimeout(() => setCopied(false), COPY_FEEDBACK_MS)
    })
  }

  onCleanup(() => clearTimeout(timer))

  return (
    <div data-component="error-details">
      <pre data-slot="error-details-text" tabIndex={-1}>
        {props.error}
      </pre>
      <div data-slot="error-details-actions">
        <Tooltip
          appearance="compact"
          value={copied() ? i18n.t("ui.message.copied") : i18n.t("ui.toolErrorCard.copyError")}
          placement="top"
          gutter={4}
          forceOpen={copied() || undefined}
        >
          <IconButton
            icon={<Icon name={copied() ? "check" : "copy"} />}
            size="normal"
            variant="ghost"
            class="error-details-copy"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation()
              copy()
            }}
            aria-label={copied() ? i18n.t("ui.message.copied") : i18n.t("ui.toolErrorCard.copyError")}
          />
        </Tooltip>
        {props.children}
      </div>
    </div>
  )
}

// `navigator.clipboard` exists only in secure contexts, so plain-HTTP LAN origins copy through a selected textarea.
async function writeClipboard(text: string) {
  const written = await navigator.clipboard?.writeText(text).then(
    () => true,
    () => false,
  )

  if (written) return true
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
  const textarea = document.createElement("textarea")
  textarea.value = text
  textarea.setAttribute("readonly", "")
  textarea.setAttribute("aria-hidden", "true")
  textarea.tabIndex = -1
  textarea.style.position = "fixed"
  textarea.style.opacity = "0"
  textarea.style.pointerEvents = "none"
  document.body.appendChild(textarea)
  textarea.select()
  const copied = document.execCommand("copy")
  textarea.remove()
  active?.focus({ preventScroll: true })

  return copied
}
