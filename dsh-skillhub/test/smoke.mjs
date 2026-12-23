/**
 * 冒烟:桩 webServer + 真实 http 服务器,把插件默认导出 apply 进去,从线上把
 * /dsh-skillhub/api 过一遍;再单测 open-external(不真开浏览器)与 Config 校验。
 *
 * 不依赖 DSH 进程、不连外网:上游 skillpie.cn 用同一台 http 服务器上的 /fake 前缀顶替,
 * 技能根用临时目录,凭据用假服务。跑完要能自然退出(不留定时器/句柄)。
 *
 * Run: node test/smoke.mjs
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import plugin, { ROUTE, SERVICE, VISITOR_HEADER, Config, siteUrl, createOpenExternal, dispatch } from '../lib/index.js'
import { IDENTITY_RECORD } from '../lib/auth.js'
import { fakeCredentials, makeToken, makeZip } from './helpers.mjs'

// 守门:跑完 4 秒还没退出,说明有定时器或句柄没清
const watchdog = setTimeout(() => {
  console.error('dsh-skillhub smoke: FAIL — 进程未退出(定时器/句柄泄漏)')
  process.exit(2)
}, 4000)
watchdog.unref()

/* ── 假上游:/fake 前缀,记录每次调用 ─────────────────────────────────── */
const upstream = { calls: [], listStatus: 200, upload: null, zip: makeZip([{ name: 'grill/SKILL.md', data: '---\nname: Grill\n---\n# Grill\n' }]) }
const TOKEN = makeToken(Date.now() + 86400_000)
function upstreamHandler(req, res) {
  const url = new URL(req.url, 'http://upstream')
  const chunks = []
  req.on('data', (chunk) => { chunks.push(chunk) })
  req.on('end', () => {
    const raw = Buffer.concat(chunks)
    const body = raw.length ? raw.toString('utf8') : null
    upstream.calls.push({ method: req.method, path: url.pathname, search: url.searchParams, headers: req.headers, body: body || null })
    const send = (status, payload, headers = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers })
      res.end(JSON.stringify(payload))
    }
    if (url.pathname === '/fake/api/skills') {
      if (upstream.listStatus !== 200) return send(upstream.listStatus, { message: 'upstream down' })
      return send(200, { skills: [{ id: '1', name: 'Grill', normalizedName: 'grill', description: '拷问方案', isFree: true, price: 0, downloadCount: 12, likeCount: 1, updatedAt: '2026-12-01T00:00:00.000Z' }], totalCount: 1, hasNextPage: false })
    }
    if (url.pathname === '/fake/api/categories') return send(200, { categories: [{ id: 'common', name: 'common', displayName: '通用技能' }] })
    if (url.pathname === '/fake/api/skills/by-normalized-name/grill/download-url') return send(200, { downloadUrl: '/fake/api/uploads/skills/grill.zip', downloadLimited: false })
    if (url.pathname === '/fake/api/skills/exists' && url.method === 'POST') return send(200, { skills: { grill: { id: '1', name: 'Grill', normalizedName: 'grill', ownerDisplayName: 'Jensen', ownerUserId: 'u1', versionNo: 2, isFree: true, price: null } } })
    if (url.pathname === '/fake/api/skills/by-normalized-name/grill') return send(200, { skill: { id: '1', name: 'Grill', normalizedName: 'grill', ownerDisplayName: 'Jensen', ownerUserId: 'u1', version: { versionNo: 2 } } })
    if (/^\/fake\/api\/skills\/by-normalized-name\/[^/]+$/.test(url.pathname)) return send(404, { message: 'Skill not found.' })
    if (url.pathname === '/fake/openapi/skills/upload') {
      upstream.upload = { headers: req.headers, raw, text: body }
      return send(200, { skill: { id: '9', name: 'Local Only', normalizedName: 'local-only' }, version: { id: 'v9', versionNo: 1 } })
    }
    if (url.pathname === '/fake/api/skills/by-normalized-name/diagram/download-url') return send(403, { message: '请先购买此技能后再下载' })
    if (url.pathname === '/fake/api/uploads/skills/grill.zip') {
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': String(upstream.zip.byteLength) })
      return res.end(upstream.zip)
    }
    if (url.pathname === '/fake/openapi/auth/start') return send(200, { loginCode: 'c-start', loginUrl: `http://127.0.0.1:${port}/fake/login?login_code=c-start`, expiresAt: new Date(Date.now() + 900_000).toISOString() })
    if (url.pathname === '/fake/openapi/auth/poll') {
      const code = url.searchParams.get('login_code')
      if (code === 'ok') return send(200, { status: 'authorized', accessToken: TOKEN, userId: 'u1' })
      return send(200, { status: code === 'c-start' ? 'pending' : 'expired' })
    }
    if (url.pathname === '/fake/api/user/me') {
      if (req.headers.authorization === `Bearer ${TOKEN}`) return send(200, { user: { id: 'u1', username: 'jensen', displayName: 'Jensen', email: 'secret@example.com', appKey: 'sk_secret', role: 'USER' } })
      return send(401, { message: 'Authentication required.' })
    }
    if (url.pathname === '/fake/api/user/me/purchases') return send(200, { purchases: [{ skillId: '2', skillName: 'Diagram', skillNormalizedName: 'diagram', price: 299 }], hasNextPage: false })
    send(404, { message: `no fake route for ${url.pathname}` })
  })
}

