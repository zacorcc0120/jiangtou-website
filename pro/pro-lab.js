import { loadData, lookup } from './catalog.js';
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';

const $ = sel => document.querySelector(sel);

const state = {
  activeMod: 'fem', // 'fem' | 'thermal' | 'airflow'
  handoff: null,
  femData: null,
  thermalData: null,
  airflowData: null,
  field: 'von_mises_mpa',
  scope: 'walls', // 'walls' | 'all' | 'beams'
  colormap: 'ansys',
  deformScale: 25,
  showMesh: true,
  showGhost: true,
  stepped: true,
  // Thermal module state
  thField: 'surface_temp_c',
  thScope: 'all', // 'all' | 'envelope' | 'ground'
  thColormap: 'thermal',
  thShowIso: true,
  thShowMesh: false,
  thShowSun: true,
  thStepped: false,
  // Airflow module state
  afField: 'velocity_m_s',
  afColormap: 'turbo',
  afShowHoriz: true,
  afShowVert: true,
  afShowStream: true,
  afShowGhost: true,
  afStepped: false,
  afParticles: [],
  // Daylight module state
  daylightData: null,
  dlField: 'df_pct',
  dlLevel: 'all', // 'all' | 'ground' | 'upper'
  dlColormap: 'turbo',
  dlShowMesh: false,
  dlShowGhost: true,
  dlStepped: false,
  // Real full architectural shell overlay ('clay' | 'glass' | 'wire')
  shellMode: 'glass',
  fullArchSpec: null,
  _loadingArchSpec: false,
  // Step 5: A/B Baseline Comparison & B-A Diff Contour
  baselines: { fem: null, thermal: null, airflow: null, daylight: null },
  diffMode: false,
  customRange: null,
  center: new THREE.Vector3(9, 2, -9),
  radius: 18,
  pickables: [],
};

// Coordinate transform matching Jiangtou architectural convention: (x, y, z) -> Three.js (x, z, -y)
const toWorld = (x, y, z) => [x, z, -y];

// ---------------------------------------------------------------------------
// 1. Engineering Colormaps (ANSYS Classic Rainbow, Turbo, Viridis, Thermal)
// ---------------------------------------------------------------------------

const COLORMAPS = {
  ansys: [
    [0.00, [0.00, 0.00, 0.92]],
    [0.14, [0.00, 0.45, 1.00]],
    [0.28, [0.00, 0.85, 0.92]],
    [0.42, [0.00, 0.90, 0.45]],
    [0.56, [0.40, 0.95, 0.05]],
    [0.70, [0.95, 0.94, 0.00]],
    [0.85, [1.00, 0.48, 0.00]],
    [1.00, [0.95, 0.05, 0.05]],
  ],
  turbo: [
    [0.00, [0.19, 0.07, 0.23]],
    [0.20, [0.16, 0.46, 0.92]],
    [0.40, [0.10, 0.84, 0.72]],
    [0.60, [0.65, 0.96, 0.22]],
    [0.80, [0.99, 0.56, 0.14]],
    [1.00, [0.48, 0.02, 0.01]],
  ],
  viridis: [
    [0.00, [0.27, 0.00, 0.33]],
    [0.25, [0.23, 0.32, 0.55]],
    [0.50, [0.13, 0.57, 0.55]],
    [0.75, [0.37, 0.79, 0.38]],
    [1.00, [0.99, 0.91, 0.15]],
  ],
  thermal: [
    [0.00, [0.08, 0.04, 0.22]],
    [0.28, [0.46, 0.07, 0.48]],
    [0.56, [0.85, 0.24, 0.22]],
    [0.82, [0.99, 0.65, 0.08]],
    [1.00, [1.00, 0.98, 0.72]],
  ],
  bwr: [
    [0.00, [0.04, 0.30, 0.85]],
    [0.25, [0.22, 0.68, 0.96]],
    [0.50, [0.92, 0.95, 0.98]],
    [0.75, [0.98, 0.56, 0.22]],
    [1.00, [0.86, 0.12, 0.14]],
  ],
};

function sampleColor(t, mapName = 'ansys', stepped = true) {
  let u = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  if (stepped) {
    const bands = 9;
    u = Math.min(1, Math.floor(u * bands) / (bands - 1));
  }
  const stops = COLORMAPS[mapName] || COLORMAPS.ansys;
  for (let i = 0; i < stops.length - 1; i++) {
    const [p0, c0] = stops[i];
    const [p1, c1] = stops[i + 1];
    if (u <= p1) {
      const f = (u - p0) / Math.max(p1 - p0, 1e-6);
      return [
        c0[0] + (c1[0] - c0[0]) * f,
        c0[1] + (c1[1] - c0[1]) * f,
        c0[2] + (c1[2] - c0[2]) * f,
      ];
    }
  }
  return stops[stops.length - 1][1];
}

// ---------------------------------------------------------------------------
// 2. Three.js CAE Scene Setup
// ---------------------------------------------------------------------------

const host = $('#proCanvasHost');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(host.clientWidth || 900, host.clientHeight || 600);
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, (host.clientWidth || 900) / (host.clientHeight || 600), 0.1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.495;

scene.add(new THREE.AmbientLight(0xdce8f5, 0.88));
const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.55);
dirLight1.position.set(22, 34, 18);
scene.add(dirLight1);
const dirLight2 = new THREE.DirectionalLight(0x88b8e8, 0.3);
dirLight2.position.set(-20, 14, -22);
scene.add(dirLight2);

const gridHelper = new THREE.GridHelper(60, 60, 0x263547, 0x18222e);
gridHelper.position.y = -0.02;
scene.add(gridHelper);

const femGroup = new THREE.Group();
const meshLineGroup = new THREE.Group();
const ghostGroup = new THREE.Group();
const markerGroup = new THREE.Group();
scene.add(femGroup, meshLineGroup, ghostGroup, markerGroup);

function clearGroup(g) {
  while (g.children.length) {
    const ch = g.children[g.children.length - 1];
    g.remove(ch);
    ch.geometry?.dispose?.();
    if (Array.isArray(ch.material)) ch.material.forEach(m => m.dispose?.());
    else ch.material?.dispose?.();
  }
}

/* ---------- 还原工作台完整三维古宅建筑外壳（白模 / 半透外壳 / 线框） ---------- */
function renderArchitecturalShell(ghostBoxesFallback, opts = {}) {
  ghostGroup.visible = false;
  const mode = state.shellMode || 'glass';
  const spec = state.fullArchSpec;
  const shellKey = mode + ':' + Boolean(opts.skipRoof);
  ghostGroup.visible = true;
  if (spec && ghostGroup.userData.key === shellKey) return;
  clearGroup(ghostGroup);
  ghostGroup.userData.key = spec ? shellKey : '';
  if (!spec) {

    // Fallback crisp wireframe until full spec arrives (~1s)
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x7ea4c4, transparent: true, opacity: 0.22 });
    for (const bd of ghostBoxesFallback || []) {
      const [x0, x1, y0, y1, z0, z1] = bd;
      const bGeo = new THREE.BoxGeometry(Math.max(0.05, x1 - x0), Math.max(0.05, z1 - z0), Math.max(0.05, y1 - y0));
      const edges = new THREE.EdgesGeometry(bGeo);
      bGeo.dispose();
      const line = new THREE.LineSegments(edges, edgeMat);
      const c = toWorld(0.5 * (x0 + x1), 0.5 * (y0 + y1), 0.5 * (z0 + z1));
      line.position.set(c[0], c[1], c[2]);
      ghostGroup.add(line);
    }
    return;
  }

  const skipRoof = Boolean(opts.skipRoof);
  const isClay = mode === 'clay';
  const isGlass = mode === 'glass';
  const isWire = mode === 'wire';

  const makeMat = (hex, op) => isClay
    ? new THREE.MeshStandardMaterial({ color: hex, roughness: 0.78, metalness: 0.04, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({
        color: hex, roughness: 0.42, metalness: 0.06,
        transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide,
      });

  const matWall  = makeMat(isClay ? 0xd9e0e6 : 0x9ec5e6, 0.16);
  const matRoof  = makeMat(isClay ? 0x6b7c8e : 0x7aa4c7, 0.22);
  const matWood  = makeMat(isClay ? 0xb89c7d : 0xd4b28a, 0.28);
  const matStone = makeMat(isClay ? 0x9aa6b2 : 0x8ea4b8, 0.20);
  const edgeMat  = new THREE.LineBasicMaterial({
    color: isClay ? 0x26323d : 0x8bc3e8,
    transparent: true,
    opacity: isWire ? 0.30 : (isClay ? 0.18 : 0.24),
  });

  const pickMat = (cat) => {
    const s = String(cat || '');
    if (s.includes('屋') || s.includes('瓦') || s.includes('脊') || s.includes('压顶')) return matRoof;
    if (s.includes('木') || s.includes('门') || s.includes('窗') || s.includes('柱') || s.includes('梁') || s.includes('檩') || s.includes('椽')) return matWood;
    if (s.includes('石') || s.includes('台基') || s.includes('台阶') || s.includes('铺地') || s.includes('明沟')) return matStone;
    return matWall;
  };
  const isSkipCat = (cat) => {
    const s = String(cat || '');
    if (s === '瓦片' || s === '功能分区') return true;
    if (skipRoof && (s === '屋顶' || s === '屋面瓦垄' || s === '主坡瓦垄' || s === '椽条')) return true;
    return false;
  };

  // 1. Real architectural boxes (walls, horse-head gables, plinths, columns, beams, courtyard drains)
  for (const b of spec.boxes || []) {
    if (isSkipCat(b.category) || !Array.isArray(b.bounds) || b.bounds.length !== 6) continue;
    const [x0, x1, y0, y1, z0, z1] = b.bounds;
    const sx = Math.max(0.02, x1 - x0);
    const sy = Math.max(0.02, z1 - z0);
    const sz = Math.max(0.02, y1 - y0);
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    const c = toWorld(0.5 * (x0 + x1), 0.5 * (y0 + y1), 0.5 * (z0 + z1));
    if (!isWire) {
      const m = new THREE.Mesh(geo, pickMat(b.category));
      m.position.set(c[0], c[1], c[2]);
      ghostGroup.add(m);
    }
    if (isWire || sx * sy * sz > 0.08) {
      const eGeo = new THREE.EdgesGeometry(geo);
      const ln = new THREE.LineSegments(eGeo, edgeMat);
      ln.position.set(c[0], c[1], c[2]);
      ghostGroup.add(ln);
    }
    if (isWire) geo.dispose();
  }

  // 2. Real architectural meshes (pitched roofs, gables, forecourt gate, window lattices, pierced brick walls, moon gates)
  for (const m of spec.meshes || []) {
    if (isSkipCat(m.category)) continue;
    const verts = m.vertices;
    const faces = m.faces;
    if (!Array.isArray(verts) || !Array.isArray(faces) || !verts.length || !faces.length) continue;
    if (verts.length > 18000) continue; // Keep 60 FPS fluid
    const pos = [];
    for (const f of faces) {
      if (!Array.isArray(f) || f.length < 3) continue;
      for (let k = 1; k + 1 < f.length; k++) {
        const va = verts[f[0]], vb = verts[f[k]], vc = verts[f[k + 1]];
        if (!va || !vb || !vc) continue;
        const pa = toWorld(va[0], va[1], va[2]);
        const pb = toWorld(vb[0], vb[1], vb[2]);
        const pc = toWorld(vc[0], vc[1], vc[2]);
        pos.push(pa[0], pa[1], pa[2], pb[0], pb[1], pb[2], pc[0], pc[1], pc[2]);
      }
    }
    if (!pos.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    if (!isWire) {
      ghostGroup.add(new THREE.Mesh(geo, pickMat(m.category)));
    }
    if (isWire || faces.length < 180) {
      const eGeo = new THREE.EdgesGeometry(geo, 28);
      ghostGroup.add(new THREE.LineSegments(eGeo, edgeMat));
    }
    if (isWire) geo.dispose();
  }
  // Bake static architectural pieces into one draw per material. Keep
  // interactive result meshes separate, so ray picking still resolves IDs.
  const batches = new Map();
  for (const child of ghostGroup.children.slice()) {
    const mat = child.material;
    if (!batches.has(mat)) batches.set(mat, []);
    const positions = batches.get(mat);
    const geom = child.geometry;
    const attr = geom.attributes.position;
    for (let i = 0; i < (geom.index?.count ?? attr.count); i++) {
      const j = geom.index ? geom.index.getX(i) : i;
      positions.push(attr.getX(j) + child.position.x, attr.getY(j) + child.position.y, attr.getZ(j) + child.position.z);
    }
    ghostGroup.remove(child);
    geom.dispose();
  }
  for (const [mat, positions] of batches) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (mat === edgeMat) ghostGroup.add(new THREE.LineSegments(geometry, mat));
    else {
      geometry.computeVertexNormals();
      ghostGroup.add(new THREE.Mesh(geometry, mat));
    }
  }
}

document.querySelectorAll('#proShellSeg button[data-shell]').forEach(btn => {
  btn.addEventListener('click', () => {
    state.shellMode = btn.dataset.shell || 'glass';
    document.querySelectorAll('#proShellSeg button[data-shell]').forEach(b => {
      const act = b === btn;
      b.dataset.active = act ? 'true' : 'false';
      b.style.background = act ? 'rgba(56,189,248,.22)' : '';
      b.style.color = act ? '#e0f2fe' : '';
    });
    if (state.activeMod === 'fem' && state.femData) rebuildFemScene();
    else if (state.activeMod === 'thermal' && state.thermalData) rebuildThermalScene();
    else if (state.activeMod === 'airflow' && state.airflowData) rebuildAirflowScene();
    else if (state.activeMod === 'daylight' && state.daylightData) rebuildDaylightScene();
  });
});

function setCameraPreset(preset = 'iso') {
  const c = state.center;
  const r = Math.max(20, state.radius) * Math.max(1.37, 1.65 / camera.aspect);
  controls.target.copy(c);
  if (preset === 'front') {
    camera.position.set(c.x, c.y + r * 0.25, c.z + r * 1.45);
  } else if (preset === 'side') {
    camera.position.set(c.x - r * 1.45, c.y + r * 0.3, c.z);
  } else if (preset === 'top') {
    camera.position.set(c.x, c.y + r * 1.85, c.z + 0.01);
  } else {
    camera.position.set(c.x + r * 0.92, c.y + r * 0.78, c.z + r * 1.02);
  }
  controls.update();
}

new ResizeObserver(() => {
  const oldAspect = camera.aspect;
  const w = host.clientWidth || 800;
  const h = host.clientHeight || 500;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  if (Math.abs(camera.aspect - oldAspect) > 0.08) setCameraPreset();
}).observe(host);

const _afUp = new THREE.Vector3(0, 1, 0);
const _afTan = new THREE.Vector3();
let _lastTs = performance.now();
(function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.001, ((now || performance.now()) - _lastTs) / 1000));
  _lastTs = now || performance.now();
  if (state.activeMod === 'airflow' && state.afParticles.length) {
    for (const p of state.afParticles) {
      p.t = (p.t + dt * p.speed) % 1;
      const pos = p.curve.getPointAt(p.t);
      p.curve.getTangentAt(p.t, _afTan).normalize();
      p.mesh.position.copy(pos);
      p.mesh.quaternion.setFromUnitVectors(_afUp, _afTan);
    }
  }
  controls.update();
  if (!document.hidden && !renderer.getContext().isContextLost() && getComputedStyle(host).visibility !== 'hidden') renderer.render(scene, camera);
})();

// ---------------------------------------------------------------------------
// 3. Field Scaling & Colorbar Rendering
// ---------------------------------------------------------------------------

function computeActiveRange() {
  if (state.customRange) return state.customRange;
  const d = state.femData;
  if (!d) return { min: 0, max: 1, unit: '', label: '', invert: false };
  const f = state.field;
  const invert = f === 'safety_factor';
  const meta = d.field_ranges?.[f] || { min: 0, max: 1, unit: '', label: f };
  const vals = [];
  if (state.scope === 'walls' || state.scope === 'all') {
    for (const w of d.walls || []) {
      for (const v of w.fields?.[f] || []) vals.push(v);
    }
  }
  if (state.scope === 'beams' || state.scope === 'all') {
    for (const b of d.beams || []) {
      for (const v of b.fields?.[f] || []) vals.push(v);
    }
  }
  if (!vals.length) return { min: meta.min, max: meta.max, unit: meta.unit, label: meta.label, invert };
  let mn = Math.min(...vals);
  let mx = Math.max(...vals);
  if (f === 'safety_factor') {
    mn = Math.max(0.2, Math.min(mn, 1.0));
    mx = Math.min(5.0, Math.max(mx, 3.0));
  } else if (f === 'von_mises_mpa' || f === 'disp_mm') {
    mn = 0;
  }
  if (mx - mn < 1e-5) mx = mn + 0.1;
  return { min: mn, max: mx, unit: meta.unit, label: meta.label, invert };
}

function renderColorbar(range) {
  const canvas = $('#cbCanvas');
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  for (let y = 0; y < h; y++) {
    const frac = 1 - y / (h - 1); // top = max
    const t = range.invert ? (1 - frac) : frac;
    const [r, g, b] = sampleColor(t, state.colormap, state.stepped);
    ctx.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
    ctx.fillRect(0, y, w, 1);
  }
  $('#cbTitle').textContent = `${range.label} (${range.unit})`;
  const ticksEl = $('#cbTicks');
  ticksEl.innerHTML = '';
  const nTicks = 6;
  const prec = range.max < 1 ? 3 : (range.max < 10 ? 2 : 1);
  for (let i = 0; i < nTicks; i++) {
    const val = range.max - (range.max - range.min) * (i / (nTicks - 1));
    const span = document.createElement('span');
    span.textContent = val.toFixed(prec);
    ticksEl.appendChild(span);
  }
  $('#cbMeta').textContent = `MAX ${range.max.toFixed(prec)} · MIN ${range.min.toFixed(prec)}`;
}

function valueToNorm(v, range) {
  const raw = (v - range.min) / Math.max(range.max - range.min, 1e-6);
  const clamped = Math.max(0, Math.min(1, raw));
  return range.invert ? (1 - clamped) : clamped;
}

// ---------------------------------------------------------------------------
// 4. Build ANSYS 3D Contour Meshes (Q4 Extruded Walls + Segmented Timber Beams)
// ---------------------------------------------------------------------------

