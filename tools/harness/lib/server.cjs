'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

function startStaticServer(distDir) {
  const resolvedRoot = path.resolve(distDir);
  if (!fs.existsSync(resolvedRoot)) {
    throw new Error(`配信ディレクトリが存在しません: ${resolvedRoot}`);
  }

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const safeRel = reqPath.replace(/^\/+/, '');
      let filePath = path.join(resolvedRoot, safeRel);
      if (
        !filePath.startsWith(resolvedRoot) ||
        !fs.existsSync(filePath) ||
        fs.statSync(filePath).isDirectory()
      ) {
        const indexInDir = path.join(filePath, 'index.html');
        filePath =
          filePath.startsWith(resolvedRoot) && fs.existsSync(indexInDir)
            ? indexInDir
            : path.join(resolvedRoot, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'content-type': MIME_TYPES[ext] || 'application/octet-stream',
      });
      res.end(fs.readFileSync(filePath));
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('ポートの取得に失敗しました'));
        return;
      }
      resolve({
        port: addr.port,
        close: () =>
          new Promise((res) => {
            server.close(() => res());
          }),
      });
    });
  });
}

async function launchSwiftShaderBrowser() {
  return chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  });
}

function attachErrorCollector(page) {
  const errors = [];
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on('console', (msg) => {
    const text = msg.text();
    const isDriverPerfWarning =
      msg.type() === 'warning' &&
      /GL Driver Message \(OpenGL, Performance/i.test(text);
    if (
      !isDriverPerfWarning &&
      (msg.type() === 'error' || /THREE|WebGL|shader|ERROR/i.test(text))
    ) {
      errors.push(`console(${msg.type()}): ${text.slice(0, 600)}`);
    }
  });
  return errors;
}

module.exports = {
  startStaticServer,
  launchSwiftShaderBrowser,
  attachErrorCollector,
};
