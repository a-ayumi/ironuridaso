'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.wasm',
]);

const SKIP_TEXT_SCAN_FILES = new Set([
  'package-lock.json',
  'tools/harness/security-check.cjs',
]);

function toPosix(relPath) {
  return relPath.split(path.sep).join('/');
}

function listFilesFallback(dir, results = []) {
  const skipDirs = new Set([
    '.git',
    'node_modules',
    'dist',
    'dist-release',
    '.tmp',
    'coverage',
  ]);
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = toPosix(path.relative(ROOT, full));
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      if (rel === 'docs/kit' || rel === 'ai_core') continue;
      listFilesFallback(full, results);
    } else {
      results.push(rel);
    }
  }
  return results;
}

function getPublishCandidateFiles() {
  try {
    const output = execFileSync(
      'git',
      [
        '-c',
        'core.quotepath=false',
        'ls-files',
        '--cached',
        '--others',
        '--exclude-standard',
      ],
      { cwd: ROOT, encoding: 'utf8' },
    );
    return output
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return listFilesFallback(ROOT);
  }
}

function findLineNumber(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function scanPattern(relPath, content, regex, label, violations) {
  regex.lastIndex = 0;
  for (const match of content.matchAll(regex)) {
    const idx = match.index ?? 0;
    const line = findLineNumber(content, idx);
    violations.push(`${relPath}:${line} [${label}] 禁止パターン検出`);
  }
}

function main() {
  const files = getPublishCandidateFiles();
  const violations = [];
  let textScanned = 0;

  for (const rel of files) {
    if (/(^|\/)\.env(\.|$)/i.test(rel)) {
      violations.push(
        `${rel} [.env] 環境変数ファイルは公開対象に含められません`,
      );
      continue;
    }
    if (rel.startsWith('docs/kit/') || rel.startsWith('ai_core/')) {
      violations.push(
        `${rel} [local-only] ローカル専用ディレクトリが追跡対象に含まれています`,
      );
      continue;
    }

    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      continue;
    }

    const ext = path.extname(rel).toLowerCase();
    if (BINARY_EXTENSIONS.has(ext) || SKIP_TEXT_SCAN_FILES.has(rel)) {
      continue;
    }

    const content = fs.readFileSync(full, 'utf8');
    textScanned += 1;

    // 1. 全公開対象ファイル共通の機密・ローカルパス検査
    scanPattern(
      rel,
      content,
      /[A-Za-z]:[\\/]Users[\\/]/g,
      'local-path-win',
      violations,
    );
    scanPattern(
      rel,
      content,
      /\/Users\/[A-Za-z0-9._-]+\//g,
      'local-path-mac',
      violations,
    );
    scanPattern(
      rel,
      content,
      /\/home\/[A-Za-z0-9._-]+\//g,
      'local-path-linux',
      violations,
    );
    scanPattern(
      rel,
      content,
      /\b(?:gh[opsu]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|AKIA[0-9A-Z]{16})\b/g,
      'secret-token',
      violations,
    );
    scanPattern(
      rel,
      content,
      /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
      'private-key',
      violations,
    );

    const emailRegex = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
    for (const match of content.matchAll(emailRegex)) {
      const email = match[0];
      const lower = email.toLowerCase();
      if (
        lower.endsWith('@users.noreply.github.com') ||
        lower.endsWith('@example.com') ||
        lower.endsWith('@example.org')
      ) {
        continue;
      }
      const line = findLineNumber(content, match.index ?? 0);
      violations.push(
        `${rel}:${line} [email] 個人メールアドレス形式の記述は禁止です`,
      );
    }

    // 2. ゲーム本体（src/ および index.html）の危険構文・不要外部通信検査
    if (rel.startsWith('src/') || rel === 'index.html') {
      scanPattern(
        rel,
        content,
        /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b|document\.write\s*\(|\beval\s*\(|new\s+Function\s*\(/g,
        'unsafe-dom-or-eval',
        violations,
      );
      scanPattern(
        rel,
        content,
        /\b(?:fetch|sendBeacon)\s*\(|\b(?:XMLHttpRequest|WebSocket)\b|https?:\/\//g,
        'external-network',
        violations,
      );
    }
  }

  if (violations.length > 0) {
    console.error(
      '[verify:security] セキュリティ・情報漏洩検査で違反を検出しました:',
    );
    for (const v of violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }

  console.log(
    `[verify:security] 正常終了: 公開対象 ${files.length} 件（テキスト検査 ${textScanned} 件）で違反 0 件`,
  );
}

main();
