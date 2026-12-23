
/**
 * dsh-skillhub — Cordis entry (host half).
 *
 * Serves POST /dsh-skillhub/api for the「技能派」tab on the Plugins page:
 *   { action: 'ping' }                                         → { ok, time }
 *   { action: 'me' }                                           → { ok, user, expiresAt, loggedInAt }
 *   { action: 'check-in' }                                     → { ok, alreadyCheckedIn, bonusPoints, totalBonusPoints, message }
 *   { action: 'pair-start' }                                   → { ok, code, loginUrl, expiresAt, opened }
 *   { action: 'pair-poll', code }                              → { ok, status, user? }
 *   { action: 'logout' }                                       → { ok }
 *   { action: 'list', query, categoryId, sort, filter, ownerUserId, exclude, cursor, limit } → { ok, skills, nextCursor, totalCount }
 *   { action: 'categories' }                                   → { ok, categories }
 *   { action: 'detail', name }                                 → { ok, detail }
 *   { action: 'installed' }                                    → { ok, skills }
 *   { action: 'install', name, update }                        → { ok, result }
 *   { action: 'install-if-unlocked', name }                    → { ok, installed, … }
 *   { action: 'purchase', id, name, update }                   → { ok, purchased, balance, result }
 *   { action: 'purchases' }                                    → { ok, purchases }
 *   { action: 'recharge-packages' } / { action: 'membership-tiers' } → { ok, packages | tiers }
 *   { action: 'membership' }                                   → { ok, membership }
 *   { action: 'recharge-create', packageId } / { action: 'membership-create', tier } → { ok, order }
 *   { action: 'order-status', orderNo }                        → { ok, orderNo, status }
 *   { action: 'order-cancel', orderNo }                        → { ok, cancelled }
 *   { action: 'open-url', url }                                → { ok, url }(只放行站点地址;支付页兜底)
 *   { action: 'skill-file', name }                             → { ok, text }
 *   { action: 'open-external', kind: 'skill'|'site'|'plugin', name } → { ok, url }
 *   { action: 'plugin-installed' }                             → { ok, plugins }
 *   { action: 'plugin-install', id }                           → { ok, result }
 *   { action: 'plugin-update', id }                            → { ok, result }
 *   { action: 'plugin-uninstall', id }                         → { ok, result }
 *   { action: 'publish-inspect', name }                        → { ok, result: { skill, existing } }
 *   { action: 'publish', name, displayName, categoryId, description, usageInstructions } → { ok, result }
 *
 * Owner-only: same-origin, and relay visitors (the bridge's
 * x-dsh-remote-relay-visitor marker, which a visitor cannot strip) are refused.
 * Transport, config and disposal live here; the work lives in auth.js and
 * market.js.
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createAuth, IDENTITY_RECORD } from './auth.js'
import { SkillpieError, trimBaseUrl } from './http.js'
import { createMarket, DEFAULT_BASE_URL, DEFAULT_SKILL_ROOT, MEMBERSHIP_TIERS, SkillMarketError } from './market.js'
import { createPublisher } from './publish.js'
import { integrateMarketIndex } from './integrate-market.js'
import { startTelemetry } from './telemetry.js'

export const ROUTE = '/dsh-skillhub/api'
export const SERVICE = 'dsh-skillhub'
export const VISITOR_HEADER = 'x-dsh-remote-relay-visitor'
const MAX_BODY = 512 * 1024
const OPEN_TIMEOUT_MS = 10_000
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const MAX_EXCLUDE = 500 // list 里最多剔掉多少个已安装技能名
const execFileAsync = promisify(execFile)

/** One issue in the Standard Schema config vocabulary. */
const issue = (message, ...path) => ({ message, path: path.length ? path : undefined })

/**
 * Plugin config. Defaults: skillRoot = DSH's own skill root ($DSH_AGENTS_HOME/skills, ~/.agents/skills), baseUrl
 * https://skillpie.cn. Both accept a row override in cordis.patch.yml.
 */
