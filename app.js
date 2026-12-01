/* ColorLoom · 配色实验室 — 主逻辑
 * 纯前端：色彩空间转换 + 调和规则生成 + WCAG 对比度 + 导出 + localStorage 收藏
 */
(function () {
  'use strict';

  var STORE_KEY = 'colorloom.saved.v1';
  var HARMONY = {
    analogous:     [-30, -15, 0, 15, 30],
    complementary: [0, 18, 180, 198, 210],
    triadic:       [0, 120, 240, 120, 240],
    monochrome:    [0, 0, 0, 0, 0]
  };

  var state = {
    base: { h: 222, s: 100, l: 65 },
    harmony: 'analogous',
    spread: 0.62,
    sat: 62,
    colors: [],
    selected: 2,
    format: 'css',
    generated: 0
  };

  /* ---------------- 色彩工具 ---------------- */

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = clamp(s, 0, 100) / 100;
    l = clamp(l, 0, 100) / 100;
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var hp = h / 60;
    var x = c * (1 - Math.abs((hp % 2) - 1));
    var r = 0, g = 0, b = 0;
    if (hp < 1) { r = c; g = x; }
    else if (hp < 2) { r = x; g = c; }
    else if (hp < 3) { g = c; b = x; }
    else if (hp < 4) { g = x; b = c; }
    else if (hp < 5) { r = x; b = c; }
    else { r = c; b = x; }
    var m = l - c / 2;
    return [
      Math.round((r + m) * 255),
      Math.round((g + m) * 255),
      Math.round((b + m) * 255)
    ];
  }

  function rgbToHex(rgb) {
    return '#' + rgb.map(function (v) {
      var s = v.toString(16).toUpperCase();
      return s.length === 1 ? '0' + s : s;
    }).join('');
  }

  function hslToHex(h, s, l) {
    return rgbToHex(hslToRgb(h, s, l));
  }

  function hexToRgb(hex) {
    var v = String(hex).replace('#', '').trim();
    if (v.length === 3) {
      v = v[0] + v[0] + v[1] + v[1] + v[2] + v[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(v)) return null;
    return [
      parseInt(v.slice(0, 2), 16),
      parseInt(v.slice(2, 4), 16),
      parseInt(v.slice(4, 6), 16)
    ];
  }

  function rgbToHsl(rgb) {
    var r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var l = (max + min) / 2;
    var d = max - min;
    var h = 0, s = 0;
    if (d !== 0) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    return { h: (h + 360) % 360, s: s * 100, l: l * 100 };
  }

  function luminance(rgb) {
    var a = rgb.map(function (v) {
      var c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }

  function contrastRatio(rgb1, rgb2) {
    var l1 = luminance(rgb1) + 0.05;
    var l2 = luminance(rgb2) + 0.05;
    return l1 > l2 ? l1 / l2 : l2 / l1;
  }

  var WHITE = [255, 255, 255];
  var BLACK = [0, 0, 0];
  var INK = [12, 15, 23];

  function readableOn(rgb) {
    return contrastRatio(rgb, WHITE) >= contrastRatio(rgb, INK) ? '#FFFFFF' : '#0C0F17';
  }

  /* ---------------- 生成 ---------------- */

  function positionWeights() {
    return [-1, -0.55, 0, 0.55, 1];
  }

  function buildPalette() {
    var offsets = HARMONY[state.harmony];
    var weights = positionWeights();
    var delta = state.spread * 46;
    var next = [];

    for (var i = 0; i < 5; i++) {
      var locked = state.colors[i] && state.colors[i].locked;
      if (locked) {
        next.push(state.colors[i]);
        continue;
      }
      var hue = state.base.h + offsets[i];
      var light = clamp(state.base.l + weights[i] * delta, 14, 93);
      // 首尾两档略降饱和，避免整体过艳
      var sat = clamp(state.sat * (i === 0 || i === 4 ? 0.82 : 1), 0, 96);
      next.push({
        h: ((hue % 360) + 360) % 360,
        s: sat,
        l: light,
        hex: hslToHex(hue, sat, light),
        locked: false
      });
    }
    state.colors = next;
    state.generated += 1;
  }

  function randomBase() {
    return {
      h: Math.random() * 360,
      s: 42 + Math.random() * 46,
      l: 46 + Math.random() * 22
    };
  }

  /* ---------------- 渲染 ---------------- */

  var el = {};

  function initRefs() {
    el.baseColor = document.getElementById('baseColor');
    el.baseHex = document.getElementById('baseHex');
    el.spread = document.getElementById('spread');
    el.spreadVal = document.getElementById('spreadVal');
    el.sat = document.getElementById('sat');
    el.satVal = document.getElementById('satVal');
    el.swatches = document.getElementById('swatches');
    el.contrastGrid = document.getElementById('contrastGrid');
    el.exportCode = document.getElementById('exportCode');
    el.savedList = document.getElementById('savedList');
    el.statPalettes = document.getElementById('statPalettes');
    el.statGenerated = document.getElementById('statGenerated');
    el.toast = document.getElementById('toast');
  }

  function renderSwatches() {
    el.swatches.innerHTML = '';
    state.colors.forEach(function (c, i) {
      var rgb = hexToRgb(c.hex);
      var ink = readableOn(rgb);
      var card = document.createElement('button');
      card.className = 'swatch' + (i === state.selected ? ' is-selected' : '');
      card.style.background = c.hex;
      card.style.color = ink;
      card.setAttribute('data-index', String(i));
      card.title = c.hex + ' · 点击复制';

      var meta = document.createElement('div');
      meta.className = 'swatch-meta';

      var left = document.createElement('div');
      var hex = document.createElement('span');
      hex.className = 'swatch-hex';
      hex.textContent = c.hex;
      var info = document.createElement('span');
      info.className = 'swatch-rgb';
      info.textContent = rgb[0] + ', ' + rgb[1] + ', ' + rgb[2];
      left.appendChild(hex);
      left.appendChild(info);

      var lock = document.createElement('button');
      lock.className = 'lock' + (c.locked ? ' is-locked' : '');
      lock.innerHTML = c.locked
        ? '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
        : '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.4-2"/></svg>';
      lock.setAttribute('aria-label', c.locked ? '解锁色卡' : '锁定色卡');
      lock.addEventListener('click', function (ev) {
        ev.stopPropagation();
        state.colors[i].locked = !state.colors[i].locked;
        renderSwatches();
        toast(state.colors[i].locked ? '已锁定 ' + c.hex : '已解锁 ' + c.hex);
      });

      meta.appendChild(left);
      meta.appendChild(lock);
      card.appendChild(meta);

      card.addEventListener('click', function () {
        state.selected = i;
        renderSwatches();
        renderContrast();
        copy(c.hex, '已复制 ' + c.hex);
      });

      el.swatches.appendChild(card);
    });
  }

  function renderContrast() {
    el.contrastGrid.innerHTML = '';
    state.colors.forEach(function (c, i) {
      var rgb = hexToRgb(c.hex);
      var ratio = contrastRatio(rgb, WHITE);
      var ink = readableOn(rgb);
      var pass = ratio >= 4.5;

      var card = document.createElement('div');
      card.className = 'contrast-card';

      var sample = document.createElement('div');
      sample.className = 'contrast-sample';
      sample.style.background = c.hex;
      sample.style.color = ink;
      var strong = document.createElement('strong');
      strong.textContent = '视觉层级 ' + (i + 1);
      sample.appendChild(strong);
      sample.appendChild(document.createTextNode('示例正文 colorloom 0123'));

      var body = document.createElement('div');
      body.className = 'contrast-body';
      var label = document.createElement('span');
      label.textContent = 'vs 白底 ' + ratio.toFixed(2) + ':1';
      var badge = document.createElement('span');
      badge.className = 'badge ' + (pass ? 'pass' : 'fail');
      badge.textContent = pass ? (ratio >= 7 ? 'AAA' : 'AA') : '不足';
      body.appendChild(label);
      body.appendChild(badge);

      card.appendChild(sample);
      card.appendChild(body);
      el.contrastGrid.appendChild(card);
    });
  }

  function renderExport() {
    var hexes = state.colors.map(function (c) { return c.hex; });
    var out = '';
    if (state.format === 'css') {
      out = ':root {\n';
      hexes.forEach(function (h, i) {
        out += '  --loom-' + (i + 1) + ': ' + h + ';\n';
      });
      out += '}';
    } else if (state.format === 'json') {
      out = JSON.stringify({
        name: 'ColorLoom palette',
        harmony: state.harmony,
        colors: hexes
      }, null, 2);
    } else {
      out = 'theme: {\n  extend: {\n    colors: {\n';
      hexes.forEach(function (h, i) {
        out += "      loom" + (i + 1) + ": '" + h + "',\n";
      });
      out += '    },\n  },\n}';
    }
    el.exportCode.textContent = out;
  }

  function readSaved() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function writeSaved(list) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(list.slice(0, 12)));
    } catch (e) { /* 隐私模式下静默失败 */ }
  }

  function renderSaved() {
    var list = readSaved();
    el.statPalettes.textContent = String(list.length);
    canExport(list);
    if (!list.length) {
      el.savedList.innerHTML = '<p class="empty">还没有收藏。生成一组喜欢的配色后点「保存这组」。</p>';
      return;
    }
    el.savedList.innerHTML = '';
    list.forEach(function (item) {
      var box = document.createElement('div');
      box.className = 'saved-item';

      var bars = document.createElement('div');
      bars.className = 'saved-bars';
      item.colors.forEach(function (h) {
        var i = document.createElement('i');
        i.style.background = h;
        bars.appendChild(i);
      });

      var foot = document.createElement('div');
      foot.className = 'saved-foot';
      var label = document.createElement('span');
      label.textContent = item.label || item.colors.join(' ');
      var del = document.createElement('button');
      del.className = 'saved-del';
      del.textContent = '移除';
      del.addEventListener('click', function () {
        var now = readSaved().filter(function (x) { return x.id !== item.id; });
        writeSaved(now);
        renderSaved();
        toast('已移除');
      });
      foot.appendChild(label);
      foot.appendChild(del);

      bars.addEventListener('click', function () {
        state.colors = item.colors.map(function (h) {
          var hsl = rgbToHsl(hexToRgb(h));
          return { h: hsl.h, s: hsl.s, l: hsl.l, hex: h, locked: false };
        });
        state.generated += 1;
        el.statGenerated.textContent = String(state.generated);
        renderSwatches();
        renderContrast();
        renderExport();
        toast('已载入收藏配色');
      });

      box.appendChild(bars);
      box.appendChild(foot);
      el.savedList.appendChild(box);
    });
  }

  function canExport() { /* 占位：导出始终可用 */ }

  function saveCurrent() {
    var list = readSaved();
    var colors = state.colors.map(function (c) { return c.hex; });
    var exists = list.some(function (x) { return x.colors.join() === colors.join(); });
    if (exists) {
      toast('这组配色已在收藏夹里');
      return;
    }
    list.unshift({
      id: 'p' + Date.now(),
      colors: colors,
      harmony: state.harmony,
      label: state.harmony + ' · ' + colors[2]
    });
    writeSaved(list);
    renderSaved();
    toast('已保存到收藏夹');
  }

  /* ---------------- 交互 ---------------- */

  var toastTimer = null;

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toast.classList.remove('is-on');
    }, 1600);
  }

  function copy(text, msg) {
    var done = function () { toast(msg || ('已复制 ' + text)); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* 忽略 */ }
    document.body.removeChild(ta);
    done();
  }

  function syncControls() {
    var hex = hslToHex(state.base.h, state.base.s, state.base.l);
    el.baseColor.value = hex.toLowerCase();
    el.baseHex.value = hex;
    el.spread.value = String(state.spread);
    el.spreadVal.textContent = state.spread.toFixed(2);
    el.sat.value = String(state.sat);
    el.satVal.textContent = state.sat + '%';
    Array.prototype.forEach.call(document.querySelectorAll('.seg'), function (b) {
      var on = b.getAttribute('data-harmony') === state.harmony;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-format') === state.format);
    });
  }

  function regenerate() {
    buildPalette();
    el.statGenerated.textContent = String(state.generated);
    renderSwatches();
    renderContrast();
    renderExport();
  }

  function applyHex(hex) {
    var rgb = hexToRgb(hex);
    if (!rgb) return false;
    state.base = rgbToHsl(rgb);
    syncControls();
    regenerate();
    return true;
  }

  function bind() {
    el.baseColor.addEventListener('input', function () {
      applyHex(el.baseColor.value);
    });

    el.baseHex.addEventListener('change', function () {
      if (!applyHex(el.baseHex.value)) {
        toast('十六进制格式不正确');
        syncControls();
      }
    });

    el.spread.addEventListener('input', function () {
      state.spread = parseFloat(el.spread.value);
      el.spreadVal.textContent = state.spread.toFixed(2);
      regenerate();
    });

    el.sat.addEventListener('input', function () {
      state.sat = parseInt(el.sat.value, 10);
      el.satVal.textContent = state.sat + '%';
      regenerate();
    });

    Array.prototype.forEach.call(document.querySelectorAll('.seg'), function (b) {
      b.addEventListener('click', function () {
        state.harmony = b.getAttribute('data-harmony');
        syncControls();
        regenerate();
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.addEventListener('click', function () {
        state.format = b.getAttribute('data-format');
        syncControls();
        renderExport();
      });
    });

    document.getElementById('btnGenerate').addEventListener('click', function () {
      state.base = randomBase();
      state.colors.forEach(function (c) { c.locked = c.locked; });
      syncControls();
      regenerate();
    });

    document.getElementById('btnSave').addEventListener('click', saveCurrent);

    document.getElementById('btnCopyCode').addEventListener('click', function () {
      copy(el.exportCode.textContent, '代码已复制');
    });

    document.addEventListener('keydown', function (ev) {
      var tag = (ev.target && ev.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (ev.code === 'Space') {
        ev.preventDefault();
        state.base = randomBase();
        syncControls();
        regenerate();
      }
    });
  }

  function boot() {
    initRefs();
    bind();
    state.base = randomBase();
    syncControls();
    buildPalette();
    // 默认造两组历史收藏，让首屏不空
    if (!readSaved().length) {
      writeSaved([
        { id: 'seed1', colors: ['#2B3A67', '#496A81', '#66999B', '#B3AF8F', '#EDE7D9'], harmony: 'analogous', label: 'analogous · #66999B' },
        { id: 'seed2', colors: ['#1B1B2F', '#162447', '#1F4068', '#1B6CA8', '#43A5C4'], harmony: 'monochrome', label: 'monochrome · #1F4068' }
      ]);
    }
    el.statGenerated.textContent = String(state.generated);
    renderSwatches();
    renderContrast();
    renderExport();
    renderSaved();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
