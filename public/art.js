/* Binder Planner — drawings of the real objects, made from data.
   Binders are drawn open, top-down, the way they sit on the desk; a box is drawn from above with its dividers.
   Sprites come from the existing atlas; everything around them is drawn here. */
(function () {
  'use strict';
  const T = 96, COLS = 32, AW = 3072, AH = 3168;
  let uid = 0;

  /* ---------- colour ---------- */
  const hex = h => { h = h.replace('#', ''); if (h.length === 3) h = h.replace(/./g, c => c + c); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) };
  const toHex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const A = hex(a), B = hex(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)) };
  const shade = (c, t) => t < 0 ? mix(c, '#000000', -t) : mix(c, '#ffffff', t);
  const lum = c => { const [r, g, b] = hex(c).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }); return .2126 * r + .7152 * g + .0722 * b };

  // gold means special and green means placed, so nothing else may look like them
  const GOLD = '#F2B705', GREEN = '#2E9E5B';
  function rgbHsl([r, g, b]) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60 } return [h, s, l] }
  function hslHex(h, s, l) { const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); return toHex([f(0) * 255, f(8) * 255, f(4) * 255]) }
  // a page colour taken from a sprite, moved out of the gold and green hue bands
  function safeTint(c) {
    let [h, s, l] = rgbHsl(hex(c));
    if (s < .18) return hslHex(250, .12, Math.min(.78, Math.max(.32, l)));     // greys: a cool slate
    if (h >= 36 && h < 62) h = h < 49 ? 24 : 330 + 0 * h;                        // gold band → orange, or berry for lemon-yellows
    if (h >= 330 && s > 0 && l > .5 && hex(c)[1] > hex(c)[2]) h = 330;
    if (h >= 62 && h < 168) h = h < 115 ? 190 : 190;                            // green band → teal-blue
    return hslHex(h, Math.min(.78, Math.max(.45, s)), Math.min(.6, Math.max(.42, l)));
  }

  /* ---------- pieces ---------- */
  const sprite = (sp, x, y, w) => sp ? `<svg x="${x}" y="${y}" width="${w}" height="${w}" viewBox="${((sp - 1) % COLS) * T} ${Math.floor((sp - 1) / COLS) * T} ${T} ${T}"><image href="sprites.webp" width="${AW}" height="${AH}" style="image-rendering:pixelated"/></svg>` : '';

  // a card face: white frame, art window tinted from the sprite, two text bars; special cards get a foil frame
  function card(x, y, w, h, s, ctx) {
    const r = Math.max(2, w * .07), id = 'f' + (++uid);
    const tint = s.tint ? mix(safeTint(s.tint), '#ffffff', .58) : '#e9e6f0';
    const frame = s.special ? `url(#${id})` : s.vintage ? '#f7f1e3' : '#ffffff';
    const wx = x + w * .08, wy = y + h * .08, ww = w * .84, wh = h * .56;
    let o = '';
    if (s.special) o += `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFE27A"/><stop offset=".45" stop-color="${GOLD}"/><stop offset="1" stop-color="#C98F00"/></linearGradient></defs>`;
    o += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${frame}"/>`;
    o += `<rect x="${wx}" y="${wy}" width="${ww}" height="${wh}" rx="${r * .6}" fill="${s.special ? mix(tint, '#fff6d6', .4) : tint}"/>`;
    const sw = ww * 1.6;                                     // the Pokémon pops slightly out of its window
    o += sprite(s.sp, x + (w - sw) / 2, wy + (wh - sw) / 2 - wh * .02, sw);
    if (s.name && w > 110) {
      const fs = w * .085, tc = s.special ? '#5c4100' : '#2b2430';
      o += `<text x="${wx}" y="${wy + wh + h * .12}" font-family="Outfit,system-ui" font-weight="800" font-size="${fs}" fill="${tc}" letter-spacing="-.02em">${s.name}</text>`;
      o += `<text x="${wx + ww}" y="${wy + wh + h * .12}" text-anchor="end" font-family="Outfit,system-ui" font-weight="700" font-size="${fs * .72}" fill="${tc}" opacity=".6">${s.num || ''}</text>`;
      o += `<rect x="${wx}" y="${wy + wh + h * .19}" width="${ww}" height="${h * .085}" rx="${h * .02}" fill="${s.special ? '#fff3c4' : '#f1eef4'}"/><rect x="${wx}" y="${wy + wh + h * .3}" width="${ww * .6}" height="${h * .03}" rx="2" fill="${s.special ? '#8a6200' : '#d9d5df'}" opacity=".5"/>`;
    } else if (w > 30) { o += `<rect x="${wx}" y="${wy + wh + h * .08}" width="${ww * .72}" height="${Math.max(1.6, h * .045)}" rx="1" fill="${s.special ? '#8a6200' : '#d9d5df'}" opacity=".55"/><rect x="${wx}" y="${wy + wh + h * .18}" width="${ww * .5}" height="${Math.max(1.6, h * .045)}" rx="1" fill="${s.special ? '#8a6200' : '#d9d5df'}" opacity=".4"/>` }
    if (s.rh && !s.special) { const pid = 'r' + uid; o += `<defs><pattern id="${pid}" width="${w * .09}" height="${w * .09}" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="${w * .03}" height="${w * .09}" fill="#c9d8ff" opacity=".55"/></pattern></defs><path fill-rule="evenodd" d="M${x} ${y + r}a${r} ${r} 0 0 1 ${r} ${-r}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}z M${wx} ${wy}h${ww}v${wh}h${-ww}z" fill="url(#${pid})"/>` }
    if (s.special) o += `<path d="M${x + w * .15} ${y + h} L${x + w * .55} ${y} L${x + w * .78} ${y} L${x + w * .38} ${y + h}Z" fill="#fff" opacity=".28"/>`;
    return o;
  }

  // a clear sleeve pocket on a page: an empty one shows the sleeve; a filled one shows the card through it
  function pocket(x, y, w, h, s, opt) {
    const r = Math.max(2, w * .06);
    let o = '';
    if (opt.toploader) {
      // rigid top loader: thick clear wall and a thumb notch at the top
      const t = Math.max(2.5, w * .06);
      o += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${s ? '#ffffff' : opt.pocketFill}" opacity="${s ? .7 : 1}" stroke="${opt.line}" stroke-width="1"/>`;
      if (s) o += card(x + t, y + t, w - 2 * t, h - 2 * t, s, opt);
      o += `<path d="M${x + w * .38} ${y} a${w * .12} ${w * .09} 0 0 0 ${w * .24} 0" fill="${opt.page}"/>`;
      o += `<path d="M${x + w * .08} ${y + h * .96} L${x + w * .48} ${y + h * .04} L${x + w * .62} ${y + h * .04} L${x + w * .22} ${y + h * .96}Z" fill="#fff" opacity="${s ? .16 : .45}"/>`;
    } else {
      o += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${opt.pocketFill}" stroke="${opt.line}" stroke-width=".8"/>`;
      if (s) o += card(x + w * .04, y + h * .03, w * .92, h * .94, s, opt);
      o += `<rect x="${x}" y="${y}" width="${w}" height="${Math.max(1.5, h * .035)}" rx="${r * .5}" fill="${opt.line}" opacity=".7"/>`;
      o += `<path d="M${x + w * .1} ${y + h} L${x + w * .55} ${y} L${x + w * .66} ${y} L${x + w * .21} ${y + h}Z" fill="#fff" opacity="${s ? .14 : .5}"/>`;
    }
    return o;
  }

  /* ---------- objects ---------- */
  const KINDS = {
    dex16: { cols: 4, rows: 4, toploader: false, pad: 9, gap: 5, extra: 'zip' },
    dex12: { cols: 3, rows: 4, toploader: false, pad: 10, gap: 6, extra: 'zip' },
    folder9: { cols: 3, rows: 3, toploader: true, pad: 11, gap: 7, extra: 'handle' },
    show4: { cols: 2, rows: 2, toploader: true, pad: 12, gap: 9, extra: 'strap' },
  };
  const slotsOf = kind => { const k = KINDS[kind]; return k ? k.cols * k.rows * 2 : 0 };

  // an open binder from above. color = the binder's own colour; slots = cards across the visible spread
  // color = the tile behind it; cover = the binder's real colour; border = 'rainbow' for a multicolour edge
  function binder(kind, { color, cover: coverIn, border = '', slots = [], dark = false, target = -1 }) {
    const k = KINDS[kind], W = 480, H = 340;
    const cover = coverIn || shade(color, lum(color) > .35 ? -.55 : -.42), light = lum(cover) > .6, coverHi = light ? shade(cover, -.14) : shade(cover, .16);
    const shadow = lum(color) < .05 ? shade(color, -.55) : shade(color, light ? -.12 : -.22);
    const page = dark ? '#ECE8E2' : '#F7F4EF', line = '#DCD5CB', pocketFill = '#EFEAE3';
    const opt = { page, line, pocketFill, toploader: k.toploader };
    const cx = 22, cy = 20, cw = 436, ch = 300, px = 38, py = 36, pw = 193, ph = 268, gapMid = 18;
    let o = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" class="art">`;
    o += `<rect x="${cx + 9}" y="${cy + 12}" width="${cw}" height="${ch}" rx="24" fill="${shadow}"/>`;          // flat shadow
    o += `<rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" rx="24" fill="${cover}"/>`;
    if (border === 'rainbow') { const g = 'rb' + (++uid); o += `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E5484D"/><stop offset=".2" stop-color="#F08A3C"/><stop offset=".4" stop-color="#E6C84A"/><stop offset=".6" stop-color="#4FB27A"/><stop offset=".8" stop-color="#3E7BE0"/><stop offset="1" stop-color="#8E5BD8"/></linearGradient></defs><rect x="${cx + 3}" y="${cy + 3}" width="${cw - 6}" height="${ch - 6}" rx="21" fill="none" stroke="url(#${g})" stroke-width="6"/>` }
    if (light) o += `<rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" rx="24" fill="none" stroke="${shade(color, -.16)}" stroke-width="1.5"/>`;
    if (k.extra === 'zip') {
      o += `<rect x="${cx + 7}" y="${cy + 7}" width="${cw - 14}" height="${ch - 14}" rx="18" fill="none" stroke="${coverHi}" stroke-width="3" stroke-dasharray="2 3"/>`;
      o += `<rect x="${cx + cw - 30}" y="${cy - 6}" width="22" height="14" rx="5" fill="${shade(cover, .3)}"/>`;
    }
    if (k.extra === 'handle') o += `<path d="M${W / 2 - 46} ${cy + 2} q0 -22 18 -22 h56 q18 0 18 22" fill="none" stroke="${cover}" stroke-width="9" stroke-linecap="round"/>`;
    o += `<rect x="${W / 2 - 7}" y="${cy + 10}" width="14" height="${ch - 20}" rx="7" fill="${light ? shade(cover, -.1) : shade(cover, -.25)}"/>`;      // spine
    for (let side = 0; side < 2; side++) {
      const x0 = side ? W / 2 + gapMid / 2 : px, pwx = side ? W - px - x0 : W / 2 - gapMid / 2 - px;
      o += `<rect x="${x0}" y="${py}" width="${pwx}" height="${ph}" rx="10" fill="${page}"/>`;
      const iw = (pwx - 2 * k.pad - (k.cols - 1) * k.gap) / k.cols, ih = (ph - 2 * k.pad - (k.rows - 1) * k.gap) / k.rows;
      for (let r = 0; r < k.rows; r++) for (let c = 0; c < k.cols; c++) {
        const i = side * k.cols * k.rows + r * k.cols + c;
        const X = x0 + k.pad + c * (iw + k.gap), Y = py + k.pad + r * (ih + k.gap);
        o += pocket(X, Y, iw, ih, slots[i] || null, opt);
        if (i === target) o += `<rect class="art-target" x="${X - 4}" y="${Y - 4}" width="${iw + 8}" height="${ih + 8}" rx="${iw * .12}" fill="none" stroke="#1b1720" stroke-width="4"/><rect x="${X - 1}" y="${Y - 1}" width="${iw + 2}" height="${ih + 2}" rx="${iw * .09}" fill="none" stroke="#fff" stroke-width="2.5"/>`;
      }
    }
    if (k.extra === 'strap') o += `<rect x="${cx + cw - 16}" y="${H / 2 - 34}" width="26" height="68" rx="10" fill="${shade(cover, -.15)}"/><circle cx="${cx + cw - 3}" cy="${H / 2}" r="5" fill="${shade(cover, .35)}"/>`;
    return o + '</svg>';
  }

  // a cardboard set box from above: four columns, a divider per set, cards packed behind each divider
  function box({ color = '#D8BD9A', sets = [], label = '' }) {
    const W = 480, H = 340, kraft = '#BFA083', wall = '#D2B795', floor = '#A3876A', edge = '#7E6650';
    let o = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" class="art">`;
    o += `<g transform="rotate(-6 404 46)"><rect x="318" y="8" width="168" height="74" rx="8" fill="${shade(color, -.16)}"/><rect x="312" y="2" width="168" height="74" rx="8" fill="${wall}"/><rect x="322" y="12" width="148" height="54" rx="5" fill="${kraft}"/><text x="396" y="47" text-anchor="middle" font-family="Outfit,system-ui" font-weight="800" font-size="20" fill="${edge}" letter-spacing=".04em">${label}</text></g>`;
    const X = 26, Y = 60, BW = 424, BH = 264, n = 4, wallT = 12, sep = 7;
    o += `<rect x="${X + 10}" y="${Y + 12}" width="${BW}" height="${BH}" rx="12" fill="${shade(color, -.16)}"/>`;
    o += `<rect x="${X}" y="${Y}" width="${BW}" height="${BH}" rx="12" fill="${wall}"/>`;
    const rh = (BH - 2 * wallT - (n - 1) * sep) / n, x0 = X + wallT, len = BW - 2 * wallT;
    const rows = Array.from({ length: n }, (_, i) => ({ y: Y + wallT + i * (rh + sep), h: rh }));
    for (const r of rows) o += `<rect x="${x0}" y="${r.y}" width="${len}" height="${r.h}" rx="5" fill="${floor}"/>`;
    // sets run end to end through the columns, in proportion to their size
    const total = sets.reduce((a, s) => a + (s.size || 1), 0) || 1, cap = n * len - 8 * sets.length;
    let at = 4;
    for (const s of sets) {
      let rest = Math.max(30, (s.size || 1) / total * cap), first = true; const f = Math.max(0, Math.min(1, s.fill));
      let filled = rest * f;
      while (rest > .5) {
        const ri = Math.floor(at / len); if (ri >= n) break;
        const rx = at - ri * len, can = Math.min(rest, len - rx - 3), row = rows[ri];
        if (can < 6) { at = (ri + 1) * len + 3; continue }
        if (first) {
          o += `<rect x="${x0 + rx}" y="${row.y + 3}" width="4" height="${row.h - 6}" rx="1.5" fill="#fffdf8"/>`;
          const tw = Math.max(30, s.label.length * 8 + 12);
          o += `<rect x="${x0 + rx - 2}" y="${row.y - 8}" width="${tw}" height="16" rx="8" fill="#fffdf8"/><text x="${x0 + rx + 5}" y="${row.y + 3.6}" font-family="Outfit,system-ui" font-weight="800" font-size="10.5" fill="#2b2430">${s.label}</text>`;
          first = false;
        }
        const k = Math.floor(Math.min(can - 7, filled) / 2.3);
        for (let j = 0; j < k; j++) o += `<rect x="${x0 + rx + 7 + j * 2.3}" y="${row.y + 5}" width="1.5" height="${row.h - 10}" fill="${j % 7 === 3 ? '#e6dfd2' : '#f7f3eb'}"/>`;
        filled -= can; at += can + 3; rest -= can;
      }
      at += 4;
    }
    return o + '</svg>';
  }

  function sleeved(s, w, h) {
    const p = w * .045, W = w + 2 * p, H = h + 2 * p;
    return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" class="art"><rect x="0" y="0" width="${W}" height="${H}" rx="${w * .08}" fill="#ffffff" opacity=".42"/>${card(p, p, w, h, s)}<path d="M${W * .08} ${H} L${W * .58} 0 L${W * .74} 0 L${W * .24} ${H}Z" fill="#fff" opacity=".16"/><rect x="0" y="0" width="${W}" height="${H}" rx="${w * .08}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="${w * .012}"/></svg>`;
  }
  window.Art = { binder, box, sleeved, card: (s, w, h) => `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" class="art">${card(0, 0, w, h, s)}</svg>`, sprite, slotsOf, mix, shade, lum, safeTint, GOLD, GREEN };
})();
