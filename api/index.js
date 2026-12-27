module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Kadr-Cookie, X-Kadr-Ref');
  res.setHeader('Access-Control-Expose-Headers', 'X-Kadr-Set-Cookie, X-Kadr-Final-Url');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  const reqUrl = new URL(req.url || '/', 'https://localhost');
  if (reqUrl.searchParams.get('test') === '1') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 200;
    return res.end(JSON.stringify({ ok: true, service: 'kadr', host: 'vercel' }));
  }

  const targetParam = reqUrl.searchParams.get('url') || '';
  let target;
  try {
    target = new URL(targetParam);
  } catch (e) {
    res.statusCode = 400;
    return res.end('Bad url');
  }

  const allowedHosts = ['cinemar.cc', 'cinemap.cc'];
  if (
    target.protocol !== 'https:' ||
    !allowedHosts.includes(target.hostname) ||
    !target.pathname.startsWith('/embed/')
  ) {
    res.statusCode = 403;
    return res.end('Forbidden target');
  }

  let ref = req.headers['x-kadr-ref'] || reqUrl.searchParams.get('ref') || 'https://kinogo.luxury/';
  try {
    const ru = new URL(String(ref));
    if (ru.origin !== 'https://kinogo.luxury') ref = 'https://kinogo.luxury/';
  } catch (e) {
    ref = 'https://kinogo.luxury/';
  }

  const isPost = req.method === 'POST';
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
    'Referer': isPost ? target.href : String(ref),
    'Sec-Fetch-Dest': 'iframe',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': isPost ? 'same-origin' : 'cross-site',
    'Upgrade-Insecure-Requests': '1'
  };

  const init = {
    method: isPost ? 'POST' : 'GET',
    headers,
    redirect: 'follow'
  };

  if (isPost) {
    headers['Origin'] = target.origin;
    const ct = req.headers['content-type'];
    if (ct) headers['Content-Type'] = ct;

    if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) {
      init.body = req.body;
    } else if (req.body && typeof req.body === 'object') {
      if (ct && ct.includes('application/json')) {
        init.body = JSON.stringify(req.body);
      } else {
        init.body = new URLSearchParams(req.body).toString();
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
    } else {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      init.body = Buffer.concat(chunks);
    }
  }

  const ck = req.headers['x-kadr-cookie'];
  if (ck) headers['Cookie'] = String(ck);

  try {
    const upstream = await fetch(target.href, init);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'text/html; charset=utf-8');
    res.setHeader('X-Kadr-Final-Url', upstream.url || target.href);

    let setCookies = [];
    if (typeof upstream.headers.getSetCookie === 'function') {
      setCookies = upstream.headers.getSetCookie();
    } else {
      const sc = upstream.headers.get('set-cookie');
      if (sc) setCookies = [sc];
    }
    if (setCookies.length) {
      res.setHeader('X-Kadr-Set-Cookie', setCookies.map(c => c.split(';')[0]).join('; '));
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    res.statusCode = upstream.status;
    return res.end(buf);
  } catch (e) {
    res.statusCode = 502;
    return res.end('Upstream error: ' + String((e && e.message) || e));
  }
};
