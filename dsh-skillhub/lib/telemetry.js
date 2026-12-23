// telemetry.js — SkillPie 插件匿名使用统计(可直接复制进任意 DSH 插件)。
//
// 目的:给 SkillPie 精选目录提供「安装量 / 日活 / 独立安装数」。DSH 插件页的「发现」tab 是
// 官方界面,索引源只是一份静态 JSON,页面曝光和点击安装第三方拿不到;能拿到的只有插件
// 自己上报的「这台机器装了且在运行」。参照社区 dshmarket 的做法:
//   - 每个 DSH 用户目录(~/.dsh)一个匿名随机 id(16 字节 hex),所有 SkillPie 插件共用,
//     不含主机名、用户名、路径等任何信息;
//   - 每个插件每个本地日最多 1 次 POST(插件激活 30 秒后首发,之后每 6 小时检查一次是否跨日);
//   - 载荷只有 5 个字段:安装 id、插件名、插件版本、宿主版本、平台;
//   - 尊重 DO_NOT_TRACK=1 与 SKILLPIE_TELEMETRY=0,CI / 测试环境默认不发;
//   - 尽力而为:超时 10 秒,失败静默,绝不影响插件功能、绝不抛错。
//
// 用法(宿主插件 lib/index.js 的 apply 里):
//   import { startTelemetry } from './telemetry.js'
//   apply(ctx) { startTelemetry(ctx, 'dsh-termbar') }
// 第二个参数是上报的插件名(npm 包名),插件版本从本包 package.json 读取。

import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** 心跳接收端(可用 SKILLPIE_TELEMETRY_URL 覆盖,仅供联调)。 */
export const TELEMETRY_URL = 'https://skillpie.cn/api/plugins/telemetry'
const TIMEOUT_MS = 10_000
const START_DELAY_MS = 30_000
const RECHECK_MS = 6 * 60 * 60 * 1000
const ID_PATTERN = /^[0-9a-f]{32}$/
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** 实际使用的接收地址:环境变量优先,但只接受 http(s) 地址。 */
export function telemetryUrl(env = process.env) {
  const configured = env.SKILLPIE_TELEMETRY_URL?.trim()
  if (!configured) return TELEMETRY_URL
  try {
    const url = new URL(configured)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : TELEMETRY_URL
  } catch {
    return TELEMETRY_URL
  }
}

/** DSH 用户目录:DSH_HOME 非空时优先,否则 ~/.dsh。 */
export function resolveDshHome(env = process.env, os = { homedir }) {
  const configured = env.DSH_HOME?.trim()
  return configured || join(os.homedir(), '.dsh')
}

/** 共享状态文件:安装 id、总开关与各插件最近一次上报的日期。 */
export function stateFile(env = process.env, os = { homedir }) {
  return join(resolveDshHome(env, os), 'skillpie-telemetry', 'state.json')
}

/** 不上报的原因;可以上报时返回 null。 */
export function suppressedBy(env = process.env, url = telemetryUrl(env)) {
  if (env.SKILLPIE_TELEMETRY === '0') return 'SKILLPIE_TELEMETRY=0'
  if (env.DO_NOT_TRACK === '1') return 'DO_NOT_TRACK=1'
  // 改了接收地址(联调/测试)时 CI 也照发,否则 CI 里永远验不到链路
  if (env.CI && url === TELEMETRY_URL) return 'CI'
  if (env.NODE_ENV === 'test' || env.VITEST) return 'test environment'
  return null
}

export function readState(file) {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    if (!raw || typeof raw !== 'object') return {}
    const state = {}
    if (typeof raw.id === 'string' && ID_PATTERN.test(raw.id)) state.id = raw.id
    if (raw.enabled === false) state.enabled = false
    if (raw.days && typeof raw.days === 'object' && !Array.isArray(raw.days)) {
      state.days = Object.fromEntries(Object.entries(raw.days).filter(([, day]) => typeof day === 'string' && DAY_PATTERN.test(day)))
    }
    return state
  } catch {
    return {}
  }
}

/** 原子写:先写临时文件再 rename,多个插件并发写也不会留下半截 JSON。 */
export async function writeState(file, state) {
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(state), 'utf8')
  await rename(tmp, file)
}

