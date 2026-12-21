/**
 * dsh-skillpie 客户端半冒烟:不依赖浏览器,也不依赖 DSH 进程。
 *
 * 用一个刚好够跑一遍的 React 替身把「技能派」tab 渲染出来:
 * - 入口只有左侧栏面板一个条目(sidebar.panellist id skillpie + main keyed 槽,label 技能市场),
 *   不再注册侧栏面板;中英词典键与占位符一致
 * - 市场列表:挂载即取 me / categories / installed / list;卡片带价格标签、作者与下载数
 * - 免费技能点「安装」→ install → 成功提示带安装路径、卡片变「已安装」
 * - 付费技能未登录点「N积分」(解锁图标)→ pair-start(带 next)→ 轮询 pair-poll → authorized
 *   → 先试装 install(会员覆盖的直接装上)→ NEED_PURCHASE → 弹解锁确认 → purchase(扣积分并安装)
 * - 进行中的流程记在 sessionStorage:切走 tab(卸载)再回来(重新挂载)接着轮询
 * - 详情:付费未解锁不给 SKILL.md 全文;已安装视图能看 SKILL.md
 * - 列表接口网络失败 → 错误态 + 重试
 *
 * Run: node test/client-smoke.mjs
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const code = await readFile(process.env.DSH_SKILLPIE_CLIENT ?? new URL('../lib/client.js', import.meta.url), 'utf8')

/* ── 迷你 React:状态按「组件名:钩子序号」存放,effect 渲染后 flushEffects 才跑 ── */
const cells = new Map()
const effects = []
const cleanups = []
let currentName = ''
let index = 0
const key = () => `${currentName}:${index++}`
const run = (name, fn) => {
  const prevName = currentName
  const prevIndex = index
  currentName = name
  index = 0
  try { return fn() } finally { currentName = prevName; index = prevIndex }
}
const React = {
  createElement(type, props, ...children) {
    const merged = { ...(props ?? {}) }
    if (children.length > 0) merged.children = children.length <= 1 ? children[0] : children
    return { type, key: props?.key, props: merged, children }
  },
  useState(initial) {
    const k = key()
    if (!cells.has(k)) cells.set(k, typeof initial === 'function' ? initial() : initial)
    return [cells.get(k), (next) => { cells.set(k, typeof next === 'function' ? next(cells.get(k)) : next) }]
  },
  useRef(initial) {
    const k = key()
    if (!cells.has(k)) cells.set(k, { current: initial })
    return cells.get(k)
  },
  // useLayoutEffect 与 useEffect 同一套格(桩里不分提交时机)
  useLayoutEffect: (effect, deps) => React.useEffect(effect, deps),
  useEffect(effect, deps) {
    const k = `e:${key()}`
    const last = cells.get(k)
    if (last && deps && last.deps.length === deps.length && last.deps.every((value, i) => Object.is(value, deps[i]))) return
    if (last && typeof last.cleanup === 'function') last.cleanup()
    const entry = { deps, cleanup: undefined }
    cells.set(k, entry)
    // 包一层把 cleanup 交回去:flushEffects 靠返回值收集,卸载时统一跑
    effects.push(() => { entry.cleanup = effect(); return entry.cleanup })
  },
}
function render(node) {
  if (node === null || node === undefined || node === false || node === true) return null
  if (Array.isArray(node)) return node.flatMap((item) => render(item)).filter((item) => item !== null)
  if (typeof node === 'object') {
    // 带 key 的组件各占一套钩子格(真实 React 换 key = 重新挂载、状态清零):key 拼进组件名,同组件不同 key 互不串状态
    if (typeof node.type === 'function') return render(run(`${node.type.name || 'anon'}${node.key != null ? `#${node.key}` : ''}`, () => node.type(node.props)))
    return { ...node, props: node.props ?? {}, children: render(node.children) }
  }
  return String(node)
}
function flushEffects() {
  for (const effect of effects.splice(0)) {
    const cleanup = effect()
    if (typeof cleanup === 'function') cleanups.push(cleanup)
  }
}
function unmount() {
  for (const cleanup of cleanups.splice(0)) cleanup()
  effects.splice(0)
  cells.clear() // 真实 React 重新挂载就是全新的状态
}
/** 子组件重新挂载:真实 React 会丢掉它的全部状态,桩的钩子格是全局的,要手动清掉该组件的格子。 */
const remounted = (componentName) => { for (const k of [...cells.keys()]) if (k.startsWith(`${componentName}:`) || k.startsWith(`e:${componentName}:`)) cells.delete(k) }
function textOf(node) {
  if (node === null || node === undefined) return ''
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'string') return node
  return textOf(node.children)
}
function findAll(node, predicate, found = []) {
  if (node === null || node === undefined) return found
  if (Array.isArray(node)) { for (const item of node) findAll(item, predicate, found); return found }
  if (typeof node !== 'object') return found
  if (predicate(node)) found.push(node)
  return findAll(node.children, predicate, found)
}
const hasClass = (node, name) => String(node.props?.className ?? '').split(' ').includes(name)
const buttons = (tree) => findAll(tree, (n) => n.type === 'button')
const buttonNamed = (tree, label) => buttons(tree).find((n) => textOf(n) === label)
const buttonTitled = (tree, title) => buttons(tree).find((n) => n.props.title === title)
const cards = (tree) => findAll(tree, (n) => n.type === 'li' && hasClass(n, 'dsh-skillpie-card') && n.props['data-skill-name'] !== undefined)
const strips = (tree) => findAll(tree, (n) => hasClass(n, 'dsh-skillpie-strip'))
const stripText = (tree) => strips(tree).map(textOf).join(' | ')
const links = (tree) => findAll(tree, (n) => n.type === 'a')
const dialogs = (tree) => findAll(tree, (n) => n.props?.role === 'dialog')
/** 空态 / 加载态(State 组件)的文案:渲染后的 .dsh-skillpie-state 块里的文字,拼成一段。 */
const stateText = (tree) => findAll(tree, (n) => hasClass(n, 'dsh-skillpie-state')).map(textOf).join(' | ')
/** fetch 的 then 回调在微任务里落地,渲染前先让出几个宏任务。 */
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((resolve) => setTimeout(resolve, 0)) }
/** 渲染一帧:render → flushEffects → 等异步落地 → 再渲染(effect 里的 setState 要下一帧才看得到)。 */
async function frame(Section) {
  let tree = render(React.createElement(Section))
  flushEffects()
  await settle()
  tree = render(React.createElement(Section))
  flushEffects()
  await settle()
  return render(React.createElement(Section))
}

