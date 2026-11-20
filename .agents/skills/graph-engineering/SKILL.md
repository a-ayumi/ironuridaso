---
name: graph-engineering
description: コード依存グラフ・ゲーム状態遷移/ナビゲーショングラフ・ナレッジ索引グラフの3層グラフを解析・更新・検証するときに使用する。
---

# グラフエンジニアリング運用手順

プロジェクトの複雑化・巨大クラス化・コンテキスト浪費を防ぐため、3層のグラフを機械的に維持する。

## 3層グラフの定義

1. **構造・依存グラフ（Architecture Graph）**:
   - 定義: `.dependency-cruiser.cjs`（`core -> config`、`render/ui -> core` の一方向依存、循環依存禁止）
   - 解析・生成: `npm run graph:build`（TypeScript Compiler API で `src/` と `tests/` と内部ドキュメントのリンクを解析し、`ai_core/knowledge/code_graph.json` と `docs/ARCHITECTURE_GRAPH.md` を更新）
   - 検証: `npm run graph:check`
2. **ゲーム構造グラフ（State / Nav Graph）**:
   - 状態遷移: `src/core/stateMachine.ts` の `StateGraph` により宣言的に遷移辺を定義し、`.toMermaid()` で図解と一致させる。
   - 地形移動グラフ: `src/core/navGraph.ts` でのぼり/おり分離および BFS 到達率検証（`flatCutCount === 0`）を保証する。
3. **ナレッジ索引グラフ（Context Graph）**:
   - 定義: `ai_core/knowledge/GRAPH.md` をハブに、機能目的から仕様・設計書・コード・検証スクリプトへ最短ホップで到達できるようにする。
   - `build-graph.cjs` はドキュメント間の壊れた相対リンクも検査する。

## 変更時の基本ワークフロー

1. 編集前: `npm run graph:impact -- <target-file>` で依存元（壊れうるファイル・テスト）をリストアップする。
2. 編集後: `npm run graph:check && npm run graph:build` を実行し、循環依存・層違反・孤立ファイル・壊れたドキュメントリンクがないことを確認する。
3. 新規状態・新シーン追加時: `stateMachine.ts` の遷移定義と `docs/ARCHITECTURE_GRAPH.md` の状態図を同期する。
