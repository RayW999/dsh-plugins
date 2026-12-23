/**
 * dsh-vibeboard 的无头核心：看板与取数脚本的存储、HTML 页面准备、运行时注入、数据集执行。
 * 这里不依赖 Cordis，整套逻辑可以在纯 Node 进程里测试。
 *
 * @module dsh-vibeboard/store
 */

import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const STORE_VERSION = 1
/** 页面文件上限：srcdoc 会把整页塞进 iframe，过大的页面没有意义。 */
export const MAX_HTML_BYTES = 4 * 1024 * 1024
/** 被内联的本地 js / css 单文件上限。 */
export const MAX_ASSET_BYTES = 2 * 1024 * 1024
export const MAX_DATASET_QUERIES = 20
/**
 * 一次取数脚本执行的总时限：连接半开（断网、服务器消失）时 pg / mysql 的 Promise
 * 可能永远等不到回话，而看板面板和公网链接都会一直转圈（公网网关 120 秒就回 504）。
 * 到点把没回来的查询记进 errors，页面照常渲染并提示查询失败。
 */
export const DATASET_TIMEOUT_MS = 90_000
export const MIN_DATASET_ROWS = 1
export const MAX_DATASET_ROWS = 50_000
export const DEFAULT_DATASET_ROWS = 1000
export const MAX_NAME_LENGTH = 80
/** 缩略图（页面自己回传的「照片」）上限：条数、单图与总体积——总体积要留在一半的请求体上限以内。 */
export const MAX_PREVIEW_CHARTS = 12
export const MAX_PREVIEW_KPIS = 12
/** KPI 名字 / 读数各自的上限（字符），超出的裁短并加省略号。 */
const MAX_KPI_TEXT = 40
export const MAX_PREVIEW_IMAGE_CHARS = 300_000
export const MAX_PREVIEW_TOTAL_CHARS = 600_000
export const PREVIEW_THEMES = Object.freeze(['light', 'dark'])
/** 定时刷新可选间隔（秒）；0 表示仅手动刷新。 */
export const REFRESH_INTERVALS = Object.freeze([0, 30, 60, 300, 900, 1800, 3600])
/** 页面里通过这个全局对象读取数据与主题。 */
export const RUNTIME_GLOBAL = 'DSH_VIBEBOARD'
/** 改名前的全局名（datascreen、dashboard 两代）：老页面还在用，运行时留了同名别名。 */
export const LEGACY_RUNTIME_GLOBALS = Object.freeze(['DSH_DASHBOARD', 'DSH_SCREEN'])
/** 宿主对外提供的静态资源（根绝对路径，iframe 内可直接引用）。 */
export const ASSETS = Object.freeze({ echarts: '/dsh-vibeboard/echarts.min.js' })
/** 公网分享页面里，查询失败的统一文案：原始报错（连接名、库名、SQL 片段）不能出公网。 */
export const PUBLIC_ERROR_TEXT = '查询失败 / query failed'

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/
const READONLY_SQL = /^(?:select|with|show|describe|desc|explain|pragma)\b/i
const THEME_KEY_PATTERN = /^--[a-zA-Z0-9-]+$/

/** 取数脚本的参数：页面或面板传值，宿主渲染进 SQL 的占位符。 */
export const MAX_DATASET_PARAMS = 16
export const MAX_PARAM_ITEMS = 2000
export const MAX_PARAM_ITEM_LENGTH = 128
export const MAX_PARAM_TEXT_LENGTH = 2000
export const PARAM_TYPES = Object.freeze(['list', 'text', 'number', 'date'])
const PARAM_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/
/** 值里不许出现的字符：反斜杠（MySQL 当它是转义，而只读检查的扫描器不认）和控制字符。 */
const UNSAFE_PARAM_VALUE = /[\\\u0000-\u001f\u007f]/

function messageOf(error) {
  return error?.message ? String(error.message) : String(error)
}

/** 给一条 Promise 加截止时间：到点以 `message` 拒绝，原 Promise 不取消、后续结果被丢弃。 */
function withDeadline(promise, deadlineAt, message) {
  const remaining = Math.max(0, deadlineAt - Date.now())
  let timer
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), remaining)
    timer.unref?.()
  })
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer))
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function nowIso() {
  return new Date().toISOString()
}

function emptyData() {
  return { version: STORE_VERSION, vibeboards: [], datasets: [] }
}

/** 某条记录是否保留了必填字段；损坏的条目在加载时直接丢弃，不让一个坏键拖垮整个面板。 */
function isVibeboardRecord(value) {
  return !!value && typeof value === 'object' && typeof value.id === 'string' && typeof value.htmlPath === 'string'
}

function isDatasetRecord(value) {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof value.id === 'string' &&
    typeof value.connectionId === 'string' &&
    Array.isArray(value.queries)
  )
}

function normalizeData(parsed) {
  const data = emptyData()
  const vibeboards = Array.isArray(parsed?.vibeboards) ? parsed.vibeboards : []
  const datasets = Array.isArray(parsed?.datasets) ? parsed.datasets : []
  data.vibeboards = vibeboards.filter(isVibeboardRecord).map((vibeboard) => ({
    id: vibeboard.id,
    name: normalizeName(vibeboard.name, '未命名看板'),
    htmlPath: vibeboard.htmlPath,
    datasetId: typeof vibeboard.datasetId === 'string' ? vibeboard.datasetId : null,
    refreshSeconds: normalizeInterval(vibeboard.refreshSeconds),
    createdAt: typeof vibeboard.createdAt === 'string' ? vibeboard.createdAt : nowIso(),
    updatedAt: typeof vibeboard.updatedAt === 'string' ? vibeboard.updatedAt : nowIso(),
    publishedAt: typeof vibeboard.publishedAt === 'string' ? vibeboard.publishedAt : null,
    publishedFrom: sanitizeProvenance(vibeboard.publishedFrom),
  }))
  data.datasets = datasets.filter(isDatasetRecord).map((dataset) => ({
    id: dataset.id,
    name: normalizeName(dataset.name, '未命名取数脚本'),
    connectionId: dataset.connectionId,
    queries: dataset.queries
      .filter((item) => item && typeof item.key === 'string' && typeof item.sql === 'string')
      .map((item) => ({ key: item.key, sql: item.sql })),
    // 加载时不因为一条坏声明把整个面板挡住：参数声明读不懂就当没声明，报错留到运行时。
    params: safeParams(dataset.params),
    maxRows: clampInt(dataset.maxRows, DEFAULT_DATASET_ROWS, MIN_DATASET_ROWS, MAX_DATASET_ROWS),
    createdAt: typeof dataset.createdAt === 'string' ? dataset.createdAt : nowIso(),
    updatedAt: typeof dataset.updatedAt === 'string' ? dataset.updatedAt : nowIso(),
    publishedFrom: sanitizeProvenance(dataset.publishedFrom),
  }))
  // 悬空引用在加载时清理，避免面板拿着一个不存在的取数脚本去取数。
  for (const vibeboard of data.vibeboards) {
    if (vibeboard.datasetId && !data.datasets.some((dataset) => dataset.id === vibeboard.datasetId)) vibeboard.datasetId = null
  }
  return data
}

function sanitizeProvenance(value) {
  if (!value || typeof value !== 'object') return null
  return {
    sessionId: typeof value.sessionId === 'string' ? value.sessionId : null,
    cwd: typeof value.cwd === 'string' ? value.cwd : null,
  }
}

function safeParams(input) {
  try {
    return normalizeParams(input)
  } catch {
    return []
  }
}

// ── 输入规范化 ────────────────────────────────────────────────────────────

export function vibeboardHome(dshHome) {
  return join(dshHome, 'dsh-vibeboard')
}

/** 解析页面路径：支持 ~、file:// 与相对于会话工作目录的写法；只接受 .html / .htm。 */
export function normalizeHtmlPath(input, { cwd } = {}) {
  if (typeof input !== 'string' || input.trim() === '') {
    throw new Error('缺少页面路径 / missing html path')
  }
  let value = input.trim()
  if (/^file:\/\//i.test(value)) {
    try {
      value = fileURLToPath(value)
    } catch {
      // 不是合法 file URL 时按普通路径继续处理
    }
  }
  if (value === '~' || value.startsWith('~/')) value = join(homedir(), value.slice(1))
  if (!isAbsolute(value) && !cwd) {
    throw new Error('页面路径需要是绝对路径（或相对于会话工作目录）/ an absolute path is required')
  }
  const absolute = isAbsolute(value) ? resolve(value) : resolve(cwd, value)
  if (!/\.html?$/i.test(absolute)) {
    throw new Error('只支持 .html / .htm 页面 / only .html or .htm pages are supported')
  }
  return absolute
}