/* ── 桩 ctx / webServer ─────────────────────────────────────────────── */
function makeCtx(credentials) {
  const effects = []
  const registrations = new Map()
  const webServer = {
    register(spec) {
      if (registrations.has(spec.path)) throw new Error(`duplicate register ${spec.kind} ${spec.path}`)
      registrations.set(spec.path, spec)
      return () => registrations.delete(spec.path)
    },
  }
  const ctx = {
    emitted: [],
    emit(event, payload) { ctx.emitted.push({ event, payload }) },
    get(name) {
      if (name === 'credentials') return credentials
      if (name === 'webServer') return webServer
      return undefined // pluginManager / pluginMarket / settings 等一律「没有」
    },
    effect(fn, label) {
      const dispose = fn()
      effects.push({ dispose, label })
      return dispose
    },
    inject(deps, callback) {
      assert.deepEqual(deps, ['webServer'], '只允许注入 webServer')
      const child = Object.create(ctx)
      child.webServer = webServer
      return callback(child)
    },
  }
  return { ctx, effects, registrations }
}

/* ── 真实 http 服务器:插件路由 + /fake 上游 ─────────────────────────── */
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://local')
  try {
    const spec = registrations.get(url.pathname)
    if (spec && spec.kind === 'exact') return void spec.handler(req, res)
    if (url.pathname.startsWith('/fake/')) return void upstreamHandler(req, res)
    res.writeHead(404, { 'Content-Type': 'text/plain' })
    res.end('not found')
  } catch (error) {
    res.writeHead(500)
    res.end(String(error?.stack ?? error))
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
const origin = `http://127.0.0.1:${port}`

/** 用真实 http 请求打插件路由;agent:false 防止复用被服务端关掉的连接。 */
function call(method, path, { body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
    const req = http.request({ host: '127.0.0.1', port, method, path, agent: false, headers: { ...(payload ? { 'Content-Length': payload.byteLength } : {}), ...headers } }, (res) => {
      let data = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => { data += chunk })
      res.on('end', () => {
        let json = null
        try { json = JSON.parse(data) } catch { /* 非 JSON 原样返回 */ }
        resolve(json ? { status: res.statusCode, json } : { status: res.statusCode, text: data })
      })
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}
const post = (body, headers) => call('POST', ROUTE, { body, headers })

/* ── apply 插件 ─────────────────────────────────────────────────────── */
const credentials = fakeCredentials()
const { ctx, effects, registrations } = makeCtx(credentials)
const skillRoot = await mkdtemp(join(tmpdir(), 'dsh-skillhub-smoke-'))
try {
  plugin.apply(ctx, { baseUrl: `${origin}/fake`, skillRoot })
  assert.equal(plugin.name, SERVICE)
  assert.equal(ROUTE, '/dsh-skillhub/api')
  assert.ok(registrations.has(ROUTE), '路由注册到 webServer')
  assert.ok(effects.some((item) => /索引集成/.test(item.label)), '索引集成挂在 effect 上')
  assert.ok(effects.some((item) => /http api/.test(item.label)), 'http 路由挂在 effect 上')

  // 探活与门禁
  assert.deepEqual(await call('GET', ROUTE), { status: 200, json: { ok: true, service: SERVICE, route: ROUTE } })
  assert.deepEqual(await post({ action: 'ping' }, { origin: 'http://evil.example' }), { status: 403, json: { ok: false, error: 'cross-origin request refused', code: 'FORBIDDEN' } })
  assert.deepEqual(await post({ action: 'ping' }, { [VISITOR_HEADER]: '1', origin }), { status: 403, json: { ok: false, error: 'visitor request refused', code: 'FORBIDDEN' } })
  assert.equal((await post('{bad json')).json.code, 'BAD_REQUEST')
  assert.equal((await post('[1,2]')).json.code, 'BAD_REQUEST')
  // 超限请求体:服务端直接掐断连接(不回包),客户端拿到 socket 错误
  await assert.rejects(post('x'.repeat(600 * 1024)), (error) => /ECONNRESET|EPIPE|socket hang up/.test(error.message))
  const unknown = await post({ action: 'nope' })
  assert.deepEqual(unknown, { status: 200, json: { ok: false, error: '未知操作: nope', code: 'BAD_REQUEST' } })
  const ping = await post({ action: 'ping' }, { origin })
  assert.equal(ping.json.ok, true, '同源 Origin 放行')
  assert.equal(typeof ping.json.time, 'number')

  // 浏览:参数透传到上游
  assert.deepEqual(await post({ action: 'me' }), { status: 200, json: { ok: true, user: null, expiresAt: null, loggedInAt: null } })
  const list = await post({ action: 'list', query: 'grill', sort: 'downloads' })
  assert.equal(list.json.ok, true)
  assert.equal(list.json.skills[0].normalizedName, 'grill')
  assert.equal(list.json.totalCount, 1)
  const listCall = upstream.calls.find((item) => item.path === '/fake/api/skills')
  assert.equal(listCall.search.get('query'), 'grill')
  assert.equal(listCall.search.get('sortBy'), 'downloads')
  assert.equal(listCall.headers.authorization, undefined, '未登录不带身份')
  // 「我的发布」把作者交给站点过滤;剔掉已安装是宿主取回后做的,不发给站点
  const mine = await post({ action: 'list', ownerUserId: 'u1', exclude: ['grill'] })
  assert.equal(mine.json.ok, true)
  const mineCall = upstream.calls.filter((item) => item.path === '/fake/api/skills').at(-1)
  assert.equal(mineCall.search.get('ownerUserId'), 'u1')
  assert.equal(mineCall.search.get('exclude'), null, '剔除在宿主侧做,不发给站点')
  assert.deepEqual(mine.json.skills, [], '已安装的 Grill 被剔掉')
  assert.equal((await post({ action: 'list', ownerUserId: 'u1; drop' })).json.code, 'BAD_REQUEST', '作者 id 只认安全字符')
  assert.equal((await post({ action: 'list', exclude: 'grill' })).json.code, 'BAD_REQUEST', 'exclude 必须是数组')
  assert.equal((await post({ action: 'list', exclude: ['../x', 'grill'] })).json.skills.length, 0, '不合规的名字直接忽略,剩下的照常剔')
  assert.equal((await post({ action: 'categories' })).json.categories[0].displayName, '通用技能')
  assert.equal((await post({ action: 'detail', name: '../etc' })).json.code, 'BAD_REQUEST')
  assert.equal((await post({ action: 'purchases' })).json.code, 'UNAUTHORIZED', '未登录不给购买列表')

  // 上游故障:统一成 { ok:false, code }
  upstream.listStatus = 503
  const broken = await post({ action: 'list' })
  assert.equal(broken.json.ok, false)
  assert.equal(broken.json.code, 'UPSTREAM')
  assert.match(broken.json.error, /upstream down/)
  upstream.listStatus = 200

  // 安装(免费技能,未登录)
  const installed = await post({ action: 'install', name: 'grill' })
  assert.equal(installed.json.ok, true, JSON.stringify(installed.json))
  assert.equal(installed.json.result.status, 'installed')
  assert.equal(installed.json.result.path, join(skillRoot, 'grill'))
  assert.equal(await readFile(join(skillRoot, 'grill', 'SKILL.md'), 'utf8'), '---\nname: Grill\n---\n# Grill\n')
  assert.deepEqual(ctx.emitted.at(-1), { event: 'plugin-manager/changed', payload: { reason: 'skills' } }, '装完广播让宿主斜杠目录当场失效')
  const again = await post({ action: 'install', name: 'grill' })
  assert.equal(again.json.result.status, 'already-installed')
  const installedList = await post({ action: 'installed' })
  assert.deepEqual(installedList.json.skills.map((skill) => [skill.normalizedName, skill.managed]), [['grill', true]])
  const file = await post({ action: 'skill-file', name: 'grill' })
  assert.equal(file.json.text, '---\nname: Grill\n---\n# Grill\n')
  const paid = await post({ action: 'install-if-unlocked', name: 'diagram' })
  assert.deepEqual(paid.json, { ok: true, installed: false, reason: 'login' })

  // 配对登录:poll 未授权 → 过期;授权 → 落凭据 → me / purchases 带身份
  assert.deepEqual((await post({ action: 'pair-poll', code: 'gone' })).json, { ok: true, status: 'expired' })
  assert.deepEqual((await post({ action: 'pair-poll', code: 'c-start' })).json, { ok: true, status: 'pending' })
  assert.equal(credentials.records.has(IDENTITY_RECORD), false)
  const authorized = await post({ action: 'pair-poll', code: 'ok' })
  assert.equal(authorized.json.status, 'authorized')
  assert.equal(authorized.json.user.username, 'jensen')
  assert.doesNotMatch(JSON.stringify(authorized.json), /appKey|secret@|\.sig/, 'token / appKey / 邮箱不下发到面板')
  assert.equal(credentials.records.get(IDENTITY_RECORD).payload.accessToken, TOKEN)
  const me = await post({ action: 'me' })
  assert.equal(me.json.user.username, 'jensen')
  assert.equal(me.json.expiresAt, JSON.parse(Buffer.from(TOKEN.split('.')[0], 'base64url').toString()).exp * 1000)
  const purchases = await post({ action: 'purchases' })
  assert.deepEqual(purchases.json.purchases.map((item) => item.normalizedName), ['diagram'])
  assert.ok(upstream.calls.filter((item) => item.path === '/fake/api/user/me/purchases').every((item) => item.headers.authorization === `Bearer ${TOKEN}`))
  const paidAfterLogin = await post({ action: 'install-if-unlocked', name: 'diagram' })
  assert.equal(paidAfterLogin.json.installed, false)
  assert.equal(paidAfterLogin.json.reason, 'purchase', '登录了但没买 → 面板弹解锁确认')
  assert.deepEqual(await post({ action: 'logout' }), { status: 200, json: { ok: true } })
  assert.equal(credentials.records.has(IDENTITY_RECORD), false)
  assert.equal((await post({ action: 'me' })).json.user, null)

  // 卸载技能:目录删除、不再出现在已安装列表;不存在 / 非法名给稳定错误码
  const removed = await post({ action: 'uninstall', name: 'grill' })
  assert.deepEqual(removed.json, { ok: true, result: { normalizedName: 'grill', path: join(skillRoot, 'grill') } }, JSON.stringify(removed.json))
  assert.equal(existsSync(join(skillRoot, 'grill')), false)
  assert.deepEqual((await post({ action: 'installed' })).json.skills, [])
  assert.deepEqual((await post({ action: 'uninstall', name: 'grill' })).json, { ok: false, error: '尚未安装: grill', code: 'NOT_FOUND' })
  assert.equal((await post({ action: 'uninstall', name: '../grill' })).json.code, 'BAD_REQUEST')

  // 发布技能:技能派已存在 → 校验不通过(不上传);本地专有 → 未登录拒绝,登录后打包上传(multipart、带令牌)
  await mkdir(join(skillRoot, 'local-only'))
  await writeFile(join(skillRoot, 'local-only', 'SKILL.md'), '---\nname: local-only\ndescription: 本地专有技能\n---\n# Local\n')
  await writeFile(join(skillRoot, 'local-only', '.env'), 'SECRET=1\n')
  const uploadCalls = () => upstream.calls.filter((item) => item.path === '/fake/openapi/skills/upload')
  const existsInspect = await post({ action: 'publish-inspect', name: 'diagram' })
  assert.equal(existsInspect.json.code, 'NOT_FOUND', '本地没有的技能目录')
  await post({ action: 'install', name: 'grill' })
  const taken = await post({ action: 'publish-inspect', name: 'grill' })
  assert.equal(taken.json.ok, true, JSON.stringify(taken.json))
  assert.deepEqual(taken.json.result.existing, { name: 'Grill', ownerDisplayName: 'Jensen', ownerUserId: 'u1', versionNo: 2 })
  assert.equal(taken.json.result.skill.slug, 'grill')
  const ready = await post({ action: 'publish-inspect', name: 'local-only' })
  assert.equal(ready.json.result.existing, null)
  assert.equal(ready.json.result.skill.files, 1, '.env 不进包')
  assert.deepEqual(ready.json.result.skill.excluded, ['.env'])
  assert.equal((await post({ action: 'publish', name: 'local-only' })).json.code, 'UNAUTHORIZED', '未登录不能发布')
  assert.equal(uploadCalls().length, 0)
  // 批量检查:整个本地库一次请求查完(站点批量接口),结果按目录名索引,单个失败不影响其它
  const all = await post({ action: 'publish-inspect-all', names: ['grill', 'local-only', 'diagram'] })
  assert.equal(all.json.ok, true, JSON.stringify(all.json))
  assert.deepEqual(all.json.result.results.grill.existing, { name: 'Grill', ownerDisplayName: 'Jensen', ownerUserId: 'u1', versionNo: 2 })
  assert.equal(all.json.result.results['local-only'].existing, null)
  assert.equal(all.json.result.results.diagram.error.code, 'NOT_FOUND')
  assert.equal(upstream.calls.filter((item) => item.path === '/fake/api/skills/exists').length, 1, '只打一次批量接口')
  assert.equal((await post({ action: 'publish-inspect-all', names: [] })).json.code, 'BAD_REQUEST')
  assert.equal((await post({ action: 'pair-poll', code: 'ok' })).json.status, 'authorized')
  const blocked = await post({ action: 'publish', name: 'grill' })
  assert.equal(blocked.json.code, 'SKILL_EXISTS')
  assert.match(blocked.json.error, /已在技能派上架\(Jensen 发布的 v2\)/)
  assert.equal(uploadCalls().length, 0, '已存在不上传')
  const published = await post({ action: 'publish', name: 'local-only', displayName: '本地专有', categoryId: 'common', description: '', usageInstructions: '按需使用' })
  assert.equal(published.json.ok, true, JSON.stringify(published.json))
  assert.deepEqual(published.json.result.skill, { id: '9', name: 'Local Only', normalizedName: 'local-only' }, '以站点返回为准')
  assert.equal(published.json.result.version.versionNo, 1)
  assert.equal(uploadCalls().length, 1)
  assert.match(uploadCalls()[0].headers['content-type'], /^multipart\/form-data; boundary=/)
  assert.equal(uploadCalls()[0].headers.authorization, `Bearer ${TOKEN}`)
  const uploadText = upstream.upload.text
  for (const part of ['name="file"; filename="local-only.zip"', 'Content-Type: application/zip', 'name="normalizedName"\r\n\r\nlocal-only', 'name="categoryId"\r\n\r\ncommon', 'name="description"\r\n\r\n本地专有技能', 'name="usageInstructions"\r\n\r\n按需使用', 'name="skillMd"\r\n\r\n---\r\nname: local-only']) {
    assert.ok(uploadText.includes(part), `上传表单缺少 ${JSON.stringify(part)}`)
  }
  assert.doesNotMatch(uploadText, /SECRET=/, '敏感文件内容不能进包')
  const zipStart = upstream.upload.raw.indexOf(Buffer.from('PK\u0003\u0004'))
  const zipEnd = upstream.upload.raw.indexOf(Buffer.from('PK\u0005\u0006'))
  assert.ok(zipStart > 0 && zipEnd > zipStart, '文件段是一个完整的 zip(本地头…中央目录结束记录)')
  assert.equal((await post({ action: 'publish', name: '../local-only' })).json.code, 'BAD_REQUEST')

  // 索引集成在「没有 pluginManager」的环境里只是空转,不报错
  await new Promise((resolve) => setTimeout(resolve, 30))

  // 卸载: disposers 清掉路由与定时器
  for (const item of [...effects].reverse()) item.dispose()
  assert.equal(registrations.size, 0, '卸载后路由撤掉')
  assert.equal((await post({ action: 'ping' })).status, 404)
  assert.equal((await call('GET', '/fake/api/categories')).status, 200, '上游桩与插件路由互不影响')
} finally {
  await rm(skillRoot, { recursive: true, force: true })
  await new Promise((resolve) => server.close(resolve))
}
assert.equal(existsSync(skillRoot), false)

/* ── open-external / siteUrl / Config:不开浏览器 ─────────────────────── */
{
  const runs = []
  const open = createOpenExternal({ platform: 'darwin', run: async (command, args, options) => { runs.push({ command, args, options }) } })
  const deps = { auth: {}, market: {}, openExternal: open, baseUrl: 'https://skillpie.cn/' }
  assert.deepEqual(await dispatch(deps, { action: 'open-external', kind: 'skill', name: 'grill' }), { ok: true, url: 'https://skillpie.cn/skills?skill=grill' })
  assert.equal(runs[0].command, 'open')
  assert.deepEqual(runs[0].args, ['https://skillpie.cn/skills?skill=grill'])
  assert.equal(runs[0].options.timeout, 10_000)
  assert.deepEqual(await dispatch(deps, { action: 'open-external', kind: 'site' }), { ok: true, url: 'https://skillpie.cn/' })
  assert.equal(siteUrl('https://skillpie.cn', 'skill', 'a.b-c_d'), 'https://skillpie.cn/skills?skill=a.b-c_d', '技能名原样进 query')
  assert.equal(siteUrl('https://skillpie.cn', 'plugin'), 'https://skillpie.cn/profile/plugins', '发布插件落到个人中心的插件页')
  const pluginRuns = []
  assert.deepEqual(
    await dispatch({ auth: {}, market: {}, baseUrl: 'https://skillpie.cn', openExternal: async (url) => { pluginRuns.push(url) } }, { action: 'open-external', kind: 'plugin' }),
    { ok: true, url: 'https://skillpie.cn/profile/plugins' },
  )
  assert.deepEqual(pluginRuns, ['https://skillpie.cn/profile/plugins'])
  assert.throws(() => siteUrl('https://skillpie.cn', 'skill', 'a b'), (error) => error.code === 'BAD_REQUEST', '带空格等非法字符的技能名不开站')
  assert.equal((await dispatch(deps, { action: 'open-external', kind: 'evil' }).catch((error) => error)).code, 'BAD_REQUEST')
  assert.equal((await dispatch(deps, { action: 'open-external', kind: 'skill', name: '../x' }).catch((error) => error)).code, 'BAD_REQUEST')
  assert.equal(runs.length, 2, '地址不合法时不会去开浏览器')
  // open-url(支付页兜底):只放行站点自己的地址,宿主不被当成任意 URL 打开器
  assert.deepEqual(await dispatch(deps, { action: 'open-url', url: 'https://skillpie.cn/api/payments/pay?orderNo=RC1' }), { ok: true, url: 'https://skillpie.cn/api/payments/pay?orderNo=RC1' })
  assert.deepEqual(runs.at(-1).args, ['https://skillpie.cn/api/payments/pay?orderNo=RC1'])
  for (const bad of ['https://evil.example/pay', 'https://skillpie.cn.evil.example/', 'https://skillpie.cn@evil.example/', 'http://skillpie.cn/', 'javascript:alert(1)', '', 42]) {
    assert.equal((await dispatch(deps, { action: 'open-url', url: bad }).catch((error) => error)).code, 'BAD_REQUEST', `非站点地址不开:${bad}`)
  }
  assert.equal(runs.length, 3, '非站点地址不会去开浏览器')
  assert.equal((await dispatch(deps, { action: 'publish', name: 'grill' }).catch((error) => error)).code, 'INTERNAL', '没有 publisher 依赖时给稳定错误码')
  assert.equal((await dispatch(deps, { action: 'publish-inspect', name: 'grill' }).catch((error) => error)).code, 'INTERNAL')
  const win = createOpenExternal({ platform: 'win32', run: async (command, args) => { runs.push({ command, args }) } })
  await win('https://skillpie.cn/')
  assert.deepEqual(runs.at(-1), { command: 'cmd', args: ['/c', 'start', '', 'https://skillpie.cn/'] })
  const linux = createOpenExternal({ platform: 'linux', run: async (command, args) => { runs.push({ command, args }) } })
  await linux('https://skillpie.cn/')
  assert.deepEqual(runs.at(-1), { command: 'xdg-open', args: ['https://skillpie.cn/'] })
  assert.equal((await open('file:///etc/passwd').catch((error) => error)).code, 'BAD_REQUEST', '只放行 http(s)')
  assert.equal((await open('not a url').catch((error) => error)).code, 'BAD_REQUEST')

  // 插件目录的本地状态:已安装列表只回 installed 的包;已装的包不重复调 installBundle
  let installedBundles = [
    { name: 'dsh-other', installed: true, version: '2.0.0', enabled: false, updatable: true },
    {
      name: '@acme/dsh-remote', installed: true, version: '1.2.0', enabled: true, updatable: true,
      removable: true, official: true, description: '远程控制插件',
      meta: {
        title: { en: 'Remote', zh: '远程控制' },
        description: { zh: '用浏览器远程访问这台机器' },
        icon: 'https://skillpie.cn/api/uploads/icon.png',
      },
      installTarget: { spec: '@acme/dsh-remote' },
    },
    { name: 'not-installed', installed: false, version: '1.0.0', enabled: false, updatable: false },
  ]
  const installCalls = []
  const removeCalls = []
  const updateCalls = []
  const pluginManager = {
    listBundles: async () => installedBundles,
    installBundle: async (spec, options) => {
      installCalls.push({ spec, options })
      return { changed: true, application: 'applied', stage: 'install', target: spec, bundle: spec, version: '1.3.0', enabled: true }
    },
    removeBundle: async (name) => {
      removeCalls.push(name)
      installedBundles = installedBundles.filter((item) => item.name !== name)
      return { changed: true, application: 'applied', stage: 'remove', target: name, bundle: name, version: '1.3.0', enabled: false }
    },
    updateBundle: async (name, version) => {
      updateCalls.push({ name, version })
      return {
        from: '1.2.0',
        to: version,
        step: 'install',
        result: { changed: true, application: 'applied', stage: 'install', target: `${name}@${version}`, bundle: name, version, enabled: true },
      }
    },
  }
  const publishCalls = []
  const pluginDeps = {
    auth: {},
    baseUrl: 'https://skillpie.cn',
    market: {
      pluginDetail: async (id) => ({ id, name: '@acme/dsh-remote', spec: '@acme/dsh-remote', version: '1.3.0', title: '远程控制', isFeatured: true }),
      myPlugins: async () => [{ id: 'own-1', name: 'dsh-own', spec: 'dsh-own', version: '0.1.0', title: '我的插件', isFeatured: false }],
      publishPlugin: async (input) => {
        publishCalls.push(input)
        return { id: 'np', name: input.name, spec: input.name, title: input.title }
      },
    },
    openExternal: async () => {},
    getPluginManager: () => pluginManager,
  }
  assert.deepEqual(await dispatch(pluginDeps, { action: 'plugin-installed' }), {
    ok: true,
    plugins: [
      {
        name: 'dsh-other', spec: 'dsh-other', version: '2.0.0', enabled: false, updatable: true,
        removable: false, official: false, description: '', meta: { title: '', description: '', icon: '' },
      },
      {
        name: '@acme/dsh-remote', spec: '@acme/dsh-remote', version: '1.2.0', enabled: true, updatable: true,
        removable: true, official: true, description: '远程控制插件',
        meta: {
          title: { en: 'Remote', zh: '远程控制' },
          description: { zh: '用浏览器远程访问这台机器' },
          icon: 'https://skillpie.cn/api/uploads/icon.png',
        },
      },
    ],
  })
  const already = await dispatch(pluginDeps, { action: 'plugin-install', id: 'p1' })
  assert.equal(already.result.application, 'applied')
  assert.equal(already.result.alreadyInstalled, true, '已安装包直接回报现状')
  assert.equal(installCalls.length, 0)
  const updated = await dispatch(pluginDeps, { action: 'plugin-update', id: 'p1' })
  assert.equal(updated.ok, true)
  assert.equal(updated.result.application, 'applied')
  assert.equal(updated.result.from, '1.2.0')
  assert.equal(updated.result.to, '1.3.0')
  assert.equal(updated.result.version, '1.3.0')
  assert.deepEqual(updateCalls, [{ name: '@acme/dsh-remote', version: '1.3.0' }])
  assert.equal((await dispatch({ ...pluginDeps, getPluginManager: () => undefined }, { action: 'plugin-update', id: 'p1' }).catch((error) => error)).code, 'PLUGIN_MANAGER_UNAVAILABLE')
  installedBundles = []
  const installed = await dispatch(pluginDeps, { action: 'plugin-install', id: 'p1' })
  assert.equal(installed.result.application, 'applied')
  assert.equal(installed.result.alreadyInstalled, undefined)
  assert.equal(installed.result.version, '1.3.0')
  assert.deepEqual(installCalls, [{ spec: '@acme/dsh-remote', options: { enabled: true } }])
  const notInstalledRemove = await dispatch(pluginDeps, { action: 'plugin-uninstall', id: 'p1' })
  assert.equal(notInstalledRemove.result.alreadyUninstalled, true, '未安装包卸载直接回现状')
  assert.equal(removeCalls.length, 0)
  installedBundles = [{ name: '@acme/dsh-remote', installed: true, version: '1.3.0', enabled: true }]
  const removed = await dispatch(pluginDeps, { action: 'plugin-uninstall', id: 'p1' })
  assert.equal(removed.ok, true)
  assert.equal(removed.result.changed, true)
  assert.equal(removed.result.application, 'applied')
  assert.equal(removed.result.stage, 'remove')
  assert.deepEqual(removeCalls, ['@acme/dsh-remote'])
  // 站点目录里没有的本机插件:客户端直接带包名卸载,不再请求站点详情
  installedBundles = [{ name: 'local-only-plugin', installed: true, version: '0.1.0', enabled: true }]
  const localRemoved = await dispatch({
    ...pluginDeps,
    market: { pluginDetail: async () => { throw new Error('不应请求站点详情') } },
  }, { action: 'plugin-uninstall', name: 'local-only-plugin', spec: 'local-only-plugin' })
  assert.equal(localRemoved.ok, true)
  assert.equal(localRemoved.result.application, 'applied')
  assert.deepEqual(removeCalls, ['@acme/dsh-remote', 'local-only-plugin'])
  assert.equal((await dispatch({ ...pluginDeps, getPluginManager: () => undefined }, { action: 'plugin-uninstall', id: 'p1' }).catch((error) => error)).code, 'PLUGIN_MANAGER_UNAVAILABLE')
  assert.equal((await dispatch({ ...pluginDeps, getPluginManager: () => undefined }, { action: 'plugin-installed' }).catch((error) => error)).code, 'PLUGIN_MANAGER_UNAVAILABLE')
  // 插件端发布:校验包名/标题后透传到站点,不接受 @scope(站点按裸包收录)
  const published = await dispatch(pluginDeps, {
    action: 'plugin-publish', name: 'dsh-new-plugin', title: '新插件', detail: '一句话亮点',
    categoryId: 'office', tags: ['a', 'b'], screenshots: ['https://skillpie.cn/a.png'], readme: '# 说明',
  })
  assert.equal(published.ok, true)
  assert.equal(published.plugin.name, 'dsh-new-plugin')
  assert.deepEqual(publishCalls.at(-1), {
    name: 'dsh-new-plugin', title: '新插件', detail: '一句话亮点',
    readme: '# 说明', categoryId: 'office',
    tags: ['a', 'b'], screenshots: ['https://skillpie.cn/a.png'],
  })
  assert.equal((await dispatch(pluginDeps, { action: 'plugin-publish', name: '@scope/foo', title: 'x' }).catch((error) => error)).code, 'BAD_REQUEST')
  assert.equal((await dispatch(pluginDeps, { action: 'plugin-publish', name: 'dsh-ok', title: '' }).catch((error) => error)).code, 'BAD_REQUEST')
  assert.equal((await dispatch(pluginDeps, { action: 'plugin-publish', name: 'dsh-ok', title: 'x', tags: 'a' }).catch((error) => error)).code, 'BAD_REQUEST')
  assert.deepEqual(await dispatch(pluginDeps, { action: 'plugin-mine' }), {
    ok: true,
    plugins: [{ id: 'own-1', name: 'dsh-own', spec: 'dsh-own', version: '0.1.0', title: '我的插件', isFeatured: false }],
  })

  const failing = createOpenExternal({ platform: 'darwin', run: async () => { throw new Error('spawn open ENOENT') } })
  assert.equal((await failing('https://skillpie.cn/').catch((error) => error)).code, 'OPEN')

  // pair-start:打开浏览器失败不中断配对,地址照常返回给面板兜底
  const pairDeps = { auth: { pairStart: async () => ({ code: 'c', loginUrl: 'https://skillpie.cn/login?login_code=c', expiresAt: 'x' }) }, market: {}, openExternal: failing, baseUrl: 'https://skillpie.cn' }
  const started = await dispatch(pairDeps, { action: 'pair-start' })
  assert.deepEqual(started, { ok: true, code: 'c', loginUrl: 'https://skillpie.cn/login?login_code=c', expiresAt: 'x', opened: false, openError: '无法打开系统浏览器: spawn open ENOENT' })
  const opened = await dispatch({ ...pairDeps, openExternal: open }, { action: 'pair-start' })
  assert.equal(opened.opened, true)
  assert.equal(opened.openError, null)

  // Config:只认 skillRoot / baseUrl,去掉首尾空白,baseUrl 必须是 http(s) 绝对地址
  assert.deepEqual(Config['~standard'].validate(undefined), { value: {} })
  assert.deepEqual(Config['~standard'].validate({ baseUrl: ' https://skillpie.cn/ ', skillRoot: ' /tmp/skills ' }), { value: { baseUrl: 'https://skillpie.cn/', skillRoot: '/tmp/skills' } })
  assert.deepEqual(Config['~standard'].validate([]).issues[0].message, 'expected an object')
  assert.equal(Config['~standard'].validate({ baseUrl: 'nope' }).issues[0].path[0], 'baseUrl')
  assert.equal(Config['~standard'].validate({ skillRoot: '' }).issues[0].path[0], 'skillRoot')
}

clearTimeout(watchdog)
console.log('dsh-skillhub smoke: OK')
