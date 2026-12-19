import { framingDistance } from './model-loader.js';
/* ==========================================================================
   江头营造 · 桌面端同源 24h 实时光照演进剧场 (daycycle3d.js)
   鼠标横向滑动或滚轮推进即可实时扫过桂林江头村一整天：
   06:00 桂北破晓晨雾 → 12:30 正午晴空烈日 → 17:45 漓江暮金斜阳 → 20:30 古村蓝调华灯
   真实 2K PBR + 13,604 片曲面瓦 + 动态旋转软阴影 + 暮夜自动点亮院门与堂屋暖灯笼
   ========================================================================== */
import * as THREE from './vendor/three/three.module.js';
import { mountJiangtouPbrModel } from './model-loader.js';

const canvas = document.getElementById('dayCycleCanvas3d');
const wrap = document.getElementById('dayCycleWrap');
if (canvas && wrap) {
  initDayCycle3D();
}

function initDayCycle3D() {
  const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let prefersReduced = mqReduced.matches;
  mqReduced.addEventListener?.('change', e => { prefersReduced = e.matches; });

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch {
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth <= 1024 ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.2, 240);

  /* ---------- 1. 程序化物理大气渐变穹顶（无缝演进 晨雾 / 晴空 / 暮金 / 蓝调夜空） ---------- */
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(0x4b6a88) },
    uHorizonColor: { value: new THREE.Color(0xecc299) },
    uBottomColor: { value: new THREE.Color(0x2a3330) },
    uSunDir: { value: new THREE.Vector3(0.8, 0.3, 0.4).normalize() },
    uSunColor: { value: new THREE.Color(0xffdca8) },
    uSunStrength: { value: 0.7 },
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(120, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunStrength;
        varying vec3 vWorldDir;
        void main() {
          vec3 d = normalize(vWorldDir);
          float h = d.y;
          vec3 col = h >= 0.0
            ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.52))
            : mix(uHorizonColor, uBottomColor, clamp(-h * 2.4, 0.0, 1.0));
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 22.0) * 0.42 * uSunStrength;
          col += uSunColor * pow(sunDot, 220.0) * 1.15 * uSunStrength;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  scene.add(skyDome);
  scene.fog = new THREE.FogExp2(0xdcc9b4, 0.0085);

  /* ---------- 2. 物理主光、天球半球光与暮夜自动点亮的三盏桂北暖灯笼 ---------- */
  const hemi = new THREE.HemisphereLight(0xd9e8f5, 0x3b352c, 0.85);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xffe6c2, 2.8);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -24;
  sunLight.shadow.camera.right = 24;
  sunLight.shadow.camera.top = 24;
  sunLight.shadow.camera.bottom = -24;
  sunLight.shadow.camera.near = 4;
  sunLight.shadow.camera.far = 110;
  sunLight.shadow.bias = -0.00025;
  sunLight.shadow.normalBias = 0.024;
  sunLight.shadow.radius = 2.5;
  scene.add(sunLight);

  const moonFill = new THREE.DirectionalLight(0x6c90c9, 0.25);
  moonFill.position.set(-22, 18, -16);
  scene.add(moonFill);

  // 暮夜暖灯笼：院门门楼 + 天井堂屋 + 二层木回廊
  const lanternGate = new THREE.PointLight(0xffa64d, 0, 16, 1.45);
  lanternGate.position.set(0.0, 2.9, 10.6);
  const lanternCourt = new THREE.PointLight(0xff9b3d, 0, 19, 1.38);
  lanternCourt.position.set(0.0, 3.2, -0.5);
  const lanternUpper = new THREE.PointLight(0xffb463, 0, 16, 1.42);
  lanternUpper.position.set(0.0, 6.1, -6.2);
  scene.add(lanternGate, lanternCourt, lanternUpper);

  // 发光灯笼实体微球
  const lanternOrbMat = new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0 });
  const orbGeo = new THREE.SphereGeometry(0.24, 12, 12);
  const orb1 = new THREE.Mesh(orbGeo, lanternOrbMat); orb1.position.set(0.0, 2.75, 10.5);
  const orb2 = new THREE.Mesh(orbGeo, lanternOrbMat); orb2.position.set(0.0, 3.15, -1.1);
  const orb3 = new THREE.Mesh(orbGeo, lanternOrbMat); orb3.position.set(0.0, 5.85, -6.0);
  scene.add(orb1, orb2, orb3);

  // 桂北青石庭院广场承接大地面
  const texLoader = new THREE.TextureLoader();
  const groundTex = texLoader.load('assets/pbr/stone_bluestone/albedo.jpg');
  groundTex.colorSpace = THREE.SRGBColorSpace;
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(16, 16);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(110, 110),
    new THREE.MeshStandardMaterial({
      color: 0x7e857f,
      map: groundTex,
      roughness: 0.94,
      metalness: 0.02,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  mountJiangtouPbrModel(renderer).then(({ root }) => {
    scene.add(root);
  }).catch(() => {});

  /* ---------- 3. 四时物理天光关键帧插值表 (0.0 -> 1.0 = 05:45 -> 21:30) ---------- */
  const KEYFRAMES = [
    {
      t: 0.0, hour: 6.0, label: '桂北晨雾',
      top: 0x4f6d8c, hor: 0xf0be91, bot: 0x2c3431, fog: 0xdcc5b0,
      sunCol: 0xffcfa0, sunInt: 2.35, hemiSky: 0xd4e2f0, hemiGnd: 0x3b3228, hemiInt: 0.72,
      exp: 1.06, sunGlow: 0.85, lantern: 0.25, moon: 0.20,
      az: 1.28, el: 0.24,
    },
    {
      t: 0.36, hour: 12.5, label: '正午晴空',
      top: 0x4b82be, hor: 0xdbe8f2, bot: 0x56645e, fog: 0xcbdbe6,
      sunCol: 0xfff8eb, sunInt: 3.35, hemiSky: 0xe6f2fc, hemiGnd: 0x4b463d, hemiInt: 1.08,
      exp: 1.18, sunGlow: 0.55, lantern: 0.0, moon: 0.14,
      az: 0.15, el: 1.18,
    },
    {
      t: 0.70, hour: 17.75, label: '漓江暮金',
      top: 0x2e3f66, hor: 0xe6844b, bot: 0x26211e, fog: 0xb67a58,
      sunCol: 0xffa65e, sunInt: 2.65, hemiSky: 0xd9a88e, hemiGnd: 0x2d241e, hemiInt: 0.62,
      exp: 1.08, sunGlow: 0.98, lantern: 0.65, moon: 0.28,
      az: -1.24, el: 0.22,
    },
    {
      t: 1.0, hour: 20.8, label: '古村华灯',
      top: 0x080f1d, hor: 0x1a2c47, bot: 0x0a1014, fog: 0x101c2d,
      sunCol: 0x6f94c8, sunInt: 0.62, hemiSky: 0x2f4b73, hemiGnd: 0x121518, hemiInt: 0.44,
      exp: 1.04, sunGlow: 0.12, lantern: 1.0, moon: 0.78,
      az: -1.72, el: 0.58,
    },
  ];

  const cTmpA = new THREE.Color();
  const cTmpB = new THREE.Color();
  const mixHex = (hA, hB, f, out) => {
    cTmpA.setHex(hA);
    cTmpB.setHex(hB);
    out.copy(cTmpA).lerp(cTmpB, f);
  };

  const clockEl = document.getElementById('dayCycleClock');
  const labelEl = document.getElementById('dayCycleLabel');
  const fillEl = document.getElementById('dayCycleFill');
  const presetBtns = [...document.querySelectorAll('[data-day-stop]')];

  function applyTimeOfDay(p, nowSec) {
    const t = clamp(p, 0, 1);
    let k0 = KEYFRAMES[0], k1 = KEYFRAMES[KEYFRAMES.length - 1];
    for (let i = 0; i < KEYFRAMES.length - 1; i++) {
      if (t >= KEYFRAMES[i].t && t <= KEYFRAMES[i + 1].t) {
        k0 = KEYFRAMES[i];
        k1 = KEYFRAMES[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, k1.t - k0.t);
    const f = smoothstep(0, 1, (t - k0.t) / span);

    mixHex(k0.top, k1.top, f, skyUniforms.uTopColor.value);
    mixHex(k0.hor, k1.hor, f, skyUniforms.uHorizonColor.value);
    mixHex(k0.bot, k1.bot, f, skyUniforms.uBottomColor.value);
    mixHex(k0.fog, k1.fog, f, scene.fog.color);
    mixHex(k0.sunCol, k1.sunCol, f, sunLight.color);
    skyUniforms.uSunColor.value.copy(sunLight.color);
    mixHex(k0.hemiSky, k1.hemiSky, f, hemi.color);
    mixHex(k0.hemiGnd, k1.hemiGnd, f, hemi.groundColor);

    sunLight.intensity = lerp(k0.sunInt, k1.sunInt, f);
    hemi.intensity = lerp(k0.hemiInt, k1.hemiInt, f);
    moonFill.intensity = lerp(k0.moon, k1.moon, f);
    renderer.toneMappingExposure = lerp(k0.exp, k1.exp, f);
    skyUniforms.uSunStrength.value = lerp(k0.sunGlow, k1.sunGlow, f);

    const az = lerp(k0.az, k1.az, f);
    const el = lerp(k0.el, k1.el, f);
    const dist = 42;
    const sx = Math.sin(az) * Math.cos(el) * dist;
    const sy = Math.sin(el) * dist;
    const sz = Math.cos(az) * Math.cos(el) * dist;
    sunLight.position.set(sx, sy, sz);
    skyUniforms.uSunDir.value.set(sx, sy, sz).normalize();

    // 暮夜自动点亮院门、天井堂屋与二层回廊暖灯笼（含微弱烛火呼吸感）
    const lAmt = lerp(k0.lantern, k1.lantern, f);
    const flicker = 1 + Math.sin(nowSec * 5.2) * 0.04 + Math.sin(nowSec * 8.7) * 0.025;
    lanternGate.intensity = lAmt * 28.0 * flicker;
    lanternCourt.intensity = lAmt * 34.0 * flicker;
    lanternUpper.intensity = lAmt * 26.0 * flicker;
    lanternOrbMat.opacity = clamp(lAmt * 1.15, 0, 1);

    const hour = lerp(k0.hour, k1.hour, f);
    const hh = String(Math.floor(hour)).padStart(2, '0');
    const mm = String(Math.floor((hour - Math.floor(hour)) * 60)).padStart(2, '0');
    if (clockEl) clockEl.textContent = `${hh}:${mm}`;
    const nearestIdx = t < 0.2 ? 0 : (t < 0.54 ? 1 : (t < 0.84 ? 2 : 3));
    if (labelEl) labelEl.textContent = KEYFRAMES[nearestIdx].label;
    if (fillEl) fillEl.style.transform = `scaleX(${clamp(t, 0.02, 1).toFixed(4)})`;
    presetBtns.forEach((b, i) => {
      const on = i === nearestIdx;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
  }

  /* ---------- 4. 鼠标横向滑动实时拨动一整天光影 + 滚轮联动 + 点击跳转 ---------- */
  const state = {
    targetP: 0.22,
    curP: 0.22,
    pointerActive: false,
    scrollP: 0,
    mouseY: 0,
    dragYaw: 0,
    curYaw: 0.62,
    curPitch: 0.44,
    dragging: false,
    lastX: 0,
    inView: true,
  };

  wrap.addEventListener('pointermove', (ev) => {
    const r = wrap.getBoundingClientRect();
    const nx = clamp((ev.clientX - r.left) / Math.max(1, r.width), 0, 1);
    state.mouseY = ((ev.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
    if (state.dragging) {
      state.dragYaw -= (ev.clientX - state.lastX) * 0.0065;
      state.lastX = ev.clientX;
    } else if (!ev.target.closest('button')) {
      // 鼠标横向划过画面即可丝滑控制全天 24h 光照变化！
      state.pointerActive = true;
      state.targetP = nx;
    }
  }, { passive: true });

  wrap.addEventListener('pointerdown', (ev) => {
    if (ev.target.closest('button')) return;
    state.dragging = true;
    state.lastX = ev.clientX;
    wrap.setPointerCapture?.(ev.pointerId);
  });
  const endDrag = () => { state.dragging = false; };
  wrap.addEventListener('pointerup', endDrag);
  wrap.addEventListener('pointercancel', endDrag);
  wrap.addEventListener('pointerleave', () => { state.pointerActive = false; state.mouseY = 0; });

  presetBtns.forEach((btn, i) => {
    btn.addEventListener('click', () => {
      state.pointerActive = true;
      state.targetP = KEYFRAMES[i]?.t ?? 0;
    });
  });

  function resize() {
    const w = Math.max(300, wrap.clientWidth);
    const h = Math.max(320, wrap.clientHeight);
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

  let prev = performance.now();
  function renderFrame(now) {
    if (!state.inView || document.hidden) { prev = now; return; }
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    const damp = prefersReduced ? 1 : (1 - Math.pow(0.0012, dt));

    state.curP += (state.targetP - state.curP) * damp;
    applyTimeOfDay(state.curP, now * 0.001);

    // 相机随时间推移微妙环绕，极具 Apple 电影推进感
    const targetYaw = 0.56 + state.curP * 0.42 + state.dragYaw;
    const targetPitch = clamp(0.42 + state.mouseY * 0.06, 0.26, 0.72);
    state.curYaw += (targetYaw - state.curYaw) * damp;
    state.curPitch += (targetPitch - state.curPitch) * damp;

    const radius = framingDistance(camera, 34);
    const lookY = 3.5;
    scene.fog.density = 0.0085 * 33.5 / radius;
    camera.position.set(
      Math.sin(state.curYaw) * Math.cos(state.curPitch) * radius,
      lookY + Math.sin(state.curPitch) * radius,
      Math.cos(state.curYaw) * Math.cos(state.curPitch) * radius
    );
    camera.lookAt(0, lookY, 0);
    renderer.render(scene, camera);
  }

  renderer.setAnimationLoop(renderFrame);
  document.addEventListener('visibilitychange', () => {
    renderer.setAnimationLoop(document.hidden ? null : renderFrame);
  });

  window.jtDayCycle3D = {
    setScrollProgress(p) {
      if (Math.abs(p - state.scrollP) > 0.055) state.pointerActive = false;
      if (!state.pointerActive) {
        state.scrollP = p;
        state.targetP = clamp(p, 0, 1);
      }
    },
  };
}
