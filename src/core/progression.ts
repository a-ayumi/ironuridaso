import {
  PROGRESSION_CONFIG,
  type ShotPatternId,
  type StageId,
  type TeamId,
} from '../config/constants';

export type MemberId = 'w1' | 'w2';

export type StatKey = 'paintPower' | 'mobility' | 'inkEfficiency' | 'combat';

/**
 * 基礎能力 4 項目（各 1〜10、statPointsCap 内で無料再配分可）。
 */
export interface AgentStats {
  paintPower: number;
  mobility: number;
  inkEfficiency: number;
  combat: number;
}

export type IntelKey =
  | 'clusterScan'
  | 'highGroundFocus'
  | 'flankStealth'
  | 'inkDiscipline'
  | 'aimLead'
  | 'retreatSense'
  | 'teamSpread'
  | 'endgameRush';

/**
 * 細分化 8 知性パラメータ（各 0〜10、iqPointsCap 内で無料再配分可）。
 */
export interface IntelParams {
  clusterScan: number;
  highGroundFocus: number;
  flankStealth: number;
  inkDiscipline: number;
  aimLead: number;
  retreatSense: number;
  teamSpread: number;
  endgameRush: number;
}

export type IntelPresetId = 'balanced' | 'turf' | 'ambush' | 'center';

export type GearSlot = 'mouse' | 'keyboard' | 'headset' | 'monitor';

/**
 * ギア 4 部位（各 1〜10、CR で恒久強化）。
 */
export interface GearLevels {
  mouse: number;
  keyboard: number;
  headset: number;
  monitor: number;
}

export type PromptCondition =
  | 'endgame_20s'
  | 'hp_low_40'
  | 'ink_low_35'
  | 'enemy_near_4'
  | 'losing_turf'
  | 'center_enemy'
  | 'ally_fighting';

export type PromptAction =
  | 'paint_unpainted'
  | 'retreat_swim'
  | 'ambush_swim'
  | 'take_center'
  | 'focus_enemy'
  | 'cover_ally'
  | 'split_flank';

export interface PromptRule {
  when: PromptCondition;
  action: PromptAction;
  enabled: boolean;
}

export interface MemberBuild {
  readonly id: MemberId;
  name: string;
  shotPattern: ShotPatternId;
  statPointsCap: number;
  stats: AgentStats;
  iqPointsCap: number;
  intel: IntelParams;
  gear: GearLevels;
  promptSlots: number;
  prompts: PromptRule[];
}

export interface CareerState {
  credits: number;
  researchPts: number;
  leagueIndex: number;
  leagueWins: number;
  totalMatches: number;
  totalWins: number;
  lastSavedAtMs: number;
  members: [MemberBuild, MemberBuild];
}

export interface AgentProfile {
  readonly id: string;
  readonly name: string;
  readonly team: TeamId;
  readonly shotPattern: ShotPatternId;
  readonly stats: AgentStats;
  readonly intel: IntelParams;
  readonly gear: GearLevels;
  readonly prompts: readonly PromptRule[];
}

export interface EffectiveUnitParams {
  readonly paintRadiusMult: number;
  readonly mobilityMult: number;
  readonly inkEfficiencyMult: number;
  readonly damageMult: number;
  readonly fireRateMult: number;
  readonly shotRangeMult: number;
  readonly aimScatterRad: number;
}

export interface UpgradeCosts {
  readonly statCapCr: number | null;
  readonly iqCapPt: number | null;
  readonly promptSlotPt: number | null;
  readonly gearCr: Record<GearSlot, number | null>;
}

export interface LeagueDefinition {
  readonly index: number;
  readonly rank: 'D' | 'C' | 'B' | 'A' | 'S';
  readonly name: string;
  readonly stageId: StageId;
  readonly enemyTeamName: string;
  readonly enemyStyleDesc: string;
  readonly enemyShotPatterns: readonly [ShotPatternId, ShotPatternId];
  readonly winCredits: number;
  readonly winResearchPts: number;
  readonly idleCrPerMin: number;
  readonly enemyStatLevel: number;
  readonly enemyStats?: AgentStats;
  readonly enemyGearLevel: number;
  readonly enemyIntel: IntelParams;
  readonly enemyPrompts: readonly PromptRule[];
}

export const STAT_KEYS: readonly StatKey[] = [
  'paintPower',
  'mobility',
  'inkEfficiency',
  'combat',
];

