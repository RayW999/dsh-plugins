// client 引用完整性冒烟:桩 React/ctx 执行 factory+apply,
// 防止「注册块引用了被误删的组件」这类 ReferenceError(语法检查抓不到)。
// 另覆盖词币交易排行榜的 client 分发:排行榜内嵌在交易弹窗右栏(无按钮、无子弹窗),
// 打开交易弹窗即挂载并发 wordcoin-leaderboard(period=week);接口 enabled:false 时收起整栏,且不引入轮询。
import fs from 'node:fs'
import assert from 'node:assert'
const code = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
const regs = []
const comps = {}
const pending = [] // 组件 effect:由测试显式执行(只执行排行榜面板的,TradePanel 的轮询 effect 不跑)
const React = new Proxy({}, { get: (t, k) => {
  if (k === 'createElement') return (type, props, ...ch) => ({ type, props, children: ch })
  if (k === 'useState') return (v) => [typeof v === 'function' ? v() : v, () => {}]
  if (k === 'useEffect') return (f) => { pending.push(f) }
  if (k === 'useRef') return (v) => ({ current: v })
  if (k === 'useCallback' || k === 'useMemo') return (f) => f
  return typeof k === 'string' && /^use/.test(k) ? (f) => (typeof f === 'function' ? f() : f) : () => {}
} })
const slotNames = []
const ctx = {
  locale: { register: () => {}, bind: () => (k) => ({ freeToken: '免费模型', sharedModelsBadge: '共享模型' }[k] || k) },
  slots: { inject(name, fn) { slotNames.push(name); fn() }, register(desc, Comp) { regs.push(desc.name || desc.id); if (Comp) comps[desc.id] = Comp } },
  remote: {}, effect(f) { f() },
}
let out
globalThis.window = { __ModuleLoader__: { load(m) { const r = (n) => ({ react: React, 'react-dom': { createPortal: () => {} } })[n] || {}; out = m.factory(r) } } }
// eslint-disable-next-line no-eval
eval(code)
out.apply(ctx)
for (const want of ['conversation.input.right', 'shell.overlay', 'settings.models.provider-card', 'settings.models.footer'])
  assert(slotNames.includes(want), 'missing inject: ' + want)
assert(regs.filter((n) => n === 'shell.overlay').length === 6, 'shell.overlay 需要 notify/auth/lowbalance/trading/messages/deposit 六个注册')
// 每日签到功能已下线，官网、新版插件和 host action 都不再保留签到入口。
assert.doesNotMatch(code, /api\('checkin-(?:status|do)'\)/, '新版账户面板不再请求签到接口')
const indexCode = fs.readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
assert.doesNotMatch(indexCode, /case 'checkin-(?:status|do)':/, '签到 host action 已移除')
const tbCode = fs.readFileSync(new URL('../lib/tb.js', import.meta.url), 'utf8')
assert.doesNotMatch(tbCode, /checkinStatus|doCheckin/, '签到 API 客户端已移除')
// 推广入口同样从新版 UI 下线，但旧插件依赖的 host action 保留。
assert.doesNotMatch(code, /api\('promo-summary'\)/, '新版账户面板不再请求推广概览')
assert.doesNotMatch(code, /PromoOverlay|promoOpen/, '新版不再挂载推广弹窗')
assert.match(indexCode, /case 'promo-summary':/, '保留旧插件的推广概览动作')
// 买入可被单独关闭，卖出不受影响；服务端 reason=buy_disabled 映射为具体提示。
assert.match(code, /case 'buy_disabled': return pageT\('buyClosedDetail'\)/, '买入关闭原因有用户可读提示')
assert.match(code, /account\.limits\.buy_open === false/, '新版账户面板遵守仅关闭买入开关')
// 站内信入口只保留在账户弹窗标题行右上角。
assert.equal((code.match(/h\(MessagesButton, null\)/g) || []).length, 1, '站内信按钮只渲染一次')
const titleRowStart = code.indexOf('h(TokenBankLogo, { size: 16, style:')
const titleRowEnd = code.indexOf('data && data.loggedIn', titleRowStart)
const messagesButtonAt = code.indexOf('h(MessagesButton, null)', titleRowStart)
assert.ok(messagesButtonAt > titleRowStart && messagesButtonAt < titleRowEnd, '站内信入口位于账户弹窗标题行')

