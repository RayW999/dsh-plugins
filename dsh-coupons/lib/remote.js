/**
 * 远端服务端客户端：面板动作全部转发到独立部署的查券服务端
 * （/Users/jensen/Projects/coupons，https://wecoup.skillpie.cn）。
 * 服务端是多租户形态：租户 = skillpie 账号，bot 凭证按 botId 存；
 * 扫码绑定在网页端（serverUrl/）完成，插件面板只做管理/监控。
 * 管理面路由：GET /api/status、GET /api/logs、POST /api/bots/<botId>/(unbind|settings|welcome/resend)。
 */
export function createRemoteClient({ baseUrl, token, fetchImpl = globalThis.fetch } = {}) {
  if (!baseUrl) throw new Error('缺少服务端地址 serverUrl')
  if (!token) throw new Error('缺少服务端访问令牌 adminToken')
  const base = String(baseUrl).replace(/\/+$/, '')
  const auth = { authorization: `Bearer ${token}` }

  async function call(path, { method = 'GET', body } = {}) {
    let res
    try {
      res = await fetchImpl(base + path, {
        method,
        headers: body ? { ...auth, 'content-type': 'application/json' } : auth,
        body: body ? JSON.stringify(body) : undefined,
      })
    } catch (error) {
      throw new Error(`连不上服务端 ${base}：${String(error?.cause?.message ?? error?.message ?? error)}`)
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `服务端返回 HTTP ${res.status}`)
    }
    return data
  }

  return {
    /** 连通性探测：成功返回 { ok: true }，失败抛错。 */
    async ping() {
      await call('/api/status')
      return { ok: true }
    },
    /** 绑定页地址（网页端完成 skillpie 登录 + 扫码绑定）。 */
    bindUrl() {
      return base + '/'
    },
    status() {
      return call('/api/status').then((data) => data.status)
    },
    me() {
      return call('/api/me').then((data) => data.accounts ?? [])
    },
    logout() {
      return call('/api/auth/logout', { method: 'POST', body: {} }).then(() => true)
    },
    logs() {
      return call('/api/logs').then((data) => data.logs)
    },
    overview(userId) {
      return call(`/api/admin/overview?userId=${encodeURIComponent(userId)}`)
    },
    redeemInfo(userId) {
      return call(`/api/admin/redeem?userId=${encodeURIComponent(userId)}`)
    },
    recommend({ board = '', keyword = '' } = {}) {
      const params = new URLSearchParams()
      if (board) params.set('board', board)
      if (keyword) params.set('keyword', keyword)
      const suffix = params.toString() ? `?${params.toString()}` : ''
      return call(`/api/admin/recommend${suffix}`).then((data) => data.items ?? [])
    },
    search({ userId, keyword } = {}) {
      return call('/api/admin/search', { method: 'POST', body: { userId, keyword } }).then((data) => data.items ?? [])
    },
    redeem(body) {
      return call('/api/admin/redeem', { method: 'POST', body })
    },
    unbind(botId) {
      return call(`/api/bots/${encodeURIComponent(botId)}/unbind`, { method: 'POST', body: {} }).then((data) => data.status)
    },
    resendWelcome(botId) {
      return call(`/api/bots/${encodeURIComponent(botId)}/welcome/resend`, { method: 'POST', body: {} }).then((data) => data.result ?? { ok: true })
    },
    updateSettings(botId, body) {
      return call(`/api/bots/${encodeURIComponent(botId)}/settings`, { method: 'POST', body }).then((data) => data.status)
    },
  }
}
