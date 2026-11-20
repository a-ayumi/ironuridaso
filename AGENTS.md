# ironuridaso — AI 開発ルール & 地図

HTML 上で動作する Three.js + TypeScript + Vite 製ゲームプロジェクト。Public リポジトリ `a-ayumi/ironuridaso` および GitHub Pages（`./` 相対ベース）での公開を前提とし、Harness・Loop・Graph Engineering を統合している。

## セキュリティ・情報漏洩防止（最優先・Public リポジトリ & GitHub Pages 前提）

- **公開境界**: 外部参照キット（`docs/kit/`）と AI 内部作業メモ（`ai_core/`）および環境ファイル（`.env*`）は `.gitignore` によりローカル専用とし、Public リポジトリへ含めない。
- **機密・個人情報の混入禁止**: OS ユーザー絶対パス・本名・個人メールアドレス・API キー・トークン・秘密鍵を公開対象ファイルへ記述しない。ローカル Git 設定は `a-ayumi` ＋ GitHub noreply メールに固定する。
- **完全オフライン・クライアント完結**: 「AI 思考プロンプト育成」を含む全ゲーム機能は外部 LLM キーや外部通信を使わない決定論的ブラウザ内エンジンとして実装する。`src/` および `index.html` で `innerHTML` 等の HTML 注入・動的コード実行・不要な外部通信を行わない。
- **機械的ゲート**: `npm run verify:security`（`verify:fast` および CI に組み込み済み）を常に通過させる。

## セッション開始時の読込優先順序（トークン節約）

1. `ai_core/memory/handoff.md`（直近の引き継ぎメモ・実測値・残課題）
2. `ai_core/knowledge/GRAPH.md`（意図別の最短ナビゲーションとコードグラフ要約）
3. `docs/PLAN.md`（全体方針・段階 A〜E の進捗・未マージPR・決定事項）
4. `ai_core/data/spec.md`（現在の実装対象仕様・完了基準チェックリスト）
5. 作業に必要な該当ソースファイルおよび `docs/kit/` の関連章のみ部分読込する

## コマンド一覧

- `npm run dev` — Vite 開発サーバー起動
- `npm run verify:security` — Public 向け情報漏洩・危険構文・不要外部通信の検査
- `npm run typecheck` — `tsc --noEmit` 型チェック
- `npm run lint` / `npm run lint:fix` — Biome Lint / Format 検査・修正
- `npm run test` — Vitest ユニット＆ヘッドレス数値シミュレーション実行
- `npm run graph:check` — dependency-cruiser による依存方向・循環依存検証
- `npm run graph:build` — コード・ドキュメントグラフ解析と Mermaid/要約自動更新
- `npm run graph:impact -- <path>` — 指定ファイル変更時の影響先調査
- `npm run build` — 型チェック＋本番ビルド（`dist/` 出力）
- `npm run build:verify` — 検証用ビルド（`.tmp/verify-dist` 出力）
- `npm run verify:fast` — 高速5ゲート（verify:security + typecheck + lint + graph:check + test）
- `npm run verify:all` — 全ゲート（高速ゲート + graph:build + build + Playwright検証群）

## 構成地図と依存ルール

- `src/config/constants.ts` — 色・サイズ・速度・品質・セーブキー等の定数一元管理（他 `src` 層へ依存しないリーフ）
- `src/core/` — 純粋 TypeScript のゲームロジック核（`three`・DOM・外部層への依存禁止。描画なし早送り対応）
  - `prng.ts`（シード固定乱数）、`stateMachine.ts`（型安全状態遷移グラフ）、`navGraph.ts`（地形グリッド・A*・到達率診断）、`saveSchema.ts`（Zod検証）、`world.ts`（固定歩幅 `update(dt)` とシミュレーション）
- `src/render/` — Three.js 描画層（`src/ui/` へ依存禁止）。`dioramaRenderer.ts`（平行投影ジオラマ・品質High/Low切替・リサイズ対応）
- `src/ui/` — HUD・オーバーレイ層（`src/render/` へ依存禁止）。`hud.ts`（`innerHTML` 禁止、DOM API のみ）
- `src/styles/` — `tokens.css`（CSS変数定義）と `main.css`（プレーンカラー直書き禁止・`var(--...)` のみ）
- `src/debug/debugBridge.ts` — `window.__game` デバッグ入口の公開
- `src/main.ts` — クエリ解釈・FPS上限/アイドル省電力ループ・セーブ接続・初期化
- `tests/` — Vitest テスト（早送り vs 通常歩幅の一致検証を含む）
- `tools/harness/` — Graph解析（`build-graph.cjs`, `graph-impact.cjs`）と Windows対応 Playwright 検証スクリプト（`console-errors.cjs`, `smoke.cjs`, `run-save-reload.cjs`, `capture.cjs`）

