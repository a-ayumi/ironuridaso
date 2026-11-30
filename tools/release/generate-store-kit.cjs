'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  startStaticServer,
  launchSwiftShaderBrowser,
  attachErrorCollector,
} = require('../harness/lib/server.cjs');

const ROOT = path.resolve(__dirname, '../..');
const STORE_KIT_DIR = path.join(ROOT, 'dist-release', 'store-kit');
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

function resolveDistDir() {
  const candidates = [
    path.join(ROOT, '.tmp', 'verify-dist'),
    path.join(ROOT, 'dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  throw new Error(
    'ビルド済みディレクトリ（.tmp/verify-dist または dist）が見つかりません。先に npm run build を実行してください。',
  );
}

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const pngSig = '89504e470d0a1a0a';
  if (buf.length < 24 || buf.subarray(0, 8).toString('hex') !== pngSig) {
    throw new Error(`有効な PNG ではありません: ${filePath}`);
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bytes: buf.length,
  };
}

function assertPngSpec(filePath, expectedWidth, expectedHeight) {
  const info = readPngDimensions(filePath);
  if (info.width !== expectedWidth || info.height !== expectedHeight) {
    throw new Error(
      `PNG 解像度不一致 (${path.basename(filePath)}): expected=${expectedWidth}x${expectedHeight}, actual=${info.width}x${info.height}`,
    );
  }
  if (info.bytes > MAX_IMAGE_BYTES) {
    throw new Error(
      `PNG サイズ上限 3MB 超過 (${path.basename(filePath)}): ${(info.bytes / (1024 * 1024)).toFixed(2)} MB`,
    );
  }
  return info;
}

async function capturePureArenaCanvas(browser, port, width, height, seed = 77) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  const errors = attachErrorCollector(page);
  await page.goto(
    `http://127.0.0.1:${port}/?seed=${seed}&autostart=1&mode=spectate&stage=large&lang=en`,
  );
  await page.waitForFunction(() => Boolean(window.__game), null, {
    timeout: 30000,
  });
  await page.evaluate(() => {
    const g = window.__game;
    g.setQuickDockOpen(false);
    g.fastForward(22);
    const hud = document.querySelector('.hud-root');
    if (hud) {
      hud.style.display = 'none';
    }
    return new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
  });
  const buf = await page.screenshot({ type: 'png' });
  await page.close();
  if (errors.length > 0) {
    throw new Error(`ベースアート撮影時エラー: ${errors.join('; ')}`);
  }
  return `data:image/png;base64,${buf.toString('base64')}`;
}

