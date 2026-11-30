'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { collectFiles, listZipEntries } = require('./zip-writer.cjs');

const MAX_PORTAL_BYTES = 20 * 1024 * 1024;
const MAX_PORTAL_FILES = 1500;

const EXPECTED_SDK_BY_PLATFORM = {
  crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
  poki: 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js',
};

function checkBundle(targetDir, platform, zipPath) {
  const errors = [];
  const indexPath = path.join(targetDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    errors.push('出力ルート直下に index.html が存在しません');
  }

  const files = fs.existsSync(targetDir) ? collectFiles(targetDir) : [];
  let totalBytes = 0;
  for (const f of files) {
    totalBytes += fs.statSync(f.fullPath).size;
  }

  if (files.length === 0) {
    errors.push('出力ファイルが 0 件です');
  }
  if (files.length > MAX_PORTAL_FILES) {
    errors.push(
      `ファイル数が上限を超過しています (${files.length} > ${MAX_PORTAL_FILES})`,
    );
  }
  if (totalBytes > MAX_PORTAL_BYTES) {
    errors.push(
      `合計サイズがモバイル上限 20MB を超過しています (${(totalBytes / (1024 * 1024)).toFixed(2)} MB)`,
    );
  }

  if (fs.existsSync(indexPath)) {
    const html = fs.readFileSync(indexPath, 'utf8');
    const urlRefs = [
      ...html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi),
    ];
    for (const match of urlRefs) {
      const ref = match[1];
      if (ref.startsWith('/')) {
        errors.push(`絶対パス参照が含まれています: ${ref}`);
      }
      if (/^https?:\/\//i.test(ref)) {
        const expected = EXPECTED_SDK_BY_PLATFORM[platform];
        if (!expected || ref !== expected) {
          errors.push(`未許可の外部 URL 参照が含まれています: ${ref}`);
        }
      }
    }

    const expectedSdk = EXPECTED_SDK_BY_PLATFORM[platform];
    if (expectedSdk && !html.includes(expectedSdk)) {
      errors.push(`${platform} 用の公式 SDK スクリプトが注入されていません`);
    }
    if (!expectedSdk && /https?:\/\//i.test(html)) {
      errors.push(
        `${platform} ビルドの index.html に不要な外部 URL が含まれています`,
      );
    }
  }

  let zipSizeBytes = 0;
  if (zipPath) {
    if (!fs.existsSync(zipPath)) {
      errors.push(`ZIP ファイルが存在しません: ${zipPath}`);
    } else {
      const zipBuf = fs.readFileSync(zipPath);
      zipSizeBytes = zipBuf.length;
      const entries = listZipEntries(zipBuf);
      if (!entries.includes('index.html')) {
        errors.push('ZIP ルート直下に index.html がありません');
      }
      if (entries.some((e) => e.includes('\\'))) {
        errors.push('ZIP エントリ名にバックスラッシュが含まれています');
      }
      if (entries.length !== files.length) {
        errors.push(
          `ZIP エントリ数 (${entries.length}) と出力ファイル数 (${files.length}) が一致しません`,
        );
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `[release:check:${platform}] 検証失敗:\n- ${errors.join('\n- ')}`,
    );
  }

  return {
    platform,
    fileCount: files.length,
    totalBytes,
    zipSizeBytes,
  };
}

if (require.main === module) {
  const [, , targetDirArg, platformArg = 'standalone', zipArg] = process.argv;
  if (!targetDirArg) {
    console.error(
      '使い方: node tools/release/check-bundle.cjs <dir> <platform> [zipPath]',
    );
    process.exit(1);
  }
  const summary = checkBundle(
    path.resolve(targetDirArg),
    platformArg,
    zipArg ? path.resolve(zipArg) : undefined,
  );
  console.log(
    `[release:check:${summary.platform}] OK: files=${summary.fileCount}, raw=${(summary.totalBytes / 1024).toFixed(1)} kB, zip=${(summary.zipSizeBytes / 1024).toFixed(1)} kB`,
  );
}

module.exports = {
  MAX_PORTAL_BYTES,
  MAX_PORTAL_FILES,
  checkBundle,
};
