/* ==========================================================================
   江头营造 · Desktop-Pro 同源精度真 3D 实心解剖剧场 (Shapr3D × Spline)
   特性：
   - 真实 2K CC0 PBR 贴图（青砖 / 杉木 / 青石板 / 小青瓦，世界坐标米制不拉伸 UV）
   - 13,604 片真实 6 面闭合曲面小青瓦（JTB1 二进制流 GPU InstancedMesh 3 DrawCalls）
   - 2048×2048 PCF 软阴影 + 建筑展馆三点布光 + 精密工程网格
   - 滚轮/手动驱动三幕：完整实体 → 四层垂直爆炸分解 → 玉青激光实时剖切
   - Spline 弹簧阻尼鼠标跟手 + 360° 按住拖拽自由环绕
   ========================================================================== */
import * as THREE from './vendor/three/three.module.js';

const canvas = document.getElementById('jiangtouCanvas3d');
const wrap = document.getElementById('stage3dWrap');
const fallbackImg = document.getElementById('stage3dFallback');
const actLabelEl = document.getElementById('stage3dActLabel');
const rangeEl = document.getElementById('stage3dRange');
const pctEl = document.getElementById('stage3dPct');
const modeBtns = [...document.querySelectorAll('[data-3d-mode]')];
const teleRoof = document.getElementById('teleRoof');
const teleTimber = document.getElementById('teleTimber');
const teleWalls = document.getElementById('teleWalls');
const teleBase = document.getElementById('teleBase');
const teleCards = {
  roof: document.querySelector('[data-layer-card="roof"]'),
  timber: document.querySelector('[data-layer-card="timber"]'),
  walls: document.querySelector('[data-layer-card="walls"]'),
  base: document.querySelector('[data-layer-card="base"]'),
};

const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function showFallback() {
  if (fallbackImg) fallbackImg.hidden = false;
  if (canvas) canvas.style.display = 'none';
}

/* ---------- 1. 构建带精确米制世界 UV 的合并盒体 BufferGeometry（杜绝贴图拉伸） ---------- */
function buildWorldUvBoxGeometry(boxes, tileM = 2.2) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  let vBase = 0;

  const pushFace = (p0, p1, p2, p3, n, u0, v0, u1, v1) => {
    pos.push(...p0, ...p1, ...p2, ...p3);
    norm.push(...n, ...n, ...n, ...n);
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    idx.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
    vBase += 4;
  };

  for (const b of boxes) {
    const x0 = b[0], x1 = b[1];
    const z0 = -b[3], z1 = -b[2]; // spec Y -> -Three Z
    const y0 = b[4], y1 = b[5];   // spec Z -> Three Y
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const dz = Math.abs(z1 - z0);
    if (dx < 0.005 || dy < 0.005 || dz < 0.005) continue;

    // +Z (南立面/正面)
    pushFace([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], x0 / tileM, y0 / tileM, x1 / tileM, y1 / tileM);
    // -Z (北立面/背面)
    pushFace([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], x1 / tileM, y0 / tileM, x0 / tileM, y1 / tileM);
    // +X (东山墙)
    pushFace([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], z1 / tileM, y0 / tileM, z0 / tileM, y1 / tileM);
    // -X (西山墙)
    pushFace([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], z0 / tileM, y0 / tileM, z1 / tileM, y1 / tileM);
    // +Y (顶面)
    pushFace([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], x0 / tileM, z1 / tileM, x1 / tileM, z0 / tileM);
    // -Y (底面)
    pushFace([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], x0 / tileM, z0 / tileM, x1 / tileM, z1 / tileM);
  }

  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/* ---------- 2. 6 面闭合实心曲面小青瓦几何体（与 Desktop Pro 100% 同源） ---------- */