function buildCoverHtml(spec, bgDataUri, iconDataUri) {
  const isPortrait = spec.layout === 'portrait';
  const isBanner = spec.layout === 'banner';
  const isEmbedBg = spec.layout === 'embed';
  const titleSize = Math.round(
    isBanner
      ? spec.height * 0.24
      : isPortrait
        ? spec.width * 0.115
        : spec.width * 0.088,
  );
  const subSize = Math.max(13, Math.round(titleSize * 0.23));
  const iconSize = Math.round(
    isBanner
      ? spec.height * 0.44
      : isPortrait
        ? spec.width * 0.17
        : Math.min(spec.width, spec.height) * 0.14,
  );
  const pad = Math.round(Math.min(spec.width, spec.height) * 0.065);

  const gradientCss = isEmbedBg
    ? 'radial-gradient(circle at 50% 50%, rgba(11,13,17,0.72) 0%, rgba(11,13,17,0.88) 100%)'
    : isPortrait
      ? 'linear-gradient(180deg, rgba(11,13,17,0.92) 0%, rgba(11,13,17,0.68) 28%, rgba(11,13,17,0.12) 56%, rgba(11,13,17,0.62) 100%)'
      : isBanner
        ? 'linear-gradient(90deg, rgba(11,13,17,0.94) 0%, rgba(11,13,17,0.78) 48%, rgba(11,13,17,0.2) 100%)'
        : 'linear-gradient(0deg, rgba(11,13,17,0.92) 0%, rgba(11,13,17,0.58) 34%, rgba(11,13,17,0.12) 68%, rgba(11,13,17,0.34) 100%)';

  const layoutAlignCss = isEmbedBg
    ? `top: ${pad}px; left: ${pad}px; flex-direction: row; align-items: center; opacity: 0.86;`
    : isPortrait
      ? `top: ${Math.round(spec.height * 0.065)}px; left: ${pad}px; right: ${pad}px; flex-direction: column; align-items: center; text-align: center;`
      : isBanner
        ? `top: 50%; left: ${pad}px; transform: translateY(-50%); flex-direction: row; align-items: center;`
        : `bottom: ${pad}px; left: ${pad}px; right: ${pad}px; flex-direction: row; align-items: center;`;

  const subText = isEmbedBg
    ? '2v2 TURF & AI ARENA'
    : '2v2 TURF BATTLE  //  AI TRAINING LEAGUE';

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      html, body {
        width: ${spec.width}px;
        height: ${spec.height}px;
        overflow: hidden;
        background: #0b0d11;
        font-family: "Segoe UI", "Hiragino Kaku Gothic ProN", sans-serif;
      }
      .canvas {
        position: relative;
        width: 100%;
        height: 100%;
        overflow: hidden;
      }
      .bg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: center center;
        filter: contrast(1.08) brightness(${isEmbedBg ? '0.62' : '0.96'});
      }
      .scrim {
        position: absolute;
        inset: 0;
        background: ${gradientCss};
      }
      .frame {
        position: absolute;
        inset: ${Math.max(10, Math.round(pad * 0.36))}px;
        border: 1px solid rgba(255, 255, 255, 0.22);
        border-radius: 12px;
        pointer-events: none;
      }
      .brand {
        position: absolute;
        display: flex;
        gap: ${Math.max(12, Math.round(iconSize * 0.2))}px;
        ${layoutAlignCss}
      }
      .icon {
        width: ${iconSize}px;
        height: ${iconSize}px;
        border-radius: ${Math.max(10, Math.round(iconSize * 0.18))}px;
        border: 2px solid rgba(255, 255, 255, 0.82);
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.72);
        flex-shrink: 0;
      }
      .text-col {
        display: flex;
        flex-direction: column;
        gap: ${Math.max(4, Math.round(subSize * 0.3))}px;
      }
      .kicker {
        font-family: ui-monospace, Consolas, monospace;
        font-size: ${Math.max(11, Math.round(subSize * 0.78))}px;
        font-weight: 700;
        letter-spacing: 0.22em;
        color: #cfd5de;
      }
      .title {
        font-size: ${titleSize}px;
        font-weight: 900;
        line-height: 0.96;
        letter-spacing: 0.08em;
        color: #ffffff;
        text-shadow: 0 6px 24px rgba(0, 0, 0, 0.85);
      }
      .sub {
        font-family: ui-monospace, Consolas, monospace;
        font-size: ${subSize}px;
        font-weight: 700;
        letter-spacing: 0.14em;
        color: #e2e6ed;
      }
    </style>
  </head>
  <body>
    <div class="canvas">
      <img class="bg" src="${bgDataUri}" alt="" />
      <div class="scrim"></div>
      <div class="frame"></div>
      <div class="brand">
        <img class="icon" src="${iconDataUri}" alt="" />
        <div class="text-col">
          <div class="kicker">IRONURIDASO // ぬりだそ</div>
          <div class="title">NURIDASO</div>
          <div class="sub">${subText}</div>
        </div>
      </div>
    </div>
  </body>
</html>`;
}

async function renderCoverImage(browser, spec, bgDataUri, iconDataUri) {
  const page = await browser.newPage({
    viewport: { width: spec.width, height: spec.height },
    deviceScaleFactor: 1,
  });
  await page.setContent(buildCoverHtml(spec, bgDataUri, iconDataUri), {
    waitUntil: 'load',
  });
  fs.mkdirSync(path.dirname(spec.outPath), { recursive: true });
  await page.screenshot({ path: spec.outPath, type: 'png' });
  await page.close();
  return assertPngSpec(spec.outPath, spec.width, spec.height);
}

async function captureGameplayScreenshot(browser, port, spec) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const errors = attachErrorCollector(page);
  await page.goto(`http://127.0.0.1:${port}/${spec.query}`);
  await page.waitForFunction(() => Boolean(window.__game), null, {
    timeout: 30000,
  });
  await page.evaluate((action) => {
    const g = window.__game;
    if (action === 'turf_roster') {
      g.openManager('roster');
      g.fastForward(16);
    } else if (action === 'manual_tps') {
      g.setQuickDockOpen(false);
      g.fastForward(10);
    } else if (action === 'maze_race') {
      g.setQuickDockOpen(false);
      g.fastForward(2);
    } else if (action === 'ai_arena') {
      g.openManager('arena');
      g.fastForward(10);
    }
    return new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
  }, spec.action);
  fs.mkdirSync(path.dirname(spec.outPath), { recursive: true });
  await page.screenshot({ path: spec.outPath, type: 'png' });
  await page.close();
  if (errors.length > 0) {
    throw new Error(
      `スクショ撮影時エラー (${path.basename(spec.outPath)}): ${errors.join('; ')}`,
    );
  }
  return assertPngSpec(spec.outPath, 1280, 720);
}

