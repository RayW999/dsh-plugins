/**
 * 属主 HTTP 接口（宿主已把插件路由放在会话鉴权之后，只有属主能访问）。
 * POST /dsh-coupons/api  { action, ... } → { ok, ...}
 * 面板是远端多租户服务端的管理代理：绑定在网页端完成，这里只做监控/管理。
 */
export const API_ROUTE = '/dsh-coupons/api'
const MAX_BODY = 64 * 1024

function sameOrigin(req) {
  const origin = req.headers?.origin
  if (typeof origin !== 'string' || origin === '') return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let length = 0
    req.on('data', (chunk) => {
      chunks.push(chunk)
      length += chunk.length
      if (length > limit) {
        req.destroy()
        reject(new Error('请求体过大 / request body too large'))
      }
    })
    req.on('end', () => {
      const data = Buffer.concat(chunks).toString('utf8')
      if (!data.trim()) return resolve({})
      try {
        resolve(JSON.parse(data))
      } catch {
        reject(new Error('请求体不是合法 JSON / invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

const messageOf = (error) => String(error?.message ?? error)

export function createApiHandler(service) {
  return async function handle(req, res) {
    const send = (status, payload) => {
      if (res.writableEnded) return
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(payload))
    }
    try {
      if (!sameOrigin(req)) {
        send(403, { ok: false, error: 'cross-origin request refused' })
        return
      }
      if (req.method === 'GET') {
        send(200, { ok: true, service: 'dsh-coupons', route: API_ROUTE })
        return
      }
      if (req.method !== 'POST') {
        send(405, { ok: false, error: 'method not allowed' })
        return
      }
      const body = await readBody(req, MAX_BODY)
      const action = String(body?.action ?? '')
      const botId = String(body?.botId ?? '')
      let result
      switch (action) {
        case 'info':
          result = { bindUrl: service.bindUrl() }
          break
        case 'status':
          result = { status: await service.status() }
          break
        case 'me':
          result = { accounts: await service.me() }
          break
        case 'logout':
          result = { ok: await service.logout() }
          break
        case 'logs':
          result = { logs: await service.logs() }
          break
        case 'overview':
          if (!body?.userId) throw new Error('缺少 userId')
          result = await service.overview(String(body.userId))
          break
        case 'recommend':
          result = {
            items: await service.recommend({
              board: String(body?.board ?? ''),
              keyword: String(body?.keyword ?? ''),
            }),
          }
          break
        case 'search':
          if (!body?.userId) throw new Error('缺少 userId')
          if (!body?.keyword) throw new Error('请输入商品名，或粘贴商品链接 / 淘口令')
          result = {
            items: await service.search({
              userId: String(body.userId),
              keyword: String(body.keyword ?? '').trim(),
            }),
          }
          break
        case 'redeem/info':
          if (!body?.userId) throw new Error('缺少 userId')
          result = await service.redeemInfo(String(body.userId))
          break
        case 'redeem':
          if (!body?.userId) throw new Error('缺少 userId')
          result = await service.redeem({ userId: String(body.userId), points: body.points, displayName: body.displayName || '', username: body.username || '' })
          break
        case 'bot/unbind':
          if (!botId) throw new Error('缺少 botId')
          result = { status: await service.unbind(botId) }
          break
        case 'bot/welcome/resend':
          if (!botId) throw new Error('缺少 botId')
          result = { sent: await service.resendWelcome(botId) }
          break
        case 'bot/settings':
          if (!botId) throw new Error('缺少 botId')
          result = { status: await service.updateSettings(botId, body) }
          break
        default:
          send(400, { ok: false, error: `unknown action: ${action}` })
          return
      }
      send(200, { ok: true, ...result })
    } catch (error) {
      // 业务错误也走 200 + ok:false，面板直接展示 error 文案
      send(200, { ok: false, error: messageOf(error) })
    }
  }
}
