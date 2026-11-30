# 計画（新しいセッションは最初にここを読む）

## 方針
- **タイトル／リポジトリ**: `ironuridaso`（Public リポジトリ・GitHub Pages 公開）
- **どんなゲームか**: 斜め見下ろし箱庭で「自分で塗って戦うアクション（2 vs 2 陣取り）」と「能力配分＋オフラインAI思考プロンプト育成で自動リーグを勝ち上がる育成シム」の両軸ゲーム（すべてオリジナルデザイン・ルール）
- **技術基盤**: Three.js + Vite + TypeScript（`base: './'` で GitHub Pages 公開対応）、Zod、Vitest、Biome、dependency-cruiser、Playwright（SwiftShader）
- **セキュリティ原則**: クライアント完全オフライン完結（外部 LLM キー・不要な外部通信なし）、`verify:security` による情報漏洩防止最優先
- **主役（段階 B 以降）**: オリジナルキューブ型ユニットから始める塗り・潜伏・陣取りアクション、および知性・作戦プロンプトを鍛えられる味方 AI
- **人がすること / しないこと**: 仕様・見本の選定・バランス要望・PRマージを人が担当し、実装・数値計測・撮影・グラフ更新・ドキュメント同期を AI が回す
- **見た目の見本**: `docs/kit/media/` および `docs/kit/03_見た目.md` の箱庭ジオラマ方針に準拠（Stage B はシンプルブロック見本から検証）

## 段階
| 段 | 中身 | 状態 | PR / 備考 |
|---|---|---|---|
| A | 土台（環境構築・Harness・Loop・Graph・最小ジオラマ・セキュリティ検査・GitHub Pages CI） | 済み | 初期構築＋Step 0 |
| B | 見本を 1 つ（白黒 MOC 2 vs 2 塗り・潜伏・撃破バトル＋Stage B-2 大小2ステージ・手動TPS＆観戦俯瞰） | 済み | 16x16(60s)/24x24(90s)・TPS/俯瞰デュアルカメラ・全ゲート合格 |
| C | 遊びの中心（能力＆ギア育成・細分化8知性自由再配分・IF-THEN作戦プロンプト・D〜S自動リーグ・放置収益） | 済み | SaveSchema v4・10試合勝率テスト・全ゲート合格 |
| D | 多様化・演出・音・多角形リアルタイム調整（5ステージ・迷路レース・5種ショット・Web Audio・3Dパーティクル・多角形クイック調整ドック） | 済み | 白黒MOC維持・SaveSchema v5・Vitest 21/21・全ゲート＆6画面目視合格 |
| E | 最適化・バランス調整と仕上がり公開（迷路延長・盤面キャッシュ・TPS演出・迷路コンパス・作戦クイック切替・公開） | 済み | Vitest 23/23・`maze` 7.77s 決着・全ゲート＆6画面目視合格・`gh-pages` 公開 |
| F | やりこみ・初期へぼAI・パラメータ六角形一本化・白黒モダンUI刷新（縛り＆CR賭け・AI観戦オッズ賭場・`+/-`付き六角形・HUD設定集約） | 済み | SaveSchema v6・Vitest 24/24・全ゲート＆6画面目視合格・`gh-pages` 更新 |
| G | 縛り削除・スマホ優先メイン統合パネル・説明撤廃＆ミニマル白黒UI刷新（モーダル廃止・下部固定シート＆カメラ自動フィット・SaveSchema v7） | 済み | Vitest 24/24・全ゲート＆スマホ4+PC2=6画面目視合格・`gh-pages` 更新 |
| H | Step 1：多プラットフォーム収益化・出荷基盤（`src/platform/` SDK 抽象化・ポーズ/ミュート制御・4ターゲットビルド＆提出 ZIP 自動検査） | 済み | Vitest 35/35・全ゲート・4ターゲット（各 11 files / raw 約1.2MB / zip 618.4kB）検査合格 |
| H2 | Step 2：軽量日英 i18n（`src/i18n/`）＋ ポータル版限定広告導線（CR 2倍リワード・CR 補給・次戦ミッドゲーム） | 済み | Vitest 39/39・全ゲート・4ターゲット ZIP・英語スマホ/PC目視＆モック広告2倍受取確認合格 |

