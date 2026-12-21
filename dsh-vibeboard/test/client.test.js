/**
 * dsh-vibeboard 客户端半的冒烟测试：不依赖浏览器，也不依赖 DSH 进程。
 *
 * 用一个只够渲染一遍的 React 替身把组件树跑出来，确认：
 * - 模块注册、四处槽位注册（侧栏入口 / 主面板 / 文件卡「发布」/ 右侧边栏文档预览的「发布」）
 * - 入口页的卡片 ↔ 列表切换、空态、加载失败态
 * - 看板页：沙箱 iframe（allow-scripts）、定时刷新下拉、手动刷新
 * - 文件卡与右侧边栏文档预览工具条上的「发布」只对 HTML 页面出现
 */

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import vm from 'node:vm'

const file = new URL('../lib/client.js', import.meta.url)
const code = await readFile(file, 'utf8')

const NOW = '2026-12-03T12:00:00.000Z'
const VIBEBOARD = {
  id: 's1',
  name: '销售看板',
  htmlPath: '/work/sales/index.html',
  datasetId: 'd1',
  refreshSeconds: 60,
  createdAt: NOW,
  updatedAt: NOW,
  publishedAt: NOW,
  publishedFrom: { sessionId: 'sess-1', cwd: '/work' },
}
const DATASET = {
  id: 'd1',
  name: '订单',
  connectionId: 'c1',
  queries: [{ key: 'orders', sql: 'select * from orders' }],
  maxRows: 1000,
  createdAt: NOW,
  updatedAt: NOW,
  publishedFrom: null,
}
const OVERVIEW = {
  ok: true,
  vibeboards: [VIBEBOARD],
  datasets: [DATASET],
  connections: [{ id: 'c1', name: '示例库', kind: 'sqlite', readOnly: true, demo: true }],
  intervals: [0, 30, 60, 300],
  dependency: { datasource: true, echarts: true, llm: { available: true, reason: '' } },
}
const OPENED = {
  ok: true,
  vibeboard: VIBEBOARD,
  dataset: DATASET,
  html: { title: '销售看板', usesRuntime: true, charset: 'utf-8', hash: 'abc', size: 120, inlined: [] },
  data: { orders: { columns: ['n'], rows: [{ n: 1 }], rowCount: 1, truncated: false, elapsedMs: 1 } },
  errors: [],
  elapsedMs: 2,
  ranAt: NOW,
  srcdoc: '<!doctype html><html><body>看板</body></html>',
  lineOffsets: [{ before: 2, lines: 150 }],
  assets: { echarts: '/dsh-vibeboard/echarts.min.js' },
}

// ── 迷你渲染器：够把组件树跑一遍 ──────────────────────────────────────────

function createReact() {
  const cells = new Map()
  const ran = new Map()
  const callbacks = new Map()
  const stack = []
  const effects = []
  let index = 0
  // 上一帧渲染过的组件（按组件函数记）；这一帧没再渲染的就是卸载了，帧末跑它的 effect 清理。
  const rendered = new Set()
  let previousFrame = new Set()
  const current = () => stack[stack.length - 1]
  const cell = (initial) => {
    const owner = current()
    const list = cells.get(owner.component) ?? []
    const at = index++
    // 初始值是函数（惰性）时直接把返回值当 cell；对象直接当 cell；其余包成 { value }。
    if (!list[at]) list[at] = typeof initial === 'function' ? initial() : initial !== null && typeof initial === 'object' ? initial : { value: initial }
    cells.set(owner.component, list)
    return list[at]
  }
  const createElement = (type, props, ...children) => ({ type, props: { ...(props ?? {}), children: children.length <= 1 ? children[0] : children }, children })
  const React = {
    createElement,
    useState(initial) {
      const slot = cell(() => ({ value: typeof initial === 'function' ? initial() : initial }))
      return [
        slot.value,
        (next) => {
          slot.value = typeof next === 'function' ? next(slot.value) : next
        },
      ]
    },
    useRef(initial) {
      // 初始值要留在 cell 里：组件里 `React.useRef({ ... }).current` 拿到的就是初始对象（之前把内部的 current 函数当成 initial 交出去了）
      return cell(() => ({ current: initial }))
    },
    // 与真实 React 一致：依赖数组逐项 Object.is 比较，变了才重跑。
    useEffect(effect, deps) {
      const owner = current()
      const at = index++
      const done = ran.get(owner.component) ?? new Map()
      ran.set(owner.component, done)
      owner.effects.push(() => {
        const last = done.get(at)
        if (last !== undefined && deps && deps.length === last.deps.length && deps.every((value, i) => Object.is(value, last.deps[i]))) return
        // 依赖变了：先跑上一次的清理再重跑（与 React 一致；不清理的话旧定时器会一直活着）
        if (last !== undefined) last.run()
        const slot = { deps, cleanup: effect(), run() { if (typeof this.cleanup === 'function') this.cleanup(); this.cleanup = undefined } }
        done.set(at, slot)
        const record = () => slot.run()
        record.component = owner.component
        effects.push(record)
      })
    },
    useCallback(fn, deps) {
      const owner = current()
      const at = index++
      const slots = callbacks.get(owner.component) ?? []
      callbacks.set(owner.component, slots)
      const last = slots[at]
      if (!last || !deps || deps.length !== last.deps.length || deps.some((value, i) => !Object.is(value, last.deps[i]))) slots[at] = { fn, deps }
      return slots[at].fn
    },
  }
  return {
    React,
    /** 渲染：函数组件就地调用，宿主元素保留为 { type, props, children }。 */
    render(node) {
      if (node === null || node === undefined || typeof node === 'boolean') return null
      if (typeof node === 'string' || typeof node === 'number') return String(node)
      if (Array.isArray(node)) return node.map((child) => this.render(child))
      if (typeof node.type === 'function') {
        const owner = { component: node.type, effects: [], done: new Set() }
        stack.push(owner)
        index = 0
        let output
        try {
          output = node.type(node.props)
        } finally {
          stack.pop()
        }
        const tree = this.render(output)
        for (const run of owner.effects) run()
        rendered.add(node.type)
        return tree
      }
      const element = { type: node.type, props: node.props, children: node.children.map((child) => this.render(child)) }
      // 带 ref 的 iframe：ref.current 指向渲染出的元素，contentWindow 跨次渲染保持同一个对象
      if (node.type === 'iframe' && node.props.ref && typeof node.props.ref === 'object') {
        element.contentWindow = node.props.ref.current?.contentWindow ?? { posted: [], postMessage(message) { this.posted.push(message) } }
        node.props.ref.current = element
      }
      return element
    },
    cleanups: effects,
    /** 渲染一整帧：结束时跑掉这一帧没再渲染的组件的 effect 清理（= 卸载），并把这些清理从待办里拿掉。 */
    frame(node) {
      rendered.clear()
      try {
        return this.render(node)
      } finally {
        for (const component of previousFrame) {
          if (rendered.has(component)) continue
          // 卸载：跑它的 effect 清理；再挂载回来是全新的实例，effect / callback 槽清空，状态回到初始值
          const done = ran.get(component)
          if (done) for (const slot of done.values()) slot.run()
          for (const record of [...effects]) if (record.component === component) effects.splice(effects.indexOf(record), 1)
          for (const map of [ran, callbacks, cells]) map.delete(component)
        }
        previousFrame = new Set(rendered)
      }
    },
  }
}

function flatten(tree) {
  if (!tree || typeof tree !== 'object') return []
  if (Array.isArray(tree)) return tree.flatMap(flatten)
  return [tree, ...flatten(tree.children)]
}
const dump = (tree) =>
  flatten(tree)
    .filter((node) => typeof node.type === 'string')
    .map((node) => [node.type, node.props.className ?? '', node.props['aria-label'] ?? '', node.props.value ?? '', text(node).slice(0, 40)].join(' | '))
    .join('\n')
const byClass = (tree, className) => flatten(tree).filter((node) => typeof node.type === 'string' && String(node.props.className ?? '').split(' ').includes(className))
const textOf = (tree) =>
  flatten(tree)
    .map((node) => (typeof node.type === 'string' ? '' : ''))
    .join('') || ''
function text(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(text).join('')
  if (typeof node === 'object') return text(node.children)
  return ''
}

/** 极简假定时器：只支持 interval（入口页轮询、看板定时刷新够用），语义同真实定时器——到点触发后按周期续约。 */
function fakeTimers() {
  let now = 0
  let seq = 0
  const map = new Map()
  const add = (fn, ms, once) => {
    const id = ++seq
    map.set(id, { fn, ms, at: now + ms, once })
    return id
  }
  return {
    setInterval: (fn, ms) => add(fn, ms, false),
    clearInterval: (id) => map.delete(id),
    setTimeout: (fn, ms) => add(fn, ms, true),
    clearTimeout: (id) => map.delete(id),
    pending: () => map.size,
    tick(ms) {
      const end = now + ms
      for (;;) {
        const due = [...map].filter(([, item]) => item.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
        if (!due) break
        now = due[1].at
        if (due[1].once) map.delete(due[0])
        else due[1].at += due[1].ms
        due[1].fn()
      }
      now = end
    },
  }
}

async function flush(times = 12) {
  for (let round = 0; round < times; round++) await new Promise((resolve) => setImmediate(resolve))
}

function setup(t, { respond = () => ({ ok: true }), theme = null, timers = fakeTimers(), services = {} } = {}) {
  const renderer = createReact()
  const styles = []
  const calls = []
  const panels = []
  const registrations = []
  const locales = []
  const document = {
    visibilityState: 'visible',
    addEventListener() {},
    removeEventListener() {},
    createElement(tag) {
      return { tagName: tag, textContent: '', setAttribute() {}, remove() {} }
    },
    head: { appendChild(node) { styles.push(node) } },
  }
  let captured = null
  const windowListeners = {}
  const sandbox = {
    console,
    document,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    setImmediate,
    URL,
    Blob,
    AbortSignal,
    AbortController,
    localStorage: { getItem: () => null, setItem() {} },
    fetch(url, init) {
      const body = JSON.parse(init.body)
      calls.push({ url, body })
      return Promise.resolve({ json: () => Promise.resolve(respond(body)) })
    },
    window: {
      location: { href: 'http://127.0.0.1:65016/' },
      addEventListener(type, listener) { windowListeners[type] = listener },
      removeEventListener(type, listener) {
        if (windowListeners[type] === listener) delete windowListeners[type]
      },
      __ModuleLoader__: { load(definition) { captured = definition } },
    },
  }
  if (theme) {
    // 这版宿主把 token 定义在 <body> 上：<html> 上一个都读不到
    document.documentElement = {}
    document.body = {}
    sandbox.getComputedStyle = (root) => ({ getPropertyValue: (name) => (root === document.body ? theme[name] || '' : '') })
  }
  vm.runInNewContext(code, sandbox, { filename: 'client.js' })
  assert.ok(captured, 'the bundle must register a module factory')
  assert.equal(captured.id, 'dsh-vibeboard')
  const client = captured.factory((request) => {
    if (request === 'react') return renderer.React
    if (request === 'react-dom') return { createPortal: (child) => child }
    throw new Error('unexpected require: ' + request)
  })
  const ctx = {
    get(name) {
      // 可选服务（宿主的文件保存等）由用例按需提供
      if (Object.hasOwn(services, name)) return services[name]
      return name === 'layout' ? { selectPanel(id) { panels.push(id) } } : undefined
    },
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') renderer.cleanups.push(cleanup)
    },
    locale: {
      register(ns, table) { locales.push({ ns, ...table }); return () => {} },
      bind() {
        // 报错横幅的文案给出带占位符的模板：client 自己会插值，这样能断言传进去的参数（行号）
        const templates = { pageError: 'ERR<{error}>', vibeboardLoadFailed: 'LOADFAILED <{error}>', pageUnresponsive: 'UNRESPONSIVE <{reason}|{count}>', pageReloaded: 'RELOADED <{reason}|{count}>', pageErrorAt: 'AT<{line}>', downloadSaved: 'SAVED {path}', downloadFailed: 'FAILED {error}', queryParamMismatch: 'MISMATCH {names} / {dataset}', toolsNotRegistered: 'TOOLS <{error}>', insightFailed: 'insightFailed <{error}>', insightNote: 'insightNote <{time}>' }
        return (key, params) => templates[key] || (params ? key + ':' + Object.values(params).join(',') : key)
      },
    },
    slots: {
      inject(name, callback) { callback() },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }
  client.apply(ctx)
  const registration = (name) => {
    const row = registrations.find((item) => item.options.name === name)
    assert.ok(row, `must register ${name}`)
    return row
  }
  t.after(() => { for (const cleanup of renderer.cleanups.splice(0)) cleanup() })
  return { renderer, styles, calls, panels, registrations, locales, registration, sandbox, client, timers, emit: (type, event) => windowListeners[type]?.(event) }
}

// ── 用例 ──────────────────────────────────────────────────────────────────

/** 组件必须经由渲染器调用（而不是直接当函数调），hook 才知道当前组件是谁。 */
function mount(renderer, Component, props = {}) {
  return renderer.frame(renderer.React.createElement(Component, props))
}

test('client bundle：模块注册、槽位注册、样式注入', (t) => {
  const harness = setup(t)
  assert.equal(harness.client.name, 'dsh-vibeboard')
  assert.deepEqual([...harness.client.inject].sort(), ['layout', 'locale', 'slots'])
  assert.equal(harness.styles.length, 1, 'the bundle injects its stylesheet once')
  const css = harness.styles[0].textContent
  assert.equal(css.includes('.dsc-page'), true)
  assert.equal(css.includes('--dsw-alias-bg-base'), true)
  assert.doesNotMatch(code, /require\(["']@deepseek-ai\//, '插件不得 require 宿主的 Client 包')

  const main = harness.registration('main')
  assert.equal(main.options.key, 'vibeboard')
  assert.equal(main.options.locale, 'dsh-vibeboard')
  const sidebar = harness.registration('sidebar.panellist')
  assert.equal(sidebar.options.id, 'vibeboard')
  assert.equal(typeof sidebar.options.order, 'number')
  // 发布入口只保留面板页头的「发布页面」：对话里的 HTML 产物往往不止一个，不在文件卡 / 文档预览工具条上加按钮
  const slotNames = harness.registrations.map((item) => item.options.name)
  assert.equal(slotNames.includes('deliverables.file.actions'), false, '不往文件卡上加「发布」')
  assert.equal(slotNames.includes('sidebar.right.tab.document.actions'), false, '不往文档预览工具条上加「发布」')
  for (const cleanup of harness.renderer.cleanups.splice(0)) cleanup()
})

test('入口页：加载 → 卡片 → 列表 → 打开看板（沙箱 iframe）→ 手动刷新', async (t) => {
  const harness = setup(t, { respond: (body) => (body.action === 'overview' ? OVERVIEW : body.action === 'vibeboard-open' ? OPENED : { ok: true }) })
  const Page = harness.registration('main').component
  const { renderer } = harness

  // 加载中
  let tree = mount(renderer, Page)
  assert.equal(byClass(tree, 'dsc-spinner').length, 1)
  await flush()

  // 总览到达：一张卡片，徽标说明绑定了取数脚本、每 1 分钟刷新
  tree = mount(renderer, Page)
  assert.equal(byClass(tree, 'dsc-card').length, 1)
  assert.equal(byClass(tree, 'dsc-row').length, 0)
  assert.ok(text(tree).includes('销售看板'))
  assert.ok(text(tree).includes('vibeboardCount'))
  assert.equal(text(tree).includes('dsh-vibeboard'), false, '文案全部经过 locale')

  // 卡片 / 列表分段切换
  const tabs = byClass(tree, 'dsc-seg-tab')
  assert.equal(tabs.length, 2)
  tabs[1].props.onClick()
  tree = mount(renderer, Page)
  assert.equal(byClass(tree, 'dsc-row').length, 1)
  assert.equal(byClass(tree, 'dsc-card').length, 0)
  assert.equal(tabs[1].props['aria-selected'], false, '受控值来自状态，而不是组件内部')

  // 打开看板：页面在 sandbox="allow-scripts" 的 iframe 里
  byClass(tree, 'dsc-row')[0].props.onClick()
  tree = mount(renderer, Page)
  const frame = () => flatten(mount(renderer, Page)).find((node) => node.type === 'iframe')
  await flush()
  let iframe = frame()
  assert.ok(iframe, 'must render the sandboxed frame')
  assert.equal(iframe.props.sandbox, 'allow-scripts')
  assert.equal(String(iframe.props.srcDoc).includes('看板'), true)
  assert.doesNotMatch(String(iframe.props.srcDoc), /allow-same-origin/)
  let toolbar = byClass(mount(renderer, Page), 'dsc-select').find((node) => node.props['aria-label'] === 'autoRefresh')
  assert.equal(toolbar.props.value, '60')

  // 手动刷新：带 knownHash，页面没变时不重载 iframe
  const before = harness.calls.filter((call) => call.body.action === 'vibeboard-open').length
  const refreshButton = byClass(mount(renderer, Page), 'dsc-btn').find((node) => text(node) === 'refreshNow')
  assert.ok(refreshButton, 'must render the refresh button')
  refreshButton.props.onClick()
  await flush()
  const opens = harness.calls.filter((call) => call.body.action === 'vibeboard-open')
  assert.equal(opens.length, before + 1)
  assert.equal(opens.at(-1).body.knownHash, 'abc')
  assert.ok(opens.at(-1).body.themeMode === 'dark' || opens.at(-1).body.themeMode === 'light')
  assert.equal(typeof opens.at(-1).body.theme, 'object')

  // 定时刷新下拉：改动即保存
  toolbar = byClass(mount(renderer, Page), 'dsc-select').find((node) => node.props['aria-label'] === 'autoRefresh')
  toolbar.props.onChange({ target: { value: '300' } })
  await flush()
  const saves = harness.calls.filter((call) => call.body.action === 'vibeboard-save')
  assert.equal(saves.length, 1)
  assert.equal(saves[0].body.id, 's1')
  assert.equal(saves[0].body.refreshSeconds, 300)
  assert.equal('path' in saves[0].body, false, '只改间隔时不触碰页面路径')

  // 返回列表
  const back = byClass(mount(renderer, Page), 'dsc-iconbtn').find((node) => node.props['aria-label'] === 'backToList')
  assert.ok(back)
  back.props.onClick()
  assert.equal(frame(), undefined)
  for (const cleanup of renderer.cleanups.splice(0)) cleanup()
})

test('主题 token：宿主把它们定义在 <body> 上（<html> 上读不到）时，照样随打开请求带给页面', async (t) => {
  const tokens = { '--dsw-alias-label-primary': '#f9fafb', '--dsw-alias-bg-base': '#151517', '--dsw-alias-state-business-primary': '#7aaaff' }
  const harness = setup(t, { theme: tokens, respond: (body) => (body.action === 'overview' ? OVERVIEW : body.action === 'vibeboard-open' ? OPENED : { ok: true }) })
  const page = harness.registration('main').component
  mount(harness.renderer, page)
  await flush()
  byClass(mount(harness.renderer, page), 'dsc-card')[0].props.onClick()
  // 看板页挂载后（effect 里）才发打开请求；请求回来后再渲染一次，主题仍在
  mount(harness.renderer, page)
  await flush()
  mount(harness.renderer, page)
  await flush()
  const open = harness.calls.filter((call) => call.body.action === 'vibeboard-open').at(-1)
  assert.ok(open, 'must open the vibeboard')
  assert.deepEqual(open.body.theme, tokens)
})

test('入口页：空态可创建示例；总览失败时给出重试', async (t) => {
  let empty = true
  let broken = false
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return broken ? { ok: false, error: 'boom' } : { ...OVERVIEW, vibeboards: [], datasets: [] }
      return { ok: true, vibeboard: VIBEBOARD, dataset: null }
    },
  })
  const Page = harness.registration('main').component
  const { renderer } = harness
  let tree = mount(renderer, Page)
  await flush()
  tree = mount(renderer, Page)
  assert.equal(byClass(tree, 'dsc-card').length, 0)
  assert.ok(text(tree).includes('emptyTitle'))
  assert.match(code, /emptyBody:\s*"[^"\n]*\/vibeboard/, '空态告诉用户可以用 /vibeboard 起步')
  const demo = byClass(tree, 'dsc-btn').find((node) => text(node) === 'createDemo')
  assert.ok(demo, 'must offer the sample vibeboard')
  demo.props.onClick()
  await flush()
  assert.equal(harness.calls.some((call) => call.body.action === 'demo-create'), true)

  broken = true
  const retryState = setup(t, { respond: () => ({ ok: false, error: '数据源服务未就绪' }) })
  const OtherPage = retryState.registration('main').component
  mount(retryState.renderer, OtherPage)
  await flush()
  tree = mount(retryState.renderer, OtherPage)
  assert.ok(text(tree).includes('loadFailed'))
  assert.match(code, /t\("loadFailed", \{ error: props\.error \}\)/, '错误详情要显示给用户')
  const retry = byClass(tree, 'dsc-btn').find((node) => text(node) === 'retry')
  assert.ok(retry, 'must offer retry')
  for (const cleanup of [...renderer.cleanups.splice(0), ...retryState.renderer.cleanups.splice(0)]) cleanup()
})

