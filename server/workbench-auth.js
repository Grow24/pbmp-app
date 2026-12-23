/** Optional workbench key. When the key is empty, the current open workbench stays open. */

function envFirst(env, names) {
  for (const key of names) {
    const value = env?.[key]
    if (value == null) continue
    const trimmed = String(value).trim()
    if (!trimmed || trimmed.includes('${')) continue
    return trimmed
  }
  return ''
}

export function workbenchKey(env = process.env) {
  return envFirst(env, ['PBMP_WORKBENCH_KEY'])
}

export function workbenchAuthRequired(env = process.env) {
  return Boolean(workbenchKey(env))
}

export function readPresentedKey(req) {
  const header = String(req.get?.('x-pbmp-workbench-key') || req.headers?.['x-pbmp-workbench-key'] || '').trim()
  if (header) return header
  const auth = String(req.get?.('authorization') || req.headers?.authorization || '')
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim()
  const cookie = String(req.headers?.cookie || '')
  const match = cookie.match(/(?:^|;\s*)pbmp_workbench_key=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : ''
}

export function workbenchKeyMatches(presented, env = process.env) {
  const expected = workbenchKey(env)
  if (!expected) return true
  return Boolean(presented) && presented === expected
}

export function isPublicWorkbenchPath(pathName) {
  const path = String(pathName || '')
  return path === '/api/health'
    || path === '/api/workbench/session'
    || path.startsWith('/api/channels/whatsapp')
    || path.startsWith('/api/payments/razorpay/webhook')
    || path.startsWith('/p/')
    || path.startsWith('/pay')
}

export function registerWorkbenchAuth(app, env = process.env) {
  app.get('/api/workbench/session', (req, res) => {
    const required = workbenchAuthRequired(env)
    res.json({
      required,
      ok: !required || workbenchKeyMatches(readPresentedKey(req), env),
    })
  })

  app.post('/api/workbench/session', (req, res) => {
    if (!workbenchAuthRequired(env)) return res.json({ required: false, ok: true })
    const presented = String(req.body?.key || '').trim()
    if (!workbenchKeyMatches(presented, env)) {
      return res.status(401).json({ required: true, ok: false, error: 'The workbench key did not match.' })
    }
    res.setHeader('Set-Cookie', `pbmp_workbench_key=${encodeURIComponent(presented)}; Path=/; HttpOnly; SameSite=Lax`)
    return res.json({ required: true, ok: true })
  })

  app.use((req, res, next) => {
    if (!workbenchAuthRequired(env)) return next()
    if (!String(req.path || '').startsWith('/api/')) return next()
    if (isPublicWorkbenchPath(req.path)) return next()
    if (workbenchKeyMatches(readPresentedKey(req), env)) return next()
    return res.status(401).json({ error: 'Workbench login is required.' })
  })
}
