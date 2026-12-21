// 点击模型菜单「模型」行立即同步模型的冒烟:桩 React/document/fetch/remote,
// 验证 ① 捕获阶段监听的注册与释放 ② 点「模型」行触发 status→gateway-models→credentials.set→settings.mutate
// ③ 每次点击都查(不节流) ④ 与已存 profile 一致时跳过 settings 写入 ⑤ 一级触发器/其它行/未登录不动作 ⑥ revision 来自数组形 namespaces
// ⑦ 模型标签(刷新后挂载即拉目录补标签,失败可重试;memberOnly/shared 只进 <style> 的 ::after 规则,不进 provider profile;
//    语言切换/目录变化会重写,dispose 移除)。
import fs from 'node:fs'
import assert from 'node:assert'

const code = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
const React = new Proxy({}, { get: (t, k) => {
  if (k === 'createElement') return (type, props, ...ch) => ({ type, props, children: ch })
  if (k === 'useState') return (v) => [typeof v === 'function' ? v() : v, () => {}]
  if (k === 'useRef') return (v) => ({ current: v })
  if (k === 'useCallback' || k === 'useMemo') return (f) => f
  return typeof k === 'string' && /^use/.test(k) ? (f) => (typeof f === 'function' ? f() : f) : () => {}
} })

/* ── document 桩:记录 click 监听器与 createElement 出来的元素(断言 <style> 文本) ── */
const listeners = [] // { type, fn, capture }
const created = [] // document.createElement 的返回值,按创建顺序
const document = {
  head: {
    appendChild(el) { el.parentNode = document.head },
    removeChild(el) { assert.equal(el.parentNode, document.head, 'removeChild 只能移除 head 的子节点'); el.parentNode = null },
  },
  createElement: (tag) => { const el = { tag, id: '', textContent: '', parentNode: null }; created.push(el); return el },
  addEventListener(type, fn, capture) { listeners.push({ type, fn, capture }) },
  removeEventListener(type, fn, capture) {
    const i = listeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === capture)
    if (i >= 0) listeners.splice(i, 1)
  },
}
globalThis.document = document

/* ── 时钟桩 ── */
let now = 1_000_000
Date.now = () => now

/* ── fetch 桩:记录 action 序列 ── */
const calls = []
const profile = { displayName: 'TokenBank', apiKeyEnv: 'TOKENBANK_API_KEY', api: 'openai-completions', baseURL: 'https://gw/v1', models: [{ id: 'glm-4' }] }
let loggedIn = true
let currentAccessKey = 'key-1'
let storedProvider = undefined // describe 返回的 providers.tokenbank
let gatewayBaseURL = 'https://gw'
let gatewayProtocol = 'openai-completions'
// host 半用 memberOnly / shared 标明两类模型,客户端只拿它们生成标签
let gatewayModels = [{ id: 'glm-4', input: ['text'], shared: true }, { id: 'glm-vip', input: ['text'], memberOnly: true }]
let failGatewayOnce = false // 置 true 时下一次 gateway-models 请求失败
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body)
  calls.push(body.action)
  const reply = (payload) => ({ json: async () => Object.assign({ ok: true }, payload) })
  if (body.action === 'status') return reply({ loggedIn, accessKey: loggedIn ? currentAccessKey : undefined, baseURL: gatewayBaseURL, portalUrl: 'https://p' })
  if (body.action === 'gateway-models') {
    if (failGatewayOnce) { failGatewayOnce = false; throw new Error('gateway-models unavailable') }
    return reply({ models: gatewayModels, protocol: gatewayProtocol })
  }
  throw new Error('unexpected action ' + body.action)
}

/* ── remote 桩:settings.describe 的 namespaces 是数组(与运行时 typert 契约一致) ── */
const mutations = [] // settings.mutate 写入的 provider profile
let credentialConfigured = true
const remote = {
  credentials: {
    set: async (ref, value) => { calls.push('credentials.set:' + ref + '=' + value) },
    describe: async (refs) => ({ [refs[0]]: { configured: credentialConfigured, writable: true } }),
  },
  settings: {
    describe: async () => ({ writable: true, namespaces: [{ ns: 'llm-deepseek', value: {}, revision: 3 }, { ns: 'llm-pi-ai', value: { providers: storedProvider ? { tokenbank: storedProvider } : {} }, revision: 7 }] }),
    mutate: async (ns, ops, expectedRevision) => {
      mutations.push(ops[0].value)
      calls.push('settings.mutate:' + ns + ':' + ops[0].path.join('/') + '@' + expectedRevision)
    },
  },
}

