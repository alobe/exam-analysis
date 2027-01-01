import { bodyFor, parseResponse, requestError } from './model.js'
import http from 'node:http'
import https from 'node:https'
import { lookup } from 'node:dns/promises'
import ip from 'ipaddr.js'
import { readFile } from 'node:fs/promises'

const fail = (msg) => {
  throw new Error(msg)
}
async function call({
  base,
  model,
  key,
  images,
  rule,
  max,
  mode,
  test,
  reasoning_effort,
  questions,
}) {
  if (!model?.trim() || !base?.trim()) fail('请填写模型名称和接口地址')
  const local = base === 'local' && process.env.LOCAL_MODEL_URL
  if (base === 'local' && !local)
    fail('此服务器未配置 LOCAL_MODEL_URL，请使用公网 HTTPS 接口')
  const url = new URL(local || base)
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (!local && url.protocol !== 'https:')
  )
    fail('请使用无参数的 HTTPS 接口地址')
  url.pathname = url.pathname.replace(/\/+$/, '')
  if (!url.pathname.endsWith('/chat/completions'))
    url.pathname = url.pathname.replace(/\/$/, '') + '/chat/completions'
  const { address, family } = await lookup(url.hostname.replace(/^\[|\]$/g, ''))
  if (!local && ip.process(address).range() !== 'unicast')
    fail('仅允许公网模型地址，私有模型请由管理员配置 local')
  if (
    !test &&
    (!images?.length ||
      images.length > 10 ||
      images.some((x) => !/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(x)))
  )
    fail('图片格式或数量不正确')
  const body = bodyFor({
    model,
    images,
    rule,
    max,
    mode,
    test,
    reasoning_effort,
    questions,
  })
  return new Promise((resolve, reject) => {
    const request = (url.protocol === 'https:' ? https : http).request(
      url,
      {
        method: 'POST',
        agent: false,
        family,
        lookup: (h, o, cb) => cb(null, address, family),
        signal: AbortSignal.timeout(120000),
        headers: {
          'Content-Type': 'application/json',
          ...(key ? { Authorization: 'Bearer ' + key } : {}),
        },
      },
      (res) => {
        let raw = ''
        res.setEncoding('utf8')
        res.on('data', (s) => {
          raw += s
          if (raw.length > 2000000) request.destroy(new Error('响应过大'))
        })
        res.on('error', reject)
        res.on('end', () => {
          try {
            if (res.statusCode !== 200)
              fail(requestError(res.statusCode, reasoning_effort))
            resolve(parseResponse(raw, test, mode))
          } catch (e) {
            reject(e)
          }
        })
      },
    )
    request.on('error', reject)
    request.end(body)
  })
}
http
  .createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (
      req.url === '/api/model' &&
      req.method === 'POST' &&
      req.headers['content-type'] === 'application/json'
    ) {
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('Cache-Control', 'no-store')
      try {
        let body = ''
        for await (const chunk of req.setEncoding('utf8')) {
          body += chunk
          if (body.length > 32000000) fail('图片过大，请减少页数')
        }
        res.end(JSON.stringify(await call(JSON.parse(body))))
      } catch (e) {
        res.statusCode = 400
        res.end(
          JSON.stringify({
            error:
              e instanceof SyntaxError
                ? '返回格式异常，请确认模型支持图片和 JSON 输出'
                : /^[\u4e00-\u9fa5]/.test(e.message)
                  ? e.message
                  : '连接失败或超时，请检查模型服务和接口地址',
          }),
        )
      }
      return
    }
    try {
      const path = req.url.split('?')[0]
      const file = path === '/' ? '/index.html' : path
      if (file === '/index.html') res.setHeader('Cache-Control', 'no-cache')
      if (!/^\/(index\.html|assets\/[\w.-]+\.(css|js))$/.test(file)) fail('')
      const data = await readFile('dist' + file)
      res.setHeader(
        'Content-Type',
        { js: 'text/javascript', css: 'text/css', html: 'text/html' }[
          file.split('.').pop()
        ] + '; charset=utf-8',
      )
      res.end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
  .listen(process.env.PORT || 3000, '0.0.0.0')
