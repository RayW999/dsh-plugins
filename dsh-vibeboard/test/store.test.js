import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'
import {
  ASSETS,
  MAX_DATASET_PARAMS,
  MAX_DATASET_QUERIES,
  MAX_PARAM_ITEMS,
  MAX_PARAM_ITEM_LENGTH,
  MAX_HTML_BYTES,
  REFRESH_INTERVALS,
  VibeboardStore,
  assertPlaceholdersDeclared,
  assertReadonlySql,
  buildRuntimeScripts,
  defaultVibeboardName,
  inspectHtml,
  inlineRelativeAssets,
  injectRuntime,
  lineOffsetsOf,
  normalizeHtmlPath,
  normalizeInterval,
  normalizeName,
  normalizeQueries,
  normalizeKpis,
  normalizeParams,
  normalizePreview,
  pageQueryParams,
  prepareVibeboard,
  readHtmlFile,
  renderSql,
  resolveParamValues,
  runDataset,
  sqlPlaceholders,
  vibeboardHome,
  vibeboardRuntime,
  pageLineOf,
} from '../lib/store.js'

const PAGE = '<!doctype html><html><head><meta charset="utf-8"><title>看板</title></head><body>hi</body></html>'
/** 运行时的就绪通报：带 ack 能力标记（面板据此等回执）与视口尺寸（桩里没有尺寸就是 0×0）。 */
const READY = { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ready', ack: true, viewport: { width: 0, height: 0 } }

async function workspace() {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-vibeboard-'))
  return {
    dir,
    async cleanup() {
      await rm(dir, { recursive: true, force: true })
    },
  }
}

/** 运行时依赖的最小浏览器环境：`window` / `document` / 假定时器（运行时自己注册的 setInterval 不能在测试里跑真实时钟）。 */
function fakeBrowser() {
  const root = {
    style: {
      colorScheme: '',
      props: {},
      setProperty(key, value) {
        this.props[key] = value
      },
    },
    attrs: {},
    children: [],
    setAttribute(key, value) {
      this.attrs[key] = value
    },
    appendChild(node) {
      node.parentNode = root
      root.children.push(node)
      return node
    },
  }
  const listeners = {}
  const posted = []
  const documentListeners = {}
  const intervals = new Map()
  let sequence = 0
  const document = {
    documentElement: root,
    visibilityState: 'visible',
    hidden: false,
    createElement(tag) {
      return {
        tagName: String(tag).toUpperCase(),
        style: {},
        attrs: {},
        setAttribute(key, value) {
          this.attrs[key] = value
        },
      }
    },
    addEventListener(type, listener) {
      ;(documentListeners[type] || (documentListeners[type] = [])).push(listener)
    },
    removeEventListener(type, listener) {
      const list = documentListeners[type]
      if (list) documentListeners[type] = list.filter((item) => item !== listener)
    },
  }
  const parent = { postMessage: (message) => posted.push(message) }
  const window = { parent, addEventListener: (type, listener) => (listeners[type] = listener) }
  return {
    window,
    root,
    document,
    posted,
    intervals,
    post: (message, source = parent) => listeners.message?.({ source, data: message }),
    emit: (type, event) => listeners[type]?.(event),
    /** 模拟页面从后台回到前台（或切到后台）：改 visibilityState 并派发 visibilitychange。 */
    showDocument(state) {
      document.visibilityState = state
      document.hidden = state === 'hidden'
      ;(documentListeners.visibilitychange || []).slice().forEach((listener) => listener({ type: 'visibilitychange' }))
    },
    /** 触发运行时注册的 setInterval（按间隔找）。 */
    tickInterval(ms) {
      for (const entry of intervals.values()) if (entry.ms === ms) entry.fn()
    },
    setInterval(fn, ms) {
      const id = ++sequence
      intervals.set(id, { fn, ms })
      return id
    },
    clearInterval(id) {
      intervals.delete(id)
    },
  }
}

/** 安装最小浏览器环境，返回卸载函数。 */
function installBrowser(fake) {
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
  }
  globalThis.window = fake.window
  globalThis.document = fake.document
  globalThis.setInterval = fake.setInterval
  globalThis.clearInterval = fake.clearInterval
  return () => {
    globalThis.window = previous.window
    globalThis.document = previous.document
    globalThis.setInterval = previous.setInterval
    globalThis.clearInterval = previous.clearInterval
  }
}

function withBrowser(fake, fn) {
  const restore = installBrowser(fake)
  try {
    return fn()
  } finally {
    restore()
  }
}

test('normalizeHtmlPath 解析绝对路径、相对路径与 ~，拒绝非页面路径', async () => {
  const ws = await workspace()
  try {
    await mkdir(join(ws.dir, 'pages'))
    assert.equal(normalizeHtmlPath(join(ws.dir, 'pages', 'a.html')), join(ws.dir, 'pages', 'a.html'))
    assert.equal(normalizeHtmlPath('pages/a.htm', { cwd: ws.dir }), join(ws.dir, 'pages', 'a.htm'))
    assert.equal(normalizeHtmlPath(`file://${join(ws.dir, 'a.html')}`), join(ws.dir, 'a.html'))
    assert.equal(normalizeHtmlPath('~/x.html'), join(process.env.HOME ?? '', 'x.html'))
    assert.throws(() => normalizeHtmlPath('a.html'), /绝对路径|absolute path/)
    assert.throws(() => normalizeHtmlPath(''), /missing html path/)
    assert.throws(() => normalizeHtmlPath(join(ws.dir, 'a.svg')), /\.html \/ \.htm/)
  } finally {
    await ws.cleanup()
  }
})

test('normalizeName / normalizeInterval / defaultVibeboardName 的回退规则', () => {
  assert.equal(normalizeName('  销售\n看板  '), '销售 看板')
  assert.equal(normalizeName('', '回退'), '回退')
  assert.equal(normalizeName(undefined, ''), '未命名看板')
  assert.equal(normalizeName('x'.repeat(200)).length, 80)
  assert.equal(normalizeInterval(60), 60)
  assert.equal(normalizeInterval(45, 300), 300)
  assert.equal(normalizeInterval(undefined), 0)
  assert.deepEqual([...REFRESH_INTERVALS], [0, 30, 60, 300, 900, 1800, 3600])
  assert.equal(defaultVibeboardName('/srv/app/sales.html'), 'sales')
  assert.equal(defaultVibeboardName('/srv/app/vibeboard/index.html'), 'vibeboard')
})

test('normalizeQueries 接受数组、纯 SQL 与对象映射，并拒绝坏键名', () => {
  assert.deepEqual(normalizeQueries([{ key: 'a', sql: 'select 1' }]), [{ key: 'a', sql: 'select 1' }])
  assert.deepEqual(normalizeQueries(['select 1', ' select 2 ']), [
    { key: 'q1', sql: 'select 1' },
    { key: 'q2', sql: 'select 2' },
  ])
  assert.deepEqual(normalizeQueries({ total: 'select count(*) c' }), [{ key: 'total', sql: 'select count(*) c' }])
  assert.throws(() => normalizeQueries([]), /至少需要一条查询|at least one query/)
  assert.throws(() => normalizeQueries([{ key: '1bad', sql: 'select 1' }]), /invalid data key/)
  assert.throws(() => normalizeQueries([{ key: 'a-b', sql: 'select 1' }]), /invalid data key/)
  assert.throws(
    () => normalizeQueries([
      { key: 'a', sql: 'select 1' },
      { key: 'a', sql: 'select 2' },
    ]),
    /duplicate data key/,
  )
  assert.throws(() => normalizeQueries([{ key: 'a', sql: '   ' }]), /empty sql/)
  assert.throws(
    () => normalizeQueries(Array.from({ length: MAX_DATASET_QUERIES + 1 }, (_, index) => `select ${index}`)),
    /最多 20 条查询|at most 20 queries/,
  )
})

test('assertReadonlySql 只放行只读单条语句', () => {
  for (const sql of ['select 1', 'WITH x AS (SELECT 1) SELECT * FROM x', 'show tables', 'DESCRIBE t', 'explain select 1', 'PRAGMA table_info(t)']) {
    assert.doesNotThrow(() => assertReadonlySql(sql), sql)
  }
  for (const sql of [
    'update t set a = 1',
    'delete from t',
    "insert into t values (1); -- select",
    'select 1; drop table t',
    '/* select */ drop table t',
  ]) {
    assert.throws(() => assertReadonlySql(sql), /read-only|单条语句|one statement/, sql)
  }
})