test('看板页：页面脚本报错显示为可关闭的横幅；页面文件更新后才随新页面清掉', async (t) => {
  let changed = false
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return OVERVIEW
      if (body.action !== 'vibeboard-open') return { ok: true }
      // 页面文件更新后：hash 变了，带着新的 srcdoc 回来
      if (changed) return { ...OPENED, html: { ...OPENED.html, hash: 'def' }, srcdoc: '<!doctype html><html><body>新版</body></html>' }
      // 页面没变：带上 knownHash 就不再下发 srcdoc（与服务端一致）
      return body.knownHash ? { ...OPENED, srcdoc: null, lineOffsets: null } : OPENED
    },
  })
  const Page = harness.registration('main').component
  const { renderer } = harness
  mount(renderer, Page)
  await flush()
  byClass(mount(renderer, Page), 'dsc-seg-tab')[1].props.onClick()
  byClass(mount(renderer, Page), 'dsc-row')[0].props.onClick()
  // 点完先渲染一次：详情页挂载后才发出打开请求；等响应回来再渲染，页面才交给 iframe
  mount(renderer, Page)
  await flush()
  const frame = flatten(mount(renderer, Page)).find((node) => node.type === 'iframe')
  assert.ok(frame && frame.contentWindow, 'must render the sandboxed frame')
  assert.ok(String(frame.props.srcDoc), '打开请求回来后页面才交给 iframe')
  const banners = () => byClass(mount(renderer, Page), 'dsc-banner-error')
  const report = (message, extra) =>
    harness.emit('message', { source: frame.contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:error', message, ...extra } })

  // 不是这个 iframe 发来的消息一律忽略
  harness.emit('message', { source: {}, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:error', message: 'x' } })
  assert.equal(banners().length, 0)

  report('Unexpected token )')
  assert.equal(banners().length, 1, '页面脚本报错要显示出来')
  assert.equal(banners()[0].props.role, 'alert')
  assert.match(code, /t\("pageError", \{ error: view\.pageError \}\)/, '报错原文要显示给用户')
  assert.match(code, /t\("pageErrorAt", \{ line: view\.pageErrorAt \}\)/, '报错位置要显示成页面文件行号')

  // 浏览器给的是 iframe 文档行号：减去注入段占的行数才是页面文件行号
  report('Unexpected token )', { line: 162 })
  assert.match(text(banners()[0]), /AT<12>/, 'iframe 第 162 行 = 页面文件第 12 行（运行时占了 150 行）')
  report('boom in runtime', { line: 90 })
  assert.doesNotMatch(text(banners()[0]), /AT</, '落在注入段里的行不显示位置')
  report('TypeError: x is not a function')
  assert.doesNotMatch(text(banners()[0]), /AT</, '没有行号就不显示位置')

  // 关闭
  byClass(banners()[0], 'dsc-iconbtn')[0].props.onClick()
  assert.equal(banners().length, 0)

  // 页面没变的刷新：页面还是坏的，横幅保留
  report('boom')
  assert.equal(banners().length, 1)
  const refresh = () => byClass(mount(renderer, Page), 'dsc-btn').find((node) => text(node) === 'refreshNow').props.onClick()
  refresh()
  await flush()
  assert.equal(banners().length, 1, '页面文件没变时报错仍然有效')
  assert.equal(frame.contentWindow.posted.filter((message) => message.type === 'dsh-vibeboard:repaint').length, 1, '点「刷新」、页面没换：推完数据立刻请页面重画一次')

  // 页面文件更新：换新页面，报错清掉
  changed = true
  refresh()
  await flush()
  assert.equal(banners().length, 0)
  const newFrame = flatten(mount(renderer, Page)).find((node) => node.type === 'iframe')
  assert.ok(String(newFrame.props.srcDoc).includes('新版'))
  assert.equal(newFrame.props.key, 'frame-1', '页面文件换了就换一个新 iframe，不在旧框里原地改 srcdoc')
  // 页面里的运行时就绪后打招呼：数据与主题随即推给它
  frame.contentWindow.posted.length = 0
  harness.emit('message', { source: frame.contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ready' } })
  assert.deepEqual(
    frame.contentWindow.posted.map((message) => message.type),
    ['dsh-vibeboard:data', 'dsh-vibeboard:theme'],
    '就绪握手后先推数据再推主题'
  )
  assert.deepEqual(frame.contentWindow.posted[0].data, OPENED.data)
  // 刷新/握手推给页面的 meta 与初始载荷同构：dataset 是 { id, name, queries }，页面才能读 meta.dataset.name
  // 消息对象产自 vm 沙箱（原型不同），先过一遍 JSON 再比较
  assert.deepEqual(JSON.parse(JSON.stringify(frame.contentWindow.posted[0].meta)), { vibeboardId: 's1', name: '销售看板', dataset: { id: 'd1', name: '订单', queries: ['orders'] } })
  for (const cleanup of renderer.cleanups.splice(0)) cleanup()
})

test('看板页：打开请求回来之前不建 iframe（不让空 srcdoc 的框先起一次），请求回来才一次性交给浏览器', async (t) => {
  let release = null
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return OVERVIEW
      if (body.action === 'vibeboard-open') return new Promise((resolve) => { release = () => resolve(OPENED) })
      return { ok: true }
    },
  })
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  assert.equal(flatten(render()).some((node) => node.type === 'iframe'), false, '加载中只有空舞台，不先建一个 srcDoc 为空的 iframe')
  assert.equal(byClass(render(), 'dsc-overlay-center').length, 1, '空舞台上有加载遮罩')
  assert.ok(release, '已经发出了打开请求')
  release()
  await settle()
  const frame = flatten(render()).find((node) => node.type === 'iframe')
  assert.ok(frame, '响应回来后才建 iframe')
  assert.equal(String(frame.props.srcDoc).includes('看板'), true)
  assert.equal(frame.props.key, 'frame-0')
  assert.equal(byClass(render(), 'dsc-overlay-center').length, 0, '加载遮罩撤掉')
})

test('助手工具没注册成功时，面板顶部说明原因（技能靠这些工具自动发布）', async (t) => {
  const tools = (state, extra = {}) => ({ state, names: [], errors: [], reason: '', ...extra })
  const broken = setup(t, { respond: (body) => (body.action === 'overview' ? { ...OVERVIEW, tools: tools('failed', { errors: [{ name: 'vibeboard_publish', error: 'unsupported JSON schema' }] }) } : { ok: true }) })
  const Page = broken.registration('main').component
  mount(broken.renderer, Page)
  await flush()
  let banners = byClass(mount(broken.renderer, Page), 'dsc-banner').map(text)
  assert.ok(banners.some((label) => label === 'TOOLS <vibeboard_publish：unsupported JSON schema>'), '列出是哪个工具、什么原因')
  for (const cleanup of broken.renderer.cleanups.splice(0)) cleanup()

  // 一个都没注册上时用总原因；注册成功则不出横幅
  const none = setup(t, { respond: (body) => (body.action === 'overview' ? { ...OVERVIEW, tools: tools('unavailable', { reason: '@deepseek-ai/dsh-tools not reachable' }) } : { ok: true }) })
  mount(none.renderer, none.registration('main').component)
  await flush()
  banners = byClass(mount(none.renderer, none.registration('main').component), 'dsc-banner').map(text)
  assert.equal(banners.includes('TOOLS <@deepseek-ai/dsh-tools not reachable>'), true)
  for (const cleanup of none.renderer.cleanups.splice(0)) cleanup()

  const fine = setup(t, { respond: (body) => (body.action === 'overview' ? { ...OVERVIEW, tools: tools('registered') } : { ok: true }) })
  mount(fine.renderer, fine.registration('main').component)
  await flush()
  banners = byClass(mount(fine.renderer, fine.registration('main').component), 'dsc-banner').map(text)
  assert.equal(banners.some((label) => label.startsWith('TOOLS')), false, '工具正常时不打扰')
  for (const cleanup of fine.renderer.cleanups.splice(0)) cleanup()
})

test('取数脚本编辑器：有多个数据源时不预选，显示占位项，不会看着像选中了第一个连接', async (t) => {
  const overview = { ...OVERVIEW, connections: [
    { id: 'c1', name: '示例库', kind: 'sqlite', readOnly: true, demo: true },
    { id: 'c2', name: '生产库', kind: 'mysql', readOnly: true },
  ] }
  const harness = setup(t, { respond: (body) => (body.action === 'overview' ? overview : body.action === 'vibeboard-open' ? { ...OPENED, srcdoc: null } : { ok: true }) })
  const page = harness.registration('main').component
  const view = () => mount(harness.renderer, page)
  mount(harness.renderer, page)
  await flush()
  // 面板列表页不再有「取数脚本」入口
  assert.equal(byClass(view(), 'dsc-btn').some((node) => text(node) === 'manageDatasets'), false, '列表页去掉取数脚本按钮')
  byClass(view(), 'dsc-card')[0].props.onClick()
  await flush()
  const settings = flatten(view()).find((node) => node.type === 'button' && node.props['aria-label'] === 'settings')
  assert.ok(settings, 'must render the settings button')
  settings.props.onClick()
  view()
  // 在设置里选「新建取数脚本…」，编辑器就地展开
  const datasetSelect = flatten(view()).find((node) => node.type === 'select' && node.props['aria-label'] === 'datasetLabel')
  assert.ok(datasetSelect, '设置里有取数脚本下拉')
  datasetSelect.props.onChange({ target: { value: '__new' } })
  const tree = view()
  const click = (key) => {
    const button = byClass(view(), 'dsc-btn').find((node) => text(node) === key)
    assert.ok(button, `must render ${key}`)
    button.props.onClick()
  }
  const select = flatten(tree).find((node) => node.type === 'select' && node.props['aria-label'] === 'connectionLabel')
  assert.ok(select, 'must render the connection select')
  assert.equal(select.props.value, '', '多个连接时不预选任何一家')
  const options = flatten(select).filter((node) => node.type === 'option')
  assert.equal(options.length, 3, '占位项 + 两个连接')
  assert.equal(options[0].props.value, '')
  assert.equal(options[0].props.disabled, true, '占位项不可选')
  assert.deepEqual(options.slice(1).map((node) => node.props.value), ['c1', 'c2'])

  // 试运行：没选数据源时给出提示，不发请求
  click('testRun')
  assert.ok(text(mount(harness.renderer, page)).includes('needConnection'))
  assert.equal(harness.calls.filter((call) => call.body.action === 'dataset-run').length, 0)
})

test('看板设置：绑定取数脚本并保存后立即刷新一次，页面不用等下一次定时才拿到数据', async (t) => {
  const unbound = { ...OVERVIEW, vibeboards: [{ ...VIBEBOARD, datasetId: null, refreshSeconds: 0 }] }
  let saved = false
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'vibeboard-save') { saved = true; return { ok: true } }
      if (body.action === 'overview') return saved ? OVERVIEW : unbound
      if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null }
      return { ok: true }
    },
  })
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  const opens = () => harness.calls.filter((call) => call.body.action === 'vibeboard-open')
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  const before = opens().length
  assert.equal(before, 1, '打开时请求一次')

  // 设置 → 选一个取数脚本 → 保存
  const settings = flatten(render()).find((node) => node.type === 'button' && node.props['aria-label'] === 'settings')
  assert.ok(settings, 'must render the settings button')
  settings.props.onClick()
  render()
  const select = flatten(render()).find((node) => node.type === 'select' && node.props['aria-label'] === 'datasetLabel')
  assert.ok(select, 'must render the dataset select')
  select.props.onChange({ target: { value: 'd1' } })
  render()
  const save = byClass(render(), 'dsc-btn').find((node) => text(node) === 'save')
  assert.ok(save, 'must render the save button')
  save.props.onClick()
  await settle()
  assert.equal(harness.calls.filter((call) => call.body.action === 'vibeboard-save').length, 1)
  assert.equal(opens().length, before + 1, '保存后立刻带着数据刷新一次')
  assert.equal(opens().at(-1).body.knownHash, 'abc')
  assert.ok(text(render()).includes('订单'), '标题下显示新绑定的取数脚本')
})

