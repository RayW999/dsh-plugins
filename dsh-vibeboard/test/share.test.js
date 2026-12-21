/**
 * dsh-vibeboard 公网分享（lib/share.js 与 index.js 的分享动作）的冒烟测试：不依赖 DSH 进程。
 *
 * - ShareStore 的存取与持久化；parseSharePath 的守门；取数限频
 * - plugin.apply 注册的分享路由（真实 http 服务器）：外壳页 / 看板页面 / 取数，
 *   公网视图不带看板记录、取数脚本、连接、页面路径与原始报错
 * - 属主动作 share-create / share-list / share-revoke 与公网网关（`publicMount` 服务）的配合；删看板连带撤销
 * - 助手工具 vibeboard_share
 *
 * 替身与 plugin.test.js 保持一致，这里只带分享用得到的部分。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import plugin, { API_ROUTE, buildToolDefinitions, createVibeboardService, dispatch } from '../lib/index.js'
import { PUBLIC_ERROR_TEXT } from '../lib/store.js'
import {
  GATEWAY_SERVICE,
  SHARE_ROUTE_PREFIX,
  ShareStore,
  createShareLimiter,
  isReservedShareSlug,
  parseSharePath,
  renderShellPage,
  shareSlugOf,
} from '../lib/share.js'

// ── 替身与辅助 ────────────────────────────────────────────────────────────

async function workspace() {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-vibeboard-share-'))
  return {
    dir,
    async write(relative, content) {
      const path = join(dir, relative)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, content, 'utf8')
      return path
    },
    cleanup: () => rm(dir, { recursive: true, force: true }),
  }
}

function rows(count) {
  return Array.from({ length: count }, (_, index) => ({ id: index + 1, city: ['北京', '上海'][index % 2], amount: (index + 1) * 10 }))
}

const CONNECTIONS = [{ id: 'c-demo', name: '示例库', kind: 'sqlite', readOnly: true, demo: true }]

/** 「数据源」服务的最小替身：answers 按 SQL 精确映射，`'*'` 是兜底答案；值是 Error 时查询抛错。 */
function fakeDatasource(home, { answers = {} } = {}) {
  const calls = []
  return {
    home,
    calls,
    config: { maxRows: 200 },
    ready: async () => {},
    connections: async () => CONNECTIONS,
    sessionState: async () => ({ selectedIds: ['c-demo'] }),
    markActivity: () => {},
    query: async (id, sql, options = {}) => {
      calls.push({ id, sql, options })
      const answer = answers[sql] ?? answers['*']
      if (!answer) throw new Error(`unexpected query: ${sql}`)
      if (answer instanceof Error) throw answer
      const limit = Number.isInteger(options.limit) ? options.limit : Infinity
      return { columns: Object.keys(answer.rows[0] ?? {}), rows: answer.rows.slice(0, limit), rowCount: answer.rows.length, truncated: answer.rows.length > limit, elapsedMs: 1 }
    },
  }
}

/** 公网网关（`publicMount` 服务）替身：记录调用，mount 幂等；slug 规则照真网关（显式固定、重名加 -2）。 */
function fakeGateway({ state = 'online' } = {}) {
  const mounts = new Map()
  const calls = []
  const slugTaken = (slug, exceptKey) => slug !== '' && [...mounts.values()].some((item) => item.key !== exceptKey && item.slug === slug)
  return {
    mounts,
    calls,
    list: () => [...mounts.values()],
    status: (key) => mounts.get(key),
    mount(input) {
      calls.push(['mount', input])
      const existing = mounts.get(input.key)
      const explicit = typeof input.slug === 'string' && input.slug.trim() !== ''
      const pinned = explicit ? true : existing ? existing.slugPinned === true : false
      let slug = explicit ? input.slug : pinned && existing ? existing.slug : String(input.label || '').replace(/\s+/g, '-')
      if (slugTaken(slug, input.key)) {
        let n = 2
        while (slugTaken(`${slug}-${n}`, input.key)) n += 1
        slug = `${slug}-${n}`
      }
      const token = existing ? existing.token : 'M'.repeat(24)
      const info = { key: input.key, prefix: input.prefix, label: input.label, slug, slugPinned: pinned, token, url: `https://relay.example/12345678/${encodeURIComponent(slug || '')}/`, localUrl: `http://127.0.0.1:63000/s/${token}/`, state, reason: '' }
      mounts.set(input.key, info)
      return info
    },
    unmount(key) {
      calls.push(['unmount', key])
      return mounts.delete(key)
    },
  }
}

/** Cordis 上下文替身：依赖到齐才触发 inject 回调，并记录注册结果。 */
function createContext({ services = {} } = {}) {
  const cleanups = []
  const routes = new Map()
  const child = {
    effect(fn) {
      const dispose = fn()
      const run = typeof dispose === 'function' ? dispose : () => {}
      cleanups.push(run)
      return run
    },
    tools: { register: () => () => {} },
    skills: { register: () => () => {} },
  }
  const ctx = {
    get: (name) => services[name],
    effect: (fn) => child.effect(fn),
    inject(names, callback) {
      if (names.every((name) => Object.hasOwn(services, name))) callback(child)
      return child
    },
    dispose() {
      for (const run of cleanups.reverse()) run()
    },
  }
  services.webServer = {
    register(route) {
      const key = `${route.kind} ${route.path}`
      routes.set(key, route)
      return () => routes.delete(key)
    },
    getOrigin: () => services.webServer.origin ?? '',
  }
  child.webServer = services.webServer
  return { ctx, routes }
}