export function normalizeName(value, fallback) {
  const text =
    typeof value === 'string'
      ? value
          .replace(/[\u0000-\u001f\u007f]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : ''
  return (text || fallback || '未命名看板').slice(0, MAX_NAME_LENGTH)
}

export function normalizeInterval(value, fallback = 0) {
  const seconds = Number(value)
  return REFRESH_INTERVALS.includes(seconds) ? seconds : normalizeInterval(fallback, 0)
}

/**
 * KPI 读数（页面上 `data-dsh-kpi` 卡片的文字）的归一化。来源是页面，属于不可信输入：
 * 只认字符串和数字（数值列常以数字回传；对象、数组一律当空的），空白合并后裁到 40 字，条数有上限；
 * 既没名字也没取值的丢掉。缩略图记录与「AI 解读」请求共用这一套规则。
 */
export function normalizeKpis(input) {
  const kpis = []
  for (const item of Array.isArray(input) ? input : []) {
    if (kpis.length >= MAX_PREVIEW_KPIS) break
    const entry = { label: clipKpiText(item?.label), value: clipKpiText(item?.value) }
    if (!entry.label && !entry.value) continue
    kpis.push(entry)
  }
  return kpis
}

function clipKpiText(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return ''
  const text = String(value).replace(/\s+/g, ' ').trim()
  return text.length > MAX_KPI_TEXT ? text.slice(0, MAX_KPI_TEXT - 1) + '…' : text
}

/**
 * 缩略图载荷来自页面（不可信输入）：只认 PNG data URL，文字裁到 40 字，条数与体积都有上限；
 * 不合规的单条直接丢掉，剩下的照常保存。
 */
export function normalizePreview(input) {
  const themeMode = input?.themeMode === 'dark' ? 'dark' : 'light'
  const charts = []
  let total = 0
  for (const item of Array.isArray(input?.charts) ? input.charts : []) {
    if (charts.length >= MAX_PREVIEW_CHARTS) break
    const image = typeof item?.image === 'string' ? item.image : ''
    const w = Number(item?.w)
    const h = Number(item?.h)
    if (!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(image)) continue
    if (!(w >= 12 && h >= 12) || image.length > MAX_PREVIEW_IMAGE_CHARS || total + image.length > MAX_PREVIEW_TOTAL_CHARS) continue
    total += image.length
    charts.push({ w: Math.round(w), h: Math.round(h), image })
  }
  return {
    themeMode,
    hash: typeof input?.hash === 'string' ? input.hash.slice(0, 80) : '',
    charts,
    kpis: normalizeKpis(input?.kpis),
    at: nowIso(),
  }
}

export function clampInt(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

/**
 * 把取数脚本规范化成 `[{ key, sql }]`。
 * 接受数组（`[{ key, sql }]` 或纯 SQL 字符串）或对象映射（`{ key: sql }`）。
 */
export function normalizeQueries(input) {
  let list = []
  if (Array.isArray(input)) {
    list = input
  } else if (input && typeof input === 'object') {
    list = Object.entries(input).map(([key, sql]) => ({ key, sql }))
  }
  if (list.length === 0) {
    throw new Error('取数脚本至少需要一条查询 / a dataset needs at least one query')
  }
  if (list.length > MAX_DATASET_QUERIES) {
    throw new Error(`取数脚本最多 ${MAX_DATASET_QUERIES} 条查询 / at most ${MAX_DATASET_QUERIES} queries per dataset`)
  }
  const seen = new Set()
  return list.map((item, index) => {
    const isPlain = typeof item === 'string'
    const key = isPlain || item?.key == null ? `q${index + 1}` : String(item.key).trim()
    const sql = isPlain ? item.trim() : typeof item?.sql === 'string' ? item.sql.trim() : ''
    if (!KEY_PATTERN.test(key)) {
      throw new Error(`数据键名只能包含字母、数字、下划线且不能以数字开头：${key} / invalid data key: ${key}`)
    }
    if (seen.has(key)) throw new Error(`数据键名重复：${key} / duplicate data key: ${key}`)
    if (!sql) throw new Error(`查询 ${key} 的 SQL 为空 / empty sql for ${key}`)
    seen.add(key)
    return { key, sql }
  })
}

/**
 * 取数脚本会在定时刷新里无人值守地反复执行，所以只放行只读的单条语句。
 * 数据源适配器自己也会做只读校验，这里是第二道闸。
 */
export function assertReadonlySql(sql) {
  const text = String(sql)
  const body = text
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/"(?:[^"]|"")*"/g, '""')
    .replace(/`[^`]*`/g, '``')
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .trim()
  if (!READONLY_SQL.test(body)) {
    throw new Error(
      '取数脚本只允许查询语句（SELECT / WITH / SHOW / EXPLAIN / DESCRIBE）/ dataset queries must be read-only',
    )
  }
  if (/;\s*\S/.test(body)) {
    throw new Error('取数脚本每条查询只能是单条语句 / one statement per query')
  }
}

// ── 参数 ──────────────────────────────────────────────────────────────────
//
// 取数脚本可以声明参数（`params`），SQL 里用 `{{参数名}}` 占位。页面不能自己拼 SQL：
// 它只能通过 DSH_VIBEBOARD.query({ 参数名: 取值 }) 传值，取值在这里规范化后由宿主渲染进 SQL。

function paramLabel(spec) {
  return spec.label || spec.name
}

/** 把一个取值按参数类型规范化；不合法就抛出带参数名的错误。空值返回 null。 */
export function coerceParamValue(spec, value) {
  const type = spec.type
  if (value === undefined || value === null || value === '') return null
  if (type === 'list') {
    const items = Array.isArray(value)
      ? value.flatMap((item) => String(item ?? '').split(/[\s,;，；、]+/))
      : String(value).split(/[\s,;，；、]+/)
    const list = []
    for (let item of items) {
      item = item.trim()
      if (!item || list.includes(item)) continue
      if (item.length > MAX_PARAM_ITEM_LENGTH) {
        throw new Error(`参数 ${paramLabel(spec)} 里有超过 ${MAX_PARAM_ITEM_LENGTH} 个字符的项 / an item of parameter "${spec.name}" is too long`)
      }
      if (UNSAFE_PARAM_VALUE.test(item)) {
        throw new Error(`参数 ${paramLabel(spec)} 不能包含反斜杠或控制字符 / parameter "${spec.name}" must not contain backslashes or control characters`)
      }
      list.push(item)
    }
    if (list.length > MAX_PARAM_ITEMS) {
      throw new Error(`参数 ${paramLabel(spec)} 一次最多 ${MAX_PARAM_ITEMS} 项 / parameter "${spec.name}" accepts at most ${MAX_PARAM_ITEMS} items`)
    }
    return list
  }
  if (type === 'number') {
    const number = typeof value === 'number' ? value : /^-?\d+(?:\.\d+)?$/.test(String(value).trim()) ? Number(value) : NaN
    if (!Number.isFinite(number)) throw new Error(`参数 ${paramLabel(spec)} 需要是数字 / parameter "${spec.name}" must be a number`)
    return number
  }
  if (type === 'date') {
    const text = String(value).trim()
    if (!/^\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2}(?::\d{2})?)?$/.test(text)) {
      throw new Error(`参数 ${paramLabel(spec)} 需要是日期（YYYY-MM-DD）/ parameter "${spec.name}" must be a date (YYYY-MM-DD)`)
    }
    return text
  }
  let text = typeof value === 'number' ? String(value) : String(value ?? '')
  if (typeof value === 'object') throw new Error(`参数 ${paramLabel(spec)} 的取值不合法 / invalid value for parameter "${spec.name}"`)
  text = text.trim()
  if (text.length > MAX_PARAM_TEXT_LENGTH) {
    throw new Error(`参数 ${paramLabel(spec)} 超过 ${MAX_PARAM_TEXT_LENGTH} 个字符 / parameter "${spec.name}" is too long`)
  }
  if (UNSAFE_PARAM_VALUE.test(text)) {
    throw new Error(`参数 ${paramLabel(spec)} 不能包含反斜杠或控制字符 / parameter "${spec.name}" must not contain backslashes or control characters`)
  }
  return text || null
}

/** 规范化脚本里的参数声明：名称合法且不重复、类型在白名单内、默认值能通过取值校验。 */
export function normalizeParams(input) {
  if (input === undefined || input === null) return []
  const list = Array.isArray(input) ? input : typeof input === 'object' ? Object.entries(input).map(([name, spec]) => ({ name, ...(spec && typeof spec === 'object' ? spec : { type: spec }) })) : []
  if (list.length > MAX_DATASET_PARAMS) {
    throw new Error(`取数脚本最多声明 ${MAX_DATASET_PARAMS} 个参数 / a dataset declares at most ${MAX_DATASET_PARAMS} parameters`)
  }
  const seen = new Set()
  return list.map((item) => {
    const name = String(item?.name ?? '').trim()
    if (!PARAM_NAME_PATTERN.test(name)) {
      throw new Error(`参数名只能包含字母、数字、下划线且不能以数字开头：${name || '(空)'} / invalid parameter name: ${name || '(empty)'}`)
    }
    if (seen.has(name)) throw new Error(`参数名重复：${name} / duplicate parameter: ${name}`)
    seen.add(name)
    const type = item.type === undefined || item.type === null || item.type === '' ? 'text' : String(item.type)
    if (!PARAM_TYPES.includes(type)) {
      throw new Error(`参数 ${name} 的类型不认识（可选 ${PARAM_TYPES.join(' / ')}）/ unknown type for parameter "${name}"`)
    }
    const label = String(item.label ?? '').trim()
    const spec = { name, type, label: label.slice(0, MAX_NAME_LENGTH) || null, default: null }
    try {
      spec.default = coerceParamValue(spec, item.default)
    } catch (error) {
      throw new Error(`参数 ${name} 的默认值不合法：${messageOf(error)} / invalid default for parameter "${name}"`)
    }
    return spec
  })
}

/** 按声明把调用方传来的取值规范化成对象；没传的用默认值，没声明的名字直接报错。 */
export function resolveParamValues(declared, input) {
  const specs = Array.isArray(declared) ? declared : []
  if (input !== undefined && input !== null && (typeof input !== 'object' || Array.isArray(input))) {
    throw new Error('参数取值需要是对象 / parameter values must be an object')
  }
  const values = input && typeof input === 'object' ? input : {}
  for (const name of Object.keys(values)) {
    if (!specs.some((spec) => spec.name === name)) {
      throw new Error(`未知参数：${name} / unknown parameter: ${name}`)
    }
  }
  const resolved = {}
  for (const spec of specs) resolved[spec.name] = coerceParamValue(spec, values[spec.name] === undefined ? spec.default : values[spec.name])
  return resolved
}

/** SQL 里用到的占位符名字（`{{name}}`）。 */
const PLACEHOLDER = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g
const WHOLE_PLACEHOLDER = /^\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}$/
const LEADING_PLACEHOLDER = /^\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/

function malformed(text, at) {
  return new Error(`SQL 里有写法不合法的占位符 / a malformed placeholder: ${text.slice(at, at + 24)}`)
}

/** 值 → SQL 字面量：字符串用 `quote` 包起来并把其中的引号加倍，空值是 NULL，列表是逗号分隔的多个字面量。 */
function sqlLiteral(value, quote = "'") {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'number') return String(value)
  if (Array.isArray(value)) return value.length === 0 ? 'NULL' : value.map((item) => sqlLiteral(item, quote)).join(', ')
  return `${quote}${String(value).split(quote).join(quote + quote)}${quote}`
}

function placeholderValue(values, name) {
  if (!Object.hasOwn(values, name)) {
    throw new Error(`占位符 {{${name}}} 没有取到值 / a placeholder could not be resolved: ${name}`)
  }
  return values[name]
}

/** `start` 指向开引号；返回收引号之后的位置（同样的引号加倍算转义）。没闭合返回 -1。 */
function literalEnd(sql, start, quote) {
  for (let at = start + 1; at < sql.length; at += 1) {
    if (sql[at] !== quote) continue
    if (sql[at + 1] === quote) {
      at += 1
      continue
    }
    return at + 1
  }
  return -1
}

/**
 * 走一遍 SQL，遇到占位符就调 `visit({ name, whole, quote, raw })` 并用返回值替换：
 * - `whole: true`：占位符独占一个位置——裸写 `{{x}}`，或整个字面量就是它 `'{{x}}'` / `"{{x}}"`；
 * - `whole: false`：占位符只是字符串的一部分，如 `'%{{kw}}%'`（只能填文本，外层引号已经有了）。
 * 注释和反引号标识符里的 `{{…}}` 不算占位符，原样跳过。
 */
function mapSql(sql, visit) {
  const text = String(sql)
  let out = ''
  let at = 0
  const copyTo = (end) => {
    out += text.slice(at, end)
    at = end
  }
  while (at < text.length) {
    const ch = text[at]
    const next = text[at + 1]
    if (ch === '-' && next === '-') {
      const end = text.indexOf('\n', at + 2)
      copyTo(end < 0 ? text.length : end)
    } else if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', at + 2)
      copyTo(end < 0 ? text.length : end + 2)
    } else if (ch === '`') {
      const end = text.indexOf('`', at + 1)
      copyTo(end < 0 ? text.length : end + 1)
    } else if (ch === "'" || ch === '"') {
      const end = literalEnd(text, at, ch)
      if (end < 0) copyTo(text.length)
      else {
        const body = text.slice(at + 1, end - 1)
        const whole = WHOLE_PLACEHOLDER.exec(body)
        if (whole) out += visit({ name: whole[1], whole: true, quote: ch, raw: text.slice(at, end) })
        else if (!body.includes('{{')) out += text.slice(at, end)
        else out += ch + body.replace(PLACEHOLDER, (raw, name) => visit({ name, whole: false, quote: ch, raw })) + ch
        at = end
      }
    } else if (ch === '{' && next === '{') {
      const bare = LEADING_PLACEHOLDER.exec(text.slice(at))
      if (!bare) throw malformed(text, at)
      out += visit({ name: bare[1], whole: true, quote: '', raw: bare[0] })
      at += bare[0].length
    } else {
      out += ch
      at += 1
    }
  }
  return out
}

