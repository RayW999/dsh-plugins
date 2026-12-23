/**
 * dsh-coupons 冒烟（0.2.0 代理形态）：不依赖 DSH 进程。
 * 桩一个查券服务端（真实 http 服务器，API 形状与 /Users/jensen/Projects/coupons 一致），
 * 覆盖：面板动作全部转发（status/logs/login/unbind/settings/欢迎语/qr.svg）、
 * 服务端 401/业务错误透传、宿主路由注册与同源校验。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'

const { API_ROUTE, apply, Config, DEFAULT_SERVER_URL } = await import('../lib/index.js')

/* ── 桩 webServer（照 AGENTS.md 的冒烟形态） ─────────────────────────── */

function makeCtx(services = {}) {
  const disposers = []
  const ctx = {
    disposed: false,
    effects: [],
    routes: new Map(),
    get(key) {
      if (key in services) return services[key]
      throw new Error(`cannot get service "${key}"`)
    },
    effect(setup, name) {
      ctx.effects.push(name)
      disposers.push(setup())
    },
    inject(deps, cb) {
      if (deps.every((key) => key in services)) {
        const child = { ...ctx, get: (key) => services[key] }
        cb(child)
      }
    },
    dispose() {
      ctx.disposed = true
      for (const disposer of disposers.reverse()) disposer?.()
    },
  }
  return ctx
}

function makeWebServer() {
  const exact = new Map()
  return {
    exact,
    register({ kind, path, handler }) {
      assert.equal(kind, 'exact')
      exact.set(path, handler)
      return () => exact.delete(path)
    },
    async dispatch(path, req, res) {
      const handler = exact.get(path)
      if (!handler) {
        res.writeHead(404)
        res.end('no route')
        return
      }
      await handler(req, res)
    },
  }
}

/* ── 桩查券服务端（与 coupons 项目 server.js 同形） ─────────────────── */

function closeServer(server) {
  return new Promise((resolve) => {
    server.closeIdleConnections?.()
    server.close(() => {
      server.closeAllConnections?.()
      resolve()
    })
  })
}

async function makeCouponsStub({ token = 'tok_panel' } = {}) {
  const calls = []
  const server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      calls.push({ method: req.method, path: req.url, auth: req.headers.authorization, body })
      const json = (code, payload) => {
        res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify(payload))
      }
      if (req.headers.authorization !== `Bearer ${token}`) return json(401, { ok: false, error: '未授权（缺少或错误的 Admin Token）' })
      if (req.method === 'GET' && req.url.startsWith('/api/status')) {
        return json(200, { ok: true, status: { bots: [{ botId: 'bot-a@im.bot', account: { userId: 'u1', username: 'alice', displayName: 'Alice' }, identity: { baseUrl: 'http://stub', boundAt: 1 }, monitor: { running: true, polls: 3 }, runtime: { inbound: 1, outbound: 2, knownUsers: 1 }, settings: { welcomeText: '你好' } }], logins: [], channelVersion: 'x' } })
      }
      if (req.method === 'GET' && req.url.startsWith('/api/logs')) {
        return json(200, { ok: true, logs: [{ level: 'info', text: 'stub log' }] })
      }
      if (req.method === 'GET' && req.url.startsWith('/api/me')) {
        return json(200, { ok: true, accounts: [{ userId: 'u1', username: 'alice', displayName: 'Alice' }] })
      }
      if (req.method === 'GET' && req.url.startsWith('/api/admin/recommend')) {
        return json(200, { ok: true, items: [{ title: '纸巾', platform: 'taobao', afterPrice: 3.2, price: 11.25, couponDenom: 4, volume: 1000, rebatePoints: 2, tpwd: '￥abc￥' }] })
      }
      if (req.method === 'POST' && req.url === '/api/admin/search') {
        const parsed = JSON.parse(body || '{}')
        return json(200, { ok: true, items: [{ title: `搜到${parsed.keyword}`, platform: 'taobao', userId: parsed.userId }] })
      }
      if (req.method === 'GET' && req.url.startsWith('/api/admin/overview')) {
        return json(200, {
          ok: true,
          points: 70,
          summary: { redeemable: 70, pending: 410, received: 560, redeemed: 900 },
          orders: [{ id: 't1', title: '测试商品', img: '', price: 88, rebatePoints: 880, stage: '可兑换', tone: 'ok', payTime: '2026-12-16T00:00:00.000Z' }],
        })
      }
      const botAction = req.url.match(/^\/api\/bots\/([^/]+)\/(unbind|settings|welcome\/resend)$/)
      if (req.method === 'POST' && botAction) {
        const botId = decodeURIComponent(botAction[1])
        if (botAction[2] === 'unbind') return json(200, { ok: true, status: { bots: [], logins: [] } })
        if (botAction[2] === 'welcome/resend') return json(200, { ok: true, result: { ok: true, sent: true } })
        const parsed = JSON.parse(body || '{}')
        return json(200, { ok: true, status: { bots: [{ botId, settings: { welcomeText: parsed.welcomeText } }], logins: [] } })
      }
      return json(404, { ok: false, error: 'no route' })
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return { server, calls, port: server.address().port }
}

/* ── 工具：起真实 http 前端 ─────────────────────────────────────────── */

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}

function request(port, method, path, { body, headers } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, method, path, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, agent: false },
      (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          resolve({ status: res.statusCode, text, headers: res.headers })
        })
      },
    )
    req.on('error', reject)
    if (body) req.write(typeof body === 'string' ? body : JSON.stringify(body))
    req.end()
  })
}

function api(port, action, extra = {}, headers = {}) {
  return request(port, 'POST', API_ROUTE, { body: { action, ...extra }, headers })
}