/** 真实 http 服务器：exact → 最长前缀（与宿主 webServer 的匹配顺序一致）。 */
async function serveAll(routes) {
  const exact = new Map()
  const prefixes = []
  for (const route of routes.values()) {
    if (route.kind === 'exact') exact.set(route.path, route)
    else prefixes.push(route)
  }
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://stub').pathname
    const route =
      exact.get(path) ??
      prefixes.filter((item) => path === item.path || path.startsWith(`${item.path}/`)).sort((a, b) => b.path.length - a.path.length)[0]
    if (!route) {
      res.writeHead(404, { 'Content-Type': 'text/plain' })
      res.end('not found')
      return
    }
    Promise.resolve()
      .then(() => route.handler(req, res))
      .catch((error) => {
        res.writeHead(500, { 'Content-Type': 'text/plain' })
        res.end(`handler crashed: ${error?.stack ?? error}`)
      })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => {
      server.closeAllConnections?.()
      server.close(resolve)
    }),
  }
}

/** 一张接了运行时的页面（不带 ECharts，省得每次都内联一兆的库）。 */
const PAGE = `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>销售看板</title></head>
<body>
  <h1 id="title">销售看板</h1>
  <script>
    const app = DSH_VIBEBOARD;
    document.getElementById('title').textContent = app.meta.name;
    app.onData((data, state) => { window.__rows = data.orders.rowCount; window.__elapsed = state.elapsedMs; });
  </script>
</body>
</html>`

/**
 * 起一套完整的插件：plugin.apply + 真实 http 服务器，并发布一张绑了取数脚本的看板。
 * 所有操作都走插件自己的 HTTP API，共用同一个服务实例与存储。
 */
async function setup({ gateway = null, answers = {} } = {}) {
  const ws = await workspace()
  await ws.write('pages/sales/index.html', PAGE)
  const ds = fakeDatasource(ws.dir, { answers })
  const services = { datasource: ds, sessions: { get: () => ({ header: { cwd: ws.dir } }) } }
  if (gateway) services[GATEWAY_SERVICE] = gateway
  const harness = createContext({ services })
  plugin.apply(harness.ctx)
  const http = await serveAll(harness.routes)
  services.webServer.origin = http.url
  const api = async (body) => {
    const response = await fetch(http.url + API_ROUTE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return response.json()
  }
  const post = (url, body, headers = {}) =>
    fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })
  return {
    ws,
    ds,
    http,
    api,
    post,
    publish: (dataset) => api({ action: 'vibeboard-save', path: 'pages/sales/index.html', dataset, sessionId: 's1' }),
    cleanup: async () => {
      await http.close()
      harness.ctx.dispose()
      await ws.cleanup()
    },
  }
}

const ORDERS = { name: '订单', queries: [{ key: 'orders', sql: 'select * from orders' }] }

// ── 存储与纯函数 ────────────────────────────────────────────────────────────