/** SQL 里出现的占位符名（注释里的不算）。 */
export function sqlPlaceholders(sql) {
  const names = new Set()
  mapSql(sql, ({ name, raw }) => {
    names.add(name)
    return raw
  })
  return names
}

/**
 * 保存前校验：SQL 里写了 `{{x}}`，就必须声明同名参数——占位符没人填值只能留成字面量。
 * 没声明的全部列出来（按查询归组）：改一次 SQL 就能对照着补齐，不用报一个改一个。
 */
export function assertPlaceholdersDeclared(queries, params) {
  const declared = new Set((Array.isArray(params) ? params : []).map((spec) => spec.name))
  const byQuery = new Map()
  const names = new Set()
  for (const item of Array.isArray(queries) ? queries : []) {
    for (const name of sqlPlaceholders(item.sql)) {
      if (declared.has(name)) continue
      names.add(name)
      const list = byQuery.get(item.key) ?? []
      if (!list.includes(name)) list.push(name)
      byQuery.set(item.key, list)
    }
  }
  if (names.size === 0) return
  const detail = [...byQuery].map(([key, list]) => `查询 ${key} 的占位符 ${list.map((name) => `{{${name}}}`).join('、')}`).join('；')
  const label = names.size === 1 ? 'undeclared parameter' : 'undeclared parameters'
  throw new Error(`${detail} 没有声明对应的参数 / ${label}: ${[...names].join(', ')}`)
}

/**
 * 把占位符换成取值。值只会以字面量形式进 SQL：
 * - 独占位置的占位符：字符串加引号且引号加倍，数字原样，空值是 NULL（空列表即 `IN (NULL)`，查不到行）；
 * - 字符串里的占位符（`'%{{kw}}%'`）：只做转义，不加引号。
 */
