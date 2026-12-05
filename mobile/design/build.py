#!/usr/bin/env python3
"""Assemble LOTUS Mobile artboards: src/<Name>.html -> project/<Name>.dc.html.

The project/ files are what the design canvas opens; edit src/ and run this script again, never project/.

Macros in a source file:
  <!--KIT-->        shared fonts + stylesheet (goes inside <helmet>)
  /*KIT_METHODS*/   shared logic methods (goes inside the Component class)
  <!--HX-->         the on-screen haptics indicator
  [[i:name]] / [[i:name:20]]  inline stroke icon (optional size class)

Usage:  python3 mobile/design/build.py Main Patient ...   (names of files in src/)
"""
import re, sys, pathlib

ROOT = pathlib.Path(__file__).parent

# Web fonts: Inter for text, JetBrains Mono for codes, Noto Sans for Hindi, Kannada and Telugu.
FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com">'
         '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="">'
         '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400..800'
         '&amp;family=JetBrains+Mono:wght@400;600'
         '&amp;family=Noto+Sans+Devanagari:wght@400;600;800'
         '&amp;family=Noto+Sans+Kannada:wght@400;600;800'
         '&amp;family=Noto+Sans+Telugu:wght@400;600;800&amp;display=swap">')

# The shared stylesheet. Theme colors are CSS variables on .lx (light, dark, high contrast);
# the ROLES placeholder is replaced by ROLE_CSS below.
CSS = r"""
body{margin:0;background:transparent}
*{box-sizing:border-box}
.lx{--bg:#f5f5f2;--card:#ffffff;--sunk:#ecece7;--ink:#15181b;--ink2:#3e454c;--ink3:#5d656d;--line:#d9dad5;--hair:#e7e7e2;--shadow:transparent;
 --brand:#0f766e;--brand-ink:#ffffff;--brand-soft:#dcf1ec;--brand-text:#0b5f58;
 --danger:#b42318;--danger-fill:#fdecea;--ok:#157347;--ok-fill:#e3f4ea;--warn:#8f4f00;--warn-fill:#fff3d9;--info:#1d4ed8;--info-fill:#e6edfd;--focus:#0f766e;
 --elev:0 1px 2px rgba(16,24,40,.05),0 6px 20px -6px rgba(16,24,40,.08);--elev2:0 12px 40px -8px rgba(16,24,40,.22);
 --bw:1px;--sh:0px;--r:18px;--fs:1;
 font-family:'Inter','Noto Sans Devanagari','Noto Sans Kannada','Noto Sans Telugu',system-ui,-apple-system,sans-serif;font-feature-settings:'cv11','ss01';color:var(--ink);background:var(--bg);
 position:relative;overflow:hidden;display:flex;flex-direction:column;-webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent}
.lx[data-theme="dark"]{--bg:#0e1113;--card:#171b1e;--sunk:#20252a;--ink:#eef1f3;--ink2:#c6cdd3;--ink3:#9aa4ad;--line:#333a41;--hair:#262c31;
 --brand:#2dd4bf;--brand-ink:#04211d;--brand-soft:#123a35;--brand-text:#5eead4;
 --danger:#ff8a80;--danger-fill:#3a1714;--ok:#6ee7a8;--ok-fill:#10301f;--warn:#fcc463;--warn-fill:#35270c;--info:#9db8ff;--info-fill:#17233f;--focus:#5eead4;
 --elev:0 0 0 1px rgba(255,255,255,.02);--elev2:0 16px 48px -8px rgba(0,0,0,.6)}
.lx[data-theme="contrast"]{--bg:#ffffff;--card:#ffffff;--sunk:#f0f0f0;--ink:#000000;--ink2:#000000;--ink3:#1f1f1f;--line:#000000;--hair:#000000;
 --brand:#00544e;--brand-ink:#ffffff;--brand-soft:#d6f0ea;--brand-text:#00423d;
 --danger:#9b0000;--danger-fill:#ffe5e5;--ok:#005a1e;--ok-fill:#e2fbe9;--warn:#663300;--warn-fill:#fff0c8;--info:#002fa7;--info-fill:#e3eaff;--focus:#002fa7;--bw:2px;--elev:none}
.lx.big{--fs:1.18}
ROLES
.lx button{font-family:inherit;color:inherit}
.lx :focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.mono{font-family:'JetBrains Mono',ui-monospace,monospace;font-size:calc(12.5px*var(--fs));letter-spacing:-.01em}
.t1{margin:0;font-weight:750;font-size:calc(28px*var(--fs));line-height:1.12;letter-spacing:-.025em}
.t2{margin:0;font-weight:700;font-size:calc(20px*var(--fs));line-height:1.2;letter-spacing:-.015em}
.t3{margin:0;font-weight:650;font-size:calc(16px*var(--fs));line-height:1.3;letter-spacing:-.005em}
.body{margin:0;font-size:calc(15px*var(--fs));line-height:1.5;color:var(--ink2)}
.small{margin:0;font-size:calc(13px*var(--fs));line-height:1.45;color:var(--ink3)}
.eyebrow{margin:0;font-weight:650;font-size:calc(12.5px*var(--fs));letter-spacing:.04em;text-transform:uppercase;color:var(--ink3)}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px 10px;flex:none}
.brand{display:flex;align-items:center;gap:9px;font-weight:750;font-size:18px;letter-spacing:-.01em}
.mark{width:34px;height:34px;border-radius:10px;background:var(--brand);color:var(--brand-ink);display:grid;place-items:center}
.who{display:flex;align-items:center;gap:10px;min-width:0}
.who-txt{display:flex;flex-direction:column;min-width:0}
.who-org{font-weight:700;font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.who-role{font-size:12.5px;color:var(--ink3);font-weight:500}
.scroll{flex:1;overflow-y:auto;overflow-x:hidden;padding:6px 20px 120px;display:flex;flex-direction:column;gap:16px;scrollbar-width:none}
.scroll::-webkit-scrollbar{display:none}
.scroll > *,.sheet-body > *{flex-shrink:0}
.card{background:var(--card);border:var(--bw) solid var(--hair);border-radius:var(--r);box-shadow:var(--elev)}
.lx[data-theme="contrast"] .card{border-color:var(--line)}
.pad{padding:16px}
.flat{background:var(--card);border:var(--bw) solid var(--hair);border-radius:var(--r)}
.sunk{background:var(--sunk);border-radius:14px}
.btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:52px;padding:0 20px;border:0;border-radius:14px;
 background:var(--brand);color:var(--brand-ink);font-weight:650;font-size:calc(16px*var(--fs));cursor:pointer;text-decoration:none;
 transition:transform .1s ease,filter .1s ease,background .15s;user-select:none;letter-spacing:-.005em}
.btn:active{transform:scale(.98);filter:brightness(.94)}
.btn.ghost{background:var(--card);color:var(--ink);box-shadow:inset 0 0 0 var(--bw) var(--line)}
.btn.tonal{background:var(--brand-soft);color:var(--brand-text)}
.btn.ink{background:var(--ink);color:var(--bg)}
.btn.danger{background:var(--danger);color:#fff}
.lx[data-theme="dark"] .btn.danger{color:#1a0705}
.btn.block{width:100%}
.btn.sm{min-height:44px;padding:0 14px;font-size:calc(14.5px*var(--fs));border-radius:12px}
.btn[disabled]{opacity:.4;pointer-events:none}
.icon-btn{appearance:none;width:44px;height:44px;border-radius:14px;border:var(--bw) solid var(--hair);background:var(--card);display:grid;place-items:center;cursor:pointer;flex:none;position:relative;color:var(--ink);text-decoration:none}
.icon-btn:active{transform:scale(.95)}
.dotbadge{position:absolute;top:-5px;right:-5px;min-width:20px;height:20px;border-radius:10px;background:var(--danger);color:#fff;font-size:11px;font-weight:700;display:grid;place-items:center;padding:0 5px;border:2px solid var(--bg)}
.chip{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 10px;border-radius:999px;font-weight:600;font-size:calc(12.5px*var(--fs));white-space:nowrap;background:var(--sunk);color:var(--ink2)}
.lx[data-theme="contrast"] .chip{box-shadow:inset 0 0 0 1.5px currentColor}
.chip.role{background:var(--role);color:var(--on-role)}
.chip.danger{background:var(--danger-fill);color:var(--danger)}
.chip.ok{background:var(--ok-fill);color:var(--ok)}
.chip.warn{background:var(--warn-fill);color:var(--warn)}
.chip.info{background:var(--info-fill);color:var(--info)}
.chip.mute{background:transparent;color:var(--ink3);box-shadow:inset 0 0 0 1px var(--line)}
.live{width:8px;height:8px;border-radius:50%;background:var(--ok);animation:live 2s infinite}
@keyframes live{0%{box-shadow:0 0 0 0 rgba(21,115,71,.45)}70%{box-shadow:0 0 0 7px rgba(21,115,71,0)}100%{box-shadow:0 0 0 0 rgba(21,115,71,0)}}
.tabbar{position:absolute;left:0;right:0;bottom:0;height:86px;padding:8px 6px 24px;background:color-mix(in srgb,var(--card) 92%,transparent);backdrop-filter:blur(18px);border-top:var(--bw) solid var(--hair);display:grid;grid-template-columns:repeat(5,minmax(0,1fr));z-index:5}
.tabbar.t4{grid-template-columns:repeat(4,minmax(0,1fr))}
.tabbar.t3{grid-template-columns:repeat(3,minmax(0,1fr))}
.tab{appearance:none;background:none;border:0;display:flex;flex-direction:column;align-items:center;gap:3px;font-weight:600;font-size:calc(11.5px*var(--fs));color:var(--ink3);cursor:pointer;padding:0;min-height:54px;position:relative}
.tab .pill{width:58px;height:32px;border-radius:16px;display:grid;place-items:center;transition:background .2s}
.tab.on{color:var(--ink)}
.tab.on .pill{background:var(--brand-soft);color:var(--brand-text)}
.tab .tb{position:absolute;top:-2px;left:calc(50% + 10px);min-width:18px;height:18px;border-radius:9px;background:var(--danger);color:#fff;font-size:10.5px;font-weight:700;display:grid;place-items:center;padding:0 4px;border:2px solid var(--card)}
.ic{width:22px;height:22px;flex:none}
.ic.s16{width:16px;height:16px}.ic.s18{width:18px;height:18px}.ic.s20{width:20px;height:20px}.ic.s28{width:28px;height:28px}.ic.s32{width:32px;height:32px}.ic.s40{width:40px;height:40px}
.row{appearance:none;width:100%;display:flex;align-items:center;gap:12px;min-height:64px;padding:12px 14px;background:none;border:0;border-bottom:1px solid var(--hair);text-align:left;cursor:pointer;color:var(--ink)}
.row:last-child{border-bottom:0}
.row:active{background:var(--sunk)}
.row .grow{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.row .ttl{font-weight:600;font-size:calc(15.5px*var(--fs));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row .sub{font-size:calc(13px*var(--fs));color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tile{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none;background:var(--sunk);color:var(--ink2)}
.tile.role{background:var(--role);color:var(--on-role)}
.tile.brand{background:var(--brand-soft);color:var(--brand-text)}
.tile.danger{background:var(--danger-fill);color:var(--danger)}
.tile.ok{background:var(--ok-fill);color:var(--ok)}
.tile.warn{background:var(--warn-fill);color:var(--warn)}
.seg{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:2px;padding:3px;border-radius:13px;background:var(--sunk)}
.seg button{appearance:none;border:0;min-height:40px;border-radius:10px;background:none;font-weight:600;font-size:calc(14px*var(--fs));cursor:pointer;color:var(--ink3)}
.seg button.on{background:var(--card);color:var(--ink);box-shadow:0 1px 3px rgba(16,24,40,.12)}
.lx[data-theme="contrast"] .seg button.on{box-shadow:inset 0 0 0 2px #000}
.field{display:flex;flex-direction:column;gap:6px}
.field label,.lbl{font-weight:600;font-size:calc(14px*var(--fs));color:var(--ink2)}
.input{width:100%;min-height:52px;padding:0 14px;border:var(--bw) solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);font:inherit;font-size:16px;transition:box-shadow .15s,border-color .15s}
.input:focus{outline:none;border-color:var(--brand);box-shadow:0 0 0 4px color-mix(in srgb,var(--brand) 20%,transparent)}
textarea.input{padding:12px 14px;min-height:110px;resize:none;line-height:1.45}
.input::placeholder{color:var(--ink3)}
.switch{appearance:none;width:52px;height:32px;border-radius:16px;border:0;background:var(--line);position:relative;cursor:pointer;flex:none;padding:0;transition:background .2s}
.switch::after{content:"";position:absolute;top:3px;left:3px;width:26px;height:26px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:left .2s}
.switch.on{background:var(--brand)}
.switch.on::after{left:23px}
.opt{appearance:none;width:100%;display:flex;align-items:center;gap:12px;min-height:56px;padding:10px 14px;border:var(--bw) solid var(--hair);border-radius:14px;background:var(--card);text-align:left;font-weight:600;font-size:calc(15px*var(--fs));cursor:pointer;color:var(--ink)}
.opt .dot{width:22px;height:22px;border-radius:50%;border:2px solid var(--line);flex:none;display:grid;place-items:center}
.opt.on{border-color:var(--brand);background:color-mix(in srgb,var(--brand-soft) 55%,var(--card));box-shadow:0 0 0 1px var(--brand)}
.opt.on .dot{border-color:var(--brand)}
.opt.on .dot::after{content:"";width:10px;height:10px;border-radius:50%;background:var(--brand)}
.scrim{position:absolute;inset:0;background:rgba(10,14,18,.45);z-index:20;animation:fade .18s ease}
.sheet{position:absolute;left:0;right:0;bottom:0;max-height:92%;background:var(--bg);border-radius:28px 28px 0 0;z-index:21;display:flex;flex-direction:column;box-shadow:var(--elev2);animation:up .3s cubic-bezier(.2,.9,.3,1)}
.lx[data-theme="contrast"] .sheet{border-top:2px solid #000}
.grab{width:40px;height:5px;border-radius:3px;background:var(--line);margin:10px auto 2px}
.sheet-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 20px 6px}
.sheet-body{overflow-y:auto;padding:8px 20px 34px;display:flex;flex-direction:column;gap:14px;scrollbar-width:none}
.screen{position:absolute;inset:0;background:var(--bg);z-index:15;display:flex;flex-direction:column;animation:fade .2s ease}
@keyframes up{from{transform:translateY(100%)}to{transform:none}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes pop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.06);opacity:1}100%{transform:scale(1)}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes scanline{0%{top:14%}50%{top:82%}100%{top:14%}}
@keyframes shake{0%,100%{transform:none}20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(4px)}}
.pop{animation:pop .42s cubic-bezier(.2,.9,.3,1.2)}
.shake{animation:shake .4s ease}
.spin{width:22px;height:22px;border-radius:50%;border:3px solid var(--hair);border-top-color:var(--brand);animation:spin .8s linear infinite;flex:none}
.bar{height:8px;border-radius:4px;background:var(--sunk);overflow:hidden;display:flex}
.bar > span{display:block;height:100%}
.viewfinder{position:relative;height:300px;border-radius:24px;background:#0c0f11;overflow:hidden;display:grid;place-items:center}
.viewfinder .corner{position:absolute;width:44px;height:44px;border:4px solid #5eead4;border-radius:6px}
.viewfinder .line{position:absolute;left:14%;right:14%;height:2px;background:#5eead4;box-shadow:0 0 18px #5eead4;animation:scanline 2.4s ease-in-out infinite}
.hx{position:absolute;top:10px;left:50%;transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:8px;height:30px;padding:0 12px 0 10px;border-radius:15px;background:rgba(20,24,28,.88);color:#fff;font-size:12px;font-weight:600;animation:pop .3s ease;pointer-events:none;white-space:nowrap;backdrop-filter:blur(8px)}
.hx i{display:block;width:3px;border-radius:2px;background:#5eead4}
.hx .w{display:flex;align-items:center;gap:2px;height:14px}
.toast{position:absolute;left:16px;right:16px;bottom:100px;z-index:40;display:flex;align-items:center;gap:10px;padding:14px 16px;border-radius:16px;background:#1b2024;color:#fff;font-weight:600;font-size:14px;animation:up .25s ease;box-shadow:var(--elev2)}
.steps{display:flex;flex-direction:column;gap:0}
.step{display:flex;gap:12px;align-items:flex-start;padding:8px 0}
.step .n{width:28px;height:28px;border-radius:50%;border:2px solid var(--line);display:grid;place-items:center;font-weight:700;font-size:13px;flex:none;background:var(--card);color:var(--ink3)}
.step.done .n{background:var(--ok);color:#fff;border-color:var(--ok)}
.step.now .n{border-color:var(--brand);color:var(--brand-text)}
.timeline{position:relative;padding-left:26px;display:flex;flex-direction:column;gap:14px}
.timeline::before{content:"";position:absolute;left:8px;top:8px;bottom:8px;width:2px;background:var(--line)}
.tl{position:relative}
.tl::before{content:"";position:absolute;left:-23px;top:3px;width:12px;height:12px;border-radius:50%;background:var(--brand);box-shadow:0 0 0 3px var(--bg)}
.range{appearance:none;-webkit-appearance:none;width:100%;height:60px;border-radius:18px;background:var(--sunk);margin:0;cursor:pointer}
.range::-webkit-slider-thumb{-webkit-appearance:none;width:64px;height:52px;border-radius:14px;background:var(--brand);box-shadow:0 2px 6px rgba(0,0,0,.2)}
.range::-moz-range-thumb{width:60px;height:48px;border-radius:14px;background:var(--brand);border:0}
.kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.kpi{padding:14px;display:flex;flex-direction:column;gap:4px}
.kpi b{font-size:calc(26px*var(--fs));font-weight:700;letter-spacing:-.02em;line-height:1;font-variant-numeric:tabular-nums}
.kpi span{font-size:12.5px;color:var(--ink3);font-weight:500}
.fab{position:absolute;right:20px;bottom:104px;z-index:6;box-shadow:0 8px 24px -6px rgba(15,118,110,.55)}
.hold{position:relative;overflow:hidden}
.hold .fill{position:absolute;left:0;top:0;bottom:0;background:rgba(255,255,255,.25);width:0}
.hold.holding .fill{width:100%;transition:width 1.4s linear}
.qr{background:#fff;border:1px solid var(--hair);border-radius:22px;padding:16px;display:grid;place-items:center}
@media (prefers-reduced-motion: reduce){.lx *{animation:none !important;transition:none !important}}
"""

