/**
 * dsh-vibeboard — 单看板公网分享。
 *
 * 一条分享 = 一个不可猜的 token + 看板 id + 建分享时的主题。凭 token 只能做三件事：
 *   GET   /dsh-vibeboard/share/<token>/       外壳页（沙箱 iframe + 消息中继）
 *   GET   /dsh-vibeboard/share/<token>/doc    看板页面（公网视图的 srcdoc）
 *   POST  /dsh-vibeboard/share/<token>/data   按页面传来的参数取数（SQL 永远是脚本里那几条）
 * 响应里不出现看板记录、取数脚本、连接与页面路径，所以这段路由可以直接对外。
 *
 * 公网可达性不在本模块：由公网网关插件提供服务 `publicMount`（契约见 dsh-remote-relay 的 README），
 * 这里只在拿得到网关时把 `/dsh-vibeboard/share/<token>` 挂出去；拿不到就只有本机地址。
 * 两边互不依赖，本模块可在纯 Node 进程里测试。
 *
 * @module dsh-vibeboard/share
 */

import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { MAX_NAME_LENGTH, PUBLIC_ERROR_TEXT, publicErrorOf } from './store.js'

/** 分享路由的前缀。webServer 的前缀匹配是「p 或 p/」，`/dsh-vibeboard/share/<token>/…` 都会进来。 */
export const SHARE_ROUTE_PREFIX = '/dsh-vibeboard/share'
/** 公网网关的服务名：可选服务，每次用到才取，拿不到不等待、不报错。 */
export const GATEWAY_SERVICE = 'publicMount'

const SHARE_STORE_VERSION = 1
const MAX_SHARES = 64
const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,40}$/
const THEME_KEY_PATTERN = /^--[a-zA-Z0-9-]+$/
const MAX_THEME_KEYS = 80
const MAX_THEME_VALUE_LENGTH = 200
/** 取数请求体的上限：里面只有参数取值。 */
export const MAX_SHARE_BODY = 16 * 1024
/** 同一分享、同一组参数在冷却窗内直接回上一次结果；冷却窗内的并发只跑一次。 */
export const SHARE_RUN_COOLDOWN_MS = 1500
/** 每个分享在时间窗内最多触发的取数次数（参数怎么变都算），超出回 429。 */
export const SHARE_RUN_BUDGET = 30
/** 开链接后等链路上线的最长时间（只是为了让面板立刻拿到公网地址，不影响后续状态）。 */
export const SHARE_SETTLE_TIMEOUT_MS = 1500
export const SHARE_RUN_WINDOW_MS = 10_000

const SHELL_TEXT = Object.freeze({
  loading: '看板加载中…',
  expired: '链接已失效：这条公网链接已被撤销，或看板已删除。',
  unavailable: '看板暂时打不开，请稍后再试。',
})

const BASE_HEADERS = Object.freeze({
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  // 只约束外壳页自己不许被别的站点套嵌；srcdoc 文档不继承这个头，页面照常显示。
  'X-Frame-Options': 'DENY',
})
const PAGE_HEADERS = { ...BASE_HEADERS, 'Content-Type': 'text/html; charset=utf-8' }
const JSON_HEADERS = { ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8' }

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}
const nowIso = () => new Date().toISOString()
const clone = (value) => JSON.parse(JSON.stringify(value))

/** 带 HTTP 状态的业务错误：路由边界按 status 回应，其余一律按 500 处理且不外泄文案。 */
function httpError(status, message) {
  return Object.assign(new Error(message), { status })
}