export const STAT_META: Record<
  StatKey,
  { readonly label: string; readonly desc: string }
> = {
  paintPower: {
    label: '塗り出力',
    desc: '着弾スプラッシュ半径と射程を強化',
  },
  mobility: {
    label: '機動力',
    desc: '通常移動・潜伏移動の速度を強化',
  },
  inkEfficiency: {
    label: 'インク効率',
    desc: '1発あたりのインク消費を軽減',
  },
  combat: {
    label: '戦闘力',
    desc: '射撃ダメージと連射テンポを強化',
  },
};

export const GEAR_SLOTS: readonly GearSlot[] = [
  'mouse',
  'keyboard',
  'headset',
  'monitor',
];

export const GEAR_META: Record<
  GearSlot,
  { readonly label: string; readonly desc: string }
> = {
  mouse: {
    label: 'マウス',
    desc: '火力・連射速度・照準安定を底上げ',
  },
  keyboard: {
    label: 'キーボード',
    desc: '移動速度・インク消費効率を底上げ',
  },
  headset: {
    label: 'ヘッドセット',
    desc: '奇襲・退避の判断精度を補助',
  },
  monitor: {
    label: 'モニター',
    desc: '塗り半径・射程・盤面探索を補助',
  },
};

export const INTEL_KEYS: readonly IntelKey[] = [
  'clusterScan',
  'highGroundFocus',
  'flankStealth',
  'inkDiscipline',
  'aimLead',
  'retreatSense',
  'teamSpread',
  'endgameRush',
];

export const INTEL_META: Record<
  IntelKey,
  { readonly label: string; readonly desc: string }
> = {
  clusterScan: {
    label: '密集エリア探索',
    desc: '未塗装・敵色が密集する 3x3 帯を優先探索',
  },
  highGroundFocus: {
    label: '中央高台制圧',
    desc: '高台（段差上）が敵・中立なら優先奪還',
  },
  flankStealth: {
    label: '潜伏移動・裏取り',
    desc: '自色上の高速潜伏滑走と敵インク回避を徹底',
  },
  inkDiscipline: {
    label: 'インク管理・回復',
    desc: '残インク低下時に即座に自色潜伏で急速回復',
  },
  aimLead: {
    label: '狙い精度・射撃判断',
    desc: 'ブレを抑え敵の移動先を読む精密リード射撃',
  },
  retreatSense: {
    label: '引き際・生存判断',
    desc: '低HPや敵色上の不利局面で素早く潜伏離脱',
  },
  teamSpread: {
    label: '味方分散・カバー',
    desc: '味方と逆のレーンを担当し重複塗りを防止',
  },
  endgameRush: {
    label: '終盤スパート',
    desc: '残り20秒から敵色上書きと未塗装塗りを最優先',
  },
};

export const INTEL_PRESET_LABELS: Record<IntelPresetId, string> = {
  balanced: 'バランス',
  turf: '塗り特化',
  ambush: '潜伏奇襲',
  center: '高台制圧',
};

export const PROMPT_CONDITIONS: readonly PromptCondition[] = [
  'endgame_20s',
  'hp_low_40',
  'ink_low_35',
  'enemy_near_4',
  'losing_turf',
  'center_enemy',
  'ally_fighting',
];

export const PROMPT_ACTIONS: readonly PromptAction[] = [
  'paint_unpainted',
  'retreat_swim',
  'ambush_swim',
  'take_center',
  'focus_enemy',
  'cover_ally',
  'split_flank',
];

export const PROMPT_CONDITION_LABELS: Record<PromptCondition, string> = {
  endgame_20s: '残り20秒以下のとき',
  hp_low_40: 'HPが40%未満のとき',
  ink_low_35: 'インクが35%未満のとき',
  enemy_near_4: '敵が4マス以内にいるとき',
  losing_turf: '塗り率で負けているとき',
  center_enemy: '中央高台が敵色のとき',
  ally_fighting: '味方が交戦中のとき',
};

export const PROMPT_ACTION_LABELS: Record<PromptAction, string> = {
  paint_unpainted: '未塗装・敵色エリアを優先塗装',
  retreat_swim: '自色へ潜伏離脱して回復',
  ambush_swim: '潜伏移動で側面から奇襲',
  take_center: '中央高台の制圧へ向かう',
  focus_enemy: '最寄りの敵へ集中射撃',
  cover_ally: '味方の近くへ寄り援護射撃',
  split_flank: '味方と逆サイドへ展開して塗る',
};

