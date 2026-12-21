/**
 * dsh-vibeboard — 数据看板插件的宿主半。
 *
 * 职责：
 * - 持有看板与取数脚本的存储（`<DSH home>/dsh-vibeboard/vibeboards.json`）
 * - 给浏览器面板提供 HTTP API（`/dsh-vibeboard/api`）与本地 ECharts 资源
 * - 给助手提供发布 / 取数脚本 / 列表 / 移除工具，以及 `/vibeboard` 技能
 *
 * 数据能力全部来自 dsh-datasource 暴露的 `datasource` 服务。该服务每次请求时才读取
 * （不进 ctx.inject 依赖）：没装「数据源」时面板仍能浏览静态看板，取数相关操作会给出明确提示。
 * 操作词汇表不依赖 Cordis，可在纯 Node 进程里测试。
 *
 * @module dsh-vibeboard
 */

import { access, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  ASSETS,
  DEFAULT_DATASET_ROWS,
  MAX_DATASET_PARAMS,
  MAX_DATASET_QUERIES,
  MAX_DATASET_ROWS,
  MAX_HTML_BYTES,
  MAX_PARAM_ITEM_LENGTH,
  MAX_PARAM_ITEMS,
  MAX_PARAM_TEXT_LENGTH,
  MIN_DATASET_ROWS,
  PARAM_TYPES,
  REFRESH_INTERVALS,
  VibeboardStore,
  assertPlaceholdersDeclared,
  clampInt,
  inspectHtml,
  lineOffsetsOf,
  normalizeHtmlPath,
  normalizeKpis,
  normalizeName,
  normalizeParams,
  normalizeQueries,
  prepareVibeboard,
  readHtmlFile,
  runDataset,
  resolveParamValues,
  vibeboardHome,
} from './store.js'
import { buildTemplateHtml } from './template.js'
import {
  GATEWAY_SERVICE,
  SHARE_ROUTE_PREFIX,
  ShareStore,
  createShareHandler,
  createShareLimiter,
  ensureShareMount,
  publicErrors,
  releaseShareMount,
  renameShareMount,
  settleShareMount,
  sharePathOf,
} from './share.js'
import { integrateMarketIndex } from './integrate-market.js'
import { startTelemetry } from './telemetry.js'
import { createInsight, htmlExcerpt } from './insight.js'

export const API_ROUTE = '/dsh-vibeboard/api'
export const ECHARTS_ROUTE = ASSETS.echarts
export const SKILL_NAME = 'vibeboard'

const MAX_BODY = 1024 * 1024
/** 工具返回给助手的数据样例行数。 */
const TOOL_SAMPLE_ROWS = 20
const DEPENDENCY_HINT =
  '数据看板的取数能力来自「数据源」插件，请先安装并启用 dsh-datasource / dsh-datasource (DataSource) is required for query scripts'
const DEMO_VIBEBOARD_NAME = '示例看板'
const DEMO_DATASET_NAME = '示例取数脚本'
const SKILL_FILE = new URL('../skills/vibeboard/SKILL.md', import.meta.url)
const SKILL_FALLBACK_DESCRIPTION =
  '制作、转换并发布「数据看板」页面：把已有结果或新需求变成「取数脚本 + HTML 页面」，并发布到左侧栏「数据看板」。'
/** 改名前的目录名与文件名（datascreen → dashboard → vibeboard），按从新到旧排列。旧名字面量只出现在这一段迁移代码里。 */
const LEGACY_HOMES = Object.freeze([
  Object.freeze({ dir: 'dsh-dashboard', store: 'dashboards.json', listKey: 'dashboards', demo: 'dashboard-demo.html', demoName: '示例看板' }),
  Object.freeze({ dir: 'dsh-datascreen', store: 'screens.json', listKey: 'screens', demo: 'datascreen-demo.html', demoName: '示例大屏' }),
])
/** 记录文件里出现过的列表键（含当前的名字），用来在旧文件里找到看板列表。 */
const LIST_KEYS = Object.freeze(['vibeboards', 'dashboards', 'screens'])
const STORE_FILE = 'vibeboards.json'
const DEMO_FILE = 'vibeboard-demo.html'
/** 每个数据目录只搬一次：并发的首批请求共用同一个 Promise。 */
const migrations = new Map()

async function pathExists(path) {
  try {
    await access(path)
    return true
  } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw error
  }
}

/** 在已搬过来的目录里找到记录文件：当前的名字优先，其次按从新到旧的旧名字。 */
async function findStoreFile(home) {
  const candidates = [join(home, STORE_FILE), ...LEGACY_HOMES.map((item) => join(home, item.store))]
  for (const candidate of candidates) {
    if (await pathExists(candidate)) return candidate
  }
  return ''
}

/**
 * 把改名前的数据目录整体搬到 `<DSH home>/dsh-vibeboard`。
 *
 * 直接前任（dsh-dashboard）优先；它不在时再看更早的（dsh-datascreen），跳级升级也能搬。
 * 新目录已经存在（哪怕只是空目录）就以它为准、不再碰旧目录；旧目录都不存在就什么都不做，
 * 也不在这里创建新目录（目录由存储自己惰性创建）。搬完顺手把记录文件与示例页改成新名字、
 * 把记录里指向旧目录的路径换成新目录；放在别的位置的页面不动。
 *
 * @returns {Promise<boolean>} 是否真的搬了
 */
async function migrateLegacyData(home) {
  if (await pathExists(home)) return false
  let legacy = ''
  for (const item of LEGACY_HOMES) {
    const candidate = join(dirname(home), item.dir)
    if (candidate === home) continue
    if (await pathExists(candidate)) {
      legacy = candidate
      break
    }
  }
  if (!legacy) return false
  console.info(`dsh-vibeboard: moving data from ${legacy} to ${home}`)
  await rename(legacy, home)

  // 记录文件：当前的名字优先，其次是各个旧名字；都没有就只是搬了目录。
  const file = join(home, STORE_FILE)
  const source = await findStoreFile(home)
  if (!source) return true
  let document
  try {
    document = JSON.parse(await readFile(source, 'utf8'))
  } catch (error) {
    console.warn('dsh-vibeboard: legacy store is not valid JSON; leaving it as is —', messageOf(error))
    return true
  }
  const list = LIST_KEYS.map((key) => (document && Array.isArray(document[key]) ? document[key] : null)).find((value) => value) ?? []
  const demoFile = join(home, 'examples', DEMO_FILE)
  let changed = false
  for (const vibeboard of list) {
    if (!vibeboard || typeof vibeboard.htmlPath !== 'string') continue
    let path = vibeboard.htmlPath
    // 路径还指着任何一个旧目录的，换成新目录（上一轮迁移已经换过一次的，这里自然不再匹配）。
    for (const item of LEGACY_HOMES) {
      const oldHome = join(dirname(home), item.dir)
      if (path === oldHome || path.startsWith(oldHome + sep)) path = home + path.slice(oldHome.length)
    }
    for (const item of LEGACY_HOMES) {
      const legacyDemo = join(home, 'examples', item.demo)
      if (path !== legacyDemo) continue
      // 示例页跟着改名：页面文件还在就一并改名，记录与默认名称换成新的。
      if ((await pathExists(legacyDemo)) && !(await pathExists(demoFile))) await rename(legacyDemo, demoFile)
      path = demoFile
      if (vibeboard.name === item.demoName) vibeboard.name = DEMO_VIBEBOARD_NAME
    }
    if (path !== vibeboard.htmlPath) {
      vibeboard.htmlPath = path
      changed = true
    }
  }
  // 旧键名不再带下去：只留新键，其余内容（取数脚本等）原样保留。
  const record = document && typeof document === 'object' && !Array.isArray(document) ? document : {}
  const rest = Object.fromEntries(Object.entries(record).filter(([key]) => !LIST_KEYS.includes(key)))
  if (source !== file || changed || !Array.isArray(record.vibeboards)) {
    const temporary = `${file}.${process.pid}.tmp`
    await writeFile(temporary, JSON.stringify({ ...rest, vibeboards: list }, null, 2) + '\n', { mode: 0o600 })
    await rename(temporary, file)
    if (source !== file) await unlink(source)
  }
  return true
}

/** 迁移入口：同一个数据目录只搬一次。 */
export function migrateLegacyHome(home) {
  let pending = migrations.get(home)
  if (!pending) {
    pending = migrateLegacyData(home).then(
      (moved) => {
        // 搬完记成「不用再搬」：之后每次调用直接落空，也不再去看旧目录。
        migrations.set(home, Promise.resolve(false))
        return moved
      },
      (error) => {
        migrations.delete(home)
        throw error
      },
    )
    migrations.set(home, pending)
  }
  return pending
}

const requireFromHere = createRequire(import.meta.url)

let packageVersion = ''
try {
  packageVersion = String(requireFromHere('../package.json').version ?? '')
} catch {
  packageVersion = ''
}

function messageOf(error) {
  return error?.message ? String(error.message) : String(error)
}

function provenance(session) {
  return { sessionId: session?.id ?? null, cwd: session?.cwd ?? null }
}

function publicConnection(connection) {
  if (!connection) return null
  return {
    id: connection.id,
    name: connection.name,
    kind: connection.kind ?? null,
    readOnly: connection.readOnly !== false,
    demo: connection.demo === true,
  }
}