// 主题值只收「颜色 / 字体 / 长度」这类取值：出现结构符（; { } < > \ : 与控制字符）或 url() 的一律丢弃。
const UNSAFE_THEME_VALUE = /[<>{};\\:\u0000-\u001f]|url\s*\(/i

function safeTheme(input) {
  const out = {}
  if (!input || typeof input !== 'object') return out
  for (const [key, value] of Object.entries(input).slice(0, MAX_THEME_KEYS)) {
    if (THEME_KEY_PATTERN.test(key) && typeof value === 'string' && value.trim() !== '' && value.length <= MAX_THEME_VALUE_LENGTH && !UNSAFE_THEME_VALUE.test(value)) {
      out[key] = value
    }
  }
  return out
}

function normalizeShares(parsed) {
  const list = Array.isArray(parsed?.shares) ? parsed.shares : []
  const seen = new Set()
  const shares = []
  for (const item of list) {
    if (!item || typeof item.id !== 'string' || typeof item.token !== 'string') continue
    if (!SHARE_TOKEN_PATTERN.test(item.token) || typeof item.vibeboardId !== 'string') continue
    if (seen.has(item.token) || seen.has(item.id)) continue
    seen.add(item.token)
    seen.add(item.id)
    shares.push({
      id: item.id,
      token: item.token,
      vibeboardId: item.vibeboardId,
      name: typeof item.name === 'string' ? item.name.slice(0, MAX_NAME_LENGTH) : '数据看板',
      theme: safeTheme(item.theme),
      themeMode: item.themeMode === 'dark' ? 'dark' : 'light',
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
      lastAccessAt: typeof item.lastAccessAt === 'string' ? item.lastAccessAt : null,
      hits: Number.isFinite(item.hits) ? item.hits : 0,
    })
  }
  return { version: SHARE_STORE_VERSION, shares: shares.slice(0, MAX_SHARES) }
}

/**
 * 分享记录：`<home>/dsh-vibeboard/shares.json`。写法与看板存储一致（串行、临时文件 + rename、0o600）。
 * 访问计数只改内存，攒 3 秒再落盘——公网每次请求都会计一次，不能每次都写文件。
 */
export class ShareStore {
  constructor({ dir }) {
    this.dir = dir
    this.file = join(dir, 'shares.json')
    this.data = { version: SHARE_STORE_VERSION, shares: [] }
    this.loading = null
    this.writes = Promise.resolve()
    this.dirty = false
    this.flushTimer = null
  }

  async ready() {
    if (!this.loading) this.loading = this.#load()
    return this.loading
  }

  async #load() {
    await mkdir(this.dir, { recursive: true, mode: 0o700 })
    try {
      this.data = normalizeShares(JSON.parse(await readFile(this.file, 'utf8')))
    } catch (error) {
      // 文件不存在是正常的首次启动；别的错误（损坏、没权限）按空数据起步，不让面板打不开。
      if (error?.code !== 'ENOENT') console.warn('dsh-vibeboard: share store load failed, starting empty —', messageOf(error))
      this.data = { version: SHARE_STORE_VERSION, shares: [] }
    }
    return this
  }

  snapshot() {
    return clone(this.data)
  }

  get(id) {
    return this.data.shares.find((share) => share.id === id) ?? null
  }

  getByToken(token) {
    if (typeof token !== 'string' || !SHARE_TOKEN_PATTERN.test(token)) return null
    return this.data.shares.find((share) => share.token === token) ?? null
  }

  listByVibeboard(vibeboardId) {
    return this.data.shares.filter((share) => share.vibeboardId === vibeboardId).map(clone)
  }

  async create({ vibeboardId, name, theme, themeMode }) {
    if (this.data.shares.length >= MAX_SHARES) throw new Error(`公网链接数量已达上限（${MAX_SHARES}）/ too many shares`)
    const record = {
      id: randomUUID(),
      // 24 字符、144 位随机：链接本身就是凭据，不能像远程码那样可被枚举。
      token: randomBytes(18).toString('base64url'),
      vibeboardId,
      name: typeof name === 'string' && name.trim() ? name.trim().slice(0, MAX_NAME_LENGTH) : '数据看板',
      theme: safeTheme(theme),
      themeMode: themeMode === 'dark' ? 'dark' : 'light',
      createdAt: nowIso(),
      lastAccessAt: null,
      hits: 0,
    }
    this.data.shares.push(record)
    await this.#persist()
    return clone(record)
  }

  /** 只改传进来的字段（theme / themeMode 为 undefined 表示保持原值）。 */
  async update(id, patch = {}) {
    const record = this.get(id)
    if (!record) return null
    if (typeof patch.name === 'string' && patch.name.trim()) record.name = patch.name.trim().slice(0, MAX_NAME_LENGTH)
    if (patch.theme !== undefined) record.theme = safeTheme(patch.theme)
    if (patch.themeMode !== undefined) record.themeMode = patch.themeMode === 'dark' ? 'dark' : 'light'
    await this.#persist()
    return clone(record)
  }

  async remove(id) {
    const index = this.data.shares.findIndex((share) => share.id === id)
    if (index === -1) return null
    const [record] = this.data.shares.splice(index, 1)
    await this.#persist()
    return record
  }

  /** 记一次访问：先改内存，稍后合并落盘。 */
  touch(id) {
    const record = this.get(id)
    if (!record) return
    record.hits += 1
    record.lastAccessAt = nowIso()
    this.dirty = true
    if (this.flushTimer) return
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null
      if (!this.dirty) return
      this.dirty = false
      this.#persist().catch((error) => console.warn('dsh-vibeboard: share store flush failed —', messageOf(error)))
    }, 3000)
    this.flushTimer.unref?.()
  }

  /** 把还没落盘的访问计数立刻写掉（测试与卸载时用）。 */
  async flush() {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    if (!this.dirty) return
    this.dirty = false
    await this.#persist()
  }

  async #persist() {
    const json = JSON.stringify(this.data, null, 2)
    this.writes = this.writes.then(async () => {
      const temporary = `${this.file}.${process.pid}.tmp`
      await writeFile(temporary, json, { mode: 0o600 })
      await rename(temporary, this.file)
    })
    return this.writes
  }
}