const INTEL_PRESET_WEIGHTS: Record<IntelPresetId, readonly IntelKey[]> = {
  balanced: [
    'clusterScan',
    'inkDiscipline',
    'aimLead',
    'retreatSense',
    'teamSpread',
    'endgameRush',
    'flankStealth',
    'highGroundFocus',
  ],
  turf: [
    'clusterScan',
    'inkDiscipline',
    'endgameRush',
    'teamSpread',
    'flankStealth',
    'retreatSense',
    'highGroundFocus',
    'aimLead',
  ],
  ambush: [
    'flankStealth',
    'aimLead',
    'retreatSense',
    'inkDiscipline',
    'teamSpread',
    'clusterScan',
    'endgameRush',
    'highGroundFocus',
  ],
  center: [
    'highGroundFocus',
    'aimLead',
    'retreatSense',
    'clusterScan',
    'inkDiscipline',
    'endgameRush',
    'teamSpread',
    'flankStealth',
  ],
};

/**
 * D〜S 5段階リーグ定義（各 4 勝で昇格・全 5 ステージ＆5 種ショット多様化）。
 */
export const LEAGUES: readonly LeagueDefinition[] = [
  {
    index: 0,
    rank: 'D',
    name: 'D ルーキー',
    stageId: 'small',
    enemyTeamName: 'ルーキー黒隊',
    enemyStyleDesc: '標準連射を使う入門チーム（陣取り・小 16x16）',
    enemyShotPatterns: ['standard', 'standard'],
    winCredits: 120,
    winResearchPts: 20,
    idleCrPerMin: 6,
    enemyStatLevel: 2,
    enemyStats: {
      paintPower: 1,
      mobility: 2,
      inkEfficiency: 1,
      combat: 2,
    },
    enemyGearLevel: 1,
    enemyIntel: {
      clusterScan: 1,
      highGroundFocus: 1,
      flankStealth: 1,
      inkDiscipline: 1,
      aimLead: 2,
      retreatSense: 1,
      teamSpread: 1,
      endgameRush: 1,
    },
    enemyPrompts: [],
  },
  {
    index: 1,
    rank: 'C',
    name: 'C ブロンズ',
    stageId: 'bridge',
    enemyTeamName: 'ブロンズ塗師団',
    enemyStyleDesc: '3方向拡散＋標準連射で中央橋を制圧する塗り特化型',
    enemyShotPatterns: ['spread', 'standard'],
    winCredits: 200,
    winResearchPts: 32,
    idleCrPerMin: 12,
    enemyStatLevel: 3,
    enemyStats: {
      paintPower: 3,
      mobility: 2,
      inkEfficiency: 2,
      combat: 2,
    },
    enemyGearLevel: 1,
    enemyIntel: {
      clusterScan: 3,
      highGroundFocus: 1,
      flankStealth: 1,
      inkDiscipline: 2,
      aimLead: 2,
      retreatSense: 2,
      teamSpread: 2,
      endgameRush: 3,
    },
    enemyPrompts: [
      { when: 'endgame_20s', action: 'paint_unpainted', enabled: true },
    ],
  },
  {
    index: 2,
    rank: 'B',
    name: 'B シルバー',
    stageId: 'maze',
    enemyTeamName: 'シルバー迷宮走者',
    enemyStyleDesc: '3点バースト＋拡散で迷路ゴールへ突撃するレース特化型',
    enemyShotPatterns: ['burst', 'spread'],
    winCredits: 320,
    winResearchPts: 48,
    idleCrPerMin: 22,
    enemyStatLevel: 5,
    enemyGearLevel: 4,
    enemyIntel: {
      clusterScan: 5,
      highGroundFocus: 4,
      flankStealth: 6,
      inkDiscipline: 5,
      aimLead: 6,
      retreatSense: 5,
      teamSpread: 5,
      endgameRush: 4,
    },
    enemyPrompts: [
      { when: 'hp_low_40', action: 'retreat_swim', enabled: true },
      { when: 'enemy_near_4', action: 'ambush_swim', enabled: true },
    ],
  },
  {
    index: 3,
    rank: 'A',
    name: 'A ゴールド',
    stageId: 'islands',
    enemyTeamName: 'ゴールド狙撃隊',
    enemyStyleDesc: '4島高台からロング狙撃と3点バーストで迎撃する陣地型',
    enemyShotPatterns: ['sniper', 'burst'],
    winCredits: 480,
    winResearchPts: 70,
    idleCrPerMin: 38,
    enemyStatLevel: 7,
    enemyGearLevel: 6,
    enemyIntel: {
      clusterScan: 7,
      highGroundFocus: 8,
      flankStealth: 6,
      inkDiscipline: 7,
      aimLead: 7,
      retreatSense: 7,
      teamSpread: 7,
      endgameRush: 7,
    },
    enemyPrompts: [
      { when: 'center_enemy', action: 'take_center', enabled: true },
      { when: 'endgame_20s', action: 'paint_unpainted', enabled: true },
    ],
  },
  {
    index: 4,
    rank: 'S',
    name: 'S マスター',
    stageId: 'large',
    enemyTeamName: 'マスター黒騎士',
    enemyStyleDesc: '狙撃＋曲射ボムと3枠フル連携プロンプトを駆使する頂点チーム',
    enemyShotPatterns: ['sniper', 'lob'],
    winCredits: 720,
    winResearchPts: 100,
    idleCrPerMin: 65,
    enemyStatLevel: 8,
    enemyGearLevel: 7,
    enemyIntel: {
      clusterScan: 9,
      highGroundFocus: 8,
      flankStealth: 8,
      inkDiscipline: 9,
      aimLead: 9,
      retreatSense: 8,
      teamSpread: 8,
      endgameRush: 9,
    },
    enemyPrompts: [
      { when: 'hp_low_40', action: 'retreat_swim', enabled: true },
      { when: 'endgame_20s', action: 'paint_unpainted', enabled: true },
      { when: 'ally_fighting', action: 'cover_ally', enabled: true },
    ],
  },
];