export function renderSql(sql, values = {}) {
  return mapSql(sql, ({ name, whole, quote, raw }) => {
    const value = placeholderValue(values, name)
    if (whole) return sqlLiteral(value, quote || "'")
    if (value === null || typeof value !== 'string') {
      throw new Error(
        `占位符 {{${name}}} 拼在字符串里时只能是文本或日期（列表、数字、空值要独占一个位置）/ a list, number or null must occupy a whole placeholder: ${name}`,
      )
    }
    // 只加倍外层的那种引号
    return String(value).split(quote).join(quote + quote)
  })
}

// ── 存储 ──────────────────────────────────────────────────────────────────

/**
 * vibeboards.json 的持有者：原子写入（临时文件 + rename），写入串行化避免并发覆盖。
 * 记录按 id 归并；看板的身份是 `htmlPath`，重复发布同一路径即更新。
 */
export class VibeboardStore {
  constructor({ dir }) {
    this.dir = dir
    this.file = join(dir, 'vibeboards.json')
    this.data = null
    this.loading = null
    this.writes = Promise.resolve()
    // 缩略图单独放一个文件：体积大（每张看板几百 KB），不跟 vibeboards.json 混在一起按行读写。
    this.previewFile = join(dir, 'previews.json')
    this.previews = null
    this.loadingPreviews = null
  }

  /** 缩略图表首次用到时才读；顺手清掉已删除看板的残留。 */
  async previewsReady() {
    await this.ready()
    if (this.previews) return this.previews
    this.loadingPreviews ??= (async () => {
      await mkdir(this.dir, { recursive: true, mode: 0o700 })
      let data = { version: 1, previews: {} }
      try {
        const parsed = JSON.parse(await readFile(this.previewFile, 'utf8'))
        if (parsed && typeof parsed.previews === 'object' && parsed.previews) data.previews = parsed.previews
      } catch (error) {
        if (error?.code !== 'ENOENT') console.warn('dsh-vibeboard: previews load failed, starting empty —', messageOf(error))
      }
      const alive = new Set(this.data.vibeboards.map((vibeboard) => vibeboard.id))
      let pruned = false
      for (const id of Object.keys(data.previews)) {
        if (!alive.has(id)) {
          delete data.previews[id]
          pruned = true
        }
      }
      this.previews = data.previews
      if (pruned) await this.#persistPreviews()
      return this.previews
    })().catch((error) => {
      this.loadingPreviews = null
      throw error
    })
    return this.loadingPreviews
  }

  /** 每个看板、每个主题一份元信息：有没有、什么时候拍的、对应哪个页面 hash。 */
  previewMeta(id) {
    const entry = this.previews?.[id] ?? {}
    const meta = {}
    for (const mode of PREVIEW_THEMES) {
      if (entry[mode]) meta[mode] = { at: entry[mode].at, hash: entry[mode].hash }
    }
    return meta
  }

  getPreview(id, themeMode) {
    return clone(this.previews?.[id]?.[themeMode] ?? null)
  }

  async savePreview(id, input) {
    await this.ready()
    if (!this.data.vibeboards.some((vibeboard) => vibeboard.id === id)) throw new Error('看板不存在 / vibeboard not found')
    await this.previewsReady()
    const preview = normalizePreview(input)
    if (preview.charts.length === 0 && preview.kpis.length === 0) throw new Error('缩略图没有内容 / empty preview')
    this.previews[id] = { ...(this.previews[id] ?? {}), [preview.themeMode]: preview }
    await this.#persistPreviews()
    return clone(preview)
  }