# Methods every screen's Component class shares: haptic feedback (vibration plus an on-screen
# label), the theme and haptics values for templates, a QR-looking pattern (not a scannable code),
# and timers that are cleared when the screen goes away.
METHODS = r"""
  haptic(kind) {
    const P = { tap: 8, select: 6, success: [14, 60, 30], warning: [30, 70, 30], error: [45, 40, 45, 40, 70], heavy: 45, tick: 4, commit: [10, 30, 10, 30, 60] };
    const L = { tap: 'tap', select: 'selection', success: 'success', warning: 'warning', error: 'error', heavy: 'heavy impact', tick: 'tick', commit: 'ledger commit' };
    if (this.state && this.state.hapticsOff) return;
    try { if (navigator.vibrate) navigator.vibrate(P[kind] || 8); } catch (e) {}
    if (this.props.showHaptics === false) return;
    clearTimeout(this._hxT);
    this.setState({ hx: L[kind] || kind, hxBars: Array.isArray(P[kind]) ? P[kind].length : 1 });
    this._hxT = setTimeout(() => this.setState({ hx: null }), 1100);
  }
  kitVals() {
    const theme = (this.state && this.state.theme) || this.props.theme || 'cream';
    const n = (this.state && this.state.hxBars) || 1;
    const bars = [];
    for (let i = 0; i < Math.min(7, n + 2); i++) bars.push({ h: 'height:' + (4 + ((i * 5 + n * 3) % 10)) + 'px' });
    return { theme, hxOn: !!(this.state && this.state.hx), hxLabel: (this.state && this.state.hx) || '', hxBars: bars };
  }
  qrPath(seed) {
    const N = 29; let s = 0;
    for (let i = 0; i < String(seed).length; i++) s = (s * 31 + String(seed).charCodeAt(i)) >>> 0;
    const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    const inFinder = (x, y) => [[0, 0], [N - 7, 0], [0, N - 7]].some(([fx, fy]) => x >= fx - 1 && x <= fx + 7 && y >= fy - 1 && y <= fy + 7);
    let d = '';
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (inFinder(x, y)) continue;
      if (x === 6 || y === 6) { if ((x + y) % 2 === 0) d += 'M' + x + ' ' + y + 'h1v1h-1z'; continue; }
      if (rnd() > 0.52) d += 'M' + x + ' ' + y + 'h1v1h-1z';
    }
    [[0, 0], [N - 7, 0], [0, N - 7]].forEach(([fx, fy]) => {
      d += 'M' + fx + ' ' + fy + 'h7v7h-7zM' + (fx + 1) + ' ' + (fy + 1) + 'v5h5v-5z';
      d += 'M' + (fx + 2) + ' ' + (fy + 2) + 'h3v3h-3z';
    });
    return d;
  }
  componentWillUnmount() { clearTimeout(this._hxT); (this._timers || []).forEach((t) => { clearTimeout(t); clearInterval(t); }); }
  later(fn, ms) { this._timers = this._timers || []; const t = setTimeout(fn, ms); this._timers.push(t); return t; }
  every(fn, ms) { this._timers = this._timers || []; const t = setInterval(fn, ms); this._timers.push(t); return t; }
"""