test('VibeboardStore：看板按路径归并，字段沿用旧值，取数脚本被引用时不能删', async () => {
  const ws = await workspace()
  try {
    const store = new VibeboardStore({ dir: vibeboardHome(ws.dir) })
    const first = await store.saveVibeboard({ htmlPath: '/srv/a/index.html', refreshSeconds: 60 })
    assert.equal(first.name, 'a')
    assert.equal(first.datasetId, null)
    assert.equal(first.refreshSeconds, 60)
    assert.ok(first.publishedAt)

    const again = await store.saveVibeboard({ htmlPath: '/srv/a/index.html', name: '销售看板' })
    assert.equal(again.id, first.id)
    assert.equal(again.name, '销售看板')
    assert.equal(again.refreshSeconds, 60, '未传间隔时沿用旧值')
    assert.equal(again.createdAt, first.createdAt)
    assert.equal(store.listVibeboards().length, 1)

    const tuned = await store.saveVibeboard({ htmlPath: '/srv/a/index.html', refreshSeconds: 45 })
    assert.equal(tuned.name, '销售看板', '未传名称时沿用旧值')
    assert.equal(tuned.refreshSeconds, 60, '不合法的间隔回落为旧值')
    const manual = await store.saveVibeboard({ htmlPath: '/srv/a/index.html', refreshSeconds: 0 })
    assert.equal(manual.refreshSeconds, 0, '显式传 0 切回手动刷新')

    const dataset = await store.saveDataset({
      name: '脚本',
      connectionId: 'c1',
      queries: [{ key: 'k', sql: 'select 1' }],
      publishedFrom: { sessionId: 's1', cwd: '/srv/a' },
    })
    assert.equal(dataset.maxRows, 1000)
    assert.equal(dataset.publishedFrom.sessionId, 's1')
    const bound = await store.saveVibeboard({ id: first.id, htmlPath: '/srv/a/index.html', datasetId: dataset.id })
    assert.equal(bound.datasetId, dataset.id)
    assert.equal(bound.htmlPath, '/srv/a/index.html', '只改绑定不换页面')
    assert.equal(bound.name, '销售看板')
    const kept = await store.saveVibeboard({ htmlPath: '/srv/a/index.html', refreshSeconds: 30 })
    assert.equal(kept.datasetId, dataset.id, '未传 datasetId 时沿用旧绑定')
    assert.equal(kept.refreshSeconds, 30)
    await store.saveVibeboard({ htmlPath: '/srv/a/index.html', datasetId: '' })
    assert.equal(store.getVibeboard(first.id).datasetId, null, '空字符串解绑')
    await store.saveVibeboard({ htmlPath: '/srv/a/index.html', datasetId: dataset.id })
    await assert.rejects(store.saveVibeboard({ htmlPath: '/srv/b.html', datasetId: 'missing' }), /dataset not found/)

    await assert.rejects(store.removeDataset(dataset.id), (error) => {
      assert.match(error.message, /dataset is in use/)
      assert.deepEqual(error.usedBy, ['销售看板'])
      return true
    })
    await store.removeVibeboard(first.id)
    assert.equal(store.getVibeboard(first.id), null)
    await assert.rejects(store.removeVibeboard(first.id), /vibeboard not found/)
    await store.removeDataset(dataset.id)
    assert.equal(store.getDataset(dataset.id), null)

    // 持久化：新实例从磁盘读回同样的数据
    await store.saveDataset({ name: '留档', connectionId: 'c1', queries: ['select 1'] })
    const reopened = new VibeboardStore({ dir: vibeboardHome(ws.dir) })
    assert.deepEqual(await reopened.snapshot(), await store.snapshot())
    const raw = JSON.parse(await readFile(join(vibeboardHome(ws.dir), 'vibeboards.json'), 'utf8'))
    assert.equal(raw.version, 1)
  } finally {
    await ws.cleanup()
  }
})

test('runDataset 并行取数，单条失败进 errors，写语句被拦下', async () => {
  const calls = []
  const ds = {
    query: async (id, sql, options) => {
      calls.push({ id, sql, options })
      if (/boom/.test(sql)) throw new Error('database exploded')
      return { columns: ['n'], rows: [{ n: 1 }], truncated: sql.includes('many'), elapsedMs: 2 }
    },
  }
  const dataset = {
    id: 'd1',
    connectionId: 'c1',
    maxRows: 500,
    queries: [
      { key: 'ok', sql: 'select 1 n' },
      { key: 'many', sql: 'select many' },
      { key: 'bad', sql: 'select boom' },
      { key: 'write', sql: 'delete from t' },
    ],
  }
  const result = await runDataset(ds, dataset)
  assert.deepEqual(Object.keys(result.data).sort(), ['many', 'ok'])
  assert.equal(result.data.ok.rowCount, 1)
  assert.equal(result.data.many.truncated, true)
  assert.deepEqual(
    result.errors.map((item) => item.key).sort(),
    ['bad', 'write'],
  )
  assert.match(result.errors.find((item) => item.key === 'bad').error, /database exploded/)
  assert.ok(calls.every((call) => call.id === 'c1' && call.options.limit === 500 && call.options.source === 'vibeboard'))
  assert.ok(Number.isFinite(result.elapsedMs))
  assert.ok(Date.parse(result.ranAt))

  await assert.rejects(runDataset(null, dataset), /dsh-datasource/)
  await assert.rejects(runDataset(ds, { ...dataset, connectionId: '' }), /no connection/)
})

test('runDataset 查询永不回话时按总时限收口：其他的照常返回，没回来的进 errors', async () => {
  const ds = {
    query: async (id, sql) => {
      if (/hang/.test(sql)) return new Promise(() => {})
      return { columns: ['n'], rows: [{ n: 1 }], truncated: false, elapsedMs: 1 }
    },
  }
  const dataset = {
    id: 'd1',
    connectionId: 'c1',
    queries: [
      { key: 'ok', sql: 'select 1 n' },
      { key: 'hang', sql: 'select hang' },
    ],
  }
  const started = Date.now()
  const result = await runDataset(ds, dataset, { timeoutMs: 80 })
  assert.ok(Date.now() - started < 1500, '到点必须收口，不能一直等挂住的查询')
  assert.deepEqual(Object.keys(result.data), ['ok'])
  assert.deepEqual(result.errors.map((item) => item.key), ['hang'])
  assert.match(result.errors[0].error, /取数超时/)
  assert.match(result.errors[0].error, /dataset timed out/)
})

test('readHtmlFile / inspectHtml：错误带 code，标题与运行时使用情况可识别', async () => {
  const ws = await workspace()
  try {
    await assert.rejects(readHtmlFile(join(ws.dir, 'missing.html')), (error) => error.code === 'ENOENT')
    await assert.rejects(readHtmlFile(ws.dir), (error) => error.code === 'NOT_FILE')
    const big = join(ws.dir, 'big.html')
    await writeFile(big, Buffer.alloc(MAX_HTML_BYTES + 1, 0x20))
    await assert.rejects(readHtmlFile(big), (error) => error.code === 'TOO_LARGE')

    const page = join(ws.dir, 'page.html')
    await writeFile(page, PAGE)
    assert.equal(await readHtmlFile(page), PAGE)
    assert.deepEqual(inspectHtml(PAGE), { title: '看板', usesRuntime: false, usesTokens: false, charset: true, queryParams: [] })
    assert.equal(inspectHtml('<style>body{background:var( --dsw-alias-bg-base )}</style>').usesTokens, true)
    // 用了主题 token 的页面才兜底跟随主题的底色；写死颜色的静态页面保持白底
    assert.ok(!injectRuntime(PAGE, {}).includes('data-dsh-vibeboard="base"'))
    const themed = injectRuntime('<html><head><meta charset="utf-8"></head><body style="color:var(--dsw-alias-label-primary)"></body></html>', {})
    assert.ok(themed.includes('data-dsh-vibeboard="base"'))
    assert.ok(themed.indexOf('data-dsh-vibeboard="runtime"') < themed.indexOf('data-dsh-vibeboard="base"'), '底色样式排在运行时之后')
    assert.equal(inspectHtml('<html><body><script>DSH_VIBEBOARD.onData(function(){})</script></body></html>').usesRuntime, true)
    assert.equal(
      inspectHtml('<html><body><script>DSH_SCREEN.onData(function(){})</script></body></html>').usesRuntime,
      inspectHtml('<html><body><script>DSH_DASHBOARD.onData(function(){})</script></body></html>').usesRuntime,
      true,
      '两代改名前的全局名同样算接入运行时',
    )
  } finally {
    await ws.cleanup()
  }
})