  async #persistPreviews() {
    const json = JSON.stringify({ version: 1, previews: this.previews })
    this.writes = this.writes.then(async () => {
      const temporary = `${this.previewFile}.${process.pid}.tmp`
      await writeFile(temporary, json, { mode: 0o600 })
      await rename(temporary, this.previewFile)
    })
    return this.writes
  }

  async ready() {
    if (this.data) return this.data
    this.loading ??= this.#load().catch((error) => {
      this.loading = null
      throw error
    })
    return this.loading
  }

  async #load() {
    await mkdir(this.dir, { recursive: true, mode: 0o700 })
    let data = emptyData()
    try {
      data = normalizeData(JSON.parse(await readFile(this.file, 'utf8')))
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        console.warn('dsh-vibeboard: store load failed, starting empty —', messageOf(error))
      }
    }
    this.data = data
    return data
  }

  async snapshot() {
    return clone(await this.ready())
  }

  listVibeboards() {
    return clone(this.data?.vibeboards ?? [])
  }

  listDatasets() {
    return clone(this.data?.datasets ?? [])
  }

  getVibeboard(id) {
    return clone(this.data?.vibeboards.find((vibeboard) => vibeboard.id === id) ?? null)
  }

  getDataset(id) {
    return clone(this.data?.datasets.find((dataset) => dataset.id === id) ?? null)
  }

  findVibeboardsByPath(htmlPath) {
    return clone(this.data?.vibeboards.filter((vibeboard) => vibeboard.htmlPath === htmlPath) ?? [])
  }

  findVibeboardsUsingDataset(datasetId) {
    return clone(this.data?.vibeboards.filter((vibeboard) => vibeboard.datasetId === datasetId) ?? [])
  }

  /**
   * 新增或按 id / htmlPath 更新看板。
   * 未传（undefined）的 name / datasetId / refreshSeconds 沿用旧值；`datasetId` 传空字符串表示解绑。
   */
  async saveVibeboard(input) {
    await this.ready()
    const path = normalizeHtmlPath(input.htmlPath)
    const existing =
      (input.id ? this.data.vibeboards.find((vibeboard) => vibeboard.id === input.id) : null) ??
      this.data.vibeboards.find((vibeboard) => vibeboard.htmlPath === path) ??
      null
    const timestamp = nowIso()
    const record = {
      id: existing?.id ?? randomUUID(),
      name: normalizeName(input.name, existing?.name ?? defaultVibeboardName(path)),
      htmlPath: path,
      datasetId:
        input.datasetId === undefined
          ? existing?.datasetId ?? null
          : typeof input.datasetId === 'string' && input.datasetId !== ''
            ? input.datasetId
            : null,
      refreshSeconds: normalizeInterval(input.refreshSeconds, existing?.refreshSeconds ?? 0),
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp,
      publishedAt: existing?.publishedAt ?? timestamp,
      publishedFrom: sanitizeProvenance(input.publishedFrom) ?? existing?.publishedFrom ?? null,
    }
    if (record.datasetId && !this.data.datasets.some((dataset) => dataset.id === record.datasetId)) {
      throw new Error('取数脚本不存在 / dataset not found')
    }
    // 同一路径只保留一条记录：按 id 更新时如果换了路径，顺手吸收旧路径上的重复项。
    this.data.vibeboards = this.data.vibeboards.filter((vibeboard) => vibeboard.id !== record.id && vibeboard.htmlPath !== path)
    this.data.vibeboards.push(record)
    await this.#persist()
    return clone(record)
  }

  async removeVibeboard(id) {
    await this.ready()
    const index = this.data.vibeboards.findIndex((vibeboard) => vibeboard.id === id)
    if (index < 0) throw new Error('看板不存在 / vibeboard not found')
    const [removed] = this.data.vibeboards.splice(index, 1)
    await this.#persist()
    if (this.previews && this.previews[id]) {
      delete this.previews[id]
      await this.#persistPreviews()
    }
    return clone(removed)
  }

  /**
   * 新增或按 id 更新取数脚本。
   * 查询在保存时就做只读校验：不合法的语句进不了脚本，不用等到运行时才报错。
   */
  async saveDataset(input) {
    await this.ready()
    const existing = input.id ? this.data.datasets.find((dataset) => dataset.id === input.id) : null
    if (input.id && !existing) throw new Error('取数脚本不存在 / dataset not found')
    const timestamp = nowIso()
    const queries = normalizeQueries(input.queries).map((item) => {
      assertReadonlySql(item.sql)
      return item
    })
    // 参数声明：调用方没传就沿用旧脚本的（发布时只换 SQL 不会把面板里配好的参数冲掉）。
    const params = normalizeParams(input.params !== undefined ? input.params : existing?.params ?? [])
    assertPlaceholdersDeclared(queries, params)
    const record = {
      id: existing?.id ?? randomUUID(),
      name: normalizeName(input.name, existing?.name ?? '未命名取数脚本'),
      connectionId: String(input.connectionId ?? ''),
      queries,
      params,
      maxRows: clampInt(input.maxRows, existing?.maxRows ?? DEFAULT_DATASET_ROWS, MIN_DATASET_ROWS, MAX_DATASET_ROWS),
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp,
      publishedFrom: sanitizeProvenance(input.publishedFrom) ?? existing?.publishedFrom ?? null,
    }
    if (!record.connectionId) throw new Error('缺少数据源连接 / missing connectionId')
    this.data.datasets = this.data.datasets.filter((dataset) => dataset.id !== record.id)
    this.data.datasets.push(record)
    await this.#persist()
    return clone(record)
  }

  /** 删除取数脚本；仍被看板引用时拒绝，并把引用方带回去给调用方提示。 */
  async removeDataset(id) {
    await this.ready()
    const index = this.data.datasets.findIndex((dataset) => dataset.id === id)
    if (index < 0) throw new Error('取数脚本不存在 / dataset not found')
    const usedBy = this.data.vibeboards.filter((vibeboard) => vibeboard.datasetId === id).map((vibeboard) => vibeboard.name)
    if (usedBy.length > 0) {
      const error = new Error(`取数脚本正被看板使用：${usedBy.join('、')} / dataset is in use`)
      error.usedBy = usedBy
      throw error
    }
    const [removed] = this.data.datasets.splice(index, 1)
    await this.#persist()
    return clone(removed)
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

/** 从页面路径推一个默认名称：去掉扩展名的文件名，`index.html` 再退一级取目录名。 */
export function defaultVibeboardName(htmlPath) {
  const base = String(htmlPath).split(/[\\/]/).pop() ?? ''
  const stem = base.replace(/\.html?$/i, '')
  if (stem && stem.toLowerCase() !== 'index') return stem
  const parent = dirname(String(htmlPath)).split(/[\\/]/).pop() ?? ''
  return parent || 'HTML 看板'
}

// ── 取数 ──────────────────────────────────────────────────────────────────

/**
 * 执行取数脚本：每条查询并行，单条失败不拖垮其它查询，错误进 `errors` 交给页面与工具栏展示。
 * `ds` 是 dsh-datasource 暴露的 `datasource` 服务。
 * `params` 是调用方传来的参数取值；不合法时整个取数直接失败（还没碰数据库）。
 */
export async function runDataset(ds, dataset, { maxRows, params, timeoutMs } = {}) {
  const started = Date.now()
  const data = {}
  const errors = []
  const queries = Array.isArray(dataset?.queries) ? dataset.queries : []
  if (!ds) throw new Error('数据看板需要「数据源」插件（dsh-datasource）/ dsh-datasource is required')
  if (!dataset?.connectionId) throw new Error('取数脚本没有绑定数据源 / dataset has no connection')
  const limit = clampInt(maxRows ?? dataset.maxRows, DEFAULT_DATASET_ROWS, MIN_DATASET_ROWS, MAX_DATASET_ROWS)
  const values = resolveParamValues(dataset.params, params)
  const budget = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DATASET_TIMEOUT_MS
  const deadlineAt = started + budget
  const timeoutText = `取数超时：${budget >= 1000 ? `${Math.round(budget / 1000)} 秒` : `${Math.round(budget)} 毫秒`}内没有完成 / dataset timed out`
  await Promise.all(
    queries.map(async (item) => {
      try {
        const sql = renderSql(item.sql, values)
        assertReadonlySql(sql)
        const result = await withDeadline(ds.query(dataset.connectionId, sql, { limit, source: 'vibeboard' }), deadlineAt, timeoutText)
        const rows = Array.isArray(result?.rows) ? result.rows : []
        data[item.key] = {
          columns: Array.isArray(result?.columns) ? result.columns : [],
          rows,
          rowCount: rows.length,
          truncated: result?.truncated === true,
          elapsedMs: result?.elapsedMs ?? null,
        }
      } catch (error) {
        errors.push({ key: item.key, error: messageOf(error) })
      }
    }),
  )
  const elapsedMs = Date.now() - started
  for (const key of Object.keys(data)) if (data[key].elapsedMs == null) data[key].elapsedMs = elapsedMs
  return { data, errors, elapsedMs, ranAt: new Date().toISOString(), params: values }
}

// ── HTML 页面准备 ──────────────────────────────────────────────────────────

export function hashText(text) {
  return createHash('sha1').update(String(text)).digest('hex')
}

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

/** 读取页面文件；错误带 `code`（ENOENT / NOT_FILE / TOO_LARGE），调用方可据此区分「文件不存在」与「文件不可用」。 */
export async function readHtmlFile(path) {
  let info
  try {
    info = await stat(path)
  } catch {
    throw fail('ENOENT', `页面文件不存在 / page not found: ${path}`)
  }
  if (!info.isFile()) throw fail('NOT_FILE', '页面路径不是文件 / page path is not a file')
  if (info.size > MAX_HTML_BYTES) {
    throw fail('TOO_LARGE', `页面文件过大（上限 ${MAX_HTML_BYTES / 1024 / 1024} MB）/ page is too large`)
  }
  return readFile(path, 'utf8')
}

export function inspectHtml(html) {
  const text = String(html)
  const title = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, ' ').trim() ?? ''
  return {
    title: title.slice(0, 200),
    // 改名前写的页面用的是 DSH_SCREEN：同样算接入了运行时，否则发布时会误报「没有使用运行时」。
    usesRuntime: text.includes(RUNTIME_GLOBAL) || LEGACY_RUNTIME_GLOBALS.some((name) => text.includes(name)),
    usesTokens: /var\(\s*--dsw-alias-/.test(text),
    charset: /<meta[^>]+charset\s*=/i.test(text),
    queryParams: pageQueryParams(text),
  }
}

/**
 * 页面发起查询时传的参数名：只认 `DSH_VIBEBOARD.query({ 参数名: 取值 })` 这种对象字面量的写法
 * （页面里起了别名也能认，因为只看方法名）。只用于发布时提醒，认不出来的写法（传变量、嵌套对象）直接跳过。
 */
export function pageQueryParams(html) {
  const names = new Set()
  for (const block of String(html).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(block[1])) continue
    // 先去掉注释：注释里留着没删的示例调用不算
    const code = block[2].replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1 ')
    for (const call of code.matchAll(/\.query\s*\(\s*\{([^{}]*)\}/g)) {
      for (const key of call[1].matchAll(/(?:^|,)\s*["']?([A-Za-z_$][\w$]*)["']?\s*:/g)) names.add(key[1])
    }
  }
  return [...names].sort()
}

function attrValue(attrs, name) {
  const pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\`]+))`, 'i')
  const match = pattern.exec(attrs)
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : ''
}

async function replaceAsync(text, pattern, replacer) {
  const output = []
  let last = 0
  for (const match of text.matchAll(pattern)) {
    output.push(text.slice(last, match.index))
    output.push(await replacer(...match))
    last = match.index + match[0].length
  }
  output.push(text.slice(last))
  return output.join('')
}

/**
 * 把页面引用的**同目录树内**相对 js / css 文件内联进 HTML——
 * srcdoc 里的相对路径没有可解析的基准，不内联就会 404。
 * 外链、根路径、module 脚本与越出目录树的引用原样保留。
 */
export async function inlineRelativeAssets(html, htmlPath) {
  const base = dirname(htmlPath)
  const inlined = []
  const localFile = (ref) => {
    const value = String(ref).trim()
    if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(value)) return null
    const clean = value.split(/[?#]/)[0]
    let decoded = clean
    try {
      decoded = decodeURIComponent(clean)
    } catch {
      // 保留原样
    }
    const file = resolve(base, decoded)
    const rel = relative(base, file)
    if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`)) return null
    return { file, ref: decoded }
  }
  const readAsset = async (file) => {
    try {
      const info = await stat(file)
      if (!info.isFile() || info.size > MAX_ASSET_BYTES) return null
      return await readFile(file, 'utf8')
    } catch {
      return null
    }
  }
  let out = await replaceAsync(html, /<script\b([^>]*)>\s*<\/script>/gi, async (match, attrs) => {
    const src = attrValue(attrs, 'src')
    if (!src || /\btype\s*=\s*(?:"module"|'module'|module\b)/i.test(attrs)) return match
    const local = src ? localFile(src) : null
    if (!local) return match
    const content = await readAsset(local.file)
    if (content == null) return match
    inlined.push(local.ref)
    return `<script data-dsh-vibeboard-inlined="${local.ref.replace(/"/g, '&quot;')}">${content.replace(/<\/script/gi, '<\\/script')}</script>`
  })
  out = await replaceAsync(out, /<link\b([^>]*)>/gi, async (match, attrs) => {
    if (!/\brel\s*=\s*(?:"stylesheet"|'stylesheet'|stylesheet\b)/i.test(attrs)) return match
    const href = attrValue(attrs, 'href')
    const local = href ? localFile(href) : null
    if (!local) return match
    const content = await readAsset(local.file)
    if (content == null) return match
    inlined.push(local.ref)
    return `<style data-dsh-vibeboard-inlined="${local.ref.replace(/"/g, '&quot;')}">${content.replace(/<\/style/gi, '<\\/style')}</style>`
  })
  return { html: out, inlined }
}

// ── 运行时 ──────────────────────────────────────────────────────────────────

/**
 * 注入到页面里的运行时。写成真实函数再 `toString()` 序列化，
 * 这样它既能被单测直接调用，也不用在字符串里维护一份 JS。
 *
 * 页面通过 `window.DSH_VIBEBOARD` 读取：
 * - `data[key]`：取数脚本里每条查询的结果 `{ columns, rows, rowCount, truncated, elapsedMs }`
 * - `onData(cb)`：数据刷新时回调（注册时立即用当前数据回调一次）
 * - `onTheme(cb)`：主题切换时回调；同时把宿主主题 token 写到 `<html>` 的内联样式上
 */
export function vibeboardRuntime(init) {
  var state = {
    data: (init && init.data) || {},
    meta: (init && init.meta) || {},
    errors: (init && init.errors) || [],
    ranAt: (init && init.ranAt) || null,
    elapsedMs: init && init.elapsedMs != null ? init.elapsedMs : null,
    params: init && init.params && typeof init.params === 'object' ? init.params : {},
  }
  var theme = init && init.theme && typeof init.theme === 'object' ? init.theme : {}
  var themeMode = (init && init.themeMode) || 'light'
  var dataListeners = []
  var themeListeners = []
  var querySeq = 0
  var pendingQueries = {}

  function emit(list, first, second) {
    list.slice().forEach(function (cb) {
      try {
        cb(first, second)
      } catch (error) {
        console.error('[dsh-vibeboard] listener failed', error)
        // 页面的 onData / onTheme 回调抛错同样只会留下一片空白：转报给宿主面板，让横幅说出来是哪一句。
        reportError('页面数据处理出错 / render failed: ' + ((error && error.message) || error), error && error.name, 0, 0)
      }
    })
  }

  // 页面在后台时 Chromium 可能不再出帧，回到前台后合成层停在旧状态——数据在、DOM 在，屏幕上就是一片空白。
  // 隐藏期间让一个看不见的 1×1 像素交替改色，制造真实的 paint damage：回到前台的第一帧必须重新光栅化。
  // 回到前台或宿主要求重画时再 toggle 一次，并让页面按当前数据重画。
  var paintDot = null
  var paintDotShade = false
  function paintDamage() {
    try {
      if (!paintDot) {
        paintDot = document.createElement('div')
        paintDot.setAttribute('data-dsh-vibeboard', 'paint-keepalive')
        paintDot.setAttribute('aria-hidden', 'true')
        paintDot.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;margin:0;padding:0;border:0;pointer-events:none;z-index:2147483647;background:rgba(0,0,0,0.01)'
      }
      if (!paintDot.parentNode && document.documentElement) document.documentElement.appendChild(paintDot)
      if (!paintDot.parentNode) return
      paintDotShade = !paintDotShade
      paintDot.style.background = paintDotShade ? 'rgba(0,0,0,0.02)' : 'rgba(0,0,0,0.01)'
    } catch (error) {
      // 量不到就跳过
    }
  }
  function repaint() {
    // 主题回调是页面约定的重绘入口（图表在它里面重读颜色），再制造一次真实 damage 并派发 resize 兜底。
    paintDamage()
    emit(themeListeners, theme, themeMode)
    try {
      window.dispatchEvent(new Event('resize'))
    } catch (error) {
      // 某些嵌入环境不允许构造事件
    }
  }
  // 页面在后台时定时器会被节流成每秒一次，照样能制造 damage；真正关键的是回到前台那一下的 visibilitychange。
  if (typeof setInterval === 'function') {
    setInterval(function () {
      if (document.visibilityState === 'hidden') paintDamage()
    }, 500)
  }
  if (document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') return
      repaint()
    })
  }

  function applyTheme(next, mode) {
    if (next && typeof next === 'object') theme = next
    if (typeof mode === 'string' && mode) themeMode = mode
    var root = document.documentElement
    if (!root) return
    try {
      root.style.colorScheme = themeMode
    } catch (error) {
      // 某些嵌入环境不允许改 colorScheme
    }
    root.setAttribute('data-dsh-theme', themeMode)
    Object.keys(theme).forEach(function (key) {
      if (/^--[a-zA-Z0-9-]+$/.test(key) && typeof theme[key] === 'string') root.style.setProperty(key, theme[key])
    })
  }

  function applyData(message) {
    if (!message || typeof message !== 'object') return
    var hasId = message.queryId != null && Object.prototype.hasOwnProperty.call(pendingQueries, message.queryId)
    var pending = hasId ? pendingQueries[message.queryId] : null
    if (hasId) delete pendingQueries[message.queryId]
    if (!message.data || typeof message.data !== 'object') {
      // 不带数据的回复只可能是页面发起的查询失败了：页面状态保持原样，只让那次 api.query 的 Promise 拒绝。
      if (pending) pending.reject(new Error(String(message.error || '查询失败 / query failed')))
      return
    }
    state.data = message.data
    if (message.meta && typeof message.meta === 'object') state.meta = message.meta
    if (message.params && typeof message.params === 'object') state.params = message.params
    state.errors = Array.isArray(message.errors) ? message.errors : []
    state.ranAt = message.ranAt || null
    state.elapsedMs = message.elapsedMs == null ? null : message.elapsedMs
    emit(dataListeners, state.data, state)
    if (pending) pending.resolve(state.data)
  }

  var api = {
    version: 1,
    onData: function (cb) {
      if (typeof cb !== 'function') return function () {}
      dataListeners.push(cb)
      try {
        cb(state.data, state)
      } catch (error) {
        console.error('[dsh-vibeboard] listener failed', error)
      }
      return function () {
        var index = dataListeners.indexOf(cb)
        if (index >= 0) dataListeners.splice(index, 1)
      }
    },
    onTheme: function (cb) {
      if (typeof cb !== 'function') return function () {}
      themeListeners.push(cb)
      try {
        cb(theme, themeMode)
      } catch (error) {
        console.error('[dsh-vibeboard] listener failed', error)
      }
      return function () {
        var index = themeListeners.indexOf(cb)
        if (index >= 0) themeListeners.splice(index, 1)
      }
    },
    format: {
      number: function (value, digits) {
        var n = Number(value)
        if (!isFinite(n)) return '-'
        return n.toLocaleString(undefined, { maximumFractionDigits: digits == null ? 2 : digits })
      },
      percent: function (value, digits) {
        var n = Number(value)
        if (!isFinite(n)) return '-'
        return (n * 100).toFixed(digits == null ? 1 : digits) + '%'
      },
      compact: function (value) {
        var n = Number(value)
        if (!isFinite(n)) return '-'
        try {
          return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
        } catch (error) {
          return String(n)
        }
      },
    },
    // 页面发起的取数：传新的参数取值，宿主按取数脚本里的 SQL 重新查库；数据回来时 Promise 兑现，onData 也照常通知。
    // 页面自己永远拼不了 SQL——它能决定的只有参数取值。
    query: function (params) {
      return new Promise(function (resolve, reject) {
        if (window.parent === window) {
          reject(new Error('这个页面不在看板面板里（离线快照或单独打开的文件），不能重新取数 / queries are unavailable outside the dashboard panel'))
          return
        }
        var id = ++querySeq
        var timer = typeof setTimeout === 'function' ? setTimeout(function () {
          delete pendingQueries[id]
          reject(new Error('查询超时：宿主没有回应 / the host did not answer in time'))
        }, 60000) : null
        pendingQueries[id] = {
          resolve: function (value) {
            if (timer) clearTimeout(timer)
            resolve(value)
          },
          reject: function (error) {
            if (timer) clearTimeout(timer)
            reject(error)
          },
        }
        try {
          window.parent.postMessage({ source: 'dsh-vibeboard', type: 'dsh-vibeboard:query', id: id, params: params && typeof params === 'object' ? params : {} }, '*')
        } catch (error) {
          delete pendingQueries[id]
          if (timer) clearTimeout(timer)
          reject(error)
        }
      })
    },
  }
  var readonly = { enumerable: true, configurable: true }
  Object.defineProperties(api, {
    data: { get: function () { return state.data }, ...readonly },
    meta: { get: function () { return state.meta }, ...readonly },
    errors: { get: function () { return state.errors }, ...readonly },
    ranAt: { get: function () { return state.ranAt }, ...readonly },
    elapsedMs: { get: function () { return state.elapsedMs }, ...readonly },
    params: { get: function () { return state.params }, ...readonly },
    theme: { get: function () { return theme }, ...readonly },
    themeMode: { get: function () { return themeMode }, ...readonly },
    assets: { value: (init && init.assets) || {}, ...readonly },
  })

  window.DSH_VIBEBOARD = api
  // 改名前写的页面读的是 window.DSH_DASHBOARD 或更早的 window.DSH_SCREEN：留上别名，老页面不用改也能继续取数、跟随主题。
  // 这个函数会被 toString() 后注入页面，不能引用模块里的常量，旧名字只能写在这里。
  for (var legacyName of ['DSH_DASHBOARD', 'DSH_SCREEN']) {
    try {
      if (!(legacyName in window)) window[legacyName] = api
    } catch (error) {
      // 页面把全局对象锁住了就不管
    }
  }

  // 页面脚本抛错（或没通过语法检查）时报给宿主面板，否则用户只看到一片空白；同一条报错 2 秒内只报一次。
  var lastError = { message: '', at: 0 }
  function reportError(message, name, line, column) {
    var text = String(message || 'script error').slice(0, 500)
    var now = Date.now()
    if (text === lastError.message && now - lastError.at < 2000) return
    lastError = { message: text, at: now }
    try {
      window.parent.postMessage({
        source: 'dsh-vibeboard',
        type: 'dsh-vibeboard:error',
        message: text,
        name: String(name || '').slice(0, 60),
        line: Number(line) || 0,
        column: Number(column) || 0,
      }, '*')
    } catch (error) {
      // 页面被单独打开时没有父窗口可通知
    }
  }
  window.addEventListener('error', function (event) {
    if (!event) return
    var error = event.error
    reportError((error && error.message) || event.message, error && error.name, event.lineno, event.colno)
  })
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event && event.reason
    reportError(reason && reason.message ? reason.message : reason, reason && reason.name, 0, 0)
  })

  // 缩略图采集：沙箱 iframe 的像素宿主读不到，面板要缩略图时由页面自己「拍照」——
  // 把页面里的 ECharts 实例逐个导出成透明底小图（getDataURL 是 ECharts 自带的），KPI 卡片（data-dsh-kpi）只取文字。
  function clipText(value) {
    var text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim()
    return text.length > 40 ? text.slice(0, 39) + '…' : text
  }
  function collectPreview() {
    var charts = []
    var budget = 600 * 1024
    try {
      var nodes = document.querySelectorAll('[_echarts_instance_]')
      for (var i = 0; i < nodes.length && charts.length < 12; i++) {
        var node = nodes[i]
        var instance = window.echarts && typeof window.echarts.getInstanceByDom === 'function' ? window.echarts.getInstanceByDom(node) : null
        if (!instance || typeof instance.getDataURL !== 'function') continue
        var rect = node.getBoundingClientRect()
        var w = Math.round(rect.width)
        var h = Math.round(rect.height)
        // 太小的是隐藏中的图表；像素比按「图高约 128px」取，缩略图里够清楚、文件又小
        if (w < 12 || h < 12) continue
        var image = ''
        try {
          image = instance.getDataURL({ type: 'png', pixelRatio: Math.min(2, Math.max(0.25, 128 / h)), backgroundColor: 'transparent' })
        } catch (error) {
          image = ''
        }
        if (typeof image !== 'string' || image.indexOf('data:image/png;base64,') !== 0) continue
        if (image.length > budget) continue
        budget -= image.length
        charts.push({ w: w, h: h, image: image })
      }
    } catch (error) {
      // 页面禁了这些 API：能拿到多少算多少
    }
    return { source: 'dsh-vibeboard', type: 'dsh-vibeboard:preview', themeMode: themeMode, charts: charts, kpis: collectKpis() }
  }
  // KPI 卡片（data-dsh-kpi）此刻的文字。列表缩略图与「AI 解读」共用这一个读法：
  // 解读要的是用户此刻看到的指标，所以是面板点按钮时现问、页面现读，而不是拿上一次拍照留下的。
  function collectKpis() {
    var kpis = []
    try {
      var marks = document.querySelectorAll('[data-dsh-kpi]')
      for (var j = 0; j < marks.length && kpis.length < 12; j++) {
        var label = marks[j].querySelector('[data-dsh-kpi-label]')
        var value = marks[j].querySelector('[data-dsh-kpi-value]')
        kpis.push({ label: label ? clipText(label.textContent) : '', value: value ? clipText(value.textContent) : '' })
      }
    } catch (error) {
      // 页面禁了这些 API：能拿到多少算多少
    }
    return kpis
  }

  window.addEventListener('message', function (event) {
    // 只听父窗口（宿主面板）的消息，页面里其它 postMessage 一律忽略。
    if (event.source !== window.parent) return
    var message = event.data
    if (!message || typeof message !== 'object') return
    if (message.type === 'dsh-vibeboard:data') {
      // 先回执、再通知页面：宿主面板靠回执确认「数据送到了」，不等页面自己的监听器跑完。
      // 回执顺带报上视口尺寸，面板排查空白时看得到页面当时是不是 0×0。
      try {
        window.parent.postMessage({
          source: 'dsh-vibeboard',
          type: 'dsh-vibeboard:ack',
          queryId: message.queryId == null ? null : message.queryId,
          viewport: viewportSize(),
        }, '*')
      } catch (error) {
        // 页面被单独打开时没有父窗口可通知
      }
      applyData(message)
    }
    else if (message.type === 'dsh-vibeboard:theme') {
      applyTheme(message.theme, message.themeMode)
      emit(themeListeners, theme, themeMode)
    } else if (message.type === 'dsh-vibeboard:repaint') {
      // 宿主面板切回来、点「刷新」或体检发现不对时发的：让页面按当前数据重画一遍并制造真实 damage。
      repaint()
    } else if (message.type === 'dsh-vibeboard:preview') {
      var preview
      try {
        preview = collectPreview()
      } catch (error) {
        preview = { source: 'dsh-vibeboard', type: 'dsh-vibeboard:preview', themeMode: themeMode, charts: [], kpis: [] }
      }
      try {
        window.parent.postMessage(preview, '*')
      } catch (error) {
        // 页面被单独打开时没有父窗口可通知
      }
    } else if (message.type === 'dsh-vibeboard:health') {
      // 面板排查空白用：页面此刻的可见性、视口、DOM 内容量、图表尺寸，以及半秒内实际走了几帧动画。
      // 沙箱 iframe 的控制台面板看不到，只能由页面自己量了报回来。
      collectHealth(function (report) {
        try {
          window.parent.postMessage(Object.assign({ source: 'dsh-vibeboard', type: 'dsh-vibeboard:health' }, report), '*')
        } catch (error) {
          // 页面被单独打开时没有父窗口可通知
        }
      })
    } else if (message.type === 'dsh-vibeboard:kpis') {
      // 面板点「AI 解读」时现问一次 KPI 读数。没画 KPI 卡片也照常回话（空数组），面板不必等到超时。
      try {
        window.parent.postMessage({ source: 'dsh-vibeboard', type: 'dsh-vibeboard:kpis', kpis: collectKpis() }, '*')
      } catch (error) {
        // 页面被单独打开时没有父窗口可通知
      }
    }
  })
  function collectHealth(done) {
    var report = { visibility: document.visibilityState, viewport: viewportSize(), text: 0, nodes: 0, charts: 0, smallCharts: 0, frames: 0 }
    try {
      var body = document.body
      if (body) {
        report.text = String(body.innerText || '').replace(/\s+/g, '').length
        report.nodes = body.querySelectorAll('*').length
      }
      var nodes = document.querySelectorAll('[_echarts_instance_]')
      report.charts = nodes.length
      for (var i = 0; i < nodes.length; i++) {
        var rect = nodes[i].getBoundingClientRect()
        if (rect.width < 2 || rect.height < 2) report.smallCharts++
      }
    } catch (error) {
      // 量不到就按 0 报
    }
    var frames = 0
    var start = Date.now()
    var tick = function () {
      frames++
      if (Date.now() - start < 500 && typeof requestAnimationFrame === 'function') requestAnimationFrame(tick)
      else done(Object.assign(report, { frames: frames }))
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tick)
    else done(Object.assign(report, { frames: -1 }))
  }
  // 就绪通报：ack = 这份运行时会回执数据（面板据此决定要不要等回执）；viewport = 起稿时的视口尺寸，排查空白时看得到页面是不是 0×0。
  function viewportSize() {
    var width = Number(window.innerWidth)
    var height = Number(window.innerHeight)
    return { width: width > 0 ? Math.round(width) : 0, height: height > 0 ? Math.round(height) : 0 }
  }
  applyTheme(theme, themeMode)
  try {
    window.parent.postMessage({ source: 'dsh-vibeboard', type: 'dsh-vibeboard:ready', ack: true, viewport: viewportSize() }, '*')
  } catch (error) {
    // 页面被单独打开（不在 iframe 里）时没有父窗口可通知
  }
}