# The haptics indicator: shows which vibration just played, since a desktop cannot vibrate.
HX = ('<sc-if value="{{hxOn}}" hint-placeholder-val="{{ false }}"><div class="hx" role="status" aria-live="polite">'
      '<span class="w"><sc-for list="{{hxBars}}" as="b" hint-placeholder-count="3"><i style="{{b.h}}"></i></sc-for></span>'
      'Haptic · {{hxLabel}}</div></sc-if>')

# Stroke icons: the inner SVG of each 24x24 icon, by name.
ICONS = {
 'home': '<path d="M3 10.5 12 3l9 7.5"></path><path d="M5 9.5V21h14V9.5"></path><path d="M10 21v-6h4v6"></path>',
 'pill': '<path d="M10.5 20.5a5 5 0 0 1-7-7l6-6a5 5 0 0 1 7 7z"></path><path d="m8.5 8.5 7 7"></path>',
 'qr': '<rect x="3" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="3" width="7" height="7" rx="1"></rect><rect x="3" y="14" width="7" height="7" rx="1"></rect><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"></path>',
 'bell': '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"></path><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"></path>',
 'sliders': '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"></path><circle cx="16" cy="6" r="2"></circle><circle cx="10" cy="12" r="2"></circle><circle cx="18" cy="18" r="2"></circle>',
 'shield': '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"></path>',
 'shieldcheck': '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"></path><path d="m9 12 2 2 4-4"></path>',
 'alert': '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"></path><path d="M12 9v4M12 17h.01"></path>',
 'check': '<path d="m5 12 5 5L20 7"></path>',
 'x': '<path d="M18 6 6 18M6 6l12 12"></path>',
 'chev': '<path d="m9 6 6 6-6 6"></path>',
 'back': '<path d="m15 6-6 6 6 6"></path>',
 'plus': '<path d="M12 5v14M5 12h14"></path>',
 'minus': '<path d="M5 12h14"></path>',
 'scan': '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"></path>',
 'package': '<path d="M21 8 12 3 3 8v8l9 5 9-5z"></path><path d="m3 8 9 5 9-5M12 13v8"></path>',
 'truck': '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"></path><circle cx="7" cy="18" r="2"></circle><circle cx="17" cy="18" r="2"></circle>',
 'down': '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"></path>',
 'up': '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"></path>',
 'boxes': '<rect x="3" y="12" width="8" height="8" rx="1"></rect><rect x="13" y="12" width="8" height="8" rx="1"></rect><rect x="8" y="3" width="8" height="8" rx="1"></rect>',
 'more': '<circle cx="5" cy="12" r="1.6"></circle><circle cx="12" cy="12" r="1.6"></circle><circle cx="19" cy="12" r="1.6"></circle>',
 'file': '<path d="M14 3H6v18h12V7z"></path><path d="M14 3v4h4M9 13h6M9 17h6"></path>',
 'users': '<circle cx="9" cy="8" r="3.5"></circle><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"></path><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c1.8.7 3 2.6 3.5 5.4"></path>',
 'building': '<path d="M4 21V5l8-2v18M12 8h8v13M8 8v.01M8 12v.01M8 16v.01M16 12v.01M16 16v.01M2 21h20"></path>',
 'map': '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"></path><path d="M9 4v14M15 6v14"></path>',
 'search': '<circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path>',
 'megaphone': '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"></path><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"></path>',
 'lock': '<rect x="4" y="10" width="16" height="11" rx="2"></rect><path d="M8 10V7a4 4 0 0 1 8 0v3"></path>',
 'key': '<circle cx="7.5" cy="15.5" r="4.5"></circle><path d="m10.7 12.3 9.3-9.3M17 6l3 3M15 8l2 2"></path>',
 'clock': '<circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path>',
 'pen': '<path d="M4 20h4L19 9l-4-4L4 16z"></path><path d="m13.5 6.5 4 4"></path>',
 'pulse': '<path d="M3 12h4l3-8 4 16 3-8h4"></path>',
 'plug': '<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4"></path>',
 'list': '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"></path>',
 'globe': '<circle cx="12" cy="12" r="9"></circle><path d="M3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18"></path>',
 'moon': '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"></path>',
 'vibrate': '<rect x="7" y="4" width="10" height="16" rx="2"></rect><path d="M3 9v6M21 9v6"></path>',
 'text': '<path d="M3 18 7.5 6h1L13 18M4.5 14h7M14.5 18l3-8 3 8M15.5 16h4"></path>',
 'undo': '<path d="M9 14 4 9l5-5"></path><path d="M4 9h10a6 6 0 0 1 0 12h-3"></path>',
 'refresh': '<path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"></path>',
 'copy': '<rect x="8" y="8" width="13" height="13" rx="2"></rect><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"></path>',
 'camera': '<path d="M3 8a2 2 0 0 1 2-2h2l2-3h6l2 3h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><circle cx="12" cy="13" r="4"></circle>',
 'logout': '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"></path>',
 'send': '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"></path>',
 'link': '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"></path><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"></path>',
 'eye': '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"></path><circle cx="12" cy="12" r="3"></circle>',
 'trash': '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"></path>',
 'heart': '<path d="M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.4 12 20 12 20z"></path>',
 'download': '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"></path>',
 'layers': '<path d="m12 3 9 5-9 5-9-5z"></path><path d="m3 13 9 5 9-5"></path>',
 'user': '<circle cx="12" cy="8" r="4"></circle><path d="M4 21c1-4 4-6 8-6s7 2 8 6"></path>',
 'lotus': '<path d="M12 20c-4.5 0-8.5-2.6-9.5-6.5 3.4 0 6.6 1.3 9.5 4.3 2.9-3 6.1-4.3 9.5-4.3-1 3.9-5 6.5-9.5 6.5z"></path><path d="M12 17.8c-2.3-2.4-3.4-5.2-3.2-8.6 1.3.8 2.4 2 3.2 3.6.8-1.6 1.9-2.8 3.2-3.6.2 3.4-.9 6.2-3.2 8.6z"></path><path d="M12 12.6c-1.2-2.6-1.2-5.6 0-8.6 1.2 3 1.2 6 0 8.6z"></path>',
}

