import * as THREE from 'three';
import {
  PALETTE,
  type QualityLevel,
  type ShotPatternId,
  type TeamId,
  WORLD_CONFIG,
} from '../config/constants';
import { type ArenaMap, getArenaCell } from '../core/arenaMap';
import type { FxEvent, GameWorld, UnitSnapshot } from '../core/world';

export type CameraMode = 'tps' | 'overview';

const TILE_UNIT_HEIGHT = 0.45;
const TILE_BASE_HEIGHT = 0.4;
const GROUND_RAYCAST_Y = 0.85;
const TPS_AIM_DISTANCE = 4.2;
const TPS_BASE_FOV = 58;

function tileTopY(gridHeight: number): number {
  return TILE_BASE_HEIGHT + gridHeight * TILE_UNIT_HEIGHT;
}

interface TeamMaterialSet {
  readonly bodySolid: THREE.MeshStandardMaterial;
  readonly bodySwim: THREE.MeshStandardMaterial;
  readonly trimSolid: THREE.MeshStandardMaterial;
  readonly trimSwim: THREE.MeshStandardMaterial;
  readonly featureSolid: THREE.MeshStandardMaterial;
  readonly featureSwim: THREE.MeshStandardMaterial;
  readonly inkTrackSolid: THREE.MeshStandardMaterial;
  readonly inkTrackSwim: THREE.MeshStandardMaterial;
  readonly inkFillSolid: THREE.MeshStandardMaterial;
  readonly inkFillSwim: THREE.MeshStandardMaterial;
}

interface UnitVisual {
  readonly id: string;
  readonly team: TeamId;
  readonly root: THREE.Group;
  readonly bodyGroup: THREE.Group;
  readonly bodyMesh: THREE.Mesh;
  readonly trimMesh: THREE.Mesh;
  readonly noseMesh: THREE.Mesh;
  readonly eyeLeftMesh: THREE.Mesh;
  readonly eyeRightMesh: THREE.Mesh;
  readonly headConeMesh: THREE.Mesh | null;
  readonly headBandMesh: THREE.Mesh | null;
  readonly inkTrackMesh: THREE.Mesh;
  readonly inkFillMesh: THREE.Mesh;
  readonly playerRingGroup: THREE.Group | null;
  wasSubmerged: boolean;
  lastX: number;
  lastZ: number;
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
  rotSpeedX: number;
  rotSpeedY: number;
}

interface Ripple {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  targetRadius: number;
}

/**
 * Three.js による白黒MOC（豆腐プロトタイプ風）マルチステージ＆デュアルカメラ対応ジオラマレンダラー。
 * 手動参戦時は 3D 背後 TPS カメラ、AI 観戦時は全体俯瞰平行投影カメラへ自動切替し、
 * 全5ステージ（16x16 / 18x18 / 20x20 / 24x24 / 迷路レース）と 3D バトル演出・ゴールビーコンを同期描画する。
 */