/** JSON 文本放进 `<script>` 前把 `<` 与行分隔符转义，避免数据里的 `</script>` 提前闭合标签。 */
function jsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

/** 使用了主题 token 的页面的底色：放在页面样式之前，页面自己写了背景就会覆盖它。 */
const BASE_THEME_STYLE =
  '<style data-dsh-vibeboard="base">html{background-color:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}</style>'

export function buildRuntimeScripts(payload) {
  const init = `window.__DSH_VIBEBOARD_INIT__=${jsonForScript(payload)};`
  const source = `(${vibeboardRuntime.toString()})(window.__DSH_VIBEBOARD_INIT__||{});`
  return `<script data-dsh-vibeboard="init">${init}</script><script data-dsh-vibeboard="runtime">${source}</script>`
}

/**
 * 把运行时插进页面：优先 `<head>` 内，其次 `<html>` 后，最后兜底到最前面。
 * 页面自己用了主题 token（`var(--dsw-alias-*)`）时顺带给 `<html>` 一个跟随主题的底色与字色，
 * 这样深色模式下不会出现「白底浅字」；完全写死颜色的静态页面保持浏览器默认白底，不受影响。
 */
export function injectRuntime(html, payload) {
  const block =
    (inspectHtml(html).charset ? '' : '<meta charset="utf-8">') +
    buildRuntimeScripts(payload) +
    (inspectHtml(html).usesTokens ? BASE_THEME_STYLE : '')
  let injected = false
  let out = String(html).replace(/<head[^>]*>/i, (match) => {
    injected = true
    return match + block
  })
  if (!injected) {
    out = out.replace(/<html[^>]*>/i, (match) => {
      injected = true
      return `${match}<head>${block}</head>`
    })
  }
  if (!injected) out = block + out
  return out
}