test('面板样式：默认不留标题栏空隙；侧栏收起 / 抽屉时页头往右让出红绿灯，不下移', async () => {
  // 样式写在 client bundle 里，从源码核对
  const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
  assert.ok(!/(^|\n)\.dsc-page\{[^}]*padding-top/.test(source), '默认不再留出 --dsh-frame-top-clearance')
  assert.ok(!/\[data-sidebar-(collapsed|drawer)\] \.dsc-page/.test(source), '侧栏收起 / 抽屉模式不下移整个面板')
  const rule = (selector) => new RegExp('\\[data-sidebar-collapsed\\] \\.' + selector + ',\\s*\\n\\[data-sidebar-drawer\\] \\.' + selector + '\\{padding-inline-start:max\\((?:20|8)px, var\\(--dsh-frame-leading-clearance, 0px\\)\\)\\}')
  assert.match(source, rule('dsc-header'), '入口页页头按宿主 leading-clearance 往右让（macOS 160px → 160px，与宿主聊天头行内容起点一致，整段避开红绿灯与浮动的侧栏按钮）')
  assert.match(source, rule('dsc-viewbar'), '详情页头行同样往右让')
  assert.ok(!/- (?:32|88)px\)\)/.test(source), '收起与抽屉用同一个公式、不再减常数：真机上侧栏按钮点击区到 ≈128px，减 32 会让返回键贴上去')
})

test('页头：入口页是面板页头；详情页合并成一行，标题就是看板名称，meta 行带页面路径', async (t) => {
  const harness = setup(t, {
    respond: (body) => (body.action === 'overview' ? OVERVIEW : body.action === 'vibeboard-open' ? { ...OPENED, srcdoc: null } : { ok: true }),
  })
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  render()
  await settle()
  assert.equal(byClass(render(), 'dsc-header').length, 1, '入口页有面板页头')
  assert.equal(byClass(render(), 'dsc-viewbar').length, 0, '入口页没有详情行')

  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  assert.equal(byClass(render(), 'dsc-header').length, 0, '详情页不再叠加面板页头')
  assert.equal(byClass(render(), 'dsc-viewbar').length, 1, '详情页只有一行页头')
  assert.equal(text(byClass(render(), 'dsc-viewname')[0]), VIBEBOARD.name, '标题用看板名称')
  const metaNode = byClass(render(), 'dsc-viewmeta')[0]
  const meta = text(metaNode)
  assert.ok(!meta.includes(VIBEBOARD.htmlPath), 'meta 行不展示页面路径')
  assert.equal(metaNode.props.title, VIBEBOARD.htmlPath, '页面路径只留在悬停提示里')
  assert.ok(meta.includes('订单'), 'meta 行带取数脚本')
  assert.equal(byClass(render(), 'dsc-viewbar')[0].props.children[0].props.label, 'backToList', '行首是返回按钮')
})

test('看板页：标题旁的铅笔就地改名——回车保存后标题与总览一起更新；Esc 或没改就不发请求', async (t) => {
  let name = VIBEBOARD.name
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'vibeboard-save') { name = body.name; return { ok: true } }
      if (body.action === 'overview') return { ...OVERVIEW, vibeboards: [{ ...VIBEBOARD, name }] }
      if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null }
      return { ok: true }
    },
  })
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  const saves = () => harness.calls.filter((call) => call.body.action === 'vibeboard-save')
  const pencil = () => flatten(render()).find((node) => node.type === 'button' && node.props['aria-label'] === 'rename')
  const editor = () => flatten(render()).find((node) => node.type === 'input' && node.props.className === 'dsc-input dsc-nameinput')
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  assert.ok(pencil(), '标题旁有重命名按钮')
  assert.match(pencil().props.className, /\bdsc-iconbtn-sm\b/, '用的是小号图标按钮，不把标题行撑高')
  assert.equal(text(byClass(render(), 'dsc-viewname')[0]), VIBEBOARD.name)

  // 没改就回车：不发请求
  pencil().props.onClick()
  render()
  assert.ok(editor(), '点铅笔后出现就地输入框')
  assert.equal(editor().props.value, VIBEBOARD.name, '输入框预填当前名称')
  editor().props.onKeyDown({ key: 'Enter', preventDefault() {} })
  render()
  assert.equal(editor(), undefined, '收起输入框')
  assert.equal(saves().length, 0, '名称没变不保存')

  // Esc 取消
  pencil().props.onClick()
  render()
  editor().props.onChange({ target: { value: '不保存的名字' } })
  render()
  editor().props.onKeyDown({ key: 'Escape', preventDefault() {} })
  render()
  assert.equal(editor(), undefined)
  assert.equal(saves().length, 0, 'Esc 不保存')

  // 改名 + 回车：保存后标题与总览一起更新
  pencil().props.onClick()
  render()
  editor().props.onChange({ target: { value: '  日销  看板 ' } })
  render()
  assert.equal(editor().props.value, '  日销  看板 ')
  editor().props.onKeyDown({ key: 'Enter', preventDefault() {} })
  await settle()
  assert.equal(saves().length, 1)
  assert.deepEqual(saves()[0].body, { action: 'vibeboard-save', id: VIBEBOARD.id, name: '日销 看板' }, '只提交改名，其余设置原样保留')
  assert.equal(text(byClass(render(), 'dsc-viewname')[0]), '日销 看板')
  assert.equal(editor(), undefined, '保存完成后收起输入框')

  // 清空名称不算改名
  pencil().props.onClick()
  render()
  editor().props.onChange({ target: { value: '   ' } })
  render()
  editor().props.onBlur()
  await settle()
  assert.equal(saves().length, 1, '空名称不保存')
  assert.equal(text(byClass(render(), 'dsc-viewname')[0]), '日销 看板')
})

test('定时刷新：总览每 20 秒轮询一次（每次都是新对象），也不会把 30 秒的定时器重置', async (t) => {
  const timers = fakeTimers()
  const view = { ...OVERVIEW, vibeboards: [{ ...VIBEBOARD, refreshSeconds: 30 }] }
  const harness = setup(t, {
    timers,
    respond: (body) => {
      // 真实请求每次都会解析出全新的对象
      if (body.action === 'overview') return structuredClone(view)
      if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null }
      return { ok: true }
    },
  })
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  const opens = () => harness.calls.filter((call) => call.body.action === 'vibeboard-open')
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  assert.equal(opens().length, 1, '打开时请求一次')

  // 20 秒：入口页轮询总览，拿到结构相同但全新的看板 / 取数脚本对象
  timers.tick(20_000)
  await settle()
  assert.equal(harness.calls.filter((call) => call.body.action === 'overview').length, 2, '总览被轮询了一次')
  assert.equal(opens().length, 1, '这时还没到 30 秒')

  // 再过 10 秒：距打开已 30 秒，定时刷新必须触发。
  // 回归：依赖里若带着总览里的对象，定时器会在第 20 秒被重建，30 秒的刷新永远等不到。
  timers.tick(10_000)
  await settle()
  assert.equal(opens().length, 2, '第 30 秒自动刷新一次')
  assert.equal(opens()[1].body.force, true, '定时刷新一定重新取数')

  timers.tick(30_000)
  await settle()
  assert.equal(opens().length, 3, '之后每 30 秒一次')
})

test('打开不查库、刷新才查：首次打开不带 force；点「刷新」带 force；离开详情页后定时刷新停、回来也不补刷', async (t) => {
  const timers = fakeTimers()
  const view = { ...OVERVIEW, vibeboards: [{ ...VIBEBOARD, refreshSeconds: 30 }] }
  const harness = setup(t, {
    timers,
    respond: (body) => {
      if (body.action === 'overview') return structuredClone(view)
      if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null }
      return { ok: true }
    },
  })
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  const opens = () => harness.calls.filter((call) => call.body.action === 'vibeboard-open')
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  assert.equal(opens().length, 1)
  assert.equal(opens()[0].body.force, undefined, '打开不带 force：服务端有缓存就不查库')
  assert.equal(opens()[0].body.knownHash, undefined, '首次打开还没有已知页面 hash')

  // 手动刷新：一定重新取数
  byClass(render(), 'dsc-btn').find((node) => text(node) === 'refreshNow').props.onClick()
  await settle()
  assert.equal(opens().length, 2)
  assert.equal(opens()[1].body.force, true, '点「刷新」带 force')
  assert.equal(opens()[1].body.knownHash, OPENED.html.hash, '带上已知页面 hash')

  // 回到列表：详情页卸载，定时器必须停——之后不管过多久都不该再请求，回来也不会「补刷」
  byClass(render(), 'dsc-viewbar')[0].props.children[0].props.onClick()
  await settle()
  assert.equal(byClass(render(), 'dsc-viewbar').length, 0, '回到列表')
  const before = opens().length
  timers.tick(30_000)
  timers.tick(30_000)
  await settle()
  assert.equal(opens().length, before, '不在详情页时不定时刷新，也不补刷')

  // 再点进来：还是「打开」，不带 force（用缓存）
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  assert.equal(opens().at(-1).body.force, undefined, '再次打开仍不带 force')
  assert.equal(opens().at(-1).body.knownHash, undefined, '新挂载的详情页重新拿页面')
})

