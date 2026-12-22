/**
 * dsh-tokenbank smoke test — no DSH process required.
 *
 * 1. lib/tb.js against a stub token-bank portal: register returns
 *    Set-Cookie + access_key, session endpoints require the cookie,
 *    recharge create sends pay_channel=wechat + qrcode fetches the WeChat
 *    Native QR SVG, /v1/models lists gateway models.
 * 2. lib/index.js dispatch with stub ctx: register captures the session
 *    token into the identity credential record, me/deposits ride it,
 *    low-balance action, config validation.
 * 3. HTTP route handler: same-origin guard + action envelope over a real
 *    http server.
 * 4. wordcoin leaderboard: dispatch passthrough against the stub portal,
 *    plus the client-side TradeLeaderboardPanel rendered in pure Node
 *    (stub React with a minimal hooks runtime — rows, highlight, pinned
 *    row, empty hint, tab switching, TradeSubModal footer slot).
 */
import { createServer } from 'node:http'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { __dispatchForTests, Config } from '../lib/index.js'
import * as tb from '../lib/tb.js'

const PORT = 18317 + (Number(process.env.SMOKE_PORT_OFFSET)||0)
const BASE = `http://127.0.0.1:${PORT}`

/* ── stub token-bank portal ──────────────────────────────────────────── */

const validSession = 'sess-token-abc123'
// 支付网关二维码 SVG 的形状(qrcode-generator 输出 + 网关补的 shape-rendering)
const QR_SVG = '<svg shape-rendering="crispEdges" version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"  preserveAspectRatio="xMinYMin meet"><rect width="100%" height="100%" fill="white" cx="0" cy="0"/><path d="M0,0l4,0 0,4 -4,0 0,-4z M8,0l4,0 0,4 -4,0 0,-4z" stroke="transparent" fill="black"/></svg>'
const buyRequests = [] // 收到的 /wordcoin/buy 请求体,用于断言线上字段
const feedbackBodies = [] // 收到的 /feedback 请求体
let feedbackRateLimited = false // 置 true 时桩返回 429(冷却中)
let portalCatalog = null // 非 null 时覆盖桩的 /api/portal/models 目录(会员标签用例)
let gatewayModelIds = null // 非 null 时覆盖桩的 /v1/models
const seenCookies = []
const pairState = { code: '', confirmed: false, consumed: false }
// 排行榜夹具(门户桩路由与 client 面板段共用):金额 nanoUSD,展示 2 位小数
const leaderboardQueries = []
const lbEntry = (rank, name, extra) => Object.assign({
  rank, name, avatar_url: '', avatar_color: rank % 8,
  volume_nano_usd: Math.round((61 - rank) * 1e9), buy_nano_usd: Math.round((61 - rank) * 0.6e9),
  sell_nano_usd: Math.round((61 - rank) * 0.4e9), trades: rank, is_me: false,
}, extra || {})
const lbBoard = (period, entries, me, extra) => Object.assign({
  period, enabled: true,
  generated_at_ms: Date.UTC(2026, 11, 3, 1, 30), period_start_ms: Date.UTC(2026, 10, 30, 16, 0),
  next_reset_ms: period === 'week' ? Date.UTC(2026, 11, 7, 16, 0) : null, // 周榜:下周一 00:00 北京时间
  total_qualified: entries.length, size: 50, entries, me,
}, extra || {})
const lbMe = (rank, volume, buy, sell, trades) => ({
  rank, qualified: true, on_board: false,
  volume_nano_usd: Math.round(volume * 1e9), buy_nano_usd: Math.round(buy * 1e9),
  sell_nano_usd: Math.round(sell * 1e9), trades,
})
// 周榜:60 人有成交、只下发前 50 行,「我」排 #73 在榜外;总榜:8 行,「我」在榜内第 2 名
const leaderboardFixtures = {
  week: lbBoard('week',
    Array.from({ length: 50 }, (_, i) => lbEntry(i + 1, `user-${i + 1}`, i === 0 ? { avatar_url: 'https://cdn.example/a.png' } : null)),
    lbMe(73, 1.23, 1.0, 0.23, 5), { total_qualified: 60 }),
  all: lbBoard('all',
    Array.from({ length: 8 }, (_, i) => lbEntry(i + 1, `user-${i + 1}`, i === 1 ? { name: 'me', is_me: true } : null)),
    Object.assign(lbMe(2, 9.5, 6, 3.5, 2), { on_board: true })),
}
const portal = createServer((req, res) => {
  const url = new URL(req.url, BASE)
  const respond = (code, data) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ code, message: code === 0 ? 'ok' : 'bad', data }))
  }
  const cookie = (req.headers.cookie ?? '').match(/tb_portal_session=([^;]+)/)?.[1] ?? ''

  if (req.method === 'POST' && url.pathname === '/api/portal/register') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      const parsed = JSON.parse(body)
      assert.equal(parsed.email, 'a@b.c')
      seenCookies.push('register')
      res.setHeader('Set-Cookie', `tb_portal_session=${validSession}; Path=/; HttpOnly`)
      respond(0, {
        user: { id: 1, email: parsed.email },
        access_key: 'sk-signup-key',
        session_expires_ms: 7 * 24 * 3600 * 1000,
      })
    })
    return
  }
  // 配对登录：申请配对码 → 轮询（首次 pending，服务端确认后 confirmed 且只下发一次）
  if (req.method === 'POST' && url.pathname === '/api/portal/login/pair') {
    pairState.code = 'a'.repeat(64)
    pairState.confirmed = false
    respond(0, { code: pairState.code, expires_in: 300 })
    return
  }
  if (req.method === 'GET' && url.pathname === '/api/portal/login/pair') {
    if (url.searchParams.get('code') !== pairState.code || pairState.consumed) { respond(0, { status: 'unknown' }); return }
    if (!pairState.confirmed) { respond(0, { status: 'pending' }); return }
    pairState.consumed = true
    respond(0, { status: 'confirmed', session_token: validSession, session_expires_ms: 3_600_000 })
    return
  }
  if (url.pathname === '/api/portal/me') {
    if (cookie !== validSession) { respond(401100, null); return }
    respond(0, {
      user: { id: 1, email: 'a@b.c' },
      account: { balance_nano_usd: 5_000_000_000, total_earned_nano_usd: 1_000_000_000, total_spent_nano_usd: 0 },
      deposit_count: 1, active_key_count: 2, deposit_rate_micros: 500_000,
    })
    return
  }
  if (url.pathname === '/api/portal/deposits' && req.method === 'GET') {
    if (cookie !== validSession) { respond(401100, null); return }
    // sk-configured-bigmodel 的掩码 = 'sk-c' + '…' + 'odel'
    respond(0, { deposits: [{ id: 10, masked_key: 'sk-c…odel', status: 'active' }] })
    return
  }
  if (url.pathname === '/api/portal/groups' && req.method === 'GET') {
    if (cookie !== validSession) { respond(401100, null); return }
    respond(0, { groups: [{ id: 'g1', name: 'BigModel' }, { id: 'g2', name: 'Other' }] })
    return
  }
  if (url.pathname === '/api/portal/promo/summary' && req.method === 'GET') {
    if (cookie !== validSession) { respond(401100, null); return }
    respond(0, { ref_code: 'vzau', reward_nano_usd: 2_000_000_000, total_referrals: 3, total_reward_nano_usd: 6_000_000_000 })
    return
  }
  if (url.pathname === '/api/portal/deposits' && req.method === 'POST') {
    if (cookie !== validSession) { respond(401100, null); return }
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => respond(0, { accepted: JSON.parse(body).keys.length }))
    return
  }
  if (url.pathname === '/api/portal/deposits/validate' && req.method === 'POST') {
    if (cookie !== validSession) { respond(401100, null); return }
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      const parsed = JSON.parse(body)
      // 第一个 Key 探活失败,其余 passed
      respond(0, {
        group_id: parsed.group_id,
        model: 'probe-model',
        results: parsed.keys.map((k, i) => ({
          key_index: i + 1, masked_key: '***', outcome: k === 'k1' ? 'failed' : 'passed',
          model: 'probe-model', protocol: 'openai', latency_ms: 12,
          reason: k === 'k1' ? 'invalid_credential' : null,
        })),
      })
    })
    return
  }
  if (url.pathname === '/api/portal/recharge/orders' && req.method === 'POST') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      if (cookie !== validSession) { respond(401100, null); return }
      const parsed = JSON.parse(body)
      // 插件固定微信扫码:服务端按 pay_channel 选支付方式(缺省为支付宝),这里只认微信单
      if (!parsed || parsed.cny_fen !== 10000 || parsed.pay_channel !== 'wechat') { respond(400100, null); return }
      respond(0, { order_no: 'ORD-1', status: 'pending', cny_fen: 10000 })
    })
    return
  }
  if (url.pathname === '/api/portal/recharge/orders/ORD-1/qrcode') {
    // 服务端代理支付网关生成微信 Native 付款二维码(需门户会话)
    if (cookie !== validSession) { respond(401100, null); return }
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' })
    res.end(QR_SVG)
    return
  }
  if (url.pathname === '/api/portal/recharge/orders/ORD-1') {
    respond(0, { order_no: 'ORD-1', status: 'paid', cny_fen: 10000 })
    return
  }
  if (url.pathname === '/api/portal/models') {
    respond(0, portalCatalog || [
      { group_id: 1, group_name: 'BigModel', protocol: 'anthropic-messages', models: [
        { id: 'glm-5.3-flash', display_name: 'GLM-5.3-Flash', input: ['text','image'],
          reasoning_efforts: { off: null, low: 'low', high: 'high' }, context_window: 1000000, max_tokens: 131072 },
        { id: 'glm-5.3', display_name: 'GLM-5.3', input: ['text'],
          reasoning_efforts: { off: null, low: 'low', high: 'high' }, context_window: 204800, max_tokens: 131072 },
      ] },
    ])
    return
  }
  if (url.pathname === '/v1/models') {
    if (req.headers.authorization !== 'Bearer sk-signup-key') {
      res.writeHead(401).end('{}'); return
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: (gatewayModelIds || ['glm-5.3-flash', 'glm-5.3', 'no-cred-model']).map((id) => ({ id })) }))
    return
  }
  if (url.pathname === '/api/portal/wordcoin/market') {
    if (cookie !== validSession) { respond(401100, null); return }
    respond(0, {
      quote_micros: 907842, price_nano_usd_per_wc: 1101681,
      bucket_start_ms: Date.now(), capped: false, reused_prev: false,
      next_bucket_start_ms: Date.now() + 60000, snapshot_interval_ms: 60000,
      price_today_open_quote_micros: 880500, price_today_high_quote_micros: 880000, price_today_low_quote_micros: 907000,
      price_formula_base_nano_usd: 0, price_formula_avg_nano_usd: 0,
      stats: { total_tokens: 0, total_cost_nano_usd: 0, priced_requests: 0 },
      trading: { enabled: true, calibrated: true, sample_ok: true, sample_gate_pass: true, par_mode: false, min_calib_tokens: 0, priced_required: 0, min_sell_quote_micros: 0, max_sell_quote_micros: 0 },
      history: [{ bucket_start_ms: Date.now() - 60000, quote_micros: 910000, price_nano_usd_per_wc: 1098901, reused_prev: false, capped: false }],
    })
    return
  }
  if (url.pathname === '/api/portal/wordcoin/account') {
    if (cookie !== validSession) { respond(401100, null); return }
    respond(0, {
      balance_nano_wc: 20_998_300_000_000, total_bought_nano_wc: 133_994_960_000_000,
      total_sold_nano_wc: 112_996_660_000_000, realized_pnl_nano_usd: 1_870_000_000,
      quote_micros: 907842, price_nano_usd_per_wc: 1101681,
      avg_buy_price_nano_usd_per_wc: 1_101_700, pnl_nano_wc: 24_060_000_000, pnl_percent_micros: 1100,
      pnl_nano_usd: 24_060_000, limits: { max_buy_nano_usd: 5_000_000_000, par_mode: false, trading_open: true, buy_open: true },
    })
    return
  }
  if (url.pathname === '/api/portal/wordcoin/ledger') {
    if (cookie !== validSession) { respond(401100, null); return }
    respond(0, {
      entries: [{ id: 1, kind: 'wc_buy', amount_nano_wc: 1e12, balance_after_nano_wc: 21e12, quote_micros: 907842, price_nano_usd_per_wc: 1101681, usd_leg_nano_usd: 1_101_681_000, fee_micros: 0, note: '', created_at_ms: Date.now() }],
      total: 1, page: Number(url.searchParams.get('page')) || 1, page_size: Number(url.searchParams.get('page_size')) || 20,
    })
    return
  }
  if (url.pathname === '/api/portal/wordcoin/buy' && req.method === 'POST') {
    const buyBodies = buyRequests
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      if (cookie !== validSession) { respond(401100, null); return }
      const parsed = JSON.parse(body)
      buyBodies.push(parsed)
      respond(0, { debited_nano_usd: parsed.amount_nano_usd, credited_nano_wc: 1e12, quote_micros: 907842, price_nano_usd_per_wc: 1101681, usd_balance_after_nano_usd: 3_898_319_000, wc_balance_after_nano_wc: 21e12, request_id: 'r1' })
    })
    return
  }
  if (url.pathname === '/api/portal/feedback' && req.method === 'POST') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      if (cookie !== validSession) { respond(401100, null); return }
      const parsed = JSON.parse(body)
      feedbackBodies.push(parsed)
      if (feedbackRateLimited) { respond(429000, null); return }
      respond(0, { type: parsed.type, created_at_ms: Date.now() })
    })
    return
  }
  if (url.pathname === '/api/portal/wordcoin/sell' && req.method === 'POST') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      if (cookie !== validSession) { respond(401100, null); return }
      respond(0, { sold_nano_wc: 1e12, gross_nano_usd: 1_101_681_000, fee_nano_usd: 1_832_000, net_nano_usd: 1_101_681_000 - 1_832_000, fee_micros: 20000, quote_micros: 907842, price_nano_usd_per_wc: 1101681, par_mode_applied: false, usd_balance_after_nano_usd: 5e9, wc_balance_after_nano_wc: 20e12, request_id: 'r2' })
    })
    return
  }
  if (url.pathname === '/api/portal/wordcoin/leaderboard' && req.method === 'GET') {
    if (cookie !== validSession) { respond(401100, null); return }
    leaderboardQueries.push(url.search)
    respond(0, url.searchParams.get('period') === 'all' ? leaderboardFixtures.all : leaderboardFixtures.week)
    return
  }
  respond(404000, null)
})