/** 注入段（运行时、内联的 ECharts、页面目录下内联进来的资源）都带这个标记，行号换算靠它识别。 */
const INJECTED_SEGMENT = /<(script|style)\b[^>]*\bdata-dsh-vibeboard(?:-inlined)?="[^"]*"[^>]*>[\s\S]*?<\/\1>/g

function countLines(text) {
  let lines = 0
  for (let index = 0; index < text.length; index += 1) if (text.charCodeAt(index) === 10) lines += 1
  return lines
}

/**
 * 统计最终 iframe 文档里每个注入段从第几行开始、占多少行。
 * 页面脚本报错时浏览器给的是 iframe 文档的行号；减去它前面注入段的行数，才是页面文件里的行号。
 */
export function lineOffsetsOf(srcdoc) {
  const text = String(srcdoc)
  const table = []
  let line = 1
  let last = 0
  for (const match of text.matchAll(INJECTED_SEGMENT)) {
    line += countLines(text.slice(last, match.index))
    const lines = countLines(match[0])
    if (lines > 0) table.push({ before: line, lines })
    line += lines
    last = match.index + match[0].length
  }
  return table
}

/**
 * 把 iframe 文档行号换算成页面文件行号。
 * 落在注入段里的行不是页面文件的行，返回 0（调用方据此不显示位置）。
 */