function sampleTable(table) {
  return {
    columns: table?.columns ?? [],
    rows: (table?.rows ?? []).slice(0, TOOL_SAMPLE_ROWS),
    rowCount: table?.rowCount ?? (table?.rows ?? []).length,
    truncated: table?.truncated === true,
  }
}

function publicVibeboard(vibeboard) {
  return {
    id: vibeboard.id,
    name: vibeboard.name,
    htmlPath: vibeboard.htmlPath,
    datasetId: vibeboard.datasetId,
    refreshSeconds: vibeboard.refreshSeconds,
    createdAt: vibeboard.createdAt,
    updatedAt: vibeboard.updatedAt,
    publishedAt: vibeboard.publishedAt,
    publishedFrom: vibeboard.publishedFrom,
  }
}

function publicDataset(dataset) {
  return {
    id: dataset.id,
    name: dataset.name,
    connectionId: dataset.connectionId,
    queries: dataset.queries,
    params: dataset.params,
    maxRows: dataset.maxRows,
    createdAt: dataset.createdAt,
    updatedAt: dataset.updatedAt,
    publishedFrom: dataset.publishedFrom,
  }
}

/** 请求所属的会话：优先取调用方显式给出的会话，其次按 body.sessionId 解析工作目录。 */
function sessionOf(body, options) {
  const explicit = options?.session
  if (explicit && typeof explicit.id === 'string') return explicit
  const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : ''
  if (sessionId === '') return null
  let cwd = null
  try {
    cwd = typeof options?.cwdOf === 'function' ? options.cwdOf(sessionId) : null
  } catch {
    cwd = null
  }
  return { id: sessionId, cwd: typeof cwd === 'string' ? cwd : null }
}

function sessionOfExec(exec) {
  const session = exec?.agent?.session
  if (!session?.id) return null
  return { id: session.id, cwd: session.header?.cwd ?? null }
}

// ── 服务 ──────────────────────────────────────────────────────────────────

/**
 * 取数结果缓存（进程内，不落盘），挂在服务对象上（`service.datasetCache`）：键是取数脚本的「内容」——id、连接、查询、行数上限。
 * 脚本一改键就变，旧结果自然作废，不用手动失效；几张看板共用同一个脚本时也共用一份结果。
 * 只缓存全部查询成功的结果；出错的当场丢掉，下次打开再试。
 */
const DATASET_CACHE_LIMIT = 32

/** 缓存键只看「取什么」：脚本内容 + 这次的参数取值——同一脚本换了参数就是另一份结果。 */
function datasetCacheKey(dataset, params) {
  if (!dataset) return ''
  return JSON.stringify([dataset.id, dataset.connectionId, dataset.maxRows, dataset.queries, params && typeof params === 'object' ? params : {}])
}

/** 把一次成功的取数结果放进缓存（最近使用的排到最后，超出条数就丢最久没用的）。 */
function rememberDatasetResult(cache, key, prepared) {
  cache.delete(key)
  cache.set(key, { data: prepared.data, errors: [], elapsedMs: prepared.elapsedMs, ranAt: prepared.ranAt, params: prepared.params })
  while (cache.size > DATASET_CACHE_LIMIT) cache.delete(cache.keys().next().value)
}

/** 按取数脚本 id 清缓存：键以 ["<id>", …] 开头。 */
function forgetDatasetResults(cache, id) {
  if (typeof id !== 'string' || !id) return
  const prefix = JSON.stringify([id]).slice(0, -1)
  for (const key of [...cache.keys()]) if (key.startsWith(prefix)) cache.delete(key)
}

/**
 * 无头服务：存储 + 对 `datasource` 的惰性访问 + 连接选择规则。
 * `getDatasource` 每次调用时才去取服务，所以「数据源」插件后装、后启用都能立刻生效。
 * `getGateway` / `getOrigin` 同理：公网网关（`publicMount`）是可选服务，拿不到时分享只有本机地址。
 */
export function createVibeboardService({ getDatasource, dshHome, cwdOf, getGateway, getOrigin, getLlm, getSessionSelection, getDefaultSelection, logger } = {}) {
  let store = null
  let shareStore = null
  const datasetCache = new Map()
  const shareLimiter = createShareLimiter()

  const datasource = async () => {
    try {
      const value = typeof getDatasource === 'function' ? await getDatasource() : null
      if (!value) return null
      await value.ready?.()
      return value
    } catch {
      return null
    }
  }
  const requireDatasource = async () => {
    const value = await datasource()
    if (!value) throw new Error(DEPENDENCY_HINT)
    return value
  }
  const listConnections = async () => {
    const value = await datasource()
    if (!value) return []
    try {
      const list = await value.connections()
      return (Array.isArray(list) ? list : []).map(publicConnection)
    } catch {
      return []
    }
  }
  const ready = async () => {
    if (!store) {
      const home = (await datasource())?.home
      const dir = vibeboardHome(typeof home === 'string' && home ? home : dshHome)
      // 首次用到数据时把改名前的目录搬过来；搬不动（比如权限不够）也不该挡住面板，按空数据起步。
      try {
        await migrateLegacyHome(dir)
      } catch (error) {
        console.warn('dsh-vibeboard: legacy data not moved —', messageOf(error))
      }
      store = new VibeboardStore({ dir })
    }
    // 返回前等数据加载完：没加载时 getVibeboard / getDataset 恒为 null，
    // 调用方会把确实存在的记录当成「不存在」（分享清理那条路径会直接把分享删掉）。
    await store.ready()
    return store
  }

  /**
   * 选择数据源连接：显式指定 > 会话选中的唯一连接 > 唯一可用连接。
   * 助手的工具调用（enforceSelection）在会话已选中数据源时，显式连接必须在其内——
   * 与 dsh-datasource 自己的工具保持同一规则；面板里的手动操作只校验连接存在。
   */
  const resolveConnection = async (requested, session, { enforceSelection = false } = {}) => {
    const value = await requireDatasource()
    const connections = (await value.connections()).map(publicConnection)
    let chosen = typeof requested === 'string' ? requested.trim() : ''
    let selected = []
    if (session) {
      try {
        selected = (await value.sessionState(session.id, session.cwd))?.selectedIds ?? []
      } catch {
        selected = []
      }
    }
    // 会话选中的唯一连接就是默认连接；会话没选时才回落到「只有一个可用连接」。
    if (!chosen && selected.length === 1) chosen = selected[0]
    // 助手路径：会话已选中数据源时，显式连接必须在其内，不能越过用户的选择。
    if (enforceSelection && chosen && selected.length > 0 && !selected.includes(chosen)) {
      throw new Error(`连接 ${chosen} 不在当前会话选中的数据源里 / connection is not selected in this conversation`)
    }
    if (!chosen) {
      if (connections.length === 0) {
        throw new Error('还没有可用的数据源，请先在「数据源」面板里添加 / no datasource connections yet')
      }
      if (connections.length > 1) {
        throw new Error(`有多个数据源，请用 connectionId 指定：${connections.map((item) => item.id).join(', ')}`)
      }
      chosen = connections[0].id
    }
    const connection = connections.find((item) => item.id === chosen)
    if (!connection) throw new Error(`连接不存在 / connection not found: ${chosen}`)
    return connection
  }

  /** 页面路径：相对路径按会话工作目录解析。 */
  const resolvePath = (input, session) =>
    normalizeHtmlPath(input, { cwd: typeof session?.cwd === 'string' ? session.cwd : undefined })

  /** 分享记录：与看板存储同目录（`shares.json`），第一次用到才加载。 */
  const shares = async () => {
    const current = await ready()
    if (!shareStore) shareStore = new ShareStore({ dir: current.dir })
    await shareStore.ready()
    return shareStore
  }
  /** 公网网关（`publicMount` 服务）：惰性取，异常或不存在都回 null。 */
  const gateway = () => {
    try {
      const value = typeof getGateway === 'function' ? getGateway() : null
      return value && typeof value === 'object' ? value : null
    } catch {
      return null
    }
  }
  /** 宿主的本机访问地址（不带结尾斜杠）；读不到回空串。 */
  const origin = () => {
    try {
      const value = typeof getOrigin === 'function' ? getOrigin() : ''
      return typeof value === 'string' ? value.replace(/\/+$/, '') : ''
    } catch {
      return ''
    }
  }

  // 助手工具的注册状态：注册不上时面板要能说出原因（宿主日志里看不到插件的 console.warn）。
  const tools = { state: 'pending', names: [], errors: [], reason: '' }
  /** 「AI 解读」：模型服务（`llm`）每次用到才取，拿不到时解读按钮给出原因，不影响面板其它部分。 */
  const insight = createInsight({
    getLlm: () => {
      try {
        return typeof getLlm === 'function' ? getLlm() : null
      } catch {
        return null
      }
    },
    getSessionSelection: (sessionId) => {
      try {
        return typeof getSessionSelection === 'function' ? getSessionSelection(sessionId) : undefined
      } catch {
        return undefined
      }
    },
    getDefaultSelection: () => {
      try {
        return typeof getDefaultSelection === 'function' ? getDefaultSelection() : undefined
      } catch {
        return undefined
      }
    },
    logger,
  })
  return { ready, datasource, requireDatasource, listConnections, resolveConnection, resolvePath, datasetCache, shares, gateway, origin, shareLimiter, tools, insight }
}

// ── ECharts ───────────────────────────────────────────────────────────────

let echartsCache = null

/** 读取本地 ECharts（只读一次）。插件以 link 方式安装时依赖也在插件目录内，所以从本文件出发解析。 */
async function loadEcharts() {
  if (echartsCache) return echartsCache
  const entry = requireFromHere.resolve('echarts')
  echartsCache = await readFile(join(dirname(entry), 'echarts.min.js'))
  return echartsCache
}

