const { createClient } = require('@supabase/supabase-js')
const { clientIp, hashToken, takeRateLimit } = require('./first-blood-core.cjs')
const {
  WRAPPED_START_MS,
  WRAPPED_LOCK_MS,
  isLocked,
  buildPlayerWrapped,
  buildSquadWrapped,
} = require('./first-blood-wrapped-stats.cjs')

const WRAPPED_DB_TIMEOUT_MS = 8000
const PAGE_SIZE = 500
const MAX_MATCHES = 5000
const CACHE_MAX_ENTRIES = 120
const PRE_LOCK_TTL_MS = 2 * 60 * 1000

// Warm-instance response cache (2 min pre-lock; permanent after Dec 15 3 PM PT lock-in).
const responseCache = new Map()

const WRAPPED_SELECT = [
  'match_id',
  'game_created_at',
  'participants:match_data->participants',
  'first_blood:match_data->firstBlood',
  'game_time:match_data->liveData->gameTime',
  'win:match_data->win',
  'winning_team:match_data->winningTeam',
].join(',')

function wrappedDatabaseOptions() {
  return {
    auth: { persistSession: false },
    global: {
      fetch(input, init = {}) {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(new Error('Database request timed out')), WRAPPED_DB_TIMEOUT_MS)
        const sourceSignal = init.signal
        const abort = () => controller.abort(sourceSignal.reason)
        if (sourceSignal) {
          if (sourceSignal.aborted) abort()
          else sourceSignal.addEventListener('abort', abort, { once: true })
        }
        return fetch(input, { ...init, signal: controller.signal }).finally(() => {
          clearTimeout(timer)
          sourceSignal?.removeEventListener('abort', abort)
        })
      },
    },
  }
}

function reply(statusCode, body, cacheSeconds = 0) {
  const headers = {
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': cacheSeconds > 0
      ? `public, max-age=${cacheSeconds}, stale-while-revalidate=${cacheSeconds * 4}`
      : 'no-store',
  }
  return { statusCode, headers, body: JSON.stringify(body) }
}

function readCache(key, nowMs) {
  const entry = responseCache.get(key)
  if (!entry) return null
  if (!entry.locked && nowMs > entry.expiresAt) {
    responseCache.delete(key)
    return null
  }
  return entry.payload
}

function writeCache(key, payload, nowMs, locked) {
  if (responseCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = responseCache.keys().next().value
    if (oldestKey !== undefined) responseCache.delete(oldestKey)
  }
  responseCache.set(key, {
    payload,
    locked,
    expiresAt: locked ? Infinity : nowMs + PRE_LOCK_TTL_MS,
  })
}

async function fetchWrappedMatchesViaRpc(db, identity = null) {
  const rows = []
  for (let offset = 0; offset < MAX_MATCHES; offset += PAGE_SIZE) {
    const { data, error } = await db.rpc('first_blood_wrapped_matches', {
      p_start_ms: WRAPPED_START_MS,
      p_end_ms: WRAPPED_LOCK_MS,
      p_identity: identity,
      p_limit: PAGE_SIZE,
      p_offset: offset,
    })
    if (error) throw error
    if (!data?.length) break
    rows.push(...data)
    if (data.length < PAGE_SIZE) break
  }
  return rows
}

async function fetchWrappedMatchesFallback(db, identity = null) {
  const rows = []
  for (let offset = 0; offset < MAX_MATCHES; offset += PAGE_SIZE) {
    let query = db
      .from('first_blood_matches')
      .select(WRAPPED_SELECT)
      .gte('game_created_at', WRAPPED_START_MS)
      .lte('game_created_at', WRAPPED_LOCK_MS)
      .order('game_created_at', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1)

    if (identity) {
      query = query.contains('participant_ids', [identity])
    }

    const { data, error } = await query
    if (error) throw error
    if (!data?.length) break
    rows.push(...data)
    if (data.length < PAGE_SIZE) break
  }
  return rows
}

async function fetchWrappedMatches(db, identity = null) {
  try {
    return await fetchWrappedMatchesViaRpc(db, identity)
  } catch (rpcError) {
    // Gracefully fall back if the optional compact RPC hasn't been migrated yet.
    const msg = String(rpcError?.message || '')
    if (/first_blood_wrapped_matches|does not exist|schema cache|42883/i.test(msg)) {
      return fetchWrappedMatchesFallback(db, identity)
    }
    throw rpcError
  }
}

exports.handler = async event => {
  if (event.httpMethod !== 'GET') return reply(405, { error: 'Method not allowed' })

  const params = event.queryStringParameters || {}
  const mode = String(params.mode || 'player').toLowerCase()
  if (mode !== 'player' && mode !== 'squad') {
    return reply(400, { error: 'Mode must be "player" or "squad"' })
  }

  let riotId = ''
  let identity = null
  if (mode === 'player') {
    const gameName = String(params.gameName || '').trim()
    const tagLine = String(params.tagLine || '').replace(/^#/, '').trim()
    if (!gameName || !tagLine || gameName.length > 32 || tagLine.length > 16 || /[#\u0000-\u001f]/.test(gameName) || /[#\u0000-\u001f]/.test(tagLine)) {
      return reply(400, { error: 'Enter a valid player name and tag' })
    }
    riotId = `${gameName}#${tagLine}`
    identity = riotId.normalize('NFKC').toLowerCase()
  }

  const nowMs = Date.now()
  const locked = isLocked(nowMs)
  const cacheSeconds = locked ? 86400 : 120
  const cacheKey = mode === 'squad' ? 'squad' : `player:${identity}`

  const cached = readCache(cacheKey, nowMs)
  if (cached) return reply(200, cached, cacheSeconds)

  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, wrappedDatabaseOptions())

  try {
    const address = hashToken(clientIp(event)).slice(0, 24)
    const allowedMinute = await takeRateLimit(db, `wrapped-minute:${address}`, 40, 60)
    const allowedDay = await takeRateLimit(db, `wrapped-day:${address}`, 500, 86400)
    if (!allowedMinute || !allowedDay) {
      return reply(429, { error: 'Wrapped limit reached; try again shortly' })
    }
  } catch (error) {
    console.warn('Wrapped rate limiter skipped:', error.message)
  }

  let rows
  try {
    rows = await fetchWrappedMatches(db, identity)
  } catch (error) {
    console.error('Wrapped lookup failed:', error)
    return reply(503, { error: '2026 Wrapped service temporarily unavailable; try again shortly' })
  }

  const payload = mode === 'squad'
    ? buildSquadWrapped(rows, { nowMs })
    : buildPlayerWrapped(rows, riotId, { nowMs })

  writeCache(cacheKey, payload, nowMs, locked)
  return reply(200, payload, cacheSeconds)
}
