function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = String(text || '').split(/\s+/)
  let line = ''
  let lines = 0
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i]
    if (ctx.measureText(test).width > maxWidth && line) {
      lines += 1
      if (lines >= maxLines) {
        ctx.fillText(`${line.slice(0, -1)}…`, x, y)
        return y + lineHeight
      }
      ctx.fillText(line, x, y)
      line = words[i]
      y += lineHeight
    } else {
      line = test
    }
  }
  if (line) {
    ctx.fillText(line, x, y)
    y += lineHeight
  }
  return y
}

function drawFittedText(ctx, text, x, y, maxWidth, baseSize, minSize = 28, weight = 900) {
  let size = baseSize
  ctx.font = `${weight} ${size}px Inter, system-ui, sans-serif`
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 2
    ctx.font = `${weight} ${size}px Inter, system-ui, sans-serif`
  }
  ctx.fillText(text, x, y, maxWidth)
}

function shortName(riotId) {
  return String(riotId || '').split('#')[0] || riotId
}

function triggerDownload(canvas, filename) {
  const link = document.createElement('a')
  link.download = filename
  link.href = canvas.toDataURL('image/png')
  link.click()
}

async function copyCanvasToClipboard(canvas) {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('Image clipboard not supported in this browser')
  }
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not encode PNG'))), 'image/png')
  })
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
}

const ACCENT_HEX = {
  red: '#ef4444',
  crimson: '#f43f5e',
  amber: '#f59e0b',
  fuchsia: '#e879f9',
  violet: '#a78bfa',
  emerald: '#34d399',
  cyan: '#22d3ee',
  orange: '#fb923c',
}

function paintBackdrop(ctx, w, h, accentHex) {
  ctx.fillStyle = '#09090f'
  ctx.fillRect(0, 0, w, h)

  const g1 = ctx.createRadialGradient(w * 0.85, h * 0.12, 20, w * 0.85, h * 0.12, 620)
  g1.addColorStop(0, `${accentHex}44`)
  g1.addColorStop(1, 'transparent')
  ctx.fillStyle = g1
  ctx.fillRect(0, 0, w, h)

  const g2 = ctx.createRadialGradient(w * 0.15, h * 0.88, 20, w * 0.15, h * 0.88, 560)
  g2.addColorStop(0, '#ef444428')
  g2.addColorStop(1, 'transparent')
  ctx.fillStyle = g2
  ctx.fillRect(0, 0, w, h)

  // Subtle top bar
  ctx.fillStyle = accentHex
  ctx.fillRect(0, 0, w, 10)
}

function drawStatBox(ctx, x, y, w, h, label, value, sub = '', valueColor = '#ffffff') {
  roundRect(ctx, x, y, w, h, 20)
  ctx.fillStyle = 'rgba(255,255,255,0.05)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = '#9ca3af'
  ctx.font = '700 20px Inter, system-ui, sans-serif'
  ctx.fillText(label.toUpperCase(), x + 26, y + 40)

  ctx.fillStyle = valueColor
  ctx.font = '900 48px Inter, system-ui, sans-serif'
  ctx.fillText(String(value), x + 26, y + 98)

  if (sub) {
    ctx.fillStyle = '#cbd5e1'
    ctx.font = '500 20px Inter, system-ui, sans-serif'
    ctx.fillText(sub, x + 26, y + 132)
  }
}

