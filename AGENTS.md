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
- `npm run release:standalone` / `release:itch` / `release:crazygames` / `release:poki` / `release:all` — 各配布ターゲット別ビルド＆提出用 ZIP 生成・検査（`dist-release/` 出力）

## 構成地図と依存ルール

- `src/config/constants.ts` — 色・サイズ・速度・品質・セーブキー・育成・救済定数の一元管理（他 `src` 層へ依存しないリーフ）
- `src/core/` — 純粋 TypeScript のゲームロジック核（`three`・DOM・外部層への依存禁止。描画なし早送り対応）
  - `prng.ts`（シード固定乱数）、`stateMachine.ts`（型安全状態遷移グラフ）、`navGraph.ts`（地形グリッド・A*・到達率診断）、`arenaMap.ts`（全 5 ステージ点対称アリーナ・迷路 BFS 距離マップ・塗り管理）、`progression.ts`（一本化六角形 6 パラメータ・CR 統一経済・IF-THEN 作戦プロンプト・D〜S 5段階リーグ・放置収益）、`battleAi.ts`（決定論 2v2 バトル AI・初期へぼAI〜熟練成長・プロンプト実行）、`saveSchema.ts`（Zod 検証 v7・ステージ別配列長/座標上限・六角形ポイント上限・賭場戦績整合性検査）、`world.ts`（固定歩幅 `update(dt)`・早送り試合・AI観戦オッズ賭場精算・10試合勝率ベンチマーク）
- `src/render/` — Three.js 描画層（`src/ui/` へ依存禁止）。`dioramaRenderer.ts`（デュアルカメラ：手動参戦 3D 背後 TPS `PerspectiveCamera` ＋ 照準リング / AI 観戦全体俯瞰 `OrthographicCamera`＋スマホ縦分割/PC右パネル用 `setOverviewInsets`、全 5 ステージ動的切替、4体キューブユニット・5種弾形状・3D飛沫/潜伏波紋/KO/ゴールビーコン・品質 High/Low 切替）
- `src/ui/` — HUD・入力・統合コマンドパネル層（`src/render/` へ依存禁止）。`hud.ts`（DOM API のみ、ミニマル 1 行ティッカー＆設定ポップオーバー・賭けチケット即決着・TPS クロスヘア/被弾ビネット/迷路コンパス）、`quickTuneDock.ts`（モーダル廃止・メインページ統合の `育成 / リーグ / AI賭場` 3タブパネル：スマホ下部シート＆PC右ドック・六角形ドラッグ＆`+/-`・5種弾・IF-THENセレクト・並列オッズ賭場カード）、`radarChart.ts`（ドラッグ操作＆読取専用対応の多角形レーダーチャート）、`inputController.ts`（TPS 基準操作・モバイルタッチ操作）
- `src/styles/` — `tokens.css`（CSS変数定義）と `main.css`（プレーンカラー直書き禁止・`var(--...)` のみ）
- `src/i18n/` — 外部ライブラリ不要の軽量日英辞書・ブラウザ言語判定・実況翻訳（`ja` / `en`）
- `src/platform/` — 多ゲーム流用可能なポータル SDK 抽象化層（`standalone` / `itch` / `crazygames` / `poki`・`gameplayStart/Stop` 交互保証・広告一時停止・`?mockads=1` モックオーバーレイ。他 `src` 層へ依存しない独立層）
- `src/debug/debugBridge.ts` — `window.__game` デバッグ入口の公開
- `src/main.ts` — クエリ解釈・FPS上限/アイドル省電力ループ・セーブ接続・初期化
- `tests/` — Vitest テスト（早送り vs 通常歩幅の一致検証、プラットフォーム SDK・ZIP 検証を含む）
- `tools/harness/` — Graph解析（`build-graph.cjs`, `graph-impact.cjs`）と Windows対応 Playwright 検証スクリプト（`console-errors.cjs`, `smoke.cjs`, `run-save-reload.cjs`, `capture.cjs`）
- `tools/release/` — マルチターゲットビルド＆提出用 POSIX-ZIP 生成・容量/相対パス/SDK 注入自動検査（`pack-platform.cjs`, `check-bundle.cjs`, `zip-writer.cjs`）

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
- `.setControlMode('manual' | 'spectate')` — 手動操作（TPS） / AI観戦（俯瞰）切替
- `.setSimSpeed(1 | 2 | 4)` — シミュレーション倍速切替（1x / 2x / 4x）
- `.setStage(id)` — ステージ切替（`small` / `bridge` / `islands` / `large` / `maze`）
- `.getCameraMode()` — アクティブカメラ種別（`'tps' | 'overview'`）取得
- `.adjustParam(memberId, key, delta)` / `.setShotPattern(memberId, pattern)` — 六角形パラメータ（`paint` / `aim` / `mobility` / `ink` / `tactics` / `teamwork`）および 5 種ショットの即時更新
- `.getArenaCard(nonce?)` / `.startArenaBet(card, side, credits)` — AI 観戦オッズ賭場のカード生成と賭け観戦開始
- `.openManager(tab?)` / `.closeManager()` — 統合パネルのタブ切替・展開/格納（`'league' | 'arena' | 'roster'`）
- `.career()` — 現在のキャリア・リーグ・CR・賭場戦績・六角形育成状態のスナップショット取得
- `.benchmark(matches?)` / `.quickMatch(count?)` — オフライン複数試合勝率テストおよび早送りリーグ試合（報酬・昇格反映）の実行
- `.save()` / `.loadSaved()` — localStorage（`ironuridaso_save_v1`）への保存と Zod v7 検証付き復元
- `.exportGraphs()` — Scene / Actor AI の Mermaid 状態遷移図テキスト出力
- `.platformStatus()` / `.testAd(kind)` — 現在の配信ターゲット・ライフサイクル状態取得およびローカルモック広告テスト（`?mockads=1` 時）
- `.getLocale()` / `.setLocale(locale)` — 現在の表示言語取得および即時日英切替（`'ja' | 'en'`）

