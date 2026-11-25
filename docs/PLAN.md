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
| B | 見本を 1 つ（白黒 MOC 2 vs 2 塗り・潜伏・撃破バトル＋Stage B-2 大小2ステージ・手動TPS＆観戦俯瞰） | 済み | 16x16(60s)/24x24(90s)・TPS/俯瞰デュアルカメラ・全ゲート合格・`gh-pages` 公開済み |
| C | 遊びの中心（能力ポイント配分・オフラインAI思考プロンプト育成・D〜S 自動リーグ昇格） | 未着手 | 次の着手対象 |
| D | 見た目を見本に寄せる（インク表現・飛沫・潜伏演出・スマホ操作性強化） | 未着手 | |
| E | 調整と公開（早送り勝率/知性差計測・GitHub Pages リリース） | 未着手 | |

## 公開状況
- **公開 URL**: `https://a-ayumi.github.io/ironuridaso/`（2026-11-25 公開確認済み、HTTP 200・HTTPS 強制）
- **公開方式**: `gh-pages` ブランチ（`/` ルート配信・`dist/` のみ＋`.nojekyll`）で Stage B-2 白黒 MOC（大小2ステージ・手動 TPS＋観戦俯瞰）を公開済み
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

## 測った数
- （2026-11-25 / Stage B-2）`verify:smoke`（大小 2 ステージ AI 観戦フル試合計測）:
  - `small`（16x16・60s）seed `42`: `elapsedSec=60`, `sceneState=gameover`, 白 `50.4%` vs 黒 `45.5%`（勝者: `white`, KOs `10`, `reachableRatio=1`, `flatCutCount=0`）
  - `large`（24x24・90s）seed `42`: `elapsedSec=90`, `sceneState=gameover`, 白 `42.4%` vs 黒 `48.2%`（勝者: `black`, KOs `13`, `reachableRatio=1`, `flatCutCount=0`）
  - `large`（24x24・90s）seed `77`: `elapsedSec=90`, `sceneState=gameover`, 白 `63.4%` vs 黒 `32.1%`（勝者: `white`, KOs `12`, `reachableRatio=1`, `flatCutCount=0`）
- （2026-11-25 / Stage B-2）`verify:save`（`large` 24x24・20 秒早送り後セーブ＆別ステージロード経由復元、`ironuridaso_save_v1` v3）: `stageId=large`, `seed=42`, `elapsed=20.2333s`, `whiteCount=152`, `blackCount=237`, `playerUnit=(6.79, 17.29)` 完全一致、破損 v3・旧 v2・構文破損 JSON の 3 パターン安全拒否を確認
- （2026-11-25 / Stage B-2）`verify:errors`: コンソール・WebGL エラー 0 件（`small`/`large`、`manual`/`spectate`、`high`/`low` 全切替＋カメラ種別 `'tps'`/`'overview'` 一致確認）
- （2026-11-25 / Stage B-2）`verify:capture`: 手動 TPS（15s 経過）PC(1280x800)/モバイル(390x844) および AI 観戦俯瞰（30s 経過）PC/モバイルの計 4 枚を直接目視確認（TPS での自機・照準リング・クロスヘア・前方戦場・モバイル旋回UI、俯瞰での 24x24 全体フィットと HUD 非重複を確認）
- （2026-11-25 / Stage B-2）`vitest run`: 9/9 テスト通過（`small`/`large` 両ステージの通常歩幅 `1/30` 秒 vs 早送り `0.5` 秒完全一致、SaveSchema v3 検査、複数シード完走、`flatCutCount=0`）
- （2026-11-25 / Stage B-2）`graph:build` / `graph:check`: 14 TSモジュール / 7 管理ドキュメント / 56 エッジ / 循環依存 0 件 / リンク切れ 0 件（`depcruise`: 16モジュール・33依存・違反 0 件、`verify:security`: 公開対象 41 件・違反 0 件）
- （2026-11-25 / Stage B 初版）16x16 60s 3シード完走（seed42 白58.2%/黒35.3%、seed77 白58.2%/黒38.9%、seed101 白29.1%/黒67.6%）、`vitest` 6/6 通過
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
