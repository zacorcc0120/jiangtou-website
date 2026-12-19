/* ==========================================================================
   江头营造 · 极致精模微距巡航影院 (macro3d.js)
   Apple 风格滚轮镜头飞越：用 26° 建筑微距镜头贴近检视真实 2K PBR 与 13,604 片曲面瓦
   01 房檐与马头墙压顶 → 02 13,604 片曲面小青瓦 → 03 穿斗门窗木构 → 04 青砖砌体与石台基
   ========================================================================== */
import * as THREE from './vendor/three/three.module.js';
import { mountJiangtouPbrModel } from './model-loader.js';

const canvas = document.getElementById('macroCanvas3d');
const wrap = document.getElementById('macroStageWrap');
if (canvas && wrap) {
  initMacro3D();
}

function initMacro3D() {
  const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let prefersReduced = mqReduced.matches;
  mqReduced.addEventListener?.('change', e => { prefersReduced = e.matches; });

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth <= 1024 ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x141916, 0.015);

  const camera = new THREE.PerspectiveCamera(27, 16 / 10, 0.15, 160);

  // 影棚级侧逆擦光，专门拉出瓦片凹凸、砖缝法线与木作纹理
  const hemi = new THREE.HemisphereLight(0xf2efe6, 0x2a2d28, 0.92);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffead0, 2.75);
  keyLight.position.set(19, 17, 15);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -20;
  keyLight.shadow.camera.right = 20;
  keyLight.shadow.camera.top = 20;
  keyLight.shadow.camera.bottom = -20;
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 75;
  keyLight.shadow.bias = -0.00025;
  keyLight.shadow.normalBias = 0.022;
  keyLight.shadow.radius = 2.4;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x8ec8b0, 1.05);
  rimLight.position.set(-18, 12, -16);
  scene.add(rimLight);

  const warmFill = new THREE.DirectionalLight(0xffe1be, 0.55);
  warmFill.position.set(6, 5, 22);
  scene.add(warmFill);

  // 4 个真实厘米级微距特写镜头锚点（对应江头四排双坡院落真实世界坐标）
  const MACRO_STOPS = [
    {
      key: 'eave',
      pos: new THREE.Vector3(11.5, 7.2, 11.8),
      look: new THREE.Vector3(8.72, 5.28, 7.48),
      light: new THREE.Vector3(20, 14, 15),
    },
    {
      key: 'tiles',
      pos: new THREE.Vector3(5.8, 7.3, 7.6),
      look: new THREE.Vector3(-0.6, 4.9, 2.4),
      light: new THREE.Vector3(16, 13, 18),
    },
    {
      key: 'door',
      pos: new THREE.Vector3(1.8, 3.35, 17.2),
      look: new THREE.Vector3(-0.62, 3.33, 12.50),
      light: new THREE.Vector3(14, 15, 20),
    },
    {
      key: 'masonry',
      pos: new THREE.Vector3(12.5, 2.5, 10.8),
      look: new THREE.Vector3(8.9, 0.92, 7.2),
      light: new THREE.Vector3(22, 11, 16),
    },
  ];

  // 宽厚青石庭院底台
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(28, 0.8, 36),
    new THREE.MeshStandardMaterial({ color: 0x252c28, roughness: 0.94, metalness: 0.02 })
  );
  plinth.position.y = -0.45;
  plinth.receiveShadow = true;
  scene.add(plinth);

  mountJiangtouPbrModel(renderer, { detail: true }).then(({ root }) => {
    scene.add(root);
  }).catch(() => {});

  const state = {
    scrollP: 0,
    manualP: null,
    manualOrigin: 0,
    curP: 0,
    mouseX: 0,
    mouseY: 0,
    curMX: 0,
    curMY: 0,
    inView: true,
    activeIdx: 0,
  };

  // A touch swipe advances one detail without blocking vertical scrolling.
  let touchStart;
  wrap.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') touchStart = e.clientX;
  });
  wrap.addEventListener('pointercancel', () => { touchStart = null; });
  wrap.addEventListener('pointerup', e => {
    if (touchStart == null || e.pointerType !== 'touch') return;
    const delta = touchStart - e.clientX;
    if (Math.abs(delta) > 36) window.jtMacro3D.jumpTo(clamp(state.activeIdx + Math.sign(delta), 0, 3));
    touchStart = null;
  });

  const tabBtns = [...document.querySelectorAll('[data-macro-stop]')];
  const cards = [...document.querySelectorAll('[data-macro-card]')];
  const fillEl = document.getElementById('macroRailFill');

  function syncMacroUI(idx) {
    if (idx === state.activeIdx && tabBtns[idx]?.classList.contains('is-active')) return;
    state.activeIdx = idx;
    tabBtns.forEach((b, i) => {
      const on = i === idx;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    cards.forEach((c, i) => {
      c.classList.toggle('is-active', i === idx);
    });
  }

  tabBtns.forEach((btn, i) => {
    btn.addEventListener('click', () => {
      const targetP = i / (MACRO_STOPS.length - 1);
      state.manualOrigin = state.scrollP;
      state.manualP = targetP;
      syncMacroUI(i);
    });
  });

  wrap.addEventListener('pointermove', (ev) => {
    const r = wrap.getBoundingClientRect();
    state.mouseX = ((ev.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
    state.mouseY = ((ev.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
  }, { passive: true });
  wrap.addEventListener('pointerleave', () => { state.mouseX = 0; state.mouseY = 0; });

  function resize() {
    const w = Math.max(300, wrap.clientWidth);
    const h = Math.max(300, wrap.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(wrap);
  resize();

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      state.inView = entries[0]?.isIntersecting ?? true;
    }, { rootMargin: '160px' }).observe(wrap);
  }

  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const lPos = new THREE.Vector3();
  let prev = performance.now();

  function renderFrame(now) {
    if (!state.inView || document.hidden) { prev = now; return; }
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    const damp = prefersReduced ? 1 : (1 - Math.pow(0.0005, dt));

    const targetP = state.manualP !== null ? state.manualP : state.scrollP;
    state.curP += (targetP - state.curP) * damp;
    state.curMX += (state.mouseX - state.curMX) * damp;
    state.curMY += (state.mouseY - state.curMY) * damp;

    const scaled = clamp(state.curP, 0, 1) * (MACRO_STOPS.length - 1);
    const i0 = Math.floor(scaled);
    const i1 = Math.min(MACRO_STOPS.length - 1, i0 + 1);
    const f = scaled - i0;
    const smoothF = f * f * (3 - 2 * f);

    const s0 = MACRO_STOPS[i0];
    const s1 = MACRO_STOPS[i1];

    camPos.lerpVectors(s0.pos, s1.pos, smoothF);
    camLook.lerpVectors(s0.look, s1.look, smoothF);
    lPos.lerpVectors(s0.light, s1.light, smoothF);

    // 电影手持微视差滑轨（鼠标轻移即产生微妙景深游走）
    const dollyX = prefersReduced ? 0 : -state.curMX * 0.85;
    const dollyY = prefersReduced ? 0 : state.curMY * 0.48;
    const breathe = prefersReduced ? 0 : Math.sin(now * 0.0009) * 0.12;

    camera.position.set(camPos.x + dollyX, camPos.y + dollyY + breathe, camPos.z);
    // Raise the point of interest above the caption on upright phones.
    camera.lookAt(camLook.x, camLook.y - (camera.aspect < 1 ? 0.34 : 0), camLook.z);
    keyLight.position.copy(lPos);

    if (fillEl) fillEl.style.transform = `scaleX(${clamp(state.curP, 0.04, 1).toFixed(4)})`;
    const activeIdx = Math.round(clamp(targetP, 0, 1) * (MACRO_STOPS.length - 1));
    syncMacroUI(activeIdx);

    renderer.render(scene, camera);
  }

  renderer.setAnimationLoop(renderFrame);
  document.addEventListener('visibilitychange', () => {
    renderer.setAnimationLoop(document.hidden ? null : renderFrame);
  });

  window.jtMacro3D = {
    setScrollProgress(p) {
      const next = clamp(p, 0, 1);
      if (state.manualP !== null && Math.abs(next - state.manualOrigin) > 0.04) {
        state.manualP = null;
      }
      state.scrollP = next;
    },
    jumpTo(idx) {
      state.manualOrigin = state.scrollP;
      state.manualP = clamp(idx, 0, MACRO_STOPS.length - 1) / (MACRO_STOPS.length - 1);
      syncMacroUI(idx);
    },
  };
}