/* ── 环境替身 ─────────────────────────────────────────────────────────── */
const calls = []
const focusListeners = new Set()
const storage = new Map()
const registered = []
const triggerSources = []
let dictionaries = null
let styleElement = null
const docListeners = { pointerdown: new Set(), keydown: new Set() } // 账户菜单的「点外面 / Esc」监听
const document = {
  getElementById: (id) => (id === 'dsh-skillpie-style' ? styleElement : null),
  addEventListener: (type, listener) => { if (type in docListeners) docListeners[type].add(listener) },
  removeEventListener: (type, listener) => { if (type in docListeners) docListeners[type].delete(listener) },
  createElement: () => ({ textContent: '', remove() { styleElement = null } }),
  head: { appendChild: (element) => { styleElement = element } },
}
const interpolate = (template, params) => String(template).replace(/\{(\w+)\}/g, (match, name) => (params && name in params ? String(params[name]) : match))
let language = 'zh'
const ctx = {
  locale: {
    register(ns, dict) { dictionaries = dict; return () => { dictionaries = null } },
    bind: () => (key, params) => interpolate(dictionaries?.[language]?.[key] ?? key, params),
  },
  effect(factory, label) { const dispose = factory(); return typeof dispose === 'function' ? dispose : () => {} },
  get(name) {
    if (name === 'inputTriggers') {
      return { registerSource: (source) => { triggerSources.push(source); return () => {} } }
    }
    return undefined
  },
  slots: {
    inject(name, fn) { registered.push({ slot: name, dispose: fn() }) },
    register(desc, Component) { registered.push({ ...desc, Component }); return () => {} },
  },
}
// 假 IntersectionObserver:只登记,由测试决定什么时候「进入视口」
const io = {
  observers: [],
  fire(isIntersecting = true) { for (const observer of [...io.observers]) observer.callback([{ isIntersecting, target: observer.target }], observer) },
}
class FakeIntersectionObserver {
  constructor(callback, options) { this.callback = callback; this.options = options; io.observers.push(this) }
  observe(target) { this.target = target }
  unobserve() {}
  disconnect() { io.observers = io.observers.filter((observer) => observer !== this) }
}
// 假 interval 定时器:只登记,由测试决定什么时候「到点」
const intervals = new Map()
let timerSeq = 0
const tickIntervals = () => { for (const timer of intervals.values()) timer.fn() }
const sandbox = {
  window: {
    __ModuleLoader__: { load(module) { sandbox.__module = module } },
    addEventListener: (type, listener) => { if (type === 'focus') focusListeners.add(listener) },
    removeEventListener: (type, listener) => { if (type === 'focus') focusListeners.delete(listener) },
  },
  IntersectionObserver: FakeIntersectionObserver,
  document,
  sessionStorage: { getItem: (k) => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
  Intl, Date, JSON, Number, String, Array, Object, Set, Math, Error, Promise, URL, console, setTimeout, clearTimeout,
  setInterval: (fn, ms) => { const id = ++timerSeq; intervals.set(id, { fn, ms }); return id },
  clearInterval: (id) => intervals.delete(id),
  fetch: async (url, init) => {
    const body = JSON.parse(init.body)
    calls.push(body)
    const answer = respond(body)
    return { ok: true, status: 200, json: async () => answer }
  },
}
vm.runInNewContext(code, sandbox)
const loaded = sandbox.__module
assert.equal(loaded.id, 'dsh-skillpie')
// 宿主用工厂的返回值当模块;工厂里只允许 require('react')
const mod = loaded.factory((name) => {
  if (name === 'react') return React
  throw new Error(`unexpected require: ${name}`)
})
assert.equal(mod.name, 'dsh-skillpie')
mod.apply(ctx)
const Component = registered.find((item) => item.name === 'main')?.Component

/* ── 场景数据 ─────────────────────────────────────────────────────────── */
const now = Date.now()
const SKILLS = [
  { id: '1', name: 'Grill', normalizedName: 'grill', ownerUserId: 'u1', category: '通用技能', description: '拷问方案直到共识', isFree: true, price: 0, downloadCount: 1234, likeCount: 5, isFeatured: true, ownerDisplayName: '林春成', versionNo: '7', updatedAt: now },
  { id: '2', name: 'Diagram', normalizedName: 'diagram', ownerUserId: 'u2', category: '办公效率', description: '一句话生成架构图', isFree: false, price: 299, downloadCount: 99, likeCount: 1, isFeatured: false, ownerDisplayName: 'SkillPie', updatedAt: now },
  { id: '3', name: 'Dbmate', normalizedName: 'dbmate', ownerUserId: 'u2', category: '开发工具', description: '数据库迁移', isFree: false, price: 199, downloadCount: 7, likeCount: 0, isFeatured: false, ownerDisplayName: 'SkillPie', updatedAt: now },
]
// 「最近收录」栏(sort=latest)自己的数据:与主列表分开,好分别断言;头像覆盖「站内相对地址 / 绝对地址 / 没有头像」
const LATEST = [
  { id: '9', name: '云日记', normalizedName: 'cloud-diary', ownerUserId: 'u9', category: '通用技能', description: '记录每天的心情', isFree: false, price: 99, downloadCount: 4200000, likeCount: 0, isFeatured: false, ownerDisplayName: '易守成', ownerAvatarUrl: 'https://skillpie.cn/uploads/avatars/9.png', updatedAt: now },
  { id: '10', name: 'Nacos', normalizedName: 'nacos', ownerUserId: 'u9', category: '开发工具', description: '服务注册与配置中心', isFree: true, price: 0, downloadCount: 8120, likeCount: 3, isFeatured: false, ownerDisplayName: '林春成', ownerAvatarUrl: '/uploads/avatars/u1.png', versionNo: 12, updatedAt: now },
  { id: '11', name: 'Redis 工具', normalizedName: 'redis', ownerUserId: 'u9', category: '开发工具', description: '缓存查询', isFree: true, price: 0, downloadCount: 61, likeCount: 0, isFeatured: false, ownerDisplayName: 'SkillPie', updatedAt: now },
]
const PLUGINS = [
  { id: 'p1', name: '@deepseek-ai/dsh-remote', title: '远程控制', detail: '从浏览器操作本机 DSH', description: '远程访问与中转', version: '1.6.0', spec: '@deepseek-ai/dsh-remote', homepage: 'https://github.com/skillpie/dsh-remote', author: 'SkillPie', ownerAvatarUrl: 'https://skillpie.cn/uploads/avatars/u1.png', icon: 'https://skillpie.cn/uploads/plugins/remote.svg', isFeatured: true, categoryId: 'tools', categoryName: '开发工具', tags: ['远程'], stars: 128, downloads: 3400, screenshots: ['https://raw.githubusercontent.com/skillpie/dsh-remote/HEAD/assets/shot-1.png', 'https://skillpie.cn/uploads/shot-2.png'], readme: '# 远程控制\r\n\r\n**远程访问**说明\r\n\r\n- 第一条\r\n- 第二条\r\n\r\n```js\r\nconsole.log(1)\r\n```\r\n\r\n![截图](https://skillpie.cn/uploads/remote.png)\r\n\r\n![仓库截图](assets/remote.png)\r\n\r\n<details>\r\n<summary>展开截图</summary>\r\n\r\n![内嵌图](docs/screenshots/embedded.png)\r\n\r\n</details>\r\n\r\n[官网](https://skillpie.cn)' },
  { id: 'p2', name: 'dsh-market', title: '插件市场', detail: '发现社区插件', description: '', version: '0.2.0', spec: 'dsh-market', homepage: null, author: 'SkillPie', icon: null, isFeatured: false, categoryId: 'office', categoryName: '办公效率', tags: [], stars: 5, downloads: 99, screenshots: [], readme: '' },
  { id: 'p3', name: 'dsh-extra', title: '扩展插件', detail: '第二页插件', description: '', version: '1.0.0', spec: 'dsh-extra', homepage: null, author: 'SkillPie', icon: null, isFeatured: true, categoryId: 'tools', categoryName: '开发工具', tags: [], stars: 1, downloads: 2, screenshots: [], readme: '' },
]
const scenario = {
  user: null,
  purchased: false,
  installed: [],
  pollStatus: 'pending',
  purchaseError: null,
  listError: null,
  pairOpened: true,
  checkInError: null,
  publishError: null, // { code, error }:publish 一律失败的开关
  emptyList: false, // 列表直接回空(不限条件)
  hasMoreAfterExclude: false, // 一页全被剔掉(都是已安装)却还有下一页
  pluginsNext: false, // 插件列表第一页之后还有一页
  pluginOpened: null, // 点「打开插件主页」时由桩记下 id
  pluginInstalled: [], // 宿主 pluginManager 已安装包名
  pluginInstalledMeta: {}, // 按包名补充宿主 pluginManager 的 spec/description/meta
  pluginInstalledVersion: '1.0.0', // 宿主 pluginManager 报告的已安装版本
  pluginInstalledUpdatable: false, // 宿主 pluginManager 报告的是否可更新
  pluginPublishKind: null, // 旧版打开官网的 kind(保留防误断言)
  pluginPublishPayload: null,
  pluginInstallError: null,
  pluginInstallApplication: 'applied',
  pluginMinePlugins: [], // 「我的发布」返回的插件
}
function respond(body) {
  switch (body.action) {
    case 'me': return { ok: true, user: scenario.user, expiresAt: scenario.user ? now + 1e8 : null, loggedInAt: scenario.user ? now : null }
    case 'categories': return { ok: true, categories: [{ id: 'common', name: 'common', displayName: '通用技能', skillCount: 1200 }, { id: 'effeciency', name: 'effeciency', displayName: '办公效率' }] }
    case 'plugin-categories': return { ok: true, categories: [{ id: 'tools', name: 'tools', displayName: '开发工具', pluginCount: 2 }, { id: 'office', name: 'office', displayName: '办公效率', pluginCount: 1 }] }
    case 'plugins': {
      const q = typeof body.query === 'string' ? body.query.trim().toLowerCase() : ''
      const matched = PLUGINS.filter((plugin) => !body.categoryId || plugin.categoryId === body.categoryId)
        .filter((plugin) => !q || `${plugin.name} ${plugin.title} ${plugin.detail} ${plugin.description}`.toLowerCase().includes(q))
      if (body.sort === 'latest') return { ok: true, plugins: matched, nextCursor: null }
      if (body.cursor === 'cursor-p2') return { ok: true, plugins: matched.slice(1), nextCursor: null }
      if (scenario.pluginsNext) return { ok: true, plugins: matched.slice(0, 1), nextCursor: matched.length > 1 ? 'cursor-p2' : null }
      return { ok: true, plugins: matched, nextCursor: null }
    }
    case 'plugin-detail': return { ok: true, detail: PLUGINS.find((plugin) => plugin.id === body.id) }
    case 'plugin-mine': return { ok: true, plugins: scenario.pluginMinePlugins }
    case 'plugin-publish': scenario.pluginPublishPayload = body; return { ok: true, plugin: { id: 'new-plugin', name: body.name, title: body.title } }
    case 'plugin-open': scenario.pluginOpened = body.id; return { ok: true, url: PLUGINS.find((plugin) => plugin.id === body.id)?.homepage || '' }
    case 'plugin-installed': return { ok: true, plugins: scenario.pluginInstalled.map((name) => ({ name, version: scenario.pluginInstalledVersion, enabled: true, updatable: scenario.pluginInstalledUpdatable, ...(scenario.pluginInstalledMeta[name] || {}) })) }
    case 'plugin-install': {
      if (scenario.pluginInstallError) return { ok: false, error: scenario.pluginInstallError, code: 'INTERNAL' }
      const plugin = PLUGINS.find((item) => item.id === body.id)
      const spec = plugin?.spec || plugin?.name || ''
      if (plugin && !scenario.pluginInstalled.includes(spec)) scenario.pluginInstalled.push(spec)
      return { ok: true, result: { changed: true, application: scenario.pluginInstallApplication, stage: 'install', target: spec, bundle: spec, version: plugin?.version || '', enabled: true } }
    }
    case 'plugin-uninstall': {
      const plugin = PLUGINS.find((item) => item.id === body.id)
      const spec = plugin?.spec || plugin?.name || body.spec || body.name || ''
      const index = scenario.pluginInstalled.indexOf(spec)
      if (index >= 0) scenario.pluginInstalled.splice(index, 1)
      return { ok: true, result: { changed: index >= 0, application: 'applied', stage: 'remove', target: spec, bundle: index >= 0 ? spec : null, version: plugin?.version || '', enabled: false, alreadyUninstalled: index < 0 } }
    }
    case 'plugin-update': {
      const plugin = PLUGINS.find((item) => item.id === body.id)
      const spec = plugin?.spec || plugin?.name || ''
      const targetVersion = plugin?.version || ''
      scenario.pluginInstalledVersion = targetVersion
      return { ok: true, result: { changed: true, application: 'applied', stage: 'install', target: spec, bundle: spec, version: targetVersion, enabled: true, from: '1.0.0', to: targetVersion, step: 'install' } }
    }
    // 场景里只记名字;宿主真实返回的是 { normalizedName, title, description, managed, installedAt } 对象
    case 'installed': return { ok: true, skills: scenario.installed.map((name) => ({ normalizedName: name, title: SKILLS.find((skill) => skill.normalizedName === name)?.name ?? name, description: '', managed: true, installedAt: now })) }
    case 'purchases': return { ok: true, purchases: scenario.purchased ? [{ skillId: '2', skillName: 'Diagram', normalizedName: 'diagram', price: 299, purchasedAt: 'x' }] : [] }
    case 'list': {
      if (scenario.listError) return { ok: false, error: 'network down', code: 'NETWORK' }
      // 真实宿主:按 ownerUserId 让站点过滤、取回后剔掉 exclude 里的(已安装的)并凑满一页;桩里照做
      const drop = (skills) => skills.filter((skill) => !(body.exclude || []).includes(skill.normalizedName))
      if (body.sort === 'latest') return { ok: true, skills: drop(LATEST), nextCursor: null, totalCount: LATEST.length }
      if (scenario.emptyList) return { ok: true, skills: [], nextCursor: null, totalCount: 0 }
      const filter = body.filter
      const q = typeof body.query === 'string' ? body.query.trim().toLowerCase() : '' // 斜杠候选靠 query 搜索
      const matched = SKILLS.filter((skill) => !body.ownerUserId || skill.ownerUserId === body.ownerUserId).filter((skill) => !filter || (filter === 'free') === Boolean(skill.isFree)).filter((skill) => !q || `${skill.normalizedName} ${skill.name} ${skill.description}`.toLowerCase().includes(q))
      const skills = drop(matched)
      const nextCursor = body.cursor || matched.length === 0 || matched.length > 2 ? null : 'cursor-2' // 原本就是:超过一页(>2)才算还有下一页
      return { ok: true, skills, nextCursor: !body.cursor && scenario.hasMoreAfterExclude && skills.length === 0 && matched.length > 0 ? 'cursor-2' : nextCursor, totalCount: matched.length }
    }
    case 'uninstall': scenario.installed = scenario.installed.filter((n) => n !== body.name); return { ok: true, result: { normalizedName: body.name, path: `/Users/me/.agents/skills/${body.name}` } }
    case 'detail': {
      const skill = SKILLS.find((item) => item.normalizedName === body.name)
      return { ok: true, detail: { ...skill, installed: false, usageInstructions: '', skillMd: skill.isFree || scenario.installed.includes(skill.normalizedName) ? `# ${skill.name}` : null, version: { versionNo: '3', packageSize: 2048 } } }
    }
    case 'install': {
      const skill = SKILLS.find((item) => item.normalizedName === body.name)
      if (!skill.isFree && !scenario.purchased) return { ok: false, error: '请先购买此技能后再下载', code: 'NEED_PURCHASE' }
      scenario.installed = [...scenario.installed.filter((n) => n !== skill.normalizedName), skill.normalizedName]
      return { ok: true, result: { status: body.update ? 'updated' : 'installed', normalizedName: skill.normalizedName, path: `/Users/me/.agents/skills/${skill.normalizedName}` } }
    }
    case 'purchase': {
      const skill = SKILLS.find((item) => String(item.id) === String(body.id))
      if (scenario.purchaseError) return { ok: false, error: scenario.purchaseError.error, code: scenario.purchaseError.code, balance: scenario.purchaseError.balance }
      scenario.purchased = true
      if (!scenario.installed.includes(skill.normalizedName)) scenario.installed = [...scenario.installed, skill.normalizedName]
      scenario.user = { ...scenario.user, skillPoints: scenario.user.skillPoints - skill.price }
      return { ok: true, purchased: true, balance: scenario.user.skillPoints, result: { status: 'installed', normalizedName: skill.normalizedName, path: `/Users/me/.agents/skills/${skill.normalizedName}` } }
    }

    case 'check-in': {
      if (scenario.checkInError) return { ok: false, error: scenario.checkInError, code: 'INTERNAL' }
      if (scenario.user?.lastCheckInDate && new Date(scenario.user.lastCheckInDate).toDateString() === new Date().toDateString()) {
        return { ok: true, alreadyCheckedIn: true, bonusPoints: 0, totalBonusPoints: null, message: '今天已经签到过了' }
      }
      scenario.user = { ...scenario.user, skillPoints: (scenario.user.skillPoints || 0) + 10, lastCheckInDate: new Date().toISOString() }
      return { ok: true, alreadyCheckedIn: false, bonusPoints: 10, totalBonusPoints: null, message: '签到成功!获得10积分' }
    }
    case 'pair-start': return { ok: true, code: 'c1', loginUrl: 'https://skillpie.cn/login?login_code=c1', expiresAt: now + 9e5, opened: scenario.pairOpened }
    case 'pair-poll': return { ok: true, status: scenario.pollStatus, user: scenario.pollStatus === 'authorized' ? { id: 'u1', username: 'jensen', displayName: 'Jensen' } : undefined }
    case 'open-external': scenario.pluginPublishKind = body.kind === 'plugin' ? body.kind : scenario.pluginPublishKind; return { ok: true, url: `https://skillpie.cn/skills?skill=${body.name ?? ''}` }
    case 'open-url': return { ok: true, url: body.url }
    case 'recharge-packages': return { ok: true, packages: [{ id: 'sp100', points: 100, price: 10, bonus: 0 }, { id: 'sp650', points: 650, price: 59, bonus: 60 }, { id: 'sp4990', points: 4990, price: 399, bonus: 1000, badge: '最划算' }] }
    case 'membership': return { ok: true, membership: scenario.membership }
    case 'recharge-create': {
      const pkg = { sp100: [10, 100, 0], sp650: [59, 650, 60], sp4990: [399, 4990, 1000] }[body.packageId]
      return { ok: true, order: { orderNo: 'RC1', amount: pkg[0], points: pkg[1], bonus: pkg[2], payMode: 'qrcode', payUrl: 'https://skillpie.cn/api/payments/pay?orderNo=RC1', payQrcodeUrl: 'https://id.skillpie.cn/qr/RC1.png', expiresAt: now + 18e5 } }
    }
    case 'membership-create': {
      if (scenario.membershipError) return { ok: false, error: scenario.membershipError.error, code: scenario.membershipError.code }
      return { ok: true, order: { orderNo: 'MBR1', amount: 49, tier: 'GOLD', tierLabel: '黄金会员', originalPrice: 99, payMode: 'qrcode', payUrl: 'https://skillpie.cn/api/payments/pay?orderNo=MBR1', payQrcodeUrl: 'https://id.skillpie.cn/qr/MBR1.png', expiresAt: now + 18e5 } }
    }
    case 'order-status': return { ok: true, orderNo: body.orderNo, status: scenario.orderStatus ?? 'PENDING' }
    case 'order-cancel': scenario.orderStatus = 'CANCELLED'; return { ok: true, cancelled: true }
    case 'skill-file': return { ok: true, normalizedName: body.name, text: `# ${body.name}\nbody` }
    case 'publish-inspect-all': {
      if (scenario.inspectAllError) return { ok: false, error: scenario.inspectAllError.error, code: scenario.inspectAllError.code }
      // 整个本地库一次查完:技能派上已有的 / 坏包的 / 可发布的各一个(与 publish-inspect 的假数据一致)
      const one = (name) => respond({ action: 'publish-inspect', name })
      return { ok: true, result: { results: Object.fromEntries(body.names.map((name) => {
        const answer = one(name)
        return [name, answer.ok ? { skill: answer.result.skill, existing: answer.result.existing } : { error: { code: answer.code, message: answer.error } }]
      })) } }
    }
    case 'publish-inspect': {
      // 技能派上已有的 / 可发布的 / 坏包的各一个
      if (body.name === 'grill') return { ok: true, result: { skill: { normalizedName: 'grill', slug: 'grill', displayName: 'Grill', description: '对方案拷问', categoryText: '通用技能', files: 4, sizeText: '12.3 KB', excluded: ['.env'] }, existing: { name: 'Grill', ownerDisplayName: 'Jensen', ownerUserId: 'u1', versionNo: 2 } } }
      if (body.name === 'pua') return { ok: false, error: '缺少 SKILL.md', code: 'NO_SKILL_MD' }
      return { ok: true, result: { skill: { normalizedName: body.name, slug: body.name, displayName: 'DBMate', description: 'dbmate 管理 SQL 迁移', categoryText: '办公效率', files: 3, sizeText: '8.1 KB', excluded: [] }, existing: null } }
    }
    case 'publish': {
      if (scenario.publishError) return { ok: false, error: scenario.publishError.error, code: scenario.publishError.code }
      return { ok: true, result: { skill: { id: '99', name: body.displayName, normalizedName: body.name }, version: { id: 'v1', versionNo: 1 }, files: 3, sizeText: '8.1 KB', excluded: [] } }
    }
    case 'logout': return { ok: true }
    default: return { ok: false, error: `unexpected ${body.action}`, code: 'BAD_REQUEST' }
  }
}
const callsOf = (action) => calls.filter((call) => call.action === action)
// 等付款的倒计时 / 轮询都挂在假 interval 上:按周期触发
const fireInterval = (ms) => { for (const { fn, ms: period } of [...intervals.values()]) if (period === ms) fn() }
const fireFocus = async () => { for (const listener of [...focusListeners]) listener(); await settle() }

/* ── 1. 注册形态 ───────────────────────────────────────────────────────── */
{
  assert.ok(registered.some((item) => item.slot === 'main'), '注入 main 面板')
  const main = registered.find((item) => item.name === 'main' && item.Component)
  assert.equal(main.key, 'skillpie')
  assert.ok(registered.some((item) => item.slot === 'sidebar.panellist'), '注入侧栏 panellist')
  const glyph = registered.find((item) => item.name === 'sidebar.panellist' && item.Component)
  assert.equal(glyph.id, 'skillpie')
  assert.equal(glyph.locale, 'dsh-skillpie')
  assert.equal(glyph.label(), '技能市场')
  assert.ok(!registered.some((item) => item.slot === 'plugins.tab'), '不再注册插件页 tab')
  const zhKeys = Object.keys(dictionaries.zh).sort()
  assert.deepEqual(Object.keys(dictionaries.en).sort(), zhKeys, '中英词典键一致')
  const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',')
  for (const key of zhKeys) assert.equal(placeholders(dictionaries.en[key]), placeholders(dictionaries.zh[key]), `占位符一致: ${key}`)
  assert.ok(styleElement && styleElement.id === 'dsh-skillpie-style', '样式表挂进 <head>')
  assert.doesNotMatch(styleElement.textContent, /#[0-9a-f]{3,8}\b|rgb\(|px\s*solid\s+(#|rgb)/i, '样式只用主题 token')
  assert.match(styleElement.textContent, /\.dsh-skillpie-cards\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/, '技能列表是两列网格')
assert.match(styleElement.textContent, /@container \(max-width:640px\)\{\.dsh-skillpie-cards\{grid-template-columns:1fr\}/, '窄栏时列表退成单列')
assert.match(styleElement.textContent, /\.dsh-skillpie-card\{position:relative[^}]*flex-direction:column/, '卡片纵向排(不再是通栏一行)')
  const rootRule = /\.dsh-skillpie\{([^}]*)\}/.exec(styleElement.textContent)?.[1] ?? ''
  assert.ok(rootRule.includes('flex-direction:column'), '根节点是列向 flex 容器')
  assert.doesNotMatch(rootRule, /position:absolute|inset:0/, '面板正文走文档流,滚动交给 .dsh-skillpie-body')
  language = 'en'
  assert.equal(glyph.label(), 'SkillPie')
  language = 'zh'
}

/* ── 2. 市场列表(未登录) ──────────────────────────────────────────────── */
let tree = await frame(Component)
assert.ok(callsOf('me').length >= 1 && callsOf('categories').length >= 1 && callsOf('installed').length >= 1, '挂载即取 me / categories / installed')
const listCalls = callsOf('list')
assert.ok(listCalls.length >= 1)
assert.equal(listCalls[0].limit, 24)
assert.equal(listCalls[0].filter, undefined, '默认全部')
assert.equal(cards(tree).length, 3, '三张卡片')
assert.deepEqual(callsOf('list').filter((call) => call.sort !== 'latest').at(-1).exclude, [], '列表请求带 exclude 字段(没装过技能时是空数组)')
const grill = cards(tree).find((card) => card.props['data-skill-name'] === 'grill')
assert.ok(textOf(grill).includes('Grill'), '卡片显示技能名')
assert.ok(!textOf(grill).includes('精选'), '卡片不再显示精选标签')
assert.ok(!textOf(grill).includes('免费'), '免费技能不再标「免费」')
// 卡片结构:标题行(名字 … 操作按钮)→ 小字次要信息(作者 · 下载 · 赞)→ 两行简介
const mainOf = (card) => findAll(card, (n) => hasClass(n, 'dsh-skillpie-card-main'))[0]
const [titleRow, metaRow, descRow] = mainOf(grill).props.children
assert.ok(hasClass(titleRow, 'dsh-skillpie-card-title') && findAll(titleRow, (n) => hasClass(n, 'dsh-skillpie-card-end')).length === 1, '操作按钮在标题行右端')
assert.ok(metaRow?.type?.name === 'MetaRow' && hasClass(descRow, 'dsh-skillpie-desc'), '作者/下载/赞紧随标题行其下,再往下是简介')
const meta = (card) => findAll(card, (n) => hasClass(n, 'dsh-skillpie-meta-row'))[0]
const statText = (card) => textOf(findAll(card, (n) => hasClass(n, 'dsh-skillpie-stats'))[0])
assert.ok(statText(grill).includes('v7') && statText(grill).includes('↓ 1.2k') && statText(grill).includes('★ 5'), '版本 · ↓下载数 · ★点赞数,紧凑写法')
assert.ok(!textOf(grill).includes('次下载'), '不再写「N 次下载」')
assert.equal(findAll(findAll(grill, (n) => hasClass(n, 'dsh-skillpie-stats'))[0], (n) => hasClass(n, 'dsh-skillpie-meta-sep')).length, 2, '三项之间用 · 分隔')
assert.ok(textOf(meta(grill)).includes('林春成') && !textOf(meta(grill)).includes('作者'), '作者只显示名字,不带「作者」二字')
assert.equal(findAll(grill, (n) => hasClass(n, 'dsh-skillpie-avatar-fallback')).length, 1, '没有头像地址时用首字圆点')
assert.equal(findAll(grill, (n) => hasClass(n, 'dsh-skillpie-tag') && textOf(n) === '通用技能').length, 1, '分类以标签显示')
assert.equal(findAll(grill, (n) => hasClass(n, 'dsh-skillpie-invoke')).length, 0, '卡片不再显示 /xxx 调用名标签')
assert.ok(!textOf(grill).includes('/grill'), '卡片文本里没有调用指令')
assert.ok(!/共 [\d,]+ 个技能|已显示/.test(textOf(tree)), '不再显示「共 X 个技能」一行')
// 「最近收录」:无条件浏览时出现,一栏独立取 sort=latest
const rail = () => findAll(tree, (n) => hasClass(n, 'dsh-skillpie-rail'))[0]
const railCards = () => (rail() ? findAll(rail(), (n) => hasClass(n, 'dsh-skillpie-rail-card')) : [])
const latestCalls = () => callsOf('list').filter((call) => call.sort === 'latest')
assert.ok(rail() && textOf(findAll(tree, (n) => hasClass(n, 'dsh-skillpie-rail-head'))[0]).includes('最近收录'), '默认浏览时出现「最近收录」栏')
assert.equal(findAll(rail(), (n) => hasClass(n, 'dsh-skillpie-invoke')).length, 0, '小卡片不放调用指令')
assert.ok(!textOf(railCards()[0]).includes('/cloud-diary'), '小卡片文本里没有 /xxx 调用指令')
assert.equal(railCards().length, 3, '最近收录一屏三张')
{
  const [railTitle, railMeta, railDesc] = railCards()[0].props.children
  assert.ok(hasClass(railTitle, 'dsh-skillpie-card-title') && findAll(railTitle, (n) => hasClass(n, 'dsh-skillpie-card-end')).length === 1, '小卡片:操作按钮在标题行右端')
  assert.ok(railMeta?.type?.name === 'MetaRow' && hasClass(railDesc, 'dsh-skillpie-desc'), '小卡片:作者/下载/赞紧随标题行其下')
  assert.ok(!textOf(railCards()[1]).includes('免费'), '小卡片也不标「免费」')
  // 小卡不换行:标题行只有名字;价格只在解锁按钮里(不单独标价),精选标签不再显示;三张卡等高、底部不留白
  for (const card of railCards()) {
    const lead = findAll(card, (n) => hasClass(n, 'dsh-skillpie-card-lead'))[0]
    const kids = Array.isArray(lead.props.children) ? lead.props.children : [lead.props.children]
    assert.equal(kids.length, 1, '小卡标题行只有名字')
    assert.equal(card.props.children[1].props.category, false, '小卡小字行不带分类标签')
    const skill = LATEST.find((item) => item.normalizedName === card.props['data-skill-name'])
    assert.equal(card.props.children[1].props.tags, undefined, '小卡小字行不带标签(精选、价格都不显示;价格在解锁按钮里)')
    assert.ok(!textOf(card).includes('精选'), '小卡不显示精选标签')
    const price = `${skill.price}积分`
    assert.ok(buttonNamed(card, '安装') !== undefined || buttonNamed(card, `${price}`) !== undefined, '小卡按钮带价格或安装')
  }
}
assert.equal(latestCalls().length, 1)
assert.equal(latestCalls()[0].limit, 15, '多取几张(15):剔掉已安装的之后还铺得满 3 屏')
assert.deepEqual(latestCalls()[0].exclude, [], '最近收录请求带上要剔掉的已安装名(此时一个都没装)')
assert.equal(latestCalls()[0].cursor, undefined)
assert.equal(cards(tree).length, 3, '最近收录栏的卡片不混进主列表')
assert.equal(findAll(railCards()[0], (n) => n.type === 'img').length, 1, '绝对地址的头像显示成图片')
assert.equal(findAll(railCards()[1], (n) => hasClass(n, 'dsh-skillpie-avatar-fallback')).length, 1, '宿主没补全的相对地址按没有头像处理(补全由宿主侧负责)')
assert.ok(buttonNamed(railCards()[0], '99积分') && buttonNamed(railCards()[1], '安装'), '最近收录栏的卡片可直接安装')
assert.ok(statText(railCards()[0]).includes('↓ 4.2M') && statText(railCards()[0]).includes('★ 0') && !statText(railCards()[0]).includes('v'), '百万级写成 4.2M;没有赞显示 ★ 0;站点没给版本号就不显示')
assert.ok(statText(railCards()[1]).includes('v12') && statText(railCards()[1]).includes('↓ 8.1k') && statText(railCards()[1]).includes('★ 3'), '数字型版本号也显示成 vN')
// 自动翻页:每 5 秒翻一屏、末屏绕回第一屏;悬停/聚焦时暂停;手动按钮到头就停
assert.equal(latestCalls()[0].limit, 15, '「最近收录」多取几张(15):剔掉已安装的之后还铺得满 3 屏(9),展示时只留 9')
const railEl = rail()
assert.ok(railEl.props.ref && typeof railEl.props.onMouseEnter === 'function', '滚动条挂了 ref 与悬停暂停')
const scrolls = []
const fakeRail = {
  scrollLeft: 0, scrollWidth: 2664, clientWidth: 912,
  scrollTo: (options) => { scrolls.push(options.left); fakeRail.scrollLeft = options.left },
  querySelectorAll: (selector) => (selector === '[data-skill-name],[data-plugin-id]' ? Array.from({ length: 9 }, () => ({ getBoundingClientRect: () => ({ width: 296 }) })) : []),
}
railEl.props.ref.current = fakeRail
assert.ok([...intervals.values()].some((timer) => timer.ms === 5000), '挂了 5 秒的自动翻页定时器')
tickIntervals()
assert.deepEqual(scrolls, [888], '第 1 屏 → 第 2 屏(3 张 × 296)')
tickIntervals()
assert.deepEqual(scrolls, [888, 1752], '第 2 屏 → 末屏(贴到末尾)')
tickIntervals()
assert.deepEqual(scrolls, [888, 1752, 0], '末屏绕回第一屏')
railEl.props.onMouseEnter()
tickIntervals()
assert.equal(scrolls.length, 3, '鼠标悬停时不翻页')
railEl.props.onMouseLeave()
railEl.props.onFocus()
tickIntervals()
assert.equal(scrolls.length, 3, '键盘聚焦在里面时不翻页')
railEl.props.onBlur()
tickIntervals()
assert.equal(scrolls.length, 4, '移开后恢复翻页')
fakeRail.scrollLeft = 0
scrolls.length = 0
buttonTitled(tree, '向左翻').props.onClick()
assert.equal(scrolls.length, 0, '已在第一屏,「向左翻」不再滚')
buttonTitled(tree, '向右翻').props.onClick()
assert.deepEqual(scrolls, [888], '「向右翻」翻到第 2 屏')
fakeRail.querySelectorAll = () => Array.from({ length: 3 }, () => ({ getBoundingClientRect: () => ({ width: 296 }) }))
tickIntervals()
assert.equal(scrolls.length, 1, '只有一屏时不自动翻页')
railEl.props.ref.current = null
const diagram = cards(tree).find((card) => card.props['data-skill-name'] === 'diagram')
assert.ok(textOf(diagram).includes('299积分') && !findAll(diagram, (n) => n.key === 'paid').length, '价格按积分显示(只在解锁按钮里,卡片不再单独标价)')
assert.ok(buttonNamed(diagram, '299积分'), '未登录时付费技能也显示「N积分」(点了先走配对登录)')
assert.ok(buttonNamed(tree, '登录 SkillPie'), '未登录显示登录按钮')
assert.ok(buttonNamed(tree, '已安装'), '已安装入口')
assert.ok(hasClass(buttonNamed(tree, '已安装'), 'dsh-skillpie-button') && hasClass(buttonNamed(tree, '已安装'), 'dsh-skillpie-button-sm'), '技能库已安装按钮与插件库同款按钮样式')
assert.equal(strips(tree).length, 0, '没有进行中的流程时不出条幅')

// 筛选:免费 → list 带 filter=free;排序/分类变化同样触发重取
buttonNamed(tree, '免费').props.onClick()
tree = await frame(Component)
assert.equal(callsOf('list').at(-1).filter, 'free', '点「免费」按付费筛选重取')
// 滚到底自动取下一页(不再有「加载更多」按钮):哨兵进入视口 → list 带 cursor;加载中连着触发只取一次;取完显示「没有更多了」
assert.ok(!buttonNamed(tree, '加载更多'), '不再有「加载更多」按钮')
assert.equal(io.observers.length, 1, '列表末尾挂了哨兵观察器')
assert.equal(io.observers[0].options.rootMargin, '240px 0px', '提前 240px 就开始取')
{
  const before = callsOf('list').length
  io.fire(true)
  io.fire(true)
  tree = await frame(Component)
  assert.equal(callsOf('list').length, before + 1, '哨兵进入视口取下一页;加载中连着触发不重复取')
  assert.equal(callsOf('list').at(-1).cursor, 'cursor-2')
  assert.equal(callsOf('list').at(-1).filter, 'free', '翻页带着当前筛选')
  assert.equal(cards(tree).length, 1, '下一页里的重复技能不重复追加')
  assert.ok(textOf(tree).includes('没有更多了'), '取完显示「没有更多了」')
  assert.equal(io.observers.length, 0, '没有下一页后撤掉观察器')
}
// 离开视口的回调不取
{
  sandbox.IntersectionObserver = undefined // 老内核没有 IntersectionObserver:退回「加载更多」按钮
  buttonTitled(tree, dictionaries.zh.refresh).props.onClick()
  tree = await frame(Component)
  const more = buttonNamed(tree, '加载更多')
  assert.ok(more, '没有 IntersectionObserver 时保留「加载更多」按钮')
  assert.equal(io.observers.length, 0)
  const before = callsOf('list').length
  more.props.onClick()
  tree = await frame(Component)
  assert.equal(callsOf('list').length, before + 1, '按钮点击取下一页')
  assert.equal(callsOf('list').at(-1).cursor, 'cursor-2')
  sandbox.IntersectionObserver = FakeIntersectionObserver
  buttonTitled(tree, dictionaries.zh.refresh).props.onClick()
  tree = await frame(Component)
  assert.ok(!buttonNamed(tree, '加载更多') && io.observers.length === 1, '恢复后继续走自动翻页')
  io.fire(false)
  tree = await frame(Component)
  assert.equal(cards(tree).length, 1, '哨兵还在视口外时不取')
}
const sortSelect = findAll(tree, (n) => n.type === 'select' && n.props['aria-label'] === '排序')[0]
const sortBox = findAll(tree, (n) => hasClass(n, 'dsh-skillpie-selectbox'))[0]
assert.ok(sortBox && hasClass(sortBox.props.children[1], 'dsh-skillpie-select-chevron'), '排序下拉:容器里带自绘下拉箭头(常态无边框、箭头留边由样式表负责)')
sortSelect.props.onChange({ target: { value: 'downloads' } })
tree = await frame(Component)
assert.equal(callsOf('list').at(-1).sort, 'downloads')
assert.equal(rail(), undefined, '改了排序/价格筛选就不再是无条件浏览,最近收录栏收起')
// 搜索同样收起(防抖 300ms 后才发请求);清空搜索后重新出现
const searchInput = () => findAll(tree, (n) => n.type === 'input' && n.props.type === 'search')[0]
searchInput().props.onChange({ target: { value: 'diagram' } })
tree = await frame(Component)
await new Promise((resolve) => setTimeout(resolve, 450))
tree = await frame(Component)
assert.equal(callsOf('list').at(-1).query, 'diagram')
assert.equal(rail(), undefined, '有搜索词时最近收录栏收起')
searchInput().props.onChange({ target: { value: '' } })
buttonNamed(tree, '全部').props.onClick()
sortSelect.props.onChange({ target: { value: 'comprehensive' } })
tree = await frame(Component)
await new Promise((resolve) => setTimeout(resolve, 450))
tree = await frame(Component)
const listCallsExceptLatest = () => callsOf('list').filter((call) => call.sort !== 'latest')
assert.equal(listCallsExceptLatest().at(-1).filter, undefined)
assert.equal(listCallsExceptLatest().at(-1).sort, 'comprehensive')
assert.ok(rail(), '搜索、价格、排序都回到默认,最近收录栏重新出现')
// 分类平铺在工具条下一行(不再是下拉):点分类胶囊即按分类重取
assert.equal(findAll(tree, (n) => n.type === 'select' && n.props['aria-label'] === '分类').length, 0, '分类不再是下拉框')
const categoryGroup = findAll(tree, (n) => hasClass(n, 'dsh-skillpie-categories'))[0]
assert.deepEqual(buttons(categoryGroup).map(textOf), ['全部(1.2k)', '通用技能(1.2k)', '办公效率'], '分类胶囊平铺:全部 + 各分类;带站点计数(全部 = 各分类之和),没计数只显示名字')
// 「全部」固定在滚动区外,其余分类在横向滚动条里(宽度不够时滑动,不换行)
{
  const kids = Array.isArray(categoryGroup.props.children) ? categoryGroup.props.children : [categoryGroup.props.children]
  assert.ok(hasClass(buttonNamed(categoryGroup, '全部(1.2k)'), 'dsh-skillpie-chip-all'), '「全部」是滚动区外的固定胶囊')
  const scroll = findAll(categoryGroup, (n) => hasClass(n, 'dsh-skillpie-category-scroll'))[0]
  assert.deepEqual(buttons(scroll).map(textOf), ['通用技能(1.2k)', '办公效率'], '其余分类都在横向滚动条里')
}
assert.equal(buttonNamed(categoryGroup, '全部(1.2k)').props['aria-pressed'], 'true', '默认选中「全部」')
const categoryKids = Array.isArray(categoryGroup.props.children) ? categoryGroup.props.children : [categoryGroup.props.children]
assert.ok(hasClass(categoryKids.at(-1), 'dsh-skillpie-categories-end') && findAll(categoryKids.at(-1), (n) => n.type === 'select' && n.props['aria-label'] === '排序').length === 1, '排序入口在分类行最右侧')
assert.equal(findAll(findAll(tree, (n) => hasClass(n, 'dsh-skillpie-toolbar'))[0], (n) => hasClass(n, 'dsh-skillpie-selectbox')).length, 0, '工具条里不再放排序下拉')
buttonNamed(categoryGroup, '通用技能(1.2k)').props.onClick()
tree = await frame(Component)
assert.equal(callsOf('list').at(-1).categoryId, 'common')
assert.equal(buttonNamed(tree, '通用技能(1.2k)').props['aria-pressed'], 'true', '选中的分类胶囊进入选中态')
assert.equal(buttonNamed(tree, '全部(1.2k)').props['aria-pressed'], 'false')
assert.equal(rail(), undefined, '选了分类就不再是无条件浏览,最近收录栏收起')
buttonNamed(tree, '全部(1.2k)').props.onClick()
tree = await frame(Component)
assert.equal(callsOf('list').at(-1).categoryId, undefined, '点回「全部」清掉分类')
tree = await frame(Component)
assert.ok(rail(), '回到「全部」最近收录栏重新出现')

/* ── 3. 免费技能直接安装 ─────────────────────────────────────────────── */
const listCallsBeforeInstall = callsOf('list').filter((call) => call.sort !== 'latest').length
buttonNamed(cards(tree).find((card) => card.props['data-skill-name'] === 'grill'), '安装').props.onClick()
tree = await frame(Component)
const grillInstall = callsOf('install').at(-1)
assert.equal(grillInstall.name, 'grill')
assert.equal(grillInstall.update, false)
assert.ok(stripText(tree).includes('已安装「Grill」到 /Users/me/.agents/skills/grill'), '成功提示带安装路径')
assert.ok(!cards(tree).some((card) => card.props['data-skill-name'] === 'grill'), '装好的技能立刻从列表消失(已安装的不再显示)')
assert.equal(callsOf('list').filter((call) => call.sort !== 'latest').length, listCallsBeforeInstall, '卡片靠渲染层过滤消失,列表不用整表重取')
{
  const OverlayHostForStar = registered.find((row) => row.id === 'dsh-skillpie-overlay').Component
  const firstOverlay = await frame(OverlayHostForStar)
  assert.equal(findAll(firstOverlay, (n) => hasClass(n, 'dsh-skillpie-star-dialog')).length, 0, '安装第一个技能不自动弹 Star 引导')
}

/* ── 4. 付费技能:未登录 → 配对登录 → 登录后先试装 → 弹解锁确认 → 确认 → 扣积分并安装 ────── */
scenario.membership = { level: 'NONE', active: false, maxPrice: null, downloadQuota: 5, downloadUsedToday: 0, tiers: [
  { tier: 'GOLD', label: '黄金会员', price: 49, maxPrice: 100 },
  { tier: 'PLATINUM', label: '白金会员', price: 99, maxPrice: 300 },
  { tier: 'DIAMOND', label: '钻石会员', price: 199, maxPrice: null },
] }
const diagramCard = () => cards(tree).find((card) => card.props['data-skill-name'] === 'diagram')
let callsBefore = calls.length
buttonNamed(diagramCard(), '299积分').props.onClick()
tree = await frame(Component)
assert.deepEqual(calls.slice(callsBefore).map((call) => call.action), ['install', 'pair-start'], '未解锁 → 先试装,没登录再发起配对登录')
assert.ok(stripText(tree).includes('请先在浏览器里完成登录') && stripText(tree).includes('Diagram'), '条幅说明登录后接着弹解锁确认')
assert.ok(links(tree).some((a) => a.props.href === 'https://skillpie.cn/login?login_code=c1'), '登录链接兜底')
const pairFlow = JSON.parse(storage.get('dsh-skillpie.flow'))
assert.equal(pairFlow.type, 'pair', '进行中的流程记入 sessionStorage')
assert.equal(pairFlow.next.type, 'unlock', '登录后要续接的是解锁')
assert.deepEqual([pairFlow.next.id, pairFlow.next.name, pairFlow.next.title], ['2', 'diagram', 'Diagram'], '续接信息带上技能 id/名称')

await new Promise((resolve) => setTimeout(resolve, 700))
tree = await frame(Component)
assert.ok(callsOf('pair-poll').length >= 1, '定时器发起首次 pair-poll')
const pollsAfterFirstTick = callsOf('pair-poll').length
await fireFocus()
assert.ok(callsOf('pair-poll').length > pollsAfterFirstTick, '窗口 focus 立即再轮询一次')
scenario.pollStatus = 'authorized'
scenario.user = { id: 'u1', username: 'jensen', displayName: 'Jensen', skillPoints: 500 }
const installsBefore = callsOf('install').length
const externalsBefore = callsOf('open-external').length
await fireFocus()
tree = await frame(Component)
assert.ok(callsOf('install').length > installsBefore, '登录后先试装一次(会员覆盖的直接装上)')
assert.equal(callsOf('open-external').length, externalsBefore, '全程不跳官网')
let dialog = dialogs(tree)[0]
assert.ok(dialog, '未购买 → 弹出解锁确认')
const dialogText = textOf(dialog)
for (const expected of ['解锁技能', 'Diagram', '299', '当前余额', '500', '购后余额', '201', '白金会员可免费下载此技能']) {
  assert.ok(dialogText.includes(expected), `解锁弹窗应包含「${expected}」,实际:${dialogText}`)
}
assert.ok(buttonNamed(dialog, '开通白金会员 ¥99/年免费下载') && buttonNamed(dialog, '仍用 299 积分解锁'), '会员优先主动作 + 仍用积分解锁次动作')
assert.ok(!buttonNamed(dialog, '去充值'), '余额够时不出现「去充值」')
assert.equal(storage.has('dsh-skillpie.flow'), false, '登录流程结束清掉记录')
assert.ok(buttonNamed(tree, 'Jensen') && !buttonNamed(tree, '退出登录'), '登录成功:昵称出现,下拉收起')

buttonNamed(dialog, '仍用 299 积分解锁').props.onClick()
tree = await frame(Component)
const purchase = callsOf('purchase').at(-1)
assert.deepEqual([purchase.id, purchase.name], ['2', 'diagram'], '确认 → 宿主 purchase(带技能 id)')
assert.equal(dialogs(tree).length, 0, '成功后关掉弹窗')
assert.ok(stripText(tree).includes('已解锁并安装「Diagram」到 /Users/me/.agents/skills/diagram'), '提示已解锁并安装')
assert.ok(!diagramCard(), '解锁并安装后卡片从列表消失(已安装的不再显示;购买记录在账户里)')
assert.deepEqual(scenario.installed, ['grill', 'diagram'])
assert.ok(buttonNamed(tree, '201'), '账户区的积分余额刷新为购后的 201')
{
  const OverlayHostForStar = registered.find((row) => row.id === 'dsh-skillpie-overlay').Component
  let secondOverlay = await frame(OverlayHostForStar)
  assert.equal(findAll(secondOverlay, (n) => hasClass(n, 'dsh-skillpie-star-dialog')).length, 0, '安装第二个技能后先不立刻弹 Star 引导')
  await new Promise((resolve) => setTimeout(resolve, 2100))
  secondOverlay = await frame(OverlayHostForStar)
  const starDialog = findAll(secondOverlay, (n) => hasClass(n, 'dsh-skillpie-star-dialog'))[0]
  assert.ok(starDialog, '安装第二个技能 2 秒后自动弹 Star 引导')
  assert.ok(textOf(starDialog).includes('给技能派点个 Star'), '自动弹出的引导标题')
  findAll(starDialog, (n) => hasClass(n, 'dsh-skillpie-star-close'))[0].props.onClick()
  secondOverlay = await frame(OverlayHostForStar)
  assert.equal(findAll(secondOverlay, (n) => hasClass(n, 'dsh-skillpie-star-dialog')).length, 0, '关闭自动弹出的 Star 引导')
}


/* ── 5. 积分不足:禁用确认、引导充值 / 开通会员;取消不扣;站点扣款时才发现余额不够 ────── */
scenario.purchased = false
scenario.user = { ...scenario.user, skillPoints: 100 }
unmount() // 重新挂载才会重取账户(余额)
tree = await frame(Component)
const dbmateCard = () => cards(tree).find((card) => card.props['data-skill-name'] === 'dbmate')
buttonNamed(dbmateCard(), '199积分').props.onClick()
tree = await frame(Component)
dialog = dialogs(tree)[0]
assert.ok(dialog, '已登录买付费 → 直接弹解锁确认')
assert.ok(textOf(dialog).includes('积分不足,还差 99 积分'), '本地余额不够:算出差额')
assert.equal(buttonNamed(dialog, '确认解锁'), undefined, '会员优先时不再显示旧「确认解锁」按钮')
assert.ok(buttonNamed(dialog, '去充值'), '引导去充值')
assert.ok(textOf(dialog).includes('白金会员可免费下载此技能') && buttonNamed(dialog, '开通白金会员 ¥99/年免费下载') && !buttonNamed(dialog, '仍用 199 积分解锁'), '会员引导条(199 分 → 白金)且积分不足时不给积分解锁')
// 取消:不扣积分,卡片回到待解锁
buttonNamed(dialog, '取消').props.onClick()
tree = await frame(Component)
assert.equal(dialogs(tree).length, 0)
assert.equal(callsOf('purchase').length, 1, '取消不发起 purchase')
assert.ok(buttonNamed(dbmateCard(), '199积分'), '卡片仍是「199积分」')
// 去充值 / 去开通:关掉解锁弹窗,打开对应的付款弹窗
const closePay = () => buttons(dialogs(tree)[0]).find((n) => n.props['aria-label'] === '关闭').props.onClick()
buttonNamed(dbmateCard(), '199积分').props.onClick(); tree = await frame(Component)
buttonNamed(dialogs(tree)[0], '去充值').props.onClick(); tree = await frame(Component)
assert.equal(dialogs(tree).length, 1)
assert.ok(textOf(dialogs(tree)[0]).includes('积分充值'), '「去充值」打开充值弹窗')
closePay(); tree = await frame(Component)
assert.equal(dialogs(tree).length, 0)
buttonNamed(dbmateCard(), '199积分').props.onClick(); tree = await frame(Component)
buttonNamed(dialogs(tree)[0], '开通白金会员 ¥99/年免费下载').props.onClick(); tree = await frame(Component)
const memberDialog = dialogs(tree)[0]
assert.ok(textOf(memberDialog).includes('高级会员') && textOf(memberDialog).includes('一次开通，全年无忧'), '「去开通」打开会员弹窗')
assert.equal(findAll(memberDialog, (n) => n.props?.['data-tier'] === 'PLATINUM')[0]?.props['aria-checked'], 'true', '预选能覆盖此技能的档位')
closePay(); tree = await frame(Component)
assert.equal(dialogs(tree).length, 0)
// 站点扣款时才发现余额不够(本地余额是旧的):按站点余额提示差额并重取账户
scenario.user = { ...scenario.user, skillPoints: 199 }
scenario.purchaseError = { code: 'INSUFFICIENT_BALANCE', error: '积分不足', balance: 120 }
unmount()
tree = await frame(Component)
const meBefore = callsOf('me').length
buttonNamed(dbmateCard(), '199积分').props.onClick(); tree = await frame(Component)
dialog = dialogs(tree)[0]
assert.equal(buttonNamed(dialog, '仍用 199 积分解锁').props.disabled, false, '按本地余额可以确认')
buttonNamed(dialog, '仍用 199 积分解锁').props.onClick(); tree = await frame(Component)
assert.ok(callsOf('me').length > meBefore, '积分不足 → 重取账户')
assert.equal(dialogs(tree).length, 1, '弹窗留着')
assert.ok(textOf(dialogs(tree)[0]).includes('积分不足,还差 79 积分'), '按站点余额(120)算差额')
scenario.purchaseError = null
// 余额不足态只能充值/开会员:取消后充值到账再重开弹窗用积分解锁
buttonNamed(dialogs(tree)[0], '取消').props.onClick(); tree = await frame(Component)
scenario.user = { ...scenario.user, skillPoints: 199 }
unmount()
tree = await frame(Component)
buttonNamed(dbmateCard(), '199积分').props.onClick(); tree = await frame(Component)
buttonNamed(dialogs(tree)[0], '仍用 199 积分解锁').props.onClick(); tree = await frame(Component)
assert.ok(stripText(tree).includes('已解锁并安装「Dbmate」'), '余额够了解锁成功')
assert.deepEqual(scenario.installed, ['grill', 'diagram', 'dbmate'])
// 已安装视图里的「更新」拿不到 id:被拒后补查详情,再按真实价格弹解锁确认(购后余额 0 → 不够)
scenario.purchased = false
buttonNamed(tree, '已安装').props.onClick()
tree = await frame(Component)
callsBefore = calls.length
buttonNamed(cards(tree).find((card) => card.props['data-skill-name'] === 'dbmate'), '更新').props.onClick(); tree = await frame(Component)
assert.ok(calls.slice(callsBefore).some((call) => call.action === 'detail'), '已安装的「更新」被拒 → 先补查详情')
dialog = dialogs(tree)[0]
assert.ok(dialog && textOf(dialog).includes('Dbmate') && textOf(dialog).includes('199'), '补到价格后弹解锁确认')
assert.ok(textOf(dialog).includes('积分不足,还差 199 积分'), '补查后按真实价格算差额')
buttonNamed(dialog, '取消').props.onClick(); tree = await frame(Component)
assert.equal(dialogs(tree).length, 0)
scenario.purchased = false // 后面的详情场景要「未购买」
buttonNamed(tree, '返回技能派').props.onClick(); tree = await frame(Component)

tree = await frame(Component) // 回到列表会带着已安装名重取一次,等它落地
// 已安装的技能不在市场列表里(更新入口在「已安装」视图)
assert.ok(!cards(tree).some((card) => card.props['data-skill-name'] === 'diagram'), '已安装的技能不在市场列表里')
assert.ok(stateText(tree).includes('没有匹配的技能') && stateText(tree).includes('已安装的技能不再显示,可以在「已安装」里查看'), '能装的都装了:空列表说明已安装的不再显示')
// 宿主侧目录变了(比如官网/CLI 装过):进「已安装」会重取
scenario.installed = ['grill']
buttonNamed(tree, '已安装').props.onClick()
tree = await frame(Component)
assert.ok(textOf(tree).includes('Grill') && !textOf(tree).includes('Diagram'), '已安装视图反映最新目录')
buttonNamed(tree, '返回技能派').props.onClick()
tree = await frame(Component)
assert.equal(cards(tree).length, 2, '已安装的 Grill 不在市场列表里,只剩没安装的')
/* ── 6. 配对过期 / 打不开浏览器 / 退出登录 ────────────────────────────── */
assert.ok(!buttonNamed(tree, '退出登录'), '菜单没点开时看不到「退出登录」')
buttonNamed(tree, 'Jensen').props.onClick() // 头像/昵称触发器
tree = await frame(Component)
assert.equal(buttonNamed(tree, 'Jensen').props['aria-expanded'], true, '触发器标记为已展开')
for (const listener of [...docListeners.pointerdown]) listener({ target: {} }) // 点菜单外面
tree = await frame(Component)
assert.ok(!buttonNamed(tree, '退出登录') && buttonNamed(tree, 'Jensen').props['aria-expanded'] === false, '点外面收起菜单')
buttonNamed(tree, 'Jensen').props.onClick()
tree = await frame(Component)
const logoutItem = buttonNamed(tree, '退出登录')
assert.equal(logoutItem?.props.role, 'menuitem', '账户菜单里有「退出登录」')
assert.equal(docListeners.keydown.size, 1, '菜单打开期间监听 Esc')
logoutItem.props.onClick()
tree = await frame(Component)
assert.equal(docListeners.keydown.size, 0, '菜单收起后撤掉监听')
assert.ok(callsOf('logout').length >= 1 && buttonNamed(tree, '登录 SkillPie'), '退出后回到未登录')
scenario.pairOpened = false
scenario.pollStatus = 'expired'
buttonNamed(tree, '登录 SkillPie').props.onClick()
tree = await frame(Component)
assert.ok(links(tree).some((a) => a.props.className.includes('dsh-skillpie-link-strong')), '浏览器没自动打开时登录链接加粗兜底')
await fireFocus()
tree = await frame(Component)
assert.ok(stripText(tree).includes('登录等待超时'), 'poll 回 expired → 条幅提示超时')
assert.equal(storage.has('dsh-skillpie.flow'), false)
assert.ok(buttonNamed(tree, '重新登录'), '可重新发起')
buttonTitled(tree, dictionaries.zh.dismiss).props.onClick() // 流程条幅右侧的 ×(排在提示条幅前面)
tree = await frame(Component)
assert.ok(!stripText(tree).includes('登录等待超时'), '超时条幅已关闭')
assert.ok(stripText(tree).includes('已退出登录'), '剩下的是「已退出登录」提示')
for (const strip of strips(tree)) buttons(strip).filter((b) => b.props.title === dictionaries.zh.dismiss).forEach((b) => b.props.onClick())
tree = await frame(Component)
assert.equal(strips(tree).length, 0, '提示也能逐条关掉')

/* ── 7. 详情 / SKILL.md / 已安装视图 ─────────────────────────────────── */
scenario.pairOpened = true
buttonTitled(cards(tree).find((card) => card.props['data-skill-name'] === 'diagram'), SKILLS[1].description).props.onClick()
tree = await frame(Component)
assert.equal(callsOf('detail').at(-1).name, 'diagram')
assert.ok(textOf(tree).includes('一句话生成架构图'), '详情显示介绍')
assert.ok(textOf(tree).includes('付费技能,购买后可查看完整 SKILL.md'), '付费未解锁不给全文')
// 未登录时付费技能同样显示「N积分」(点了会先走配对登录,再弹解锁确认)
assert.ok(buttonNamed(tree, '299积分') && buttonNamed(tree, '在官网打开'), '详情页有「N积分」与官网入口')
assert.ok(dialogs(tree).some((node) => textOf(node).includes(dictionaries.zh.openSite)), '技能详情以弹窗打开')
buttonTitled(dialogs(tree)[0], dictionaries.zh.dismiss).props.onClick()
tree = await frame(Component)
scenario.user = { id: 'u1', username: 'jensen', displayName: 'Jensen', skillPoints: 8489 }
buttonTitled(tree, dictionaries.zh.refresh).props.onClick() // 刷新会连同 me 一起重取
tree = await frame(Component)
assert.ok(buttonNamed(tree, 'Jensen'), '刷新会重取 me')
buttonTitled(cards(tree).find((card) => card.props['data-skill-name'] === 'diagram'), SKILLS[1].description).props.onClick()
tree = await frame(Component)
assert.ok(buttonNamed(tree, '299积分'), '登录后付费未购买仍是「N积分」')
buttonTitled(dialogs(tree)[0], dictionaries.zh.dismiss).props.onClick()
tree = await frame(Component)
assert.equal(cards(tree).length, 2, '回到列表:已安装的(Grill)不显示')
buttonNamed(tree, '已安装').props.onClick()
tree = await frame(Component)
assert.equal(callsOf('installed').length >= 1, true)
assert.ok(textOf(tree).includes('已安装') && textOf(tree).includes('Grill'), '已安装列表')
assert.equal(buttonNamed(tree, '查看 SKILL.md'), undefined, '不再有单独的「查看 SKILL.md」按钮')
assert.ok(buttonNamed(tree, '卸载') && buttonNamed(tree, '更新'), '已安装行带「卸载」和「更新」')
assert.equal(textOf(findAll(cards(tree)[0], (n) => hasClass(n, 'dsh-skillpie-invoke'))[0]), '/grill', '已安装行也带调用标签')
buttonNamed(cards(tree)[0], 'Grill').props.onClick()
tree = await frame(Component)
assert.equal(callsOf('skill-file').at(-1).name, 'grill')
assert.ok(findAll(tree, (n) => hasClass(n, 'dsh-skillpie-markdown')).length >= 1, 'SKILL.md 以 Markdown 渲染')
assert.ok(!textOf(tree).includes('# grill') && textOf(tree).includes('grill'), '显示渲染后的 SKILL.md 标题与正文')
assert.ok(textOf(tree).includes('/grill'), '文件视图里也带调用标签')
buttonTitled(dialogs(tree)[0], dictionaries.zh.dismiss).props.onClick()
tree = await frame(Component)
// 卸载要点两下:第一下只变文案,不真删
buttonNamed(tree, '卸载').props.onClick()
tree = await frame(Component)
assert.ok(buttonNamed(tree, '确认卸载') && !buttonNamed(tree, '卸载'), '第一下变成「确认卸载」')
assert.equal(callsOf('uninstall').length, 0, '第一下不发请求')
buttonNamed(tree, '确认卸载').props.onClick()
await settle()
tree = await frame(Component)
tree = await frame(Component)
assert.equal(callsOf('uninstall').at(-1).name, 'grill')
assert.ok(!cards(tree).some((card) => card.props['data-skill-name'] === 'grill') && textOf(tree).includes('已卸载 Grill'), '卸载后行消失并提示')
assert.ok(!textOf(tree).includes('共 0 个技能'), '空列表不显示「共 0 个技能」')
assert.equal(scenario.installed.includes('grill'), false)
buttonNamed(tree, '返回技能派').props.onClick()
tree = await frame(Component)
assert.equal(cards(tree).length, 3)

/* ── 8. 列表网络失败 → 错误态 + 重试 ─────────────────────────────────── */
scenario.listError = true
buttonTitled(tree, '刷新').props.onClick()
tree = await frame(Component)
assert.ok(textOf(tree).includes('连不上 skillpie.cn') && buttonNamed(tree, '重试'), '错误态可重试')
scenario.listError = false
buttonNamed(tree, '重试').props.onClick()
tree = await frame(Component)
assert.equal(cards(tree).length, 3)
/* ── 9. 发布技能弹窗 ─────────────────────────────────────────────────── */
scenario.installed = ['grill', 'dbmate', 'pua']
buttonTitled(tree, '刷新').props.onClick()
tree = await frame(Component)
assert.ok(buttonNamed(tree, '发布技能'), '工具条有「发布技能」')
buttonNamed(tree, '发布技能').props.onClick()
// 不等异步落地就连渲两帧:此时批量检查还没回来——不弹窗,「发布技能」按钮自己转圈
tree = render(React.createElement(Component)); flushEffects(); tree = render(React.createElement(Component))
const dialogOf = () => findAll(tree, (n) => n.props?.role === 'dialog')[0]
const publishButton = () => buttons(tree).find((n) => hasClass(n, 'dsh-skillpie-button-primary') && ['发布技能', '正在检查本地技能…'].includes(textOf(n)))
assert.equal(dialogOf(), undefined, '检查完成前不弹窗')
assert.ok(publishButton() && textOf(publishButton()) === '正在检查本地技能…' && publishButton().props.disabled === true && publishButton().props['aria-busy'] === 'true', '检查期间按钮显示「正在检查本地技能…」并禁用')
assert.equal(findAll(publishButton(), (n) => hasClass(n, 'dsh-skillpie-spinner')).length, 1, '按钮里有转圈')
tree = await frame(Component)
tree = await frame(Component)
const publishRows = () => { const dialog = dialogOf(); return dialog ? findAll(dialog, (n) => hasClass(n, 'dsh-skillpie-publish-row')) : [] }
assert.ok(hasClass(dialogOf(), 'dsh-skillpie-dialog') && textOf(dialogOf()).includes('发布技能') && !textOf(dialogOf()).includes('到技能派'), '检查完才弹窗,标题是「发布技能」')
assert.ok(!textOf(dialogOf()).includes('正在检查本地技能…'), '弹窗里不再有检查中的加载态')
assert.ok(publishButton() && textOf(publishButton()) === '发布技能' && publishButton().props.disabled === false && publishButton().props['aria-busy'] === 'false', '检查完按钮恢复')
assert.deepEqual(callsOf('publish-inspect-all').map((call) => call.names), [['grill', 'dbmate', 'pua']], '检查时一次批量检查整个本地库')
assert.equal(callsOf('publish-inspect').length, 0, '不再逐个请求')
assert.equal(publishRows().length, 2, '技能派上已存在的技能(grill)不列出来')
assert.ok(!publishRows().some((row) => textOf(row).includes('技能派已存在')), '列表里没有「技能派已存在」的行')
const brokenRow = publishRows().find((row) => textOf(row).includes('缺少 SKILL.md'))
assert.ok(brokenRow && brokenRow.props.disabled, '坏包的技能标出原因并禁用')
const readyRow = publishRows().find((row) => textOf(row).includes('可发布'))
assert.ok(readyRow && textOf(readyRow).includes('3 个文件'), '可发布的显示文件数')
assert.equal(readyRow.props.disabled, false)
readyRow.props.onClick()
tree = await frame(Component)
const formInput = () => findAll(dialogOf(), (n) => hasClass(n, 'dsh-skillpie-input'))[0]
const formTextareas = () => findAll(dialogOf(), (n) => hasClass(n, 'dsh-skillpie-textarea'))
assert.equal(formInput().props.value, 'DBMate', '名称从 frontmatter 预填')
assert.equal(formTextareas()[0].props.value, 'dbmate 管理 SQL 迁移', '简介预填')
assert.equal(formTextareas().length, 2, '简介 + 使用说明')
const categorySelect = findAll(dialogOf(), (n) => n.type === 'select')[0]
assert.equal(categorySelect.props.value, 'effeciency', '分类按 frontmatter 文本匹配')
assert.ok(textOf(dialogOf()).includes('技能标识 /dbmate') && textOf(dialogOf()).includes('任何人都能免费安装'), '提示标识与免费说明')
assert.ok(textOf(dialogOf()).includes('任何人都能免费安装') && !findAll(dialogOf(), (n) => n.type === 'input' && n.props.type === 'number').length, '默认免费:显示免费说明、没有价格输入框')
const pricingTabs = () => findAll(dialogOf(), (n) => hasClass(n, 'dsh-skillpie-segtab'))
assert.ok(!textOf(dialogOf()).includes('收费设置'), '定价不显示「收费设置」字段标签')
assert.deepEqual(pricingTabs().map((tab) => [textOf(tab), tab.props.role]), [['免费技能', 'tab'], ['付费技能', 'tab']], '定价是「免费技能 / 付费技能」分段标签')
assert.deepEqual(pricingTabs().map((tab) => tab.props['aria-selected']), ['true', 'false'], '「免费技能」默认选中')
pricingTabs()[1].props.onClick()
tree = await frame(Component)
assert.deepEqual(pricingTabs().map((tab) => tab.props['aria-selected']), ['false', 'true'], '切到「付费技能」')
assert.equal(findAll(dialogOf(), (n) => n.type === 'input' && n.props.type === 'number').length, 1, '切到付费出现价格输入框')
{
  const pricing = findAll(dialogOf(), (n) => hasClass(n, 'dsh-skillpie-pricing'))[0]
  const row = pricing.children.map((n) => hasClass(n, 'dsh-skillpie-segtabs') ? 'tabs' : hasClass(n, 'dsh-skillpie-pricebox') ? 'pricebox' : 'other')
  assert.deepEqual(row, ['tabs', 'pricebox'], '定价一行:左边分段标签,右边价格框')
  const box = pricing.children[1].children
  assert.deepEqual(box.map((n) => n.type === 'input' ? 'input' : hasClass(n, 'dsh-skillpie-price-unit') ? 'unit' : hasClass(n, 'dsh-skillpie-price-hint') ? 'hint' : 'other'), ['input', 'unit', 'hint'], '价格框、单位、提示并排')
}
assert.ok(textOf(dialogOf()).includes('1 元 = 10 积分,用户付费后可下载'), '付费说明')
assert.ok(!textOf(dialogOf()).includes('买家付款'), '付费说明已换新文案')
assert.equal(callsOf('publish').length, 0, '进表单不发发布请求')
// 名称清空 → 发布按钮禁用
formInput().props.onChange({ target: { value: '   ' } })
tree = await frame(Component)
assert.equal(buttonNamed(dialogOf(), '发布').props.disabled, true, '名称为空不能发布')
formInput().props.onChange({ target: { value: 'DBMate' } })
tree = await frame(Component)
buttonNamed(dialogOf(), '发布').props.onClick()
await settle()
tree = await frame(Component)
// 收费但价格空 / 非整数 → 报错且不发请求
const priceInput = () => findAll(dialogOf(), (n) => n.type === 'input' && n.props.type === 'number')[0]
priceInput().props.onChange({ target: { value: '' } })
tree = await frame(Component)
buttonNamed(dialogOf(), '发布').props.onClick()
await settle()
tree = await frame(Component)
assert.ok(textOf(dialogOf()).includes('1 ~ 9999 的整数积分') && callsOf('publish').length === 0, '收费价格为空被拦下')
priceInput().props.onChange({ target: { value: '12.5' } })
tree = await frame(Component)
buttonNamed(dialogOf(), '发布').props.onClick()
await settle()
tree = await frame(Component)
assert.equal(callsOf('publish').length, 0, '非整数价格被拦下')
priceInput().props.onChange({ target: { value: '299' } })
tree = await frame(Component)
assert.ok(textOf(dialogOf()).includes('299 积分'), '底部提示显示价格')
buttonNamed(dialogOf(), '发布').props.onClick()
await settle()
tree = await frame(Component)
tree = await frame(Component)
assert.equal(callsOf('publish').at(-1).isFree, false)
assert.equal(callsOf('publish').at(-1).price, 299)
assert.ok(textOf(dialogOf()).includes('「DBMate」已发布到技能派(v1)'), '完成页文案')
assert.ok(buttonNamed(dialogOf(), '关闭') && buttonNamed(dialogOf(), '查看'), '完成页有「关闭」「查看」')
buttonNamed(dialogOf(), '关闭').props.onClick()
tree = await frame(Component)
assert.equal(dialogOf(), undefined, '关闭弹窗')
remounted('PublishDialog')
// 账户菜单:「退出登录」上方是「进入官网」(系统浏览器打开官网)
buttonTitled(tree, 'Jensen').props.onClick()
tree = await frame(Component)
assert.deepEqual(buttons(findAll(tree, (n) => n.props?.role === 'menu')[0]).map((n) => textOf(n)), ['进入官网', '退出登录'])
const enterSite = buttonNamed(tree, '进入官网')
const openExternalBefore = callsOf('open-external').length
enterSite.props.onClick()
tree = await frame(Component)
assert.deepEqual(callsOf('open-external').slice(openExternalBefore), [{ action: 'open-external', kind: 'site' }], '「进入官网」让宿主用系统浏览器打开站点首页')
assert.equal(findAll(tree, (n) => n.props?.role === 'menu').length, 0, '点菜单项后收起')
for (const listener of [...docListeners.pointerdown]) listener({ target: {} }) // 点菜单外面(保险)
tree = await frame(Component)
// 账户区左边是「会员」「积分」两个入口:点开插件内的支付弹窗(微信支付,不跳官网)
{
  const wallet = findAll(tree, (n) => hasClass(n, 'dsh-skillpie-wallet'))[0]
  assert.ok(wallet, '有会员/积分入口')
  assert.equal(wallet.props['aria-label'], '会员与积分')
  assert.ok(buttons(wallet).length === 2, '两个入口')
  assert.deepEqual(buttons(wallet).map((n) => textOf(n)), ['会员', '8,489'], '会员 + 当前积分数')
  const titleOf = (n) => n.props.title
  assert.deepEqual(buttons(wallet).map(titleOf), ['高级会员', '积分充值'], '悬停提示照官网弹窗标题')
  const account = findAll(tree, (n) => hasClass(n, 'dsh-skillpie-account'))[0]
  assert.ok(hasClass(account.children[0], 'dsh-skillpie-star-btn'), 'GitHub Star 入口在签到按钮左边')
  assert.equal(textOf(account.children[0]), 'Star', 'Star 入口显示 Star 文案')
  assert.equal(account.children[0].props.title, '去 GitHub 点 Star', 'Star 入口悬停提示')
  assert.ok(hasClass(account.children[1], 'dsh-skillpie-signin-btn'), '签到按钮紧跟 Star 入口')
  assert.equal(account.children[2], wallet, '会员/积分入口紧跟签到按钮、在头像昵称之前')
  // 账户区在面板页头右端(AccountBar 包裹),不挤在工具条里
  const accountBar = findAll(tree, (n) => hasClass(n, 'dsh-skillpie-account-bar'))[0]
  assert.ok(accountBar, '有账户条容器')
  assert.ok(findAll(accountBar, (n) => n === account).length === 1, '账户区渲染在账户条容器里')
  const toolbar = findAll(tree, (n) => hasClass(n, 'dsh-skillpie-toolbar'))[0]
  assert.ok(findAll(toolbar, (n) => hasClass(n, 'dsh-skillpie-account') || hasClass(n, 'dsh-skillpie-wallet')).length === 0, '工具条里不再放账户区')
  assert.ok(buttons(account).some((n) => n.props.title === 'Jensen'), '右边是头像昵称')
  const openExternalBefore = callsOf('open-external').length
  account.children[0].props.onClick()
  tree = await frame(Component)
  const OverlayHostForStar = registered.find((row) => row.id === 'dsh-skillpie-overlay').Component
  let starOverlay = await frame(OverlayHostForStar)
  const starDialog = findAll(starOverlay, (n) => hasClass(n, 'dsh-skillpie-star-dialog'))[0]
  assert.ok(starDialog, '点 Star 入口先弹引导弹窗')
  assert.ok(textOf(starDialog).includes('给技能派点个 Star'), '引导标题')
  assert.ok(textOf(starDialog).includes('打开 GitHub 仓库页面') && textOf(starDialog).includes('点击右上角的 Star 按钮'), '引导里有两步说明')
  const starGo = findAll(starDialog, (n) => n.type === 'a')[0]
  assert.equal(starGo.props.href, 'https://github.com/skillpie/dsh-plugins', '引导里的按钮指向 GitHub 仓库')
  assert.equal(starGo.props.target, '_blank', '由用户点击后在新标签打开')
  assert.equal(callsOf('open-external').length, openExternalBefore, '点 Star 入口不直接跳转')
  findAll(starDialog, (n) => hasClass(n, 'dsh-skillpie-star-close'))[0].props.onClick()
  starOverlay = await frame(OverlayHostForStar)
  assert.equal(findAll(starOverlay, (n) => hasClass(n, 'dsh-skillpie-star-dialog')).length, 0, '关闭 Star 引导弹窗')
  tree = await frame(Component)
  buttons(wallet)[0].props.onClick()
  buttons(wallet)[1].props.onClick()
  const menuBefore = findAll(tree, (n) => n.props?.role === 'menu').length
  assert.equal(menuBefore, 0, '点入口不弹账户菜单')
  assert.equal(callsOf('open-external').length, openExternalBefore, '入口不再让宿主打开官网')
}
// 开通会员:弹窗 → 档位来自站点 → 选档下单 → 页内显示站点签发的二维码 → 轮询到 PAID 刷新账户并提示
scenario.membership = { level: null, active: false, maxPrice: null, downloadQuota: 5, downloadUsedToday: 0, tiers: [
  { tier: 'GOLD', label: '黄金会员', price: 49, originalPrice: 99, maxPrice: 100, downloadQuota: 20, agentGrant: false },
  { tier: 'PLATINUM', label: '白金会员', price: 99, originalPrice: 199, maxPrice: 300, downloadQuota: 99, agentGrant: true },
  { tier: 'DIAMOND', label: '钻石会员', price: 199, originalPrice: 399, cloneQuota: null, downloadQuota: null, maxPrice: null, agentGrant: true },
] }
buttons(findAll(tree, (n) => hasClass(n, 'dsh-skillpie-wallet'))[0])[0].props.onClick()
tree = await frame(Component)
await settle()
tree = await frame(Component)
{
  const dialog = dialogOf()
  assert.ok(dialog, '点「会员」打开插件内弹窗')
  assert.deepEqual(callsOf('membership').at(-1), { action: 'membership' }, '先取站点档位表')
  // 官网结构:无标准头/底部按钮,右上角圆形关闭,每档卡片自带开通按钮
  assert.equal(findAll(dialog, (n) => hasClass(n, 'dsh-skillpie-dialog-foot')).length, 0, '会员选档页不再有底部按钮栏')
  assert.equal(findAll(dialog, (n) => hasClass(n, 'dsh-skillpie-dialog-head')).length, 0, '不再有标准弹窗头')
  const dialogText = textOf(dialog)
  for (const expected of ['高级会员', '一次开通，全年无忧', '今日免费下载已用 0/5 次', '普通会员', '当前档位', '每日免费下载 5 次', '免费', '每日免费下载 20 次', '任意 100 积分以内的技能免费下载', '任意 300 积分以内的技能免费下载', '任意价格的技能免费下载', '每日免费下载 不限次', '自动开通推广代理，享推广分佣', '原价：¥99/年', '限时', '¥49/年', '开通 ¥49/年']) {
    assert.ok(dialogText.includes(expected), `官网文案/结构:${expected}`)
  }
  assert.ok(!dialogText.includes('智能克隆'), '权益行照官网,不再显示克隆次数')
  const tiers = findAll(dialog, (n) => n.props?.role === 'radio')
  assert.deepEqual(tiers.map((n) => n.props['data-tier']), ['GOLD', 'PLATINUM', 'DIAMOND'], '档位来自站点')
  assert.equal(tiers[0].props['aria-checked'], 'true', '默认选中第一档')
  assert.ok(hasClass(tiers[0], 'dsh-skillpie-member-card--active'), '选中档卡片带高亮类')
  const closeButton = buttons(dialog).find((n) => n.props['aria-label'] === '关闭')
  assert.ok(closeButton && hasClass(closeButton, 'dsh-skillpie-member-close'), '右上角圆形关闭按钮')
  const limitedText = findAll(dialog, (n) => n.props?.role === 'timer').map((n) => textOf(n)).join('')
  assert.match(limitedText, /限时优惠倒计时：\d+天 \d{2}:\d{2}:\d{2}/, '限时优惠倒计时照官网文案与格式(全角冒号)')
  assert.ok(findAll(dialog, (n) => hasClass(n, 'dsh-skillpie-member-limited')).length >= 1, '有原价的档位带「限时」角标')
  assert.equal(findAll(dialog, (n) => hasClass(n, 'dsh-skillpie-member-card--normal')).length, 1, '普通会员对比卡一张')
  tiers[1].props.onClick()
  tree = await frame(Component)
  assert.equal(findAll(dialogOf(), (n) => n.props?.role === 'radio')[1].props['aria-checked'], 'true', '点档位卡切到白金')
  assert.ok(buttonNamed(dialogOf(), '开通 ¥99/年'), '切到白金:未开通时仍是「开通」,价格跟档位走')
}
scenario.orderStatus = 'PAID'
buttonNamed(dialogOf(), '开通 ¥99/年').props.onClick()
await settle()
tree = await frame(Component)
{
  const dialog = dialogOf()
  assert.ok(dialog, '下单后停在付款页')
  assert.equal(callsOf('membership-create').length, 1)
  assert.equal(callsOf('membership-create')[0].tier, 'PLATINUM')
  const img = findAll(dialog, (n) => n.type === 'img' && hasClass(n, 'dsh-skillpie-pay-qr-img'))[0]
  assert.equal(img?.props.src, 'https://id.skillpie.cn/qr/MBR1.png', '页内显示站点签发的支付二维码')
  assert.ok(textOf(dialog).includes('¥49'), '应付金额以站点返回为准')
  assert.ok(textOf(dialog).includes('打开微信「扫一扫」完成支付'), '扫码提示照官网文案')
  assert.ok(buttonNamed(dialog, '暂不支付') && !buttonNamed(dialog, '返回重选'), '付款页左下是「暂不支付」(保留订单),不再有会取消订单的「返回重选」')
  assert.ok(storage.has('dsh-skillpie.flow'), '进行中的付款记进 flow,关掉弹窗也能续上')
}
// 首次查单在 1.5s 后(真实定时器),等它落地再推进
await new Promise((resolve) => setTimeout(resolve, 1700))
await settle()
tree = await frame(Component)
assert.equal(dialogOf(), undefined, '轮询到 PAID:弹窗关闭')
assert.ok(callsOf('me').length >= 2 && textOf(tree).includes('会员开通成功'), '刷新账户并提示')
assert.ok(!storage.has('dsh-skillpie.flow'), '付款完成清掉 flow')
// 积分充值:档位来自宿主镜像 → 下单 → 二维码 → 「暂不支付」或「稍后再付」关掉弹窗但保留订单,条幅上能「继续付款」→ 续上后取消订单
scenario.orderStatus = 'PENDING'
buttons(findAll(tree, (n) => hasClass(n, 'dsh-skillpie-wallet'))[0])[1].props.onClick()
tree = await frame(Component)
await settle()
tree = await frame(Component)
{
  const dialog = dialogOf()
  assert.ok(dialog, '点「积分」打开充值弹窗')
  assert.deepEqual(callsOf('recharge-packages').at(-1), { action: 'recharge-packages' })
  assert.deepEqual(findAll(dialog, (n) => n.props?.role === 'radio').map((n) => n.props['data-package']), ['sp100', 'sp650', 'sp4990'], '档位')
  assert.ok(textOf(dialog).includes('最划算'), '角标')
  assert.ok(textOf(dialog).includes('赠60'), '赠送积分角标')
  assert.ok(textOf(dialog).includes('当前积分') && textOf(dialog).includes('8489'), '当前积分胶囊')
  assert.ok(textOf(dialog).includes('应付金额'), '应付金额标签')
  assert.ok(textOf(dialog).includes('获得 100 积分'), '默认档到账积分')
  assert.ok(textOf(dialog).includes('安全支付') && textOf(dialog).includes('即时到账') && textOf(dialog).includes('永不过期'), '底部三项保障')
  assert.ok(!textOf(dialog).includes('派点付'), '不要「派点付」切换')
  assert.ok(buttonNamed(dialog, '立即支付'), '支付信息卡里是「立即支付」按钮')
  assert.ok(!findAll(dialog, (n) => hasClass(n, 'dsh-skillpie-dialog-foot')).length, '充值选档页没有标准 footer')
  assert.equal(findAll(dialog, (n) => n.props?.role === 'radio' && n.props['aria-checked'] === 'true')[0]?.props['data-package'], 'sp100', '默认选中第一档')
  findAll(dialog, (n) => n.props?.role === 'radio')[1].props.onClick()
  tree = await frame(Component)
  const dialog2 = dialogOf()
  assert.ok(textOf(dialog2).includes('¥59') && textOf(dialog2).includes('获得 650 积分'), '切档后应付金额与到账积分跟着变')
  assert.ok(textOf(dialog2).includes('含赠送 60 积分'), '含赠送说明')
  assert.equal(findAll(dialog2, (n) => n.props?.role === 'radio' && n.props['aria-checked'] === 'true')[0]?.props['data-package'], 'sp650', '切档后选中态跟随')
}
buttonNamed(dialogOf(), '立即支付').props.onClick()
await settle()
tree = await frame(Component)
{
  const img = findAll(dialogOf(), (n) => n.type === 'img' && hasClass(n, 'dsh-skillpie-pay-qr-img'))[0]
  assert.equal(img?.props.src, 'https://id.skillpie.cn/qr/RC1.png')
  assert.equal(callsOf('recharge-create').at(-1).packageId, 'sp650', '下单带选中的档位')
  assert.ok(textOf(dialogOf()).includes('到账 650 积分(含赠送 60)'), '到账说明含赠送')
  assert.ok(textOf(dialogOf()).includes('30:00') || textOf(dialogOf()).includes('29:5'), '倒计时')
}
buttonNamed(dialogOf(), '稍后再付(保留订单)').props.onClick()  // 右下主按钮;左下「暂不支付」同样只关弹窗不取消
tree = await frame(Component)
assert.equal(dialogOf(), undefined, '弹窗关闭')
assert.ok(stripText(tree).includes('积分充值:订单待付款'), '条幅提示有待付款订单')
assert.ok(buttonNamed(tree, '继续付款'), '条幅上有「继续付款」')
assert.ok(storage.has('dsh-skillpie.flow'), '订单保留在 flow 里')
buttonNamed(tree, '继续付款').props.onClick()
tree = await frame(Component)
assert.ok(dialogOf() && findAll(dialogOf(), (n) => hasClass(n, 'dsh-skillpie-pay-qr-img'))[0]?.props.src.endsWith('RC1.png'), '续上:直接回到同一张二维码的付款页')
buttonNamed(dialogOf(), '取消订单').props.onClick()
await settle()
tree = await frame(Component)
assert.equal(callsOf('order-cancel').at(-1)?.orderNo, 'RC1', '取消请求带订单号')
assert.equal(dialogOf() && findAll(dialogOf(), (n) => n.props?.role === 'radio').length > 0, true, '取消后回到选档页')
assert.ok(!storage.has('dsh-skillpie.flow'), '取消后清掉 flow')
findAll(dialogOf(), (n) => hasClass(n, 'dsh-skillpie-recharge-close'))[0].props.onClick()
tree = await frame(Component)

// 签到领积分:照官网 POST check-in → 提示 + 刷新积分/已签到状态 → 1 秒后弹「高级会员」;已签到再点不重复签到但仍弹会员
{
  remounted('PayDialog#member') // 桩不会在组件离开树时清状态:前一轮已关闭的会员弹窗要当作重新挂载
  const checkinBefore = callsOf('check-in').length
  const signin = buttonNamed(tree, '签到领积分')
  assert.ok(signin, '账户区有「签到领积分」按钮')
  signin.props.onClick()
  await settle()
  tree = await frame(Component)
  assert.equal(callsOf('check-in').length, checkinBefore + 1, '点签到会请求宿主 check-in')
  assert.equal(scenario.user.skillPoints, 8499, '签到成功加 10 积分')
  assert.ok(stripText(tree).includes('签到成功!获得10积分'), '签到成功提示')
  assert.equal(buttonNamed(tree, '签到领积分')?.props.title, '已签到', '签到后按钮悬停提示已签到')
  assert.equal(dialogOf(), undefined, '签到成功先提示,不立刻弹窗')
  await new Promise((resolve) => setTimeout(resolve, 1150))
  tree = await frame(Component)
  await settle()
  tree = await frame(Component)
  assert.ok(dialogOf() && textOf(dialogOf()).includes('高级会员'), '签到 1 秒后弹出开通会员弹窗')
  findAll(dialogOf(), (n) => hasClass(n, 'dsh-skillpie-member-close'))[0].props.onClick()
  tree = await frame(Component)
  assert.equal(dialogOf(), undefined, '关掉会员弹窗')
  remounted('PayDialog#member')
  buttonNamed(tree, '签到领积分').props.onClick()
  tree = await frame(Component)
  assert.ok(stripText(tree).includes('今天已经签到过了'), '今天已签到再点只提示')
  assert.equal(callsOf('check-in').length, checkinBefore + 1, '已签到不再重复请求站点')
  await new Promise((resolve) => setTimeout(resolve, 1150))
  tree = await frame(Component)
  await settle()
  tree = await frame(Component)
  assert.ok(dialogOf() && textOf(dialogOf()).includes('高级会员'), '已签到点按钮也弹出开通会员弹窗')
  findAll(dialogOf(), (n) => hasClass(n, 'dsh-skillpie-member-close'))[0].props.onClick()
  tree = await frame(Component)
}

// 未登录点「发布技能」→ 先配对登录,授权后自动打开弹窗
scenario.user = null
buttonTitled(tree, '刷新').props.onClick()
tree = await frame(Component)
buttonNamed(tree, '发布技能').props.onClick()
tree = await frame(Component)
await settle()
tree = await frame(Component)
assert.equal(dialogOf(), undefined, '未登录不直接打开弹窗')
assert.ok(callsOf('pair-start').length >= 1 && stripText(tree).includes('登录后会自动打开发布窗口'), '走配对登录并说明登录后会打开发布窗口')
scenario.user = { id: 'u1', username: 'jensen', displayName: 'Jensen' }
scenario.pollStatus = 'authorized'
await fireFocus()
tree = await frame(Component)
await settle()
tree = await frame(Component)
await settle()
tree = await frame(Component)
assert.ok(dialogOf(), '授权后自动打开发布弹窗')
scenario.pollStatus = 'pending'

// 发布时登录态失效 → 关掉弹窗、重新配对
scenario.publishError = { code: 'UNAUTHORIZED', error: '请先登录技能派' }
publishRows().find((row) => textOf(row).includes('可发布')).props.onClick()
tree = await frame(Component)
buttonNamed(dialogOf(), '发布').props.onClick()
await settle()
tree = await frame(Component)
tree = await frame(Component)
assert.equal(dialogOf(), undefined, '401 → 弹窗关闭')
remounted('PublishDialog')
assert.equal(strips(tree).length >= 1 && stripText(tree).includes('登录后会自动打开发布窗口'), true, '重新进入配对登录')
scenario.publishError = null

// Esc 关闭(先关掉流程条幅再打开弹窗)
scenario.user = { id: 'u1', username: 'jensen', displayName: 'Jensen' }
scenario.pollStatus = 'authorized'
await fireFocus()
tree = await frame(Component)
await settle()
tree = await frame(Component)
await settle()
tree = await frame(Component)
assert.ok(dialogOf(), '授权后弹窗再次打开')
scenario.pollStatus = 'pending'
for (const listener of [...docListeners.keydown]) listener({ key: 'Escape', stopPropagation() {} })
tree = await frame(Component)
assert.equal(dialogOf(), undefined, 'Esc 关闭弹窗')

// 检查整体失败(宿主/网络不通):不弹窗,按钮恢复,原因放在提示条里
scenario.inspectAllError = { code: 'NETWORK', error: 'network' }
buttonNamed(tree, '发布技能').props.onClick()
tree = await frame(Component)
await settle()
tree = await frame(Component)
assert.equal(dialogOf(), undefined, '检查失败不弹窗')
assert.ok(publishButton() && textOf(publishButton()) === '发布技能' && publishButton().props.disabled === false, '检查失败后按钮恢复')
assert.ok(strips(tree).some((strip) => hasClass(strip, 'dsh-skillpie-strip-error') && textOf(strip).includes('连不上 skillpie.cn')), '检查失败的原因显示在提示条')
scenario.inspectAllError = null

// 页面刚打开、账户信息还没回来就点「发布技能」:按钮先转圈等账户,不急着去登录;账户回来(已登录)后接着检查并弹窗
unmount()
tree = render(React.createElement(Component)); flushEffects()
const pairsBefore = callsOf('pair-start').length
buttonNamed(tree, '发布技能').props.onClick()
tree = render(React.createElement(Component))
assert.equal(callsOf('pair-start').length, pairsBefore, '账户还没回来时不急着去登录')
assert.ok(buttonNamed(tree, '正在检查本地技能…')?.props.disabled === true, '账户没回来前按钮转圈')
tree = await frame(Component)
tree = await frame(Component)
assert.equal(callsOf('pair-start').length, pairsBefore, '已登录用户不会被送去配对登录')
assert.ok(dialogOf(), '账户回来后检查本地技能并弹窗')
unmount()
/* ── 10. 列表隐藏已安装 /「我的发布」开关 ─────────────────────────────── */
scenario.emptyList = false
scenario.hasMoreAfterExclude = false
scenario.purchased = false
scenario.pairOpened = true
scenario.pollStatus = 'pending'
scenario.installed = ['grill', 'nacos'] // nacos 只在「最近收录」的数据里
scenario.user = { id: 'u1', username: 'jensen', displayName: 'Jensen', skillPoints: 8489 }
const cardNames = () => cards(tree).map((card) => card.props['data-skill-name'])
const mineButton = () => buttonNamed(tree, '我的发布')
tree = await frame(Component)
{
  assert.deepEqual(listCallsExceptLatest().at(-1).exclude, ['grill', 'nacos'], '列表请求带上全部已安装名(含不在这一页数据里的),由宿主取回后剔掉')
  assert.equal(listCallsExceptLatest().at(-1).ownerUserId, undefined, '平时不按作者过滤')
  assert.deepEqual(cardNames(), ['diagram', 'dbmate'], '列表里看不到已安装的 Grill')
  assert.deepEqual(latestCalls().at(-1).exclude, ['grill', 'nacos'], '最近收录请求同样带上已安装名')
  assert.equal(railCards().length, 2, '已安装的 Nacos 不在最近收录栏里')
  assert.equal(mineButton().props['aria-pressed'], 'false', '「我的发布」默认关着')
  assert.equal(mineButton().props.title, '只看自己发布的技能')
  const toolbar = findAll(tree, (n) => hasClass(n, 'dsh-skillpie-toolbar') && n.props.role === 'search')[0]
  const labels = buttons(toolbar).map(textOf)
  assert.ok(labels.includes('我的发布') && labels.indexOf('我的发布') < labels.indexOf('发布技能'), `「我的发布」排在「发布技能」左边,实际:${labels.join(',')}`)
}
// 打开:按自己的账户 id 过滤,不剔已安装;最近收录栏收起;搜索、筛选照常带着
{
  const before = listCallsExceptLatest().length
  mineButton().props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.equal(listCallsExceptLatest().length, before + 1, '打开开关只重取一次列表')
  assert.equal(listCallsExceptLatest().at(-1).ownerUserId, 'u1', '「我的发布」按自己的账户 id 让站点过滤')
  assert.equal(listCallsExceptLatest().at(-1).exclude, undefined, '「我的发布」不剔已安装(自己的技能多半本地也装着)')
  assert.deepEqual(cardNames(), ['grill'], '列表只剩自己发布的技能;自己发布且已安装的照常显示')
  assert.equal(mineButton().props['aria-pressed'], 'true', '开关进入打开态')
  assert.equal(mineButton().props.title, '正在只看自己的发布,再点一次恢复全部')
  assert.equal(rail(), undefined, '「我的发布」下不显示最近收录栏')
  searchInput().props.onChange({ target: { value: 'zzz' } })
  tree = await frame(Component) // 先提交,防抖计时才启动
  await new Promise((resolve) => setTimeout(resolve, 450))
  tree = await frame(Component)
  assert.deepEqual([listCallsExceptLatest().at(-1).ownerUserId, listCallsExceptLatest().at(-1).query], ['u1', 'zzz'], '「我的发布」下搜索照常,仍按作者过滤')
  searchInput().props.onChange({ target: { value: '' } })
  tree = await frame(Component) // 先提交,防抖计时才启动
  await new Promise((resolve) => setTimeout(resolve, 450))
  tree = await frame(Component)
  assert.deepEqual(cardNames(), ['grill'])
}
// 再点一次恢复:上一次的「全部」列表直接拿回来(已安装由渲染层隐藏),不再等站点
{
  const before = listCallsExceptLatest().length
  mineButton().props.onClick()
  tree = await frame(Component)
  assert.equal(listCallsExceptLatest().length, before, '切回「全部」不重取列表')
  assert.equal(mineButton().props['aria-pressed'], 'false', '开关回到关闭态')
  assert.deepEqual(cardNames(), ['diagram', 'dbmate'], '列表立刻回来')
  assert.ok(rail(), '最近收录栏回来')
  // 离开市场页再回来(比如卸载完)要重取,缓存不能顶替
  buttonNamed(tree, '已安装').props.onClick()
  tree = await frame(Component)
  buttonNamed(tree, '返回技能派').props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.equal(listCallsExceptLatest().length, before + 1, '回到市场页重取一次列表')
  assert.deepEqual(cardNames(), ['diagram', 'dbmate'])
}
/* ── 8.5 首屏缓存:命中即用、永不自动刷新;标题行刷新按钮才真实重取并替换缓存;翻页把后续页累加进缓存 ── */
{
  const obs0 = new Set(io.observers) // 块内 keyed 挂载留下的观察器收尾时清掉,别污染后续场景
  const pick = SKILLS.map((s2) => s2.normalizedName).filter((n) => !scenario.installed.includes(n)).slice(0, 2)
  const mk = (n) => SKILLS.find((s2) => s2.normalizedName === n)
  const entry = { v: 3, day: '2020-1-1', skills: pick.map(mk), nextCursor: null, totalCount: pick.length, installed: scenario.installed.map((name) => ({ normalizedName: name, title: SKILLS.find((skill) => skill.normalizedName === name)?.name ?? name, description: '', managed: true, installedAt: now })) }
  storage.set('dsh-skillpie.market', JSON.stringify(entry))
  // 迷你 React 桩的同名组件共用钩子格:换 key 才是真·新挂载,useRef 才会重新读 sessionStorage
  const mountWithKey = async (key) => {
    tree = render(React.createElement(Component, { key }))
    flushEffects()
    await settle()
    tree = render(React.createElement(Component, { key }))
    flushEffects()
    await settle()
    tree = render(React.createElement(Component, { key }))
    flushEffects()
    await settle()
    return render(React.createElement(Component, { key }))
  }
  // 命中即用:不管哪天的缓存,挂载后直接显示,不发请求
  const before = listCallsExceptLatest().length
  scenario.listError = true
  tree = await mountWithKey('dc-stale')
  assert.deepEqual(cardNames(), pick, '首屏缓存直接顶上')
  assert.equal(listCallsExceptLatest().length, before, '命中缓存不再自动刷新(跨天也一样)')
  assert.ok(!buttonNamed(tree, '重试'), '不会走到请求错误态')
  scenario.listError = false
  // 标题行刷新按钮:真实重取,列表与缓存整份替换
  const refreshed = listCallsExceptLatest().length
  buttonTitled(tree, dictionaries.zh.featuredRefresh).props.onClick()
  tree = await frame(Component)
  assert.equal(listCallsExceptLatest().length, refreshed + 1, '点刷新按钮才发真实请求')
  const expectNames = SKILLS.filter((s2) => !scenario.installed.includes(s2.normalizedName)).map((s2) => s2.normalizedName)
  assert.deepEqual(cardNames(), expectNames, '刷新后显示站点整页真实数据')
  const saved = JSON.parse(storage.get('dsh-skillpie.market'))
  assert.deepEqual(saved.skills.map((s2) => s2.normalizedName), expectNames, '刷新结果写回本地缓存')
  assert.equal(saved.nextCursor, null, '真实刷新把之前累加的分页也一并丢弃')
  // 翻页累加:缓存带 nextCursor,哨兵进入视口取下一页,累加结果(去重)与推进后的游标写回缓存
  const entry2 = { v: 3, day: '2020-1-1', skills: pick.map(mk), nextCursor: 'cursor-2', totalCount: pick.length, installed: entry.installed }
  storage.set('dsh-skillpie.market', JSON.stringify(entry2))
  tree = await mountWithKey('dc-acc')
  assert.deepEqual(cardNames(), pick, '累加场景:缓存先顶上')
  const paged = listCallsExceptLatest().length
  io.fire(true)
  tree = await frame(Component)
  assert.equal(listCallsExceptLatest().length, paged + 1, '哨兵触发取下一页')
  assert.equal(listCallsExceptLatest().at(-1).cursor, 'cursor-2')
  const saved2 = JSON.parse(storage.get('dsh-skillpie.market'))
  assert.equal(saved2.nextCursor, null, '取完下一页后游标推进写回缓存')
  assert.deepEqual(saved2.skills.map((s2) => s2.normalizedName), pick, '下一页与已有技能去重累加')
  for (const o of [...io.observers]) if (!obs0.has(o)) o.disconnect()
  // 回到无 key 的实例,后续场景接着用原来的挂载上下文
  tree = await frame(Component)
}
// 登录态/积分首屏缓存:换 key 真挂载,第一帧(数据还没回来)就要显出缓存的账户
{
  const obs0 = new Set(io.observers)
  const mountFresh = async (key) => {
    tree = render(React.createElement(Component, { key }))
    flushEffects()
    await settle()
    tree = render(React.createElement(Component, { key }))
    flushEffects()
    await settle()
    return render(React.createElement(Component, { key }))
  }
  tree = await mountFresh('mecache-write')
  const cached = JSON.parse(storage.get('dsh-skillpie.me') || 'null')
  assert.ok(cached && cached.user, 'api(me) 成功后写登录态缓存')
  const pointsBefore = new Intl.NumberFormat('zh').format(cached.user.skillPoints) // 页面上是千分位格式
  // 挂载 + flush 一轮就重渲染:此时 api('me') 还没回来,页面必须已经显出缓存的积分
  tree = render(React.createElement(Component, { key: 'mecache-read' }))
  flushEffects()
  tree = render(React.createElement(Component, { key: 'mecache-read' }))
  const ptsBtn = () => findAll(tree, (n) => hasClass(n, 'dsh-skillpie-wallet-btn--points')).map(textOf).join('')
  assert.ok(ptsBtn().includes(pointsBefore), '挂载第一帧即显缓存积分(数据未回来就先显缓存)')
  await settle()
  flushEffects()
  await settle()
  for (const o of [...io.observers]) if (!obs0.has(o)) o.disconnect()
  tree = await frame(Component)
}
// 自己一个技能都没发布:专属空态
scenario.user = { id: 'u404', username: 'jensen', displayName: 'Jensen', skillPoints: 0 }
buttonTitled(tree, dictionaries.zh.refresh).props.onClick()
tree = await frame(Component)
mineButton().props.onClick()
tree = await frame(Component)
tree = await frame(Component)
assert.equal(listCallsExceptLatest().at(-1).ownerUserId, 'u404')
assert.deepEqual(cardNames(), [])
assert.ok(stateText(tree).includes('还没有发布过技能') && stateText(tree).includes('用「发布技能」把本地技能发上来'), '没发布过时是「我的发布」的专属空态')
// 开关开着时退出登录:开关一起关掉
const beforeLogout = listCallsExceptLatest().length
buttonNamed(tree, 'Jensen').props.onClick()
tree = await frame(Component)
buttonNamed(tree, '退出登录').props.onClick()
tree = await frame(Component)
tree = await frame(Component)
assert.equal(mineButton().props['aria-pressed'], 'false', '退出登录时「我的发布」开关一起关掉')
assert.equal(listCallsExceptLatest().length, beforeLogout, '退出登录后切回「全部」:直接用回上一次的列表,不重取')
assert.deepEqual(cardNames(), ['diagram', 'dbmate'], '列表立刻回来')
// 未登录点「我的发布」:先配对登录,登录后自动打开
{
  const pairsBefore = callsOf('pair-start').length
  const beforePair = listCallsExceptLatest().length
  mineButton().props.onClick()
  tree = await frame(Component)
  const flow = JSON.parse(storage.get('dsh-skillpie.flow'))
  assert.equal(flow.next.type, 'mine', '未登录点「我的发布」:配对登录的接续动作记成 mine')
  assert.equal(callsOf('pair-start').length, pairsBefore + 1)
  assert.equal(mineButton().props['aria-pressed'], 'false', '登录前开关不打开')
  assert.ok(stripText(tree).includes('请先在浏览器里完成登录,登录后会自动打开「我的发布」'), '条幅说明登录后会自动打开「我的发布」')
  assert.equal(listCallsExceptLatest().length, beforePair, '登录前不按作者查、也不重取列表')
  scenario.pollStatus = 'authorized'
  scenario.user = { id: 'u1', username: 'jensen', displayName: 'Jensen', skillPoints: 8489 }
  await fireFocus()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.equal(mineButton().props['aria-pressed'], 'true', '登录成功后自动打开「我的发布」')
  assert.equal(listCallsExceptLatest().at(-1).ownerUserId, 'u1')
  assert.deepEqual(cardNames(), ['grill'])
  assert.equal(storage.has('dsh-skillpie.flow'), false, '登录流程结束清掉记录')
}
// 能装的都装了、后面还有页:这一页全被剔掉时先转圈、哨兵照常挂着接着翻;翻完说明已安装的不再显示
scenario.installed = ['grill', 'diagram', 'dbmate']
buttonTitled(tree, dictionaries.zh.refresh).props.onClick() // 刷新会顺手对一遍已安装目录,本地那份已安装名单才会更新
tree = await frame(Component)
tree = await frame(Component)
scenario.hasMoreAfterExclude = true
mineButton().props.onClick() // 关掉「我的发布」
tree = await frame(Component)
tree = await frame(Component)
{
  assert.deepEqual(cardNames(), [])
  assert.ok(!stateText(tree).includes(dictionaries.zh.emptyTitle), '还有下一页时不算空列表')
  assert.ok(stateText(tree).includes(dictionaries.zh.loading), '先转圈')
  assert.equal(io.observers.length, 1, '一页全被剔掉时哨兵照常挂着')
  const before = listCallsExceptLatest().length
  io.fire(true)
  tree = await frame(Component)
  assert.equal(listCallsExceptLatest().length, before + 1, '接着取下一页')
  assert.equal(listCallsExceptLatest().at(-1).cursor, 'cursor-2')
  assert.deepEqual(listCallsExceptLatest().at(-1).exclude, ['grill', 'diagram', 'dbmate'], '翻页也带着要剔掉的已安装名')
  assert.ok(stateText(tree).includes(dictionaries.zh.emptyTitle) && stateText(tree).includes('已安装的技能不再显示,可以在「已安装」里查看'), '翻完了:空列表说明已安装的技能不再显示')
  assert.equal(io.observers.length, 0, '没有下一页后撤掉观察器')
}
// 有关键词时的空列表仍是通用的「换个关键词或分类试试」
scenario.hasMoreAfterExclude = false
scenario.emptyList = true
searchInput().props.onChange({ target: { value: 'zzz' } })
tree = await frame(Component) // 先提交,防抖计时才启动
await new Promise((resolve) => setTimeout(resolve, 450))
tree = await frame(Component)
assert.ok(stateText(tree).includes(dictionaries.zh.emptyHint) && !stateText(tree).includes('已安装的技能不再显示'), '带关键词的空列表不提「已安装」')
scenario.emptyList = false
searchInput().props.onChange({ target: { value: '' } })
tree = await frame(Component) // 先提交,防抖计时才启动
await new Promise((resolve) => setTimeout(resolve, 450))
tree = await frame(Component)
// 页面刚打开、账户还没回来就点「我的发布」:先等账户,已登录就直接打开、不送去登录
scenario.installed = ['grill']
unmount()
tree = render(React.createElement(Component)); flushEffects()
const pairsBeforeLate = callsOf('pair-start').length
buttonNamed(tree, '我的发布').props.onClick()
tree = render(React.createElement(Component))
assert.equal(callsOf('pair-start').length, pairsBeforeLate, '账户还没回来时不急着去登录')
assert.equal(buttonNamed(tree, '我的发布').props['aria-pressed'], 'false', '账户没回来前开关先不打开')
tree = await frame(Component)
tree = await frame(Component)
assert.equal(buttonNamed(tree, '我的发布').props['aria-pressed'], 'true', '账户回来(已登录)后直接打开')
assert.equal(callsOf('pair-start').length, pairsBeforeLate, '已登录用户不会被送去配对登录')
assert.deepEqual(cardNames(), ['grill'])
unmount()
assert.equal(focusListeners.size, 0)

/* ── 技能 / 插件 Segmented 与插件列表 ─────────────────────────────────── */
{
  scenario.installed = ['grill']
  scenario.user = { id: 'u1', username: 'jensen', displayName: 'Jensen', skillPoints: 5000 }
  scenario.pluginsNext = true
  scenario.pluginInstalled = ['@deepseek-ai/dsh-remote']
  scenario.pluginPublishKind = null
  scenario.pluginPublishPayload = null
  scenario.pluginInstallError = null
  scenario.pluginInstallApplication = 'applied'
  tree = render(React.createElement(Component))
  flushEffects()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.ok(buttonNamed(tree, dictionaries.zh.modeSkill) && buttonNamed(tree, dictionaries.zh.modePlugin), '市场顶部有「技能 / 插件」Segmented')
  assert.equal(callsOf('plugins').length, 0, '默认技能模式不拉插件列表')
  buttonNamed(tree, dictionaries.zh.modePlugin).props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  const pluginCards = () => findAll(tree, (n) => n.type === 'li' && hasClass(n, 'dsh-skillpie-plugin-card'))
  const pluginListCalls = () => callsOf('plugins').filter((call) => call.sort !== 'latest')
  const pluginLatestCalls = () => callsOf('plugins').filter((call) => call.sort === 'latest')
  const featuredTags = (node) => findAll(node, (n) => hasClass(n, 'dsh-skillpie-tag-feature'))
  assert.equal(pluginListCalls().length, 1, '切到插件模式才拉插件列表')
  assert.equal(pluginLatestCalls().length, 1, '切到插件模式才拉最近收录插件')
  assert.equal(pluginListCalls().at(-1).limit, 24)
  assert.equal(pluginLatestCalls().at(-1).limit, 15, '最近收录一次多取一些再截取')
  assert.equal(findAll(tree, (n) => n.type === 'h3' && textOf(n) === dictionaries.zh.featuredPluginTitle).length, 1, '插件主列表带精选插件标题')
  assert.equal(findAll(tree, (n) => n.type === 'li' && hasClass(n, 'dsh-skillpie-plugin-rail-card')).length, 3, '插件最近收录栏展示卡片')
  assert.equal(pluginCards().length, 1, '首屏显示第一页插件卡')
  assert.equal(buttonNamed(tree, dictionaries.zh.modePlugin).props['aria-selected'], 'true')
  assert.ok(!buttonNamed(tree, dictionaries.zh.publish), '插件模式不显示技能发布按钮')
  assert.ok(buttonNamed(tree, dictionaries.zh.pluginPublish), '插件模式有发布插件入口')
  assert.equal(findAll(tree, (n) => n.type === 'button' && hasClass(n, 'dsh-skillpie-plugin-installed-toggle')).length, 1, '插件模式有已安装入口')
  assert.equal(findAll(pluginCards()[0], (n) => n.type === 'img' && hasClass(n, 'dsh-skillpie-plugin-icon')).length, 1, '有图的插件显示站点图标')
  assert.equal(findAll(pluginCards()[0], (n) => n.type === 'img' && hasClass(n, 'dsh-skillpie-avatar')).length, 1, '插件作者显示站点头像')
  assert.equal(findAll(pluginCards()[0], (n) => n.type === 'img' && hasClass(n, 'dsh-skillpie-avatar'))[0].props.src, 'https://skillpie.cn/uploads/avatars/u1.png')
  assert.equal(featuredTags(pluginCards()[0]).length, 1, '精选插件带精选标签')
  assert.equal(buttonNamed(pluginCards()[0], dictionaries.zh.installed).props.disabled, true, '本机已装的插件按钮显示已安装')
  buttonNamed(tree, dictionaries.zh.pluginPublish).props.onClick()
  tree = await frame(Component)
  const publishDialog = dialogs(tree).find((node) => textOf(node).includes(dictionaries.zh.pluginPublishDialogTitle))
  assert.ok(publishDialog, '发布插件在插件端弹窗完成,不跳官网')
  assert.equal(scenario.pluginPublishKind, null, '发布插件不调用打开官网')
  assert.ok(!textOf(publishDialog).includes('从本机插件'), '发布插件不是从本机插件发布,表单照官网')
  assert.equal(findAll(publishDialog, (n) => n.type === 'details').length, 0, '发布插件不带高级选项,其余交给同步机制')
  const publishField = (label) => findAll(dialogs(tree)[0], (node) => (node.type === 'input' || node.type === 'textarea') && node.props['aria-label'] === label)[0]
  publishField(dictionaries.zh.pluginPublishName).props.onChange({ target: { value: 'dsh-new-plugin' } })
  tree = await frame(Component)
  publishField(dictionaries.zh.pluginPublishTitleLabel).props.onChange({ target: { value: '新插件' } })
  tree = await frame(Component)
  buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginPublishSubmit).props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.deepEqual(
    { name: scenario.pluginPublishPayload?.name, title: scenario.pluginPublishPayload?.title },
    { name: 'dsh-new-plugin', title: '新插件' },
    '插件发布直接调用宿主 plugin-publish',
  )
  buttonTitled(dialogs(tree)[0], dictionaries.zh.dismiss).props.onClick()
  tree = await frame(Component)
  assert.equal(findAll(tree, (n) => n.type === 'input' && n.props.placeholder === dictionaries.zh.searchPlaceholderPlugin).length, 1, '搜索框切到插件搜索')
  assert.ok(buttonNamed(tree, '开发工具(2)') && buttonNamed(tree, '办公效率(1)') && buttonNamed(tree, '全部(3)'), '插件分类单独渲染并带数量')
  const beforePaging = pluginListCalls().length
  io.fire(true)
  tree = await frame(Component)
  assert.equal(pluginListCalls().length, beforePaging + 1, '插件列表支持自动翻页')
  assert.equal(pluginListCalls().at(-1).cursor, 'cursor-p2')
  assert.equal(pluginCards().length, 3, '第二页插件追加到列表')
  assert.ok(findAll(pluginCards()[1], (n) => hasClass(n, 'dsh-skillpie-plugin-icon-fallback')).length === 1
    && findAll(pluginCards()[1], (n) => n.type === 'svg').length >= 1, '未配图标的插件退回通用插件图标')
  assert.equal(findAll(pluginCards()[1], (n) => hasClass(n, 'dsh-skillpie-avatar-fallback')).length, 1, '没配头像的作者退回首字圆点')
  assert.equal(featuredTags(pluginCards()[1]).length, 0, '非精选插件不显示精选标签')
  assert.equal(featuredTags(pluginCards()[2]).length, 1, '精选标签按插件字段展示')
  const installBefore = callsOf('plugin-install').length
  buttonNamed(pluginCards()[1], dictionaries.zh.install).props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.equal(callsOf('plugin-install').length, installBefore + 1, '点安装按钮调宿主 plugin-install')
  assert.equal(callsOf('plugin-install').at(-1).id, 'p2')
  assert.ok(scenario.pluginInstalled.includes('dsh-market'), '安装成功后本机插件清单更新')
  assert.equal(buttonNamed(pluginCards()[1], dictionaries.zh.installed).props.disabled, true, '安装后按钮变成已安装')
  assert.ok(stripText(tree).includes('已安装「插件市场」'), '安装成功有提示')
  const installedToggle = () => findAll(tree, (n) => n.type === 'button' && hasClass(n, 'dsh-skillpie-plugin-installed-toggle'))[0]
  installedToggle().props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.equal(pluginCards().length, 2, '已安装筛选只留本机已装插件')
  assert.equal(installedToggle().props['aria-pressed'], 'true')
  installedToggle().props.onClick()
  tree = await frame(Component)
  assert.equal(pluginCards().length, 3, '再点一次恢复全部插件')
  buttonNamed(tree, '办公效率(1)').props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.equal(pluginListCalls().at(-1).categoryId, 'office', '插件分类筛选传给站点')
  assert.equal(pluginCards().length, 1)
  buttonNamed(tree, '全部(3)').props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  searchInput().props.onChange({ target: { value: '远程控制' } })
  tree = await frame(Component)
  await new Promise((resolve) => setTimeout(resolve, 450))
  tree = await frame(Component)
  assert.equal(pluginListCalls().at(-1).query, '远程控制', '插件搜索词防抖后传给站点')
  const nameButton = findAll(pluginCards()[0], (n) => n.type === 'button' && hasClass(n, 'dsh-skillpie-card-name'))[0]
  nameButton.props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.ok(dialogs(tree).length === 1 && textOf(dialogs(tree)[0]).includes('远程访问说明'), '插件详情弹窗展示 README')
  assert.equal(findAll(dialogs(tree)[0], (n) => n.type === 'div' && hasClass(n, 'dsh-skillpie-markdown')).length, 1, 'README 按 Markdown 渲染')
  assert.equal(findAll(dialogs(tree)[0], (n) => n.type === 'h1' && hasClass(n, 'dsh-skillpie-markdown-h1')).length, 1, 'Markdown 标题')
  assert.equal(textOf(findAll(dialogs(tree)[0], (n) => n.type === 'strong')[0]), '远程访问', 'Markdown 加粗')
  assert.equal(findAll(dialogs(tree)[0], (n) => n.type === 'li').length, 2, 'Markdown 列表')
  assert.equal(findAll(dialogs(tree)[0], (n) => n.type === 'pre' && hasClass(n, 'dsh-skillpie-markdown-pre')).length, 1, 'Markdown 代码块')
  const readmeLink = findAll(dialogs(tree)[0], (n) => n.type === 'a' && n.props.href === 'https://skillpie.cn')[0]
  assert.ok(readmeLink && readmeLink.props.target === '_blank' && readmeLink.props.rel === 'noopener noreferrer', 'Markdown 链接新窗口打开')
  const readmeImages = findAll(dialogs(tree)[0], (n) => n.type === 'img' && hasClass(n, 'dsh-skillpie-markdown-image'))
  assert.equal(readmeImages.length, 3, 'Markdown 图片(含 details 内的图片)')
  assert.ok(readmeImages.some((n) => n.props.src === 'https://cdn.jsdelivr.net/npm/@deepseek-ai/dsh-remote@1.6.0/assets/remote.png'), 'README 相对图片优先按 npm 包 CDN 解析')
  const embeddedImage = readmeImages.find((n) => n.props.src === 'https://cdn.jsdelivr.net/npm/@deepseek-ai/dsh-remote@1.6.0/docs/screenshots/embedded.png')
  assert.ok(embeddedImage, 'details 块里的 Markdown 图片也会渲染且走 npm 包 CDN')
  assert.ok(!textOf(dialogs(tree)[0]).includes('![内嵌图]'), 'details 里的图片不再以原始 Markdown 文本显示')
  embeddedImage.props.onError()
  tree = await frame(Component)
  const unpkgImage = findAll(dialogs(tree)[0], (n) => n.type === 'img' && hasClass(n, 'dsh-skillpie-markdown-image'))
    .find((n) => n.props.src === 'https://unpkg.com/@deepseek-ai/dsh-remote@1.6.0/docs/screenshots/embedded.png')
  assert.ok(unpkgImage, 'npm CDN 失败后回退到 unpkg')
  const shotImages = findAll(dialogs(tree)[0], (n) => n.type === 'img' && hasClass(n, 'dsh-skillpie-plugin-screenshot'))
  assert.equal(shotImages.length, 2, '插件详情弹窗显示截图')
  assert.equal(shotImages[0].props.src, 'https://cdn.jsdelivr.net/gh/skillpie/dsh-remote@main/assets/shot-1.png', 'GitHub raw 截图优先走 jsdelivr 镜像')
  assert.equal(shotImages[1].props.src, 'https://skillpie.cn/uploads/shot-2.png', '普通截图地址原样显示')
  shotImages[0].props.onError()
  tree = await frame(Component)
  const rawShot = findAll(dialogs(tree)[0], (n) => n.type === 'img' && hasClass(n, 'dsh-skillpie-plugin-screenshot'))[0]
  assert.equal(rawShot.props.src, 'https://raw.githubusercontent.com/skillpie/dsh-remote/HEAD/assets/shot-1.png', '镜像加载失败回退到原始 raw 地址')
  assert.equal(findAll(dialogs(tree)[0], (n) => n.type === 'img' && hasClass(n, 'dsh-skillpie-avatar')).length, 1, '详情弹窗也显示作者头像')
  assert.equal(featuredTags(dialogs(tree)[0]).length, 1, '插件详情弹窗带精选标签')
  buttonNamed(tree, dictionaries.zh.pluginOpenHomepage).props.onClick()
  tree = await frame(Component)
  assert.equal(callsOf('plugin-open').length, 1, '打开插件主页走宿主 openExternal')
  assert.equal(scenario.pluginOpened, 'p1')
  assert.ok(!buttonNamed(dialogs(tree)[0], dictionaries.zh.installed), '已安装插件详情不再显示禁用的安装按钮')
  const uninstallButton = buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginUninstall)
  assert.ok(uninstallButton, '已安装插件详情显示卸载按钮')
  uninstallButton.props.onClick()
  tree = await frame(Component)
  assert.ok(buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginUninstallConfirm), '卸载前需二次确认')
  buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginUninstallCancel).props.onClick()
  tree = await frame(Component)
  assert.ok(buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginUninstall) && !buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginUninstallConfirm), '取消卸载回到初始状态')
  const uninstallBefore = callsOf('plugin-uninstall').length
  buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginUninstall).props.onClick()
  tree = await frame(Component)
  buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginUninstallConfirm).props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.equal(callsOf('plugin-uninstall').length, uninstallBefore + 1, '确认卸载调用宿主 plugin-uninstall')
  assert.equal(callsOf('plugin-uninstall').at(-1).id, 'p1')
  assert.ok(!scenario.pluginInstalled.includes('@deepseek-ai/dsh-remote'), '卸载后本机插件清单移除')
  assert.equal(dialogs(tree).length, 0, '卸载成功后关闭详情弹窗')
  assert.ok(stripText(tree).includes('已卸载「远程控制」'), '卸载成功有提示')
  assert.equal(buttonNamed(pluginCards()[0], dictionaries.zh.install).props.disabled, false, '卸载后列表卡片恢复安装按钮')
  scenario.pluginsNext = false
  scenario.pluginInstalled = []
  unmount()
}