## 公開状況
- **公開 URL**: `https://a-ayumi.github.io/ironuridaso/`
- **公開方式**: `gh-pages` ブランチ（`/` ルート配信・`dist/` のみ＋`.nojekyll`）で Stage G 最新版を公開運用中
- **今後の自動化**: `main` ブランチのソースおよび `.github/workflows/deploy.yml` による GitHub Actions 自動デプロイは、`gh` トークンへ `workflow` スコープ追加後に push して切替予定

## まだマージされていない PR
- なし（`main` 初回 push 準備中）

## 決まったこと（人が選んだこと）
- （2026-11-20）ワークスペース運用単位は「1A：単一ゲーム専用リポジトリ（`src/` 直下）」とする
- （2026-11-20）ゲームエンジンは「2A：Three.js + Vite + TypeScript」を採用し、`gamedev-kit` 資産を最大活用する
- （2026-11-20）グラフエンジニアリング（構造依存・ゲーム状態/地形ナビ・ナレッジ索引の3層グラフ）を統合する
- （2026-11-20）公開先は `a-ayumi/ironuridaso`（Public / GitHub Pages）とし、セキュリティ・情報漏洩防止を最優先とする（`docs/kit/` と `ai_core/` はローカル専用・非公開）
- （2026-11-20）ゲーム方向性：豆腐プロトタイプ着想のオリジナル陣取りアクション（斜め見下ろし 2 vs 2）＋ 能力＆オフラインAI思考プロンプト育成 × 自動リーグ昇格の両軸とする
- （2026-11-25）Stage B 見本は世界観なし白黒モノクロ MOC（16x16 点対称アリーナ、白 2 vs 黒 2、60 秒陣取り、手動操作/AI 観戦切替、Stage C 育成型 `AgentProfile` 先行組み込み）で検証完了
- （2026-11-25）Stage B-2 調整：1x 速度をじっくり見やすく調整（通常 2.5 / 潜伏 4.2 / 敵インク 1.2）、大小 2 ステージ選択制（`small` 16x16・60s / `large` 24x24・90s、デフォルト `large`）、手動参戦時は 3D 背後 TPS カメラ＋照準リング・クロスヘア、AI 観戦時は全体俯瞰カメラへ自動切替するデュアルカメラ構成を採用
- （2026-11-25）Stage C 完了：白黒 MOC のまま基礎能力4項目・ギア4部位・細分化8知性パラメータ（上限内無料再配分＋4種プリセット）・IF-THEN 作戦プロンプト（1〜3枠）・D〜S 5段階自動昇格リーグ（各4勝昇格）・10試合勝率テスト（前回比差分表示）・最大8時間クランプ放置収益・SaveSchema v4・1x/2x/4x 倍速を実装・公開
- （2026-11-26）Stage D 完了：白黒 MOC 配色を維持したまま 5 ステージ（`small` / `bridge` / `islands` / `large` / 迷路先着レース `maze`）・5 種ショットカスタム（無料切替）・Web Audio プロシージャル効果音（ON/OFF）・3D 演出（飛沫/潜伏波紋/KO/ゴールビーコン）・TPS カメラ壁めり込み回避・バトル画面右側多角形クイック調整ドック（試合中リアルタイム反映）・SaveSchema v5 を実装・検証完了
- （2026-11-26）Stage E 完了：迷路レースを点対称二重迷路へ延長＋BFS距離マップ化（AI 決着 3.23s → 7.77s）、盤面統計 1 パスキャッシュ・AI/描画 GC 削減・ラベル重複統一、手動 TPS 命中クロスヘア＆被弾モノクロビネット＆復帰秒数表示、迷路 TPS 用ゴール方向コンパス、クイック調整ドックの作戦プロンプト ON/OFF クイック切替を実装
- （2026-11-27）Stage F 完了：16 項目あった能力・ギア・知性を「塗り・狙い・足・節約・判断・連携」の六角形 6 軸（各 0〜10・`CR` 一本化）へ統合し、ドラッグ伸縮＋`+/-` ボタン併設。初期 AI（0〜1pt）を狙いブレ・迷い・潜伏不可・ガス欠・近視塗りのへぼスタートへ再設計。やりこみ要素としてリーグ縛り契約（`cap_half` / `ink_heavy` / `enemy_boost`）＆追加 CR ベット、6 試合サンプルオッズ付き `AI賭場`（観戦＋即決着＋破産救済）、設定ポップオーバー集約＆白黒モダン UI・SaveSchema v6 を実装・検証完了
- （2026-11-27）Stage G 完了：縛り要素とフルスクリーンモーダル（`managerPanel.ts`）を廃止し、スマホ縦画面（390x844）主軸のボトムシート／PC 右ドックへ統合。`育成` タブは中央六角形の周囲 6 頂点へ `[- ラベル値 +]` チップを直接配置して別枠パラメータリスト＆プリセット行を削減し、トップバーもスマホ 1 行化（重複バッジ削除・ステージ切替を設定内へ格納）。SaveSchema v7 を実装・検証完了
- （2026-11-28）多プラットフォーム収益化・出荷基盤方針：他ゲームへ流用可能な独立構造（`src/platform/`, `tools/release/`）で `standalone` / `itch` / `crazygames` / `poki` の 4 ターゲットを一括構築する。`verify:security` のソース完全オフライン規約を守るため、SDK `<script>` URL はポータル向けビルド時のみ Vite で注入し、まず Step 1（基盤・ビルド・ZIP 検査）を完遂・検証してから Step 2（日英化・広告導線 UI）へ進む