export function getLeagueDefinition(leagueIndex: number): LeagueDefinition {
  const clamped = Math.max(
    0,
    Math.min(LEAGUES.length - 1, Math.floor(leagueIndex)),
  );
  const found = LEAGUES[clamped];
  if (found) return found;
  return LEAGUES[0] as LeagueDefinition;
}

function createDefaultMember(
  id: MemberId,
  name: string,
  shotPattern: ShotPatternId,
  primaryCondition: PromptCondition,
  primaryAction: PromptAction,
): MemberBuild {
  return {
    id,
    name,
    shotPattern,
    statPointsCap: PROGRESSION_CONFIG.initialStatCap,
    stats: {
      paintPower: 2,
      mobility: 2,
      inkEfficiency: 2,
      combat: 2,
    },
    iqPointsCap: PROGRESSION_CONFIG.initialIqCap,
    intel: {
      clusterScan: 2,
      highGroundFocus: 1,
      flankStealth: 1,
      inkDiscipline: 2,
      aimLead: 2,
      retreatSense: 1,
      teamSpread: 1,
      endgameRush: 2,
    },
    gear: {
      mouse: 1,
      keyboard: 1,
      headset: 1,
      monitor: 1,
    },
    promptSlots: PROGRESSION_CONFIG.initialPromptSlots,
    prompts: [
      { when: primaryCondition, action: primaryAction, enabled: true },
      { when: 'hp_low_40', action: 'retreat_swim', enabled: false },
      { when: 'center_enemy', action: 'take_center', enabled: false },
    ],
  };
}

export function createInitialCareer(nowMs: number = Date.now()): CareerState {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.floor(nowMs) : 0;
  return {
    credits: PROGRESSION_CONFIG.initialCredits,
    researchPts: PROGRESSION_CONFIG.initialResearchPts,
    leagueIndex: 0,
    leagueWins: 0,
    totalMatches: 0,
    totalWins: 0,
    lastSavedAtMs: safeNow,
    members: [
      createDefaultMember(
        'w1',
        'W-1',
        'standard',
        'endgame_20s',
        'paint_unpainted',
      ),
      createDefaultMember('w2', 'W-2', 'spread', 'losing_turf', 'split_flank'),
    ],
  };
}