const effects = []
const components = {} // 槽 id → 组件函数(桩 React 下直接调用即可跑 mount effect)
const localeListeners = new Set() // ctx.locale.subscribe 的监听(语言切换/词典登记时通知)
let memberLabel = '会员' // bind(NS)('memberTag') 的返回值
let sharedLabel = '共享' // bind(NS)('sharedTag') 的返回值
const ctx = {
  locale: {
    register: () => {},
    bind: () => (k) => (k === 'memberTag' ? memberLabel : k === 'sharedTag' ? sharedLabel : k),
    subscribe(fn) { localeListeners.add(fn); return () => localeListeners.delete(fn) },
  },
  slots: { inject(n, fn) { fn() }, register(desc, Comp) { components[desc.id] = Comp } },
  remote, effect(f) { effects.push(f) },
}
let out
// ComposerEntry 挂载后会拉一次配额告警并每 60s 轮询:桩定时器永不触发,其请求由 fetch 桩拒绝、
// 调用方自行 catch,不计入下面的 action 序列断言。
const storage = new Map()
globalThis.window = {
  setInterval: () => 0, clearInterval: () => {}, setTimeout: () => 0, clearTimeout: () => {},
  localStorage: {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)) },
    removeItem: (k) => { storage.delete(k) },
  },
  __ModuleLoader__: { load(m) { out = m.factory((n) => ({ react: React, 'react-dom': { createPortal: () => {} } })[n] || {}) } },
}
// eslint-disable-next-line no-eval
eval(code)
out.apply(ctx)

const tick = () => new Promise((r) => setImmediate(r))
const drain = async () => { for (let i = 0; i < 12; i++) await tick() }
const clickListener = () => listeners.find((l) => l.type === 'click' && l.capture === true)
// hit=false 模拟点击目标不在任何 menuitem 里(一级触发器/页面其它区域);rowText 是行内第一个 span 的文案
const fire = (rowText, hit = true) => clickListener().fn({ target: { closest: (sel) => (hit && sel === 'button[role="menuitem"]' ? { querySelector: (s) => (s === 'span' ? { textContent: rowText } : null) } : null) } })

/* 模型标签断言用的辅助:<style id="tb-member-tag-style"> 的文本应等于两条「选择器列表 + 声明块」 */
const memberStyle = () => created.find((el) => el.tag === 'style' && el.id === 'tb-member-tag-style')
const tagSelectors = (...ids) => ids.map((id) => `span[data-provider-id="tokenbank"][data-model-id="${id}"]:not([class*=triggerLabel]):not([class*=triggerLabel] *)::after`).join(',')
const tagBase = ';display:inline-block;flex:none;margin-left:4px;padding:0 6px;border-radius:999px;font-size:11px;line-height:16px;font-style:normal;letter-spacing:0;text-align:center;white-space:nowrap;vertical-align:baseline;position:relative;top:-0.05em'
const memberRule = (label, ids = ['glm-vip']) => ids.length ? tagSelectors(...ids) + `{content:"${label}"${tagBase};font-weight:600;color:#fff;background:#ff4f1f}` : ''
const sharedRule = (label, ids = ['glm-4']) => ids.length ? tagSelectors(...ids) + `{content:"${label}"${tagBase};font-weight:500;color:var(--dsw-alias-state-business-primary,#2563eb);background:var(--dsw-alias-state-business-tertiary,#e8f1ff)}` : ''
const modelTags = (member, shared, memberIds = ['glm-vip'], sharedIds = ['glm-4']) => [memberRule(member, memberIds), sharedRule(shared, sharedIds)].filter(Boolean).join('\n')

/* ① 注册捕获阶段监听 */
assert(clickListener(), 'apply 应在 document 上注册捕获阶段 click 监听')
assert(!listeners.some((l) => l.type === 'click' && !l.capture), '不应注册冒泡阶段监听')
assert(memberStyle(), 'apply 应创建会员标签样式元素')
assert.equal(memberStyle().parentNode, document.head, '会员标签样式应挂到 head')
assert.equal(memberStyle().textContent, '', '拉到目录前标签样式应为空')