function writeStoreCopyDoc() {
  const outPath = path.join(STORE_KIT_DIR, 'STORE_COPY.md');
  const content = `# NURIDASO (ぬりだそ) — ポータル提出用ストア文言＆設定ガイド

## 1. 共通メタ情報（English — 海外ポータル主軸）
- **Title**: NURIDASO
- **Short Tagline (80字以内)**: Paint the arena, train your 2v2 AI squad, and climb the tactical turf league!
- **Genre / Category**: Action / Strategy / Auto Battler / Arcade
- **Tags (itch.io 最大10個)**: \`3d\`, \`action\`, \`strategy\`, \`ai\`, \`autobattler\`, \`minimalist\`, \`monochrome\`, \`tactical\`, \`arena\`, \`singleplayer\`
- **Tags (CrazyGames / Poki 候補)**: \`Action\`, \`Strategy\`, \`3D\`, \`Battle\`, \`Arena\`, \`AI\`

### Full Description (English)
**NURIDASO** is a fast-paced monochrome 3D diorama 2v2 turf-painting & AI squad tactics game.

Jump directly into the 3D behind-the-back TPS action yourself, or switch anytime to Overview Spectate mode and train your two AI teammates using a real-time 6-axis hexagon chart and IF-THEN tactical prompts!

#### Key Features
- **Dual Playstyle (Manual TPS + AI Spectate)**: Control your cube fighter directly in 3D TPS view, or watch your custom-built squad execute your strategy from an isometric diorama view.
- **6-Axis Hexagon AI Training**: Allocate points freely between Paint, Aim, Move, Ink, IQ, and Team. Watch novice AIs evolve into ruthless tacticians!
- **5 Shot Patterns & IF-THEN Prompts**: Switch between Standard, Wide 3-Spread, 3-Burst, Sniper, and Wall-Crossing Lob shots, plus conditional AI prompt rules.
- **5 Symmetrical Stages Including Maze Race**: Battle across Small, Bridge, 4-Islands, Large arenas, and a Goal-Rush Maze Race.
- **League Progression & Underground AI Arena**: Climb from D Rookie to S Master, or analyze odds cards and wager CR on AI vs AI exhibition matches.
- **Instant & Lightweight**: Runs offline in your browser in under 1.3 MB with zero server lag.

#### Controls
- **Desktop (TPS Manual)**: \`WASD / Arrow Keys\` Move, \`Mouse / Q / E\` Turn Camera, \`Left Click / Space\` Fire Ink, \`Shift / Right Click\` Swim & Refill Ink in own turf, \`Esc\` Release Cursor
- **Mobile**: Left Virtual Pad to Move, \`SWIM\` & \`FIRE\` buttons on the right.

---

## 2. 日本語版（itch.io 日本語補足・国内紹介用）
- **タイトル**: ぬりだそ（NURIDASO）
- **キャッチコピー**: 白黒箱庭の2vs2塗り陣取りアクション＆六角形AI育成リーグ！
- **紹介文**:
  自分で操作する3D背後TPSバトルと、六角形パラメータ＆IF-THEN作戦プロンプトで味方AIを鍛えてD〜Sリーグ制覇を目指す育成シミュレーションが1画面で融合。5種のショット切替・迷路先着レース・AI観戦オッズ賭場まで軽量クライアント完結で即遊べます。

---

## 3. itch.io HTML5 Embed 推奨設定
- **Kind of project**: \`HTML\`
- **Upload ZIP**: \`dist-release/ironuridaso-itch.zip\`（約 623 kB）
- **Embed options**:
  - Viewport dimensions: \`1280\` × \`720\`
  - Frame option: \`Embed in page\`
  - Mobile friendly: **ON**
  - Fullscreen button: **ON**
  - Automatically start on page load: **OFF**（クリック起動推奨 + \`itch/embed-bg-640x360.png\` 設定）
- **Pricing**: \`$0 or donate\`（PWYW 任意課金）または \`No payments\` で初動検証

---

## 4. CrazyGames / Poki 提出チェックリスト
- [x] **カバー画像 3 種（CrazyGames）**:
  - \`crazygames/cover-landscape-1920x1080.png\` (16:9)
  - \`crazygames/cover-portrait-1080x1620.png\` (2:3)
  - \`crazygames/cover-square-1080x1080.png\` (1:1)
  - 販促テキスト（「Play Now」「Free」等）・ストアバッジ・黒帯・カーソル無し
- [x] **itch.io 画像 3 種**:
  - \`itch/cover-630x500.png\` (315:250)
  - \`itch/banner-960x320.png\`
  - \`itch/embed-bg-640x360.png\`
- [x] **実プレイスクリーンショット 4 枚（1280x720）**:
  - \`screenshots/01-gameplay-turf-1280x720.png\`
  - \`screenshots/02-manual-tps-1280x720.png\`
  - \`screenshots/03-maze-race-1280x720.png\`
  - \`screenshots/04-ai-arena-1280x720.png\`
- [x] **提出 ZIP**:
  - CrazyGames: \`dist-release/ironuridaso-crazygames.zip\`（SDK v3 注入済み・約 623 kB）
  - Poki: \`dist-release/ironuridaso-poki.zip\`（SDK v2 注入済み・約 623 kB）
- **注意**: Poki 本提出は Web 独占条件になる場合があるため、まず \`itch.io\` または \`CrazyGames Basic Launch\` で反応を検証してから本命を決めること。
`;
  fs.mkdirSync(STORE_KIT_DIR, { recursive: true });
  fs.writeFileSync(outPath, content, 'utf8');
  return outPath;
}