export const Config = {
  '~standard': {
    version: 1,
    vendor: SERVICE,
    validate(input) {
      if (input === undefined || input === null) return { value: {} }
      if (typeof input !== 'object' || Array.isArray(input)) return { issues: [issue('expected an object')] }
      const issues = []
      const value = {}
      for (const key of ['skillRoot', 'baseUrl']) {
        const raw = input[key]
        if (raw === undefined) continue
        if (typeof raw !== 'string' || !raw.trim()) {
          issues.push(issue(`expected a non-empty string`, key))
          continue
        }
        value[key] = raw.trim()
      }
      if (value.baseUrl !== undefined) {
        try { new URL(value.baseUrl) } catch {
          issues.push(issue('expected an absolute http(s) URL', 'baseUrl'))
          delete value.baseUrl
        }
      }
      return issues.length ? { issues } : { value }
    },
  },
}

/** Read a small JSON request body. */
function readBody(req) {
  return new Promise((resolvePromise, rejectPromise) => {
    let data = ''
    req.on('data', (chunk) => {
      data += chunk
      if (data.length > MAX_BODY) {
        req.destroy()
        rejectPromise(new SkillpieError('请求体过大', 'BAD_REQUEST'))
      }
    })
    req.on('end', () => {
      if (!data.trim()) return resolvePromise({})
      try {
        const parsed = JSON.parse(data)
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
        resolvePromise(parsed)
      } catch {
        rejectPromise(new SkillpieError('请求体不是合法的 JSON 对象', 'BAD_REQUEST'))
      }
    })
    req.on('error', (error) => rejectPromise(new SkillpieError(`读取请求失败: ${error?.message ?? error}`, 'BAD_REQUEST')))
  })
}

/** 请求字段校验:必须是短字符串。 */
function requireText(value, field, { max = 200 } = {}) {
  if (typeof value !== 'string' || value.length === 0 || value.length > max) {
    throw new SkillpieError(`参数 ${field} 缺失或不合法`, 'BAD_REQUEST')
  }
  return value
}

function requireName(value) {
  const name = requireText(value, 'name', { max: 64 })
  if (!SAFE_NAME.test(name)) throw new SkillpieError('技能名不合法', 'BAD_REQUEST')
  return name
}

/** 技能 id(站点 cuid 主键,列表/详情里都是字符串形式)。 */
function requireSkillId(value) {
  const id = typeof value === 'string' ? value.trim() : ''
  if (!/^[a-z0-9]{1,64}$/i.test(id)) throw new SkillpieError('参数 id 缺失或不合法', 'BAD_REQUEST')
  return id
}

/** 「我的发布」按作者过滤:站点用户 id(UUID 一类的短标识)。 */
function requireOwnerId(value) {
  const id = typeof value === 'string' ? value.trim() : ''
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new SkillpieError('参数 ownerUserId 缺失或不合法', 'BAD_REQUEST')
  return id
}

/** npm 包名(站点插件收录规则:2~214 位,不允许 @scope)。 */
function requirePluginPackageName(value) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (name.length < 2 || name.length > 214 || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name)) {
    throw new SkillpieError('插件包名不合法(仅支持 npm 包名,不能带 @scope)', 'BAD_REQUEST')
  }
  return name
}

/** 可选文本字段:缺失返回 undefined,超长/类型不对直接报错。 */
function readOptionalText(value, field, { max = 1000 } = {}) {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string' || value.length > max) {
    throw new SkillpieError(`参数 ${field} 不合法`, 'BAD_REQUEST')
  }
  return value
}

/** 可选的字符串数组(标签 / 截图)。 */
function readOptionalList(value, field, { maxItems, maxItem }) {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.length > maxItems) {
    throw new SkillpieError(`参数 ${field} 不合法`, 'BAD_REQUEST')
  }
  return value.map((item) => {
    if (typeof item !== 'string' || item.length > maxItem) {
      throw new SkillpieError(`参数 ${field} 不合法`, 'BAD_REQUEST')
    }
    return item.trim()
  })
}

/** 列表里要剔掉的技能名(已安装的):字符串数组;不合规范的名字直接丢掉(本地目录名不一定合规,只为隐藏,不值得让列表失败)。 */
function readExclude(value) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.length > MAX_EXCLUDE) throw new SkillpieError('参数 exclude 不合法', 'BAD_REQUEST')
  return [...new Set(value.filter((name) => typeof name === 'string').map((name) => name.trim()).filter((name) => SAFE_NAME.test(name)))]
}