/* ── 面板挂载 ───────────────────────────────────────────────────────── */

async function mountPanel(couponsPort, { token = 'tok_panel', config } = {}) {
  const webServer = makeWebServer()
  const ctx = makeCtx({ webServer })
  apply(ctx, config ?? { serverUrl: `http://127.0.0.1:${couponsPort}`, adminToken: token })
  const host = http.createServer((req, res) => {
    const url = req.url.split('?')[0]
    void webServer.dispatch(url, req, res).catch(() => {
      res.writeHead(500)
      res.end()
    })
  })
  const port = await listen(host)
  return { ctx, webServer, host, port }
}

test('Config：默认 serverUrl、token 校验', () => {
  const defaults = Config['~standard'].validate(null).value
  assert.equal(defaults.serverUrl, DEFAULT_SERVER_URL)
  assert.equal(Config['~standard'].validate({ adminToken: '  abc  ' }).value.adminToken, 'abc')
  assert.ok(Config['~standard'].validate({ serverUrl: 'ftp://x' }).issues.length > 0)
})

test('面板动作全部转发到服务端（status/logs/info/bot 管理）', async (t) => {
  const stub = await makeCouponsStub()
  t.after(() => closeServer(stub.server))
  const panel = await mountPanel(stub.port)
  t.after(() => { panel.ctx.dispose(); return new Promise((r) => panel.host.close(r)) })

  const bodyOf = (res) => JSON.parse(res.text)
  const status = bodyOf(await api(panel.port, 'status'))
  assert.equal(status.status.bots[0].runtime.inbound, 1)
  assert.equal(status.status.bots[0].account.username, 'alice')
  assert.equal(stub.calls.at(-1).auth, 'Bearer tok_panel')

  const logs = bodyOf(await api(panel.port, 'logs'))
  assert.equal(logs.logs[0].text, 'stub log')

  const overview = bodyOf(await api(panel.port, 'overview', { userId: 'u1' }))
  assert.equal(overview.summary.redeemable, 70)
  assert.equal(overview.orders[0].title, '测试商品')
  assert.ok(stub.calls.some((c) => c.path === '/api/admin/overview?userId=u1'), '按 userId 拉取积分与订单')

  const recommend = bodyOf(await api(panel.port, 'recommend'))
  assert.equal(recommend.items[0].title, '纸巾')
  assert.ok(stub.calls.some((c) => c.path === '/api/admin/recommend'), '拉取首页好物推荐')

  const search = bodyOf(await api(panel.port, 'search', { userId: 'u1', keyword: '纸巾' }))
  assert.equal(search.items[0].title, '搜到纸巾')
  const searchCall = stub.calls.find((c) => c.path === '/api/admin/search')
  assert.ok(searchCall, '转发插件顶栏搜索')
  assert.deepEqual(JSON.parse(searchCall.body), { userId: 'u1', keyword: '纸巾' })

  const info = bodyOf(await api(panel.port, 'info'))
  assert.equal(info.bindUrl, `http://127.0.0.1:${stub.port}/`)

  const unbind = bodyOf(await api(panel.port, 'bot/unbind', { botId: 'bot-a@im.bot' }))
  assert.deepEqual(unbind.status.bots, [])
  assert.ok(stub.calls.some((c) => c.path === `/api/bots/${encodeURIComponent('bot-a@im.bot')}/unbind`), '按 botId 解绑')

  const save = bodyOf(await api(panel.port, 'bot/settings', { botId: 'bot-a@im.bot', welcomeText: '新欢迎语' }))
  assert.equal(save.status.bots[0].settings.welcomeText, '新欢迎语')

  const resend = bodyOf(await api(panel.port, 'bot/welcome/resend', { botId: 'bot-a@im.bot' }))
  assert.equal(resend.sent.ok, true)

  const missing = bodyOf(await api(panel.port, 'bot/unbind', {}))
  assert.equal(missing.ok, false)
  assert.match(missing.error, /botId/)

  assert.ok(stub.calls.some((c) => c.path.startsWith('/api/status')), 'ping/status 已发出')
})

test('服务端 401 / 业务错误透传给面板', async (t) => {
  const stub = await makeCouponsStub({ token: 'right' })
  t.after(() => closeServer(stub.server))
  const panel = await mountPanel(stub.port, { token: 'wrong' })
  t.after(() => { panel.ctx.dispose(); return new Promise((r) => panel.host.close(r)) })

  const res = await api(panel.port, 'status')
  assert.equal(res.status, 200)
  const payload = JSON.parse(res.text)
  assert.equal(payload.ok, false)
  assert.match(payload.error, /未授权/)
  panel.ctx.dispose()
})

test('服务端不可达时报错不炸宿主', async (t) => {
  const panel = await mountPanel(1 /* 保留端口，必然连接失败 */, { token: 'tok' })
  t.after(() => { panel.ctx.dispose(); return new Promise((r) => panel.host.close(r)) })
  const res = await api(panel.port, 'status')
  const payload = JSON.parse(res.text)
  assert.equal(payload.ok, false)
  assert.match(payload.error, /连不上服务端/)
  panel.ctx.dispose()
})

test('同源校验：跨 Origin 拒绝', async (t) => {
  const stub = await makeCouponsStub()
  t.after(() => closeServer(stub.server))
  const panel = await mountPanel(stub.port)
  t.after(() => { panel.ctx.dispose(); return new Promise((r) => panel.host.close(r)) })
  const res = await api(panel.port, 'status', {}, { Origin: 'https://evil.example' })
  assert.equal(JSON.parse(res.text).ok, false)
  panel.ctx.dispose()
})