test('ShareStore：创建 / 更新 / 访问计数 / 持久化；token 不可猜且格式固定', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-vibeboard-share-'))
  try {
    const store = new ShareStore({ dir })
    await store.ready()
    const share = await store.create({
      vibeboardId: 'v1',
      name: '销售看板',
      theme: { '--dsw-alias-bg-base': '#0d111c', bad: 'x', '--bad;}body{x:url(javascript:': 'y', '--too-long': 'z'.repeat(201) },
      themeMode: 'dark',
    })
    assert.match(share.token, /^[A-Za-z0-9_-]{24}$/, '24 字符 base64url（144 位随机）')
    assert.equal(share.themeMode, 'dark')
    assert.deepEqual(share.theme, { '--dsw-alias-bg-base': '#0d111c' }, '只留合法的主题 token')
    assert.equal(store.getByToken(share.token).id, share.id)
    assert.equal(store.getByToken('../etc/passwd'), null)
    assert.deepEqual(store.listByVibeboard('v1').map((item) => item.id), [share.id])
    assert.deepEqual(store.listByVibeboard('v2'), [])

    const updated = await store.update(share.id, { themeMode: 'light', name: '销售看板（新）' })
    assert.equal(updated.themeMode, 'light')
    assert.equal(updated.name, '销售看板（新）')
    assert.deepEqual(updated.theme, share.theme, '没传 theme 就保持原值')
    const rethemed = await store.update(share.id, { theme: { '--dsw-alias-bg-base': '#fff' } })
    assert.deepEqual(rethemed.theme, { '--dsw-alias-bg-base': '#fff' })

    store.touch(share.id)
    store.touch(share.id)
    await store.flush()

    // 重新加载：文件里什么都有
    const again = new ShareStore({ dir })
    await again.ready()
    assert.equal(again.get(share.id).hits, 2)
    assert.equal(again.get(share.id).name, '销售看板（新）')
    assert.equal((await again.remove(share.id)).id, share.id)
    assert.equal(again.get(share.id), null)
    assert.equal(await again.remove(share.id), null)
    assert.deepEqual(JSON.parse(await readFile(join(dir, 'shares.json'), 'utf8')).shares, [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('parseSharePath：只认 <token>、<token>/、<token>/doc、<token>/data', () => {
  const token = 'T'.repeat(24)
  const base = `${SHARE_ROUTE_PREFIX}/${token}`
  assert.deepEqual(parseSharePath(base), { token, view: '' })
  assert.deepEqual(parseSharePath(`${base}/`), { token, view: '' }, '有没有结尾斜杠都打得开')
  assert.deepEqual(parseSharePath(`${base}/doc`), { token, view: 'doc' })
  assert.deepEqual(parseSharePath(`${base}/data`), { token, view: 'data' })
  for (const bad of [
    SHARE_ROUTE_PREFIX,
    `${SHARE_ROUTE_PREFIX}/`,
    `${SHARE_ROUTE_PREFIX}/short`,
    `${SHARE_ROUTE_PREFIX}/${token}/doc/x`,
    `${SHARE_ROUTE_PREFIX}/${token}/api`,
    `${SHARE_ROUTE_PREFIX}/${token}/data/`,
    `${SHARE_ROUTE_PREFIX}/${token}%2Fdoc`,
    `/dsh-vibeboard/api`,
    `/dsh-vibeboard/sharex/${token}`,
    `/api/dsh-vibeboard/share/${token}`,
    undefined,
    42,
  ]) {
    assert.equal(parseSharePath(bad), null, String(bad))
  }
})

test('createShareLimiter：同组参数并发只跑一次、冷却窗内回上次结果、超出预算回 429', async () => {
  const limiter = createShareLimiter({ cooldownMs: 200, budget: 2, windowMs: 10_000 })
  let runs = 0
  const task = async () => {
    runs += 1
    await new Promise((resolve) => setTimeout(resolve, 20))
    return { runs }
  }
  const [first, second] = await Promise.all([limiter.run('s1', 'k1', task), limiter.run('s1', 'k1', task)])
  assert.equal(runs, 1, '同 key 并发只跑一次')
  assert.equal(first.runs, 1)
  assert.equal(second.runs, 1)
  assert.equal((await limiter.run('s1', 'k1', task)).runs, 1, '冷却窗内回上次结果，不占预算')
  await limiter.run('s1', 'k2', task)
  assert.equal(runs, 2, '换一组参数才再跑')
  await assert.rejects(limiter.run('s1', 'k3', task), (error) => error?.status === 429)
  assert.equal(runs, 2, '超预算不查库')
  await limiter.run('s2', 'k3', task)
  assert.equal(runs, 3, '预算按分享分开算')
})

test('外壳页：init 里的 </script> 不会截断脚本；序列化后的脚本是合法 JS', () => {
  const html = renderShellPage({
    name: '</script><script>alert(1)</script>',
    vibeboardId: 'v1',
    theme: { '--dsw-alias-bg-base': '#fff;} body{background:url(javascript:alert(1))' },
    themeMode: 'dark',
    params: { city: '北京' },
    queries: ['orders'],
    refreshSeconds: 60,
  })
  assert.equal(html.split('<script').length - 1, 2, '只有 init 与 runtime 两个脚本标签')
  assert.doesNotMatch(html, /<script>alert\(1\)/)
  const scripts = [...html.matchAll(/<script data-dsh-vibeboard-share="(init|runtime)">([\s\S]*?)<\/script>/g)]
  assert.deepEqual(scripts.map((match) => match[1]), ['init', 'runtime'])
  // 只是编译不执行：序列化后的脚本能被解析成合法函数体
  assert.doesNotThrow(() => new Function(scripts[0][2]))
  assert.doesNotThrow(() => new Function(`return (${scripts[1][2].replace(/;\s*$/, '')})`))
  assert.match(html, /<html lang="zh-CN" data-dsh-theme="dark">/)
  assert.match(html, /<iframe id="board" title="&lt;\/script&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;" sandbox="allow-scripts"><\/iframe>/)
  assert.doesNotMatch(html, /javascript:alert/, '背景色只认显然是颜色值的写法')
  assert.match(html, /name="robots" content="noindex, nofollow"/)
})

// ── 路由与动作 ──────────────────────────────────────────────────────────────

test('公网分享：凭 token 只能打开这一张看板；响应不带看板记录 / 脚本 / 连接 / 路径', async (t) => {
  const gateway = fakeGateway()
  const app = await setup({ gateway, answers: { 'select * from orders': { rows: rows(3) } } })
  t.after(app.cleanup)
  const { vibeboard } = await app.publish(ORDERS)

  // 幂等：第一次没带主题，第二次带主题 → 同一条分享，主题补上
  const first = await app.api({ action: 'share-create', id: vibeboard.id })
  const { share } = await app.api({ action: 'share-create', id: vibeboard.id, theme: { '--dsw-alias-bg-base': '#0d111c' }, themeMode: 'dark' })
  assert.equal(share.id, first.share.id)
  assert.equal(first.share.hasTheme, false)
  assert.equal(share.hasTheme, true)
  assert.match(share.token, /^[A-Za-z0-9_-]{24}$/)
  assert.equal(share.path, `${SHARE_ROUTE_PREFIX}/${share.token}/`)
  assert.equal(share.state, 'online')
  assert.equal(share.url, `https://relay.example/12345678/${encodeURIComponent(share.name)}/`, '有网关：给出带看板名的公网地址')
  assert.equal('tokenUrl' in share, false, '只给好记链接，不再带固定链接')
  assert.equal(share.localUrl, `http://127.0.0.1:63000/s/${'M'.repeat(24)}/`, '网关有直连地址时优先用它')
  const local = `${app.http.url}${share.path}` // 插件自己的地址：反向代理 / 公网挂载最终打到的就是它
  const mountKey = `dsh-vibeboard:share:${share.id}`
  assert.deepEqual(gateway.calls.at(-1), ['mount', { key: mountKey, prefix: `${SHARE_ROUTE_PREFIX}/${share.token}`, label: vibeboard.name }])

  // 外壳页
  const shell = await fetch(local)
  assert.equal(shell.status, 200)
  assert.match(shell.headers.get('content-type'), /text\/html; charset=utf-8/)
  for (const [header, expected] of [
    ['cache-control', 'no-store'],
    ['x-content-type-options', 'nosniff'],
    ['referrer-policy', 'no-referrer'],
    ['x-robots-tag', 'noindex, nofollow'],
    ['x-frame-options', 'DENY'],
  ]) {
    assert.equal(shell.headers.get(header), expected, header)
  }
  const shellHtml = await shell.text()
  assert.match(shellHtml, /<iframe id="board"[^>]* sandbox="allow-scripts"><\/iframe>/)
  assert.match(shellHtml, /"themeMode":"dark"/)
  assert.match(shellHtml, /"queries":\["orders"\]/, '外壳知道这张看板能不能取数')
  assert.doesNotMatch(shellHtml, /index\.html|c-demo|select \*|htmlPath|connectionId/)
  // 没有结尾斜杠的地址同样打得开
  assert.equal((await fetch(`${app.http.url}${share.path}`.slice(0, -1))).status, 200)
  const head = await fetch(local, { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(await head.text(), '', 'HEAD 没有响应体')

  // 看板页面
  const doc = await fetch(`${local}doc`)
  assert.equal(doc.status, 200)
  const docHtml = await doc.text()
  assert.match(docHtml, /window\.DSH_VIBEBOARD/, '运行时照常注入')
  assert.match(docHtml, /"queries":\["orders"\]/, '数据键保留')
  assert.match(docHtml, /"rowCount":3/, '页面带着首屏数据')
  assert.doesNotMatch(docHtml, /"name":"订单"/, '取数脚本名称不出公网')
  assert.doesNotMatch(docHtml, /select \* from orders|c-demo|pages\/sales|sales\/index\.html|htmlPath|connectionId/)

  // 取数
  const before = app.ds.calls.length
  const data = await app.post(`${local}data`, {})
  assert.equal(data.status, 200)
  assert.match(data.headers.get('content-type'), /application\/json/)
  const payload = await data.json()
  assert.deepEqual(Object.keys(payload).sort(), ['data', 'elapsedMs', 'errors', 'ok', 'params', 'ranAt'])
  assert.equal(payload.ok, true)
  assert.equal(payload.data.orders.rowCount, 3)
  assert.deepEqual(payload.errors, [])
  assert.deepEqual(payload.params, {})
  assert.ok(Number.isFinite(Date.parse(payload.ranAt)))
  assert.ok(!JSON.stringify(payload).includes('select'), '响应里没有 SQL')

  // 拒绝的请求形状
  assert.equal((await fetch(`${local}data`)).status, 405, '取数只收 POST')
  assert.equal((await fetch(`${local}data`, { method: 'POST', body: 'a=b' })).status, 415, '必须是 JSON')
  assert.equal((await app.post(`${local}data`, {}, { origin: 'https://evil.example' })).status, 403, '跨源请求拒绝')
  assert.equal((await app.post(`${local}data`, '{bad json')).status, 400)
  assert.equal((await app.post(`${local}`, {})).status, 405, '页面只收 GET/HEAD')
  assert.equal((await fetch(`${local}api`)).status, 404)
  assert.equal((await fetch(`${app.http.url}${SHARE_ROUTE_PREFIX}`)).status, 404)
  assert.equal((await fetch(`${app.http.url}${SHARE_ROUTE_PREFIX}/not-a-token`)).status, 404)
  assert.equal((await fetch(`${app.http.url}${SHARE_ROUTE_PREFIX}/${'x'.repeat(24)}/doc`)).status, 404)
  assert.equal(app.ds.calls.length, before, '被拒绝的请求一次库都没查')

  // 列表与访问计数
  const { shares } = await app.api({ action: 'share-list' })
  assert.equal(shares.length, 1)
  assert.equal(shares[0].hits, 5, '外壳页、HEAD、页面、取数各算一次')
  const overview = await app.api({ action: 'overview' })
  assert.equal(overview.shares.length, 1, '总览带上公网链接')

  // 撤销：链接立刻失效，网关侧也摘掉
  assert.equal((await app.api({ action: 'share-revoke', id: share.id })).ok, true)
  assert.deepEqual(gateway.calls.at(-1), ['unmount', mountKey])
  assert.equal((await fetch(local)).status, 404)
  assert.equal((await fetch(`${local}doc`)).status, 404)
  assert.equal((await app.post(`${local}data`, {})).status, 404)
  assert.equal((await app.api({ action: 'share-list' })).shares.length, 0)
  const gone = await fetch(`${local}doc`)
  assert.equal(gone.status, 404)
  assert.match(await gone.text(), /链接已失效/)
})

test('链接名称的清洗与保留名：空白折成 -、中文保留、最多 64 个码点、保留名不认', () => {
  assert.equal(shareSlugOf(' TokenBank 运营洞察 '), 'TokenBank-运营洞察')
  assert.equal(shareSlugOf('a/b   c'), 'a-b-c')
  assert.equal(shareSlugOf('报表（2026）'), '报表（2026）')
  assert.equal(shareSlugOf(''), '')
  assert.equal(shareSlugOf('///'), '')
  assert.equal(shareSlugOf('---'), '')
  assert.equal([...shareSlugOf('x'.repeat(100))].length, 64)
  assert.equal(shareSlugOf(42), '', '不是字符串一律算空')
  for (const slug of ['api', 'assets', 'favicon.ico', 'robots.txt', 'dsh-remote-host', '.git', '_next']) assert.equal(isReservedShareSlug(slug), true, slug)
  for (const slug of ['', 'dashboard', '我的看板', 'api-docs']) assert.equal(isReservedShareSlug(slug), false, slug)
})

test('公网分享：改链接名称——固定新名称并随链接变化；重名 / 保留名 / 空名 / 被抢先都拒绝', async (t) => {
  const gateway = fakeGateway()
  const app = await setup({ gateway, answers: { 'select * from orders': { rows: rows(1) } } })
  t.after(app.cleanup)
  const { vibeboard } = await app.publish(ORDERS)
  const { share } = await app.api({ action: 'share-create', id: vibeboard.id })
  const mountKey = `dsh-vibeboard:share:${share.id}`
  assert.equal(share.slug, '销售看板', '没改过：链接名称取自看板名')
  assert.equal(share.urlBase, 'https://relay.example/12345678/')
  assert.equal(share.url, `https://relay.example/12345678/${encodeURIComponent('销售看板')}/`)

  // 别的插件挂出去的公网页面占着「设计图」：同一个网关里所有挂载共用一个名字空间
  gateway.mount({ key: 'dsh-vibedraw:share:x', prefix: '/dsh-vibedraw/share/x', label: '设计图' })

  const mountCount = () => gateway.calls.filter(([op]) => op === 'mount').length
  const mountsBefore = mountCount()
  const taken = await app.api({ action: 'share-rename', id: share.id, slug: '设计图' })
  assert.equal(taken.ok, false)
  assert.match(taken.error, /已被其它页面占用/)
  assert.equal(mountCount(), mountsBefore, '重名时连挂都不挂')
  assert.equal((await app.api({ action: 'share-list' })).shares[0].slug, '销售看板', '链接名称没被改掉')

  const mountsBeforeBad = mountCount()
  for (const slug of ['', '   ', '---', 'api', 'dsh-remote', '_private']) {
    const bad = await app.api({ action: 'share-rename', id: share.id, slug })
    assert.equal(bad.ok, false, JSON.stringify(slug))
    assert.ok(bad.error && bad.error.length > 0)
  }
  assert.match((await app.api({ action: 'share-rename', id: share.id, slug: '' })).error, /不能为空/)
  assert.match((await app.api({ action: 'share-rename', id: share.id, slug: 'api' })).error, /保留名/)
  assert.equal(mountCount(), mountsBeforeBad, '名字不合法时也没碰网关')

  // 改成新名字：空白折成 -，地址随之变化，网关记的是显式名称
  const renamed = await app.api({ action: 'share-rename', id: share.id, slug: ' TokenBank 运营洞察 ' })
  assert.equal(renamed.ok, true)
  assert.equal(renamed.share.slug, 'TokenBank-运营洞察')
  assert.equal(renamed.share.urlBase, 'https://relay.example/12345678/')
  assert.equal(renamed.share.url, `https://relay.example/12345678/${encodeURIComponent('TokenBank-运营洞察')}/`)
  assert.deepEqual(gateway.calls.filter(([op, input]) => op === 'mount' && input.slug === 'TokenBank-运营洞察').at(-1), [
    'mount',
    { key: mountKey, prefix: `${SHARE_ROUTE_PREFIX}/${share.token}`, label: vibeboard.name, slug: 'TokenBank-运营洞察' },
  ])

  // 之后总览补挂（不带 slug）不会把名称改回看板名——显式名称被网关固定住
  assert.equal((await app.api({ action: 'share-list' })).shares[0].slug, 'TokenBank-运营洞察')
  // 看板改名、同步主题之后链接仍是改过的名称
  await app.api({ action: 'vibeboard-save', id: vibeboard.id, name: '订单看板（新）' })
  const synced = await app.api({ action: 'share-create', id: vibeboard.id })
  assert.equal(synced.share.name, '订单看板（新）')
  assert.equal(synced.share.slug, 'TokenBank-运营洞察')
  assert.equal(synced.share.url, `https://relay.example/12345678/${encodeURIComponent('TokenBank-运营洞察')}/`)
  // 改成自己现在的名字不算重名
  assert.equal((await app.api({ action: 'share-rename', id: share.id, slug: 'TokenBank-运营洞察' })).ok, true)

  // 查重和挂载之间被别的挂载抢先（list 还是旧的）：网关把名字改成 xxx-2，改回去并报错
  gateway.list = () => []
  gateway.mount({ key: 'other:race', prefix: '/other/race', label: '热门' })
  const raced = await app.api({ action: 'share-rename', id: share.id, slug: '热门' })
  assert.equal(raced.ok, false)
  assert.match(raced.error, /已被占用/)
  assert.equal(gateway.mounts.get(mountKey).slug, 'TokenBank-运营洞察', '没改成就把原名称挂回去')
  // 分享不存在
  assert.equal((await app.api({ action: 'share-rename', id: 'nope', slug: 'x' })).ok, false)
})

test('公网分享：改链接名称——没装网关或网关太旧时明确拒绝，不破坏现有链接', async (t) => {
  // 旧网关：mount 只认 key/prefix/label，返回里没有 slug
  const legacy = {
    mounts: new Map(),
    calls: [],
    mount(input) {
      this.calls.push(input)
      const info = { key: input.key, prefix: input.prefix, label: input.label, token: 'L'.repeat(24), url: 'https://legacy.example/s/' + 'L'.repeat(24) + '/', localUrl: '', state: 'online', reason: '' }
      this.mounts.set(input.key, info)
      return info
    },
    unmount(key) { return this.mounts.delete(key) },
  }
  const app = await setup({ gateway: legacy, answers: { 'select * from orders': { rows: rows(1) } } })
  t.after(app.cleanup)
  const { vibeboard } = await app.publish(ORDERS)
  const { share } = await app.api({ action: 'share-create', id: vibeboard.id })
  assert.equal(share.slug, '', '旧网关不报链接名称')
  const mountsBefore = legacy.calls.length
  const old = await app.api({ action: 'share-rename', id: share.id, slug: '新名字' })
  assert.equal(old.ok, false)
  assert.match(old.error, /版本过旧/)
  assert.equal(legacy.calls.length, mountsBefore + 1, '只试挂一次，不摘链接')
  assert.equal(legacy.mounts.size, 1, '原来的挂载还在')

  const bare = await setup({ answers: { 'select * from orders': { rows: rows(1) } } })
  t.after(bare.cleanup)
  const plainBoard = await bare.publish(ORDERS)
  const local = await bare.api({ action: 'share-create', id: plainBoard.vibeboard.id })
  const none = await bare.api({ action: 'share-rename', id: local.share.id, slug: '新名字' })
  assert.equal(none.ok, false)
  assert.match(none.error, /没有可用的公网网关/)
})

test('公网分享：查询失败的原始报错不出公网，统一成固定文案', async (t) => {
  const app = await setup({ answers: { 'select * from orders': new Error('connect ECONNREFUSED 10.0.0.5 user=prod_admin db=warehouse') } })
  t.after(app.cleanup)
  const { vibeboard } = await app.publish(ORDERS)
  const { share } = await app.api({ action: 'share-create', id: vibeboard.id })
  const payload = await (await app.post(`${share.localUrl}data`, {})).json()
  assert.deepEqual(payload.errors, [{ key: 'orders', error: PUBLIC_ERROR_TEXT }])
  const text = JSON.stringify(payload)
  assert.ok(!text.includes('ECONNREFUSED') && !text.includes('prod_admin') && !text.includes('warehouse'))
  const docHtml = await (await fetch(`${share.localUrl}doc`)).text()
  assert.match(docHtml, /"errors":\[\{"key":"orders","error":"查询失败 \/ query failed"\}\]/)
  assert.doesNotMatch(docHtml, /ECONNREFUSED|prod_admin/)
})

test('公网分享：页面传参只接受脚本声明过的参数；非法取值回 400 且不查库', async (t) => {
  const app = await setup({ answers: { '*': { rows: rows(2) } } })
  t.after(app.cleanup)
  const { vibeboard } = await app.publish({
    name: '订单',
    queries: [{ key: 'orders', sql: "select * from orders where city = '{{city}}'" }],
    params: [{ name: 'city', type: 'text', label: '城市', default: '北京' }],
  })
  const { share } = await app.api({ action: 'share-create', id: vibeboard.id })

  const defaults = await (await app.post(`${share.localUrl}data`, {})).json()
  assert.deepEqual(defaults.params, { city: '北京' }, '不传参用脚本里的默认值')
  assert.equal(app.ds.calls.at(-1).sql, "select * from orders where city = '北京'")
  const changed = await (await app.post(`${share.localUrl}data`, { params: { city: '上海' } })).json()
  assert.deepEqual(changed.params, { city: '上海' })
  assert.equal(app.ds.calls.at(-1).sql, "select * from orders where city = '上海'")

  const before = app.ds.calls.length
  for (const params of [{ nope: 'x' }, { city: { $ne: 1 } }, { city: ['a', 'b'] }, '北京', 42]) {
    const response = await app.post(`${share.localUrl}data`, { params })
    assert.equal(response.status, 400, JSON.stringify(params))
    assert.equal((await response.json()).ok, false)
  }
  assert.equal(app.ds.calls.length, before, '非法取值一次库都没查')
  // 外壳页的初始参数 = 脚本默认值
  const shellHtml = await (await fetch(share.localUrl)).text()
  assert.match(shellHtml, /"params":\{"city":"北京"\}/)
})

test('删看板连带撤销分享；总览每次补挂，网关重启后链接自动恢复', async (t) => {
  const gateway = fakeGateway()
  const app = await setup({ gateway, answers: { '*': { rows: rows(1) } } })
  t.after(app.cleanup)
  const { vibeboard } = await app.publish(ORDERS)
  const { share } = await app.api({ action: 'share-create', id: vibeboard.id })
  const mountKey = `dsh-vibeboard:share:${share.id}`

  // 网关重启：挂载表空了；下一次总览把它补回来（面板每 20 秒拉一次）
  gateway.mounts.clear()
  assert.equal(gateway.mounts.size, 0)
  await app.api({ action: 'overview' })
  assert.equal(gateway.mounts.get(mountKey).prefix, `${SHARE_ROUTE_PREFIX}/${share.token}`)

  await app.api({ action: 'vibeboard-remove', id: vibeboard.id })
  assert.deepEqual(gateway.calls.at(-1), ['unmount', mountKey], '删看板先摘链接')
  assert.equal(gateway.mounts.size, 0)
  assert.deepEqual((await app.api({ action: 'share-list' })).shares, [])
  assert.equal((await fetch(`${app.http.url}${share.path}`)).status, 404)
  assert.equal((await app.api({ action: 'overview' })).shares.length, 0)
})

test('没有公网网关：分享照样可用，只有本机地址', async (t) => {
  const app = await setup({ answers: { '*': { rows: rows(1) } } })
  t.after(app.cleanup)
  const { vibeboard } = await app.publish(ORDERS)
  const { share } = await app.api({ action: 'share-create', id: vibeboard.id })
  assert.equal(share.state, 'none')
  assert.equal(share.url, '')
  assert.match(share.localUrl, /^http:\/\/127\.0\.0\.1:\d+\/dsh-vibeboard\/share\/[A-Za-z0-9_-]{24}\/$/)
  assert.equal((await (await app.post(`${share.localUrl}data`, {})).json()).data.orders.rowCount, 1)
})

test('插件刚启动、看板库还没加载：share-list / overview 不能把存在的分享当成「看板已删」清掉', async (t) => {
  const gateway = fakeGateway()
  const app = await setup({ gateway, answers: { '*': { rows: rows(1) } } })
  t.after(app.cleanup)
  const { vibeboard } = await app.publish(ORDERS)
  const { share } = await app.api({ action: 'share-create', id: vibeboard.id })
  await app.api({ action: 'share-list' })
  const unmounts = gateway.calls.filter(([op]) => op === 'unmount').length

  // 全新的 service 对象、同一份数据目录：模拟宿主重启或插件重载后，第一个到达的请求就是 share-list。
  const fresh = () => createVibeboardService({ getDatasource: () => app.ds, dshHome: app.ds.home, getGateway: () => gateway })
  const listed = await dispatch(fresh(), { action: 'share-list' })
  assert.equal(listed.shares.length, 1, '分享还在')
  assert.equal(listed.shares[0].id, share.id)
  assert.equal((await dispatch(fresh(), { action: 'overview' })).shares.length, 1)
  assert.equal(gateway.calls.filter(([op]) => op === 'unmount').length, unmounts, '没有摘链接')
  assert.equal(gateway.mounts.size, 1)

  // 看板真被删了（库里查不到）才清理分享。
  const store = await (await createVibeboardService({ getDatasource: () => app.ds, dshHome: app.ds.home })).ready()
  await store.removeVibeboard(vibeboard.id)
  assert.deepEqual((await dispatch(fresh(), { action: 'share-list' })).shares, [])
  assert.equal(gateway.mounts.size, 0)
})

test('分享主题与明暗模式成对：换模式不带主题就改用回退色，带主题才覆盖，都不带就保持', async (t) => {
  const app = await setup()
  t.after(app.cleanup)
  const { vibeboard } = await app.api({ action: 'vibeboard-save', path: 'pages/sales/index.html', sessionId: 's1' })
  const readTheme = async () => {
    const { shares } = await app.api({ action: 'share-list' })
    return shares[0]
  }
  await app.api({ action: 'share-create', id: vibeboard.id, themeMode: 'light', theme: { '--dsw-alias-bg-base': '#ffffff', '--dsw-alias-label-primary': '#111111' } })
  assert.equal((await readTheme()).hasTheme, true)
  assert.match(await (await fetch((await readTheme()).localUrl)).text(), /html\{background-color:#ffffff\}/)

  // 只换模式、不带主题：浅色 token 不能带进深色模式，外壳改用深色回退色
  await app.api({ action: 'share-create', id: vibeboard.id, themeMode: 'dark' })
  assert.equal((await readTheme()).hasTheme, false)
  assert.match(await (await fetch((await readTheme()).localUrl)).text(), /html\{background-color:#0d111c\}/)

  // 带主题就按带来的覆盖
  await app.api({ action: 'share-create', id: vibeboard.id, themeMode: 'dark', theme: { '--dsw-alias-bg-base': '#101820' } })
  assert.equal((await readTheme()).hasTheme, true)
  assert.match(await (await fetch((await readTheme()).localUrl)).text(), /html\{background-color:#101820\}/)

  // 都不带：保持现状
  await app.api({ action: 'share-create', id: vibeboard.id })
  assert.equal((await readTheme()).hasTheme, true)
  assert.match(await (await fetch((await readTheme()).localUrl)).text(), /html\{background-color:#101820\}/)
})

test('静态看板（没绑取数脚本）也能分享：外壳不自动刷新，取数回空数据', async (t) => {
  const app = await setup()
  t.after(app.cleanup)
  const { vibeboard } = await app.api({ action: 'vibeboard-save', path: 'pages/sales/index.html', sessionId: 's1' })
  const { share } = await app.api({ action: 'share-create', id: vibeboard.id })
  const shellHtml = await (await fetch(share.localUrl)).text()
  assert.match(shellHtml, /"queries":null,"refreshSeconds":0/)
  const payload = await (await app.post(`${share.localUrl}data`, {})).json()
  assert.deepEqual(payload.data, {})
  assert.deepEqual(payload.errors, [])
})

// ── 助手工具 ────────────────────────────────────────────────────────────────

test('助手工具 vibeboard_share：开链接 / 列表 / 撤销；输出可无损序列化', async () => {
  const ws = await workspace()
  try {
    await ws.write('pages/sales/index.html', PAGE)
    const ds = fakeDatasource(ws.dir, { answers: { '*': { rows: rows(1) } } })
    const gateway = fakeGateway()
    const service = createVibeboardService({
      getDatasource: () => ds,
      dshHome: ws.dir,
      getGateway: () => gateway,
      getOrigin: () => 'http://127.0.0.1:62624',
    })
    const tools = Object.fromEntries(
      buildToolDefinitions(service, { cwdOf: () => ws.dir })
        .map((tool) => [tool.name, tool]),
    )
    const exec = { agent: { session: { id: 's1', header: { cwd: ws.dir } } } }
    const run = (name, args) => tools[name].execute(args, exec)
    const published = await dispatch(service, { action: 'vibeboard-save', path: join(ws.dir, 'pages/sales/index.html'), dataset: ORDERS }, { agent: true, cwdOf: () => ws.dir })

    const opened = await run('vibeboard_share', { id: published.vibeboard.id })
    assert.match(opened.summary, /^已为「.+」开启公网链接：https:\/\/relay\.example\/12345678\/\S+\/$/)
    assert.equal(opened.share.state, 'online')
    assert.doesNotThrow(() => JSON.parse(JSON.stringify(opened)))

    const listed = await run('vibeboard_share', { action: 'list' })
    assert.equal(listed.shares.length, 1)
    assert.match(listed.summary, /^已有 1 条公网链接：/)

    const renamed = await run('vibeboard_share', { action: 'rename', id: published.vibeboard.id, slug: '我的销售看板' })
    assert.match(renamed.summary, /^已把「.+」的公网链接名称改成「我的销售看板」：/)
    assert.equal(renamed.share.slug, '我的销售看板')
    assert.doesNotThrow(() => JSON.parse(JSON.stringify(renamed)))
    const noSlug = await run('vibeboard_share', { action: 'rename', id: published.vibeboard.id })
    assert.ok(noSlug.error)
    assert.match(noSlug.summary, /需要新的链接名称/)

    const closed = await run('vibeboard_share', { action: 'close', id: published.vibeboard.id })
    assert.match(closed.summary, /^已撤销「.+」的公网链接。$/)
    assert.equal(gateway.mounts.size, 0)
    assert.equal((await run('vibeboard_share', { action: 'list' })).shares.length, 0)

    const missing = await run('vibeboard_share', { action: 'close', id: published.vibeboard.id })
    assert.match(missing.summary, /没有公网链接/)
    assert.ok(missing.error)
    const unknown = await run('vibeboard_share', { id: 'nope' })
    assert.match(unknown.summary, /看板不存在/)
  } finally {
    await ws.cleanup()
  }
})