/* ── wordcoin-leaderboard 分发 ─────────────────────────────────────────── */
const sent = []
let lbEnabled = true
globalThis.fetch = async (_url, init) => {
  const body = JSON.parse(init.body)
  sent.push(body.action + (body.period ? ':' + body.period : ''))
  const data = body.action === 'wordcoin-leaderboard'
    ? { leaderboard: { period: body.period, enabled: lbEnabled, generated_at_ms: 0, entries: [], me: { rank: null, qualified: false, on_board: false, volume_nano_usd: 0, buy_nano_usd: 0, sell_nano_usd: 0, trades: 0 } } }
    : { market: { trading: { enabled: true } }, account: {}, status: {} }
  return { json: async () => Object.assign({ ok: true }, data) }
}
const lbSent = () => sent.filter((c) => c.startsWith('wordcoin-leaderboard:'))
const findAll = (node, pred, out = []) => {
  if (node == null || typeof node !== 'object') return out
  if (Array.isArray(node)) { for (const c of node) findAll(c, pred, out); return out }
  if (pred(node)) out.push(node)
  return findAll(node.children, pred, out)
}
const text = (node) => node == null || typeof node !== 'object' ? String(node ?? '') : Array.isArray(node) ? node.map(text).join('') : text(node.children)

/* 未登录模型入口左侧徽标:必须显示「共享模型」 */
const entryTree = comps['dsh-tokenbank-entry']({})
const entryTag = findAll(entryTree, (n) => n.type === 'span' && n.props && n.props.className === 'tb-free-tag')[0]
assert.ok(entryTag, '未登录时模型入口应显示徽标')
assert.equal(text(entryTag), '共享模型', '未登录入口徽标应显示「共享模型」')
const tick = () => new Promise((resolve) => setImmediate(resolve))
const store = window.__TB__.store
// 渲染交易弹窗:TradingOverlay(shell.overlay 注册)→ TradePanel;桩 useState 每次重读 store,故入口收起能立即反映
const renderTrade = () => {
  const el = comps['dsh-tokenbank-trading']({})
  assert.equal(el.type.name, 'TradePanel')
  return el.type(el.props)
}
const isCardButton = (t) => ['buy', 'sell', 'tradeRecords'].includes(t)
const cardButtons = (tree) => findAll(tree, (n) => n.type === 'button').map(text).filter(isCardButton)
const isPanel = (n) => typeof n.type === 'function' && n.type.name === 'TradeLeaderboardPanel'
const findPanel = (tree) => findAll(tree, isPanel)[0]
const bodyGrid = (tree) => findAll(tree, (n) => n.props && n.props.className === 'tb-trade-body')[0]
const lbColumn = (tree) => findAll(tree, (n) => n.props && String(n.props.className || '').split(' ').includes('tb-trade-lb'))[0]

