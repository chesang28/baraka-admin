// Serves the admin screens for the browser tests (the API is faked inside each test).
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const TYPES = { '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.html': 'text/html', '.svg': 'image/svg+xml', '.css': 'text/css' };
function start(port = 8768) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p === '/') p = '/admin-frontend/index.html';
      if (p === '/sw.js') p = '/admin-frontend/sw.js';
      if (p.startsWith('/b/')) p = '/admin-frontend/portal.html';
      if (p.startsWith('/q/')) p = '/admin-frontend/quote.html';
      const file = path.join(root, path.normalize(p));
      if (!file.startsWith(path.join(root, 'admin-frontend'))) { res.writeHead(404); return res.end(); }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'text/html' }); res.end(data);
      });
    }).listen(port, () => resolve(server));
  });
}
module.exports = { start };
