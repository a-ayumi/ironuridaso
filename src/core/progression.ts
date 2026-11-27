import {
  PROGRESSION_CONFIG,
  type ShotPatternId,
  type StageId,
  type TeamId,
} from '../config/constants';

export type MemberId = 'w1' | 'w2';

/**
 * 六角形 6 パラメータ（各 0〜10、pointsCap 内で無料再配分可）。
 * 育成要素と AI 知性を 1 枚の六角形へ統合。
 */
export type ParamKey =
  | 'paint'
  | 'aim'
  | 'mobility'
  | 'ink'
  | 'tactics'
  | 'teamwork';

export interface HexParams {
  paint: number;
  aim: number;
  mobility: number;
  ink: number;
  tactics: number;
  teamwork: number;
}

export type PresetId = 'balanced' | 'turf' | 'rush' | 'sniper';

export type ContractId = 'cap_half' | 'ink_heavy' | 'enemy_boost';

export interface ContractDefinition {
  readonly id: ContractId;
  readonly label: string;
  readonly shortLabel: string;
  readonly bonusMult: number;
  readonly desc: string;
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
  pointsCap: number;
  params: HexParams;
  promptSlots: number;
  prompts: PromptRule[];
}

export interface CareerState {
  credits: number;
  leagueIndex: number;
  leagueWins: number;
  totalMatches: number;
  totalWins: number;
  currentWinStreak: number;
  bestWinStreak: number;
  bestContractMult: number;
  arenaMatches: number;
  arenaWins: number;
  arenaStreak: number;
  arenaBestStreak: number;
  lastSavedAtMs: number;
  members: [MemberBuild, MemberBuild];
}

export interface AgentProfile {
  readonly id: string;
  readonly name: string;
  readonly team: TeamId;
  readonly shotPattern: ShotPatternId;
  readonly params: HexParams;
  readonly prompts: readonly PromptRule[];
  readonly inkHeavy?: boolean;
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
  readonly pointsCapCr: number | null;
  readonly promptSlotCr: number | null;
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
  readonly idleCrPerMin: number;
  readonly enemyParams: HexParams;
  readonly enemyPrompts: readonly PromptRule[];
}

export const PARAM_KEYS: readonly ParamKey[] = [
  'paint',
  'aim',
  'mobility',
  'ink',
  'tactics',
  'teamwork',
];

export const PARAM_META: Record<
  ParamKey,
  { readonly label: string; readonly desc: string }
> = {
  paint: {
    label: '塗り',
    desc: '塗り範囲・射程と広域塗りの探索精度を強化',
  },
  aim: {
    label: '狙い',
    desc: '命中精度・リード射撃・火力・連射速度を強化',
  },
  mobility: {
    label: '足',
    desc: '移動速度と自色潜伏による高速移動を強化',
  },
  ink: {
    label: '節約',
    desc: 'インク消費を軽減しガス欠前の潜伏回復を習得',
  },
  tactics: {
    label: '判断',
    desc: '迷いの軽減・高台制圧・ピンチ時の退避判断を強化',
  },
  teamwork: {
    label: '連携',
    desc: '味方と別レーンへの展開・援護・終盤ラッシュを強化',
  },
};

export const PRESET_IDS: readonly PresetId[] = [
  'balanced',
  'turf',
  'rush',
  'sniper',
];

export const PRESET_LABELS: Record<PresetId, string> = {
  balanced: '均衡',
  turf: '塗り',
  rush: '突撃',
  sniper: '精密',
};

const PRESET_WEIGHTS: Record<PresetId, readonly ParamKey[]> = {
  balanced: ['paint', 'aim', 'mobility', 'ink', 'tactics', 'teamwork'],
  turf: ['paint', 'ink', 'mobility', 'teamwork', 'tactics', 'aim'],
  rush: ['mobility', 'aim', 'tactics', 'ink', 'paint', 'teamwork'],
  sniper: ['aim', 'tactics', 'ink', 'paint', 'teamwork', 'mobility'],
};

