/**
 * dsh-skillhub host 半单元测试:不连网、不碰 ~/.agents,上游用假 fetch,技能根用临时目录。
 *
 * 覆盖:http 错误码映射、配对登录(凭据落盘 / 过期 / 服务端拒绝)、列表与筛选、
 * 详情(付费未安装不下发正文)、购买列表缓存、下载地址错误码翻译、安装落盘与原子更新、
 * install-if-unlocked 三种 reason、已安装目录扫描、SKILL.md 读取、卸载(只删技能目录/软链只删链接)、zip 安全(路径穿越等)。
 *
 * Run: node --test test/market.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMarket, installArchive, DEFAULT_BASE_URL, DEFAULT_SKILL_ROOT, SIDECAR_FILE, STAGING_DIR } from '../lib/market.js'
import { createPublisher } from '../lib/publish.js'
import { createAuth, tokenExpiry, IDENTITY_RECORD } from '../lib/auth.js'
import { statusToCode, pickMessage, requestJson, resolveAbsoluteUrl, trimBaseUrl } from '../lib/http.js'
import { fakeCredentials, fakeUpstream, jsonResponse, makeToken, makeZip } from './helpers.mjs'

const SKILL_ROW = {
  id: '1', name: 'Grill', normalizedName: 'grill', categoryId: 'common', category: '通用技能', description: '拷问方案直到共识',
  isFeatured: true, isFree: true, price: 0, downloadCount: 1234, likeCount: 5, updatedAt: '2026-12-01T00:00:00.000Z',
  author: '林春成', ownerDisplayName: '林春成', ownerUserId: 'u1',
}

/* ── http ────────────────────────────────────────────────────────────── */
test('http: 状态码映射、文案提取、网络失败、相对地址', async () => {
  assert.equal(statusToCode(401), 'UNAUTHORIZED')
  assert.equal(statusToCode(402), 'INSUFFICIENT_BALANCE')
  assert.equal(statusToCode(403), 'FORBIDDEN')
  assert.equal(statusToCode(404), 'NOT_FOUND')
  assert.equal(statusToCode(429), 'RATE_LIMITED')
  assert.equal(statusToCode(500), 'UPSTREAM')
  assert.equal(pickMessage({ message: ' 请先登录 ' }, 'x'), '请先登录')
  assert.equal(pickMessage({ error: 'bad' }, 'x'), 'bad')
  assert.equal(pickMessage('plain text', 'x'), 'plain text')
  assert.equal(pickMessage({}, 'x'), 'x')
  assert.equal(trimBaseUrl('https://skillpie.cn/'), 'https://skillpie.cn')
  assert.equal(resolveAbsoluteUrl('https://skillpie.cn', '/api/uploads/skills/a.zip'), 'https://skillpie.cn/api/uploads/skills/a.zip')
  assert.equal(resolveAbsoluteUrl('https://skillpie.cn', 'https://cdn.skillpie.cn/a.zip'), 'https://cdn.skillpie.cn/a.zip')

  const { fetchImpl, calls } = fakeUpstream({
    'GET /ok': jsonResponse(200, '{"a":1}'),
    'GET /denied': jsonResponse(403, { message: '请先购买此技能后再下载' }),
    'POST /echo': (call) => jsonResponse(200, { received: call.body, auth: call.headers.authorization ?? null }),
  })
  assert.deepEqual(await requestJson(fetchImpl, 'https://x/ok'), { a: 1 })
  await assert.rejects(requestJson(fetchImpl, 'https://x/denied'), (error) => error.code === 'FORBIDDEN' && error.message === '请先购买此技能后再下载' && error.status === 403)
  const echoed = await requestJson(fetchImpl, 'https://x/echo', { method: 'POST', token: 'tok', body: { a: 1 } })
  assert.deepEqual(echoed, { received: { a: 1 }, auth: 'Bearer tok' })
  assert.equal(calls.at(-1).headers['content-type'], 'application/json')
  await assert.rejects(requestJson(async () => { throw new Error('ECONNREFUSED') }, 'https://x/ok'), (error) => error.code === 'NETWORK' && /ECONNREFUSED/.test(error.message))
})

/* ── auth ────────────────────────────────────────────────────────────── */
test('auth: 配对登录全流程、凭据落盘、过期与服务端拒绝', async () => {
  const token = makeToken(Date.now() + 180 * 86400_000)
  assert.equal(tokenExpiry(token), Math.floor((Date.now() + 180 * 86400_000) / 1000) * 1000)
  assert.equal(tokenExpiry('garbage'), null)
  assert.equal(tokenExpiry(undefined), null)

  const routes = {
    'POST /openapi/auth/start': jsonResponse(200, { loginCode: 'c1', loginUrl: 'https://skillpie.cn/login?login_code=c1', expiresAt: '2026-12-15T01:00:00.000Z' }),
    'GET /openapi/auth/poll': (call) => {
      const code = call.search.get('login_code')
      if (code === 'c2') return jsonResponse(200, { status: 'authorized', accessToken: token, userId: 'u1' })
      if (code === 'gone') return jsonResponse(200, { status: 'expired' })
      return jsonResponse(200, { status: 'pending' })
    },
    'GET /api/user/me': (call) => (call.headers.authorization === `Bearer ${token}`
      ? jsonResponse(200, { user: { id: 'u1', username: 'jensen', displayName: 'Jensen', email: 'secret@example.com', appKey: 'sk_secret', role: 'USER', skillPoints: 10, memberLevel: 'GOLD', lastCheckInDate: '2026-12-16T08:00:00.000Z' } })
      : jsonResponse(401, { message: 'Authentication required.' })),
  }
  const upstream = fakeUpstream(routes)
  const credentials = fakeCredentials()
  const auth = createAuth({ fetchImpl: upstream.fetchImpl, getCredentials: async () => credentials })

  assert.equal(await auth.token(), null, '未登录没有 token')
  assert.equal(await auth.me(), null, '未登录 me 为 null 且不打接口')
  assert.equal(upstream.calls.length, 0)

  const started = await auth.pairStart()
  assert.deepEqual(started, { code: 'c1', loginUrl: 'https://skillpie.cn/login?login_code=c1', expiresAt: '2026-12-15T01:00:00.000Z' })
  assert.equal(upstream.calls[0].method, 'POST')
  assert.deepEqual(await auth.pairPoll('c1'), { status: 'pending' })
  assert.deepEqual(await auth.pairPoll('gone'), { status: 'expired' })
  assert.equal(credentials.records.has(IDENTITY_RECORD), false, '未授权不落盘')

  const authorized = await auth.pairPoll('c2')
  assert.equal(authorized.status, 'authorized')
  assert.equal(authorized.user.username, 'jensen')
  assert.equal(authorized.user.memberLevel, 'GOLD')
  assert.doesNotMatch(JSON.stringify(authorized), /appKey|secret@|\.sig/, 'token、appKey、邮箱不下发')
  const record = credentials.records.get(IDENTITY_RECORD)
  assert.equal(record.kind, 'grant')
  assert.equal(record.payload.accessToken, token)
  assert.equal(record.payload.userId, 'u1')
  assert.equal(record.payload.expiresAt, tokenExpiry(token))
  assert.ok(record.payload.loggedInAt)
  assert.equal(await auth.token(), token)
  const me = await auth.me()
  assert.equal(me.user.id, 'u1')
  assert.equal(me.user.lastCheckInDate, '2026-12-16T08:00:00.000Z', 'me 带签到日期,面板据此判断今日是否已签到')
  assert.equal(me.expiresAt, tokenExpiry(token))
  assert.ok(upstream.calls.filter((call) => call.path === '/api/user/me').every((call) => call.headers.authorization === `Bearer ${token}`), 'me 一律带 Bearer')

  // 服务端不再承认这个 token(改密/注销):本地登录态清掉
  const revoked = fakeUpstream({ 'GET /api/user/me': jsonResponse(200, { user: null }) })
  const stale = createAuth({ fetchImpl: revoked.fetchImpl, getCredentials: async () => credentials })
  assert.equal(await stale.me(), null)
  assert.equal(credentials.records.has(IDENTITY_RECORD), false)

  // 过期 token 视同未登录
  // 过期时间以落盘为准;没落盘就从 token 里的 exp 解出来
  const stalePayload = { accessToken: makeToken(Date.now() - 1000) }
  const expired = createAuth({ fetchImpl: revoked.fetchImpl, getCredentials: async () => fakeCredentials({ [IDENTITY_RECORD]: { kind: 'grant', payload: { ...stalePayload, expiresAt: tokenExpiry(stalePayload.accessToken) } } }) })
  assert.equal(await expired.token(), null)
  assert.equal(await expired.me(), null)
  const undated = createAuth({ fetchImpl: revoked.fetchImpl, getCredentials: async () => fakeCredentials({ [IDENTITY_RECORD]: { kind: 'grant', payload: stalePayload } }) })
  assert.equal(await undated.token(), null, '没记过期时间也能从 token 解出 exp')
  const callsBefore = revoked.calls.length
  assert.equal(await undated.me(), null)
  assert.equal(revoked.calls.length, callsBefore, '过期不发请求')

  // 重新登录后退出
  credentials.records.set(IDENTITY_RECORD, { kind: 'grant', payload: { accessToken: token } })
  assert.deepEqual(await auth.logout(), { ok: true })
  assert.equal(credentials.records.has(IDENTITY_RECORD), false)

  // loginUrl 被指到别的站点:拒绝(宿主要拿它去打开系统浏览器)
  const hostile = createAuth({ fetchImpl: fakeUpstream({ 'POST /openapi/auth/start': jsonResponse(200, { loginCode: 'c', loginUrl: 'https://evil.example/login?login_code=c' }) }).fetchImpl })
  await assert.rejects(hostile.pairStart(), (error) => error.code === 'UPSTREAM' && /配对登录地址异常/.test(error.message))
  // 凭据服务不可用:保存时明确报错
  const noStore = createAuth({ fetchImpl: upstream.fetchImpl, getCredentials: async () => null })
  await assert.rejects(noStore.pairPoll('c2'), (error) => error.code === 'STORAGE')
})

