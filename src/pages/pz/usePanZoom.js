// Drag to pan, buttons / pinch / ctrl+wheel to zoom. Plain wheel is left alone so the
// page still scrolls past the tree. The transform is written straight to the DOM:
// re-rendering the tree on every pointer move would be wasteful.
import { useCallback, useEffect, useRef } from 'react'

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export default function usePanZoom(size, onMove) {
  const stage = useRef(null), world = useRef(null)
  const s = useRef({ view: { x: 0, y: 0, z: 1 }, fingers: new Map(), dist: 0, moved: false }).current
  const cb = useRef(onMove)
  cb.current = onMove

  const paint = useCallback(() => {
    if (world.current) world.current.style.transform = `translate(${s.view.x}px,${s.view.y}px) scale(${s.view.z})`
  }, [s])

  const fit = useCallback(() => {
    if (!stage.current) return
    const w = stage.current.clientWidth, h = stage.current.clientHeight
    const z = clamp(Math.min((w - 30) / size.W, (h - 24) / size.H), 0.5, 1.1)
    // too wide to fit: start at the finished item, on the right
    s.view = { z, x: size.W * z > w ? w - size.W * z - 6 : (w - size.W * z) / 2, y: (h - size.H * z) / 2 }
    paint()
  }, [size.W, size.H, paint, s])

  const zoom = useCallback((f, cx, cy) => {
    const el = stage.current
    cx ??= el.clientWidth / 2; cy ??= el.clientHeight / 2
    const z = clamp(s.view.z * f, 0.25, 2), k = z / s.view.z
    s.view = { z, x: cx - (cx - s.view.x) * k, y: cy - (cy - s.view.y) * k }
    paint(); cb.current?.()
  }, [paint, s])

  useEffect(() => {
    const ro = new ResizeObserver(fit)
    ro.observe(stage.current)
    return () => ro.disconnect()
  }, [fit])

  useEffect(() => {
    const el = stage.current
    const wheel = (e) => {
      const b = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.006), e.clientX - b.left, e.clientY - b.top) }
      else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); s.view.x -= e.deltaX; paint(); cb.current?.() }
    }
    const down = (e) => {
      if (e.target.closest('.zoom')) return
      if (!s.fingers.size) s.moved = false
      s.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); s.dist = 0
    }
    const move = (e) => {
      const p = s.fingers.get(e.pointerId)
      if (!p) return
      const now = { x: e.clientX, y: e.clientY }
      if (s.fingers.size === 2) {
        s.fingers.set(e.pointerId, now)
        const [a, b] = [...s.fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = el.getBoundingClientRect()
        if (s.dist) zoom(d / s.dist, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top)
        s.dist = d; s.moved = true
        return
      }
      const dx = now.x - p.x, dy = now.y - p.y
      if (!s.moved && Math.hypot(dx, dy) < 5) return
      if (!s.moved) { s.moved = true; cb.current?.(); el.classList.add('drag') }
      s.view.x += dx; s.view.y += dy
      s.fingers.set(e.pointerId, now); paint()
    }
    const lift = (e) => { s.fingers.delete(e.pointerId); s.dist = 0; if (!s.fingers.size) el.classList.remove('drag') }
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', lift)
    window.addEventListener('pointercancel', lift)
    return () => {
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', lift)
      window.removeEventListener('pointercancel', lift)
    }
  }, [paint, zoom, s])

  return { stage, world, fit, zoom, dragging: () => s.fingers.size > 0, wasDrag: () => s.moved }
}