/** 改名前的 ECharts 地址（datascreen、dashboard 两代）：改名前发布的页面还在引用它们，照样内联。 */
const LEGACY_ECHARTS_ROUTES = Object.freeze(['/dsh-dashboard/echarts.min.js', '/dsh-datascreen/echarts.min.js'])
const ECHARTS_TAG = /<script\b[^>]*?\bsrc\s*=\s*(["'])\/dsh-(?:vibeboard|dashboard|datascreen)\/echarts\.min\.js\1[^>]*>\s*<\/script>/gi

/**
 * 把页面里的 ECharts 外链换成内联脚本。
 * 沙箱 iframe 是不透明源，带 cookie 的静态资源请求不一定能通过宿主鉴权；内联后面板与离线环境都能出图。
 */
async function inlineEcharts(srcdoc) {
  if (!srcdoc.includes(ECHARTS_ROUTE) && !LEGACY_ECHARTS_ROUTES.some((route) => srcdoc.includes(route))) return srcdoc
  let source
  try {
    source = (await loadEcharts()).toString('utf8')
  } catch {
    return srcdoc
  }
  return srcdoc.replace(ECHARTS_TAG, () => `<script data-dsh-vibeboard="echarts">${source}</script>`)
}

// ── 内部步骤 ──────────────────────────────────────────────────────────────

/** 新增或更新取数脚本：校验连接、规范化查询，返回保存后的记录与连接。 */
async function saveDataset(service, store, input, session, options = {}) {
  const existing = typeof input.id === 'string' && input.id !== '' ? store.getDataset(input.id) : null
  if (input.id && !existing) throw new Error('取数脚本不存在 / dataset not found')
  const requested = input.connectionId !== undefined ? input.connectionId : existing?.connectionId
  const connection = await service.resolveConnection(requested, session, { enforceSelection: options.agent === true })
  const dataset = await store.saveDataset({
    id: existing?.id,
    name: input.name !== undefined ? input.name : existing?.name,
    connectionId: connection.id,
    queries: input.queries !== undefined ? input.queries : existing?.queries,
    maxRows: input.maxRows !== undefined ? input.maxRows : existing?.maxRows,
    // 参数声明同理：没传就沿用旧脚本里的声明（发布时只换 SQL 不会把面板里配好的参数冲掉）。
    params: input.params,
    publishedFrom: provenance(session),
  })
  return { dataset, connection }
}

/** 发布前检查页面文件：必须存在、是页面、大小合规。返回页面的基本信息。 */
async function verifyPage(path) {
  return inspectHtml(await readHtmlFile(path))
}

async function pageInfo(path) {
  try {
    return await verifyPage(path)
  } catch {
    return null
  }
}

/** 给示例看板配一个取数脚本：优先示例库，自动挑第一张业务表；任何一步失败都退回静态页面。 */
async function createDemoDataset(service) {
  const ds = await service.requireDatasource()
  const connections = await service.listConnections()
  // 只用「数据源」插件自带的示例库：示例看板不该在用户没点头的情况下绑到真实（可能是生产）连接上。
  const connection = connections.find((item) => item.demo)
  if (!connection) return null
  const kind = connection.kind === 'postgres' || connection.kind === 'postgresql' ? 'postgres' : connection.kind
  const listTables = {
    sqlite:
      "SELECT name AS table_name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name LIMIT 1",
    postgres:
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name LIMIT 1",
    mysql: 'SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name LIMIT 1',
  }[kind]
  if (!listTables) return null
  const found = await ds.query(connection.id, listTables, { limit: 1, source: 'vibeboard' })
  const tableName = found?.rows?.[0]?.table_name
  if (typeof tableName !== 'string' || tableName === '') return null
  const quoted = kind === 'mysql' ? `\`${tableName.replace(/`/g, '``')}\`` : `"${tableName.replace(/"/g, '""')}"`
  const store = await service.ready()
  return store.saveDataset({
    name: DEMO_DATASET_NAME,
    connectionId: connection.id,
    queries: normalizeQueries([{ key: tableName, sql: `SELECT * FROM ${quoted}` }]),
    maxRows: DEFAULT_DATASET_ROWS,
  })
}

// ── 操作词汇表 ────────────────────────────────────────────────────────────