function rebuildFemScene() {
  if (state.diffMode && !state.customRange) return renderActiveSceneWithDiffSupport();
  clearGroup(femGroup);
  clearGroup(meshLineGroup);
  ghostGroup.visible = false;
  clearGroup(markerGroup);
  state.pickables = [];

  const d = state.femData;
  if (!d) return;

  const range = computeActiveRange();
  renderColorbar(range);

  // Deformation visual scale: convert real meters displacement with user multiplier
  // Walls are very stiff (0.4mm), beams deflect ~15-35mm; scale cleanly so deformation is visible yet sane
  const wallScale = state.deformScale * 12.0;
  const beamScale = state.deformScale * 0.45;
  const fKey = state.field;

  const box3 = new THREE.Box3();

  // --- A. Q4 Masonry Walls (Extruded front/back faces with smooth vertex colors) ---
  const showWalls = state.scope === 'walls' || state.scope === 'all';
  if (showWalls) {
    for (const wall of d.walls || []) {
      const nodes = wall.nodes;
      const disps = wall.displacements;
      const quads = wall.quads;
      const fVals = wall.fields?.[fKey] || [];
      const halfT = (wall.thickness_m || 0.24) * 0.5;
      const nX = wall.axis === 'x' ? 0 : 1;
      const nY = wall.axis === 'x' ? 1 : 0;

      const positions = [];
      const colors = [];
      const linePositions = [];
      const quadMeta = [];

      const pushVert = (ni, sideSign) => {
        const [x0, y0, z0] = nodes[ni];
        const [dx, dy, dz] = disps[ni];
        const wx = x0 + dx * wallScale + sideSign * halfT * nX;
        const wy = y0 + dy * wallScale + sideSign * halfT * nY;
        const wz = z0 + dz * wallScale;
        const p = toWorld(wx, wy, wz);
        positions.push(p[0], p[1], p[2]);
        box3.expandByPoint(new THREE.Vector3(p[0], p[1], p[2]));
        const [r, g, b] = sampleColor(valueToNorm(fVals[ni] ?? 0, range), state.colormap, state.stepped);
        colors.push(r, g, b);
        return p;
      };

      const edgeCounts = new Map();
      const edgeDir = new Map();
      const edgeQuad = new Map();
      const addEdge = (a, b, qi) => {
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
        if (!edgeDir.has(key)) {
          edgeDir.set(key, [a, b]);
          edgeQuad.set(key, qi);
        }
      };

      for (let qi = 0; qi < quads.length; qi++) {
        const [i0, i1, i2, i3] = quads[qi];
        addEdge(i0, i1, qi);
        addEdge(i1, i2, qi);
        addEdge(i2, i3, qi);
        addEdge(i3, i0, qi);
        // Front face (+halfT) & back face (-halfT)
        for (const side of [1, -1]) {
          const p0 = pushVert(i0, side);
          const p1 = pushVert(i1, side);
          const p2 = pushVert(i2, side);
          pushVert(i0, side);
          pushVert(i2, side);
          const p3 = pushVert(i3, side);
          quadMeta.push(qi, qi); // 2 triangles per face
          if (state.showMesh) {
            linePositions.push(
              p0[0], p0[1], p0[2], p1[0], p1[1], p1[2],
              p1[0], p1[1], p1[2], p2[0], p2[1], p2[2],
              p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
              p3[0], p3[1], p3[2], p0[0], p0[1], p0[2]
            );
          }
        }
      }

      // M3-G1: Seal EVERY perimeter boundary & door/window opening reveal edge (count === 1)
      // so Q4 masonry walls render as 100% watertight solid 240mm structural prisms, never hollow sheets!
      for (const [key, cnt] of edgeCounts.entries()) {
        if (cnt !== 1) continue;
        const [ea, eb] = edgeDir.get(key);
        const qi = edgeQuad.get(key);
        const pf0 = pushVert(ea, 1);
        const pf1 = pushVert(eb, 1);
        const pb1 = pushVert(eb, -1);
        pushVert(ea, 1);
        pushVert(eb, -1);
        const pb0 = pushVert(ea, -1);
        quadMeta.push(qi, qi);
        if (state.showMesh) {
          linePositions.push(
            pf0[0], pf0[1], pf0[2], pb0[0], pb0[1], pb0[2],
            pf1[0], pf1[1], pf1[2], pb1[0], pb1[1], pb1[2]
          );
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const mat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData = { kind: 'wall', data: wall, quadMeta };
      femGroup.add(mesh);
      state.pickables.push(mesh);

      if (state.showMesh && linePositions.length) {
        const lGeo = new THREE.BufferGeometry();
        lGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
        const lMat = new THREE.LineBasicMaterial({ color: 0x0b1016, transparent: true, opacity: 0.42 });
        meshLineGroup.add(new THREE.LineSegments(lGeo, lMat));
      }
    }
  }

  // --- B. Segmented 3D Chinese Fir Beams ---
  const showBeams = state.scope === 'beams' || state.scope === 'all';
  if (showBeams) {
    for (const beam of d.beams || []) {
      const nodes = beam.nodes;
      const disps = beam.displacements;
      const fVals = beam.fields?.[fKey] || [];
      const hb = (beam.b_m || 0.2) * 0.55;
      const hh = (beam.h_m || 0.3) * 0.55;

      const positions = [];
      const colors = [];
      const linePos = [];
      const segMeta = [];

      const nodePos = i => {
        const [x0, y0, z0] = nodes[i];
        const [dx, dy, dz] = disps[i];
        return toWorld(x0 + dx * beamScale, y0 + dy * beamScale, z0 + dz * beamScale);
      };

      const addQuad = (a, b, c, dPt, ca, cb, cc, cd, segIdx) => {
        positions.push(...a, ...b, ...c, ...a, ...c, ...dPt);
        colors.push(...ca, ...cb, ...cc, ...ca, ...cc, ...cd);
        segMeta.push(segIdx, segIdx);
      };

      for (let i = 0; i < nodes.length - 1; i++) {
        const p0 = nodePos(i);
        const p1 = nodePos(i + 1);
        box3.expandByPoint(new THREE.Vector3(...p0));
        box3.expandByPoint(new THREE.Vector3(...p1));
        const c0 = sampleColor(valueToNorm(fVals[i] ?? 0, range), state.colormap, state.stepped);
        const c1 = sampleColor(valueToNorm(fVals[i + 1] ?? 0, range), state.colormap, state.stepped);

        // 4 corners around beam cross-section (beam runs along X, cross-section in Y-Z in Three.js)
        const v00 = [p0[0], p0[1] - hh, p0[2] - hb];
        const v01 = [p0[0], p0[1] + hh, p0[2] - hb];
        const v02 = [p0[0], p0[1] + hh, p0[2] + hb];
        const v03 = [p0[0], p0[1] - hh, p0[2] + hb];

        const v10 = [p1[0], p1[1] - hh, p1[2] - hb];
        const v11 = [p1[0], p1[1] + hh, p1[2] - hb];
        const v12 = [p1[0], p1[1] + hh, p1[2] + hb];
        const v13 = [p1[0], p1[1] - hh, p1[2] + hb];

        addQuad(v00, v10, v11, v01, c0, c1, c1, c0, i);
        addQuad(v01, v11, v12, v02, c0, c1, c1, c0, i);
        addQuad(v02, v12, v13, v03, c0, c1, c1, c0, i);
        addQuad(v03, v13, v10, v00, c0, c1, c1, c0, i);

        if (state.showMesh) {
          linePos.push(
            ...v00, ...v01, ...v01, ...v02, ...v02, ...v03, ...v03, ...v00,
            ...v00, ...v10, ...v01, ...v11, ...v02, ...v12, ...v03, ...v13
          );
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData = { kind: 'beam', data: beam, segMeta };
      femGroup.add(mesh);
      state.pickables.push(mesh);

      if (state.showMesh && linePos.length) {
        const lGeo = new THREE.BufferGeometry();
        lGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
        meshLineGroup.add(new THREE.LineSegments(lGeo, new THREE.LineBasicMaterial({ color: 0x090d12, transparent: true, opacity: 0.45 })));
      }
    }
  }

  // --- C. Full Real Architectural Building Shell (白模 / 半透外壳 / 纯净线框) ---
  if (state.showGhost) {
    renderArchitecturalShell(d.ghost_boxes || [], { skipRoof: false });
  }

  // --- D. Glowing MAX Stress Hotspot Sphere ---
  const crit = state.scope === 'beams' ? d.global_summary?.crit_beam : d.global_summary?.crit_wall;
  if (crit?.xyz) {
    const p = toWorld(crit.xyz[0], crit.xyz[1], crit.xyz[2]);
    const sph = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xff3b30 })
    );
    sph.position.set(p[0], p[1], p[2]);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.50, 24),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide })
    );
    ring.position.set(p[0], p[1], p[2]);
    ring.rotation.x = -Math.PI / 2;
    markerGroup.add(sph, ring);
  }

  if (!box3.isEmpty()) {
    box3.getCenter(state.center);
    const sz = new THREE.Vector3();
    box3.getSize(sz);
    state.radius = Math.max(10, sz.length() * 0.62);
    gridHelper.position.x = state.center.x;
    gridHelper.position.z = state.center.z;
  }
}

// ---------------------------------------------------------------------------
// 5. Real-Time Raycast Node/Element Probe
// ---------------------------------------------------------------------------

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const probeEl = $('#proProbe');

function inspectPoint(ev) {
  if (!state.pickables.length) { probeEl.hidden = true; return; }
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(state.pickables, false);
  if (!hits.length) {
    probeEl.hidden = true;
    return;
  }
  const hit = hits[0];
  const ud = hit.object.userData;
  const item = ud.data;
  const fi = hit.faceIndex ?? 0;

  if (ud.kind === 'daylight_room') {
    const qi = ud.quadMeta[fi] ?? 0;
    const quad = item.quads[qi] || [0];
    const nodeIdx = quad[0];
    const df = item.fields.df_pct?.[nodeIdx] ?? 0;
    const lx = item.fields.lux?.[nodeIdx] ?? 0;
    const sc = item.fields.sc_pct?.[nodeIdx] ?? 0;
    const xyz = item.nodes[nodeIdx] || [0, 0, 0];
    const ok = df >= 3.3 ? '✓ 达标 (≥3.3%)' : (df >= 1.5 ? '△ 基本可用' : '✗ 偏暗');
    probeEl.innerHTML =
      `<strong>${item.name} (${item.level === 'upper' ? '二层' : '首层'})</strong>` +
      `<div class="pro-probe-row"><span>0.75m 工作面 · 格 #${qi + 1}</span><span>(${xyz[0].toFixed(1)}, ${xyz[1].toFixed(1)}, ${xyz[2].toFixed(2)}m)</span></div>` +
      `<div class="pro-probe-row"><span>采光系数 DF</span><b>${df.toFixed(2)} %</b></div>` +
      `<div class="pro-probe-row"><span>工作面照度 E_wp</span><b>${Math.round(lx)} lx</b></div>` +
      `<div class="pro-probe-row"><span>直接天空分量 SC</span><b>${sc.toFixed(2)} %</b></div>` +
      `<div class="pro-probe-row"><span>GB 50033 桂林Ⅳ区</span><b>${ok}</b></div>`;
  } else if (ud.kind === 'airflow_slice') {
    const qi = ud.quadMeta[fi] ?? 0;
    const quad = item.quads[qi] || [0];
    const nodeIdx = quad[0];
    const v = item.fields.velocity_m_s?.[nodeIdx] ?? 0;
    const pr = item.fields.pressure_pa?.[nodeIdx] ?? 0;
    const ach = item.fields.ach?.[nodeIdx] ?? 0;
    const xyz = item.nodes[nodeIdx] || [0, 0, 0];
    const zName = item.zone_names?.[nodeIdx] || item.name;
    probeEl.innerHTML =
      `<strong>${zName}</strong>` +
      `<div class="pro-probe-row"><span>${item.name} · 格 #${qi + 1}</span><span>(${xyz[0].toFixed(1)}, ${xyz[1].toFixed(1)}, ${xyz[2].toFixed(1)}m)</span></div>` +
      `<div class="pro-probe-row"><span>空气流速 |v|</span><b>${v.toFixed(3)} m/s</b></div>` +
      `<div class="pro-probe-row"><span>室内静压 P</span><b>${pr >= 0 ? '+' : ''}${pr.toFixed(2)} Pa</b></div>` +
      `<div class="pro-probe-row"><span>换气次数 ACH</span><b>${ach.toFixed(1)} h⁻¹</b></div>`;
  } else if (ud.kind === 'thermal_surface') {
    const triNodes = ud.triNodes?.[fi] || [0, 0, 0];
    const [ia, ib, ic] = triNodes;
    const pA = new THREE.Vector3(...toWorld(...(item.nodes[ia] || [0, 0, 0])));
    const pB = new THREE.Vector3(...toWorld(...(item.nodes[ib] || [0, 0, 0])));
    const pC = new THREE.Vector3(...toWorld(...(item.nodes[ic] || [0, 0, 0])));
    const bary = new THREE.Vector3();
    THREE.Triangle.getBarycoord(hit.point, pA, pB, pC, bary);
    if (!Number.isFinite(bary.x) || !Number.isFinite(bary.y) || !Number.isFinite(bary.z)) bary.set(1, 0, 0);
    const interp = arr => {
      if (!arr) return 0;
      return (arr[ia] ?? 0) * bary.x + (arr[ib] ?? 0) * bary.y + (arr[ic] ?? 0) * bary.z;
    };
    const ir = interp(item.fields.irradiance_w_m2);
    const tp = interp(item.fields.surface_temp_c);
    const dk = interp(item.fields.daily_kwh_m2);
    const qf = interp(item.fields.heat_flux_w_m2);
    const svfVal = interp(item.fields.svf);
    const shVal = interp(item.fields.shade_pct);
    const hcVal = interp(item.fields.hc_w_m2k);
    // Recover architectural coords (x, y, z) from world hit.point (x, z, -y)
    const ax = hit.point.x, ay = -hit.point.z, az = hit.point.y;
    probeEl.innerHTML =
      `<strong>${item.name}</strong>` +
      `<div class="pro-probe-row"><span>${item.orientation} · 连续场探针</span><span>(${ax.toFixed(2)}, ${ay.toFixed(2)}, ${az.toFixed(2)}m)</span></div>` +
      `<div class="pro-probe-row"><span>表面温度 T_surf</span><b>${tp.toFixed(2)} °C</b></div>` +
      `<div class="pro-probe-row"><span>瞬时辐射 I_surf</span><b>${ir.toFixed(1)} W/m²</b></div>` +
      `<div class="pro-probe-row"><span>日累计辐射</span><b>${dk.toFixed(2)} kWh/m²</b></div>` +
      `<div class="pro-probe-row"><span>围护传入热流 q</span><b>${qf.toFixed(1)} W/m²</b></div>` +
      (item.fields.svf ? `<div class="pro-probe-row"><span>天空角 SVF / 遮挡率</span><b>${svfVal.toFixed(2)} / ${shVal.toFixed(0)}%</b></div>` : '') +
      (item.fields.hc_w_m2k ? `<div class="pro-probe-row"><span>局部对流换热 h_c</span><b>${hcVal.toFixed(1)} W/(m²·K)</b></div>` : '');
  } else {
    let nodeIdx = 0;
    let elemLabel = '';
    if (ud.kind === 'wall') {
      const qi = ud.quadMeta[fi] ?? 0;
      const quad = item.quads[qi] || [0];
      nodeIdx = quad[0];
      elemLabel = `Q4 单元 #${qi + 1} · 厚 ${Math.round(item.thickness_m * 1000)}mm`;
    } else {
      const si = ud.segMeta[fi] ?? 0;
      nodeIdx = Math.min(si, item.nodes.length - 1);
      elemLabel = `梁单元 #${si + 1} · 截面 ${item.section_mm}mm`;
    }

    const vm = item.fields.von_mises_mpa?.[nodeIdx] ?? 0;
    const s1 = item.fields.principal_s1_mpa?.[nodeIdx] ?? 0;
    const dp = item.fields.disp_mm?.[nodeIdx] ?? 0;
    const sf = item.fields.safety_factor?.[nodeIdx] ?? 0;
    const xyz = item.nodes[nodeIdx] || [0, 0, 0];

    probeEl.innerHTML =
      `<strong>${item.name}</strong>` +
      `<div class="pro-probe-row"><span>${elemLabel}</span><span>(${xyz[0].toFixed(1)}, ${xyz[1].toFixed(1)}, ${xyz[2].toFixed(1)}m)</span></div>` +
      `<div class="pro-probe-row"><span>Von Mises σ_vM</span><b>${vm.toFixed(4)} MPa</b></div>` +
      `<div class="pro-probe-row"><span>主拉/弯应力 σ₁</span><b>${s1.toFixed(4)} MPa</b></div>` +
      `<div class="pro-probe-row"><span>弹性位移 δ</span><b>${dp.toFixed(3)} mm</b></div>` +
      `<div class="pro-probe-row"><span>安全系数 SF</span><b>${sf.toFixed(2)}</b></div>`;
  }

  const stageRect = $('#proStage').getBoundingClientRect();
  let left = ev.clientX - stageRect.left + 14;
  let top = ev.clientY - stageRect.top + 14;
  if (left + 230 > stageRect.width) left = ev.clientX - stageRect.left - 235;
  if (top + 140 > stageRect.height) top = ev.clientY - stageRect.top - 145;
  probeEl.style.left = `${Math.max(8, left)}px`;
  probeEl.style.top = `${Math.max(8, top)}px`;
  probeEl.hidden = false;
}
renderer.domElement.addEventListener('pointermove', ev => { if (ev.pointerType !== 'touch') inspectPoint(ev); });
renderer.domElement.addEventListener('click', inspectPoint);
renderer.domElement.addEventListener('pointerleave', ev => { if (ev.pointerType !== 'touch') probeEl.hidden = true; });

// ---------------------------------------------------------------------------
// 6. Right-Panel Academic Dossier & Markdown Calculation Sheet Export
// ---------------------------------------------------------------------------

function focusItem(item) {
  const nodes = item.nodes || [];
  if (!nodes.length) return;
  const mid = nodes[Math.floor(nodes.length / 2)];
  const p = toWorld(mid[0], mid[1], mid[2]);
  controls.target.set(p[0], p[1], p[2]);
  camera.position.set(p[0] + 6.5, p[1] + 4.5, p[2] + 6.5);
  controls.update();
}