async function main() {
  const distDir = resolveDistDir();
  const iconPath = path.join(ROOT, 'public', 'icon-512.png');
  if (!fs.existsSync(iconPath)) {
    throw new Error(`アイコン素材が見つかりません: ${iconPath}`);
  }
  const iconDataUri = `data:image/png;base64,${fs.readFileSync(iconPath).toString('base64')}`;

  const srv = await startStaticServer(distDir);
  const browser = await launchSwiftShaderBrowser();

  try {
    const bgLandscape = await capturePureArenaCanvas(
      browser,
      srv.port,
      1920,
      1080,
      77,
    );
    const bgPortrait = await capturePureArenaCanvas(
      browser,
      srv.port,
      1080,
      1620,
      77,
    );
    const bgSquare = await capturePureArenaCanvas(
      browser,
      srv.port,
      1080,
      1080,
      77,
    );

    const coverSpecs = [
      {
        outPath: path.join(
          STORE_KIT_DIR,
          'crazygames',
          'cover-landscape-1920x1080.png',
        ),
        width: 1920,
        height: 1080,
        layout: 'landscape',
        bg: bgLandscape,
      },
      {
        outPath: path.join(
          STORE_KIT_DIR,
          'crazygames',
          'cover-portrait-1080x1620.png',
        ),
        width: 1080,
        height: 1620,
        layout: 'portrait',
        bg: bgPortrait,
      },
      {
        outPath: path.join(
          STORE_KIT_DIR,
          'crazygames',
          'cover-square-1080x1080.png',
        ),
        width: 1080,
        height: 1080,
        layout: 'square',
        bg: bgSquare,
      },
      {
        outPath: path.join(STORE_KIT_DIR, 'itch', 'cover-630x500.png'),
        width: 630,
        height: 500,
        layout: 'landscape',
        bg: bgLandscape,
      },
      {
        outPath: path.join(STORE_KIT_DIR, 'itch', 'banner-960x320.png'),
        width: 960,
        height: 320,
        layout: 'banner',
        bg: bgLandscape,
      },
      {
        outPath: path.join(STORE_KIT_DIR, 'itch', 'embed-bg-640x360.png'),
        width: 640,
        height: 360,
        layout: 'embed',
        bg: bgLandscape,
      },
    ];

    for (const spec of coverSpecs) {
      const info = await renderCoverImage(browser, spec, spec.bg, iconDataUri);
      console.log(
        `[store-kit] cover OK: ${path.relative(ROOT, spec.outPath)} (${info.width}x${info.height}, ${(info.bytes / 1024).toFixed(1)} kB)`,
      );
    }

    const screenshotSpecs = [
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large&lang=en',
        action: 'turf_roster',
        outPath: path.join(
          STORE_KIT_DIR,
          'screenshots',
          '01-gameplay-turf-1280x720.png',
        ),
      },
      {
        query: '?seed=42&autostart=1&mode=manual&stage=large&lang=en',
        action: 'manual_tps',
        outPath: path.join(
          STORE_KIT_DIR,
          'screenshots',
          '02-manual-tps-1280x720.png',
        ),
      },
      {
        query: '?seed=42&autostart=1&mode=manual&stage=maze&lang=en',
        action: 'maze_race',
        outPath: path.join(
          STORE_KIT_DIR,
          'screenshots',
          '03-maze-race-1280x720.png',
        ),
      },
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large&lang=en',
        action: 'ai_arena',
        outPath: path.join(
          STORE_KIT_DIR,
          'screenshots',
          '04-ai-arena-1280x720.png',
        ),
      },
    ];

    for (const spec of screenshotSpecs) {
      const info = await captureGameplayScreenshot(browser, srv.port, spec);
      console.log(
        `[store-kit] shot OK: ${path.relative(ROOT, spec.outPath)} (${info.width}x${info.height}, ${(info.bytes / 1024).toFixed(1)} kB)`,
      );
    }

    const copyPath = writeStoreCopyDoc();
    console.log(`[store-kit] copy OK: ${path.relative(ROOT, copyPath)}`);
  } finally {
    await browser.close();
    await srv.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
