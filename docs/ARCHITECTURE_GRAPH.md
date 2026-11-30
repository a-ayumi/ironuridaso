# アーキテクチャ & 状態遷移グラフ（ARCHITECTURE_GRAPH）

## 1. レイヤー依存ルール（`.dependency-cruiser.cjs` により強制）

```text
  src/main.ts
    ├──> src/debug/debugBridge.ts ──> src/core/*, src/render/*
    ├──> src/ui/*                 ──> src/core/*, src/config/*
    ├──> src/render/*             ──> src/core/*, src/config/*, three
    └──> src/core/*               ──> src/config/*, zod（three / DOM 禁止）
```

- 循環依存（`no-circular`）、`core -> three`、`core -> render/ui/debug`、`render <-> ui`、`config -> 他層` はすべてエラーとして機械的に遮断する。

## 2. コードモジュール依存グラフ（`npm run graph:build` で自動更新）

<!-- MODULE_GRAPH:START -->
```mermaid
flowchart LR
  m_src_audio_soundEngine_ts["src/audio/soundEngine.ts"]
  m_src_config_constants_ts["src/config/constants.ts"]
  m_src_core_arenaMap_ts["src/core/arenaMap.ts"]
  m_src_core_battleAi_ts["src/core/battleAi.ts"]
  m_src_core_navGraph_ts["src/core/navGraph.ts"]
  m_src_core_prng_ts["src/core/prng.ts"]
  m_src_core_progression_ts["src/core/progression.ts"]
  m_src_core_saveSchema_ts["src/core/saveSchema.ts"]
  m_src_core_stateMachine_ts["src/core/stateMachine.ts"]
  m_src_core_world_ts["src/core/world.ts"]
  m_src_debug_debugBridge_ts["src/debug/debugBridge.ts"]
  m_src_i18n_dict_ts["src/i18n/dict.ts"]
  m_src_i18n_index_ts["src/i18n/index.ts"]
  m_src_i18n_types_ts["src/i18n/types.ts"]
  m_src_main_ts["src/main.ts"]
  m_src_platform_adapters_ts["src/platform/adapters.ts"]
  m_src_platform_index_ts["src/platform/index.ts"]
  m_src_platform_mockAdOverlay_ts["src/platform/mockAdOverlay.ts"]
  m_src_platform_platformManager_ts["src/platform/platformManager.ts"]
  m_src_platform_sdkGlobals_ts["src/platform/sdkGlobals.ts"]
  m_src_platform_types_ts["src/platform/types.ts"]
  m_src_render_dioramaRenderer_ts["src/render/dioramaRenderer.ts"]
  m_src_ui_hud_ts["src/ui/hud.ts"]
  m_src_ui_inputController_ts["src/ui/inputController.ts"]
  m_src_ui_quickTuneDock_ts["src/ui/quickTuneDock.ts"]
  m_src_ui_radarChart_ts["src/ui/radarChart.ts"]
  m_tests_i18n_test_ts["tests/i18n.test.ts"]
  m_tests_platform_test_ts["tests/platform.test.ts"]
  m_tests_sim_test_ts["tests/sim.test.ts"]
  m_src_audio_soundEngine_ts --> m_src_config_constants_ts
  m_src_audio_soundEngine_ts --> m_src_core_world_ts
  m_src_core_arenaMap_ts --> m_src_config_constants_ts
  m_src_core_arenaMap_ts --> m_src_core_navGraph_ts
  m_src_core_battleAi_ts --> m_src_config_constants_ts
  m_src_core_battleAi_ts --> m_src_core_arenaMap_ts
  m_src_core_battleAi_ts --> m_src_core_navGraph_ts
  m_src_core_battleAi_ts --> m_src_core_prng_ts
  m_src_core_battleAi_ts --> m_src_core_progression_ts
  m_src_core_navGraph_ts --> m_src_config_constants_ts
  m_src_core_progression_ts --> m_src_config_constants_ts
  m_src_core_saveSchema_ts --> m_src_config_constants_ts
  m_src_core_saveSchema_ts --> m_src_core_progression_ts
  m_src_core_world_ts --> m_src_config_constants_ts
  m_src_core_world_ts --> m_src_core_arenaMap_ts
  m_src_core_world_ts --> m_src_core_battleAi_ts
  m_src_core_world_ts --> m_src_core_navGraph_ts
  m_src_core_world_ts --> m_src_core_prng_ts
  m_src_core_world_ts --> m_src_core_progression_ts
  m_src_core_world_ts --> m_src_core_saveSchema_ts
  m_src_core_world_ts --> m_src_core_stateMachine_ts
  m_src_debug_debugBridge_ts --> m_src_config_constants_ts
  m_src_debug_debugBridge_ts --> m_src_core_progression_ts
  m_src_debug_debugBridge_ts --> m_src_core_world_ts
  m_src_debug_debugBridge_ts --> m_src_i18n_index_ts
  m_src_debug_debugBridge_ts --> m_src_platform_index_ts
  m_src_debug_debugBridge_ts --> m_src_render_dioramaRenderer_ts
  m_src_debug_debugBridge_ts --> m_src_ui_quickTuneDock_ts
  m_src_i18n_dict_ts --> m_src_config_constants_ts
  m_src_i18n_dict_ts --> m_src_core_progression_ts
  m_src_i18n_dict_ts --> m_src_i18n_types_ts
  m_src_i18n_index_ts --> m_src_config_constants_ts
  m_src_i18n_index_ts --> m_src_core_progression_ts
  m_src_i18n_index_ts --> m_src_i18n_dict_ts
  m_src_i18n_index_ts --> m_src_i18n_types_ts
  m_src_main_ts --> m_src_audio_soundEngine_ts
  m_src_main_ts --> m_src_config_constants_ts
  m_src_main_ts --> m_src_core_progression_ts
  m_src_main_ts --> m_src_core_saveSchema_ts
  m_src_main_ts --> m_src_core_world_ts
  m_src_main_ts --> m_src_debug_debugBridge_ts
  m_src_main_ts --> m_src_i18n_index_ts
  m_src_main_ts --> m_src_platform_index_ts
  m_src_main_ts --> m_src_render_dioramaRenderer_ts
  m_src_main_ts --> m_src_ui_hud_ts
  m_src_main_ts --> m_src_ui_inputController_ts
  m_src_main_ts --> m_src_ui_quickTuneDock_ts
  m_src_platform_adapters_ts --> m_src_platform_sdkGlobals_ts
  m_src_platform_adapters_ts --> m_src_platform_types_ts
  m_src_platform_index_ts --> m_src_platform_adapters_ts
  m_src_platform_index_ts --> m_src_platform_mockAdOverlay_ts
  m_src_platform_index_ts --> m_src_platform_platformManager_ts
  m_src_platform_index_ts --> m_src_platform_sdkGlobals_ts
  m_src_platform_index_ts --> m_src_platform_types_ts
  m_src_platform_mockAdOverlay_ts --> m_src_platform_types_ts
  m_src_platform_platformManager_ts --> m_src_platform_types_ts
  m_src_render_dioramaRenderer_ts --> m_src_config_constants_ts
  m_src_render_dioramaRenderer_ts --> m_src_core_arenaMap_ts
  m_src_render_dioramaRenderer_ts --> m_src_core_world_ts
  m_src_ui_hud_ts --> m_src_config_constants_ts
  m_src_ui_hud_ts --> m_src_core_world_ts
  m_src_ui_hud_ts --> m_src_i18n_index_ts
  m_src_ui_hud_ts --> m_src_ui_quickTuneDock_ts
  m_src_ui_inputController_ts --> m_src_core_battleAi_ts
  m_src_ui_inputController_ts --> m_src_i18n_index_ts
  m_src_ui_quickTuneDock_ts --> m_src_config_constants_ts
  m_src_ui_quickTuneDock_ts --> m_src_core_progression_ts
  m_src_ui_quickTuneDock_ts --> m_src_core_stateMachine_ts
  m_src_ui_quickTuneDock_ts --> m_src_core_world_ts
  m_src_ui_quickTuneDock_ts --> m_src_i18n_index_ts
  m_src_ui_quickTuneDock_ts --> m_src_ui_radarChart_ts
  m_src_ui_radarChart_ts --> m_src_core_progression_ts
  m_tests_i18n_test_ts --> m_src_config_constants_ts
  m_tests_i18n_test_ts --> m_src_core_progression_ts
  m_tests_i18n_test_ts --> m_src_core_world_ts
  m_tests_i18n_test_ts --> m_src_i18n_index_ts
  m_tests_platform_test_ts --> m_src_audio_soundEngine_ts
  m_tests_platform_test_ts --> m_src_platform_index_ts
  m_tests_platform_test_ts --> m_src_platform_types_ts
  m_tests_sim_test_ts --> m_src_audio_soundEngine_ts
  m_tests_sim_test_ts --> m_src_config_constants_ts
  m_tests_sim_test_ts --> m_src_core_arenaMap_ts
  m_tests_sim_test_ts --> m_src_core_navGraph_ts
  m_tests_sim_test_ts --> m_src_core_prng_ts
  m_tests_sim_test_ts --> m_src_core_progression_ts
  m_tests_sim_test_ts --> m_src_core_saveSchema_ts
  m_tests_sim_test_ts --> m_src_core_stateMachine_ts
  m_tests_sim_test_ts --> m_src_core_world_ts
```
<!-- MODULE_GRAPH:END -->

## 3. ゲーム状態遷移グラフ（`src/core/stateMachine.ts` 準拠）

### シーン遷移グラフ（Scene Graph）

```mermaid
stateDiagram-v2
  [*] --> boot
  boot --> title: READY
  title --> playing: START
  playing --> paused: PAUSE
  paused --> playing: RESUME
  playing --> gameover: FINISH
  gameover --> title: RESET
  paused --> title: RESET
```

### アクター思考遷移グラフ（Actor AI Graph）

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> forage: FOUND_ITEM
  idle --> roam: PATROL
  forage --> idle: COLLECTED
  forage --> rest: LOW_ENERGY
  roam --> forage: FOUND_ITEM
  roam --> rest: LOW_ENERGY
  roam --> idle: ARRIVED
  rest --> idle: RECOVERED
  forage --> stuck: BLOCKED
  roam --> stuck: BLOCKED
  stuck --> recover: RECOVER_STEP
  recover --> idle: CLEARED
```