## 測った数
- （2026-11-28 / Stage H Step 2）`verify:fast`: `verify:security` 公開対象 65 件（テキスト 59 件）・違反 0 / `typecheck` 0 エラー / `lint` Biome 45 ファイル 0 エラー・0 警告 / `depcruise` 31 モジュール・76 依存・違反 0 / `vitest` **39/39 通過**（`tests/i18n.test.ts` 4件＋`tests/platform.test.ts` 8件＋`tests/sim.test.ts` 27件）
- （2026-11-28 / Stage H Step 2）`graph:build`: 29 TSモジュール / 7 管理ドキュメント / 103 エッジ / 循環依存 0 / リンク切れ 0 / 本番ビルド `index.js` `175.51 kB`, `index.css` `26.84 kB`
- （2026-11-28 / Stage H Step 2）`release:all`: 4 ターゲット（`standalone` / `itch` / `crazygames` / `poki`）各 11 ファイル・raw `1223.6〜1223.7 kB`・ZIP `623.2〜623.3 kB`・検査通過
- （2026-11-28 / Stage H Step 2）ローカル Playwright 英語＋モック広告検証: `?lang=en&platform=crazygames&mockads=1` でスマホ/PC 英語 UI 3 枚目視確認（はみ出し・重なりゼロ）、リザルト `AD 2x +30CR`→`150 -> 180 CR`・`2x Claimed` 無効化、`standalone` での広告ボタン非表示を確認
- （2026-11-28 / Stage H Step 1）`verify:fast`: `verify:security` 公開対象 61 件（テキスト 55 件）・違反 0 / `typecheck` 0 エラー / `lint` Biome 41 ファイル 0 エラー・0 警告 / `depcruise` 28 モジュール・64 依存・違反 0 / `vitest` **35/35 通過**（`tests/platform.test.ts` 8件 ＋ `tests/sim.test.ts` 27件）
- （2026-11-28 / Stage H Step 1）`graph:build`: 25 TSモジュール / 7 管理ドキュメント / 87 エッジ / 循環依存 0 / リンク切れ 0 / 本番ビルド `index.js` `159.10 kB`, `index.css` `26.56 kB`
- （2026-11-28 / Stage H Step 1）`release:all`: 4 ターゲット（`standalone` / `itch` / `crazygames` / `poki`）すべて 11 ファイル・raw `1207.3〜1207.4 kB`・ZIP `618.4 kB`・ルート `index.html` / POSIX パス / SDK 注入検査通過
- （2026-11-28 / Stage H Step 1）`verify:errors` & `verify:smoke` & `verify:save` & `verify:capture`: コンソール・WebGL エラー 0 件、5 ステージ到達率 100%、v7 保存復元一致、PC/スマホ画像確認済み
- （2026-11-27 / Stage G スリム化後）`verify:fast`: `verify:security` 公開対象 45 件・違反 0 / `typecheck` 0 エラー / `lint` Biome 30 ファイル 0 エラー・0 警告 / `depcruise` 20 モジュール・50 依存・違反 0 / `vitest` **24/24 通過**
- （2026-11-27 / Stage G スリム化後）`graph:build`: 18 TSモジュール / 7 管理ドキュメント / 70 エッジ / 循環依存 0 / リンク切れ 0 / 本番ビルド `index.js` `144.44 kB`, `index.css` `23.05 kB`
- （2026-11-27 / Stage G スリム化後）`verify:errors` & `verify:smoke` & `verify:save` & `verify:capture`: エラー 0 件、D 初期 50%、v7 復元一致、スマホ 4 枚＋PC 2 枚（6 頂点チップ一体六角形＋スマホ 1 行トップバー）を直接目視確認（見切れ・重なりゼロ）
- （2026-11-27 / Stage F）`verify:fast`: `verify:security` 公開対象 46 件・違反 0 / `typecheck` 0 エラー / `lint` Biome 31 ファイル 0 エラー・0 警告 / `depcruise` 21 モジュール・56 依存・違反 0 / `vitest` **24/24 通過**（へぼ 0〜1pt vs 熟練 8pt 勝率差・D〜S 難易度カーブ・AI賭場オッズ/精算・SaveSchema v6 検証含む）
- （2026-11-27 / Stage F）`graph:build`: 19 TSモジュール / 7 管理ドキュメント / 76 エッジ / 循環依存 0 / リンク切れ 0
- （2026-11-27 / Stage F）`verify:smoke`:
  - `small`(16x16/60s) seed 42: 白 `44.3%` vs 黒 `48.4%`（`reach=1`, `flatCut=0`）
  - `bridge`(18x18/75s) seed 42: 白 `47.4%` vs 黒 `50.0%`（`reach=1`, `flatCut=0`）
  - `islands`(20x20/75s) seed 42: 白 `48.7%` vs 黒 `45.1%`（`reach=1`, `flatCut=0`）
  - `large`(24x24/90s) seed 42: 白 `44.8%` vs 黒 `25.7%`（`reach=1`, `flatCut=0`）
  - `maze`(20x20/90s) seed 42: `elapsed=14.9333s`（白 `15.8%` vs 黒 `20.3%`, `reach=1`, `flatCut=0`）
  - `benchmark(10)`（D ルーキー初期へぼ vs へぼ黒隊）: `5勝/10戦（勝率 50%、平均白 46.4% vs 黒 50.5%）`
  - `quickMatch(2)`: `2勝2戦`、`+200 CR` / `AI賭場`: 1試合完走＆精算反映（`150 -> 350 -> 353 CR`）