/** 导出文件名：去掉各平台都不允许的字符、空白归一、限长；没有可用字符时给个兜底名。 */
export function exportFileName(name) {
  const base = Array.from(String(name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim())
    .slice(0, 80)
    .join('')
  return (base || '数据看板') + '.html'
}

/**
 * 在文末放一行导出说明。不能放开头：注释里有中文，排在 <meta charset> 之前会让浏览器认错编码。
 * 注释文本里不能出现 `--`。
 */
export function appendExportNote(html, note) {
  const comment = `<!-- ${String(note).replace(/--/g, '－－')} -->`
  const out = String(html)
  // 只认文档真正的结尾：内联进来的脚本（比如 ECharts）里也会出现 </body> 字样，不能插到它们前面。
  const tail = out.match(/<\/body[^>]*>\s*<\/html[^>]*>\s*$/i)
  if (tail) {
    const at = out.length - tail[0].length
    return out.slice(0, at) + comment + '\n' + out.slice(at)
  }
  return out + '\n' + comment + '\n'
}

/** 本地时间 + 时区，给人看的；快照说明里用。 */
function localStamp(date) {
  const pad = (value) => String(value).padStart(2, '0')
  const offset = -date.getTimezoneOffset()
  const zone = `UTC${offset >= 0 ? '+' : '-'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} (${zone})`
}

// ── 公网分享 ──────────────────────────────────────────────────────────────

/**
 * 公网分享的打开（lib/share.js 路由的回调）：只回公网视图要用的字段——
 * 不带看板记录、取数脚本、连接与页面路径；查询失败的原始报错换成固定文案。
 * - 'shell'：只算默认参数，不查库（外壳页用）。
 * - 'data'：跑取数脚本（经限频），回数据。
 * - 'doc'：跑取数脚本并产出 iframe 用的 srcdoc（页面按默认参数渲染）。
 */
async function openShare(service, share, { mode = 'shell', params } = {}) {
  const store = await service.ready()
  const vibeboard = store.getVibeboard(share.vibeboardId)
  if (!vibeboard) throw Object.assign(new Error('看板不存在 / vibeboard not found'), { status: 404 })
  const dataset = vibeboard.datasetId ? store.getDataset(vibeboard.datasetId) : null
  // 参数先于一切校验：未知参数、类型不对直接抛（路由回 400），还没碰数据库。
  let values = {}
  if (dataset) {
    try {
      values = resolveParamValues(dataset.params, params)
    } catch (error) {
      throw Object.assign(new Error(messageOf(error)), { status: 400 })
    }
  }
  const view = {
    vibeboardId: vibeboard.id,
    name: vibeboard.name,
    refreshSeconds: vibeboard.refreshSeconds,
    theme: share.theme,
    themeMode: share.themeMode,
    queries: dataset ? dataset.queries.map((item) => item.key) : null,
    params: values,
  }
  if (mode === 'shell') return view

  const ds = dataset ? await service.datasource() : null
  const outcome = await service.shareLimiter.run(
    share.id,
    datasetCacheKey(dataset, values) || `share:${share.id}`,
    async () => {
      if (!dataset) return { data: {}, errors: [], elapsedMs: 0, ranAt: null, params: values }
      const failed = (error) => ({ data: {}, errors: [{ key: null, error: messageOf(error) }], elapsedMs: 0, ranAt: new Date().toISOString(), params: values })
      if (!ds) return failed(new Error(DEPENDENCY_HINT))
      try {
        return await runDataset(ds, dataset, { params: values })
      } catch (error) {
        return failed(error)
      }
    },
  )
  const result = { ...view, data: outcome.data, errors: publicErrors(outcome.errors), ranAt: outcome.ranAt, elapsedMs: outcome.elapsedMs }
  if (mode !== 'doc') return result
  const prepared = await prepareVibeboard({
    vibeboard,
    dataset,
    ds,
    theme: share.theme,
    themeMode: share.themeMode,
    run: false,
    cached: outcome,
    params: values,
    publicView: true,
  })
  return { ...result, doc: await inlineEcharts(prepared.srcdoc) }
}

/** 分享的属主视图：先补挂到公网（幂等），再给出公网地址与本机地址。 */
async function shareView(service, share, { settle = false } = {}) {
  const gateway = service.gateway()
  const mounted = await ensureShareMount(share, gateway)
  const mount = settle ? await settleShareMount(share, gateway, mounted) : mounted
  const path = sharePathOf(share)
  const origin = service.origin()
  return {
    id: share.id,
    vibeboardId: share.vibeboardId,
    token: share.token,
    name: share.name,
    path,
    url: mount.url,
    slug: mount.slug,
    urlBase: shareUrlBase(mount.url, mount.slug),
    localUrl: mount.localUrl || (origin ? origin + path : path),
    state: mount.state,
    reason: mount.reason,
    hasTheme: Object.keys(share.theme).length > 0,
    createdAt: share.createdAt,
    lastAccessAt: share.lastAccessAt,
    hits: share.hits,
  }
}

/** 公网地址里链接名称之前的部分（`https://host/<远程码>/`）：编辑链接名称时显示在输入框前面。 */
function shareUrlBase(url, slug) {
  if (!url || !slug) return ''
  for (const suffix of [`/${slug}/`, `/${encodeURIComponent(slug)}/`]) {
    if (url.endsWith(suffix)) return url.slice(0, url.length - suffix.length + 1)
  }
  return ''
}

async function shareViews(service) {
  const store = await service.ready()
  const shares = await service.shares()
  const list = []
  for (const share of shares.snapshot().shares) {
    // 看板已经不在的分享顺手清掉（正常路径由 vibeboard-remove 连带撤销，这里兜底）。
    if (!store.getVibeboard(share.vibeboardId)) {
      await releaseShareMount(share, service.gateway())
      await shares.remove(share.id)
      continue
    }
    list.push(await shareView(service, share))
  }
  return list
}

/** 撤销一张看板的全部分享（看板被移除时调用）。 */
async function revokeSharesOf(service, vibeboardId) {
  const shares = await service.shares()
  for (const share of shares.listByVibeboard(vibeboardId)) {
    await releaseShareMount(share, service.gateway())
    await shares.remove(share.id)
  }
}

const ACTIONS = {
  async ping() {
    return { service: 'dsh-vibeboard', version: packageVersion, time: new Date().toISOString() }
  },

  async overview(service) {
    const store = await service.ready()
    const [snapshot, connections, ds] = await Promise.all([
      store.snapshot(),
      service.listConnections(),
      service.datasource(),
    ])
    await store.previewsReady()
    return {
      // preview：各主题有没有缩略图（只有元信息，图片另走 vibeboard-preview-get，总览每 20 秒轮询一次不能带图）
      vibeboards: snapshot.vibeboards.map((vibeboard) => ({ ...vibeboard, preview: store.previewMeta(vibeboard.id) })),
      datasets: snapshot.datasets,
      connections,
      intervals: [...REFRESH_INTERVALS],
      // 公网链接：每次总览都顺手补挂（幂等），网关重启后链接不用等属主点一下才恢复。
      shares: await shareViews(service),
      dependency: {
        datasource: ds !== null,
        echarts: await loadEcharts().then(
          () => true,
          () => false,
        ),
        // 「AI 解读」能不能用：有模型服务、且选得出一个模型。原因一并给出，按钮的悬停提示照它说。
        llm: service.insight.available(),
      },
      // 助手工具的注册状态：pending（还没注册完）| registered | partial（部分工具被宿主拒了）| failed | unavailable
      tools: { state: service.tools.state, names: [...service.tools.names], errors: service.tools.errors.map((item) => ({ ...item })), reason: service.tools.reason },
      limits: { maxHtmlBytes: MAX_HTML_BYTES, maxDatasetQueries: MAX_DATASET_QUERIES, maxDatasetRows: MAX_DATASET_ROWS },
    }
  },

  /** 发布前检查：文件在不在、是不是页面、有没有用到运行时、是否已发布。 */
  async 'vibeboard-check'(service, body, options) {
    const store = await service.ready()
    const path = service.resolvePath(body.path, sessionOf(body, options))
    let html
    try {
      html = await readHtmlFile(path)
    } catch (error) {
      return { path, exists: false, code: error.code ?? 'READ_FAILED', reason: messageOf(error) }
    }
    const info = inspectHtml(html)
    const vibeboards = store.findVibeboardsByPath(path)
    return {
      path,
      exists: true,
      size: Buffer.byteLength(html),
      title: info.title,
      usesRuntime: info.usesRuntime,
      queryParams: info.queryParams,
      charset: info.charset,
      published: vibeboards.length > 0,
      vibeboards,
    }
  },

  /**
   * 打开（或刷新）一个看板：读页面 → 内联资源 → 跑取数脚本 → 注入运行时，产出可直接给 iframe 的 `srcdoc`。
   * 调用方带上当前已加载页面的 `knownHash`；页面文件没变时不重复下发 `srcdoc`，只返回新数据。
   */
  async 'vibeboard-open'(service, body) {
    const store = await service.ready()
    const vibeboard = store.getVibeboard(typeof body.id === 'string' ? body.id : '')
    if (!vibeboard) throw new Error('看板不存在 / vibeboard not found')
    const dataset = vibeboard.datasetId ? store.getDataset(vibeboard.datasetId) : null
    // 绑定了取数脚本但「数据源」插件不在：页面照常打开，把依赖提示放进 errors，不让整个面板报错。
    const ds = dataset ? await service.datasource() : null
    const missing = dataset !== null && ds === null
    // 打开默认不查库：这个脚本这次进程里跑过，就用那次的结果；点「刷新」（force）或没有缓存时才重新取数。
    // 参数取值由调用方带来（面板记住的上次取值，或页面刚提交的），缓存按「脚本 + 取值」分开记。
    const cache = service.datasetCache
    const values = dataset ? resolveParamValues(dataset.params, body.params) : {}
    const cacheKey = datasetCacheKey(dataset, values)
    const cached = cacheKey ? (cache.get(cacheKey) ?? null) : null
    const run = body.force === true || cached === null
    const prepared = await prepareVibeboard({
      vibeboard,
      dataset,
      ds,
      theme: body.theme,
      themeMode: body.themeMode,
      run: run && !missing,
      cached,
      params: values,
    })
    if (run && !missing && cacheKey) {
      // 有查询出错就不缓存：下次打开再试。
      cache.delete(cacheKey)
      if (prepared.errors.length === 0) rememberDatasetResult(cache, cacheKey, prepared)
    }
    const unchanged = typeof body.knownHash === 'string' && body.knownHash !== '' && body.knownHash === prepared.html.hash
    const finalSrcdoc = unchanged ? null : await inlineEcharts(prepared.srcdoc)
    return {
      vibeboard,
      dataset,
      html: prepared.html,
      data: prepared.data,
      errors: missing ? [{ key: null, error: DEPENDENCY_HINT }] : prepared.errors,
      elapsedMs: prepared.elapsedMs,
      ranAt: prepared.ranAt,
      // 本次取数用的参数取值（规范化后）：面板记下来，下次打开还是这一份。
      params: values,
      srcdoc: finalSrcdoc,
      // 注入段位置表：页面脚本报错时用它把 iframe 文档行号换算回页面文件行号。
      lineOffsets: finalSrcdoc ? lineOffsetsOf(finalSrcdoc) : null,
      assets: ASSETS,
    }
  },

  /**
   * 「AI 解读」：把这张看板当前的数据交给模型，换回一份解读。
   * 数据来源与面板一致——面板刚查过的那一分（datasetCache，按参数取值分开记）直接复用，不额外查库；
   * 这个脚本这轮进程里还没查过才跑一次。这样解读的正好是用户正在看的那一份数字。
   * 页面上的指标（`kpis`）同理：面板点按钮时现向页面要的读数随请求带来（`body.kpis`）。
   * 不拿缩略图记录里的——那是上一次拍照时的读数，时刻和参数取值都可能与这次的数据对不上，
   * 模型会把这份「对不上」当成数据的异常报出来。
   */
  async 'vibeboard-insight'(service, body, options = {}) {
    const store = await service.ready()
    const vibeboard = store.getVibeboard(typeof body.id === 'string' ? body.id : '')
    if (!vibeboard) throw new Error('看板不存在 / vibeboard not found')
    const dataset = vibeboard.datasetId ? store.getDataset(vibeboard.datasetId) : null
    // 模型要先确认可用：数据取回来再发现「没有模型」会白白查一次库。
    const availability = service.insight.available(typeof body.sessionId === 'string' ? body.sessionId : undefined)
    if (!availability.available) throw new Error(availability.reason)
    const values = dataset ? resolveParamValues(dataset.params, body.params) : {}
    const cacheKey = datasetCacheKey(dataset, values)
    const cached = cacheKey ? (service.datasetCache.get(cacheKey) ?? null) : null
    let outcome
    if (cached) {
      outcome = cached
    } else if (dataset) {
      // 还没查过：补跑一次，结果同样进缓存（面板随后打开 / 刷新可以直接用）。
      const ds = await service.datasource()
      if (!ds) throw new Error(DEPENDENCY_HINT)
      outcome = await runDataset(ds, dataset, { params: values })
      if (outcome.errors.length === 0) rememberDatasetResult(service.datasetCache, cacheKey, outcome)
    } else {
      outcome = { data: {}, errors: [], elapsedMs: 0, ranAt: null, params: values }
    }
    const html = await readHtmlFile(vibeboard.htmlPath)
    const info = inspectHtml(html)
    const result = await service.insight.interpret(
      {
        name: vibeboard.name,
        title: info.title,
        datasetName: dataset?.name ?? '',
        queries: dataset?.queries ?? [],
        data: outcome.data,
        errors: outcome.errors ?? [],
        params: values,
        kpis: normalizeKpis(body.kpis),
        ranAt: outcome.ranAt,
        htmlExcerpt: htmlExcerpt(html),
      },
      // 解读跟随会话里选中的模型（读不到就退回默认模型），和用户正在聊天的那个保持一致。
      { sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined, signal: options.signal }
    )
    return { id: vibeboard.id, text: result.text, model: result.model, ranAt: outcome.ranAt, params: values }
  },

  /**
   * 离线快照：和 vibeboard-open 走同一条管线（内联资源、图表库、运行时、当前数据与主题），
   * 存成一个脱离 DSH 也能直接双击打开的 HTML。数据停在导出那一刻，不会自动刷新。
   */
  async 'vibeboard-export'(service, body) {
    const store = await service.ready()
    const vibeboard = store.getVibeboard(typeof body.id === 'string' ? body.id : '')
    if (!vibeboard) throw new Error('看板不存在 / vibeboard not found')
    const dataset = vibeboard.datasetId ? store.getDataset(vibeboard.datasetId) : null
    const ds = dataset ? await service.datasource() : null
    const missing = dataset !== null && ds === null
    // 导出始终重新取数（用面板此刻的参数取值），数据停在导出那一刻。
    const prepared = await prepareVibeboard({
      vibeboard,
      dataset,
      ds,
      theme: body.theme,
      themeMode: body.themeMode,
      run: !missing,
      params: body.params,
    })
    const srcdoc = await inlineEcharts(prepared.srcdoc)
    const note = `数据看板离线快照：${vibeboard.name}。由 DeepSeek Harness 的「数据看板」面板导出于 ${localStamp(new Date())}；数据与主题停在导出那一刻，不会自动刷新。`
    return {
      name: exportFileName(vibeboard.name),
      errors: missing ? [{ key: null, error: DEPENDENCY_HINT }] : prepared.errors,
      ranAt: prepared.ranAt,
      html: appendExportNote(srcdoc, note),
    }
  },

  /**
   * 缩略图：页面里的运行时「拍」好回传给面板，面板转交到这里；按主题各存一份，列表卡片用它代替写死的占位图。
   * 载荷来自页面，属于不可信输入，normalizePreview 负责裁剪。
   */
  async 'vibeboard-preview'(service, body) {
    const store = await service.ready()
    const id = typeof body.id === 'string' ? body.id : ''
    if (!store.getVibeboard(id)) throw new Error('看板不存在 / vibeboard not found')
    const { action, ...payload } = body
    void action
    await store.savePreview(id, payload)
    return { preview: store.previewMeta(id) }
  },

  async 'vibeboard-preview-get'(service, body) {
    const store = await service.ready()
    await store.previewsReady()
    const themeMode = body.themeMode === 'dark' ? 'dark' : 'light'
    return { preview: store.getPreview(typeof body.id === 'string' ? body.id : '', themeMode) }
  },

  /**
   * 发布 / 更新一个看板。看板的身份是页面路径：同一路径重复发布即更新。
   * 未传的字段沿用旧值；新发布或更换页面文件时，文件必须已经存在。
   */
  async 'vibeboard-save'(service, body, options) {
    const session = sessionOf(body, options)
    const store = await service.ready()
    const byId = typeof body.id === 'string' && body.id !== '' ? store.getVibeboard(body.id) : null
    if (body.id && !byId) throw new Error('看板不存在 / vibeboard not found')
    const keepPath = byId !== null && (body.path === undefined || body.path === null || body.path === '')
    const htmlPath = keepPath ? byId.htmlPath : service.resolvePath(body.path, session)
    // 没有 id 时按路径找旧记录：重复发布同一个页面文件不能把名称、取数脚本、间隔冲掉。
    const previous = byId ?? store.findVibeboardsByPath(htmlPath)[0] ?? null
    const info = keepPath ? await pageInfo(htmlPath) : await verifyPage(htmlPath)

    let datasetId = previous?.datasetId ?? null
    if (body.dataset && typeof body.dataset === 'object') {
      // 重复发布时直接更新原来绑定的取数脚本，避免每发布一次就多出一份孤儿脚本。
      const inline = { ...body.dataset }
      if (inline.id === undefined && previous?.datasetId && store.getDataset(previous.datasetId)) {
        inline.id = previous.datasetId
      }
      datasetId = (await saveDataset(service, store, inline, session, options)).dataset.id
    } else if (body.datasetId !== undefined) {
      datasetId = typeof body.datasetId === 'string' && body.datasetId !== '' ? body.datasetId : null
    }
    if (datasetId && !store.getDataset(datasetId)) throw new Error('取数脚本不存在 / dataset not found')

    // 没指定间隔时的自动配置：绑定了取数脚本就 5 分钟刷一次，纯静态页面手动刷新。
    const refreshSeconds = body.refreshSeconds ?? previous?.refreshSeconds ?? (datasetId ? 300 : 0)
    if (!REFRESH_INTERVALS.includes(Number(refreshSeconds))) {
      throw new Error(
        `刷新间隔只支持 ${REFRESH_INTERVALS.join(' / ')} 秒（0 表示手动刷新）/ unsupported refresh interval: ${refreshSeconds}`,
      )
    }
    const vibeboard = await store.saveVibeboard({
      id: previous?.id,
      htmlPath,
      name: body.name !== undefined ? body.name : (previous?.name ?? info?.title),
      datasetId,
      refreshSeconds,
      publishedFrom: provenance(session),
    })
    return {
      vibeboard,
      dataset: vibeboard.datasetId ? store.getDataset(vibeboard.datasetId) : null,
      html: info,
      created: previous === null,
    }
  },

  async 'vibeboard-remove'(service, body) {
    const store = await service.ready()
    const id = typeof body.id === 'string' ? body.id : ''
    // 看板没了，公网链接一起撤掉，不给已经不存在的看板留一条对外可达的入口。
    await revokeSharesOf(service, id)
    return { vibeboard: await store.removeVibeboard(id) }
  },

  /**
   * 给看板开一条公网分享。幂等：已有分享只更新名称与主题。
   * 主题取面板当下的 token——公网访客没有宿主 GUI，读不到这些变量，只能建分享时带走一份。
   */
  async 'share-create'(service, body) {
    const store = await service.ready()
    const vibeboard = store.getVibeboard(typeof body.id === 'string' ? body.id : '')
    if (!vibeboard) throw new Error('看板不存在 / vibeboard not found')
    const shares = await service.shares()
    const existing = shares.listByVibeboard(vibeboard.id)[0] ?? null
    const previousMode = existing ? existing.themeMode : 'light'
    const themeMode = body.themeMode === 'dark' || body.themeMode === 'light' ? body.themeMode : previousMode
    // 主题与明暗模式成对：换了模式却不带新主题时丢掉旧主题（改用内置回退色），不让浅色 token 配深色模式。
    const hasTheme = Boolean(body.theme) && typeof body.theme === 'object'
    const theme = hasTheme ? body.theme : existing && themeMode !== previousMode ? {} : undefined
    const share = existing
      ? await shares.update(existing.id, { name: vibeboard.name, theme, themeMode })
      : await shares.create({ vibeboardId: vibeboard.id, name: vibeboard.name, theme, themeMode })
    return { share: await shareView(service, share, { settle: true }) }
  },

  async 'share-list'(service) {
    return { shares: await shareViews(service) }
  },

  /**
   * 改公网链接的最后一段名称（`/<远程码>/<链接名称>/`）：重名、保留名、空名都拒绝；
   * 改完由公网网关固定住，看板改名不再影响它。
   */
  async 'share-rename'(service, body) {
    const shares = await service.shares()
    const share = shares.get(typeof body.id === 'string' ? body.id : '')
    if (!share) throw new Error('分享不存在 / share not found')
    await renameShareMount(share, service.gateway(), body.slug)
    return { share: await shareView(service, share, { settle: true }) }
  },

  async 'share-revoke'(service, body) {
    const shares = await service.shares()
    const share = shares.get(typeof body.id === 'string' ? body.id : '')
    if (!share) throw new Error('分享不存在 / share not found')
    await releaseShareMount(share, service.gateway())
    await shares.remove(share.id)
    return { id: share.id }
  },
  /** 新增或更新取数脚本。 */
  async 'dataset-save'(service, body, options) {
    const store = await service.ready()
    const { dataset, connection } = await saveDataset(service, store, body, sessionOf(body, options), options)
    return { dataset, connection }
  },

  /** 运行取数脚本。`id` 运行已保存的脚本；`dataset` 运行一份临时脚本（编辑器里的「测试」、助手的试跑）。 */
  async 'dataset-run'(service, body, options) {
    const session = sessionOf(body, options)
    const store = await service.ready()
    let dataset
    if (body.dataset && typeof body.dataset === 'object') {
      const connection = await service.resolveConnection(body.dataset.connectionId, session, {
        enforceSelection: options.agent === true,
      })
      const queries = normalizeQueries(body.dataset.queries)
      const params = normalizeParams(body.dataset.params)
      assertPlaceholdersDeclared(queries, params)
      dataset = {
        id: null,
        name: normalizeName(body.dataset.name, '未保存的取数脚本'),
        connectionId: connection.id,
        queries,
        params,
        maxRows: clampInt(body.dataset.maxRows, DEFAULT_DATASET_ROWS, MIN_DATASET_ROWS, MAX_DATASET_ROWS),
      }
    } else {
      dataset = store.getDataset(typeof body.id === 'string' ? body.id : '')
      if (!dataset) throw new Error('取数脚本不存在 / dataset not found')
    }
    // `params` 是这次的参数取值（不传就用脚本里声明的默认值）。
    const result = await runDataset(await service.requireDatasource(), dataset, {
      maxRows: body.limit !== undefined ? body.limit : dataset.maxRows,
      params: body.params,
    })
    return { dataset, ...result }
  },

  async 'dataset-remove'(service, body) {
    const store = await service.ready()
    const dataset = await store.removeDataset(typeof body.id === 'string' ? body.id : '')
    forgetDatasetResults(service.datasetCache, dataset.id)
    return { dataset }
  },

  /** 创建示例看板：用内置模板生成一张页面并发布；有内置示例库时顺带绑定一个取数脚本，否则是带示例数据的静态页。 */
  async 'demo-create'(service, body, options) {
    const store = await service.ready()
    const dir = join(store.dir, 'examples')
    await mkdir(dir, { recursive: true, mode: 0o700 })
    const file = join(dir, 'vibeboard-demo.html')
    await writeFile(file, buildTemplateHtml({ title: DEMO_VIBEBOARD_NAME }), 'utf8')
    let dataset = null
    // 重复创建：沿用上一次绑定的示例取数脚本，不多出孤儿记录。
    const previous = store.findVibeboardsByPath(file)[0]
    dataset = previous?.datasetId ? store.getDataset(previous.datasetId) : null
    if (!dataset) {
      try {
        dataset = await createDemoDataset(service)
      } catch {
        dataset = null
      }
    }
    const vibeboard = await store.saveVibeboard({
      htmlPath: file,
      // 只在第一次创建时起名：重复创建不能把用户改过的名字冲掉。
      ...(previous ? {} : { name: DEMO_VIBEBOARD_NAME }),
      datasetId: dataset?.id ?? null,
      publishedFrom: provenance(sessionOf(body, options)),
    })
    return { vibeboard, dataset }
  },
}

/**
 * 分发一个操作。成功返回 `{ ok: true, ...结果 }`；业务错误抛出，由 HTTP / 工具边界转成提示。
 */
export async function dispatch(service, body, options = {}) {
  const action = typeof body?.action === 'string' ? body.action : ''
  const handler = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null
  if (!handler) throw new Error(`未知操作 / unknown action: ${action}`)
  const result = await handler(service, body ?? {}, options)
  return { ok: true, ...result }
}

// ── 助手工具 ──────────────────────────────────────────────────────────────

function toolOutput(properties) {
  return {
    schema: { type: 'object', properties: { summary: { type: 'string' }, ...properties }, additionalProperties: true },
    render: (_args, value) => [{ type: 'text', text: typeof value?.summary === 'string' ? value.summary : '' }],
  }
}

const ANY_OBJECT = { type: 'object', additionalProperties: true }
const ID_PROPERTY = { type: 'string', description: '取数脚本 id（vibeboard_dataset_save 返回的 dataset.id）' }
const QUERIES_PROPERTY = {
  type: 'array',
  required: true,
  description: '只读查询列表；每条的结果出现在页面的 DSH_VIBEBOARD.data[key]',
  items: {
    type: 'object',
    additionalProperties: false,
    properties: {
      key: { type: 'string', required: true, description: '数据键名，如 sales_by_region' },
      sql: { type: 'string', required: true, description: '单条只读 SQL（SELECT / WITH / SHOW / DESCRIBE / EXPLAIN）' },
    },
  },
}
const PARAMS_PROPERTY = {
  type: 'array',
  description:
    '参数声明（可选）：SQL 里用 {{参数名}} 占位，页面或面板传值后由宿主渲染成字面量；SQL 里出现的每个占位符都必须在这里声明',
  items: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name: { type: 'string', required: true, description: '参数名（字母、数字、下划线，不以数字开头），与 SQL 里的 {{参数名}} 对应' },
      type: { type: 'string', enum: [...PARAM_TYPES], description: 'list（一组值，用于 IN ({{x}})）/ text / number / date（YYYY-MM-DD）；默认 text' },
      label: { type: 'string', description: '显示名，页面照它渲染输入控件的标签' },
      // 每个节点都必须声明 type：宿主的工具校验遇到没有 type 的节点直接报 unsupported JSON schema，
      // 而且 defineTool 是逐个工具抛错——这里写错会让整组工具注册不上。
      default: {
        type: 'string',
        description: `默认值，一律写成字符串（list 用逗号 / 空格分隔；number / date 按各自格式）。不传时为空（渲染成 NULL）`,
      },
    },
    description: `最多 ${MAX_DATASET_PARAMS} 个参数；list 一次最多 ${MAX_PARAM_ITEMS} 项、每项 ${MAX_PARAM_ITEM_LENGTH} 个字符，text 最长 ${MAX_PARAM_TEXT_LENGTH} 个字符`,
  },
}
const PARAM_VALUES_PROPERTY = {
  type: 'object',
  additionalProperties: true,
  description: '参数取值（可选）：键是参数名；没给的参数用脚本里的默认值',
}
const DATASET_PROPERTY = {
  type: 'object',
  additionalProperties: false,
  description: '内联的取数脚本：保存后自动绑定到这个看板（与 datasetId 二选一）',
  properties: {
    name: { type: 'string', description: '取数脚本名称' },
    connectionId: { type: 'string', description: '数据源连接 id；不填时用会话已选中的数据源' },
    queries: QUERIES_PROPERTY,
    params: PARAMS_PROPERTY,
    maxRows: { type: 'integer', description: '每条查询最多取多少行，默认 1000' },
  },
}

