/**
 * dsh-coupons 插件入口（宿主半）。
 * 面板是远端查券服务端（wecoup.skillpie.cn）的管理代理：所有动作转发给服务端，
 * 插件不持凭据、不轮询 iLink。机器人本体 24/7 跑在服务器上，桌面关机不影响。
 * 多租户：绑定（skillpie 微信登录 + ClawBot 扫码）在网页端 serverUrl/ 完成，
 * 面板展示全部已绑定 bot 的运行状态与管理操作。
 */
import { API_ROUTE, createApiHandler } from './api.js'
import { createRemoteClient } from './remote.js'

export const name = 'dsh-coupons'
export { API_ROUTE }

const issue = (message, ...path) => ({ message, path: path.length ? path : undefined })

export const DEFAULT_SERVER_URL = 'https://wecoup.skillpie.cn'

/** 配置：服务端地址 + Admin Token（服务器 systemd 里的 COUPONS_ADMIN_TOKEN）。 */
export const Config = {
  '~standard': {
    version: 1,
    vendor: 'dsh-coupons',
    validate(input) {
      const value = { serverUrl: DEFAULT_SERVER_URL, adminToken: '' }
      const issues = []
      if (input == null) return { value }
      if (typeof input !== 'object' || Array.isArray(input)) return { issues: [issue('配置必须是对象')] }
      if (input.serverUrl !== undefined) {
        if (typeof input.serverUrl !== 'string' || !/^https?:\/\/[^\s/]+$/.test(input.serverUrl)) {
          issues.push(issue('serverUrl 必须是 http(s) 地址，如 https://wecoup.skillpie.cn', 'serverUrl'))
        } else {
          value.serverUrl = input.serverUrl.replace(/\/+$/, '')
        }
      }
      if (input.adminToken !== undefined) {
        if (typeof input.adminToken !== 'string') {
          issues.push(issue('adminToken 必须是字符串', 'adminToken'))
        } else {
          value.adminToken = input.adminToken.trim()
        }
      }
      return issues.length ? { issues } : { value }
    },
  },
}

export function apply(ctx, rawConfig = null) {
  const cfg = rawConfig ?? {}
  const trace = (text) => console.error(`[dsh-coupons] ${text}`)
  const remote = createRemoteClient({
    baseUrl: cfg.serverUrl || DEFAULT_SERVER_URL,
    token: cfg.adminToken || '',
  })
  remote
    .ping()
    .then(() => trace(`已连接服务端 ${cfg.serverUrl || DEFAULT_SERVER_URL}`))
    .catch((error) => trace(`连接服务端失败（请在插件配置里检查 serverUrl / adminToken）：${error?.message ?? error}`))
  ctx.inject(['webServer'], (child) => {
    child.effect(
      () => child.get('webServer').register({ kind: 'exact', path: API_ROUTE, handler: createApiHandler(remote) }),
      'dsh-coupons: http api',
    )
  })
}

export default { name, Config, inject: [], apply }
