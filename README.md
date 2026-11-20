# ironuridaso

HTML（ブラウザ）上で動作する Three.js + TypeScript + Vite 製のオリジナルゲームプロジェクトです。GitHub Pages（`./` 相対ベース）での公開を前提に、手動操作の箱庭陣取りアクションと、能力・思考プロンプト育成による自動リーグ戦の両軸を目指して開発を進めています。

## 技術スタックと検証基盤

- **実行基盤**: Three.js / TypeScript / Vite / Zod
- **自動検証（Harness）**:
  - `npm run verify:security`: 公開対象ファイルの情報漏洩・ローカルパス・トークン・危険な DOM 操作・不要な外部通信を検査
  - `npm run typecheck` / `npm run lint`: TypeScript 厳格型検査・Biome Lint/Format
  - `npm run graph:check` / `npm run graph:build`: `dependency-cruiser` によるレイヤー依存方向制約およびコード・ドキュメントグラフ生成
  - `npm run test`: Vitest による決定論的シミュレーションと歩幅一致テスト
  - `npm run verify:all`: 上記に加え Playwright（SwiftShader）でのコンソール/WebGL エラー検査・早送りスモーク・セーブ復元・PC/モバイル撮影を一括実行

## コマンド

```bash
npm ci
npm run dev
npm run verify:fast
npm run build
```

## セキュリティ設計方針（Public / GitHub Pages 前提）

- クライアントに外部 API キーや秘密情報を一切保持せず、完全オフラインのブラウザ内シミュレーションとして動作させます。
- `src/` では `innerHTML` 等の HTML 注入や不要な外部通信を禁止し、セーブデータは Zod スキーマで型と値域を検証します。
- CI（`.github/workflows/deploy.yml`）のビルド前ゲートとして `npm run verify:fast`（`verify:security` 含む）を毎回実行します。