export function cloneCareer(career: CareerState): CareerState {
  const cloneMember = (m: MemberBuild): MemberBuild => ({
    id: m.id,
    name: m.name,
    shotPattern: m.shotPattern,
    statPointsCap: m.statPointsCap,
    stats: { ...m.stats },
    iqPointsCap: m.iqPointsCap,
    intel: { ...m.intel },
    gear: { ...m.gear },
    promptSlots: m.promptSlots,
    prompts: m.prompts.map((p) => ({ ...p })),
  });
  return {
    credits: career.credits,
    researchPts: career.researchPts,
    leagueIndex: career.leagueIndex,
    leagueWins: career.leagueWins,
    totalMatches: career.totalMatches,
    totalWins: career.totalWins,
    lastSavedAtMs: career.lastSavedAtMs,
    members: [cloneMember(career.members[0]), cloneMember(career.members[1])],
  };
}

function findMember(
  career: CareerState,
  memberId: MemberId,
): MemberBuild | undefined {
  return career.members.find((m) => m.id === memberId);
}

export function getUsedStatPoints(member: MemberBuild): number {
  return (
    member.stats.paintPower +
    member.stats.mobility +
    member.stats.inkEfficiency +
    member.stats.combat
  );
}

export function getUsedIqPoints(member: MemberBuild): number {
  return (
    member.intel.clusterScan +
    member.intel.highGroundFocus +
    member.intel.flankStealth +
    member.intel.inkDiscipline +
    member.intel.aimLead +
    member.intel.retreatSense +
    member.intel.teamSpread +
    member.intel.endgameRush
  );
}

export function setMemberShotPattern(
  career: CareerState,
  memberId: MemberId,
  pattern: ShotPatternId,
): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  member.shotPattern = pattern;
  return true;
}

export function adjustMemberStat(
  career: CareerState,
  memberId: MemberId,
  key: StatKey,
  delta: number,
): boolean {
  const member = findMember(career, memberId);
  if (!member || !Number.isInteger(delta) || delta === 0) return false;
  const nextVal = member.stats[key] + delta;
  if (
    nextVal < PROGRESSION_CONFIG.minStatLevel ||
    nextVal > PROGRESSION_CONFIG.maxStatLevel
  ) {
    return false;
  }
  const used = getUsedStatPoints(member);
  if (used + delta > member.statPointsCap) {
    return false;
  }
  member.stats[key] = nextVal;
  return true;
}

export function resetMemberStats(
  career: CareerState,
  memberId: MemberId,
): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  for (const key of STAT_KEYS) {
    member.stats[key] = PROGRESSION_CONFIG.minStatLevel;
  }
  return true;
}

export function adjustMemberIntel(
  career: CareerState,
  memberId: MemberId,
  key: IntelKey,
  delta: number,
): boolean {
  const member = findMember(career, memberId);
  if (!member || !Number.isInteger(delta) || delta === 0) return false;
  const nextVal = member.intel[key] + delta;
  if (
    nextVal < PROGRESSION_CONFIG.minIntelLevel ||
    nextVal > PROGRESSION_CONFIG.maxIntelLevel
  ) {
    return false;
  }
  const used = getUsedIqPoints(member);
  if (used + delta > member.iqPointsCap) {
    return false;
  }
  member.intel[key] = nextVal;
  return true;
}

export function resetMemberIntel(
  career: CareerState,
  memberId: MemberId,
): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  for (const key of INTEL_KEYS) {
    member.intel[key] = PROGRESSION_CONFIG.minIntelLevel;
  }
  return true;
}

/**
 * 現在の iqPointsCap の範囲内で指定プリセットに自動配分する。
 */
export function applyIntelPreset(
  career: CareerState,
  memberId: MemberId,
  preset: IntelPresetId,
): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  resetMemberIntel(career, memberId);

  const priorityOrder = INTEL_PRESET_WEIGHTS[preset];
  let remaining = member.iqPointsCap;

  if (preset === 'balanced') {
    let idx = 0;
    while (remaining > 0) {
      const key = priorityOrder[idx % priorityOrder.length];
      if (!key) break;
      if (member.intel[key] < PROGRESSION_CONFIG.maxIntelLevel) {
        member.intel[key] += 1;
        remaining -= 1;
      } else if (
        INTEL_KEYS.every(
          (k) => member.intel[k] >= PROGRESSION_CONFIG.maxIntelLevel,
        )
      ) {
        break;
      }
      idx += 1;
    }
    return true;
  }

  const weights = [3, 3, 2, 2, 1, 1, 1, 1];
  let guard = 0;
  while (remaining > 0 && guard < 120) {
    guard += 1;
    let allocatedInPass = false;
    for (let i = 0; i < priorityOrder.length && remaining > 0; i++) {
      const key = priorityOrder[i];
      const w = weights[i] ?? 1;
      if (!key) continue;
      for (let step = 0; step < w && remaining > 0; step++) {
        if (member.intel[key] < PROGRESSION_CONFIG.maxIntelLevel) {
          member.intel[key] += 1;
          remaining -= 1;
          allocatedInPass = true;
        }
      }
    }
    if (!allocatedInPass) break;
  }
  return true;
}

