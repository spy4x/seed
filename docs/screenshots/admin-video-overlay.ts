/**
 * Browser overlay and camera helpers for `docs/screenshots/admin-video.ts`: the top-layer popover
 * that draws the pointer, click marks, caption bar, "Sample data" label and full-screen cards, plus
 * Playwright zoom and layout helpers.
 */
import type { Locator, Page } from "playwright"

export const VIEWPORT = { width: 1280, height: 800 }
/** The caption bar's height: a zoom centres its region in the frame above it. */
export const CAPTION = 84

/**
 * The layer drawn over the page while recording: the pointer and its click marks, the caption
 * bar, the "Sample data" label and the full-screen cards. It lives in the top layer (a manual
 * popover), above the app's own dialogs, and is never scaled by a zoom. `__video.zoom` scales
 * the page around a point, or only an open modal dialog, which the top layer keeps out of the
 * page's transform, and moves the drawn pointer with it.
 */
export function overlayScript(font: string): string {
  return `(() => {
  if (globalThis !== globalThis.top) return
  const INK = "oklch(0.15 0.012 260)"
  let pos = { x: 1100, y: 700 }
  let zoom = null
  const layer = document.createElement("div")
  layer.setAttribute("popover", "manual")
  layer.setAttribute("aria-hidden", "true")
  layer.innerHTML = \`<style>
    @font-face { font-family: VideoGeist; src: url("${font}") format("woff2"); font-weight: 100 900 }
    [popover].v-layer { position: fixed; inset: 0; width: 100vw; height: 100vh; margin: 0;
      padding: 0; border: 0; background: transparent; overflow: visible; pointer-events: none;
      font-family: VideoGeist, sans-serif; color: #fff }
    .v-card { position: absolute; inset: 0; display: none; flex-direction: column;
      align-items: center; justify-content: center; gap: 28px; background: \${INK};
      text-align: center; padding: 0 120px }
    .v-card.on { display: flex }
    .v-card h1 { margin: 0; font-size: 60px; line-height: 1.1; font-weight: 600;
      letter-spacing: -0.03em; color: oklch(0.96 0.006 260); text-wrap: balance }
    .v-card p { margin: 0; font-size: 30px; font-weight: 500; color: oklch(0.72 0.014 260) }
    /* The brand mark as the website's header draws it in the dark theme, twice the size. */
    .v-brand { zoom: 2 }
    .v-brand [data-e2e=brand-mark] { display: inline-flex; align-items: center; gap: 8px;
      font-size: 16px; line-height: 24px; font-weight: 500; color: oklch(0.93 0.006 260) }
    .v-brand [data-e2e=brand-mark] > span:first-child { display: flex; flex-shrink: 0;
      width: 32px; height: 32px; align-items: center; justify-content: center;
      border-radius: 12px; background: oklch(0.381 0.176 305); color: #fff }
    .v-brand svg { width: 20px; height: 20px }
    .v-caption { position: absolute; left: 0; right: 0; bottom: 0; height: 84px;
      display: flex; align-items: center; justify-content: center; font-size: 32px;
      font-weight: 500; letter-spacing: -0.01em; background: oklch(0.15 0.012 260 / 0.7);
      opacity: 0; transition: opacity 250ms ease }
    .v-caption.on { opacity: 1 }
    .v-label { position: absolute; top: 10px; left: 50%; transform: translateX(-50%);
      padding: 3px 12px;
      border-radius: 999px; font-size: 20px; font-weight: 500;
      background: oklch(0.15 0.012 260 / 0.75); color: oklch(0.85 0.01 260);
      border: 1px solid oklch(0.45 0.016 260) }
    .v-pointer { position: absolute; left: 0; top: 0; width: 24px; height: 28px;
      filter: drop-shadow(0 1px 2px rgba(0,0,0,.6)) }
    .v-pointer svg { display: block; transform-origin: 3px 2px; transition: transform 90ms ease-out }
    .v-mark { position: absolute; width: 72px; height: 72px; margin: -36px 0 0 -36px;
      border-radius: 50%; box-sizing: border-box; border: 4px solid #38bdf8 }
  </style>
  <div class="v-card"><div class="v-brand"></div><h1></h1><p></p></div>
  <div class="v-caption"></div>
  <div class="v-label">Sample data</div>
  <div class="v-pointer"><svg width="24" height="28" viewBox="0 0 24 28">
    <path d="M3 2 L3 21.5 L8.3 16.4 L11.9 24.6 L15.3 23.1 L11.8 15.1 L19 14.8 Z" fill="#fff"
      stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg></div>\`
  layer.className = "v-layer"
  const $ = (selector) => layer.querySelector(selector)
  const pointer = () => $(".v-pointer")
  const shown = () => zoom
    ? { x: zoom.tx + zoom.s * (pos.x - zoom.x), y: zoom.ty + zoom.s * (pos.y - zoom.y) }
    : pos
  const place = () => {
    const p = shown()
    pointer().style.transform = \`translate(\${p.x - 3}px, \${p.y - 2}px)\`
  }
  // Back on top of the top layer, above a dialog that opened after it.
  const raise = () => {
    if (!layer.isConnected) document.documentElement.appendChild(layer)
    try { layer.hidePopover() } catch {}
    layer.showPopover()
  }
  const mount = () => {
    raise()
    place()
    new MutationObserver(() => raise()).observe(document.body, {
      subtree: true, attributes: true, attributeFilter: ["open"], childList: true,
    })
  }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", mount)
  else mount()
  addEventListener("mousemove", (e) => {
    pos = { x: e.clientX, y: e.clientY }
    place()
  }, true)
  addEventListener("mousedown", () => {
    pointer().firstElementChild.style.transform = "scale(.7)"
    const p = shown()
    const mark = document.createElement("div")
    mark.className = "v-mark"
    mark.style.left = p.x + "px"
    mark.style.top = p.y + "px"
    layer.appendChild(mark)
    mark.animate([
      { transform: "scale(.3)", opacity: 1 },
      { transform: "scale(1)", opacity: 0 },
    ], { duration: 450, easing: "ease-out", fill: "forwards" }).onfinish = () => mark.remove()
  }, true)
  addEventListener("mouseup", () => {
    pointer().firstElementChild.style.transform = ""
  }, true)

  const targets = () => [document.body, ...document.querySelectorAll("dialog[open]")]
  globalThis.__video = {
    // Hides the whole layer, for the poster: no pointer, caption or label.
    bare(on) {
      layer.style.visibility = on ? "hidden" : ""
    },
    caption(text) {
      const bar = $(".v-caption")
      if (text) bar.textContent = text
      bar.classList.toggle("on", Boolean(text))
    },
    card(card) {
      $(".v-card").classList.toggle("on", Boolean(card))
      pointer().style.visibility = card ? "hidden" : ""
      $(".v-label").style.visibility = card ? "hidden" : ""
      if (!card) return
      $(".v-brand").innerHTML = card.brand
      $(".v-card h1").textContent = card.title
      $(".v-card p").textContent = card.sub ?? ""
    },
    // Scales by s around (x, y) and moves that point to (tx, ty).
    zoom(s, x, y, tx = x, ty = y) {
      zoom = { s, x, y, tx, ty }
      // Under a modal dialog the page stays still: scaled with the dialog, its text blurs.
      const modal = document.querySelectorAll("dialog:modal")
      for (const el of modal.length ? modal : [document.body]) {
        el.style.transition = "none"
        el.style.transform = "none"
        const r = el.getBoundingClientRect()
        el.style.transformOrigin = \`\${x - r.left}px \${y - r.top}px\`
        el.getBoundingClientRect()
        el.style.transition = "transform 500ms cubic-bezier(.4, 0, .2, 1)"
        el.style.transform = \`translate(\${tx - x}px, \${ty - y}px) scale(\${s})\`
      }
      pointer().style.transition = "transform 500ms cubic-bezier(.4, 0, .2, 1)"
      place()
    },
    unzoom() {
      zoom = null
      for (const el of targets()) el.style.transform = "none"
      place()
      setTimeout(() => {
        pointer().style.transition = ""
        for (const el of targets()) {
          el.style.transition = ""
          el.style.transform = ""
          el.style.transformOrigin = ""
        }
      }, 520)
    },
  }
})()`
}