function _tierBadgeHtml(tier) {
  const map = {
    field_measured: ['现场实测', 'field_measured'],
    literature_standard: ['文献规范', 'literature_standard'],
    design_trial: ['设计试算', 'design_trial'],
  };
  const [label, key] = map[tier] || ['规范/试算', 'design_trial'];
  return `<em class="ev-tier-pill" data-tier="${key}">${label}</em>`;
}

function renderCalibrationEvidence(ev) {
  const card = $('#proCalibrationCard');
  const badge = $('#proCalBadge');
  const body = $('#proCalBody');
  if (!card || !body) return;
  if (!ev || typeof ev !== 'object') {
    card.hidden = true;
    return;
  }
  const thermal = ev.thermal || {};
  const cost = ev.repair_cost || {};
  const refs = [
    ...(Array.isArray(thermal.references) ? thermal.references : []),
    ...(Array.isArray(thermal.benchmarks) ? thermal.benchmarks : []),
    ...(Array.isArray(cost.references) ? cost.references : []),
  ];
  const applied = [
    ...(Array.isArray(thermal.applied) ? thermal.applied : []),
    ...(Array.isArray(cost.applied) ? cost.applied : []),
  ];
  if (badge) {
    badge.textContent = applied.length ? `已校准 ${applied.length} 项` : `引用 ${refs.length} 条依据`;
  }
  const rows = [];
  if (thermal.thermal_preset || thermal.evidence_tier) {
    const presetTxt = thermal.thermal_preset || '江头传统砖木参数';
    const isCalibrated = Array.isArray(thermal.applied) ? thermal.applied.length > 0 : Boolean(thermal.applied);
    const calNote = isCalibrated ? '已实测校准' : '文献对照（非实测校准）';
    rows.push(`<div class="pro-cal-row"><span>热工基准 ${_tierBadgeHtml(thermal.evidence_tier || 'literature_standard')}</span><b>${presetTxt} · ${calNote}</b></div>`);
  }
  if (cost.status) {
    const costTxt = cost.material_subtotal_cny != null
      ? `¥ ${Number(cost.material_subtotal_cny).toLocaleString('zh-CN')}`
      : (cost.status === 'missing_local_prices' ? '待补本地单价（仅列计价依据）' : cost.status);
    rows.push(`<div class="pro-cal-row"><span>修缮造价口径</span><b>${costTxt}</b></div>`);
  }
  const seenIds = new Set();
  for (const r of refs) {
    if (seenIds.size >= 5) break;
    const cit = r.citation || {};
    const dedup = cit.id || cit.title || '';
    if (dedup && seenIds.has(dedup)) continue;
    if (dedup) seenIds.add(dedup);
    const title = cit.title || cit.scope || cit.id || '江头建筑依据';
    const loc = cit.location_ref || cit.author_year || '';
    const tierHtml = _tierBadgeHtml(cit.evidence_tier || r.evidence_tier || 'literature_standard');
    rows.push(`<div class="pro-cal-ref"><div class="pro-cal-ref-top"><strong>${title}</strong>${tierHtml}</div>${loc ? `<span>${loc}</span>` : ''}</div>`);
  }
  body.innerHTML = rows.join('') || '<div class="pro-cal-ref"><span>当前工况采用标准规范默认值。</span></div>';
  card.hidden = false;
}

function renderDossier(d) {
  renderCalibrationEvidence(d.calibration_evidence || state.thermalData?.calibration_evidence || null);
  const chartWrap = $('#proThermalChartWrap');
  if (chartWrap) chartWrap.hidden = true;
  if ($('#proHotspotTitle')) $('#proHotspotTitle').textContent = '关键极值预警';
  if ($('#proMemberTitle')) $('#proMemberTitle').textContent = '逐构件有限元验算清单';
  const ms = d.mesh_stats;
  const gs = d.global_summary;
  $('#proSolverBadge').textContent = `✓ FEM 求解收敛 (${d.solve_ms} ms · ${d.load_case.label})`;
  $('#proMeshBadge').textContent = `节点 ${ms.total_nodes} · 单元 ${ms.total_elements} · DOF ${ms.total_dofs} · 残差 ${ms.max_rel_residual}`;

  // KPI cards
  const wallSev = gs.max_wall_s1_mpa > gs.wall_ft_limit_mpa ? 'alert' : (gs.max_wall_s1_mpa > gs.wall_ft_limit_mpa * 0.72 ? 'warn' : 'safe');
  const beamSev = gs.max_beam_vm_mpa > gs.beam_fm_limit_mpa ? 'alert' : (gs.max_beam_vm_mpa > gs.beam_fm_limit_mpa * 0.7 ? 'warn' : 'safe');
  const kpis = [
    { lbl: '青砖墙最大主拉 σ₁', val: `${gs.max_wall_s1_mpa} MPa`, sub: `抗拉限值 ft = ${gs.wall_ft_limit_mpa} MPa`, sev: wallSev },
    { lbl: '青砖墙最大等效应力', val: `${gs.max_wall_vm_mpa} MPa`, sub: `抗压限值 fc = ${gs.wall_fc_limit_mpa} MPa`, sev: 'safe' },
    { lbl: '杉木梁最大应力 σ_vM', val: `${gs.max_beam_vm_mpa} MPa`, sub: `杉木设计值 fm = ${gs.beam_fm_limit_mpa} MPa`, sev: beamSev },
    { lbl: '最大弹性位移 (墙/梁)', val: `${gs.max_wall_disp_mm} / ${gs.max_beam_disp_mm} mm`, sub: `安全 ${gs.counts.safe} · 关注 ${gs.counts.warn} · 预警 ${gs.counts.alert}`, sev: gs.counts.alert > 0 ? 'warn' : 'safe' },
  ];
  const grid = $('#proKpiGrid');
  grid.innerHTML = '';
  for (const k of kpis) {
    const div = document.createElement('div');
    div.className = 'pro-kpi';
    div.dataset.sev = k.sev;
    div.innerHTML = `<em>${k.lbl}</em><strong>${k.val}</strong><span>${k.sub}</span>`;
    grid.appendChild(div);
  }

  // Hotspots
  const hs = $('#proHotspots');
  hs.innerHTML = '';
  if (gs.crit_wall) {
    const div = document.createElement('div');
    div.className = 'pro-hotspot';
    div.innerHTML = `<strong>砖墙应力集中极值：${gs.crit_wall.name}</strong>主拉应力 σ₁ = ${gs.crit_wall.max_s1_mpa} MPa（坐标 ${gs.crit_wall.xyz.join(', ')} m），建议重点复核门窗洞口角部过梁支承与砂浆饱满度。`;
    hs.appendChild(div);
  }
  if (gs.crit_beam) {
    const div = document.createElement('div');
    div.className = 'pro-hotspot';
    div.style.borderLeftColor = gs.max_beam_vm_mpa > gs.beam_fm_limit_mpa ? '#ef4444' : '#36b37e';
    div.innerHTML = `<strong>木梁控制构件：${gs.crit_beam.name}</strong>最大应力 ${gs.crit_beam.max_vm_mpa} MPa · 挠度比 ${gs.crit_beam.deflection_ratio}（限值 L/250）。当前榫卯刚度 K_θ = ${d.timber.k_theta_knm_rad} kN·m/rad。`;
    hs.appendChild(div);
  }

  // Member table (sorted by risk then stress)
  const rank = { alert: 0, warn: 1, safe: 2 };
  const allMembers = [...(d.beams || []), ...(d.walls || [])].sort((a, b) => {
    const r = (rank[a.summary.status] ?? 2) - (rank[b.summary.status] ?? 2);
    return r !== 0 ? r : (b.summary.max_vm_mpa - a.summary.max_vm_mpa);
  });
  const list = $('#proMemberList');
  list.innerHTML = '';
  for (const m of allMembers) {
    const row = document.createElement('div');
    row.className = 'pro-mem-row';
    const stText = m.summary.status === 'alert' ? '预警' : (m.summary.status === 'warn' ? '关注' : '达标');
    const sub = m.kind === 'timber_beam'
      ? `跨 ${m.span_m}m · ${m.section_mm}mm · σ=${m.summary.max_vm_mpa}MPa · ${m.summary.deflection_ratio} · SF=${m.summary.min_sf}`
      : `长 ${m.length_m}×高 ${m.height_m}m · ${m.n_elements}单元 · σ_vM=${m.summary.max_vm_mpa}MPa · σ₁=${m.summary.max_s1_mpa}MPa · SF=${m.summary.min_sf}`;
    row.innerHTML = `<div class="pro-mem-top"><strong>${m.name}</strong><span class="pro-pill" data-st="${m.summary.status}">${stText}</span></div><div class="pro-mem-sub">${sub}</div>`;
    row.onclick = () => focusItem(m);
    list.appendChild(row);
  }

  // Academic Theory & References tab
  const rep = d.report || {};
  $('#proTheoryContent').innerHTML = `
    <div class="pro-theory-sec">
      <h4>一、求解方法与收敛精度</h4>
      <div>地点锚点：${rep.location || ''}</div>
      <div>离散方法：${rep.solver_method || ''}</div>
      <div>本次矩阵规模：<b>${ms.total_nodes}</b> 节点 / <b>${ms.total_elements}</b> 单元 / <b>${ms.total_dofs}</b> 自由度，全局最大相对残差 <b>${ms.max_rel_residual}</b>（精确求解）。</div>
    </div>
    <div class="pro-theory-sec">
      <h4>二、本次荷载与本构参数</h4>
      <div><b>荷载工况：</b>${d.load_case.formula}<br><small>${d.load_case.source}</small></div>
      <div style="margin-top:6px;"><b>青砖砌体：</b>${d.masonry.label}（E=${d.masonry.e_mpa} MPa, ν=${d.masonry.nu}, fc=${d.masonry.fc_mpa} MPa, ft=${d.masonry.ft_mpa} MPa）</div>
      <div style="margin-top:6px;"><b>杉木榫卯：</b>${d.timber.label}（E=${d.timber.e_mpa} MPa, fm=${d.timber.fm_mpa} MPa, K_θ=${d.timber.k_theta_knm_rad} kN·m/rad）</div>
    </div>
    <div class="pro-theory-sec">
      <h4>三、核心有限元控制方程</h4>
      ${(rep.equations || []).map(eq => `<div class="pro-eq">${eq}</div>`).join('')}
    </div>
    <div class="pro-theory-sec">
      <h4>四、采用国家标准与学术文献依据</h4>
      <ul>${(rep.standards || []).map(s => `<li>${s}</li>`).join('')}</ul>
      <ul style="margin-top:6px;">${(rep.references || []).map(r => `<li>${r}</li>`).join('')}</ul>
    </div>
  `;
}