/**
 * 面向助手的工具定义。`cwdOf` 把会话 id 解析成工作目录，用于相对路径与连接选择规则。
 */
export function buildToolDefinitions(service, { cwdOf } = {}) {
  const call = (action, body, exec) =>
    dispatch(service, { action, ...body }, { agent: true, cwdOf, session: sessionOfExec(exec) })
  const withActivity = async (fn) => {
    let ds = null
    try {
      ds = await service.datasource()
    } catch {
      ds = null
    }
    try {
      ds?.markActivity?.(1)
      return await fn()
    } finally {
      ds?.markActivity?.(-1)
    }
  }
  const failed = (label, error) => ({ summary: `${label}失败：${messageOf(error)}`, error: messageOf(error) })

  return [
    {
      name: 'vibeboard_publish',
      description:
        '把一张 HTML 页面发布到「数据看板」（DSH 左侧栏入口），用户在左侧栏打开查看。同一个页面路径重复发布就是更新。可以同时内联取数脚本并设置定时刷新。做完看板页面就直接发布，不用先问用户；取数脚本不写 connectionId 就用会话里选中的数据源。',
      parameters: {
        path: { type: 'string', required: true, description: 'HTML 页面路径，相对会话工作目录或绝对路径' },
        name: { type: 'string', description: '看板名称；不填时用页面的 <title>' },
        datasetId: { ...ID_PROPERTY, description: '要绑定的取数脚本 id；传入空字符串 "" 表示解绑' },
        dataset: DATASET_PROPERTY,
        refreshSeconds: {
          type: 'integer',
          description: '自动刷新间隔（秒）：30 / 60 / 300 / 900 / 1800 / 3600；0 表示手动刷新。不填时自动配置：绑定了取数脚本用 300，纯静态页面手动刷新',
        },
      },
      output: toolOutput({
        vibeboard: ANY_OBJECT,
        dataset: ANY_OBJECT,
        html: ANY_OBJECT,
        warnings: { type: 'array', items: { type: 'string' } },
        error: { type: 'string' },
      }),
      async execute(args, exec) {
        try {
          const result = await call(
            'vibeboard-save',
            {
              path: args.path,
              name: args.name,
              datasetId: args.datasetId,
              dataset: args.dataset,
              refreshSeconds: args.refreshSeconds,
            },
            exec,
          )
          const { vibeboard, dataset, html } = result
          const warnings = []
          if (dataset && html && !html.usesRuntime) {
            warnings.push(
              '页面没有使用 window.DSH_VIBEBOARD：它读不到取数脚本的任何数据。请按 vibeboard 技能里的契约改写页面（用 DSH_VIBEBOARD.onData / DSH_VIBEBOARD.data 渲染）后重新发布。',
            )
          }
          if (!dataset && html?.usesRuntime) {
            warnings.push('页面使用了 DSH_VIBEBOARD，但这个看板没有绑定取数脚本，DSH_VIBEBOARD.data 会是空对象。可用 datasetId 或 dataset 绑定一个。')
          }
          // 页面发起了查询、脚本却没声明同名参数：发布不拦，但要让助手知道页面上点「查询」会失败
          if (dataset && html?.usesRuntime && html.queryParams?.length) {
            const declared = new Set((dataset.params || []).map((spec) => spec.name))
            const missing = html.queryParams.filter((name) => !declared.has(name))
            if (missing.length > 0) {
              warnings.push(
                `页面用 DSH_VIBEBOARD.query 发起查询时传了参数 ${missing.join('、')}，但取数脚本「${dataset.name}」没有声明这些参数：页面上点「查询」会报「未知参数」。请用 vibeboard_dataset_save 给脚本补上同名参数（params），或改绑声明了这些参数的脚本后重新发布。`,
              )
            }
          }
          const parts = [
            `${result.created ? '已发布' : '已更新'}看板「${vibeboard.name}」`,
            dataset ? `绑定取数脚本「${dataset.name}」` : '静态页面（未绑定取数脚本）',
            vibeboard.refreshSeconds > 0 ? `每 ${vibeboard.refreshSeconds} 秒自动刷新` : '手动刷新',
          ]
          const output = { summary: `${parts.join('，')}。用户可在左侧栏「数据看板」里打开。`, vibeboard: publicVibeboard(vibeboard), warnings }
          if (dataset) output.dataset = publicDataset(dataset)
          if (html) output.html = { title: html.title, usesRuntime: html.usesRuntime, queryParams: html.queryParams ?? [] }
          return output
        } catch (error) {
          return failed('发布', error)
        }
      },
    },
    {
      name: 'vibeboard_dataset_save',
      description:
        '保存「数据看板」的取数脚本（一个数据源连接 + 若干条只读 SQL）。保存后用 vibeboard_dataset_run 核对结果，再用 vibeboard_publish 的 datasetId 绑定到页面。',
      parameters: {
        id: { type: 'string', description: '更新已有取数脚本时传它的 id' },
        name: { type: 'string', description: '取数脚本名称' },
        connectionId: { type: 'string', description: '数据源连接 id；不填时用会话已选中的数据源' },
        queries: QUERIES_PROPERTY,
        params: PARAMS_PROPERTY,
        maxRows: { type: 'integer', description: '每条查询最多取多少行，默认 1000' },
      },
      output: toolOutput({ dataset: ANY_OBJECT, connection: ANY_OBJECT, error: { type: 'string' } }),
      async execute(args, exec) {
        try {
          const { dataset, connection } = await call('dataset-save', args, exec)
          const keys = dataset.queries.map((item) => item.key)
          const params = dataset.params.map((item) => item.name)
          return {
            summary: `已保存取数脚本「${dataset.name}」(${dataset.id})，数据源「${connection.name}」，${keys.length} 条查询：${keys.join('、')}${params.length ? `；参数：${params.join('、')}（SQL 里的 {{名}} 占位符，页面用 DSH_VIBEBOARD.query 传值）` : ''}。`,
            dataset: publicDataset(dataset),
            connection: publicConnection(connection),
          }
        } catch (error) {
          return failed('保存取数脚本', error)
        }
      },
    },
    {
      name: 'vibeboard_dataset_run',
      description:
        '运行一个取数脚本并返回每条查询的列名与样例行，用来在写页面前核对数据。传 id 运行已保存的脚本；传 dataset 试跑一份尚未保存的脚本。脚本声明了参数时用 params 传这次的取值。',
      parameters: {
        id: ID_PROPERTY,
        dataset: { ...DATASET_PROPERTY, description: '临时取数脚本，不会保存' },
        params: PARAM_VALUES_PROPERTY,
        limit: { type: 'integer', description: '每条查询这次最多取多少行（1～50）' },
      },
      output: toolOutput({
        data: ANY_OBJECT,
        errors: { type: 'array', items: ANY_OBJECT },
        params: ANY_OBJECT,
        elapsedMs: { type: 'number' },
        error: { type: 'string' },
      }),
      async execute(args, exec) {
        try {
          const result = await withActivity(() => call('dataset-run', args, exec))
          const data = {}
          const parts = []
          for (const [key, table] of Object.entries(result.data)) {
            data[key] = sampleTable(table)
            parts.push(`${key} ${data[key].rowCount} 行${data[key].truncated ? '（已截断）' : ''}`)
          }
          const output = { data, errors: result.errors, params: result.params, elapsedMs: result.elapsedMs }
          const paramNote = result.params && Object.keys(result.params).length ? `参数取值：${JSON.stringify(result.params)}。` : ''
          let summary
          if (result.errors.length > 0) {
            summary = `取数完成，${parts.length} 条成功、${result.errors.length} 条失败（耗时 ${result.elapsedMs} ms）。成功：${parts.join('、') || '无'}。失败：${result.errors
              .map((item) => `${item.key ?? '脚本'}：${item.error}`)
              .join('；')}${paramNote}`
          } else {
            summary = `取数完成（耗时 ${result.elapsedMs} ms）：${parts.join('、')}。${paramNote}`
          }
          return { summary, ...output }
        } catch (error) {
          return failed('取数', error)
        }
      },
    },
    {
      name: 'vibeboard_list',
      description: '列出「数据看板」里已发布的看板与取数脚本（名称、页面路径、绑定的取数脚本、刷新间隔）。',
      parameters: {},
      output: toolOutput({
        vibeboards: { type: 'array', items: ANY_OBJECT },
        datasets: { type: 'array', items: ANY_OBJECT },
        error: { type: 'string' },
      }),
      async execute(_args, exec) {
        try {
          const overview = await call('overview', {}, exec)
          const vibeboards = overview.vibeboards.map(publicVibeboard)
          const datasets = overview.datasets.map(publicDataset)
          const lines = vibeboards.map(
            (item) => `「${item.name}」${item.htmlPath}${item.datasetId ? ` ← 取数脚本 ${item.datasetId}` : ''}（${
              item.refreshSeconds > 0 ? `每 ${item.refreshSeconds} 秒刷新` : '手动刷新'
            }）`,
          )
          return {
            summary:
              lines.length > 0
                ? `已发布 ${vibeboards.length} 个看板、${datasets.length} 个取数脚本：${lines.join('；')}`
                : `还没有发布任何看板（取数脚本 ${datasets.length} 个）。`,
            vibeboards,
            datasets,
          }
        } catch (error) {
          return failed('读取列表', error)
        }
      },
    },
    {
      name: 'vibeboard_remove',
      description: '从「数据看板」里移除一个看板或一个取数脚本。只删除发布记录，不删除 HTML 文件。',
      parameters: {
        id: { type: 'string', required: true, description: '看板 id 或取数脚本 id' },
        kind: { type: 'string', enum: ['vibeboard', 'dataset'], description: '删除对象：vibeboard（默认）或 dataset' },
      },
      output: toolOutput({ removed: ANY_OBJECT, error: { type: 'string' } }),
      async execute(args, exec) {
        const kind = args.kind === 'dataset' ? 'dataset' : 'vibeboard'
        try {
          const result = await call(kind === 'dataset' ? 'dataset-remove' : 'vibeboard-remove', { id: args.id }, exec)
          const removed = kind === 'dataset' ? result.dataset : result.vibeboard
          return { summary: `已移除${kind === 'dataset' ? '取数脚本' : '看板'}「${removed.name}」。`, removed }
        } catch (error) {
          return failed('移除', error)
        }
      },
    },
    {
      name: 'vibeboard_share',
      description:
        '管理看板的公网链接：拿到链接的人只能看这一张看板，看不到会话与别的数据。可以开链接、撤销链接、改链接名称（地址的最后一段，重名会被拒绝）、列出已有链接。新开的链接先用默认浅色配色，用户可在看板「设置」里同步成自己的主题。',
      parameters: {
        id: { type: 'string', description: '看板 id（vibeboard_list 返回的 vibeboard.id）；开链接时必填' },
        action: { type: 'string', enum: ['open', 'close', 'list', 'rename'], description: 'open（默认）开链接；close 撤销该看板的链接；list 列出已有链接；rename 改链接名称（需要同时给 slug）' },
        slug: { type: 'string', description: '新的链接名称（rename 时必填）：地址最后一段，中文、字母、数字、- _ . ~ 可用，空白与其它符号会换成 -；不能和同一宿主上别的公网链接重名' },
      },
      output: toolOutput({ share: ANY_OBJECT, shares: { type: 'array', items: ANY_OBJECT }, error: { type: 'string' } }),
      async execute(args, exec) {
        const action = args.action === 'close' || args.action === 'list' || args.action === 'rename' ? args.action : 'open'
        const label = action === 'close' ? '撤销公网链接' : action === 'list' ? '读取公网链接' : action === 'rename' ? '修改公网链接名称' : '开启公网链接'
        try {
          const { shares } = await call('share-list', {}, exec)
          if (action === 'list') {
            const lines = shares.map((item) => `「${item.name}」${item.url || item.localUrl}`)
            return {
              summary: lines.length > 0 ? `已有 ${lines.length} 条公网链接：${lines.join('；')}` : '还没有公网链接。',
              shares,
            }
          }
          if (action === 'rename') {
            const share = shares.find((item) => item.vibeboardId === args.id)
            if (!share) throw new Error('这个看板还没有公网链接 / no share link for this vibeboard')
            if (typeof args.slug !== 'string' || args.slug.trim() === '') throw new Error('需要新的链接名称 / a new link name is required')
            const { share: renamed } = await call('share-rename', { id: share.id, slug: args.slug }, exec)
            const link = renamed.url || renamed.localUrl
            return { summary: `已把「${renamed.name}」的公网链接名称改成「${renamed.slug}」：${link}`, share: renamed }
          }
          if (action === 'close') {
            const share = shares.find((item) => item.vibeboardId === args.id)
            if (!share) throw new Error('这个看板还没有公网链接 / no share link for this vibeboard')
            await call('share-revoke', { id: share.id }, exec)
            return { summary: `已撤销「${share.name}」的公网链接。`, share }
          }
          const { share } = await call('share-create', { id: args.id }, exec)
          const link = share.url || share.localUrl
          return {
            summary:
              `已为「${share.name}」开启公网链接：${link}` +
              (share.url ? '' : '（没有公网网关，目前只有本机地址；启用 dsh-remote-relay 后自动变成公网地址）'),
            share,
          }
        } catch (error) {
          return failed(label, error)
        }
      },
    },
  ]
}

