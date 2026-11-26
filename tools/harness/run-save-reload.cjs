'use strict';

const {
  startStaticServer,
  launchSwiftShaderBrowser,
  attachErrorCollector,
} = require('./lib/server.cjs');

const SAVE_KEY = 'ironuridaso_save_v1';

async function main() {
  const distDir = process.argv[2] || '.tmp/verify-dist';
  const srv = await startStaticServer(distDir);
  const browser = await launchSwiftShaderBrowser();

  try {
    const page = await browser.newPage({
      viewport: { width: 640, height: 480 },
    });
    const errors = attachErrorCollector(page);

    await page.goto(
      `http://127.0.0.1:${srv.port}/?seed=42&autostart=1&mode=spectate&stage=large`,
    );
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });

    const before = await page.evaluate(() => {
      const g = window.__game;
      g.setRenderEnabled(false);
      // IQ 再配分・プロンプト編集 + 試合途中 20 秒早送り
      g.world.applyPreset('w1', 'ambush');
      g.world.applyPreset('w2', 'center');
      g.setShotPattern('w1', 'sniper');
      g.setShotPattern('w2', 'lob');
      g.setSoundEnabled(false);
      g.world.updatePrompt('w1', 0, {
        when: 'losing_turf',
        action: 'paint_unpainted',
        enabled: true,
      });
      g.fastForward(20);
      const saved = g.save();
      const rawJson = window.localStorage.getItem('ironuridaso_save_v1');
      return { saved, state: g.state(), career: g.career(), rawJson };
    });

    if (!before.saved || !before.rawJson) {
      throw new Error('セーブ保存が false または localStorage 空でした');
    }

    // 別ステージ(small)でリロードしてから large + 育成状態を復元検証
    await page.goto(
      `http://127.0.0.1:${srv.port}/?seed=42&autostart=1&mode=spectate&stage=small`,
    );
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });

    const after = await page.evaluate(() => {
      const g = window.__game;
      g.setRenderEnabled(false);
      const loadRes = g.loadSaved();
      return { loadRes, state: g.state(), career: g.career() };
    });

    if (!after.loadRes.ok) {
      throw new Error(`セーブ復元に失敗: ${after.loadRes.error}`);
    }

    const mismatch = [];
    if (before.state.stageId !== 'large' || after.state.stageId !== 'large') {
      mismatch.push(
        `stageId 不一致 (before=${before.state.stageId}, after=${after.state.stageId})`,
      );
    }
    if (before.state.seed !== after.state.seed) {
      mismatch.push(
        `seed 不一致 (${before.state.seed} !== ${after.state.seed})`,
      );
    }
    if (
      Math.round(before.state.elapsedSec * 100) !==
      Math.round(after.state.elapsedSec * 100)
    ) {
      mismatch.push(
        `elapsedSec 不一致 (${before.state.elapsedSec} !== ${after.state.elapsedSec})`,
      );
    }
    if (before.state.whiteCount !== after.state.whiteCount) {
      mismatch.push(
        `whiteCount 不一致 (${before.state.whiteCount} !== ${after.state.whiteCount})`,
      );
    }
    if (before.state.blackCount !== after.state.blackCount) {
      mismatch.push(
        `blackCount 不一致 (${before.state.blackCount} !== ${after.state.blackCount})`,
      );
    }
    if (
      Math.abs(before.state.playerUnit.x - after.state.playerUnit.x) > 0.001 ||
      Math.abs(before.state.playerUnit.z - after.state.playerUnit.z) > 0.001
    ) {
      mismatch.push('playerUnit 位置不一致');
    }
    if (
      JSON.stringify(before.career.members[0].intel) !==
      JSON.stringify(after.career.members[0].intel)
    ) {
      mismatch.push('W-1 intel 再配分状態が不一致');
    }
    if (
      JSON.stringify(before.career.members[1].intel) !==
      JSON.stringify(after.career.members[1].intel)
    ) {
      mismatch.push('W-2 intel 再配分状態が不一致');
    }
    if (
      before.career.members[0].shotPattern !==
        after.career.members[0].shotPattern ||
      before.career.members[1].shotPattern !==
        after.career.members[1].shotPattern
    ) {
      mismatch.push('shotPattern 復元状態が不一致');
    }
    if (before.rawJson.includes('"version":5') === false) {
      mismatch.push('SaveSchema version が 5 ではありません');
    }
    if (
      JSON.stringify(before.career.members[0].prompts[0]) !==
      JSON.stringify(after.career.members[0].prompts[0])
    ) {
      mismatch.push('W-1 プロンプト編集状態が不一致');
    }

    // 1. v4 改ざんデータ: IQ ポイント上限超過の拒否
    const parsedValid = JSON.parse(before.rawJson);
    const iqOverflow = structuredClone(parsedValid);
    iqOverflow.career.members[0].intel.clusterScan = 10;
    iqOverflow.career.members[0].intel.highGroundFocus = 10;
    iqOverflow.career.members[0].intel.flankStealth = 10;
    await page.evaluate(
      ({ key, payload }) => {
        window.localStorage.setItem(key, JSON.stringify(payload));
      },
      { key: SAVE_KEY, payload: iqOverflow },
    );
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });
    const iqCheck = await page.evaluate(() => window.__game.loadSaved());
    if (iqCheck.ok) {
      mismatch.push('IQ ポイント上限超過データが誤って受理されました');
    }

    // 2. v4 改ざんデータ: 基礎能力ポイント上限超過の拒否
    const statOverflow = structuredClone(parsedValid);
    statOverflow.career.members[0].stats.paintPower = 10;
    statOverflow.career.members[0].stats.combat = 10;
    await page.evaluate(
      ({ key, payload }) => {
        window.localStorage.setItem(key, JSON.stringify(payload));
      },
      { key: SAVE_KEY, payload: statOverflow },
    );
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });
    const statCheck = await page.evaluate(() => window.__game.loadSaved());
    if (statCheck.ok) {
      mismatch.push('基礎能力ポイント上限超過データが誤って受理されました');
    }

    // 3. 旧バージョン (v3) セーブ拒否
    await page.evaluate((key) => {
      window.localStorage.setItem(
        key,
        JSON.stringify({ version: 3, stageId: 'large', seed: 42 }),
      );
    }, SAVE_KEY);
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });
    const legacyCheck = await page.evaluate(() => window.__game.loadSaved());
    if (legacyCheck.ok) {
      mismatch.push('旧バージョン(v3)セーブデータが誤って受理されました');
    }

    // 4. 構文破損 JSON 拒否
    await page.evaluate((key) => {
      window.localStorage.setItem(key, '{invalid-json');
    }, SAVE_KEY);
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });
    const invalidJsonCheck = await page.evaluate(() =>
      window.__game.loadSaved(),
    );
    if (invalidJsonCheck.ok) {
      mismatch.push('構文破損 JSON が誤って受理されました');
    }

    if (errors.length > 0) {
      mismatch.push(`ブラウザエラー検出: ${errors.join('; ')}`);
    }

    if (mismatch.length > 0) {
      console.error('[verify:save] 検証失敗:');
      for (const m of mismatch) console.error('  -', m);
      process.exitCode = 1;
    } else {
      console.log(
        `[verify:save] 成功: v5(large) IQ/ショット再配分・プロンプト・盤面復元一致 (elapsed=${after.state.elapsedSec}s, white=${after.state.whiteCount}, black=${after.state.blackCount}) および上限超過・旧v3・破損JSON拒否を確認`,
      );
    }
  } finally {
    await browser.close();
    await srv.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
