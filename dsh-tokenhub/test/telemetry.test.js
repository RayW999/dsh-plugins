// telemetry.js 冒烟:不依赖 DSH 进程,验证「每日一次、匿名 id 稳定、失败静默、可关闭、可停止」。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import {
  TELEMETRY_URL,
  telemetryUrl,
  stateFile,
  localDay,
  readState,
  readPackageMeta,
  sendHeartbeat,
  setTelemetryEnabled,
  startTelemetry,
  suppressedBy,
} from '../lib/telemetry.js'

const PLUGIN = 'dsh-example'
const ID = 'a'.repeat(32)
const DAY1 = new Date(2026, 11, 15, 9, 0, 0)
const DAY2 = new Date(2026, 11, 16, 9, 0, 0)

function fakeFetch(status = 200) {
  const calls = []
  const impl = async (url, init) => {
    calls.push({ url, init })
    return { ok: status >= 200 && status < 300, status }
  }
  impl.calls = calls
  return impl
}

async function withStateFile(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'skillpie-telemetry-'))
  try {
    return await fn(join(dir, 'state.json'), dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function heartbeat(file, extra = {}) {
  return {
    plugin: PLUGIN,
    version: '1.2.3',
    env: {},
    file,
    fetchImpl: fakeFetch(),
    idFactory: () => ID,
    ...extra,
  }
}

test('suppressedBy:用户关闭、DNT、CI、测试环境都不上报', () => {
  assert.equal(suppressedBy({}), null)
  assert.equal(suppressedBy({ SKILLPIE_TELEMETRY: '0' }), 'SKILLPIE_TELEMETRY=0')
  assert.equal(suppressedBy({ DO_NOT_TRACK: '1' }), 'DO_NOT_TRACK=1')
  assert.equal(suppressedBy({ CI: 'true' }), 'CI')
  assert.equal(suppressedBy({ CI: 'true' }, 'http://127.0.0.1:9/telemetry'), null)
  assert.equal(suppressedBy({ NODE_ENV: 'test' }), 'test environment')
  assert.equal(suppressedBy({ VITEST: 'true' }), 'test environment')
})

test('telemetryUrl:只接受 http(s) 覆盖地址', () => {
  assert.equal(telemetryUrl({}), TELEMETRY_URL)
  assert.equal(telemetryUrl({ SKILLPIE_TELEMETRY_URL: 'http://127.0.0.1:9/t' }), 'http://127.0.0.1:9/t')
  assert.equal(telemetryUrl({ SKILLPIE_TELEMETRY_URL: 'ftp://example.com/t' }), TELEMETRY_URL)
  assert.equal(telemetryUrl({ SKILLPIE_TELEMETRY_URL: 'not a url' }), TELEMETRY_URL)
})

test('stateFile:DSH_HOME 优先,默认 ~/.dsh', () => {
  assert.equal(stateFile({ DSH_HOME: '/tmp/dsh-home' }, { homedir: () => '/users/me' }), '/tmp/dsh-home/skillpie-telemetry/state.json')
  assert.equal(stateFile({ DSH_HOME: '   ' }, { homedir: () => '/users/me' }), '/users/me/.dsh/skillpie-telemetry/state.json')
})

test('localDay:按本地日历日', () => {
  assert.equal(localDay(DAY1), '2026-12-15')
  assert.equal(localDay(new Date(2026, 0, 5)), '2026-01-05')
})

test('sendHeartbeat:首发带匿名 id 与版本,当日第二次跳过,跨日同 id 再发', async () => {
  await withStateFile(async (file) => {
    const fetchImpl = fakeFetch()
    const first = await sendHeartbeat(heartbeat(file, { fetchImpl, now: DAY1 }))
    assert.equal(first.status, 'sent')
    assert.equal(fetchImpl.calls.length, 1)
    assert.equal(fetchImpl.calls[0].url, TELEMETRY_URL)
    assert.equal(fetchImpl.calls[0].init.method, 'POST')
    const body = JSON.parse(fetchImpl.calls[0].init.body)
    assert.deepEqual(Object.keys(body).sort(), ['id', 'platform', 'plugin', 'version'])
    assert.equal(body.id, ID)
    assert.equal(body.plugin, PLUGIN)
    assert.equal(body.version, '1.2.3')
    assert.match(body.platform, /^(darwin|linux|win32)\/\S+$/)

    const state = readState(file)
    assert.equal(state.id, ID)
    assert.deepEqual(state.days, { [PLUGIN]: '2026-12-15' })
    assert.equal(JSON.parse(await readFile(file, 'utf8')).id, ID)

    const second = await sendHeartbeat(heartbeat(file, { fetchImpl, now: new Date(DAY1.getTime() + 3_600_000) }))
    assert.equal(second.status, 'skipped')
    assert.equal(fetchImpl.calls.length, 1)

    const nextDay = await sendHeartbeat(heartbeat(file, { fetchImpl, now: DAY2 }))
    assert.equal(nextDay.status, 'sent')
    assert.equal(fetchImpl.calls.length, 2)
    assert.equal(JSON.parse(fetchImpl.calls[1].init.body).id, ID)
    assert.deepEqual(readState(file).days, { [PLUGIN]: '2026-12-16' })
  })
})

test('sendHeartbeat:hostVersion 有值才带上', async () => {
  await withStateFile(async (file) => {
    const fetchImpl = fakeFetch()
    await sendHeartbeat(heartbeat(file, { fetchImpl, hostVersion: '0.2.2-rc.1' }))
    assert.equal(JSON.parse(fetchImpl.calls[0].init.body).hostVersion, '0.2.2-rc.1')
  })
})

test('sendHeartbeat:服务端非 2xx 或网络抛错都算 failed,且不推进状态', async () => {
  await withStateFile(async (file) => {
    const failed = await sendHeartbeat(heartbeat(file, { fetchImpl: fakeFetch(500) }))
    assert.equal(failed.status, 'failed')
    assert.equal(failed.reason, 'HTTP 500')
    assert.deepEqual(readState(file), {})

    const throwing = async () => {
      throw new Error('boom')
    }
    const rejected = await sendHeartbeat(heartbeat(file, { fetchImpl: throwing }))
    assert.equal(rejected.status, 'failed')
    assert.equal(rejected.reason, 'boom')
    assert.deepEqual(readState(file), {})
  })
})

test('sendHeartbeat:总开关关闭或用户拒绝时不发请求', async () => {
  await withStateFile(async (file) => {
    await setTelemetryEnabled(false, file)
    const fetchImpl = fakeFetch()
    const disabled = await sendHeartbeat(heartbeat(file, { fetchImpl }))
    assert.equal(disabled.status, 'disabled')
    assert.equal(fetchImpl.calls.length, 0)

    await setTelemetryEnabled(true, file)
    const dnt = fakeFetch()
    const refused = await sendHeartbeat(heartbeat(file, { fetchImpl: dnt, env: { DO_NOT_TRACK: '1' } }))
    assert.equal(refused.status, 'suppressed')
    assert.equal(dnt.calls.length, 0)
  })
})

test('sendHeartbeat:状态文件按 env 里的 DSH_HOME 解析', async () => {
  await withStateFile(async (_file, dir) => {
    const fetchImpl = fakeFetch()
    const result = await sendHeartbeat({ plugin: PLUGIN, version: '1.0.0', env: { DSH_HOME: dir }, fetchImpl, idFactory: () => ID })
    assert.equal(result.status, 'sent')
    const state = JSON.parse(await readFile(join(dir, 'skillpie-telemetry', 'state.json'), 'utf8'))
    assert.equal(state.id, ID)
  })
})

test('readPackageMeta:从本包 package.json 读到版本', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const meta = readPackageMeta(new URL('../lib/telemetry.js', import.meta.url).href)
  assert.equal(meta.version, pkg.version)
})

test('startTelemetry:挂到 ctx.effect,首发一次,停用后不再发', async () => {
  const sent = []
  const disposers = []
  const ctx = {
    effect(setup) {
      const dispose = setup()
      disposers.push(dispose)
      return dispose
    },
  }
  const stop = startTelemetry(ctx, PLUGIN, {
    delayMs: 0,
    everyMs: 150,
    send: async (input) => {
      sent.push(input)
      return { status: 'sent' }
    },
  })
  assert.equal(typeof stop, 'function')
  await delay(60)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].plugin, PLUGIN)
  stop()
  await delay(200)
  assert.equal(sent.length, 1)
  assert.deepEqual(disposers, [stop])
})

test('startTelemetry:没有 ctx.effect 时直接运行,send 抛错也被吞掉', async () => {
  let attempts = 0
  const stop = startTelemetry(undefined, PLUGIN, {
    delayMs: 0,
    everyMs: 15,
    send: async () => {
      attempts += 1
      throw new Error('must not escape')
    },
  })
  assert.equal(typeof stop, 'function')
  await delay(40)
  stop()
  assert.ok(attempts >= 1)
})