/* ── stub DSH ctx ────────────────────────────────────────────────────── */

const identityStore = { payload: null }
const credentialValues = { BIGMODEL_API_KEY: 'sk-configured-bigmodel', DEAD_API_KEY: 'k1' }
const stubCtx = {
  // cordis 的 get 是同步的:credentials 返回桩服务,其余服务(如 featured-plugins
  // 注册表)按未提供返回 undefined;调用侧统一 await,同步返回兼容。
  get(name) {
    if (name !== 'credentials') return undefined
    return {
      async resolve(ref) {
        const value = credentialValues[ref]
        return value === undefined ? undefined : { value, source: 'file' }
      },
      async readRecord() { return identityStore.payload ? { payload: identityStore.payload } : null },
      async modifyRecord(_key, update) {
        identityStore.payload = update().payload
        return { kind: 'grant', payload: identityStore.payload }
      },
    }
  },
}

async function dispatch(body) {
  return __dispatchForTests(stubCtx, { lowBalanceEvent: { at: 1, message: '余额不足' } }, { baseUrl: BASE }, body)
}

/* ── run ─────────────────────────────────────────────────────────────── */

// cordis 会在插件卸载时执行 effect 返回的清理函数;桩环境里统一收集、结束时执行,
// 否则 integrate-market 的重试定时器链(~90s)会拖住进程不退出。
const routeDisposers = []
const collectEffect = (fn) => {
  const dispose = fn ? fn() : () => {}
  if (typeof dispose === 'function') routeDisposers.push(dispose)
  return dispose
}