/* ── 已安装插件:站点目录里没有的本机插件也能显示/详情/卸载 ───────────── */
{
  scenario.installed = []
  scenario.pluginsNext = false
  scenario.pluginInstalled = ['@deepseek-ai/dsh-remote', 'local-only-plugin']
  scenario.pluginInstalledMeta = {
    'local-only-plugin': {
      spec: 'local-only-plugin',
      description: '本地说明',
      meta: {
        title: { zh: '本地插件', en: 'Local plugin' },
        description: { zh: '本机元数据描述' },
        icon: 'https://skillpie.cn/uploads/local.svg',
      },
    },
  }
  scenario.pluginInstallError = null
  tree = render(React.createElement(Component))
  flushEffects()
  tree = await frame(Component)
  tree = await frame(Component)
  buttonNamed(tree, dictionaries.zh.modePlugin).props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  const installedToggle = () => findAll(tree, (n) => n.type === 'button' && hasClass(n, 'dsh-skillpie-plugin-installed-toggle'))[0]
  installedToggle().props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  const installedCards = findAll(tree, (n) => n.type === 'li' && hasClass(n, 'dsh-skillpie-plugin-card'))
  assert.equal(installedCards.length, 2, '已安装列表 = 站点已收录插件 + 仅本机安装插件')
  const localCard = installedCards.find((card) => textOf(card).includes('本地插件'))
  assert.ok(localCard, '站点目录里没有的本机插件以宿主元数据展示')
  assert.ok(textOf(localCard).includes('本机安装'), '本机插件带「本机安装」标签')
  assert.equal(findAll(localCard, (n) => n.type === 'img' && hasClass(n, 'dsh-skillpie-plugin-icon')).length, 1, '本机插件显示宿主 icon')
  assert.ok(!textOf(localCard).includes('↓') && !textOf(localCard).includes('★'), '本机插件不显示站点下载/赞统计')
  const localNameButton = findAll(localCard, (n) => n.type === 'button' && hasClass(n, 'dsh-skillpie-card-name'))[0]
  localNameButton.props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.ok(dialogs(tree).length === 1 && textOf(dialogs(tree)[0]).includes('本机元数据描述'), '本机插件详情展示宿主元数据')
  assert.equal(callsOf('plugin-detail').filter((call) => call.id === 'local:local-only-plugin').length, 0, '本机插件不请求站点详情')
  buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginUninstall).props.onClick()
  tree = await frame(Component)
  buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginUninstallConfirm).props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.deepEqual(callsOf('plugin-uninstall').at(-1), { action: 'plugin-uninstall', name: 'local-only-plugin', spec: 'local-only-plugin' }, '本机插件按包名卸载,不依赖站点 id')
  assert.ok(!scenario.pluginInstalled.includes('local-only-plugin'), '卸载后本机插件从清单移除')
  assert.equal(dialogs(tree).length, 0, '本机插件卸载成功后关闭详情')
  scenario.pluginInstalled = []
  scenario.pluginInstalledMeta = {}
  unmount()
}