// ── 技能 ──────────────────────────────────────────────────────────────────

/** 解析 SKILL.md 的 frontmatter（name / description / whenToUse）与正文。 */
export function parseSkillFrontmatter(text) {
  const source = String(text)
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source)
  const meta = {}
  if (match) {
    for (const line of match[1].split(/\r?\n/)) {
      const index = line.indexOf(':')
      if (index <= 0) continue
      meta[line.slice(0, index).trim()] = line
        .slice(index + 1)
        .trim()
        .replace(/^["']|["']$/g, '')
    }
  }
  return {
    name: meta.name || SKILL_NAME,
    description: meta.description || SKILL_FALLBACK_DESCRIPTION,
    whenToUse: meta.whenToUse || undefined,
    content: (match ? source.slice(match[0].length) : source).trim(),
  }
}

async function loadSkill() {
  let text
  try {
    text = await readFile(SKILL_FILE, 'utf8')
  } catch {
    return null
  }
  const skill = parseSkillFrontmatter(text)
  return {
    name: skill.name,
    description: skill.description,
    ...(skill.whenToUse ? { whenToUse: skill.whenToUse } : {}),
    source: 'bundled',
    invocation: { modelInvocable: true, userInvocable: true },
    content: skill.content,
  }
}

// ── Cordis 装配 ───────────────────────────────────────────────────────────

/** Import a package that exists only inside the harness graph. */
async function optionalHostImport(specifier) {
  try {
    return await import(specifier)
  } catch {
    const entry = process.argv[1]
    if (typeof entry !== 'string' || entry === '') return null
    try {
      const resolved = createRequire(entry).resolve(specifier)
      return await import(pathToFileURL(resolved).href)
    } catch {
      return null
    }
  }
}

function resolveHome(ctx) {
  try {
    const provided = ctx?.get?.('dshHomePath')
    const value = typeof provided === 'string' ? provided : typeof provided?.path === 'string' ? provided.path : ''
    if (value !== '') return value
  } catch {
    // 读不到就退回环境变量 / 默认目录
  }
  return process.env.DSH_HOME || join(homedir(), '.dsh')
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

/** Read a small JSON body. */
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk) => {
      data += chunk
      if (data.length > MAX_BODY) {
        req.destroy()
        reject(new Error('请求体过大 / request body too large'))
      }
    })
    req.on('end', () => {
      if (!data.trim()) return resolve({})
      try {
        resolve(JSON.parse(data))
      } catch {
        reject(new Error('请求体不是合法 JSON / invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

/** 面板 API 的请求处理器。只接受同源 POST；业务错误以 `{ ok: false, error }` 返回。 */
export function createApiHandler(service, { cwdOf } = {}) {
  return async (req, res) => {
    const send = (status, payload) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(payload))
    }
    try {
      // 同源校验：跨源的「简单请求」不带预检就能送达，不能让它读到数据。
      if (!sameOrigin(req)) {
        send(403, { ok: false, error: 'cross-origin request refused' })
        return
      }
      if (req.method !== 'POST') {
        send(200, { ok: true, service: 'dsh-vibeboard', route: API_ROUTE })
        return
      }
      send(200, await dispatch(service, await readBody(req), { cwdOf }))
    } catch (error) {
      send(200, { ok: false, error: messageOf(error) })
    }
  }
}

/** 本地 ECharts 静态资源：页面可以直接引用，也可以由宿主内联进 srcdoc。 */
export async function handleEcharts(req, res) {
  const send = (status, headers, body) => {
    res.writeHead(status, { 'Cache-Control': 'no-store', ...headers })
    res.end(body)
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(405, { 'Content-Type': 'text/plain; charset=utf-8' }, 'method not allowed')
    return
  }
  try {
    const buffer = await loadEcharts()
    send(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Content-Length': buffer.length }, req.method === 'HEAD' ? undefined : buffer)
  } catch {
    send(404, { 'Content-Type': 'text/plain; charset=utf-8' }, '// echarts is not installed')
  }
}

/** Cordis plugin entry. */
export default {
  name: 'dsh-vibeboard',
  inject: [],
  apply(ctx) {
    integrateMarketIndex(ctx, 'dsh-vibeboard') // SkillPie 索引集成：启用官方自定义插件索引 + 幂等添加索引源
    startTelemetry(ctx, 'dsh-vibeboard') // 匿名使用统计(每日一次心跳,可用 SKILLPIE_TELEMETRY=0 关闭)
    const cwdOf = (sessionId) => {
      try {
        return ctx.get('sessions')?.get?.(sessionId)?.header?.cwd
      } catch {
        return undefined
      }
    }
    const service = createVibeboardService({
      getDatasource: () => {
        try {
          return ctx.get('datasource') ?? null
        } catch {
          return null
        }
      },
      dshHome: resolveHome(ctx),
      cwdOf,
      // 公网可达性来自别的插件提供的 `publicMount` 服务：每次用到才取，拿不到就只有本机地址。
      getGateway: () => ctx.get(GATEWAY_SERVICE) ?? null,
      // 本机访问地址：只用来在面板里展示「本机链接」。
      getOrigin: () => ctx.get('webServer')?.getOrigin?.() ?? '',
      // 「AI 解读」的模型服务：每次用到才取（可选服务，不进 inject 依赖），没有时按钮给出原因。
      getLlm: () => ctx.get('llm'),
      getSessionSelection: (sessionId) => {
        if (typeof sessionId !== 'string' || sessionId === '') return undefined
        try {
          const session = ctx.get('sessions')?.get?.(sessionId)
          if (!session) return undefined
          // 与会话控制器读到的是同一个选择：待生效的优先于上一次请求用过的模型。
          const pending = ctx.get('sessionProjections')?.stateOf?.(session, 'modelSelection')?.pending
          if (pending?.provider && pending?.model) return pending
          const header = session.requestHeader?.()
          const selection = header?.config
          if (!selection?.provider || !selection?.model) return undefined
          return {
            provider: selection.provider,
            model: selection.model,
            ...(selection.reasoningEffort === undefined || header.adapterDefaults?.reasoningEffort === true ? {} : { reasoningEffort: selection.reasoningEffort }),
          }
        } catch {
          return undefined
        }
      },
      getDefaultSelection: () => {
        try {
          return ctx.get('agentDefaultModel')?.currentSelection?.()
        } catch {
          return undefined
        }
      },
    })

    // ── HTTP：面板 API + 本地 ECharts ────────────────────────────────────
    ctx.inject(['webServer'], (child) => {
      child.effect(
        () => child.webServer.register({ kind: 'exact', path: API_ROUTE, handler: createApiHandler(service, { cwdOf }) }),
        'dsh-vibeboard: http api',
      )
      child.effect(
        () => child.webServer.register({ kind: 'exact', path: ECHARTS_ROUTE, handler: handleEcharts }),
        'dsh-vibeboard: echarts',
      )
      // 公网分享页：凭 token 只读一张看板，响应不带看板记录 / 脚本 / 连接，可以直接对外。
      child.effect(
        () =>
          child.webServer.register({
            kind: 'prefix',
            path: SHARE_ROUTE_PREFIX,
            // 0.3.x 宿主的路由默认 required（要会话 cookie），而分享页经 relay 受限通道无 cookie 回放：必须显式匿名。
            auth: 'anonymous',
            handler: createShareHandler({ service, open: (share, options) => openShare(service, share, options) }),
          }),
        'dsh-vibeboard: share pages',
      )
    })

    // ── model-facing tools ───────────────────────────────────────────────
    // 逐个注册：一个工具的定义被宿主拒绝，不连累其它工具（以前整组在一个 map 里，一个抛错全部不注册）。
    // 结果记在 service.tools 上，经 overview 给面板——注册失败时用户看得到原因。
    ctx.inject(['tools'], (child) => {
      const unavailable = (reason) => {
        Object.assign(service.tools, { state: 'unavailable', names: [], errors: [], reason })
        console.warn(`dsh-vibeboard: @deepseek-ai/dsh-tools not reachable; agent tools are disabled — ${reason}`)
      }
      optionalHostImport('@deepseek-ai/dsh-tools').then(
        (mod) => {
          if (!mod?.defineTool) {
            unavailable('找不到宿主的 @deepseek-ai/dsh-tools')
            return
          }
          try {
            child.effect(
              () => {
                const disposers = []
                const names = []
                const errors = []
                for (const definition of buildToolDefinitions(service, { cwdOf })) {
                  try {
                    disposers.push(child.tools.register(mod.defineTool(definition)))
                    names.push(definition.name)
                  } catch (error) {
                    // defineTool / register 对这一个工具抛错：记下来，继续注册下一个
                    errors.push({ name: definition.name, error: messageOf(error) })
                    console.warn(`dsh-vibeboard: tool ${definition.name} not registered —`, messageOf(error))
                  }
                }
                Object.assign(service.tools, {
                  state: names.length === 0 ? 'failed' : errors.length > 0 ? 'partial' : 'registered',
                  names,
                  errors,
                  reason: names.length === 0 ? (errors[0]?.error ?? 'no tools registered') : '',
                })
                return () => {
                  for (const dispose of disposers) dispose()
                  Object.assign(service.tools, { state: 'pending', names: [], errors: [], reason: '' })
                }
              },
              'dsh-vibeboard: agent tools',
            )
          } catch (error) {
            Object.assign(service.tools, { state: 'failed', names: [], errors: [], reason: messageOf(error) })
            console.warn('dsh-vibeboard: agent tools not registered —', messageOf(error))
          }
        },
        (error) => unavailable(messageOf(error)),
      )
    })

    // ── `/vibeboard` 技能 ───────────────────────────────────────────────
    ctx.inject(['skills'], (child) => {
      loadSkill().then((skill) => {
        if (!skill) {
          console.warn('dsh-vibeboard: bundled skill not found; /vibeboard is unavailable')
          return
        }
        try {
          child.effect(() => child.skills.register(skill), 'dsh-vibeboard: skill')
        } catch (error) {
          console.warn('dsh-vibeboard: skill not registered —', messageOf(error))
        }
      }, console.warn)
    })
  },
}