export function getUpgradeCosts(member: MemberBuild): UpgradeCosts {
  const statStepsBought = Math.max(
    0,
    Math.floor(
      (member.statPointsCap - PROGRESSION_CONFIG.initialStatCap) /
        PROGRESSION_CONFIG.statCapStep,
    ),
  );
  const statCapCr =
    member.statPointsCap >= PROGRESSION_CONFIG.maxStatCap
      ? null
      : PROGRESSION_CONFIG.baseStatCapCostCr +
        statStepsBought * PROGRESSION_CONFIG.statCapCostScaleCr;

  const iqStepsBought = Math.max(
    0,
    Math.floor(
      (member.iqPointsCap - PROGRESSION_CONFIG.initialIqCap) /
        PROGRESSION_CONFIG.iqCapStep,
    ),
  );
  const iqCapPt =
    member.iqPointsCap >= PROGRESSION_CONFIG.maxIqCap
      ? null
      : PROGRESSION_CONFIG.baseIqCapCostPt +
        iqStepsBought * PROGRESSION_CONFIG.iqCapCostScalePt;

  const promptSlotPt =
    member.promptSlots >= PROGRESSION_CONFIG.maxPromptSlots
      ? null
      : (PROGRESSION_CONFIG.promptSlotCostsPt[member.promptSlots] ?? 80);

  const calcGear = (level: number): number | null => {
    if (level >= PROGRESSION_CONFIG.maxGearLevel) return null;
    return (
      PROGRESSION_CONFIG.baseGearCostCr +
      (level - 1) * PROGRESSION_CONFIG.gearCostScaleCr
    );
  };

  return {
    statCapCr,
    iqCapPt,
    promptSlotPt,
    gearCr: {
      mouse: calcGear(member.gear.mouse),
      keyboard: calcGear(member.gear.keyboard),
      headset: calcGear(member.gear.headset),
      monitor: calcGear(member.gear.monitor),
    },
  };
}

export function buyStatCap(career: CareerState, memberId: MemberId): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  const cost = getUpgradeCosts(member).statCapCr;
  if (cost === null || career.credits < cost) return false;
  career.credits -= cost;
  member.statPointsCap = Math.min(
    PROGRESSION_CONFIG.maxStatCap,
    member.statPointsCap + PROGRESSION_CONFIG.statCapStep,
  );
  return true;
}

export function buyIqCap(career: CareerState, memberId: MemberId): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  const cost = getUpgradeCosts(member).iqCapPt;
  if (cost === null || career.researchPts < cost) return false;
  career.researchPts -= cost;
  member.iqPointsCap = Math.min(
    PROGRESSION_CONFIG.maxIqCap,
    member.iqPointsCap + PROGRESSION_CONFIG.iqCapStep,
  );
  return true;
}

export function buyPromptSlot(
  career: CareerState,
  memberId: MemberId,
): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  const cost = getUpgradeCosts(member).promptSlotPt;
  if (cost === null || career.researchPts < cost) return false;
  career.researchPts -= cost;
  const newSlotIdx = member.promptSlots;
  member.promptSlots = Math.min(
    PROGRESSION_CONFIG.maxPromptSlots,
    member.promptSlots + 1,
  );
  const rule = member.prompts[newSlotIdx];
  if (rule) {
    rule.enabled = true;
  }
  return true;
}

export function upgradeGear(
  career: CareerState,
  memberId: MemberId,
  slot: GearSlot,
): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  const cost = getUpgradeCosts(member).gearCr[slot];
  if (cost === null || career.credits < cost) return false;
  career.credits -= cost;
  member.gear[slot] = Math.min(
    PROGRESSION_CONFIG.maxGearLevel,
    member.gear[slot] + 1,
  );
  return true;
}

export function setPromptRule(
  career: CareerState,
  memberId: MemberId,
  slotIndex: number,
  patch: Partial<PromptRule>,
): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= member.promptSlots
  ) {
    return false;
  }
  const rule = member.prompts[slotIndex];
  if (!rule) return false;
  if (patch.when !== undefined) rule.when = patch.when;
  if (patch.action !== undefined) rule.action = patch.action;
  if (patch.enabled !== undefined) rule.enabled = patch.enabled;
  return true;
}