/* ── 插件更新入口 ─────────────────────────────────────────────────────── */
{
  scenario.installed = []
  scenario.user = { id: 'u1', username: 'jensen', displayName: 'Jensen', skillPoints: 5000 }
  scenario.pluginsNext = false
  scenario.pluginInstalled = ['@deepseek-ai/dsh-remote']
  scenario.pluginInstalledUpdatable = true
  scenario.pluginInstalledVersion = '1.0.0'
  scenario.pluginInstallError = null
  scenario.pluginInstallApplication = 'applied'
  tree = render(React.createElement(Component))
  flushEffects()
  tree = await frame(Component)
  tree = await frame(Component)
  buttonNamed(tree, dictionaries.zh.modePlugin).props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  const card = findAll(tree, (n) => n.type === 'li' && hasClass(n, 'dsh-skillpie-plugin-card'))[0]
  const updateButton = buttonNamed(card, dictionaries.zh.pluginUpdate)
  assert.ok(updateButton, '已安装插件有新版本时卡片显示更新入口')
  assert.equal(updateButton.props.disabled, false, '有更新时更新按钮可点击')
  assert.equal(updateButton.props.title, '更新到 v1.6.0', '更新按钮提示目标版本')
  const nameButton = findAll(card, (n) => n.type === 'button' && hasClass(n, 'dsh-skillpie-card-name'))[0]
  nameButton.props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  const dialogUpdate = buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginUpdate)
  assert.ok(dialogUpdate, '详情弹窗也显示更新入口')
  const updateBefore = callsOf('plugin-update').length
  dialogUpdate.props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  tree = await frame(Component)
  assert.equal(callsOf('plugin-update').length, updateBefore + 1, '点更新调用宿主 plugin-update')
  assert.equal(callsOf('plugin-update').at(-1).id, 'p1')
  assert.equal(scenario.pluginInstalledVersion, '1.6.0', '更新后宿主版本变为站点最新版')
  assert.ok(stripText(tree).includes('已更新「远程控制」'), '更新成功有提示')
  assert.ok(!buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginUpdate), '更新后详情弹窗不再显示更新入口,回到已安装状态')
  assert.ok(buttonNamed(dialogs(tree)[0], dictionaries.zh.pluginUninstall), '更新后仍可卸载')
  scenario.pluginInstalled = []
  scenario.pluginInstalledUpdatable = false
  scenario.pluginInstalledVersion = '1.0.0'
  unmount()
}

