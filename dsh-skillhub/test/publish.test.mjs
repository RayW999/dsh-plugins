/**
 * dsh-skillhub「发布技能」host 半单元测试:不连网,技能根用临时目录,上游用假 fetch。
 *
 * 覆盖:zip 打包可被真实解压器(yauzl)还原、打包排除规则(软链/无关目录/敏感文件)、
 * 发布前检查(本地目录 + 技能派存在性)、发布成功(表单字段/令牌/zip 内容)、
 * 技能派已存在一律拦截(不发上传请求)、403/未登录/缺简介的错误码。
 *
 * Run: node --test test/publish.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installArchive } from '../lib/market.js'
import { normalizeSkillName, createPublisher, MAX_PACKAGE_BYTES } from '../lib/publish.js'
import { buildZip, crc32 } from '../lib/zip.js'
import { fakeUpstream, jsonResponse } from './helpers.mjs'

const SKILL_MD = `---
name: demo-skill
description: 一个演示技能,用来验证发布流程
category: 办公效率
---

# Demo

正文。
`

async function makeSkillRoot() {
  const root = await mkdtemp(join(tmpdir(), 'dsh-skillhub-publish-'))
  const dir = join(root, 'Demo_Skill')
  await mkdir(join(dir, 'scripts'), { recursive: true })
  await mkdir(join(dir, 'node_modules', 'dep'), { recursive: true })
  await writeFile(join(dir, 'SKILL.md'), SKILL_MD)
  await writeFile(join(dir, 'scripts', 'run.js'), 'console.log("hi")\n'.repeat(20))
  await writeFile(join(dir, '.env'), 'SECRET=1\n')
  await writeFile(join(dir, '.env.example'), 'SECRET=\n')
  await writeFile(join(dir, '.DS_Store'), 'x')
  await writeFile(join(dir, 'node_modules', 'dep', 'index.js'), 'module.exports = 1')
  await writeFile(join(root, 'loose.txt'), 'not a skill')
  await symlink(join(dir, 'SKILL.md'), join(dir, 'LINK.md'))
  return { root, dir }
}

function fakeUpload(routes) {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    const parsed = new URL(url)
    const call = { url, method: init.method ?? 'GET', path: parsed.pathname, headers: init.headers ?? {}, init }
    calls.push(call)
    const route = routes[`${call.method} ${call.path}`]
    if (!route) return jsonResponse(404, { message: 'no route' })
    return typeof route === 'function' ? route(call, parsed) : route
  }
  return { fetchImpl, calls }
}

async function readForm(call) {
  const form = call.init.body
  assert.ok(form instanceof FormData, 'upload body should be FormData')
  assert.equal(call.init.headers['content-type'], undefined, 'multipart boundary 由 fetch 自己定')
  const file = form.get('file')
  return {
    fileName: file.name,
    fileType: file.type,
    bytes: Buffer.from(await file.arrayBuffer()),
    fields: Object.fromEntries(['name', 'normalizedName', 'categoryId', 'description', 'usageInstructions', 'skillMd', 'isFree', 'price'].map((key) => [key, form.has(key) ? form.get(key) : null])),
  }
}

/* ── zip ─────────────────────────────────────────────────────────────── */
test('zip: 打包结果能被真实解压器还原(deflate 与空文件)', async () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926)
  const archive = buildZip([
    { name: 'SKILL.md', data: Buffer.from(SKILL_MD), mtime: new Date('2026-12-15T10:00:00Z') },
    { name: 'scripts/run.js', data: Buffer.from('console.log("hi")\n'.repeat(200)) },
    { name: 'empty.txt', data: Buffer.alloc(0) },
  ])
  assert.ok(archive.length < 2000, `deflate 后应明显小于原文: ${archive.length}`)
  const target = await mkdtemp(join(tmpdir(), 'dsh-skillhub-zip-'))
  try {
    const result = await installArchive({ archive, normalizedName: 'zip-demo', skillRoot: target })
    assert.equal(result.normalizedName, 'zip-demo')
    assert.equal(await readFile(join(result.path, 'SKILL.md'), 'utf8'), SKILL_MD)
    assert.equal(await readFile(join(result.path, 'scripts', 'run.js'), 'utf8'), 'console.log("hi")\n'.repeat(200))
    assert.equal((await readFile(join(target, 'zip-demo', 'empty.txt'))).length, 0)
  } finally {
    await rm(target, { recursive: true, force: true })
  }
})