export const CONTRACT_IDS: readonly ContractId[] = [
  'cap_half',
  'ink_heavy',
  'enemy_boost',
];

export const CONTRACTS: Record<ContractId, ContractDefinition> = {
  cap_half: {
    id: 'cap_half',
    label: '圧縮縛り (-50%)',
    shortLabel: '圧縮50%',
    bonusMult: 0.8,
    desc: '自軍6項目をすべて半減（端数切捨）して出撃',
  },
  ink_heavy: {
    id: 'ink_heavy',
    label: '高燃費縛り (1.5x)',
    shortLabel: '燃費1.5x',
    bonusMult: 0.4,
    desc: '自軍のインク消費量が1.5倍になる',
  },
  enemy_boost: {
    id: 'enemy_boost',
    label: '強敵モード (+2)',
    shortLabel: '敵+2',
    bonusMult: 0.7,
    desc: '敵チームの全パラメータを+2強化（上限10）',
  },
};

export function calcContractMultiplier(
  contractIds: readonly ContractId[],
): number {
  const seen = new Set<ContractId>();
  let total = 1.0;
  for (const id of contractIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    total += CONTRACTS[id].bonusMult;
  }
  return Number(total.toFixed(1));
}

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

/**
 * D〜S 5段階リーグ定義（D は合計4ptのへぼ黒豆腐からスタート）。
 */
export const LEAGUES: readonly LeagueDefinition[] = [
  {
    index: 0,
    rank: 'D',
    name: 'D ルーキー',
    stageId: 'small',
    enemyTeamName: 'へぼ黒隊',
    enemyStyleDesc: '狙いが不安定でよくガス欠する見習いチーム（小 16x16）',
    enemyShotPatterns: ['standard', 'standard'],
    winCredits: 100,
    idleCrPerMin: 6,
    enemyParams: {
      paint: 1,
      aim: 1,
      mobility: 1,
      ink: 0,
      tactics: 1,
      teamwork: 0,
    },
    enemyPrompts: [],
  },
  {
    index: 1,
    rank: 'C',
    name: 'C ブロンズ',
    stageId: 'bridge',
    enemyTeamName: 'ブリッジ黒隊',
    enemyStyleDesc: '3方向拡散と標準射撃で橋を塗り広げる中堅チーム（橋 18x18）',
    enemyShotPatterns: ['spread', 'standard'],
    winCredits: 180,
    idleCrPerMin: 12,
    enemyParams: {
      paint: 3,
      aim: 2,
      mobility: 3,
      ink: 2,
      tactics: 2,
      teamwork: 2,
    },
    enemyPrompts: [
      { when: 'endgame_20s', action: 'paint_unpainted', enabled: true },
    ],
  },
  {
    index: 2,
    rank: 'B',
    name: 'B シルバー',
    stageId: 'islands',
    enemyTeamName: 'シャドウ4島隊',
    enemyStyleDesc:
      '3点バーストと壁越え曲射で裏取りしてくる実力派（4島 20x20）',
    enemyShotPatterns: ['burst', 'lob'],
    winCredits: 300,
    idleCrPerMin: 20,
    enemyParams: {
      paint: 5,
      aim: 4,
      mobility: 5,
      ink: 4,
      tactics: 4,
      teamwork: 4,
    },
    enemyPrompts: [
      { when: 'hp_low_40', action: 'retreat_swim', enabled: true },
      { when: 'endgame_20s', action: 'paint_unpainted', enabled: true },
    ],
  },
  {
    index: 3,
    rank: 'A',
    name: 'A ゴールド',
    stageId: 'maze',
    enemyTeamName: 'ラビリンス黒隊',
    enemyStyleDesc: '高速潜伏と堅実な判断で迷路を駆け抜ける精鋭（迷路 20x20）',
    enemyShotPatterns: ['spread', 'burst'],
    winCredits: 460,
    idleCrPerMin: 32,
    enemyParams: {
      paint: 6,
      aim: 7,
      mobility: 8,
      ink: 6,
      tactics: 7,
      teamwork: 6,
    },
    enemyPrompts: [
      { when: 'hp_low_40', action: 'retreat_swim', enabled: true },
      { when: 'enemy_near_4', action: 'focus_enemy', enabled: true },
    ],
  },
  {
    index: 4,
    rank: 'S',
    name: 'S マスター',
    stageId: 'large',
    enemyTeamName: 'アペックス黒隊',
    enemyStyleDesc: 'ロング狙撃とボム曲射が噛み合う頂点王者チーム（大 24x24）',
    enemyShotPatterns: ['sniper', 'lob'],
    winCredits: 700,
    idleCrPerMin: 50,
    enemyParams: {
      paint: 9,
      aim: 9,
      mobility: 8,
      ink: 8,
      tactics: 9,
      teamwork: 9,
    },
    enemyPrompts: [
      { when: 'hp_low_40', action: 'retreat_swim', enabled: true },
      { when: 'center_enemy', action: 'take_center', enabled: true },
    ],
  },
];