export class DioramaRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly overviewCamera: THREE.OrthographicCamera;
  readonly tpsCamera: THREE.PerspectiveCamera;

  private readonly worldRoot = new THREE.Group();
  private readonly terrainGroup = new THREE.Group();
  private readonly projectileGroup = new THREE.Group();
  private readonly unitGroup = new THREE.Group();
  private readonly aimReticleGroup = new THREE.Group();
  private readonly goalBeaconGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();
  private readonly sunLight: THREE.DirectionalLight;

  private readonly sharedGeometries: THREE.BufferGeometry[] = [];
  private readonly terrainGeometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  // マテリアルを役割別に完全分離（色乗算による濁り防止）
  private readonly matFloorNeutralA: THREE.MeshStandardMaterial;
  private readonly matFloorNeutralB: THREE.MeshStandardMaterial;
  private readonly matFloorHigh: THREE.MeshStandardMaterial;
  private readonly matWall: THREE.MeshStandardMaterial;
  private readonly matWhiteInk: THREE.MeshStandardMaterial;
  private readonly matBlackInk: THREE.MeshStandardMaterial;
  private readonly matBasePlinth: THREE.MeshStandardMaterial;

  private readonly matWhiteProj: THREE.MeshStandardMaterial;
  private readonly matBlackProj: THREE.MeshStandardMaterial;
  private readonly matRingDark: THREE.MeshBasicMaterial;
  private readonly matRingLight: THREE.MeshBasicMaterial;
  private readonly teamMaterials: Record<TeamId, TeamMaterialSet>;

  // 迷路ゴール用マテリアル
  private readonly matGoalPillar: THREE.MeshStandardMaterial;
  private readonly matGoalBeacon: THREE.MeshStandardMaterial;
  private goalPillarMesh: THREE.Mesh | null = null;
  private goalBeaconMesh: THREE.Mesh | null = null;
  private goalFlashTimer = 0;

  // 演出パーティクル＆波紋用マテリアル
  private readonly matDebrisWhite: THREE.MeshStandardMaterial;
  private readonly matDebrisBlack: THREE.MeshStandardMaterial;
  private readonly matRipple: THREE.MeshBasicMaterial;

  private readonly unitBodyGeom: THREE.BoxGeometry;
  private readonly unitTrimGeom: THREE.BoxGeometry;
  private readonly unitNoseGeom: THREE.BoxGeometry;
  private readonly unitEyeGeom: THREE.BoxGeometry;
  private readonly unitPointyHeadGeom: THREE.ConeGeometry;
  private readonly unitPointyBandGeom: THREE.BoxGeometry;
  private readonly unitInkTrackGeom: THREE.BoxGeometry;
  private readonly unitInkFillGeom: THREE.BoxGeometry;
  private readonly ringInnerGeom: THREE.RingGeometry;
  private readonly ringOuterGeom: THREE.RingGeometry;
  private readonly aimInnerGeom: THREE.RingGeometry;
  private readonly aimOuterGeom: THREE.RingGeometry;
  private readonly aimCenterGeom: THREE.CircleGeometry;

  // 弾種別ジオメトリ
  private readonly projectileSphereGeom: THREE.SphereGeometry;
  private readonly projectileSniperGeom: THREE.BoxGeometry;
  private readonly projectileLobGeom: THREE.SphereGeometry;

  // 演出用ジオメトリ
  private readonly debrisGeom: THREE.BoxGeometry;
  private readonly rippleGeom: THREE.RingGeometry;

  private tileMeshes: THREE.Mesh[] = [];
  private builtWidth = 0;
  private builtHeight = 0;
  private lastArenaRef: ArenaMap | null = null;
  private lastPaintVersion = -1;

  private readonly unitVisuals = new Map<string, UnitVisual>();
  private readonly activeProjectiles = new Map<number, THREE.Mesh>();
  private readonly activeProjectileIdSet = new Set<number>();
  private readonly prevProjectilePos = new Map<
    number,
    { x: number; z: number }
  >();
  private readonly projectilePool: THREE.Mesh[] = [];

  // 演出オブジェクト管理（GC 負荷抑制）
  private readonly activeParticles: Particle[] = [];
  private readonly particlePool: THREE.Mesh[] = [];
  private readonly activeRipples: Ripple[] = [];
  private readonly ripplePool: THREE.Mesh[] = [];
  private lastFxId = 0;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly groundPlane = new THREE.Plane(
    new THREE.Vector3(0, 1, 0),
    -GROUND_RAYCAST_Y,
  );
  private readonly rayHit = new THREE.Vector3();

  private centerX = 7.5;
  private centerZ = 7.5;
  private viewportWidth = 1280;
  private viewportHeight = 800;
  private overviewRightInset = 0;
  private overviewBottomInset = 0;
  private quality: QualityLevel;

  private activeCameraMode: CameraMode = 'overview';
  private tpsYaw: number = Math.atan2(1, -1);
  private tpsCamInitialized = false;
  private lastSyncElapsedSec = 0;
  private readonly tpsCamPos = new THREE.Vector3();
  private readonly tpsCamLook = new THREE.Vector3();
  private readonly targetCamPos = new THREE.Vector3();
  private readonly targetCamLook = new THREE.Vector3();
  private readonly lastAlivePos = new THREE.Vector3(1, tileTopY(1), 14);

  constructor(container: HTMLElement, world: GameWorld) {
    this.quality = world.quality;
    const arena = world.getArena();
    this.centerX = (arena.width - 1) * 0.5;
    this.centerZ = (arena.height - 1) * 0.5;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(PALETTE.skyBg, 1);
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.className = 'stage-canvas';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.overviewCamera = new THREE.OrthographicCamera(
      -12,
      12,
      12,
      -12,
      0.1,
      160,
    );
    this.tpsCamera = new THREE.PerspectiveCamera(
      TPS_BASE_FOV,
      16 / 10,
      0.1,
      140,
    );

    const hemi = new THREE.HemisphereLight(
      PALETTE.hemiSky,
      PALETTE.hemiGround,
      1.15,
    );
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(PALETTE.sunLight, 1.35);
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.camera.near = 2;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 床・壁・インク用マテリアル
    this.matFloorNeutralA = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.floorNeutralA,
        roughness: 0.9,
        metalness: 0.02,
      }),
    );
    this.matFloorNeutralB = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.floorNeutralB,
        roughness: 0.9,
        metalness: 0.02,
      }),
    );
    this.matFloorHigh = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.floorHigh,
        roughness: 0.85,
        metalness: 0.04,
      }),
    );
    this.matWall = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.wallBlock,
        roughness: 0.82,
        metalness: 0.08,
      }),
    );
    this.matWhiteInk = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.teamWhiteInk,
        roughness: 0.52,
        metalness: 0.04,
      }),
    );
    this.matBlackInk = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.teamBlackInk,
        roughness: 0.48,
        metalness: 0.08,
      }),
    );
    this.matBasePlinth = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.teamBlackUnit,
        roughness: 0.95,
        metalness: 0.05,
      }),
    );

    // 弾・リング用マテリアル
    this.matWhiteProj = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.teamWhiteUnit,
        emissive: PALETTE.teamWhiteAccent,
        emissiveIntensity: 0.32,
        roughness: 0.35,
        metalness: 0.05,
      }),
    );
    this.matBlackProj = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.teamBlackUnit,
        emissive: PALETTE.teamBlackAccent,
        emissiveIntensity: 0.16,
        roughness: 0.3,
        metalness: 0.15,
      }),
    );
    this.matRingDark = this.trackMaterial(
      new THREE.MeshBasicMaterial({
        color: PALETTE.teamWhiteNose,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    this.matRingLight = this.trackMaterial(
      new THREE.MeshBasicMaterial({
        color: PALETTE.teamWhiteUnit,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );

    // 迷路ゴールビーコン用マテリアル
    this.matGoalPillar = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.teamWhiteUnit,
        emissive: PALETTE.teamWhiteUnit,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        roughness: 0.3,
      }),
    );
    this.matGoalBeacon = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.teamWhiteUnit,
        emissive: PALETTE.teamWhiteAccent,
        emissiveIntensity: 0.75,
        roughness: 0.25,
        metalness: 0.15,
      }),
    );

    // 演出用マテリアル
    this.matDebrisWhite = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.teamWhiteUnit,
        roughness: 0.5,
      }),
    );
    this.matDebrisBlack = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.teamBlackUnit,
        roughness: 0.6,
      }),
    );
    this.matRipple = this.trackMaterial(
      new THREE.MeshBasicMaterial({
        color: PALETTE.teamWhiteUnit,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      }),
    );

    this.teamMaterials = {
      white: this.createTeamMaterials('white'),
      black: this.createTeamMaterials('black'),
    };

    // 共有ジオメトリ（GC 負荷抑制）
    this.unitBodyGeom = this.trackSharedGeometry(
      new THREE.BoxGeometry(0.54, 0.66, 0.54),
    );
    this.unitTrimGeom = this.trackSharedGeometry(
      new THREE.BoxGeometry(0.57, 0.06, 0.57),
    );
    this.unitNoseGeom = this.trackSharedGeometry(
      new THREE.BoxGeometry(0.16, 0.14, 0.22),
    );
    this.unitEyeGeom = this.trackSharedGeometry(
      new THREE.BoxGeometry(0.08, 0.08, 0.06),
    );
    this.unitPointyHeadGeom = this.trackSharedGeometry(
      new THREE.ConeGeometry(0.37, 0.42, 4),
    );
    this.unitPointyBandGeom = this.trackSharedGeometry(
      new THREE.BoxGeometry(0.55, 0.05, 0.55),
    );
    this.unitInkTrackGeom = this.trackSharedGeometry(
      new THREE.BoxGeometry(0.18, 0.48, 0.07),
    );
    this.unitInkFillGeom = this.trackSharedGeometry(
      new THREE.BoxGeometry(0.11, 0.42, 0.05),
    );
    this.ringInnerGeom = this.trackSharedGeometry(
      new THREE.RingGeometry(0.41, 0.47, 28),
    );
    this.ringOuterGeom = this.trackSharedGeometry(
      new THREE.RingGeometry(0.47, 0.53, 28),
    );
    this.aimInnerGeom = this.trackSharedGeometry(
      new THREE.RingGeometry(0.25, 0.32, 24),
    );
    this.aimOuterGeom = this.trackSharedGeometry(
      new THREE.RingGeometry(0.32, 0.38, 24),
    );
    this.aimCenterGeom = this.trackSharedGeometry(
      new THREE.CircleGeometry(0.06, 12),
    );

    // 弾丸形状
    this.projectileSphereGeom = this.trackSharedGeometry(
      new THREE.SphereGeometry(0.16, 10, 8),
    );
    this.projectileSniperGeom = this.trackSharedGeometry(
      new THREE.BoxGeometry(0.14, 0.14, 0.58),
    );
    this.projectileLobGeom = this.trackSharedGeometry(
      new THREE.SphereGeometry(0.26, 12, 10),
    );

    // 演出ジオメトリ
    this.debrisGeom = this.trackSharedGeometry(
      new THREE.BoxGeometry(0.1, 0.1, 0.1),
    );
    this.rippleGeom = this.trackSharedGeometry(
      new THREE.RingGeometry(0.15, 0.22, 24),
    );

    this.buildAimReticle();

    this.worldRoot.add(
      this.terrainGroup,
      this.goalBeaconGroup,
      this.aimReticleGroup,
      this.projectileGroup,
      this.unitGroup,
      this.fxGroup,
    );
    this.scene.add(this.worldRoot);

    this.rebuildTerrainForArena(arena);
    this.tpsYaw = this.computeDefaultTpsYaw(arena);
    this.setQuality(this.quality);
    this.resize(container.clientWidth || 1280, container.clientHeight || 800);
    this.sync(world);
  }

  /**
   * 現在アクティブなカメラ（TPS または俯瞰）を返す。
   */
  get camera(): THREE.Camera {
    return this.activeCameraMode === 'tps'
      ? this.tpsCamera
      : this.overviewCamera;
  }

  private trackSharedGeometry<T extends THREE.BufferGeometry>(geom: T): T {
    this.sharedGeometries.push(geom);
    return geom;
  }

  private trackTerrainGeometry<T extends THREE.BufferGeometry>(geom: T): T {
    this.terrainGeometries.push(geom);
    return geom;
  }

  private trackMaterial<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private createTeamMaterials(team: TeamId): TeamMaterialSet {
    const isWhite = team === 'white';
    const bodyColor = isWhite ? PALETTE.teamWhiteUnit : PALETTE.teamBlackUnit;
    const trimColor = isWhite
      ? PALETTE.teamWhiteAccent
      : PALETTE.teamBlackAccent;
    const featureColor = isWhite
      ? PALETTE.teamWhiteNose
      : PALETTE.teamBlackNose;
    const trackColor = isWhite
      ? PALETTE.teamWhiteNose
      : PALETTE.teamBlackAccent;
    const fillColor = isWhite ? PALETTE.teamWhiteUnit : PALETTE.teamBlackNose;

    const makePair = (color: number, roughness: number) => ({
      solid: this.trackMaterial(
        new THREE.MeshStandardMaterial({
          color,
          roughness,
          metalness: isWhite ? 0.04 : 0.08,
        }),
      ),
      swim: this.trackMaterial(
        new THREE.MeshStandardMaterial({
          color,
          roughness,
          metalness: isWhite ? 0.04 : 0.08,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        }),
      ),
    });

    const body = makePair(bodyColor, 0.75);
    const trim = makePair(trimColor, 0.7);
    const feature = makePair(featureColor, 0.55);
    const track = makePair(trackColor, 0.8);
    const fill = makePair(fillColor, 0.45);

    return {
      bodySolid: body.solid,
      bodySwim: body.swim,
      trimSolid: trim.solid,
      trimSwim: trim.swim,
      featureSolid: feature.solid,
      featureSwim: feature.swim,
      inkTrackSolid: track.solid,
      inkTrackSwim: track.swim,
      inkFillSolid: fill.solid,
      inkFillSwim: fill.swim,
    };
  }

  private buildAimReticle(): void {
    const inner = new THREE.Mesh(this.aimInnerGeom, this.matRingDark);
    inner.rotation.x = -Math.PI * 0.5;
    inner.position.y = 0.042;

    const outer = new THREE.Mesh(this.aimOuterGeom, this.matRingLight);
    outer.rotation.x = -Math.PI * 0.5;
    outer.position.y = 0.044;

    const center = new THREE.Mesh(this.aimCenterGeom, this.matRingLight);
    center.rotation.x = -Math.PI * 0.5;
    center.position.y = 0.046;

    this.aimReticleGroup.add(inner, outer, center);
    this.aimReticleGroup.visible = false;
  }

  private computeDefaultTpsYaw(arena: ArenaMap): number {
    const spawn = arena.spawns.white[0] ?? { x: 1, z: arena.height - 2 };
    const cx = (arena.width - 1) * 0.5;
    const cz = (arena.height - 1) * 0.5;
    return Math.atan2(cx - spawn.x, cz - spawn.z);
  }

  private disposeTerrainGeometries(): void {
    for (const geom of this.terrainGeometries) {
      geom.dispose();
    }
    this.terrainGeometries.length = 0;
  }

  private rebuildTerrainForArena(arena: ArenaMap): void {
    this.terrainGroup.clear();
    this.disposeTerrainGeometries();
    this.tileMeshes = [];

    this.builtWidth = arena.width;
    this.builtHeight = arena.height;
    this.centerX = (arena.width - 1) * 0.5;
    this.centerZ = (arena.height - 1) * 0.5;

    // 箱庭の台座プレート（タイル下面 y=0 の下に配置）
    const plinthGeom = this.trackTerrainGeometry(
      new THREE.BoxGeometry(arena.width + 0.5, 0.34, arena.height + 0.5),
    );
    const plinth = new THREE.Mesh(plinthGeom, this.matBasePlinth);
    plinth.position.set(this.centerX, -0.17, this.centerZ);
    plinth.receiveShadow = true;
    this.terrainGroup.add(plinth);

    const tileGeomCache = new Map<number, THREE.BoxGeometry>();
    const getTileGeom = (h: number): THREE.BoxGeometry => {
      const key = Math.round(h * 1000);
      const existing = tileGeomCache.get(key);
      if (existing) return existing;
      const g = this.trackTerrainGeometry(new THREE.BoxGeometry(0.96, h, 0.96));
      tileGeomCache.set(key, g);
      return g;
    };

    for (const cell of arena.cells) {
      const topY = tileTopY(cell.height);
      const geom = getTileGeom(topY);
      const mat = this.resolveCellMaterial(cell);

      const tile = new THREE.Mesh(geom, mat);
      tile.position.set(cell.x, topY * 0.5, cell.z);
      tile.receiveShadow = true;
      tile.castShadow = !cell.walkable || cell.height > 1;
      this.terrainGroup.add(tile);
      this.tileMeshes.push(tile);
    }

    this.rebuildGoalBeacon(arena);
    this.updateStageLightingAndOverview();
    this.updateCameraProjections();
  }

  private rebuildGoalBeacon(arena: ArenaMap): void {
    this.goalBeaconGroup.clear();
    this.goalPillarMesh = null;
    this.goalBeaconMesh = null;

    if (!arena.goalPoint) {
      this.goalBeaconGroup.visible = false;
      return;
    }

    this.goalBeaconGroup.visible = true;
    const gx = arena.goalPoint.x;
    const gz = arena.goalPoint.z;
    const cell = getArenaCell(arena, gx, gz);
    const groundY = tileTopY(cell ? cell.height : 1);

    this.goalBeaconGroup.position.set(gx, groundY, gz);

    // 地面二重リング
    const innerRingGeom = this.trackTerrainGeometry(
      new THREE.RingGeometry(0.55, 0.68, 32),
    );
    const outerRingGeom = this.trackTerrainGeometry(
      new THREE.RingGeometry(0.74, 0.88, 32),
    );
    const innerRing = new THREE.Mesh(innerRingGeom, this.matRingDark);
    innerRing.rotation.x = -Math.PI * 0.5;
    innerRing.position.y = 0.035;
    const outerRing = new THREE.Mesh(outerRingGeom, this.matRingLight);
    outerRing.rotation.x = -Math.PI * 0.5;
    outerRing.position.y = 0.036;

    // 半透明柱
    const pillarGeom = this.trackTerrainGeometry(
      new THREE.CylinderGeometry(0.32, 0.36, 2.8, 18),
    );
    this.goalPillarMesh = new THREE.Mesh(pillarGeom, this.matGoalPillar);
    this.goalPillarMesh.position.y = 1.4;

    // 浮遊ビーコン八面体
    const beaconGeom = this.trackTerrainGeometry(
      new THREE.OctahedronGeometry(0.36, 0),
    );
    this.goalBeaconMesh = new THREE.Mesh(beaconGeom, this.matGoalBeacon);
    this.goalBeaconMesh.position.y = 3.1;
    this.goalBeaconMesh.castShadow = true;

    this.goalBeaconGroup.add(
      innerRing,
      outerRing,
      this.goalPillarMesh,
      this.goalBeaconMesh,
    );
  }

  private updateStageLightingAndOverview(): void {
    const span = Math.max(this.builtWidth, this.builtHeight, 16);

    // 俯瞰平行投影カメラをステージサイズへ自動フィット
    const camOffset = span * 1.25;
    const camHeight = span * 1.375;
    this.overviewCamera.far = span * 6 + 20;
    this.overviewCamera.position.set(
      this.centerX + camOffset,
      camHeight,
      this.centerZ + camOffset,
    );
    this.overviewCamera.lookAt(this.centerX, GROUND_RAYCAST_Y, this.centerZ);

    // 太陽光とシャドウカメラ範囲も追従
    const shadowExtent = span * 0.88;
    this.sunLight.position.set(
      this.centerX + span * 0.75,
      span * 1.5,
      this.centerZ + span * 0.5,
    );
    this.sunLight.target.position.set(this.centerX, 0, this.centerZ);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.shadow.camera.left = -shadowExtent;
    this.sunLight.shadow.camera.right = shadowExtent;
    this.sunLight.shadow.camera.top = shadowExtent;
    this.sunLight.shadow.camera.bottom = -shadowExtent;
    this.sunLight.shadow.camera.far = span * 4 + 10;
    this.sunLight.shadow.camera.updateProjectionMatrix();
  }

  private updateCameraProjections(): void {
    const safeW = Math.max(1, this.viewportWidth);
    const safeH = Math.max(1, this.viewportHeight);
    const aspect = safeW / safeH;
    const span = Math.max(this.builtWidth, this.builtHeight, 16);

    const minHalfW = (span + 0.5) * Math.SQRT1_2 * 1.08;
    const minHalfH = minHalfW * 0.745;
    const halfH = Math.max(minHalfH, minHalfW / aspect);
    const halfW = halfH * aspect;

    const shiftX = halfW * this.overviewRightInset;
    const shiftY = halfH * this.overviewBottomInset;
    this.overviewCamera.left = -halfW + shiftX;
    this.overviewCamera.right = halfW + shiftX;
    this.overviewCamera.top = halfH - shiftY;
    this.overviewCamera.bottom = -halfH - shiftY;
    this.overviewCamera.updateProjectionMatrix();

    this.tpsCamera.aspect = aspect;
    this.tpsCamera.fov =
      aspect < 0.85
        ? Math.min(72, TPS_BASE_FOV + (0.85 - aspect) * 32)
        : TPS_BASE_FOV;
    this.tpsCamera.updateProjectionMatrix();
  }

  private resolveCellMaterial(
    cell: ArenaMap['cells'][number],
  ): THREE.MeshStandardMaterial {
    if (!cell.walkable && !cell.paintable) {
      return this.matWall;
    }
    if (cell.paint === 1) {
      return this.matWhiteInk;
    }
    if (cell.paint === 2) {
      return this.matBlackInk;
    }
    if (cell.height > 1) {
      return this.matFloorHigh;
    }
    return (cell.x + cell.z) % 2 === 0
      ? this.matFloorNeutralA
      : this.matFloorNeutralB;
  }

  private syncPaint(arena: ArenaMap): void {
    const count = Math.min(arena.cells.length, this.tileMeshes.length);
    for (let i = 0; i < count; i++) {
      const cell = arena.cells[i];
      const mesh = this.tileMeshes[i];
      if (!cell || !mesh || !cell.paintable) continue;
      const nextMat = this.resolveCellMaterial(cell);
      if (mesh.material !== nextMat) {
        mesh.material = nextMat;
      }
    }
  }

  private createUnitVisual(unit: UnitSnapshot): UnitVisual {
    const mats = this.teamMaterials[unit.team];
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    // 豆腐ブロック本体（底面を y=0 に揃えて潜伏時の潰しを自然にする）
    const bodyMesh = new THREE.Mesh(this.unitBodyGeom, mats.bodySolid);
    bodyMesh.position.set(0, 0.33, 0);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyGroup.add(bodyMesh);

    // 自色インク上でも輪郭を保てる控えめな底辺トリム
    const trimMesh = new THREE.Mesh(this.unitTrimGeom, mats.trimSolid);
    trimMesh.position.set(0, 0.03, 0);
    trimMesh.receiveShadow = true;
    bodyGroup.add(trimMesh);

    // 正面（+Z）の鼻・ノズル突起
    const noseMesh = new THREE.Mesh(this.unitNoseGeom, mats.featureSolid);
    noseMesh.position.set(0, 0.35, 0.34);
    noseMesh.castShadow = true;
    bodyGroup.add(noseMesh);

    // 小さな目 2 つ（+Z 側）
    const eyeLeftMesh = new THREE.Mesh(this.unitEyeGeom, mats.featureSolid);
    eyeLeftMesh.position.set(-0.13, 0.5, 0.27);
    const eyeRightMesh = new THREE.Mesh(this.unitEyeGeom, mats.featureSolid);
    eyeRightMesh.position.set(0.13, 0.5, 0.27);
    bodyGroup.add(eyeLeftMesh, eyeRightMesh);

    // 2 番手ユニット（W-2 / B-2）はシャープな四角錐のとんがり頭で視覚差別化
    let headConeMesh: THREE.Mesh | null = null;
    let headBandMesh: THREE.Mesh | null = null;
    if (unit.id.endsWith('2')) {
      headBandMesh = new THREE.Mesh(this.unitPointyBandGeom, mats.trimSolid);
      headBandMesh.position.set(0, 0.66, 0);
      headBandMesh.receiveShadow = true;

      headConeMesh = new THREE.Mesh(this.unitPointyHeadGeom, mats.bodySolid);
      headConeMesh.position.set(0, 0.87, 0);
      headConeMesh.rotation.y = Math.PI * 0.25;
      headConeMesh.castShadow = true;
      headConeMesh.receiveShadow = true;
      bodyGroup.add(headBandMesh, headConeMesh);
    }

    // 背面（-Z）のインク残量縦バー
    const inkTrackMesh = new THREE.Mesh(
      this.unitInkTrackGeom,
      mats.inkTrackSolid,
    );
    inkTrackMesh.position.set(0, 0.34, -0.29);
    bodyGroup.add(inkTrackMesh);

    const inkFillMesh = new THREE.Mesh(this.unitInkFillGeom, mats.inkFillSolid);
    inkFillMesh.position.set(0, 0.34, -0.32);
    bodyGroup.add(inkFillMesh);

    // プレイヤー操作枠の足元モノクロ二重リング
    let playerRingGroup: THREE.Group | null = null;
    if (unit.isPlayerSlot) {
      playerRingGroup = new THREE.Group();
      const innerRing = new THREE.Mesh(this.ringInnerGeom, this.matRingDark);
      innerRing.rotation.x = -Math.PI * 0.5;
      innerRing.position.y = 0.035;
      const outerRing = new THREE.Mesh(this.ringOuterGeom, this.matRingLight);
      outerRing.rotation.x = -Math.PI * 0.5;
      outerRing.position.y = 0.036;
      playerRingGroup.add(innerRing, outerRing);
      root.add(playerRingGroup);
    }

    this.unitGroup.add(root);
    return {
      id: unit.id,
      team: unit.team,
      root,
      bodyGroup,
      bodyMesh,
      trimMesh,
      noseMesh,
      eyeLeftMesh,
      eyeRightMesh,
      headConeMesh,
      headBandMesh,
      inkTrackMesh,
      inkFillMesh,
      playerRingGroup,
      wasSubmerged: false,
      lastX: unit.x,
      lastZ: unit.z,
    };
  }

  private applyUnitSubmergeState(visual: UnitVisual, submerged: boolean): void {
    const mats = this.teamMaterials[visual.team];
    visual.bodyMesh.material = submerged ? mats.bodySwim : mats.bodySolid;
    visual.trimMesh.material = submerged ? mats.trimSwim : mats.trimSolid;
    visual.noseMesh.material = submerged ? mats.featureSwim : mats.featureSolid;
    visual.eyeLeftMesh.material = submerged
      ? mats.featureSwim
      : mats.featureSolid;
    visual.eyeRightMesh.material = submerged
      ? mats.featureSwim
      : mats.featureSolid;
    visual.inkTrackMesh.material = submerged
      ? mats.inkTrackSwim
      : mats.inkTrackSolid;
    visual.inkFillMesh.material = submerged
      ? mats.inkFillSwim
      : mats.inkFillSolid;
    if (visual.headConeMesh) {
      visual.headConeMesh.material = submerged ? mats.bodySwim : mats.bodySolid;
      visual.headConeMesh.castShadow = !submerged;
    }
    if (visual.headBandMesh) {
      visual.headBandMesh.material = submerged ? mats.trimSwim : mats.trimSolid;
    }

    visual.bodyMesh.castShadow = !submerged;
    visual.noseMesh.castShadow = !submerged;
    visual.wasSubmerged = submerged;
  }

  private syncUnits(
    units: readonly UnitSnapshot[],
    elapsedSec: number,
    arenaChanged: boolean,
  ): UnitSnapshot | undefined {
    let playerUnit: UnitSnapshot | undefined;

    for (const unit of units) {
      if (unit.isPlayerSlot) {
        playerUnit = unit;
      }

      let visual = this.unitVisuals.get(unit.id);
      if (!visual) {
        visual = this.createUnitVisual(unit);
        this.unitVisuals.set(unit.id, visual);
      }

      if (arenaChanged) {
        visual.lastX = unit.x;
        visual.lastZ = unit.z;
      }

      if (!unit.alive) {
        visual.root.visible = false;
        visual.lastX = unit.x;
        visual.lastZ = unit.z;
        continue;
      }

      visual.root.visible = true;
      const baseY = tileTopY(unit.height);
      visual.root.position.set(unit.x, baseY, unit.z);

      const submerged = unit.swimming && unit.onOwnInk;
      if (visual.wasSubmerged !== submerged) {
        this.applyUnitSubmergeState(visual, submerged);
      }

      const movedDist = Math.hypot(
        unit.x - visual.lastX,
        unit.z - visual.lastZ,
      );
      visual.lastX = unit.x;
      visual.lastZ = unit.z;

      if (submerged) {
        visual.bodyGroup.scale.set(1.16, 0.28, 1.16);
        visual.bodyGroup.position.y = -0.03;
      } else {
        const bob =
          movedDist > 0.002 ? Math.abs(Math.sin(elapsedSec * 12)) * 0.06 : 0;
        visual.bodyGroup.scale.set(1, 1, 1);
        visual.bodyGroup.position.y = bob;
      }
      visual.bodyGroup.rotation.y = unit.yaw;

      const inkRatio =
        unit.maxInk > 0
          ? Math.max(0.02, Math.min(1, unit.ink / unit.maxInk))
          : 0.02;
      visual.inkFillMesh.scale.y = inkRatio;
      visual.inkFillMesh.position.y = 0.13 + 0.21 * inkRatio;
      visual.inkFillMesh.visible = unit.ink > 0.5;
    }

    return playerUnit;
  }

  private syncTpsCameraAndAim(
    arena: ArenaMap,
    playerUnit: UnitSnapshot | undefined,
    elapsedSec: number,
    arenaChanged: boolean,
  ): void {
    const isTps = this.activeCameraMode === 'tps';
    if (!playerUnit) {
      this.aimReticleGroup.visible = false;
      return;
    }

    const fwdX = Math.sin(this.tpsYaw);
    const fwdZ = Math.cos(this.tpsYaw);

    if (playerUnit.alive) {
      const baseY = tileTopY(playerUnit.height);
      this.lastAlivePos.set(playerUnit.x, baseY, playerUnit.z);

      const submerged = playerUnit.swimming && playerUnit.onOwnInk;
      const backDist = submerged ? 4.6 : 5.4;
      const camHeight = submerged ? 2.3 : 3.3;
      const lookHeight = submerged ? 0.55 : 0.7;

      this.targetCamPos.set(
        this.lastAlivePos.x - fwdX * backDist,
        this.lastAlivePos.y + camHeight,
        this.lastAlivePos.z - fwdZ * backDist,
      );

      // 迷路等の壁めり込み回避: 自機からカメラ目標点までを走査し障害物があれば手前へ寄せる
      const originY = this.lastAlivePos.y + 0.65;
      const dx = this.targetCamPos.x - this.lastAlivePos.x;
      const dy = this.targetCamPos.y - originY;
      const dz = this.targetCamPos.z - this.lastAlivePos.z;
      const totalDist = Math.hypot(dx, dy, dz);
      if (totalDist > 1.8) {
        const step = 0.25;
        let safeDist = totalDist;
        for (let d = 0.75; d <= totalDist; d += step) {
          const t = d / totalDist;
          const sx = this.lastAlivePos.x + dx * t;
          const sy = originY + dy * t;
          const sz = this.lastAlivePos.z + dz * t;
          const cell = getArenaCell(arena, Math.round(sx), Math.round(sz));
          if (cell && !cell.walkable && tileTopY(cell.height) >= sy - 0.12) {
            safeDist = Math.max(1.6, d - 0.35);
            break;
          }
        }
        if (safeDist < totalDist) {
          const scale = safeDist / totalDist;
          this.targetCamPos.set(
            this.lastAlivePos.x + dx * scale,
            originY + dy * scale,
            this.lastAlivePos.z + dz * scale,
          );
        }
      }

      this.targetCamLook.set(
        this.lastAlivePos.x + fwdX * 3.5,
        this.lastAlivePos.y + lookHeight,
        this.lastAlivePos.z + fwdZ * 3.5,
      );
    } else {
      this.targetCamPos.set(
        this.lastAlivePos.x - fwdX * 7.2,
        this.lastAlivePos.y + 5.2,
        this.lastAlivePos.z - fwdZ * 7.2,
      );
      this.targetCamLook.set(
        this.lastAlivePos.x,
        this.lastAlivePos.y + 0.4,
        this.lastAlivePos.z,
      );
    }

    const jumped =
      !this.tpsCamInitialized ||
      arenaChanged ||
      Math.abs(elapsedSec - this.lastSyncElapsedSec) > 0.35 ||
      this.tpsCamPos.distanceTo(this.targetCamPos) > 10;

    if (jumped) {
      this.tpsCamPos.copy(this.targetCamPos);
      this.tpsCamLook.copy(this.targetCamLook);
      this.tpsCamInitialized = true;
    } else {
      this.tpsCamPos.lerp(this.targetCamPos, 0.22);
      this.tpsCamLook.lerp(this.targetCamLook, 0.24);
    }

    this.tpsCamera.position.copy(this.tpsCamPos);
    this.tpsCamera.lookAt(this.tpsCamLook);

    if (isTps && playerUnit.alive) {
      let aimX = playerUnit.x;
      let aimZ = playerUnit.z;
      let aimHeight = playerUnit.height;
      const stepSize = 0.25;
      const maxSteps = Math.round(TPS_AIM_DISTANCE / stepSize);

      for (let step = 1; step <= maxSteps; step++) {
        const d = step * stepSize;
        const candX = playerUnit.x + fwdX * d;
        const candZ = playerUnit.z + fwdZ * d;
        const cell = getArenaCell(arena, Math.round(candX), Math.round(candZ));
        if (!cell?.walkable) {
          break;
        }
        aimX = candX;
        aimZ = candZ;
        aimHeight = cell.height;
      }

      this.aimReticleGroup.position.set(aimX, tileTopY(aimHeight), aimZ);
      this.aimReticleGroup.visible = true;
    } else {
      this.aimReticleGroup.visible = false;
    }
  }

  private resolveProjectileGeom(pattern: ShotPatternId): THREE.BufferGeometry {
    if (pattern === 'sniper') return this.projectileSniperGeom;
    if (pattern === 'lob') return this.projectileLobGeom;
    return this.projectileSphereGeom;
  }

  private syncProjectiles(world: GameWorld): void {
    const projectiles = world.getProjectiles();
    const activeIds = this.activeProjectileIdSet;
    activeIds.clear();
    for (const p of projectiles) {
      activeIds.add(p.id);
    }

    for (const [id, mesh] of this.activeProjectiles.entries()) {
      if (!activeIds.has(id)) {
        mesh.scale.set(1, 1, 1);
        mesh.rotation.set(0, 0, 0);
        this.projectileGroup.remove(mesh);
        this.activeProjectiles.delete(id);
        this.prevProjectilePos.delete(id);
        this.projectilePool.push(mesh);
      }
    }

    for (const p of projectiles) {
      let mesh = this.activeProjectiles.get(p.id);
      const targetMat =
        p.team === 'white' ? this.matWhiteProj : this.matBlackProj;
      const geom = this.resolveProjectileGeom(p.pattern);

      if (!mesh) {
        mesh = this.projectilePool.pop() ?? new THREE.Mesh(geom, targetMat);
        mesh.castShadow = false;
        this.projectileGroup.add(mesh);
        this.activeProjectiles.set(p.id, mesh);
      }

      if (mesh.geometry !== geom) {
        mesh.geometry = geom;
      }
      if (mesh.material !== targetMat) {
        mesh.material = targetMat;
      }

      const prev = this.prevProjectilePos.get(p.id);
      if (prev && p.pattern === 'sniper') {
        const dx = p.x - prev.x;
        const dz = p.z - prev.z;
        if (dx * dx + dz * dz > 1e-6) {
          mesh.rotation.y = Math.atan2(dx, dz);
        }
      } else {
        mesh.rotation.y = 0;
      }
      this.prevProjectilePos.set(p.id, { x: p.x, z: p.z });

      mesh.position.set(p.x, p.y + 0.22, p.z);

      // ショットパターンに応じたスケーリング・姿勢制御
      if (p.pattern === 'sniper') {
        mesh.scale.set(1.0, 1.0, 1.0);
      } else if (p.pattern === 'lob') {
        const pulse = 1.0 + Math.sin(world.getMetrics().elapsedSec * 16) * 0.08;
        mesh.scale.set(pulse, pulse, pulse);
      } else if (p.pattern === 'spread' || p.pattern === 'burst') {
        mesh.scale.set(0.85, 0.85, 0.85);
      } else {
        mesh.scale.set(1.0, 1.0, 1.0);
      }
    }
  }

  private clearActiveFx(): void {
    for (const p of this.activeParticles) {
      p.mesh.visible = false;
      this.particlePool.push(p.mesh);
    }
    this.activeParticles.length = 0;

    for (const r of this.activeRipples) {
      r.mesh.visible = false;
      this.ripplePool.push(r.mesh);
    }
    this.activeRipples.length = 0;
  }

  private spawnSplashParticles(
    x: number,
    y: number,
    z: number,
    team: TeamId | undefined,
  ): void {
    if (this.activeParticles.length >= 96) return;
    const isHigh = this.quality === 'high';
    const count = isHigh ? 5 : 2;
    const mat = team === 'black' ? this.matDebrisBlack : this.matDebrisWhite;

    for (let i = 0; i < count; i++) {
      let mesh = this.particlePool.pop();
      if (!mesh) {
        mesh = new THREE.Mesh(this.debrisGeom, mat);
        this.fxGroup.add(mesh);
      } else {
        mesh.material = mat;
        mesh.visible = true;
      }

      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const speed = 1.2 + Math.random() * 1.8;
      const vx = Math.cos(angle) * speed;
      const vz = Math.sin(angle) * speed;
      const vy = 2.2 + Math.random() * 2.2;
      const scale = 0.8 + Math.random() * 0.5;

      mesh.position.set(x, y, z);
      mesh.scale.set(scale, scale, scale);

      this.activeParticles.push({
        mesh,
        vx,
        vy,
        vz,
        life: 0,
        maxLife: 0.38 + Math.random() * 0.15,
        baseScale: scale,
        rotSpeedX: (Math.random() - 0.5) * 18,
        rotSpeedY: (Math.random() - 0.5) * 18,
      });
    }
  }

  private spawnKoParticles(
    x: number,
    y: number,
    z: number,
    team: TeamId | undefined,
  ): void {
    if (this.activeParticles.length >= 96) return;
    const isHigh = this.quality === 'high';
    const count = isHigh ? 11 : 4;
    const mat = team === 'black' ? this.matDebrisBlack : this.matDebrisWhite;

    for (let i = 0; i < count; i++) {
      let mesh = this.particlePool.pop();
      if (!mesh) {
        mesh = new THREE.Mesh(this.debrisGeom, mat);
        this.fxGroup.add(mesh);
      } else {
        mesh.material = mat;
        mesh.visible = true;
      }

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const speed = 2.5 + Math.random() * 3.5;
      const vx = Math.sin(phi) * Math.cos(theta) * speed;
      const vy = Math.cos(phi) * speed * 0.8 + 2.5;
      const vz = Math.sin(phi) * Math.sin(theta) * speed;
      const scale = 1.1 + Math.random() * 0.7;

      mesh.position.set(x, y, z);
      mesh.scale.set(scale, scale, scale);

      this.activeParticles.push({
        mesh,
        vx,
        vy,
        vz,
        life: 0,
        maxLife: 0.6 + Math.random() * 0.25,
        baseScale: scale,
        rotSpeedX: (Math.random() - 0.5) * 24,
        rotSpeedY: (Math.random() - 0.5) * 24,
      });
    }
  }

  private spawnRipple(x: number, y: number, z: number): void {
    if (this.quality === 'low' && this.activeRipples.length >= 3) {
      return;
    }

    let mesh = this.ripplePool.pop();
    if (!mesh) {
      mesh = new THREE.Mesh(this.rippleGeom, this.matRipple);
      mesh.rotation.x = -Math.PI * 0.5;
      this.fxGroup.add(mesh);
    } else {
      mesh.visible = true;
    }

    mesh.position.set(x, y + 0.038, z);
    mesh.scale.set(0.6, 0.6, 0.6);

    this.activeRipples.push({
      mesh,
      life: 0,
      maxLife: 0.42,
      targetRadius: 2.2,
    });
  }

  private handleFxEvents(events: readonly FxEvent[]): void {
    for (const evt of events) {
      if (evt.id > this.lastFxId) {
        this.lastFxId = evt.id;
      }

      if (evt.kind === 'splash') {
        this.spawnSplashParticles(evt.x, evt.y, evt.z, evt.team);
      } else if (evt.kind === 'ko') {
        this.spawnKoParticles(evt.x, evt.y, evt.z, evt.team);
      } else if (evt.kind === 'swim_ripple') {
        this.spawnRipple(evt.x, evt.y, evt.z);
      } else if (evt.kind === 'goal') {
        this.goalFlashTimer = 1.2;
        this.spawnRipple(evt.x, evt.y, evt.z);
        this.spawnKoParticles(evt.x, evt.y + 0.4, evt.z, evt.team);
      }
    }
  }

  private updateParticles(dt: number): void {
    const gravity = -18;
    for (let i = this.activeParticles.length - 1; i >= 0; i--) {
      const p = this.activeParticles[i];
      if (!p) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.mesh.visible = false;
        this.particlePool.push(p.mesh);
        this.activeParticles.splice(i, 1);
        continue;
      }

      p.vy += gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;

      p.mesh.rotation.x += p.rotSpeedX * dt;
      p.mesh.rotation.y += p.rotSpeedY * dt;

      const progress = p.life / p.maxLife;
      const s = p.baseScale * (1 - progress * 0.7);
      p.mesh.scale.set(s, s, s);
    }

    for (let i = this.activeRipples.length - 1; i >= 0; i--) {
      const r = this.activeRipples[i];
      if (!r) continue;

      r.life += dt;
      if (r.life >= r.maxLife) {
        r.mesh.visible = false;
        this.ripplePool.push(r.mesh);
        this.activeRipples.splice(i, 1);
        continue;
      }

      const progress = r.life / r.maxLife;
      const s = 0.6 + progress * (r.targetRadius - 0.6);
      r.mesh.scale.set(s, s, s);
    }
  }

  private updateGoalBeaconAnimation(elapsedSec: number, dt: number): void {
    if (!this.goalBeaconGroup.visible) return;

    if (this.goalBeaconMesh) {
      this.goalBeaconMesh.rotation.y = elapsedSec * 2.2;
      this.goalBeaconMesh.rotation.x = Math.sin(elapsedSec * 1.5) * 0.25;
      this.goalBeaconMesh.position.y = 3.1 + Math.sin(elapsedSec * 3.2) * 0.14;
    }

    if (this.goalFlashTimer > 0) {
      this.goalFlashTimer = Math.max(0, this.goalFlashTimer - dt);
      const intensity = 0.35 + Math.sin(this.goalFlashTimer * 16) * 0.8;
      this.matGoalPillar.emissiveIntensity = Math.max(0.35, intensity);
      if (this.goalPillarMesh) {
        this.goalPillarMesh.scale.set(1.2, 1.0, 1.2);
      }
    } else {
      this.matGoalPillar.emissiveIntensity =
        0.35 + Math.sin(elapsedSec * 2.8) * 0.12;
      if (this.goalPillarMesh) {
        this.goalPillarMesh.scale.set(1.0, 1.0, 1.0);
      }
    }
  }

  /**
   * 3D 背後 TPS カメラの水平向き（rad, forward=(sin(yaw), cos(yaw))）を設定する。
   */
  setTpsYaw(yaw: number): void {
    if (!Number.isFinite(yaw)) return;
    this.tpsYaw = yaw;
  }

  /**
   * 現在の TPS カメラ水平向き（rad）を返す。
   */
  getTpsYaw(): number {
    return this.tpsYaw;
  }

  /**
   * 現在のアクティブカメラモード（'tps' | 'overview'）を返す。
   */
  getActiveCameraMode(): CameraMode {
    return this.activeCameraMode;
  }

  /**
   * キャンバス上のクライアント座標からアクティブカメラで床面 y = 0.85 との交点を返す。
   */
  screenToGroundPoint(
    clientX: number,
    clientY: number,
  ): { x: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.pointerNdc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(
      this.groundPlane,
      this.rayHit,
    );
    if (!hit) {
      return null;
    }
    return { x: hit.x, z: hit.z };
  }

  setQuality(quality: QualityLevel): void {
    this.quality = quality;
    const dpr =
      quality === 'high'
        ? Math.min(window.devicePixelRatio || 1, WORLD_CONFIG.dprHigh)
        : WORLD_CONFIG.dprLow;
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = quality === 'high';
    this.sunLight.castShadow = quality === 'high';
  }

  resize(width: number, height: number): void {
    this.viewportWidth = Math.max(1, width);
    this.viewportHeight = Math.max(1, height);
    this.updateCameraProjections();
    this.renderer.setSize(this.viewportWidth, this.viewportHeight, false);
  }

  /**
   * モバイル下部シート／PC右パネル展開時に俯瞰カメラの可視領域中央を補正する。
   */
  setOverviewInsets(rightRatio: number, bottomRatio: number): void {
    const nextR = Math.max(0, Math.min(0.45, rightRatio));
    const nextB = Math.max(0, Math.min(0.6, bottomRatio));
    if (
      Math.abs(nextR - this.overviewRightInset) < 1e-4 &&
      Math.abs(nextB - this.overviewBottomInset) < 1e-4
    ) {
      return;
    }
    this.overviewRightInset = nextR;
    this.overviewBottomInset = nextB;
    this.updateCameraProjections();
  }

  sync(world: GameWorld): void {
    const arena = world.getArena();
    const metrics = world.getMetrics();
    const elapsedSec = metrics.elapsedSec;
    const rawDt = elapsedSec - this.lastSyncElapsedSec;
    const dt =
      Number.isFinite(rawDt) && rawDt > 0 ? Math.min(0.1, rawDt) : 1 / 30;

    const nextMode: CameraMode =
      world.controlMode === 'manual' ? 'tps' : 'overview';
    const modeChanged = nextMode !== this.activeCameraMode;
    this.activeCameraMode = nextMode;

    const arenaChanged =
      arena !== this.lastArenaRef ||
      arena.width !== this.builtWidth ||
      arena.height !== this.builtHeight;

    if (arenaChanged || elapsedSec < this.lastSyncElapsedSec) {
      this.clearActiveFx();
      this.lastFxId = 0;
    }

    if (arenaChanged) {
      this.rebuildTerrainForArena(arena);
      this.lastArenaRef = arena;
      this.lastPaintVersion = world.getPaintVersion();
      if (elapsedSec === 0) {
        this.tpsYaw = this.computeDefaultTpsYaw(arena);
      }
      this.tpsCamInitialized = false;
      this.prevProjectilePos.clear();
    } else {
      const paintVersion = world.getPaintVersion();
      if (paintVersion !== this.lastPaintVersion) {
        this.syncPaint(arena);
        this.lastPaintVersion = paintVersion;
      }
    }

    if (modeChanged && this.activeCameraMode === 'tps') {
      this.tpsCamInitialized = false;
    }

    const units = world.getUnits();
    const playerUnit = this.syncUnits(units, elapsedSec, arenaChanged);
    this.syncTpsCameraAndAim(arena, playerUnit, elapsedSec, arenaChanged);
    this.syncProjectiles(world);

    // 演出イベント処理（早送り時はIDのみ更新してパーティクル大量スポーンを抑制）
    const fxEvents = world.getRecentFxEvents(this.lastFxId);
    if (rawDt > 0.35 || arenaChanged) {
      for (const evt of fxEvents) {
        if (evt.id > this.lastFxId) this.lastFxId = evt.id;
      }
    } else {
      this.handleFxEvents(fxEvents);
    }
    this.updateParticles(dt);
    this.updateGoalBeaconAnimation(elapsedSec, dt);

    this.lastSyncElapsedSec = elapsedSec;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposeTerrainGeometries();

    for (const geom of this.sharedGeometries) {
      geom.dispose();
    }
    this.sharedGeometries.length = 0;

    for (const mat of this.materials) {
      mat.dispose();
    }
    this.materials.length = 0;

    this.activeProjectiles.clear();
    this.activeProjectileIdSet.clear();
    this.prevProjectilePos.clear();
    this.projectilePool.length = 0;
    this.activeParticles.length = 0;
    this.particlePool.length = 0;
    this.activeRipples.length = 0;
    this.ripplePool.length = 0;
    this.unitVisuals.clear();
    this.tileMeshes = [];
    this.renderer.dispose();
  }
}