/* ── publish ─────────────────────────────────────────────────────────── */
test('publish: 发布前检查(打包范围、frontmatter 预填、技能派存在性)', async () => {
  const { root, dir } = await makeSkillRoot()
  try {
    const { fetchImpl, calls } = fakeUpload({
      'GET /api/skills/by-normalized-name/demo-skill': jsonResponse(200, { skill: { name: 'Demo Skill', ownerDisplayName: '果子', ownerUserId: 'u9', version: { versionNo: 3 } } }),
    })
    const publisher = createPublisher({ fetchImpl, baseUrl: 'https://skillpie.cn', skillRoot: root, getToken: async () => 'tok' })
    assert.equal(normalizeSkillName('Demo_Skill'), 'demo-skill')
    const { skill, existing } = await publisher.inspect('Demo_Skill')
    assert.equal(skill.displayName, 'demo-skill')
    assert.equal(skill.description, '一个演示技能,用来验证发布流程')
    assert.equal(skill.categoryText, '办公效率')
    assert.equal(skill.slug, 'demo-skill')
    assert.equal(skill.path, dir)
    // 软链、node_modules、.env、.DS_Store 都不进包;.env.example 保留
    assert.equal(skill.files, 3)
    assert.deepEqual(skill.excluded.sort(), ['.DS_Store', '.env', 'LINK.md', 'node_modules/'])
    assert.deepEqual(existing, { name: 'Demo Skill', ownerDisplayName: '果子', ownerUserId: 'u9', versionNo: 3 })
    assert.equal(calls[0].path, '/api/skills/by-normalized-name/demo-skill')

    // 站点 404 = 不存在;其它错误照常抛
    const missing = createPublisher({ fetchImpl: async () => jsonResponse(404, { message: 'not found' }), baseUrl: 'https://skillpie.cn', skillRoot: root })
    assert.deepEqual((await missing.inspect('Demo_Skill')).existing, null)
    const broken = createPublisher({ fetchImpl: async () => jsonResponse(500, {}), baseUrl: 'https://skillpie.cn', skillRoot: root })
    await assert.rejects(broken.inspect('Demo_Skill'), (error) => error.code === 'UPSTREAM')

    // 不是技能目录 / 不在技能库里
    await assert.rejects(publisher.inspect('loose.txt'), (error) => error.code === 'NOT_FOUND')
    await assert.rejects(publisher.inspect('../etc'), (error) => error.code === 'BAD_REQUEST')
    await mkdir(join(root, 'NoMd'))
    await assert.rejects(publisher.inspect('NoMd'), (error) => error.code === 'NO_SKILL_MD')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('publish: 发布成功(表单字段、令牌、zip 根级就是 SKILL.md)与信息自动补全', async () => {
  const { root } = await makeSkillRoot()
  try {
    let uploaded = null
    const { fetchImpl, calls } = fakeUpload({
      'GET /api/skills/by-normalized-name/demo-skill': jsonResponse(404, { message: 'not found' }),
      'POST /openapi/skills/upload': async (call) => {
        uploaded = await readForm(call)
        return jsonResponse(200, { skill: { id: 's1', name: '演示技能', normalizedName: 'demo-skill' }, version: { id: 'v1', versionNo: 1 } })
      },
    })
    const publisher = createPublisher({ fetchImpl, baseUrl: 'https://skillpie.cn/', skillRoot: root, getToken: async () => 'tok' })
    const result = await publisher.publish({ normalizedName: 'Demo_Skill', categoryId: 'effeciency', description: '' })
    assert.deepEqual(result.skill, { id: 's1', name: '演示技能', normalizedName: 'demo-skill' })
    assert.deepEqual(result.version, { id: 'v1', versionNo: 1 })
    assert.equal(result.files, 3)
    assert.deepEqual(result.excluded.sort(), ['.DS_Store', '.env', 'LINK.md', 'node_modules/'])
    assert.equal(uploaded.fileName, 'demo-skill.zip')
    assert.equal(uploaded.fileType, 'application/zip')
    assert.equal(uploaded.fields.name, 'demo-skill', '展示名留空时用 frontmatter 的 name')
    assert.equal(uploaded.fields.normalizedName, 'demo-skill')
    assert.equal(uploaded.fields.categoryId, 'effeciency')
    assert.equal(uploaded.fields.description, '一个演示技能,用来验证发布流程', '简介留空时用 frontmatter 的 description')
    assert.equal(uploaded.fields.usageInstructions, '')
    assert.equal(uploaded.fields.skillMd, SKILL_MD.replace(/\r\n?/g, '\n'))
    assert.equal(calls.at(-1).headers.authorization, 'Bearer tok')
    assert.equal(calls.at(-1).method, 'POST')
    // 上传的 zip 真能解出技能
    const target = await mkdtemp(join(tmpdir(), 'dsh-skillhub-publish-'))
    try {
      const extracted = await installArchive({ archive: uploaded.bytes, normalizedName: 'demo-skill', skillRoot: target })
      assert.equal(await readFile(join(extracted.path, 'SKILL.md'), 'utf8'), SKILL_MD)
    } finally {
      await rm(target, { recursive: true, force: true })
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('publish: 技能派已存在一律拦截(不发上传请求),403 也翻译成已存在', async () => {
  const { root } = await makeSkillRoot()
  try {
    const exists = fakeUpload({
      'GET /api/skills/by-normalized-name/demo-skill': jsonResponse(200, { skill: { name: 'Demo Skill', ownerDisplayName: '果子', version: { versionNo: 2 } } }),
    })
    const publisher = createPublisher({ fetchImpl: exists.fetchImpl, baseUrl: 'https://skillpie.cn', skillRoot: root, getToken: async () => 'tok' })
    await assert.rejects(
      publisher.publish({ normalizedName: 'Demo_Skill' }),
      (error) => error.code === 'SKILL_EXISTS' && error.message === '「Demo Skill」已在技能派上架(果子 发布的 v2),不能重复发布',
    )
    assert.equal(exists.calls.some((call) => call.method === 'POST'), false, '存在时不该上传')

    const forbidden = fakeUpload({
      'GET /api/skills/by-normalized-name/demo-skill': jsonResponse(404, {}),
      'POST /openapi/skills/upload': jsonResponse(403, { code: 'FORBIDDEN', message: '技能标识 "x" 已被其他用户发布，不允许覆盖别人的技能。' }),
    })
    const racer = createPublisher({ fetchImpl: forbidden.fetchImpl, baseUrl: 'https://skillpie.cn', skillRoot: root, getToken: async () => 'tok' })
    await assert.rejects(racer.publish({ normalizedName: 'Demo_Skill' }), (error) => error.code === 'SKILL_EXISTS' && /已被其他用户发布/.test(error.message))

    const conflict = fakeUpload({
      'GET /api/skills/by-normalized-name/demo-skill': jsonResponse(404, {}),
      'POST /openapi/skills/upload': jsonResponse(409, { code: 'PENDING_VERSION_EXISTS', message: 'pending' }),
    })
    const pending = createPublisher({ fetchImpl: conflict.fetchImpl, baseUrl: 'https://skillpie.cn', skillRoot: root, getToken: async () => 'tok' })
    await assert.rejects(pending.publish({ normalizedName: 'Demo_Skill' }), (error) => error.code === 'PENDING_VERSION')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('publish: 未登录 / 简介无法补全 / 超过大小上限', async () => {
  const { root, dir } = await makeSkillRoot()
  try {
    const anonymous = createPublisher({ fetchImpl: async () => jsonResponse(404, {}), baseUrl: 'https://skillpie.cn', skillRoot: root, getToken: async () => null })
    await assert.rejects(anonymous.publish({ normalizedName: 'Demo_Skill' }), (error) => error.code === 'UNAUTHORIZED' && error.message === '请先登录技能派')

    await writeFile(join(dir, 'SKILL.md'), '---\nname: demo-skill\n---\n# 没有简介\n')
    const loggedIn = createPublisher({ fetchImpl: async () => jsonResponse(404, {}), baseUrl: 'https://skillpie.cn', skillRoot: root, getToken: async () => 'tok' })
    await assert.rejects(loggedIn.publish({ normalizedName: 'Demo_Skill', description: '   ' }), (error) => error.code === 'BAD_REQUEST' && error.message === '技能简介不能为空')

    await writeFile(join(dir, 'SKILL.md'), SKILL_MD)
    await writeFile(join(dir, 'scripts', 'big.js'), Buffer.alloc(MAX_PACKAGE_BYTES + 1))
    await assert.rejects(loggedIn.publish({ normalizedName: 'Demo_Skill' }), (error) => error.code === 'PACKAGE_TOO_LARGE' && /超过 8MB/.test(error.message))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('publish: 批量检查——站点有批量接口时只打一次,单个技能失败不影响其它', async () => {
  const { root, dir } = await makeSkillRoot()
  await mkdir(join(root, 'Other'))
  await writeFile(join(root, 'Other', 'SKILL.md'), '---\nname: other\ndescription: 另一个技能\n---\n# Other\n')
  await mkdir(join(root, 'Broken')) // 没有 SKILL.md
  const up = fakeUpload({
    'POST /api/skills/exists': () => jsonResponse(200, { skills: { 'demo-skill': { id: 's1', name: 'Demo', normalizedName: 'demo-skill', ownerDisplayName: 'Jensen', ownerUserId: 'u1', versionNo: 3, isFree: true, price: null } } }),
  })
  const publisher = createPublisher({ fetchImpl: up.fetchImpl, skillRoot: root })
  const results = await publisher.inspectMany(['Demo_Skill', 'Other', 'Broken', 'Demo_Skill'])
  assert.deepEqual(Object.keys(results), ['Demo_Skill', 'Other', 'Broken'], '去重,保持传入顺序')
  assert.deepEqual(results.Demo_Skill.existing, { name: 'Demo', ownerDisplayName: 'Jensen', ownerUserId: 'u1', versionNo: 3 })
  assert.equal(results.Demo_Skill.skill.slug, 'demo-skill')
  assert.equal(results.Other.existing, null)
  assert.equal(results.Other.skill.displayName, 'other')
  assert.deepEqual(results.Broken.error, { code: 'NO_SKILL_MD', message: '「Broken」缺少 SKILL.md,无法发布' })
  assert.equal(up.calls.length, 1, '整个本地库只打一次批量接口')
  assert.equal(up.calls[0].method, 'POST')
  assert.deepEqual(JSON.parse(up.calls[0].init.body), { names: ['demo-skill', 'other', 'broken'] })
  await rm(root, { recursive: true, force: true })
})

test('publish: 批量检查——老站点没有批量接口(404)时退回逐个查;其它错误直接抛出;超过 100 个分批', async () => {
  const { root, dir } = await makeSkillRoot()
  await mkdir(join(root, 'Other'))
  await writeFile(join(root, 'Other', 'SKILL.md'), '---\nname: other\ndescription: 另一个技能\n---\n# Other\n')
  let mode = 'fallback' // 生产站对没注册的 POST 回 405,有的部署回 404:两种都要退回
  const up = fakeUpload({
    'POST /api/skills/exists': () => (mode === 'fallback' ? jsonResponse(405, { message: 'no route' }) : mode === 'error' ? jsonResponse(500, { message: 'boom' }) : jsonResponse(200, { skills: {} })),
    'GET /api/skills/by-normalized-name/demo-skill': () => jsonResponse(200, { skill: { name: 'Demo', ownerDisplayName: 'Jensen', ownerUserId: 'u1', version: { versionNo: 3 } } }),
    'GET /api/skills/by-normalized-name/other': () => jsonResponse(404, { message: 'Skill not found.' }),
  })
  const publisher = createPublisher({ fetchImpl: up.fetchImpl, skillRoot: root })
  const results = await publisher.inspectMany(['Demo_Skill', 'Other'])
  assert.deepEqual(results.Demo_Skill.existing, { name: 'Demo', ownerDisplayName: 'Jensen', ownerUserId: 'u1', versionNo: 3 })
  assert.equal(results.Other.existing, null)
  assert.equal(up.calls.filter((call) => call.path === '/api/skills/exists').length, 1)
  assert.equal(up.calls.filter((call) => call.path.startsWith('/api/skills/by-normalized-name/')).length, 2, '退回逐个查详情')
  mode = 'error'
  assert.equal((await publisher.inspectMany(['Demo_Skill']).catch((error) => error)).code, 'UPSTREAM')
  mode = 'ok'
  up.calls.length = 0
  const many = Array.from({ length: 101 }, (_, index) => `skill-${index}`)
  const batched = await publisher.inspectMany(many)
  assert.equal(Object.keys(batched).length, 101)
  assert.ok(batched['skill-0'].error.code === 'NOT_FOUND', '本地没有的目录记成错误项,不抛')
  assert.deepEqual(up.calls.filter((call) => call.path === '/api/skills/exists').map((call) => JSON.parse(call.init.body).names.length), [100, 1], '按 100 个一批')
  await rm(root, { recursive: true, force: true })
})

test('publish: 定价字段透传(默认免费不带 price;收费带 price;非法价格不上传)', async () => {
  const { root } = await makeSkillRoot()
  try {
    let uploaded = null
    const { fetchImpl, calls } = fakeUpload({
      'GET /api/skills/by-normalized-name/demo-skill': jsonResponse(404, { message: 'not found' }),
      'POST /openapi/skills/upload': async (call) => {
        uploaded = await readForm(call)
        return jsonResponse(200, { skill: { id: 's1', name: '演示技能', normalizedName: 'demo-skill' }, version: { id: 'v1', versionNo: 1 } })
      },
    })
    const publisher = createPublisher({ fetchImpl, baseUrl: 'https://skillpie.cn/', skillRoot: root, getToken: async () => 'tok' })
    const form = { normalizedName: 'Demo_Skill', categoryId: 'effeciency', description: '' }
    await publisher.publish(form)
    assert.equal(uploaded.fields.isFree, 'true', '不传定价默认免费')
    assert.equal(uploaded.fields.price, null, '免费不带 price')
    await publisher.publish({ ...form, isFree: false, price: 299 })
    assert.equal(uploaded.fields.isFree, 'false')
    assert.equal(uploaded.fields.price, '299')
    await assert.rejects(publisher.publish({ ...form, isFree: false, price: 0 }), (error) => error.code === 'BAD_REQUEST' && error.message === '收费技能的价格须是 1 ~ 9999 的整数积分')
    await assert.rejects(publisher.publish({ ...form, isFree: false, price: 12.5 }), (error) => error.code === 'BAD_REQUEST')
    await assert.rejects(publisher.publish({ ...form, isFree: false }), (error) => error.code === 'BAD_REQUEST', '收费但没给价格')
    assert.equal(calls.filter((call) => call.method === 'POST').length, 2, '非法价格不上传')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('publish: 技能目录是指向别处目录的软链也能发布(与宿主一致,stat 跟进);悬空链接按不存在处理', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dsh-skillhub-publish-symlink-'))
  try {
    const real = join(base, 'real')
    await mkdir(join(real, 'linked'), { recursive: true })
    await writeFile(join(real, 'linked', 'SKILL.md'), '---\nname: linked\ndescription: 软链技能\n---\n# Linked\n')
    const root = join(base, 'root')
    await mkdir(root, { recursive: true })
    await symlink(join(real, 'linked'), join(root, 'linked'))
    await symlink(join(base, 'nowhere'), join(root, 'dangling'))
    const { fetchImpl } = fakeUpstream({ 'GET /api/skills/by-normalized-name/linked': jsonResponse(404, { error: 'Not Found' }) })
    const publisher = createPublisher({ fetchImpl, skillRoot: root, baseUrl: 'https://skillpie.cn' })
    const { skill, existing } = await publisher.inspect('linked')
    assert.equal(skill.path, join(root, 'linked'))
    assert.equal(skill.description, '软链技能')
    assert.equal(existing, null)
    await assert.rejects(publisher.inspect('dangling'), (error) => error.code === 'NOT_FOUND')
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})