/* ── list / categories / detail ──────────────────────────────────────── */
test('list: 字段映射、参数透传、免费/付费筛选、翻页', async () => {
  const page = (skills, hasNextPage, nextCursor) => jsonResponse(200, { skills, totalCount: 100, hasNextPage, nextCursor })
  const { fetchImpl, calls } = fakeUpstream({
    'GET /api/skills': (call) => {
      if (call.search.get('cursor') === 'p2') return page([{ ...SKILL_ROW, id: '4', name: 'Dbmate', normalizedName: 'dbmate', isFree: true }, { ...SKILL_ROW, id: '5', name: 'Nacos', normalizedName: 'nacos', isFree: true }], false, null)
      return page([{ ...SKILL_ROW, ownerAvatarUrl: '/uploads/avatars/u1.png' }, { ...SKILL_ROW, id: '2', name: 'Diagram', normalizedName: 'diagram', isFree: false, price: 299, isFeatured: false, ownerAvatarUrl: 'javascript:alert(1)' }, { id: '3', ownerAvatarUrl: 'https://cdn.skillpie.cn/a.png' }], true, 'p2')
    },
  })
  const market = createMarket({ fetchImpl, skillRoot: join(tmpdir(), 'dsh-skillhub-test-none'), baseUrl: 'https://skillpie.cn/' })
  const first = await market.list({ query: ' grill ', categoryId: 'common', sort: 'downloads', limit: 5 })
  const search = calls[0].search
  assert.equal(search.get('query'), 'grill')
  assert.equal(search.get('categoryId'), 'common')
  assert.equal(search.get('sortBy'), 'downloads')
  assert.equal(search.get('limit'), '5')
  assert.equal(calls[0].headers.authorization, undefined, '未登录不带 Bearer')
  assert.equal(first.totalCount, 100)
  assert.equal(first.nextCursor, 'p2')
  assert.equal(first.skills.length, 3)
  const [grill, diagram, sparse] = first.skills
  assert.equal(grill.isFree, true)
  assert.equal(grill.price, 0)
  assert.equal(grill.isFeatured, true)
  assert.equal(grill.categoryId, 'common')
  assert.equal(grill.ownerAvatarUrl, 'https://skillpie.cn/uploads/avatars/u1.png', '站内相对头像补全成绝对地址')
  assert.equal(diagram.price, 299)
  assert.equal(diagram.isFeatured, false)
  assert.equal(diagram.ownerAvatarUrl, null, '非 http(s) 的头像地址丢弃')
  assert.equal(sparse.isFree, true, '缺字段回退为免费')
  assert.equal(sparse.ownerAvatarUrl, 'https://cdn.skillpie.cn/a.png', '已是绝对地址的头像原样透传')
  assert.equal(sparse.downloadCount, 0)
  assert.equal(sparse.name, '')
  const second = await market.list({ cursor: 'p2' })
  assert.equal(calls[1].search.get('cursor'), 'p2')
  assert.equal(calls[1].search.get('sortBy'), 'comprehensive', '未知排序回退综合')
  assert.equal(second.nextCursor, null)
  assert.equal(second.skills.length, 2)

  calls.length = 0
  const paid = await market.list({ filter: 'paid' })
  assert.equal(calls[0].search.get('sortBy'), 'premium', '付费筛选走站点付费专区')
  assert.equal(calls.length, 1)
  calls.length = 0
  const free = await market.list({ filter: 'free', limit: 3 })
  assert.equal(calls.length, 2, '免费筛选凑不满一页会继续翻页')
  assert.ok(free.skills.every((skill) => skill.isFree))
  assert.equal(free.skills.length, 4, '两页里的免费技能:2 + 2')
  assert.equal(free.nextCursor, null)

  const categories = createMarket({ fetchImpl: fakeUpstream({ 'GET /api/categories': jsonResponse(200, { categories: [{ id: 'common', name: 'common', displayName: '通用技能', skillCount: 1200 }, { id: '', name: 'x' }, { id: 'effeciency', name: 'effeciency' }, { id: 'bad', name: 'bad', skillCount: 'many' }] }) }).fetchImpl })
  assert.deepEqual(await categories.categories(), [
    { id: 'common', name: 'common', displayName: '通用技能', skillCount: 1200 },
    { id: 'effeciency', name: 'effeciency', displayName: 'effeciency', skillCount: null },
    { id: 'bad', name: 'bad', displayName: 'bad', skillCount: null },
  ])
})

