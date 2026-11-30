'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { checkBundle } = require('./check-bundle.cjs');
const { writeDirectoryZip } = require('./zip-writer.cjs');

const ROOT = path.resolve(__dirname, '../..');
const RELEASE_ROOT = path.join(ROOT, 'dist-release');
const VITE_BIN = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const TARGETS = ['standalone', 'itch', 'crazygames', 'poki'];

function ensureSafeChildDir(parentDir, targetDir) {
  const rel = path.relative(parentDir, targetDir);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`安全な出力先パスではありません: ${targetDir}`);
  }
}

function packPlatform(platform) {
  if (!TARGETS.includes(platform)) {
    throw new Error(`未対応のターゲットです: ${platform}`);
  }
  const outDir = path.join(RELEASE_ROOT, platform);
  const outZip = path.join(RELEASE_ROOT, `ironuridaso-${platform}.zip`);
  ensureSafeChildDir(RELEASE_ROOT, outDir);

  fs.mkdirSync(RELEASE_ROOT, { recursive: true });
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.rmSync(outZip, { force: true });

  execFileSync(process.execPath, [VITE_BIN, 'build', '--outDir', outDir], {
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_PLATFORM: platform,
    },
  });

  writeDirectoryZip(outDir, outZip);
  const summary = checkBundle(outDir, platform, outZip);
  console.log(
    `[release:${platform}] 完了: files=${summary.fileCount}, raw=${(summary.totalBytes / 1024).toFixed(1)} kB, zip=${(summary.zipSizeBytes / 1024).toFixed(1)} kB -> ${path.relative(ROOT, outZip)}`,
  );
  return summary;
}

function main() {
  const arg = process.argv[2] ?? 'all';
  const list = arg === 'all' ? TARGETS : [arg];
  for (const target of list) {
    packPlatform(target);
  }
}

main();
