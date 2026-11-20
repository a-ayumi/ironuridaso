# ゲーム開発ハーネス規定

このワークスペースでコードを編集・生成する際は、以下のハーネス制約を常に遵守する。

0. **セキュリティ・情報漏洩最優先（Public & GitHub Pages）**: 公開リポジトリ `a-ayumi/ironuridaso`（GitHub Pages）前提のため、OS ユーザー絶対パス・本名・個人メール・API キー・秘密鍵・不要な外部通信を絶対にコミットしない。`docs/kit/` と `ai_core/` は `.gitignore` でローカル専用とし、変更ごとに `npm run verify:security` を通す。AI 思考プロンプト機能も外部 LLM キーを持たない 100% オフライン設計を維持する。
1. **検証4層ゲート**: 作業完了前に `npm run verify:fast`（セキュリティ・型・Biome Lint・依存グラフ・Vitest）を通す。描画・UI・セーブ・構成に手を入れた場合は `npm run verify:all` まで実行し、スクリーンショットを直接確認する。
2. **ヘッドレスコア独立性**: `src/core/` 配下から `three`、DOM API（`window`, `document`）、`src/render/`、`src/ui/` をインポートしてはならない。`src/config/` への参照のみ許可する。
3. **デザインシステム準拠**: `src/styles/main.css` 等のスタイル定義および UI コード内にカラーコードを直書きしてはならない。すべて `src/styles/tokens.css` の CSS 変数（`var(--color-*)` 等）を参照する。Three.js 側の配色は `src/config/constants.ts` の `PALETTE` に集約する。
4. **DOM セキュリティ**: `innerHTML` / `outerHTML` / `insertAdjacentHTML` を使用しない。DOM 構築は `document.createElement` と `textContent` で行う。
5. **早送りと通常歩幅の整合性**: 新しい物理・移動・タイマー・経済ロジックを追加したら、`tests/sim.test.ts` に `fixedDt`（1/30秒）連続実行と一括 `dt` 実行の結果比較を追加する。
6. **失敗の資産化**: バグや検証失敗を修正したら、再発防止ルールと再現条件を `ai_core/knowledge/lessons.md` に1項目追記する。