export function getLeagueDefinition(leagueIndex: number): LeagueDefinition {
  const fallback = LEAGUES[0];
  if (!fallback) {
    throw new Error('LEAGUES must not be empty');
  }
  const clamped = Math.max(
    0,
    Math.min(LEAGUES.length - 1, Math.floor(leagueIndex)),
  );
  return LEAGUES[clamped] ?? fallback;
}

export function createDefaultPrompts(): PromptRule[] {
  return [
    { when: 'endgame_20s', action: 'paint_unpainted', enabled: true },
    { when: 'hp_low_40', action: 'retreat_swim', enabled: false },
  ];
}

export function createInitialCareer(nowMs: number = Date.now()): CareerState {
  const w1: MemberBuild = {
    id: 'w1',
    name: 'W-1',
    shotPattern: 'standard',
    pointsCap: PROGRESSION_CONFIG.initialPointsCap,
    params: {
      paint: 1,
      aim: 1,
      mobility: 1,
      ink: 0,
      tactics: 1,
      teamwork: 0,
    },
    promptSlots: PROGRESSION_CONFIG.initialPromptSlots,
    prompts: createDefaultPrompts(),
  };

  const w2: MemberBuild = {
    id: 'w2',
    name: 'W-2',
    shotPattern: 'standard',
    pointsCap: PROGRESSION_CONFIG.initialPointsCap,
    params: {
      paint: 1,
      aim: 0,
      mobility: 1,
      ink: 1,
      tactics: 0,
      teamwork: 1,
    },
    promptSlots: PROGRESSION_CONFIG.initialPromptSlots,
    prompts: createDefaultPrompts(),
  };

  return {
    credits: PROGRESSION_CONFIG.initialCredits,
    leagueIndex: 0,
    leagueWins: 0,
    totalMatches: 0,
    totalWins: 0,
    currentWinStreak: 0,
    bestWinStreak: 0,
    bestContractMult: 1.0,
    arenaMatches: 0,
    arenaWins: 0,
    arenaStreak: 0,
    arenaBestStreak: 0,
    lastSavedAtMs: nowMs,
    members: [w1, w2],
  };
}