export function dataUrl(bytes: Uint8Array, type: string): string {
  let binary = ``
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `data:${type};base64,${btoa(binary)}`
}

export const pause = (page: Page, ms: number): Promise<void> => page.waitForTimeout(ms)
export const video = (page: Page, script: string): Promise<unknown> => page.evaluate(script)
export const caption = (page: Page, text: string | null): Promise<unknown> =>
  video(page, `__video.caption(${JSON.stringify(text)})`)

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** The box of an element on screen. */
export async function box(target: Locator): Promise<Box> {
  const found = await target.first().boundingBox()
  if (!found) throw new Error(`${target} has no box`)
  return found
}

/** The smallest box around all of `boxes`. */
export function union(...boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x))
  const y = Math.min(...boxes.map((b) => b.y))
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  }
}

/**
 * Zooms in on `region`: as far as it fits above the caption with a margin, between `least` (1.6×
 * unless a wide region asks for less) and 2×, with its centre in the middle of that space, and
 * never past the page's edges.
 */
export async function zoomOn(page: Page, region: Box, least = 1.6): Promise<void> {
  const room = { width: VIEWPORT.width - 80, height: VIEWPORT.height - CAPTION - 60 }
  const s = Math.max(least, Math.min(2, room.width / region.width, room.height / region.height))
  const tx = VIEWPORT.width / 2
  const ty = (VIEWPORT.height - CAPTION) / 2
  const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high)
  const x = clamp(region.x + region.width / 2, tx / s, VIEWPORT.width - (VIEWPORT.width - tx) / s)
  const y = clamp(
    region.y + region.height / 2,
    ty / s,
    VIEWPORT.height - (VIEWPORT.height - ty) / s,
  )
  await video(
    page,
    `__video.zoom(${s.toFixed(3)}, ${Math.round(x)}, ${Math.round(y)}, ${tx}, ${ty})`,
  )
}