function exportMarkdownReport() {
  if (state.activeMod === 'thermal') {
    exportThermalMarkdownReport();
    return;
  }
  if (state.activeMod === 'airflow') {
    exportAirflowMarkdownReport();
    return;
  }
  if (state.activeMod === 'daylight') {
    exportDaylightMarkdownReport();
    return;
  }
  const d = state.femData;
  if (!d) return;
  const ms = d.mesh_stats;
  const gs = d.global_summary;
  const rep = d.report;
  const lines = [
    `# ${rep.title}`,
    ``,
    `- **项目地点**：${rep.location}`,
    `- **求解算法**：${rep.solver_method}`,
    `- **荷载工况**：${d.load_case.label}（\`${d.load_case.formula}\`）`,
    `- **砌体本构**：${d.masonry.label}（$E=${d.masonry.e_mpa}$ MPa, $\\nu=${d.masonry.nu}$, $f_c=${d.masonry.fc_mpa}$ MPa, $f_t=${d.masonry.ft_mpa}$ MPa）`,
    `- **木构与榫卯**：${d.timber.label}（$E=${d.timber.e_mpa}$ MPa, $f_m=${d.timber.fm_mpa}$ MPa, $K_\\theta=${d.timber.k_theta_knm_rad}$ kN·m/rad）`,
    `- **网格规模与收敛性**：${ms.total_nodes} 节点 / ${ms.total_elements} 单元 / ${ms.total_dofs} 自由度 / 求解耗时 ${d.solve_ms} ms / 最大相对残差 \`${ms.max_rel_residual}\``,
    ``,
    `## 一、核心力学极值汇总`,
    `| 指标 | 有限元计算值 | 规范/本构限值 |`,
    `| --- | ---: | ---: |`,
    `| 青砖墙最大 Von Mises 应力 | ${gs.max_wall_vm_mpa} MPa | $f_c = ${gs.wall_fc_limit_mpa}$ MPa |`,
    `| 青砖墙最大第一主拉应力 $\\sigma_1$ | ${gs.max_wall_s1_mpa} MPa | $f_t = ${gs.wall_ft_limit_mpa}$ MPa |`,
    `| 青砖墙最大弹性位移 | ${gs.max_wall_disp_mm} mm | — |`,
    `| 杉木主梁最大弯曲等效应力 | ${gs.max_beam_vm_mpa} MPa | $f_m = ${gs.beam_fm_limit_mpa}$ MPa |`,
    `| 杉木主梁最大弹性挠度 | ${gs.max_beam_disp_mm} mm | $L/250$ |`,
    ``,
    `## 二、杉木主梁有限元验算表`,
    `| 构件 | 净跨 (m) | 截面 (mm) | 线荷载 (kN/m) | 最大弯矩 (kN·m) | 最大应力 (MPa) | 挠度比 | 安全系数 | 状态 |`,
    `| --- | ---: | :---: | ---: | ---: | ---: | :---: | ---: | :---: |`,
    ...(d.beams || []).map(b => `| ${b.name} | ${b.span_m} | ${b.section_mm} | ${b.summary.line_load_kn_m} | ${b.summary.max_moment_knm} | ${b.summary.max_vm_mpa} | ${b.summary.deflection_ratio} | ${b.summary.min_sf} | ${b.summary.status} |`),
    ``,
    `## 三、青砖承重墙 Q4 平面应力有限元验算表`,
    `| 墙体 | 长×高 (m) | 单元数 | 顶线荷载 (kN/m) | 最大 σ_vM (MPa) | 最大主拉 σ₁ (MPa) | 最大位移 (mm) | 最小 SF | 状态 |`,
    `| --- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |`,
    ...(d.walls || []).map(w => `| ${w.name} | ${w.length_m}×${w.height_m} | ${w.n_elements} | ${w.summary.top_line_load_kn_m} | ${w.summary.max_vm_mpa} | ${w.summary.max_s1_mpa} | ${w.summary.max_disp_mm} | ${w.summary.min_sf} | ${w.summary.status} |`),
    ``,
    `## 四、理论公式与参考文献`,
    ...(rep.equations || []).map(e => `- \`${e}\``),
    ``,
    ...(rep.standards || []).map(s => `- ${s}`),
    ...(rep.references || []).map(r => `- ${r}`),
  ];
  appendComparison(lines);
  const blob = new Blob(['> 标准宅院预计算结果，仅供方案演示。\n\n', lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `江头建筑Pro有限元计算书-${d.load_case.id}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

// ---------------------------------------------------------------------------
// 7. Data Loading & Solve Execution
// ---------------------------------------------------------------------------

let revision = 0;
async function runFemSolve(firstFit = false) {
  const token = ++revision;
  probeEl.hidden = true;
  const loadCase = document.querySelector('input[name="loadCase"]:checked')?.value || 'uls_gravity';
  const masonryGrade = $('#masonryGrade').value;
  const timberJoint = $('#timberJoint').value;
  const meshSize = Number($('#meshSize').value || 0.42);

  $('#proLoading').hidden = false;
  $('#proLoadingText').textContent = '正在读取预计算工况…';
  try {
    const d = await lookup('fem', {
        load_case: loadCase,
        masonry_grade: masonryGrade,
        timber_joint: timberJoint,
        mesh_size_m: meshSize,
      });
    if (token !== revision) return;
    state.femData = d;
    if (!state.diffMode) rebuildFemScene();
    renderDossier(d);
    if (firstFit || !camera.position.lengthSq()) setCameraPreset('iso');
  } catch (err) {
    if (token !== revision) return;
    $('#proSolverBadge').textContent = `求解异常：${err.message}`;
  } finally {
    if (token === revision) $('#proLoading').hidden = true;
  }
}

// ---------------------------------------------------------------------------
// 8. Wire UI Controls
// ---------------------------------------------------------------------------

$('#proSolveBtn').onclick = () => void runFemSolve(false);
document.querySelectorAll('input[name="loadCase"]').forEach(inp => {
  inp.addEventListener('change', () => void runFemSolve(false));
});
$('#masonryGrade').addEventListener('change', () => void runFemSolve(false));
$('#timberJoint').addEventListener('change', () => void runFemSolve(false));
$('#meshSize').addEventListener('change', () => void runFemSolve(false));

$('#fieldSelect').addEventListener('change', e => {
  state.field = e.target.value;
  rebuildFemScene();
});
$('#colormapSelect').addEventListener('change', e => {
  state.colormap = e.target.value;
  rebuildFemScene();
});
$('#scopeSeg').querySelectorAll('button').forEach(btn => {
  btn.onclick = () => {
    state.scope = btn.dataset.scope;
    $('#scopeSeg').querySelectorAll('button').forEach(b => { b.dataset.active = b === btn ? 'true' : 'false'; });
    rebuildFemScene();
  };
});
$('#deformSlider').addEventListener('input', e => {
  state.deformScale = Number(e.target.value);
  $('#deformVal').textContent = `${state.deformScale}×`;
  rebuildFemScene();
});
$('#chkMesh').addEventListener('change', e => { state.showMesh = e.target.checked; rebuildFemScene(); });
$('#chkGhost').addEventListener('change', e => { state.showGhost = e.target.checked; rebuildFemScene(); });
$('#chkStepped').addEventListener('change', e => { state.stepped = e.target.checked; rebuildFemScene(); });

$('#proResetCam').onclick = () => setCameraPreset('iso');
document.querySelectorAll('.pro-cam-btns button').forEach(btn => {
  btn.onclick = () => setCameraPreset(btn.dataset.cam);
});
$('#proExportReport').onclick = exportMarkdownReport;

$('#rightTabs').querySelectorAll('button').forEach(btn => {
  btn.onclick = () => {
    const tab = btn.dataset.tab;
    $('#rightTabs').querySelectorAll('button').forEach(b => { b.dataset.active = b === btn ? 'true' : 'false'; });
    $('#tabSummary').hidden = tab !== 'summary';
    $('#tabTheory').hidden = tab !== 'theory';
  };
});

// ---------------------------------------------------------------------------
// 9. Pro Lab Step 2: Thermal & Solar Ray-Casting 3D Contour + 24h FDM Chart
// ---------------------------------------------------------------------------

function fmtHour(h) {
  const hr = Math.floor(h);
  const mn = Math.round((h - hr) * 60);
  return `${String(hr).padStart(2, '0')}:${String(mn).padStart(2, '0')}`;
}

function computeThermalRange() {
  if (state.customRange) return state.customRange;
  const d = state.thermalData;
  if (!d) return { min: 0, max: 100, unit: '', label: '', invert: false };
  const f = state.thField;
  const meta = d.field_ranges?.[f] || { min: 0, max: 100, unit: '', label: f };
  const vals = [];
  for (const s of d.surfaces || []) {
    if (state.thScope !== 'all' && s.group !== state.thScope) continue;
    for (const v of s.fields?.[f] || []) vals.push(v);
  }
  if (!vals.length) return { min: meta.min, max: meta.max, unit: meta.unit, label: meta.label, invert: false };
  let mn = Math.min(...vals);
  let mx = Math.max(...vals);
  if (f === 'irradiance_w_m2' || f === 'daily_kwh_m2') mn = 0;
  if (mx - mn < 0.1) mx = mn + 1.0;
  return { min: mn, max: mx, unit: meta.unit, label: meta.label, invert: false };
}

function renderColorbarForMap(range, mapName, stepped) {
  const canvas = $('#cbCanvas');
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  for (let y = 0; y < h; y++) {
    const frac = 1 - y / (h - 1);
    const t = range.invert ? (1 - frac) : frac;
    const [r, g, b] = sampleColor(t, mapName, stepped);
    ctx.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
    ctx.fillRect(0, y, w, 1);
  }
  $('#cbTitle').textContent = `${range.label} (${range.unit})`;
  const ticksEl = $('#cbTicks');
  ticksEl.innerHTML = '';
  const nTicks = 6;
  const prec = range.max < 10 ? 2 : (range.max < 100 ? 1 : 0);
  for (let i = 0; i < nTicks; i++) {
    const val = range.max - (range.max - range.min) * (i / (nTicks - 1));
    const span = document.createElement('span');
    span.textContent = val.toFixed(prec);
    ticksEl.appendChild(span);
  }
  $('#cbMeta').textContent = `MAX ${range.max.toFixed(prec)} · MIN ${range.min.toFixed(prec)}`;
}

function rebuildThermalScene() {
  if (state.diffMode && !state.customRange) return renderActiveSceneWithDiffSupport();
  clearGroup(femGroup);
  clearGroup(meshLineGroup);
  ghostGroup.visible = false;
  clearGroup(markerGroup);
  state.pickables = [];

  const d = state.thermalData;
  if (!d) return;

  const range = computeThermalRange();
  renderColorbarForMap(range, state.thColormap, state.thStepped);

  const fKey = state.thField;
  const box3 = new THREE.Box3();

  for (const surf of d.surfaces || []) {
    if (state.thScope !== 'all' && surf.group !== state.thScope) continue;
    const nodes = surf.nodes;
    const quads = surf.quads;
    const fVals = surf.fields?.[fKey] || [];

    const positions = [];
    const colors = [];
    const linePositions = [];
    const isoPositions = [];
    const quadMeta = [];
    const triNodes = [];

    const isoLevels = [];
    if (state.thShowIso && range.max > range.min + 1e-4) {
      const nIso = 8;
      for (let k = 1; k <= nIso; k++) {
        isoLevels.push(range.min + (range.max - range.min) * (k / (nIso + 1)));
      }
    }
    const pushIsoTri = (pA, vA, pB, vB, pC, vC, nOff) => {
      if (!isoLevels.length) return;
      const tMin = Math.min(vA, vB, vC);
      const tMax = Math.max(vA, vB, vC);
      for (let k = 0; k < isoLevels.length; k++) {
        const lv = isoLevels[k];
        if (lv <= tMin || lv >= tMax) continue;
        const pts = [];
        const edges = [[pA, vA, pB, vB], [pB, vB, pC, vC], [pC, vC, pA, vA]];
        for (const [q0, u0, q1, u1] of edges) {
          if ((u0 < lv && u1 >= lv) || (u1 < lv && u0 >= lv)) {
            const t = (lv - u0) / (u1 - u0);
            pts.push([
              q0[0] + (q1[0] - q0[0]) * t + nOff[0],
              q0[1] + (q1[1] - q0[1]) * t + nOff[1],
              q0[2] + (q1[2] - q0[2]) * t + nOff[2],
            ]);
          }
        }
        if (pts.length >= 2) {
          isoPositions.push(pts[0][0], pts[0][1], pts[0][2], pts[1][0], pts[1][1], pts[1][2]);
        }
      }
    };
    const nArch = surf.normal || [0, 0, 1];
    const nWorld = toWorld(nArch[0], nArch[1], nArch[2]);
    const nOff = [nWorld[0] * 0.014, nWorld[1] * 0.014, nWorld[2] * 0.014];

    const pushV = ni => {
      const [x0, y0, z0] = nodes[ni];
      const p = toWorld(x0, y0, z0);
      positions.push(p[0], p[1], p[2]);
      box3.expandByPoint(new THREE.Vector3(p[0], p[1], p[2]));
      const norm = valueToNorm(fVals[ni] ?? 0, range);
      const [r, g, b] = sampleColor(norm, state.thColormap, state.thStepped);
      colors.push(r, g, b);
      return p;
    };

    for (let qi = 0; qi < quads.length; qi++) {
      const [i0, i1, i2, i3] = quads[qi];
      const n0 = nodes[i0], n1 = nodes[i1], n2 = nodes[i2], n3 = nodes[i3];
      const v0 = fVals[i0] ?? 0, v1 = fVals[i1] ?? 0, v2 = fVals[i2] ?? 0, v3 = fVals[i3] ?? 0;
      // 2x2 smooth bilinear subdivision for silky-smooth scientific heatmap gradients
      const evalPt = (u, v) => {
        const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w11 = u * v, w01 = (1 - u) * v;
        const ax = w00 * n0[0] + w10 * n1[0] + w11 * n2[0] + w01 * n3[0];
        const ay = w00 * n0[1] + w10 * n1[1] + w11 * n2[1] + w01 * n3[1];
        const az = w00 * n0[2] + w10 * n1[2] + w11 * n2[2] + w01 * n3[2];
        const val = w00 * v0 + w10 * v1 + w11 * v2 + w01 * v3;
        return { p: toWorld(ax, ay, az), val };
      };
      const pushSub = (pt) => {
        positions.push(pt.p[0], pt.p[1], pt.p[2]);
        box3.expandByPoint(new THREE.Vector3(pt.p[0], pt.p[1], pt.p[2]));
        const [r, g, b] = sampleColor(valueToNorm(pt.val, range), state.thColormap, state.thStepped);
        colors.push(r, g, b);
      };
      const subN = 2;
      for (let su = 0; su < subN; su++) {
        for (let sv = 0; sv < subN; sv++) {
          const u0 = su / subN, u1 = (su + 1) / subN;
          const t0 = sv / subN, t1 = (sv + 1) / subN;
          const c00 = evalPt(u0, t0), c10 = evalPt(u1, t0), c11 = evalPt(u1, t1), c01 = evalPt(u0, t1);
          pushSub(c00); pushSub(c10); pushSub(c11);
          pushSub(c00); pushSub(c11); pushSub(c01);
          quadMeta.push(qi, qi);
          triNodes.push([i0, i1, i2], [i0, i2, i3]);
          if (state.thShowIso) {
            pushIsoTri(c00.p, c00.val, c10.p, c10.val, c11.p, c11.val, nOff);
            pushIsoTri(c00.p, c00.val, c11.p, c11.val, c01.p, c01.val, nOff);
          }
        }
      }
      if (state.thShowMesh) {
        const p0 = toWorld(n0[0], n0[1], n0[2]), p1 = toWorld(n1[0], n1[1], n1[2]);
        const p2 = toWorld(n2[0], n2[1], n2[2]), p3 = toWorld(n3[0], n3[1], n3[2]);
        linePositions.push(
          p0[0], p0[1], p0[2], p1[0], p1[1], p1[2],
          p1[0], p1[1], p1[2], p2[0], p2[1], p2[2],
          p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
          p3[0], p3[1], p3[2], p0[0], p0[1], p0[2]
        );
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData = { kind: 'thermal_surface', data: surf, quadMeta, triNodes };
    femGroup.add(mesh);
    state.pickables.push(mesh);

    if (state.thShowIso && isoPositions.length) {
      const isoGeo = new THREE.BufferGeometry();
      isoGeo.setAttribute('position', new THREE.Float32BufferAttribute(isoPositions, 3));
      meshLineGroup.add(new THREE.LineSegments(isoGeo, new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.28 })));
    }
    if (state.thShowMesh && linePositions.length) {
      const lGeo = new THREE.BufferGeometry();
      lGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      meshLineGroup.add(new THREE.LineSegments(lGeo, new THREE.LineBasicMaterial({ color: 0x0b0f14, transparent: true, opacity: 0.20 })));
    }
  }

  // Render complete architectural shell behind Thermal heatmap (gables, gate, courtyard walls, galleries!)
  renderArchitecturalShell(d.ghost_boxes || [], { skipRoof: true });

  if (!box3.isEmpty()) {
    box3.getCenter(state.center);
    const sz = new THREE.Vector3();
    box3.getSize(sz);
    state.radius = Math.max(10, sz.length() * 0.62);
    gridHelper.position.x = state.center.x;
    gridHelper.position.z = state.center.z;
  }

  // 3D Solar Vector Orb & Beam
  if (state.thShowSun && d.solar_now?.sun_vec && d.solar_now.altitude_deg > 1) {
    const sv = d.solar_now.sun_vec;
    const dist = state.radius * 1.12;
    const dirW = new THREE.Vector3(sv[0], sv[2], -sv[1]).normalize();
    const sunPos = state.center.clone().addScaledVector(dirW, dist);
    const sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    sunOrb.position.copy(sunPos);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(1.38, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.28 })
    );
    halo.position.copy(sunPos);
    const rayGeo = new THREE.BufferGeometry().setFromPoints([sunPos, state.center]);
    const rayLine = new THREE.Line(rayGeo, new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.6 }));
    markerGroup.add(sunOrb, halo, rayLine);
  }
}

function renderThermal24hSvg(curves) {
  const wrap = $('#proThermalChart');
  if (!wrap || !curves) return;
  const W = 286, H = 132, padL = 30, padR = 10, padT = 10, padB = 22;
  const tOut = curves.t_out_c || [];
  const tSa = curves.t_sa_south_wall_c || [];
  const tInt = curves.t_int_south_wall_c || [];
  const all = [...tOut, ...tSa, ...tInt];
  const minV = Math.floor(Math.min(...all) - 1);
  const maxV = Math.ceil(Math.max(...all) + 1);
  const spanV = Math.max(2, maxV - minV);
  const sx = h => padL + (h / 23) * (W - padL - padR);
  const sy = v => padT + (1 - (v - minV) / spanV) * (H - padT - padB);
  const poly = arr => arr.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');

  const yTicks = [minV, Math.round(minV + spanV * 0.5), maxV];
  const gridLines = yTicks.map(v => {
    const y = sy(v).toFixed(1);
    return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(148,174,200,0.16)" stroke-dasharray="2,2"/>` +
           `<text x="${padL - 4}" y="${(+y + 3).toFixed(1)}" text-anchor="end" fill="#7e95ab" font-size="9" font-family="monospace">${v}°</text>`;
  }).join('');
  const xTicks = [0, 6, 12, 18, 23].map(h => {
    const x = sx(h).toFixed(1);
    return `<text x="${x}" y="${H - 5}" text-anchor="middle" fill="#7e95ab" font-size="9" font-family="monospace">${String(h).padStart(2, '0')}h</text>`;
  }).join('');

  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    ${gridLines}${xTicks}
    <polyline fill="none" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="3,2" points="${poly(tOut)}"/>
    <polyline fill="none" stroke="#f97316" stroke-width="1.8" points="${poly(tSa)}"/>
    <polyline fill="none" stroke="#4ade80" stroke-width="2.0" points="${poly(tInt)}"/>
  </svg>`;
}

function renderThermalDossier(d) {
  renderCalibrationEvidence(d.calibration_evidence || null);
  const ms = d.mesh_stats;
  const sn = d.solar_now;
  const em = d.envelope_metrics;
  const cm = d.comfort;
  const fr = d.field_ranges;

  $('#proSolverBadge').textContent = `✓ 热工辐射收敛 (${d.solve_ms} ms · ${d.season.label.split(' ')[0]} ${fmtHour(d.hour)} · 高度角 ${sn.altitude_deg}°)`;
  $('#proMeshBadge').textContent = `网格 ${ms.total_nodes}节点/${ms.total_quads}面 · 遮挡体 ${ms.occluder_boxes} · FDM收敛 ${ms.fdm_convergence_c}°C`;

  const chartWrap = $('#proThermalChartWrap');
  if (chartWrap) chartWrap.hidden = false;
  renderThermal24hSvg(d.curves_24h);
  if ($('#proHotspotTitle')) $('#proHotspotTitle').textContent = '热工物理机制诊断';
  if ($('#proMemberTitle')) $('#proMemberTitle').textContent = '逐朝向与表面辐射温度清单';

  const apmvSev = Math.abs(cm.apmv_nv) <= 0.5 ? 'safe' : (Math.abs(cm.apmv_nv) <= 1.0 ? 'warn' : 'alert');
  const kpis = [
    { lbl: '峰值外表面温度 / 气温', val: `${fr.surface_temp_c.max} °C`, sub: `室外干球 ${sn.t_out_c}°C · GHI ${sn.ghi_w_m2} W/m²`, sev: fr.surface_temp_c.max > 55 ? 'warn' : 'safe' },
    { lbl: '外墙传热 K / 热惰性 D', val: `${em.wall_k} / D=${em.wall_d}`, sub: `衰减 ν₀=${em.wall_attenuation_nu0} · 延迟 φ₀=${em.wall_phase_lag_h}h`, sev: em.wall_k > 1.8 ? 'warn' : 'safe' },
    { lbl: '屋面传热 K / 衰减 ν₀', val: `${em.roof_k} / ν₀=${em.roof_attenuation_nu0}`, sub: `屋面延迟 ${em.roof_phase_lag_h}h · 天井遮阳 ${cm.courtyard_shaded_pct}%`, sev: em.roof_k > 2.2 ? 'warn' : 'safe' },
    { lbl: '自然通风适应性 aPMV', val: `${cm.apmv_nv} (${cm.apmv_grade.split(' ')[0]})`, sub: `室温 ${cm.t_in_nv_c}°C · 空调 PMV ${cm.pmv_ac} (PPD ${cm.ppd_ac}%)`, sev: apmvSev },
  ];
  const grid = $('#proKpiGrid');
  grid.innerHTML = '';
  for (const k of kpis) {
    const div = document.createElement('div');
    div.className = 'pro-kpi';
    div.dataset.sev = k.sev;
    div.innerHTML = `<em>${k.lbl}</em><strong>${k.val}</strong><span>${k.sub}</span>`;
    grid.appendChild(div);
  }

  const hs = $('#proHotspots');
  hs.innerHTML = `
    <div class="pro-hotspot">
      <strong>青砖蓄热削峰延迟效应（Crank-Nicolson FDM）</strong>
      外墙对 24h 太阳综合温度波的衰减倍数 <b>ν₀ = ${em.wall_attenuation_nu0}</b>，内表面峰值延迟 <b>φ₀ = ${em.wall_phase_lag_h} 小时</b>；${em.roof_attenuation_nu0 < 4 ? '传统无望板小青瓦屋面衰减仅 ' + em.roof_attenuation_nu0 + '，白天升温快、夜间利于辐射散热，若需显著降夏热可切换「风貌保护改造」对比屋面隔热效果。' : '当前屋面隔热构造已将屋面热波衰减提升至 ' + em.roof_attenuation_nu0 + '。'}
    </div>
    <div class="pro-hotspot" style="border-left-color:#4ade80;">
      <strong>天井微气候遮阳与热舒适（GB/T 50785-2012）</strong>
      当前时刻天井地面几何阴影覆盖率 <b>${cm.courtyard_shaded_pct}%</b>，被动遮阳降温约 <b>${cm.passive_cooling_c}°C</b>；室内自然通风平均辐射温度 MRT = ${cm.t_mrt_nv_c}°C，适应性评价 <b>${cm.apmv_grade}</b>。
    </div>`;

  const sorted = [...(d.surfaces || [])].sort((a, b) => b.summary.max_temp_c - a.summary.max_temp_c);
  const list = $('#proMemberList');
  list.innerHTML = '';
  for (const s of sorted) {
    const row = document.createElement('div');
    row.className = 'pro-mem-row';
    const st = s.summary.max_temp_c > 56 ? 'alert' : (s.summary.max_temp_c > 42 ? 'warn' : 'safe');
    const lbl = s.summary.max_temp_c > 56 ? '高热' : (s.summary.max_temp_c > 42 ? '偏暖' : '凉爽');
    row.innerHTML = `<div class="pro-mem-top"><strong>${s.name}</strong><span class="pro-pill" data-st="${st}">${lbl}</span></div>` +
      `<div class="pro-mem-sub">T均 ${s.summary.mean_temp_c}°C (峰 ${s.summary.max_temp_c}°C) · I均 ${s.summary.mean_irrad_w_m2}W/m² · 日 ${s.summary.mean_daily_kwh}kWh/m² · 阴影 ${s.summary.shaded_pct}%</div>`;
    row.onclick = () => focusItem(s);
    list.appendChild(row);
  }

  const rep = d.report || {};
  $('#proTheoryContent').innerHTML = `
    <div class="pro-theory-sec">
      <h4>一、热物理求解方法与收敛精度</h4>
      <div>地点锚点：${rep.location || ''}</div>
      <div>求解方法：${rep.solver_method || ''}</div>
      <div>本次规模：<b>${ms.total_nodes}</b> 表面节点 / <b>${ms.total_quads}</b> 四边形网格 / <b>${ms.occluder_boxes}</b> 遮挡实体，Crank-Nicolson 3 周期瞬态收敛误差 <b>${ms.fdm_convergence_c} °C</b>。</div>
    </div>
    <div class="pro-theory-sec">
      <h4>二、本次气候边界与围护构造层次</h4>
      <div><b>设计日气候：</b>${d.season.label}<br><small>${d.season.source}</small></div>
      <div style="margin-top:6px;"><b>围护构造：</b>${d.envelope.label}（墙 K=${em.wall_k}, D=${em.wall_d}, ν₀=${em.wall_attenuation_nu0}, φ₀=${em.wall_phase_lag_h}h；屋面 K=${em.roof_k}, ν₀=${em.roof_attenuation_nu0}）</div>
    </div>
    <div class="pro-theory-sec">
      <h4>三、核心辐射、传热与热舒适方程</h4>
      ${(rep.equations || []).map(eq => `<div class="pro-eq">${eq}</div>`).join('')}
    </div>
    <div class="pro-theory-sec">
      <h4>四、国家标准与同行评审文献依据</h4>
      <ul>${(rep.standards || []).map(s => `<li>${s}</li>`).join('')}</ul>
      <ul style="margin-top:6px;">${(rep.references || []).map(r => `<li>${r}</li>`).join('')}</ul>
    </div>
  `;
}

function exportThermalMarkdownReport() {
  const d = state.thermalData;
  if (!d) return;
  const sn = d.solar_now;
  const em = d.envelope_metrics;
  const cm = d.comfort;
  const rep = d.report;
  const lines = [
    `# ${rep.title}`,
    ``,
    `- **项目地点**：${rep.location}`,
    `- **设计日与时刻**：${d.season.label} · 真太阳时 ${fmtHour(d.hour)}（太阳高度角 ${sn.altitude_deg}°，方位角 ${sn.azimuth_deg}°，室外干球 ${sn.t_out_c}°C，水平总辐射 GHI ${sn.ghi_w_m2} W/m²）`,
    `- **围护结构预设**：${d.envelope.label}`,
    `- **求解精度**：${d.mesh_stats.total_nodes} 表面节点 / ${d.mesh_stats.total_quads} 网格 / ${d.mesh_stats.occluder_boxes} 遮挡实体 / Crank-Nicolson 周期收敛误差 \`${d.mesh_stats.fdm_convergence_c} °C\` / 耗时 ${d.solve_ms} ms`,
    ``,
    `## 一、围护结构稳态与瞬态热工指标 (GB 50176-2016)`,
    `| 部位 | 传热系数 K (W/m²·K) | 热惰性指标 D | 24h 温度波衰减倍数 ν₀ | 内表面相位延迟 φ₀ (h) |`,
    `| --- | ---: | ---: | ---: | ---: |`,
    `| 青砖外墙 | ${em.wall_k} | ${em.wall_d} | ${em.wall_attenuation_nu0} | ${em.wall_phase_lag_h} |`,
    `| 青瓦坡屋面 | ${em.roof_k} | ${em.roof_d} | ${em.roof_attenuation_nu0} | ${em.roof_phase_lag_h} |`,
    ``,
    `## 二、室内热舒适度评估 (ISO 7730 & GB/T 50785-2012)`,
    `- 天井地面当前遮阳率：**${cm.courtyard_shaded_pct}%**（夏季微气候被动降温约 **${cm.passive_cooling_c} °C**）`,
    `- 自然通风态：室内气温 ${cm.t_in_nv_c} °C / 平均辐射温度 MRT ${cm.t_mrt_nv_c} °C / Fanger PMV ${cm.pmv_nv} (PPD ${cm.ppd_nv}%) / 适应性 **aPMV = ${cm.apmv_nv} (${cm.apmv_grade})**`,
    `- 空调态参考：Fanger PMV ${cm.pmv_ac} (PPD ${cm.ppd_ac}%)`,
    ``,
    `## 三、各朝向与表面辐射温度汇总`,
    `| 表面名称 | 朝向 | 平均辐射 (W/m²) | 峰值辐射 (W/m²) | 平均表面温度 (°C) | 峰值温度 (°C) | 日累计辐射 (kWh/m²) | 阴影率 (%) |`,
    `| --- | :---: | ---: | ---: | ---: | ---: | ---: | ---: |`,
    ...(d.surfaces || []).map(s => `| ${s.name} | ${s.orientation} | ${s.summary.mean_irrad_w_m2} | ${s.summary.max_irrad_w_m2} | ${s.summary.mean_temp_c} | ${s.summary.max_temp_c} | ${s.summary.mean_daily_kwh} | ${s.summary.shaded_pct} |`),
    ``,
    `## 四、数学方程与权威文献依据`,
    ...(rep.equations || []).map(e => `- \`${e}\``),
    ``,
    ...(rep.standards || []).map(s => `- ${s}`),
    ...(rep.references || []).map(r => `- ${r}`),
  ];
  appendComparison(lines);
  const blob = new Blob(['> 标准宅院预计算结果，仅供方案演示。\n\n', lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `江头建筑Pro热工辐射计算书-${d.season.id}-${Math.round(d.hour)}h.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

async function runThermalSolve(firstFit = false) {
  const token = ++revision;
  probeEl.hidden = true;
  const season = document.querySelector('input[name="thSeason"]:checked')?.value || 'summer_solstice';
  const hour = Number($('#thHourSlider')?.value || 13);
  const envelope = $('#thEnvelope')?.value || 'traditional_240';
  const meshSize = Number($('#thMeshSize')?.value || 0.52);

  $('#proLoading').hidden = false;
  $('#proLoadingText').textContent = '正在读取预计算工况…';
  try {
    const d = await lookup('thermal', {
        season,
        hour,
        envelope,
        mesh_size_m: meshSize,
      });
    if (token !== revision) return;
    state.thermalData = d;
    if (state.activeMod === 'thermal') {
      if (!state.diffMode) rebuildThermalScene();
      renderThermalDossier(d);
      if (firstFit || !camera.position.lengthSq()) setCameraPreset('iso');
    }
  } catch (err) {
    if (token !== revision) return;
    $('#proSolverBadge').textContent = `热工求解异常：${err.message}`;
  } finally {
    if (token === revision) $('#proLoading').hidden = true;
  }
}

// ---------------------------------------------------------------------------
// 10. Pro Lab Step 3: Multi-Zone Airflow Network & CFD Slice + Streamline Renderer
// ---------------------------------------------------------------------------

function computeAirflowRange() {
  if (state.customRange) return state.customRange;
  const d = state.airflowData;
  if (!d) return { min: 0, max: 2, unit: 'm/s', label: '空气流速场 |v|', invert: false };
  const f = state.afField;
  const meta = d.field_ranges?.[f] || { min: 0, max: 2, unit: '', label: f };
  const vals = [];
  if (state.afShowHoriz && d.horizontal_slice?.fields?.[f]) vals.push(...d.horizontal_slice.fields[f]);
  if (state.afShowVert && d.vertical_slice?.fields?.[f]) vals.push(...d.vertical_slice.fields[f]);
  if (!vals.length) return { min: meta.min, max: meta.max, unit: meta.unit, label: meta.label, invert: false };
  let mn = Math.min(...vals);
  let mx = Math.max(...vals);
  if (f !== 'pressure_pa') mn = 0;
  if (mx - mn < 0.05) mx = mn + 0.5;
  return { min: mn, max: mx, unit: meta.unit, label: meta.label, invert: false };
}

function buildCfdSliceMesh(slice, fKey, range, opacity = 0.88) {
  const nodes = slice.nodes || [];
  const quads = slice.quads || [];
  const fVals = slice.fields?.[fKey] || [];
  if (!nodes.length || !quads.length) return null;

  const positions = [];
  const colors = [];
  const quadMeta = [];
  const box = new THREE.Box3();

  const pushV = ni => {
    const [x, y, z] = nodes[ni];
    const p = toWorld(x, y, z);
    positions.push(p[0], p[1], p[2]);
    box.expandByPoint(new THREE.Vector3(p[0], p[1], p[2]));
    const [r, g, b] = sampleColor(valueToNorm(fVals[ni] ?? 0, range), state.afColormap, state.afStepped);
    colors.push(r, g, b);
  };

  for (let qi = 0; qi < quads.length; qi++) {
    const [i0, i1, i2, i3] = quads[qi];
    pushV(i0); pushV(i1); pushV(i2);
    pushV(i0); pushV(i2); pushV(i3);
    quadMeta.push(qi, qi);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    transparent: opacity < 0.99,
    opacity,
    depthWrite: opacity >= 0.95,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData = { kind: 'airflow_slice', data: slice, quadMeta };
  return { mesh, box };
}

function rebuildAirflowScene() {
  if (state.diffMode && !state.customRange) return renderActiveSceneWithDiffSupport();
  clearGroup(femGroup);
  clearGroup(meshLineGroup);
  ghostGroup.visible = false;
  clearGroup(markerGroup);
  state.pickables = [];
  state.afParticles = [];

  const d = state.airflowData;
  if (!d) return;

  const range = computeAirflowRange();
  renderColorbarForMap(range, state.afColormap, state.afStepped);

  const fKey = state.afField;
  const box3 = new THREE.Box3();

  if (state.afShowHoriz && d.horizontal_slice) {
    const res = buildCfdSliceMesh(d.horizontal_slice, fKey, range, 0.88);
    if (res) {
      femGroup.add(res.mesh);
      state.pickables.push(res.mesh);
      box3.union(res.box);
    }
  }
  if (state.afShowVert && d.vertical_slice) {
    const res = buildCfdSliceMesh(d.vertical_slice, fKey, range, 0.72);
    if (res) {
      femGroup.add(res.mesh);
      state.pickables.push(res.mesh);
      box3.union(res.box);
    }
  }

  // Full architectural shell context for Airflow CFD
  if (state.afShowGhost) {
    renderArchitecturalShell(d.ghost_boxes || [], { skipRoof: false });
  }

  // 3D Streamline Tubes + Animated Glowing Velocity Cones
  if (state.afShowStream) {
    for (const st of d.streamlines || []) {
      const pts = (st.points || []).map(p => new THREE.Vector3(...toWorld(p[0], p[1], p[2])));
      if (pts.length < 2) continue;
      const curve = new THREE.CatmullRomCurve3(pts);
      const isStack = st.kind === 'stack_plume';
      const tubeGeo = new THREE.TubeGeometry(curve, 36, isStack ? 0.095 : 0.07, 8, false);
      // Gradient vertex color along streamline: cool cyan intake -> warm coral rising plume
      const posAttr = tubeGeo.attributes.position;
      const cols = new Float32Array(posAttr.count * 3);
      for (let i = 0; i < posAttr.count; i++) {
        const yv = posAttr.getY(i);
        const t = isStack ? Math.max(0, Math.min(1, (yv - 1.0) / 6.0)) : 0.08;
        const cCool = [0.15, 0.78, 0.98];
        const cWarm = [1.0, 0.42, 0.16];
        cols[i * 3] = cCool[0] + (cWarm[0] - cCool[0]) * t;
        cols[i * 3 + 1] = cCool[1] + (cWarm[1] - cCool[1]) * t;
        cols[i * 3 + 2] = cCool[2] + (cWarm[2] - cCool[2]) * t;
      }
      tubeGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const tubeMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.78 });
      markerGroup.add(new THREE.Mesh(tubeGeo, tubeMat));

      // 3 animated cones gliding smoothly along each streamline
      const spd = Math.max(0.10, Math.min(0.45, 0.12 + (st.vel_m_s || 0.4) * 0.12));
      for (let k = 0; k < 3; k++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(0.18, 0.46, 10),
          new THREE.MeshBasicMaterial({ color: isStack ? 0xfbbf24 : 0x38bdf8 })
        );
        markerGroup.add(cone);
        state.afParticles.push({ curve, mesh: cone, t: k / 3, speed: spd });
      }
    }
  }

  if (!box3.isEmpty()) {
    box3.getCenter(state.center);
    const sz = new THREE.Vector3();
    box3.getSize(sz);
    state.radius = Math.max(10, sz.length() * 0.62);
    gridHelper.position.x = state.center.x;
    gridHelper.position.z = state.center.z;
  }
}

function renderAirflowDossier(d) {
  renderCalibrationEvidence(d.calibration_evidence || state.thermalData?.calibration_evidence || null);
  const ns = d.network_stats;
  const gs = d.global_summary;

  const chartWrap = $('#proThermalChartWrap');
  if (chartWrap) chartWrap.hidden = true;
  if ($('#proHotspotTitle')) $('#proHotspotTitle').textContent = '通风驱动机制与死角诊断';
  if ($('#proMemberTitle')) $('#proMemberTitle').textContent = '逐房间多区通风验算清单';

  $('#proSolverBadge').textContent = `✓ 多区气流网络收敛 (${d.solve_ms} ms · ${d.scenario.label})`;
  $('#proMeshBadge').textContent = `区域 ${ns.zone_count} · 孔口 ${ns.link_count} · Newton ${ns.newton_iters}步 · 质量残差 ${ns.mass_residual_kg_s} kg/s`;

  const achSev = d.scenario.id === 'winter_north'
    ? (gs.mean_ach <= 2.5 ? 'safe' : 'warn')
    : (gs.mean_ach >= 5.0 ? 'safe' : (gs.mean_ach >= 2.0 ? 'warn' : 'alert'));

  const kpis = [
    { lbl: '室内平均换气次数 ACH', val: `${gs.mean_ach} h⁻¹`, sub: `门窗最大穿堂风速 ${gs.max_door_vel_m_s} m/s`, sev: achSev },
    { lbl: '天井拔风排风量 / 速度', val: `${gs.skywell_vel_m_s} m/s`, sub: `天井总排风 ${gs.skywell_flow_m3_h} m³/h`, sev: gs.skywell_vel_m_s >= 0.15 ? 'safe' : 'warn' },
    { lbl: '风压 vs 热压主导占比', val: `热压 ${gs.stack_share_pct}%`, sub: `ΔP_s=${gs.stack_head_pa}Pa · ΔP_w=${gs.wind_head_pa}Pa`, sev: 'safe' },
    { lbl: '室内压差 / 体感降温', val: `${gs.pressure_span_pa} Pa`, sub: `自然通风体感降温 ΔT=${gs.mean_perceived_cool_c}°C`, sev: 'safe' },
  ];
  const grid = $('#proKpiGrid');
  grid.innerHTML = '';
  for (const k of kpis) {
    const div = document.createElement('div');
    div.className = 'pro-kpi';
    div.dataset.sev = k.sev;
    div.innerHTML = `<em>${k.lbl}</em><strong>${k.val}</strong><span>${k.sub}</span>`;
    grid.appendChild(div);
  }

  const weakRooms = (d.zones || []).filter(z => z.role !== 'courtyard' && z.ach < 2.0);
  const hs = $('#proHotspots');
  hs.innerHTML = `
    <div class="pro-hotspot">
      <strong>天井烟囱拔风与穿堂风耦合机制（Zhao et al. 2025）</strong>
      当前情景下热压浮升力驱动占比 <b>${gs.stack_share_pct}%</b>（ΔP_s = ${gs.stack_head_pa} Pa），风压驱动 ΔP_w = ${gs.wind_head_pa} Pa；天井拔风井实时抽排热空气 <b>${gs.skywell_flow_m3_h} m³/h</b>，通过堂屋门洞形成连续负压抽吸。
    </div>
    <div class="pro-hotspot" style="border-left-color:${weakRooms.length ? '#f59e0b' : '#4ade80'};">
      <strong>${weakRooms.length ? `低换气区域提示（${weakRooms.length} 处）` : '全屋通风贯通良好'}</strong>
      ${weakRooms.length ? `检测到 ${weakRooms.slice(0, 3).map(z => z.name + '(' + z.ach + 'h⁻¹)').join('、')} 换气率偏低，可对照切换门窗开启度或加大天井连通开敞度观察改善效果。` : '全部室内主要空间均形成有效穿堂/拔风气流通道，无明显滞风死角。'}
    </div>`;

  const sorted = [...(d.zones || [])].sort((a, b) => b.ach - a.ach);
  const list = $('#proMemberList');
  list.innerHTML = '';
  for (const z of sorted) {
    const row = document.createElement('div');
    row.className = 'pro-mem-row';
    const stText = z.status === 'alert' ? '偏弱' : (z.status === 'warn' ? '一般' : '优良');
    row.innerHTML = `<div class="pro-mem-top"><strong>${z.name} (${z.level === 'upper' ? '二层' : '首层'})</strong><span class="pro-pill" data-st="${z.status}">${stText}</span></div>` +
      `<div class="pro-mem-sub">ACH ${z.ach} h⁻¹ · 风速 ${z.mean_vel_m_s} m/s · 静压 ${z.pressure_pa >= 0 ? '+' : ''}${z.pressure_pa} Pa · 流量 ${z.flow_m3_h} m³/h</div>`;
    row.onclick = () => {
      const p = toWorld(z.center[0], z.center[1], z.center[2]);
      controls.target.set(p[0], p[1], p[2]);
      camera.position.set(p[0] + 6.5, p[1] + 5.0, p[2] + 6.5);
      controls.update();
    };
    list.appendChild(row);
  }

  const rep = d.report || {};
  $('#proTheoryContent').innerHTML = `
    <div class="pro-theory-sec">
      <h4>一、多区网络求解收敛精度</h4>
      <div>地点锚点：${rep.location || ''}</div>
      <div>求解方法：${rep.solver_method || ''}</div>
      <div>拓扑规模：<b>${ns.zone_count}</b> 空间节点 / <b>${ns.link_count}</b> 孔口与拔风通道；阻尼 Newton-Raphson 迭代 <b>${ns.newton_iters}</b> 步，全局质量守恒残差 <b>${ns.mass_residual_kg_s} kg/s</b>。</div>
    </div>
    <div class="pro-theory-sec">
      <h4>二、本次气象与门窗边界条件</h4>
      <div><b>气象工况：</b>${d.scenario.label}<br><small>${d.scenario.source}</small></div>
      <div style="margin-top:6px;"><b>门窗边界：</b>${d.opening_mode.label}（门开启率 ${Math.round(d.opening_mode.door_frac * 100)}%，窗开启率 ${Math.round(d.opening_mode.window_frac * 100)}%）</div>
    </div>
    <div class="pro-theory-sec">
      <h4>三、核心多区气流控制方程</h4>
      ${(rep.equations || []).map(eq => `<div class="pro-eq">${eq}</div>`).join('')}
    </div>
    <div class="pro-theory-sec">
      <h4>四、采用标准与国际期刊文献依据</h4>
      <ul>${(rep.standards || []).map(s => `<li>${s}</li>`).join('')}</ul>
      <ul style="margin-top:6px;">${(rep.references || []).map(r => `<li>${r}</li>`).join('')}</ul>
    </div>
  `;
}

function exportAirflowMarkdownReport() {
  const d = state.airflowData;
  if (!d) return;
  const ns = d.network_stats;
  const gs = d.global_summary;
  const rep = d.report;
  const lines = [
    `# ${rep.title}`,
    ``,
    `- **项目地点**：${rep.location}`,
    `- **气象工况**：${d.scenario.label}（风速 ${d.scenario.wind_speed_m_s} m/s，室外气温 ${d.scenario.t_out_c}°C，热压温差 ΔT = ${d.scenario.stack_dt_c}°C）`,
    `- **门窗开启情景**：${d.opening_mode.label}`,
    `- **求解收敛**：${ns.zone_count} 区域 / ${ns.link_count} 孔口通道 / Newton-Raphson ${ns.newton_iters} 步 / 质量守恒残差 \`${ns.mass_residual_kg_s} kg/s\` / 耗时 ${d.solve_ms} ms`,
    ``,
    `## 一、核心通风性能指标`,
    `| 指标 | 求解结果 |`,
    `| --- | ---: |`,
    `| 室内平均换气次数 ACH | ${gs.mean_ach} h⁻¹ |`,
    `| 天井拔风井排风速度 / 排风量 | ${gs.skywell_vel_m_s} m/s (${gs.skywell_flow_m3_h} m³/h) |`,
    `| 门窗通道最大穿堂风速 | ${gs.max_door_vel_m_s} m/s |`,
    `| 热压驱动头 ΔP_s / 风压驱动头 ΔP_w | ${gs.stack_head_pa} Pa / ${gs.wind_head_pa} Pa (热压占比 ${gs.stack_share_pct}%) |`,
    `| 自然通风体感降温 ΔT_eff | ${gs.mean_perceived_cool_c} °C |`,
    ``,
    `## 二、逐空间多区通风验算表`,
    `| 空间 | 楼层 | 体积 (m³) | 静压 (Pa) | 流量 (m³/h) | 换气次数 ACH (h⁻¹) | 平均风速 (m/s) | 体感降温 (°C) |`,
    `| --- | :---: | ---: | ---: | ---: | ---: | ---: | ---: |`,
    ...(d.zones || []).map(z => `| ${z.name} | ${z.level === 'upper' ? '二层' : '首层'} | ${z.volume_m3} | ${z.pressure_pa} | ${z.flow_m3_h} | ${z.ach} | ${z.mean_vel_m_s} | ${z.perceived_cool_c} |`),
    ``,
    `## 三、控制方程与文献依据`,
    ...(rep.equations || []).map(e => `- \`${e}\``),
    ``,
    ...(rep.standards || []).map(s => `- ${s}`),
    ...(rep.references || []).map(r => `- ${r}`),
  ];
  appendComparison(lines);
  const blob = new Blob(['> 标准宅院预计算结果，仅供方案演示。\n\n', lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `江头建筑Pro多区通风流场计算书-${d.scenario.id}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

async function runAirflowSolve(firstFit = false) {
  const token = ++revision;
  probeEl.hidden = true;
  const scenario = document.querySelector('input[name="afScenario"]:checked')?.value || 'summer_south';
  const openingMode = $('#afOpeningMode')?.value || 'full_open';

  $('#proLoading').hidden = false;
  $('#proLoadingText').textContent = '正在读取预计算工况…';
  try {
    const d = await lookup('airflow', {
        scenario,
        opening_mode: openingMode,
      });
    if (token !== revision) return;
    state.airflowData = d;
    if (state.activeMod === 'airflow') {
      if (!state.diffMode) rebuildAirflowScene();
      renderAirflowDossier(d);
      if (firstFit || !camera.position.lengthSq()) setCameraPreset('iso');
    }
  } catch (err) {
    if (token !== revision) return;
    $('#proSolverBadge').textContent = `流场求解异常：${err.message}`;
  } finally {
    if (token === revision) $('#proLoading').hidden = true;
  }
}

// ---------------------------------------------------------------------------
// 11. Pro Lab Step 4: GB 50033-2013 CIE Daylight Factor 0.75m Workplane Renderer
// ---------------------------------------------------------------------------

function computeDaylightRange() {
  if (state.customRange) return state.customRange;
  const d = state.daylightData;
  if (!d) return { min: 0, max: 10, unit: '%', label: '采光系数 DF', invert: false };
  const f = state.dlField;
  const meta = d.field_ranges?.[f] || { min: 0, max: 10, unit: '%', label: f };
  // Use clean architectural cap (0..10% DF or 0..1350 lx) so indoor 0–3.3% compliance contrast stays vivid!
  return { min: 0, max: meta.max, unit: meta.unit, label: meta.label, invert: false };
}

function rebuildDaylightScene() {
  if (state.diffMode && !state.customRange) return renderActiveSceneWithDiffSupport();
  clearGroup(femGroup);
  clearGroup(meshLineGroup);
  ghostGroup.visible = false;
  clearGroup(markerGroup);
  state.pickables = [];
  state.afParticles = [];

  const d = state.daylightData;
  if (!d) return;

  const range = computeDaylightRange();
  renderColorbarForMap(range, state.dlColormap, state.dlStepped);

  const fKey = state.dlField;
  const box3 = new THREE.Box3();

  for (const rm of d.rooms || []) {
    if (state.dlLevel !== 'all' && rm.level !== state.dlLevel) continue;
    const nodes = rm.nodes || [];
    const quads = rm.quads || [];
    const fVals = rm.fields?.[fKey] || [];
    if (!nodes.length || !quads.length) continue;

    const positions = [];
    const colors = [];
    const linePos = [];
    const quadMeta = [];

    const pushV = ni => {
      const [x, y, z] = nodes[ni];
      const p = toWorld(x, y, z);
      positions.push(p[0], p[1], p[2]);
      box3.expandByPoint(new THREE.Vector3(p[0], p[1], p[2]));
      const [r, g, b] = sampleColor(valueToNorm(fVals[ni] ?? 0, range), state.dlColormap, state.dlStepped);
      colors.push(r, g, b);
      return p;
    };

    for (let qi = 0; qi < quads.length; qi++) {
      const [i0, i1, i2, i3] = quads[qi];
      const n0 = nodes[i0], n1 = nodes[i1], n2 = nodes[i2], n3 = nodes[i3];
      const v0 = fVals[i0] ?? 0, v1 = fVals[i1] ?? 0, v2 = fVals[i2] ?? 0, v3 = fVals[i3] ?? 0;
      const evalPt = (u, v) => {
        const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w11 = u * v, w01 = (1 - u) * v;
        const ax = w00 * n0[0] + w10 * n1[0] + w11 * n2[0] + w01 * n3[0];
        const ay = w00 * n0[1] + w10 * n1[1] + w11 * n2[1] + w01 * n3[1];
        const az = w00 * n0[2] + w10 * n1[2] + w11 * n2[2] + w01 * n3[2];
        const val = w00 * v0 + w10 * v1 + w11 * v2 + w01 * v3;
        return { p: toWorld(ax, ay, az), val };
      };
      const pushSub = (pt) => {
        positions.push(pt.p[0], pt.p[1], pt.p[2]);
        box3.expandByPoint(new THREE.Vector3(pt.p[0], pt.p[1], pt.p[2]));
        const [r, g, b] = sampleColor(valueToNorm(pt.val, range), state.dlColormap, state.dlStepped);
        colors.push(r, g, b);
      };
      for (let su = 0; su < 2; su++) {
        for (let sv = 0; sv < 2; sv++) {
          const u0 = su / 2, u1 = (su + 1) / 2, t0 = sv / 2, t1 = (sv + 1) / 2;
          const c00 = evalPt(u0, t0), c10 = evalPt(u1, t0), c11 = evalPt(u1, t1), c01 = evalPt(u0, t1);
          pushSub(c00); pushSub(c10); pushSub(c11);
          pushSub(c00); pushSub(c11); pushSub(c01);
          quadMeta.push(qi, qi);
        }
      }
      if (state.dlShowMesh) {
        const p0 = toWorld(n0[0], n0[1], n0[2]), p1 = toWorld(n1[0], n1[1], n1[2]);
        const p2 = toWorld(n2[0], n2[1], n2[2]), p3 = toWorld(n3[0], n3[1], n3[2]);
        linePos.push(
          p0[0], p0[1], p0[2], p1[0], p1[1], p1[2],
          p1[0], p1[1], p1[2], p2[0], p2[1], p2[2],
          p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
          p3[0], p3[1], p3[2], p0[0], p0[1], p0[2]
        );
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData = { kind: 'daylight_room', data: rm, quadMeta };
    femGroup.add(mesh);
    state.pickables.push(mesh);

    if (state.dlShowMesh && linePos.length) {
      const lGeo = new THREE.BufferGeometry();
      lGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
      meshLineGroup.add(new THREE.LineSegments(lGeo, new THREE.LineBasicMaterial({ color: 0x0b1016, transparent: true, opacity: 0.34 })));
    }
  }

  if (state.dlShowGhost) {
    renderArchitecturalShell(d.ghost_boxes || [], { skipRoof: true });
  }

  if (!box3.isEmpty()) {
    box3.getCenter(state.center);
    const sz = new THREE.Vector3();
    box3.getSize(sz);
    state.radius = Math.max(10, sz.length() * 0.62);
    gridHelper.position.x = state.center.x;
    gridHelper.position.z = state.center.z;
  }
}

function renderDaylightDossier(d) {
  renderCalibrationEvidence(d.calibration_evidence || state.thermalData?.calibration_evidence || null);
  const ms = d.mesh_stats;
  const gs = d.global_summary;
  const cl = d.climate;

  const chartWrap = $('#proThermalChartWrap');
  if (chartWrap) chartWrap.hidden = true;
  if ($('#proHotspotTitle')) $('#proHotspotTitle').textContent = 'GB 50033-2013 天然采光评估诊断';
  if ($('#proMemberTitle')) $('#proMemberTitle').textContent = '逐房间 0.75m 工作面采光验算表';

  $('#proSolverBadge').textContent = `✓ CIE 半球光线采光收敛 (${d.solve_ms} ms · 桂林${cl.zone} K=${cl.k_climate})`;
  $('#proMeshBadge').textContent = `房间 ${ms.room_count} · 测点 ${ms.total_nodes} · 光线 ${ms.total_rays_traced}条 · 镂空墙体块 ${ms.perforated_wall_blocks}`;

  const dfSev = gs.avg_df_pct >= cl.target_df_pct ? 'safe' : (gs.avg_df_pct >= 2.0 ? 'warn' : 'alert');
  const kpis = [
    { lbl: '整栋面积加权 DF_avg', val: `${gs.avg_df_pct} %`, sub: `桂林Ⅳ区标准 ≥ ${cl.target_df_pct}% (K=1.10)`, sev: dfSev },
    { lbl: '平均工作面照度 E_wp', val: `${gs.avg_lux} lx`, sub: `室外全阴天设计照度 E_s = 13,500 lx`, sev: dfSev },
    { lbl: '有效采光面积达标率', val: `${gs.area_pass_pct} %`, sub: `达标 ${gs.counts.safe} · 偏弱 ${gs.counts.warn} · 偏暗 ${gs.counts.alert}`, sev: gs.area_pass_pct >= 85 ? 'safe' : 'warn' },
    { lbl: '平均采光均匀度 U₀', val: `${gs.mean_uniformity_u0}`, sub: `室内反射比 ρ = ${d.reflectance.rho_avg} · 透光 τ = ${d.glazing.tau_total}`, sev: gs.mean_uniformity_u0 >= 0.35 ? 'safe' : 'warn' },
  ];
  const grid = $('#proKpiGrid');
  grid.innerHTML = '';
  for (const k of kpis) {
    const div = document.createElement('div');
    div.className = 'pro-kpi';
    div.dataset.sev = k.sev;
    div.innerHTML = `<em>${k.lbl}</em><strong>${k.val}</strong><span>${k.sub}</span>`;
    grid.appendChild(div);
  }

  const darkRooms = (d.rooms || []).filter(r => r.summary.status !== 'safe');
  const hs = $('#proHotspots');
  hs.innerHTML = `
    <div class="pro-hotspot">
      <strong>CIE 全阴天立体角采样 + BRE 内反射机制</strong>
      当前窗棂综合透光率 <b>τ = ${d.glazing.tau_total}</b>，室内平均反射比 <b>ρ = ${d.reflectance.rho_avg}</b>；全屋加权采光系数 <b>${gs.avg_df_pct}%</b>（工作面照度 <b>${gs.avg_lux} lx</b>）。可对比切换「白灰粉刷内墙」与「深杉木青砖内壁」直观观察 BRE 内反射分量 IRC 对进深暗区的提亮作用。
    </div>
    <div class="pro-hotspot" style="border-left-color:${darkRooms.length ? '#f59e0b' : '#4ade80'};">
      <strong>${darkRooms.length ? `低于 GB 50033 标准房间（${darkRooms.length} 间）` : '全部房间均达到 GB 50033-2013 桂林 Ⅳ 类区标准'}</strong>
      ${darkRooms.length ? `需关注：${darkRooms.slice(0, 4).map(r => r.name + '(' + r.summary.df_avg_pct + '%)').join('、')}，建议提高内墙浅色白灰反射比或更换高透中空玻璃。` : '每间房 0.75m 工作面平均采光系数均 ≥ 3.30%，天然采光条件优异。'}
    </div>`;

  const sorted = [...(d.rooms || [])].sort((a, b) => a.summary.df_avg_pct - b.summary.df_avg_pct);
  const list = $('#proMemberList');
  list.innerHTML = '';
  for (const rm of sorted) {
    const s = rm.summary;
    const row = document.createElement('div');
    row.className = 'pro-mem-row';
    const stText = s.status === 'alert' ? '偏暗' : (s.status === 'warn' ? '偏弱' : '达标');
    row.innerHTML = `<div class="pro-mem-top"><strong>${rm.name} (${rm.level === 'upper' ? '二层' : '首层'})</strong><span class="pro-pill" data-st="${s.status}">${stText}</span></div>` +
      `<div class="pro-mem-sub">DF均 ${s.df_avg_pct}% (${s.df_min_pct}–${s.df_max_pct}%) · ${s.lux_avg}lx · IRC ${s.irc_pct}% · U₀=${s.uniformity_u0}</div>`;
    row.onclick = () => {
      const p = toWorld(rm.center[0], rm.center[1], rm.center[2]);
      controls.target.set(p[0], p[1], p[2]);
      camera.position.set(p[0] + 5.5, p[1] + 5.0, p[2] + 5.5);
      controls.update();
    };
    list.appendChild(row);
  }

  const rep = d.report || {};
  $('#proTheoryContent').innerHTML = `
    <div class="pro-theory-sec">
      <h4>一、采光仿真规模与光气候锚点</h4>
      <div>光气候锚点：${rep.location || ''}</div>
      <div>计算方法：${rep.solver_method || ''}</div>
      <div>本次规模：<b>${ms.room_count}</b> 室内空间 / <b>${ms.total_nodes}</b> 工作面测点 / <b>${ms.total_rays_traced}</b> 条三维 CIE 天空光线，穿透 <b>${ms.perforated_wall_blocks}</b> 个镂空墙体与挑檐实体块。</div>
    </div>
    <div class="pro-theory-sec">
      <h4>二、本次窗棂透光与内反射参数</h4>
      <div><b>窗棂透光：</b>${d.glazing.label}<br><small>${d.glazing.source}</small></div>
      <div style="margin-top:6px;"><b>室内界面反射：</b>${d.reflectance.label}<br><small>${d.reflectance.source}</small></div>
    </div>
    <div class="pro-theory-sec">
      <h4>三、核心 CIE 与 BRE 采光方程</h4>
      ${(rep.equations || []).map(eq => `<div class="pro-eq">${eq}</div>`).join('')}
    </div>
    <div class="pro-theory-sec">
      <h4>四、采用国家标准与学术文献依据</h4>
      <ul>${(rep.standards || []).map(s => `<li>${s}</li>`).join('')}</ul>
      <ul style="margin-top:6px;">${(rep.references || []).map(r => `<li>${r}</li>`).join('')}</ul>
    </div>
  `;
}

function exportDaylightMarkdownReport() {
  const d = state.daylightData;
  if (!d) return;
  const ms = d.mesh_stats;
  const gs = d.global_summary;
  const cl = d.climate;
  const rep = d.report;
  const lines = [
    `# ${rep.title}`,
    ``,
    `- **项目光气候**：${rep.location}`,
    `- **窗棂透光配置**：${d.glazing.label}`,
    `- **室内界面反射**：${d.reflectance.label}`,
    `- **仿真精度**：${ms.room_count} 间室内空间 / ${ms.total_nodes} 个 0.75m 工作面测点 / ${ms.total_rays_traced} 条 CIE 半球光线 / 耗时 ${d.solve_ms} ms`,
    ``,
    `## 一、整栋采光核心指标汇总`,
    `| 指标 | 仿真结果 | 规范基准 (GB 50033-2013) |`,
    `| --- | ---: | ---: |`,
    `| 面积加权平均采光系数 DF_avg | ${gs.avg_df_pct} % | ≥ ${cl.target_df_pct} % (Ⅳ类区 K=1.10) |`,
    `| 工作面平均天然光照度 E_wp | ${gs.avg_lux} lx | E_s = 13,500 lx |`,
    `| 有效采光面积达标率 (≥1.5%) | ${gs.area_pass_pct} % | — |`,
    `| 平均采光均匀度 U₀ | ${gs.mean_uniformity_u0} | — |`,
    ``,
    `## 二、逐房间 0.75m 工作面采光系数验算表`,
    `| 房间 | 楼层 | 面积 (m²) | 窗洞面积 (m²) | 平均 DF (%) | 最低–最高 DF (%) | 内反射 IRC (%) | 平均照度 (lx) | 均匀度 U₀ | 状态 |`,
    `| --- | :---: | ---: | ---: | ---: | :---: | ---: | ---: | ---: | :---: |`,
    ...(d.rooms || []).map(r => `| ${r.name} | ${r.level === 'upper' ? '二层' : '首层'} | ${r.area_m2} | ${r.aperture_area_m2} | ${r.summary.df_avg_pct} | ${r.summary.df_min_pct}–${r.summary.df_max_pct} | ${r.summary.irc_pct} | ${r.summary.lux_avg} | ${r.summary.uniformity_u0} | ${r.summary.status} |`),
    ``,
    `## 三、控制方程与权威文献依据`,
    ...(rep.equations || []).map(e => `- \`${e}\``),
    ``,
    ...(rep.standards || []).map(s => `- ${s}`),
    ...(rep.references || []).map(r => `- ${r}`),
  ];
  appendComparison(lines);
  const blob = new Blob(['> 标准宅院预计算结果，仅供方案演示。\n\n', lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `江头建筑Pro采光系数DF计算书-${d.glazing.id}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

async function runDaylightSolve(firstFit = false) {
  const token = ++revision;
  probeEl.hidden = true;
  const glazing = document.querySelector('input[name="dlGlazing"]:checked')?.value || 'lattice_glass';
  const reflectance = $('#dlReflectance')?.value || 'lime_plaster';
  const meshSize = Number($('#dlMeshSize')?.value || 0.55);

  $('#proLoading').hidden = false;
  $('#proLoadingText').textContent = '正在读取预计算工况…';
  try {
    const d = await lookup('daylight', {
        glazing,
        reflectance,
        mesh_size_m: meshSize,
      });
    if (token !== revision) return;
    state.daylightData = d;
    if (state.activeMod === 'daylight') {
      if (!state.diffMode) rebuildDaylightScene();
      renderDaylightDossier(d);
      if (firstFit || !camera.position.lengthSq()) setCameraPreset('iso');
    }
  } catch (err) {
    if (token !== revision) return;
    $('#proSolverBadge').textContent = `采光求解异常：${err.message}`;
  } finally {
    if (token === revision) $('#proLoading').hidden = true;
  }
}

function switchLabModule(mod, restore = false) {
  state.diffMode = false;
  revision++;
  $('#proLoading').hidden = true;
  state.activeMod = mod;
  $('.pro-left').scrollTop = 0;
  $('#tabSummary').scrollTop = 0;
  document.querySelectorAll('.pro-mod-btn[data-mod]').forEach(b => {
    b.dataset.active = b.dataset.mod === mod ? 'true' : 'false';
  });
  $('#femControls').hidden = mod !== 'fem';
  $('#thermalControls').hidden = mod !== 'thermal';
  $('#airflowControls').hidden = mod !== 'airflow';
  $('#daylightControls').hidden = mod !== 'daylight';
  probeEl.hidden = true;
  state.afParticles = [];
  // Always resolve the selected controls, including after a fast module switch.
  const first = !camera.position.lengthSq();
  syncCompareUi();
  if (!restore) void reloaders[mod](first);
}

document.querySelectorAll('.pro-mod-btn[data-mod]').forEach(btn => {
  btn.onclick = () => {
    if (demoIndex >= 0) setDemo(demoCases.findIndex(([mod]) => mod === btn.dataset.mod));
    else switchLabModule(btn.dataset.mod);
  };
});

$('#thSolveBtn')?.addEventListener('click', () => void runThermalSolve(false));
document.querySelectorAll('input[name="thSeason"]').forEach(inp => {
  inp.addEventListener('change', () => void runThermalSolve(false));
});
$('#thEnvelope')?.addEventListener('change', () => void runThermalSolve(false));
$('#thMeshSize')?.addEventListener('change', () => void runThermalSolve(false));
$('#thHourSlider')?.addEventListener('input', e => {
  $('#thHourVal').textContent = fmtHour(Number(e.target.value));
});
$('#thHourSlider')?.addEventListener('change', () => void runThermalSolve(false));

$('#thFieldSelect')?.addEventListener('change', e => {
  state.thField = e.target.value;
  rebuildThermalScene();
});
$('#thColormapSelect')?.addEventListener('change', e => {
  state.thColormap = e.target.value;
  rebuildThermalScene();
});
$('#thScopeSeg')?.querySelectorAll('button').forEach(btn => {
  btn.onclick = () => {
    state.thScope = btn.dataset.thScope;
    $('#thScopeSeg').querySelectorAll('button').forEach(b => { b.dataset.active = b === btn ? 'true' : 'false'; });
    rebuildThermalScene();
  };
});
$('#chkThIso')?.addEventListener('change', e => { state.thShowIso = e.target.checked; rebuildThermalScene(); });
$('#chkThMesh')?.addEventListener('change', e => { state.thShowMesh = e.target.checked; rebuildThermalScene(); });
$('#chkThSun')?.addEventListener('change', e => { state.thShowSun = e.target.checked; rebuildThermalScene(); });
$('#chkThStepped')?.addEventListener('change', e => { state.thStepped = e.target.checked; rebuildThermalScene(); });

$('#afSolveBtn')?.addEventListener('click', () => void runAirflowSolve(false));
document.querySelectorAll('input[name="afScenario"]').forEach(inp => {
  inp.addEventListener('change', () => void runAirflowSolve(false));
});
$('#afOpeningMode')?.addEventListener('change', () => void runAirflowSolve(false));
$('#afFieldSelect')?.addEventListener('change', e => { state.afField = e.target.value; rebuildAirflowScene(); });
$('#afColormapSelect')?.addEventListener('change', e => { state.afColormap = e.target.value; rebuildAirflowScene(); });
$('#chkAfHoriz')?.addEventListener('change', e => { state.afShowHoriz = e.target.checked; rebuildAirflowScene(); });
$('#chkAfVert')?.addEventListener('change', e => { state.afShowVert = e.target.checked; rebuildAirflowScene(); });
$('#chkAfStream')?.addEventListener('change', e => { state.afShowStream = e.target.checked; rebuildAirflowScene(); });
$('#chkAfGhost')?.addEventListener('change', e => { state.afShowGhost = e.target.checked; rebuildAirflowScene(); });
$('#chkAfStepped')?.addEventListener('change', e => { state.afStepped = e.target.checked; rebuildAirflowScene(); });

$('#dlSolveBtn')?.addEventListener('click', () => void runDaylightSolve(false));
document.querySelectorAll('input[name="dlGlazing"]').forEach(inp => {
  inp.addEventListener('change', () => void runDaylightSolve(false));
});
$('#dlReflectance')?.addEventListener('change', () => void runDaylightSolve(false));
$('#dlMeshSize')?.addEventListener('change', () => void runDaylightSolve(false));
$('#dlFieldSelect')?.addEventListener('change', e => { state.dlField = e.target.value; rebuildDaylightScene(); });
$('#dlColormapSelect')?.addEventListener('change', e => { state.dlColormap = e.target.value; rebuildDaylightScene(); });
$('#dlLevelSeg')?.querySelectorAll('button').forEach(btn => {
  btn.onclick = () => {
    state.dlLevel = btn.dataset.dlLvl;
    $('#dlLevelSeg').querySelectorAll('button').forEach(b => { b.dataset.active = b === btn ? 'true' : 'false'; });
    rebuildDaylightScene();
  };
});
$('#chkDlMesh')?.addEventListener('change', e => { state.dlShowMesh = e.target.checked; rebuildDaylightScene(); });
$('#chkDlGhost')?.addEventListener('change', e => { state.dlShowGhost = e.target.checked; rebuildDaylightScene(); });
$('#chkDlStepped')?.addEventListener('change', e => { state.dlStepped = e.target.checked; rebuildDaylightScene(); });

// ---------------------------------------------------------------------------
// 12. Pro Lab Step 5: A/B Scenario Comparison, Diverging B-A Diff Contour &
//     4-Domain Unified Academic Engineering Report Export
// ---------------------------------------------------------------------------

function _activeModData() {
  if (state.activeMod === 'fem') return state.femData;
  if (state.activeMod === 'thermal') return state.thermalData;
  if (state.activeMod === 'airflow') return state.airflowData;
  if (state.activeMod === 'daylight') return state.daylightData;
  return null;
}

function _scenarioTag(mod, d) {
  if (!d) return '—';
  if (mod === 'fem') return `${d.load_case.label.split(' (')[0]} · ${d.masonry.label} · 榫卯K=${d.timber.k_theta_knm_rad}`;
  if (mod === 'thermal') return `${d.season.label.split(' ')[0]} ${fmtHour(d.hour)} · ${d.envelope.label}`;
  if (mod === 'airflow') return `${d.scenario.label.split('（')[0]} · ${d.opening_mode.label.split('（')[0]}`;
  if (mod === 'daylight') return `τ=${d.glazing.tau_total} · ρ=${d.reflectance.rho_avg}`;
  return '—';
}

function appendComparison(lines) {
  const mod = state.activeMod;
  const base = state.baselines[mod];
  if (!base) return;
  const current = _activeModData();
  lines.push('', '## 工况对比', 'A · ' + _scenarioTag(mod, base), '', 'B · ' + _scenarioTag(mod, current), '',
    '| 指标 | 基准 A | 当前 B | 变化量 Δ |', '| --- | ---: | ---: | ---: |');
  for (const row of _buildCompareRows(mod, base, current)) {
    lines.push('| ' + [row.lbl, row.aStr, row.bStr, row.dStr].join(' | ') + ' |');
  }
}

function _buildCompareRows(mod, a, b) {
  const mk = (lbl, va, vb, unit, lowerBetter) => {
    const da = Number(va ?? 0), db = Number(vb ?? 0);
    const diff = db - da;
    const prec = Math.abs(da) < 1 && Math.abs(db) < 1 ? 3 : (Math.abs(da) < 20 ? 2 : 1);
    const eps = Math.max(1e-4, Math.abs(da) * 0.005);
    const dir = Math.abs(diff) <= eps ? 'flat' : ((lowerBetter ? diff < 0 : diff > 0) ? 'better' : 'worse');
    const sign = diff > 0 ? '+' : '';
    const pct = Math.abs(da) > 1e-4 ? ` (${sign}${((diff / Math.abs(da)) * 100).toFixed(0)}%)` : '';
    return { lbl, aStr: `${da.toFixed(prec)}${unit}`, bStr: `${db.toFixed(prec)}${unit}`, dStr: `${sign}${diff.toFixed(prec)}${pct}`, dir };
  };
  if (mod === 'fem') {
    return [
      mk('青砖最大主拉 σ₁', a.global_summary.max_wall_s1_mpa, b.global_summary.max_wall_s1_mpa, 'MPa', true),
      mk('青砖最大等效应力', a.global_summary.max_wall_vm_mpa, b.global_summary.max_wall_vm_mpa, 'MPa', true),
      mk('杉木梁最大应力', a.global_summary.max_beam_vm_mpa, b.global_summary.max_beam_vm_mpa, 'MPa', true),
      mk('杉木梁最大挠度', a.global_summary.max_beam_disp_mm, b.global_summary.max_beam_disp_mm, 'mm', true),
      mk('预警构件数', a.global_summary.counts.alert, b.global_summary.counts.alert, '个', true),
    ];
  }
  if (mod === 'thermal') {
    return [
      mk('峰值外表面温度', a.field_ranges.surface_temp_c.max, b.field_ranges.surface_temp_c.max, '°C', true),
      mk('外墙传热系数 K', a.envelope_metrics.wall_k, b.envelope_metrics.wall_k, '', true),
      mk('外墙热波衰减 ν₀', a.envelope_metrics.wall_attenuation_nu0, b.envelope_metrics.wall_attenuation_nu0, '', false),
      mk('屋面热波衰减 ν₀', a.envelope_metrics.roof_attenuation_nu0, b.envelope_metrics.roof_attenuation_nu0, '', false),
      mk('自然通风 |aPMV|', Math.abs(a.comfort.apmv_nv), Math.abs(b.comfort.apmv_nv), '', true),
    ];
  }
  if (mod === 'airflow') {
    const winter = b.scenario.id === 'winter_north';
    return [
      mk('平均换气次数 ACH', a.global_summary.mean_ach, b.global_summary.mean_ach, 'h⁻¹', winter),
      mk('天井拔风排风量', a.global_summary.skywell_flow_m3_h, b.global_summary.skywell_flow_m3_h, 'm³/h', winter),
      mk('最大穿堂风速', a.global_summary.max_door_vel_m_s, b.global_summary.max_door_vel_m_s, 'm/s', winter),
      mk('热压驱动占比', a.global_summary.stack_share_pct, b.global_summary.stack_share_pct, '%', false),
      mk('体感降温 ΔT', a.global_summary.mean_perceived_cool_c, b.global_summary.mean_perceived_cool_c, '°C', false),
    ];
  }
  if (mod === 'daylight') {
    return [
      mk('整栋平均 DF_avg', a.global_summary.avg_df_pct, b.global_summary.avg_df_pct, '%', false),
      mk('平均工作面照度', a.global_summary.avg_lux, b.global_summary.avg_lux, 'lx', false),
      mk('达标面积率', a.global_summary.area_pass_pct, b.global_summary.area_pass_pct, '%', false),
      mk('采光均匀度 U₀', a.global_summary.mean_uniformity_u0, b.global_summary.mean_uniformity_u0, '', false),
      mk('GB50033 达标间数', a.global_summary.counts.safe, b.global_summary.counts.safe, '间', false),
    ];
  }
  return [];
}

function syncCompareUi() {
  const mod = state.activeMod;
  const baseA = state.baselines[mod];
  const curB = _activeModData();
  const pinBtn = $('#proPinBaseline');
  const diffBtn = $('#proDiffToggle');
  const card = $('#proCompareCard');

  if (pinBtn) {
    pinBtn.dataset.pinned = baseA ? 'true' : 'false';
    pinBtn.textContent = baseA ? '更新基准 A' : '设为基准 A';
  }
  if (diffBtn) {
    diffBtn.disabled = !baseA;
    if (!baseA) state.diffMode = false;
    diffBtn.dataset.active = state.diffMode ? 'true' : 'false';
  }
  if (!card) return;
  if (!baseA || !curB) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  $('#proCompareMeta').innerHTML = `<div><b>A:</b> ${_scenarioTag(mod, baseA)}</div><div><b>B:</b> ${_scenarioTag(mod, curB)}</div>`;
  const rowsEl = $('#proCompareRows');
  rowsEl.innerHTML = '';
  for (const r of _buildCompareRows(mod, baseA, curB)) {
    const div = document.createElement('div');
    div.className = 'pro-cmp-row';
    div.innerHTML = `<span class="pro-cmp-lbl">${r.lbl}</span><span class="pro-cmp-a">${r.aStr}</span><span class="pro-cmp-b">${r.bStr}</span><span class="pro-cmp-d" data-dir="${r.dir}">${r.dStr}</span>`;
    rowsEl.appendChild(div);
  }
}

function buildDiffDataClone(mod, baseA, curB) {
  if (!baseA || !curB) return null;
  if (baseA.mesh_size_m !== curB.mesh_size_m ||
      baseA.mesh_stats?.total_nodes !== curB.mesh_stats?.total_nodes) return null;
  const clone = JSON.parse(JSON.stringify(curB));
  const subField = (arrA, arrB) => {
    if (!arrA || !arrB || arrA.length !== arrB.length) return null;
    return arrB.map((v, i) => +(Number(v) - Number(arrA[i])).toFixed(4));
  };
  let matched = 0;
  if (mod === 'fem') {
    const mapA = Object.fromEntries([...(baseA.walls || []), ...(baseA.beams || [])].map(x => [x.id, x]));
    for (const item of [...(clone.walls || []), ...(clone.beams || [])]) {
      const ref = mapA[item.id];
      if (!ref) continue;
      for (const fk of Object.keys(item.fields || {})) {
        const dArr = subField(ref.fields?.[fk], item.fields[fk]);
        if (dArr) { item.fields[fk] = dArr; matched++; }
      }
    }
  } else if (mod === 'thermal') {
    const mapA = Object.fromEntries((baseA.surfaces || []).map(x => [x.id, x]));
    for (const s of clone.surfaces || []) {
      const ref = mapA[s.id];
      if (!ref) continue;
      for (const fk of Object.keys(s.fields || {})) {
        const dArr = subField(ref.fields?.[fk], s.fields[fk]);
        if (dArr) { s.fields[fk] = dArr; matched++; }
      }
    }
  } else if (mod === 'airflow') {
    for (const key of ['horizontal_slice', 'vertical_slice']) {
      const sa = baseA[key], sb = clone[key];
      if (!sa || !sb) continue;
      for (const fk of Object.keys(sb.fields || {})) {
        const dArr = subField(sa.fields?.[fk], sb.fields[fk]);
        if (dArr) { sb.fields[fk] = dArr; matched++; }
      }
    }
  } else if (mod === 'daylight') {
    const mapA = Object.fromEntries((baseA.rooms || []).map(x => [x.id, x]));
    for (const rm of clone.rooms || []) {
      const ref = mapA[rm.id];
      if (!ref) continue;
      for (const fk of Object.keys(rm.fields || {})) {
        const dArr = subField(ref.fields?.[fk], rm.fields[fk]);
        if (dArr) { rm.fields[fk] = dArr; matched++; }
      }
    }
  }
  return matched > 0 ? clone : null;
}

function renderActiveSceneWithDiffSupport() {
  const mod = state.activeMod;
  const baseA = state.baselines[mod];
  const curB = _activeModData();
  if (!curB || !baseA) state.diffMode = false;
  syncCompareUi();
  if (!curB) return;

  if (!state.diffMode) {
    if (mod === 'fem') rebuildFemScene();
    else if (mod === 'thermal') rebuildThermalScene();
    else if (mod === 'airflow') rebuildAirflowScene();
    else if (mod === 'daylight') rebuildDaylightScene();
    return;
  }

  const diffObj = buildDiffDataClone(mod, baseA, curB);
  if (!diffObj) {
    state.diffMode = false;
    renderActiveSceneWithDiffSupport();
    $('#proSolverBadge').textContent = '⚠ 网格步长不同，无法逐节点作差（请保持 A/B 相同网格步长）';
    return;
  }

  // Temporarily swap data + diverging blue-white-red colormap + symmetric [-M, +M] range
  const mapKey = {fem:'colormap', thermal:'thColormap', airflow:'afColormap', daylight:'dlColormap'}[mod];
  const savedMap = state[mapKey];
  const fKey = mod === 'fem' ? state.field : (mod === 'thermal' ? state.thField : (mod === 'airflow' ? state.afField : state.dlField));

  // Compute symmetric max abs diff for diverging colorbar
  const vals = [];
  if (mod === 'fem') {
    if (state.scope !== 'beams') for (const w of diffObj.walls || []) vals.push(...(w.fields?.[fKey] || []));
    if (state.scope !== 'walls') for (const b of diffObj.beams || []) vals.push(...(b.fields?.[fKey] || []));
  } else if (mod === 'thermal') {
    for (const s of diffObj.surfaces || []) if (state.thScope === 'all' || s.group === state.thScope) vals.push(...(s.fields?.[fKey] || []));
  } else if (mod === 'airflow') {
    if (state.afShowHoriz) vals.push(...(diffObj.horizontal_slice?.fields?.[fKey] || []));
    if (state.afShowVert) vals.push(...(diffObj.vertical_slice?.fields?.[fKey] || []));
  } else if (mod === 'daylight') {
    for (const r of diffObj.rooms || []) if (state.dlLevel === 'all' || r.level === state.dlLevel) vals.push(...(r.fields?.[fKey] || []));
  }
  const maxAbs = Math.max(0.01, ...vals.map(v => Math.abs(v)));
  const unit = (curB.field_ranges?.[fKey]?.unit) || '';
  const lbl = `Δ = B − A · ${(curB.field_ranges?.[fKey]?.label) || fKey}`;
  const symRange = { min: -maxAbs, max: maxAbs, unit, label: lbl, invert: false };

  // Restore the original dataset even if the renderer loses its WebGL context.
  state.customRange = symRange;
  state[mod+'Data'] = diffObj;
  state[mapKey] = 'bwr';
  try {
    const rebuild = {fem:rebuildFemScene, thermal:rebuildThermalScene, airflow:rebuildAirflowScene, daylight:rebuildDaylightScene};
    rebuild[mod]();
    const stepped = {fem:state.stepped, thermal:state.thStepped, airflow:state.afStepped, daylight:state.dlStepped};
    renderColorbarForMap(symRange, 'bwr', stepped[mod]);
  } finally {
    state[mod+'Data'] = curB;
    state[mapKey] = savedMap;
    state.customRange = null;
  }
  $('#proSolverBadge').textContent = `Δ 差值云图 (B − A)：蓝=降低 · 白=不变 · 红=升高 (对称量程 ±${maxAbs.toFixed(maxAbs < 1 ? 3 : 2)} ${unit})`;
}

// Wrap dossier renderers so A/B comparison card stays live automatically after every re-solve
const _origRenderDossier = renderDossier;
renderDossier = d => { _origRenderDossier(d); syncCompareUi(); if (state.diffMode) renderActiveSceneWithDiffSupport(); };
const _origRenderThermal = renderThermalDossier;
renderThermalDossier = d => { _origRenderThermal(d); syncCompareUi(); if (state.diffMode) renderActiveSceneWithDiffSupport(); };
const _origRenderAirflow = renderAirflowDossier;
renderAirflowDossier = d => { _origRenderAirflow(d); syncCompareUi(); if (state.diffMode) renderActiveSceneWithDiffSupport(); };
const _origRenderDaylight = renderDaylightDossier;
renderDaylightDossier = d => { _origRenderDaylight(d); syncCompareUi(); if (state.diffMode) renderActiveSceneWithDiffSupport(); };

$('#proPinBaseline')?.addEventListener('click', () => {
  const cur = _activeModData();
  if (!cur || !$('#proLoading').hidden) return;
  state.baselines[state.activeMod] = structuredClone(cur);
  if (state.diffMode) renderActiveSceneWithDiffSupport();
  else syncCompareUi();
});

$('#proClearBaseline')?.addEventListener('click', () => {
  state.baselines[state.activeMod] = null;
  state.diffMode = false;
  syncCompareUi();
  void reloaders[state.activeMod]();
});

$('#proDiffToggle')?.addEventListener('click', () => {
  if (!state.baselines[state.activeMod] || !$('#proLoading').hidden) return;
  state.diffMode = !state.diffMode;
  renderActiveSceneWithDiffSupport();
  if (!state.diffMode && $('#proSolverBadge').textContent.startsWith('Δ')) switchLabModule(state.activeMod);
  showPanel('model');
});

async function exportFourDomainMasterReport() {
  if (!$('#proLoading').hidden) return;
  const src = state.handoff;
  $('#proLoading').hidden = false;
  $('#proLoadingText').textContent = '正在汇总四域预计算结果…';
  try {
    const userRanBefore = {
      fem: !!state.femData,
      thermal: !!state.thermalData,
      airflow: !!state.airflowData,
      daylight: !!state.daylightData,
    };
    if (!state.femData) {
      state.femData = await lookup('fem', {   load_case: 'uls_gravity', masonry_grade: 'historic_lime', timber_joint: 'traditional', mesh_size_m: 0.42 });
    }
    if (!state.thermalData) {
      state.thermalData = await lookup('thermal', {   season: 'summer_solstice', hour: 13.0, envelope: 'traditional_240', mesh_size_m: 0.52 });
    }
    if (!state.airflowData) {
      state.airflowData = await lookup('airflow', {   scenario: 'summer_south', opening_mode: 'full_open' });
    }
    if (!state.daylightData) {
      state.daylightData = await lookup('daylight', {   glazing: 'lattice_glass', reflectance: 'lime_plaster', mesh_size_m: 0.55 });
    }

    const f = state.femData, t = state.thermalData, a = state.airflowData, l = state.daylightData;
    const srcLabel = key => userRanBefore[key] ? '已选预计算工况' : '默认预计算工况';
    const lines = [
      `# 江头村民居 · Pro 建筑物理与结构力学四域综合仿真计算书`,
      ``,
      `- **方案标识**：${src.label || '当前建筑方案'}`,
      `- **地理气候与设防锚点**：广西桂林市灵川县九屋镇江头村（25.43°N, 110.35°E · 气象站 57957 · 夏热冬冷 3B 区 · Ⅳ 类光气候 K=1.10 · 抗震 6 度 0.05g · 基本风压 0.30 kN/m²）`,
      `- **导出时间**：${new Date().toLocaleString('zh-CN')}`,
      ``,
      `## 一、四域核心工程指标总览`,
      `| 仿真域 | 实际运行工况与来源 | 求解器精度与规模 | 核心定量结果 | 规范/本构基准 |`,
      `| --- | --- | --- | --- | --- |`,
      `| **1. 砖木结构 FEM** | ${_scenarioTag('fem', f)}（${srcLabel('fem')}） | ${f.mesh_stats.total_nodes} 节点 / ${f.mesh_stats.total_elements} 单元 / 残差 \`${f.mesh_stats.max_rel_residual}\` | 墙体 σ_vM=${f.global_summary.max_wall_vm_mpa} MPa (σ₁=${f.global_summary.max_wall_s1_mpa} MPa)；杉木梁 σ=${f.global_summary.max_beam_vm_mpa} MPa / δ=${f.global_summary.max_beam_disp_mm} mm；安全 ${f.global_summary.counts.safe} / 关注 ${f.global_summary.counts.warn} / 预警 ${f.global_summary.counts.alert} | GB 50003 / GB 50005 / GB 50011 |`,
      `| **2. 太阳辐射与瞬态热工** | ${_scenarioTag('thermal', t)}（${srcLabel('thermal')}） | ${t.mesh_stats.total_nodes} 节点 / ${t.mesh_stats.occluder_boxes} 遮挡体 / FDM 收敛 ${t.mesh_stats.fdm_convergence_c}°C | 外墙 K=${t.envelope_metrics.wall_k}, D=${t.envelope_metrics.wall_d}, ν₀=${t.envelope_metrics.wall_attenuation_nu0}, φ₀=${t.envelope_metrics.wall_phase_lag_h}h；屋面峰温 ${t.field_ranges.surface_temp_c.max}°C；aPMV=${t.comfort.apmv_nv} | GB 50176 / GB 50736 / GB/T 50785 |`,
      `| **3. 多区拔风流场** | ${_scenarioTag('airflow', a)}（${srcLabel('airflow')}） | ${a.network_stats.zone_count} 区域 / ${a.network_stats.link_count} 孔口 / 质量残差 \`${a.network_stats.mass_residual_kg_s}\` kg/s | 平均 ACH=${a.global_summary.mean_ach} h⁻¹；天井拔风排风 ${a.global_summary.skywell_flow_m3_h} m³/h；热压占比 ${a.global_summary.stack_share_pct}% | Zhao (2025) / ASHRAE Ch.16 |`,
      `| **4. CIE 天然采光 DF** | ${_scenarioTag('daylight', l)}（${srcLabel('daylight')}） | ${l.mesh_stats.room_count} 房间 / ${l.mesh_stats.total_rays_traced} 条 CIE 光线 | 面积加权 DF_avg=${l.global_summary.avg_df_pct}% (${l.global_summary.avg_lux} lx)；达标面积率 ${l.global_summary.area_pass_pct}%；均匀度 U₀=${l.global_summary.mean_uniformity_u0} | GB 50033-2013 (C_av ≥ 3.30%) |`,
      ``,
    ];

    // Append any pinned A/B scenario comparison tables!
    const pinnedMods = ['fem', 'thermal', 'airflow', 'daylight'].filter(m => state.baselines[m]);
    if (pinnedMods.length) {
      lines.push(`## 二、已锁定基准 A vs 当前工况 B 量化对比表`);
      for (const m of pinnedMods) {
        const ba = state.baselines[m];
        const cb = m === 'fem' ? f : (m === 'thermal' ? t : (m === 'airflow' ? a : l));
        lines.push(`### 模块：${m.toUpperCase()}（A: ${_scenarioTag(m, ba)} → B: ${_scenarioTag(m, cb)}）`);
        lines.push(`| 指标 | 基准 A | 当前 B | 变化量 Δ |`);
        lines.push(`| --- | ---: | ---: | ---: |`);
        for (const r of _buildCompareRows(m, ba, cb)) {
          lines.push(`| ${r.lbl} | ${r.aStr} | ${r.bStr} | ${r.dStr} |`);
        }
        lines.push(``);
      }
    }

    lines.push(
      `## 三、权威国家标准与学术文献依据总录`,
      `- GB 50003-2011《砌体结构设计规范》`,
      `- GB 50005-2017《木结构设计标准》`,
      `- GB 50009-2012《建筑结构荷载规范》 & GB 50011-2010《建筑抗震设计规范》`,
      `- GB 50176-2016《民用建筑热工设计规范》 & GB 50736-2012《民用建筑供暖通风与空气调节设计规范》（桂林站 57957）`,
      `- GB/T 50785-2012《民用建筑室内热湿环境评价标准》 & GB 50033-2013《建筑采光设计标准》`,
      `- Lourenço & Rots (1997), *ASCE J. Eng. Mech.*, DOI:10.1061/(ASCE)0733-9399(1997)123:7(660)`,
      `- Zucchini & Lourenço (2006), *Computers & Structures*, DOI:10.1016/j.compstruc.2006.08.054`,
      `- Chen, Qiu & Lu (2016), *Construction and Building Materials*, DOI:10.1016/j.conbuildmat.2016.02.074`,
      `- Zhang, Xie et al. (2022), *Int. J. Archit. Heritage*, DOI:10.1080/15583058.2022.2069061`,
      `- Liu et al. (2011), *Building and Environment*, DOI:10.1016/j.buildenv.2011.02.012`,
      `- Gou et al. (2015), *Building and Environment*, DOI:10.1016/j.buildenv.2014.12.003`,
      `- Zhu et al. (2023), *Building and Environment* 236, DOI:10.1016/j.buildenv.2023.110269`,
      `- Zhao, Künzel & Mehra (2025), *Building and Environment* 280, DOI:10.1016/j.buildenv.2025.113130`,
      `- 龚克、李静思 (2016)《桂北地区传统汉族民居住宅建筑被动式设计探究——以灵川县江头村为例》`,
    );

    const blob = new Blob(['> 标准宅院预计算结果，仅供方案演示。\n\n', lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const aEl = document.createElement('a');
    aEl.href = URL.createObjectURL(blob);
    aEl.download = `江头建筑Pro四域综合仿真计算书.md`;
    aEl.click();
    setTimeout(() => URL.revokeObjectURL(aEl.href), 1500);
  } catch (err) {
    $('#proSolverBadge').textContent = `综合报告导出失败：${err.message}`;
  } finally {
    $('#proLoading').hidden = true;
  }
}

$('#proExportBundle')?.addEventListener('click', () => void exportFourDomainMasterReport());

// Keep project choices local to the browser, without persisting the result meshes.
const historyKey = 'jt.pro.demo.v1';
const historyList = $('#proSimHistorySel');
const modules = ['fem','thermal','airflow','daylight'];
const reloaders = {fem:runFemSolve,thermal:runThermalSolve,airflow:runAirflowSolve,daylight:runDaylightSolve};
let saved = [];
try {
  const records = JSON.parse(localStorage.getItem(historyKey) || '[]');
  if (Array.isArray(records)) saved = records.filter(s => modules.includes(s?.mod) && Array.isArray(s.values)).slice(0,20);
} catch {}
function historyOptions() {
  historyList.replaceChildren(new Option('历史工况（' + saved.length + '）',''));
  saved.forEach((s, i) => historyList.add(new Option(s.label, String(i))));
}
historyOptions();
$('#proSaveSimBtn').onclick = () => {
  const mod = state.activeMod;
  const data = _activeModData();
  if (!data || !$('#proLoading').hidden) return;
  const values = [...$('#'+mod+'Controls').querySelectorAll('input, select')].map(el =>
    ['checkbox','radio'].includes(el.type) ? el.checked : el.value);
  const segment = [...$('#'+mod+'Controls').querySelectorAll('.pro-seg button')].findIndex(el => el.dataset.active === 'true');
  saved.unshift({mod, values, segment, label: _scenarioTag(mod, data) + ' · ' + new Date().toLocaleTimeString()});
  saved = saved.slice(0,20);
  historyOptions();
  historyList.value = '0';
  try { localStorage.setItem(historyKey, JSON.stringify(saved)); }
  catch { historyList.options[1].textContent += '（仅本次）'; }
};
historyList.onchange = () => {
  const item = saved[historyList.value];
  if (!item || !modules.includes(item.mod)) return;
  const mod = item.mod;
  if (demoIndex >= 0) setDemo(-1);
  switchLabModule(mod, true);
  const controls = [...$('#'+mod+'Controls').querySelectorAll('input, select')];
  controls.forEach((el,i) => {
    if (typeof item.values[i] === 'boolean') el.checked = item.values[i];
    else el.value = item.values[i];
  });
  for (const el of controls.filter(n=>n.type!=='radio' && !/^(meshSize|thMeshSize|dlMeshSize|timberJoint|masonryGrade|thEnvelope|dlReflectance|afOpeningMode|thHourSlider)$/.test(n.id))) {
    el.dispatchEvent(new Event('change'));
  }
  $('#'+mod+'Controls').querySelectorAll('.pro-seg button')[item.segment]?.click();
  for (const range of controls.filter(el=>el.type==='range')) range.dispatchEvent(new Event('input'));
  reloaders[mod](true);
  showPanel('model');
};
function showPanel(name) {
  $('.pro-main').dataset.panel = name;
  document.querySelectorAll('.drawer-tabs button').forEach(el =>
    el.setAttribute('aria-pressed',String(el.dataset.panel === name)));
}
document.querySelectorAll('.drawer-tabs button').forEach(el => el.onclick = () => showPanel(el.dataset.panel));
document.querySelectorAll('.pro-solve-btn').forEach(el => el.addEventListener('click', () => showPanel('model')));
state.handoff = {label:'江头二进局部二层标准宅院'};
// Same sequence as the structural and environmental slides in the keynote.
const demoCases = [
  ['fem', 'uls_gravity', '日常承重'],
  ['fem', 'seismic_6', '6 度地震'],
  ['fem', 'wind_guilin', '50 年一遇大风'],
  ['thermal', 'summer_solstice', '夏至隔热'],
  ['airflow', 'summer_south', '夏季南风'],
  ['airflow', 'calm_stack', '静风拔风'],
  ['daylight', 'lattice_glass', '天然采光'],
];
let demoIndex = -1;
function setDemo(index) {
  demoIndex = index;
  const active = index >= 0;
  $('#demoToggle').textContent = active ? '退出演示' : '汇报演示';
  $('#demoToggle').setAttribute('aria-pressed', String(active));
  $('#demoSteps').hidden = !active;
  $('.pro-top-actions').hidden = active;
  if (!active) return;
  const [mod, value, label] = demoCases[index];
  $('#demoStepTitle').textContent = (index + 1) + ' / ' + demoCases.length + '　' + label;
  $('#demoPrev').disabled = index === 0;
  $('#demoNext').textContent = index === demoCases.length - 1 ? '完成' : '下一步';
  $('#' + mod + 'Controls input[value="' + value + '"]').checked = true;
  if (mod === 'thermal') {
    $('#thHourSlider').value = '13';
    $('#thHourSlider').dispatchEvent(new Event('input'));
  }
  showPanel('model');
  switchLabModule(mod);
}
function nextDemo() { setDemo(demoIndex === demoCases.length - 1 ? -1 : demoIndex + 1); }
$('#demoToggle').onclick = () => setDemo(demoIndex < 0 ? 0 : -1);
$('#demoPrev').onclick = () => setDemo(demoIndex - 1);
$('#demoNext').onclick = nextDemo;
document.addEventListener('keydown', e => {
  if (demoIndex < 0 || e.altKey || e.metaKey || e.ctrlKey || e.target.matches('input,select,textarea')) return;
  if (e.key === 'Escape') setDemo(-1);
  else if (e.key === 'ArrowRight') nextDemo();
  else if (e.key === 'ArrowLeft' && demoIndex > 0) setDemo(demoIndex - 1);
  else return;
  e.preventDefault();
});
$('.pro-left').addEventListener('change', e => {
  if (demoIndex >= 0 && e.target.type === 'radio') setDemo(-1);
});

async function boot() {
  try {
    state.fullArchSpec = await loadData('shell');
  } catch { /* Result meshes include a simplified shell. */ }
  const q = new URLSearchParams(location.search);
  if (revision) return;
  if (q.get('keynote') === '1') return setDemo(0);
  const mod = q.get('module');
  if (modules.includes(mod)) {
    const option = [...document.querySelectorAll('#' + mod + 'Controls input[type=radio]')].find(e => e.value === q.get('case'));
    if (option) option.checked = true;
    switchLabModule(mod);
  } else await runFemSolve(true);
}
boot();
