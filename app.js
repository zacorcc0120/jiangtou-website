/* ==========================================================================
   江头营造 · Apple 级无缝滚轮场景编排与总控交互引擎 (GSAP 3 + ScrollTrigger + Lenis)
   - 单主循环同步：GSAP Ticker 驱动 Lenis 惯性平滑滚动 + ScrollTrigger 锁屏转场
   - Hero 向内缩放电影转场 · 全站场景扩幕/沉降过渡 · 三维解剖/微距巡航/24h 光照/PRO 四域联动
   - 华丽工坊：流光鎏金卡片 · 2.2× 光学细节放大镜 · 2K PBR 追光样板托盘 · 朱砂印章彩蛋
   ========================================================================== */
(() => {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const heroMouse = { tx: 0, ty: 0, cx: 0, cy: 0 };

  const hasGSAP = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
  if (hasGSAP) {
    window.gsap.registerPlugin(window.ScrollTrigger);
  }

  /* ---------- 1. 首屏逐行遮罩入场 & 渐现兜底 ---------- */
  if (!prefersReduced) {
    document.documentElement.classList.add('js-hero-enter');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.documentElement.classList.remove('js-hero-enter');
      });
    });
  }

  if (!prefersReduced && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('js-ready');
    const targets = document.querySelectorAll('.reveal, .curtain-reveal');
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      }
    }, { rootMargin: '0px 0px -5% 0px', threshold: 0.04 });
    targets.forEach(el => io.observe(el));
    setTimeout(() => targets.forEach(el => el.classList.add('is-visible')), 1800);
  }

  /* ---------- 2. 权威单一主循环：Lenis 惯性平滑滚动 × GSAP Ticker ---------- */
  let lenis = null;
  if (!prefersReduced && finePointer && typeof window.Lenis !== 'undefined') {
    lenis = new window.Lenis({
      lerp: 0.075,
      wheelMultiplier: 0.92,
      smoothWheel: true,
      touchMultiplier: 1.4,
    });
    if (hasGSAP) {
      lenis.on('scroll', window.ScrollTrigger.update);
      window.gsap.ticker.add((time) => {
        lenis.raf(time * 1000);
      });
      window.gsap.ticker.lagSmoothing(0);
    } else {
      const rafLenis = (t) => { lenis.raf(t); requestAnimationFrame(rafLenis); };
      requestAnimationFrame(rafLenis);
    }
  }

  function smoothScrollToTarget(targetOrY) {
    if (lenis) {
      lenis.scrollTo(targetOrY, { offset: typeof targetOrY === 'number' ? 0 : -68, duration: 1.25 });
    } else if (typeof targetOrY === 'number') {
      window.scrollTo({ top: targetOrY, behavior: prefersReduced ? 'auto' : 'smooth' });
    } else if (targetOrY && targetOrY.getBoundingClientRect) {
      const top = targetOrY.getBoundingClientRect().top + (window.scrollY || 0) - 68;
      window.scrollTo({ top, behavior: prefersReduced ? 'auto' : 'smooth' });
    }
  }

  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.addEventListener('click', (ev) => {
      const id = link.getAttribute('href');
      if (!id || id === '#') return;
      if (window.jtMasterCinema?.isPinned?.()) {
        if (id === '#top') {
          ev.preventDefault();
          window.jtMasterCinema.scrollToProgress(0);
          return;
        }
        if (id === '#workflow') {
          ev.preventDefault();
          window.jtMasterCinema.scrollToProgress(0.235);
          return;
        }
        if (id === '#stage3d') {
          ev.preventDefault();
          window.jtMasterCinema.scrollToProgress(0.775);
          return;
        }
      }
      const target = document.querySelector(id);
      if (!target) return;
      ev.preventDefault();
      smoothScrollToTarget(target);
    });
  });

  /* ---------- 3. Hero 晨雾与微光粒子画布 ---------- */
  const mistCanvas = document.getElementById('heroMistCanvas');
  if (mistCanvas && !prefersReduced) {
    const mctx = mistCanvas.getContext('2d');
    let mw = 0, mh = 0, mistInView = true;
    const motes = Array.from({ length: 48 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.2 + Math.random() * 2.8,
      vx: 0.008 + Math.random() * 0.015,
      vy: -0.004 - Math.random() * 0.008,
      a: 0.14 + Math.random() * 0.34,
      ph: Math.random() * Math.PI * 2,
    }));
    const resizeMist = () => {
      const rect = mistCanvas.parentElement?.getBoundingClientRect();
      if (!rect) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      mw = Math.max(300, rect.width);
      mh = Math.max(300, rect.height);
      mistCanvas.width = Math.round(mw * dpr);
      mistCanvas.height = Math.round(mh * dpr);
      mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resizeMist();
    window.addEventListener('resize', resizeMist, { passive: true });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(es => { mistInView = es[0]?.isIntersecting ?? true; }).observe(mistCanvas);
    }
    let mPrev = performance.now();
    const tickMist = (now) => {
      requestAnimationFrame(tickMist);
      if (!mistInView || document.hidden) { mPrev = now; return; }
      const dt = Math.min(0.05, (now - mPrev) / 1000);
      mPrev = now;
      mctx.clearRect(0, 0, mw, mh);
      for (const m of motes) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.x > 1.04) m.x = -0.04;
        if (m.y < -0.04) m.y = 1.04;
        const px = m.x * mw + (heroMouse.cx * -18);
        const py = m.y * mh + Math.sin(now * 0.0008 + m.ph) * 14 + (heroMouse.cy * -10);
        const alpha = m.a * (0.65 + 0.35 * Math.sin(now * 0.0014 + m.ph));
        const g = mctx.createRadialGradient(px, py, 0, px, py, m.r * 5.2);
        g.addColorStop(0, `rgba(255, 244, 214, ${alpha.toFixed(3)})`);
        g.addColorStop(1, 'rgba(255, 244, 214, 0)');
        mctx.fillStyle = g;
        mctx.beginPath();
        mctx.arc(px, py, m.r * 5.2, 0, Math.PI * 2);
        mctx.fill();
      }
    };
    requestAnimationFrame(tickMist);
  }

  /* ---------- 4. 精密建筑工程准星光标 & 朱砂印章彩蛋 ---------- */
  const archCursor = document.getElementById('archCursor');
  const archCursorLabel = document.getElementById('archCursorLabel');
  if (archCursor && !prefersReduced && finePointer) {
    const cPos = { tx: -120, ty: -120, cx: -120, cy: -120, active: false };
    window.addEventListener('pointermove', (ev) => {
      cPos.tx = ev.clientX;
      cPos.ty = ev.clientY;
      if (!cPos.active) {
        cPos.cx = cPos.tx;
        cPos.cy = cPos.ty;
        cPos.active = true;
        archCursor.classList.add('is-visible');
      }
      const el = ev.target;
      const zone = el?.closest?.('[data-cursor]');
      const interactive = el?.closest?.('a, button, input[type="range"]');
      if (zone && !interactive) {
        const mode = zone.getAttribute('data-cursor');
        archCursor.classList.add('is-badge');
        archCursor.classList.remove('is-pointer');
        if (archCursorLabel) {
          archCursorLabel.textContent = mode === 'orbit' ? '360°' : (mode === 'sun' ? '☀ 滑移' : '↔');
        }
      } else if (interactive) {
        archCursor.classList.remove('is-badge');
        archCursor.classList.add('is-pointer');
        if (archCursorLabel) archCursorLabel.textContent = '';
      } else {
        archCursor.classList.remove('is-badge', 'is-pointer');
        if (archCursorLabel) archCursorLabel.textContent = '';
      }
    }, { passive: true });
    document.addEventListener('pointerleave', () => {
      cPos.active = false;
      archCursor.classList.remove('is-visible');
    });
    const tickCursor = () => {
      requestAnimationFrame(tickCursor);
      if (!cPos.active) return;
      cPos.cx += (cPos.tx - cPos.cx) * 0.22;
      cPos.cy += (cPos.ty - cPos.cy) * 0.22;
      archCursor.style.transform = `translate3d(${cPos.cx.toFixed(1)}px, ${cPos.cy.toFixed(1)}px, 0)`;
    };
    requestAnimationFrame(tickCursor);
  }

  const sealWhisper = document.getElementById('sealWhisper');
  const sealAxioms = [
    '营造法式 · 四水归堂，青砖承重，穿斗木构净接触零穿模',
    '江头古制 · 马头封火三叠阶，小青瓦仰合排雨滴水檐',
    '被动微气候 · 240mm 青砖热延迟 8 小时，天井热压自拔风',
  ];
  let sealTimer = null;
  let axiomIdx = 0;
  document.querySelectorAll('.brand-seal').forEach(seal => {
    seal.style.cursor = 'pointer';
    seal.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const mood = window.jtBrand3D?.cycleLightMood?.() || '桂北晨光';
      const axiom = sealAxioms[axiomIdx++ % sealAxioms.length];
      if (sealWhisper) {
        sealWhisper.hidden = false;
        sealWhisper.textContent = `展馆光氛已切换至「${mood}」 · ${axiom}`;
        requestAnimationFrame(() => sealWhisper.classList.add('is-shown'));
        clearTimeout(sealTimer);
        sealTimer = setTimeout(() => {
          sealWhisper.classList.remove('is-shown');
          setTimeout(() => { sealWhisper.hidden = true; }, 320);
        }, 3600);
      }
    });
  });

  /* ---------- 5. 工程数字滚动递增 ---------- */
  const countEls = [...document.querySelectorAll('.count-up')];
  function runCountUp(el) {
    if (el.dataset.counted) return;
    el.dataset.counted = '1';
    const target = Number(el.dataset.target);
    if (!Number.isFinite(target)) return;
    const decimals = Number(el.dataset.decimals || 0);
    const suffix = el.dataset.suffix || '';
    if (prefersReduced) {
      el.textContent = (decimals ? target.toFixed(decimals) : Math.round(target).toLocaleString('en-US')) + suffix;
      return;
    }
    const dur = 950;
    const start = performance.now();
    const tick = (now) => {
      const t = clamp((now - start) / dur, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      const val = target * eased;
      el.textContent = (decimals ? val.toFixed(decimals) : Math.round(val).toLocaleString('en-US')) + suffix;
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  if ('IntersectionObserver' in window && countEls.length) {
    const cio = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) { runCountUp(e.target); cio.unobserve(e.target); }
      }
    }, { threshold: 0.2 });
    countEls.forEach(el => cio.observe(el));
  }

  /* ---------- 6. 鼠标立体视差 · 玄石微光 · 磁吸按钮 · 3D 卡片微倾 ---------- */
  const masterCinema = document.getElementById('masterCinema');
  const heroBgImg = document.getElementById('heroBgImg');
  const heroContent = document.getElementById('heroContent');

  if (!prefersReduced) {
    masterCinema?.addEventListener('pointermove', (ev) => {
      const r = masterCinema.getBoundingClientRect();
      heroMouse.tx = ((ev.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
      heroMouse.ty = ((ev.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
    });
    masterCinema?.addEventListener('pointerleave', () => { heroMouse.tx = 0; heroMouse.ty = 0; });

    document.querySelectorAll('.obsidian-glow').forEach(sec => {
      sec.addEventListener('pointermove', (ev) => {
        const r = sec.getBoundingClientRect();
        sec.style.setProperty('--mx', `${(ev.clientX - r.left).toFixed(1)}px`);
        sec.style.setProperty('--my', `${(ev.clientY - r.top).toFixed(1)}px`);
        sec.classList.add('has-pointer');
      });
      sec.addEventListener('pointerleave', () => sec.classList.remove('has-pointer'));
    });

    document.querySelectorAll('.magnetic-btn').forEach(btn => {
      btn.addEventListener('pointermove', (ev) => {
        const r = btn.getBoundingClientRect();
        const dx = ((ev.clientX - r.left) / Math.max(1, r.width) - 0.5) * 10;
        const dy = ((ev.clientY - r.top) / Math.max(1, r.height) - 0.5) * 8;
        btn.style.transform = `translate3d(${dx.toFixed(1)}px, ${(dy - 1).toFixed(1)}px, 0)`;
      });
      btn.addEventListener('pointerleave', () => { btn.style.transform = ''; });
    });

    document.querySelectorAll('.tilt-plate').forEach(plate => {
      plate.addEventListener('pointermove', (ev) => {
        const r = plate.getBoundingClientRect();
        const nx = (ev.clientX - r.left) / Math.max(1, r.width) - 0.5;
        const ny = (ev.clientY - r.top) / Math.max(1, r.height) - 0.5;
        plate.style.transform = `perspective(1200px) rotateX(${(-ny * 3.0).toFixed(2)}deg) rotateY(${(nx * 3.4).toFixed(2)}deg)`;
      });
      plate.addEventListener('pointerleave', () => { plate.style.transform = ''; });
    });
  }

  // Touch has no hover phase. Start the same local highlight on contact
  // and release it when the browser takes over the vertical scroll.
  if (!finePointer && !prefersReduced) {
    for (const hit of document.querySelectorAll('.lux-card,.magnetic-btn,.pbr-tile,.tilt-plate')) {
      hit.addEventListener('pointerdown', ev => {
        const r = hit.getBoundingClientRect();
        const x = ev.clientX - r.left, y = ev.clientY - r.top;
        for (const prefix of ['--c','--s']) {
          hit.style.setProperty(prefix + 'x', x + 'px');
          hit.style.setProperty(prefix + 'y', y + 'px');
        }
        hit.style.transform = 'perspective(700px) rotateX(' + (3 - 6*y/r.height) + 'deg) rotateY(' + (6*x/r.width - 3) + 'deg) scale(.98)';
      }, { passive: true });
      for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
        hit.addEventListener(type, () => { hit.style.transform = ''; });
      }
    }
  }

  /* ---------- 7. Plasticity CAD 玉青扫描线图像转场 ---------- */
  function triggerScanSwap(baseImg, topImg, beamEl, nextSrc, nextAlt) {
    if (!baseImg || !topImg) return;
    if (topImg.getAttribute('src') === nextSrc) return;
    if (prefersReduced) {
      baseImg.src = nextSrc;
      baseImg.alt = nextAlt;
      topImg.src = nextSrc;
      return;
    }
    const oldSrc = topImg.getAttribute('src') || baseImg.getAttribute('src');
    baseImg.src = oldSrc;
    baseImg.alt = nextAlt;

    const pre = new Image();
    const runWipe = () => {
      topImg.src = nextSrc;
      topImg.style.transition = 'none';
      topImg.style.clipPath = 'inset(0 100% 0 0)';
      if (beamEl) {
        beamEl.style.transition = 'none';
        beamEl.style.left = '0%';
        beamEl.style.opacity = '1';
      }
      void topImg.offsetWidth;
      topImg.style.transition = 'clip-path 480ms cubic-bezier(0.22, 1, 0.36, 1)';
      topImg.style.clipPath = 'inset(0 0% 0 0)';
      if (beamEl) {
        beamEl.style.transition = 'left 480ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease 320ms';
        beamEl.style.left = '100%';
        beamEl.style.opacity = '0';
      }
    };
    pre.onload = runWipe;
    pre.onerror = runWipe;
    pre.src = nextSrc;
  }

  /* ---------- 8. 一镜到底连续滚动总控（水墨首页 → 收缩至 01-04 无缝推演 → 展开三维实心解剖） ---------- */
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;

  const workflowData = [
    { src: 'assets/screen-home-ai.png', alt: '江头营造首页内嵌 AI 建筑助手主对话框' },
    { src: 'assets/screen-options.png', alt: '江头营造多方案选择与真实指标对比过渡界面' },
    { src: 'assets/lab-comp-gable2.jpg', alt: '江头营造玄石空间三维工作台与青石砖地精模' },
    { src: 'assets/screen-walkthrough.png', alt: '江头营造第一人称漫游穿过院门进入前院实景' },
  ];

  const wfButtons = [...document.querySelectorAll('.wf-step')];
  const wfRailFill = document.getElementById('wfRailFill');
  const mobileWfImgBase = document.getElementById('mobileWfImgBase');
  const mobileWfImgTop = document.getElementById('mobileWfImgTop');
  const mobileWfBeam = document.getElementById('mobileWfBeam');
  let activeWfIdx = 0;

  function highlightWfStep(idx) {
    const safeIdx = clamp(idx, 0, workflowData.length - 1);
    if (safeIdx === activeWfIdx) return;
    activeWfIdx = safeIdx;
    wfButtons.forEach((b, i) => {
      const on = i === safeIdx;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
  }

  function setMobileWorkflowStep(idx) {
    const safeIdx = clamp(idx, 0, workflowData.length - 1);
    highlightWfStep(safeIdx);
    const item = workflowData[safeIdx];
    if (wfRailFill) wfRailFill.style.transform = `scaleY(${((safeIdx + 1) / workflowData.length).toFixed(4)})`;
    triggerScanSwap(mobileWfImgBase, mobileWfImgTop, mobileWfBeam, item.src, item.alt);
  }

  const heroPromoVideo = document.getElementById('heroPromoVideo');
  const heroVidMuteBtn = document.getElementById('heroVidMuteBtn');
  const heroVidMuteText = document.getElementById('heroVidMuteText');
  const heroVidExpandBtn = document.getElementById('heroVidExpandBtn');
  const promoLightbox = document.getElementById('promoLightbox');
  const promoLightboxBackdrop = document.getElementById('promoLightboxBackdrop');
  const promoLightboxClose = document.getElementById('promoLightboxClose');
  const promoLightboxVideo = document.getElementById('promoLightboxVideo');

  if (heroPromoVideo) {
    // 确保首屏进入即静音自动播放
    heroPromoVideo.muted = true;
    heroPromoVideo.play().catch(() => {});

    const syncMuteUi = () => {
      const unmuted = !heroPromoVideo.muted;
      heroVidMuteBtn?.classList.toggle('is-unmuted', unmuted);
      if (heroVidMuteText) heroVidMuteText.textContent = unmuted ? '静音' : '开启声音';
    };

    heroVidMuteBtn?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      heroPromoVideo.muted = !heroPromoVideo.muted;
      if (heroPromoVideo.paused) heroPromoVideo.play().catch(() => {});
      syncMuteUi();
    });

    const openPromoLightbox = () => {
      if (!promoLightbox || !promoLightboxVideo) return;
      const curTime = heroPromoVideo.currentTime || 0;
      heroPromoVideo.pause();
      promoLightboxVideo.src = heroPromoVideo.currentSrc || heroPromoVideo.getAttribute('src') || 'assets/promo-launch-web.mp4';
      promoLightbox.hidden = false;
      document.body.style.overflow = 'hidden';
      promoLightboxVideo.currentTime = curTime;
      promoLightboxVideo.muted = false;
      promoLightboxVideo.play().catch(() => {});
    };

    const closePromoLightbox = () => {
      if (!promoLightbox || !promoLightboxVideo) return;
      promoLightboxVideo.pause();
      promoLightbox.hidden = true;
      document.body.style.overflow = '';
      if (masterProgress < 0.30) heroPromoVideo.play().catch(() => {});
    };

    heroVidExpandBtn?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openPromoLightbox();
    });
    heroPromoVideo.addEventListener('click', openPromoLightbox);
    promoLightboxBackdrop?.addEventListener('click', closePromoLightbox);
    promoLightboxClose?.addEventListener('click', closePromoLightbox);
    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && promoLightbox && !promoLightbox.hidden) closePromoLightbox();
    });
  }

  // 动态读取 downloads.json，确保 Windows / macOS 下载链接始终与最新发行包同步
  fetch('downloads.json')
    .then(r => (r.ok ? r.json() : null))
    .then(cfg => {
      if (!cfg) return;
      const winEl = document.getElementById('dlWinLink');
      const winMeta = document.getElementById('dlWinMeta');
      const macEl = document.getElementById('dlMacLink');
      const macMeta = document.getElementById('dlMacMeta');
      if (cfg.windows && winEl) {
        if (cfg.windows.url) winEl.href = cfg.windows.url;
        if (cfg.windows.filename) winEl.setAttribute('download', cfg.windows.filename);
        if (winMeta && cfg.windows.version) {
          winMeta.textContent = `${cfg.windows.system || 'Windows 10 / 11'} · ${cfg.windows.version} · ${cfg.windows.size || ''}`;
        }
      }
      if (cfg.macos && macEl) {
        if (cfg.macos.url) macEl.href = cfg.macos.url;
        if (cfg.macos.filename) macEl.setAttribute('download', cfg.macos.filename);
        if (macMeta && cfg.macos.version) {
          macMeta.textContent = `${cfg.macos.system || 'macOS 12+'} · ${cfg.macos.version} · ${cfg.macos.size || ''}`;
        }
      }
    })
    .catch(() => {});

  const mcViewport = document.getElementById('mcViewport');
  const mcBgObsidian = document.getElementById('mcBgObsidian');
  const heroSkyVeil = document.getElementById('heroSkyVeil');
  const mcWorkflowLeft = document.getElementById('mcWorkflowLeft');
  const mcSlotWorkflow = document.getElementById('mcSlotWorkflow');
  const mcAnatomyHeader = document.getElementById('mcAnatomyHeader');
  const mcSlotAnatomy = document.getElementById('mcSlotAnatomy');
  const mcAnatomyTele = document.getElementById('mcAnatomyTele');
  const mcMorphStage = document.getElementById('mcMorphStage');
  const mcLiveApp = document.getElementById('mcLiveApp');
  const mcAppBrand = document.getElementById('mcAppBrand');
  const mcAppDialog = document.getElementById('mcAppDialog');
  const mcDialogGreet = document.getElementById('mcDialogGreet');
  const mcDialogReply = document.getElementById('mcDialogReply');
  const mcLivePrompt = document.getElementById('mcLivePrompt');
  const mcCaret = document.getElementById('mcCaret');
  const mcSendBtn = document.getElementById('mcSendBtn');
  const mcAppSchemes = document.getElementById('mcAppSchemes');
  const mcSchemesHead = mcAppSchemes?.querySelector('.mc-schemes-head');
  const mcSchemeCards = [...document.querySelectorAll('[data-mc-scheme]')];
  const mcSchemeA = document.getElementById('mcSchemeA');
  const mcSchemeAMeta = document.getElementById('mcSchemeAMeta');
  const mcPickBadge = document.getElementById('mcPickBadge');
  const mcCompareStrip = document.getElementById('mcCompareStrip');
  const mcLayer3D = document.getElementById('stage3dWrap');
  const mcSkyBackdrop = document.getElementById('mcSkyBackdrop');
  const mcWbHud = document.getElementById('mcWbHud');
  const mcWbPills = [...document.querySelectorAll('[data-wb-pill]')];

  const LIVE_PROMPT_TEXT = '新建四间卧室、一个天井的桂北二层青砖民居';
  const LIVE_PROMPT_PLACEHOLDER = '描述卧室、天井、层数与桂北传统风貌…';

  const MC_STOPS = {
    hero: 0.0,
    wf: [0.235, 0.355, 0.490, 0.642],
    assemble: 0.775,
    explode: 0.905,
    section: 0.978,
  };

  let masterST = null;
  let masterPinned = false;
  let masterProgress = 0;
  let mcRects = {
    r0: { left: 0, top: 0, width: 1440, height: 900 },
    r1: { left: 740, top: 170, width: 580, height: 560 },
    r2: { left: 100, top: 200, width: 1240, height: 500 },
  };

  function measureMasterRects() {
    if (!mcViewport || !mcSlotWorkflow || !mcSlotAnatomy) return;
    const vp = mcViewport.getBoundingClientRect();
    const s1 = mcSlotWorkflow.getBoundingClientRect();
    const s2 = mcSlotAnatomy.getBoundingClientRect();
    if (!vp.width || !vp.height) return;
    mcRects = {
      r0: { left: 0, top: 0, width: vp.width, height: vp.height },
      r1: {
        left: s1.left - vp.left,
        top: s1.top - vp.top,
        width: Math.max(260, s1.width),
        height: Math.max(180, s1.height),
      },
      r2: {
        left: s2.left - vp.left,
        top: s2.top - vp.top,
        width: Math.max(240, s2.width),
        height: Math.max(180, s2.height),
      },
    };
  }

  function compute3DParams(p) {
    const wbT = clamp((p - 0.425) / 0.115, 0, 1);
    const diveT = clamp((p - 0.530) / 0.055, 0, 1);
    const walkT = clamp((p - 0.570) / 0.080, 0, 1);
    const expT = easeInOutCubic(clamp((p - 0.650) / 0.105, 0, 1));
    const anatT = clamp((p - 0.755) / 0.245, 0, 1);
    return { wbT, diveT, walkT, liftT: expT, anatT };
  }

  function renderMasterCinema(p) {
    masterProgress = clamp(p, 0, 1);
    if (!masterPinned || !mcMorphStage) return;

    // 1. 幕 0 水墨首屏文字与宣传片视窗上移消隐（离屏自动暂停节省 WebGL 算力）
    const heroFade = smoothstep(0.015, 0.115, masterProgress);
    if (heroContent) {
      heroContent.style.opacity = (1 - heroFade).toFixed(3);
      heroContent.style.transform = `translate3d(0, ${(-heroFade * 72).toFixed(1)}px, 0)`;
      heroContent.style.pointerEvents = heroFade > 0.65 ? 'none' : 'auto';
    }
    if (heroPromoVideo) {
      if (heroFade > 0.72 && !heroPromoVideo.paused) {
        heroPromoVideo.pause();
      } else if (heroFade < 0.30 && heroPromoVideo.paused && promoLightbox?.hidden !== false) {
        heroPromoVideo.play().catch(() => {});
      }
    }
    if (heroSkyVeil) {
      heroSkyVeil.style.opacity = (1 - heroFade).toFixed(3);
    }

    // 2. 唯一画框两段连续几何形变：全屏水墨 (r0) → 右栏 01-04 活态画框 (r1) → 全宽三维解剖 (r2)
    const shrinkT = easeInOutCubic(clamp((masterProgress - 0.035) / 0.145, 0, 1));
    const { wbT, diveT, walkT, liftT: expT, anatT } = compute3DParams(masterProgress);

    let curL, curT, curW, curH, curR;
    if (masterProgress < 0.650) {
      curL = lerp(mcRects.r0.left, mcRects.r1.left, shrinkT);
      curT = lerp(mcRects.r0.top, mcRects.r1.top, shrinkT);
      curW = lerp(mcRects.r0.width, mcRects.r1.width, shrinkT);
      curH = lerp(mcRects.r0.height, mcRects.r1.height, shrinkT);
      curR = lerp(0, 16, shrinkT);
    } else {
      curL = lerp(mcRects.r1.left, mcRects.r2.left, expT);
      curT = lerp(mcRects.r1.top, mcRects.r2.top, expT);
      curW = lerp(mcRects.r1.width, mcRects.r2.width, expT);
      curH = lerp(mcRects.r1.height, mcRects.r2.height, expT);
      curR = lerp(16, 14, expT);
    }

    mcMorphStage.style.left = `${curL.toFixed(1)}px`;
    mcMorphStage.style.top = `${curT.toFixed(1)}px`;
    mcMorphStage.style.width = `${curW.toFixed(1)}px`;
    mcMorphStage.style.height = `${curH.toFixed(1)}px`;
    mcMorphStage.style.borderRadius = `${curR.toFixed(1)}px`;

    // 边框与阴影随宣纸 → 玄石自然过渡
    const darkT = smoothstep(0.650, 0.735, masterProgress);
    const frameAlpha = shrinkT * (1 - darkT);
    if (darkT > 0.05) {
      mcMorphStage.style.borderColor = `rgba(182, 208, 193, ${(0.16 * darkT).toFixed(3)})`;
      mcMorphStage.style.boxShadow = `0 26px 64px rgba(0, 0, 0, ${(0.34 * darkT).toFixed(3)})`;
    } else {
      mcMorphStage.style.borderColor = `rgba(216, 217, 205, ${frameAlpha.toFixed(3)})`;
      mcMorphStage.style.boxShadow = `0 22px 54px rgba(27, 36, 31, ${(0.11 * frameAlpha).toFixed(3)})`;
    }

    // 3. 左栏 01-04 进场、进度细线与退场
    const wfIn = smoothstep(0.110, 0.190, masterProgress);
    const wfOut = smoothstep(0.640, 0.700, masterProgress);
    const wfVis = wfIn * (1 - wfOut);
    const wfX = (1 - wfIn) * -44 + wfOut * -56;
    if (mcWorkflowLeft) {
      mcWorkflowLeft.style.opacity = wfVis.toFixed(3);
      mcWorkflowLeft.style.transform = `translate3d(${wfX.toFixed(1)}px, 0, 0)`;
      mcWorkflowLeft.style.pointerEvents = wfVis > 0.55 ? 'auto' : 'none';
    }

    if (mcWorkflowLeft) mcWorkflowLeft.inert = wfVis < 0.5;
    if (heroContent) heroContent.inert = heroFade > 0.65;
    if (mcAnatomyHeader) mcAnatomyHeader.inert = masterProgress < 0.72;
    const wfNorm = clamp((masterProgress - 0.180) / 0.460, 0, 1);
    if (wfRailFill) wfRailFill.style.transform = `scaleY(${(0.18 + wfNorm * 0.82).toFixed(4)})`;
    const activeIdx = masterProgress < 0.285 ? 0 : (masterProgress < 0.425 ? 1 : (masterProgress < 0.545 ? 2 : 3));
    highlightWfStep(activeIdx);

    // 4. 全程零图片分割：01 活态 AI 对话 → 02 同框上浮展开四套方案 → 方案 A 无缝放大化作 03 实时 3D 工作台
    const appIn = smoothstep(0.115, 0.185, masterProgress);
    const appOut = smoothstep(0.420, 0.465, masterProgress);
    const appVis = appIn * (1 - appOut);
    if (mcLiveApp) {
      mcLiveApp.style.opacity = appVis.toFixed(3);
      mcLiveApp.style.transform = `scale(${(1.04 - appIn * 0.04).toFixed(4)})`;
    }

    // 01 实时打字机中文输入 + 发射激活
    const typeT = clamp((masterProgress - 0.165) / 0.090, 0, 1);
    const charCount = Math.round(typeT * LIVE_PROMPT_TEXT.length);
    if (mcLivePrompt) {
      if (charCount > 0) {
        mcLivePrompt.textContent = LIVE_PROMPT_TEXT.slice(0, charCount);
        mcLivePrompt.style.color = '';
      } else {
        mcLivePrompt.textContent = LIVE_PROMPT_PLACEHOLDER;
        mcLivePrompt.style.color = '#7c8679';
      }
    }
    if (mcCaret) {
      mcCaret.style.opacity = (typeT > 0.02 && typeT < 0.96) ? '0.88' : '0';
    }
    if (mcSendBtn) {
      mcSendBtn.classList.toggle('is-ready', typeT > 0.72);
    }

    // 01 → 02：同一对话卡平稳上移压缩，四套真实方案卡片在同幅水墨底画上直接向上舒展
    const optT = easeInOutCubic(clamp((masterProgress - 0.255) / 0.075, 0, 1));
    const zoomT = easeInOutCubic(clamp((masterProgress - 0.375) / 0.075, 0, 1));

    if (mcAppBrand) {
      const brandFade = 1 - smoothstep(0, 0.62, optT);
      mcAppBrand.style.opacity = brandFade.toFixed(3);
      mcAppBrand.style.transform = `translate3d(0, ${(-optT * 46).toFixed(1)}px, 0)`;
    }

    if (mcDialogGreet) {
      mcDialogGreet.classList.toggle('is-compact', masterProgress >= 0.268);
    }
    if (mcDialogReply) {
      mcDialogReply.classList.toggle('is-open', masterProgress >= 0.268);
    }

    if (mcAppDialog) {
      const dialogY = -optT * (innerWidth <= 1024 ? 67 : 104) - zoomT * 34;
      const dialogOp = 1 - smoothstep(0.0, 0.50, zoomT);
      mcAppDialog.style.transform = `translate3d(0, ${dialogY.toFixed(1)}px, 0) scale(${(1 - zoomT * 0.05).toFixed(4)})`;
      mcAppDialog.style.opacity = dialogOp.toFixed(3);
    }

    if (mcAppSchemes) {
      mcAppSchemes.style.opacity = optT.toFixed(3);
      mcAppSchemes.style.transform = `translate3d(0, ${((1 - optT) * 48).toFixed(1)}px, 0)`;
    }
    if (mcSchemesHead) {
      mcSchemesHead.style.opacity = (1 - smoothstep(0.0, 0.45, zoomT)).toFixed(3);
    }
    if (mcCompareStrip) {
      const cmpIn = smoothstep(0.35, 1.0, optT);
      const cmpOut = 1 - smoothstep(0.0, 0.45, zoomT);
      mcCompareStrip.style.opacity = (cmpIn * cmpOut).toFixed(3);
      mcCompareStrip.style.transform = `translate3d(0, ${((1 - cmpIn) * 12 + zoomT * 18).toFixed(1)}px, 0)`;
    }

    // 方案卡片交错入场 + 选定方案 A 丝滑放大填满画框，文字提前轻隐，无任何切割线直接溶入真 3D 引擎
    const isPicked = masterProgress >= 0.335;
    if (mcSchemeA) mcSchemeA.classList.toggle('is-picked', isPicked);
    const metaFade = 1 - smoothstep(0.0, 0.34, zoomT);
    if (mcSchemeAMeta) mcSchemeAMeta.style.opacity = metaFade.toFixed(3);
    if (mcPickBadge) mcPickBadge.style.opacity = isPicked ? metaFade.toFixed(3) : '0';

    mcSchemeCards.forEach((card, i) => {
      const cardIn = smoothstep(i * 0.10, 0.52 + i * 0.12, optT);
      if (i === 0) {
        // 方案 A：由左上 2×2 卡片直接放大并向中心推进，无缝交接给 03 真 3D 模型
        const tx = zoomT * (curW * 0.24);
        const ty = zoomT * (curH * 0.04);
        const sc = 0.94 + cardIn * 0.06 + zoomT * 1.42;
        card.style.opacity = cardIn.toFixed(3);
        card.style.transform = `translate3d(${tx.toFixed(1)}px, ${((1 - cardIn) * 18 + ty).toFixed(1)}px, 0) scale(${sc.toFixed(4)})`;
      } else {
        const otherOut = 1 - smoothstep(0.0, 0.52, zoomT);
        const driftX = (i % 2 === 1 ? 1 : -1) * zoomT * 24;
        const driftY = zoomT * 26;
        card.style.opacity = (cardIn * otherOut).toFixed(3);
        card.style.transform = `translate3d(${driftX.toFixed(1)}px, ${((1 - cardIn) * 18 + driftY).toFixed(1)}px, 0) scale(${(0.94 + cardIn * 0.06 - zoomT * 0.08).toFixed(4)})`;
      }
    });

    // 5. 唯一实时 3D WebGL 层（02 末溶入 → 03 工作台 → 04 空中俯冲穿门漫游 → 幕二三维实心解剖，全程连续零中断）
    const reveal3dT = smoothstep(0.405, 0.455, masterProgress);
    if (mcLayer3D) {
      mcLayer3D.style.opacity = reveal3dT.toFixed(3);
      mcLayer3D.style.transform = reveal3dT >= 0.999 ? 'none' : `scale(${(0.96 + reveal3dT * 0.04).toFixed(4)})`;
      mcLayer3D.style.pointerEvents = reveal3dT > 0.7 ? 'auto' : 'none';
    }

    // 03 精模工作台极简悬浮药丸（随 03 轨道巡视依次亮起，进入 04 俯冲前悄然隐退）
    const wbHudOp = smoothstep(0.440, 0.470, masterProgress) * (1 - smoothstep(0.525, 0.555, masterProgress));
    if (mcWbHud) {
      mcWbHud.style.opacity = wbHudOp.toFixed(3);
      mcWbHud.style.transform = `translate3d(0, ${((1 - wbHudOp) * 8).toFixed(1)}px, 0)`;
    }
    const wbPillIdx = wbT < 0.34 ? 0 : (wbT < 0.68 ? 1 : 2);
    mcWbPills.forEach((pill, i) => pill.classList.toggle('is-active', i === wbPillIdx));

    // 6. 宣纸 → 玄石背景切换 + 晨光天空向展馆暗底渐变 + 三维解剖顶底 UI 滑入
    if (mcBgObsidian) mcBgObsidian.style.opacity = darkT.toFixed(3);
    if (mcSkyBackdrop) mcSkyBackdrop.style.opacity = (1 - darkT).toFixed(3);

    const anatIn = smoothstep(0.700, 0.765, masterProgress);
    if (mcAnatomyHeader) {
      mcAnatomyHeader.style.opacity = anatIn.toFixed(3);
      mcAnatomyHeader.style.transform = `translate3d(0, ${((1 - anatIn) * -22).toFixed(1)}px, 0)`;
      mcAnatomyHeader.style.pointerEvents = anatIn > 0.55 ? 'auto' : 'none';
    }
    if (mcAnatomyTele) {
      mcAnatomyTele.style.opacity = anatIn.toFixed(3);
      mcAnatomyTele.style.transform = `translate3d(0, ${((1 - anatIn) * 22).toFixed(1)}px, 0)`;
      mcAnatomyTele.style.pointerEvents = anatIn > 0.55 ? 'auto' : 'none';
    }

    // 7. 同步驱动唯一 WebGL 引擎：03 工作台俯视环绕 → 04 空中俯冲穿门绕照壁 → 幕二摇臂拉升爆炸剖切
    if (masterProgress >= 0.35) {
      window.jtBrand3D?.resizeTo?.(curW, curH);
    }
    window.jtBrand3D?.setMasterTimeline?.({ wbT, diveT, walkT, liftT: expT, anatT });
  }

  window.jtMasterCinema = {
    poseAt: compute3DParams,
    isPinned: () => masterPinned && Boolean(masterST),
    getProgress: () => masterProgress,
    sync3D() {
      if (masterPinned) {
        measureMasterRects();
        const shrinkT = easeInOutCubic(clamp((masterProgress - 0.035) / 0.145, 0, 1));
        const { wbT, diveT, walkT, liftT: expT, anatT } = compute3DParams(masterProgress);
        const curW = masterProgress < 0.650 ? lerp(mcRects.r0.width, mcRects.r1.width, shrinkT) : lerp(mcRects.r1.width, mcRects.r2.width, expT);
        const curH = masterProgress < 0.650 ? lerp(mcRects.r0.height, mcRects.r1.height, shrinkT) : lerp(mcRects.r1.height, mcRects.r2.height, expT);
        window.jtBrand3D?.resizeTo?.(curW, curH);
        window.jtBrand3D?.setMasterTimeline?.({ wbT, diveT, walkT, liftT: expT, anatT, immediate: true });
      } else {
        window.jtBrand3D?.resetStandalone?.();
        window.jtBrand3D?.resizeTo?.();
      }
    },
    scrollToProgress(p) {
      if (!masterST) return;
      const targetY = masterST.start + (masterST.end - masterST.start) * clamp(p, 0, 1);
      smoothScrollToTarget(targetY);
    },
    jumpToAnatomyMode(mode) {
      const p = MC_STOPS[mode];
      if (p !== undefined && masterST) {
        const targetY = masterST.start + (masterST.end - masterST.start) * p;
        smoothScrollToTarget(targetY);
      }
    },
  };

  wfButtons.forEach(btn => {
    btn.setAttribute('aria-label', btn.querySelector('strong').textContent);
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.wf || 0);
      if (masterPinned && masterST) {
        window.jtMasterCinema.scrollToProgress(MC_STOPS.wf[idx] ?? 0.245);
      } else {
        setMobileWorkflowStep(idx);
      }
    });
  });

  // 精模微距底部快捷条跳转
  document.querySelectorAll('[data-macro-jump]').forEach(btn => {
    btn.addEventListener('click', () => {
      window.jtMacro3D?.jumpTo?.(Number(btn.dataset.macroJump || 0));
    });
  });

  /* ---------- 9. Apple 级 GSAP ScrollTrigger 全站无缝场景编排 ---------- */
  if (hasGSAP && !prefersReduced) {
    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;
    const mm = gsap.matchMedia();
    ScrollTrigger.config({ ignoreMobileResize: true });
    document.documentElement.classList.add('cinema-ready');

    // 9B. Apple 扩幕进入动效（后续三维舞台进入视野时如摄影机推幕般平滑张开）
    ['#macroStageWrap', '#dayCycleWrap', '#proStageWrap', '#libViewport'].forEach(sel => {
      const el = document.querySelector(sel);
      if (!el) return;
      gsap.fromTo(el,
        { scale: 0.92, borderRadius: 28 },
        {
          scale: 1,
          borderRadius: 16,
          ease: 'none',
          scrollTrigger: {
            trigger: el,
            start: 'top 92%',
            end: 'top 28%',
            scrub: 0.8,
          }
        }
      );
    });

    // 9C. 卡片与条目的 Apple 级交错入场
    const staggerGroups = [
      { parent: '.pbr-sample-tray', items: '.pbr-tile' },
      { parent: '.provenance-list', items: '.provenance-list > div' },
      { parent: '.manifest-table', items: '.manifest-table tbody tr' },
      { parent: '.pro-console-grid', items: '.pro-console-card' },
    ];
    staggerGroups.forEach(({ parent, items }) => {
      const pEl = document.querySelector(parent);
      const els = document.querySelectorAll(items);
      if (!pEl || !els.length) return;
      gsap.from(els, {
        opacity: 0,
        y: 26,
        scale: 0.97,
        duration: 0.65,
        stagger: 0.08,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: pEl,
          start: 'top 86%',
          once: true,
        }
      });
    });

    // 9D. 桌面与触屏共用同一条滚动时间轴
    mm.add('all', () => {
      // 确保变形画框位于 .mc-viewport 直接子节点
      if (mcViewport && mcMorphStage && mcMorphStage.parentElement !== mcViewport) {
        mcViewport.appendChild(mcMorphStage);
      }
      masterPinned = true;
      measureMasterRects();

      if (masterCinema) {
        masterST = ScrollTrigger.create({
          trigger: masterCinema,
          start: 'top top',
          end: () => '+=' + Math.round(mcViewport.clientHeight * (innerWidth <= 1024 ? 6 : 7.8)),
          pin: true,
          scrub: 0.72,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onRefresh: (self) => {
            measureMasterRects();
            renderMasterCinema(self.progress);
          },
          onUpdate: (self) => renderMasterCinema(self.progress),
        });
        renderMasterCinema(masterST.progress || 0);
      }

      return () => { masterPinned = false; masterST = null; };
    });

    mm.add('(min-width: 1025px)', () => {
      // 剧场 3：极致精模微距巡航（锁屏滚轮飞越 房檐 → 曲面瓦 → 门窗 → 青砖石基）
      const macroPin = document.getElementById('macroCinemaPin');
      if (macroPin) {
        ScrollTrigger.create({
          trigger: macroPin,
          start: 'top top',
          end: '+=240%',
          pin: true,
          scrub: 0.85,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => window.jtMacro3D?.setScrollProgress?.(self.progress),
        });
      }

      // 剧场 4B：桌面同源 24h 实时光照演进（随滚轮滑过一整天，或随时用鼠标横划接管）
      const dayRunway = document.getElementById('dayCycleRunway');
      if (dayRunway) {
        ScrollTrigger.create({
          trigger: dayRunway,
          start: 'top 12%',
          end: '+=160%',
          pin: true,
          scrub: 0.9,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => window.jtDayCycle3D?.setScrollProgress?.(self.progress),
        });
      }

      // 剧场 6：PRO 四域多物理场实时 3D 仿真（滚轮无缝切过 FEM → 太阳热工 → 拔风气流 → 天然采光）
      const proSection = document.getElementById('pro-sim');
      if (proSection) {
        ScrollTrigger.create({
          trigger: proSection,
          start: 'top top',
          end: '+=220%',
          pin: true,
          scrub: 0.8,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => window.jtProSim3D?.setScrollProgress?.(self.progress),
        });
      }

    });

    mm.add('(max-width: 1024px)', () => {
      // Keep the model and its controls in sight while progressing through each scene.
      for (const [id, api, length] of [
        ['macroStageWrap', 'jtMacro3D', 1.65],
        ['dayCycleWrap', 'jtDayCycle3D', 1.2],
        ['proStageWrap', 'jtProSim3D', 1.65]
      ]) {
        const stage = document.getElementById(id);
        if (!stage) continue;
        const sync = self => window[api]?.setScrollProgress?.(self.progress);
        ScrollTrigger.create({
          trigger: stage, pin: true, pinType: 'transform', pinSpacing: 'padding', anticipatePin: 1,
          start: () => 'top ' + Math.max(64, (innerHeight - stage.offsetHeight) / 2) + 'px',
          end: () => '+=' + Math.round(innerHeight * length),
          onUpdate: sync, onRefresh: sync, invalidateOnRefresh: true
        });
      }
    });

    ScrollTrigger.addEventListener('refreshInit', () => {
      if (masterPinned) measureMasterRects();
    });
    window.addEventListener('resize', () => {
      if (masterPinned) {
        measureMasterRects();
        renderMasterCinema(masterST?.progress || 0);
      }
    }, { passive: true });
    window.addEventListener('load', () => ScrollTrigger.refresh());
  } else {
    // 降级或 reduced-motion：静态垂直排版并将 3D 画布落位至三维解剖槽
    if (mcSlotAnatomy && mcMorphStage && mcMorphStage.parentElement !== mcSlotAnatomy) {
      mcSlotAnatomy.appendChild(mcMorphStage);
    }
    window.jtBrand3D?.resetStandalone?.();
  }

  /* ---------- 10. 顶栏状态 · 章节定位 · 视差主循环 ---------- */
  const header = document.getElementById('siteHeader');
  const progressBar = document.getElementById('scrollProgress');
  const navLinks = [...document.querySelectorAll('.site-nav a')];
  const railLinks = [...document.querySelectorAll('#chapterRail a')];
  const navSections = navLinks.map(l => document.querySelector(l.getAttribute('href'))).filter(Boolean);

  let prevRafTime = performance.now();
  function frameLoop(now) {
    requestAnimationFrame(frameLoop);
    const dt = Math.min(0.05, (now - prevRafTime) / 1000);
    prevRafTime = now;

    const y = window.scrollY || 0;
    const vh = window.innerHeight || 900;
    const maxY = Math.max(1, document.documentElement.scrollHeight - vh);

    header?.classList.toggle('is-scrolled', y > 24);
    const inDarkMaster = masterPinned && masterST && masterST.isActive && masterProgress >= 0.68;
    header?.classList.toggle('is-dark-cinema', Boolean(inDarkMaster));
    if (progressBar) progressBar.style.transform = `scaleX(${clamp(y / maxY, 0, 1).toFixed(4)})`;

    let activeId = '';
    if (masterPinned && masterST && y <= masterST.end - vh * 0.15) {
      if (masterProgress >= 0.68) activeId = 'stage3d';
      else if (masterProgress >= 0.13) activeId = 'workflow';
    } else {
      const marker = y + vh * 0.36;
      for (const sec of navSections) {
        if (sec.id === 'workflow' || sec.id === 'stage3d') {
          if (masterPinned) continue;
        }
        if (sec.getBoundingClientRect().top + y <= marker) activeId = sec.id;
      }
    }
    for (const link of navLinks) link.classList.toggle('is-active', link.getAttribute('href') === `#${activeId}`);
    for (const rlink of railLinks) rlink.classList.toggle('is-active', rlink.dataset.rail === activeId);

    if (!prefersReduced) {
      const mDamp = 1 - Math.pow(0.04, dt);
      heroMouse.cx += (heroMouse.tx - heroMouse.cx) * mDamp;
      heroMouse.cy += (heroMouse.ty - heroMouse.cy) * mDamp;

      if (heroBgImg && (!masterPinned || masterProgress < 0.24)) {
        const strength = masterPinned ? clamp(1 - masterProgress / 0.18, 0, 1) : 1;
        const bgX = (-heroMouse.cx * 14 * strength).toFixed(1);
        const bgY = (-heroMouse.cy * 9 * strength).toFixed(1);
        const bgScale = (1.035 - (1 - strength) * 0.035).toFixed(4);
        heroBgImg.style.transform = `scale(${bgScale}) translate3d(${bgX}px, ${bgY}px, 0)`;
      }
    }
  }
  requestAnimationFrame(frameLoop);

  /* ---------- 11. 移动端导航抽屉 ---------- */
  const navToggle = document.getElementById('navToggle');
  const mobileDrawer = document.getElementById('mobileDrawer');
  if (navToggle && mobileDrawer) {
    const setDrawerOpen = (open) => {
      mobileDrawer.hidden = !open;
      navToggle.setAttribute('aria-expanded', String(open));
      if (open) header?.classList.add('is-scrolled');
    };
    window.matchMedia('(max-width: 1024px)').addEventListener('change', () => setDrawerOpen(false));
    document.addEventListener('keydown', ev => {
      if (ev.key === 'Escape' && !mobileDrawer.hidden) { setDrawerOpen(false); navToggle.focus(); }
    });
    navToggle.addEventListener('click', () => setDrawerOpen(mobileDrawer.hidden));
    mobileDrawer.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setDrawerOpen(false)));
  }

  /* ---------- 12. Plasticity 悬停米制坐标十字准星 ---------- */
  document.querySelectorAll('.crosshair-surface').forEach(surface => {
    const lineX = surface.querySelector('.crosshair-line-x');
    const lineY = surface.querySelector('.crosshair-line-y');
    const readout = surface.querySelector('.crosshair-readout');
    if (!lineX || !lineY || !readout) return;
    const xMax = Number(surface.dataset.xMax || 18);
    const yMax = Number(surface.dataset.yMax || 30);
    const zMax = Number(surface.dataset.zMax || 0);

    surface.addEventListener('pointermove', (ev) => {
      const r = surface.getBoundingClientRect();
      const rx = clamp(ev.clientX - r.left, 0, r.width);
      const ry = clamp(ev.clientY - r.top, 0, r.height);
      lineX.style.top = `${ry.toFixed(1)}px`;
      lineY.style.left = `${rx.toFixed(1)}px`;
      const mx = ((rx / Math.max(1, r.width)) * xMax).toFixed(2);
      const my = ((1 - ry / Math.max(1, r.height)) * yMax).toFixed(2);
      readout.textContent = zMax > 0
        ? `X ${mx} m · Y ${my} m · Z +${((1 - ry / Math.max(1, r.height)) * zMax).toFixed(2)} m`
        : `X ${mx} m · Y ${my} m`;
      surface.classList.add('is-tracking');
    });
    surface.addEventListener('pointerleave', () => surface.classList.remove('is-tracking'));
  });

  /* ---------- 13. 华丽工作台：构件库与材质库实时替换 + 光学放大镜 + 自动演进 + 2K 样板追光 ---------- */
  const libModeMeta = {
    components: {
      title: '参数化构件库 · 锁定机位实时替换',
      order: ['comp-gable2', 'comp-gable3', 'comp-eave', 'comp-courtyard'],
      defaultPreset: 'comp-gable2',
    },
    materials: {
      title: '全景材质库 · 侧览三维 0 延迟换材',
      order: ['mat-blue', 'mat-warm', 'mat-lime', 'mat-studio'],
      defaultPreset: 'mat-blue',
    },
  };

  const libPresetData = {
    'comp-gable2': { mode: 'components', src: 'assets/lab-comp-gable2.jpg', alt: '江头营造三维工作台构件库实时切换原有两级马头墙实景' },
    'comp-gable3': { mode: 'components', src: 'assets/lab-comp-gable3.jpg', alt: '江头营造三维工作台构件库一键切换三级叠阶马头墙实景' },
    'comp-eave': { mode: 'components', src: 'assets/lab-comp-eave.jpg', alt: '江头营造三维工作台构件库切换挑檐压顶与官第双翘燕尾飞檐实景' },
    'comp-courtyard': { mode: 'components', src: 'assets/lab-comp-courtyard.jpg', alt: '江头营造三维工作台构件库切换月亮门漏窗庭院构法实景' },
    'mat-blue': { mode: 'materials', src: 'assets/lab-mat-blue.jpg', alt: '江头营造全景材质库侧览三维效果展示青灰墙面原生 2K 青砖实景' },
    'mat-warm': { mode: 'materials', src: 'assets/lab-mat-warm.jpg', alt: '江头营造全景材质库侧览三维效果实时替换为暖灰粗面砖面实景' },
    'mat-lime': { mode: 'materials', src: 'assets/lab-mat-lime.jpg', alt: '江头营造全景材质库侧览三维效果实时替换为浅灰白砖立面实景' },
    'mat-studio': { mode: 'materials', src: 'assets/lab-mat-studio.jpg', alt: '江头营造全景材质库居中浏览界面展示五大槽位 27 款内置材质与 PBR 滑杆' },
  };

  const libModeBtns = [...document.querySelectorAll('[data-lib-mode]')];
  const libPresetBtns = [...document.querySelectorAll('[data-lib-preset]')];
  const libListComponents = document.getElementById('libListComponents');
  const libListMaterials = document.getElementById('libListMaterials');
  const libModeTitle = document.getElementById('libModeTitle');
  const libImgBase = document.getElementById('libImgBase');
  const libImgTop = document.getElementById('libImgTop');
  const libScanBeam = document.getElementById('libScanBeam');
  const libViewport = document.getElementById('libViewport');
  const libLoupeBtn = document.getElementById('libLoupeBtn');
  const libLoupeLens = document.getElementById('libLoupeLens');

  let activeLibMode = 'components';
  let activeLibSrc = 'assets/lab-comp-gable2.jpg';
  let loupeEnabled = false;
  let libPaused = false;
  let libTourTimer = null;
  const lastPresetByMode = { components: 'comp-gable2', materials: 'mat-blue' };

  function restartLibTour() {
    clearTimeout(libTourTimer);
    libPresetBtns.forEach(b => b.classList.remove('is-touring'));
    if (prefersReduced || libPaused || document.hidden) return;
    const curBtn = libPresetBtns.find(b => b.dataset.libPreset === lastPresetByMode[activeLibMode]);
    if (curBtn) {
      void curBtn.offsetWidth;
      curBtn.classList.add('is-touring');
    }
    libTourTimer = setTimeout(() => {
      const order = libModeMeta[activeLibMode].order;
      const curIdx = order.indexOf(lastPresetByMode[activeLibMode]);
      setLibPreset(order[(curIdx + 1) % order.length], false);
    }, 5200);
  }

  function setLibPreset(key) {
    const item = libPresetData[key];
    if (!item) return;
    lastPresetByMode[item.mode] = key;
    activeLibSrc = item.src;
    libPresetBtns.forEach(btn => {
      if (libPresetData[btn.dataset.libPreset]?.mode !== item.mode) return;
      const active = btn.dataset.libPreset === key;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    triggerScanSwap(libImgBase, libImgTop, libScanBeam, item.src, item.alt);
    if (libLoupeLens) libLoupeLens.style.backgroundImage = `url("${item.src}")`;
    restartLibTour();
  }

  function setLibMode(mode) {
    const meta = libModeMeta[mode];
    if (!meta) return;
    activeLibMode = mode;
    libModeBtns.forEach(btn => {
      const on = btn.dataset.libMode === mode;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    if (libListComponents) libListComponents.hidden = (mode !== 'components');
    if (libListMaterials) libListMaterials.hidden = (mode !== 'materials');
    if (libModeTitle) libModeTitle.textContent = meta.title;
    setLibPreset(lastPresetByMode[mode] || meta.defaultPreset);
  }

  libModeBtns.forEach(btn => btn.addEventListener('click', () => setLibMode(btn.dataset.libMode)));
  libPresetBtns.forEach(btn => btn.addEventListener('click', () => setLibPreset(btn.dataset.libPreset)));

  const libBlock = document.querySelector('.lab-library-block');
  libBlock?.addEventListener('pointerenter', () => {
    libPaused = true;
    clearTimeout(libTourTimer);
    libPresetBtns.forEach(b => b.classList.remove('is-touring'));
  });
  libBlock?.addEventListener('pointerleave', () => {
    libPaused = false;
    restartLibTour();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(libTourTimer);
    else restartLibTour();
  });
  restartLibTour();

  if (!prefersReduced) {
    document.querySelectorAll('.lux-card').forEach(card => {
      card.addEventListener('pointermove', (ev) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--cx', `${(ev.clientX - r.left).toFixed(1)}px`);
        card.style.setProperty('--cy', `${(ev.clientY - r.top).toFixed(1)}px`);
      });
    });

    document.querySelectorAll('.pbr-tile').forEach(tile => {
      tile.addEventListener('pointermove', (ev) => {
        const r = tile.getBoundingClientRect();
        const nx = (ev.clientX - r.left) / Math.max(1, r.width) - 0.5;
        const ny = (ev.clientY - r.top) / Math.max(1, r.height) - 0.5;
        tile.style.setProperty('--sx', `${(ev.clientX - r.left).toFixed(1)}px`);
        tile.style.setProperty('--sy', `${(ev.clientY - r.top).toFixed(1)}px`);
        tile.style.transform = `perspective(700px) rotateX(${(-ny * 8).toFixed(2)}deg) rotateY(${(nx * 10).toFixed(2)}deg) translateY(-3px)`;
      });
      tile.addEventListener('pointerleave', () => { tile.style.transform = ''; });
    });
  }

  document.querySelectorAll('[data-sample-jump]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetKey = btn.dataset.sampleJump;
      if (activeLibMode !== 'materials') setLibMode('materials');
      setLibPreset(targetKey);
    });
  });

  if (libLoupeBtn && libViewport && libLoupeLens) {
    libLoupeBtn.addEventListener('click', () => {
      loupeEnabled = !loupeEnabled;
      libLoupeBtn.classList.toggle('is-active', loupeEnabled);
      libLoupeBtn.setAttribute('aria-pressed', String(loupeEnabled));
      libViewport.classList.toggle('is-loupe-on', loupeEnabled);
      if (!loupeEnabled) libLoupeLens.classList.remove('is-active');
      else libLoupeLens.style.backgroundImage = `url("${activeLibSrc}")`;
    });

    const moveLens = (ev) => {
      if (!loupeEnabled) return;
      const r = libViewport.getBoundingClientRect();
      const x = clamp(ev.clientX - r.left, 0, r.width);
      const y = clamp(ev.clientY - r.top, 0, r.height);
      const zoom = 2.25;
      libLoupeLens.style.left = `${x.toFixed(1)}px`;
      libLoupeLens.style.top = `${y.toFixed(1)}px`;
      libLoupeLens.style.backgroundSize = `${(r.width * zoom).toFixed(1)}px ${(r.height * zoom).toFixed(1)}px`;
      libLoupeLens.style.backgroundPosition = `${(-(x * zoom - 88)).toFixed(1)}px ${(-(y * zoom - 88)).toFixed(1)}px`;
      libLoupeLens.classList.add('is-active');
    };
    libViewport.addEventListener('pointermove', moveLens, { passive: true });
    libViewport.addEventListener('pointerdown', ev => {
      if (loupeEnabled && ev.pointerType === 'touch') {
        libViewport.setPointerCapture(ev.pointerId);
        moveLens(ev);
      }
    });
    libViewport.addEventListener('pointerleave', () => libLoupeLens.classList.remove('is-active'));
  }

  // 预加载真实工作台组图保证扫描线转场零延迟
  [
    'assets/lab-comp-gable3.jpg',
    'assets/lab-comp-eave.jpg',
    'assets/lab-comp-courtyard.jpg',
    'assets/lab-mat-blue.jpg',
    'assets/lab-mat-warm.jpg',
    'assets/lab-mat-lime.jpg',
    'assets/lab-mat-studio.jpg',
    'assets/screen-options.png',
  ].forEach(src => { const img = new Image(); img.src = src; });
})();