function renderPlayerWrappedCanvas(data) {
  const w = 1080
  const h = 1350
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  const accent = ACCENT_HEX[data.archetype?.accent] || '#ef4444'

  paintBackdrop(ctx, w, h, accent)

  // Eyebrow
  ctx.fillStyle = accent
  ctx.font = '800 24px Inter, system-ui, sans-serif'
  ctx.fillText('FIRST BLOOD WRAPPED · 2026 · ARAM: MAYHEM', 64, 84)

  // Player Riot ID (auto-fitted so long Riot IDs never clip)
  ctx.fillStyle = '#ffffff'
  drawFittedText(ctx, data.player.riotId, 64, 166, w - 128, 68, 36, 900)

  // Archetype pill
  roundRect(ctx, 64, 198, w - 128, 134, 24)
  ctx.fillStyle = `${accent}22`
  ctx.fill()
  ctx.strokeStyle = `${accent}88`
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = accent
  ctx.font = '800 20px Inter, system-ui, sans-serif'
  ctx.fillText('2026 ARCHETYPE', 92, 238)

  ctx.fillStyle = '#ffffff'
  drawFittedText(ctx, data.archetype?.title || 'The Mayhem Regular', 92, 286, w - 184, 40, 26, 900)

  ctx.fillStyle = '#d1d5db'
  ctx.font = '500 22px Inter, system-ui, sans-serif'
  ctx.fillText(data.archetype?.tagline || '', 92, 316, w - 184)

  // 2x2 Primary Stats
  const boxW = (w - 128 - 24) / 2
  const boxH = 156
  drawStatBox(ctx, 64, 364, boxW, boxH, 'Mayhem Games', data.volume.games, `~${data.volume.estimatedHours} hrs on the Abyss`)
  drawStatBox(
    ctx, 64 + boxW + 24, 364, boxW, boxH,
    'Win Rate',
    data.volume.winRate != null ? `${data.volume.winRate}%` : '—',
    data.volume.completedGames ? `${data.volume.wins}W · ${data.volume.losses}L` : 'Outcomes untracked',
    data.volume.winRate == null ? '#e5e7eb' : (data.volume.winRate >= 50 ? '#34d399' : '#f87171'),
  )
  drawStatBox(
    ctx, 64, 364 + boxH + 22, boxW, boxH,
    'First Bloods',
    data.firstBlood.firstBloods,
    data.firstBlood.fastestFB ? `Fastest: ${data.firstBlood.fastestFB.timeLabel} (${data.firstBlood.fastestFB.champion})` : `${data.firstBlood.fbRate}% FB rate`,
    '#f43f5e',
  )
  drawStatBox(
    ctx, 64 + boxW + 24, 364 + boxH + 22, boxW, boxH,
    'First Deaths',
    data.firstBlood.firstDeaths,
    data.firstBlood.fastestFD ? `Fastest: ${data.firstBlood.fastestFD.timeLabel} (${data.firstBlood.fastestFD.champion})` : `${data.firstBlood.fdRate}% FD rate`,
    '#fbbf24',
  )

  // Highlights Panel
  const panelY = 724
  roundRect(ctx, 64, panelY, w - 128, 480, 24)
  ctx.fillStyle = 'rgba(255,255,255,0.04)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.1)'
  ctx.lineWidth = 2
  ctx.stroke()

  const rows = [
    ['#1 CHAMPION', data.champions.topChampions[0] ? `${data.champions.topChampions[0].name} (${data.champions.topChampions[0].games} games${data.champions.topChampions[0].winRate != null ? ` · ${data.champions.topChampions[0].winRate}% WR` : ''})` : '—'],
    ['RIDE-OR-DIE DUO', data.squad.rideOrDie ? `${data.squad.rideOrDie.name} (${data.squad.rideOrDie.games} games${data.squad.rideOrDie.winRate != null ? ` · ${data.squad.rideOrDie.winRate}% WR` : ''})` : 'Solo queue lone wolf'],
    ['BIGGEST SQUAD', data.squad.biggestRecurringSquad ? `${data.squad.biggestRecurringSquad.size}-Stack (${data.squad.biggestRecurringSquad.games}g${data.squad.biggestRecurringSquad.completed > 0 ? ` · ${data.squad.biggestRecurringSquad.wins}W-${data.squad.biggestRecurringSquad.losses}L` : ''}): ${data.squad.biggestRecurringSquad.members.map(shortName).join(', ')}` : '—'],
    ['PEAK POP-OFF', data.peaks.bestKillGame ? `${data.peaks.bestKillGame.kills} kills on ${data.peaks.bestKillGame.champion} (${data.peaks.bestKillGame.dateLabel})` : `${data.peaks.pentakills.total} Pentakills`],
    [
      data.mayhem.topAugments[0] ? '#1 AUGMENT' : 'SIGNATURE HABIT',
      data.mayhem.topAugments[0]
        ? `${data.mayhem.topAugments[0].name} (${data.mayhem.topAugments[0].games} picks)`
        : data.mayhem.heartsteels > 0
          ? `${data.mayhem.heartsteels} Heartsteels built · ${data.volume.peakHour.label} peak hour`
          : `Peak hour: ${data.volume.peakHour.label} PT`,
    ],
  ]

  let cursorY = panelY + 52
  for (const [label, value] of rows) {
    ctx.fillStyle = accent
    ctx.font = '800 18px Inter, system-ui, sans-serif'
    ctx.fillText(label, 96, cursorY)

    ctx.fillStyle = '#f3f4f6'
    ctx.font = '700 26px Inter, system-ui, sans-serif'
    cursorY = wrapText(ctx, value, 96, cursorY + 32, w - 192, 32, 2) + 26
  }

  // Footer
  ctx.fillStyle = '#6b7280'
  ctx.font = '600 22px Inter, system-ui, sans-serif'
  ctx.fillText(data.locked ? '2026 FINAL ARCHIVE · LOCKED DEC 20' : `LIVE PREVIEW · LOCKS ${data.lockLabel.toUpperCase()}`, 64, h - 56)

  ctx.fillStyle = '#9ca3af'
  ctx.textAlign = 'right'
  ctx.fillText('FIRST BLOOD · QUEUE 2400', w - 64, h - 56)

  return canvas
}

export function downloadPlayerWrappedCard(data) {
  const canvas = renderPlayerWrappedCanvas(data)
  const slug = data.player.gameName.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'player'
  triggerDownload(canvas, `first-blood-wrapped-2026-${slug}.png`)
}

export async function copyPlayerWrappedCard(data) {
  const canvas = renderPlayerWrappedCanvas(data)
  await copyCanvasToClipboard(canvas)
}