## しくみ（機能を追加・変更したら1〜3行追記する）

- **5 ステージ（迷路レース含む）＆ナビゲーション**: `arenaMap.ts` と `navGraph.ts` で `small`(16x16・60s) / `bridge`(18x18・75s) / `islands`(20x20・75s) / `large`(24x24・90s) / `maze`(20x20・90s 二重迷路＋ゴール BFS 距離マップ) を生成し、のぼり/おり別判定と A* 探索を提供。全 5 ステージで全平地セル到達可能（`flatCutCount === 0`, `reachableRatio === 1`）をテスト・スモークで担保する。
- **六角形パラメータ一本化・初期へぼ AI・AI 賭場（縛り廃止）**: `progression.ts`・`battleAi.ts`・`world.ts` で育成/知性を六角形 6 軸（`paint` / `aim` / `mobility` / `ink` / `tactics` / `teamwork`・各 0〜10）＋ `CR` 経済へ完全一本化。初期状態（各 0〜1）の明確なへぼ挙動から投資で賢くなり、未知 AI 同士の 6 試合サンプルオッズ（1.15〜4.4x）を観戦する `AI賭場`・即決着・破産救済（30CR 未満で +60CR）にやりこみ・賭け要素を集約している。
- **スマホ優先メインページ統合＆ミニマル白黒 UI・カメラオフセット**: 全画面モーダルと長文説明を撤廃し、`quickTuneDock.ts` がモバイル下部ボトムシート（約 47dvh 折りたたみ可）／PC 右ドックへ `育成 / リーグ / AI賭場` 3 タブを集約。`dioramaRenderer.ts` の `setOverviewInsets` により下部シートまたは右ドック展開時も 3D アリーナが上部/左側の空き領域中央へ自動フィットする。
- **セーブ検証**: `saveSchema.ts`（version 7, キー `ironuridaso_save_v1`）が Zod `superRefine` で `stageId` 別盤面塗り配列長・ユニット座標上限に加え、`shotPattern`・`soundEnabled`・各メンバーの `pointsCap` 超過や `totalWins > totalMatches`・`arenaWins > arenaMatches` を厳格検査し、改ざん・旧版・破損データ読込時は安全に破棄・フォールバックする。
- **多プラットフォーム収益化・出荷基盤**: `src/platform/` が `standalone` / `itch` / `crazygames` / `poki` を共通インターフェースで抽象化し、`gameplayStart/Stop` 交互保証・広告中ループ停止＆ `SoundEngine.setSuspendedByPlatform` 無音化・アドブロック耐性を提供する。`vite.config.ts` がポータル向けビルド時のみ公式 SDK タグを注入し、`tools/release/` が 20 MB 以下・相対パス・POSIX ZIP を自動検査する。
- **日英 i18n ＆ポータル限定広告導線**: `src/i18n/` が `SaveSchema v7` を変えずに `ironuridaso_lang_v1` で日英切替を提供し、ポータル版（`supportsRewardedAd` / `supportsMidgameAd` 有効時）のみリザルト CR 2 倍リワード（`claimMatchRewardDouble` で 1 試合 1 回制限）・CR 不足補給リワード・次戦ミッドゲーム広告を表示・接続する。