test('看板页：页面一直不喊 ready 就自动重建 iframe；连续两次都不行换成带「重试」的失败态，重试重新打开', async (t) => {
  const timers = fakeTimers()
  const harness = setup(t, {
    timers,
    respond: (body) => (body.action === 'overview' ? OVERVIEW : body.action === 'vibeboard-open' ? OPENED : { ok: true }),
  })
  const Page = harness.registration('main').component
  const render = () => mount(harness.renderer, Page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  const frame = () => flatten(render()).find((node) => node.type === 'iframe')
  const key = () => (frame() ? frame().props.key : null)
  const notices = () => byClass(render(), 'dsc-banner-warn')
  // 横幅里除了一句提示还有一个「重新加载页面」按钮，取文字时把按钮名去掉
  const noticeText = () => (notices().length ? text(notices()[0]).slice(0, -'reloadPage'.length) : '')
  const overlayText = () => text(byClass(render(), 'dsc-overlay-text')[0])
  const opens = () => harness.calls.filter((call) => call.body.action === 'vibeboard-open')
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  assert.ok(frame() && frame().props.srcDoc, '页面已交给 iframe')
  assert.equal(key(), 'frame-0')

  // 文档加载完了运行时也没喊 ready（脚本没起来 / 渲染进程没接上）：load 之后只再给 2 秒
  frame().props.onLoad()
  timers.tick(1_999)
  render()
  assert.equal(key(), 'frame-0', '时限内不动它')
  timers.tick(1)
  render()
  assert.equal(key(), 'frame-1', '超时没喊 ready：换一个 iframe（= 重新加载页面）')
  assert.equal(noticeText(), 'RELOADED <pageUnresponsive.ready|1>', '提示卡在哪一步、重建了几次')

  // 新 iframe 起没起来照样盯：这次没人碰 load，等满 6 秒
  timers.tick(5_999)
  render()
  assert.equal(key(), 'frame-1')
  timers.tick(1)
  render()
  assert.equal(key(), 'frame-2', '第二次自动重建')
  assert.equal(noticeText(), 'RELOADED <pageUnresponsive.ready|2>')

  // 到顶：不再重建，换成带「重试」的失败态并说明原因；之后不管过多久都停在这里
  timers.tick(6_000)
  render()
  assert.equal(frame(), undefined, '到顶后不再重建 iframe')
  assert.equal(overlayText(), 'LOADFAILED <UNRESPONSIVE <pageUnresponsive.ready|2>>')
  assert.equal(notices().length, 0, '失败态不再挂自动重建的提示')
  // （只拨 6 秒：别碰上定时刷新，它会重新取数）
  timers.tick(6_000)
  render()
  assert.equal(frame(), undefined)
  assert.equal(opens().length, 1, '自动重建不重新取页面，不发请求')

  // 重试 = 重新打开：重新取页面与数据，iframe 回来，自动重建从 0 再数
  byClass(render(), 'dsc-btn').find((node) => text(node) === 'retry').props.onClick()
  await settle()
  assert.equal(opens().length, 2, '重试重新打开')
  assert.ok(frame() && frame().props.srcDoc, '页面重新交给 iframe')
  assert.equal(overlayText(), '', '失败态撤掉')
  timers.tick(6_000)
  render()
  assert.ok(frame(), '重试后自动重建重新计数，一次超时不会直接到顶')
  // 重试会重新打开、给新页面换一个新 iframe（失败态里没有框，所以 key 从 frame-2 直接升到 frame-3，再重建是 frame-4）
  assert.equal(key(), 'frame-3')
  assert.equal(noticeText(), 'RELOADED <pageUnresponsive.ready|1>')
})

test('看板页：页面喊了 ready 却不回执数据，同样重建 iframe；回执过就重新计数；旧运行时（ready 不带 ack 标记）不等回执；提示里可以手动重载', async (t) => {
  const timers = fakeTimers()
  const harness = setup(t, {
    timers,
    respond: (body) => (body.action === 'overview' ? OVERVIEW : body.action === 'vibeboard-open' ? OPENED : { ok: true }),
  })
  const Page = harness.registration('main').component
  const render = () => mount(harness.renderer, Page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  const frame = () => flatten(render()).find((node) => node.type === 'iframe')
  const key = () => frame().props.key
  const notices = () => byClass(render(), 'dsc-banner-warn')
  // 横幅里除了一句提示还有一个「重新加载页面」按钮，取文字时把按钮名去掉
  const noticeText = () => (notices().length ? text(notices()[0]).slice(0, -'reloadPage'.length) : '')
  const say = (extra) => harness.emit('message', { source: frame().contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ready', ...extra } })
  const ack = () => harness.emit('message', { source: frame().contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ack', queryId: null } })
  const pushes = () => frame().contentWindow.posted.filter((message) => message.type === 'dsh-vibeboard:data').length
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()

  // 新运行时（ready 带 ack 标记）：数据推过去后等回执
  say({ ack: true })
  assert.equal(pushes(), 1, 'ready 后推数据')
  timers.tick(4_999)
  render()
  assert.equal(key(), 'frame-0', '回执时限内不动它')
  timers.tick(1)
  render()
  assert.equal(key(), 'frame-1', '推了数据 5 秒没回执：重建')
  assert.equal(noticeText(), 'RELOADED <pageUnresponsive.ack|1>')

  // 新页面 ready 并回执：这一轮健康，重新计数；提示留着（说明刚才发生过什么）
  say({ ack: true })
  ack()
  assert.equal(pushes(), 2, '新页面 ready 后再推一次数据')
  timers.tick(20_000)
  render()
  assert.equal(key(), 'frame-1', '回执过了就不再重建')
  assert.equal(notices().length, 1)
  say({ ack: true })
  timers.tick(5_000)
  render()
  assert.equal(key(), 'frame-2')
  assert.equal(noticeText(), 'RELOADED <pageUnresponsive.ack|1>', '回执过之后再来一次超时仍算第 1 次，而不是直接到顶')

  // 旧运行时（ready 不带 ack 标记，比如宿主还没重载）：不等回执，免得每打开一次都误重建
  say()
  timers.tick(20_000)
  render()
  assert.equal(key(), 'frame-2', '旧运行时没有回执也不重建')

  // 提示里的「重新加载页面」：手动重载不留提示
  byClass(render(), 'dsc-btn').find((node) => text(node) === 'reloadPage').props.onClick()
  render()
  assert.equal(key(), 'frame-3', '手动重载换一个 iframe')
  assert.equal(notices().length, 0, '手动重载不算「没响应」')
  // 手动重载后的新页面 6 秒内没喊 ready：照样重建，计数从 1 开始
  timers.tick(6_000)
  render()
  assert.equal(key(), 'frame-4')
  assert.equal(noticeText(), 'RELOADED <pageUnresponsive.ready|1>')
})

test('看板页：数据送到后请页面体检；量出来不对先重画再量一次，仍不对（或半秒没出帧）就重建 iframe；隐藏在后台不报；正常时什么都不显示', async (t) => {
  const timers = fakeTimers()
  const harness = setup(t, {
    timers,
    respond: (body) => (body.action === 'overview' ? OVERVIEW : body.action === 'vibeboard-open' ? OPENED : { ok: true }),
  })
  const Page = harness.registration('main').component
  const render = () => mount(harness.renderer, Page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  const frame = () => flatten(render()).find((node) => node.type === 'iframe')
  const notices = () => byClass(render(), 'dsc-banner-warn')
  const healthAsks = () => frame().contentWindow.posted.filter((message) => message.type === 'dsh-vibeboard:health').length
  const repaints = () => frame().contentWindow.posted.filter((message) => message.type === 'dsh-vibeboard:repaint').length
  const say = () => harness.emit('message', { source: frame().contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ready', ack: true } })
  const ack = () => harness.emit('message', { source: frame().contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ack', queryId: null } })
  const report = (extra) => harness.emit('message', { source: frame().contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:health', visibility: 'visible', viewport: { width: 800, height: 500 }, text: 120, nodes: 40, charts: 3, smallCharts: 0, frames: 30, ...extra } })
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  say()
  assert.equal(healthAsks(), 0, '只 ready、没回执：先不体检')
  ack()
  timers.tick(1_199)
  assert.equal(healthAsks(), 0, '等页面把数据画完再问')
  timers.tick(150)
  assert.equal(healthAsks(), 0, '先把 iframe 挪一下再挪回来，等它落定')
  timers.tick(1)
  assert.equal(healthAsks(), 1, '数据送到约 1.2 秒后请页面体检')
  assert.equal(notices().length, 0, '页面还没回话：不报')

  // 页面在后台（隐藏）时量出来的「没内容」是正常的（后台页面不出帧），不算毛病：不提示、不重问
  report({ visibility: 'hidden', text: 0, nodes: 0, frames: 0 })
  timers.tick(5_000)
  assert.equal(notices().length, 0, '隐藏在后台不报')
  assert.equal(healthAsks(), 1, '隐藏也不重问')

  // 页面是活的、有内容：不显示任何提示
  report()
  timers.tick(5_000)
  assert.equal(notices().length, 0)
  assert.equal(healthAsks(), 1, '正常就不再问')

  // 不对（比如脚本没渲染出内容）：先重画再量一次，仍不对就重建 iframe
  report({ text: 0, nodes: 0 })
  assert.equal(notices().length, 0, '第一次量出来不对先不报')
  timers.tick(1_200)
  assert.equal(healthAsks(), 2, '重画后再问一次')
  assert.equal(repaints(), 1, '重试时先请页面重画一次')
  report({ text: 0, nodes: 0 })
  assert.equal(frame().props.key, 'frame-1', '仍不对：重建 iframe（换 key）')
  assert.ok(text(notices()[0]).startsWith('RELOADED <pageUnresponsive.health|1>'), '提示里说明页面刚刚被自动重载、原因「页面没有画出来」')

  // 重建后：旧运行时不认体检请求，不回话就没有提示（手动重载清掉提示条）
  byClass(render(), 'dsc-btn').find((node) => text(node) === 'reloadPage').props.onClick()
  render()
  say()
  ack()
  timers.tick(20_000)
  timers.tick(5_000)
  assert.equal(notices().length, 0, '旧运行时不回话：没有提示')
})

test('详情页「数据时间」读的是服务端 ranAt（取数那一刻），不是面板打开的时刻', async (t) => {
  const ranAt = '2026-12-03T12:00:00.000Z'
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return structuredClone(OVERVIEW)
      if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null, ranAt }
      return { ok: true }
    },
  })
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  const meta = text(byClass(render(), 'dsc-viewmeta')[0])
  // client 的 t() = interpolate(T(key), params)：桩给的是不带占位符的「key:参数值」，再被 interpolate 原样返回，
  // 所以这里只能断言 key 出现、且没有退化成「尚未刷新」；时间值的插值由下面用真实模板单独验。
  assert.equal(meta.split('lastRefreshed').length - 1, 1, 'meta 行有一处数据时间：' + meta)
  assert.equal(meta.includes('neverRefreshed'), false, '取过数就不显示「尚未刷新」：' + meta)
})

test('详情页「数据时间」把服务端 ranAt 按本地时钟格式化（zh / en 两个模板都对得上）', async (t) => {
  const ranAt = '2026-12-03T12:00:00.000Z'
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return structuredClone(OVERVIEW)
      if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null, ranAt }
      return { ok: true }
    },
  })
  // 取 client 注册的 zh 文案，用 client 自己的插值规则渲染这一条
  const zh = harness.locales.at(-1).zh
  // 与 client 的 clockTime 用同一套格式化选项（结果随本机 locale / 时区变，所以只比对「等于同一时刻的本地时间」）
  const local = new Date(ranAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  assert.equal(zh.lastRefreshed.replace('{time}', local), '数据时间 ' + local)
  assert.equal(harness.locales.at(-1).en.lastRefreshed.replace('{time}', local), 'Data as of ' + local)
})

test('入口卡片：只放预览和标题；没拍过缩略图放占位图，拍过的按主题取图拼成海报', async (t) => {
  const PREVIEW = {
    themeMode: 'light',
    hash: 'abc',
    charts: [
      { w: 100, h: 100, image: 'data:image/png;base64,AAA' },
      { w: 523, h: 260, image: 'data:image/png;base64,BBB' },
      { w: 200, h: 100, image: 'data:image/png;base64,CCC' },
      { w: 50, h: 50, image: 'data:image/png;base64,DDD' },
      { w: 60, h: 60, image: 'data:image/png;base64,EEE' },
    ],
    kpis: Array.from({ length: 6 }, (_, index) => ({ label: '指标' + index, value: String(index * 11) })),
    at: NOW,
  }
  const bare = { ...VIBEBOARD, id: 's2', name: '还没拍的', htmlPath: '/work/bare/index.html', datasetId: null }
  // 只在深色下打开过：浅色下也先用深色照片，不至于变成占位图
  const night = { ...VIBEBOARD, id: 's3', name: '只拍过深色的', htmlPath: '/work/night/index.html', datasetId: null, preview: { dark: { at: NOW, hash: 'def' } } }
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return { ...OVERVIEW, vibeboards: [{ ...VIBEBOARD, preview: { light: { at: NOW, hash: 'abc' } } }, night, bare] }
      if (body.action === 'vibeboard-preview-get') return { ok: true, preview: body.themeMode === 'light' ? PREVIEW : { ...PREVIEW, themeMode: 'dark' } }
      return { ok: true }
    },
  })
  const Page = harness.registration('main').component
  const { renderer } = harness
  mount(renderer, Page)
  await flush()
  let tree = mount(renderer, Page)
  const cards = byClass(tree, 'dsc-card')
  assert.equal(cards.length, 3)
  assert.deepEqual(
    byClass(cards[0], 'dsc-cardbody').flatMap((node) => node.children.map((child) => child.props.className)),
    ['dsc-cardname'],
    '卡片正文只有标题：路径、标签、更新时间都留在列表形式里'
  )
  assert.equal(cards[0].props.title, VIBEBOARD.htmlPath, '路径留在悬停提示里')
  assert.equal(text(byClass(cards[0], 'dsc-cardname')[0]), VIBEBOARD.name)

  // 取图回来之前先放占位图
  assert.equal(byClass(byClass(cards[0], 'dsc-cardart')[0], 'dsc-thumb-empty').length, 1)
  assert.equal(byClass(byClass(cards[1], 'dsc-cardart')[0], 'dsc-thumb-empty').length, 1, '取图前先放占位图')
  assert.equal(byClass(byClass(cards[2], 'dsc-cardart')[0], 'dsc-thumb-empty').length, 1, '没拍过的卡片一直是占位图')
  await flush()
  tree = mount(renderer, Page)

  // 拍过的卡片：按主题取图，重排成 KPI 一行 + 图表一行
  const gets = () => harness.calls.filter((call) => call.body.action === 'vibeboard-preview-get').map((call) => call.body)
  assert.deepEqual(
    gets(),
    [
      { action: 'vibeboard-preview-get', id: VIBEBOARD.id, themeMode: 'light' },
      { action: 'vibeboard-preview-get', id: 's3', themeMode: 'dark' },
    ],
    '只给有照片的看板取图，没拍的不发请求；当前主题没拍过的先用另一主题的照片'
  )
  const poster = byClass(tree, 'dsc-poster')[0]
  assert.ok(poster, '取到图后换成海报')
  assert.equal(byClass(tree, 'dsc-poster').length, 2, '只拍过深色的那张也换成海报')
  assert.equal(byClass(tree, 'dsc-thumb-empty').length, 1, '没拍过的仍是占位图')
  const kpis = byClass(poster, 'dsc-poster-kpi')
  assert.deepEqual(kpis.map((node) => text(byClass(node, 'dsc-poster-value')[0])), ['0', '11', '22', '33'], 'KPI 最多 4 个，放不下的裁掉')
  assert.equal(text(byClass(kpis[1], 'dsc-poster-label')[0]), '指标1')
  const charts = byClass(poster, 'dsc-poster-chart')
  assert.deepEqual(
    charts.map((node) => node.props.src),
    ['data:image/png;base64,BBB', 'data:image/png;base64,CCC', 'data:image/png;base64,AAA', 'data:image/png;base64,EEE'],
    '图表按面积从大到小，最多 4 张'
  )
  assert.equal(byClass(poster, 'dsc-poster-charts-single').length, 0)

  // 总览轮询、重渲染都不会再取图
  mount(renderer, Page)
  await flush()
  mount(renderer, Page)
  assert.equal(gets().length, 2, "两张有照片的各取一次，之后不再取")
  assert.doesNotMatch(code, /dsc-cardbar/, '写死的装饰柱状图已经删掉')
})

test('看板页：数据推给页面 1.5 秒后请页面拍照；回传的缩略图连同页面 hash 存到服务端，5 分钟内不重复', async (t) => {
  const saved = []
  let meta = {}
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return { ...OVERVIEW, vibeboards: [{ ...VIBEBOARD, preview: meta }] }
      if (body.action === 'vibeboard-open') return OPENED
      if (body.action === 'vibeboard-preview') {
        saved.push(body)
        meta = { light: { at: new Date().toISOString(), hash: body.hash } }
        return { ok: true, preview: meta }
      }
      return { ok: true }
    },
  })
  const Page = harness.registration('main').component
  const { renderer, timers } = harness
  mount(renderer, Page)
  await flush()
  byClass(mount(renderer, Page), 'dsc-seg-tab')[1].props.onClick()
  byClass(mount(renderer, Page), 'dsc-row')[0].props.onClick()
  mount(renderer, Page)
  await flush()
  const frame = flatten(mount(renderer, Page)).find((node) => node.type === 'iframe')
  assert.ok(frame && frame.props.srcDoc)
  const previews = () => frame.contentWindow.posted.filter((message) => message.type === 'dsh-vibeboard:preview')
  const shot = (extra) => harness.emit('message', { source: frame.contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:preview', themeMode: 'light', charts: [{ w: 523, h: 260, image: 'data:image/png;base64,BBB' }], kpis: [{ label: '订单 合计', value: '593' }], ...extra } })

  const resting = timers.pending()
  // 页面说准备好了：先推数据和主题，再等动画走完才请它拍照
  harness.emit('message', { source: frame.contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ready' } })
  mount(renderer, Page)
  assert.equal(frame.contentWindow.posted.at(-1).type, 'dsh-vibeboard:theme')
  assert.equal(previews().length, 0, '不等到动画走完不拍')
  timers.tick(1499)
  assert.equal(previews().length, 0)
  timers.tick(1)
  assert.equal(previews().length, 1, '数据推完 1.5 秒发一次拍照请求')
  // resting 里多算的那一个是等页面喊 ready 的看门狗：ready 到达时已经撤掉，所以拍完比当初少一个
  assert.equal(timers.pending(), resting - 1, '拍照是一次性的：拍完只剩常驻的定时器（总览轮询、定时刷新、主题轮询）')
  // 重画挂在 iframe 的 load 上，不在 ready 上：ready 时页面才解析到 <head>，页面自己的 onTheme / resize 监听还没注册，那时发消息没人听。
  const repaints = () => frame.contentWindow.posted.filter((message) => message.type === 'dsh-vibeboard:repaint').length
  assert.equal(repaints(), 0, '还没加载完不发重画')
  frame.props.onLoad()
  mount(renderer, Page)
  timers.tick(149)
  assert.equal(repaints(), 0, 'load 后等页面落定，150ms 才发')
  timers.tick(1)
  assert.equal(repaints(), 1, '页面加载 150ms 后请它重画一次')
  assert.equal(previews().length, 1, '重画不推数据，不另触发拍照')

  // 页面回传：连同页面 hash 一起存；服务端存下之后刷新总览，卡片才有元信息
  shot()
  await flush()
  assert.deepEqual(saved, [{ action: 'vibeboard-preview', id: 's1', hash: 'abc', themeMode: 'light', charts: [{ w: 523, h: 260, image: 'data:image/png;base64,BBB' }], kpis: [{ label: '订单 合计', value: '593' }] }])
  assert.equal(harness.calls.filter((call) => call.body.action === 'overview').length >= 2, true)
  shot()
  await flush()
  assert.equal(saved.length, 1, '同一页面、同一主题 5 分钟内不重复存')

  // 页面没带图表与 KPI 字段也不能把 undefined 发出去
  harness.emit('message', { source: {}, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:preview' } })
  assert.equal(saved.length, 1, '不是这个 iframe 发来的消息一律忽略')

  // 重新打开面板（新组件实例）
  // 重新打开面板（新组件实例）：服务端已有这一页的新照片，就不再让页面拍
  const reopened = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return { ...OVERVIEW, vibeboards: [{ ...VIBEBOARD, preview: { light: { at: new Date().toISOString(), hash: 'abc' } } }] }
      if (body.action === 'vibeboard-open') return OPENED
      if (body.action === 'vibeboard-preview') {
        saved.push(body)
        return { ok: true }
      }
      return { ok: true }
    },
  })
  const Page2 = reopened.registration('main').component
  mount(reopened.renderer, Page2)
  await flush()
  byClass(mount(reopened.renderer, Page2), 'dsc-seg-tab')[1].props.onClick()
  byClass(mount(reopened.renderer, Page2), 'dsc-row')[0].props.onClick()
  mount(reopened.renderer, Page2)
  await flush()
  const frame2 = flatten(mount(reopened.renderer, Page2)).find((node) => node.type === 'iframe')
  // 新挂载的实例：页面加载完后照样重画一次
  const repaints2 = () => frame2.contentWindow.posted.filter((message) => message.type === 'dsh-vibeboard:repaint').length
  reopened.emit('message', { source: frame2.contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ready' } })
  frame2.props.onLoad()
  reopened.timers.tick(150)
  assert.equal(repaints2(), 1, '切回面板（新实例）后页面加载完：重画一次')
  mount(reopened.renderer, Page2)
  reopened.timers.tick(1500)
  reopened.emit('message', { source: frame2.contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:preview', charts: [], kpis: [] } })
  await flush()
  assert.equal(saved.length, 1, '服务端 5 分钟内刚拍过同一页：跳过')

  // 换成别的主题算新照片
  reopened.emit('message', { source: frame2.contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:preview', themeMode: 'dark', charts: [], kpis: [{ label: 'x', value: '1' }] } })
  assert.equal(saved.length, 1, '主题以面板当前的主题为准（现在是浅色），页面报什么不算')
})


test('看板页：左侧「下载」把离线快照交给宿主保存对话框；保存后给出路径和「在 Finder 中显示」', async (t) => {
  const SNAPSHOT = '<!doctype html><title>快照</title>'
  const open = async (options) => {
    const harness = setup(t, {
      services: options.services,
      respond: (body) => {
        if (body.action === 'vibeboard-export') return options.exportResult || { ok: true, name: '日销 看板.html', html: SNAPSHOT }
        if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null }
        return OVERVIEW
      },
    })
    harness.sandbox.document.documentElement = { dataset: { platform: options.platform || 'darwin' } }
    const page = harness.registration('main').component
    const render = () => mount(harness.renderer, page)
    const settle = async () => { render(); await flush(); render(); await flush() }
    render()
    await settle()
    byClass(render(), 'dsc-card')[0].props.onClick()
    await settle()
    return Object.assign(harness, { render, settle })
  }
  const controls = (h) => flatten(byClass(h.render(), 'dsc-viewactions')[0]).filter((node) => node.type === 'button' || node.type === 'select')
  const notices = (h, tone) => byClass(h.render(), 'dsc-banner-' + tone)
  const exportCalls = (h) => h.calls.filter((call) => call.body.action === 'vibeboard-export')
  const noticeButton = (node, label) => flatten(node).find((item) => item.type === 'button' && (text(item) === label || item.props['aria-label'] === label))

  // 1) 桌面端：宿主有「另存为」对话框
  const saved = []
  const reveals = []
  const desktop = await open({
    services: {
      fileActions: {
        canSaveAs: true,
        async save(source, mode) {
          const blob = await source.read(new AbortController().signal)
          saved.push({ mode, name: source.name, mediaType: source.mediaType, text: await blob.text() })
          return { status: 'saved', path: '/Users/me/Downloads/日销 看板.html' }
        },
      },
      remote: { session: { async openWorkspacePath(args) { reveals.push(args); return { ok: true } } } },
    },
  })
  assert.deepEqual(controls(desktop).map((node) => node.type), ['button', 'button', 'select', 'button', 'button'], '最左边是 AI 解读，之后是下载、定时刷新、刷新、设置')
  assert.equal(text(controls(desktop)[0]), 'insight')
  assert.equal(controls(desktop)[0].props.title, 'insightHint')
  assert.equal(text(controls(desktop)[1]), 'download')
  assert.equal(controls(desktop)[1].props.title, 'downloadHint')
  assert.equal(controls(desktop)[4].props['aria-label'], 'settings')
  assert.equal(exportCalls(desktop).length, 0, '不点不导出')
  controls(desktop)[1].props.onClick()
  desktop.render()
  assert.equal(controls(desktop)[1].props.disabled, true, '保存对话框没回来之前按钮置灰，不重复弹')
  await desktop.settle()
  assert.deepEqual(
    exportCalls(desktop).map((call) => call.body),
    [{ action: 'vibeboard-export', id: VIBEBOARD.id, theme: {}, themeMode: 'light' }],
    '按面板当前主题向服务端要快照'
  )
  assert.deepEqual(saved, [{ mode: 'saveAs', name: '日销 看板.html', mediaType: 'text/html', text: SNAPSHOT }], '桌面端走「另存为」，文件名与类型由插件给出')
  assert.equal(notices(desktop, 'ok').length, 1, '保存成功后有一条提示')
  assert.match(text(notices(desktop, 'ok')[0]), /SAVED \/Users\/me\/Downloads\/日销 看板\.html/)
  const reveal = noticeButton(notices(desktop, 'ok')[0], 'revealInFinder')
  assert.ok(reveal, 'macOS 上给「在 Finder 中显示」')
  await reveal.props.onClick()
  // 沙箱里创建的对象原型不同，比对前做一次 JSON 往返
  assert.deepEqual(JSON.parse(JSON.stringify(reveals)), [{ path: '/Users/me/Downloads/日销 看板.html', action: 'reveal' }])
  assert.equal(controls(desktop)[1].props.disabled, false)
  noticeButton(notices(desktop, 'ok')[0], 'dismiss').props.onClick()
  desktop.render()
  assert.equal(notices(desktop, 'ok').length, 0, '提示可关闭')

  // 2) 纯浏览器：没有「另存为」就用普通下载；提示里没有 Finder
  const modes = []
  const web = await open({
    platform: 'win32',
    services: { fileActions: { canSaveAs: false, async save(source, mode) { modes.push(mode); return { status: 'requested' } } } },
  })
  controls(web)[1].props.onClick()
  await web.settle()
  assert.deepEqual(modes, ['download'])
  assert.match(text(notices(web, 'ok')[0]), /downloadStarted/)
  assert.equal(noticeButton(notices(web, 'ok')[0], 'revealInFolder'), undefined, '没有 remote.session 就不给「显示」入口')

  // 3) 取消保存：什么都不提示
  const cancelled = await open({ services: { fileActions: { canSaveAs: true, async save() { return { status: 'cancelled' } } } } })
  controls(cancelled)[1].props.onClick()
  await cancelled.settle()
  assert.equal(exportCalls(cancelled).length, 1)
  assert.equal(notices(cancelled, 'ok').length + notices(cancelled, 'error').length, 0, '取消不提示')
  assert.equal(controls(cancelled)[1].props.disabled, false)

  // 4) 连宿主的文件服务都没有：退回浏览器自己的下载
  const clicked = []
  const bare = await open({})
  bare.sandbox.document.body = { appendChild() {} }
  bare.sandbox.document.createElement = (tag) => ({ tagName: tag, href: '', download: '', rel: '', setAttribute() {}, remove() {}, click() { clicked.push(this) } })
  controls(bare)[1].props.onClick()
  await bare.settle()
  assert.equal(clicked.length, 1, '用 <a download> 触发浏览器下载')
  assert.match(clicked[0].href, /^blob:/)
  assert.equal(clicked[0].download, '日销 看板.html')
  assert.match(text(notices(bare, 'ok')[0]), /downloadStarted/)

  // 5) 服务端出错：红色提示，可关闭
  const broken = await open({
    services: { fileActions: { canSaveAs: true, async save() { throw new Error('不该走到这里') } } },
    exportResult: { ok: false, error: '磁盘满了' },
  })
  controls(broken)[1].props.onClick()
  await broken.settle()
  assert.match(text(notices(broken, 'error')[0]), /FAILED 磁盘满了/)
  assert.equal(controls(broken)[1].props.disabled, false)
})

test('看板页：「AI 解读」在下载左边；点开即请求解读，弹窗展示 Markdown，可重试、复制、关闭', async (t) => {
  let fail = false
  let emptiness = false
  // 让解读请求挂在半路：加载态 / 中止 / 关闭弹窗都要在请求没回来时验证
  let pendingInsight = null
  const INSIGHT = '## 概览\n\n近 30 天共 **128** 单。\n\n## 关键发现\n\n- 华东占 `62%`\n- 最大单日 3 月 9 日：21 单\n\n| 区域 | 单量 |\n| --- | --- |\n| 华东 | 79 |\n| 华北 | 49 |\n\n> 样例行不是全量\n\n```sql\nselect 1\n```\n\n---\n\n## 需要留意\n\n1. 暂无明显异常\n\n## 建议\n\n看看华东。'
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return OVERVIEW
      if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null }
      if (body.action === 'vibeboard-insight') {
        // 服务端出错时走 { ok: false, error }（与真实宿主一致）；api() 据此抛出带原因的 Error
        if (fail) return { ok: false, error: '模型请求失败，请重试' }
        if (pendingInsight) return new Promise((resolve) => { pendingInsight.push(() => resolve({ ok: true, id: VIBEBOARD.id, text: INSIGHT, model: 'deepseek/deepseek-chat', ranAt: NOW, params: null })) })
        return { ok: true, id: VIBEBOARD.id, text: emptiness ? '   ' : INSIGHT, model: 'deepseek/deepseek-chat', ranAt: NOW, params: null }
      }
      return { ok: true }
    },
  })
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  const controls = () => flatten(byClass(render(), 'dsc-viewactions')[0]).filter((node) => node.type === 'button' || node.type === 'select')
  assert.deepEqual(controls().map((node) => node.type), ['button', 'button', 'select', 'button', 'button'], 'AI 解读、下载、定时刷新、刷新、设置')
  assert.equal(text(controls()[0]), 'insight')
  assert.equal(controls()[0].props.title, 'insightHint')
  assert.equal(controls()[0].props.disabled, false, '有可用模型：不置灰')
  assert.equal(text(controls()[1]), 'download')
  const insightCalls = () => harness.calls.filter((call) => call.body.action === 'vibeboard-insight')
  assert.equal(insightCalls().length, 0, '不点不请求')

  // 1) 点开：先向页面要此刻的 KPI 读数（这里没有页面，立刻拿到空的），再请求解读，弹窗先是加载态（请求先挂在半路，验证完加载态再放行）
  pendingInsight = []
  controls()[0].props.onClick()
  await settle()
  assert.equal(byClass(render(), 'dsc-dialog').length, 1, '弹窗打开')
  assert.equal(text(byClass(render(), 'dsc-dialog')[0]).includes('insightTitle'), true)
  assert.deepEqual(insightCalls().map((call) => call.body), [{ action: 'vibeboard-insight', id: VIBEBOARD.id }], '打开即向宿主要的解读（没有参数取值时不带 params）')
  assert.equal(pendingInsight.length, 1, '请求已发出、还没回来')
  assert.equal(byClass(render(), 'dsc-insight-status').length, 1, '请求回来之前是加载态')
  assert.equal(text(byClass(render(), 'dsc-insight-status')[0]).includes('insightLoading'), true)
  pendingInsight[0]()
  pendingInsight = null
  await flush()

  // 2) 解读到达：标题、列表、表格、引用、代码块、分割线都按结构渲染，行内粗体与代码是节点
  await settle()
  assert.equal(byClass(render(), 'dsc-insight-status').length, 0)
  const insight = byClass(render(), 'dsc-insight')[0]
  assert.ok(insight, 'must render the insight')
  assert.deepEqual(flatten(insight).filter((node) => /^h[1-6]$/.test(String(node.type))).map((node) => text(node)), ['概览', '关键发现', '需要留意', '建议'])
  assert.equal(flatten(insight).filter((node) => node.type === 'strong').map(text).join(''), '128')
  assert.equal(flatten(insight).filter((node) => node.type === 'code' && node.props.className === undefined).map(text).join('|'), '62%|select 1')
  const table = flatten(insight).find((node) => node.type === 'table')
  assert.ok(table, 'must render the table')
  assert.deepEqual(flatten(table).filter((node) => node.type === 'th').map(text), ['区域', '单量'])
  assert.deepEqual(flatten(table).filter((node) => node.type === 'tr').length, 3, '表头 + 两行')
  assert.deepEqual(flatten(insight).filter((node) => node.type === 'blockquote').map(text), ['样例行不是全量'])
  assert.equal(flatten(insight).filter((node) => node.type === 'ul').length, 1)
  assert.equal(flatten(insight).filter((node) => node.type === 'ol').length, 1)
  assert.equal(flatten(insight).filter((node) => node.type === 'hr').length, 1)
  assert.match(text(byClass(render(), 'dsc-insight-note')[0]), /^insightNote <.+>$/, '注明数据时间（服务端 ranAt 按本地时钟格式化，非空）')
  const dialogButtons = () => flatten(byClass(render(), 'dsc-dialog')[0]).filter((node) => node.type === 'button')
  assert.deepEqual(dialogButtons().map((node) => text(node) || node.props['aria-label']), ['close', 'insightRetry', 'insightCopy', 'close'], '右上角关闭；页脚：重新解读、复制、关闭')
  assert.equal(dialogButtons()[2].props.disabled, false)

  // 3) 重新解读：再请求一次，回到加载态；加载中两个按钮都不许点
  pendingInsight = []
  dialogButtons()[1].props.onClick()
  await settle()
  assert.equal(insightCalls().length, 2)
  assert.equal(pendingInsight.length, 1)
  assert.equal(byClass(render(), 'dsc-insight-status').length, 1)
  assert.equal(dialogButtons()[1].props.disabled, true, '加载中不许重复请求')
  assert.equal(dialogButtons()[2].props.disabled, true)
  pendingInsight[0]()
  pendingInsight = null
  await settle()
  assert.equal(byClass(render(), 'dsc-insight').length, 1)

  // 4) 复制：走剪贴板，按钮短暂变成「已复制」
  const copied = []
  harness.sandbox.navigator = { clipboard: { writeText: async (value) => { copied.push(value) } } }
  dialogButtons()[2].props.onClick()
  await flush()
  render()
  assert.deepEqual(copied, [INSIGHT])
  assert.deepEqual(dialogButtons().map((node) => text(node) || node.props['aria-label']), ['close', 'insightRetry', 'publicLinkCopied', 'close'], '复制后按钮短暂变成「已复制」')

  // 5) 失败：红色提示 + 重新解读；重试成功后恢复
  harness.timers.tick(1500)
  fail = true
  dialogButtons()[1].props.onClick()
  render()
  await flush()
  render()
  assert.equal(insightCalls().length, 3)
  assert.match(text(byClass(render(), 'dsc-banner-error')[0]), /insightFailed <模型请求失败，请重试>/, '错误原因要显示给用户')
  assert.equal(dialogButtons().length, 5, '页脚照常，错误横幅里另有一个「重新解读」')
  fail = false
  flatten(byClass(render(), 'dsc-banner-error')[0]).filter((node) => node.type === 'button')[0].props.onClick()
  render()
  await flush()
  render()
  assert.equal(insightCalls().length, 4)
  assert.equal(byClass(render(), 'dsc-insight').length, 1, '重试成功')

  // 6) 模型返回空内容：提示而不是空白
  emptiness = true
  dialogButtons()[1].props.onClick()
  render()
  await flush()
  render()
  assert.equal(text(byClass(render(), 'dsc-banner-warn')[0]).includes('insightEmpty'), true)

  // 7) 关闭：弹窗消失
  dialogButtons().filter((node) => text(node) === 'close').at(-1).props.onClick()
  render()
  assert.equal(byClass(render(), 'dsc-dialog').length, 0)
  assert.equal(byClass(render(), 'dsc-insight').length, 0)
})

test('看板页：「AI 解读」带上面板此刻的参数取值；没有绑定取数脚本时弹窗里说明只能依据页面内容', async (t) => {
  const dataset = { ...DATASET, params: [{ name: 'skus', type: 'list', label: '商品编码', default: ['A1', 'A2'] }] }
  const overview = { ...OVERVIEW, datasets: [dataset] }
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return overview
      // 服务端会把生效的参数取值回显在 params 里；面板记下它，解读请求带上同一组
      if (body.action === 'vibeboard-open') return { ...OPENED, dataset, params: body.params || {}, data: { orders: { columns: ['n'], rows: [{ n: 1 }], rowCount: 1, truncated: false, elapsedMs: 1 } }, srcdoc: null }
      if (body.action === 'vibeboard-insight') return { ok: true, id: VIBEBOARD.id, text: '## 概览\n\n好。', model: 'p/m', ranAt: NOW, params: body.params ?? null }
      return { ok: true }
    },
  })
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  const insightButton = () => flatten(byClass(render(), 'dsc-viewactions')[0]).filter((node) => node.type === 'button').find((node) => text(node) === 'insight')
  const insightCalls = () => harness.calls.filter((item) => item.body.action === 'vibeboard-insight')

  // 页面还没有提交过参数：解读请求不带 params
  insightButton().props.onClick()
  await settle()
  assert.deepEqual(insightCalls().map((call) => call.body), [{ action: 'vibeboard-insight', id: VIBEBOARD.id }])
  // 关掉弹窗，回到看板
  flatten(byClass(render(), 'dsc-dialog')[0]).filter((node) => node.type === 'button' && text(node) === 'close').at(-1).props.onClick()
  render()
  assert.equal(byClass(render(), 'dsc-dialog').length, 0)

  // 页面用参数提交查询：面板带着取值重新取数（vibeboard-open，force），结果回给页面
  const frame = () => flatten(render()).find((node) => node.type === 'iframe')
  harness.emit('message', { source: frame().contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:query', id: 'q1', params: { skus: ['B9'] } } })
  await settle()
  assert.equal(harness.calls.filter((item) => item.body.action === 'vibeboard-open').at(-1).body.force, true, '页面查询一定重新取数')
  assert.deepEqual(JSON.parse(JSON.stringify(harness.calls.filter((item) => item.body.action === 'vibeboard-open').at(-1).body.params)), { skus: ['B9'] })
  // 再点 AI 解读：带上同一组取值——解读的是用户此刻正在看的那一份数据
  insightButton().props.onClick()
  await settle()
  assert.deepEqual(insightCalls().at(-1).body, { action: 'vibeboard-insight', id: VIBEBOARD.id, params: { skus: ['B9'] } }, '解读的是面板此刻的那份数据')

  // 没有取数脚本：弹窗顶部说明只能依据页面内容
  const bare = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return { ...OVERVIEW, datasets: [] }
      if (body.action === 'vibeboard-open') return { ...OPENED, dataset: null, data: {}, srcdoc: null }
      if (body.action === 'vibeboard-insight') return { ok: true, id: VIBEBOARD.id, text: '## 概览\n\n页面本身。', model: 'p/m', ranAt: null, params: null }
      return { ok: true }
    },
  })
  const Other = bare.registration('main').component
  const render2 = () => mount(bare.renderer, Other)
  render2()
  await settle2(render2)
  byClass(render2(), 'dsc-card')[0].props.onClick()
  await settle2(render2)
  flatten(byClass(render2(), 'dsc-viewactions')[0]).filter((node) => node.type === 'button').find((node) => text(node) === 'insight').props.onClick()
  await settle2(render2)
  assert.equal(text(byClass(render2(), 'dsc-banner-info')[0]).includes('insightNoData'), true, '没有取数脚本时说明解读依据')
  assert.equal(bare.calls.filter((item) => item.body.action === 'vibeboard-insight').length, 1)
})

