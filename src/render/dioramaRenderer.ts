import * as THREE from 'three';
import { PALETTE, type QualityLevel, WORLD_CONFIG } from '../config/constants';
import type { GameWorld } from '../core/world';

const TILE_UNIT_HEIGHT = 0.45;
const TILE_BASE_HEIGHT = 0.4;

function tileTopY(gridHeight: number): number {
  return TILE_BASE_HEIGHT + gridHeight * TILE_UNIT_HEIGHT;
}

/**
 * Three.js による平行投影箱庭ジオラマレンダラー。
 * ロジック層（GameWorld）の状態を読み取って同期描画する。
 */
export class DioramaRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.OrthographicCamera;

  private readonly worldRoot = new THREE.Group();
  private readonly terrainGroup = new THREE.Group();
  private readonly propGroup = new THREE.Group();
  private readonly itemGroup = new THREE.Group();
  private readonly actorGroup = new THREE.Group();
  private readonly sunLight: THREE.DirectionalLight;
  private readonly itemMeshes = new Map<number, THREE.Mesh>();
  private readonly itemGeometry: THREE.BufferGeometry;
  private readonly itemMaterial: THREE.MeshStandardMaterial;

  private readonly centerX: number;
  private readonly centerZ: number;
  private quality: QualityLevel;

  constructor(container: HTMLElement, world: GameWorld) {
    this.quality = world.quality;
    this.centerX = (world.grid.width - 1) * 0.5;
    this.centerZ = (world.grid.height - 1) * 0.5;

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
    this.camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 80);
    this.camera.position.set(this.centerX + 14, 14, this.centerZ + 14);
    this.camera.lookAt(this.centerX, 0.9, this.centerZ);

    const hemi = new THREE.HemisphereLight(
      PALETTE.hemiSky,
      PALETTE.hemiGround,
      1.15,
    );
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(PALETTE.sunLight, 1.45);
    this.sunLight.position.set(this.centerX + 10, 18, this.centerZ + 6);
    this.sunLight.target.position.set(this.centerX, 0, this.centerZ);
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 45;
    this.sunLight.shadow.camera.left = -10;
    this.sunLight.shadow.camera.right = 10;
    this.sunLight.shadow.camera.top = 10;
    this.sunLight.shadow.camera.bottom = -10;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.itemGeometry = new THREE.OctahedronGeometry(0.24, 0);
    this.itemMaterial = new THREE.MeshStandardMaterial({
      color: PALETTE.orb,
      roughness: 0.25,
      metalness: 0.2,
      emissive: PALETTE.orb,
      emissiveIntensity: 0.22,
    });

    this.worldRoot.add(
      this.terrainGroup,
      this.propGroup,
      this.itemGroup,
      this.actorGroup,
    );
    this.scene.add(this.worldRoot);

    this.buildTerrain(world);
    this.buildActor();
    this.setQuality(this.quality);
    this.resize(container.clientWidth || 1280, container.clientHeight || 800);
    this.sync(world);
  }

  private buildTerrain(world: GameWorld): void {
    // 材質を種類別に分離（岩が緑色に染まる等の色乗算事故を防ぐ）
    const matGrassA = new THREE.MeshStandardMaterial({
      color: PALETTE.grass,
      roughness: 0.9,
    });
    const matGrassB = new THREE.MeshStandardMaterial({
      color: PALETTE.grassAlt,
      roughness: 0.9,
    });
    const matPath = new THREE.MeshStandardMaterial({
      color: PALETTE.path,
      roughness: 0.95,
    });
    const matStone = new THREE.MeshStandardMaterial({
      color: PALETTE.stone,
      roughness: 0.85,
    });
    const matWaterBed = new THREE.MeshStandardMaterial({
      color: PALETTE.waterBed,
      roughness: 0.95,
    });
    const matTrunk = new THREE.MeshStandardMaterial({
      color: PALETTE.treeTrunk,
      roughness: 0.9,
    });
    const matLeaf = new THREE.MeshStandardMaterial({
      color: PALETTE.treeLeaf,
      roughness: 0.85,
    });
    const matLeafTop = new THREE.MeshStandardMaterial({
      color: PALETTE.treeLeafTop,
      roughness: 0.82,
    });
    const matRock = new THREE.MeshStandardMaterial({
      color: PALETTE.rock,
      roughness: 0.88,
    });

    const tileGeomCache = new Map<number, THREE.BoxGeometry>();
    const getTileGeom = (h: number) => {
      const existing = tileGeomCache.get(h);
      if (existing) return existing;
      const g = new THREE.BoxGeometry(0.96, h, 0.96);
      tileGeomCache.set(h, g);
      return g;
    };

    const trunkGeom = new THREE.CylinderGeometry(0.11, 0.15, 0.5, 7);
    const leafLowerGeom = new THREE.IcosahedronGeometry(0.42, 1);
    const leafUpperGeom = new THREE.IcosahedronGeometry(0.3, 1);
    const rockGeom = new THREE.DodecahedronGeometry(0.34, 0);

    for (const cell of world.grid.cells) {
      const topY = cell.kind === 'water' ? 0.35 : tileTopY(cell.height);
      const geom = getTileGeom(topY);

      let mat = matGrassA;
      if (cell.kind === 'grass') {
        mat = (cell.x + cell.z) % 2 === 0 ? matGrassA : matGrassB;
      } else if (cell.kind === 'path') {
        mat = matPath;
      } else if (cell.kind === 'stone') {
        mat = matStone;
      } else if (cell.kind === 'water') {
        mat = matWaterBed;
      }

      const tile = new THREE.Mesh(geom, mat);
      tile.position.set(cell.x, topY * 0.5, cell.z);
      tile.receiveShadow = true;
      tile.castShadow = cell.height > 1;
      this.terrainGroup.add(tile);

      if (cell.prop === 'tree') {
        const tree = new THREE.Group();
        tree.position.set(cell.x, topY, cell.z);

        const trunk = new THREE.Mesh(trunkGeom, matTrunk);
        trunk.position.y = 0.25;
        trunk.castShadow = true;
        tree.add(trunk);

        const canopyA = new THREE.Mesh(leafLowerGeom, matLeaf);
        canopyA.position.set(0, 0.72, 0);
        canopyA.scale.set(1.05, 0.88, 1.05);
        canopyA.castShadow = true;
        tree.add(canopyA);

        const canopyB = new THREE.Mesh(leafUpperGeom, matLeafTop);
        canopyB.position.set(0.08, 1.04, -0.06);
        canopyB.castShadow = true;
        tree.add(canopyB);

        this.propGroup.add(tree);
      } else if (cell.prop === 'rock') {
        const rock = new THREE.Mesh(rockGeom, matRock);
        rock.position.set(cell.x, topY + 0.18, cell.z);
        rock.scale.set(1.0, 0.72, 0.9);
        rock.rotation.y = (cell.x * 1.3 + cell.z * 0.7) % Math.PI;
        rock.castShadow = true;
        rock.receiveShadow = true;
        this.propGroup.add(rock);
      }
    }

    // 池の水面は1枚メッシュで表現し、分割によるうろこ模様を防ぐ
    const waterGeo = new THREE.PlaneGeometry(3, 3);
    const waterMat = new THREE.MeshStandardMaterial({
      color: PALETTE.water,
      transparent: true,
      opacity: 0.84,
      roughness: 0.18,
      metalness: 0.1,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI * 0.5;
    waterMesh.position.set(9, 0.52, 2);
    waterMesh.receiveShadow = true;
    this.terrainGroup.add(waterMesh);
  }

  private buildActor(): void {
    // 丸い体・大きめの頭・短い手足のオリジナル小型ジオラマキャラ
    const bodyMat = new THREE.MeshStandardMaterial({
      color: PALETTE.actorBody,
      roughness: 0.75,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: PALETTE.actorAccent,
      roughness: 0.65,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: PALETTE.actorEye,
      roughness: 0.4,
    });

    const torso = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 10),
      bodyMat,
    );
    torso.position.y = 0.28;
    torso.scale.set(1, 0.95, 0.92);
    torso.castShadow = true;
    this.actorGroup.add(torso);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 14, 12),
      bodyMat,
    );
    head.position.y = 0.62;
    head.scale.set(1.05, 0.92, 1.0);
    head.castShadow = true;
    this.actorGroup.add(head);

    const earGeo = new THREE.SphereGeometry(0.08, 8, 8);
    const earL = new THREE.Mesh(earGeo, accentMat);
    earL.position.set(-0.18, 0.84, 0);
    earL.scale.set(0.8, 1.3, 0.8);
    const earR = earL.clone();
    earR.position.x = 0.18;
    this.actorGroup.add(earL, earR);

    const eyeGeo = new THREE.SphereGeometry(0.04, 8, 8);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.09, 0.64, 0.23);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.09;
    this.actorGroup.add(eyeL, eyeR);

    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.14),
      accentMat,
    );
    pack.position.set(0, 0.34, -0.21);
    pack.castShadow = true;
    this.actorGroup.add(pack);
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
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const aspect = safeW / safeH;

    // 縦長モバイル画面でも箱庭横幅(約19単位)が見切れないよう調整する
    const halfH = Math.max(7.8, 9.8 / aspect);
    const halfW = halfH * aspect;

    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(safeW, safeH, false);
  }

  sync(world: GameWorld): void {
    const actor = world.getActorSnapshot();
    const baseY = tileTopY(actor.height);
    const bob =
      actor.state === 'forage' || actor.state === 'roam'
        ? Math.abs(Math.sin(world.elapsedSec * 9)) * 0.07
        : 0;

    this.actorGroup.position.set(actor.x, baseY + bob, actor.z);
    this.actorGroup.rotation.y = actor.yaw;
    this.actorGroup.rotation.z = actor.state === 'rest' ? 0.18 : 0;

    const activeIds = new Set(world.items.map((item) => item.id));
    for (const [id, mesh] of this.itemMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.itemGroup.remove(mesh);
        this.itemMeshes.delete(id);
      }
    }

    for (const item of world.items) {
      let mesh = this.itemMeshes.get(item.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.itemGeometry, this.itemMaterial);
        mesh.castShadow = true;
        this.itemGroup.add(mesh);
        this.itemMeshes.set(item.id, mesh);
      }
      const cellIdx = item.z * world.grid.width + item.x;
      const cell = world.grid.cells[cellIdx];
      const cellY = cell ? tileTopY(cell.height) : tileTopY(1);
      const floatOffset = Math.sin(world.elapsedSec * 3.2 + item.id) * 0.08;
      mesh.position.set(item.x, cellY + 0.36 + floatOffset, item.z);
      mesh.rotation.y = world.elapsedSec * 1.8 + item.id;
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
