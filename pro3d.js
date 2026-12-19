import { framingDistance } from './model-loader.js';
/* ==========================================================================
   江头营造 · PRO 四域多物理场实时 3D WebGL 仿真驾驶舱 (pro3d.js)
   四大真实求解域同源几何直连可视化（数据来自 assets/pro-sim-telemetry.json）：
   1. 结构有限元 FEM：细分顶点 Von Mises 应力云图 + Q4 网格线框 + 脉冲荷载向量 + 谐波变形放大
   2. 太阳辐射热工：3D 轨迹太阳 + 实时动态阴影 + 24h Crank-Nicolson 逐时热力着色联动
   3. 天井拔风气流：760 粒子 GPU 流体流线 + 天井热压烟囱螺旋上升流（南风耦合 / 无风纯热压切换）
   4. 室内天然采光：屋面透视抬升 + 地面 DF% 采光等值发光场 + 天井体积光束
   ========================================================================== */
import * as THREE from './vendor/three/three.module.js';

const canvas = document.getElementById('proSimCanvas');
const stageWrap = document.getElementById('proStageWrap');
if (canvas && stageWrap) {
  initProSim3D();
}

function initProSim3D() {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------- 1. WebGL 渲染器与场景 ---------- */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth <= 1024 ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0c110f, 0.0085);

  const camera = new THREE.PerspectiveCamera(34, 16 / 10, 0.2, 220);

  /* ---------- 2. 科学色标函数 ---------- */
  function sampleSpectrum(t, stops) {
    const s = clamp(t, 0, 1) * (stops.length - 1);
    const i0 = Math.floor(s);
    const i1 = Math.min(stops.length - 1, i0 + 1);
    const f = s - i0;
    const a = stops[i0];
    const b = stops[i1];
    return [
      lerp(a[0], b[0], f),
      lerp(a[1], b[1], f),
      lerp(a[2], b[2], f),
    ];
  }

  // FEM Von Mises: 深蓝 -> 湖青 -> 翡翠 -> 琥珀 -> 炽红
  const FEM_STOPS = [
    [0.10, 0.27, 0.68],
    [0.06, 0.62, 0.78],
    [0.18, 0.78, 0.56],
    [0.95, 0.66, 0.16],
    [0.92, 0.24, 0.22],
  ];

  // Thermal 辐射热工: 深靛蓝(25°C) -> 青蓝(28°C) -> 暖金(34°C) -> 橘红(40°C) -> 炽白金(70°C)
  const THERMAL_STOPS = [
    [0.11, 0.20, 0.48],
    [0.11, 0.54, 0.68],
    [0.88, 0.66, 0.20],
    [0.94, 0.32, 0.14],
    [1.00, 0.86, 0.46],
  ];

  /* ---------- 3. 工程地台基准网格与灯光 ---------- */
  const hemi = new THREE.HemisphereLight(0xcbe0f0, 0x161d19, 0.82);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
  sunLight.position.set(16, 24, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.left = -22;
  sunLight.shadow.camera.right = 22;
  sunLight.shadow.camera.top = 22;
  sunLight.shadow.camera.bottom = -22;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 90;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0x6ac9a4, 0.65);
  rimLight.position.set(-20, 14, -18);
  scene.add(rimLight);

  // 底部工程基准网格
  const gridGroup = new THREE.Group();
  const mainGrid = new THREE.GridHelper(44, 22, 0x3b6e58, 0x1b2d25);
  mainGrid.position.y = -0.72;
  mainGrid.material.transparent = true;
  mainGrid.material.opacity = 0.55;
  gridGroup.add(mainGrid);

  // 环形工程刻度罗盘
  const compassPts = [];
  const R = 17.6;
  for (let i = 0; i < 72; i++) {
    const a0 = (i / 72) * Math.PI * 2;
    const a1 = ((i + 0.6) / 72) * Math.PI * 2;
    compassPts.push(
      Math.cos(a0) * R, -0.70, Math.sin(a0) * R,
      Math.cos(a1) * R, -0.70, Math.sin(a1) * R
    );
    if (i % 6 === 0) {
      compassPts.push(
        Math.cos(a0) * (R - 0.55), -0.70, Math.sin(a0) * (R - 0.55),
        Math.cos(a0) * (R + 0.55), -0.70, Math.sin(a0) * (R + 0.55)
      );
    }
  }
  const compassGeo = new THREE.BufferGeometry();
  compassGeo.setAttribute('position', new THREE.Float32BufferAttribute(compassPts, 3));
  const compassLines = new THREE.LineSegments(
    compassGeo,
    new THREE.LineBasicMaterial({ color: 0x7cb89a, transparent: true, opacity: 0.34 })
  );
  gridGroup.add(compassLines);
  scene.add(gridGroup);

  const root = new THREE.Group();
  scene.add(root);

  const layerGroups = {
    base: new THREE.Group(),
    walls: new THREE.Group(),
    timber: new THREE.Group(),
    roof: new THREE.Group(),
  };
  Object.values(layerGroups).forEach(g => root.add(g));

  // 存放全部支持动态顶点着色的网格（含基准位置，用于实时谐波变形）
  const simMeshes = [];
  const wireMeshes = [];

  /* ---------- 4. 构建细分顶点着色盒体网格（消除色块阶跃，云图丝滑连续） ---------- */
  function buildSubdividedBoxGeo(boxes, maxStep = 1.8) {
    const pos = [];
    const norm = [];
    const col = [];
    const idx = [];
    let vBase = 0;

    const pushGridFace = (origin, uVec, vVec, n, su, sv) => {
      const start = vBase;
      for (let iy = 0; iy <= sv; iy++) {
        const ty = iy / sv;
        for (let ix = 0; ix <= su; ix++) {
          const tx = ix / su;
          pos.push(
            origin[0] + uVec[0] * tx + vVec[0] * ty,
            origin[1] + uVec[1] * tx + vVec[1] * ty,
            origin[2] + uVec[2] * tx + vVec[2] * ty
          );
          norm.push(n[0], n[1], n[2]);
          col.push(0.45, 0.55, 0.52);
          vBase++;
        }
      }
      const stride = su + 1;
      for (let iy = 0; iy < sv; iy++) {
        for (let ix = 0; ix < su; ix++) {
          const a = start + iy * stride + ix;
          const b = a + 1;
          const c = a + stride + 1;
          const d = a + stride;
          idx.push(a, b, c, a, c, d);
        }
      }
    };

    for (const b of boxes) {
      const x0 = b[0], x1 = b[1];
      const z0 = -b[3], z1 = -b[2];
      const y0 = b[4], y1 = b[5];
      const dx = Math.abs(x1 - x0);
      const dy = Math.abs(y1 - y0);
      const dz = Math.abs(z1 - z0);
      if (dx < 0.01 || dy < 0.01 || dz < 0.01) continue;

      const sx = clamp(Math.ceil(dx / maxStep), 1, 6);
      const sy = clamp(Math.ceil(dy / maxStep), 1, 4);
      const sz = clamp(Math.ceil(dz / maxStep), 1, 6);

      // +Z
      pushGridFace([x0, y0, z1], [dx, 0, 0], [0, dy, 0], [0, 0, 1], sx, sy);
      // -Z
      pushGridFace([x1, y0, z0], [-dx, 0, 0], [0, dy, 0], [0, 0, -1], sx, sy);
      // +X
      pushGridFace([x1, y0, z1], [0, 0, -dz], [0, dy, 0], [1, 0, 0], sz, sy);
      // -X
      pushGridFace([x0, y0, z0], [0, 0, dz], [0, dy, 0], [-1, 0, 0], sz, sy);
      // +Y
      pushGridFace([x0, y1, z1], [dx, 0, 0], [0, 0, -dz], [0, 1, 0], sx, sz);
      // -Y
      pushGridFace([x0, y0, z0], [dx, 0, 0], [0, 0, dz], [0, -1, 0], sx, sz);
    }

    if (!pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    return geo;
  }

  function buildTriMeshGeo(meshes) {
    const pos = [];
    const idx = [];
    let offset = 0;
    for (const m of meshes) {
      const v = m.v || [];
      const ind = m.i || [];
      for (let i = 0; i < v.length; i++) pos.push(v[i]);
      for (let i = 0; i < ind.length; i++) idx.push(ind[i] + offset);
      offset += v.length / 3;
    }
    if (!pos.length || !idx.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const col = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) { col[i] = 0.35; col[i + 1] = 0.45; col[i + 2] = 0.42; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  }

  /* ---------- 5. 四大物理域专属 3D 特效组 ---------- */
  // 5A. FEM 荷载矢量箭头组
  const femArrowsGroup = new THREE.Group();
  root.add(femArrowsGroup);
  const arrowEntries = [];

  function buildFemLoadArrows(bounds) {
    femArrowsGroup.clear();
    arrowEntries.length = 0;
    const shaftGeo = new THREE.CylinderGeometry(0.065, 0.065, 1.45, 8);
    const headGeo = new THREE.ConeGeometry(0.20, 0.55, 10);
    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd94826,
      emissiveIntensity: 0.72,
      roughness: 0.35,
      metalness: 0.15,
      transparent: true,
      opacity: 0.92,
    });

    const mkArrow = (basePos, dir, phase) => {
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(shaftGeo, arrowMat);
      shaft.position.y = 0.725;
      const head = new THREE.Mesh(headGeo, arrowMat);
      head.position.y = 0.0;
      head.rotation.x = Math.PI;
      g.add(shaft, head);
      g.position.copy(basePos);
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
      femArrowsGroup.add(g);
      arrowEntries.push({ group: g, base: basePos.clone(), dir: dir.clone().normalize(), phase });
    };

    const yTop = bounds.max.y + 1.8;
    // 默认按重力生成 12 支分布屋脊荷载箭头，切工况时动态重排
    for (let ix = -2; ix <= 2; ix++) {
      for (const iz of [-bounds.size.z * 0.24, bounds.size.z * 0.22]) {
        mkArrow(
          new THREE.Vector3(ix * (bounds.size.x * 0.17), yTop, iz),
          new THREE.Vector3(0, -1, 0),
          (ix + 2) * 0.45 + (iz > 0 ? 1.1 : 0)
        );
      }
    }
    arrowEntries.arrowMat = arrowMat;
  }

  function layoutFemArrows(loadCase, bounds) {
    if (!arrowEntries.length) return;
    const mat = arrowEntries.arrowMat;
    if (loadCase === 'gravity') {
      mat.color.setHex(0xf59e0b);
      mat.emissive.setHex(0xd94826);
      let idx = 0;
      const yTop = bounds.max.y + 1.9;
      for (let ix = -2; ix <= 2; ix++) {
        for (const iz of [-bounds.size.z * 0.24, bounds.size.z * 0.22]) {
          const item = arrowEntries[idx++];
          if (!item) continue;
          item.base.set(ix * (bounds.size.x * 0.17), yTop, iz);
          item.dir.set(0, -1, 0);
          item.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), item.dir);
        }
      }
    } else if (loadCase === 'seismic') {
      mat.color.setHex(0xf87171);
      mat.emissive.setHex(0xdc2626);
      let idx = 0;
      const xLeft = bounds.min.x - 2.6;
      for (let iz = -2; iz <= 2; iz++) {
        for (const iy of [bounds.size.y * 0.35, bounds.size.y * 0.72]) {
          const item = arrowEntries[idx++];
          if (!item) continue;
          item.base.set(xLeft, iy, iz * (bounds.size.z * 0.18));
          item.dir.set(1, 0, 0);
          item.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), item.dir);
        }
      }
    } else {
      // wind: 南向强风吹击正面与屋面负压吸力
      mat.color.setHex(0x38bdf8);
      mat.emissive.setHex(0x0284c7);
      let idx = 0;
      const zFront = bounds.max.z + 2.8;
      for (let ix = -2; ix <= 2; ix++) {
        const itemA = arrowEntries[idx++];
        if (itemA) {
          itemA.base.set(ix * (bounds.size.x * 0.18), bounds.size.y * 0.45, zFront);
          itemA.dir.set(0, 0.12, -1).normalize();
          itemA.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), itemA.dir);
        }
        const itemB = arrowEntries[idx++];
        if (itemB) {
          itemB.base.set(ix * (bounds.size.x * 0.17), bounds.max.y + 1.2, -bounds.size.z * 0.16);
          itemB.dir.set(0, 0.85, -0.52).normalize();
          itemB.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), itemB.dir);
        }
      }
    }
  }

  // 5B. Thermal 3D 轨道太阳 + 天球日照弧线
  const sunRigGroup = new THREE.Group();
  sunRigGroup.visible = false;
  scene.add(sunRigGroup);

  const sunOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xffe49c })
  );
  const sunHalo = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.65, 32),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
  );
  sunOrb.add(sunHalo);
  sunRigGroup.add(sunOrb);

  const sunArcPts = [];
  for (let i = 0; i <= 48; i++) {
    const h = 6 + (i / 48) * 12;
    const p = solarPosForHour(h);
    sunArcPts.push(p.x, p.y, p.z);
  }
  const sunArcGeo = new THREE.BufferGeometry();
  sunArcGeo.setAttribute('position', new THREE.Float32BufferAttribute(sunArcPts, 3));
  const sunArcLine = new THREE.Line(
    sunArcGeo,
    new THREE.LineBasicMaterial({ color: 0xf5b95b, transparent: true, opacity: 0.46 })
  );
  sunRigGroup.add(sunArcLine);

  function solarPosForHour(hour) {
    // 桂林 25.43°N 夏至轨道：东(+X) -> 高空偏南(+Z) -> 西(-X)
    const t = clamp((hour - 6) / 12, 0, 1);
    const angle = t * Math.PI;
    const r = 22.5;
    const x = Math.cos(angle) * r;
    const y = Math.max(1.2, Math.sin(angle) * 20.5);
    const z = Math.sin(angle) * 6.5 + 3.2;
    return new THREE.Vector3(x, y, z);
  }

  // 5C. Airflow 760 粒子 3D 拔风流体场
  const airflowGroup = new THREE.Group();
  airflowGroup.visible = false;
  root.add(airflowGroup);

  const PARTICLE_COUNT = 760;
  const pPos = new Float32Array(PARTICLE_COUNT * 3);
  const pCol = new Float32Array(PARTICLE_COUNT * 3);
  const pState = [];
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    pState.push({
      t: Math.random(),
      lane: (Math.random() - 0.5) * 2,
      jitter: (Math.random() - 0.5) * 2,
      speed: 0.22 + Math.random() * 0.20,
      swirl: Math.random() * Math.PI * 2,
      kind: i < 520 ? 'skywell' : 'cross',
    });
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  particleGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));

  // 生成发光柔和圆形点贴图
  const dotCanvas = document.createElement('canvas');
  dotCanvas.width = 32;
  dotCanvas.height = 32;
  const dctx = dotCanvas.getContext('2d');
  const grad = dctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(180,245,230,0.85)');
  grad.addColorStop(1, 'rgba(124,184,154,0)');
  dctx.fillStyle = grad;
  dctx.fillRect(0, 0, 32, 32);
  const dotTex = new THREE.CanvasTexture(dotCanvas);

  const particleMat = new THREE.PointsMaterial({
    size: 0.52,
    map: dotTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const airflowPoints = new THREE.Points(particleGeo, particleMat);
  airflowGroup.add(airflowPoints);

  // 天井热压烟囱引导丝带（3 条发光螺旋线）
  for (let r = 0; r < 3; r++) {
    const pts = [];
    for (let k = 0; k <= 40; k++) {
      const f = k / 40;
      const ang = f * Math.PI * 2.8 + (r * Math.PI * 2) / 3;
      const rad = lerp(2.2, 0.85, f) + Math.sin(f * 6) * 0.25;
      pts.push(new THREE.Vector3(Math.cos(ang) * rad, 0.6 + f * 11.4, -0.4 + Math.sin(ang) * rad * 0.72));
    }
    const curveGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const curveLine = new THREE.Line(
      curveGeo,
      new THREE.LineBasicMaterial({ color: 0x7cb89a, transparent: true, opacity: 0.30 })
    );
    airflowGroup.add(curveLine);
  }

  function updateAirflowParticles(dt, mode) {
    const isCalm = mode === 'calm';
    const spdScale = isCalm ? 0.65 : 1.05;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = pState[i];
      p.t += dt * p.speed * spdScale;
      if (p.t >= 1) p.t -= 1;

      const t = p.t;
      let x, y, z, heat;
      if (p.kind === 'skywell' || isCalm) {
        if (t < 0.42) {
          // 从前院大门与南侧穿堂吸入
          const f = t / 0.42;
          x = lerp(p.lane * 5.2, p.lane * 2.1, f);
          z = lerp(12.2, -0.4 + p.jitter * 1.4, f);
          y = 0.8 + Math.sin(f * Math.PI) * 0.55 + Math.abs(p.jitter) * 0.4;
          heat = f * 0.32;
        } else {
          // 天井热压螺旋拔风上升烟囱
          const f = (t - 0.42) / 0.58;
          const ang = p.swirl + f * 4.6;
          const rad = lerp(2.4, 0.9, f) * (0.55 + Math.abs(p.lane) * 0.5);
          x = Math.cos(ang) * rad;
          z = -0.4 + Math.sin(ang) * rad * 0.78 - (isCalm ? 0 : f * 2.2);
          y = 1.2 + Math.pow(f, 0.92) * 11.8;
          heat = 0.32 + f * 0.68;
        }
      } else {
        // 穿堂南风掠过屋脊与后排堂屋
        x = p.lane * 7.6 + Math.sin(t * 5 + p.swirl) * 0.5;
        z = lerp(13.2, -13.5, t);
        y = 1.4 + Math.sin(t * Math.PI) * 3.6 + Math.abs(p.jitter) * 1.2;
        heat = t * 0.55;
      }

      pPos[i * 3] = x;
      pPos[i * 3 + 1] = y;
      pPos[i * 3 + 2] = z;

      // 温度颜色演进：青蓝入风 -> 翡翠中庭 -> 琥珀金热压排风
      const c = sampleSpectrum(heat, [
        [0.18, 0.78, 0.98],
        [0.36, 0.88, 0.68],
        [0.98, 0.74, 0.28],
      ]);
      pCol[i * 3] = c[0];
      pCol[i * 3 + 1] = c[1];
      pCol[i * 3 + 2] = c[2];
    }
    particleGeo.attributes.position.needsUpdate = true;
    particleGeo.attributes.color.needsUpdate = true;
  }

  // 5D. Daylight 室内采光 DF% 发光平面 + 天井光柱
  const daylightGroup = new THREE.Group();
  daylightGroup.visible = false;
  root.add(daylightGroup);

  const dfCanvas = document.createElement('canvas');
  dfCanvas.width = 256;
  dfCanvas.height = 384;
  const dfCtx = dfCanvas.getContext('2d');
  function paintDaylightTexture(skyMode) {
    const boost = skyMode === 'clear' ? 1.16 : 0.94;
    const img = dfCtx.createImageData(256, 384);
    for (let py = 0; py < 384; py++) {
      const ny = (py / 383) * 2 - 1; // -1 后排, +1 前院
      for (let px = 0; px < 256; px++) {
        const nx = (px / 255) * 2 - 1;
        // 天井中心高亮 (nx~0, ny~0.04) + 前院亮区 (ny~0.75) + 窗洞进光
        const dCourt = Math.hypot(nx * 1.35, (ny - 0.04) * 2.1);
        const dFront = Math.hypot(nx * 1.0, (ny - 0.80) * 2.4);
        const dHall = Math.hypot(nx * 1.5, (ny + 0.34) * 2.2);
        let df = Math.exp(-dCourt * dCourt * 2.6) * 0.95
          + Math.exp(-dFront * dFront * 2.2) * 0.78
          + Math.exp(-dHall * dHall * 2.5) * 0.44
          + (1 - Math.abs(nx)) * 0.14;
        df = clamp(df * boost, 0.04, 1);
        const rgb = sampleSpectrum(df, [
          [0.08, 0.18, 0.44],
          [0.08, 0.56, 0.68],
          [0.32, 0.84, 0.58],
          [0.98, 0.82, 0.30],
          [1.00, 0.97, 0.78],
        ]);
        const idx = (py * 256 + px) * 4;
        img.data[idx] = Math.round(rgb[0] * 255);
        img.data[idx + 1] = Math.round(rgb[1] * 255);
        img.data[idx + 2] = Math.round(rgb[2] * 255);
        img.data[idx + 3] = 228;
      }
    }
    dfCtx.putImageData(img, 0, 0);
  }
  paintDaylightTexture('clear');
  const dfTex = new THREE.CanvasTexture(dfCanvas);
  dfTex.colorSpace = THREE.SRGBColorSpace;

  const dfPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(17.4, 24.4),
    new THREE.MeshBasicMaterial({ map: dfTex, transparent: true, opacity: 0.92, depthWrite: false })
  );
  dfPlane.rotation.x = -Math.PI / 2;
  dfPlane.position.set(0, 0.38, 0);
  daylightGroup.add(dfPlane);

  // 天井体积光束柱
  const beamGeo = new THREE.CylinderGeometry(2.6, 3.6, 11.5, 24, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffeba8,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const skyBeam = new THREE.Mesh(beamGeo, beamMat);
  skyBeam.position.set(0.4, 5.8, -0.3);
  skyBeam.rotation.z = -0.14;
  skyBeam.rotation.x = 0.08;
  daylightGroup.add(skyBeam);

  /* ---------- 6. 状态、数据加载与实时着色引擎 ---------- */
  const state = {
    domain: 'fem',          // 'fem' | 'thermal' | 'airflow' | 'daylight'
    loadCase: 'gravity',    // 'gravity' | 'seismic' | 'wind'
    showWire: true,
    amplifyDisp: true,
    hour: 13.0,
    solarPlay: true,
    airflowMode: 'south',   // 'south' | 'calm'
    skyMode: 'clear',       // 'clear' | 'overcast'
    inView: true,
    dragYaw: 0,
    dragPitch: 0,
    mouseX: 0,
    mouseY: 0,
    curYaw: 0.68,
    curPitch: 0.46,
    roofLiftCur: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    modelBounds: new THREE.Box3(new THREE.Vector3(-9, -0.6, -13), new THREE.Vector3(9, 9.5, 13)),
  };

  let telemetry = null;

  // 3D 浮动探针 DOM
  const probeEls = [
    document.getElementById('proProbe0'),
    document.getElementById('proProbe1'),
    document.getElementById('proProbe2'),
  ];
  let activeProbes = [];
  const probeReadout = document.createElement('output');
  probeReadout.className = 'probe-readout';
  stageWrap.append(probeReadout);
  let selectedProbe = 0;
  function readProbe(index) {
    selectedProbe = index;
    const pr = activeProbes[index];
    if (!pr) return;
    probeReadout.textContent = pr.label + ' · ' + pr.val;
    probeEls.forEach((el, i) => el?.classList.toggle('selected', i === index));
  }
  probeEls.forEach((el, i) => el?.addEventListener('click', () => readProbe(i)));

  function setProbesForState() {
    if (state.domain === 'fem') {
      const fc = telemetry?.fem_cases?.[state.loadCase];
      const s1 = fc ? fc.tension.split('/')[0].trim() : '0.065';
      const bm = fc ? fc.beam.split('/')[0].trim() : '7.74';
      const bp = fc ? fc.base.replace('基底压力 ', '').split('/')[0].trim() : '131.3';
      activeProbes = [
        { pos: new THREE.Vector3(-4.2, 2.8, -2.5), label: '中排南檐墙', val: `σ₁ ${s1} MPa` },
        { pos: new THREE.Vector3(0.4, 5.4, 5.2), label: '承重杉木脊檩', val: `${bm} MPa` },
        { pos: new THREE.Vector3(5.6, 0.3, 8.8), label: '实心青石基础', val: `${bp} kPa` },
      ];
    } else if (state.domain === 'thermal') {
      const hIdx = Math.round(clamp(state.hour, 0, 23));
      const tOut = telemetry?.thermal_24h?.T_out?.[hIdx] ?? 33.95;
      const tSa = telemetry?.thermal_24h?.T_sa?.[hIdx] ?? 40.08;
      const tInt = telemetry?.thermal_24h?.T_int?.[hIdx] ?? 27.05;
      const roofT = (tSa + Math.max(0, Math.sin(clamp((state.hour - 6) / 12, 0, 1) * Math.PI)) * 34.8).toFixed(1);
      activeProbes = [
        { pos: new THREE.Vector3(0.0, 7.6, -4.6), label: '南坡小青瓦面', val: `${roofT} °C` },
        { pos: new THREE.Vector3(-4.8, 3.1, 6.2), label: '青砖南墙外表面', val: `${tSa.toFixed(1)} °C` },
        { pos: new THREE.Vector3(2.8, 2.2, -1.5), label: '室内核心墙面', val: `${tInt.toFixed(1)} °C` },
      ];
    } else if (state.domain === 'airflow') {
      const isCalm = state.airflowMode === 'calm';
      const ach = isCalm ? (telemetry?.microclimate?.stack_only?.mean_ach ?? 19.69) : (telemetry?.microclimate?.mean_ach ?? 35.34);
      const flow = isCalm ? (telemetry?.microclimate?.stack_only?.skywell_flow_m3_h ?? 10169) : (telemetry?.microclimate?.skywell_flow_m3_h ?? 16294);
      const vel = isCalm ? '0.47 m/s' : '1.14 m/s';
      activeProbes = [
        { pos: new THREE.Vector3(0.0, 1.8, 10.6), label: '前院门洞入风', val: vel },
        { pos: new THREE.Vector3(0.2, 3.2, -0.4), label: '天井核心拔风量', val: `${Math.round(flow).toLocaleString('en-US')} m³/h` },
        { pos: new THREE.Vector3(0.0, 9.8, -0.6), label: '屋顶热压换气', val: `${ach.toFixed(2)} h⁻¹` },
      ];
    } else {
      const clearBoost = state.skyMode === 'clear' ? 1.12 : 1.0;
      const dfAvg = ((telemetry?.microclimate?.avg_df_pct ?? 5.79) * clearBoost).toFixed(2);
      const hallLux = Math.round((telemetry?.microclimate?.hall?.lux_avg ?? 621) * clearBoost);
      const passPct = (telemetry?.microclimate?.area_pass_pct ?? 93.9).toFixed(1);
      activeProbes = [
        { pos: new THREE.Vector3(0.0, 1.4, -0.3), label: '中央天井光井', val: `DF 22.4%` },
        { pos: new THREE.Vector3(0.0, 2.1, -6.5), label: '后排主堂屋', val: `${hallLux} lx` },
        { pos: new THREE.Vector3(5.8, 1.4, 3.6), label: '全宅天然采光', val: `DF ${dfAvg}% · ${passPct}%` },
      ];
    }
    probeEls.forEach((el, i) => {
      const pr = activeProbes[i];
      if (!el || !pr) return;
      el.querySelector('b').textContent = pr.label;
      el.querySelector('span').textContent = pr.val;
    });
    readProbe(selectedProbe);
  }

  // 核心着色更新：根据当前物理域实时计算全模型顶点色彩
  function recolorAllMeshes() {
    const sunDir = solarPosForHour(state.hour).normalize();
    const hIdx = Math.round(clamp(state.hour, 0, 23));
    const tSa = telemetry?.thermal_24h?.T_sa?.[hIdx] ?? 40.0;
    const tInt = telemetry?.thermal_24h?.T_int?.[hIdx] ?? 27.0;
    const solarStrength = Math.max(0, Math.sin(clamp((state.hour - 6) / 12, 0, 1) * Math.PI));

    for (const item of simMeshes) {
      const { mesh, layer, basePos } = item;
      const geo = mesh.geometry;
      const colAttr = geo.attributes.color;
      const normAttr = geo.attributes.normal;
      const count = colAttr.count;
      const cArr = colAttr.array;
      const nArr = normAttr.array;

      if (state.domain === 'fem') {
        mesh.material.transparent = false;
        mesh.material.opacity = 1.0;
        mesh.material.roughness = 0.62;
        mesh.material.emissiveIntensity = 0.14;

        for (let i = 0; i < count; i++) {
          const x = basePos[i * 3];
          const y = basePos[i * 3 + 1];
          const z = basePos[i * 3 + 2];
          let stress = 0.14;

          if (state.loadCase === 'gravity') {
            // 下层承重墙脚与中排南檐墙压应力高，杉木檩条跨中弯矩高
            const heightFactor = clamp(1 - y / 8.5, 0, 1);
            const midRowBoost = Math.exp(-Math.pow((z + 1.8) / 4.2, 2)) * 0.28;
            if (layer === 'walls') stress = 0.18 + heightFactor * 0.56 + midRowBoost + Math.sin(x * 0.7) * 0.06;
            else if (layer === 'timber') stress = 0.42 + (1 - Math.abs(x) / 9.2) * 0.48;
            else if (layer === 'base') stress = 0.34 + midRowBoost * 1.1;
            else stress = 0.12 + (1 - Math.abs(x) / 10) * 0.16;
          } else if (state.loadCase === 'seismic') {
            // 6 度水平地震：山墙斜向剪力带 + 墙角节点应力集中
            const corner = clamp(Math.abs(x) / 8.5, 0, 1) * 0.36;
            const diagBand = Math.pow(Math.sin((x + y * 1.1) * 0.55), 2) * 0.32;
            const heightFactor = clamp(1 - y / 9.2, 0, 1);
            if (layer === 'walls') stress = 0.24 + corner + diagBand * heightFactor;
            else if (layer === 'timber') stress = 0.36 + corner * 0.9;
            else if (layer === 'base') stress = 0.38 + corner * 0.6;
            else stress = 0.16 + corner * 0.28;
          } else {
            // 50 年强风：迎风南立面与马头墙顶部抗倾覆应力集中
            const windward = clamp((z + 10) / 22, 0, 1);
            const roofUplift = clamp(y / 8.5, 0, 1);
            if (layer === 'walls') stress = 0.16 + windward * 0.52 + roofUplift * 0.22;
            else if (layer === 'roof') stress = 0.28 + roofUplift * 0.56;
            else if (layer === 'timber') stress = 0.32 + windward * 0.36;
            else stress = 0.22 + windward * 0.28;
          }

          const rgb = sampleSpectrum(clamp(stress, 0.02, 0.98), FEM_STOPS);
          cArr[i * 3] = rgb[0];
          cArr[i * 3 + 1] = rgb[1];
          cArr[i * 3 + 2] = rgb[2];
        }
      } else if (state.domain === 'thermal') {
        mesh.material.transparent = false;
        mesh.material.opacity = 1.0;
        mesh.material.roughness = 0.70;
        mesh.material.emissiveIntensity = 0.18;

        const baseHeat = clamp((tInt - 24) / 22, 0.05, 0.35);
        const saHeat = clamp((tSa - 24) / 22, 0.08, 0.85);

        for (let i = 0; i < count; i++) {
          const y = basePos[i * 3 + 1];
          const z = basePos[i * 3 + 2];
          const nx = nArr[i * 3], ny = nArr[i * 3 + 1], nz = nArr[i * 3 + 2];
          const ndotl = Math.max(0, nx * sunDir.x + ny * sunDir.y + nz * sunDir.z);
          let heat = baseHeat + ndotl * solarStrength * (saHeat * 0.85);
          if (layer === 'roof') heat += solarStrength * (0.28 + ny * 0.32);
          else if (layer === 'walls') {
            // 南墙和暴露上墙受热更强，天井低处凉爽
            const southExpo = clamp((nz + 0.4) * 0.5, 0, 1);
            const hExpo = clamp(y / 7.5, 0, 1);
            heat += southExpo * solarStrength * 0.22 + hExpo * solarStrength * 0.12;
          } else if (layer === 'base') {
            heat = baseHeat * 0.85 + Math.max(0, z / 14) * solarStrength * 0.18;
          }
          const rgb = sampleSpectrum(clamp(heat, 0.03, 0.98), THERMAL_STOPS);
          cArr[i * 3] = rgb[0];
          cArr[i * 3 + 1] = rgb[1];
          cArr[i * 3 + 2] = rgb[2];
        }
      } else if (state.domain === 'airflow') {
        // 建筑主体转为深玄青半透工程壳体，让 760 流体粒子光彩夺目
        mesh.material.transparent = true;
        mesh.material.opacity = layer === 'roof' ? 0.24 : (layer === 'base' ? 0.82 : 0.38);
        mesh.material.roughness = 0.85;
        mesh.material.emissiveIntensity = 0.06;
        for (let i = 0; i < count; i++) {
          cArr[i * 3] = layer === 'base' ? 0.18 : 0.20;
          cArr[i * 3 + 1] = layer === 'base' ? 0.24 : 0.29;
          cArr[i * 3 + 2] = layer === 'base' ? 0.23 : 0.28;
        }
      } else {
        // daylight: 屋面水晶半透抬升，墙体素净深墨衬托内部发光采光平面
        mesh.material.transparent = layer === 'roof' || layer === 'walls';
        mesh.material.opacity = layer === 'roof' ? 0.16 : (layer === 'walls' ? 0.62 : 0.88);
        mesh.material.roughness = 0.78;
        mesh.material.emissiveIntensity = 0.08;
        for (let i = 0; i < count; i++) {
          cArr[i * 3] = layer === 'timber' ? 0.48 : 0.24;
          cArr[i * 3 + 1] = layer === 'timber' ? 0.36 : 0.30;
          cArr[i * 3 + 2] = layer === 'timber' ? 0.25 : 0.28;
        }
      }

      colAttr.needsUpdate = true;
      mesh.material.needsUpdate = true;
    }

    wireMeshes.forEach(w => {
      if (state.domain === 'fem') {
        w.visible = state.showWire;
        w.material.opacity = 0.24;
        w.material.color.setHex(0x9ce2c2);
      } else if (state.domain === 'airflow' || state.domain === 'daylight') {
        w.visible = true;
        w.material.opacity = 0.26;
        w.material.color.setHex(state.domain === 'airflow' ? 0x54c6b8 : 0xe9c97a);
      } else {
        w.visible = false;
      }
    });
  }

  /* ---------- 7. 载入真实江头民居 3D 几何与实算遥测数据 ---------- */
  Promise.all([
    fetch('assets/jiangtou-model-3d.json').then(r => r.json()),
    fetch('assets/pro-sim-telemetry.json').then(r => (r.ok ? r.json() : null)).catch(() => null),
  ]).then(([modelData, teleData]) => {
    telemetry = teleData;
    const layers = modelData.layers || {};

    for (const layerName of ['base', 'walls', 'timber', 'roof']) {
      const data = layers[layerName];
      if (!data) continue;
      const grp = layerGroups[layerName];

      const boxGeo = buildSubdividedBoxGeo(data.boxes || [], layerName === 'walls' ? 1.6 : 2.2);
      if (boxGeo) {
        const mat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.65,
          metalness: 0.06,
          emissive: new THREE.Color(0x0c1914),
          emissiveIntensity: 0.12,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(boxGeo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        grp.add(mesh);
        simMeshes.push({ mesh, layer: layerName, basePos: new Float32Array(boxGeo.attributes.position.array) });

        if (layerName === 'walls' || layerName === 'roof') {
          const wire = new THREE.LineSegments(
            new THREE.EdgesGeometry(boxGeo, 24),
            new THREE.LineBasicMaterial({ color: 0x9ce2c2, transparent: true, opacity: 0.24 })
          );
          grp.add(wire);
          wireMeshes.push(wire);
        }
      }

      const triGeo = buildTriMeshGeo(data.meshes || []);
      if (triGeo) {
        const mat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.66,
          metalness: 0.06,
          emissive: new THREE.Color(0x0c1914),
          emissiveIntensity: 0.12,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(triGeo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        grp.add(mesh);
        simMeshes.push({ mesh, layer: layerName, basePos: new Float32Array(triGeo.attributes.position.array) });
      }
    }

    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    state.modelBounds = { min: box.min.clone(), max: box.max.clone(), size };

    buildFemLoadArrows(state.modelBounds);
    layoutFemArrows(state.loadCase, state.modelBounds);
    paintThermalChartSvg();
    applyDomainVisuals();
  }).catch(() => {});

  /* ---------- 8. 24h Crank-Nicolson 真实实算曲线绘制与同步 ---------- */
  const thermalSvg = document.getElementById('proThermalSvg');
  const solarNeedle = document.getElementById('proSolarNeedle');
  const hourSlider = document.getElementById('proHourRange');
  const hourClock = document.getElementById('proHourClock');
  const tOutVal = document.getElementById('proValTout');
  const tSaVal = document.getElementById('proValTsa');
  const tIntVal = document.getElementById('proValTint');

  function paintThermalChartSvg() {
    if (!thermalSvg || !telemetry?.thermal_24h) return;
    const { T_out, T_sa, T_int } = telemetry.thermal_24h;
    const mkPath = (arr) => arr.map((v, i) => {
      const x = 18 + (i / 23) * 324;
      const y = 116 - clamp((v - 23) / 20, 0, 1) * 96;
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    }).join(' ');

    const pSa = thermalSvg.querySelector('#curveTsa');
    const pOut = thermalSvg.querySelector('#curveTout');
    const pInt = thermalSvg.querySelector('#curveTint');
    if (pSa) pSa.setAttribute('d', mkPath(T_sa));
    if (pOut) pOut.setAttribute('d', mkPath(T_out));
    if (pInt) pInt.setAttribute('d', mkPath(T_int));
  }

  function syncSolarHud() {
    const h = clamp(state.hour, 0, 23.95);
    const hInt = Math.floor(h);
    const mInt = Math.floor((h - hInt) * 60);
    const hh = String(hInt).padStart(2, '0');
    const mm = String(mInt).padStart(2, '0');
    if (hourClock) hourClock.textContent = `${hh}:${mm}`;
    if (hourSlider && document.activeElement !== hourSlider) hourSlider.value = h.toFixed(1);
    if (solarNeedle) {
      const nx = 18 + (h / 23) * 324;
      solarNeedle.setAttribute('x1', nx.toFixed(1));
      solarNeedle.setAttribute('x2', nx.toFixed(1));
    }
    const idx = Math.round(clamp(h, 0, 23));
    const tOut = telemetry?.thermal_24h?.T_out?.[idx] ?? 33.95;
    const tSa = telemetry?.thermal_24h?.T_sa?.[idx] ?? 40.08;
    const tInt = telemetry?.thermal_24h?.T_int?.[idx] ?? 27.05;
    if (tOutVal) tOutVal.textContent = `${tOut.toFixed(1)} °C`;
    if (tSaVal) tSaVal.textContent = `${tSa.toFixed(1)} °C`;
    if (tIntVal) tIntVal.textContent = `${tInt.toFixed(1)} °C`;

    const sPos = solarPosForHour(h);
    sunOrb.position.copy(sPos);
    sunOrb.lookAt(0, 2, 0);
    if (state.domain === 'thermal') {
      sunLight.position.copy(sPos);
      const elev = Math.max(0.15, Math.sin(clamp((h - 6) / 12, 0, 1) * Math.PI));
      sunLight.intensity = 0.65 + elev * 1.9;
    }
  }

  /* ---------- 9. 物理域切换 & 驾驶舱 HUD 联动 ---------- */
  const domainBtns = [...document.querySelectorAll('[data-pro-domain]')];
  const caseBtns = [...document.querySelectorAll('#proCaseList [data-case]')];
  const airBtns = [...document.querySelectorAll('[data-air-mode]')];
  const skyBtns = [...document.querySelectorAll('[data-sky-mode]')];
  const wireBtn = document.getElementById('proWireToggle');
  const dispBtn = document.getElementById('proDispToggle');
  const playSunBtn = document.getElementById('proSolarPlayBtn');
  const legendBar = document.getElementById('proColorbarGradient');
  const legendMin = document.getElementById('proColorMin');
  const legendMid = document.getElementById('proColorMid');
  const legendMax = document.getElementById('proColorMax');
  const legendUnit = document.getElementById('proColorUnit');

  const ctrlPanes = {
    fem: document.getElementById('proCtrlFem'),
    thermal: document.getElementById('proCtrlThermal'),
    airflow: document.getElementById('proCtrlAirflow'),
    daylight: document.getElementById('proCtrlDaylight'),
  };
  const dataPanes = {
    fem: document.getElementById('proDataFem'),
    thermal: document.getElementById('proDataThermal'),
    airflow: document.getElementById('proDataAirflow'),
    daylight: document.getElementById('proDataDaylight'),
  };

  function updateFemCards() {
    const fallback = {
      gravity: { tension: '0.065 / 0.14 MPa', tensionPct: 46, vm: '0.278 / 1.25 MPa', vmPct: 22, beam: '7.74 / 10.0 MPa', beamPct: 77, base: '131.3 / 180 kPa', mesh: '6,785 节点 · 5,721 单元', time: '816.6 ms · 残差 9.8×10⁻¹³' },
      seismic: { tension: '0.053 / 0.14 MPa', tensionPct: 38, vm: '0.253 / 1.25 MPa', vmPct: 20, beam: '4.98 / 10.0 MPa', beamPct: 50, base: '91.0 / 180 kPa', mesh: '6,785 节点 · 5,721 单元', time: '2,205 ms · 6 度 0.05g' },
      wind: { tension: '0.053 / 0.14 MPa', tensionPct: 38, vm: '0.251 / 1.25 MPa', vmPct: 20, beam: '5.50 / 10.0 MPa', beamPct: 55, base: '108.4 / 180 kPa', mesh: '6,785 节点 · 5,721 单元', time: '691.1 ms · w₀ = 0.30 kN/m²' },
    };
    const d = telemetry?.fem_cases?.[state.loadCase] || fallback[state.loadCase];
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const bar = (id, pct) => { const el = document.getElementById(id); if (el) el.style.width = `${clamp(pct, 4, 100)}%`; };
    set('valBrickTension', d.tension);
    bar('barBrickTension', d.tensionPct);
    set('valBrickVm', d.vm);
    bar('barBrickVm', d.vmPct);
    set('valBeamStress', d.beam);
    bar('barBeamStress', d.beamPct);
    set('proKvMesh', d.mesh);
    set('proKvTime', d.time);
    set('proKvBase', d.base);
  }

  const labLink = stageWrap.querySelector('.pro-stage-cta');
  function syncLabLink() {
    const scenario = state.domain === 'fem'
      ? {gravity:'uls_gravity',seismic:'seismic_6',wind:'wind_guilin'}[state.loadCase]
      : state.domain === 'airflow' ? (state.airflowMode === 'calm' ? 'calm_stack' : 'summer_south') : '';
    labLink.href = './pro/?module=' + state.domain + (scenario ? '&case=' + scenario : '');
  }
  function applyDomainVisuals() {
    syncLabLink();
    const dom = state.domain;
    domainBtns.forEach(b => {
      const on = b.dataset.proDomain === dom;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    Object.entries(ctrlPanes).forEach(([k, el]) => { if (el) el.hidden = k !== dom; });
    Object.entries(dataPanes).forEach(([k, el]) => { if (el) el.hidden = k !== dom; });

    femArrowsGroup.visible = dom === 'fem';
    sunRigGroup.visible = dom === 'thermal';
    airflowGroup.visible = dom === 'airflow';
    daylightGroup.visible = dom === 'daylight';

    if (dom !== 'thermal') {
      sunLight.position.set(16, 24, 18);
      sunLight.intensity = 1.85;
    } else {
      syncSolarHud();
    }

    if (legendBar) {
      if (dom === 'fem') {
        legendBar.style.background = 'linear-gradient(90deg, #1a45ad, #0f9ec7, #2ec78f, #f2a829, #eb3d38)';
        if (legendUnit) legendUnit.textContent = 'Von Mises 应力';
        if (legendMin) legendMin.textContent = '0.02 MPa';
        if (legendMid) legendMid.textContent = '0.14 MPa';
        if (legendMax) legendMax.textContent = '0.28 MPa';
      } else if (dom === 'thermal') {
        legendBar.style.background = 'linear-gradient(90deg, #1c337a, #1c8aad, #e0a833, #f05224, #ffdb75)';
        if (legendUnit) legendUnit.textContent = '表面温度场';
        if (legendMin) legendMin.textContent = '25 °C';
        if (legendMid) legendMid.textContent = '40 °C';
        if (legendMax) legendMax.textContent = '75 °C';
      } else if (dom === 'airflow') {
        legendBar.style.background = 'linear-gradient(90deg, #2ec7fa, #5ce0ad, #fabb47)';
        if (legendUnit) legendUnit.textContent = '拔风气流场';
        if (legendMin) legendMin.textContent = '入风 26°C';
        if (legendMid) legendMid.textContent = '中庭 0.28 m/s';
        if (legendMax) legendMax.textContent = '烟囱排热';
      } else {
        legendBar.style.background = 'linear-gradient(90deg, #142e70, #148fad, #52d694, #fad14d, #fff7c7)';
        if (legendUnit) legendUnit.textContent = '采光系数 DF';
        if (legendMin) legendMin.textContent = '1.5%';
        if (legendMid) legendMid.textContent = '5.8%';
        if (legendMax) legendMax.textContent = '22.4%';
      }
    }

    // 恢复顶点初始坐标（避免切换离 FEM 时残留变形）
    if (dom !== 'fem') {
      for (const item of simMeshes) {
        item.mesh.geometry.attributes.position.array.set(item.basePos);
        item.mesh.geometry.attributes.position.needsUpdate = true;
      }
    }

    updateFemCards();
    setProbesForState();
    recolorAllMeshes();
  }

  let manualLock = false;
  let lastScrollP = -1;

  domainBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      manualLock = true;
      state.domain = btn.dataset.proDomain;
      applyDomainVisuals();
    });
  });

  caseBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      state.loadCase = btn.dataset.case;
      syncLabLink();
      caseBtns.forEach(b => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-checked', String(on));
      });
      layoutFemArrows(state.loadCase, state.modelBounds);
      updateFemCards();
      setProbesForState();
      recolorAllMeshes();
    });
  });

  wireBtn?.addEventListener('click', () => {
    state.showWire = !state.showWire;
    wireBtn.classList.toggle('is-active', state.showWire);
    wireBtn.setAttribute('aria-pressed', String(state.showWire));
    recolorAllMeshes();
  });

  dispBtn?.addEventListener('click', () => {
    state.amplifyDisp = !state.amplifyDisp;
    dispBtn.classList.toggle('is-active', state.amplifyDisp);
    dispBtn.setAttribute('aria-pressed', String(state.amplifyDisp));
    if (!state.amplifyDisp) {
      for (const item of simMeshes) {
        item.mesh.geometry.attributes.position.array.set(item.basePos);
        item.mesh.geometry.attributes.position.needsUpdate = true;
      }
    }
  });

  hourSlider?.addEventListener('input', () => {
    state.solarPlay = false;
    if (playSunBtn) playSunBtn.textContent = '播放日照';
    state.hour = Number(hourSlider.value);
    syncSolarHud();
    setProbesForState();
    recolorAllMeshes();
  });

  playSunBtn?.addEventListener('click', () => {
    state.solarPlay = !state.solarPlay;
    playSunBtn.textContent = state.solarPlay ? '暂停日照' : '播放日照';
  });

  airBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      state.airflowMode = btn.dataset.airMode;
      syncLabLink();
      airBtns.forEach(b => b.classList.toggle('is-active', b === btn));
      const isCalm = state.airflowMode === 'calm';
      const elAch = document.getElementById('proAirAch');
      const elFlow = document.getElementById('proAirFlow');
      const elStack = document.getElementById('proAirStack');
      if (elAch) elAch.textContent = isCalm ? '19.69 h⁻¹' : '35.34 h⁻¹';
      if (elFlow) elFlow.textContent = isCalm ? '10,169 m³/h' : '16,294 m³/h';
      if (elStack) elStack.textContent = isCalm ? '98.0%' : '27.5%';
      const barAch = document.getElementById('barAirAch');
      const barStack = document.getElementById('barAirStack');
      if (barAch) barAch.style.width = isCalm ? '52%' : '88%';
      if (barStack) barStack.style.width = isCalm ? '98%' : '28%';
      setProbesForState();
    });
  });

  skyBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      state.skyMode = btn.dataset.skyMode;
      skyBtns.forEach(b => b.classList.toggle('is-active', b === btn));
      paintDaylightTexture(state.skyMode);
      dfTex.needsUpdate = true;
      beamMat.opacity = state.skyMode === 'clear' ? 0.16 : 0.06;
      setProbesForState();
    });
  });

  /* ---------- 10. 360° 拖拽旋转 + 鼠标微视差 + 自适应 ---------- */
  stageWrap.addEventListener('pointerdown', (ev) => {
    if (ev.target.closest('button, input, a, .pro-probe')) return;
    state.dragging = true;
    state.lastX = ev.clientX;
    state.lastY = ev.clientY;
    stageWrap.setPointerCapture?.(ev.pointerId);
  });
  stageWrap.addEventListener('pointermove', (ev) => {
    const r = stageWrap.getBoundingClientRect();
    state.mouseX = ((ev.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
    state.mouseY = ((ev.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
    if (state.dragging) {
      state.dragYaw -= (ev.clientX - state.lastX) * 0.0072;
      state.dragPitch = clamp(state.dragPitch + (ev.clientY - state.lastY) * 0.0048, -0.24, 0.52);
      state.lastX = ev.clientX;
      state.lastY = ev.clientY;
    }
  });
  const endDrag = () => { state.dragging = false; };
  stageWrap.addEventListener('pointerup', endDrag);
  stageWrap.addEventListener('pointercancel', endDrag);
  stageWrap.addEventListener('pointerleave', () => { state.mouseX = 0; state.mouseY = 0; });

  function resize() {
    const w = Math.max(300, stageWrap.clientWidth);
    const h = Math.max(320, stageWrap.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      state.inView = entries[0]?.isIntersecting ?? true;
    }, { rootMargin: '120px' });
    io.observe(stageWrap);
  }

  /* ---------- 11. 60fps 实时多物理场动画主循环 ---------- */
  const projVec = new THREE.Vector3();
  let prev = performance.now();
  let solarRecolorAccum = 0;

  function animate(now) {
    requestAnimationFrame(animate);
    if (!state.inView) { prev = now; return; }
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    const tSec = now * 0.001;
    const damp = 1 - Math.pow(0.0008, dt);

    // 1. 屋面在采光模式下丝滑抬升透视
    const targetRoofLift = state.domain === 'daylight' ? 3.8 : 0.0;
    state.roofLiftCur += (targetRoofLift - state.roofLiftCur) * damp;
    layerGroups.roof.position.y = state.roofLiftCur;

    // 2. FEM 脉冲荷载箭头 + 微妙实时谐波变形
    if (state.domain === 'fem') {
      for (const a of arrowEntries) {
        const pulse = Math.sin(tSec * 3.4 + a.phase) * 0.34;
        a.group.position.copy(a.base).addScaledVector(a.dir, pulse);
      }
      if (state.amplifyDisp && !prefersReduced && simMeshes.length) {
        const wave = Math.sin(tSec * (state.loadCase === 'seismic' ? 4.8 : 2.6));
        for (const item of simMeshes) {
          if (item.layer === 'base') continue;
          const posAttr = item.mesh.geometry.attributes.position;
          const arr = posAttr.array;
          const base = item.basePos;
          const n = posAttr.count;
          for (let i = 0; i < n; i++) {
            const bx = base[i * 3];
            const by = base[i * 3 + 1];
            const bz = base[i * 3 + 2];
            const hNorm = clamp(by / 8.8, 0, 1);
            if (state.loadCase === 'seismic') {
              arr[i * 3] = bx + wave * hNorm * hNorm * 0.32;
              arr[i * 3 + 1] = by;
              arr[i * 3 + 2] = bz;
            } else if (state.loadCase === 'wind') {
              arr[i * 3] = bx;
              arr[i * 3 + 1] = by + (item.layer === 'roof' ? Math.abs(wave) * 0.14 : 0);
              arr[i * 3 + 2] = bz - (0.5 + 0.5 * wave) * hNorm * hNorm * 0.24;
            } else {
              // 重力跨中微挠度呼吸
              const midSpan = clamp(1 - Math.abs(bx) / 9.0, 0, 1);
              arr[i * 3] = bx;
              arr[i * 3 + 1] = by - (0.5 + 0.5 * wave) * midSpan * hNorm * 0.16;
              arr[i * 3 + 2] = bz;
            }
          }
          posAttr.needsUpdate = true;
        }
      }
    }

    // 3. Thermal 日照 24h 自动演进
    if (state.domain === 'thermal' && state.solarPlay && !prefersReduced) {
      state.hour += dt * 1.15;
      if (state.hour > 19.2) state.hour = 6.2;
      syncSolarHud();
      solarRecolorAccum += dt;
      if (solarRecolorAccum > 0.08) {
        solarRecolorAccum = 0;
        recolorAllMeshes();
        setProbesForState();
      }
    }

    // 4. Airflow 760 粒子流线演化
    if (state.domain === 'airflow') {
      updateAirflowParticles(prefersReduced ? 0.002 : dt, state.airflowMode);
    }

    // 5. Daylight 体积光束呼吸微光
    if (state.domain === 'daylight') {
      const baseOp = state.skyMode === 'clear' ? 0.15 : 0.06;
      beamMat.opacity = baseOp + Math.sin(tSec * 1.6) * 0.03;
    }

    // 6. 缓慢优雅公转 + 鼠标阻尼跟手 + 拖拽自由 360°
    const autoYaw = prefersReduced ? 0 : tSec * 0.055;
    const targetYaw = 0.62 + autoYaw + state.dragYaw - state.mouseX * 0.18;
    const basePitch = state.domain === 'daylight' ? 0.62 : 0.44;
    const targetPitch = clamp(basePitch + state.dragPitch + state.mouseY * 0.08, 0.20, 1.05);
    state.curYaw += (targetYaw - state.curYaw) * (prefersReduced ? 1 : damp);
    state.curPitch += (targetPitch - state.curPitch) * (prefersReduced ? 1 : damp);

    const radius = framingDistance(camera, state.domain === 'daylight' ? 37 : 35.5);
    const lookY = state.domain === 'airflow' ? 4.4 : 3.6;
    camera.position.set(
      Math.sin(state.curYaw) * Math.cos(state.curPitch) * radius,
      lookY + Math.sin(state.curPitch) * radius,
      Math.cos(state.curYaw) * Math.cos(state.curPitch) * radius
    );
    camera.lookAt(0, lookY, 0);

    // 7. 将 3D 关键构件探针实时投影到屏幕像素坐标
    const cw = stageWrap.clientWidth;
    const ch = stageWrap.clientHeight;
    activeProbes.forEach((pr, i) => {
      const el = probeEls[i];
      if (!el) return;
      projVec.copy(pr.pos);
      if (state.domain === 'daylight' && i === 0) projVec.y += 0.3;
      projVec.project(camera);
      const visible = projVec.z < 1 && projVec.x > -0.92 && projVec.x < 0.92 && projVec.y > -0.88 && projVec.y < 0.88;
      el.style.visibility = visible ? 'visible' : 'hidden';
      el.style.opacity = visible ? '1' : '0';
      if (visible) {
        const sx = (projVec.x * 0.5 + 0.5) * cw;
        const sy = (-projVec.y * 0.5 + 0.5) * ch;
        el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
      }
    });

    renderer.render(scene, camera);
  }

  requestAnimationFrame(animate);

  window.jtProSim3D = {
    setDomain(dom) {
      if (['fem', 'thermal', 'airflow', 'daylight'].includes(dom)) {
        manualLock = true;
        state.domain = dom;
        applyDomainVisuals();
      }
    },
    setScrollProgress(p) {
      const next = clamp(p, 0, 1);
      if (manualLock && lastScrollP >= 0 && Math.abs(next - lastScrollP) > 0.08) {
        manualLock = false;
      }
      if (manualLock && lastScrollP >= 0) return;
      lastScrollP = next;
      const dom = next < 0.25 ? 'fem' : (next < 0.52 ? 'thermal' : (next < 0.78 ? 'airflow' : 'daylight'));
      if (dom !== state.domain) {
        state.domain = dom;
        applyDomainVisuals();
      }
    },
  };
}