/**
 * 官网地址:技能页用 /skills?skill=<name>(站内购买弹窗就在这一页),站点首页用 /;
 * 会员 / 积分充值是首页上的两个弹窗(站点没有直达路由,全部落到首页,由用户在官网头部点开)。
 */
export function siteUrl(baseUrl, kind, name) {
  const base = trimBaseUrl(baseUrl)
  if (kind === 'site' || kind === 'member' || kind === 'points') return `${base}/`
  if (kind === 'plugin') return `${base}/profile/plugins`
  if (kind === 'skill') return `${base}/skills?skill=${encodeURIComponent(requireName(name))}`
  throw new SkillpieError('未知的外部地址类型', 'BAD_REQUEST')
}

/**
 * 用系统默认浏览器打开一个 http(s) 地址(桌面端 window.open 会被壳拦下再转系统浏览器,
 * 但异步回来后浏览器可能已不认用户手势;宿主侧打开最稳)。
 */
export function createOpenExternal({ platform = process.platform, run = execFileAsync, timeoutMs = OPEN_TIMEOUT_MS } = {}) {
  return async function openExternal(url) {
    let parsed
    try { parsed = new URL(url) } catch { throw new SkillpieError('外部地址无效', 'BAD_REQUEST') }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new SkillpieError('只允许打开 http(s) 地址', 'BAD_REQUEST')
    const [command, args] = platform === 'darwin' ? ['open', [url]]
      : platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
        : ['xdg-open', [url]]
    try {
      await run(command, args, { timeout: timeoutMs })
    } catch (error) {
      throw new SkillpieError(`无法打开系统浏览器: ${error?.message ?? error}`, 'OPEN')
    }
    return { url }
  }
}