await new Promise((resolve) => portal.listen(PORT, '127.0.0.1', resolve))
try {
  // config validation
  assert.deepEqual(Config['~standard'].validate(undefined).value, {})
  assert.ok(Config['~standard'].validate({ baseUrl: 'not a url' }).issues.length > 0)
  assert.equal(Config['~standard'].validate({ baseUrl: `${BASE}/` }).value.baseUrl, BASE)

  // tb.js: register captures the Set-Cookie session token
  const reg = await tb.registerWithSession(BASE, { email: 'a@b.c', code: '42', password: 'pw' })
  assert.equal(reg.accessKey, 'sk-signup-key')
  assert.equal(reg.sessionToken, validSession)
  assert.equal(reg.sessionExpiresMS > 0, true)

  // dispatch: register stores identity incl. session + accessKey
  const registered = await dispatch({
    action: 'register', email: 'a@b.c', code: '42', password: 'pw', savePassword: true,
  })
  assert.equal(registered.ok, true)
  assert.equal(identityStore.payload.sessionToken, validSession)
  assert.equal(identityStore.payload.accessKey, 'sk-signup-key')
  assert.equal(identityStore.payload.password, 'pw')

  // 配对登录（微信扫码走系统浏览器）：pair-start 拿配对码；pending 时不动本机会话；
  // confirmed 后把会话令牌写入身份记录；重复轮询不再下发
  const pairStarted = await dispatch({ action: 'pair-start' })
  assert.equal(pairStarted.code, 'a'.repeat(64))
  assert.equal(pairStarted.expiresIn, 300)
  const pairInvalid = await dispatch({ action: 'pair-poll', code: 'nope' })
    .then(() => null, (error) => error.message)
  assert.match(pairInvalid, /invalid pair code/)
  assert.equal((await dispatch({ action: 'pair-poll', code: pairStarted.code })).status, 'pending')
  pairState.confirmed = true
  const pairDone = await dispatch({ action: 'pair-poll', code: pairStarted.code })
  assert.equal(pairDone.status, 'confirmed')
  assert.equal(identityStore.payload.sessionToken, validSession)
  assert.equal(identityStore.payload.expiresAtMS > Date.now(), true)
  assert.equal((await dispatch({ action: 'pair-poll', code: pairStarted.code })).status, 'unknown')

  // status rides the stored session
  const status = await dispatch({ action: 'status' })
  assert.equal(status.loggedIn, true)
  assert.equal(status.account.balance_nano_usd, 5_000_000_000)
  assert.equal(status.accessKey, 'sk-signup-key')

  // promo-summary:「推广赚$」弹窗数据源(tb.promoSummary → /api/portal/promo/summary)
  const promo = await dispatch({ action: 'promo-summary' })
  assert.equal(promo.ok, true)
  assert.equal(promo.summary.ref_code, 'vzau')
  assert.equal(promo.summary.reward_nano_usd, 2_000_000_000)
  assert.equal(promo.summary.total_referrals, 3)

  // deposits + recharge (wechat qrcode) + gateway models
  const deposited = await dispatch({ action: 'deposits-add', groupId: 'g1', keys: ['k1', 'k2'] })
  // k1 探活 failed 被剔除,只有 k2 入库
  assert.equal(deposited.result.accepted, 1)
  assert.equal(deposited.probe.rejected, 1)
  // deposit-configured reads a configured credential and deposits its literal
  const depCfg = await dispatch({ action: 'deposit-configured', ref: 'BIGMODEL_API_KEY', groupId: 'g1' })
  assert.equal(depCfg.ok, true)
  assert.equal(depCfg.deposited, true)
  assert.equal(depCfg.probe.outcome, 'passed')
  assert.equal(depCfg.result.accepted, 1)
  // 探活 failed → ok:false,不落库
  // 无 groupId:服务端应逐分组探活并自动选第一个通过分组(桩里仅 g1 可探活通过)
  const depCfgAuto = await dispatch({ action: 'deposit-configured', ref: 'BIGMODEL_API_KEY' })
  assert.equal(depCfgAuto.ok, true)
  assert.equal(depCfgAuto.deposited, true)
  assert.ok(depCfgAuto.probe.groupId != null, 'auto mode should record chosen groupId')
  const depCfgDead = await dispatch({ action: 'deposit-configured', ref: 'DEAD_API_KEY', groupId: 'g1' })
  assert.equal(depCfgDead.ok, true)
  assert.equal(depCfgDead.deposited, false)
  assert.equal(depCfgDead.probe.reason, 'invalid_credential')
  await assert.rejects(
    dispatch({ action: 'deposit-configured', ref: 'MISSING_API_KEY', groupId: 'g1' }),
    /not configured/,
  )
  await assert.rejects(
    dispatch({ action: 'deposit-configured', ref: 'bad ref!', groupId: 'g1' }),
    /bad credential ref/,
  )
  // deposit-state:掩码(前4+…+后4)命中已托管条目 → deposited=true + depositId=10
  const depState = await dispatch({ action: 'deposit-state', ref: 'BIGMODEL_API_KEY' })
  assert.equal(depState.ok, true)
  assert.equal(depState.deposited, true)
  assert.equal(depState.depositId, 10)
  assert.equal(depState.status, 'active')
  const order = await dispatch({ action: 'recharge-create', body: { cny_fen: 10000 } })
  assert.equal(order.order.order_no, 'ORD-1', 'recharge-create passes body through')
  assert.equal(order.order.cny_fen, 10000, 'order echoes amount')
  const qr = await dispatch({ action: 'recharge-qrcode', orderNo: 'ORD-1' })
  assert.equal(qr.svg, QR_SVG, 'recharge-qrcode returns the WeChat QR SVG from the portal')
  await assert.rejects(dispatch({ action: 'recharge-qrcode', orderNo: '../evil' }), /bad order no/, 'qrcode order no is validated before hitting the portal')
  for (const gone of ['recharge-pay', 'recharge-open-pay']) {
    await assert.rejects(dispatch({ action: gone, orderNo: 'ORD-1' }), /unknown action/, gone + ' removed (no more external cashier page)')
  }
  const models = await dispatch({ action: 'gateway-models' })
  // portal /models 目录优先:带能力元数据;身份记录里的 signup key 仍在
  assert.deepEqual(models.models.map((m) => m.id), ['glm-5.3-flash', 'glm-5.3'])
  assert.equal(models.models[0].input.join(','), 'text,image')
  assert.equal(models.models[0].contextWindow, 1000000)
  assert.equal(models.protocol, 'anthropic-messages')
  assert.equal(models.accessKey, 'sk-signup-key')
  const fallback = await dispatch({ action: 'gateway-models', noPortal: true })
  assert.deepEqual(fallback.models.map((m) => m.id), ['glm-5.3-flash', 'glm-5.3', 'no-cred-model'])
  assert.ok(fallback.models.every((m) => !('memberOnly' in m) && !('shared' in m)), '回落纯 id 列表的条目不带会员/共享分类')

  // 模型标签:host 半给「会员专享分组里独有」的模型打 memberOnly,普通分组打 shared(客户端据此在模型名后加标签)。
  // ① 非会员视角(服务端下发 member_only);同一模型还配在普通分组 → 不算会员专属
  portalCatalog = [
    { group_id: 1, group_name: 'BigModel', protocol: 'anthropic-messages', models: [{ id: 'glm-5.3-flash' }, { id: 'glm-shared' }] },
    { group_id: 2, group_name: 'TokenBank', protocol: 'anthropic-messages', member_model: true, member_only: true, models: [{ id: 'glm-vip' }, { id: 'glm-shared' }] },
  ]
  gatewayModelIds = ['glm-5.3-flash', 'glm-shared', 'glm-vip']
  const flagged = await dispatch({ action: 'gateway-models' })
  assert.deepEqual(flagged.models.map((m) => [m.id, m.memberOnly === true, m.shared === true]), [
    ['glm-5.3-flash', false, true], ['glm-shared', false, true], ['glm-vip', true, false],
  ], '会员专享模型带 memberOnly,普通分组(含跨分组同款)带 shared')
  assert.equal(flagged.protocol, 'anthropic-messages')
  // ② 会员视角:member_model 与访问者身份无关;不再按固定分组名判断;后出现的普通分组会摘掉标签
  portalCatalog = [
    { group_id: 2, group_name: 'TokenHub', member_model: true, models: [{ id: 'glm-vip' }, { id: 'glm-shared' }] },
    { group_id: 3, group_name: 'BigModel Pro', member_model: false, models: [{ id: 'glm-pro' }, { id: 'glm-shared' }] },
  ]
  gatewayModelIds = ['glm-vip', 'glm-shared', 'glm-pro']
  const memberView = await dispatch({ action: 'gateway-models' })
  assert.deepEqual(memberView.models.map((m) => [m.id, m.memberOnly === true, m.shared === true]), [
    ['glm-vip', true, false], ['glm-shared', false, true], ['glm-pro', false, true],
  ], '会员视角按 member_model 识别会员模型,普通分组里的同款模型标为共享')
  assert.ok(memberView.models.every((m) => m.memberOnly === true ? !('shared' in m) : m.shared === true), '普通模型明确带 shared,与 memberOnly 互斥')
  // ③ 新服务端显式 member_model=false:即使分组名仍叫 TokenBank 也不再兜底识别为会员模型
  portalCatalog = [
    { group_id: 2, group_name: 'TokenBank', member_model: false, models: [{ id: 'glm-vip' }] },
  ]
  gatewayModelIds = ['glm-vip']
  const unflagged = await dispatch({ action: 'gateway-models' })
  assert.deepEqual(unflagged.models.map((m) => [m.id, m.memberOnly === true, m.shared === true]), [
    ['glm-vip', false, true],
  ], 'member_model=false 时不再按固定分组名 TokenBank 兜底')
  // ④ 旧服务端兼容:没有 member_model 字段时才按 member_only / TokenBank 名称兜底
  portalCatalog = [
    { group_id: 2, group_name: 'TokenBank', models: [{ id: 'glm-vip' }] },
    { group_id: 3, group_name: 'BigModel Pro', member_only: true, models: [{ id: 'glm-vip2' }] },
  ]
  gatewayModelIds = ['glm-vip', 'glm-vip2']
  const legacyMemberView = await dispatch({ action: 'gateway-models' })
  assert.deepEqual(legacyMemberView.models.map((m) => [m.id, m.memberOnly === true, m.shared === true]), [
    ['glm-vip', true, false], ['glm-vip2', true, false],
  ], '旧服务端缺 member_model 时仍可按旧规则识别会员模型')
  // ⑤ 网关 /v1/models 没列出的会员模型照旧被过滤(标签依赖服务端把会员模型放出来)
  portalCatalog = [{ group_id: 2, group_name: 'TokenBank', member_only: true, models: [{ id: 'glm-vip' }, { id: 'glm-vip-no-cred' }] }]
  gatewayModelIds = ['glm-vip']
  const noCred = await dispatch({ action: 'gateway-models' })
  assert.deepEqual(noCred.models.map((m) => m.id), ['glm-vip'], '网关不可调的会员模型仍被过滤')
  portalCatalog = null
  gatewayModelIds = null
  const low = await dispatch({ action: 'low-balance' })
  assert.equal(low.event.message, '余额不足')

  // wordcoin trading actions (行情/账户/流水/买卖)
  const mkt = await dispatch({ action: 'wordcoin-market', buckets: 720 })
  assert.equal(mkt.ok, true)
  assert.equal(mkt.market.trading.sample_gate_pass, true)
  assert.equal(mkt.market.history.length, 1)
  const acct = await dispatch({ action: 'wordcoin-account' })
  assert.equal(acct.account.balance_nano_wc, 20_998_300_000_000)
  assert.equal(acct.account.limits.trading_open, true)
  const ledger = await dispatch({ action: 'wordcoin-ledger', page: 1, pageSize: 20 })
  assert.equal(ledger.ledger.entries.length, 1)
  assert.equal(ledger.ledger.entries[0].kind, 'wc_buy')
  // 买入：插件按美元金额传 amount_nano_usd(回归:host 曾只读 lots → 'lots must be positive');
  // 插件已无手数概念,lots 不再被接受;卖出按任意词元数量
  const bought = await dispatch({ action: 'wordcoin-buy', amount_nano_usd: 1.5e9 })
  assert.equal(bought.result.credited_nano_wc, 1e12)
  assert.deepEqual({ ...buyRequests.at(-1) }, { amount_nano_usd: 1_500_000_000 }, '买入只发 amount_nano_usd')
  const sold = await dispatch({ action: 'wordcoin-sell', amountNanoWC: 1e12 })
  assert.equal(sold.result.sold_nano_wc, 1e12)
  assert.ok(sold.result.net_nano_usd > 0)
  await assert.rejects(dispatch({ action: 'wordcoin-buy', amount_nano_usd: 0 }), /amount must be positive/)
  await assert.rejects(dispatch({ action: 'wordcoin-buy', lots: 1 }), /amount must be positive/)
  await assert.rejects(dispatch({ action: 'wordcoin-sell', amountNanoWC: -5 }), /amount must be positive/)

  // wordcoin leaderboard: period 透传,缺省 / 非法值归一为 week
  const lbAll = await dispatch({ action: 'wordcoin-leaderboard', period: 'all' })
  assert.equal(lbAll.ok, true)
  assert.equal(lbAll.leaderboard.period, 'all')
  assert.equal(lbAll.leaderboard.me.on_board, true)
  const lbWeek = await dispatch({ action: 'wordcoin-leaderboard' })
  assert.equal(lbWeek.leaderboard.period, 'week')
  assert.equal(lbWeek.leaderboard.entries.length, 50)
  assert.equal(lbWeek.leaderboard.total_qualified, 60)
  assert.equal(lbWeek.leaderboard.me.rank, 73)
  await dispatch({ action: 'wordcoin-leaderboard', period: 'bogus' })
  assert.deepEqual(leaderboardQueries, ['?period=all', '?period=week', '?period=week'])

  // 用户反馈(消息弹窗「反馈」入口):类型 + 描述透传到 /feedback,描述去首尾空白;
  // 空描述 / 超长描述在 host 侧拦截;门户限流时数值错误码(429xxx)透传给客户端用于专门文案
  const feedback = await dispatch({ action: 'feedback-submit', type: 'bug', content: '  买入按钮没反应  ' })
  assert.equal(feedback.feedback.type, 'bug')
  assert.deepEqual({ ...feedbackBodies.at(-1) }, { type: 'bug', content: '买入按钮没反应' })
  await assert.rejects(dispatch({ action: 'feedback-submit', type: 'bug', content: '   ' }), /content is required/)
  await assert.rejects(dispatch({ action: 'feedback-submit', type: 'bug', content: 'x'.repeat(2001) }), /content is too long/)
  feedbackRateLimited = true
  try {
    await assert.rejects(dispatch({ action: 'feedback-submit', type: 'other', content: '赞' }), (err) => err.code === 429000)
  } finally {
    feedbackRateLimited = false
  }

  // HTTP carrier: same-origin guard + envelope, against a real server
  const seen = []
  const fakeWebServer = {
    register(entry) { seen.push(entry) },
  }
  const routeCtx = {
    get: stubCtx.get,
    // cordis 的 effect 会同步执行回调:让 provide 真正运行(此处无 provide
    // 方法而抛错),integrateFeaturedPlugins 才能正确落入「非宿主」分支,
    // 只登记插件自身的路由。清理函数收集到 routeDisposers,结束时统一执行。
    effect: collectEffect,
    inject(services, fn) {
      const child = { effect: collectEffect }
      fn(Object.assign(Object.create(null), Object.fromEntries(services.map((s) => [s, s === 'webServer' ? fakeWebServer : {}])), { effect: child.effect }))
    },
  }
  const mod = await import('../lib/index.js')
  mod.default.apply(routeCtx, { baseUrl: BASE })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].path, '/dsh-tokenbank/api')

  const handler = seen[0].handler
  const makeReq = (headers) => ({ method: 'POST', headers })
  const makeRes = () => {
    const chunks = []
    return {
      res: {
        writeHead(status, _headers) { chunks.push({ status }) },
        end(text) { chunks.push({ text }) },
      },
      payload() {
        const textChunk = chunks.find((c) => c.text)
        return JSON.parse(textChunk ? textChunk.text : '{}')
      },
    }
  }
  // cross-origin refused
  {
    const { res, payload } = makeRes()
    await handler(makeReq({ origin: 'https://evil.example', host: '127.0.0.1' }), res)
    assert.equal(payload().ok, false)
  }
  // same-origin ok
  {
    const { res, payload } = makeRes()
    await handler({
      method: 'POST',
      headers: { origin: `${BASE}`, host: `127.0.0.1:${PORT}` },
      on(ev, cb) {
        if (ev === 'data') setImmediate(() => cb(Buffer.from(JSON.stringify({ action: 'status' }))))
        if (ev === 'end') setImmediate(cb)
      },
    }, res)
    const body = payload()
    assert.equal(body.ok, true)
    assert.equal(body.loggedIn, true)
  }
  // same-origin leaderboard rides the same envelope (stub portal → dispatch → client)
  {
    const { res, payload } = makeRes()
    await handler({
      method: 'POST',
      headers: { origin: `${BASE}`, host: `127.0.0.1:${PORT}` },
      on(ev, cb) {
        if (ev === 'data') setImmediate(() => cb(Buffer.from(JSON.stringify({ action: 'wordcoin-leaderboard', period: 'all' }))))
        if (ev === 'end') setImmediate(cb)
      },
    }, res)
    const body = payload()
    assert.equal(body.ok, true)
    assert.equal(body.leaderboard.period, 'all')
    assert.equal(leaderboardQueries.pop(), '?period=all')
  }

  /* ── 4. client 排行榜栏:纯 Node,桩 React 带最小 hooks 运行时(不依赖浏览器) ──
   *  排行榜内嵌在交易弹窗右栏(不再是按钮 + 子弹窗):打开交易弹窗即挂载。
   *  useState 按组件实例记忆;useEffect 收集到 pending,由 flush(组件) 显式执行——
   *  只驱动 TradeLeaderboardPanel,TradePanel 自身的轮询 effect 不执行(否则定时器拖住进程)。 */
  const clientCode = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const hookState = new Map() // 组件函数 → { cells: [], pending: [] }
  let rendering = null
  let cursor = 0
  const React = new Proxy({}, { get: (t, k) => {
    if (k === 'createElement') return (type, props, ...ch) => ({ type, props: props || {}, children: ch })
    if (k === 'useState') return (init) => {
      const i = cursor++
      const st = rendering
      if (!(i in st.cells)) st.cells[i] = { value: typeof init === 'function' ? init() : init }
      // setter 可能在渲染之外(effect / 回调里)被调用,故闭包绑定实例而非当前 rendering
      return [st.cells[i].value, (next) => { st.cells[i] = { value: typeof next === 'function' ? next(st.cells[i].value) : next } }]
    }
    if (k === 'useEffect') return (fn, deps) => {
      const i = cursor++
      const prev = rendering.cells[i]
      const changed = !prev || !deps || !prev.deps || deps.some((d, j) => !Object.is(d, prev.deps[j]))
      if (!changed) return
      if (prev && typeof prev.cleanup === 'function') prev.cleanup()
      rendering.cells[i] = { deps, cleanup: null }
      rendering.pending.set(i, fn) // 同一 hook 只保留最新一次的 effect,等 flush 执行
    }
    if (k === 'useRef') return (init) => ({ current: init })
    if (k === 'useCallback' || k === 'useMemo') return (fn) => fn
    return () => null
  } })
  const render = (Comp, props) => {
    let st = hookState.get(Comp)
    if (!st) { st = { cells: [], pending: new Map() }; hookState.set(Comp, st) }
    rendering = st
    cursor = 0
    const out = Comp(props)
    rendering = null
    return out
  }
  const flush = (Comp) => {
    const st = hookState.get(Comp)
    const pending = [...st.pending.entries()].sort((a, b) => a[0] - b[0])
    st.pending.clear()
    for (const [i, fn] of pending) {
      const cleanup = fn()
      st.cells[i].cleanup = typeof cleanup === 'function' ? cleanup : null
    }
  }
  const findAll = (node, pred, out = []) => {
    if (node == null || typeof node !== 'object') return out
    if (Array.isArray(node)) { for (const c of node) findAll(c, pred, out); return out }
    // 榜单行是无 hooks 的函数组件,直接展开(其余组件由 render 驱动)
    if (typeof node.type === 'function' && node.type.name === 'TradeLeaderboardRow') return findAll(node.type(node.props), pred, out)
    if (pred(node)) out.push(node)
    return findAll(node.children, pred, out)
  }
  const text = (node) => node == null || typeof node !== 'object' ? String(node ?? '') : Array.isArray(node) ? node.map(text).join('') : text(node.children)
  const has = (key, value) => (n) => n.props != null && n.props[key] === value
  const tick = () => new Promise((resolve) => setImmediate(resolve))
  const clientCalls = []
  let lbReply = (body) => leaderboardFixtures[body.period] // 按场景替换
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body)
    clientCalls.push(body.action + ':' + (body.period || ''))
    if (body.action === 'wordcoin-leaderboard') {
      const reply = lbReply(body)
      return { json: async () => (reply instanceof Error ? { ok: false, error: 'request failed' } : { ok: true, leaderboard: reply }) }
    }
    return { json: async () => ({ ok: true, market: { trading: { enabled: true } }, account: {}, loggedIn: true }) }
  }
  const lbRequests = () => clientCalls.filter((c) => c.startsWith('wordcoin-leaderboard:'))
  let dict = null
  const comps = {}
  let client
  globalThis.window = { __ModuleLoader__: { load(m) { client = m.factory((n) => ({ react: React, 'react-dom': { createPortal: () => null } })[n] || {}) } } }
  eval(clientCode)
  client.apply({
    locale: { register(_ns, d) { dict = d }, bind: () => (k) => (dict && dict.zh && dict.zh[k]) || k },
    slots: { inject(_name, fn) { fn() }, register(desc, Comp) { comps[desc.id] = Comp } },
    remote: {},
    effect(fn) { fn() },
  })
  const store = window.__TB__.store
  const OverlayComp = comps['dsh-tokenbank-trading']
  // 重渲染交易弹窗:每次丢掉旧实例状态,让 useTbStore 重新读 store(订阅 effect 不执行)
  const renderTrade = () => {
    hookState.delete(OverlayComp)
    const el = render(OverlayComp, {})
    assert.equal(el.type.name, 'TradePanel')
    hookState.delete(el.type)
    return render(el.type, el.props)
  }
  const cardButtons = () => findAll(renderTrade(), (n) => n.type === 'button').map(text)
  const isPanel = (n) => typeof n.type === 'function' && n.type.name === 'TradeLeaderboardPanel'
  const gridOf = (t) => findAll(t, (n) => n.props.className === 'tb-trade-body')[0]
  const panelOf = (t) => findAll(t, isPanel)[0]
  store.set({ tradingOpen: true, tradeView: null, leaderboardEnabled: null })
  assert.equal(cardButtons().includes('排行榜'), false, '持仓卡按钮组不再有「排行榜」(改内嵌右栏)')
  const tradeTree = renderTrade() // TradingOverlay → TradePanel(不 flush 其 effect)
  assert.equal(gridOf(tradeTree).props.style.gridTemplateColumns, 'minmax(0, 1fr) 260px', '交易弹窗主体:左栏 + 260px 排行榜栏')
  const gridChildren = gridOf(tradeTree).children
  assert.ok(isPanel(findAll(gridChildren[1], isPanel)[0]), '排行榜挂在右栏')
  assert.equal(String(gridChildren[1].props.className), 'tb-trade-col tb-trade-lb')
  assert.equal(gridChildren[1].props.style.overflow, 'hidden', '右栏自身不滚动,交给列表区')
  assert.ok(gridChildren[0].props.className === 'tb-trade-col tb-trade-main' && gridChildren[0].props.style.overflowY === 'auto', '左栏内容超高时自身滚动')
  assert.equal(gridChildren[0].props.style.display, 'flex', '左栏是纵向 flex:上排两卡 + 下面的行情卡')
  const tradeSheet = findAll(tradeTree, (n) => n.props && String(n.props.className || '').split(' ').includes('tb-trade-sheet'))[0]
  assert.deepEqual([tradeSheet.props.style.height, tradeSheet.props.style.maxHeight], ['auto', 'min(88vh, 760px)'], '弹窗高度由内容决定(排行榜最多 8 行),小屏由 maxHeight 封顶')
  assert.equal(tradeSheet.props.style.width, 980, '弹窗整体收窄:按钮挪到标题行后左栏两卡基准 296px')
  const topRow = gridChildren[0].children[0]
  assert.equal(String(topRow.props.className), 'tb-trade-top')
  assert.deepEqual(topRow.children.map((n) => n.props.style.flex), ['1 1 0', '1 1 0'], '价格 / 持仓恒定左右并排、各占一半(窄屏由 ≤760px 规则叠成上下)')
  assert.equal(topRow.props.style.flexWrap, undefined, '上排不自动换行:窗口再窄也不改成上下布局')
  assert.match(clientCode, /\.tb-trade-top\{flex-wrap:wrap\}\.tb-trade-top>div\{flex:1 1 100%!important\}/, '只有窄屏规则才把两卡叠成上下')
  assert.ok(topRow.children.every((n) => n.props.style.marginTop == null), '左栏卡片间距交给 gap')
  // 持仓卡:「交易记录」挪到标题行最右,按钮行只剩买入 / 卖出,给右侧统计块让出宽度(统计块最小宽取自身内容,不写死)
  const positionCard = topRow.children[1]
  const titleRow = positionCard.children[0]
  assert.deepEqual([titleRow.props.style.display, titleRow.props.style.justifyContent], ['flex', 'space-between'], '持仓标题行左右分布')
  assert.deepEqual(titleRow.children.map(text), ['当前持仓', '交易记录'], '交易记录按钮在持仓标题行最右侧')
  const positionRow = positionCard.children[1]
  assert.equal(positionRow.props.style.flexWrap, undefined, '余额 / 按钮与统计块保持并排(不换行)')
  assert.equal(positionRow.children[0].props.style.flex, 1, '左块占满统计块以外的宽度')
  assert.equal(positionRow.props.style.alignItems, 'flex-end', '右侧三行累计值贴卡片底部,与左侧最后一行对齐')
  assert.equal(positionRow.children[1].props.className, 'tb-trade-stats')
  assert.equal(positionRow.children[1].props.style.minWidth, undefined, '统计块最小宽度取自身内容')
  assert.deepEqual(findAll(positionRow.children[0], (n) => n.type === 'button'), [], '持仓卡下部不再有按钮行(买入 / 卖出挪到价格卡标题行)')
  assert.match(text(positionRow.children[0].children[2]), /^买入均价 ([\d.]+|—) MT\/\$/, '买入均价紧跟在盈亏下方')
  assert.deepEqual(positionRow.children[1].children.map((n) => text(n.children[0])), ['累计买入', '累计卖出', '累计盈亏'], '右侧统计块只剩三行累计值')
  // 价格卡:标题行最右放买入 / 卖出
  const priceTitleRow = topRow.children[0].children[0]
  assert.deepEqual([priceTitleRow.props.style.display, priceTitleRow.props.style.justifyContent], ['flex', 'space-between'], '价格标题行左右分布')
  assert.deepEqual(priceTitleRow.children.map(text), ['当前价格', '买入卖出'], '价格标题行:左侧标题,右侧按钮组')
  assert.deepEqual(priceTitleRow.children[1].children.map(text), ['买入', '卖出'], '买入 / 卖出在价格卡标题行最右侧')
  const priceCard = topRow.children[0]
  assert.equal(priceCard.children.length, 3, '价格卡只有 标题行 / 价格行 / 三列统计(较均价不再单独占一行)')
  const priceRow = priceCard.children[1]
  assert.deepEqual(priceRow.children.slice(0, 2).map((n) => n.props.style.fontSize), [30, 12], '价格行:大号现价 + 单位')
  assert.match(clientCode, /var span = \(hi - lo\) \* 0\.03/, '走势上下只留 3% 余量,用足图表高度(不靠拉高弹窗)')
  assert.match(clientCode, /padT = 6, padB = 22/, '图表上下内边距收紧')
  assert.equal((clientCode.match(/'font-size': 1[57], fill:/g) || []).length, 5, '图表 5 处文字统一 17 / 15 号(用户要求字号 +2)')
  assert.equal(priceRow.children[2].props.style.flex, 1, '中间弹性占位,把较均价推到最右')
  assert.match(text(priceRow.children[3]), /^(较均价 (——|[+−-]?\d.*)|—)$/, '「较均价 ±x%」在价格行最右侧(无窗口数据时为 —)')
  const chartCard = gridChildren[0].children[1]
  assert.ok(chartCard.props.style.flex === '1 1 auto' && chartCard.props.style.minHeight === 0, '实时行情卡占满左栏剩余高度')
  // 夹具没有 K 线时 TradeChart 返回 null,图表容器与 svg 的撑满属性用源码断言
  assert.equal(findAll(chartCard, (n) => n.type === 'div' && n.props.style && n.props.style.flex === '1 1 auto' && n.props.style.minHeight === 0 && n.props.style.position === 'relative' && n.props.style.aspectRatio === '4 / 1' && !n.props.style.flexDirection).length, 1, '行情卡里有且只有一个撑满剩余区域的图表容器')
  assert.match(clientCode, /h\('div', \{ style: \{ position: 'relative', flex: '1 1 auto', minHeight: 0, aspectRatio: '4 \/ 1' \} \}, h\(TradeChart,/, '图表容器:相对定位 + 4:1 固有比例(不撑高弹窗),被拉伸时由绝对定位的 svg 铺满')
  assert.match(clientCode, /preserveAspectRatio: 'xMidYMid meet', style: \{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' \}/, '图表 svg 撑满容器(等比,不变形)')
  const panelEl = panelOf(tradeTree)
  assert.ok(panelEl, '打开交易弹窗即挂载排行榜面板(无需点击)')
  const Panel = panelEl.type
  const panelProps = panelEl.props
  const mount = () => render(Panel, panelProps)
  const tabs = (t) => findAll(t, (n) => n.props['data-lb-tab'] != null)

  // 打开:先加载态(合规声明常驻)→ 只请求一次 week;50 行、无高亮、省略号 + 贴底「我」
  let tree = mount()
  assert.equal(findAll(tree, has('data-lb-loading', '1')).length, 1, '打开后先显示加载中')
  assert.equal(findAll(tree, has('data-lb-compliance', '1')).length, 0, '没有合规声明')
  assert.equal(findAll(tree, has('data-lb-subtitle', 'week')).length, 0, '加载中不显示副标题')
  flush(Panel)
  assert.deepEqual(lbRequests(), ['wordcoin-leaderboard:week'], '打开只请求一次 week')
  await tick()
  tree = mount()
  assert.equal(tree.type, 'div')
  assert.equal(tree.props.className, 'tb-trade-lb-body')
  assert.equal(tree.props.style.display, 'flex', '面板纵向 flex')
  assert.equal(tree.props.style.flexDirection, 'column')
  assert.equal(tree.props.style.flex, '1 1 auto')
  assert.equal(tree.props.style.minHeight, 0)
  assert.equal(tree.children.length, 3, '头部 / 列表滚动区 / 底栏 三段')
  const sheet = tree
  assert.equal(sheet.children[0].props.style.flex, 'none', '头部固定')
  assert.equal(sheet.children[0].props['data-lb-head'], '1')
  assert.deepEqual([sheet.children[1].props.style.flex, sheet.children[1].props.style.overflowY], ['0 1 auto', 'auto'], '列表在滚动区内(不随弹窗拉伸)')
  assert.equal(sheet.children[1].props.style.height, 376, '列表区固定 8 行 × 46px + 上下内边距 8px(各态等高,切 Tab 不跳)')
  assert.equal(sheet.children[2].props.style.minHeight, 68, '底栏固定高:上下内边距 + 一行 46px')
  assert.equal(findAll(sheet.children[0], has('data-lb-columns', '1')).length, 1, '头部有列名行')
  assert.equal(sheet.children[1].props['data-lb-scroll'], '1')
  assert.equal(sheet.children[2].props.style.flex, 'none', '底栏固定')
  assert.equal(sheet.children[2].props.style.borderTop, '1px solid var(--dsw-alias-border-l1)')
  assert.equal(sheet.children[2].props['data-lb-foot'], '1')
  // 只数滚动区里的榜内行(底栏贴底的「我」也是同一个行组件,不计入 50 行上限)
  const rows = findAll(sheet.children[1], has('data-lb-row', '1'))
  assert.equal(rows.length, 50, '列表最多 50 行')
  assert.equal(findAll(sheet.children[0], has('role', 'list')).length, 0, '列表不在头部')
  assert.ok(findAll(sheet.children[1], has('role', 'list')).length === 1, '列表整体在滚动区内')
  const colsRow = sheet.children[0].children[sheet.children[0].children.length - 1]
  assert.equal(findAll(colsRow, (n) => n.type === 'span').length, 2, '列名(名次 / 成交额)在头部,不随列表滚动')
  assert.equal(colsRow.props.style.justifyContent, 'space-between')
  assert.equal(findAll(sheet.children[1], has('data-lb-me', '1')).length, 0, '我在榜外:滚动区无高亮行')
  const ellipsis = findAll(sheet, has('data-lb-ellipsis', '1'))
  assert.equal(ellipsis.length, 1, '我在 50 名外:列表底部省略号分隔')
  assert.equal(text(ellipsis[0]), '···')
  const pinned = findAll(sheet, has('data-lb-pinned', '1'))
  assert.equal(pinned.length, 1, '贴底固定「我」的名次与数据')
  assert.ok(findAll(sheet.children[2], has('data-lb-pinned', '1')).length === 1, '贴底行在 footer 里')
  // 贴底行与榜内各行左缘对齐:底栏左右内边距 = 列表滚动区左右内边距,贴底行外层容器不再加内边距
  assert.equal(sheet.children[2].props.style.padding.split(' ')[1], sheet.children[1].props.style.padding.split(' ')[1], '底栏与列表滚动区左右内边距一致')
  assert.equal(pinned[0].props.style.padding, 0, '贴底行外层容器不加内边距')
  // 贴底「我」与列表行同一组件:名次 / 头像 / 昵称 + 「我」标签 + 右侧成交额 / 第二行「买 $x · 卖 $y」,底色高亮
  const pinnedRows = findAll(pinned[0], has('data-lb-row', '1'))
  assert.equal(pinnedRows.length, 1, '贴底「我」复用列表行组件(与列表样式一致)')
  const pinnedRow = pinnedRows[0]
  assert.equal(pinnedRow.props['data-lb-me'], '1', '贴底「我」行按「我」高亮')
  assert.equal(pinnedRow.props.style.height, 46, '贴底「我」行与列表行同高')
  assert.equal(pinnedRow.props.style.background, 'rgba(59,130,246,0.12)', '贴底「我」行底色与榜内「我」行一致')
  assert.equal(text(findAll(pinnedRow, has('data-lb-volume', '1'))[0]), '$1.23', '贴底行成交额在昵称行右侧')
  assert.equal(findAll(pinnedRow, has('data-lb-tag', 'me')).length, 0, '贴底行不带「我」标签(用户要求去掉),只保留底色高亮')
  assert.ok(text(pinnedRow).includes('73') && text(pinnedRow).includes('买 $1.00 · 卖 $0.23'), text(pinnedRow))
  // 头像回落链:接口 me 不带 avatar_url(旧后端)→ 账号面板从 /me 带过来的头像 → 都没有则昵称首字占位圆
  assert.equal(findAll(pinnedRow, has('data-lb-avatar', 'initial')).length, 1, '接口与账号面板都没有头像:昵称首字占位圆')
  window.__TB__.store.set({ meAvatar: 'https://cdn.example.test/me.png' })
  tree = mount()
  const withAvatar = findAll(findAll(tree, has('data-lb-pinned', '1'))[0], has('data-lb-avatar', 'image'))
  assert.equal(withAvatar.length, 1, '旧后端不下发 me.avatar_url 时用 /me 的头像')
  assert.equal(findAll(withAvatar[0], (n) => n.type === 'img')[0].props.src, 'https://cdn.example.test/me.png')
  window.__TB__.store.set({ meAvatar: '' })
  tree = mount()
  assert.equal(findAll(sheet, has('data-lb-row', '1'))[0].props.style.height, 46, '榜单行固定高')
  assert.equal(findAll(sheet, has('data-lb-compliance', '1')).length, 0, '底栏不再放合规声明(用户要求去掉)')
  assert.equal(findAll(sheet, has('data-lb-hint', 'not-qualified')).length, 0, '已上榜不提示')
  assert.equal(findAll(sheet, has('data-lb-subtitle', 'week')).length, 0, '不显示「更新于 / 每周一重置」副标题(用户要求去掉)')
  assert.deepEqual(tabs(tree).map((n) => [text(n), n.props['aria-pressed']]), [['本周', true], ['总榜', false]])
  // 行内容:名次徽标 / 头像(有地址用图,否则昵称首字占位圆 + avatar_color 底色) / 昵称 / 第二行买卖明细 / 右侧成交额
  assert.ok(text(rows[0]).includes('user-1') && text(rows[0]).includes('买 $36.00 · 卖 $24.00') && text(rows[0]).includes('$60.00'), text(rows[0]))
  assert.equal(findAll(rows[0], has('data-lb-volume', '1')).length, 1, '成交额并进第一行(紧凑行,栏更窄也不截断第二行)')
  const classHas = (cls) => (n) => typeof n.type === 'string' && String(n.props.className || '').split(' ').includes(cls)
  assert.equal(findAll(rows[0], classHas('tb-lb-rank-1')).length, 1, '第 1 名金色徽标')
  assert.equal(findAll(rows[1], classHas('tb-lb-rank-2')).length, 1, '第 2 名银色徽标')
  assert.equal(findAll(rows[2], classHas('tb-lb-rank-3')).length, 1, '第 3 名铜色徽标')
  assert.equal(findAll(rows[3], classHas('tb-lb-rank-4')).length, 0, '第 4 名起无彩标')
  assert.equal(findAll(rows[0], has('data-lb-avatar', 'image')).length, 1, '有 avatar_url 用图')
  assert.equal(findAll(findAll(rows[0], has('data-lb-avatar', 'image'))[0], (n) => n.type === 'img').length, 1)
  assert.equal(findAll(rows[0], has('data-lb-avatar', 'initial')).length, 0)
  const avatar1 = findAll(rows[1], has('data-lb-avatar', 'initial'))[0]
  assert.equal(text(avatar1), 'u', '无头像:昵称首字占位圆')
  assert.equal(String(avatar1.props.className).split(' ').includes('tb-lb-avatar-2'), true, '底色按 avatar_color 取色')
  assert.equal(findAll(rows[1], has('data-lb-avatar', 'image')).length, 0)
  // 不轮询:无状态变化时再渲染、再 flush,不产生新请求
  render(Panel, panelProps); flush(Panel); await tick()
  assert.equal(lbRequests().length, 1, '不轮询')

  // 切 Tab:各请求一次;切换中先进入加载态(旧榜不挂在 新 Tab 下);总榜我在榜内 → 高亮 + 「我」标签、不再贴底
  tabs(tree)[1].props.onClick()
  tree = mount() // 状态已变:先重渲染(effect deps 在渲染时求值),再执行 effect
  flush(Panel)
  assert.deepEqual(lbRequests(), ['wordcoin-leaderboard:week', 'wordcoin-leaderboard:all'], '切到总榜请求一次 all')
  assert.equal(findAll(tree, has('data-lb-loading', '1')).length, 1, '切换中先显示加载态')
  // 加载态与已加载态三段等高:列名行、固定高列表区、底栏都在,弹窗高度不变
  assert.equal(findAll(tree.children[0], has('data-lb-columns', '1')).length, 1, '加载中列名行仍在')
  assert.equal(tree.children[1].props.style.height, 376, '加载中列表区仍占 8 行高')
  assert.equal(tree.children.length, 3, '加载中底栏仍在')
  assert.equal(tree.children[2].props.style.minHeight, 68)
  assert.equal(findAll(tree.children[2], has('data-lb-pinned', '1')).length, 0, '加载中不显示贴底行')
  assert.equal(findAll(tree, has('data-lb-row', '1')).length, 0, '旧榜不挂在 新 Tab 下')
  assert.deepEqual(tabs(tree).map((n) => n.props['aria-pressed']), [false, true])
  await tick()
  tree = mount()
  const allSheet = tree
  const meRows = findAll(allSheet.children[1], has('data-lb-me', '1')) // 滚动区内的我;底栏贴底行另算
  assert.equal(findAll(allSheet.children[1], has('data-lb-row', '1')).length, 8, '总榜滚动区 8 行(底栏贴底行不计)')
  assert.equal(meRows.length, 1, '我在榜内:所在行高亮')
  assert.equal(meRows[0].props.style.background, 'rgba(59,130,246,0.12)')
  assert.equal(text(findAll(meRows[0], has('data-lb-tag', 'me'))[0]), '我')
  assert.equal(text(meRows[0]).includes('me'), true)
  assert.equal(findAll(allSheet, has('data-lb-ellipsis', '1')).length, 0, '榜内无省略号')
  // 榜内也贴底同一行(列表滚动时始终能看到自己):贴底行标记 on-board,名次与榜内高亮行一致
  const pinnedAll = findAll(allSheet, has('data-lb-pinned', '1'))
  assert.equal(pinnedAll.length, 1, '榜内同样贴底「我」行(底栏等高)')
  assert.equal(pinnedAll[0].props['data-lb-pinned-on-board'], '1')
  const pinnedAllRow = findAll(pinnedAll[0], has('data-lb-row', '1'))[0]
  assert.equal(text(findAll(pinnedAllRow, (n) => n.props && n.props.className === 'tb-lb-rank')[0]), text(findAll(meRows[0], (n) => n.props && n.props.className === 'tb-lb-rank')[0]), '贴底行名次 = 榜内高亮行名次')
  assert.equal(allSheet.children[1].props.style.height, 376, '总榜列表区同样 8 行高')
  assert.equal(allSheet.children[2].props.style.minHeight, 68, '总榜底栏同样高')
  assert.equal(findAll(allSheet, has('data-lb-hint', 'not-qualified')).length, 0)
  assert.equal(findAll(allSheet, has('data-lb-subtitle', 'all')).length, 0, '总榜同样没有副标题')
  tabs(tree)[0].props.onClick()
  tree = mount(); flush(Panel)
  assert.deepEqual(lbRequests(), ['wordcoin-leaderboard:week', 'wordcoin-leaderboard:all', 'wordcoin-leaderboard:week'], '切回本周再请求一次')
  await tick()

  // 本周期无成交:空榜 + 贴底提示(总榜文案相应调整),不贴底、合规声明仍在
  hookState.delete(Panel)
  const nobody = { rank: null, qualified: false, on_board: false, volume_nano_usd: 0, buy_nano_usd: 0, sell_nano_usd: 0, trades: 0 }
  lbReply = (body) => lbBoard(body.period, [], nobody)
  tree = mount(); flush(Panel); await tick(); tree = mount()
  assert.equal(lbRequests().length, 4)
  assert.equal(text(findAll(tree, has('data-lb-empty', '1'))[0]), '本周还没有人上榜')
  assert.equal(text(findAll(tree, has('data-lb-hint', 'not-qualified'))[0]), '本周还没有交易，买入或卖出一笔即可上榜')
  assert.equal(findAll(tree, has('data-lb-pinned', '1')).length, 0, '未上榜不贴底')
  assert.equal(tree.children[1].props.style.height, 376, '空榜列表区仍占 8 行高')
  assert.equal(tree.children[2].props.style.minHeight, 68, '未上榜底栏同样高(显示提示)')
  assert.equal(findAll(tree, has('data-lb-compliance', '1')).length, 0)
  tabs(tree)[1].props.onClick(); tree = mount(); flush(Panel); await tick(); tree = mount()
  assert.equal(text(findAll(tree, has('data-lb-empty', '1'))[0]), '还没有人上榜')
  assert.equal(text(findAll(tree, has('data-lb-hint', 'not-qualified'))[0]), '还没有交易，买入或卖出一笔即可上榜')

  // 接口 enabled:false:提示已关闭、无行、合规声明仍在,并收起整个排行榜栏(左栏占满)
  hookState.delete(Panel)
  lbReply = () => lbBoard('week', [], nobody, { enabled: false })
  tree = mount(); flush(Panel); await tick(); tree = mount()
  assert.equal(lbRequests().length, 6)
  assert.equal(text(findAll(tree, has('data-lb-closed', '1'))[0]), '排行榜暂未开放')
  assert.equal(findAll(tree, has('data-lb-row', '1')).length, 0)
  assert.equal(findAll(tree, has('data-lb-compliance', '1')).length, 0)
  assert.equal(store.get().leaderboardEnabled, false, '记下「已关闭」')
  const closedTree = renderTrade()
  assert.equal(panelOf(closedTree), undefined, '收起整个排行榜栏')
  assert.equal(gridOf(closedTree).props.style.gridTemplateColumns, 'minmax(0, 1fr)', '排行榜关闭后左栏占满')
  assert.equal(gridOf(closedTree).children.filter(Boolean).length, 1, '主体只剩左栏(null 子节点不算)')
  assert.deepEqual(cardButtons().filter((t) => t !== '✕'), ['买入', '卖出', '交易记录'], '持仓卡三个按钮:价格卡标题行 买入 / 卖出,持仓卡标题行 交易记录')

  // 请求失败:错误态 + 重试;重试成功后恢复榜单
  hookState.delete(Panel)
  lbReply = () => new Error('boom')
  tree = mount(); flush(Panel); await tick(); tree = mount()
  const errBox = findAll(tree, has('data-lb-error', '1'))[0]
  assert.ok(errBox, '失败显示错误态')
  assert.equal(text(errBox), '排行榜加载失败：request failed重试')
  assert.equal(findAll(tree, has('data-lb-compliance', '1')).length, 0)
  lbReply = (body) => leaderboardFixtures[body.period]
  findAll(errBox, (n) => n.type === 'button')[0].props.onClick()
  tree = mount(); flush(Panel)
  assert.equal(lbRequests().length, 8, '重试再请求一次')
  await tick()
  tree = mount()
  assert.equal(findAll(findAll(tree, has('data-lb-scroll', '1'))[0], has('data-lb-row', '1')).length, 50, '重试后恢复榜单')
  assert.equal(findAll(tree, has('data-lb-pinned', '1')).length, 1, '恢复后榜外的「我」仍贴底')
  assert.equal(findAll(tree, has('data-lb-error', '1')).length, 0)

  // 排行榜不再开子弹窗:全文件没有「排行榜」按钮 / leaderboard 视图,TradeSubModal 也没有 footer 槽
  const codeNoComments = clientCode.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
  assert.doesNotMatch(codeNoComments, /tradeView: 'leaderboard'|props\.footer|hasFooter|\bfooter:/, '无排行榜子弹窗与 footer 槽')
  assert.match(codeNoComments, /className: 'tb-trade-body'/, '交易弹窗主体为两栏 grid')
  assert.match(codeNoComments, /@media \(max-width:760px\)\{\.tb-trade-sheet\{height:auto!important/, '窄屏:弹窗恢复整页滚动,排行榜栏限高自滚')

  /* ── 5. 账户弹窗内的微信扫码充值:下单 → 弹窗内二维码 → 轮询到账(桩 React + 桩 fetch/localStorage) ──
   *  宿主固定 pay_channel=wechat;二维码 SVG 按可信子集解析成虚拟节点内嵌,不走 innerHTML/<img data:>。 */
  {
    const Inline = window.__TB__.rechargePanel
    const parseQrSvg = window.__TB__.parseQrSvg
    assert.equal(typeof Inline, 'function', '调试句柄暴露充值面板')
    // SVG 可信子集:只放行绘图标签与几何/填充属性
    const qrNodes = parseQrSvg(QR_SVG)
    assert.equal(qrNodes.type, 'svg', '二维码 SVG 解析为 svg 虚拟节点')
    assert.equal(qrNodes.props.shapeRendering, 'crispEdges', '连字符属性转 camelCase')
    assert.equal(qrNodes.props.style.fill, '#000', '根节点固定黑色模块(深色主题下仍可识别)')
    assert.deepEqual(qrNodes.children[0].map((n) => n.type), ['rect', 'path'], 'rect/path 子节点保留')
    assert.equal(qrNodes.children[0][1].props.fill, 'black')
    for (const bad of [
      '<svg onload="alert(1)"><rect/></svg>',
      '<svg><script>alert(1)</script></svg>',
      // 无属性的外来标签:只靠标签白名单拦(属性白名单帮不上忙)
      '<svg><script/></svg>',
      '<svg><constructor fill="black"/></svg>',
      '<svg>' + '<g>'.repeat(65) + '<rect/>' + '</g>'.repeat(65) + '</svg>',
      '<svg><image/></svg>',
      '<svg><foreignObject/></svg>',
      '<svg><style/></svg>',
      '<svg><svg:rect/></svg>',
      '<svg><!-- comment --><rect/></svg>',
      '<?xml version="1.0"?><svg><rect/></svg>',
      '<svg><image href="https://evil/x.png"/></svg>',
      '<svg><a href="https://evil">x</a></svg>',
      '<svg><rect fill="url(javascript:alert(1))"/></svg>',
      '<svg><rect fill="&#106;avascript:x"/></svg>',
      '<svg xmlns="http://evil.example/svg"><rect/></svg>',
      '<svg><rect/></svg><script>alert(1)</script>',
      'hi<svg><rect/></svg>',
      '<svg><rect></svg>',
      '<svg><rect/><path/></svg></svg>',
      '<svg>text<rect/></svg>',
      '<img src=x onerror=alert(1)>',
      null,
      '<svg>' + '<rect/>'.repeat(50000) + '</svg>',
    ]) assert.equal(parseQrSvg(bad), null, '拒绝非可信 SVG: ' + String(bad).slice(0, 48))
    const titled = parseQrSvg(' \n<svg><title>微信支付</title><g><path d="M0,0l4,0"/></g></svg> ')
    assert.deepEqual(titled.children[0].map((n) => n.type), ['title', 'g'], '嵌套分组按层级还原')
    assert.equal(text(titled.children[0][0]), '微信支付', 'title 文本保留(标签间只允许 title 内的纯文本)')

    const mem = new Map()
    globalThis.localStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => { mem.set(k, String(v)) },
      removeItem: (k) => { mem.delete(k) },
    }
    const realTimeout = globalThis.setTimeout
    // 轮询/重试间隔压缩到 1ms,整段流程毫秒级跑完
    globalThis.setTimeout = (fn, ms, ...rest) => realTimeout(fn, Math.min(Number(ms) || 0, 1), ...rest)
    const waitFor = async (cond, label, tries = 400) => {
      for (let i = 0; i < tries && !cond(); i++) await new Promise((r) => realTimeout(r, 5))
      assert.ok(cond(), '等待超时: ' + label)
    }
    const flow = { qrFail: 0, createError: null, statuses: [] }
    const calls = []
    const baseFetch = globalThis.fetch
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body)
      if (!String(body.action || '').startsWith('recharge-') && body.action !== 'wordcoin-market') return baseFetch(url, init)
      calls.push(body)
      const ok = (extra) => ({ json: async () => ({ ok: true, ...extra }) })
      const fail = (error, code) => ({ json: async () => ({ ok: false, error, code }) })
      if (body.action === 'wordcoin-market') return ok({ market: { price_nano_usd_per_wc: 6500 } })
      if (body.action === 'recharge-config') return ok({ config: { packages: [
        { cny_fen: 2000, credit_nano_usd: 3076000000, bonus_nano_usd: 0 },
        { cny_fen: 5000, credit_nano_usd: 7690000000, bonus_nano_usd: 0 },
        { cny_fen: 10000, credit_nano_usd: 15380000000, bonus_nano_usd: 0 },
        { cny_fen: 30000, credit_nano_usd: 46150000000, bonus_nano_usd: 0 },
      ] } })
      if (body.action === 'recharge-create') {
        if (flow.createGate) await flow.createGate
        if (flow.createError) return fail(flow.createError)
        return ok({ order: { order_no: 'ORD-1', status: 'pending', cny_fen: body.body.cny_fen } })
      }
      if (body.action === 'recharge-qrcode') {
        if (flow.qrError) return fail(flow.qrError.message, flow.qrError.code)
        if (flow.qrFail > 0) { flow.qrFail--; return fail('qrcode HTTP 502') }
        return ok({ svg: QR_SVG })
      }
      if (body.action === 'recharge-order') return ok({ order: { order_no: body.orderNo, status: flow.statuses.shift() || 'pending', cny_fen: 10000 } })
      return ok({})
    }
    const count = (action) => calls.filter((c) => c.action === action).length
    let paid = 0
    const props = { onPaid() { paid++ } }
    const mount = () => { hookState.delete(Inline); const t = render(Inline, props); flush(Inline); return t }
    const view = () => render(Inline, props)
    const button = (tree, label) => findAll(tree, (n) => n.type === 'button' && text(n) === label)[0]
    const primaryOf = (tree) => findAll(tree, (n) => n.type === 'button' && text(n).includes('TOKEN'))[0]
    const isQrView = (tree) => findAll(tree, has('data-tb-recharge', 'qr')).length === 1

    // 套餐视图 → 点主按钮:下单(只传金额)→ 进入二维码视图 → 轮询到账
    mount()
    await tick()
    let tree = view()
    assert.equal(isQrView(tree), false, '初始为套餐视图')
    assert.ok(primaryOf(tree), '套餐视图有「立即获得…TOKEN」主按钮')
    // 默认档位每次进入轮换:首次 ¥20 → 第二次 ¥50 → 第三次 ¥100(RECHARGE_PACKAGES 顺序循环)
    const boldTier = (t) => {
      const tiers = findAll(t, (n) => n.type === 'button' && /¥\d/.test(text(n)) && text(n) !== '取消')
      const bold = tiers.filter((n) => n.props.style.fontWeight === 700).map(text)
      assert.equal(bold.length, 1, '只有一个档位高亮')
      return bold[0]
    }
    const boldTierSafe = (t) => {
      const tiers = findAll(t, (n) => n.type === 'button' && /¥\d/.test(text(n)) && text(n) !== '取消')
      const bold = tiers.filter((n) => n.props.style.fontWeight === 700).map(text)
      return bold.length === 1 ? bold[0] : null
    }
    assert.match(boldTier(tree), /¥20/, '首次进入默认高亮 ¥20 档')
    const speedupOf = (t) => findAll(t, has('data-tb-recharge-speedup', '1'))[0]
    let speedup = speedupOf(tree)
    assert.ok(speedup, '档位下方展示提速营销文案')
    assert.match(text(speedup), /升级专用通道，享\s*2\s*倍提速/, '¥20 档对应 2 倍提速')
    const speedupSpecial = findAll(speedup, (n) => n.type === 'span' && text(n) === '专用')[0]
    assert.equal(speedupSpecial.props.style.color, '#ff4f1f', '「专用」二字使用橙色文字')
    const speedupHot = findAll(speedup, (n) => n.type === 'span' && text(n).includes('倍提速'))[0]
    assert.equal(speedupHot.props.style.color, '#ff4f1f', 'X 倍提速使用橙色文字')
    tree = mount(); tree = view() // effect 落档后重渲染再读
    assert.match(boldTier(tree), /¥50/, '第二次进入轮换到 ¥50 档')
    assert.match(text(speedupOf(tree)), /升级专用通道，享\s*4\s*倍提速/, '¥50 档对应 4 倍提速')
    tree = mount(); tree = view()
    assert.match(boldTier(tree), /¥100/, '第三次进入轮换到 ¥100 档')
    assert.match(boldTier(tree), /¥100/, '默认高亮 ¥100 档')
    assert.match(text(speedupOf(tree)), /升级专用通道，享\s*6\s*倍提速/, '¥100 档对应 6 倍提速')
    button(tree, '¥300').props.onClick()
    assert.match(text(speedupOf(view())), /升级专用通道，享\s*8\s*倍提速/, '¥300 档对应 8 倍提速')
    button(view(), '¥100').props.onClick()
    tree = view()
    flow.statuses = ['pending', 'pending'] // 先保持待支付，断言完二维码视图再放行 paid
    primaryOf(tree).props.onClick()
    await waitFor(() => mem.get('dsh-tokenbank/pending-order') === 'ORD-1', '下单后记住未完结订单')
    await waitFor(() => isQrView(view()), '下单后切到二维码视图')
    assert.deepEqual(calls.filter((c) => c.action === 'recharge-create')[0].body, { cny_fen: 10000 }, '下单只传默认套餐金额 ¥100(pay_channel 由宿主固定为 wechat)')
    tree = view()
    assert.match(text(tree), /微信扫码支付 ¥100\.00/, '二维码标题带订单金额')
    assert.equal(findAll(tree, has('data-tb-recharge-qr', '1')).length, 1, '二维码白底容器')
    assert.equal(findAll(tree, (n) => n.type === 'svg').length, 1, '二维码以 svg 虚拟节点内嵌(不经 img/innerHTML)')
    assert.match(text(tree), /扫一扫/, '提示用微信扫一扫付款')
    flow.statuses.push('paid')
    await waitFor(() => paid === 1, '轮询到 paid 后回调 onPaid')
    tree = view()
    assert.equal(isQrView(tree), false, '到账后回到套餐视图')
    assert.equal(mem.has('dsh-tokenbank/pending-order'), false, '到账后清除未完结订单')
    const pollsAfterPaid = count('recharge-order')
    await new Promise((r) => realTimeout(r, 30))
    assert.equal(count('recharge-order'), pollsAfterPaid, '到账后停止轮询')

    // 取码连续 3 次失败:回到套餐视图,给出「重试二维码 / 去官网充值」,未完结订单保留
    flow.qrFail = 3
    flow.statuses = ['pending', 'pending']
    mount()
    await tick()
    primaryOf(view()).props.onClick()
    const qrBefore = count('recharge-qrcode')
    await waitFor(() => count('recharge-qrcode') === qrBefore + 3, '取码重试 3 次')
    await waitFor(() => button(view(), '重试二维码'), '取码失败后出现重试按钮')
    tree = view()
    assert.equal(isQrView(tree), false, '取码失败回到套餐视图')
    assert.ok(button(tree, '放弃这笔订单，重新下单'), '可重试的失败态提供放弃入口')
    assert.match(text(tree), /二维码获取失败/, '提示取码失败')
    assert.equal(mem.get('dsh-tokenbank/pending-order'), 'ORD-1', '取码失败不清未完结订单')
    flow.qrFail = 0
    button(tree, '重试二维码').props.onClick()
    await waitFor(() => isQrView(view()), '重试后拿到二维码')
    // 取消:停轮询、清未完结订单、回到套餐视图
    button(view(), '取消').props.onClick()
    tree = view()
    assert.equal(isQrView(tree), false, '取消后回到套餐视图')
    assert.equal(mem.has('dsh-tokenbank/pending-order'), false, '取消后清除未完结订单')
    const pollsAtCancel = count('recharge-order')
    await new Promise((r) => realTimeout(r, 30))
    assert.equal(count('recharge-order'), pollsAtCancel, '取消后不再轮询')

    // 重开弹窗:续查上次未完结的订单(直接进二维码视图),到账后回调
    mem.set('dsh-tokenbank/pending-order', 'ORD-1')
    flow.statuses = ['pending', 'paid']
    mount()
    await waitFor(() => isQrView(view()), '续查直接进入二维码视图')
    await waitFor(() => paid === 2, '续查轮询到 paid 后回调 onPaid')
    assert.equal(mem.has('dsh-tokenbank/pending-order'), false, '续查到账后清除未完结订单')

    // 续查到「不可扫码」的订单(如旧版宿主建的支付宝单,服务端回 400):不重试、清掉续查标记、提示重新下单
    mem.set('dsh-tokenbank/pending-order', 'ORD-1')
    flow.statuses = ['pending']
    flow.qrError = { message: 'qrcode HTTP 400', code: 'QR_HTTP_400' }
    const qrCallsBefore = count('recharge-qrcode')
    mount()
    await waitFor(() => /无法扫码支付/.test(text(view())), '不可扫码订单提示重新下单')
    assert.equal(count('recharge-qrcode'), qrCallsBefore + 1, '不可扫码(4xx)不重试')
    assert.equal(mem.has('dsh-tokenbank/pending-order'), false, '不可扫码订单清除续查标记')
    tree = view()
    assert.equal(isQrView(tree), false, '不可扫码订单不进二维码视图')
    assert.equal(button(tree, '重试二维码'), undefined, '不可扫码订单不提供重试')
    assert.equal(button(tree, '放弃这笔订单，重新下单'), undefined, '不可扫码订单无需放弃入口')
    assert.equal(primaryOf(tree).props.disabled, false, '可直接重新下单')
    flow.qrError = null

    // 下单被限频:显示友好文案,不进入二维码视图
    flow.createError = 'order rejected (reason=too_many_pending_orders)'
    mount()
    await tick()
    primaryOf(view()).props.onClick()
    await waitFor(() => /待支付订单过多/.test(text(view())), '下单被拒后显示友好文案')
    assert.equal(count('recharge-create'), 3, '第三次下单请求发出')
    tree = view()
    assert.equal(isQrView(tree), false, '下单失败不进入二维码视图')
    assert.match(text(tree), /待支付订单过多/, '限频原因映射为友好文案')
    assert.doesNotMatch(text(tree), /reason=/, '不透出服务端原始原因串')
    flow.createError = null

    // 订单已失效:续查拿到 expired → 不进二维码视图,提示未检测到支付
    mem.set('dsh-tokenbank/pending-order', 'ORD-1')
    flow.statuses = ['expired']
    mount()
    await waitFor(() => mem.has('dsh-tokenbank/pending-order') === false, '过期订单清除未完结标记')
    tree = view()
    assert.equal(isQrView(tree), false, '过期订单不进二维码视图')
    assert.match(text(tree), /订单已过期或已关闭/, '过期订单提示重新下单')
    assert.equal(mem.has('dsh-tokenbank/pending-order'), false, '过期订单不残留续查标记')

    // 下单进行中可取消:回到套餐视图;创建请求随后返回也不再进入二维码视图
    flow.createGate = new Promise((resolve) => { flow.releaseCreate = resolve })
    mount()
    await tick()
    primaryOf(view()).props.onClick()
    await waitFor(() => /正在创建订单/.test(text(view())), '下单期间显示「正在创建订单…」')
    tree = view()
    assert.equal(isQrView(tree), false, '下单期间仍是套餐视图')
    const ordersBefore = count('recharge-order')
    button(tree, '取消').props.onClick()
    await waitFor(() => !primaryOf(view()).props.disabled, '取消后主按钮恢复可用')
    flow.createGate = null
    flow.releaseCreate()
    await tick(); await tick()
    assert.equal(isQrView(view()), false, '取消后创建结果到达也不进二维码视图')
    assert.equal(mem.has('dsh-tokenbank/pending-order'), false, '取消后不写续查标记')
    assert.equal(count('recharge-order'), ordersBefore, '取消后不再查单')

    // 轮换回绕:计数拨到 3,第 4 次进入 ¥300、第 5 次回到第 1 档 ¥20(服务端列表只有 4 档,无 ¥500)
    mem.set('dsh-tokenbank/recharge-picked-index', '3')
    const boldTierText = async () => { await waitFor(() => { tree = view(); return boldTierSafe(tree) }, '轮换落档'); return boldTier(tree) }
    tree = mount(); assert.match(await boldTierText(), /¥300/, '第 4 次进入轮换到 ¥300 档')
    tree = mount(); assert.match(await boldTierText(), /¥20/, '第 5 次进入回到第 1 档 ¥20(列表长度取模回绕)')

    // 收尾:停掉残留定时器,还原全局桩
    for (const cell of hookState.get(Inline).cells) if (cell && typeof cell.cleanup === 'function') cell.cleanup()
    globalThis.setTimeout = realTimeout
    globalThis.fetch = baseFetch
    delete globalThis.localStorage
  }

  /* ── 6. 未登录登录卡片:等待态底部整行等宽「点击登录」,点击复制登录链接并 toast ── */
  {
    const code = 'a'.repeat(64)
    const pairUrl = 'https://bank.skillpie.cn/?pair=' + code
    const baseFetch = globalThis.fetch
    const calls = []
    globalThis.fetch = async (_url, init) => {
      const body = JSON.parse(init.body)
      calls.push(body)
      if (body.action === 'pair-start') return { json: async () => ({ ok: true, code }) }
      if (body.action === 'open-external') return { json: async () => ({ ok: false }) }
      if (body.action === 'pair-poll') return { json: async () => ({ ok: true, status: 'pending' }) }
      return { json: async () => ({ ok: true }) }
    }
    const copied = []
    const navDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
    Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (t) => { copied.push(t) } } }, configurable: true })
    const docDesc = Object.getOwnPropertyDescriptor(globalThis, 'document')
    globalThis.document = {
      createElement: () => ({ style: {}, value: '', select() {} }),
      body: { appendChild() {}, removeChild() {} },
      execCommand: () => false,
    }
    const waitUntil = async (cond, label) => {
      for (let i = 0; i < 200 && !cond(); i++) await new Promise((r) => setTimeout(r, 5))
      assert.ok(cond(), '等待超时: ' + label)
    }
    const Overlay = comps['dsh-tokenbank-auth']
    assert.ok(Overlay, '注册了登录入口浮层')
    store.set({ authOpen: true, loggedIn: false, portalUrl: 'https://bank.skillpie.cn', notify: null, anchor: { right: 300, top: 400 } })
    hookState.delete(Overlay)
    const overlayTree = render(Overlay, {})
    const cardNode = findAll(overlayTree, (n) => typeof n.type === 'function' && n.type.name === 'AuthCard')[0]
    assert.ok(cardNode, '未登录渲染 AuthCard')
    const AuthCardComp = cardNode.type
    hookState.delete(AuthCardComp)
    render(AuthCardComp, cardNode.props)
    flush(AuthCardComp) // 只执行首帧 effect:申请配对码 + 空轮询直接返回
    await waitUntil(() => hookState.get(AuthCardComp).cells[0].value === code, '收到配对码')
    await waitUntil(() => calls.some((c) => c.action === 'open-external'), '自动打开浏览器尝试')
    // 自动打开失败也不应进入失败态:仍是等待卡片,带「点击登录」
    const card = render(AuthCardComp, cardNode.props)
    const btn = findAll(card, (n) => n.type === 'button' && text(n) === '点击登录')[0]
    assert.ok(btn, '等待态底部有「点击登录」按钮')
    assert.equal(btn.props.style.width, '100%', '「点击登录」占满整行')
    assert.equal(btn.props.disabled, false, '拿到配对码后按钮可用')
    btn.props.onClick()
    await waitUntil(() => store.state.notify != null, '点击登录后 toast')
    assert.equal(copied[0], pairUrl, '点击后把登录链接复制到剪贴板')
    assert.equal(store.state.notify.kind, 'success', '复制成功为 success toast')
    assert.equal(store.state.notify.title, '登录链接已复制，请在浏览器中打开')
    assert.ok(calls.some((c) => c.action === 'open-external' && c.url === pairUrl), '点击时再次尝试打开系统浏览器')
    // 剪贴板 API 被拒且 execCommand 失败:提示复制失败并带上链接原文
    Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async () => { throw new Error('denied') } } }, configurable: true })
    store.set({ notify: null })
    btn.props.onClick()
    await waitUntil(() => store.state.notify != null, '复制失败 toast')
    assert.equal(store.state.notify.kind, 'error', '复制失败为 error toast')
    assert.equal(store.state.notify.title, '复制失败，请手动复制登录链接')
    assert.equal(store.state.notify.detail, pairUrl, '失败提示带出链接原文便于手动复制')
    // 收尾:还原桩
    globalThis.fetch = baseFetch
    if (navDesc) Object.defineProperty(globalThis, 'navigator', navDesc); else delete globalThis.navigator
    if (docDesc) Object.defineProperty(globalThis, 'document', docDesc); else delete globalThis.document
  }

  // 支付宝彻底退出插件:三份源码都不再引用(文案、收银台页、打开外部浏览器)
  for (const file of ['lib/client.js', 'lib/index.js', 'lib/tb.js', 'locale/zh.json', 'locale/en.json']) {
    const code = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8')
    assert.doesNotMatch(code, /alipay|支付宝|rechargeOpenPay/i, file + ' 不再引用支付宝')
  }
  console.log('dsh-tokenbank smoke: all assertions passed')
} finally {
  for (const dispose of routeDisposers.splice(0)) dispose()
  portal.close()
  if (typeof portal.closeAllConnections === 'function') portal.closeAllConnections()
}