test('vibeboardRuntime：注册即回调，只听父窗口消息，主题写到 <html>', (t) => {
  const fake = fakeBrowser()
  // 监听器在触发时才读取 window / document，所以整个用例期间都保持安装
  t.after(installBrowser(fake))
  vibeboardRuntime({
    data: { sales: { rows: [1, 2] } },
    theme: { '--dsw-alias-bg-base': '#111', bogus: 'x' },
    themeMode: 'dark',
    assets: ASSETS,
  })
  const api = fake.window.DSH_VIBEBOARD
  assert.equal(fake.window.DSH_DASHBOARD, api, '改名前的全局名留作别名，老页面照常能跑')
  assert.equal(fake.window.DSH_SCREEN, api, '更早的全局名也留作别名')
  assert.equal(api.version, 1)
  assert.equal(api.themeMode, 'dark')
  assert.equal(api.data.sales.rows.length, 2)
  assert.equal(api.meta.vibeboardId, undefined)

  const seen = []
  api.onData((data, state) => seen.push(['data', data, state.errors]))
  assert.equal(seen.length, 1, '注册时立即回调')
  const off = api.onData(() => seen.push(['extra']))
  assert.equal(seen.length, 2)

  const themes = []
  api.onTheme((theme, mode) => themes.push([theme['--x'], mode]))
  assert.deepEqual(themes, [[undefined, 'dark']])

  fake.post({ type: 'dsh-vibeboard:data', data: { other: { rows: [] } }, errors: [{ key: 'sales', error: 'x' }], ranAt: 'T1', elapsedMs: 7 })
  assert.deepEqual(Object.keys(api.data), ['other'])
  assert.deepEqual(api.errors, [{ key: 'sales', error: 'x' }])
  assert.equal(api.ranAt, 'T1')
  assert.equal(api.elapsedMs, 7)
  assert.equal(seen.length, 4)

  fake.post({ type: 'dsh-vibeboard:data', data: { hacked: {} } }, {})
  assert.equal(api.data.hacked, undefined, '非父窗口来源的消息被忽略')

  fake.post({ type: 'dsh-vibeboard:theme', theme: { '--x': 'y' }, themeMode: 'light' })
  assert.equal(api.themeMode, 'light')
  assert.equal(api.theme['--x'], 'y')
  assert.equal(fake.root.attrs['data-dsh-theme'], 'light')
  assert.equal(fake.root.style.colorScheme, 'light')
  assert.deepEqual(themes[themes.length - 1], ['y', 'light'])
  assert.deepEqual(fake.root.style.props, { '--dsw-alias-bg-base': '#111', '--x': 'y' })
  assert.equal(api.theme['--x'], 'y')

  // 页面只往外面发过：就绪通报 + 那一次数据推送的回执（主题消息不回执，别处来源的消息更不理）
  assert.deepEqual(fake.posted, [READY, { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ack', queryId: null, viewport: { width: 0, height: 0 } }])
  // 宿主切回面板时请页面重画：主题回调是页面约定的重绘入口（图表在它里面重读颜色），外加一次 resize；
  // 不推数据、不回执、不改主题——只是让「活着却不画」的页面把当前这一份重画出来。
  var dispatched = []
  fake.window.Event = class { constructor(type) { this.type = type } }
  fake.window.dispatchEvent = (event) => dispatched.push(event.type)
  const themesBefore = themes.length
  fake.post({ type: 'dsh-vibeboard:repaint' })
  assert.equal(themes.length, themesBefore + 1, '重画走一遍主题回调')
  assert.deepEqual(themes[themes.length - 1], ['y', 'light'], '主题原样，页面按当前颜色重画')
  assert.deepEqual(dispatched, ['resize'], '再派发一次 resize，监听它的图表会重量尺寸')
  assert.equal(fake.posted.length, 2, '重画不推数据也不回执')
  // 重画先制造真实 paint damage：页面角落的 1×1 像素交替改色（后台时合成层停在旧状态，回前台第一帧必须重新光栅化）
  const dot = fake.root.children[0]
  assert.ok(dot && dot.attrs['data-dsh-vibeboard'] === 'paint-keepalive', '重画时挂出不可见的 1×1 像素')
  assert.equal(dot.attrs['aria-hidden'], 'true')
  assert.equal(dot.style.background, 'rgba(0,0,0,0.02)', '第一次重画改了颜色')
  fake.post({ type: 'dsh-vibeboard:repaint' })
  assert.equal(dot.style.background, 'rgba(0,0,0,0.01)', '每次重画换一种颜色')
  assert.equal(fake.root.children.length, 1, '像素只建一个')
  // 后台期间定时器照样给它换色
  assert.equal(fake.intervals.size, 1, '运行时注册了一个 500ms 的看护定时器')
  fake.showDocument('hidden')
  fake.tickInterval(500)
  assert.equal(dot.style.background, 'rgba(0,0,0,0.02)', '后台期间继续制造 damage')
  fake.tickInterval(500)
  assert.equal(dot.style.background, 'rgba(0,0,0,0.01)')
  // 回到前台时页面重画一次（主题回调 + damage + resize）；切到后台不重画
  const themesHidden = themes.length
  fake.showDocument('hidden')
  assert.equal(themes.length, themesHidden, '切到后台不重画')
  fake.showDocument('visible')
  assert.equal(themes.length, themesHidden + 1, '回到前台重画一次')
  assert.equal(dot.style.background, 'rgba(0,0,0,0.02)')
  // 页面的主题回调里抛错：和切主题时一样转报给宿主面板（重画本身照常完成）
  api.onTheme(() => { throw new Error('重画炸了') })
  fake.post({ type: 'dsh-vibeboard:repaint' })
  assert.equal(fake.posted.at(-1).type, 'dsh-vibeboard:error', '主题回调抛错转报给面板')
  assert.equal(fake.posted.at(-1).message.includes('重画炸了'), true)
  off()
  fake.post({ type: 'dsh-vibeboard:data', data: { sales: { rows: [9] } } })
  assert.equal(seen.length, 5, '取消后只剩第一个监听器在回调')

  assert.equal(api.format.number(1234.567), '1,234.57')
  assert.equal(api.format.number('x'), '-')
  assert.equal(api.format.percent(0.256), '25.6%')
  assert.equal(api.format.assets, undefined)
})

test('vibeboardRuntime：页面脚本报错转报给宿主面板，同一条 2 秒内不重复', (t) => {
  const fake = fakeBrowser()
  t.after(installBrowser(fake))
  vibeboardRuntime({ data: {}, theme: {}, themeMode: 'light', assets: ASSETS })
  assert.deepEqual(fake.posted, [READY], '没出错就只有一条就绪通报')

  // 语法错误：浏览器派发的 error 事件没有 error 对象，只有消息与行列
  fake.emit('error', { message: 'Unexpected token )', lineno: 315, colno: 90 })
  assert.deepEqual(fake.posted.at(-1), { source: 'dsh-vibeboard', type: 'dsh-vibeboard:error', message: 'Unexpected token )', name: '', line: 315, column: 90 })

  // 未处理的 Promise 拒绝
  fake.emit('unhandledrejection', { reason: new TypeError('fetch failed') })
  assert.equal(fake.posted.at(-1).message, 'fetch failed')
  assert.equal(fake.posted.at(-1).name, 'TypeError')
  assert.equal(fake.posted.at(-1).line, 0)

  // 同一条报错 2 秒内只报一次；换一条照常上报；超长消息截断
  const count = fake.posted.length
  fake.emit('unhandledrejection', { reason: new Error('fetch failed') })
  fake.emit('error', { message: 'fetch failed' })
  assert.equal(fake.posted.length, count, '重复报错不刷屏')
  fake.emit('unhandledrejection', { reason: 'plain reason' })
  assert.equal(fake.posted.at(-1).message, 'plain reason')
  assert.equal(fake.posted.at(-1).name, '')
  fake.emit('error', { message: 'x'.repeat(600) })
  assert.equal(fake.posted.length, count + 2)
  assert.equal(fake.posted.at(-1).message.length, 500)

  // 空事件忽略；没有可通知的父窗口也不能抛错
  fake.emit('error', undefined)
  assert.equal(fake.posted.length, count + 2)
  fake.window.parent.postMessage = () => {
    throw new Error('no parent')
  }
  assert.doesNotThrow(() => fake.emit('error', { message: 'later' }))
})

test('vibeboardRuntime：收到数据先回执再通知页面；页面的监听器抛错转报给宿主面板', (t) => {
  const fake = fakeBrowser()
  fake.window.innerWidth = 997.6
  fake.window.innerHeight = 515.2
  t.after(installBrowser(fake))
  vibeboardRuntime({ data: {}, theme: {}, themeMode: 'light', assets: ASSETS })
  const api = fake.window.DSH_VIBEBOARD

  // 监听器先登记：第一个正常收数据，第二个抛错——抛错的那个不能把后面的监听器也带走，更不能无声无息。
  const seen = []
  api.onData((data) => seen.push(['first', data.sales.rows.length]))
  api.onData(() => {
    throw new TypeError("Cannot read properties of undefined (reading 'rows')")
  })
  api.onData((data) => seen.push(['third', data.sales.rows.length]))
  const postedBefore = fake.posted.length
  fake.post({ type: 'dsh-vibeboard:data', data: { sales: { rows: [1, 2] } }, params: {}, meta: {}, errors: [], ranAt: 'T1', elapsedMs: 3 })

  // 回执紧跟在推送之后（面板等的就是它），带视口尺寸；页面发起的查询回复回执时带回 queryId
  assert.deepEqual(fake.posted[postedBefore], { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ack', queryId: null, viewport: { width: 998, height: 515 } }, '先回执')
  assert.deepEqual(seen, [['first', 2], ['third', 2]], '抛错的监听器不影响其它监听器')
  const reported = fake.posted[postedBefore + 1]
  assert.equal(reported.type, 'dsh-vibeboard:error')
  assert.equal(reported.message, "页面数据处理出错 / render failed: Cannot read properties of undefined (reading 'rows')")
  assert.equal(reported.name, 'TypeError')
  assert.equal(reported.line, 0)

  // 回执在监听器之前发出：监听器抛错也照样有回执
  fake.post({ type: 'dsh-vibeboard:data', queryId: 7, data: { sales: { rows: [9] } }, errors: [], ranAt: 'T2', elapsedMs: 1 })
  assert.deepEqual(fake.posted.at(-1), { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ack', queryId: 7, viewport: { width: 998, height: 515 } }, '回执带 queryId')

  // 不是父窗口发来的消息：不回执、不改数据
  const count = fake.posted.length
  fake.post({ type: 'dsh-vibeboard:data', data: { hacked: {} } }, {})
  assert.equal(fake.posted.length, count, '别处的消息不理')
  assert.equal(api.data.sales.rows.length, 1, '数据没被改')

  // 没有可通知的父窗口（页面被单独打开）：回执发不出去也不能把数据通知绊倒
  fake.window.parent.postMessage = () => {
    throw new Error('no parent')
  }
  assert.doesNotThrow(() => fake.post({ type: 'dsh-vibeboard:data', data: { sales: { rows: [5] } }, errors: [], ranAt: 'T3', elapsedMs: 1 }))
  assert.equal(api.data.sales.rows[0], 5)
})

test('buildRuntimeScripts 序列化后仍是合法脚本，且数据里的 </script> 不会提前闭合', async () => {
  const ws = await workspace()
  try {
    const page = join(ws.dir, 'page.html')
    await writeFile(page, PAGE)
    const injected = injectRuntime(PAGE, {
      data: { t: { rows: [{ html: '</script><script>alert(1)</script>' }] } },
      theme: {},
      themeMode: 'dark',
      assets: ASSETS,
    })
    assert.ok(injected.indexOf('<script data-dsh-vibeboard="init">') < injected.indexOf('<title>'))
    assert.ok(!injected.includes('</script><script>alert(1)'))
    assert.equal((injected.match(/<script/g) ?? []).length, 2)

    const scripts = buildRuntimeScripts({
      data: { t: { rows: [{ html: '</script>' }] } },
      theme: { '--a': 'b' },
      themeMode: 'light',
    })
    const fake = fakeBrowser()
    withBrowser(fake, () => {
      for (const [, source] of scripts.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
        vm.runInNewContext(
          source,
          { window: fake.window, document: { documentElement: fake.root }, console, Intl },
          { filename: 'dsh-vibeboard-runtime.js' },
        )
      }
    })
    const api = fake.window.DSH_VIBEBOARD
    assert.equal(api.data.t.rows[0].html, '</script>')
    assert.equal(api.theme['--a'], 'b')
    assert.equal(fake.root.style.props['--a'], 'b')
    assert.equal(fake.root.attrs['data-dsh-theme'], 'light')
  } finally {
    await ws.cleanup()
  }
})

test('injectRuntime 没有 <head> 时也能注入并补上 charset', () => {
  const minimal = '<html><body>ok</body></html>'
  const injected = injectRuntime(minimal, { data: {}, theme: {}, themeMode: 'light' })
  assert.ok(injected.startsWith('<html><head><meta charset="utf-8"><script data-dsh-vibeboard="init">'))
  assert.ok(injected.endsWith('<body>ok</body></html>'))
  const bare = injectRuntime('<p>no html tag</p>', { data: {}, theme: {}, themeMode: 'light' })
  assert.ok(bare.indexOf('<p>no html tag</p>') > 0)
})

test('inlineRelativeAssets 只内联同目录树内的相对 js / css', async () => {
  const ws = await workspace()
  try {
    await mkdir(join(ws.dir, 'site', 'assets'), { recursive: true })
    await mkdir(join(ws.dir, 'outside'), { recursive: true })
    await writeFile(join(ws.dir, 'site', 'assets', 'app.js'), 'var a = "</script>"; console.log(1)')
    await writeFile(join(ws.dir, 'site', 'assets', 'style.css'), 'body{color:red}')
    await writeFile(join(ws.dir, 'outside', 'secret.js'), 'var s = 1')
    const page = join(ws.dir, 'site', 'index.html')
    await writeFile(
      page,
      [
        '<!doctype html><html><head>',
        '<link rel="stylesheet" href="./assets/style.css">',
        '<link rel="stylesheet" href="https://cdn.example.com/x.css">',
        '<script src="./assets/app.js"></script>',
        '<script type="module" src="./assets/app.js"></script>',
        '<script src="../outside/secret.js"></script>',
        '<script src="/abs/app.js"></script>',
        '<script src="./assets/missing.js"></script>',
        '<script>inline()</script>',
        '</head><body></body></html>',
      ].join('\n'),
    )
    const { html, inlined } = await inlineRelativeAssets(await readFile(page, 'utf8'), page)
    assert.deepEqual(inlined.sort(), ['./assets/app.js', './assets/style.css'])
    assert.ok(html.includes('<style data-dsh-vibeboard-inlined="./assets/style.css">body{color:red}</style>'))
    assert.ok(html.includes('var a = "<\\/script>"; console.log(1)'))
    assert.ok(!html.includes('var s = 1'))
    assert.ok(html.includes('<script type="module" src="./assets/app.js"></script>'))
    assert.ok(html.includes('<script src="/abs/app.js"></script>'))
    assert.ok(html.includes('<script>inline()</script>'))
    assert.equal((html.match(/<script/g) ?? []).length, 6)
  } finally {
    await ws.cleanup()
  }
})

test('prepareVibeboard：静态页面不带数据，绑定取数脚本后带数据，页面变化会改 hash', async () => {
  const ws = await workspace()
  try {
    const page = join(ws.dir, 'page.html')
    await writeFile(page, PAGE)
    const vibeboard = { id: 's1', name: '看板', htmlPath: page }
    const dataset = { id: 'd1', name: '脚本', connectionId: 'c1', maxRows: 10, queries: [{ key: 'k', sql: 'select 1' }] }
    const ds = { query: async () => ({ columns: ['n'], rows: [{ n: 1 }], elapsedMs: 1 }) }

    const statik = await prepareVibeboard({ vibeboard, dataset: null, ds: null })
    assert.equal(statik.data && Object.keys(statik.data).length, 0)
    assert.deepEqual(statik.errors, [])
    assert.equal(statik.html.title, '看板')
    assert.equal(statik.html.usesRuntime, false)
    assert.ok(statik.srcdoc.includes('<script data-dsh-vibeboard="runtime">'))
    assert.ok(statik.srcdoc.endsWith('hi</body></html>'))
    assert.ok(!statik.srcdoc.includes('<meta charset="utf-8"><meta charset'), '已有 charset 时不重复补')

    const live = await prepareVibeboard({ vibeboard, dataset, ds, theme: { '--dsw-alias-bg-base': '#fff' }, themeMode: 'dark' })
    assert.equal(live.data.k.rows[0].n, 1)
    assert.ok(live.srcdoc.includes('"--dsw-alias-bg-base":"#fff"'))
    assert.ok(live.srcdoc.includes('"themeMode":"dark"'))

    const idle = await prepareVibeboard({ vibeboard, dataset, ds, run: false })
    assert.equal(idle.data && Object.keys(idle.data).length, 0)
    assert.equal(idle.ranAt, null)

    const missing = await prepareVibeboard({ vibeboard, dataset, ds: null })
    assert.equal(missing.errors.length, 1)
    assert.match(missing.errors[0].error, /dsh-datasource/)

    await writeFile(page, PAGE.replace('hi', 'hello'))
    const changed = await prepareVibeboard({ vibeboard, dataset: null, ds: null })
    assert.notEqual(changed.html.hash, statik.html.hash)
    assert.equal(changed.html.size, Buffer.byteLength(PAGE.replace('hi', 'hello')))
  } finally {
    await ws.cleanup()
  }
})

test('lineOffsetsOf / pageLineOf：把 iframe 文档行号换算回页面文件行号', () => {
  const srcdoc = [
    '<!doctype html>',
    '<html><head><script data-dsh-vibeboard="init">{}</script><script data-dsh-vibeboard="runtime">',
    'line a;',
    'line b;</script><meta charset="utf-8">',
    '<style data-dsh-vibeboard-inlined="a.css">',
    '.x{color:red}</style>',
    '</head>',
    '<body><script>',
    'var a = 1;',
    '</script></body></html>',
  ].join('\n')
  const table = lineOffsetsOf(srcdoc)
  // 没有换行的注入段（init）不计；运行时段从第 2 行起占 2 行，内联样式从第 5 行起占 1 行
  assert.deepEqual(table, [
    { before: 2, lines: 2 },
    { before: 5, lines: 1 },
  ])
  // 对应的页面文件：1 doctype、2 <html><head><meta>、3 <link>、4 </head>、5 <body><script>、6 var a = 1;
  assert.equal(pageLineOf(table, 1), 1)
  assert.equal(pageLineOf(table, 2), 2, '与注入段同一行、排在它前面的页面内容不算偏移')
  assert.equal(pageLineOf(table, 3), 0, '落在注入段里的行不是页面文件的行')
  assert.equal(pageLineOf(table, 4), 2)
  assert.equal(pageLineOf(table, 6), 3)
  assert.equal(pageLineOf(table, 7), 4)
  assert.equal(pageLineOf(table, 9), 6, '页面脚本第 9 行 = 页面文件第 6 行')
  assert.equal(pageLineOf(table, 0), 0)
  assert.equal(pageLineOf(table, undefined), 0)
  assert.equal(pageLineOf(null, 9), 9, '没有位置表就按原行号')
  assert.deepEqual(lineOffsetsOf('<p>没有注入段</p>'), [])
  assert.deepEqual(lineOffsetsOf(''), [])

  // 真正注入出来的文档：运行时占的行数要被认出来
  const payload = { data: {}, meta: {}, errors: [], ranAt: null, elapsedMs: 0, theme: {}, themeMode: 'light', assets: ASSETS }
  const injected = lineOffsetsOf(injectRuntime('<!doctype html>\n<html><head>\n<script>var a = 1;</script>\n</head></html>', payload))
  assert.equal(injected.length, 1)
  assert.equal(injected[0].before, 2)
  assert.ok(injected[0].lines > 10, '运行时脚本本身有一百多行')
  assert.equal(pageLineOf(injected, 2 + injected[0].lines + 1), 3, '紧跟着运行时的那一行就是页面文件的第 3 行')
})

test('normalizePreview：只收 PNG 小图与短文字，裁掉越界与坏数据', () => {
  const png = (size) => 'data:image/png;base64,' + 'A'.repeat(size)
  const preview = normalizePreview({
    themeMode: 'dark',
    hash: 'h'.repeat(100),
    charts: [
      { w: 523, h: 260, image: png(1200) },
      { w: 10, h: 260, image: png(10) }, // 太小：隐藏中的图
      { w: 300, h: 200, image: 'data:text/html;base64,AAAA' }, // 不是 PNG
      { w: 300, h: 200, image: 'https://evil/x.png' },
      { w: 300, h: 200 },
      { w: 300, h: 200, image: png(300_001) }, // 单图超限
    ],
    kpis: [{ label: '  订单   合计 ', value: 'x'.repeat(80) }, { label: '', value: '' }, { value: 42 }],
    at: '2000-01-01T00:00:00.000Z',
  })
  assert.equal(preview.themeMode, 'dark')
  assert.equal(preview.hash.length, 80, 'hash 裁到 80 字')
  assert.equal(preview.charts.length, 1)
  assert.equal(preview.charts[0].w, 523)
  assert.equal(preview.kpis.length, 2)
  assert.equal(preview.kpis[0].label, '订单 合计')
  assert.equal(preview.kpis[0].value.length, 40)
  assert.equal(preview.kpis[1].value, '42')
  assert.notEqual(preview.at, '2000-01-01T00:00:00.000Z', 'at 由服务端盖时间戳')
  assert.equal(normalizePreview({ themeMode: 'neon' }).themeMode, 'light')
  // 累计体积上限：第二张图放不下就丢
  const size = 300_000 - 'data:image/png;base64,'.length
  const bulk = normalizePreview({
    charts: [
      { w: 100, h: 100, image: png(size) },
      { w: 100, h: 100, image: png(size + 1) },
      { w: 100, h: 100, image: png(size) },
      { w: 100, h: 100, image: png(100) },
    ],
  })
  assert.equal(bulk.charts.length, 2, '单图上限含前缀；两张之后累计到 600K，第三张放不下')
  assert.equal(normalizePreview(null).charts.length, 0)
})

test('VibeboardStore：缩略图按看板、按主题各存一份，删看板连带删', async () => {
  const ws = await workspace()
  try {
    const dir = vibeboardHome(ws.dir)
    const store = new VibeboardStore({ dir })
    const vibeboard = await store.saveVibeboard({ htmlPath: '/srv/a/index.html' })
    assert.deepEqual(store.previewMeta(vibeboard.id), {})
    await assert.rejects(store.savePreview('nope', { charts: [] }), /vibeboard not found/)
    await assert.rejects(store.savePreview(vibeboard.id, { kpis: [], charts: [], themeMode: 'dark' }), /empty preview/)

    const saved = await store.savePreview(vibeboard.id, {
      themeMode: 'dark',
      hash: 'abc',
      charts: [{ w: 400, h: 200, image: 'data:image/png;base64,AAAA' }],
      kpis: [{ label: '订单', value: '12' }],
    })
    assert.equal(saved.themeMode, 'dark')
    assert.deepEqual(Object.keys(store.previewMeta(vibeboard.id)), ['dark'])
    assert.equal(store.previewMeta(vibeboard.id).dark.hash, 'abc')
    assert.equal(store.getPreview(vibeboard.id, 'dark').charts.length, 1)
    assert.equal(store.getPreview(vibeboard.id, 'light'), null, '浅色还没拍')
    await store.savePreview(vibeboard.id, { themeMode: 'light', hash: 'abc', kpis: [{ label: '订单', value: '12' }] })
    assert.deepEqual(Object.keys(store.previewMeta(vibeboard.id)).sort(), ['dark', 'light'])
    const persisted = JSON.parse(await readFile(join(dir, 'previews.json'), 'utf8'))
    assert.equal(persisted.version, 1)
    assert.ok(persisted.previews[vibeboard.id].light.at, '落盘到 previews.json，不进 vibeboards.json')

    // 重新打开（模拟宿主重启）：从磁盘恢复；被删掉的看板残留一并清掉
    const reopened = new VibeboardStore({ dir })
    await reopened.previewsReady()
    assert.equal(reopened.getPreview(vibeboard.id, 'dark').kpis[0].label, '订单')
    await reopened.removeVibeboard(vibeboard.id)
    assert.equal(reopened.getPreview(vibeboard.id, 'dark'), null)
    assert.deepEqual(JSON.parse(await readFile(join(dir, 'previews.json'), 'utf8')).previews, {})
    assert.equal(JSON.parse(await readFile(join(dir, 'vibeboards.json'), 'utf8')).vibeboards.length, 0)
  } finally {
    await ws.cleanup()
  }
})

test('vibeboardRuntime：收到拍照请求才采集图表小图与 KPI 文字，坏实例与超预算的图跳过', (t) => {
  const fake = fakeBrowser()
  const nodes = [
    { rect: { width: 523, height: 260 }, instance: { getDataURL: () => 'data:image/png;base64,' + 'B'.repeat(500) } },
    { rect: { width: 0, height: 0 }, instance: { getDataURL: () => 'data:image/png;base64,CCCC' } }, // 隐藏中
    { rect: { width: 300, height: 200 }, instance: { getDataURL: () => { throw new Error('canvas tainted') } } },
    { rect: { width: 300, height: 200 }, instance: { getDataURL: () => 'data:image/jpeg;base64,DDDD' } }, // 不是 PNG
    { rect: { width: 300, height: 200 } }, // 没有 echarts 实例
    { rect: { width: 300, height: 200 }, instance: { getDataURL: () => 'data:image/png;base64,' + 'E'.repeat(700_000) } }, // 超预算
  ]
  for (const node of nodes) node.getBoundingClientRect = () => node.rect
  const kpis = [
    { parts: ['订单 合计', '593'] },
    { parts: ['', '216'] },
  ]
  const kpiNodes = kpis.map((kpi) => ({
    querySelector: (selector) => ({ textContent: selector.includes('label') ? kpi.parts[0] : kpi.parts[1] }),
  }))
  const previous = { echarts: fake.window.echarts, qsa: globalThis.document?.querySelectorAll }
  t.after(() => {
    if (previous.qsa) globalThis.document.querySelectorAll = previous.qsa
  })
  t.after(installBrowser(fake))
  fake.window.echarts = {
    getInstanceByDom: (node) => node.instance || null,
  }
  globalThis.document.querySelectorAll = (selector) => (selector === '[_echarts_instance_]' ? nodes : kpiNodes)
  vibeboardRuntime({ data: {}, theme: {}, themeMode: 'light', assets: ASSETS })
  assert.deepEqual(fake.posted, [READY], '没人要就不拍')

  fake.post({ source: 'dsh-vibeboard', type: 'dsh-vibeboard:preview' })
  const message = fake.posted.at(-1)
  assert.equal(message.type, 'dsh-vibeboard:preview')
  assert.equal(message.themeMode, 'light')
  assert.deepEqual(message.charts, [{ w: 523, h: 260, image: 'data:image/png;base64,' + 'B'.repeat(500) }])
  assert.deepEqual(message.kpis, [{ label: '订单 合计', value: '593' }, { label: '', value: '216' }])

  // 面板点「AI 解读」时单独要一次 KPI 读数（现问现答）：只回读数，不拍图
  fake.post({ source: 'dsh-vibeboard', type: 'dsh-vibeboard:kpis' })
  assert.deepEqual(fake.posted.at(-1), { source: 'dsh-vibeboard', type: 'dsh-vibeboard:kpis', kpis: [{ label: '订单 合计', value: '593' }, { label: '', value: '216' }] })

  // 页面把 API 弄坏也不能连累宿主
  globalThis.document.querySelectorAll = () => {
    throw new Error('blocked')
  }
  const count = fake.posted.length
  fake.post({ source: 'dsh-vibeboard', type: 'dsh-vibeboard:preview' })
  assert.equal(fake.posted.length, count + 1)
  assert.deepEqual(fake.posted.at(-1).charts, [])
  // 读不到卡片也必须回话（回空的）：面板在等这一次，不回就得干等半秒
  fake.post({ source: 'dsh-vibeboard', type: 'dsh-vibeboard:kpis' })
  assert.deepEqual(fake.posted.at(-1), { source: 'dsh-vibeboard', type: 'dsh-vibeboard:kpis', kpis: [] })
})

test('vibeboardRuntime：收到体检请求，回报可见性、视口、页面内容量与图表尺寸', (t) => {
  const fake = fakeBrowser()
  t.after(installBrowser(fake))
  const charts = [{ rect: { width: 400, height: 200 } }, { rect: { width: 0, height: 0 } }]
  for (const node of charts) node.getBoundingClientRect = () => node.rect
  Object.assign(globalThis.document, {
    visibilityState: 'visible',
    body: { innerText: '今日  PV  410', querySelectorAll: () => new Array(5).fill({}) },
    querySelectorAll: (selector) => (selector === '[_echarts_instance_]' ? charts : new Array(5).fill({})),
  })
  vibeboardRuntime({ data: {}, theme: {}, themeMode: 'light', assets: ASSETS })
  fake.post({ source: 'dsh-vibeboard', type: 'dsh-vibeboard:health' })
  assert.deepEqual(fake.posted.at(-1), {
    source: 'dsh-vibeboard', type: 'dsh-vibeboard:health', visibility: 'visible',
    viewport: { width: 0, height: 0 }, text: 7, nodes: 5, charts: 2, smallCharts: 1, frames: -1,
  })
})

test('normalizeKpis：面板带来的 KPI 读数属于不可信输入——只认字符串和数字，裁到 40 字加省略号，最多 12 条，名字取值都空的丢掉', () => {
  assert.deepEqual(normalizeKpis(undefined), [])
  assert.deepEqual(normalizeKpis({ label: '不是数组', value: '1' }), [])
  assert.deepEqual(normalizeKpis([{ label: '总单量', value: 200 }, { label: ' 环比\n ', value: ' +12.5% ' }]), [{ label: '总单量', value: '200' }, { label: '环比', value: '+12.5%' }], '数字转成文字，空白合并')
  assert.deepEqual(normalizeKpis([{ label: '', value: '' }, null, 'x', { label: '只有名字', value: { a: 1 } }]), [{ label: '只有名字', value: '' }], '对象、数组读不出；都空的丢掉')
  const long = normalizeKpis([{ label: '名'.repeat(100), value: '值'.repeat(41) }])[0]
  assert.equal(long.label, '名'.repeat(39) + '…')
  assert.equal(long.value, '值'.repeat(39) + '…')
  assert.equal(normalizeKpis(Array.from({ length: 30 }, (_, at) => ({ label: 'k' + at, value: at }))).length, 12)
})

test('参数声明：数组或对象都能写，名称、类型、默认值不合法都会报错', () => {
  assert.deepEqual(normalizeParams(undefined), [])
  assert.deepEqual(
    normalizeParams([
      { name: 'skus', type: 'list', label: '商品编码', default: 'A1, B2' },
      { name: 'limit' },
      { name: 'day', type: 'date', default: '2026-12-04' },
      { name: 'kw', type: 'text', default: '' },
    ]),
    [
      { name: 'skus', type: 'list', label: '商品编码', default: ['A1', 'B2'] },
      { name: 'limit', type: 'text', label: null, default: null },
      { name: 'day', type: 'date', label: null, default: '2026-12-04' },
      { name: 'kw', type: 'text', label: null, default: null },
    ],
    '没写类型按文本算，默认值按类型规范化，空默认值是 null',
  )
  assert.deepEqual(normalizeParams({ skus: 'list', days: { type: 'number', default: 7 } }), [
    { name: 'skus', type: 'list', label: null, default: null },
    { name: 'days', type: 'number', label: null, default: 7 },
  ])
  assert.throws(() => normalizeParams([{ name: '9x' }]), /invalid parameter name: 9x/)
  assert.throws(() => normalizeParams([{ name: 'a-b' }]), /参数名只能包含/)
  assert.throws(() => normalizeParams([{ name: 'x' }, { name: 'x' }]), /duplicate parameter: x/)
  assert.throws(() => normalizeParams([{ name: 'x', type: 'json' }]), /unknown type for parameter "x"/)
  assert.throws(() => normalizeParams([{ name: 'x', type: 'number', default: 'many' }]), /invalid default for parameter "x"/)
  assert.throws(() => normalizeParams([{ name: 'x', type: 'text', default: 'a\\b' }]), /invalid default for parameter "x"/)
  assert.throws(() => normalizeParams(Array.from({ length: MAX_DATASET_PARAMS + 1 }, (_, i) => ({ name: `p${i}` }))), /at most 16 parameters/)
})

test('参数取值：按声明规范化，没给的用默认值；未知参数与不合法的取值直接报错', () => {
  const declared = normalizeParams([
    { name: 'skus', type: 'list', default: 'A1 A1 , B2' },
    { name: 'days', type: 'number', default: 3 },
    { name: 'kw', type: 'text', label: '关键词' },
    { name: 'day', type: 'date' },
  ])
  const withDefaults = { skus: ['A1', 'B2'], days: 3, kw: null, day: null }
  assert.deepEqual(resolveParamValues(declared, undefined), withDefaults)
  assert.deepEqual(resolveParamValues(declared, {}), withDefaults)
  assert.deepEqual(
    resolveParamValues(declared, { skus: ' X1\nX2，X1；Y3', days: '12.5', kw: "it's", day: '2026-12-04 08:30:00' }),
    { skus: ['X1', 'X2', 'Y3'], days: 12.5, kw: "it's", day: '2026-12-04 08:30:00' },
    '一组值按空白和中英文逗号分号切分、去重',
  )
  assert.deepEqual(resolveParamValues(declared, { skus: '', days: null }), { skus: null, days: null, kw: null, day: null }, '显式传空就是空，不回落默认值')
  assert.deepEqual(resolveParamValues(declared, { skus: ['S1', 'S2', 'S1'] }), { ...withDefaults, skus: ['S1', 'S2'] })
  assert.deepEqual(resolveParamValues([], {}), {}, '没声明参数的脚本：取值对象为空')
  assert.throws(() => resolveParamValues([], { skus: 'S1' }), /unknown parameter: skus/)
  assert.throws(() => resolveParamValues(declared, [{ skus: 'x' }]), /parameter values must be an object/)
  assert.throws(() => resolveParamValues(declared, 'skus=A1'), /parameter values must be an object/)
  assert.throws(() => resolveParamValues(declared, { typo: 1 }), /unknown parameter: typo/)
  assert.throws(() => resolveParamValues(declared, { days: 'abc' }), /parameter "days" must be a number/)
  assert.throws(() => resolveParamValues(declared, { kw: 'a\\b' }), /parameter "kw" must not contain backslashes/)
  assert.throws(() => resolveParamValues(declared, { day: '2026/12/04' }), /parameter "day" must be a date/)
  assert.throws(() => resolveParamValues(declared, { skus: ['x'.repeat(MAX_PARAM_ITEM_LENGTH + 1)] }), /an item of parameter "skus" is too long/)
  assert.throws(() => resolveParamValues(declared, { skus: Array.from({ length: MAX_PARAM_ITEMS + 1 }, (_, i) => `S${i}`) }), /accepts at most 2000 items/)
})

test('renderSql：占位符换成转义好的字面量，空值是 NULL，取值里的关键字不会让只读检查误判', () => {
  const values = { skus: ['X1', 'x2', 'Y3'], kw: "it's lock", n: 12.5, empty: [], none: null, day: '2026-12-04' }
  assert.equal(
    renderSql("select * from t where sku in ({{skus}}) and name = '{{kw}}' and qty > {{ n }} and d = \"{{day}}\"", values),
    "select * from t where sku in ('X1', 'x2', 'Y3') and name = 'it''s lock' and qty > 12.5 and d = \"2026-12-04\"",
    "裸用、带单引号、带双引号三种写法都认；字符串里的引号加倍，外层用的是什么引号就保留什么引号",
  )
  assert.equal(renderSql('select * from t where sku in ({{empty}}) and x = {{none}}', values), 'select * from t where sku in (NULL) and x = NULL')
  assert.equal(renderSql("select * from t where sku in ('{{skus}}')", values), "select * from t where sku in ('X1', 'x2', 'Y3')", '一组值放在引号里写也展开成多个字面量')
  // 占位符只是字符串的一部分（模糊查询）：只转义，不加引号
  assert.equal(renderSql("select * from t where name like '%{{kw}}%' and note = 'it''s {{kw}}'", values), "select * from t where name like '%it''s lock%' and note = 'it''s it''s lock'")
  assert.equal(renderSql('select * from t where name like "%{{kw}}%"', { kw: 'a"b' }), 'select * from t where name like "%a""b%"', '双引号字符串里只加倍双引号')
  assert.throws(() => renderSql("select * from t where name like '%{{skus}}%'", values), /must occupy a whole placeholder: skus/)
  assert.throws(() => renderSql("select * from t where name like '%{{none}}%'", values), /must occupy a whole placeholder: none/)
  // 注释和反引号标识符里的 {{…}} 不是占位符
  assert.equal(
    renderSql("select `we{{ird}}`, '{{kw}}' /* {{nope}} */ -- {{x}}\n, '{{kw}}'", values),
    "select `we{{ird}}`, 'it''s lock' /* {{nope}} */ -- {{x}}\n, 'it''s lock'",
  )
  assert.deepEqual(sqlPlaceholders("a {{x}} b '{{y}}' '%{{z}}%' -- {{c}} /* {{d}} */ `{{e}}`"), new Set(['x', 'y', 'z']))
  assert.deepEqual(sqlPlaceholders('select 1'), new Set())
  assert.deepEqual(sqlPlaceholders("select 'unterminated {{z}}"), new Set(), '没闭合的字符串里不算')
  assert.throws(() => sqlPlaceholders('select {{1bad}}'), /malformed placeholder: \{\{1bad\}\}/)
  assert.throws(() => renderSql('select {{x}}', {}), /could not be resolved: x/)
  assert.throws(() => renderSql('select {{x y}}', { x: 1 }), /malformed placeholder/)
  // 渲染后的 SQL 照常过只读检查：取值在字面量里，不会被当成关键字
  assert.doesNotThrow(() => assertReadonlySql(renderSql("select * from t where name = '{{kw}}'", { kw: 'drop table x; delete from y --' })))
  assert.throws(() => assertReadonlySql(renderSql('delete from {{t}}', { t: 'x' })), /must be read-only/)
})

test('保存前校验：SQL 里的占位符必须有同名参数', () => {
  assert.doesNotThrow(() => assertPlaceholdersDeclared([{ key: 'a', sql: 'select {{x}} n' }], normalizeParams([{ name: 'x' }])))
  assert.throws(() => assertPlaceholdersDeclared([{ key: 'a', sql: 'select {{x}} n' }], []), /undeclared parameter: x/)
  assert.throws(() => assertPlaceholdersDeclared([{ key: 'a', sql: 'select 1' }, { key: 'b', sql: "where d = '{{day}}'" }], normalizeParams([{ name: 'x' }])), /查询 b 的占位符/)
})

test('runDataset 带参数：先把占位符换成字面量再查；取值不合法就一条都不发', async () => {
  const calls = []
  const ds = {
    query: async (id, sql, options) => {
      calls.push({ id, sql, options })
      return { columns: ['n'], rows: [{ n: 1 }] }
    },
  }
  const dataset = {
    id: 'd1',
    connectionId: 'c1',
    maxRows: 100,
    params: normalizeParams([
      { name: 'skus', type: 'list', default: 'A1, A2' },
      { name: 'limit', type: 'number', default: 10 },
    ]),
    queries: [
      { key: 'one', sql: 'select sku from t where sku in ({{skus}}) limit {{limit}}' },
      { key: 'two', sql: "select count(*) n from t where sku in ('{{skus}}') and note = '{{skus}}'" },
    ],
  }
  const withDefaults = await runDataset(ds, dataset)
  assert.deepEqual(withDefaults.params, { skus: ['A1', 'A2'], limit: 10 })
  assert.equal(calls[0].sql, "select sku from t where sku in ('A1', 'A2') limit 10")
  assert.equal(calls[1].sql, "select count(*) n from t where sku in ('A1', 'A2') and note = 'A1', 'A2'", '一组值带引号写也展开成多个字面量')
  assert.ok(calls.every((call) => call.id === 'c1' && call.options.limit === 100 && call.options.source === 'vibeboard'))

  calls.length = 0
  const custom = await runDataset(ds, dataset, { params: { skus: "B'1, B2", limit: 3 } })
  assert.deepEqual(custom.params, { skus: ["B'1", 'B2'], limit: 3 })
  assert.equal(calls[0].sql, "select sku from t where sku in ('B''1', 'B2') limit 3")

  calls.length = 0
  await assert.rejects(runDataset(ds, dataset, { params: { skus: 'C1', nope: 1 } }), /unknown parameter: nope/)
  await assert.rejects(runDataset(ds, dataset, { params: { limit: 'ten' } }), /parameter "limit" must be a number/)
  assert.equal(calls.length, 0, '取值不合法时还没碰数据库就失败')
  assert.deepEqual((await runDataset(ds, { ...dataset, params: undefined })).params, {}, '没声明参数的脚本返回空取值')
})

test('VibeboardStore：取数脚本的参数声明随脚本保存，没传就沿用；读不懂的旧声明当空', async () => {
  const ws = await workspace()
  try {
    const store = new VibeboardStore({ dir: vibeboardHome(ws.dir) })
    const params = [{ name: 'skus', type: 'list', label: '商品编码' }, { name: 'limit', type: 'number', default: 10 }]
    const dataset = await store.saveDataset({
      name: '发货',
      connectionId: 'c1',
      params,
      queries: [{ key: 'a', sql: 'select * from t where sku in ({{skus}}) limit {{limit}}' }],
    })
    assert.deepEqual(dataset.params, [
      { name: 'skus', type: 'list', label: '商品编码', default: null },
      { name: 'limit', type: 'number', label: null, default: 10 },
    ])
    const kept = await store.saveDataset({ id: dataset.id, connectionId: 'c1', queries: [{ key: 'a', sql: "select * from t where sku in ('{{skus}}') limit {{limit}}" }] })
    assert.deepEqual(kept.params, dataset.params, '只换 SQL 时沿用原来的参数声明')
    await assert.rejects(store.saveDataset({ id: dataset.id, connectionId: 'c1', queries: [{ key: 'a', sql: 'select * from t where d = {{day}}' }] }), /undeclared parameter: day/)
    const cleared = await store.saveDataset({ id: dataset.id, connectionId: 'c1', params: [], queries: [{ key: 'a', sql: 'select 1' }] })
    assert.deepEqual(cleared.params, [], '显式传空数组是清掉参数')
    const reopened = new VibeboardStore({ dir: vibeboardHome(ws.dir) })
    await reopened.ready()
    assert.deepEqual(reopened.getDataset(dataset.id).params, [])

    const file = join(vibeboardHome(ws.dir), 'vibeboards.json')
    const raw = JSON.parse(await readFile(file, 'utf8'))
    raw.datasets.push(
      { ...cleared, id: 'legacy-1', params: 'nope' },
      { ...cleared, id: 'legacy-2', params: [{ name: 'skus', type: 'list' }, { name: 'bad type' }] },
      { ...cleared, id: 'legacy-3', params: [{ name: 'skus', type: 'list' }] },
    )
    await writeFile(file, JSON.stringify(raw))
    const legacy = new VibeboardStore({ dir: vibeboardHome(ws.dir) })
    await legacy.ready()
    assert.deepEqual(legacy.getDataset('legacy-1').params, [], '旧版本写的数据没有 params 字段或写坏了：当空，不影响打开')
    assert.deepEqual(legacy.getDataset('legacy-2').params, [])
    assert.deepEqual(legacy.getDataset('legacy-3').params, [{ name: 'skus', type: 'list', label: null, default: null }])
  } finally {
    await ws.cleanup()
  }
})

test('vibeboardRuntime：页面用 DSH_VIBEBOARD.query 传参数取值重新取数，数据回来时兑现 Promise', async (t) => {
  // 单独打开的文件（离线快照）：父窗口就是自己，查询直接拒绝，不往任何地方发消息
  const offline = fakeBrowser()
  offline.window.parent = offline.window
  const restoreOffline = installBrowser(offline)
  vibeboardRuntime({ data: {}, params: { skus: ['A1'] }, meta: { dataset: { params: [{ name: 'skus', type: 'list' }] } }, assets: ASSETS })
  const offlineApi = offline.window.DSH_VIBEBOARD
  assert.deepEqual(offlineApi.params, { skus: ['A1'] }, '初始载荷里的参数取值')
  await assert.rejects(offlineApi.query({ skus: 'B1' }), /queries are unavailable outside the dashboard panel/)
  restoreOffline()

  const fake = fakeBrowser()
  t.after(installBrowser(fake))
  vibeboardRuntime({
    data: { sales: { rows: [1] } },
    meta: { vibeboardId: 'v1', dataset: { id: 'd1', name: '发货', queries: ['sales'], params: [{ name: 'skus', type: 'list' }] } },
    ranAt: 'T0',
    params: { skus: ['A1'] },
    assets: ASSETS,
  })
  const api = fake.window.DSH_VIBEBOARD
  assert.deepEqual(api.meta.dataset.params, [{ name: 'skus', type: 'list' }], '页面能从 meta.dataset 读到参数声明（做输入框的标签、类型）')
  const seen = []
  api.onData((data, state) => seen.push([data, state.ranAt, state.params]))
  assert.deepEqual(seen[0][2], { skus: ['A1'] })

  const pending = api.query({ skus: 'B1, B2', day: '2026-12-04' })
  assert.deepEqual(fake.posted, [
    READY,
    { source: 'dsh-vibeboard', type: 'dsh-vibeboard:query', id: 1, params: { skus: 'B1, B2', day: '2026-12-04' } },
  ], '查询请求发给父窗口，带递增的 id')
  fake.post({ type: 'dsh-vibeboard:data', queryId: 1, data: { sales: { rows: [2, 3] } }, errors: [], ranAt: 'T1', elapsedMs: 5, params: { skus: ['B1', 'B2'], day: '2026-12-04' } })
  assert.deepEqual(await pending, { sales: { rows: [2, 3] } }, 'Promise 兑现成新数据')
  assert.equal(api.ranAt, 'T1')
  assert.deepEqual(api.params, { skus: ['B1', 'B2'], day: '2026-12-04' }, '规范化后的取值回到页面')
  assert.equal(seen.length, 2, 'onData 照常通知')

  // 宿主回失败：页面状态不变，只有那次 Promise 拒绝
  const failed = api.query({ skus: 'C1' })
  fake.post({ type: 'dsh-vibeboard:data', queryId: 2, error: '未知参数：skus' })
  await assert.rejects(failed, /未知参数：skus/)
  assert.equal(api.ranAt, 'T1')
  assert.equal(seen.length, 2)

  // 对不上号的 queryId（页面重载前的旧回复）当普通数据推送给页面
  fake.post({ type: 'dsh-vibeboard:data', queryId: 99, data: { sales: { rows: [4] } }, ranAt: 'T2' })
  assert.equal(api.ranAt, 'T2')
  assert.equal(seen.length, 3)

  // 宿主一直不回应：60 秒后超时拒绝（这里把定时器换成手动的）
  const realTimers = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout }
  let fire = null
  globalThis.setTimeout = (fn) => {
    fire = fn
    return 1
  }
  globalThis.clearTimeout = () => {}
  const stalled = api.query({ skus: 'D1' })
  globalThis.setTimeout = realTimers.setTimeout
  globalThis.clearTimeout = realTimers.clearTimeout
  assert.equal(typeof fire, 'function')
  fire()
  await assert.rejects(stalled, /the host did not answer in time/)
})

test('保存前校验：多条查询里的占位符一次列全；只有一个时文案不变', () => {
  const queries = [
    { key: 'by_sku', sql: "SELECT * FROM t WHERE sku IN ({{skus}}) AND d = '{{day}}'" },
    { key: 'trend', sql: 'SELECT {{skus}}, {{region}} -- {{commented}}' },
    { key: 'ok', sql: 'SELECT 1' },
  ]
  assert.throws(
    () => assertPlaceholdersDeclared(queries, [{ name: 'region', type: 'text' }]),
    (error) =>
      error.message ===
      '查询 by_sku 的占位符 {{skus}}、{{day}}；查询 trend 的占位符 {{skus}} 没有声明对应的参数 / undeclared parameters: skus, day',
  )
  assert.throws(() => assertPlaceholdersDeclared([{ key: 'a', sql: 'SELECT {{x}}' }], []), /undeclared parameter: x$/)
  assert.doesNotThrow(() => assertPlaceholdersDeclared(queries, ['skus', 'day', 'region'].map((name) => ({ name, type: 'text' }))))
})

test('pageQueryParams：认 DSH_VIBEBOARD.query({ 参数名: 取值 }) 的对象字面量；注释里的、认不出的写法不算', () => {
  const page = (script) => `<html><body><script>${script}</script></body></html>`
  assert.deepEqual(pageQueryParams(page('const app = DSH_VIBEBOARD; app.query({ skus: box.value })')), ['skus'], '页面里起了别名也能认')
  assert.deepEqual(pageQueryParams(page('DSH_VIBEBOARD.query({ skus: "a", days: 7 }, onDone)')), ['days', 'skus'])
  assert.deepEqual(pageQueryParams(page("V.query({ 'day': d })")), ['day'], '带引号的键')
  assert.deepEqual(pageQueryParams(page('// V.query({ old: 1 })\n/* V.query({ legacy: 1 }) */ V.query(values)')), [], '注释里的和传变量的不算')
  assert.deepEqual(pageQueryParams(page('V.query({ filter: { skus: 1 } })')), [], '嵌套对象认不出，跳过')
  assert.deepEqual(pageQueryParams('<script src="https://cdn.example.com/x.js"></script>'), [], '外链脚本不扫')
  assert.deepEqual(inspectHtml(page('V.query({ skus: 1 })')).queryParams, ['skus'], '发布检查跟着 inspectHtml 带出去')
})
