const crypto = require('crypto')
const { run } = require('./action')
const http = require('./http')

const KEY_HEADER = 'x-erp-screen-key'

function hasScreenKey (params) {
  const expected = params.ERP_SCREEN_KEY
  const given = params.__ow_headers && params.__ow_headers[KEY_HEADER]
  if (typeof expected !== 'string' || !expected || typeof given !== 'string' || !given) return false
  const digest = (value) => crypto.createHash('sha256').update(value).digest()
  return crypto.timingSafeEqual(digest(expected), digest(given))
}

function page (title) {
  const safeTitle = String(title || 'ERP').replace(/[<>&"]/g, '')
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
</head>
<body>
  <noscript>You need to enable JavaScript to run this app.</noscript>
  <div id="root"></div>
  <script>
    (function () {
      var base = location.pathname.replace(/\\/?$/, '/');
      var css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = base + 'app.css';
      document.head.appendChild(css);
      var js = document.createElement('script');
      js.type = 'module';
      js.src = base + 'app.js';
      document.body.appendChild(js);
    })();
  </script>
</body>
</html>`
}

function text (body, contentType) {
  return { statusCode: 200, headers: { 'Content-Type': contentType, 'Cache-Control': 'no-store' }, body }
}

async function serveScreen (params, { assets, handlers, collections }) {
  const segments = http.segments(params)
  const method = http.method(params)

  if (segments.length === 0 && method === 'GET') {
    return text(page(params.ERP_DISPLAY_NAME), 'text/html; charset=utf-8')
  }
  if (segments.length === 1 && method === 'GET' && segments[0] === 'app.js') {
    return text(assets.js, 'text/javascript; charset=utf-8')
  }
  if (segments.length === 1 && method === 'GET' && segments[0] === 'app.css') {
    return text(assets.css, 'text/css; charset=utf-8')
  }
  if (segments[0] !== 'api') {
    return http.fail(404, 'NO_ROUTE', `No route for ${method} /${segments.join('/')}.`)
  }

  if (!params.ERP_SCREEN_KEY) {
    return http.fail(503, 'SCREEN_KEY_UNSET', 'This ERP was deployed without a screen key. Redeploy it from Demo Builder.')
  }
  if (!hasScreenKey(params)) {
    return http.fail(401, 'SCREEN_KEY_REQUIRED', 'Open the ERP from Demo Builder: this call needs the key in its link.')
  }

  const target = handlers[segments[1]]
  if (!target) {
    return http.fail(404, 'NO_ROUTE', `No ERP action named ${segments[1] || '(none)'}.`)
  }

  const forwarded = { ...params, __ow_path: `/${segments.slice(2).join('/')}` }
  delete forwarded.ERP_SCREEN_KEY
  return run(forwarded, target.handler, { openInMaintenance: Boolean(target.openInMaintenance), collections })
}

module.exports = { serveScreen, hasScreenKey, KEY_HEADER }