def icon(match):
    """The inline SVG for one [[i:name]] or [[i:name:size]] macro."""
    name = match.group(1); size = match.group(2)
    cls = 'ic' + (f' s{size}' if size else '')
    return (f'<svg class="{cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" '
            f'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">{ICONS[name]}</svg>')

# Each role's badge colors: light background, light text, dark background, dark text.
ROLE = {
 'patient': ('#dcf1ec', '#0b5f58', '#123a35', '#7ee8d6'), 'guardian': ('#ece7ff', '#5435c0', '#2a2350', '#c4b5fd'),
 'public': ('#fff1cc', '#7a4d00', '#3a2c0b', '#fcd37a'), 'manufacturer': ('#fff0cf', '#7a4d00', '#3a2c0b', '#fcd37a'),
 'distributor': ('#ddeffb', '#0a5683', '#10283a', '#8fd0ff'), 'pharmacy': ('#e2f3da', '#2b641a', '#17301a', '#a6e58a'),
 'prescriber': ('#efe6fb', '#6a2fa8', '#2c1f40', '#d4b4fb'), 'regulator': ('#fde4ec', '#9c1f4c', '#3d1724', '#ff9fbf'),
 'operator': ('#ffe9d6', '#8f430a', '#3a230f', '#ffb877'), 'auditor': ('#e7ecf1', '#38485a', '#222a33', '#b9c7d6'),
}
ROLE_CSS = ''.join(
    f'.r-{k}{{--role:{a};--on-role:{b}}}.lx[data-theme="dark"].r-{k},.lx[data-theme="dark"] .r-{k}{{--role:{c};--on-role:{d}}}'
    for k, (a, b, c, d) in ROLE.items())

def build(name):
    """Expands the macros in src/<name>.html, writes project/<name>.dc.html and reports any
    [[...]] macro left unexpanded."""
    src = (ROOT / 'src' / f'{name}.html').read_text()
    src = src.replace('<!--KIT-->', FONTS + '\n<style>' + CSS.replace('ROLES', ROLE_CSS) + '</style>')
    src = src.replace('/*KIT_METHODS*/', METHODS)
    src = src.replace('<!--HX-->', HX)
    src = re.sub(r'\[\[i:([a-z]+)(?::(\d+))?\]\]', icon, src)
    out = ROOT / 'project' / f'{name}.dc.html'
    out.write_text(src)
    left = re.findall(r'\[\[[^\]]*\]\]', src)
    if left: print('UNRESOLVED', left)
    print(out, len(src))

if __name__ == '__main__':
    for name in sys.argv[1:]: build(name)
