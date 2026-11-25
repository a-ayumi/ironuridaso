import * as THREE from 'three';
import {
  PALETTE,
  type QualityLevel,
  type TeamId,
  WORLD_CONFIG,
} from '../config/constants';
import { type ArenaMap, getArenaCell } from '../core/arenaMap';
import type { GameWorld, UnitSnapshot } from '../core/world';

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
  readonly inkTrackMesh: THREE.Mesh;
  readonly inkFillMesh: THREE.Mesh;
  readonly playerRingGroup: THREE.Group | null;
  wasSubmerged: boolean;
  lastX: number;
  lastZ: number;
}

/**
 * Three.js による白黒MOC（豆腐プロトタイプ風）デュアルカメラ対応ジオラマレンダラー。
 * 手動参戦時は 3D 背後 TPS カメラ、AI 観戦時は全体俯瞰平行投影カメラへ自動切替し、
 * 16x16 / 24x24 の 2 ステージを動的に再構築して同期描画する。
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

  private readonly unitBodyGeom: THREE.BoxGeometry;
  private readonly unitTrimGeom: THREE.BoxGeometry;
  private readonly unitNoseGeom: THREE.BoxGeometry;
  private readonly unitEyeGeom: THREE.BoxGeometry;
  private readonly unitInkTrackGeom: THREE.BoxGeometry;
  private readonly unitInkFillGeom: THREE.BoxGeometry;
  private readonly ringInnerGeom: THREE.RingGeometry;
  private readonly ringOuterGeom: THREE.RingGeometry;
  private readonly aimInnerGeom: THREE.RingGeometry;
  private readonly aimOuterGeom: THREE.RingGeometry;
  private readonly aimCenterGeom: THREE.CircleGeometry;
  private readonly projectileGeom: THREE.SphereGeometry;

  private tileMeshes: THREE.Mesh[] = [];
  private builtWidth = 0;
  private builtHeight = 0;
  private lastArenaRef: ArenaMap | null = null;
  private lastPaintVersion = -1;

  private readonly unitVisuals = new Map<string, UnitVisual>();
  private readonly activeProjectiles = new Map<number, THREE.Mesh>();
  private readonly projectilePool: THREE.Mesh[] = [];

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
        emissiveIntensity: 0.28,
        roughness: 0.35,
        metalness: 0.05,
      }),
    );
    this.matBlackProj = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: PALETTE.teamBlackUnit,
        emissive: PALETTE.teamBlackAccent,
        emissiveIntensity: 0.14,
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
    this.projectileGeom = this.trackSharedGeometry(
      new THREE.SphereGeometry(0.17, 10, 8),
    );

    this.buildAimReticle();

    this.worldRoot.add(
      this.terrainGroup,
      this.aimReticleGroup,
      this.projectileGroup,
      this.unitGroup,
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

    this.updateStageLightingAndOverview();
    this.updateCameraProjections();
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

    // 太陽光とシャドウカメラ範囲も 16x16 / 24x24 に追従させる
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

    // 16x16 / 24x24 の箱庭全体が PC(1280x800) とモバイル(390x844) の双方で見切れず中央に収まるよう計算
    const minHalfW = (span + 0.5) * Math.SQRT1_2 * 1.08;
    const minHalfH = minHalfW * 0.745;
    const halfH = Math.max(minHalfH, minHalfW / aspect);
    const halfW = halfH * aspect;

    this.overviewCamera.left = -halfW;
    this.overviewCamera.right = halfW;
    this.overviewCamera.top = halfH;
    this.overviewCamera.bottom = -halfH;
    this.overviewCamera.updateProjectionMatrix();

    // 縦長モバイル画面では水平視野が狭くなりすぎないよう FOV をわずかに広げる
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

    // 背面（-Z）のインク残量縦バー（枠＋伸縮バー）
    const inkTrackMesh = new THREE.Mesh(
      this.unitInkTrackGeom,
      mats.inkTrackSolid,
    );
    inkTrackMesh.position.set(0, 0.34, -0.29);
    bodyGroup.add(inkTrackMesh);

    const inkFillMesh = new THREE.Mesh(this.unitInkFillGeom, mats.inkFillSolid);
    inkFillMesh.position.set(0, 0.34, -0.32);
    bodyGroup.add(inkFillMesh);

    // プレイヤー操作枠の足元モノクロ二重リング（白黒どちらの床でも視認可能）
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

      // 背面インクバーの伸縮（下端固定で 0..100% を表現）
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
      this.targetCamLook.set(
        this.lastAlivePos.x + fwdX * 3.5,
        this.lastAlivePos.y + lookHeight,
        this.lastAlivePos.z + fwdZ * 3.5,
      );
    } else {
      // リスポーン待機中は直前位置から少し引いて見下ろし、カメラの暴れを防ぐ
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

    // TPS モードかつ生存時のみ自機前方の床面にモノクロ照準リングを表示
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

  private syncProjectiles(world: GameWorld): void {
    const projectiles = world.getProjectiles();
    const activeIds = new Set<number>();
    for (const p of projectiles) {
      activeIds.add(p.id);
    }

    for (const [id, mesh] of this.activeProjectiles.entries()) {
      if (!activeIds.has(id)) {
        this.projectileGroup.remove(mesh);
        this.activeProjectiles.delete(id);
        this.projectilePool.push(mesh);
      }
    }

    for (const p of projectiles) {
      let mesh = this.activeProjectiles.get(p.id);
      const targetMat =
        p.team === 'white' ? this.matWhiteProj : this.matBlackProj;
      if (!mesh) {
        mesh =
          this.projectilePool.pop() ??
          new THREE.Mesh(this.projectileGeom, targetMat);
        mesh.castShadow = false;
        this.projectileGroup.add(mesh);
        this.activeProjectiles.set(p.id, mesh);
      }
      if (mesh.material !== targetMat) {
        mesh.material = targetMat;
      }
      mesh.position.set(p.x, p.y + 0.22, p.z);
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

  sync(world: GameWorld): void {
    const arena = world.getArena();
    const metrics = world.getMetrics();
    const elapsedSec = metrics.elapsedSec;
    const nextMode: CameraMode =
      world.controlMode === 'manual' ? 'tps' : 'overview';
    const modeChanged = nextMode !== this.activeCameraMode;
    this.activeCameraMode = nextMode;

    const arenaChanged =
      arena !== this.lastArenaRef ||
      arena.width !== this.builtWidth ||
      arena.height !== this.builtHeight;

    if (arenaChanged) {
      this.rebuildTerrainForArena(arena);
      this.lastArenaRef = arena;
      this.lastPaintVersion = world.getPaintVersion();
      if (elapsedSec === 0) {
        this.tpsYaw = this.computeDefaultTpsYaw(arena);
      }
      this.tpsCamInitialized = false;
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
    this.projectilePool.length = 0;
    this.unitVisuals.clear();
    this.tileMeshes = [];
    this.renderer.dispose();
  }
}