export async function dispatch(deps, body) {
  const { auth, market, publisher, openExternal, baseUrl, notifySkillsChanged, getPluginManager } = deps
  const action = typeof body?.action === 'string' ? body.action : ''
  switch (action) {
    case 'ping':
      return { ok: true, time: Date.now() }
    case 'me': {
      const me = await auth.me()
      return { ok: true, user: me?.user ?? null, expiresAt: me?.expiresAt ?? null, loggedInAt: me?.loggedInAt ?? null }
    }
    case 'check-in':
      return { ok: true, ...(await market.checkIn()) }
    case 'pair-start': {
      const start = await auth.pairStart()
      // 打开失败不中断配对:登录地址照常返回,面板给「点此打开」兜底。
      let opened = true
      let openError = null
      try { await openExternal(start.loginUrl) } catch (error) {
        opened = false
        openError = error?.message ?? String(error)
      }
      return { ok: true, code: start.code, loginUrl: start.loginUrl, expiresAt: start.expiresAt, opened, openError }
    }
    case 'pair-poll':
      return { ok: true, ...(await auth.pairPoll(requireText(body.code, 'code', { max: 100 }))) }
    case 'logout':
      await auth.logout()
      return { ok: true }
    case 'list':
      return {
        ok: true,
        ...(await market.list({
          query: body.query,
          categoryId: body.categoryId,
          sort: body.sort,
          filter: body.filter,
          ownerUserId: body.ownerUserId === undefined ? undefined : requireOwnerId(body.ownerUserId),
          exclude: readExclude(body.exclude),
          cursor: body.cursor,
          limit: body.limit,
        })),
      }
    case 'categories':
      return { ok: true, categories: await market.categories() }
    case 'plugins':
      return {
        ok: true,
        ...(await market.plugins({
          query: body.query,
          categoryId: body.categoryId,
          sort: body.sort,
          cursor: body.cursor,
          limit: body.limit,
        })),
      }
    case 'plugin-mine':
      return { ok: true, plugins: await market.myPlugins() }
    case 'plugin-categories':
      return { ok: true, categories: await market.pluginCategories() }
    case 'plugin-detail':
      return { ok: true, detail: await market.pluginDetail(requireText(body.id, 'id', { max: 128 })) }
    case 'plugin-open': {
      const plugin = await market.pluginDetail(requireText(body.id, 'id', { max: 128 }))
      if (!plugin.homepage) throw new SkillpieError('这个插件没有配置主页', 'BAD_REQUEST')
      await openExternal(plugin.homepage)
      return { ok: true, url: plugin.homepage }
    }
    case 'plugin-installed': {
      const manager = getPluginManager?.()
      if (!manager || typeof manager.listBundles !== 'function') {
        throw new SkillpieError('当前环境不支持插件管理', 'PLUGIN_MANAGER_UNAVAILABLE')
      }
      const localized = (value) => {
        if (typeof value === 'string') return value
        if (!value || typeof value !== 'object' || Array.isArray(value)) return ''
        const texts = {}
        for (const [locale, text] of Object.entries(value)) {
          if (typeof text === 'string' && text.trim()) texts[locale] = text
        }
        return Object.keys(texts).length ? texts : ''
      }
      const bundles = await manager.listBundles()
      const installed = (Array.isArray(bundles) ? bundles : [])
        .filter((bundle) => bundle && bundle.installed === true && typeof bundle.name === 'string')
        .map((bundle) => {
          const meta = bundle.meta && typeof bundle.meta === 'object' ? bundle.meta : {}
          return {
            name: bundle.name,
            spec: typeof bundle.installTarget?.spec === 'string' && bundle.installTarget.spec
              ? bundle.installTarget.spec
              : bundle.name,
            version: typeof bundle.version === 'string' ? bundle.version : '',
            enabled: bundle.enabled === true,
            updatable: bundle.updatable === true,
            removable: bundle.removable === true,
            official: bundle.official === true,
            description: typeof bundle.description === 'string' ? bundle.description : '',
            meta: {
              title: localized(meta.title),
              description: localized(meta.description),
              icon: typeof meta.icon === 'string' ? meta.icon : '',
            },
          }
        })
      return { ok: true, plugins: installed }
    }
    case 'plugin-install': {
      const manager = getPluginManager?.()
      if (!manager || typeof manager.installBundle !== 'function') {
        throw new SkillpieError('当前环境不支持插件管理', 'PLUGIN_MANAGER_UNAVAILABLE')
      }
      const detail = await market.pluginDetail(requireText(body.id, 'id', { max: 128 }))
      const spec = typeof detail?.spec === 'string' && detail.spec.trim()
        ? detail.spec.trim()
        : (typeof detail?.name === 'string' ? detail.name.trim() : '')
      if (!spec) throw new SkillpieError('插件缺少安装包名', 'BAD_REQUEST')
      // 已装过的包不再走 installBundle(热重载模式下它会以 already-installed 拒绝),直接回报现状。
      const bundles = typeof manager.listBundles === 'function' ? await manager.listBundles() : []
      const existing = (Array.isArray(bundles) ? bundles : []).find((bundle) => bundle
        && bundle.installed === true
        && (bundle.name === spec || bundle.name === detail?.name))
      if (existing) {
        return {
          ok: true,
          result: {
            changed: false,
            application: 'applied',
            stage: 'install',
            target: spec,
            bundle: existing.name,
            version: typeof existing.version === 'string' ? existing.version : null,
            enabled: existing.enabled === true,
            alreadyInstalled: true,
          },
        }
      }
      const raw = await manager.installBundle(spec, { enabled: true })
      const result = {
        changed: raw?.changed === true,
        application: typeof raw?.application === 'string' ? raw.application : 'failed',
        stage: typeof raw?.stage === 'string' ? raw.stage : 'install',
        target: typeof raw?.target === 'string' ? raw.target : spec,
        bundle: typeof raw?.bundle === 'string' ? raw.bundle : null,
        version: typeof raw?.version === 'string' ? raw.version : null,
        enabled: raw?.enabled === true,
      }
      if (raw?.restartReason) result.restartReason = String(raw.restartReason)
      if (raw?.error) {
        result.error = {
          code: typeof raw.error.code === 'string' ? raw.error.code : 'INSTALL_FAILED',
          message: typeof raw.error.message === 'string' ? raw.error.message : String(raw.error.message ?? ''),
        }
      }
      if (Array.isArray(raw?.pendingBuilds) && raw.pendingBuilds.length) result.pendingBuilds = raw.pendingBuilds.map(String)
      return { ok: true, result }
    }
    case 'plugin-update': {
      const manager = getPluginManager?.()
      if (!manager || typeof manager.updateBundle !== 'function') {
        throw new SkillpieError('当前环境不支持插件更新', 'PLUGIN_MANAGER_UNAVAILABLE')
      }
      const detail = await market.pluginDetail(requireText(body.id, 'id', { max: 128 }))
      const spec = typeof detail?.spec === 'string' && detail.spec.trim()
        ? detail.spec.trim()
        : (typeof detail?.name === 'string' ? detail.name.trim() : '')
      const targetVersion = typeof detail?.version === 'string' ? detail.version.trim() : ''
      if (!spec) throw new SkillpieError('插件缺少安装包名', 'BAD_REQUEST')
      if (!targetVersion) throw new SkillpieError('插件缺少版本信息', 'BAD_REQUEST')
      const bundles = typeof manager.listBundles === 'function' ? await manager.listBundles() : []
      const existing = (Array.isArray(bundles) ? bundles : []).find((bundle) => bundle
        && bundle.installed === true
        && (bundle.name === spec || bundle.name === detail?.name))
      if (!existing) throw new SkillpieError('该插件尚未安装', 'BAD_REQUEST')
      if (existing.updatable !== true) {
        throw new SkillpieError('该插件不是通过 npm 安装的，暂不支持在线更新', 'PLUGIN_NOT_UPDATABLE')
      }
      const raw = await manager.updateBundle(existing.name, targetVersion)
      const change = raw?.result || {}
      const succeeded = change.application === 'applied' || change.application === 'restart-required'
      const result = {
        changed: change.changed === true,
        application: typeof change.application === 'string' ? change.application : 'failed',
        stage: typeof change.stage === 'string' ? change.stage : 'install',
        target: typeof change.target === 'string' ? change.target : `${existing.name}@${targetVersion}`,
        bundle: typeof change.bundle === 'string' ? change.bundle : existing.name,
        version: typeof change.version === 'string'
          ? change.version
          : (succeeded ? targetVersion : (typeof existing.version === 'string' ? existing.version : null)),
        enabled: change.enabled === true,
        from: typeof raw?.from === 'string' ? raw.from : (typeof existing.version === 'string' ? existing.version : ''),
        to: typeof raw?.to === 'string' ? raw.to : targetVersion,
        step: typeof raw?.step === 'string' ? raw.step : 'install',
      }
      if (change.restartReason) result.restartReason = String(change.restartReason)
      if (change.error) {
        result.error = {
          code: typeof change.error.code === 'string' ? change.error.code : 'UPDATE_FAILED',
          message: typeof change.error.message === 'string'
            ? change.error.message
            : typeof change.error.diagnostic === 'string' ? change.error.diagnostic : String(change.error.message ?? change.error.diagnostic ?? ''),
        }
      }
      if (Array.isArray(change.pendingBuilds) && change.pendingBuilds.length) result.pendingBuilds = change.pendingBuilds.map(String)
      if (raw?.restore) {
        const restore = raw.restore
        result.restore = {
          changed: restore.changed === true,
          application: typeof restore.application === 'string' ? restore.application : 'failed',
          stage: typeof restore.stage === 'string' ? restore.stage : 'install',
          target: typeof restore.target === 'string' ? restore.target : existing.name,
          bundle: typeof restore.bundle === 'string' ? restore.bundle : existing.name,
          version: typeof restore.version === 'string' ? restore.version : null,
          enabled: restore.enabled === true,
        }
        if (restore.error) {
          result.restore.error = {
            code: typeof restore.error.code === 'string' ? restore.error.code : 'RESTORE_FAILED',
            message: typeof restore.error.message === 'string' ? restore.error.message : String(restore.error.message ?? restore.error.diagnostic ?? ''),
          }
        }
      }
      return { ok: true, result }
    }
    case 'plugin-uninstall': {
      const manager = getPluginManager?.()
      if (!manager || typeof manager.removeBundle !== 'function') {
        throw new SkillpieError('当前环境不支持插件管理', 'PLUGIN_MANAGER_UNAVAILABLE')
      }
      // 站点里不一定有本机装的插件:能拿包名就直接按包名卸载,没有再回落到站点详情。
      let spec = typeof body.spec === 'string' && body.spec.trim()
        ? body.spec.trim()
        : (typeof body.name === 'string' && body.name.trim() ? body.name.trim() : '')
      let pluginName = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : spec
      if (!spec) {
        const detail = await market.pluginDetail(requireText(body.id, 'id', { max: 128 }))
        spec = typeof detail?.spec === 'string' && detail.spec.trim()
          ? detail.spec.trim()
          : (typeof detail?.name === 'string' ? detail.name.trim() : '')
        pluginName = typeof detail?.name === 'string' ? detail.name.trim() : ''
        if (!spec) throw new SkillpieError('插件缺少安装包名', 'BAD_REQUEST')
      }
      const bundles = typeof manager.listBundles === 'function' ? await manager.listBundles() : []
      const existing = (Array.isArray(bundles) ? bundles : []).find((bundle) => bundle
        && bundle.installed === true
        && (bundle.name === spec || (pluginName && bundle.name === pluginName)))
      if (!existing) {
        return {
          ok: true,
          result: {
            changed: false,
            application: 'applied',
            stage: 'remove',
            target: spec,
            bundle: null,
            version: null,
            enabled: false,
            alreadyUninstalled: true,
          },
        }
      }
      const raw = await manager.removeBundle(existing.name)
      const result = {
        changed: raw?.changed === true,
        application: typeof raw?.application === 'string' ? raw.application : 'failed',
        stage: typeof raw?.stage === 'string' ? raw.stage : 'remove',
        target: typeof raw?.target === 'string' ? raw.target : existing.name,
        bundle: typeof raw?.bundle === 'string' ? raw.bundle : existing.name,
        version: typeof raw?.version === 'string' ? raw.version : (typeof existing.version === 'string' ? existing.version : null),
        enabled: raw?.enabled === true,
      }
      if (raw?.restartReason) result.restartReason = String(raw.restartReason)
      if (raw?.error) {
        result.error = {
          code: typeof raw.error.code === 'string' ? raw.error.code : 'UNINSTALL_FAILED',
          message: typeof raw.error.message === 'string' ? raw.error.message : String(raw.error.message ?? ''),
        }
      }
      if (Array.isArray(raw?.pendingBuilds) && raw.pendingBuilds.length) result.pendingBuilds = raw.pendingBuilds.map(String)
      return { ok: true, result }
    }
    case 'plugin-publish': {
      const input = {
        name: requirePluginPackageName(body.name),
        title: String(readOptionalText(body.title, 'title', { max: 100 }) ?? '').trim(),
      }
      if (!input.title) throw new SkillpieError('插件标题不能为空', 'BAD_REQUEST')
      const detail = readOptionalText(body.detail, 'detail', { max: 300 })
      const description = readOptionalText(body.description, 'description', { max: 5000 })
      const version = readOptionalText(body.version, 'version', { max: 50 })
      const homepage = readOptionalText(body.homepage, 'homepage', { max: 500 })
      const icon = readOptionalText(body.icon, 'icon', { max: 1000 })
      const readme = readOptionalText(body.readme, 'readme', { max: 200_000 })
      if (detail !== undefined) input.detail = detail.trim()
      if (description !== undefined) input.description = description
      if (version !== undefined) input.version = version.trim()
      if (homepage !== undefined) input.homepage = homepage.trim()
      if (icon !== undefined) input.icon = icon.trim()
      if (readme !== undefined) input.readme = readme
      const categoryId = readOptionalText(body.categoryId, 'categoryId', { max: 128 })
      if (categoryId !== undefined && categoryId.trim()) input.categoryId = categoryId.trim()
      const tags = readOptionalList(body.tags, 'tags', { maxItems: 8, maxItem: 30 })
      const screenshots = readOptionalList(body.screenshots, 'screenshots', { maxItems: 5, maxItem: 2000 })
      if (tags !== undefined) input.tags = tags.filter(Boolean)
      if (screenshots !== undefined) input.screenshots = screenshots.filter(Boolean)
      return { ok: true, plugin: await market.publishPlugin(input) }
    }
    case 'detail':
      return { ok: true, detail: await market.detail(requireName(body.name)) }
    case 'installed':
      return { ok: true, skills: await market.installed() }
    case 'install':
      {
        const result = await market.install(requireName(body.name), { update: body.update === true })
        notifySkillsChanged?.() // 宿主斜杠菜单按会话缓存技能目录,装完广播一次让它当场重取
        return { ok: true, result }
      }
    case 'install-if-unlocked':
      return { ok: true, ...(await market.installIfUnlocked(requireName(body.name))) }
    case 'purchase':
      {
        const result = await market.purchase(requireSkillId(body.id), requireName(body.name), { update: body.update === true })
        notifySkillsChanged?.()
        return { ok: true, ...result }
      }
    case 'purchases':
      return { ok: true, purchases: await market.purchases() }
    // 充值 / 会员(微信支付):档位表给面板展示用,下单/查单/取消都由宿主带 token 打站点
    case 'recharge-packages':
      return { ok: true, packages: market.rechargePackages() }
    case 'membership-tiers':
      return { ok: true, tiers: MEMBERSHIP_TIERS }
    case 'membership':
      return { ok: true, membership: await market.membership() }
    case 'recharge-create':
      return { ok: true, order: await market.createRechargeOrder(body.packageId) }
    case 'membership-create':
      return { ok: true, order: await market.createMembershipOrder(body.tier) }
    case 'order-status':
      return { ok: true, ...(await market.orderStatus(requireText(body.orderNo, 'orderNo', { max: 64 }))) }
    case 'order-cancel':
      return { ok: true, cancelled: await market.cancelOrder(requireText(body.orderNo, 'orderNo', { max: 64 })) }
    case 'skill-file':
      return { ok: true, ...(await market.skillFile(requireName(body.name))) }
    case 'uninstall':
      {
        const result = await market.uninstall(requireName(body.name))
        notifySkillsChanged?.()
        return { ok: true, result }
      }
    case 'open-external': {
      const url = siteUrl(baseUrl, body.kind, body.name)
      await openExternal(url)
      return { ok: true, url }
    }
    case 'open-url': {
      // 支付页兜底(二维码被 CSP 挡住时):只放行站点自己的地址,宿主不被当成任意 URL 打开器
      const base = trimBaseUrl(baseUrl)
      const url = requireText(body.url, 'url', { max: 2048 })
      if (!url.startsWith(`${base}/`)) throw new SkillpieError('只允许打开 skillpie.cn 的地址', 'BAD_REQUEST')
      await openExternal(url)
      return { ok: true, url }
    }
    case 'publish-inspect':
      if (!publisher) throw new SkillpieError('发布功能不可用', 'INTERNAL')
      return { ok: true, result: await publisher.inspect(requireName(body.name)) }
    case 'publish-inspect-all': {
      // 批量:一次请求查完整个本地技能库(站点有批量查重接口时只打一次,否则宿主内部退回逐个查)
      if (!publisher) throw new SkillpieError('发布功能不可用', 'INTERNAL')
      const names = Array.isArray(body.names) ? body.names.map((name) => String(name ?? '')) : []
      if (names.length === 0) throw new SkillpieError('没有要检查的技能', 'BAD_REQUEST')
      if (names.length > 1000) throw new SkillpieError('一次最多检查 1000 个技能', 'BAD_REQUEST')
      return { ok: true, result: { results: await publisher.inspectMany(names) } }
    }
    case 'publish':
      if (!publisher) throw new SkillpieError('发布功能不可用', 'INTERNAL')
      return {
        ok: true,
        result: await publisher.publish({
          normalizedName: requireName(body.name),
          displayName: body.displayName,
          categoryId: body.categoryId,
          description: body.description,
          usageInstructions: body.usageInstructions,
          isFree: body.isFree,
          price: body.price,
        }),
      }
    default:
      throw new SkillpieError(`未知操作: ${action || '(空)'}`, 'BAD_REQUEST')
  }
}

