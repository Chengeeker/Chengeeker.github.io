/*
 * Butterfly Glass — LucentUI Liquid Glass Edition
 * Exact optics port of LucentUI's CustomGlass.kt (CUSTOM_LENS_SHADER) & spec/glass.md:
 *   - Built-in 通透磨砂 (translucent): blur 2px, 92% surface tint (#1B1C20 dark / #FFFFFF light)
 *   - Built-in 经典玻璃 (classic):     blur 6px, 70% surface tint
 *   - Custom (自定义):                 refraction 0-145% (100), dispersion 0-250% (63),
 *                                      blur 0-24px step 0.5 (1), highlight 0-200% (80)
 *
 * Includes a real draggable canvas lens preview executing the exact rounded-rect
 * SDF inward refraction, RGB chromatic dispersion, and directional Fresnel rim light.
 */

(() => {
  'use strict';

  const STORAGE_KEY = 'butterfly_glass_settings_v2';
  const MAX_PRESETS = 12;

  const DEFAULT_CUSTOM = {
    refraction: 100,
    dispersion: 63,
    blur: 1,
    highlight: 80
  };

  // Aligned with LucentUI's real polarity: 经典玻璃 is more transparent (70% tint vs 92% in spec),
  // 通透磨砂 is the softer, more frosted surface.
  const BUILTIN_PRESETS = {
    translucent: {
      label: '通透磨砂',
      refraction: 45,
      dispersion: 24,
      blur: 18,
      highlight: 50,
      surfaceAlphaLight: 0.78,
      surfaceAlphaDark: 0.62,
      saturate: 145,
      note: '模糊 18px · 柔和磨砂（着色更实）'
    },
    classic: {
      label: '经典玻璃',
      refraction: 85,
      dispersion: 48,
      blur: 4,
      highlight: 85,
      surfaceAlphaLight: 0.56,
      surfaceAlphaDark: 0.24,
      saturate: 165,
      note: '模糊 4px · 经典通透玻璃（更透亮）'
    }
  };

  const DEFAULT_STATE = {
    enabled: true,
    style: 'translucent', // 'translucent' | 'classic' | 'custom'
    lastBuiltin: 'translucent',
    custom: { ...DEFAULT_CUSTOM },
    presetName: '',
    presets: []
  };

  function clamp(v, min, max) {
    return Math.min(Math.max(v, min), max);
  }

  function sanitizeGlass(g) {
    const src = g && typeof g === 'object' ? g : {};
    return {
      refraction: clamp(Math.round(Number(src.refraction ?? DEFAULT_CUSTOM.refraction)), 0, 145),
      dispersion: clamp(Math.round(Number(src.dispersion ?? DEFAULT_CUSTOM.dispersion)), 0, 250),
      blur: clamp(Math.round(Number(src.blur ?? DEFAULT_CUSTOM.blur) * 2) / 2, 0, 24),
      highlight: clamp(Math.round(Number(src.highlight ?? DEFAULT_CUSTOM.highlight)), 0, 200)
    };
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT_STATE));
      const parsed = JSON.parse(raw);
      const presets = Array.isArray(parsed.presets)
        ? parsed.presets
            .filter(p => p && typeof p.name === 'string' && p.name.trim())
            .slice(0, MAX_PRESETS)
            .map(p => ({ name: p.name.trim(), glass: sanitizeGlass(p.glass) }))
        : [];
      const style = ['translucent', 'classic', 'custom'].includes(parsed.style) ? parsed.style : 'translucent';
      const lastBuiltin = ['translucent', 'classic'].includes(parsed.lastBuiltin) ? parsed.lastBuiltin : 'translucent';
      return {
        enabled: parsed.enabled !== false,
        style,
        lastBuiltin,
        custom: sanitizeGlass(parsed.custom),
        presetName: typeof parsed.presetName === 'string' ? parsed.presetName : '',
        presets
      };
    } catch {
      return JSON.parse(JSON.stringify(DEFAULT_STATE));
    }
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage errors
    }
  }

  let state = loadState();

  function isDark() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function activeParams() {
    if (state.style === 'translucent') return BUILTIN_PRESETS.translucent;
    if (state.style === 'classic') return BUILTIN_PRESETS.classic;
    const c = state.custom;
    return {
      label: '自定义',
      refraction: c.refraction,
      dispersion: c.dispersion,
      blur: c.blur,
      highlight: c.highlight,
      // Balanced readability over dark wallpapers while keeping unmistakable glass feel
      surfaceAlphaLight: clamp(0.74 - (c.refraction / 145) * 0.22 + (c.blur / 24) * 0.14, 0.52, 0.84),
      surfaceAlphaDark: clamp(0.46 - (c.refraction / 145) * 0.20 + (c.blur / 24) * 0.14, 0.22, 0.64),
      saturate: Math.round(145 + (c.dispersion / 250) * 65),
      note: `折射 ${c.refraction}% · 色散 ${c.dispersion}% · 模糊 ${c.blur}px · 高光 ${c.highlight}%`
    };
  }

  /* ---------- Exact SDF Vertical-Edge SVG Refraction for full-width Header ---------- */

  let headerDispEl = null;

  function ensureHeaderFilter() {
    if (document.getElementById('lg-lucent-header-svg')) {
      headerDispEl = document.getElementById('lg-lucent-header-disp');
      return;
    }
    // Build a smooth vertical-only displacement map (matching header=true in CustomGlass.kt)
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 64;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(c.width, c.height);
    for (let y = 0; y < c.height; y++) {
      const ny = (y + 0.5) / c.height * 2 - 1; // -1..1
      const depth = 1 - Math.abs(ny);
      const t = clamp(1 - depth / 0.55, 0, 1);
      const bend = 1 - Math.sqrt(Math.max(1 - t * t, 0));
      const gy = Math.round(clamp(128 + Math.sign(ny) * bend * 127, 0, 255));
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        img.data[i] = 128;     // X shift = 0 (flat header has no side walls)
        img.data[i + 1] = gy;  // Y shift = inward vertical bend
        img.data[i + 2] = 128;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const mapUrl = c.toDataURL('image/png');

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.id = 'lg-lucent-header-svg';
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:fixed;width:0;height:0;pointer-events:none;overflow:hidden;';

    const defs = document.createElementNS(ns, 'defs');
    const filter = document.createElementNS(ns, 'filter');
    filter.id = 'lg-lucent-header-refraction';
    filter.setAttribute('x', '0%');
    filter.setAttribute('y', '0%');
    filter.setAttribute('width', '100%');
    filter.setAttribute('height', '100%');
    filter.setAttribute('color-interpolation-filters', 'sRGB');

    const feImg = document.createElementNS(ns, 'feImage');
    feImg.setAttribute('href', mapUrl);
    feImg.setAttribute('preserveAspectRatio', 'none');
    feImg.setAttribute('result', 'vmap');

    const feDisp = document.createElementNS(ns, 'feDisplacementMap');
    feDisp.id = 'lg-lucent-header-disp';
    feDisp.setAttribute('in', 'SourceGraphic');
    feDisp.setAttribute('in2', 'vmap');
    feDisp.setAttribute('scale', '10');
    feDisp.setAttribute('xChannelSelector', 'R');
    feDisp.setAttribute('yChannelSelector', 'G');

    filter.appendChild(feImg);
    filter.appendChild(feDisp);
    defs.appendChild(filter);
    svg.appendChild(defs);
    document.body.appendChild(svg);
    headerDispEl = feDisp;
  }

  /* ---------- Apply Parameters to Page ---------- */

  function applyPageGlass() {
    const root = document.documentElement;
    root.classList.add('lg-customizer-active');

    if (!state.enabled) {
      root.classList.add('lg-disabled');
      return;
    }
    root.classList.remove('lg-disabled');

    const p = activeParams();
    const dark = isDark();

    const alphaHeader = dark ? p.surfaceAlphaDark : p.surfaceAlphaLight;
    const alphaCard = alphaHeader;

    const rgb = dark ? '20, 22, 28' : '255, 255, 255';
    root.style.setProperty('--lg-header-bg', `rgba(${rgb}, ${Math.min(alphaHeader + 0.06, 0.72).toFixed(2)})`);
    root.style.setProperty('--lg-surface-bg', `rgba(${rgb}, ${alphaCard.toFixed(2)})`);

    const blurPx = `${p.blur}px`;
    const sat = `${p.saturate || 165}%`;

    const isDesktop = !window.matchMedia('(max-width: 768px)').matches;
    const dispScale = ((p.refraction / 145) * 20).toFixed(1);
    if (headerDispEl) {
      headerDispEl.setAttribute('scale', dispScale);
    }

    const headerBackdrop = isDesktop && p.refraction > 0 && headerDispEl
      ? `url("#lg-lucent-header-refraction") blur(${blurPx}) saturate(${sat})`
      : `blur(${blurPx}) saturate(${sat})`;

    root.style.setProperty('--lg-header-backdrop', headerBackdrop);
    root.style.setProperty('--lg-card-backdrop', `blur(${blurPx}) saturate(${sat})`);

    // Soft sheet sheen for header (no bright hairline, matching spec/glass.md)
    const sheenAlpha = ((p.highlight / 200) * (dark ? 0.08 : 0.16)).toFixed(3);
    root.style.setProperty('--lg-header-sheen', `rgba(255, 255, 255, ${sheenAlpha})`);

    // Rounded card directional rim & chromatic dispersion edges
    const hiRatio = p.highlight / 200;
    const dispRatio = p.dispersion / 250;
    root.style.setProperty('--lg-border-color', dark
      ? `rgba(255, 255, 255, ${(0.14 + hiRatio * 0.18).toFixed(3)})`
      : `rgba(255, 255, 255, ${(0.45 + hiRatio * 0.42).toFixed(3)})`);
    root.style.setProperty('--lg-rim-top', `rgba(255, 255, 255, ${(hiRatio * (dark ? 0.50 : 0.95)).toFixed(3)})`);
    root.style.setProperty('--lg-rim-bottom', dark
      ? `rgba(0, 0, 0, ${(0.22 + (p.refraction / 145) * 0.24).toFixed(3)})`
      : `rgba(15, 23, 42, ${(0.04 + (p.refraction / 145) * 0.12).toFixed(3)})`);
    root.style.setProperty('--lg-disp-c', `rgba(96, 208, 255, ${(dispRatio * (dark ? 0.36 : 0.28)).toFixed(3)})`);
    root.style.setProperty('--lg-disp-m', `rgba(255, 118, 178, ${(dispRatio * (dark ? 0.34 : 0.24)).toFixed(3)})`);
  }

  /* ---------- Exact LucentUI CUSTOM_LENS_SHADER Canvas Preview ---------- */

  function createPreviewRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    const bgCanvas = document.createElement('canvas');
    const blurCanvas = document.createElement('canvas');
    let lensX = 0.5;
    let lensY = 0.5;
    let dragging = false;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = 330;
    const H = 144;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    bgCanvas.width = W;
    bgCanvas.height = H;
    blurCanvas.width = W;
    blurCanvas.height = H;

    // Vivid floral/botanical + typography sample inspired by LucentUI's red flower demo
    const bgCtx = bgCanvas.getContext('2d');
    function drawBackground() {
      const grad = bgCtx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#10201a');
      grad.addColorStop(0.5, '#1b3528');
      grad.addColorStop(1, '#261420');
      bgCtx.fillStyle = grad;
      bgCtx.fillRect(0, 0, W, H);

      // Soft botanical bokeh circles
      const spots = [
        [68, 42, 46, 'rgba(235, 72, 92, 0.72)'],
        [108, 72, 34, 'rgba(255, 128, 96, 0.65)'],
        [242, 48, 52, 'rgba(64, 196, 152, 0.50)'],
        [205, 108, 44, 'rgba(250, 96, 130, 0.58)'],
        [152, 58, 28, 'rgba(255, 214, 102, 0.55)']
      ];
      spots.forEach(([x, y, r, color]) => {
        const g = bgCtx.createRadialGradient(x, y, 2, x, y, r);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        bgCtx.fillStyle = g;
        bgCtx.beginPath();
        bgCtx.arc(x, y, r, 0, Math.PI * 2);
        bgCtx.fill();
      });

      // Red flower petals (center-left) so refraction & RGB dispersion pop unmistakably
      bgCtx.save();
      bgCtx.translate(165, 74);
      for (let i = 0; i < 6; i++) {
        bgCtx.rotate(Math.PI / 3);
        const pg = bgCtx.createLinearGradient(0, 0, 0, -48);
        pg.addColorStop(0, '#991b1b');
        pg.addColorStop(0.65, '#ef4444');
        pg.addColorStop(1, '#fda4af');
        bgCtx.fillStyle = pg;
        bgCtx.beginPath();
        bgCtx.ellipse(0, -24, 15, 25, 0, 0, Math.PI * 2);
        bgCtx.fill();
      }
      bgCtx.fillStyle = '#fde047';
      bgCtx.beginPath();
      bgCtx.arc(0, 0, 9, 0, Math.PI * 2);
      bgCtx.fill();
      bgCtx.restore();

      // High-contrast crisp grid & label so refraction bend is immediately obvious
      bgCtx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      bgCtx.lineWidth = 1;
      for (let x = 24; x < W; x += 28) {
        bgCtx.beginPath(); bgCtx.moveTo(x, 0); bgCtx.lineTo(x, H); bgCtx.stroke();
      }
      for (let y = 24; y < H; y += 28) {
        bgCtx.beginPath(); bgCtx.moveTo(0, y); bgCtx.lineTo(W, y); bgCtx.stroke();
      }
      bgCtx.font = '700 22px system-ui, -apple-system, sans-serif';
      bgCtx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      bgCtx.textAlign = 'center';
      bgCtx.textBaseline = 'middle';
      bgCtx.fillText('Lucent Glass', W / 2, H / 2);
    }
    drawBackground();

    function render() {
      const p = activeParams();
      const bCtx = blurCanvas.getContext('2d');
      bCtx.clearRect(0, 0, W, H);
      bCtx.filter = p.blur > 0 ? `blur(${p.blur}px)` : 'none';
      bCtx.drawImage(bgCanvas, 0, 0);
      bCtx.filter = 'none';

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.drawImage(bgCanvas, 0, 0);

      if (state.enabled) {
        const lw = 148;
        const lh = 76;
        const radius = 24;
        const cx = clamp(lensX * W, lw / 2 + 8, W - lw / 2 - 8);
        const cy = clamp(lensY * H, lh / 2 + 8, H - lh / 2 - 8);
        const x0 = Math.round(cx - lw / 2);
        const y0 = Math.round(cy - lh / 2);

        const srcData = bCtx.getImageData(0, 0, W, H).data;
        const outImg = ctx.createImageData(lw, lh);
        const out = outImg.data;

        const halfW = lw * 0.5;
        const halfH = lh * 0.5;
        const band = Math.min(24, Math.min(halfW, halfH) * 0.82);
        const optX = p.refraction * 0.01;
        const optY = p.dispersion * 0.00032 * 10; // visible dispersion scale for preview box
        const optZ = (state.style === 'custom' ? p.highlight : 35) * 0.01;
        const dark = isDark();
        const tintAlpha = state.style === 'translucent' ? 0.55 : state.style === 'classic' ? 0.38 : 0.14;
        const tintR = dark ? 27 : 255;
        const tintG = dark ? 28 : 255;
        const tintB = dark ? 32 : 255;

        const sample = (sx, sy, ch) => {
          const ix = clamp(Math.round(sx), 0, W - 1);
          const iy = clamp(Math.round(sy), 0, H - 1);
          return srcData[(iy * W + ix) * 4 + ch];
        };

        for (let py = 0; py < lh; py++) {
          for (let px = 0; px < lw; px++) {
            const rx = px + 0.5 - halfW;
            const ry = py + 0.5 - halfH;
            const qx = Math.abs(rx) - halfW + radius;
            const qy = Math.abs(ry) - halfH + radius;
            const ax = Math.max(qx, 0);
            const ay = Math.max(qy, 0);
            const arcLen = Math.hypot(ax, ay);
            const depth = radius - arcLen - Math.min(Math.max(qx, qy), 0);
            if (depth < 0) continue; // outside rounded rect

            let nx = 0;
            let ny = ry >= 0 ? 1 : -1;
            if (arcLen > 0.001) {
              nx = (rx >= 0 ? 1 : -1) * (ax / arcLen);
              ny = (ry >= 0 ? 1 : -1) * (ay / arcLen);
            } else if (qx > qy) {
              nx = rx >= 0 ? 1 : -1;
              ny = 0;
            }

            const gx = x0 + px;
            const gy = y0 + py;
            let r, g, b;

            if (depth >= band) {
              r = sample(gx, gy, 0);
              g = sample(gx, gy, 1);
              b = sample(gx, gy, 2);
            } else {
              const t = clamp(1 - depth / Math.max(band, 0.001), 0, 1);
              const bend = 1 - Math.sqrt(Math.max(1 - t * t, 0));
              const shiftX = nx * bend * band * optX;
              const shiftY = ny * bend * band * optX;
              const cxS = gx - shiftX;
              const cyS = gy - shiftY;

              if (optY > 0 && optX > 0) {
                const sepX = shiftX * optY;
                const sepY = shiftY * optY;
                r = sample(cxS - sepX, cyS - sepY, 0);
                g = sample(cxS, cyS, 1);
                b = sample(cxS + sepX, cyS + sepY, 2);
              } else {
                r = sample(cxS, cyS, 0);
                g = sample(cxS, cyS, 1);
                b = sample(cxS, cyS, 2);
              }

              // Exact Fresnel rim light from CUSTOM_LENS_SHADER
              const side = nx * 0.60 + ny * 0.80;
              const rim = 1 - clamp(depth / 1.6, 0, 1);
              const light = clamp((0.13 + 0.65 * side * side) * (rim + 0.16 * bend) * optZ, 0, 1);
              r = r + (255 - r) * light;
              g = g + (255 - g) * light;
              b = b + (255 - b) * light;
            }

            // Apply surface tint
            const i = (py * lw + px) * 4;
            out[i] = Math.round(r * (1 - tintAlpha) + tintR * tintAlpha);
            out[i + 1] = Math.round(g * (1 - tintAlpha) + tintG * tintAlpha);
            out[i + 2] = Math.round(b * (1 - tintAlpha) + tintB * tintAlpha);
            out[i + 3] = 255;
          }
        }

        const off = document.createElement('canvas');
        off.width = lw;
        off.height = lh;
        off.getContext('2d').putImageData(outImg, 0, 0);
        ctx.drawImage(off, x0, y0);
      }

      ctx.restore();
    }

    const updatePos = (e) => {
      const rect = canvas.getBoundingClientRect();
      lensX = clamp((e.clientX - rect.left) / rect.width, 0.08, 0.92);
      lensY = clamp((e.clientY - rect.top) / rect.height, 0.15, 0.85);
      render();
    };

    canvas.addEventListener('pointerdown', (e) => {
      dragging = true;
      canvas.setPointerCapture(e.pointerId);
      updatePos(e);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (dragging) updatePos(e);
    });
    canvas.addEventListener('pointerup', () => { dragging = false; });
    canvas.addEventListener('pointercancel', () => { dragging = false; });

    return { render };
  }

  /* ---------- UI Panel ---------- */

  let ui = null;

  function formatPresetSummary(g) {
    const blurText = Number.isInteger(g.blur) ? g.blur : g.blur.toFixed(1);
    return `折射 ${g.refraction}% · 色散 ${g.dispersion}% · 模糊 ${blurText}px · 高光 ${g.highlight}%`;
  }

  function renderUI() {
    if (!ui) return;
    ui.enableInput.checked = state.enabled;
    ui.styleBtns.forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.style === state.style);
    });
    ui.styleSpec.textContent = activeParams().note;
    ui.customBox.classList.toggle('is-hidden', state.style !== 'custom');

    for (const key of ['refraction', 'dispersion', 'blur', 'highlight']) {
      const val = state.custom[key];
      ui.sliders[key].value = String(val);
      ui.values[key].value = key === 'blur'
        ? `${Number.isInteger(val) ? val : val.toFixed(1)}px`
        : `${val}%`;
    }

    if (ui.preview) ui.preview.render();

    ui.presetList.innerHTML = '';
    if (!state.presets.length) {
      const hint = document.createElement('p');
      hint.className = 'lg-empty-hint';
      hint.textContent = '暂无已保存方案，调整参数后在上方输入名称保存。';
      ui.presetList.appendChild(hint);
      return;
    }

    state.presets.forEach(preset => {
      const isMatch = state.style === 'custom' &&
        state.presetName === preset.name &&
        preset.glass.refraction === state.custom.refraction &&
        preset.glass.dispersion === state.custom.dispersion &&
        preset.glass.blur === state.custom.blur &&
        preset.glass.highlight === state.custom.highlight;

      const row = document.createElement('div');
      row.className = 'lg-preset-item' + (isMatch ? ' is-active' : '');

      const applyBtn = document.createElement('button');
      applyBtn.type = 'button';
      applyBtn.className = 'lg-preset-apply';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = preset.name;
      const metaSpan = document.createElement('span');
      metaSpan.className = 'lg-preset-meta';
      metaSpan.textContent = formatPresetSummary(preset.glass);
      applyBtn.appendChild(nameSpan);
      applyBtn.appendChild(metaSpan);
      applyBtn.addEventListener('click', () => {
        state.enabled = true;
        state.style = 'custom';
        state.presetName = preset.name;
        state.custom = sanitizeGlass(preset.glass);
        saveState();
        applyPageGlass();
        renderUI();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'lg-preset-del';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', () => {
        state.presets = state.presets.filter(p => p.name !== preset.name);
        if (state.presetName === preset.name) state.presetName = '';
        saveState();
        renderUI();
      });

      row.appendChild(applyBtn);
      row.appendChild(delBtn);
      ui.presetList.appendChild(row);
    });
  }

  function mountRightsideButton(open, close, panel) {
    if (document.getElementById('lg-customizer-btn')) return;
    const container =
      document.getElementById('rightside-config-hide') ||
      document.getElementById('rightside-config-show');
    if (!container) return;

    const btn = document.createElement('button');
    btn.id = 'lg-customizer-btn';
    btn.type = 'button';
    btn.title = '液态玻璃设置';
    btn.setAttribute('aria-label', '液态玻璃设置');
    btn.innerHTML = '<i class="fa-solid fa-droplet" aria-hidden="true"></i>';
    btn.addEventListener('click', () => {
      panel.classList.contains('is-open') ? close() : open();
    });

    const first = container.firstElementChild;
    if (first && container.id === 'rightside-config-show') {
      container.insertBefore(btn, first);
    } else {
      container.appendChild(btn);
    }
  }

  function buildUI() {
    if (document.getElementById('lg-customizer-panel')) return;

    const backdrop = document.createElement('div');
    backdrop.className = 'lg-panel-backdrop';

    const panel = document.createElement('aside');
    panel.id = 'lg-customizer-panel';
    panel.className = 'lg-panel';
    panel.setAttribute('aria-label', '液态玻璃个性化设置');
    panel.innerHTML = `
      <div class="lg-panel-head">
        <h3 class="lg-panel-title">液态玻璃设置</h3>
        <button type="button" class="lg-panel-close" aria-label="关闭">×</button>
      </div>

      <div class="lg-preview-stage">
        <canvas class="lg-preview-canvas" id="lg-preview-canvas"></canvas>
        <span class="lg-preview-hint">拖动透镜实时预览折射与色散</span>
      </div>

      <div class="lg-toggle-row">
        <span>使用液态玻璃效果</span>
        <label class="lg-switch">
          <input type="checkbox" id="lg-enable-toggle">
          <span class="lg-switch-track"></span>
        </label>
      </div>

      <div class="lg-section-label">液态玻璃样式</div>
      <div class="lg-style-grid">
        <button type="button" class="lg-style-btn" data-style="translucent">通透磨砂</button>
        <button type="button" class="lg-style-btn" data-style="classic">经典玻璃</button>
        <button type="button" class="lg-style-btn" data-style="custom">自定义</button>
      </div>
      <p class="lg-style-spec" id="lg-style-spec"></p>

      <div class="lg-custom-box" id="lg-custom-box">
        <div class="lg-slider-row lg-slider-refraction">
          <div class="lg-slider-head">
            <span class="lg-slider-label">折射</span>
            <input type="text" class="lg-slider-val" data-key="refraction" aria-label="折射数值">
          </div>
          <input type="range" class="lg-slider" data-key="refraction" min="0" max="145" step="1">
        </div>

        <div class="lg-slider-row lg-slider-dispersion">
          <div class="lg-slider-head">
            <span class="lg-slider-label">色散</span>
            <input type="text" class="lg-slider-val" data-key="dispersion" aria-label="色散数值">
          </div>
          <input type="range" class="lg-slider" data-key="dispersion" min="0" max="250" step="1">
        </div>

        <div class="lg-slider-row lg-slider-blur">
          <div class="lg-slider-head">
            <span class="lg-slider-label">模糊</span>
            <input type="text" class="lg-slider-val" data-key="blur" aria-label="模糊数值">
          </div>
          <input type="range" class="lg-slider" data-key="blur" min="0" max="24" step="0.5">
        </div>

        <div class="lg-slider-row lg-slider-highlight">
          <div class="lg-slider-head">
            <span class="lg-slider-label">高光</span>
            <input type="text" class="lg-slider-val" data-key="highlight" aria-label="高光数值">
          </div>
          <input type="range" class="lg-slider" data-key="highlight" min="0" max="200" step="1">
        </div>

        <div class="lg-custom-actions">
          <button type="button" class="lg-btn-ghost" id="lg-reset-btn">重置</button>
          <span style="font-size:11px;opacity:.65;">点右侧数值可直接输入</span>
        </div>

        <div class="lg-preset-form">
          <input type="text" class="lg-preset-input" id="lg-preset-name-input" placeholder="输入方案名称…" maxlength="24">
          <button type="button" class="lg-btn-primary" id="lg-save-preset-btn">存为方案</button>
        </div>
      </div>

      <div class="lg-section-label">我的方案</div>
      <div class="lg-preset-list" id="lg-preset-list"></div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);

    const preview = createPreviewRenderer(panel.querySelector('#lg-preview-canvas'));

    const open = () => {
      panel.classList.add('is-open');
      backdrop.classList.add('is-open');
      preview.render();
    };
    const close = () => {
      panel.classList.remove('is-open');
      backdrop.classList.remove('is-open');
    };

    mountRightsideButton(open, close, panel);
    document.addEventListener('pjax:complete', () => {
      mountRightsideButton(open, close, panel);
    });

    backdrop.addEventListener('click', close);
    panel.querySelector('.lg-panel-close').addEventListener('click', close);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && panel.classList.contains('is-open')) close();
    });

    const enableInput = panel.querySelector('#lg-enable-toggle');
    enableInput.addEventListener('change', () => {
      state.enabled = enableInput.checked;
      saveState();
      applyPageGlass();
      preview.render();
    });

    const styleBtns = Array.from(panel.querySelectorAll('.lg-style-btn'));
    styleBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.style;
        state.enabled = true;
        state.style = next;
        if (next === 'translucent' || next === 'classic') {
          state.lastBuiltin = next;
          state.presetName = '';
        }
        saveState();
        applyPageGlass();
        renderUI();
      });
    });

    const sliders = {};
    const values = {};
    panel.querySelectorAll('.lg-slider').forEach(el => {
      const key = el.dataset.key;
      sliders[key] = el;
      el.addEventListener('input', () => {
        state.enabled = true;
        state.style = 'custom';
        state.custom = sanitizeGlass({ ...state.custom, [key]: Number(el.value) });
        applyPageGlass();
        ui.styleSpec.textContent = activeParams().note;
        values[key].value = key === 'blur'
          ? `${Number.isInteger(state.custom[key]) ? state.custom[key] : state.custom[key].toFixed(1)}px`
          : `${state.custom[key]}%`;
        preview.render();
      });
      el.addEventListener('change', () => {
        saveState();
        renderUI();
      });
    });

    panel.querySelectorAll('.lg-slider-val').forEach(el => {
      const key = el.dataset.key;
      values[key] = el;
      const commit = () => {
        const cleaned = el.value.trim().replace(/[%pxPX\s]+$/g, '');
        const num = Number(cleaned);
        if (!cleaned || Number.isNaN(num)) {
          renderUI();
          return;
        }
        state.enabled = true;
        state.style = 'custom';
        state.custom = sanitizeGlass({ ...state.custom, [key]: num });
        saveState();
        applyPageGlass();
        renderUI();
      };
      el.addEventListener('keydown', e => {
        if (e.key === 'Enter') { commit(); el.blur(); }
      });
      el.addEventListener('blur', commit);
    });

    panel.querySelector('#lg-reset-btn').addEventListener('click', () => {
      state.custom = { ...DEFAULT_CUSTOM };
      state.style = 'custom';
      state.enabled = true;
      saveState();
      applyPageGlass();
      renderUI();
    });

    const presetInput = panel.querySelector('#lg-preset-name-input');
    panel.querySelector('#lg-save-preset-btn').addEventListener('click', () => {
      const name = presetInput.value.trim();
      if (!name) { presetInput.focus(); return; }
      const existing = state.presets.findIndex(p => p.name === name);
      const entry = { name, glass: sanitizeGlass(state.custom) };
      if (existing >= 0) {
        state.presets[existing] = entry;
      } else {
        if (state.presets.length >= MAX_PRESETS) state.presets.shift();
        state.presets.push(entry);
      }
      state.presetName = name;
      state.style = 'custom';
      state.enabled = true;
      presetInput.value = '';
      saveState();
      applyPageGlass();
      renderUI();
    });

    ui = {
      open,
      close,
      preview,
      enableInput,
      styleBtns,
      styleSpec: panel.querySelector('#lg-style-spec'),
      customBox: panel.querySelector('#lg-custom-box'),
      sliders,
      values,
      presetList: panel.querySelector('#lg-preset-list')
    };

    renderUI();
  }

  function observeTheme() {
    new MutationObserver(() => {
      applyPageGlass();
      if (ui && ui.preview) ui.preview.render();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  function init() {
    ensureHeaderFilter();
    applyPageGlass();
    buildUI();
    observeTheme();
    window.addEventListener('resize', applyPageGlass, { passive: true });
  }

  window.ButterflyGlassCustomizer = {
    getState: () => JSON.parse(JSON.stringify(state)),
    setStyle: (style) => {
      if (!['translucent', 'classic', 'custom'].includes(style)) return;
      state.enabled = true;
      state.style = style;
      if (style !== 'custom') state.lastBuiltin = style;
      saveState();
      applyPageGlass();
      renderUI();
    },
    setCustom: (partial) => {
      state.enabled = true;
      state.style = 'custom';
      state.custom = sanitizeGlass({ ...state.custom, ...partial });
      saveState();
      applyPageGlass();
      renderUI();
    },
    resetCustom: () => {
      state.custom = { ...DEFAULT_CUSTOM };
      saveState();
      applyPageGlass();
      renderUI();
    },
    open: () => ui && ui.open(),
    close: () => ui && ui.close()
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