/**
 * 把分享路由下的路径拆成 `{ token, view }`：view 只会是 ''（外壳页）、'doc' 或 'data'。
 * 不是这个形状的路径一律返回 null——前缀路由会把 `/dsh-vibeboard/share/…` 整棵子树都送进来，处理器自己要守门。
 */
export function parseSharePath(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith(`${SHARE_ROUTE_PREFIX}/`)) return null
  const rest = pathname.slice(SHARE_ROUTE_PREFIX.length + 1)
  const slash = rest.indexOf('/')
  const token = slash === -1 ? rest : rest.slice(0, slash)
  if (!SHARE_TOKEN_PATTERN.test(token)) return null
  const view = slash === -1 ? '' : rest.slice(slash + 1)
  // `<token>/` 等同 `<token>`：地址有没有结尾斜杠都打得开，页面里的相对地址由脚本按当前地址推算。
  if (view !== '' && view !== 'doc' && view !== 'data') return null
  return { token, view }
}

/** 挂到公网的本机路径（不带结尾斜杠）：网关只放行它下面的子路径。 */
export function sharePrefixOf(share) {
  return `${SHARE_ROUTE_PREFIX}/${share.token}`
}

export function sharePathOf(share) {
  return `${sharePrefixOf(share)}/`
}

/** 网关侧的挂载标识：一条分享一个，撤销时按它摘掉。 */
export function shareMountKeyOf(share) {
  return `dsh-vibeboard:share:${share.id}`
}

/** 公网链接最后一段（看板名）的最大长度：与公网网关给挂载名用的规则一致。 */
export const MAX_SHARE_SLUG_LENGTH = 64

/**
 * 把用户填的链接名称洗成 URL 里能用的样子：空白与符号换成 `-`，中文等非 ASCII 原样保留，
 * 连续 `-` 折叠、去首尾 `-`，最多 64 个码点。与公网网关给挂载名用的清洗口径一致（网关还会按同一口径再洗一遍）。
 */