export function pageLineOf(table, srcdocLine) {
  const target = Number(srcdocLine) || 0
  if (target <= 0) return 0
  let offset = 0
  for (const item of Array.isArray(table) ? table : []) {
    if (!item || !(item.lines > 0)) continue
    if (item.before < target && target < item.before + item.lines) return 0
    if (item.before < target) offset += item.lines
  }
  return Math.max(target - offset, 0)
}

/** 公网分享的错误视图：保留数据键（页面靠它定位是哪块数据失败），文案换成固定文本。 */
export function publicErrorOf(item) {
  return { key: typeof item?.key === 'string' ? item.key : null, error: PUBLIC_ERROR_TEXT }
}

/**
 * 打开一个看板：读页面 → 内联本地资源 → 跑取数脚本 → 注入运行时，产出可直接给 iframe 的 `srcdoc`。
 *
 * `publicView`（公网分享用）：页面里只保留取数脚本的参数声明与数据键，去掉脚本 id / 名称；
 * 查询失败的原始报错换成 PUBLIC_ERROR_TEXT——页面照常能按 `errors` 提示，但看不出数据源细节。
 */
export async function prepareVibeboard({
  vibeboard,
  dataset,
  ds,
  theme = {},
  themeMode = 'light',
  run = true,
  cached = null,
  params,
  publicView = false,
}) {
  // 参数先于一切校验：取值不合法（未知参数、类型不对）就直接抛出，还没碰数据库。
  const values = dataset ? resolveParamValues(dataset.params, params) : {}
  const raw = await readHtmlFile(vibeboard.htmlPath)
  const { html, inlined } = await inlineRelativeAssets(raw, vibeboard.htmlPath)
  const info = inspectHtml(html)
  let result = { data: {}, errors: [], elapsedMs: 0, ranAt: null, params: values }
  if (!run && dataset && cached) {
    // 不查库时用宿主缓存的上一次结果：ranAt 停在那次取数的时刻，页面上的「数据时间」不会骗人。
    // 调用方给了 errors 就照用（面板的缓存只存成功结果所以是空数组；分享限频器会把失败结果也短暂缓存）。
    result = { data: cached.data, errors: Array.isArray(cached.errors) ? cached.errors : [], elapsedMs: cached.elapsedMs, ranAt: cached.ranAt, params: values }
  } else if (run && dataset) {
    try {
      result = await runDataset(ds, dataset, { params: values })
    } catch (error) {
      result = { data: {}, errors: [{ key: null, error: messageOf(error) }], elapsedMs: 0, ranAt: new Date().toISOString(), params: values }
    }
  }
  const safeTheme = {}
  for (const [key, value] of Object.entries(theme ?? {})) {
    if (THEME_KEY_PATTERN.test(key) && typeof value === 'string') safeTheme[key] = value
  }
  const errors = publicView ? result.errors.map(publicErrorOf) : result.errors
  const srcdoc = injectRuntime(html, {
    data: result.data,
    meta: {
      vibeboardId: vibeboard.id,
      name: vibeboard.name,
      // queries 是数据键列表（老页面的约定）；params 是脚本的参数声明，页面照着它渲染输入控件。
      dataset: dataset
        ? {
            ...(publicView ? {} : { id: dataset.id, name: dataset.name }),
            queries: dataset.queries.map((item) => item.key),
            params: dataset.params,
          }
        : null,
    },
    errors,
    ranAt: result.ranAt,
    elapsedMs: result.elapsedMs,
    params: values,
    theme: safeTheme,
    themeMode: themeMode === 'dark' ? 'dark' : 'light',
    assets: ASSETS,
  })
  return {
    html: { ...info, hash: hashText(raw), size: Buffer.byteLength(raw), inlined },
    data: result.data,
    errors,
    elapsedMs: result.elapsedMs,
    ranAt: result.ranAt,
    params: values,
    srcdoc,
  }
}