test('看板页：点「AI 解读」先向页面要此刻的 KPI 读数并随请求带上；页面没就绪或不回话时照常解读；等读数时离开看板页不再弹窗', async (t) => {
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return OVERVIEW
      if (body.action === 'vibeboard-open') return OPENED
      if (body.action === 'vibeboard-insight') return { ok: true, id: VIBEBOARD.id, text: '## 概览\n\n好。', model: 'p/m', ranAt: NOW, params: null }
      return { ok: true }
    },
  })
  const Page = harness.registration('main').component
  const render = () => mount(harness.renderer, Page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  const frame = () => flatten(render()).find((node) => node.type === 'iframe')
  const insightButton = () => flatten(byClass(render(), 'dsc-viewactions')[0]).filter((node) => node.type === 'button').find((node) => text(node) === 'insight')
  const insightCalls = () => harness.calls.filter((item) => item.body.action === 'vibeboard-insight')
  const dialogs = () => byClass(render(), 'dsc-dialog')
  const kpiRequests = () => frame().contentWindow.posted.filter((message) => message.type === 'dsh-vibeboard:kpis')
  // 页面回读数：只有这个 iframe 发来的才算
  const replyKpis = (kpis, source = frame().contentWindow) => harness.emit('message', { source, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:kpis', kpis } })
  const closeDialog = () => {
    flatten(dialogs()[0]).filter((node) => node.type === 'button' && text(node) === 'close').at(-1).props.onClick()
    render()
    assert.equal(dialogs().length, 0, '弹窗已关')
  }
  assert.ok(frame() && frame().props.srcDoc)

  // 页面还没喊 ready：不问它（问了也没人回），直接解读，请求不带读数
  insightButton().props.onClick()
  await settle()
  assert.equal(kpiRequests().length, 0, '页面没就绪时不向它要读数')
  assert.deepEqual(insightCalls().map((call) => call.body), [{ action: 'vibeboard-insight', id: VIBEBOARD.id }])
  closeDialog()

  // 页面就绪：点按钮先向页面要此刻的读数，读数回来才弹窗、才请求解读
  harness.emit('message', { source: frame().contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ready' } })
  await settle()
  insightButton().props.onClick()
  render()
  await flush()
  // 页面收到的消息对象产自沙箱（原型不同），按字段比
  const postedTypes = () => frame().contentWindow.posted.map((message) => message.type)
  assert.equal(postedTypes().at(-1), 'dsh-vibeboard:kpis', '向页面要此刻的 KPI 读数')
  assert.deepEqual(Object.keys(frame().contentWindow.posted.at(-1)), ['type'], '只报消息类型，不带别的')
  assert.equal(dialogs().length, 0, '读数没回来之前不弹窗')
  assert.equal(insightCalls().length, 1, '也不请求解读')
  replyKpis([{ label: '别的页面的', value: '1' }], {})
  render()
  await flush()
  assert.equal(dialogs().length, 0, '不是这个 iframe 发来的回话不理')
  replyKpis([{ label: '请求', value: '3,085' }, { label: '', value: '' }])
  await settle()
  assert.equal(dialogs().length, 1, '读数回来，弹窗打开')
  assert.deepEqual(insightCalls().at(-1).body, { action: 'vibeboard-insight', id: VIBEBOARD.id, kpis: [{ label: '请求', value: '3,085' }, { label: '', value: '' }] }, '读数原样随请求发走，清洗在服务端')
  closeDialog()

  // 页面不回话（旧页面、没画 KPI 卡片的静态页）：等半秒就不再等，照常解读
  insightButton().props.onClick()
  render()
  await flush()
  harness.timers.tick(499)
  render()
  await flush()
  assert.equal(dialogs().length, 0, '半秒内还在等页面')
  harness.timers.tick(1)
  await settle()
  assert.equal(dialogs().length, 1, '超时也照常弹窗')
  assert.deepEqual(insightCalls().at(-1).body, { action: 'vibeboard-insight', id: VIBEBOARD.id }, '没有读数时请求不带 kpis')
  closeDialog()

  // 等读数的这一会儿离开了看板页：读数（或超时）之后不再弹窗
  insightButton().props.onClick()
  render()
  await flush()
  assert.equal(kpiRequests().length, 3, '这是第三次向页面要读数')
  const leavingFrame = frame()
  byClass(render(), 'dsc-viewbar')[0].props.children[0].props.onClick()
  render()
  await flush()
  assert.equal(byClass(render(), 'dsc-viewbar').length, 0, '回到列表')
  // 迷你 React 卸载时不跑 effect 清理（真 React 会）：这里手动跑一遍，等价于真实卸载
  for (const cleanup of harness.renderer.cleanups.splice(0)) cleanup()
  // 刚才那个页面这时才回话（列表页已经没有它了）
  replyKpis([{ label: '请求', value: '9' }], leavingFrame.contentWindow)
  harness.timers.tick(500)
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  assert.equal(dialogs().length, 0, '离开后不再弹解读窗')
  assert.equal(insightCalls().length, 3, '也没有多发解读请求')
})

test('看板页：宿主没有可用的模型时「AI 解读」置灰，原因放在悬停提示里；旧版总览不带 llm 字段时不置灰', async (t) => {
  const open = async (dependency) => {
    const harness = setup(t, {
      respond: (body) => {
        if (body.action === 'overview') return { ...OVERVIEW, dependency: { datasource: true, echarts: true, ...dependency } }
        if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null }
        return { ok: true }
      },
    })
    const page = harness.registration('main').component
    const render = () => mount(harness.renderer, page)
    render()
    await settle2(render)
    byClass(render(), 'dsc-card')[0].props.onClick()
    await settle2(render)
    const button = () => flatten(byClass(render(), 'dsc-viewactions')[0]).filter((node) => node.type === 'button').find((node) => text(node) === 'insight')
    return { button, calls: harness.calls }
  }
  const noModel = await open({ llm: { available: false, reason: '当前 profile 没有可用的模型服务' } })
  assert.equal(noModel.button().props.disabled, true, '没有模型：置灰')
  assert.equal(noModel.button().props.title, '当前 profile 没有可用的模型服务', '悬停提示照实说原因')
  const legacy = await open({})
  assert.equal(legacy.button().props.disabled, false, '总览里没有 llm 字段（旧宿主 / 还没拿到）：不置灰')
  assert.equal(legacy.button().props.title, 'insightHint')
})

async function settle2(render) {
  render()
  await flush()
  render()
  await flush()
  render()
  await flush()
}

// ── 参数化取数：编辑器声明参数，页面用 DSH_VIBEBOARD.query 传值 ──────────────

test('取数脚本编辑器：参数可增删改，保存和试运行都带上参数声明；参数名不合法时拦下', async (t) => {
  const requests = []
  const dataset = { ...DATASET, params: [{ name: 'skus', type: 'list', label: '商品编码', default: ['A1', 'A2'] }] }
  let overview = { ...OVERVIEW, datasets: [dataset] }
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return structuredClone(overview)
      if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null }
      if (body.action === 'dataset-run') {
        requests.push(body)
        return { ok: true, data: { orders: OPENED.data.orders }, errors: [], elapsedMs: 1, ranAt: NOW }
      }
      if (body.action === 'dataset-save') {
        requests.push(body)
        overview = { ...OVERVIEW, datasets: [{ ...dataset, params: body.params }] }
        return { ok: true, dataset: { ...dataset, params: body.params } }
      }
      return { ok: true }
    },
  })
  const page = harness.registration('main').component
  mount(harness.renderer, page)
  await flush()
  const click = (key) => {
    const button = byClass(mount(harness.renderer, page), 'dsc-btn').find((node) => text(node) === key)
    assert.ok(button, `must render ${key}`)
    button.props.onClick()
  }
  const set = (node, value) => node.props.onChange({ target: { value } })
  const rows = () => byClass(mount(harness.renderer, page), 'dsc-param')
  const field = (row, tag, label) => flatten(row).find((node) => node.type === tag && node.props['aria-label'] === label)

  // 从列表进详情 → 设置：绑定的取数脚本就在设置里，点「编辑取数脚本」就地展开，参数行预填
  const view = () => mount(harness.renderer, page)
  byClass(view(), 'dsc-card')[0].props.onClick()
  await flush()
  const settings = flatten(view()).find((node) => node.type === 'button' && node.props['aria-label'] === 'settings')
  assert.ok(settings, 'must render the settings button')
  settings.props.onClick()
  view()
  assert.ok(text(view()).includes('datasetSummary'), '设置里显示绑定的脚本摘要')
  const editButton = () => flatten(view()).find((node) => node.type === 'button' && node.props['aria-label'] === 'editDataset')
  assert.ok(editButton(), '设置里可以直接编辑绑定的取数脚本')
  editButton().props.onClick()
  let row = rows()[0]
  assert.equal(rows().length, 1)
  assert.equal(field(row, 'input', 'paramNameLabel').props.value, 'skus')
  assert.equal(field(row, 'select', 'paramTypeLabel').props.value, 'list')
  assert.equal(field(row, 'input', 'paramDefaultLabel').props.value, 'A1, A2', '一组值的默认值用逗号连起来显示')

  // 取消编辑收起编辑器回到设置，再选「新建取数脚本…」：默认没有参数，加一行并填完
  click('cancel')
  assert.equal(rows().length, 0, '取消后编辑器收起')
  flatten(view()).find((node) => node.type === 'select' && node.props['aria-label'] === 'datasetLabel').props.onChange({ target: { value: '__new' } })
  view()
  assert.equal(rows().length, 0, '新脚本默认没有参数')
  click('addParam')
  assert.equal(rows().length, 1)
  set(field(rows()[0], 'input', 'paramNameLabel'), 'skus')
  set(field(rows()[0], 'select', 'paramTypeLabel'), 'list')
  set(field(rows()[0], 'input', 'paramLabelLabel'), '商品编码')
  set(field(rows()[0], 'input', 'paramDefaultLabel'), 'A1, A2')
  const query = byClass(mount(harness.renderer, page), 'dsc-query')[0]
  set(field(query, 'textarea', 'querySqlLabel'), 'select * from orders where sku in ({{skus}})')

  // 参数名不合法：不发请求
  set(field(rows()[0], 'input', 'paramNameLabel'), '9x')
  click('testRun')
  assert.ok(text(mount(harness.renderer, page)).includes('needParamName'))
  assert.equal(requests.length, 0)
  set(field(rows()[0], 'input', 'paramNameLabel'), 'skus')

  // 试运行与保存都带上参数声明
  click('testRun')
  await flush()
  assert.deepEqual(
    JSON.parse(JSON.stringify(requests.at(-1))),
    {
      action: 'dataset-run',
      dataset: {
        name: '',
        connectionId: 'c1',
        maxRows: 1000,
        queries: [{ key: 'q1', sql: 'select * from orders where sku in ({{skus}})' }],
        params: [{ name: 'skus', type: 'list', label: '商品编码', default: 'A1, A2' }],
      },
      limit: 50,
    },
  )
  click('saveDataset')
  await flush()
  assert.equal(requests.at(-1).action, 'dataset-save')
  assert.deepEqual(JSON.parse(JSON.stringify(requests.at(-1).params)), [{ name: 'skus', type: 'list', label: '商品编码', default: 'A1, A2' }])

  // 保存后编辑器关掉；重新打开，删掉参数行再保存：不带参数
  const edit = () => flatten(mount(harness.renderer, page)).find((node) => node.type === 'button' && node.props['aria-label'] === 'editDataset').props.onClick()
  edit()
  assert.equal(rows().length, 1, '重新打开编辑器，参数行还在')
  flatten(rows()[0]).find((node) => node.type === 'button').props.onClick()
  assert.equal(rows().length, 0)
  click('saveDataset')
  await flush()
  assert.deepEqual(JSON.parse(JSON.stringify(requests.at(-1).params)), [])
})