/**
 * Zooms so that `region` ends exactly where the caption starts, as large as the frame allows (at
 * most 2×), centred across. Nothing below `region` shows above the caption, so the caption never
 * cuts a card or a row in half. Never below 1×, which would shrink the page and leave the frame's
 * edges empty: a `region` taller than the frame starts at its top and runs under the caption.
 * `region` is measured at 1×.
 */
export async function fillAboveCaption(page: Page, region: Box): Promise<void> {
  const room = VIEWPORT.height - CAPTION
  const s = Math.max(1, Math.min(2, (VIEWPORT.width - 80) / region.width, room / region.height))
  const tx = VIEWPORT.width / 2
  const x = Math.min(
    Math.max(region.x + region.width / 2, tx / s),
    VIEWPORT.width - (VIEWPORT.width - tx) / s,
  )
  const y = region.y + region.height / 2
  const ty = Math.max(room - s * region.height / 2, s * region.height / 2)
  await video(
    page,
    `__video.zoom(${s.toFixed(3)}, ${Math.round(x)}, ${Math.round(y)}, ${tx}, ${Math.round(ty)})`,
  )
}

/** Takes a zoom away off the record, between shots: the next shot starts at 1×. */
export async function unzoom(page: Page): Promise<void> {
  await video(page, `__video.unzoom()`)
  await pause(page, 600)
}

/** Waits until the page has painted its last change, so the next shot starts on it. */
export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState(`networkidle`)
  await pause(page, 500)
}