- （2026-11-27 / Stage F）`verify:save`: v6 `large` 六角形/ショット再配分・プロンプト・盤面復元一致（`elapsed=20.2s`, `white=127`, `black=178`）および上限超過・賭場勝利数不整合・旧v5・破損 JSON 拒否を確認
- （2026-11-27 / Stage F）`verify:errors` & `verify:capture`: 全 5 ステージ・両カメラ・管理パネル 3 タブ・10試合ベンチでエラー 0 件、PC(1280x800) / モバイル(390x844) 計 6 枚を直接目視確認（見切れ・重なりゼロ）
- （2026-11-26 / Stage E）`verify:fast`: `verify:security` 公開対象 46 件・違反 0 / `typecheck` 0 エラー / `lint` Biome 31 ファイル 0 エラー・0 警告 / `depcruise` 21 モジュール・54 依存・違反 0 / `vitest` **23/23 通過**（迷路最短歩数 20+ ＆ 6 秒+ 決着検証・全 5 種ショットパターン完走バランス検証含む）
- （2026-11-26 / Stage E）`graph:build`: 19 TSモジュール / 7 管理ドキュメント / 74 エッジ / 循環依存 0 / リンク切れ 0
- （2026-11-26 / Stage E）`verify:smoke`:
  - `small`(16x16/60s) seed 42: 白 `45.9%` vs 黒 `45.9%`（`reach=1`, `flatCut=0`）
  - `bridge`(18x18/75s) seed 42: 白 `46.8%` vs 黒 `38.3%`（winner=`white`, `reach=1`, `flatCut=0`）
  - `islands`(20x20/75s) seed 42: 白 `53.1%` vs 黒 `24.9%`（winner=`white`, `reach=1`, `flatCut=0`）
  - `large`(24x24/90s) seed 42: 白 `38.2%` vs 黒 `34.1%`（winner=`white`, `reach=1`, `flatCut=0`）
  - `maze`(20x20/90s) seed 42: `elapsed=7.7667s`（白 `26.8%` vs 黒 `15.2%`, winner=`white`, `maze_goal`, `reach=1`, `flatCut=0`）
  - `benchmark(10)`（D ルーキー）: `7勝/10戦（勝率 70%、平均白 51.2% vs 黒 40.0%）`
  - `quickMatch(2)`: `2勝2戦`、`+240 CR` / `+40 PT`