/* 非菜单项目标(一级触发器/页面其它区域)不动作 */
fire('', false)
await drain()
assert.deepEqual(calls, [], 'menuitem 之外的点击不应触发同步')

/* ⑤ 未登录(本地 tbStore.loggedIn 非 true):一个请求都不发 */
fire('模型')
await drain()
assert.deepEqual(calls, [], '未登录态点「模型」行不应发出任何请求')
// 模拟 ComposerEntry 挂载:status → tbStore.loggedIn = true;登录态下顺手拉一次目录补会员标签。
// 第一次让 gateway-models 失败:标签保持为空,且允许下次挂载重试
failGatewayOnce = true
components['dsh-tokenbank-entry']()
await drain()
assert.deepEqual(calls, ['status', 'gateway-models'], '挂载查一次 status,登录态再拉一次目录补标签(不写 credentials/settings)')
assert.equal(memberStyle().textContent, '', '目录拉取失败时标签保持为空')
calls.length = 0
components['dsh-tokenbank-entry']()
await drain()
// 已登录状态下挂载本就有两次 status(挂载查询 + 登录态刷新余额)
assert.deepEqual(calls, ['status', 'status', 'gateway-models'], '上次没拉到目录,再次挂载应重试')
assert.equal(memberStyle().textContent, modelTags('会员', '共享'), '刷新页面后首次挂载就应出会员/共享标签,不必等点击模型选择器')
calls.length = 0
components['dsh-tokenbank-entry']()
await drain()
assert.deepEqual(calls, ['status', 'status'], '已拉到目录后再次挂载不重复拉目录')
calls.length = 0

/* ② 点击 → 完整链路;⑥ revision 取自数组里 ns=llm-pi-ai 的视图 */
fire('模型')
await drain()
assert.deepEqual(calls, [
  'status', 'gateway-models', 'credentials.set:TOKENBANK_API_KEY=key-1', 'settings.mutate:llm-pi-ai:providers/tokenbank@7',
], '点「模型」行应触发 status→gateway-models→credentials.set→settings.mutate,且 expectedRevision=7')

/* ⑦ 模型标签:memberOnly/shared 只进 <style> 的 ::after 规则,不进 provider profile */
assert.deepEqual(mutations.at(-1).models, [{ id: 'glm-4', input: ['text'] }, { id: 'glm-vip', input: ['text'] }], 'memberOnly 不得进入 provider profile')
assert.equal(mutations.at(-1).baseURL, 'https://gw/v1', 'OpenAI completions 应补上网关 /v1 路径')

/* ③ 其它行与一级触发器都不触发;「模型」行每次点击都立即查(不节流) */
calls.length = 0
fire('推理等级')
await drain()
assert.deepEqual(calls, [], '点「推理等级」行不应触发同步')
fire('', false)
await drain()
assert.deepEqual(calls, [], '一级触发器(打开根菜单)不应触发同步')

fire('Model')
await drain()
assert.deepEqual(calls, ['status', 'gateway-models', 'settings.mutate:llm-pi-ai:providers/tokenbank@7'], '每次点「模型」行都立即查,但凭据未变时不重复写(避免宿主目录刷新闪烁)')

/* ④ 已存 profile 与将写入的一致 → 不写 settings;凭据也未变 → 不写 credentials
 * 已存 profile 含会员模型且不带 memberOnly:若 memberOnly 漏进 entries,比对必然不等,这里就会多出一次 settings.mutate */
storedProvider = { displayName: 'TokenBank', apiKeyEnv: 'TOKENBANK_API_KEY', api: 'openai-completions', baseURL: 'https://gw/v1', models: [{ id: 'glm-4', input: ['text'] }, { id: 'glm-vip', input: ['text'] }] }
calls.length = 0
fire('模型')
await drain()
assert.deepEqual(calls, ['status', 'gateway-models'], 'profile 与凭据均未变化时不写 settings/credentials')

/* profile 变化(模型多了)→ 重新写入 */
storedProvider = { ...profile, models: [{ id: 'glm-4' }] }
calls.length = 0
fire('模型')
await drain()
assert(calls.includes('settings.mutate:llm-pi-ai:providers/tokenbank@7'), '模型列表变化后应重新写入 provider')

/* 凭据 accessKey 变化(重新登录)→ 重新写入 credentials */
currentAccessKey = 'key-2'
calls.length = 0
fire('模型')
await drain()
assert.deepEqual(calls, ['status', 'gateway-models', 'credentials.set:TOKENBANK_API_KEY=key-2', 'settings.mutate:llm-pi-ai:providers/tokenbank@7'], 'accessKey 变化时应重写 credentials')