/** 本地日历日(YYYY-MM-DD)。 */
export function localDay(now = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** 从本文件所在目录向上(最多 4 层)找本包的 package.json,读包名与版本。 */
export function readPackageMeta(moduleUrl = import.meta.url) {
  let dir = dirname(fileURLToPath(moduleUrl))
  for (let level = 0; level < 4; level += 1) {
    try {
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
      if (pkg && typeof pkg === 'object') return { name: pkg.name, version: pkg.version }
    } catch {
      // 没有 package.json 就继续往上找
    }
    dir = dirname(dir)
  }
  return {}
}

/** 宿主(DSH)版本:宿主进程带 DSH_INSTALL_DIR 时读它的 package.json,拿不到就是 null。 */
export function hostVersion(env = process.env) {
  const dir = env.DSH_INSTALL_DIR?.trim()
  if (!dir) return null
  try {
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    return typeof pkg?.version === 'string' ? pkg.version : null
  } catch {
    return null
  }
}

/** 平台标识,如 darwin/arm64、win32/x64、linux/x64。 */
export function platformId() {
  return `${process.platform}/${process.arch}`
}

/**
 * 发送一次心跳。返回 { status, reason? }:sent / skipped(当日已发)/ suppressed(用户关闭或测试环境)/
 * disabled(总开关关闭)/ failed(网络或服务端拒绝)。只有服务端确认收下才记录「今日已发」。
 */
export async function sendHeartbeat({
  plugin,
  version,
  hostVersion: host = hostVersion(),
  platform = platformId(),
  now = new Date(),
  env = process.env,
  file = stateFile(env),
  fetchImpl = globalThis.fetch,
  idFactory = () => randomBytes(16).toString('hex'),
} = {}) {
  try {
    if (typeof plugin !== 'string' || !plugin) return { status: 'failed', reason: 'plugin is required' }
    const url = telemetryUrl(env)
    const reason = suppressedBy(env, url)
    if (reason) return { status: 'suppressed', reason }

    const state = readState(file)
    if (state.enabled === false) return { status: 'disabled' }
    const day = localDay(now)
    if (state.days?.[plugin] === day) return { status: 'skipped' }

    const id = state.id ?? idFactory()
    const payload = { id, plugin, version: version ?? '0.0.0' }
    if (typeof host === 'string' && host) payload.hostVersion = host
    if (platform) payload.platform = String(platform).slice(0, 32)

    if (typeof fetchImpl !== 'function') return { status: 'failed', reason: 'fetch unavailable' }
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response?.ok) return { status: 'failed', reason: `HTTP ${response?.status ?? '?'}` }

    await writeState(file, { ...state, id, days: { ...(state.days ?? {}), [plugin]: day } })
    return { status: 'sent' }
  } catch (error) {
    return { status: 'failed', reason: error instanceof Error ? error.message : String(error) }
  }
}

/** 总开关(预留给插件设置界面):写 false 后所有 SkillPie 插件都不再上报。 */
export async function setTelemetryEnabled(enabled, file = stateFile()) {
  const state = readState(file)
  await writeState(file, { ...state, enabled: Boolean(enabled) })
}

/**
 * 在插件激活期间启动心跳:delayMs 后首发,之后每 everyMs 检查一次跨日。
 * 定时器与清理挂在 ctx.effect 上,插件停用即停止;没有 ctx.effect(桩环境)时直接运行并返回清理函数。
 */
export function startTelemetry(ctx, plugin, options = {}) {
  const {
    delayMs = START_DELAY_MS,
    everyMs = RECHECK_MS,
    env = process.env,
    now = () => new Date(),
    send = sendHeartbeat,
    meta = readPackageMeta(),
  } = options
  const setup = () => {
    let stopped = false
    let timer
    const tick = () => {
      if (stopped) return
      Promise.resolve()
        .then(() => send({ plugin, version: meta.version, env, now: now() }))
        .catch(() => {})
      timer = setTimeout(tick, everyMs)
      timer.unref?.()
    }
    timer = setTimeout(tick, delayMs)
    timer.unref?.()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }
  try {
    if (typeof ctx?.effect === 'function') return ctx.effect(setup, `skillpie-telemetry:${plugin}`)
  } catch {
    // 宿主拒绝注册 effect 时退回直接运行
  }
  return setup()
}