- （2026-11-28 / 手動自動追従・空撃ち音・自動次戦・W-2造形差別化）
  - `src/ui/inputController.ts` & `src/styles/main.css`: 左右移動に連動する TPS 自動背面追従カメラ旋回を実装し、モバイルの「左旋回」「右旋回」ボタンを廃止して `潜伏` / `発射` 2 ボタンへ集約。
  - `src/core/world.ts` & `src/audio/soundEngine.ts`: インク不足での手動発射時に `'empty_shot'` イベントと乾いた空撃ち効果音を追加。
  - `src/main.ts` & `src/ui/hud.ts`: 勝利後 3 秒カウントダウン自動次戦（手動キャンセル可）とフリー戦でのステージ自動循環切替を追加。
  - `src/render/dioramaRenderer.ts`: 2 番手ユニット（W-2 / B-2）に四角錐のとんがり頭ジオメトリを追加し、W-1 との視認差別化を実施。
- （2026-11-28 / 賭場復帰・箱庭テイストアイコン・起動ロゴ実装）
  - `src/core/world.ts`, `src/ui/hud.ts`, `src/main.ts`: 賭場試合決着時にロック（`activeMatchKind` / `activeBet` / `customRoster`）を解除し、リザルトに主ボタン「戻る」（賭場前のステージ・育成タブへ復帰）＋副ボタン「もう1回賭ける」を分離。
  - `public/` & `src/styles/main.css`: ゲーム画面と同じ白黒平行投影ジオラマ＆縦スリットキューブ調へアイコン 4 種を刷新し、通常起動時のスプラッシュロゴ画面（`.app-splash`・タップで即スキップ可）を追加。
- （2026-11-28 / プレイ快適化＆UX仕上げ）
  - `src/main.ts`: 通常起動時の v7 保存キャリア自動復元・節目ごとの自動セーブ（試合終了・育成・放置回収・非表示遷移）およびリーグ戦後「もう1戦」でフリー戦へ戻らずリーグ連戦となるよう修正。
  - `src/ui/hud.ts`: タイトル見出しを「ぬりだそ」へ統一し、残り 10 秒以上のタイマーを整数秒表示（ちらつき解消）＋主要文字キャッシュ書込へ最適化。
  - `src/audio/soundEngine.ts` & `src/ui/quickTuneDock.ts`: 操作クリック音 `playStepTick`・強化/的中チャイム `playUpgradeChime` の接続、および AI賭場六角形プレビューを 2 体平均値表示へ修正。
- （2026-11-28 / スマホ Web Audio 解除＆音量調整）
  - `src/audio/soundEngine.ts`: `navigator.audioSession.type = 'playback'` 設定、`ctx.state !== 'running'`（`'suspended'` / `'interrupted'` 両対応）＋1サンプル無音バッファ同期再生、`DynamicsCompressorNode` 接続とマスターゲイン・効果音ゲイン引き上げ、`playUiConfirm()` 追加。
  - `src/main.ts`: capture 段階（`touchstart` / `touchend` / `pointerdown` / `click` / `keydown`）での `soundEngine.unlock()` 実行および開戦・音ON操作時の確認音再生。