export function shareSlugOf(input) {
  const text = typeof input === 'string' ? input.normalize('NFC').trim() : ''
  let out = ''
  for (const ch of text) out += /[A-Za-z0-9._~-]/.test(ch) || ch.codePointAt(0) > 0x7e ? ch : '-'
  return [...out.replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '')]
    .slice(0, MAX_SHARE_SLUG_LENGTH)
    .join('')
    .replace(/^-+|-+$/g, '')
}

/** 这些链接名称会和中转站自己的路径撞车，不能用（与公网网关的保留名一致）。 */
export function isReservedShareSlug(slug) {
  return typeof slug === 'string' && slug !== '' && (
    slug === 'api' || slug === 'assets' || slug === 'favicon.ico' || slug === 'robots.txt' ||
    slug.startsWith('dsh-remote') || slug.startsWith('.') || slug.startsWith('_')
  )
}

/**
 * 取数限频（按分享）：同一组参数在冷却窗内回上次结果、并发只跑一次；
 * 每个分享在时间窗内最多触发 SHARE_RUN_BUDGET 次取数，参数怎么变都算。
 */
export function createShareLimiter({ cooldownMs = SHARE_RUN_COOLDOWN_MS, budget = SHARE_RUN_BUDGET, windowMs = SHARE_RUN_WINDOW_MS } = {}) {
  const inflight = new Map()
  const recent = new Map()
  const spending = new Map()

  const spend = (shareId, now) => {
    const stamps = (spending.get(shareId) ?? []).filter((at) => now - at < windowMs)
    if (stamps.length >= budget) {
      spending.set(shareId, stamps)
      return false
    }
    stamps.push(now)
    spending.set(shareId, stamps)
    return true
  }

  return {
    async run(shareId, key, task) {
      const cached = recent.get(key)
      if (cached && Date.now() - cached.at < cooldownMs) return cached.result
      const pending = inflight.get(key)
      if (pending) return pending
      // 预算在真正要查库前才扣：命中冷却缓存的请求不占额度，也不该被别人的刷请求连累。
      if (!spend(shareId, Date.now())) {
        throw httpError(429, '操作过于频繁，请稍后再试 / too many requests')
      }
      const started = Promise.resolve()
        .then(task)
        .then((result) => {
          const at = Date.now()
          recent.set(key, { at, result })
          const timer = setTimeout(() => {
            if (recent.get(key)?.at === at) recent.delete(key)
          }, cooldownMs)
          timer.unref?.()
          return result
        })
        .finally(() => inflight.delete(key))
      inflight.set(key, started)
      return started
    },
  }
}

/** 公网视图的错误：文案固定，原始报错不出公网。 */
export function publicErrors(errors) {
  return (Array.isArray(errors) ? errors : []).map(publicErrorOf)
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch])
}

/** 内联进 `<script>` 的 JSON：`<` 一律转义，页面数据里出现 `</script>` 也不会把脚本截断。 */
function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
}

// 分享没带（或只带了一部分）主题 token 时的兜底：取值与 /vibeboard 规范页面自带的回退色一致（lib/template.js），
// 保证「底色与文字色不打架」。页面自己写的回退值、分享带的主题都会盖过它。
const FALLBACK_THEME = Object.freeze({
  light: {
    '--dsw-alias-bg-base': '#f5f6fa',
    '--dsw-alias-bg-layer-1': '#ffffff',
    '--dsw-alias-bg-layer-2': '#f1f3f8',
    '--dsw-alias-label-primary': '#171a21',
    '--dsw-alias-label-tertiary': '#6b7280',
    '--dsw-alias-border-l2': 'rgba(20, 24, 33, .1)',
    '--dsw-alias-brand-primary': '#3b6cf6',
    '--dsw-alias-state-error-primary': '#dc2626',
  },
  dark: {
    '--dsw-alias-bg-base': '#0d111c',
    '--dsw-alias-bg-layer-1': '#141a29',
    '--dsw-alias-bg-layer-2': '#1a2133',
    '--dsw-alias-label-primary': '#e6eaf2',
    '--dsw-alias-label-tertiary': '#8b94a7',
    '--dsw-alias-border-l2': 'rgba(255, 255, 255, .1)',
    '--dsw-alias-brand-primary': '#5b8cff',
    '--dsw-alias-state-error-primary': '#dc2626',
  },
})

