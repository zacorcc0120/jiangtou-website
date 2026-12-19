/* ==========================================================================
   江头营造 · 共享 Desktop-Pro 同源 2K PBR + 13,604 片 JTB1 曲面小青瓦装载器
   全站仅 fetch 一次模型 JSON 与 JTB1 二进制流，供微距巡航与 24h 光照场景复用
   ========================================================================== */
import * as THREE from '../vendor/three/three.module.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

let sharedBundlePromise = null;

export function loadJiangtouAssetBundle() {
  if (!sharedBundlePromise) {
    sharedBundlePromise = Promise.all([
      fetch('assets/jiangtou-model-3d.json').then(r => (r.ok ? r.json() : Promise.reject(new Error('model')))),
      fetch('assets/jiangtou-tiles.jtb1').then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null),
    ]).then(([data, tileBuf]) => ({
      data,
      tileBuf,
      meta: Object.assign(
        { width: 18.11, depth: 24.95, height: 9.78, cx: 9.0, cy: 8.055, z0_ref: -0.69 },
        data.meta || {}
      ),
    }));
  }
  return sharedBundlePromise;
}

export function buildWorldUvBoxGeometry(boxes, tileM = 2.2) {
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
    const z0 = -b[3], z1 = -b[2];
    const y0 = b[4], y1 = b[5];
    if (Math.abs(x1 - x0) < 0.005 || Math.abs(y1 - y0) < 0.005 || Math.abs(z1 - z0) < 0.005) continue;

    pushFace([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], x0 / tileM, y0 / tileM, x1 / tileM, y1 / tileM);
    pushFace([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], x1 / tileM, y0 / tileM, x0 / tileM, y1 / tileM);
    pushFace([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], z1 / tileM, y0 / tileM, z0 / tileM, y1 / tileM);
    pushFace([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], z0 / tileM, y0 / tileM, z1 / tileM, y1 / tileM);
    pushFace([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], x0 / tileM, z1 / tileM, x1 / tileM, z0 / tileM);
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

const _curvedTileGeoCache = new Map();

export function makeCurvedTileGeo(kind) {
  if (_curvedTileGeoCache.has(kind)) return _curvedTileGeoCache.get(kind);
  const segs = 5;
  const ptsTop = [];
  const ptsBot = [];
  const thick = kind === 'cover' ? 0.026 : 0.022;
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const x = s - 0.5;
    const arch = Math.sin(s * Math.PI);
    const y = kind === 'cover' ? (0.040 * arch) : (0.025 * (1.0 - arch));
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
  const dripDrop = kind === 'drip' ? -0.022 : 0.0;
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
  _curvedTileGeoCache.set(kind, geo);
  return geo;
}

export function buildTriplanarMeshGeometry(meshesList, tileM = 2.0) {
  const pos = [];
  const uv = [];
  for (const m of meshesList) {
    const v = m.v || [];
    const ind = m.i || [];
    for (let k = 0; k + 2 < ind.length; k += 3) {
      const i0 = ind[k] * 3, i1 = ind[k + 1] * 3, i2 = ind[k + 2] * 3;
      const ax = v[i0], ay = v[i0 + 1], az = v[i0 + 2];
      const bx = v[i1], by = v[i1 + 1], bz = v[i1 + 2];
      const cx = v[i2], cy = v[i2 + 1], cz = v[i2 + 2];
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = Math.abs(uy * vz - uz * vy);
      const ny = Math.abs(uz * vx - ux * vz);
      const nz = Math.abs(ux * vy - uy * vx);
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      if (ny >= nx * 0.65 && ny >= nz * 0.65) {
        // Horizontal / sloped roof faces: align U across ridge, V along slope (never diagonal!)
        uv.push(ax / tileM, az / tileM, bx / tileM, bz / tileM, cx / tileM, cz / tileM);
      } else if (nx >= nz) {
        uv.push(az / tileM, ay / tileM, bz / tileM, by / tileM, cz / tileM, cy / tileM);
      } else {
        uv.push(ax / tileM, ay / tileM, bx / tileM, by / tileM, cx / tileM, cy / tileM);
      }
    }
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

export function mountJtb1TilesIntoGroup(tileBuf, meta, targetGroup, opts = {}) {
  const tileMats = [];
  if (!tileBuf) return { totalTiles: 0, hasTiles: false, tileMats };
  const dv = new DataView(tileBuf);
  if (dv.byteLength < 24 || dv.getUint32(0) !== 0x4a544231 || dv.getUint32(4, true) !== 1) {
    return { totalTiles: 0, hasTiles: false, tileMats };
  }
  const panCount = dv.getUint32(8, true);
  const coverCount = dv.getUint32(12, true);
  const dripCount = dv.getUint32(16, true);
  const count = panCount + coverCount + dripCount;
  if (!count || dv.byteLength !== 24 + count * 32) {
    return { totalTiles: 0, hasTiles: false, tileMats };
  }
  const floats = new Float32Array(tileBuf, 24);
  const offX = -(meta?.cx ?? 9.0);
  const offY = -(meta?.z0_ref ?? -0.69);
  const offZ = +(meta?.cy ?? 8.055);
  const clipPlanes = opts.clipPlanes || [];
  const tintHex = opts.tintHex ?? 0xffffff;
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const color = new THREE.Color();

  const mountKind = (kind, n, floatOffset, baseHex, rough) => {
    if (n <= 0) return;
    const geo = makeCurvedTileGeo(kind);
    const mat = new THREE.MeshStandardMaterial({
      color: tintHex,
      roughness: rough,
      metalness: 0.05,
      side: THREE.DoubleSide,
      clippingPlanes: clipPlanes,
    });
    const im = new THREE.InstancedMesh(geo, mat, n);
    im.castShadow = true;
    im.receiveShadow = true;
    im.frustumCulled = false;
    const base = new THREE.Color(baseHex);
    for (let i = 0; i < n; i++) {
      const o = floatOffset + i * 8;
      dummy.position.set(floats[o] + offX, floats[o + 1] + offY, floats[o + 2] + offZ);
      dummy.rotation.set(floats[o + 4], floats[o + 3], 0);
      dummy.scale.set(floats[o + 6], 1.0, floats[o + 5]);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      const s = 0.86 + floats[o + 7] * 0.24;
      color.setRGB(clamp(base.r * s, 0, 1), clamp(base.g * s, 0, 1), clamp(base.b * s, 0, 1));
      im.setColorAt(i, color);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.userData.isCurvedTile = true;
    targetGroup.add(im);
    tileMats.push(mat);
  };

  mountKind('pan', panCount, 0, 0x464e56, 0.82);
  mountKind('cover', coverCount, panCount * 8, 0x565f68, 0.78);
  mountKind('drip', dripCount, (panCount + coverCount) * 8, 0x626c76, 0.76);
  return { totalTiles: count, hasTiles: true, tileMats };
}

export async function mountJiangtouPbrModel(renderer, opts = {}) {
  const { data, tileBuf, meta } = await loadJiangtouAssetBundle();
  const root = new THREE.Group();
  const layerGroups = {
    base: new THREE.Group(),
    walls: new THREE.Group(),
    timber: new THREE.Group(),
    roof: new THREE.Group(),
  };
  root.add(layerGroups.base, layerGroups.walls, layerGroups.timber, layerGroups.roof);

  const texLoader = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 4);
  const loadPbrTex = (url, isColor) => {
    const tex = texLoader.load(url);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = maxAniso;
    return tex;
  };

  const makePbrMat = (folder, tintHex, roughness, normalScale = 0.9, metalness = 0.03) =>
    new THREE.MeshStandardMaterial({
      color: tintHex,
      map: loadPbrTex(`/assets/pbr/${folder}/albedo.jpg`, true),
      normalMap: loadPbrTex(`/assets/pbr/${folder}/normal.jpg`, false),
      normalScale: new THREE.Vector2(normalScale, normalScale),
      roughnessMap: loadPbrTex(`/assets/pbr/${folder}/roughness.jpg`, false),
      roughness,
      metalness,
      side: THREE.DoubleSide,
    });

  const mats = {
    baseMain: makePbrMat('stone_bluestone', 0xd5dad3, 0.92, 1.05, 0.02),
    baseAccent: makePbrMat('stone_bluestone', 0xe2e5dd, 0.88, 0.85, 0.03),
    wallBrick: makePbrMat('brick_blue', 0xc8cfc8, 0.90, 1.15, 0.02),
    wallCap: new THREE.MeshStandardMaterial({
      color: 0xd8dad2, roughness: 0.85, metalness: 0.02, side: THREE.DoubleSide,
    }),
    timberMain: makePbrMat('wood_cedar', 0xd49662, 0.84, 0.95, 0.02),
    timberDoor: makePbrMat('wood_cedar', 0xa8643a, 0.82, 0.88, 0.03),
    roofDeck: makePbrMat('tile_xiaoqingwa', 0x485058, 0.86, 0.72, 0.05),
    roofRidge: new THREE.MeshStandardMaterial({
      color: 0xdadcd5, roughness: 0.84, metalness: 0.02, side: THREE.DoubleSide,
    }),
  };

  const { totalTiles, hasTiles, tileMats } = mountJtb1TilesIntoGroup(tileBuf, meta, layerGroups.roof, {
    clipPlanes: opts.clipPlanes || [],
    tintHex: opts.tileTintHex ?? 0xffffff,
  });

  for (const layerName of ['base', 'walls', 'timber', 'roof']) {
    const ldata = data.layers?.[layerName];
    if (!ldata) continue;
    const grp = layerGroups[layerName];
    const buckets = new Map();
    for (const b of ldata.boxes || []) {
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
    }

    const meshBuckets = new Map();
    for (const m of ldata.meshes || []) {
      const s = m.s || 0;
      const ind = m.i || [];
      if (hasTiles && layerName === 'roof' && s === 1 && ind.length > 48) continue;
      if (!meshBuckets.has(s)) meshBuckets.set(s, []);
      meshBuckets.get(s).push(m);
    }

    for (const [sub, list] of meshBuckets.entries()) {
      const tileM = layerName === 'timber' ? 1.6 : (layerName === 'roof' ? 1.8 : 2.2);
      const geo = buildTriplanarMeshGeometry(list, tileM);
      if (!geo) continue;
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

  return { root, layerGroups, mats, tileMats, meta, totalTiles };
}