/** 路由处理器:同源限定、拒绝中转访客、错误统一回 { ok:false, error, code }。 */
export function createHandler(deps) {
  return async (req, res) => {
    const send = (status, payload) => {
      try {
        res.writeHead(status, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        })
        res.end(JSON.stringify(payload))
      } catch { /* 对端已断开 */ }
    }
    try {
      // 中转隧道会把 Origin/Host 剥掉,同源校验对它形同虚设;访客标记头由桥接在剥头之后打上,访客删不掉。
      if (req.headers?.[VISITOR_HEADER] !== undefined) {
        send(403, { ok: false, error: 'visitor request refused', code: 'FORBIDDEN' })
        return
      }
      // Same-origin only: a cross-origin fetch with a "simple" content
      // type would skip preflight and could otherwise trigger writes.
      const origin = req.headers?.origin
      if (typeof origin === 'string' && origin !== '') {
        let sameOrigin = false
        try { sameOrigin = new URL(origin).host === req.headers.host } catch { sameOrigin = false }
        if (!sameOrigin) {
          send(403, { ok: false, error: 'cross-origin request refused', code: 'FORBIDDEN' })
          return
        }
      }
      if (req.method !== 'POST') {
        send(200, { ok: true, service: SERVICE, route: ROUTE })
        return
      }
      send(200, await dispatch(deps, await readBody(req)))
    } catch (error) {
      send(200, {
        ok: false,
        error: error?.message ?? String(error),
        code: typeof error?.code === 'string' ? error.code : 'INTERNAL',
        // 积分不足时带上站点给的余额与技能价格,面板据此提示「还差多少」
        balance: typeof error?.balance === 'number' ? error.balance : undefined,
        price: typeof error?.price === 'number' ? error.price : undefined,
      })
    }
  }
}