test('取数脚本编辑器：SQL 里出现没声明参数的占位符时当场提示，点一下补成参数（写在 in (…) 里的按一组值）', async (t) => {
  const dataset = { ...DATASET, params: [] }
  const harness = setup(t, {
    respond: (body) => (body.action === 'overview' ? { ...OVERVIEW, datasets: [dataset] } : body.action === 'vibeboard-open' ? { ...OPENED, srcdoc: null } : { ok: true }),
  })
  const page = harness.registration('main').component
  mount(harness.renderer, page)
  await flush()
  const view = () => mount(harness.renderer, page)
  const click = (key) => {
    const button = byClass(view(), 'dsc-btn').find((node) => text(node) === key)
    assert.ok(button, `must render ${key}`)
    button.props.onClick()
  }
  const set = (node, value) => node.props.onChange({ target: { value } })
  const field = (row, tag, label) => flatten(row).find((node) => node.type === tag && node.props['aria-label'] === label)
  const rows = () => byClass(view(), 'dsc-param')
  // 提示横幅（可能没有）；补参数的按钮都在它里面
  const hint = () => byClass(view(), 'dsc-banner').find((node) => text(node).includes('missingParamsHint'))
  const quick = () => {
    const banner = hint()
    return banner ? byClass(banner, 'dsc-btn').map((node) => text(node)) : []
  }

  // 进详情 → 设置 → 点「编辑取数脚本」，编辑器就地展开
  byClass(view(), 'dsc-card')[0].props.onClick()
  await flush()
  flatten(view()).find((node) => node.type === 'button' && node.props['aria-label'] === 'settings').props.onClick()
  view()
  flatten(view()).find((node) => node.type === 'button' && node.props['aria-label'] === 'editDataset').props.onClick()
  assert.equal(rows().length, 0)
  assert.equal(hint(), undefined, 'SQL 里没有占位符时不提示')

  // 改完 SQL 立即提示：注释里的占位符不算
  const query = byClass(view(), 'dsc-query')[0]
  set(field(query, 'textarea', 'querySqlLabel'), "select * from orders where sku in ({{skus}}) and d = '{{day}}' -- {{note}}")
  assert.ok(hint(), 'SQL 里出现没声明参数的占位符时立即提示')
  assert.deepEqual(quick(), ['+ skus', '+ day', 'addAllParams'])

  // 点「+ skus」：补一行，名字已填好；写在 in (…) 里的按「一组值」
  byClass(hint(), 'dsc-btn').find((node) => text(node) === '+ skus').props.onClick()
  assert.equal(rows().length, 1)
  assert.equal(field(rows()[0], 'input', 'paramNameLabel').props.value, 'skus')
  assert.equal(field(rows()[0], 'select', 'paramTypeLabel').props.value, 'list')
  assert.deepEqual(quick(), ['+ day'], '补过的不再提示；只剩一个时没有「全部添加」')

  // 删掉这一行后两个都回来，点「全部添加」一次补齐；不在 in (…) 里的按文本
  flatten(rows()[0]).find((node) => node.type === 'button').props.onClick()
  assert.deepEqual(quick(), ['+ skus', '+ day', 'addAllParams'])
  click('addAllParams')
  assert.equal(rows().length, 2)
  assert.equal(field(rows()[0], 'select', 'paramTypeLabel').props.value, 'list')
  assert.equal(field(rows()[1], 'select', 'paramTypeLabel').props.value, 'text')
  assert.equal(field(rows()[1], 'input', 'paramNameLabel').props.value, 'day')
  assert.equal(hint(), undefined, '都补齐后提示消失')

  // 把参数名改掉：占位符又没人认了，提示回来
  set(field(rows()[0], 'input', 'paramNameLabel'), 'codes')
  assert.deepEqual(quick(), ['+ skus'])
  for (const cleanup of harness.renderer.cleanups.splice(0)) cleanup()
})