## 共通のノウハウ（hub から・2026-12-27）
- ゲーム作りの共通のやり方は hub（a-ayumi/hub）の `resources/gamedev/kit/`（正本。README の 13 か条から）。クラウドで読むときは hub をつなぐ
  - iPhone アプリにする: `08_iPhoneアプリにする.md`／素材・効果音・紹介動画・宣伝: `09_素材と音と宣伝.md`／つまずいたら: `07_失敗と学び.md`／手戻り・セキュリティ・課金・iOS の注意: `10_手戻り・セキュリティ・課金・iOSの学び.md`／App Store・Google Play の決まり: `11_ストアの決まりとベストプラクティス（Apple・Google）.md`
- 同じミスを 2 回したら `ai_core/knowledge/lessons.md`（失敗図鑑・ローカル専用）に 1 行足す。作業の最初に読む。公開してよく、ほかのゲームでも効くことは hub の kit `07_失敗と学び.md` に書き戻す
- 同じやり方の再試行は 3 回まで。だめなら原因を調べ直すか別の方法へ。それでもだめなら、試したことと結果を書いて人に聞く
- 大きめの変更は、作った会話とは別の会話（か `/code-review`）で見てもらう
- 直してもらうときは技法の名前で頼む（「長すぎる関数を関数の抽出で分けて」など）。直す前に今の動きをテストで固定する
- ブラウザ・アプリ・Mac の操作など、Claude Code でできることは全部 Claude Code でやる（やり方は hub の `resources/ai-tools/20261227_ClaudeCodeでできる操作は全部任せる（ブラウザ・アプリ・Mac）.md`）。**マージは自動**（確かめが通ったら AI が main に取り込む）
- Apple・Google のベストプラクティスで取り入れられること（2026-12-27 調べ）: Bubblewrap で Google Play に（`assetlinks.json` を置けるドメインが要る）・`prefers-reduced-motion`
- 見た目を上げたいときは hub の `resources/gamedev/kit/templates/仕上げのお願い文.md` を頼みごとの下に貼る（自分の画面を撮って直し続ける・続けたコマでちらつきを見る・新しいサブエージェントに批評させる）
- 外の部品・道具は、お金がかかる・登録が要る・外のサーバーに送る物は基本 NG（例外で OK: Gemini API・Google Flow・画像の生成・公式のもの）。中身を読んで確かめた物だけ（ダウンロードして手元で使うのは良い）。NG でも良さそうな物は、決まりに合う代わりと比較の表で見せて利用者が選ぶ。確かめ方は hub の `.claude/skills/repo-scout/`
- 入れてあるスキル（2026-12-29・hub の kit/skills が正本）: `.claude/skills/`（Claude Code）と `.agents/skills/`（Antigravity）に同じ物。仕様→計画→少しずつ作る→直す→見直し→速さ→安全→出す（addyosmani/agent-skills）と gemini-api-dev（Gemini API を使うとき）と ui-ux-pro-max（メニュー・設定・結果画面の見た目と使いやすさ）と 会話・シナリオ用の reader-sim（初見の読者）・character-sim（キャラが何を知っているか）・story-memory・style-creator（口調の癖）・humanizer-ja（AI くささを削る）。直すときは hub を直して配り直す