/* 凭据引用被删(describe configured=false)→ 下一次同步补写 */
credentialConfigured = false
calls.length = 0
fire('模型')
await drain()
assert.deepEqual(calls, ['status', 'gateway-models', 'credentials.set:TOKENBANK_API_KEY=key-2', 'settings.mutate:llm-pi-ai:providers/tokenbank@7'], '引用被删时应补写 credentials')
credentialConfigured = true

/* 服务端已登出但本地仍认为登录:status 无 accessKey → 不拉网关、不写 */
loggedIn = false
calls.length = 0
fire('模型')
await drain()
assert.deepEqual(calls, ['status'], '服务端未登录时只查一次 status 即止')

/* ⑨ 各协议的模型地址：OpenAI 两种协议补 /v1，Anthropic 让 SDK 自己拼 /v1/messages */
loggedIn = true
gatewayProtocol = 'openai-responses'
gatewayBaseURL = 'https://gw'
storedProvider = undefined
fire('模型')
await drain()
assert.equal(mutations.at(-1).api, 'openai-responses', '应保留服务端下发的 responses 协议')
assert.equal(mutations.at(-1).baseURL, 'https://gw/v1', 'OpenAI responses 也应补上网关 /v1 路径')

gatewayProtocol = 'openai-completions'
gatewayBaseURL = 'https://gw/v1/'
fire('模型')
await drain()
assert.equal(mutations.at(-1).baseURL, 'https://gw/v1', '已带 /v1 的地址不得重复追加')

gatewayProtocol = 'anthropic-messages'
gatewayBaseURL = 'https://gw/'
fire('模型')
await drain()
assert.equal(mutations.at(-1).api, 'anthropic-messages', '应保留服务端下发的 anthropic 协议')
assert.equal(mutations.at(-1).baseURL, 'https://gw', 'Anthropic SDK 自带 /v1/messages，不应再拼 /v1')
gatewayBaseURL = 'https://gw'
gatewayProtocol = 'openai-completions'

/* ⑧ 语言切换 / 目录变化 → 标签样式重写。先跑一遍 effect 拿到各 disposer(顺带接上 locale 订阅) */
const disposers = effects.map((f) => f()).filter((x) => typeof x === 'function')
assert.equal(localeListeners.size, 1, 'apply 应订阅语言变化以重写会员标签')
memberLabel = 'Member'
sharedLabel = 'Shared'
for (const fn of localeListeners) fn()
assert.equal(memberStyle().textContent, modelTags('Member', 'Shared'), '界面语言切换后两款标签文案应重写')

loggedIn = true
gatewayModels = [{ id: 'glm-4', input: ['text'], shared: true }, { id: 'glm-vip', input: ['text'], memberOnly: true }, { id: 'glm-vip-2', input: ['text'], memberOnly: true }]
storedProvider = undefined
fire('模型')
await drain()
assert.equal(memberStyle().textContent, modelTags('Member', 'Shared', ['glm-vip', 'glm-vip-2']), '多个会员模型共用一条规则,每个模型一个选择器')

/* 目录里不再有会员模型(换了账号/分组调整)→ 会员标签清掉,普通模型仍显示共享 */
gatewayModels = [{ id: 'glm-4', input: ['text'], shared: true }]
storedProvider = undefined
fire('Model')
await drain()
assert.equal(memberStyle().textContent, modelTags('Member', 'Shared', [], ['glm-4']), '没有会员模型时只保留共享标签')

/* /v1/models 回落列表没有分类字段:不能把未知模型猜成共享或会员 */
gatewayModels = [{ id: 'glm-4', input: ['text'] }, { id: 'glm-vip', input: ['text'] }]
storedProvider = undefined
fire('Model')
await drain()
assert.equal(memberStyle().textContent, '', '目录未带分类信息时两款标签都不显示')

/* ① dispose 释放监听、样式与 locale 订阅 */
for (const d of disposers) d()
assert(!clickListener(), 'dispose 后应移除 click 监听')
assert.equal(memberStyle().parentNode, null, 'dispose 后应移除会员标签样式')
assert.equal(localeListeners.size, 0, 'dispose 后应退订语言变化')
console.log('dsh-tokenbank model-sync: OK')