function renderSquadWrappedCanvas(data) {
  const w = 1080
  const h = 1350
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  const accent = '#ef4444'

  paintBackdrop(ctx, w, h, accent)

  ctx.fillStyle = '#f43f5e'
  ctx.font = '800 24px Inter, system-ui, sans-serif'
  ctx.fillText('THE 2026 FIRST BLOOD AWARDS · ARAM: MAYHEM', 64, 84)

  ctx.fillStyle = '#ffffff'
  ctx.font = '900 66px Inter, system-ui, sans-serif'
  ctx.fillText('SQUAD WRAPPED 2026', 64, 166)

  const boxW = (w - 128 - 24) / 2
  const boxH = 152
  drawStatBox(ctx, 64, 210, boxW, boxH, 'Recorded Games', data.overview.totalMatches, `~${data.overview.estimatedHours} hrs combined`)
  drawStatBox(ctx, 64 + boxW + 24, 210, boxW, boxH, 'Pentakills', data.overview.totalPentakills, `${data.overview.uniquePlayers} players encountered`, '#e879f9')

  const awards = [
    [
      'BIGGEST RECURRING SQUAD',
      data.squads.biggestRecurringSquad
        ? `${data.squads.biggestRecurringSquad.size}-Stack (${data.squads.biggestRecurringSquad.games}g · ${data.squads.biggestRecurringSquad.winRate ?? '—'}% WR): ${data.squads.biggestRecurringSquad.members.map(shortName).join(', ')}`
        : '—',
    ],
    [
      'INSEPARABLE DUO',
      data.squads.inseparableDuo
        ? `${data.squads.inseparableDuo.players.map(shortName).join(' + ')} (${data.squads.inseparableDuo.games} games together)`
        : '—',
    ],
    [
      'DREAM TEAM VS. CURSED DUO',
      [
        data.squads.dreamTeamDuo ? `Best: ${data.squads.dreamTeamDuo.players.map(shortName).join(' + ')} (${data.squads.dreamTeamDuo.winRate}%)` : null,
        data.squads.cursedDuo ? `Cursed: ${data.squads.cursedDuo.players.map(shortName).join(' + ')} (${data.squads.cursedDuo.winRate}%)` : null,
      ].filter(Boolean).join('  ·  ') || '—',
    ],
    [
      '#1 EXECUTIONER',
      data.executioners.topFirstBloods[0]
        ? `${data.executioners.topFirstBloods[0].name} — ${data.executioners.topFirstBloods[0].firstBloods} First Bloods (${data.executioners.topFirstBloods[0].rate}%)`
        : '—',
    ],
    [
      '#1 FIRST-DEATH MAGNET',
      data.hallOfShame.topFirstDeaths[0]
        ? `${data.hallOfShame.topFirstDeaths[0].name} — ${data.hallOfShame.topFirstDeaths[0].firstDeaths} First Deaths (${data.hallOfShame.topFirstDeaths[0].rate}%)`
        : '—',
    ],
    [
      'FASTEST FIRST BLOOD OF 2026',
      data.executioners.fastestFirstBlood
        ? `${data.executioners.fastestFirstBlood.timeLabel} — ${shortName(data.executioners.fastestFirstBlood.killer)} deleted ${shortName(data.executioners.fastestFirstBlood.victim)}`
        : '—',
    ],
    [
      'SINGLE-GAME KILL RECORD',
      data.popOffs.killRecord
        ? `${data.popOffs.killRecord.kills} kills — ${shortName(data.popOffs.killRecord.player)} on ${data.popOffs.killRecord.champion} (${data.popOffs.killRecord.dateLabel})`
        : '—',
    ],
  ]

  roundRect(ctx, 64, 392, w - 128, 856, 24)
  ctx.fillStyle = 'rgba(255,255,255,0.04)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.1)'
  ctx.lineWidth = 2
  ctx.stroke()

  let cursorY = 436
  for (const [label, value] of awards) {
    ctx.fillStyle = '#f43f5e'
    ctx.font = '800 17px Inter, system-ui, sans-serif'
    ctx.fillText(label, 96, cursorY)

    ctx.fillStyle = '#f8fafc'
    ctx.font = '700 24px Inter, system-ui, sans-serif'
    cursorY = wrapText(ctx, value, 96, cursorY + 29, w - 192, 29, 2) + 22
  }

  ctx.fillStyle = '#6b7280'
  ctx.font = '600 22px Inter, system-ui, sans-serif'
  ctx.fillText(data.locked ? '2026 FINAL ARCHIVE · LOCKED DEC 20' : `LIVE PREVIEW · LOCKS ${data.lockLabel.toUpperCase()}`, 64, h - 56)

  ctx.fillStyle = '#9ca3af'
  ctx.textAlign = 'right'
  ctx.fillText('FIRST BLOOD · QUEUE 2400', w - 64, h - 56)

  return canvas
}

export function downloadSquadWrappedCard(data) {
  const canvas = renderSquadWrappedCanvas(data)
  triggerDownload(canvas, 'first-blood-squad-wrapped-2026.png')
}

export async function copySquadWrappedCard(data) {
  const canvas = renderSquadWrappedCanvas(data)
  await copyCanvasToClipboard(canvas)
}