test('发布对话框：页头「发布页面」→ 填页面路径自动检查 → 页面发起查询用到的参数脚本没声明时提醒，并能就地编辑这个脚本', async (t) => {
  const dataset = { ...DATASET, params: [] }
  let overview = { ...OVERVIEW, datasets: [dataset] }
  // 一个还没发布的页面：从面板页头的「发布页面」进来，在对话框里填页面路径、选取数脚本
  const freshPath = '/work/dashboards/new-report.html'
  const check = {
    path: freshPath,
    exists: true,
    size: 10,
    title: '销售看板',
    usesRuntime: true,
    charset: true,
    queryParams: ['skus'],
    published: false,
    vibeboards: [],
  }
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return structuredClone(overview)
      if (body.action === 'vibeboard-check') return { ok: true, ...check }
      if (body.action === 'dataset-save') {
        overview = { ...OVERVIEW, datasets: [{ ...dataset, params: body.params }] }
        return { ok: true, dataset: { ...dataset, params: body.params } }
      }
      return { ok: true }
    },
  })
  const { renderer } = harness
  const React = renderer.React
  const Page = harness.registration('main').component
  const settle = async () => {
    mount(renderer, Page)
    await flush()
  }
  // effect 里触发的 setState 要到下一帧才看得到：读视图前先渲染一帧把它落下去
  const view = () => {
    renderer.frame(React.createElement(Page))
    return renderer.frame(React.createElement(Page))
  }
  const set = (node, value) => node.props.onChange({ target: { value } })
  const field = (row, tag, label) => flatten(row).find((node) => node.type === tag && node.props['aria-label'] === label)
  const warn = () => byClass(view(), 'dsc-banner').find((node) => text(node).includes('MISMATCH'))

  await settle()
  assert.equal(byClass(view(), 'dsc-dialog').length, 0, '没点「发布页面」之前没有对话框')
  byClass(view(), 'dsc-btn').find((node) => text(node) === 'publishButton').props.onClick()
  await settle()
  let dialog = byClass(view(), 'dsc-dialog')[0]
  assert.ok(dialog, '弹出发布对话框')
  assert.equal(harness.calls.filter((call) => call.body.action === 'vibeboard-check').length, 0, '还没填页面路径，不做发布前检查')
  assert.ok(text(dialog).includes('pagePathHint'), '空表单说明要填什么')

  // 填入页面路径：250ms 防抖后自动做发布前检查，表单随之出现
  set(field(dialog, 'input', 'pageFileLabel'), freshPath)
  await settle()
  harness.timers.tick(250)
  await settle()
  const checkCall = harness.calls.find((call) => call.body.action === 'vibeboard-check')
  assert.equal(checkCall.body.path, freshPath, '对填入的路径做发布前检查')
  dialog = byClass(view(), 'dsc-dialog')[0]
  // 在对话框里选一个取数脚本
  field(dialog, 'select', 'datasetLabel').props.onChange({ target: { value: dataset.id } })
  await settle()
  const banner = warn()
  assert.ok(banner, '页面用到的参数脚本没声明：提醒')
  assert.ok(text(banner).includes(dataset.name), '提醒里点名是哪个脚本')
  assert.ok(text(banner).includes('skus'), '提醒里列出缺的参数')
  assert.equal(byClass(view(), 'dsc-param').length, 0, '没点「编辑」前编辑器不展开')

  // 点「编辑取数脚本」：对话框里就地出现编辑器，内容是这个脚本
  byClass(banner, 'dsc-btn').find((node) => text(node) === 'editDataset').props.onClick()
  await settle()
  assert.equal(field(byClass(view(), 'dsc-query')[0], 'textarea', 'querySqlLabel').props.value, dataset.queries[0].sql)
  assert.equal(byClass(warn(), 'dsc-btn').length, 0, '编辑器展开后不再重复放「编辑」按钮')

  // 补上参数并保存：总览刷新后提醒消失
  byClass(view(), 'dsc-btn').find((node) => text(node) === 'addParam').props.onClick()
  set(field(byClass(view(), 'dsc-param')[0], 'input', 'paramNameLabel'), 'skus')
  byClass(view(), 'dsc-btn').find((node) => text(node) === 'saveDataset').props.onClick()
  await settle()
  assert.equal(warn(), undefined, '脚本声明了参数后提醒消失')
  assert.equal(byClass(view(), 'dsc-query').length, 0, '保存后编辑器收起')
  assert.equal(byClass(view(), 'dsc-dialog').length, 1, '发布对话框还在，可以接着发布')
  for (const cleanup of renderer.cleanups.splice(0)) cleanup()
})