function backgroundStyle(theme) {
  const value = theme['--dsw-alias-bg-base']
  // 首屏背景：页面脚本执行前先铺上底色，深色主题不闪白。只认显然是颜色值的写法。
  if (typeof value !== 'string' || value.length === 0 || value.length > 80 || !/^[#a-zA-Z0-9(),.%\s+-]+$/.test(value)) return ''
  return `<style data-dsh-vibeboard-share="base">html{background-color:${value}}</style>`
}

/**
 * 外壳页脚本：经 `.toString()` 序列化后内联进页面，只能用入参与浏览器全局。
 * 职责：拉 `doc` 放进沙箱 iframe；在 iframe 与 `data` 接口之间中继消息；按刷新间隔取数。
 */
function shareShellRuntime(init) {
  var frame = document.getElementById('board')
  var notice = document.getElementById('notice')
  var theme = init.theme && typeof init.theme === 'object' ? init.theme : {}
  var themeMode = init.themeMode === 'dark' ? 'dark' : 'light'
  var params = init.params && typeof init.params === 'object' ? init.params : {}
  var serial = 0

  // 地址可能带任意前缀（直连 / 反向代理 / 公网挂载），也可能没有结尾斜杠：统一从当前地址推 base。
  function base() {
    return location.href.replace(/[^\/]*$/, '')
  }
  function push(message) {
    if (frame && frame.contentWindow) frame.contentWindow.postMessage(message, '*')
  }
  function show(text) {
    if (!notice) return
    notice.textContent = text
    notice.hidden = text === ''
  }
  function applyTheme() {
    var root = document.documentElement
    for (var key in theme) {
      try {
        root.style.setProperty(key, theme[key])
      } catch (error) {
        // 无效取值直接忽略
      }
    }
    root.style.colorScheme = themeMode
    root.setAttribute('data-dsh-theme', themeMode)
  }
  // 取数成功把数据推给页面；失败则兑现页面那次 DSH_VIBEBOARD.query 的 Promise，让页面上能提示。
  function loadData(next, queryId) {
    return fetch(base() + 'data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ params: next }),
    })
      .then(function (response) {
        return response.json()
      })
      .then(function (payload) {
        if (!payload || payload.ok !== true) throw new Error((payload && payload.error) || 'request failed')
        if (payload.params && typeof payload.params === 'object') params = payload.params
        push({
          type: 'dsh-vibeboard:data',
          data: payload.data,
          errors: payload.errors,
          ranAt: payload.ranAt,
          elapsedMs: payload.elapsedMs,
          params: params,
          queryId: queryId,
          meta: { vibeboardId: init.id, name: init.name, dataset: init.queries ? { queries: init.queries } : null },
        })
      })
      .catch(function (error) {
        var message = error && error.message ? error.message : String(error)
        if (queryId !== undefined && queryId !== null) push({ type: 'dsh-vibeboard:data', queryId: queryId, error: message })
      })
  }

  // 只认 iframe 发来的消息；别的窗口（包括页面自己再套的 iframe）一律不理。
  window.addEventListener('message', function (event) {
    if (!frame || event.source !== frame.contentWindow || !event.data || typeof event.data !== 'object') return
    if (event.data.type === 'dsh-vibeboard:ready') {
      applyTheme()
      push({ type: 'dsh-vibeboard:theme', theme: theme, themeMode: themeMode })
    } else if (event.data.type === 'dsh-vibeboard:query') {
      loadData(event.data.params && typeof event.data.params === 'object' ? event.data.params : {}, event.data.id)
    }
  })

  applyTheme()
  show(init.notice || init.loadingText)
  if (init.notice) return

  var request = ++serial
  fetch(base() + 'doc')
    .then(function (response) {
      if (!response.ok) throw new Error(response.status === 404 ? init.expiredText : init.unavailableText)
      return response.text()
    })
    .then(function (html) {
      if (request !== serial) return
      show('')
      frame.srcdoc = html
    })
    .catch(function (error) {
      show(error && error.message ? error.message : String(error))
    })

  if (init.refreshSeconds > 0) {
    setInterval(function () {
      if (document.visibilityState === 'visible') loadData(params, null)
    }, init.refreshSeconds * 1000)
  }
}

/** 外壳页：一个不透明源的沙箱 iframe（页面拿不到宿主、cookie 与同源存储），主题在建分享时固定。 */
export function renderShellPage(view) {
  const themeMode = view.themeMode === 'dark' ? 'dark' : 'light'
  const theme = { ...FALLBACK_THEME[themeMode], ...safeTheme(view.theme) }
  const init = {
    id: typeof view.vibeboardId === 'string' ? view.vibeboardId : '',
    name: typeof view.name === 'string' ? view.name : '',
    theme,
    themeMode,
    params: view.params && typeof view.params === 'object' ? view.params : {},
    queries: Array.isArray(view.queries) ? view.queries : null,
    refreshSeconds: Number.isFinite(view.refreshSeconds) && view.refreshSeconds > 0 ? view.refreshSeconds : 0,
    notice: typeof view.notice === 'string' ? view.notice : '',
    loadingText: SHELL_TEXT.loading,
    expiredText: SHELL_TEXT.expired,
    unavailableText: SHELL_TEXT.unavailable,
  }
  const title = escapeHtml(init.name || '数据看板')
  return `<!doctype html>
<html lang="zh-CN" data-dsh-theme="${init.themeMode}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title}</title>
${backgroundStyle(theme)}<style data-dsh-vibeboard-share="shell">
html, body { height: 100%; margin: 0; }
#board { display: block; width: 100%; height: 100%; border: 0; }
#notice { position: fixed; left: 50%; top: 40%; transform: translate(-50%, -50%); max-width: 32em; padding: 16px 20px; border-radius: 10px; background: var(--dsw-alias-bg-layer-1, #fff); color: var(--dsw-alias-label-primary, #171a21); box-shadow: 0 6px 24px rgba(0, 0, 0, 0.12); font: 14px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; text-align: center; }
#notice[hidden] { display: none; }
</style>
</head>
<body>
<iframe id="board" title="${title}" sandbox="allow-scripts"></iframe>
<div id="notice" hidden></div>
<script data-dsh-vibeboard-share="init">window.__DSH_VIBEBOARD_SHARE__=${jsonForScript(init)};</script>
<script data-dsh-vibeboard-share="runtime">(${shareShellRuntime.toString()})(window.__DSH_VIBEBOARD_SHARE__ || {});</script>
</body>
</html>
`
}

function pathnameOf(url) {
  try {
    return new URL(url, 'http://share.local').pathname
  } catch {
    return ''
  }
}

function sameOrigin(req) {
  const origin = req.headers?.origin
  if (typeof origin !== 'string' || origin === '') return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk) => {
      data += chunk
      if (data.length > MAX_SHARE_BODY) {
        req.destroy()
        reject(httpError(413, '请求体过大 / request body too large'))
      }
    })
    req.on('end', () => {
      if (!data.trim()) return resolve({})
      try {
        const parsed = JSON.parse(data)
        resolve(parsed && typeof parsed === 'object' ? parsed : {})
      } catch {
        reject(httpError(400, '请求体不是合法 JSON / invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

/**
 * 分享路由的请求处理器。`open(share, { mode, params })` 由 index.js 提供，负责取数与渲染，
 * 返回公网视图：mode 为 'shell' 只算默认参数（不查库）；'doc' / 'data' 会跑取数脚本。
 */
export function createShareHandler({ service, open }) {
  return async function handleShare(req, res) {
    let page = true
    const send = (status, body, headers) => {
      res.writeHead(status, headers)
      res.end(req.method === 'HEAD' ? undefined : body)
    }
    const refuse = (status, message) => {
      if (!page) return send(status, JSON.stringify({ ok: false, error: message }), JSON_HEADERS)
      send(status, renderShellPage({ name: '', theme: {}, themeMode: 'light', notice: message }), PAGE_HEADERS)
    }
    try {
      const parsed = parseSharePath(pathnameOf(req.url))
      if (!parsed) return send(404, JSON.stringify({ ok: false, error: '分享不存在 / share not found' }), JSON_HEADERS)
      page = parsed.view !== 'data'
      const method = req.method === 'HEAD' ? 'GET' : req.method
      if (method !== (page ? 'GET' : 'POST')) {
        res.setHeader('Allow', page ? 'GET, HEAD' : 'POST')
        return refuse(405, '不支持的请求方法 / method not allowed')
      }
      const store = await service.ready()
      const shares = await service.shares()
      const share = shares.getByToken(parsed.token)
      // 看板已经被删：分享记录还在也不对外，等同链接失效。
      if (!share || !store.getVibeboard(share.vibeboardId)) return refuse(404, SHELL_TEXT.expired)

      let params
      if (!page) {
        // 同源 + JSON：跨站的「简单请求」到不了取数这一步，别的站点不能借访客的浏览器刷查询。
        if (!sameOrigin(req)) return refuse(403, 'cross-origin request refused')
        const type = String(req.headers['content-type'] ?? '')
        if (!type.includes('json')) return refuse(415, '请求体必须是 JSON / JSON body required')
        params = (await readJsonBody(req)).params
      }
      shares.touch(share.id)
      const result = await open(share, { mode: parsed.view === '' ? 'shell' : parsed.view, params })
      if (!page) {
        const payload = { ok: true, data: result.data, errors: result.errors, ranAt: result.ranAt, elapsedMs: result.elapsedMs, params: result.params }
        return send(200, JSON.stringify(payload), JSON_HEADERS)
      }
      if (parsed.view === 'doc') return send(200, result.doc, PAGE_HEADERS)
      return send(200, renderShellPage(result), PAGE_HEADERS)
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 500
      if (status >= 500) console.warn('dsh-vibeboard: share request failed —', messageOf(error))
      return refuse(status, status === 429 ? '操作过于频繁，请稍后再试。' : SHELL_TEXT.unavailable)
    }
  }
}

/** 网关返回的挂载信息里，属主视图用得到的字段。 */
function mountView(info) {
  if (!info || typeof info !== 'object') return { state: 'unknown', url: '', localUrl: '', reason: '', slug: '', label: '' }
  return {
    state: typeof info.state === 'string' ? info.state : 'unknown',
    url: typeof info.url === 'string' ? info.url : '',
    localUrl: typeof info.localUrl === 'string' ? info.localUrl : '',
    reason: typeof info.reason === 'string' ? info.reason : '',
    slug: typeof info.slug === 'string' ? info.slug : '',
    label: typeof info.label === 'string' ? info.label : '',
  }
}

/**
 * 把一条分享挂到公网（幂等）：有网关就挂，并把公网地址带回来；没有网关回 `{ state: 'none' }`。
 * 每次属主视图都会调一遍——网关重启、重连后挂载表是空的，靠这里补回来。
 */
export async function ensureShareMount(share, gateway) {
  if (!gateway || typeof gateway.mount !== 'function') return { state: 'none', url: '', localUrl: '', reason: '', slug: '', label: '' }
  try {
    return mountView(await gateway.mount({ key: shareMountKeyOf(share), prefix: sharePrefixOf(share), label: share.name }))
  } catch (error) {
    return { state: 'error', url: '', localUrl: '', reason: messageOf(error), slug: '', label: '' }
  }
}

/**
 * 改一条公网链接的名称（`/<远程码>/<链接名称>/` 的最后一段）。
 * 先查重——同一个公网网关里所有挂载的链接名称不能重名（包括别的插件挂出去的页面）；
 * 再带上显式名称挂一次，网关会把它固定住（之后看板改名不再改这段）。不合法、重名、网关太旧都抛错，错误文案直接给属主看。
 */
export async function renameShareMount(share, gateway, input) {
  const slug = shareSlugOf(input)
  if (slug === '') throw new Error('链接名称不能为空，换一个名字再试 / link name is empty')
  if (isReservedShareSlug(slug)) throw new Error(`「${slug}」是保留名，换一个链接名称 / link name is reserved`)
  if (!gateway || typeof gateway.mount !== 'function') throw new Error('没有可用的公网网关，改不了公网链接 / no public gateway')
  const key = shareMountKeyOf(share)
  if (typeof gateway.list === 'function') {
    const mounts = await gateway.list()
    const clash = Array.isArray(mounts) ? mounts.find((item) => item && item.key !== key && item.slug === slug) : null
    if (clash) throw new Error(`链接名称「${slug}」已被其它页面占用，换一个 / link name already taken`)
  }
  const previous = typeof gateway.status === 'function' ? await gateway.status(key) : undefined
  const raw = await gateway.mount({ key, prefix: sharePrefixOf(share), label: share.name, slug })
  if (!raw || typeof raw.slug !== 'string') {
    // 旧版网关不认识显式链接名称：这次 mount 没改到东西，直接说明要升级
    throw new Error('公网网关版本过旧，不支持修改链接名称，请升级 dsh-remote-relay / relay is too old to rename links')
  }
  const mounted = mountView(raw)
  if (mounted.slug !== slug) {
    // 网关给的名字被改成了带 -2 之类的：查重之后被别人抢先了（或旧网关不查重），把原来的名字挂回去
    try {
      if (previous && previous.slug) await gateway.mount({ key, prefix: sharePrefixOf(share), label: previous.label || share.name, slug: previous.slug })
      else if (typeof gateway.unmount === 'function') await gateway.unmount(key)
    } catch {
      // 挂不回去也只能把冲突告诉用户，别把原始报错盖掉
    }
    throw new Error(`链接名称「${slug}」已被占用（网关给出的名字是「${mounted.slug || '空'}」），换一个 / link name already taken`)
  }
  return mounted
}

/**
 * 刚挂上去时链路多半还没握上手（视图是 offline），这里稍等它变成上线再回给调用方——
 * 只在用户主动开链接/同步主题时用；总览轮询不要等，免得拖慢面板。
 */
export async function settleShareMount(share, gateway, view, { timeoutMs = SHARE_SETTLE_TIMEOUT_MS, intervalMs = 100 } = {}) {
  if (!view || view.state !== 'offline' || typeof gateway?.status !== 'function') return view
  const key = shareMountKeyOf(share)
  const deadline = Date.now() + timeoutMs
  let current = view
  while (Date.now() < deadline && current.state === 'offline') {
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
    try {
      current = mountView(await gateway.status(key))
    } catch {
      break
    }
  }
  return current
}

/** 撤销分享前先把它从公网摘掉；网关不在或摘不掉不挡着删记录（记录没了，路由自然 404）。 */
export async function releaseShareMount(share, gateway) {
  if (!gateway || typeof gateway.unmount !== 'function') return false
  try {
    return gateway.unmount(shareMountKeyOf(share)) !== false
  } catch {
    return false
  }
}
