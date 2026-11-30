/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'src 内の循環依存は禁止',
      from: { path: '^src' },
      to: { circular: true },
    },
    {
      name: 'core-no-three',
      severity: 'error',
      comment: 'src/core は描画エンジン(three)に依存せずヘッドレス実行可能にする',
      from: { path: '^src/core/' },
      to: { path: '^node_modules/three' },
    },
    {
      name: 'core-no-outer-layers',
      severity: 'error',
      comment: 'src/core から render/ui/audio/debug/main への逆依存は禁止',
      from: { path: '^src/core/' },
      to: { path: '^src/(render|ui|audio|debug)/|^src/main\\.ts$' },
    },
    {
      name: 'config-is-leaf',
      severity: 'error',
      comment: 'src/config は定数のみのリーフ層として他の src 層に依存しない',
      from: { path: '^src/config/' },
      to: { path: '^src/(?!config/)' },
    },
    {
      name: 'render-no-ui',
      severity: 'error',
      comment: 'src/render と src/ui は疎結合を保つ',
      from: { path: '^src/render/' },
      to: { path: '^src/ui/' },
    },
    {
      name: 'render-no-audio',
      severity: 'error',
      comment: 'src/render から src/audio への直接依存は禁止',
      from: { path: '^src/render/' },
      to: { path: '^src/audio/' },
    },
    {
      name: 'ui-no-render',
      severity: 'error',
      comment: 'src/ui から src/render への直接依存は禁止',
      from: { path: '^src/ui/' },
      to: { path: '^src/render/' },
    },
    {
      name: 'audio-no-outer-layers',
      severity: 'error',
      comment: 'src/audio から render/ui/debug/main への依存は禁止',
      from: { path: '^src/audio/' },
      to: { path: '^src/(render|ui|debug)/|^src/main\\.ts$' },
    },
    {
      name: 'platform-no-outer-layers',
      severity: 'error',
      comment: 'src/platform は他ゲームへ移植可能な独立層とし、ゲーム本体層へ依存しない',
      from: { path: '^src/platform/' },
      to: { path: '^src/(core|render|ui|audio|debug)/|^src/main\\.ts$' },
    },
    {
      name: 'layers-no-platform',
      severity: 'error',
      comment: 'core/render/ui/audio から src/platform への直接依存は禁止（main と debug のみ接続）',
      from: { path: '^src/(core|render|ui|audio)/' },
      to: { path: '^src/platform/' },
    },
    {
      name: 'i18n-no-outer-layers',
      severity: 'error',
      comment: 'src/i18n は他層実装（render/ui/audio/platform/debug/main）へ依存しない',
      from: { path: '^src/i18n/' },
      to: { path: '^src/(render|ui|audio|platform|debug)/|^src/main\\.ts$' },
    },
    {
      name: 'core-no-i18n',
      severity: 'error',
      comment: 'core/render/audio/platform から src/i18n への依存は禁止（ui/debug/main のみ参照）',
      from: { path: '^src/(core|render|audio|platform)/' },
      to: { path: '^src/i18n/' },
    },
    {
      name: 'no-orphans',
      severity: 'warn',
      comment: 'どこからも参照されない孤立ファイルを検知',
      from: {
        orphan: true,
        pathNot: ['(^|/)\\.[^/]+\\.(js|cjs|mjs|ts)$', '\\.d\\.ts$', '^src/main\\.ts$'],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: 'tsconfig.json',
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
