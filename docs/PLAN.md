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
| B | 見本を 1 つ（斜め見下ろし 2 vs 2 塗り・潜伏・撃破・60秒陣取り最小バトル） | 未着手 | Stage A 公開後に着手 |
| C | 遊びの中心（能力ポイント配分・オフラインAI思考プロンプト育成・D〜S 自動リーグ昇格） | 未着手 | |
| D | 見た目を見本に寄せる（インク表現・飛沫・潜伏演出・スマホ操作性強化） | 未着手 | |
| E | 調整と公開（早送り勝率/知性差計測・GitHub Pages リリース） | 未着手 | |

## まだマージされていない PR
- なし（`main` 初回 push 準備中）

## 決まったこと（人が選んだこと）
- （2026-11-20）ワークスペース運用単位は「1A：単一ゲーム専用リポジトリ（`src/` 直下）」とする
- （2026-11-20）ゲームエンジンは「2A：Three.js + Vite + TypeScript」を採用し、`gamedev-kit` 資産を最大活用する
- （2026-11-20）グラフエンジニアリング（構造依存・ゲーム状態/地形ナビ・ナレッジ索引の3層グラフ）を統合する
- （2026-11-20）公開先は `a-ayumi/ironuridaso`（Public / GitHub Pages）とし、セキュリティ・情報漏洩防止を最優先とする（`docs/kit/` と `ai_core/` はローカル専用・非公開）
- （2026-11-20）ゲーム方向性：豆腐プロトタイプ着想のオリジナル陣取りアクション（斜め見下ろし 2 vs 2）＋ 能力＆オフラインAI思考プロンプト育成 × 自動リーグ昇格の両軸とする

## 測った数
- （2026-11-20）`verify:smoke`（シード `42`・120秒早送り）: `elapsedSec=120.1667`, `stepCount=3605`, `collected=25`, `stuckRecoveries=0`, `reachableRatio=1`（100%）, `flatCutCount=0`
- （2026-11-20）`verify:save`（30秒早送り後セーブ＆リロード復元）: `collected=10`, `elapsedSec=30.1667s` 完全一致、改ざん JSON 拒否を確認
- （2026-11-20）`vitest run`: 7/7 テスト通過（通常歩幅 `1/30` 秒と早送り歩幅 `0.5` 秒の完全一致含む）
- （2026-11-20）`graph:build`: 11 TSモジュール / 7 管理ドキュメント / 45 エッジ / 循環依存 0 件 / リンク切れ 0 件（`depcruise`: 13モジュール・23依存・違反 0 件）

## 作業の手順メモ（Windows / PowerShell）
- 開発サーバー起動：`npm run dev`
- 高速検証4ゲート：`npm run verify:fast`
- グラフ再生成：`npm run graph:build`
- 影響範囲確認：`npm run graph:impact -- src/core/world.ts`
- 全ゲート一括検証：`npm run verify:all`
- 確認用ビルド：`npm run build:verify`（`.tmp/verify-dist` 出力）
- 本番ビルド：`npm run build`（`dist` 出力）
- GitHub Pages 公開：GitHub リポジトリ設定で Pages の Source を「GitHub Actions」に指定し、`main` ブランチへ push する（`.github/workflows/deploy.yml` が検証・ビルド・デプロイを実行）