/* ── 插件「我的发布」 ─────────────────────────────────────────────────── */
{
  scenario.user = { id: 'u1', username: 'jensen', displayName: 'Jensen', skillPoints: 5000 }
  scenario.pluginsNext = false
  scenario.pluginInstalled = []
  scenario.pluginMinePlugins = [PLUGINS[1]]
  tree = render(React.createElement(Component))
  flushEffects()
  tree = await frame(Component)
  tree = await frame(Component)
  buttonNamed(tree, dictionaries.zh.modePlugin).props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  const mineToggle = () => findAll(tree, (n) => n.type === 'button' && hasClass(n, 'dsh-skillpie-plugin-mine-toggle'))[0]
  const pluginCards = () => findAll(tree, (n) => n.type === 'li' && hasClass(n, 'dsh-skillpie-plugin-card'))
  assert.ok(mineToggle(), '插件模式有我的发布入口')
  assert.equal(mineToggle().props['aria-pressed'], 'false', '插件我的发布默认关着')
  const mineCalls = callsOf('plugin-mine').length
  const publicCalls = callsOf('plugins').length
  mineToggle().props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.equal(callsOf('plugin-mine').length, mineCalls + 1, '点我的发布拉取自己发布的插件')
  assert.equal(mineToggle().props['aria-pressed'], 'true', '我的发布打开后 aria-pressed 为 true')
  assert.equal(pluginCards().length, 1, '我的发布只显示自己发布的插件')
  assert.ok(textOf(pluginCards()[0]).includes('插件市场'), '显示接口返回的插件')
  mineToggle().props.onClick()
  tree = await frame(Component)
  tree = await frame(Component)
  assert.equal(mineToggle().props['aria-pressed'], 'false', '再点一次关闭我的发布')
  assert.ok(callsOf('plugins').length > publicCalls, '关闭后恢复公开插件列表')
  assert.equal(pluginCards().length, 3, '公开列表重新显示全部插件')
  scenario.pluginMinePlugins = []
  scenario.pluginInstalled = []
  unmount()
}

