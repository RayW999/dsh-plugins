// 非会员点击会员专享模型:阻止切换并弹「需要开通会员」提示的冒烟测试。
// 桩 React/document/fetch/remote,验证:
// ① status 的 isMember 写入 tbStore ② 非会员点会员模型被捕获阶段拦截且弹 toast
// ③ 会员点同一个模型不被拦截 ④ 非会员点普通模型不被拦截
// ⑤ dispose 时移除拦截监听(与模型同步监听一起释放)。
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

const listeners = [] // { type, fn, capture }
const document = {
  head: {
    appendChild(el) { el.parentNode = document.head },
    removeChild(el) { assert.equal(el.parentNode, document.head, 'removeChild 只能移除 head 的子节点'); el.parentNode = null },
  },
  createElement: (tag) => ({ tag, id: '', textContent: '', parentNode: null }),
  addEventListener(type, fn, capture) { listeners.push({ type, fn, capture }) },
  removeEventListener(type, fn, capture) {
    const i = listeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === capture)
    if (i >= 0) listeners.splice(i, 1)
  },
}
globalThis.document = document

let now = 1_000_000
Date.now = () => now

let statusIsMember = false
let statusPaidBalance = 0
const calls = []
const gatewayModels = [{ id: 'glm-4', input: ['text'] }, { id: 'glm-vip', input: ['text'], memberOnly: true }]
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body)
  calls.push(body.action)
  const reply = (payload) => ({ json: async () => Object.assign({ ok: true }, payload) })
  if (body.action === 'status') {
    return reply({
      loggedIn: true, isMember: statusIsMember, account: { paid_balance_nano_usd: statusPaidBalance }, accessKey: 'key-1',
      baseURL: 'https://gw', portalUrl: 'https://p',
    })
  }
  if (body.action === 'gateway-models') {
    return reply({ models: gatewayModels, protocol: 'openai-completions', accessKey: 'key-1' })
  }
  throw new Error('unexpected action ' + body.action)
}

const remote = {
  credentials: { set: async () => {} },
  settings: {
    describe: async () => ({ writable: true, namespaces: [{ ns: 'llm-pi-ai', value: {}, revision: 7 }] }),
    mutate: async () => {},
  },
}

const effects = []
const components = {}
const ctx = {
  locale: {
    register: () => {},
    bind: () => (k) => (k === 'memberOnlyToast' ? '切换模型失败：需要开通会员' : k === 'memberOnlyToastDetail' ? '该模型为会员专享，且仅可使用充值本金；请先充值后再使用' : k),
    subscribe() { return () => {} },
  },
  slots: { inject(n, fn) { fn() }, register(desc, Comp) { components[desc.id] = Comp } },
  remote, effect(f) { effects.push(f) },
}
let out
globalThis.window = {
  setInterval: () => 0, clearInterval: () => {}, setTimeout: () => 0, clearTimeout: () => {},
  __ModuleLoader__: { load(m) { out = m.factory((n) => ({ react: React, 'react-dom': { createPortal: () => {} } })[n] || {}) } },
}
// eslint-disable-next-line no-eval
eval(code)
out.apply(ctx)

const tick = () => new Promise((r) => setImmediate(r))
const drain = async () => { for (let i = 0; i < 12; i++) await tick() }
const clickCaptureListeners = () => listeners.filter((l) => l.type === 'click' && l.capture === true)
const store = window.__TB__.store

// 模拟挂载 ComposerEntry:status → isMember 写入 tbStore,并拉取目录得到会员模型集合
components['dsh-tokenbank-entry']()
await drain()
assert.equal(calls[0], 'status', '挂载应先查 status')
assert.equal(store.get().isMember, false, 'status 的 isMember=false 应写入 tbStore')
assert.equal(store.get().memberPaidBalanceNanoUSD, 0, 'status 的充值余额应写入 tbStore')
assert.equal(calls.includes('gateway-models'), true, '登录态挂载应拉一次目录')

