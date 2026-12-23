const API_ORIGIN = 'https://murumba-api.onrender.com'

export async function onRequest(context) {
  const url = new URL(context.request.url)
  const target = `${API_ORIGIN}${url.pathname}${url.search}`

  const headers = new Headers(context.request.headers)
  headers.delete('host')
  headers.delete('cf-connecting-ip')
  headers.delete('cf-ray')
  headers.delete('cf-visitor')
  headers.delete('x-forwarded-for')
  headers.delete('x-forwarded-proto')
  headers.delete('x-real-ip')

  const hasBody = !['GET', 'HEAD'].includes(context.request.method)
  const body = hasBody ? await context.request.arrayBuffer() : undefined

  const upstream = await fetch(target, {
    method: context.request.method,
    headers,
    body,
    redirect: 'manual',
  })

  const responseHeaders = new Headers(upstream.headers)
  responseHeaders.delete('content-encoding')
  responseHeaders.delete('content-length')

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  })
}