export function cloneCareer(career: CareerState): CareerState {
  const cloneMember = (m: MemberBuild): MemberBuild => ({
    id: m.id,
    name: m.name,
    shotPattern: m.shotPattern,
    pointsCap: m.pointsCap,
    params: { ...m.params },
    promptSlots: m.promptSlots,
    prompts: m.prompts.map((p) => ({ ...p })),
  });
  return {
    credits: career.credits,
    leagueIndex: career.leagueIndex,
    leagueWins: career.leagueWins,
    totalMatches: career.totalMatches,
    totalWins: career.totalWins,
    currentWinStreak: career.currentWinStreak,
    bestWinStreak: career.bestWinStreak,
    bestContractMult: career.bestContractMult,
    arenaMatches: career.arenaMatches,
    arenaWins: career.arenaWins,
    arenaStreak: career.arenaStreak,
    arenaBestStreak: career.arenaBestStreak,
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

export function getUsedParamPoints(member: MemberBuild): number {
  const p = member.params;
  return p.paint + p.aim + p.mobility + p.ink + p.tactics + p.teamwork;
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

export function adjustMemberParam(
  career: CareerState,
  memberId: MemberId,
  key: ParamKey,
  delta: number,
): boolean {
  const member = findMember(career, memberId);
  if (!member || !Number.isInteger(delta) || delta === 0) return false;
  const nextVal = member.params[key] + delta;
  if (
    nextVal < PROGRESSION_CONFIG.minParamLevel ||
    nextVal > PROGRESSION_CONFIG.maxParamLevel
  ) {
    return false;
  }
  const used = getUsedParamPoints(member);
  if (used + delta > member.pointsCap) {
    return false;
  }
  member.params[key] = nextVal;
  return true;
}

export function resetMemberParams(
  career: CareerState,
  memberId: MemberId,
): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  for (const key of PARAM_KEYS) {
    member.params[key] = PROGRESSION_CONFIG.minParamLevel;
  }
  return true;
}

export function applyParamPreset(
  career: CareerState,
  memberId: MemberId,
  preset: PresetId,
): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  resetMemberParams(career, memberId);

  const priorityOrder = PRESET_WEIGHTS[preset];
  let remaining = member.pointsCap;

  if (preset === 'balanced') {
    let idx = 0;
    while (remaining > 0) {
      const key = priorityOrder[idx % priorityOrder.length];
      if (!key) break;
      if (member.params[key] < PROGRESSION_CONFIG.maxParamLevel) {
        member.params[key] += 1;
        remaining -= 1;
      } else if (
        PARAM_KEYS.every(
          (k) => member.params[k] >= PROGRESSION_CONFIG.maxParamLevel,
        )
      ) {
        break;
      }
      idx += 1;
    }
    return true;
  }

  const weights = [3, 3, 2, 1, 1, 1];
  let guard = 0;
  while (remaining > 0 && guard < 120) {
    guard += 1;
    let allocatedInPass = false;
    for (let i = 0; i < priorityOrder.length && remaining > 0; i++) {
      const key = priorityOrder[i];
      const w = weights[i] ?? 1;
      if (!key) continue;
      for (let step = 0; step < w && remaining > 0; step++) {
        if (member.params[key] < PROGRESSION_CONFIG.maxParamLevel) {
          member.params[key] += 1;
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
  const stepsBought = Math.max(
    0,
    Math.floor(
      (member.pointsCap - PROGRESSION_CONFIG.initialPointsCap) /
        PROGRESSION_CONFIG.pointsCapStep,
    ),
  );
  const pointsCapCr =
    member.pointsCap >= PROGRESSION_CONFIG.maxPointsCap
      ? null
      : PROGRESSION_CONFIG.basePointsCapCostCr +
        stepsBought * PROGRESSION_CONFIG.pointsCapCostScaleCr;

  const promptSlotCr =
    member.promptSlots >= PROGRESSION_CONFIG.maxPromptSlots
      ? null
      : (PROGRESSION_CONFIG.promptSlotCostsCr[member.promptSlots] ?? 180);

  return { pointsCapCr, promptSlotCr };
}

export function buyPointsCap(career: CareerState, memberId: MemberId): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  const cost = getUpgradeCosts(member).pointsCapCr;
  if (cost === null || career.credits < cost) return false;
  career.credits -= cost;
  member.pointsCap = Math.min(
    PROGRESSION_CONFIG.maxPointsCap,
    member.pointsCap + PROGRESSION_CONFIG.pointsCapStep,
  );
  return true;
}

export function buyPromptSlot(
  career: CareerState,
  memberId: MemberId,
): boolean {
  const member = findMember(career, memberId);
  if (!member) return false;
  const cost = getUpgradeCosts(member).promptSlotCr;
  if (cost === null || career.credits < cost) return false;
  career.credits -= cost;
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
 * 六角形パラメータ（0〜10）から実効バトル補正係数を算出する。
 */
export function computeEffectiveParams(
  profile: AgentProfile,
): EffectiveUnitParams {
  const { params } = profile;
  const paintRadiusMult = 0.8 + params.paint * 0.068;
  const shotRangeMult = 0.86 + params.paint * 0.032;
  const mobilityMult = 0.78 + params.mobility * 0.056;
  const inkEfficiencyMult =
    (0.76 + params.ink * 0.068) / (profile.inkHeavy ? 1.5 : 1.0);
  const damageMult = 0.76 + params.aim * 0.064;
  const fireRateMult = 0.84 + params.aim * 0.044;
  const aimScatterRad = Math.max(0.03, 0.36 - params.aim * 0.033);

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

export function buildTeamProfilesFromCareer(
  career: CareerState,
): readonly [AgentProfile, AgentProfile] {
  const toProfile = (member: MemberBuild): AgentProfile => ({
    id: member.id,
    name: member.name,
    team: 'white',
    shotPattern: member.shotPattern,
    params: { ...member.params },
    prompts: member.prompts
      .slice(0, member.promptSlots)
      .filter((r) => r.enabled)
      .map((r) => ({ ...r })),
  });

  return [toProfile(career.members[0]), toProfile(career.members[1])];
}

export function buildLeagueEnemyProfiles(
  leagueIndex: number,
): readonly [AgentProfile, AgentProfile] {
  const league = getLeagueDefinition(leagueIndex);
  const makeEnemy = (
    id: string,
    name: string,
    shotPattern: ShotPatternId,
  ): AgentProfile => ({
    id,
    name,
    team: 'black',
    shotPattern,
    params: { ...league.enemyParams },
    prompts: league.enemyPrompts.map((p) => ({ ...p })),
  });

  return [
    makeEnemy('b1', 'B-1', league.enemyShotPatterns[0]),
    makeEnemy('b2', 'B-2', league.enemyShotPatterns[1]),
  ];
}

/**
 * 縛りコントラクト（cap_half / ink_heavy / enemy_boost）を 4 体ロスターへ適用する。
 */
export function applyContractToProfiles(
  whites: readonly [AgentProfile, AgentProfile],
  blacks: readonly [AgentProfile, AgentProfile],
  contractIds: readonly ContractId[],
): readonly [AgentProfile, AgentProfile, AgentProfile, AgentProfile] {
  const set = new Set(contractIds);
  const capHalf = set.has('cap_half');
  const inkHeavy = set.has('ink_heavy');
  const enemyBoost = set.has('enemy_boost');

  const transformWhite = (p: AgentProfile): AgentProfile => {
    const nextParams: HexParams = { ...p.params };
    if (capHalf) {
      for (const k of PARAM_KEYS) {
        nextParams[k] = Math.floor(nextParams[k] / 2);
      }
    }
    return {
      ...p,
      params: nextParams,
      inkHeavy,
    };
  };

  const transformBlack = (p: AgentProfile): AgentProfile => {
    const nextParams: HexParams = { ...p.params };
    if (enemyBoost) {
      for (const k of PARAM_KEYS) {
        nextParams[k] = Math.min(
          PROGRESSION_CONFIG.maxParamLevel,
          nextParams[k] + 2,
        );
      }
    }
    return {
      ...p,
      params: nextParams,
    };
  };

  return [
    transformWhite(whites[0]),
    transformWhite(whites[1]),
    transformBlack(blacks[0]),
    transformBlack(blacks[1]),
  ];
}
