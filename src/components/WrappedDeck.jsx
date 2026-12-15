import { useCallback, useEffect, useRef, useState } from 'react'

const AUTO_ADVANCE_MS = 8500

const BACKGROUNDS = {
  crimson: 'from-rose-950 via-[#16070d] to-[#09090f]',
  red: 'from-red-950 via-[#1a0808] to-[#09090f]',
  emerald: 'from-emerald-950 via-[#071813] to-[#09090f]',
  fuchsia: 'from-fuchsia-950 via-[#1a0822] to-[#09090f]',
  violet: 'from-violet-950 via-[#120a24] to-[#09090f]',
  amber: 'from-amber-950 via-[#1c1206] to-[#09090f]',
  cyan: 'from-cyan-950 via-[#071820] to-[#09090f]',
  orange: 'from-orange-950 via-[#1c0d06] to-[#09090f]',
}

const GLOWS = {
  crimson: 'bg-rose-500/20',
  red: 'bg-red-500/20',
  emerald: 'bg-emerald-400/20',
  fuchsia: 'bg-fuchsia-500/20',
  violet: 'bg-violet-500/20',
  amber: 'bg-amber-400/20',
  cyan: 'bg-cyan-400/20',
  orange: 'bg-orange-500/20',
}

export default function WrappedDeck({
  slides,
  headerLabel,
  lockBadge,
  onExit,
  onToggleOverview,
  overviewMode = false,
}) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [progress, setProgress] = useState(0)
  const touchStartX = useRef(null)

  const total = slides.length
  const safeIndex = Math.min(index, Math.max(0, total - 1))
  const current = slides[safeIndex]

  const goNext = useCallback(() => {
    setIndex(i => (i < total - 1 ? i + 1 : i))
    setProgress(0)
  }, [total])

  const goPrev = useCallback(() => {
    setIndex(i => (i > 0 ? i - 1 : 0))
    setProgress(0)
  }, [])

  const jumpTo = useCallback(target => {
    setIndex(Math.max(0, Math.min(total - 1, target)))
    setProgress(0)
  }, [total])

  // Keyboard navigation
  useEffect(() => {
    if (overviewMode) return
    const onKey = e => {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault()
        goNext()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        goPrev()
      } else if (e.key === ' ') {
        e.preventDefault()
        setPaused(p => !p)
      } else if (e.key === 'Escape' && onExit) {
        onExit()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goNext, goPrev, onExit, overviewMode])

  // Auto-advance timer (stops on final share slide or when paused)
  useEffect(() => {
    if (overviewMode || paused || safeIndex >= total - 1) {
      setProgress(100)
      return
    }
    setProgress(0)
    const start = performance.now()
    let rafId
    const tick = now => {
      const elapsed = now - start
      const pct = Math.min(100, (elapsed / AUTO_ADVANCE_MS) * 100)
      setProgress(pct)
      if (elapsed >= AUTO_ADVANCE_MS) {
        setIndex(i => (i < total - 1 ? i + 1 : i))
      } else {
        rafId = requestAnimationFrame(tick)
      }
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [safeIndex, paused, total, overviewMode])

  if (!current) return null

  const theme = current.theme || 'crimson'
  const bgGradient = BACKGROUNDS[theme] || BACKGROUNDS.crimson
  const glowColor = GLOWS[theme] || GLOWS.crimson

  const handleSurfaceClick = e => {
    // Ignore clicks on interactive buttons/links inside the slide
    if (e.target.closest('button, a, input, select, [data-no-advance]')) return
    const rect = e.currentTarget.getBoundingClientRect()
    const relX = (e.clientX - rect.left) / rect.width
    if (relX < 0.5) goPrev()
    else goNext()
  }

  const handleTouchStart = e => {
    touchStartX.current = e.touches[0]?.clientX ?? null
  }

  const handleTouchEnd = e => {
    if (touchStartX.current == null) return
    const delta = (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current
    touchStartX.current = null
    if (Math.abs(delta) > 45) {
      if (delta < 0) goNext()
      else goPrev()
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-[#09090f] text-white select-none overflow-hidden"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Dynamic story backdrop */}
      <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${bgGradient} transition-colors duration-700`} />
      <div className={`pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full blur-3xl ${glowColor} transition-colors duration-700 wrapped-orb`} />
      <div className={`pointer-events-none absolute -bottom-32 -left-24 h-[26rem] w-[26rem] rounded-full blur-3xl ${glowColor} opacity-60 transition-colors duration-700 wrapped-orb-alt`} />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.8) 1px, transparent 1px)', backgroundSize: '28px 28px' }}
      />

      {/* Top progress bars & header controls (div avoids site-wide theme header glow rules) */}
      <div role="banner" className="relative z-20 mx-auto w-full max-w-3xl px-4 pt-3 sm:px-6 sm:pt-4 shrink-0">
        <div className="flex gap-1.5" role="tablist" aria-label="Story slides">
          {slides.map((slide, i) => {
            const fill = i < safeIndex
              ? 100
              : i === safeIndex
                ? (paused || safeIndex >= total - 1 ? 100 : progress)
                : 0
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={i === safeIndex}
                aria-label={`Slide ${i + 1}: ${slide.shortLabel || slide.id}`}
                onClick={() => jumpTo(i)}
                className="flex-1 py-2 -my-1 cursor-pointer group focus:outline-none"
              >
                <span className="block h-1.5 w-full rounded-full bg-white/20 overflow-hidden group-hover:bg-white/35 transition-colors pointer-events-none">
                  <span
                    className="block h-full rounded-full bg-white transition-[width] duration-75"
                    style={{ width: `${fill}%` }}
                  />
                </span>
              </button>
            )
          })}
        </div>

        <div className="mt-3 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-bold tracking-wider uppercase text-white/90 truncate">{headerLabel}</span>
            {lockBadge && (
              <span className="hidden sm:inline-flex items-center rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-white/80 shrink-0">
                {lockBadge}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaused(p => !p)}
              className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold text-white/90 hover:bg-white/20 transition-colors"
              title="Pause or resume auto-advance (Space)"
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
            {onToggleOverview && (
              <button
                type="button"
                onClick={onToggleOverview}
                className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold text-white/90 hover:bg-white/20 transition-colors"
              >
                All Cards
              </button>
            )}
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold text-white/90 hover:bg-white/20 transition-colors"
                aria-label="Exit Wrapped"
              >
                Exit
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Desktop side navigation buttons for unmistakable click targets */}
      <button
        type="button"
        onClick={e => { e.stopPropagation(); goPrev() }}
        disabled={safeIndex === 0}
        aria-label="Previous slide"
        className="hidden lg:grid place-items-center fixed left-5 top-1/2 -translate-y-1/2 z-40 h-12 w-12 rounded-full border border-white/15 bg-white/10 text-white text-xl font-bold hover:bg-white/20 active:scale-95 disabled:opacity-20 disabled:cursor-not-allowed transition cursor-pointer"
      >
        <span className="pointer-events-none">‹</span>
      </button>
      <button
        type="button"
        onClick={e => { e.stopPropagation(); goNext() }}
        disabled={safeIndex >= total - 1}
        aria-label="Next slide"
        className="hidden lg:grid place-items-center fixed right-5 top-1/2 -translate-y-1/2 z-40 h-12 w-12 rounded-full border border-white/15 bg-white/10 text-white text-xl font-bold hover:bg-white/20 active:scale-95 disabled:opacity-20 disabled:cursor-not-allowed transition cursor-pointer"
      >
        <span className="pointer-events-none">›</span>
      </button>

      {/* Main story stage */}
      <main
        onClick={handleSurfaceClick}
        className="relative z-10 flex-1 overflow-y-auto px-4 py-6 sm:px-6 flex flex-col"
      >
        <div
          key={current.id}
          className="mx-auto w-full max-w-2xl my-auto"
        >
          {current.render()}
        </div>
      </main>

      {/* Bottom navigation bar (extra bottom padding clears mobile bars & Netlify Preview drawer) */}
      <footer className="relative z-40 mx-auto w-full max-w-3xl px-4 pb-8 pt-2 sm:px-6 sm:pb-10 flex flex-col gap-2 shrink-0">
        <div
          aria-hidden={safeIndex !== 0}
          className={`text-center text-[11px] font-medium text-white/50 transition-opacity duration-300 ${
            safeIndex === 0 ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          Tap left / right or use <span className="font-bold text-white/75">← →</span> keys · <span className="font-bold text-white/75">Space</span> to pause
        </div>
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={e => { e.stopPropagation(); goPrev() }}
            disabled={safeIndex === 0}
            className="min-h-[44px] min-w-[108px] rounded-xl border border-white/15 bg-white/10 px-5 py-2.5 text-xs font-bold tracking-wide uppercase hover:bg-white/20 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
          >
            <span className="pointer-events-none">← Back</span>
          </button>

          <span className="text-[11px] font-semibold tracking-widest uppercase text-white/55 text-center">
            {safeIndex + 1} / {total} · {current.shortLabel}
          </span>

          {safeIndex < total - 1 ? (
            <button
              type="button"
              onClick={e => { e.stopPropagation(); goNext() }}
              className="min-h-[44px] min-w-[108px] rounded-xl bg-white text-black px-5 py-2.5 text-xs font-extrabold tracking-wide uppercase hover:bg-white/90 active:scale-95 transition cursor-pointer"
            >
              <span className="pointer-events-none">Next →</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={e => { e.stopPropagation(); jumpTo(0) }}
              className="min-h-[44px] min-w-[108px] rounded-xl border border-white/25 bg-white/15 px-5 py-2.5 text-xs font-bold tracking-wide uppercase hover:bg-white/25 active:scale-95 transition cursor-pointer"
            >
              <span className="pointer-events-none">Replay ↺</span>
            </button>
          )}
        </div>
      </footer>
    </div>
  )
}