function makeCurvedTileGeo(kind) {
  const segs = 4;
  const ptsTop = [];
  const ptsBot = [];
  const thick = kind === 'cover' ? 0.017 : 0.015;
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const x = s - 0.5;
    const arch = Math.sin(s * Math.PI);
    const y = kind === 'cover' ? (0.032 * arch) : (0.020 * (1.0 - arch));
    ptsTop.push([x, y]);
    ptsBot.push([x, y - thick]);
  }
  const pos = [];
  const idx = [];
  const pushQuad = (a, b, c, d) => {
    const base = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const z0 = -0.5;
  const z1 = 0.5;
  const dripDrop = kind === 'drip' ? -0.014 : 0.0;
  const dd = (i) => dripDrop * Math.sin((i / segs) * Math.PI);
  for (let i = 0; i < segs; i++) {
    const [x0, y0] = ptsTop[i];
    const [x1, y1] = ptsTop[i + 1];
    const [bx0, by0] = ptsBot[i];
    const [bx1, by1] = ptsBot[i + 1];
    const d0 = dd(i);
    const d1 = dd(i + 1);
    pushQuad([x0, y0 + d0, z0], [x1, y1 + d1, z0], [x1, y1, z1], [x0, y0, z1]);
    pushQuad([bx0, by0, z1], [bx1, by1, z1], [bx1, by1 + d1, z0], [bx0, by0 + d0, z0]);
    pushQuad([x0, y0 + d0, z0], [bx0, by0 + d0, z0], [bx1, by1 + d1, z0], [x1, y1 + d1, z0]);
    pushQuad([x1, y1, z1], [bx1, by1, z1], [bx0, by0, z1], [x0, y0, z1]);
  }
  const [xL, yL] = ptsTop[0], [bxL, byL] = ptsBot[0], dL = dd(0);
  pushQuad([xL, yL, z1], [bxL, byL, z1], [bxL, byL + dL, z0], [xL, yL + dL, z0]);
  const [xR, yR] = ptsTop[segs], [bxR, byR] = ptsBot[segs], dR = dd(segs);
  pushQuad([xR, yR + dR, z0], [bxR, byR + dR, z0], [bxR, byR, z1], [xR, yR, z1]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function initStage3D() {
  if (!canvas || !wrap) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    showFallback();
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth <= 1024 ? 1.5 : 2));
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.2, 240);

  // 桂北建筑博物馆级四光源 + 2048 实时软阴影
  const hemi = new THREE.HemisphereLight(0xe4efe8, 0x262e29, 0.92);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
  keyLight.position.set(22, 34, 20);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 6;
  keyLight.shadow.camera.far = 96;
  const sc = 22;
  keyLight.shadow.camera.left = -sc;
  keyLight.shadow.camera.right = sc;
  keyLight.shadow.camera.top = sc;
  keyLight.shadow.camera.bottom = -sc;
  keyLight.shadow.bias = -0.00028;
  keyLight.shadow.normalBias = 0.025;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x8ecab0, 0.95);
  rimLight.position.set(-28, 18, -22);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0xc8d8e6, 0.58);
  fillLight.position.set(-16, 12, 24);
  scene.add(fillLight);

  // 实时激光剖切平面
  const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 40);

  // 底部建筑制图精密网格 + 柔和投影承接面
  const gridGroup = new THREE.Group();
  const gridMain = new THREE.GridHelper(52, 26, 0x4c745e, 0x23332a);
  gridMain.position.y = -0.02;
  gridMain.material.transparent = true;
  gridMain.material.opacity = 0.58;
  gridGroup.add(gridMain);

  const shadowFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(54, 54),
    new THREE.ShadowMaterial({ opacity: 0.34 })
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = -0.01;
  shadowFloor.receiveShadow = true;
  gridGroup.add(shadowFloor);
  scene.add(gridGroup);

  // 建筑根节点与四层语义分组
  const root = new THREE.Group();
  scene.add(root);
  const layerGroups = {
    base: new THREE.Group(),
    walls: new THREE.Group(),
    timber: new THREE.Group(),
    roof: new THREE.Group(),
  };
  root.add(layerGroups.base, layerGroups.walls, layerGroups.timber, layerGroups.roof);

  // 玉青色激光剖切框
  const laserGroup = new THREE.Group();
  laserGroup.visible = false;
  const laserFramePts = [
    new THREE.Vector3(0, 0, -13.6),
    new THREE.Vector3(0, 10.8, -13.6),
    new THREE.Vector3(0, 10.8, 13.6),
    new THREE.Vector3(0, 0, 13.6),
    new THREE.Vector3(0, 0, -13.6),
  ];
  const laserLineMat = new THREE.LineBasicMaterial({ color: 0x7cb89a, transparent: true, opacity: 0.94 });
  const laserLoop = new THREE.Line(new THREE.BufferGeometry().setFromPoints(laserFramePts), laserLineMat);
  const laserPlaneMat = new THREE.MeshBasicMaterial({
    color: 0x7cb89a,
    transparent: true,
    opacity: 0.09,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const laserPlaneMesh = new THREE.Mesh(new THREE.PlaneGeometry(27.2, 10.8), laserPlaneMat);
  laserPlaneMesh.rotation.y = Math.PI / 2;
  laserPlaneMesh.position.y = 5.4;
  laserGroup.add(laserLoop, laserPlaneMesh);
  root.add(laserGroup);

  // 爆炸分解四角垂直标高引线
  const guideMat = new THREE.LineBasicMaterial({ color: 0x7cb89a, transparent: true, opacity: 0 });
  const guidePos = new Float32Array(8 * 3);
  const guideGeo = new THREE.BufferGeometry();
  guideGeo.setAttribute('position', new THREE.BufferAttribute(guidePos, 3));
  root.add(new THREE.LineSegments(guideGeo, guideMat));

  // 加载 Desktop Pro 同源 2K CC0 PBR 贴图
  const texLoader = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 4);
  function loadPbrTex(url, isColor) {
    const tex = texLoader.load(url);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = maxAniso;
    return tex;
  }

  function makePbrMat(folder, tintHex, roughness, normalScale = 0.85, metalness = 0.03) {
    return new THREE.MeshStandardMaterial({
      color: tintHex,
      map: loadPbrTex(`assets/pbr/${folder}/albedo.jpg`, true),
      normalMap: loadPbrTex(`assets/pbr/${folder}/normal.jpg`, false),
      normalScale: new THREE.Vector2(normalScale, normalScale),
      roughnessMap: loadPbrTex(`assets/pbr/${folder}/roughness.jpg`, false),
      roughness,
      metalness,
      side: THREE.DoubleSide,
      clippingPlanes: [clipPlane],
      clipShadows: true,
    });
  }

  const mats = {
    baseMain: makePbrMat('stone_bluestone', 0xcfd4cd, 0.94, 0.85, 0.02),
    baseAccent: makePbrMat('stone_bluestone', 0xdde0d8, 0.90, 0.72, 0.03),
    wallBrick: makePbrMat('brick_blue', 0xbec5be, 0.92, 0.95, 0.02),
    wallCap: new THREE.MeshStandardMaterial({
      color: 0xd4d6ce, roughness: 0.86, metalness: 0.02,
      side: THREE.DoubleSide, clippingPlanes: [clipPlane], clipShadows: true,
    }),
    timberMain: makePbrMat('wood_cedar', 0xc98b5b, 0.84, 0.78, 0.02),
    timberDoor: makePbrMat('wood_cedar', 0x9b5a34, 0.80, 0.72, 0.03),
    roofDeck: makePbrMat('tile_xiaoqingwa', 0x454d54, 0.88, 0.65, 0.05),
    roofRidge: new THREE.MeshStandardMaterial({
      color: 0xd8dad3, roughness: 0.86, metalness: 0.02,
      side: THREE.DoubleSide, clippingPlanes: [clipPlane], clipShadows: true,
    }),
  };

  const wireEdgeMat = new THREE.LineBasicMaterial({
    color: 0x7cb89a,
    transparent: true,
    opacity: 0.14,
    clippingPlanes: [clipPlane],
  });

  function buildLayerGeometry(layerName, data, hasUltraTiles) {
    const grp = layerGroups[layerName];
    const boxes = data.boxes || [];
    const meshes = data.meshes || [];

    const buckets = new Map();
    for (const b of boxes) {
      const sub = b[6] || 0;
      if (!buckets.has(sub)) buckets.set(sub, []);
      buckets.get(sub).push(b);
    }

    for (const [sub, list] of buckets.entries()) {
      let mat = mats.wallBrick;
      let tileM = 2.4;
      if (layerName === 'base') { mat = sub === 3 ? mats.baseAccent : mats.baseMain; tileM = 2.2; }
      else if (layerName === 'walls') { mat = sub === 3 ? mats.wallCap : mats.wallBrick; tileM = 2.4; }
      else if (layerName === 'timber') { mat = sub === 2 ? mats.timberDoor : mats.timberMain; tileM = 1.6; }
      else if (layerName === 'roof') { mat = sub === 1 ? mats.roofDeck : mats.roofRidge; tileM = 1.8; }

      const geo = buildWorldUvBoxGeometry(list, tileM);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      grp.add(mesh);

      if (layerName === 'walls' && list.length < 450) {
        const edgePositions = [];
        for (const [x0, x1, y0, y1, z0, z1] of list) {
          if (z1 - z0 < 1.2) continue;
          const cz0 = -y0, cz1 = -y1;
          edgePositions.push(
            x0, z1, cz0, x1, z1, cz0,
            x1, z1, cz0, x1, z1, cz1,
            x1, z1, cz1, x0, z1, cz1,
            x0, z1, cz1, x0, z1, cz0,
          );
        }
        if (edgePositions.length) {
          const eg = new THREE.BufferGeometry();
          eg.setAttribute('position', new THREE.Float32BufferAttribute(edgePositions, 3));
          grp.add(new THREE.LineSegments(eg, wireEdgeMat));
        }
      }
    }

    // 合并自定义三角网格（若 JTB1 真实曲面瓦片流已挂载，则跳过粗略瓦垄三角面避免重叠穿模，保留屋面板与脊饰）
    const meshBuckets = new Map();
    for (const m of meshes) {
      const s = m.s || 0;
      const v = m.v || [];
      const ind = m.i || [];
      if (hasUltraTiles && layerName === 'roof' && s === 1 && ind.length > 48) {
        continue; // 由 13,604 片真实 3D 曲面 JTB1 小青瓦替代旧粗瓦垄
      }
      if (!meshBuckets.has(s)) meshBuckets.set(s, { pos: [], idx: [], uv: [], offset: 0 });
      const b = meshBuckets.get(s);
      const vCount = v.length / 3;
      const tileM = layerName === 'timber' ? 1.6 : 2.0;
      for (let i = 0; i < v.length; i += 3) {
        b.pos.push(v[i], v[i + 1], v[i + 2]);
        b.uv.push((v[i] + v[i + 2]) / tileM, v[i + 1] / tileM);
      }
      for (let i = 0; i < ind.length; i++) b.idx.push(ind[i] + b.offset);
      b.offset += vCount;
    }

    for (const [sub, buf] of meshBuckets.entries()) {
      if (!buf.pos.length || !buf.idx.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
      geo.setIndex(buf.idx);
      geo.computeVertexNormals();
      let mat = mats.wallBrick;
      if (layerName === 'roof') mat = sub === 2 ? mats.roofRidge : mats.roofDeck;
      else if (layerName === 'timber') mat = mats.timberMain;
      else if (layerName === 'base') mat = mats.baseMain;
      const mObj = new THREE.Mesh(geo, mat);
      mObj.castShadow = true;
      mObj.receiveShadow = true;
      grp.add(mObj);
    }
  }

  /* ---------- 3. 装载 13,604 片 JTB1 真实 6 面闭合曲面小青瓦（3 DrawCalls） ---------- */
  let totalUltraTiles = 0;
  function mountUltraJtb1Tiles(arrayBuffer, meta) {
    const dv = new DataView(arrayBuffer);
    if (dv.byteLength < 24 || dv.getUint32(0) !== 0x4a544231 || dv.getUint32(4, true) !== 1) return false;
    const panCount = dv.getUint32(8, true);
    const coverCount = dv.getUint32(12, true);
    const dripCount = dv.getUint32(16, true);
    const count = panCount + coverCount + dripCount;
    if (!count || dv.byteLength !== 24 + count * 32) return false;

    const floats = new Float32Array(arrayBuffer, 24);
    const offX = -(meta.cx ?? 9.0);
    const offY = -(meta.z0_ref ?? -0.69);
    const offZ = +(meta.cy ?? 8.055);

    const dummy = new THREE.Object3D();
    dummy.rotation.order = 'YXZ';
    const color = new THREE.Color();

    const mountKind = (kind, n, floatOffset, baseHex, rough) => {
      if (n <= 0) return;
      const geo = makeCurvedTileGeo(kind);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: rough,
        metalness: 0.06,
        side: THREE.DoubleSide,
        clippingPlanes: [clipPlane],
        clipShadows: true,
      });
      const im = new THREE.InstancedMesh(geo, mat, n);
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      const base = new THREE.Color(baseHex);
      for (let i = 0; i < n; i++) {
        const o = floatOffset + i * 8;
        const x = floats[o] + offX;
        const y = floats[o + 1] + offY;
        const z = floats[o + 2] + offZ;
        const yaw = floats[o + 3];
        const pitch = floats[o + 4];
        const lenM = floats[o + 5];
        const widM = floats[o + 6];
        const shade = floats[o + 7];
        dummy.position.set(x, y, z);
        dummy.rotation.set(pitch, yaw, 0);
        dummy.scale.set(widM, 1.0, lenM);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        const s = 0.84 + shade * 0.28;
        color.setRGB(clamp(base.r * s, 0, 1), clamp(base.g * s, 0, 1), clamp(base.b * s, 0, 1));
        im.setColorAt(i, color);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      layerGroups.roof.add(im);
    };

    mountKind('pan', panCount, 0, 0x3b434b, 0.82);
    mountKind('cover', coverCount, panCount * 8, 0x4c555f, 0.78);
    mountKind('drip', dripCount, (panCount + coverCount) * 8, 0x57616b, 0.76);
    totalUltraTiles = count;
    return true;
  }

  let modelMeta = { width: 18.11, depth: 24.95, height: 9.78, cx: 9.0, cy: 8.055, z0_ref: -0.69 };
  let modelReady = false;

  Promise.all([
    fetch('assets/jiangtou-model-3d.json').then(r => (r.ok ? r.json() : Promise.reject(new Error('model')))),
    fetch('assets/jiangtou-tiles.jtb1').then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null),
  ])
    .then(([data, tileBuf]) => {
      if (data.meta) modelMeta = Object.assign(modelMeta, data.meta);
      const hasTiles = Boolean(tileBuf && mountUltraJtb1Tiles(tileBuf, modelMeta));
      for (const k of ['base', 'walls', 'timber', 'roof']) {
        if (data.layers?.[k]) buildLayerGeometry(k, data.layers[k], hasTiles);
      }
      modelReady = true;
      updateGuideRisers(0);
    })
    .catch(() => showFallback());

  function updateGuideRisers(explodeAmt) {
    const hw = modelMeta.width * 0.48;
    const hd = modelMeta.depth * 0.48;
    const topY = modelMeta.height + explodeAmt * 4.9;
    const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    const arr = guideGeo.attributes.position.array;
    for (let i = 0; i < 4; i++) {
      const [cx, cz] = corners[i];
      const base = i * 6;
      arr[base] = cx; arr[base + 1] = 0; arr[base + 2] = cz;
      arr[base + 3] = cx; arr[base + 4] = topY; arr[base + 5] = cz;
    }
    guideGeo.attributes.position.needsUpdate = true;
    guideMat.opacity = explodeAmt * 0.42;
  }

  const state = {
    scrollProgress: 0,
    manualProgress: null,
    curProgress: 0,
    masterDriven: false,
    targetWbT: 0,
    targetDiveT: 0,
    targetWalkT: 0,
    targetLiftT: 1,
    curWbT: 0,
    curDiveT: 0,
    curWalkT: 0,
    curLiftT: 1,
    mouseX: 0,
    mouseY: 0,
    dragYaw: 0,
    dragPitch: 0,
    curYaw: 0.62,
    curPitch: 0.44,
    isDragging: false,
    lastX: 0,
    lastY: 0,
    inView: true,
    activeMode: 'assemble',
    lastW: 0,
    lastH: 0,
  };

  function syncModeButtons(mode) {
    if (state.activeMode === mode) return;
    state.activeMode = mode;
    modeBtns.forEach(btn => {
      const active = btn.getAttribute('data-3d-mode') === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  const modeTargets = { assemble: 0.08, explode: 0.56, section: 0.92 };
  modeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-3d-mode');
      if (modeTargets[m] === undefined) return;
      syncModeButtons(m);
      if (window.jtMasterCinema?.isPinned?.()) {
        state.manualProgress = null;
        window.jtMasterCinema.jumpToAnatomyMode(m);
      } else {
        state.manualProgress = modeTargets[m];
      }
    });
  });

  // 四层底部遥测卡可点击：点击即平滑聚焦对应结构层
  const layerFocusPreset = {
    roof: { p: 0.56, mode: 'explode', yaw: 0.35, pitch: 0.14 },
    timber: { p: 0.56, mode: 'explode', yaw: -0.22, pitch: -0.04 },
    walls: { p: 0.90, mode: 'section', yaw: 0.18, pitch: 0.02 },
    base: { p: 0.94, mode: 'section', yaw: -0.30, pitch: 0.22 },
  };
  Object.entries(teleCards).forEach(([k, card]) => {
    if (!card) return;
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    const activate = () => {
      const preset = layerFocusPreset[k];
      if (!preset) return;
      state.dragYaw = preset.yaw;
      state.dragPitch = preset.pitch;
      if (window.jtMasterCinema?.isPinned?.()) {
        state.manualProgress = null;
        window.jtMasterCinema.jumpToAnatomyMode(preset.mode);
      } else {
        state.manualProgress = preset.p;
      }
    };
    card.addEventListener('click', activate);
    card.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); activate(); }
    });
  });

  wrap.addEventListener('pointermove', (ev) => {
    const rect = wrap.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    state.mouseX = ((ev.clientX - rect.left) / rect.width - 0.5) * 2;
    state.mouseY = ((ev.clientY - rect.top) / rect.height - 0.5) * 2;
    if (state.isDragging) {
      const dx = ev.clientX - state.lastX;
      const dy = ev.clientY - state.lastY;
      state.lastX = ev.clientX;
      state.lastY = ev.clientY;
      state.dragYaw -= dx * 0.0075;
      state.dragPitch = clamp(state.dragPitch + dy * 0.0055, -0.26, 0.52);
    }
  });

  wrap.addEventListener('pointerdown', (ev) => {
    if (ev.target.closest('.stage3d-scrubber')) return;
    state.isDragging = true;
    state.lastX = ev.clientX;
    state.lastY = ev.clientY;
    wrap.setPointerCapture?.(ev.pointerId);
  });

  const endDrag = () => { state.isDragging = false; };
  wrap.addEventListener('pointerup', endDrag);
  wrap.addEventListener('pointercancel', endDrag);
  wrap.addEventListener('pointerleave', () => { state.mouseX = 0; state.mouseY = 0; });

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      state.inView = entries.some(e => e.isIntersecting);
    }, { rootMargin: '180px 0px' });
    io.observe(wrap);
  }

  function resizeTo(w, h) {
    const safeW = Math.max(120, Math.round(w || wrap.clientWidth || 960));
    const safeH = Math.max(120, Math.round(h || wrap.clientHeight || 480));
    if (Math.abs(safeW - state.lastW) < 2 && Math.abs(safeH - state.lastH) < 2) return;
    state.lastW = safeW;
    state.lastH = safeH;
    renderer.setSize(safeW, safeH, false);
    camera.aspect = safeW / safeH;
    camera.updateProjectionMatrix();
  }
  function resize() {
    resizeTo(wrap.clientWidth || 960, wrap.clientHeight || 480);
  }
  resize();
  window.addEventListener('resize', resize, { passive: true });

  let lastHudTick = 0;

  function applyTimeline(p) {
    const explodeUp = smoothstep(0.24, 0.56, p);
    const explodeDown = 1 - smoothstep(0.68, 0.80, p);
    const explode = explodeUp * explodeDown;
    const sectionT = smoothstep(0.76, 0.99, p);

    const roofY = explode * 4.8;
    const timberY = explode * 2.55;
    const wallsY = explode * 0.90;

    layerGroups.roof.position.y = roofY;
    layerGroups.timber.position.y = timberY;
    layerGroups.walls.position.y = wallsY;
    layerGroups.base.position.y = 0;

    wireEdgeMat.opacity = 0.10 + explode * 0.30 + sectionT * 0.24;
    if (modelReady) updateGuideRisers(explode);

    if (sectionT > 0.005) {
      const cutX = 10.2 - sectionT * 12.6;
      clipPlane.constant = cutX;
      laserGroup.visible = true;
      laserGroup.position.x = cutX;
      laserLineMat.opacity = Math.min(0.94, sectionT * 4.0);
    } else {
      clipPlane.constant = 40;
      laserGroup.visible = false;
    }

    const now = performance.now();
    if (now - lastHudTick > 60) {
      lastHudTick = now;
      if (pctEl) pctEl.textContent = `${Math.round(p * 100)}%`;
      if (rangeEl && document.activeElement !== rangeEl) {
        rangeEl.value = String(Math.round(p * 100));
      }

      const refP = state.manualProgress !== null ? state.manualProgress : p;
      const refMode = refP >= 0.74 ? 'section' : (refP >= 0.26 ? 'explode' : 'assemble');
      syncModeButtons(refMode);

      if (sectionT > 0.05) {
        const cutPos = (10.2 - sectionT * 12.6 + modelMeta.width / 2).toFixed(2);
        if (actLabelEl) actLabelEl.textContent = `幕三 · 实时激光剖切扫过（X = ${cutPos} m）`;
      } else if (explode > 0.08) {
        if (actLabelEl) actLabelEl.textContent = `幕二 · 四层实心结构垂直爆炸分解（展开 ${Math.round(explode * 100)}%）`;
      } else {
        const tileBadge = totalUltraTiles ? ` · ${totalUltraTiles.toLocaleString('en-US')} 片 3D 曲面瓦` : '';
        if (actLabelEl) actLabelEl.textContent = `幕一 · 2K PBR 实心精模${tileBadge}`;
      }

      if (teleRoof) {
        teleRoof.textContent = totalUltraTiles
          ? `抬升 +${roofY.toFixed(2)} m · ${totalUltraTiles.toLocaleString('en-US')} 片 JTB1 曲面瓦`
          : `抬升 +${roofY.toFixed(2)} m · 双坡小青瓦屋面`;
      }
      if (teleTimber) teleTimber.textContent = `抬升 +${timberY.toFixed(2)} m · 601 根 2K 杉木梁柱檩椽`;
      if (teleWalls) teleWalls.textContent = `抬升 +${wallsY.toFixed(2)} m · 389 段 2K 青砖墙与马头墙`;
      if (teleBase) teleBase.textContent = sectionT > 0.05
        ? `剖切核验 · 实心青石台基与垫层零空腔`
        : `锚定 ±0.00 m · 2K 青石台基与明沟`;

      teleCards.roof?.classList.toggle('is-highlighted', explode > 0.25);
      teleCards.timber?.classList.toggle('is-highlighted', explode > 0.25 || sectionT > 0.15);
      teleCards.walls?.classList.toggle('is-highlighted', sectionT > 0.15);
      teleCards.base?.classList.toggle('is-highlighted', sectionT > 0.35);
    }
  }

  let prevTime = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    if (!state.inView || document.hidden) { prevTime = now; return; }
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;
    const damp = 1 - Math.pow(0.00045, dt);
    const k = prefersReduced ? 1 : damp;

    const targetP = state.manualProgress !== null ? state.manualProgress : state.scrollProgress;
    state.curProgress += (targetP - state.curProgress) * k;
    state.curWbT += (state.targetWbT - state.curWbT) * k;
    state.curDiveT += (state.targetDiveT - state.curDiveT) * k;
    state.curWalkT += (state.targetWalkT - state.curWalkT) * k;
    state.curLiftT += (state.targetLiftT - state.curLiftT) * k;

    // 仅在退回完整解剖视图后展开爆炸/剖切，确保 03 工作台与 04 漫游永远为完好建筑实体
    const effectiveAnatP = state.curProgress * smoothstep(0.65, 0.98, state.curLiftT);
    applyTimeline(effectiveAnatP);

    // 03 工作台微幅参数化玉青线框呼吸（仅在 03 阶段轻扫，体现实时精模构件响应）
    const wbPulse = (1 - smoothstep(0.0, 0.35, state.curDiveT)) * (1 - smoothstep(0.0, 0.2, state.curLiftT)) * Math.sin(clamp(state.curWbT, 0, 1) * Math.PI);
    if (effectiveAnatP < 0.05 && wbPulse > 0.01) {
      wireEdgeMat.opacity = 0.08 + wbPulse * 0.22;
    }

    // 光照与工程网格：03 工作台微现浅网格、04 穿门漫游纯净晨光零网格、幕二玄石解剖展馆三点布光
    const diveEase = smoothstep(0, 1, state.curDiveT);
    const liftEase = smoothstep(0, 1, state.curLiftT);
    const wbGridOpacity = 0.24 * (1 - diveEase) * (1 - liftEase);
    const anatGridOpacity = 0.58 * smoothstep(0.08, 0.92, liftEase);
    const gridOpacity = Math.max(wbGridOpacity, anatGridOpacity);
    gridMain.visible = gridOpacity > 0.03;
    gridMain.material.opacity = gridOpacity;

    hemi.intensity = 1.26 * (1 - liftEase) + 0.92 * liftEase;
    keyLight.intensity = 2.62 * (1 - liftEase) + 2.35 * liftEase;
    fillLight.intensity = 0.86 * (1 - liftEase) + 0.58 * liftEase;
    rimLight.intensity = 0.58 * (1 - liftEase) + 0.95 * liftEase;

    // 阶段 03：三维精模工作台 3/4 俯视环绕（由右前 3/4 轻缓扫过正立面至左前 3/4，衔接 04 俯冲）
    const wbYaw = 0.42 - clamp(state.curWbT, 0, 1) * 0.64 + (prefersReduced ? 0 : -state.mouseX * 0.16);
    const wbPitch = 0.47 - clamp(state.curWbT, 0, 1) * 0.07 + (prefersReduced ? 0 : state.mouseY * 0.06);
    const wbRadius = 31.2 - clamp(state.curWbT, 0, 1) * 2.4;
    const wbLookY = 3.85;
    const wbPosX = Math.sin(wbYaw) * Math.cos(wbPitch) * wbRadius;
    const wbPosY = wbLookY + Math.sin(wbPitch) * wbRadius;
    const wbPosZ = Math.cos(wbYaw) * Math.cos(wbPitch) * wbRadius;

    // 阶段 04：第一人称穿门绕照壁步入阳光前院（全程零碰撞三次贝塞尔曲线，净空 >= 0.55m）
    const w = clamp(state.curWalkT, 0, 1);
    const u = 1 - w;
    const u2 = u * u;
    const u3 = u2 * u;
    const w2 = w * w;
    const w3 = w2 * w;
    const stepBob = prefersReduced ? 0 : Math.sin(w * Math.PI * 5.0) * 0.032 * diveEase * (1 - liftEase);

    const fpPosX = u3 * -3.2 + 3 * u2 * w * -1.1 + 3 * u * w2 * -0.8 + w3 * 5.15
      + (prefersReduced ? 0 : state.mouseX * 0.14);
    const fpPosY = u3 * 2.65 + 3 * u2 * w * 2.22 + 3 * u * w2 * 2.05 + w3 * 2.38 + stepBob;
    const fpPosZ = u3 * 21.0 + 3 * u2 * w * 14.0 + 3 * u * w2 * 10.15 + w3 * 10.70;

    const fpLookX = (0.35 * (1 - w) + -1.4 * w) + (prefersReduced ? 0 : state.mouseX * 0.95);
    const fpLookY = (3.10 * (1 - w) + 2.95 * w) - (prefersReduced ? 0 : state.mouseY * 0.52);
    const fpLookZ = 7.4 * (1 - w) + 6.4 * w;

    // 03 工作台俯视 → 04 眼高穿门无缝一镜俯冲（全部在院门外开阔空间完成，零穿模）
    const preLiftX = wbPosX * (1 - diveEase) + fpPosX * diveEase;
    const preLiftY = wbPosY * (1 - diveEase) + fpPosY * diveEase;
    const preLiftZ = wbPosZ * (1 - diveEase) + fpPosZ * diveEase;
    const preLookX = fpLookX * diveEase;
    const preLookY = wbLookY * (1 - diveEase) + fpLookY * diveEase;
    const preLookZ = fpLookZ * diveEase;
    const preFov = 36 * (1 - diveEase) + 50 * diveEase;

    // 幕二：三维实心解剖 3/4 玄石展馆环绕机位
    const scrollYaw = 0.62 + effectiveAnatP * 0.85;
    const mouseYaw = prefersReduced ? 0 : -state.mouseX * 0.24;
    const mousePitch = prefersReduced ? 0 : state.mouseY * 0.10;
    const targetYaw = scrollYaw + state.dragYaw + mouseYaw;
    const targetPitch = clamp(0.44 + state.dragPitch + mousePitch, 0.18, 1.05);

    state.curYaw += (targetYaw - state.curYaw) * k;
    state.curPitch += (targetPitch - state.curPitch) * k;

    const explodeLift = smoothstep(0.24, 0.56, effectiveAnatP) * (1 - smoothstep(0.68, 0.80, effectiveAnatP));
    const radius = 33.0 + explodeLift * 4.6;
    const orbLookY = 4.2 + explodeLift * 2.1;
    const orbPosX = Math.sin(state.curYaw) * Math.cos(state.curPitch) * radius;
    const orbPosY = orbLookY + Math.sin(state.curPitch) * radius;
    const orbPosZ = Math.cos(state.curYaw) * Math.cos(state.curPitch) * radius;

    // 04 阳光前院 → 幕二三维解剖摇臂拉升融合（优雅垂直抬升越过院门屋檐）
    const craneArcY = Math.sin(liftEase * Math.PI) * 4.2;
    const camX = preLiftX * (1 - liftEase) + orbPosX * liftEase;
    const camY = preLiftY * (1 - liftEase) + orbPosY * liftEase + craneArcY;
    const camZ = preLiftZ * (1 - liftEase) + orbPosZ * liftEase;

    const lookX = preLookX * (1 - liftEase);
    const lookY = preLookY * (1 - liftEase) + orbLookY * liftEase;
    const lookZ = preLookZ * (1 - liftEase);

    const targetFov = preFov * (1 - liftEase) + 34 * liftEase;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    camera.position.set(camX, camY, camZ);
    camera.lookAt(lookX, lookY, lookZ);
    renderer.render(scene, camera);
  }

  requestAnimationFrame(tick);

  let moodIdx = 0;
  const lightMoods = [
    { name: '桂北晨光', exp: 1.16, fog: 0x111714 },
    { name: '正午清辉', exp: 1.28, fog: 0x151e1c },
    { name: '漓江暮色', exp: 0.96, fog: 0x0b1016 },
  ];

  window.jtBrand3D = {
    setMasterTimeline({ wbT = 0, diveT = 0, walkT = 0, liftT = 1, anatT = 0, immediate = false } = {}) {
      state.masterDriven = true;
      state.targetWbT = clamp(wbT, 0, 1);
      state.targetDiveT = clamp(diveT, 0, 1);
      state.targetWalkT = clamp(walkT, 0, 1);
      state.targetLiftT = clamp(liftT, 0, 1);
      const nextAnat = clamp(anatT, 0, 1);
      if (state.manualProgress !== null && Math.abs(nextAnat - state.scrollProgress) > 0.04) {
        state.manualProgress = null;
      }
      state.scrollProgress = nextAnat;
      if (immediate) {
        state.curWbT = state.targetWbT;
        state.curDiveT = state.targetDiveT;
        state.curWalkT = state.targetWalkT;
        state.curLiftT = state.targetLiftT;
        state.curProgress = nextAnat;
      }
    },
    resetStandalone() {
      state.masterDriven = false;
      state.targetWbT = 0;
      state.targetDiveT = 1;
      state.targetWalkT = 0;
      state.targetLiftT = 1;
      state.curWbT = 0;
      state.curDiveT = 1;
      state.curWalkT = 0;
      state.curLiftT = 1;
    },
    resizeTo(w, h) {
      resizeTo(w, h);
    },
    setScrollProgress(p) {
      const next = clamp(p, 0, 1);
      if (state.manualProgress !== null && Math.abs(next - state.scrollProgress) > 0.045) {
        state.manualProgress = null;
      }
      state.scrollProgress = next;
    },
    setManualProgress(p) {
      state.manualProgress = clamp(p, 0, 1);
    },
    cycleLightMood() {
      moodIdx = (moodIdx + 1) % lightMoods.length;
      const m = lightMoods[moodIdx];
      renderer.toneMappingExposure = m.exp;
      if (scene.fog) scene.fog.color.setHex(m.fog);
      return m.name;
    },
  };

  window.jtMasterCinema?.sync3D?.();
}

initStage3D();