/* ── 斜杠菜单与快捷详情弹窗 ─────────────────────────────────────────── */
{
  const source = triggerSources.find((item) => item.name === 'skillpie')
  assert.ok(source, 'apply 时注册了斜杠触发源 skillpie')
  assert.equal(source.trigger, '/')
  assert.equal(source.order, 3, '排在宿主「指令」「技能」组之后')
  assert.equal(source.showGroupTitle, false, '组标题归宿主,插件用每候选 section')
  assert.ok(registered.some((row) => row.id === 'dsh-skillpie-overlay'), '快捷详情弹窗挂在全局浮层')

  scenario.installed = ['grill']
  scenario.user = { id: 'u1', username: 'jensen', displayName: 'Jensen', skillPoints: 5000 }
  scenario.purchased = false
  const signal = new AbortController().signal

  const empty = await source.candidates(null, { query: '', signal })
  assert.equal(empty.length, 0, '空查询不出市场候选') // 候选数组来自 vm 侧,不能 deepEqual 跨 realm 比较

  const picks = await source.candidates(null, { query: 'dbmate', signal })
  const lastList = callsOf('list').at(-1)
  assert.equal(lastList.exclude.length, 1, '候选请求带已安装排除名单')
  assert.equal(lastList.exclude[0], 'grill')
  assert.equal(picks.length, 1)
  assert.equal(picks[0].section, '技能市场')
  assert.equal(picks[0].value, 'dbmate')

  // 点候选 → 弹快捷详情(付费技能 → 走积分解锁)
  assert.equal(source.onPick({ action: 'insert', candidate: picks[0] }), undefined, '非 pick 动作不接手')
  assert.equal(source.onPick({ action: 'pick', candidate: picks[0] }), 'handled')
  const OverlayHost = registered.find((row) => row.id === 'dsh-skillpie-overlay').Component
  let tree = await frame(OverlayHost)
  const quickDialog = dialogs(tree).at(-1)
  assert.ok(quickDialog, '点候选后出现快捷详情弹窗')
  assert.equal(textOf(quickDialog).includes('Dbmate'), true, '弹的是被点技能的详情')

  const unlockButton = buttonNamed(tree, '199积分')
  assert.ok(unlockButton, '付费技能在快捷详情里给积分解锁按钮')
  unlockButton.props.onClick()
  tree = await frame(OverlayHost)
  tree = await frame(OverlayHost)
  assert.ok(textOf(tree).includes('仍用 199 积分解锁') && textOf(tree).includes('开通白金会员 ¥99/年免费下载'), 'NEED_PURCHASE → 登录态够 → 弹会员优先解锁确认')
  const confirm = buttonNamed(tree, '仍用 199 积分解锁')
  confirm.props.onClick()
  tree = await frame(OverlayHost)
  assert.equal(scenario.purchased, true, '解锁确认真的下了购买单')
  assert.ok(textOf(tree).includes('安装成功'), '购买装好后展示成功文案')

  // 免费技能走纯安装(installedNames 有 60s 缓存,这里直接喂候选,不再走 candidates)
  scenario.purchased = false
  source.onPick({ action: 'pick', candidate: { value: 'grill', name: 'Grill' } })
  tree = await frame(OverlayHost)
  const installButton = buttonNamed(tree, '安装')
  assert.ok(installButton, '免费技能在快捷详情里是纯安装按钮')
  installButton.props.onClick()
  tree = await frame(OverlayHost)
  assert.ok(scenario.installed.includes('grill'), '快捷安装真的装进了本地')
  assert.ok(textOf(tree).includes('安装成功'))
}
console.log('dsh-skillpie client-smoke: OK')