test('看板页：页面用 DSH_VIBEBOARD.query 传参，面板带着取值重新取数并把结果回给页面；取值记在本机，刷新、重开、下载都沿用', async (t) => {
  const memory = new Map()
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return structuredClone(OVERVIEW)
      if (body.action === 'vibeboard-open') {
        return {
          ...OPENED,
          srcdoc: null,
          params: body.params || {},
          data: { orders: { columns: ['n'], rows: [{ n: body.params && body.params.skus ? 2 : 1 }], rowCount: 1, truncated: false, elapsedMs: 1 } },
        }
      }
      if (body.action === 'vibeboard-export') return { ok: true, name: '销售看板.html', errors: [], ranAt: NOW, html: '<!doctype html><title>销售看板</title>' }
      return { ok: true }
    },
  })
  harness.sandbox.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem(key, value) { memory.set(key, String(value)) } }
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush(); render(); await flush() }
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const opens = () => harness.calls.filter((call) => call.body.action === 'vibeboard-open')
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  const frame = () => flatten(render()).find((node) => node.type === 'iframe')
  assert.ok(frame() && frame().contentWindow, 'must render the sandboxed frame')
  const datas = () => frame().contentWindow.posted.filter((message) => message.type === 'dsh-vibeboard:data')
  assert.equal(opens().length, 1)
  assert.equal(opens()[0].body.params, undefined, '没记住参数时打开不带 params')
  const query = (id, params) =>
    harness.emit('message', { source: frame().contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:query', id, params } })

  // 页面发起查询：一定重新取数，取值随请求走
  query(7, { skus: 'S1, S2' })
  await settle()
  assert.equal(opens().length, 2)
  assert.equal(opens()[1].body.force, true)
  assert.equal(opens()[1].body.knownHash, OPENED.html.hash)
  assert.deepEqual(plain(opens()[1].body.params), { skus: 'S1, S2' })
  const reply = datas().at(-1)
  assert.equal(reply.queryId, 7, '回给页面的消息带上 queryId，运行时才认得是这次查询的答复')
  assert.deepEqual(plain(reply.params), { skus: 'S1, S2' })
  assert.equal(reply.data.orders.rows[0].n, 2, '页面拿到的是新取回的数据')
  assert.deepEqual(JSON.parse(memory.get('dsh-vibeboard:params')), { s1: { skus: 'S1, S2' } }, '取值记在本机')

  // 手动刷新沿用这组取值；回给页面的数据消息不带 queryId
  byClass(render(), 'dsc-btn').find((node) => text(node) === 'refreshNow').props.onClick()
  await settle()
  assert.equal(opens().length, 3)
  assert.deepEqual(plain(opens()[2].body.params), { skus: 'S1, S2' })
  assert.equal(datas().at(-1).queryId, undefined)

  // 下载离线快照：按当前的取值导出
  byClass(render(), 'dsc-btn').find((node) => text(node) === 'download').props.onClick()
  await settle()
  assert.deepEqual(plain(harness.calls.find((call) => call.body.action === 'vibeboard-export').body.params), { skus: 'S1, S2' })

  // 回到列表再进来：打开请求带上记住的取值（不带 force，服务端按取值找缓存）
  byClass(render(), 'dsc-viewbar')[0].props.children[0].props.onClick()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  assert.equal(opens().at(-1).body.force, undefined)
  assert.deepEqual(plain(opens().at(-1).body.params), { skus: 'S1, S2' }, '重新打开带上记住的取值')
  // 新页面的运行时就绪后，推给它的初始数据也带着这组取值
  harness.emit('message', { source: frame().contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:ready' } })
  await settle()
  assert.deepEqual(plain(datas().at(-1).params), { skus: 'S1, S2' })
})

test('看板页：页面查询失败时把错误回给页面、页面上的数据不动；刷新进行中来的查询直接回「忙」；打开时记住的取值已失效就清掉重试', async (t) => {
  const memory = new Map([['dsh-vibeboard:params', JSON.stringify({ s1: { gone: 'x' } })]])
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return structuredClone(OVERVIEW)
      if (body.action === 'vibeboard-open') {
        if (body.params && body.params.gone) return { ok: false, error: '未知参数：gone / unknown parameter: gone' }
        if (body.params && body.params.bad) return { ok: false, error: '数据库连不上 / database unreachable' }
        return { ...OPENED, srcdoc: null, params: body.params || {} }
      }
      return { ok: true }
    },
  })
  harness.sandbox.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem(key, value) { memory.set(key, String(value)) } }
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush(); render(); await flush() }
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const opens = () => harness.calls.filter((call) => call.body.action === 'vibeboard-open')
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()

  // 打开：先用记住的取值 → 服务端说参数没用了 → 清掉记忆，不带参数重试成功
  assert.equal(opens().length, 2, '失败后自动重试一次')
  assert.deepEqual(plain(opens()[0].body.params), { gone: 'x' })
  assert.equal(opens()[1].body.params, undefined)
  assert.equal(opens()[1].body.force, undefined)
  assert.deepEqual(JSON.parse(memory.get('dsh-vibeboard:params')), {}, '失效的取值不再记着')
  assert.equal(byClass(render(), 'dsc-banner-error').length, 0, '重试成功就不留错误')

  const frame = flatten(render()).find((node) => node.type === 'iframe')
  assert.ok(frame && frame.contentWindow, 'must render the sandboxed frame')
  const datas = () => frame.contentWindow.posted.filter((message) => message.type === 'dsh-vibeboard:data')
  const pushed = datas().filter((message) => message.queryId === undefined).length
  const query = (id, params) =>
    harness.emit('message', { source: frame.contentWindow, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:query', id, params } })

  // 查询失败：错误回给页面，不带 data；页面上的数据不动
  query(1, { bad: '1' })
  await settle()
  const failed = datas().at(-1)
  assert.equal(failed.queryId, 1)
  assert.equal(failed.error, '数据库连不上 / database unreachable')
  assert.equal(failed.data, undefined)
  assert.equal(datas().filter((message) => message.queryId === undefined).length, pushed, '失败不会把页面上的数据换掉')
  assert.equal(memory.has('s1'), false, '失败的取值不记')

  // 刷新还没回来时又来一条查询：直接回「忙」，不排队也不并发
  const before = opens().length
  query(2, { ok: 'y' })
  query(3, { ok: 'z' })
  await settle()
  const busy = datas().find((message) => message.queryId === 3)
  assert.equal(busy.error, 'busyQuery')
  assert.equal(busy.data, undefined)
  assert.equal(opens().length, before + 1, '忙的时候不重复发请求')
  assert.deepEqual(plain(opens().at(-1).body.params), { ok: 'y' }, '先到的那条查询才是发出去的请求')
  assert.equal(datas().find((message) => message.queryId === 2).data.orders.rowCount, 1, '先到的那条查询照常兑现')

  // 不是本 iframe 发来的「查询」忽略
  harness.emit('message', { source: {}, data: { source: 'dsh-vibeboard', type: 'dsh-vibeboard:query', id: 4, params: {} } })
  await settle()
  assert.equal(datas().some((message) => message.queryId === 4), false)
})

test('看板设置「公网链接」：开启时带上当前主题，展示公网地址与通道状态；同步主题复用同一动作；撤销两步确认后链接消失', async (t) => {
  const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWx'
  let shares = []
  const PUBLIC = { id: 'sh1', vibeboardId: 's1', token: TOKEN, name: '销售看板', path: `/dsh-vibeboard/share/${TOKEN}/`, url: `https://relay.example/s/${TOKEN}/`, localUrl: `http://127.0.0.1:65016/dsh-vibeboard/share/${TOKEN}/`, state: 'online', reason: '', hasTheme: true, createdAt: NOW, lastAccessAt: NOW, hits: 12 }
  const actions = []
  // 跨 vm 上下文的对象原型不同，deepEqual 前先过一遍 JSON
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const harness = setup(t, {
    theme: { '--dsw-alias-bg-base': '#f5f6fa' },
    respond: (body) => {
      if (body.action === 'overview') return { ...OVERVIEW, shares }
      if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null }
      if (body.action === 'share-create') { actions.push(body); shares = [PUBLIC]; return { ok: true, share: PUBLIC } }
      if (body.action === 'share-revoke') { actions.push(body); shares = []; return { ok: true } }
      return { ok: true }
    },
  })
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  const button = (label) => byClass(render(), 'dsc-btn').find((node) => text(node) === label)
  const openSettings = async () => {
    flatten(render()).find((node) => node.type === 'button' && node.props['aria-label'] === 'settings').props.onClick()
    render()
  }
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  await openSettings()

  // 没有分享：说明 + 开启按钮
  assert.ok(button('publicLinkEnable'), 'must offer to enable the public link')
  assert.ok(text(render()).includes('publicLinkHint'))

  // 开启：带当前主题 token 与明暗模式
  button('publicLinkEnable').props.onClick()
  await settle()
  assert.deepEqual(plain(actions.at(-1)), { action: 'share-create', id: 's1', theme: { '--dsw-alias-bg-base': '#f5f6fa' }, themeMode: 'light' })
  let tree = text(render())
  assert.ok(tree.includes('shareState_online'), 'shows the transport state')
  assert.ok(tree.includes(PUBLIC.url), 'shows the public url')
  assert.equal(tree.includes('FIXEDLINK'), false, 'no fixed link row any more')
  // 渲染桩的 bind 只给键名；占位符模板在注册的字典里核对
  assert.ok(tree.includes('publicLinkHits') && tree.includes('publicLinkLastAccess'), 'shows view count and last access')
  const table = harness.locales.find((entry) => entry.zh && entry.zh.publicLinkHits)
  assert.equal(table.zh.publicLinkHits, '{count} 次访问')
  assert.equal(table.en.publicLinkLastAccess, 'Last viewed {when}')

  // 同步主题：同一个幂等动作
  button('publicLinkSyncTheme').props.onClick()
  await settle()
  assert.equal(actions.at(-1).action, 'share-create')

  // 撤销：先问一句，确认后才发请求
  button('publicLinkRevoke').props.onClick()
  render()
  assert.ok(text(render()).includes('publicLinkRevokeAsk'), 'asks before revoking')
  assert.equal(actions.filter((body) => body.action === 'share-revoke').length, 0, 'nothing is sent yet')
  button('publicLinkConfirmRevoke').props.onClick()
  await settle()
  assert.deepEqual(plain(actions.at(-1)), { action: 'share-revoke', id: 'sh1' })
  assert.ok(button('publicLinkEnable'), 'back to the enable button after revoking')
})

test('看板设置「公网链接」：编辑链接名称——预填当前名称、地址前缀可见；空名不能保存；保存发 share-rename 后收起；失败留在编辑态并显示原因；取消与 Enter', async (t) => {
  const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWx'
  const BASE = 'https://relay.example/12345678/'
  const PUBLIC = { id: 'sh1', vibeboardId: 's1', token: TOKEN, name: '销售看板', slug: '销售看板', urlBase: BASE, path: `/dsh-vibeboard/share/${TOKEN}/`, url: BASE + encodeURIComponent('销售看板') + '/', localUrl: `http://127.0.0.1:65016/dsh-vibeboard/share/${TOKEN}/`, state: 'online', reason: '', hasTheme: true, createdAt: NOW, lastAccessAt: NOW, hits: 12 }
  let shares = [PUBLIC]
  const actions = []
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const harness = setup(t, {
    theme: { '--dsw-alias-bg-base': '#f5f6fa' },
    respond: (body) => {
      if (body.action === 'overview') return { ...OVERVIEW, shares }
      if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null }
      if (body.action === 'share-rename') {
        actions.push(body)
        const slug = String(body.slug || '').trim().replace(/\s+/g, '-')
        if (slug === '已被占用') return { ok: false, error: '该名称已被其它页面占用' }
        const next = { ...PUBLIC, slug, url: BASE + encodeURIComponent(slug) + '/' }
        shares = [next]
        return { ok: true, share: next }
      }
      return { ok: true }
    },
  })
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  const button = (label) => byClass(render(), 'dsc-btn').find((node) => text(node) === label)
  const slugInput = () => flatten(render()).find((node) => node.type === 'input' && node.props['aria-label'] === 'publicLinkSlugLabel')
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  flatten(render()).find((node) => node.type === 'button' && node.props['aria-label'] === 'settings').props.onClick()
  await settle()

  // 编辑：预填当前名称，前面露出地址前缀，说明里写着规则
  button('publicLinkRename').props.onClick()
  await settle()
  assert.equal(slugInput().props.value, '销售看板', '预填当前链接名称')
  assert.ok(text(render()).includes(BASE), '地址前缀可见')
  assert.ok(text(render()).includes('publicLinkSlugHint'), '规则说明可见')
  assert.equal(button('save').props.disabled, false)

  // 全是空白：保存按钮不可点，也不会发请求
  slugInput().props.onChange({ target: { value: '   ' } })
  await settle()
  assert.equal(button('save').props.disabled, true, '空白名称不能保存')
  assert.equal(actions.length, 0, '还没发过任何改名请求')

  // 保存：发 share-rename，成功收起输入行并展示新地址
  slugInput().props.onChange({ target: { value: 'TokenBank 运营洞察' } })
  await settle()
  button('save').props.onClick()
  await settle()
  assert.deepEqual(plain(actions.at(-1)), { action: 'share-rename', id: 'sh1', slug: 'TokenBank 运营洞察' })
  assert.ok(text(render()).includes(BASE + encodeURIComponent('TokenBank-运营洞察') + '/'), '展示改名后的完整地址')
  assert.equal(slugInput(), undefined, '保存后收起输入行')

  // 失败（重名）：停在编辑态，把服务端原因显示在弹窗里，不改地址
  button('publicLinkRename').props.onClick()
  await settle()
  assert.equal(slugInput().props.value, 'TokenBank-运营洞察', '再次编辑预填当前名称')
  slugInput().props.onChange({ target: { value: '已被占用' } })
  await settle()
  button('save').props.onClick()
  await settle()
  assert.ok(text(render()).includes('该名称已被其它页面占用'), '失败原因可见')
  assert.ok(slugInput(), '失败后仍停在编辑态')
  assert.ok(text(render()).includes(BASE + encodeURIComponent('TokenBank-运营洞察') + '/'), '地址没变')

  // Enter 也能保存
  slugInput().props.onChange({ target: { value: 'a' } })
  await settle()
  slugInput().props.onKeyDown({ key: 'Enter', preventDefault() {} })
  await settle()
  assert.equal(actions.at(-1).slug, 'a')
  assert.equal(slugInput(), undefined)

  // 取消：收起输入行，不发请求
  button('publicLinkRename').props.onClick()
  await settle()
  slugInput().props.onChange({ target: { value: 'zzz' } })
  await settle()
  button('cancel').props.onClick()
  await settle()
  assert.equal(slugInput(), undefined)
  assert.equal(actions.some((body) => body.slug === 'zzz'), false)
})

test('看板设置「公网链接」：没装远程插件时只有本机地址，状态如实标注', async (t) => {
  const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWx'
  const LOCAL = { id: 'sh1', vibeboardId: 's1', token: TOKEN, name: '销售看板', path: `/dsh-vibeboard/share/${TOKEN}/`, url: '', localUrl: 'http://127.0.0.1:65016/dsh-vibeboard/share/' + TOKEN + '/', state: 'none', reason: '', hasTheme: false, createdAt: NOW, lastAccessAt: null, hits: 0 }
  const harness = setup(t, {
    respond: (body) => {
      if (body.action === 'overview') return { ...OVERVIEW, shares: [LOCAL] }
      if (body.action === 'vibeboard-open') return { ...OPENED, srcdoc: null }
      return { ok: true }
    },
  })
  const page = harness.registration('main').component
  const render = () => mount(harness.renderer, page)
  const settle = async () => { render(); await flush(); render(); await flush() }
  render()
  await settle()
  byClass(render(), 'dsc-card')[0].props.onClick()
  await settle()
  flatten(render()).find((node) => node.type === 'button' && node.props['aria-label'] === 'settings').props.onClick()
  render()
  const tree = text(render())
  assert.ok(tree.includes(LOCAL.localUrl), 'shows the local url')
  assert.ok(tree.includes('publicLinkLocal') && tree.includes('shareState_none'), 'labels it as a local url without a relay')
  assert.ok(tree.includes('publicLinkNoAccess'), 'no views yet')
})