store.set({ tradingOpen: true, tradeView: null, leaderboardEnabled: null })
let tree = renderTrade()
assert.deepEqual(cardButtons(tree), ['buy', 'sell', 'tradeRecords'], '持仓卡按钮:价格卡标题行 买入 / 卖出,持仓卡标题行 交易记录(排行榜不再是按钮)')
assert.equal(bodyGrid(tree).props.style.gridTemplateColumns, 'minmax(0, 1fr) 260px', '交易弹窗主体:左栏 + 260px 排行榜栏')
assert.ok(isPanel(findAll(lbColumn(tree), isPanel)[0]), '排行榜挂在右栏')
const mainColumn = findAll(tree, (n) => n.props && String(n.props.className || '').split(' ').includes('tb-trade-main'))[0]
assert.equal(mainColumn.props.style.display, 'flex', '左栏是纵向 flex:上排价格 / 持仓 + 下面的实时行情')
assert.deepEqual(mainColumn.children[0].children.map((n) => n.props.style.flex), ['1 1 0', '1 1 0'], '价格 / 持仓左右并排(窄时自动换行)')
assert.equal(mainColumn.children[1].props.style.flex, '1 1 auto', '实时行情卡占满剩余高度')
const panelEl = findPanel(tree)
assert.ok(panelEl, '打开交易弹窗即挂载 TradeLeaderboardPanel')
const start = pending.length
const panelTree = panelEl.type(panelEl.props)
assert.equal(panelTree.type, 'div')
assert.equal(panelTree.props.className, 'tb-trade-lb-body', '排行榜面板是内嵌区块,不再是 TradeSubModal')
assert.equal(panelTree.props.style.display, 'flex')
assert.equal(panelTree.children.length, 3, '头部 / 列表滚动区 / 底栏')
assert.deepEqual([panelTree.children[1].props.style.flex, panelTree.children[1].props.style.overflowY], ['0 1 auto', 'auto'], '列表区自身滚动(不随弹窗拉伸)')
assert.equal(panelTree.children[1].props.style.height, 376, '列表区固定 8 行 × 46px + 上下内边距 8px')
for (const f of pending.splice(start)) f() // 面板的 effect:挂载即请求一次
await tick()
assert.deepEqual(lbSent(), ['wordcoin-leaderboard:week'], '面板挂载发一次 wordcoin-leaderboard(period=week)')

// 接口 enabled:false:记入 store,收起整个排行榜栏(下次打开交易弹窗时恢复,不轮询)
lbEnabled = false
tree = renderTrade()
const panelEl2 = findPanel(tree)
const start2 = pending.length
panelEl2.type(panelEl2.props)
for (const f of pending.splice(start2)) f()
await tick()
assert.equal(lbSent().length, 2)
assert.equal(store.get().leaderboardEnabled, false, '接口 enabled:false 记入 store')
const closedTree = renderTrade()
assert.equal(findPanel(closedTree), undefined, '收起整个排行榜栏')
assert.equal(bodyGrid(closedTree).props.style.gridTemplateColumns, 'minmax(0, 1fr)', '收起后左栏占满')
assert.doesNotMatch(code, /tradeView: 'leaderboard'/, '排行榜不再走 tradeView / 子弹窗')
assert.match(code, /tradingOpen: true, tradeView: null, leaderboardEnabled: null/, '再次打开交易弹窗(账户面板「交易」按钮)恢复排行榜栏')
assert.match(code, /meAvatar: \(data\.user && data\.user\.avatar_url\) \|\| ''/, '账户面板「交易」按钮把 /me 的头像带给排行榜贴底行(旧后端回落)')
const panelSource = code.slice(code.indexOf('function TradeLeaderboardPanel'), code.indexOf('function TradePanel('))
assert.doesNotMatch(panelSource, /setInterval|setTimeout/, '排行榜面板不轮询')
const depositSlotSource = code.slice(code.indexOf('function DepositSlot'), code.indexOf('function DepositHint('))
assert.doesNotMatch(depositSlotSource, /deposits-remove/, '取消托管只停用，不再永久移除托管记录')
assert.match(depositSlotSource, /api\('deposits-status', \{ id: state\.depositId, enabled: false \}\)/, '取消托管走状态切换')
assert.match(depositSlotSource, /state\.status === 'disabled' \? pageT\('depositSubmitNow'\)/, '被自动取消托管的凭据显示「立即托管」')
assert.match(depositSlotSource, /enabled: true/, '充值后可手动恢复托管')
assert.match(depositSlotSource, /\[isDeposited, depositStatus, busy\[0\]\]/, '托管状态变化时刷新按钮')
console.log('dsh-tokenbank client-wire: OK')
