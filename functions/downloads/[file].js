/**
 * Cloudflare Pages Edge Function: /downloads/:file
 * 通过自有域名 https://jiangtou.tech/downloads/... 流式代理 GitHub Releases 官方安装包，
 * 无需外币卡开通 R2，同时让国内校园网/宽带用户不直连 GitHub 也能高速断点续传下载。
 */
const ALLOWED_FILES = {
  'Jiangtou-Desktop-Pro-win64-v2.9.0.zip':
    'https://github.com/zacorcc0120/jiangtou-website/releases/download/v2.9.0/Jiangtou-Desktop-Pro-win64-v2.9.0.zip',
  'Jiangtou-Desktop-Pro-macOS-v2.9.0.zip':
    'https://github.com/zacorcc0120/jiangtou-website/releases/download/v2.9.0/Jiangtou-Desktop-Pro-macOS-v2.9.0.zip',
};

export async function onRequest(context) {
  const { request, params } = context;
  const file = Array.isArray(params.file) ? params.file.join('/') : String(params.file || '');
  const upstreamUrl = ALLOWED_FILES[file];

  if (!upstreamUrl) {
    return new Response('File not found', { status: 404 });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const fwdHeaders = new Headers();
  const range = request.headers.get('Range');
  if (range) fwdHeaders.set('Range', range);
  fwdHeaders.set('User-Agent', 'JiangtouTech-EdgeDownloader/1.0');

  const upstream = await fetch(upstreamUrl, {
    method: request.method,
    headers: fwdHeaders,
    redirect: 'follow',
  });

  if (!upstream.ok && upstream.status !== 206) {
    return Response.redirect(upstreamUrl, 302);
  }

  const resHeaders = new Headers();
  for (const key of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
    const val = upstream.headers.get(key);
    if (val) resHeaders.set(key, val);
  }
  if (!resHeaders.has('content-type')) {
    resHeaders.set('content-type', 'application/zip');
  }
  resHeaders.set('content-disposition', `attachment; filename="${file}"`);
  resHeaders.set('cache-control', 'public, max-age=86400');

  return new Response(request.method === 'HEAD' ? null : upstream.body, {
    status: upstream.status,
    headers: resHeaders,
  });
}