- （2026-11-28 / スマホ視認性調整＆アプリアイコン「ぬりだそ」・PWA対応）
  - `src/styles/main.css`: `100dvh` ＋ `env(safe-area-inset-*)` 上下余白確保、上部スコアバーの透過ブラー解除（`var(--color-surface)`）とサンセリフ等幅数値によるタイマー鮮明化。
  - `public/` & `index.html`: 白黒キューブ2体＋ペンキしぶき調の正方形アイコン原画から `icon-512.png` / `icon-192.png` / `apple-touch-icon.png` (180x180) / `favicon.png` (64x64) と相対パス指定 `manifest.webmanifest`（`short_name: "ぬりだそ"`, `display: "standalone"`）を追加。
- （2026-11-27 / Stage G 試合中操作修正＆下部バー集約）
  - 60fps ループ中の不要な DOM 再構築を差分シグネチャで抑止し、試合中も育成 +/-・弾種・倍速・設定・タブのクリックが通るよう修正。上部操作ボタンを下部常設 1 行バー（`.dock-tabbar`＋上開き/下開き設定ポップオーバー）へ統合し、上部 HUD はスコア専用（クリック透過）に整理。
  - `verify:errors`: 試合中 `requestAnimationFrame` 下の実クリック（育成 +1 / W-2 3拡散 / 倍速 2x->4x / 設定ポップオーバー / 3タブ切替）＋10試合ベンチマーク (`winRate=70%`) でコンソール・WebGL エラー 0 件。
  - `verify:fast`: `verify:security` 45件違反 0 / `typecheck` 0 / `lint` 30ファイル 0 / `depcruise` 20モジュール 51依存違反 0 / `vitest` **24/24 通過**。
  - `verify:smoke` / `verify:save` / `verify:capture`: 全5ステージ到達率 100%・D リーグ 5/10勝・`quickMatch(2)` +200CR・賭場精算確認、v7 復元・改ざん拒否 (`elapsed=20.2s, white=127, black=178`)、PC 2枚＋スマホ 4枚の直接目視確認完了。
- （2026-11-26 / Stage E）`verify:capture`: 迷路 TPS（ゴール正面コンパス＆二重迷路壁＆距離バー）・クイック調整ドック（作戦 ON/OFF チップ追加後）・管理画面の PC(1280x800) / モバイル(390x844) 計 6 枚を直接目視確認（見切れ・重なりゼロ）
- （2026-11-26 / Stage D）`verify:save`: v5 `large` IQ/ショット再配分・プロンプト・盤面復元完全一致（`elapsed=20.2s`, `white=203`, `black=219`）および上限超過・旧版・破損 JSON 拒否を確認
- （2026-11-26 / Stage D）`verify:errors`: 全 5 ステージ・モード・画質・倍速・ショット切替・クイック調整ドック・管理パネル 3 タブ・10 試合ベンチマーク（勝率 100%）でコンソール・WebGL エラー 0 件
- （2026-11-26 / Stage D）`verify:capture`: 多角形クイック調整ドック・迷路レース TPS・管理パネル（4角レーダー＋5種ショット）の PC(1280x800) / モバイル(390x844) 計 6 枚を直接目視確認（見切れ・色落ち・重なりゼロ）
- （2026-11-25 / Stage C 難易度カーブ改修後）D〜S リーグ難易度カーブ実測値（各 10 試合 `runBenchmark(10)`、敵能力合計 `8 < 9 < 20 < 28 < 32`・IQ 合計 `10 < 16 < 40 < 56 < 68`・プロンプト `0 <= 1 <= 2 <= 2 <= 3`）:
  - 初期キャリア vs `D ルーキー`（small 60s）: **60%**（6勝3敗1分、平均白 48.4% vs 黒 46.4%）
  - 初期キャリア＋無料リスペック（余剰能力＋塗り特化）vs `D ルーキー`: **100%**（10勝0敗、平均白 66.8% vs 黒 28.1%）
  - 初期キャリア vs `C ブロンズ`（small 60s）: **20%**（2勝8敗、平均白 43.6% vs 黒 52.2%）
  - 初期キャリア vs `B シルバー`（large 90s）: **0%**（0勝10敗、平均白 12.1% vs 黒 80.3%）
  - 初期キャリア vs `A ゴールド`（large 90s）: **0%**（0勝10敗、平均白 8.5% vs 黒 85.4%）
  - 初期キャリア vs `S マスター`（large 90s）: **0%**（0勝10敗、平均白 7.9% vs 黒 83.4%）
  - 育成済みチーム（能力38 / ギア9 / IQ76 / 3枠）vs `S マスター`（large 90s）: **100%**（10勝0敗、平均白 67.6% vs 黒 28.9%、平均KO 12.8）