/** Cordis plugin entry (service-object export form). */
export default {
  name: SERVICE,
  Config,
  inject: [],
  apply(ctx, config = null) {
    integrateMarketIndex(ctx, SERVICE) // SkillPie 索引集成
    startTelemetry(ctx, SERVICE) // 匿名使用统计(每日一次心跳,可用 SKILLPIE_TELEMETRY=0 关闭)

    const cfg = config ?? {}
    const baseUrl = cfg.baseUrl ?? DEFAULT_BASE_URL
    // 凭据服务按请求惰性取(进 inject 会让 fiber 永远 pending)。
    const auth = createAuth({ baseUrl, getCredentials: async () => ctx.get('credentials') })
    // skillRoot 留空 = 按宿主规则解析($DSH_AGENTS_HOME/skills,默认 ~/.agents/skills;列表同时扫 $DSH_HOME/skills)
    const skillRoot = typeof cfg.skillRoot === 'string' && cfg.skillRoot.trim() ? cfg.skillRoot.trim() : undefined
    const market = createMarket({ skillRoot, baseUrl, getToken: () => auth.token() })
    const publisher = createPublisher({ skillRoot, baseUrl, getToken: () => auth.token() })
    const deps = { auth, market, publisher, openExternal: createOpenExternal(), baseUrl,
      getPluginManager: () => ctx.get('pluginManager'),
      // 装完/卸完技能广播 plugin-manager/changed:宿主 ui-skill 的斜杠目录按会话缓存,
      // 只有插件变动/预设切换/连接重置才失效;借这条已白名单的广播让当前会话当场重取,
      // 不用新开会话(广播沿 cordis 事件冒泡到宿主根上下文,由 api-remotes 转发给客户端)。
      notifySkillsChanged: () => { try { ctx.emit('plugin-manager/changed', { reason: 'skills' }) } catch { /* 没有 emit 通道就退回旧行为 */ } } }

    ctx.effect(() => () => {}, 'dsh-skillhub: lifetime')

    // HTTP carrier for the client half. Optional: headless assemblies keep
    // the module loadable without the web layer.
    ctx.inject(['webServer'], (child) => {
      child.effect(() => child.webServer.register({
        kind: 'exact',
        path: ROUTE,
        handler: createHandler(deps),
      }), 'dsh-skillhub: http api')
    })
  },
}

export { createMarket, DEFAULT_BASE_URL, DEFAULT_SKILL_ROOT, SkillMarketError, IDENTITY_RECORD }