## 開発・検証ルール

1. **1 PR = 1 テーマ**: 出した PR にあとからコミットを足さない。追加変更は新しい PR とし、未マージPRがある場合はそのブランチ上に重ねて依存を明記する。作業開始前に前の PR がマージ済みか確認する。
2. **計画と合意先行**: 大きな変更や新段階はまず `docs/PLAN.md` と `ai_core/data/spec.md` で方針・完了基準を示してから進める。
3. **Vertical Slice（見本を1つ）**: 地形・キャラ・機能は最初から量産せず、1つの見本を作って確認（数値＋撮影目視）を得てから広げる。
4. **オリジナル原則**: デザイン・キャラ・UI・音・テキストはすべてオリジナルとし、実在作品の再現はしない。雰囲気と技術手法のみ取り入れる。
5. **変更前後のグラフ運用**: ファイル構成や依存を変える前は `npm run graph:impact -- <対象>` で影響先を確認し、変更後は `npm run graph:build` と `npm run graph:check` を通す。
6. **目で見る前に数で見る（早送り落とし穴対策）**: 遊びやバランスの調整は `world.fastForward()` / `verify:smoke` で定量計測する。早送り用 `dt` を大きくした場合の物理・着地・行動乖離を防ぐため、`update(dt)` 内部で `fixedDt` サブステップを使用し、Vitest で通常歩幅との一致を必ず検証する。
7. **見た目変更の撮影・目視義務**: 描画・CSS・UI を変えたら `npm run verify:capture` 等で PC（1280x800）とスマホ（390x844）を撮影し、画像を自分で閲覧して確認した上で完了とする。
8. **品質・負荷制御**: 重い描画効果は画質「低」で無効化でき、非操作アイドル時・非表示タブ時に描画負荷を抑える仕組みを維持する。
9. **セーブとセキュリティ**: セーブ項目を増やしたら保存と `saveSchema.ts`（Zod）の読み込み範囲検証を必ず同時に更新する。`innerHTML` へ外部文字列を入れない。秘密情報・鍵・不要な外部通信を増やさない。
10. **定数・トークン一元化**: 数値調整用パラメータは `src/config/constants.ts` へ、UI色は `src/styles/tokens.css` へ集約し、直書きを避ける。
11. **報告の型**: 作業報告は必ず「変えたこと → 確かめたこと → 確かめていないこと・気になる点 → 次の候補」の順で簡潔に記述する。

## デバッグ入口（`window.__game`）

- `.world` / `.renderer` — ワールドとレンダラの実体参照
- `.state()` — 現在の統計・到達率・座標・シーン状態のスナップショット取得
- `.seed(n)` — 指定シードでワールドを再生成
- `.start()` — タイトルからプレイ状態へ遷移
- `.step(dt?)` — 1ステップ（または指定秒数）進める
- `.fastForward(seconds)` — 描画なしで指定秒数分を `fixedDt` 刻みで早送り
- `.setRenderEnabled(bool)` — 描画の有効/無効切替（早送り計測用）
- `.setQuality('high' | 'low')` — 画質切替
- `.save()` / `.loadSaved()` — localStorage への保存と Zod 検証付き復元
- `.exportGraphs()` — Scene / Actor AI の Mermaid 状態遷移図テキスト出力

## しくみ（機能を追加・変更したら1〜3行追記する）

- **地形・ナビゲーション**: `navGraph.ts` で12x12グリッドを生成し、のぼり/おり別判定と A* 探索を提供。全平地セルが到達可能（`flatCutCount === 0`）であることをテスト・スモークの両方で担保する。
- **固定歩幅シミュレーション**: `world.ts` の `update(dt)` は内部で `1/30` 秒の `fixedDt` サブステップに分割し、描画間隔や早送りサイズに左右されず決定論的に動作する。
- **セーブ検証**: `saveSchema.ts` が Zod で数値範囲と状態名を検査し、破損データ読込時は安全にデフォルト状態へフォールバックする。
