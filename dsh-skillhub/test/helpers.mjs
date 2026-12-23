/**
 * 测试公用小工具:假上游 fetch、假凭据服务、手搓 zip(STORE)、假 CLI token。
 * 只给 test/ 下的用例用,不进 npm 包。
 */

function jsonResponse(status, body, headers = {}) {
  const raw = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[String(name).toLowerCase()] ?? null },
    text: async () => raw.toString('utf8'),
    arrayBuffer: async () => raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength),
  }
}

/** routes: { 'GET /api/x': (call, url) => jsonResponse | jsonResponse } */
function fakeUpstream(routes) {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    const parsed = new URL(url)
    const call = {
      url,
      method: init.method ?? 'GET',
      path: parsed.pathname,
      search: parsed.searchParams,
      headers: init.headers ?? {},
      body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
    }
    calls.push(call)
    const route = routes[`${call.method} ${call.path}`]
    if (!route) return jsonResponse(404, { message: `no route for ${call.method} ${call.path}` })
    return typeof route === 'function' ? route(call, parsed) : route
  }
  return { fetchImpl, calls }
}

function fakeCredentials(initial = {}) {
  const records = new Map(Object.entries(initial))
  return {
    records,
    readRecord: async (key) => records.get(key),
    modifyRecord: async (key, mutate) => {
      const next = await mutate(records.get(key))
      if (next === undefined || next === null) records.delete(key)
      else records.set(key, next)
      return next
    },
    deleteRecord: async (key) => { records.delete(key) },
  }
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
/** entries: [{ name, data }],全部 STORE(不压缩)。 */
function makeZip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name)
    const data = Buffer.from(entry.data)
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0x21, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.byteLength, 18)
    local.writeUInt32LE(data.byteLength, 22)
    local.writeUInt16LE(name.byteLength, 26)
    local.writeUInt16LE(0, 28)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0, 10)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(data.byteLength, 20)
    central.writeUInt32LE(data.byteLength, 24)
    central.writeUInt16LE(name.byteLength, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, name, data)
    centrals.push(central, name)
    offset += local.byteLength + name.byteLength + data.byteLength
  }
  const centralDirectory = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(centrals.length / 2, 8)
  eocd.writeUInt16LE(centrals.length / 2, 10)
  eocd.writeUInt32LE(centralDirectory.byteLength, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralDirectory, eocd])
}

const makeToken = (expiresAtMS) => `${Buffer.from(JSON.stringify({ sub: 'u1', username: 'jensen', displayName: 'Jensen', role: 'USER', exp: Math.floor(expiresAtMS / 1000), scope: 'cli' })).toString('base64url')}.sig`
const BEARER = (token) => ({ authorization: `Bearer ${token}` })

export { jsonResponse, fakeUpstream, fakeCredentials, crc32, makeZip, makeToken, BEARER }
