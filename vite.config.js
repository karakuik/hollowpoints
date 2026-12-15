import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { defineConfig } from 'vite'
import mdx from '@mdx-js/rollup'
import react from '@vitejs/plugin-react'
import remarkFrontmatter from 'remark-frontmatter'
import remarkMdxFrontmatter from 'remark-mdx-frontmatter'
import rehypePrettyCode from 'rehype-pretty-code'

function localWrappedDevPlugin() {
  return {
    name: 'first-blood-wrapped-local-dev',
    configureServer(server) {
      const require = createRequire(import.meta.url)
      const statsPath = path.resolve(process.cwd(), 'netlify/functions/first-blood-wrapped-stats.cjs')
      const matchesPath = process.env.FIRST_BLOOD_LOCAL_MATCHES
        || path.resolve(process.cwd(), '..', 'First Blood', 'data', 'matches.json')

      let cachedMatches = null
      let cachedMtime = 0
      const loadLocalMatches = () => {
        if (!fs.existsSync(matchesPath)) return null
        const stat = fs.statSync(matchesPath)
        if (!cachedMatches || stat.mtimeMs !== cachedMtime) {
          cachedMatches = JSON.parse(fs.readFileSync(matchesPath, 'utf8'))
          cachedMtime = stat.mtimeMs
        }
        return cachedMatches
      }

      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/.netlify/functions/first-blood-wrapped')) return next()
        try {
          const matches = loadLocalMatches()
          if (!matches) {
            res.statusCode = 503
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: `Local preview matches file not found at ${matchesPath}` }))
            return
          }
          // Re-require so edits to stats engine hot-reload in dev
          delete require.cache[statsPath]
          const { buildPlayerWrapped, buildSquadWrapped } = require(statsPath)
          const url = new URL(req.url, 'http://localhost')
          const mode = (url.searchParams.get('mode') || 'player').toLowerCase()
          let payload
          if (mode === 'squad') {
            payload = buildSquadWrapped(matches)
          } else {
            const gameName = (url.searchParams.get('gameName') || '').trim()
            const tagLine = (url.searchParams.get('tagLine') || '').replace(/^#/, '').trim()
            if (!gameName || !tagLine) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: 'Enter a valid player name and tag' }))
              return
            }
            payload = buildPlayerWrapped(matches, `${gameName}#${tagLine}`)
          }
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(payload))
        } catch (error) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: error.message || 'Local Wrapped preview failed' }))
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [
    localWrappedDevPlugin(),
    {
      enforce: 'pre',
      ...mdx({
        remarkPlugins: [remarkFrontmatter, remarkMdxFrontmatter],
        rehypePlugins: [[rehypePrettyCode, { theme: 'github-dark', keepBackground: false }]],
      }),
    },
    react({ include: /\.(jsx|js|mdx|md|tsx|ts)$/ }),
  ],
})