/**
 * 経過時間に応じた放置収益を計算する（負差分=0、最大 8 時間=28800秒クランプ）。
 */
export function calcIdleCredits(
  career: CareerState,
  nowMs: number,
): { readonly credits: number; readonly elapsedSec: number } {
  if (!Number.isFinite(nowMs) || !Number.isFinite(career.lastSavedAtMs)) {
    return { credits: 0, elapsedSec: 0 };
  }
  const diffSec = (nowMs - career.lastSavedAtMs) / 1000;
  if (diffSec <= 0) {
    return { credits: 0, elapsedSec: 0 };
  }
  const clampedSec = Math.min(PROGRESSION_CONFIG.maxIdleSeconds, diffSec);
  const league = getLeagueDefinition(career.leagueIndex);
  const credits = Math.floor((clampedSec / 60) * league.idleCrPerMin);
  return {
    credits,
    elapsedSec: Math.floor(clampedSec),
  };
}

/**
 * 基礎能力（1〜10）とギア（1〜10）から実効バトル補正係数を算出する。
 */
export function computeEffectiveParams(
  profile: AgentProfile,
): EffectiveUnitParams {
  const { stats, gear, intel } = profile;
  const paintRadiusMult =
    0.95 + stats.paintPower * 0.055 + (gear.monitor - 1) * 0.02;
  const mobilityMult =
    0.88 + stats.mobility * 0.048 + (gear.keyboard - 1) * 0.02;
  const inkEfficiencyMult =
    0.88 + stats.inkEfficiency * 0.06 + (gear.keyboard - 1) * 0.022;
  const damageMult = 0.88 + stats.combat * 0.055 + (gear.mouse - 1) * 0.025;
  const fireRateMult = 0.92 + stats.combat * 0.025 + (gear.mouse - 1) * 0.022;
  const shotRangeMult =
    0.94 + stats.paintPower * 0.02 + (gear.monitor - 1) * 0.018;
  const aimNorm = Math.min(1, (intel.aimLead + (gear.mouse - 1) * 0.25) / 10);
  const aimScatterRad = 0.24 - aimNorm * 0.19;

  return {
    paintRadiusMult,
    mobilityMult,
    inkEfficiencyMult,
    damageMult,
    fireRateMult,
    shotRangeMult,
    aimScatterRad,
  };
}

/**
 * キャリア状態から白チーム（自チーム 2 体）の実効 AgentProfile を生成する。
 */
export function buildTeamProfilesFromCareer(
  career: CareerState,
): readonly [AgentProfile, AgentProfile] {
  const toProfile = (member: MemberBuild): AgentProfile => ({
    id: member.id,
    name: member.name,
    team: 'white',
    shotPattern: member.shotPattern,
    stats: { ...member.stats },
    intel: { ...member.intel },
    gear: { ...member.gear },
    prompts: member.prompts
      .slice(0, member.promptSlots)
      .filter((r) => r.enabled)
      .map((r) => ({ ...r })),
  });

  return [toProfile(career.members[0]), toProfile(career.members[1])];
}

/**
 * 指定リーグに応じた黒チーム（敵チーム 2 体）の AgentProfile を生成する。
 */
export function buildLeagueEnemyProfiles(
  leagueIndex: number,
): readonly [AgentProfile, AgentProfile] {
  const league = getLeagueDefinition(leagueIndex);
  const s = league.enemyStatLevel;
  const g = league.enemyGearLevel;

  const makeEnemy = (
    id: string,
    name: string,
    shotPattern: ShotPatternId,
  ): AgentProfile => ({
    id,
    name,
    team: 'black',
    shotPattern,
    stats: league.enemyStats
      ? { ...league.enemyStats }
      : {
          paintPower: s,
          mobility: s,
          inkEfficiency: s,
          combat: s,
        },
    intel: { ...league.enemyIntel },
    gear: {
      mouse: g,
      keyboard: g,
      headset: g,
      monitor: g,
    },
    prompts: league.enemyPrompts.map((p) => ({ ...p })),
  });

  return [
    makeEnemy('b1', 'B-1', league.enemyShotPatterns[0]),
    makeEnemy('b2', 'B-2', league.enemyShotPatterns[1]),
  ];
}