- （2026-11-25 / Stage C）AI 知性・プロンプト勝率差（基礎能力・ギア完全同一条件、Vitest 実測）:
  - 高 IQ（48pt＋3枠プロンプト）vs 低 IQ（0pt・0枠）: `small` 12 試合 **12勝0敗（勝率 100%、平均白 68.9% vs 黒 26.7%）**、`large` 10 試合 **10勝0敗（勝率 100%、平均白 75.8% vs 黒 13.8%）**
- （2026-11-25 / Stage C 改修後）`verify:smoke`（大小 2 ステージ＋ブラウザ内 `benchmark(10)`・`quickMatch(2)`）:
  - `small`（16x16・60s）seed 42: 白 `50.4%` vs 黒 `46.3%`（winner=`white`, `reach=1`, `flatCut=0`）
  - `large`（24x24・90s）seed 42: 白 `36.4%` vs 黒 `37.9%`（winner=`black`, `reach=1`, `flatCut=0`） / seed 77: 白 `40.2%` vs 黒 `38.4%`（winner=`white`, `reach=1`, `flatCut=0`）
  - `benchmark(10)`（D ルーキー）: `6勝3敗1分（勝率 60%、平均白 48.4% vs 黒 46.4%）`
  - `quickMatch(2)`: `1勝1敗`、`+162 CR` / `+27 研究PT`（`credits: 240 -> 402`, `researchPts: 45 -> 72`）
- （2026-11-25 / Stage C 改修後）`verify:save`（v4 `large` 20 秒早送り＋IQ 再配分＋プロンプト編集→保存・リロード復元）: `elapsed=20.2s`, `white=164`, `black=197`, W-1/W-2 `intel`・プロンプト完全一致、IQ/能力上限超過改ざん・旧 v3・構文破損 JSON の 4 パターン安全拒否を確認
- （2026-11-25 / Stage C）`verify:errors`: コンソール・WebGL エラー 0 件（全ステージ/モード/画質/1x-2x-4x 切替＋管理パネル 3 タブ開閉＋10試合ベンチマーク含む）
- （2026-11-25 / Stage C）`verify:capture`: TPS バトル・AI思考プロンプトタブ・リーグタブの PC(1280x800) / モバイル(390x844) 計 6 枚を直接目視確認（8 知性パラメータ・IF-THEN プロンプト・D〜S リーグ一覧・HUD 重なりなし）
- （2026-11-25 / Stage C 改修後）`vitest run`: 15/15 通過 / `graph:build`: 16 TSモジュール / 7 管理ドキュメント / 67 エッジ / 循環依存 0 / リンク切れ 0 / `depcruise`: 18 モジュール・43 依存・違反 0 / `verify:security`: 公開対象 43 件・違反 0
- （2026-11-25 / Stage B-2）大小2ステージ＋デュアルカメラ `verify:smoke`・`verify:save` v3・`vitest` 9/9 通過
- （2026-11-25 / Stage B 初版）16x16 60s 3シード完走、`vitest` 6/6 通過
- （2026-11-20 / Stage A）初期土台 `verify:smoke`（120秒）`collected=25`, `reachableRatio=1`, `flatCutCount=0`、`vitest` 7/7 通過

## 作業の手順メモ（Windows / PowerShell）
- 開発サーバー起動：`npm run dev`
- 高速検証4ゲート：`npm run verify:fast`
- グラフ再生成：`npm run graph:build`
- 影響範囲確認：`npm run graph:impact -- src/core/world.ts`
- 全ゲート一括検証：`npm run verify:all`
- 確認用ビルド：`npm run build:verify`（`.tmp/verify-dist` 出力）
- 本番ビルド：`npm run build`（`dist` 出力）
- GitHub Pages 公開：GitHub リポジトリ設定で Pages の Source を「GitHub Actions」に指定し、`main` ブランチへ push する（`.github/workflows/deploy.yml` が検証・ビルド・デプロイを実行）
