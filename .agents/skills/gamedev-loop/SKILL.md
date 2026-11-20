---
name: gamedev-loop
description: 仕様書・見本実装・数値検証・撮影目視・ドキュメント同期を一巡させるゲーム開発自律ループを実行するときに使用する。
---

# ゲーム開発自律改善ループ（Spec-Driven Build-Measure-Visual Loop）

`ai_core/data/spec.md` と `docs/PLAN.md` を起点に、手戻りなく高品質な機能を積み上げるための実行手順。

## 実行手順

1. **状態把握（最小読込）**
   - `ai_core/memory/handoff.md`、`docs/PLAN.md`、`ai_core/data/spec.md` を読む。
   - 未マージのブランチ/PR 状態を確認する（作業中なら前のブランチとの関係を `docs/PLAN.md` で確認）。
2. **影響範囲の事前調査（Graph Engineering）**
   - 変更予定ファイルについて `npm run graph:impact -- <ファイルパス>` を実行し、影響先のテスト・上位モジュール・関連仕様を把握する。
3. **Vertical Slice 実装**
   - 定数は `src/config/constants.ts`、トークンは `src/styles/tokens.css` に置く。
   - ロジックは `src/core/` に純粋 TypeScript で実装し、状態遷移追加時は `src/core/stateMachine.ts` と `docs/ARCHITECTURE_GRAPH.md` を更新する。
   - セーブ項目を増やす場合は `src/core/saveSchema.ts` と `GameWorld.toSaveData()` / `loadSaveData()` を同時更新する。
4. **高速ゲート検証**
   - `npm run verify:fast` を実行し、型エラー・Lint違反・依存グラフ違反・ユニット/数値検証失敗をすべて解消する。
5. **ブラウザ・視覚検証**
   - `npm run build:verify` のあと `verify:errors`、`verify:smoke`、`verify:save`、`verify:capture`（または `npm run verify:all`）を実行する。
   - 出力された `.tmp/captures/` の PC 画像とモバイル画像を `read_file` で直接閲覧し、レイアウト崩れ・黒画面・視認性低下がないか判定する。問題があれば修正して再撮影する。
6. **知識とグラフの永続化**
   - `npm run graph:build` を実行し、`ai_core/knowledge/code_graph.json`・`ai_core/knowledge/GRAPH.md`・`docs/ARCHITECTURE_GRAPH.md` を最新化する。
   - 機能概要を `AGENTS.md` の「しくみ」と「構成地図」に1行ずつ追記する。
   - 計測値・進捗を `docs/PLAN.md` と `ai_core/memory/handoff.md` に記録する。
   - 遭遇した不具合や落とし穴があれば `ai_core/knowledge/lessons.md` に追記する。
7. **完了判定と報告**
   - `ai_core/data/spec.md` の全チェック項目が満たされたことを確認し、「変えたこと → 確かめたこと → 確かめていないこと・気になる点 → 次の候補」の型で報告する。