test('list: 「我的发布」把作者交给站点(ownerUserId);exclude 取回后剔掉已安装、不足一页接着翻,不发给站点', async () => {
  const row = (id, name, isFree = true) => ({ ...SKILL_ROW, id, name, normalizedName: name.toLowerCase(), isFree, price: isFree ? 0 : 299, isFeatured: false })
  const { fetchImpl, calls } = fakeUpstream({
    'GET /api/skills': (call) => (call.search.get('cursor') === 'p2'
      ? jsonResponse(200, { skills: [row('4', 'Nacos'), row('5', 'Redis')], totalCount: 100, hasNextPage: false, nextCursor: null })
      : jsonResponse(200, { skills: [row('1', 'Grill'), row('2', 'Diagram', false), row('3', 'Dbmate')], totalCount: 100, hasNextPage: true, nextCursor: 'p2' })),
  })
  const market = createMarket({ fetchImpl, skillRoot: join(tmpdir(), 'dsh-skillhub-test-none'), baseUrl: 'https://skillpie.cn/' })
  const names = (result) => result.skills.map((skill) => skill.normalizedName)

  // 平时(不剔、不筛免费):只取一页;不足一页也把 nextCursor 原样交出去,由客户端接着翻
  let result = await market.list({ limit: 5 })
  assert.equal(calls.length, 1)
  assert.deepEqual(names(result), ['grill', 'diagram', 'dbmate'])
  assert.equal(result.nextCursor, 'p2')
  assert.equal(result.totalCount, 100)

  // 「我的发布」:只把这个作者交给站点过滤
  calls.length = 0
  result = await market.list({ ownerUserId: ' u1 ', limit: 5 })
  assert.equal(calls[0].search.get('ownerUserId'), 'u1')
  assert.equal(calls[0].search.get('exclude'), null, '剔掉已安装是本地做的,不发给站点')
  assert.deepEqual(names(result), ['grill', 'diagram', 'dbmate'], '「我的发布」不剔已安装')
  calls.length = 0
  await market.list({ ownerUserId: '   ', limit: 5 })
  assert.equal(calls[0].search.has('ownerUserId'), false, '空的作者 id 不带参数')

  // 剔掉已安装:这一页剩得不足一页就接着翻,直到凑满或翻完
  calls.length = 0
  result = await market.list({ exclude: ['grill', 'grill', '', 42, null, 'not-installed'], limit: 5 })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].search.get('cursor'), null)
  assert.equal(calls[1].search.get('cursor'), 'p2')
  assert.deepEqual(names(result), ['diagram', 'dbmate', 'nacos', 'redis'])
  assert.equal(result.nextCursor, null, '翻完了')
  calls.length = 0
  result = await market.list({ exclude: ['grill'], limit: 2 })
  assert.equal(calls.length, 1, '凑满一页就停')
  assert.deepEqual(names(result), ['diagram', 'dbmate'])
  assert.equal(result.nextCursor, 'p2', '游标留给下一次')
  calls.length = 0
  result = await market.list({ exclude: ['dbmate'], filter: 'free', limit: 5 })
  assert.equal(calls.length, 2)
  assert.deepEqual(names(result), ['grill', 'nacos', 'redis'], '免费筛选与剔除一起算')
})
test('plugins: 精选/非精选都透传,作者与头像按新字段回退', async () => {
  const { fetchImpl, calls } = fakeUpstream({
    'GET /api/plugins': jsonResponse(200, {
      plugins: [
        { id: 'p1', name: 'dsh-a', title: 'A', isFeatured: true, author: '站点作者', ownerDisplayName: '账号名', ownerAvatarUrl: '/uploads/avatars/a.png', icon: '/uploads/plugins/a.svg' },
        { id: 'p2', name: 'dsh-b', title: 'B', isFeatured: false, ownerDisplayName: '账号作者', owner: { displayName: '关联作者', avatarUrl: 'https://cdn.skillpie.cn/b.png' } },
        { id: 'p3', name: 'dsh-c', title: 'C' },
      ],
      hasNextPage: false,
    }),
  })
  const market = createMarket({ fetchImpl, skillRoot: join(tmpdir(), 'dsh-skillhub-test-none'), baseUrl: 'https://skillpie.cn/' })
  const result = await market.plugins({ limit: 24 })
  assert.equal(calls[0].search.get('limit'), '24')
  assert.equal(result.plugins.length, 3)
  const [first, second, third] = result.plugins
  assert.equal(first.isFeatured, true)
  assert.equal(first.author, '站点作者')
  assert.equal(first.ownerAvatarUrl, 'https://skillpie.cn/uploads/avatars/a.png', '站内相对头像补全成绝对地址')
  assert.equal(first.icon, 'https://skillpie.cn/uploads/plugins/a.svg')
  assert.equal(second.isFeatured, false, '非精选插件原样透传')
  assert.equal(second.author, '账号作者', '作者为空时回退账号名')
  assert.equal(second.ownerAvatarUrl, 'https://cdn.skillpie.cn/b.png', 'ownerAvatarUrl 缺失时回退关联 owner')
  assert.equal(third.isFeatured, true, '旧版站点接口缺字段时按精选处理')
})
test('detail: 付费未安装不下发正文,免费或已安装给全文', async () => {
  const paidRow = { ...SKILL_ROW, isFree: false, price: 299, skillMd: '# 付费全文', usageInstructions: '用法', version: { versionNo: 3, description: 'v3', author: 'a', packageSize: 2048, createdAt: '2026-12-01T00:00:00.000Z' } }
  const freeRow = { ...SKILL_ROW, skillMd: '# Grill', usageInstructions: '用法2' }
  const root = await mkdtemp(join(tmpdir(), 'dsh-skillhub-detail-'))
  try {
    const { fetchImpl, calls } = fakeUpstream({
      'GET /api/skills/by-normalized-name/diagram': jsonResponse(200, { skill: paidRow }),
      'GET /api/skills/by-normalized-name/grill': jsonResponse(200, { skill: freeRow }),
      'GET /api/skills/by-normalized-name/ghost': jsonResponse(404, { message: 'not found' }),
      // 生产详情接口没有顶层 description,只在 version.description 里
      'GET /api/skills/by-normalized-name/bare': jsonResponse(200, { skill: { ...freeRow, description: undefined, version: { description: '版本介绍' } } }),
    })
    const market = createMarket({ fetchImpl, skillRoot: root, getToken: async () => 'tok' })
    const paid = await market.detail('diagram')
    assert.equal(paid.skillMd, null)
    assert.equal(paid.usageInstructions, null)
    assert.equal(paid.installed, false)
    assert.equal(paid.price, 299)
    assert.deepEqual(paid.version, { versionNo: '3', description: 'v3', author: 'a', packageSize: 2048, createdAt: '2026-12-01T00:00:00.000Z' })
    assert.equal(calls[0].headers.authorization, 'Bearer tok')
    assert.equal((await market.detail('bare')).description, '版本介绍', '详情缺顶层 description 时回退到 version.description')
    const free = await market.detail('grill')
    assert.equal(free.skillMd, '# Grill')
    assert.equal(free.usageInstructions, '用法2')
    await mkdir(join(root, 'diagram'))
    await writeFile(join(root, 'diagram', 'SKILL.md'), '# 本机已有')
    assert.equal((await market.detail('diagram')).skillMd, '# 付费全文', '装到本机后给全文')
    await assert.rejects(market.detail('ghost'), (error) => error.code === 'NOT_FOUND')
    await assert.rejects(market.detail('../etc'), (error) => error.code === 'BAD_REQUEST')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

/* ── purchases / resolveDownload ─────────────────────────────────────── */
test('purchases: 未登录拒绝、分页合并、60s 缓存', async () => {
  const { fetchImpl, calls } = fakeUpstream({
    'GET /api/user/me/purchases': (call) => (call.search.get('cursor') === 'p2'
      ? jsonResponse(200, { purchases: [{ skillId: '2', skillName: 'Diagram', skillNormalizedName: 'diagram', price: 299, purchasedAt: '2026-12-01T00:00:00.000Z' }], hasNextPage: false })
      : jsonResponse(200, { purchases: [{ skillId: '1', skillName: 'Grill', skillNormalizedName: 'grill', price: 0 }], hasNextPage: true, nextCursor: 'p2' })),
  })
  let clock = 1_000_000
  const market = createMarket({ fetchImpl, skillRoot: tmpdir(), getToken: async () => null, now: () => clock })
  await assert.rejects(market.purchases(), (error) => error.code === 'UNAUTHORIZED')
  assert.equal(calls.length, 0)
  const logged = createMarket({ fetchImpl, skillRoot: tmpdir(), getToken: async () => 'tok', now: () => clock })
  const items = await logged.purchases()
  assert.deepEqual(items.map((item) => item.normalizedName), ['grill', 'diagram'])
  assert.equal(items[1].price, 299)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].search.get('limit'), '50')
  assert.ok(calls.every((call) => call.headers.authorization === 'Bearer tok'))
  await logged.purchases()
  assert.equal(calls.length, 2, '缓存期内不重取')
  clock += 61_000
  await logged.purchases()
  assert.equal(calls.length, 4, '缓存过期后重取')
})

test('resolveDownload: 401/403/配额翻译成稳定错误码,相对地址补全', async () => {
  const { fetchImpl } = fakeUpstream({
    'GET /api/skills/by-normalized-name/free/download-url': jsonResponse(200, { downloadUrl: '/api/uploads/skills/free.zip', downloadLimited: false }),
    'GET /api/skills/by-normalized-name/paid/download-url': jsonResponse(403, { message: '请先购买此技能后再下载' }),
    'GET /api/skills/by-normalized-name/anon/download-url': jsonResponse(401, { message: '请先登录后再下载付费技能' }),
    'GET /api/skills/by-normalized-name/capped/download-url': jsonResponse(200, { downloadLimited: true }),
    'GET /api/skills/by-normalized-name/broken/download-url': jsonResponse(200, {}),
  })
  const market = createMarket({ fetchImpl, skillRoot: tmpdir(), baseUrl: 'https://skillpie.cn' })
  assert.deepEqual(await market.resolveDownload('free'), { downloadUrl: 'https://skillpie.cn/api/uploads/skills/free.zip' })
  await assert.rejects(market.resolveDownload('paid'), (error) => error.code === 'NEED_PURCHASE' && error.message === '请先购买此技能后再下载')
  await assert.rejects(market.resolveDownload('anon'), (error) => error.code === 'UNAUTHORIZED')
  await assert.rejects(market.resolveDownload('capped'), (error) => error.code === 'DOWNLOAD_LIMITED')
  await assert.rejects(market.resolveDownload('broken'), (error) => error.code === 'UPSTREAM')
})

test('purchase: 积分解锁后直装;积分不足带余额;已购买不重复扣;未登录/令牌失效/规则错误各归其位', async () => {
  const token = makeToken(Date.now() + 86400_000)
  let purchased = false
  let balance = 8489
  let rejectAs = null // 'anonymous' | 'unknown'
  const zip = makeZip([{ name: 'SKILL.md', data: '---\nname: Paid\n---\n# Paid\n' }])
  const { fetchImpl, calls } = fakeUpstream({
    'GET /api/user/me/purchases': () => jsonResponse(200, { purchases: purchased ? [{ skillId: 'cmt1paid', skillName: 'Paid', skillNormalizedName: 'paid', price: 299, purchasedAt: 'x' }] : [], hasNextPage: false }),
    'POST /api/skills/cmt1paid/purchase': (call) => {
      if (rejectAs === 'anonymous') return jsonResponse(400, { error: 'Authentication required.' })
      if (rejectAs === 'unknown') return jsonResponse(500, { error: '购买失败: boom' })
      if (balance < 299) return jsonResponse(402, { error: `Insufficient skill points. Required: 299, Current: ${balance} (Cash: ${balance}, Bonus: 0)` })
      purchased = true
      balance -= 299
      return jsonResponse(200, { success: true, message: '购买成功' })
    },
    'GET /api/user/me': () => jsonResponse(200, { user: { id: 'u1', skillPoints: balance } }),
    'GET /api/skills/by-normalized-name/paid/download-url': () => purchased
      ? jsonResponse(200, { downloadUrl: '/api/uploads/skills/paid.zip', downloadLimited: false })
      : jsonResponse(403, { message: '请先购买此技能后再下载' }),
    'GET /api/uploads/skills/paid.zip': () => jsonResponse(200, zip, { 'content-length': String(zip.byteLength) }),
  })
  const root = await mkdtemp(join(tmpdir(), 'dsh-skillhub-purchase-'))
  try {
    // 未登录
    const anonymous = createMarket({ fetchImpl, skillRoot: root, getToken: async () => null })
    await assert.rejects(anonymous.purchase('cmt1paid', 'paid'), (error) => error.code === 'UNAUTHORIZED')
    // 非法 id / 非法名:不碰网络
    const before = calls.length
    const market = createMarket({ fetchImpl, skillRoot: root, baseUrl: 'https://skillpie.cn', getToken: async () => token })
    await assert.rejects(market.purchase('1/purchase?x=1', 'paid'), (error) => error.code === 'BAD_REQUEST')
    await assert.rejects(market.purchase('cmt1paid', '../paid'), (error) => error.code === 'BAD_REQUEST')
    assert.equal(calls.length, before, '参数不合法时不出网')

    // 积分不足:402 → INSUFFICIENT_BALANCE,余额从站点文案里解出来
    balance = 120
    await assert.rejects(market.purchase('cmt1paid', 'paid'), (error) => error.code === 'INSUFFICIENT_BALANCE' && error.status === 402 && error.balance === 120)
    assert.equal(existsSync(join(root, 'paid')), false, '没买成就不落盘')

    // 余额够:purchase → 下载 → 装上,带回新余额
    balance = 8489
    const result = await market.purchase('cmt1paid', 'paid')
    assert.equal(result.purchased, true)
    assert.equal(result.balance, 8190)
    assert.equal(result.result.status, 'installed')
    assert.equal(existsSync(join(root, 'paid', 'SKILL.md')), true)
    const purchaseCall = calls.find((call) => call.method === 'POST' && call.path === '/api/skills/cmt1paid/purchase')
    assert.equal(purchaseCall.headers.authorization, `Bearer ${token}`)
    assert.equal(purchaseCall.body, null, 'purchase 不带请求体')

    // 站点那边已买过(购买记录里有)而本地没装:不再 purchase,直接装
    const count = calls.filter((call) => call.method === 'POST').length
    await rm(join(root, 'paid'), { recursive: true, force: true })
    const again = await market.purchase('cmt1paid', 'paid')
    assert.equal(again.purchased, false)
    assert.equal(calls.filter((call) => call.method === 'POST').length, count, '已购买不再调 purchase')
    assert.equal(again.result.status, 'installed')

    // 站点回「已购买」但本地购买记录还没同步到:也直接装
    const { fetchImpl: fetch2, calls: calls2 } = fakeUpstream({
      'GET /api/user/me/purchases': jsonResponse(200, { purchases: [], hasNextPage: false }),
      'POST /api/skills/cmt1paid/purchase': jsonResponse(400, { error: 'You have already purchased this skill.' }),
      'GET /api/skills/by-normalized-name/paid/download-url': jsonResponse(200, { downloadUrl: '/api/uploads/skills/paid.zip', downloadLimited: false }),
      'GET /api/uploads/skills/paid.zip': () => jsonResponse(200, zip, { 'content-length': String(zip.byteLength) }),
    })
    await rm(join(root, 'paid'), { recursive: true, force: true })
    const stale = createMarket({ fetchImpl: fetch2, skillRoot: root, getToken: async () => token })
    assert.equal((await stale.purchase('cmt1paid', 'paid')).purchased, false, '站点说已购买 → 不报错,直接装')
    assert.ok(calls2.some((call) => call.path === '/api/uploads/skills/paid.zip'))

    // 令牌失效(站点对未登录也回 400)/ 其它上游失败:原样暴露
    purchased = false
    await rm(join(root, 'paid'), { recursive: true, force: true })
    rejectAs = 'anonymous'
    await assert.rejects(market.purchase('cmt1paid', 'paid'), (error) => error.code === 'UNAUTHORIZED')
    rejectAs = 'unknown'
    await assert.rejects(market.purchase('cmt1paid', 'paid'), (error) => error.code === 'UPSTREAM' && /boom/.test(error.message))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('充值 / 会员 / 订单:下单、轮询状态、取消;未登录、无效档位、站点规则错误各归其位', async () => {
  const token = makeToken(Date.now() + 86400_000)
  const QR = 'https://id.skillpie.cn/api/v1/payments/orders/RC1234567890123/qrcode.png'
  const { fetchImpl, calls } = fakeUpstream({
    'POST /api/recharge': (call) => {
      const id = call.body?.packageId
      const pkg = { sp100: [10, 100, 0], sp4990: [399, 4990, 1000] }[id]
      if (!pkg) return jsonResponse(400, { error: 'Unknown recharge package' })
      return jsonResponse(200, { success: true, data: { orderNo: 'RC1234567890123', amount: pkg[0], points: pkg[1], payMode: 'qrcode', payUrl: `/api/payments/pay?orderNo=RC1234567890123`, payQrcodeUrl: QR, expiresAt: '2026-12-15T12:00:00.000Z' } })
    },
    'POST /api/membership': (call) => {
      const tier = call.body?.tier
      if (tier === 'DIAMOND') return jsonResponse(400, { error: '有效期内不支持降级,请等待当前会员到期后再购买', code: 'DOWNGRADE_NOT_ALLOWED' })
      return jsonResponse(200, { success: true, data: { orderNo: 'MBR17000000000001234', amount: tier === 'PLATINUM' ? 50 : 49, tier, payMode: 'qrcode', payUrl: `/api/payments/pay?orderNo=MBR17000000000001234`, payQrcodeUrl: 'https://id.skillpie.cn/api/v1/payments/orders/MBR17000000000001234/qrcode.png', expiresAt: '2026-12-15T12:00:00.000Z' } })
    },
    'GET /api/membership': jsonResponse(200, { success: true, data: { level: 'GOLD', label: '黄金会员', active: true, expiresAt: '2027-01-01T00:00:00.000Z', maxPrice: 100, downloadQuota: 20, downloadUsedToday: 3, tiers: [] } }),
    'GET /api/orders/RC1234567890123/status': jsonResponse(200, { orderNo: 'RC1234567890123', status: 'PENDING' }),
    'GET /api/orders/MBR17000000000001234/status': jsonResponse(200, { orderNo: 'MBR17000000000001234', status: 'PAID', paidAt: '2026-12-15T11:30:00.000Z', tradeNo: '4200001' }),
    'POST /api/orders/RC1234567890123/cancel': jsonResponse(200, { success: true, message: 'Order cancelled' }),
    'POST /api/orders/MBR17000000000001234/cancel': jsonResponse(400, { error: 'Order cannot be cancelled' }),
  })
  const market = createMarket({ fetchImpl, baseUrl: 'https://skillpie.cn', getToken: async () => token })
  const anonymous = createMarket({ fetchImpl, baseUrl: 'https://skillpie.cn', getToken: async () => null })

  // 档位表是站点套餐的镜像
  assert.equal(market.rechargePackages().length, 6)
  assert.equal(market.rechargePackages().at(-1).badge, '最划算')

  // 未登录:四个动作都不出网
  const before = calls.length
  for (const run of [() => anonymous.createRechargeOrder('sp100'), () => anonymous.createMembershipOrder('GOLD'), () => anonymous.membership(), () => anonymous.orderStatus('RC1234567890123')]) {
    await assert.rejects(run(), (error) => error.code === 'UNAUTHORIZED')
  }
  assert.equal(await anonymous.cancelOrder('RC1234567890123'), false)
  assert.equal(calls.length, before, '未登录时不出网')

  // 无效入参:不出网
  await assert.rejects(market.createRechargeOrder('sp999'), (error) => error.code === 'BAD_REQUEST')
  await assert.rejects(market.createMembershipOrder('VIP'), (error) => error.code === 'BAD_REQUEST')
  await assert.rejects(market.orderStatus('RC1/status'), (error) => error.code === 'BAD_REQUEST')
  assert.equal(calls.length, before, '无效入参不出网')

  // 充值下单:只传 packageId,金额/积分按站点返回,相对地址补成绝对
  const recharge = await market.createRechargeOrder('sp100')
  assert.equal(recharge.orderNo, 'RC1234567890123')
  assert.equal(recharge.amount, 10)
  assert.equal(recharge.points, 100)
  assert.equal(recharge.payMode, 'qrcode')
  assert.equal(recharge.payQrcodeUrl, QR)
  assert.equal(recharge.payUrl, 'https://skillpie.cn/api/payments/pay?orderNo=RC1234567890123')
  assert.equal(recharge.expiresAt, '2026-12-15T12:00:00.000Z')
  const rechargeCall = calls.find((call) => call.path === '/api/recharge')
  assert.deepEqual(rechargeCall.body, { packageId: 'sp100' }, '下单只传 packageId')
  assert.equal(rechargeCall.headers.authorization, `Bearer ${token}`)

  // 会员下单:同档全价;升级按站点返回的补差价
  const gold = await market.createMembershipOrder('gold')
  assert.equal(gold.tier, 'GOLD')
  assert.equal(gold.tierLabel, '黄金会员')
  assert.equal(gold.amount, 49)
  assert.equal(gold.originalPrice, 99)
  assert.equal(calls.find((call) => call.path === '/api/membership' && call.method === 'POST').body.tier, 'GOLD', '档位名规整成大写')
  const upgrade = await market.createMembershipOrder('PLATINUM')
  assert.equal(upgrade.amount, 50, '升级金额以站点返回为准')

  // 站点规则错误:降级 → DOWNGRADE_NOT_ALLOWED(面板据此禁用低档按钮)
  await assert.rejects(market.createMembershipOrder('DIAMOND'), (error) => error.code === 'DOWNGRADE_NOT_ALLOWED')

  // 会员状态 / 订单状态 / 取消
  const status = await market.membership()
  assert.equal(status.level, 'GOLD')
  assert.equal(status.active, true)
  assert.equal(status.downloadUsedToday, 3)
  assert.deepEqual(await market.orderStatus('rc1234567890123'.toUpperCase()), { orderNo: 'RC1234567890123', status: 'PENDING' })
  assert.deepEqual(await market.orderStatus('MBR17000000000001234'), { orderNo: 'MBR17000000000001234', status: 'PAID' })
  assert.equal(await market.cancelOrder('RC1234567890123'), true)
  assert.equal(await market.cancelOrder('MBR17000000000001234'), false, '已支付订单取消失败不抛错')
  const cancelCall = calls.find((call) => call.path === '/api/orders/RC1234567890123/cancel')
  assert.equal(cancelCall.method, 'POST')
  assert.equal(cancelCall.headers.authorization, `Bearer ${token}`)
})

/* ── install / installIfUnlocked / installed / skillFile ────────────── */
function skillZip(prefix, body, extra = []) {
  return makeZip([{ name: `${prefix}/`, data: '' }, { name: `${prefix}/SKILL.md`, data: body }, ...extra.map((entry) => ({ name: `${prefix}/${entry.name}`, data: entry.data }))])
}

test('install: 落盘 + 来源标记 + already-installed + 原子更新 + 已解锁直装', async () => {
  let zip = skillZip('grill', '---\nname: Grill\ndescription: "拷问方案"\n---\n# Grill v1\n', [{ name: 'references/old.md', data: 'old' }])
  const { fetchImpl, calls } = fakeUpstream({
    'GET /api/skills/by-normalized-name/grill/download-url': jsonResponse(200, { downloadUrl: '/api/uploads/skills/grill.zip', downloadLimited: false }),
    'GET /api/uploads/skills/grill.zip': () => jsonResponse(200, zip, { 'content-length': String(zip.byteLength) }),
    'GET /api/skills/by-normalized-name/paid/download-url': jsonResponse(403, { message: '请先购买此技能后再下载' }),
    'GET /api/skills/by-normalized-name/capped/download-url': jsonResponse(200, { downloadLimited: true }),
  })
  const root = await mkdtemp(join(tmpdir(), 'dsh-skillhub-install-'))
  try {
    // 用户自己放的技能 + 不是技能的目录 + 隐藏目录:扫描时要区分
    await mkdir(join(root, 'manual-skill'), { recursive: true })
    await writeFile(join(root, 'manual-skill', 'SKILL.md'), "---\nname: Manual\ndescription: 手动放的\n---\n# Manual\n")
    await mkdir(join(root, 'not-skill'), { recursive: true })
    await writeFile(join(root, 'not-skill', 'README.md'), 'nope')
    await mkdir(join(root, '.hidden'), { recursive: true })
    await writeFile(join(root, '.hidden', 'SKILL.md'), 'hidden')
    // 上次异常退出留下的暂存目录:安装时顺手清掉
    await mkdir(join(root, STAGING_DIR, 'tmp-stale', 'package'), { recursive: true })
    await writeFile(join(root, STAGING_DIR, 'tmp-stale', 'package', 'x'), 'stale')

    const token = makeToken(Date.now() + 86400_000)
    const market = createMarket({ fetchImpl, skillRoot: root, baseUrl: 'https://skillpie.cn', getToken: async () => token })

    // 已安装(目录已存在)且不允许更新:不发请求
    assert.deepEqual(await market.install('manual-skill'), { status: 'already-installed', normalizedName: 'manual-skill', path: join(root, 'manual-skill') })
    assert.equal(calls.length, 0)

    const result = await market.install('grill')
    assert.equal(result.status, 'installed')
    assert.equal(result.normalizedName, 'grill')
    assert.equal(result.path, join(root, 'grill'))
    assert.equal(calls[0].path, '/api/skills/by-normalized-name/grill/download-url')
    assert.equal(calls[1].path, '/api/uploads/skills/grill.zip')
    assert.ok(calls.every((call) => call.headers.authorization === `Bearer ${token}`), '下载两步都带同一身份')
    assert.equal(await readFile(join(root, 'grill', 'SKILL.md'), 'utf8'), '---\nname: Grill\ndescription: "拷问方案"\n---\n# Grill v1\n')
    assert.equal(await readFile(join(root, 'grill', 'references', 'old.md'), 'utf8'), 'old')
    const sidecar = JSON.parse(await readFile(join(root, 'grill', SIDECAR_FILE), 'utf8'))
    assert.equal(sidecar.normalizedName, 'grill')
    assert.ok(Number.isFinite(Date.parse(sidecar.installedAt)))
    assert.equal(existsSync(join(root, STAGING_DIR, 'tmp-stale')), false, '遗留暂存目录被清掉')
    assert.equal(existsSync(join(root, STAGING_DIR)), false, '安装完成后暂存目录整个撤掉')

    // 已安装再点安装:already-installed,不打接口
    const before = calls.length
    assert.equal((await market.install('grill')).status, 'already-installed')
    assert.equal(calls.length, before)

    // 更新:整目录替换,旧文件不残留,来源标记刷新
    const firstSidecar = sidecar.installedAt
    zip = makeZip([{ name: 'SKILL.md', data: '---\nname: Grill\n---\n# Grill v2\n' }])
    await new Promise((resolve) => setTimeout(resolve, 5))
    const updated = await market.install('grill', { update: true })
    assert.equal(updated.status, 'updated')
    assert.equal(await readFile(join(root, 'grill', 'SKILL.md'), 'utf8'), '---\nname: Grill\n---\n# Grill v2\n')
    assert.equal(existsSync(join(root, 'grill', 'references')), false, '旧版本文件随整目录替换一起消失')
    assert.notEqual(JSON.parse(await readFile(join(root, 'grill', SIDECAR_FILE), 'utf8')).installedAt, firstSidecar)

    const installed = await market.installed()
    assert.deepEqual(installed.map((skill) => [skill.normalizedName, skill.managed, skill.title]), [['grill', true, 'Grill'], ['manual-skill', false, 'Manual']])
    assert.equal(installed[1].description, '手动放的')
    assert.equal(installed[0].path, join(root, 'grill'))

    assert.deepEqual(await market.skillFile('grill'), { normalizedName: 'grill', text: '---\nname: Grill\n---\n# Grill v2\n' })
    await assert.rejects(market.skillFile('not-skill'), (error) => error.code === 'NOT_FOUND')
    await assert.rejects(market.skillFile('../grill'), (error) => error.code === 'BAD_REQUEST')

    // 解锁直装:未购买 / 配额用完 / 已解锁
    assert.deepEqual(await market.installIfUnlocked('paid'), { installed: false, reason: 'purchase' })
    assert.deepEqual(await market.installIfUnlocked('capped'), { installed: false, reason: 'limit' })
    assert.equal((await market.installIfUnlocked('grill')).result.status, 'already-installed', '已安装也算已解锁')
    const anonymous = createMarket({ fetchImpl, skillRoot: root, getToken: async () => null })
    assert.deepEqual(await anonymous.installIfUnlocked('paid'), { installed: false, reason: 'login' })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

/* ── installArchive 安全 ─────────────────────────────────────────────── */
test('uninstall: 只删技能目录;软链只删链接;非技能目录与非法名一律拒删', async () => {
  const zip = skillZip('grill', '---\nname: Grill\n---\n# Grill\n', [{ name: 'references/a.md', data: 'a' }])
  const { fetchImpl } = fakeUpstream({
    'GET /api/skills/by-normalized-name/grill/download-url': jsonResponse(200, { downloadUrl: '/api/uploads/skills/grill.zip' }),
    'GET /api/uploads/skills/grill.zip': () => jsonResponse(200, zip, { 'content-length': String(zip.byteLength) }),
  })
  const root = await mkdtemp(join(tmpdir(), 'dsh-skillhub-uninstall-'))
  try {
    const market = createMarket({ fetchImpl, skillRoot: root, baseUrl: 'https://skillpie.cn', getToken: async () => null })
    await market.install('grill')
    // 手动放的技能(没有来源标记)、不是技能的目录、一个普通文件、指向外部的软链
    await mkdir(join(root, 'manual-skill'), { recursive: true })
    await writeFile(join(root, 'manual-skill', 'SKILL.md'), '---\nname: Manual\n---\n')
    await mkdir(join(root, 'not-skill'), { recursive: true })
    await writeFile(join(root, 'not-skill', 'README.md'), 'nope')
    await writeFile(join(root, 'plain-file'), 'x')
    const outside = await mkdtemp(join(tmpdir(), 'dsh-skillhub-outside-'))
    await writeFile(join(outside, 'SKILL.md'), '---\nname: Outside\n---\n')
    await symlink(outside, join(root, 'linked-skill'))

    await assert.rejects(market.uninstall('missing'), (error) => error.code === 'NOT_FOUND' && /尚未安装/.test(error.message))
    await assert.rejects(market.uninstall('../grill'), (error) => error.code === 'BAD_REQUEST')
    await assert.rejects(market.uninstall('not-skill'), (error) => error.code === 'BAD_REQUEST' && /不是技能目录/.test(error.message))
    await assert.rejects(market.uninstall('plain-file'), (error) => error.code === 'BAD_REQUEST')
    assert.ok(existsSync(join(root, 'not-skill')) && existsSync(join(root, 'plain-file')), '拒删的原样保留')

    assert.deepEqual(await market.uninstall('grill'), { normalizedName: 'grill', path: join(root, 'grill') })
    assert.equal(existsSync(join(root, 'grill')), false, '技能目录整个删除')
    assert.equal(existsSync(join(root, STAGING_DIR)), false, '暂存目录用完即清')
    assert.deepEqual(await market.uninstall('manual-skill'), { normalizedName: 'manual-skill', path: join(root, 'manual-skill') })
    assert.deepEqual(await market.uninstall('linked-skill'), { normalizedName: 'linked-skill', path: join(root, 'linked-skill'), symlink: true })
    assert.equal(existsSync(join(root, 'linked-skill')), false, '软链本身删除')
    assert.equal(existsSync(join(outside, 'SKILL.md')), true, '软链指向的外部目录不动')
    assert.deepEqual((await market.installed()).map((skill) => skill.normalizedName), [], '卸载后不再出现在已安装列表')
    await rm(outside, { recursive: true, force: true })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('installArchive: 路径穿越、缺 SKILL.md、多技能目录一律拒绝且不落盘', async () => {
  assert.equal(DEFAULT_BASE_URL, 'https://skillpie.cn')
  assert.equal(DEFAULT_SKILL_ROOT, join(process.env.HOME ?? '', '.agents', 'skills'))
  const root = await mkdtemp(join(tmpdir(), 'dsh-skillhub-zip-'))
  try {
    await assert.rejects(installArchive({ archive: makeZip([{ name: '../evil.txt', data: 'x' }]), normalizedName: 'evil', skillRoot: root }), (error) => error.code === 'PACKAGE' && /invalid relative path/.test(error.message))
    await assert.rejects(installArchive({ archive: Buffer.from('definitely not a zip'), normalizedName: 'evil3', skillRoot: root }), (error) => error.code === 'PACKAGE' && /zip/.test(error.message))
    assert.equal(existsSync(join(root, '..', 'evil.txt')), false)
    await assert.rejects(installArchive({ archive: makeZip([{ name: '/etc/passwd', data: 'x' }]), normalizedName: 'evil2', skillRoot: root }), (error) => error.code === 'PACKAGE')
    await assert.rejects(installArchive({ archive: makeZip([{ name: 'README.md', data: 'no skill here' }]), normalizedName: 'noskill', skillRoot: root }), (error) => error.code === 'PACKAGE' && /没有 SKILL.md/.test(error.message))
    await assert.rejects(installArchive({ archive: makeZip([{ name: 'a/SKILL.md', data: 'a' }, { name: 'b/SKILL.md', data: 'b' }]), normalizedName: 'two', skillRoot: root }), (error) => error.code === 'PACKAGE' && /多个/.test(error.message))
    await assert.rejects(installArchive({ archive: Buffer.alloc(0), normalizedName: 'empty', skillRoot: root }), (error) => error.code === 'PACKAGE')
    await assert.rejects(installArchive({ archive: makeZip([{ name: 'SKILL.md', data: 'x' }]), normalizedName: 'bad/name', skillRoot: root }), (error) => error.code === 'BAD_REQUEST')
    assert.deepEqual((await readdir(root)).sort(), [], '失败的安装不留下任何目录')
    // 失败发生在已安装技能的更新上:旧版本原样保留
    await mkdir(join(root, 'keep'), { recursive: true })
    await writeFile(join(root, 'keep', 'SKILL.md'), 'old')
    await assert.rejects(installArchive({ archive: makeZip([{ name: 'README.md', data: 'x' }]), normalizedName: 'keep', skillRoot: root, replace: true }), (error) => error.code === 'PACKAGE')
    assert.equal(await readFile(join(root, 'keep', 'SKILL.md'), 'utf8'), 'old')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('parseFrontmatter: 支持 YAML 块标量(> 折行 / | 保留换行)、引号与多行简介', async () => {
  const { parseFrontmatter } = await import('../lib/market.js')
  const folded = parseFrontmatter('---\nname: yuanfang-skill-cli\ndescription: >\n  使用远方技能市场 CLI 提交本地技能包。\n  适用场景：\n  (1) 用户要求提交一个本地技能目录，\n---\n# body\n')
  assert.equal(folded.title, 'yuanfang-skill-cli')
  assert.equal(folded.description, '使用远方技能市场 CLI 提交本地技能包。 适用场景： (1) 用户要求提交一个本地技能目录，')
  const literal = parseFrontmatter('---\ndescription: |-\n  第一行\n  第二行\ncategory: "法律合规"\ntitle: \'Demo\'\n---\n')
  assert.deepEqual(literal, { title: 'Demo', description: '第一行\n第二行', category: '法律合规' })
  assert.deepEqual(parseFrontmatter('---\ndescription: 普通一行\nname: plain\n---\n'), { title: 'plain', description: '普通一行', category: null })
  assert.deepEqual(parseFrontmatter('# 没有 frontmatter'), { title: null, description: null, category: null })
})

test('技能根按宿主规则解析:DSH_AGENTS_HOME / DSH_HOME 决定安装根与扫描根,软链根去重,显式 skillRoot 只认一个', async () => {
  const { resolveSkillRoots, defaultSkillRoot, DEFAULT_SKILL_ROOT } = await import('../lib/skills-dir.js')
  // 默认:$DSH_AGENTS_HOME/skills 是安装根,扫描它 + $DSH_HOME/skills
  assert.equal(DEFAULT_SKILL_ROOT, join(process.env.HOME ?? '', '.agents', 'skills'))
  assert.equal(defaultSkillRoot({}), join(homedir(), '.agents', 'skills'))
  const base = await mkdtemp(join(tmpdir(), 'dsh-skillhub-roots-'))
  try {
    const agentsHome = join(base, 'agents-home')
    const dshHome = join(base, 'dsh-home')
    await mkdir(join(agentsHome, 'skills'), { recursive: true })
    await mkdir(join(dshHome, 'skills'), { recursive: true })
    const env = { DSH_AGENTS_HOME: agentsHome, DSH_HOME: dshHome }
    assert.equal(defaultSkillRoot(env), join(agentsHome, 'skills'))
    assert.deepEqual(resolveSkillRoots({ env }), { installRoot: join(agentsHome, 'skills'), scanRoots: [join(agentsHome, 'skills'), join(dshHome, 'skills')], dshSkillRoot: join(dshHome, 'skills'), custom: false })
    // 空白环境变量 = 未设置
    assert.equal(resolveSkillRoots({ env: { DSH_AGENTS_HOME: '  ', DSH_HOME: dshHome } }).installRoot, join(homedir(), '.agents', 'skills'))
    // 只存在一个根时扫描根也只有一个
    assert.deepEqual(resolveSkillRoots({ env: { DSH_AGENTS_HOME: join(base, 'nope'), DSH_HOME: dshHome } }).scanRoots, [join(dshHome, 'skills')])
    // 自定义 skillRoot:只认它
    const custom = join(base, 'custom')
    await mkdir(custom, { recursive: true })
    assert.deepEqual(resolveSkillRoots({ skillRoot: custom, env }), { installRoot: custom, scanRoots: [custom], dshSkillRoot: null, custom: true })
    // 宿主两个根是同一个目录(软链)时只扫一次;列表里每个技能只出现一次
    await mkdir(join(agentsHome, 'skills', 'shared-skill'), { recursive: true })
    await writeFile(join(agentsHome, 'skills', 'shared-skill', 'SKILL.md'), '---\ntitle: Shared\n---\n')
    await rm(join(dshHome, 'skills'), { recursive: true, force: true })
    await symlink(join(agentsHome, 'skills'), join(dshHome, 'skills'))
    const linked = resolveSkillRoots({ env })
    assert.deepEqual(linked.scanRoots, [join(agentsHome, 'skills')], '软链到同一目录的两个根只留一个')
    const market = createMarket({ fetchImpl: async () => { throw new Error('不应联网') }, env })
    const names = (await market.installed()).map((skill) => skill.normalizedName)
    assert.deepEqual(names, ['shared-skill'])
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('多根:列表合并且标注来源;~/.dsh/skills 独有的技能也能看说明、卸载(暂存区跟着所在根走)', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dsh-skillhub-multi-'))
  try {
    const agentsHome = join(base, 'agents-home')
    const dshHome = join(base, 'dsh-home')
    await mkdir(join(agentsHome, 'skills', 'agents-skill'), { recursive: true })
    await writeFile(join(agentsHome, 'skills', 'agents-skill', 'SKILL.md'), '---\ntitle: Agents\n---\nagents')
    await mkdir(join(dshHome, 'skills', 'dsh-skill'), { recursive: true })
    await writeFile(join(dshHome, 'skills', 'dsh-skill', 'SKILL.md'), '---\ntitle: Dsh\n---\ndsh')
    await mkdir(join(dshHome, 'skills', '.dsh-skillhub-staging'), { recursive: true })
    const env = { DSH_AGENTS_HOME: agentsHome, DSH_HOME: dshHome }
    const market = createMarket({ fetchImpl: async () => { throw new Error('不应联网') }, env })
    const list = await market.installed()
    assert.deepEqual(list.map((skill) => [skill.normalizedName, skill.source]), [['agents-skill', 'user-agents'], ['dsh-skill', 'user-dsh']])
    assert.equal(list[1].path, join(dshHome, 'skills', 'dsh-skill'))
    // 看说明:在各根里找,不限于安装根
    assert.equal((await market.skillFile('dsh-skill')).text, '---\ntitle: Dsh\n---\ndsh')
    // 卸载 dsh 根独有的技能:目录消失,暂存区建在 dsh 根下
    await market.uninstall('dsh-skill')
    assert.equal(existsSync(join(dshHome, 'skills', 'dsh-skill')), false)
    assert.equal(existsSync(join(agentsHome, 'skills', 'dsh-skill')), false)
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('发布:检查/发布在全部技能根里找技能,path 指向真实位置', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dsh-skillhub-publish-roots-'))
  try {
    const agentsHome = join(base, 'agents-home')
    const dshHome = join(base, 'dsh-home')
    await mkdir(join(dshHome, 'skills', 'dsh-only'), { recursive: true })
    await writeFile(join(dshHome, 'skills', 'dsh-only', 'SKILL.md'), '---\nname: dsh-only\ndescription: 只在 dsh 根\n---\n# Dsh\n')
    await mkdir(join(agentsHome, 'skills', 'agents-only'), { recursive: true })
    await writeFile(join(agentsHome, 'skills', 'agents-only', 'SKILL.md'), '---\nname: agents-only\ndescription: 只在 agents 根\n---\n# Agents\n')
    const calls = []
    const fetchImpl = async (url) => {
      calls.push(String(url))
      if (/\/api\/skills\/exists$/.test(String(url))) return jsonResponse(200, { skills: {} })
      return jsonResponse(404, { error: 'Not Found' })
    }
    const env = { DSH_AGENTS_HOME: agentsHome, DSH_HOME: dshHome }
    const publisher = createPublisher({ fetchImpl, baseUrl: 'https://skillpie.cn', env, getToken: async () => null })
    const results = await publisher.inspectMany(['dsh-only', 'agents-only', 'missing'])
    assert.equal(results['dsh-only'].skill.path, join(dshHome, 'skills', 'dsh-only'))
    assert.equal(results['agents-only'].skill.path, join(agentsHome, 'skills', 'agents-only'))
    assert.equal(results['dsh-only'].skill.description, '只在 dsh 根')
    assert.equal(results.missing.error.code, 'NOT_FOUND')
    assert.equal(results['dsh-only'].existing, null)
    assert.equal(results['agents-only'].existing, null)
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

test('已安装列表:指向目录的软链技能照常列出(宿主按 stat 跟进链接),悬空链接不列', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dsh-skillhub-symlink-'))
  try {
    const real = join(base, 'real')
    await mkdir(join(real, 'linked-skill'), { recursive: true })
    await writeFile(join(real, 'linked-skill', 'SKILL.md'), '---\ntitle: Linked\n---\n')
    const root = join(base, 'root')
    await mkdir(root, { recursive: true })
    await symlink(join(real, 'linked-skill'), join(root, 'linked-skill'))
    await symlink(join(base, 'nowhere'), join(root, 'dangling'))
    await writeFile(join(base, 'plain.md'), 'x')
    await symlink(join(base, 'plain.md'), join(root, 'plain'))
    const market = createMarket({ fetchImpl: async () => { throw new Error('不应联网') }, skillRoot: root })
    const list = await market.installed()
    assert.deepEqual(list.map((skill) => skill.normalizedName), ['linked-skill'])
    assert.equal((await market.skillFile('linked-skill')).text, '---\ntitle: Linked\n---\n')
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})

/* ── 每日签到(照官网 /api/user/me/check-in) ─────────────────────────── */
test('checkIn:带 Bearer POST、成功返回奖励、400 已签到映射成正常结果、未登录拒绝', async () => {
  const token = makeToken({ sub: 'u1' })
  let mode = 'ok'
  const upstream = fakeUpstream({
    'POST /api/user/me/check-in': (call) => {
      if (call.headers.authorization !== `Bearer ${token}`) return jsonResponse(401, { error: '未登录' })
      if (mode === 'already') return jsonResponse(400, { error: '今天已经签到过了', alreadyCheckedIn: true })
      return jsonResponse(200, { success: true, bonusPoints: 10, totalBonusPoints: 20, message: '签到成功!获得10积分' })
    },
  })
  const logged = createMarket({ fetchImpl: upstream.fetchImpl, skillRoot: tmpdir(), getToken: async () => token })
  assert.deepEqual(await logged.checkIn(), { alreadyCheckedIn: false, bonusPoints: 10, totalBonusPoints: 20, message: '签到成功!获得10积分' })
  assert.equal(upstream.calls.at(-1).method, 'POST')
  assert.equal(upstream.calls.at(-1).path, '/api/user/me/check-in')
  mode = 'already'
  assert.deepEqual(await logged.checkIn(), { alreadyCheckedIn: true, bonusPoints: 0, totalBonusPoints: null, message: '今天已经签到过了' })
  const anonymous = createMarket({ fetchImpl: upstream.fetchImpl, skillRoot: tmpdir(), getToken: async () => null })
  await assert.rejects(() => anonymous.checkIn(), /请先登录/)
})