// 构造一条模型菜单行(button[role="menuitemradio"])点击事件
const fireModelClick = (modelId) => {
  const label = { getAttribute: (name) => (name === 'data-model-id' ? modelId : null) }
  const row = { querySelector: (sel) => (sel.startsWith('span[data-provider-id="tokenbank"][data-model-id') ? label : null) }
  const target = { closest: (sel) => (sel === 'button[role="menuitemradio"]' ? row : null) }
  const ev = {
    target,
    prevented: false, stopped: false, immediate: false,
    preventDefault() { this.prevented = true },
    stopPropagation() { this.stopped = true },
    stopImmediatePropagation() { this.immediate = true },
  }
  for (const l of clickCaptureListeners()) l.fn(ev)
  return ev
}

// ② 非会员点会员模型 → 拦截并弹 toast
store.set({ notify: null })
let ev = fireModelClick('glm-vip')
assert.equal(ev.prevented, true, '非会员点会员模型应 preventDefault')
assert.equal(ev.stopped, true, '非会员点会员模型应阻止冒泡(宿主不切换)')
assert.equal(ev.immediate, true, '非会员点会员模型应 stopImmediatePropagation')
assert.equal(store.get().notify && store.get().notify.kind, 'error', '应弹出错误提示')
assert.equal(store.get().notify && store.get().notify.title, '切换模型失败：需要开通会员', 'toast 标题应为需要开通会员')
assert.match(String(store.get().notify && store.get().notify.detail), /会员专享/, 'toast 详情应说明会员专享')
assert.equal(store.get().notify && store.get().notify.detail, '该模型为会员专享，且仅可使用充值本金；请先充值后再使用', 'toast 详情应说明会员模型仅可使用充值本金')

// ③ 会员点同一个模型 → 放行
statusIsMember = true
statusPaidBalance = 5_000_000_000
components['dsh-tokenbank-entry']()
await drain()
assert.equal(store.get().isMember, true, 'status 的 isMember=true 应写入 tbStore')
assert.equal(store.get().memberPaidBalanceNanoUSD, statusPaidBalance, 'status 的充值余额应写入 tbStore')
store.set({ notify: null })
ev = fireModelClick('glm-vip')
assert.equal(ev.prevented, false, '会员点会员模型不应被拦截')
assert.equal(store.get().notify, null, '会员点会员模型不应弹提示')

// ③b 会员但充值余额耗尽 → 仍拦截并提示（仅充值余额可用于会员模型）
statusPaidBalance = 0
components['dsh-tokenbank-entry']()
await drain()
assert.equal(store.get().isMember, true)
assert.equal(store.get().memberPaidBalanceNanoUSD, 0)
store.set({ notify: null })
ev = fireModelClick('glm-vip')
assert.equal(ev.prevented, true, '充值余额为 0 时会员模型也应被拦截')
assert.equal(store.get().notify && store.get().notify.kind, 'error')

// ④ 非会员点普通模型 → 放行
statusIsMember = false
components['dsh-tokenbank-entry']()
await drain()
assert.equal(store.get().isMember, false)
store.set({ notify: null })
ev = fireModelClick('glm-4')
assert.equal(ev.prevented, false, '普通模型不应被拦截')
assert.equal(store.get().notify, null, '普通模型不应弹提示')

// 非会员行不是 TokenBank provider(date-provider-id 不同):不拦截
ev = (() => {
  const row = { querySelector: () => null }
  const target = { closest: (sel) => (sel === 'button[role="menuitemradio"]' ? row : null) }
  const e = { target, prevented: false, preventDefault() { this.prevented = true }, stopPropagation() {}, stopImmediatePropagation() {} }
  for (const l of clickCaptureListeners()) l.fn(e)
  return e
})()
assert.equal(ev.prevented, false, '其它 provider 的行不应被拦截')

// ⑤ dispose 释放监听
assert.equal(clickCaptureListeners().length, 2, '应有同步 + 拦截两个捕获监听')
const disposers = effects.map((f) => f()).filter((x) => typeof x === 'function')
for (const d of disposers) d()
assert.equal(clickCaptureListeners().length, 0, 'dispose 后应移除所有 click 监听')
console.log('dsh-tokenbank member-guard: OK')
