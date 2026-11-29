// Abood in Liwa: a small free-roam dune safari.
// One canvas, no image files: the dunes, the buggy, Abood and every landmark are drawn in code,
// then baked into cached tiles and sprites so each frame mostly copies images.
import { T, getLang, applyLang, setLang, onLang, hasStoredLang, FLAG } from './i18n.js?v=__BUILD__';
import * as O from './online.js?v=__BUILD__';

const TAU = Math.PI * 2, INK = '#2b1a12', SHEMAGH = '#c8202b';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sstep = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const wrap = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const $ = id => document.getElementById(id);
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
const nf = n => Math.round(n).toLocaleString('en-US');
const pick = a => a[Math.random() * a.length | 0];
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
const coarse = matchMedia('(pointer: coarse)').matches;
const BUILD = '__BUILD__', UA = navigator.userAgent;
const IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1); // an iPad says it is a Mac, so count the fingers it can feel
const APP = !!navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches; // opened from the home screen

// ---------- save data ----------
const SAVE_KEY = 'abood-liwa-v1';
const save = { coins: 0, best: 0, cards: [], color: 'white', colors: ['white'], tank: 0, muted: false, runs: 0, xp: 0, lvl: 1, up: {}, missions: [], mrec: [], day: '', streak: 0, truck: 'classic', trucks: ['classic'] };
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) {}
save.up = Object.assign({ engine: 0, tyres: 0, balance: 0, tank: Math.min(5, save.tank || 0), magnet: 0, turbo: 0, gear: 0, exhaust: 0 }, save.up); if (!save.wall) save.wall = 0; // wall: how many of the great ridges this player has crossed
// Upgrades belong to a car: every vehicle has its own engine, turbo, tyres and the rest (save.ups, by vehicle), so a new one starts from
// nothing and has to be built up. They used to be one set shared by every car: each car already owned keeps that set, so nothing is lost.
const UP0 = { engine: 0, tyres: 0, balance: 0, tank: 0, magnet: 0, turbo: 0, gear: 0, exhaust: 0 };
if (!save.ups) { save.ups = {}; for (const id of save.trucks) save.ups[id] = Object.assign({}, save.up); }
for (const id of Object.keys(save.ups)) save.ups[id] = Object.assign({}, UP0, save.ups[id]);
const upOf = id => save.ups[id] || (save.ups[id] = Object.assign({}, UP0));
delete save.up; Object.defineProperty(save, 'up', { get: () => upOf(save.truck), enumerable: false, configurable: true }); // save.up: the car in use. Not saved itself: save.ups is
// The races (checkpoints against the clock, with medals, ghosts and rivals) gave way to the golden date challenge: what they kept is let go.
for (const k of ['medals', 'times', 'wins']) delete save[k]; try { localStorage.removeItem('abood-liwa-ghost5'); } catch (e) {}
if (!save.chBest) save.chBest = {}; if (!save.chWins) save.chWins = 0; if (!save.chA) save.chA = 'home'; if (save.chD !== 180) save.chD = 60; // best scores by arena and time, wins, and the arena and time last chosen
if (save.tut === undefined) save.tut = save.runs > 0 ? 1 : 0; // the first lesson is for a first visit: 0 until it has been finished or skipped. Anyone who has already driven does not need it.
// What the player has uncovered. The big map starts under a haze and clears where the car has been: FOG is a grid of 56 x 56 squares
// of 256 px, one mark each, set once the car has come within FOG_R of the middle of the square. It is kept in the save as text.
// save.spot lists the places the car has come near (SPOT_R) without reaching: those show as a question mark on both maps. A place
// neither found nor spotted is on no map at all, so it has to be looked for.
if (save.map !== 5) { save.fog = ''; save.spot = []; } // the reserve has been laid out afresh (see the maps, below): what was uncovered of the old one no longer fits
const FOG_N = 60, FOG_C = 576, FOG_O = FOG_N * FOG_C / 2, FOG_R = 820, SPOT_R = 1900, FOG = new Uint8Array(FOG_N * FOG_N), fogFresh = !save.fog;
let fogDirty = false, fogIn = 0, fogAll = 0, FOG_TOT = 1; // marks not yet written to the save; squares uncovered inside the reserve, and anywhere; squares inside the reserve
try { if (save.fog) { const b = atob(save.fog); for (let i = 0; i < FOG.length; i++) FOG[i] = b.charCodeAt(i >> 3) >> (i & 7) & 1; } } catch (e) {}
if (!Array.isArray(save.spot)) save.spot = [];
const fogText = () => { const by = new Uint8Array(FOG.length >> 3); for (let i = 0; i < FOG.length; i++) if (FOG[i]) by[i >> 3] |= 1 << (i & 7); return btoa(String.fromCharCode(...by)); };
const persist = () => { try { if (fogDirty) { save.fog = fogText(); fogDirty = false; } localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} };
// Map 2: the reserve doubled in width. Map 3: two great ridges ringed the camp. Map 4: the reserve is half as wide again and laid out as a
// journey north, the camp near its southern edge, two 'arqoubs the size of mountains across it, and every place moved. Postcards, medals,
// dirhams, levels and upgrades are kept each time. Best race times and their ghosts were driven over other ground, so they start again;
// missions are dealt afresh; and at map 4 the uncovered map and the places spotted start again too. Map 5: the same journey, half as
// long again in every direction, and the 'arqoubs end in a knife of a crest with a sudden drop beyond.
const grew = save.map !== 5 && save.runs > 0; // someone who drove the reserve as it was is told once (boot)
if (save.map !== 5) { save.missions = []; save.wall = 0; save.map = 5; persist(); try { for (const k of ['', '2', '3', '4']) localStorage.removeItem('abood-liwa-ghost' + k); } catch (e) {} }
const COLORS = { // white first: the classic desert car, and Abood's red shemagh stands out against it
  white: { main: '#fbf9f2', dark: '#8f887a', trim: SHEMAGH, cost: 0 }, teal: { main: '#1f7a74', dark: '#123f3c', trim: '#fffaf0', cost: 150 },
  yellow: { main: '#f2c230', dark: '#7a5a12', trim: '#2b1a12', cost: 300 }, red: { main: SHEMAGH, dark: '#6e1118', trim: '#fffaf0', cost: 500 },
  black: { main: '#2f2b28', dark: '#151312', trim: '#e0a72a', cost: 1000 },
};

// ---------- the world ----------
// The reserve is a great round of sand 32 km of pixels across. The camp is not in the middle of it but near its southern edge, because
// the game is a journey north: three areas lie one beyond the other, and between them stand two mountain dunes, each an 'arqoub that
// runs right across the reserve from rim to rim. Tal Moreeb, the tallest of all, stands at the far northern end.
const R = 16000, CX = 0, CY = -13600, WX = 0.866, WY = 0.5; // R, CX, CY: the reserve's radius and its middle, measured from the camp at 0,0. WX, WY: the wind direction that shapes the dunes
const rimD = (x, y) => Math.hypot(x - CX, y - CY); // how far a point is from the middle of the reserve
const SITES = [ // the order is the order of the numbers on the map. Home: the camp and the well. Second area: nine places. Third: six, and the top of Tal Moreeb.
  { id: 'camp', x: 0, y: 0, r: 250 }, { id: 'moreeb', x: 3000, y: -25500, r: 120, hill: 1800 }, { id: 'oasis', x: -10200, y: -7600, r: 300 },
  { id: 'fort', x: 8250, y: -20300, r: 240 }, { id: 'camels', x: -1200, y: -6800, r: 230 }, { id: 'oryx', x: -10500, y: -20700, r: 180 },
  { id: 'falcon', x: 1800, y: -12700, r: 150 }, { id: 'well', x: 700, y: -1000, r: 170 }, { id: 'sabkha', x: 9300, y: -7600, r: 380 },
  { id: 'festival', x: -6900, y: -6300, r: 230 }, { id: 'gate', x: -5100, y: -20100, r: 170 },
  { id: 'roses', x: 12000, y: -12500, r: 170 }, { id: 'stands', x: 2600, y: -21300, r: 200 }, { id: 'tower', x: 8100, y: -24500, r: 150 }, { id: 'farcamp', x: -7200, y: -22200, r: 230 },
  { id: 'track', x: -2700, y: -13400, r: 300 }, { id: 'farm', x: -12450, y: -11900, r: 280 }, { id: 'village', x: -7800, y: -13000, r: 260 },
];
const REST = { camp: 1, well: 1, village: 1, farcamp: 1 }; // where a tank is topped up, once a run each: a stop in every area, and the old well
for (const s of SITES) { s.f2 = s.r * s.r; s.coins = s.hill ? 300 : Math.round(10 + Math.hypot(s.x, s.y) / 330); } // the further from the camp a place is, the more its postcard pays; the top of Tal Moreeb is the last and pays most
const site = id => SITES.find(s => s.id === id) || WAYS[id], reach = s => s.hill ? 130 : s.r + 50; // a place, or one of the big home dunes (WAYS, further down); reach: how near counts as being there
const fogAt = (x, y) => { const i = Math.floor((x - CX + FOG_O) / FOG_C), j = Math.floor((y - CY + FOG_O) / FOG_C); return i >= 0 && i < FOG_N && j >= 0 && j < FOG_N && FOG[j * FOG_N + i] === 1; }; // has this point been uncovered
function uncover(x, y, r = FOG_R) { // clear the haze round a point. Returns how many squares inside the reserve were new.
  let n = 0; const i0 = Math.max(0, Math.floor((x - CX - r + FOG_O) / FOG_C)), i1 = Math.min(FOG_N - 1, Math.floor((x - CX + r + FOG_O) / FOG_C)), j0 = Math.max(0, Math.floor((y - CY - r + FOG_O) / FOG_C)), j1 = Math.min(FOG_N - 1, Math.floor((y - CY + r + FOG_O) / FOG_C));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const p = j * FOG_N + i, cx = (i + 0.5) * FOG_C - FOG_O, cy = (j + 0.5) * FOG_C - FOG_O; if (FOG[p] || (cx + CX - x) * (cx + CX - x) + (cy + CY - y) * (cy + CY - y) > r * r) continue; FOG[p] = 1; fogDirty = true; fogAll++; if (cx * cx + cy * cy < R * R) { fogIn++; n++; } }
  return n;
}
for (let p = 0; p < FOG.length; p++) { const cx = (p % FOG_N + 0.5) * FOG_C - FOG_O, cy = ((p / FOG_N | 0) + 0.5) * FOG_C - FOG_O, inside = cx * cx + cy * cy < R * R; if (inside) FOG_TOT++; if (FOG[p]) { fogAll++; if (inside) fogIn++; } } FOG_TOT--;
if (fogFresh) { uncover(0, 0, 1200); for (const id of save.cards) { const q = site(id); if (q) uncover(q.x, q.y); } } // a first visit: the camp is known, and so is the ground round every place already found
const fogPct = () => Math.floor(fogIn / FOG_TOT * 100);
// forty-two big dunes without a name, so there is high ground to climb and fly off in every area: ten at home, twenty in the second
// area, twelve in the third. They are hills beside the 'arqoubs, which are mountains.
const HILLS = [{ x: -900, y: -1200, h: 120 }, { x: -2600, y: 300, h: 130 }, { x: 2600, y: 200, h: 140 }, { x: 1500, y: 1000, h: 120 }, { x: -5200, y: -300, h: 140 }, { x: 5400, y: -400, h: 130 },
  { x: -4350, y: -9200, h: 150 }, { x: 5100, y: -6500, h: 150 }, { x: 4350, y: -13300, h: 150 }, { x: -12000, y: -5400, h: 140 }, { x: 12300, y: -6200, h: 140 }, { x: -450, y: -10300, h: 160 }, { x: 7200, y: -13400, h: 150 }, { x: -10350, y: -13500, h: 140 },
  { x: 200, y: -8400, h: 140 }, { x: -8600, y: -9800, h: 150 }, { x: 6300, y: -10400, h: 160 }, { x: 11300, y: -9800, h: 140 },
  { x: -1500, y: -21400, h: 160 }, { x: -7800, y: -24500, h: 150 }, { x: -3600, y: -26300, h: 170 }, { x: 11400, y: -19600, h: 150 }, { x: -11400, y: -22800, h: 150 }, { x: -900, y: -23400, h: 160 }, { x: 12000, y: -22300, h: 150 },
  { x: -3900, y: -1000, h: 150 }, { x: 4000, y: -1200, h: 160 }, { x: -7000, y: -700, h: 140 }, { x: 7300, y: -900, h: 150 },
  { x: -2400, y: -5900, h: 150 }, { x: 2900, y: -9900, h: 170 }, { x: -6200, y: -11500, h: 150 }, { x: 9800, y: -11600, h: 140 }, { x: -12600, y: -9000, h: 150 }, { x: 3000, y: -7700, h: 160 }, { x: -3300, y: -12000, h: 140 }, { x: 7800, y: -6000, h: 150 },
  { x: 5600, y: -21900, h: 160 }, { x: -2900, y: -19400, h: 150 }, { x: -7200, y: -26300, h: 160 }, { x: 9900, y: -24300, h: 150 }, { x: -13200, y: -19700, h: 150 }];
// H() below is asked for every pixel of every ground tile, so it must not walk the whole list of dunes and places each time. They are
// sorted once into squares of 1024 px, and H() looks only at the few that can reach the square it is in. The order is kept: big dunes
// first, then the places, because level ground round a landmark is laid over whatever is already there.
const WAYS = {}; HILLS.slice(0, 6).forEach((q, i) => { WAYS['h' + i] = { id: 'h' + i, x: q.x, y: q.y, r: 110, zone: 0, way: 1 }; }); // the first six big dunes, all on the home sands, as places a race can go round: h0 to h5
const MRB_S2 = 1500 * 1500, MRB_C2 = 3900 * 3900; // Tal Moreeb is a bell of sand: this wide (squared), and cut off this far out (squared)
const GC = 1024, GH = Math.ceil((R + 2500) / GC), GN = GH * 2, BUMPS = Array.from({ length: GN * GN }, () => []);
for (const q of [...HILLS.map(q => ({ x: q.x, y: q.y, h: q.h, c2: 1.176e6, k: 0 })), ...SITES.map(s => s.hill ? { x: s.x, y: s.y, h: s.hill, s2: MRB_S2, c2: MRB_C2, e: Math.exp(-MRB_C2 / MRB_S2), k: 1 } : { x: s.x, y: s.y, f2: s.f2, c2: s.f2 * 6, k: 2 })]) {
  const rr = Math.sqrt(q.c2); for (let j = Math.floor((q.y - CY - rr) / GC) + GH; j <= Math.floor((q.y - CY + rr) / GC) + GH; j++) for (let i = Math.floor((q.x - CX - rr) / GC) + GH; i <= Math.floor((q.x - CX + rr) / GC) + GH; i++) if (i >= 0 && i < GN && j >= 0 && j < GN) BUMPS[j * GN + i].push(q);
}

function hash2(ix, iy) { let n = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ 0x5bd1e995; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
function vn(x, y) { // smooth value noise
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
// one dune ridge: a long gentle windward side (share a) and a short steep slip face
function ridge(u, a) { const s = u - Math.floor(u); return s < a ? 0.5 - 0.5 * Math.cos(Math.PI * s / a) : 0.5 + 0.5 * Math.cos(Math.PI * (s - a) / (1 - a)); }
// ground height at any point. The drawing and the driving both read this one function.
// one real dune in cross-section, u running downwind: a long windward ramp that is still climbing when it reaches the crest, so the
// crest is a lip to fly off, then the slip face, steepest at the top and easing out into the trough. a is the windward share.
function dune(u, a) { const s = u - Math.floor(u); if (s < a) { const t = s / a; return t * t * (2 - t); } return Math.pow(1 - (s - a) / (1 - a), 1.45); }
// ---------- the mountain dunes ----------
// Two 'arqoubs, dunes the size of mountains, lie across the whole reserve from west to east and part its three areas. Each is climbed
// from the south up a face well over two thousand pixels long that gets steeper all the way and is still climbing when it reaches the
// top. The crest is a knife edge, and beyond it the sand falls away at once, far steeper than the climb: come over it too fast and the
// car flies off into the drop. The crest line wanders, and the dune stands higher in some places than others, so it reads as a range of
// sand and not a wall. A car needs upgrades to climb each one (the gates, below). RNG: where each crest runs (y), how long its southern
// and northern faces are, and how high it stands. ridgeT() says where a point stands on each: WT[k] runs from -1 at the southern foot,
// through 0 on the crest, to 1 at the northern foot, and is 9 well away from it. WH[k] is the height that 'arqoub adds at the point.
const RNG = [{ y: -4000, fs: 2300, fn: 800, h: 800 }, { y: -17500, fs: 2800, fn: 1100, h: 1150 }], WT = new Float32Array(2), WH = new Float32Array(2);
function ridgeT(x, y) {
  for (let k = 0; k < 2; k++) { const q = RNG[k]; WT[k] = 9; WH[k] = 0; if (y > q.y + q.fs + 420 || y < q.y - q.fn - 420) continue;
    const s = q.y + (vn(x * 0.0004 + k * 5.3, 1.7) - 0.5) * 760 - y, t = s < 0 ? s / q.fs : s / q.fn; WT[k] = t; // s: how far north of the crest line
    if (t > -1 && t < 1) WH[k] = (t < 0 ? Math.pow(t + 1, 1.6) : Math.pow(1 - t, 1.45)) * q.h * (0.82 + 0.36 * vn(x * 0.0003 + k * 7.7, 3.1)); }
}
// which area a point is in: 0 home, 1 the second, 2 the third. The crest of an 'arqoub is where one area ends and the next begins.
function zoneAt(x, y) { ridgeT(x, y); return (WT[1] === 9 ? y < RNG[1].y : WT[1] >= 0) ? 2 : (WT[0] === 9 ? y < RNG[0].y : WT[0] >= 0) ? 1 : 0; }
// ---------- regions ----------
// Six kinds of ground. The home sands are the first area. The second area is the oasis belt in the west, the gravel plain in the middle
// and the salt plain in the east. The third is the Empty Quarter in the west and the Moreeb dunes in the east. Each has its own dune
// height, sand colour, feel under the wheels and share of what is scattered. region() says how much of each a point is: six weights
// that add up to 1. They blend over several hundred pixels at a border, and a slow noise bends the borders so none is a straight line.
const REG = ['home', 'salt', 'moreeb', 'empty', 'gravel', 'oasis'], RW = new Float32Array(6); // RW: the answer to the last region() call
function region(x, y) {
  RW[0] = 1; RW[1] = RW[2] = RW[3] = RW[4] = RW[5] = 0; if (y > RNG[0].y + 1300) return RW; // well south of the first crest it is all home sands, whatever the noise says
  const n = vn(x * 0.0009 + 3.3, y * 0.0009 - 8.1) - 0.5, yy = y + n * 600, xx = x + n * 1300;
  const a1 = sstep(RNG[0].y + 700, RNG[0].y - 700, yy), a2 = sstep(RNG[1].y + 800, RNG[1].y - 800, yy), w2 = a1 * (1 - a2); // a1, a2: 0 south of each crest, 1 north of it
  const o = 1 - sstep(-5400, -3600, xx), sl = sstep(3900, 5700, xx), m = sstep(-1350, 1350, xx);
  RW[0] = 1 - a1; RW[5] = w2 * o; RW[1] = w2 * sl; RW[4] = w2 * (1 - o - sl); RW[2] = a2 * m; RW[3] = a2 * (1 - m);
  return RW;
}
const regAt = (x, y) => { region(x, y); let b = 0; for (let i = 1; i < 6; i++) if (RW[i] > RW[b]) b = i; return b; }; // which region a point mostly is
const MRB = site('moreeb');
// ---------- the gates ----------
// What it takes to get over each 'arqoub, and at the last onto the top of Tal Moreeb: an engine level, and for the later ones a turbo.
// A car without it bogs down part of the way up the face and slides back. This is the game's long goal: earn, upgrade, break out north.
const CREST_V = 205; // the fastest a car can come over the knife of an 'arqoub and still land on its wheels
const GATES = [null, { engine: 3, turbo: 0 }, { engine: 5, turbo: 1 }, { engine: 5, turbo: 2 }];
const gateOK = k => !k || (save.up.engine >= GATES[k].engine && save.up.turbo >= GATES[k].turbo), gateMax = () => gateOK(3) ? 3 : gateOK(2) ? 2 : gateOK(1) ? 1 : 0, nextGate = () => gateMax() + 1; // nextGate is 4 once everything is open
const canReach = q => q.zone <= gateMax(), inReach = (x, y) => zoneAt(x, y) <= Math.min(2, gateMax());
// The face under a point, if it is one this car cannot climb yet. LK.k: which gate; LK.b: how hard the sand holds, 0 a fifth of the way
// up the face to 1 near half way; LK.hard: this close to the crest nothing gets through; LK.nx, LK.ny: the way that leads over.
const LK = { k: 0, b: 0, hard: false, nx: 0, ny: 0 };
function lockAt(x, y) {
  LK.k = 0; LK.b = 0; LK.hard = false; if (gateOK(3)) return LK;
  const dx = MRB.x - x, dy = MRB.y - y, dm = Math.hypot(dx, dy) || 1; if (dm < 2800) { LK.k = 3; LK.b = sstep(2800, 1900, dm); LK.hard = dm < 1300; LK.nx = dx / dm; LK.ny = dy / dm; return LK; } // Tal Moreeb's cone
  ridgeT(x, y); const k = !gateOK(1) && WT[0] !== 9 && WT[0] > -0.8 ? 1 : !gateOK(2) && WT[1] !== 9 && WT[1] > -0.8 ? 2 : 0;
  if (k) { const t = WT[k - 1]; LK.k = k; LK.b = sstep(-0.8, -0.55, t); LK.hard = t > -0.2;
    // The way over is straight across the 'arqoub, and its crest line wanders, so the direction is measured from the 'arqoub itself:
    // a car driving along the face must not be able to slip across where the line bends.
    ridgeT(x + 12, y); const gx = WT[k - 1] - t; ridgeT(x, y + 12); const gy = WT[k - 1] - t, g = Math.hypot(gx, gy) || 1; LK.nx = gx / g; LK.ny = gy / g; }
  return LK;
}
for (const s of SITES) s.zone = s.hill ? 3 : zoneAt(s.x, s.y); // which area a place is in; the top of Tal Moreeb is a step of its own, the last
function H(x, y) { // leaves the point's region weights in RW
  region(x, y); ridgeT(x, y);
  // On an 'arqoub and on Tal Moreeb's cone the ordinary dunes shrink to ripples, so each reads as one enormous slope.
  const w1 = WH[0], w2 = WH[1], mx = x - MRB.x, my = y - MRB.y, m2 = mx * mx + my * my; let big = Math.min(1, Math.max(w1 / RNG[0].h, w2 / RNG[1].h)); if (m2 < MRB_C2) big = Math.max(big, Math.min(1.45, 2.3 * Math.exp(-m2 / MRB_S2)));
  const w = vn(x * 0.0011 + 7.3, y * 0.0011 - 2.1) - 0.5, u = (x * WX + y * WY) / 560 + w * 0.7;
  const a0 = 0.45 + 0.55 * sstep(0.28, 0.66, vn(x * 0.0006 - 4.2, y * 0.0006 + 9.7)); // low dunes in some parts of the reserve, tall ones in others
  // The regions change how tall the dunes stand, never how far apart they are or which way they run: a crest line crosses a border unbroken.
  // Salt plain: almost flat. Moreeb dunes: always tall, a third taller than anywhere else. Empty Quarter: ordinary dunes riding on great
  // ridges three dunes apart. Gravel plain: low and lumpy. Oasis belt: half height.
  const amp = (a0 * (RW[0] + RW[1] * 0.1 + RW[3] * 0.8 + RW[4] * 0.3 + RW[5] * 0.55) + RW[2] * (0.62 + 0.38 * a0) * 1.32) * (1 - 0.65 * big);
  let h = dune(u, 0.68) * 95 * amp // the bend in the crest lines is kept gentle enough that every slip face looks downwind
    + ridge((x * 0.5 - y * 0.866) / 250 + w * 0.9 + 3.1, 0.66) * 12 * (0.4 + amp * 0.6) * (1 - 0.8 * RW[1])
    + vn(x * 0.0024 + 1.7, y * 0.0024 + 5.1) * 12 * (1 - 0.6 * RW[1] + 0.5 * RW[4]);
  if (RW[3] > 0) h += dune(u / 3 + 0.37, 0.72) * 105 * RW[3] * (1 - 0.65 * big);
  h += w1 + w2 + (vn(x * 0.0008 + 31.7, y * 0.0008 - 17.2) - 0.5) * 170 * (1 - 0.85 * RW[1]) * (1 - 0.7 * Math.min(1, big)); // and the whole desert rolls: long swells, up and down, under the dunes
  const gi = Math.floor((x - CX) / GC) + GH, gj = Math.floor((y - CY) / GC) + GH;
  if (gi >= 0 && gi < GN && gj >= 0 && gj < GN) { const near = BUMPS[gj * GN + gi];
    for (let n = 0; n < near.length; n++) { const q = near[n], dx = x - q.x, dy = y - q.y, d2 = dx * dx + dy * dy; if (d2 >= q.c2) continue;
      // Each bump is lowered by its own value at the edge where it is cut off, so it meets the dunes with no step.
      // A step there was only a fraction of a pixel high, but the crest shading picks it up and draws it as a dashed ring on the sand.
      if (q.k === 0) h += q.h * (Math.exp(-d2 / 160000) - 6.4e-4);                              // a big dune without a name
      else if (q.k === 1) h += q.h * (Math.exp(-d2 / q.s2) - q.e);                              // Tal Moreeb: a mountain of sand
      else { const f = Math.exp(-d2 / q.f2) - 2.48e-3; h = h * (1 - f) + 5 * f; } } }           // level ground around a landmark
  const d = rimD(x, y); if (d > R - 150) { const e = (d - (R - 150)) / 150; h += e * e * 45; } // the rim rises
  return h;
}

// ---------- ground tiles: height-shaded sand, baked once and cached ----------
const TS = 256, TP = 128, TILE_MAX = 150, LX = -0.5, LY = -0.62, LZ = 0.6;
const tiles = new Map(), HG = new Float32Array((TP + 2) * (TP + 2)), RG = new Float32Array((TP + 2) * (TP + 2) * 6), MG = new Float32Array((TP + 2) * (TP + 2)); // heights, region weights and 'arqoub heights of the tile being baked
let bakeBudget = 0;
// Each region's sand in shadow, in between, and in the light, in the order of REG: the home sands as they have always been, the salt
// plain pale, the Moreeb dunes red, the Empty Quarter gold, the gravel plain grey-brown, the oasis belt a greener tan.
const PAL = [[168, 98, 58, 229, 172, 104, 252, 228, 170], [170, 146, 120, 230, 216, 192, 251, 245, 230], [146, 66, 38, 219, 134, 72, 250, 200, 132],
  [182, 112, 44, 242, 190, 96, 255, 238, 166], [124, 102, 84, 188, 166, 136, 224, 210, 182], [140, 106, 58, 204, 178, 106, 234, 226, 164]], PM = new Float32Array(9);
function sand(k, out, o, w, q) { // k 0..1 = shadow..lit; w[q..q+5]: the region weights of this point
  for (let i = 0; i < 9; i++) PM[i] = 0;
  for (let r = 0; r < 6; r++) { const v = w[q + r]; if (v > 0.004) { const c = PAL[r]; for (let i = 0; i < 9; i++) PM[i] += c[i] * v; } }
  if (k < 0.5) { const f = k * 2; out[o] = PM[0] + (PM[3] - PM[0]) * f; out[o + 1] = PM[1] + (PM[4] - PM[1]) * f; out[o + 2] = PM[2] + (PM[5] - PM[2]) * f; }
  else { const f = (k - 0.5) * 2; out[o] = PM[3] + (PM[6] - PM[3]) * f; out[o + 1] = PM[4] + (PM[7] - PM[4]) * f; out[o + 2] = PM[5] + (PM[8] - PM[5]) * f; }
}
function shadeAt(dx, dy, c, wx, wy, curv = 0) { // curv: how sharply the ground bends here; a crest catches the light, a trough sits a little darker
  const sh = (-dx * LX - dy * LY + LZ) / Math.sqrt(dx * dx + dy * dy + 1);
  let k = (sh - LZ) * 1.25 + 0.5 + (Math.min(c, 240) - 30) * 0.0013 + Math.sin((wx * WX + wy * WY) * 0.42 + vn(wx * 0.01, wy * 0.01) * 5) * 0.02 + clamp(-curv * 0.13, -0.07, 0.24);
  k = clamp(k, 0, 1); return k * 0.55 + Math.round(k * 6) / 6 * 0.45; // half smooth, half banded: a drawn look
}
const SAB = site('sabkha');
function bakeTile(ix, iy) {
  const cv = mk(TP, TP), g = cv.getContext('2d'), img = g.createImageData(TP, TP), px = img.data, N = TP + 2, st = TS / TP;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const p = j * N + i; HG[p] = H(ix * TS + (i - 0.5) * st, iy * TS + (j - 0.5) * st); RG.set(RW, p * 6); MG[p] = WH[0] + WH[1]; }
  for (let j = 0; j < TP; j++) for (let i = 0; i < TP; i++) {
    const p = (j + 1) * N + i + 1, o = (j * TP + i) * 4, wx = ix * TS + (i + 0.5) * st, wy = iy * TS + (j + 0.5) * st;
    const k = shadeAt((HG[p + 1] - HG[p - 1]) / (2 * st), (HG[p + N] - HG[p - N]) / (2 * st), HG[p], wx, wy, HG[p + 1] + HG[p - 1] + HG[p + N] + HG[p - N] - 4 * HG[p]);
    sand(k, px, o, RG, p * 6);
    // What makes a mountain of sand read as one from above. Contour lines: a darker line every 120 of height, on anything that stands
    // over 170. Tyre tracks: on the face of an 'arqoub, thin lines running straight up it, the marks of everyone who has climbed before.
    if (HG[p] > 170) { const sx = (HG[p + 1] - HG[p - 1]) / (2 * st), sy = (HG[p + N] - HG[p - N]) / (2 * st), sl = Math.sqrt(sx * sx + sy * sy), f = HG[p] / 120; if (sl > 0.1 && f - Math.floor(f) < 0.045 / Math.max(0.4, sl)) { px[o] *= 0.87; px[o + 1] *= 0.87; px[o + 2] *= 0.87; } }
    if (MG[p] > 70) { const tu = Math.floor((wx + vn(wx * 0.004, wy * 0.0015) * 70) / 7), th = hash2(tu, 77); if (th > 0.72 && vn(tu * 0.37, wy * 0.0035) > 0.4) { const f = 1 - (0.05 + 0.3 * (th - 0.72)) * Math.min(1, MG[p] / 220); px[o] *= f; px[o + 1] *= f; px[o + 2] *= f; } }
    const wg = RG[p * 6 + 4]; if (wg > 0.05) { const n = hash2(ix * TP + i, iy * TP + j); if (n > 0.9) { const f = 1 - (n > 0.975 ? -0.1 : 0.17) * wg; px[o] *= f; px[o + 1] *= f; px[o + 2] *= f; } } // gravel: a scatter of dark stones and a few pale ones
    const ds = Math.hypot(wx - SAB.x, wy - SAB.y);
    if (ds < SAB.r) { const f = sstep(SAB.r, SAB.r * 0.72, ds) * 0.85, v = 0.9 + 0.1 * k; px[o] += (236 * v - px[o]) * f; px[o + 1] += (226 * v - px[o + 1]) * f; px[o + 2] += (206 * v - px[o + 2]) * f; }
    const d = rimD(wx, wy);
    if (d > R) { const f = sstep(R, R + 140, d) * 0.6; px[o] += (120 - px[o]) * f; px[o + 1] += (84 - px[o + 1]) * f; px[o + 2] += (66 - px[o + 2]) * f; }
    px[o + 3] = 255;
  }
  g.putImageData(img, 0, 0); return cv;
}
function tile(ix, iy) {
  const key = ix + ',' + iy; let c = tiles.get(key);
  if (c) { tiles.delete(key); tiles.set(key, c); return c; }
  if (bakeBudget <= 0) return null; bakeBudget--;
  c = bakeTile(ix, iy); tiles.set(key, c); if (tiles.size > TILE_MAX) tiles.delete(tiles.keys().next().value);
  return c;
}
// the whole reserve in one picture. The big map shows all of it; the round map in the corner shows the part around the car (drawMap).
const MS = 792, miniBase = mk(MS, MS);
async function bakeMini(progress) {
  const g = miniBase.getContext('2d'), img = g.createImageData(MS, MS), px = img.data, k = 2 * R * 1.04 / MS, hg = new Float32Array(MS * MS);
  for (let j = 0; j < MS; j++) { for (let i = 0; i < MS; i++) hg[j * MS + i] = H(CX + (i + 0.5 - MS / 2) * k, CY + (j + 0.5 - MS / 2) * k); if (j % 40 === 39) { progress(j / MS); await nextFrame(); } }
  for (let j = 1; j < MS - 1; j++) for (let i = 1; i < MS - 1; i++) {
    const wx = CX + (i + 0.5 - MS / 2) * k, wy = CY + (j + 0.5 - MS / 2) * k, d = rimD(wx, wy), o = (j * MS + i) * 4, p = j * MS + i; if (d > R * 1.03) continue;
    sand(shadeAt((hg[p + 1] - hg[p - 1]) / (2 * k) * 1.6, (hg[p + MS] - hg[p - MS]) / (2 * k) * 1.6, hg[p], wx, wy), px, o, region(wx, wy), 0); px[o + 3] = 255;
    if (hg[p] > 170) { const f = hg[p] / 240; if (f - Math.floor(f) < 0.14) { px[o] *= 0.86; px[o + 1] *= 0.86; px[o + 2] *= 0.86; } } // contour lines on the mountains
    if (Math.hypot(wx - SAB.x, wy - SAB.y) < SAB.r * 0.8) { px[o] = 236; px[o + 1] = 226; px[o + 2] = 206; }
    if (d > R) { px[o] = 120; px[o + 1] = 84; px[o + 2] = 66; }
  }
  g.putImageData(img, 0, 0);
}

// ---------- sound (ZzFX sound effects, a small Hijaz-scale tune, and an engine hum) ----------
let actx = null, master = null, ZZ = null, nextNote = 0, step = 0, eng = null;
const SND = {};
const SFX_DEF = {
  date: [[1, 0, 1400, 0, .02, .12, 1, 1.6, 0, 0, 520, .04, 0, 0, 0, 0, 0, .6, .01], .3],
  power: [[1, 0, 440, .02, .2, .35, 0, 1.6, 0, 0, 220, .07, .07, 0, 0, 0, 0, .8, .02], .5],
  hit: [[1, .1, 120, 0, .04, .28, 4, 2.2, -8, 0, 0, 0, 0, 1.5, 0, .15, 0, .6, .04], .6],
  smash: [[1, .15, 90, 0, .03, .4, 4, 1.2, -2, 0, 0, 0, 0, 2.5, 0, .3, 0, .5, .05], .55],
  whoosh: [[1, .2, 500, .06, .06, .24, 3, 1, -18, 0, 0, 0, 0, .8, 0, 0, 0, .5, .05], .4],
  zone: [[1, 0, 520, .02, .3, .45, 0, 1.4, 0, 0, 260, .12, .12, 0, 0, 0, 0, .7, .02], .45],
  lose: [[1, 0, 330, .02, .25, .6, 1, 1.4, -2.5, 0, -110, .18, 0, 0, 0, 0, 0, .7, .05], .5],
  dum: [[1, 0, 95, 0, .02, .22, 0, 3, -3.5, 0, 0, 0, 0, 0, 0, 0, 0, .4, .05], .9],
  tek: [[1, 0, 1800, 0, 0, .05, 4, 1, 0, 0, 0, 0, 0, 4, 0, 0, 0, .3, .02], .3],
};
async function initAudio() {
  try { ZZ = (await import('./vendor/zzfx.js?v=__BUILD__')).ZZFX; actx = ZZ.audioContext; }
  catch (e) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e2) { actx = null; } }
  if (!actx) return;
  master = actx.createGain(); master.gain.value = save.muted ? 0 : 1; master.connect(actx.destination);
  if (!ZZ) return;
  for (const [name, [p, vol]] of Object.entries(SFX_DEF)) {
    try { const s = ZZ.buildSamples(...p); const b = actx.createBuffer(1, s.length, ZZ.sampleRate); b.getChannelData(0).set(s); SND[name] = { b, vol }; } catch (e) {}
    await nextFrame();
  }
}
let unlocked = false;
function unlockAudio() {
  if (!actx) return;
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  if (!unlocked) { unlocked = true; try { const s = actx.createBufferSource(); s.buffer = actx.createBuffer(1, 1, 22050); s.connect(actx.destination); s.start(0); } catch (e) {} }
}
function play(name, rate = 1, vol = 1, at = 0) {
  const s = SND[name]; if (!s || !actx || save.muted || actx.state !== 'running') return;
  const src = actx.createBufferSource(), g = actx.createGain();
  src.buffer = s.b; src.playbackRate.value = rate; g.gain.value = s.vol * vol;
  src.connect(g).connect(master); src.start(at || actx.currentTime);
}
function tone(f, d, type, vol, at) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, at); g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + d);
  o.connect(g).connect(master); o.start(at); o.stop(at + d + 0.02);
}
// Hijaz maqam on D with a maqsum darbuka beat, at a slower desert pace than the runner
const HIJAZ = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16];
const MEL = [0, -1, 2, 3, 4, -1, 3, 2, 1, -1, 2, -1, 0, -1, -1, -1, 4, -1, 5, 6, 7, -1, 6, 5, 4, 3, 4, -1, 2, -1, -1, -1,
  7, -1, 6, 5, 4, -1, 5, 4, 3, 2, 3, -1, 1, -1, 2, -1, 4, 3, 2, 1, 2, -1, 1, 0, 1, -1, 0, -1, -1, -1, -1, -1];
const BASS = [0, 0, 3, 3, 4, 4, 0, 0];
function music() {
  if (!actx || save.muted || st !== 'play' || actx.state !== 'running') { if (actx) nextNote = actx.currentTime + 0.05; return; }
  const SP = 60 / 116 / 2;
  if (nextNote < actx.currentTime) nextNote = actx.currentTime + 0.05;
  while (nextNote < actx.currentTime + 0.12) {
    const s = step % MEL.length, b = step % 8, at = nextNote;
    if (MEL[s] >= 0) { const f = 293.66 * Math.pow(2, HIJAZ[MEL[s]] / 12); tone(f, SP * 1.6, 'triangle', 0.02, at); tone(f * 2, SP * 0.7, 'square', 0.004, at); }
    if (b === 0 || b === 4) play('dum', b === 0 ? 1 : 0.9, 0.45, at);
    if (b === 1 || b === 3 || b === 6) play('tek', 1, b === 3 ? 0.45 : 0.3, at);
    if (s % 4 === 0) tone(146.83 * Math.pow(2, HIJAZ[BASS[(s / 4 | 0) % 8]] / 12), SP * 3, 'sine', 0.03, at);
    nextNote += SP; step++;
  }
}
// The car's own voice, all of it made here. The engine is three waves an octave apart, pulsing like cylinders firing, heard through a
// filter that opens with the revs and the throttle. It has gears: the revs climb through each one and drop at the change. Under it runs
// the hiss of sand beneath the tyres, louder and lower in a slide, and over it the whistle of a turbo winding up.
const GEARS = [0, 95, 190, 300, 430, 580, 900];
function engine(speed, thr) {
  if (!actx || actx.state !== 'running') return;
  if (!eng) { try {
    const osc = (type, vol, to) => { const o = actx.createOscillator(), g = actx.createGain(); o.type = type; g.gain.value = vol; o.connect(g).connect(to); o.start(); return o; };
    const f = actx.createBiquadFilter(), am = actx.createGain(), out = actx.createGain(); f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = 3; am.gain.value = 0.62; out.gain.value = 0; f.connect(am).connect(out).connect(master);
    const o1 = osc('sawtooth', 1, f), o2 = osc('square', 0.55, f), o3 = osc('sawtooth', 0.3, f), lfo = actx.createOscillator(), lg = actx.createGain(); lfo.type = 'sawtooth'; lg.gain.value = 0.38; lfo.connect(lg).connect(am.gain); lfo.start();
    const nb = actx.createBuffer(1, actx.sampleRate, actx.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const ns = actx.createBufferSource(), nf = actx.createBiquadFilter(), ng = actx.createGain(); ns.buffer = nb; ns.loop = true; nf.type = 'bandpass'; nf.frequency.value = 700; nf.Q.value = 0.7; ng.gain.value = 0; ns.connect(nf).connect(ng).connect(master); ns.start();
    const tg = actx.createGain(); tg.gain.value = 0; tg.connect(master); const tw = osc('sine', 1, tg);
    eng = { o1, o2, o3, lfo, f, out, nb, nf, ng, tw, tg, gear: 0 }; } catch (e) { return; } }
  const on = st === 'play' && !save.muted, now = actx.currentTime; let g = eng.gear; while (g < 5 && speed > GEARS[g + 1] + 14) g++; while (g > 0 && speed < GEARS[g] - 22) g--; eng.gear = g;
  const revs = clamp((speed - GEARS[g]) / (GEARS[g + 1] - GEARS[g]), 0, 1.2), hz = 44 + revs * (58 + g * 7) + Math.max(0, thr) * 13;
  eng.o1.frequency.setTargetAtTime(hz, now, 0.045); eng.o2.frequency.setTargetAtTime(hz / 2, now, 0.045); eng.o3.frequency.setTargetAtTime(hz * 2.01, now, 0.045); eng.lfo.frequency.setTargetAtTime(hz / 2, now, 0.045);
  eng.f.frequency.setTargetAtTime(240 + hz * 4.5 + Math.abs(thr) * 620, now, 0.07); eng.out.gain.setTargetAtTime(on ? 0.016 + Math.abs(thr) * 0.03 : 0, now, 0.07);
  const slide = car.drift ? 1 : 0, ground = car.air || car.roll ? 0 : 1; eng.nf.frequency.setTargetAtTime(520 + speed * 2.4 - slide * 220, now, 0.1); eng.ng.gain.setTargetAtTime(on ? ground * Math.min(0.05, speed * 0.00007 + slide * 0.022 + Math.max(0, thr) * 0.004) : 0, now, 0.1);
  const tb = car.tb || 0; eng.tw.frequency.setTargetAtTime(1400 + tb * 2700, now, 0.06); eng.tg.gain.setTargetAtTime(on && PH.turbo ? tb * tb * 0.011 : 0, now, 0.05);
}
function hiss(vol, hz, secs) { // a burst of air: a turbo letting go, a pop from the exhaust
  if (!eng || !actx || save.muted || actx.state !== 'running') return; const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain(), now = actx.currentTime;
  s.buffer = eng.nb; f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = 1.2; g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.0001, now + secs); s.connect(f).connect(g).connect(master); s.start(now, Math.random() * 0.5, secs + 0.05);
}
function buzz(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} }

// ---------- art: people ----------
function limb(c, a, len, w, col, end) {
  c.save(); c.rotate(a); c.fillStyle = col; c.strokeStyle = INK; c.lineWidth = 1.4;
  c.beginPath(); c.roundRect(-w / 2, 0, w, len, w / 2); c.fill(); c.stroke(); if (end) end(c, len); c.restore();
}
const sandalFoot = (c, len) => {
  c.fillStyle = '#5a341c'; c.beginPath(); c.ellipse(2.2, len + 0.6, 5.4, 2, 0, 0, TAU); c.fill(); c.stroke();
  c.strokeStyle = '#a0643a'; c.lineWidth = 1.6; c.beginPath(); c.arc(2.5, len, 3, Math.PI * 1.05, Math.PI * 1.95); c.stroke(); c.strokeStyle = INK;
};
const hand = skin => (c, l) => { c.fillStyle = skin; c.beginPath(); c.arc(0, l + 1, 2.8, 0, TAU); c.fill(); c.stroke(); };
// person(): feet at (x,y), facing right, standing. Same proportions and outlines as the other Abood games:
// kandura with collar and tassel, big-eyed head, shemagh or ghutra held by the black agal.
function person(c, x, y, ph, o) {
  c.save(); c.translate(x, y); c.scale(o.s, o.s); c.lineJoin = 'round'; c.lineCap = 'round';
  const skin = o.skin, skinD = o.skinD, skinL = o.skinL || skin, robe = o.robe || '#fbfaf4', robeD = o.robeD || '#dcd8cb', b = o.belly || 0;
  c.save(); c.translate(-1, -20); limb(c, 0.05, 19, 4.4, skinD, sandalFoot); c.restore();
  c.save(); c.translate(1, -20); limb(c, -0.05, 19, 4.4, skin, sandalFoot); c.restore();
  c.save(); c.translate(-1, -40); limb(c, o.arm === 'wave' ? 0.3 : 0.1, 15, 6, robeD, hand(skinD)); c.restore();
  const rg = c.createLinearGradient(-14, 0, 13 + b, 0); rg.addColorStop(0, robeD); rg.addColorStop(0.5, robe); rg.addColorStop(1, robe);
  const robePath = () => { c.beginPath(); c.moveTo(-8, -44); c.quadraticCurveTo(0, -47, 8, -44); c.quadraticCurveTo(10 + b * 0.6, -36, 10 + b, -28);
    c.quadraticCurveTo(13 + b, -18, 12, -10); c.lineTo(-13, -9); c.quadraticCurveTo(-12, -24, -9, -34); c.closePath(); };
  robePath(); c.fillStyle = rg; c.fill();
  c.save(); c.clip(); c.fillStyle = 'rgba(120,108,85,.16)'; c.fillRect(-20, -15, 40, 7); c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(0, -46, 5, 40);
  c.strokeStyle = 'rgba(150,140,120,.45)'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(-6, -13); c.quadraticCurveTo(-7.5, -26, -5, -40); c.moveTo(1, -10); c.quadraticCurveTo(2, -20, 0, -30); c.stroke(); c.restore();
  robePath(); c.strokeStyle = INK; c.lineWidth = 1.6; c.stroke();
  c.strokeStyle = '#cfc9ba'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-4, -44.5); c.quadraticCurveTo(2, -42.5, 7, -44.5); c.stroke();
  c.beginPath(); c.moveTo(5, -43); c.quadraticCurveTo(6.5, -38, 6, -32); c.stroke(); c.fillStyle = '#c4bdac'; c.beginPath(); c.ellipse(6, -31, 1.5, 2.6, 0, 0, TAU); c.fill();
  // head
  const hs = o.hs || 1; c.save(); c.translate(2, -46); c.scale(hs, hs); c.translate(-2, 46);
  const hg = c.createRadialGradient(5, -55.5, 1, 2, -52, 10); hg.addColorStop(0, skinL); hg.addColorStop(0.55, skin); hg.addColorStop(1, skinD);
  c.fillStyle = hg; c.strokeStyle = INK; c.lineWidth = 1.6; c.beginPath(); c.arc(2, -52, 9, 0, TAU); c.fill(); c.stroke();
  if (o.beard) { const bg = c.createLinearGradient(0, -56, 0, -43); bg.addColorStop(0, '#3a261b'); bg.addColorStop(1, '#1c110b');
    c.fillStyle = bg; c.beginPath(); c.arc(2, -52, 9.6, -0.15, Math.PI * 0.75); c.quadraticCurveTo(0, -46, 4, -46.8); c.quadraticCurveTo(8, -47.6, 11.2, -52); c.closePath(); c.fill(); }
  else { c.fillStyle = 'rgba(240,110,110,.35)'; c.beginPath(); c.arc(6.2, -48.6, 2.3, 0, TAU); c.fill(); }
  c.strokeStyle = skinD; c.lineWidth = 1.2; c.beginPath(); c.moveTo(10.6, -52.4); c.quadraticCurveTo(12.4, -50.6, 10.5, -49.6); c.stroke();
  c.fillStyle = INK; c.strokeStyle = INK;
  if (o.bigEyes) { c.fillStyle = '#fff'; c.beginPath(); c.ellipse(7.3, -52.6, 2.6, 3.1, 0, 0, TAU); c.fill(); c.lineWidth = 0.9; c.stroke();
    c.fillStyle = INK; c.beginPath(); c.arc(8, -52.3, 1.65, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(8.6, -53.1, 0.6, 0, TAU); c.fill(); }
  else { c.beginPath(); c.arc(7, -52, 1.5, 0, TAU); c.fill(); }
  c.fillStyle = INK; c.lineWidth = o.angry ? 2.3 : 1.6; c.beginPath();
  if (o.angry) { c.moveTo(3.6, -57.2); c.lineTo(10.2, -54.6); } else if (o.mouth === 'o') { c.moveTo(4.5, -56); c.quadraticCurveTo(7, -59, 10, -57.2); } else { c.moveTo(4.8, -56.6); c.quadraticCurveTo(7.5, -58.4, 10.2, -56.2); }
  c.stroke(); c.lineWidth = 1.5;
  if (o.mouth === 'o') { c.fillStyle = '#5a1414'; c.beginPath(); c.ellipse(8.5, -47.4, 1.8, 2.4, 0, 0, TAU); c.fill(); }
  else if (o.mouth === 'talk') { c.beginPath(); c.moveTo(7, -47.4); c.lineTo(10, -47.4 + Math.sin(ph * 2) * 0.8); c.stroke(); }
  else { c.beginPath(); c.arc(7.6, -49.2, 2.7, 0.15, Math.PI - 0.55); c.stroke(); }
  if (o.beard) { c.fillStyle = '#1d120d'; c.beginPath(); c.moveTo(4.6, -49.4); c.quadraticCurveTo(8.4, -51.6, 11.8, -49.2); c.quadraticCurveTo(8.4, -48.3, 4.6, -49.4); c.fill(); }
  // shemagh or ghutra, with the agal
  const wv = Math.sin(ph * 1.3) * 3 * (o.flap || 1), w2 = Math.cos(ph * 1.1) * 3 * (o.flap || 1), tipY = -45 + wv * 1.6 + (o.droop || 0);
  const scarfPath = () => { c.beginPath(); c.moveTo(10.5, -55); c.quadraticCurveTo(11, -63, 1, -63.5); c.quadraticCurveTo(-9, -63, -11, -54);
    c.quadraticCurveTo(-14, -46, -15, -38); c.quadraticCurveTo(-24, -40 + wv, -33, tipY);
    c.quadraticCurveTo(-22, -49 + w2, -10, -46); c.quadraticCurveTo(-5, -48, -4, -52); c.quadraticCurveTo(3, -57.5, 10.5, -55); c.closePath(); };
  scarfPath(); c.fillStyle = o.scarf; c.fill();
  c.save(); c.clip(); c.fillStyle = 'rgba(40,10,10,.16)'; c.fillRect(-40, -50, 34, 16); c.fillRect(-14, -64, 4, 30);
  c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-6, -61.5); c.quadraticCurveTo(2, -63.4, 8.5, -60); c.stroke(); c.restore();
  scarfPath(); c.strokeStyle = INK; c.lineWidth = 1.6; c.stroke();
  c.strokeStyle = o.fringe || '#f2ece4'; c.lineWidth = 1.1; c.beginPath();
  for (let k = 0; k < 4; k++) { const fx = -33 + k * 2.4, fy = tipY - 1.2 + k * 1.7; c.moveTo(fx, fy); c.lineTo(fx - 3.6, fy + 2.2 + Math.sin(ph * 2 + k) * 0.8); }
  c.stroke();
  if (o.messy) { c.fillStyle = o.scarf; c.strokeStyle = INK; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(-3, -63); c.quadraticCurveTo(-9, -71 + w2, -14, -69); c.quadraticCurveTo(-9, -64, -7, -61); c.closePath(); c.fill(); c.stroke(); }
  const at = o.agalTilt || 0, ay = -60.5 + (o.agalY || 0);
  c.strokeStyle = '#121212'; c.lineWidth = 2.4; c.beginPath(); c.ellipse(0, ay, 10.6, 2.6, at, 0, TAU); c.stroke(); c.lineWidth = 1.1; c.beginPath(); c.ellipse(0, ay + 2.3, 10.4, 2.3, at, 0.15, Math.PI - 0.15); c.stroke();
  const tx = -9.6, ty = ay + 2 - Math.sin(at) * 9;
  c.lineWidth = 1.2; c.fillStyle = '#121212'; c.beginPath(); c.moveTo(tx, ty); c.quadraticCurveTo(tx - 3 + wv * 0.3, ty + 6, tx - 4 + wv * 0.5, ty + 12); c.moveTo(tx + 1, ty); c.quadraticCurveTo(tx - 1 + wv * 0.3, ty + 6, tx - 1.5 + wv * 0.5, ty + 13); c.stroke();
  c.beginPath(); c.arc(tx - 4 + wv * 0.5, ty + 12.5, 1.1, 0, TAU); c.arc(tx - 1.5 + wv * 0.5, ty + 13.5, 1.1, 0, TAU); c.fill();
  c.restore();
  c.save(); c.translate(2, -41); limb(c, o.arm === 'wave' ? -1.42 + Math.sin(ph * 2) * 0.22 : o.arm === 'hips' ? -0.5 : -0.1, 15, 6, robe, hand(skin)); c.restore(); // 'wave': pointing out at the dunes
  c.restore();
}
const ABOOD = { s: 1, skin: '#c98b5a', skinD: '#a8704a', skinL: '#e0a978', robe: '#fbfaf4', robeD: '#dcd8cb', scarf: SHEMAGH, fringe: '#fff1e8', flap: 1.2, hs: 1.16, bigEyes: 1, agalTilt: -0.08 };
const BABA = { s: 1.38, skin: '#b97a4c', skinD: '#956039', skinL: '#cf9465', scarf: '#f4f3ee', fringe: '#dcd8cc', beard: 1, belly: 4, messy: 1, agalTilt: 0.32, agalY: -1, flap: 1.8, droop: 6, mouth: 'talk', arm: 'hips' };
function drawAvatar(cnv, ph, mood) { // the menu card: Abood in his car, turning slowly so you see him and the car from each side
  const c = cnv.getContext('2d'), S = cnv.width;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, S, S);
  c.fillStyle = '#e3ad68'; c.strokeStyle = INK; c.lineWidth = S / 62; c.beginPath(); c.moveTo(-5, S * 0.74); c.quadraticCurveTo(S * 0.3, S * 0.62, S * 0.62, S * 0.72); c.quadraticCurveTo(S * 0.85, S * 0.79, S + 5, S * 0.68); c.lineTo(S + 5, S + 5); c.lineTo(-5, S + 5); c.closePath(); c.fill(); c.stroke();
  const a = Math.PI / 2 + Math.sin(ph * 0.11) * 1.05;
  c.fillStyle = 'rgba(43,26,18,.2)'; c.beginPath(); c.ellipse(S / 2 + S * 0.02, S * 0.86, S * 0.3, S * 0.1, 0, 0, TAU); c.fill();
  drawCar3D(c, S / 2, S * 0.84, S / 300 * 1.72, { ang: a, steer: Math.cos(ph * 0.11) * 0.7, spin: ph * 0.6, speed: 150, t: ph * 0.2, mouth: mood === 'o' ? 'o' : '', col: COLORS[save.color] || COLORS.white, truck: save.truck });
}

// ---------- art: the car, a small 3D model drawn in code ----------
// The car is built from boxes, cylinders and lines in its own space (x forward, y right, z up), turned by its
// heading and by the slope under it, then drawn back to front. So it turns smoothly, tilts on the dunes,
// and Abood is seen at the wheel from every side.
const CS = 1.35, ZS = 0.85, VN = Math.hypot(ZS, 1), VY = ZS / VN, VZ = 1 / VN; // model scale; how far "up" moves a point up the screen; the direction to the viewer
const SUNX = -0.45, SUNY = -0.5, SUNZ = 0.74, EC = 0.819, ES = 0.574;          // the sun; the head is drawn as if seen from 35 degrees up, so the face shows
const shadeCache = new Map();
function shade(hex, f) {
  const q = Math.round(clamp(f, 0, 1.12) * 16), key = hex + q; let s = shadeCache.get(key);
  if (!s) { const n = parseInt(hex.slice(1), 16), k = q / 16; s = `rgb(${Math.min(255, (n >> 16) * k | 0)},${Math.min(255, (n >> 8 & 255) * k | 0)},${Math.min(255, (n & 255) * k | 0)})`; shadeCache.set(key, s); }
  return s;
}
function mFace(out, pts, col, cx, cy, cz, o) { // a flat polygon whose outside is the side facing away from (cx,cy,cz)
  const ax = pts[3] - pts[0], ay = pts[4] - pts[1], az = pts[5] - pts[2], bx = pts[6] - pts[0], by = pts[7] - pts[1], bz = pts[8] - pts[2];
  let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1, n = pts.length / 3; nx /= l; ny /= l; nz /= l;
  let mx = 0, my = 0, mz = 0; for (let i = 0; i < pts.length; i += 3) { mx += pts[i]; my += pts[i + 1]; mz += pts[i + 2]; } mx /= n; my /= n; mz /= n;
  if (nx * (mx - cx) + ny * (my - cy) + nz * (mz - cz) < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const it = { k: 'f', m: pts, n: [nx, ny, nz], c: [mx, my, mz], col }; if (o) Object.assign(it, o); out.push(it); return it;
}
function mHull(out, b, t, col, o) { // a box, or a tapered box: bottom and top rectangles as [x0, x1, y0, y1, z]
  const P = (r, i, j) => [i ? r[1] : r[0], j ? r[3] : r[2], r[4]], v = [P(b, 0, 0), P(b, 1, 0), P(b, 1, 1), P(b, 0, 1), P(t, 0, 0), P(t, 1, 0), P(t, 1, 1), P(t, 0, 1)];
  const cx = (b[0] + b[1] + t[0] + t[1]) / 4, cy = (b[2] + b[3] + t[2] + t[3]) / 4, cz = (b[4] + t[4]) / 2;
  for (const q of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) mFace(out, q.flatMap(i => v[i]), col, cx, cy, cz, o);
}
function mCyl(out, c, a, u, v, r, w, n, colSide, colCap) { // a wheel: centre, axle direction, and two directions across it
  const ring = s => { const p = []; for (let i = 0; i < n; i++) { const an = i / n * TAU, cs = Math.cos(an) * r, sn = Math.sin(an) * r; p.push(c[0] + a[0] * s + u[0] * cs + v[0] * sn, c[1] + a[1] * s + u[1] * cs + v[1] * sn, c[2] + a[2] * s + u[2] * cs + v[2] * sn); } return p; };
  const r0 = ring(-w / 2), r1 = ring(w / 2);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; mFace(out, [r0[i * 3], r0[i * 3 + 1], r0[i * 3 + 2], r0[j * 3], r0[j * 3 + 1], r0[j * 3 + 2], r1[j * 3], r1[j * 3 + 1], r1[j * 3 + 2], r1[i * 3], r1[i * 3 + 1], r1[i * 3 + 2]], colSide, c[0], c[1], c[2], { ink: '#0e0c0b', iw: 0.9 }); }
  mFace(out, r0, colCap, c[0], c[1], c[2]); mFace(out, r1, colCap, c[0], c[1], c[2]);
}
function mLine(out, pts, col, w, o) {
  let mx = 0, my = 0, mz = 0; const n = pts.length / 3; for (let i = 0; i < pts.length; i += 3) { mx += pts[i]; my += pts[i + 1]; mz += pts[i + 2]; }
  const it = { k: 'l', m: pts, c: [mx / n, my / n, mz / n], col, w }; if (o) Object.assign(it, o); out.push(it);
}
const TYRE = '#2a2623', STEEL = '#2f2a27';
// The trucks. Each has its own body and its own feel: wb and wt are half the wheelbase and half the track, rf and rr the front and rear wheel
// radius, ww the tyre width, lift how far the body is raised. Then what it changes in the driving: acc (engine, as a factor), grip, tip
// (how much slope it takes to roll), rr (drag of soft sand), cl (extra pull uphill), hop (how hard it leaves a crest), tank (extra fuel).
const TRUCKS = { // body: which of the three shapes it is built on
  classic: { lvl: 1, cost: 0, wb: 25, wt: 20, rf: 12.5, rr0: 12.5, ww: 10.5, lift: 0, acc: 1, grip: 0, tip: 0, rr: 0, cl: 0.6, hop: 1.15, tank: 0 },
  pickup: { lvl: 3, cost: 400, body: 'pickup', wb: 28, wt: 21, rf: 13, rr0: 13, ww: 10.5, lift: 1, acc: 0.98, grip: 0.35, tip: 0.045, rr: 0, cl: 0.7, hop: 1.1, tank: 20 },
  buggy: { lvl: 6, cost: 900, body: 'buggy', wb: 27, wt: 21, rf: 11, rr0: 14.5, ww: 9.5, lift: 0, acc: 1.17, grip: -0.25, tip: -0.03, rr: -5, cl: 0.55, hop: 1.3, tank: -10 },
  monster: { lvl: 10, cost: 2000, wb: 27, wt: 25, rf: 18, rr0: 18, ww: 13, lift: 11, acc: 1.06, grip: 0.5, tip: 0.085, rr: -9, cl: 1, hop: 1.2, tank: 10 },
  wagon: { lvl: 13, cost: 2800, wb: 32, wt: 22, rf: 15, rr0: 15, ww: 11.5, lift: 5, acc: 1.1, grip: 0.3, tip: 0.06, rr: -4, cl: 1.05, hop: 1.05, tank: 40 },   // a long desert wagon: the climber, with the biggest tank
  rally: { lvl: 15, cost: 3600, body: 'pickup', wb: 27, wt: 23.5, rf: 13, rr0: 13.5, ww: 12, lift: 0, acc: 1.27, grip: 0.65, tip: 0.03, rr: -5, cl: 0.6, hop: 1.1, tank: 0 }, // a low wide rally truck: the quickest, and it grips
  rail: { lvl: 18, cost: 4800, body: 'buggy', wb: 32, wt: 24, rf: 10, rr0: 17.5, ww: 12.5, lift: 2, acc: 1.32, grip: -0.1, tip: 0.01, rr: -9, cl: 0.85, hop: 1.5, tank: -15 }, // a long dune rail on huge back tyres: it flies
};
const truckOf = () => TRUCKS[save.truck] || TRUCKS.classic;
function buildCar(kind) { // the parts that never move
  const M = [], tk = TRUCKS[kind], lights = (x, y0) => { for (const y of [-9, -3, 3, 9]) mHull(M, [x - 1.5, x + 1.5, y - 2.4, y + 2.4, y0], [x - 1.5, x + 1.5, y - 2.4, y + 2.4, y0 + 4.5], '#ffd95a', { raw: 1 }); };
  const abood = () => { mLine(M, [9, 0, 25, 3.5, 0, 31.5], '#1b1715', 1.8);                                 // steering column
    mHull(M, [-12.5, -3.5, -7, 7, 21], [-12.5, -4.5, -8.8, 8.8, 39], '#fbfaf4');                               // Abood's kandura
    mLine(M, [-4.2, 0, 38.5, -3.8, 0, 31], '#cfc9ba', 0.9, { b: 0.5 }); };                                   // its tassel
  if (tk.body === 'buggy') { // a sand rail: a low narrow tub inside a cage of tubes, the engine out in the open at the back
    mHull(M, [-30, 27, -10, 10, 10], [-32, 29, -12, 12, 20], 'main');                                    // the tub
    mHull(M, [27, 39, -8, 8, 11], [28, 36, -5, 5, 18], 'main');                                          // nose
    mFace(M, [8, -3, 20.2, 28, -3, 20.2, 28, 3, 20.2, 8, 3, 20.2], 'trim', 18, 0, 0, { b: 0.6, noInk: 1 });
    mFace(M, [-17, -10.5, 20.2, 8, -10.5, 20.2, 8, 10.5, 20.2, -17, 10.5, 20.2], '#3a322c', 0, 0, 0, { b: 0.4 });
    mHull(M, [6, 9, -11, 11, 20], [6, 9, -11, 11, 27], 'dark');                                          // dashboard
    mHull(M, [-17, -12.5, -9.5, 9.5, 20], [-18, -13.5, -9.5, 9.5, 36], '#4a4440');                       // seat back
    mHull(M, [-38, -22, -9, 9, 18], [-37, -23, -8, 8, 29], '#4a4440');                                   // engine
    mHull(M, [-34, -26, -6, 6, 29], [-33, -27, -5, 5, 33], '#b3261e');                                   // its red cover
    for (const sg of [-1, 1]) { mLine(M, [-36, sg * 6, 26, -44, sg * 7, 30, -46, sg * 7, 38], '#8a817a', 2.6, { ol: 1 });     // exhausts
      mHull(M, [37, 39, sg * 5 - 2.4, sg * 5 + 2.4, 17], [37, 39, sg * 5 - 2.4, sg * 5 + 2.4, 21.5], '#fff3c4', { raw: 1 });  // headlights
      mHull(M, [-39, -38, sg * 7 - 2, sg * 7 + 2, 21], [-39, -38, sg * 7 - 2, sg * 7 + 2, 24], '#e8112d', { raw: 1 });
      mLine(M, [9, sg * 12, 20, 4, sg * 12, 46, -20, sg * 12, 58, -37, sg * 9, 29], 'trim', 2.6, { ol: 1 });                 // the cage, one side
      mLine(M, [-20, sg * 12, 58, -18, sg * 12, 20], 'trim', 2.6, { ol: 1 }); }
    mLine(M, [4, -12, 46, 4, 12, 46], 'trim', 2.6, { ol: 1 }); mLine(M, [-20, -12, 58, -20, 12, 58], 'trim', 2.6, { ol: 1 });
    lights(-20, 58.5); abood(); return M;
  }
  const pick = tk.body === 'pickup', bk = pick ? -47 : -36; // the pickup carries a long open load bed where the others have a rear deck
  mHull(M, [bk + 2, 30, -13, 13, 8], [bk, 33, -15, 15, 20], 'main');                                 // the tub
  mHull(M, [8, 33, -15, 15, 20], [11, 30, -12, 12, 26], 'main');                                     // bonnet
  mFace(M, [12, -3, 26.2, 29.5, -3, 26.2, 29.5, 3, 26.2, 12, 3, 26.2], 'trim', 20, 0, 0, { b: 0.6, noInk: 1 }); // racing stripe
  if (pick) { mFace(M, [-46, -13, 20.2, -18, -13, 20.2, -18, 13, 20.2, -46, 13, 20.2], '#5a4a3c', 0, 0, 0, { b: 0.3 });           // bed floor
    for (const sg of [-1, 1]) mHull(M, [-47, -18, sg * 14 - 1, sg * 14 + 1, 20], [-47, -18, sg * 14 - 1, sg * 14 + 1, 28.5], 'main'); // bed sides
    mHull(M, [-48, -46, -15, 15, 20], [-48, -46, -15, 15, 28.5], 'main');                              // tailgate
    mFace(M, [-48.2, -9, 22, -48.2, 9, 22, -48.2, 9, 26.5, -48.2, -9, 26.5], 'trim', 0, 0, 24, { b: 0.5, noInk: 1 });
    mHull(M, [-19, -17, -15, 15, 20], [-19, -17, -15, 15, 33], 'main');                                // back of the cab
    mHull(M, [-44, -34, -11, -1, 20.5], [-44, -34, -11, -1, 28], '#8a5a34'); mHull(M, [-43, -35, -10, -2, 28], [-43, -35, -10, -2, 30], '#6b3d1c'); // a crate of dates
    mHull(M, [-31, -25, 3, 10, 20.5], [-31, -25, 3, 10, 30], '#b3261e');                               // jerrycan
    mCyl(M, [-38, 6, 24], [0, 0, 1], [1, 0, 0], [0, 1, 0], 8.5, 6, 10, TYRE, '#3a3531'); }             // spare wheel, lying flat
  else { mHull(M, [-36, -16, -15, 15, 20], [-35, -17, -14, 14, 25], 'main');                           // rear deck
    mHull(M, [-33, -27, 5, 12, 25], [-33, -27, 5, 12, 34], '#b3261e');                                 // jerrycan
    mCyl(M, [-39.5, 0, 21], [1, 0, 0], [0, 1, 0], [0, 0, 1], 9, 6, 10, TYRE, '#3a3531'); }             // spare wheel
  mFace(M, [-16, -12.5, 20.2, 8, -12.5, 20.2, 8, 12.5, 20.2, -16, 12.5, 20.2], '#3a322c', 0, 0, 0, { b: 0.4 }); // cockpit floor
  mHull(M, [-16, 8, -15, -13, 20], [-16, 8, -15, -13, 27], 'main'); mHull(M, [-16, 8, 13, 15, 20], [-16, 8, 13, 15, 27], 'main'); // doors
  mHull(M, [6, 9, -13, 13, 20], [6, 9, -13, 13, 28], 'dark');                                        // dashboard
  mHull(M, [-17, -12.5, -9.5, 9.5, 20], [-18, -13.5, -9.5, 9.5, 36], '#4a4440');                     // seat back
  const gz = 25.6 + Math.max(0, tk.rf - 12.5 - tk.lift), gy = tk.wt - tk.ww / 2 - 0.5;               // mudguards sit just over the tyres
  for (const sg of [-1, 1]) {
    mHull(M, [33, 34.6, sg * 9 - 3, sg * 9 + 3, 20.5], [33, 34.6, sg * 9 - 3, sg * 9 + 3, 25], '#fff3c4', { raw: 1 });   // headlights
    mHull(M, [bk - 0.6, bk + 0.5, sg * 10 - 2.5, sg * 10 + 2.5, 21], [bk - 0.6, bk + 0.5, sg * 10 - 2.5, sg * 10 + 2.5, 24], '#e8112d', { raw: 1 }); // tail lights
    for (const wx of [-tk.wb, tk.wb]) { const y0 = sg > 0 ? Math.min(15, gy) : -gy - tk.ww - 1, y1 = sg > 0 ? gy + tk.ww + 1 : -Math.min(15, gy); mHull(M, [wx - 14, wx + 14, y0, y1, gz], [wx - 11, wx + 11, y0, y1, gz + 1.8], 'main'); }
  }
  mFace(M, [33.3, -5, 12.5, 33.3, 5, 12.5, 33.3, 5, 19, 33.3, -5, 19], '#2a2623', 0, 0, 16, { b: 0.5 });  // grille
  mLine(M, [-18, -14, 25, -21, -14, 58, -21, 14, 58, -18, 14, 25], STEEL, 2.8, { ol: 1 });           // roll bar, behind Abood
  mLine(M, [-21, -14, 58, -34, -13, 25], STEEL, 2.4, { ol: 1 }); mLine(M, [-21, 14, 58, -34, 13, 25], STEEL, 2.4, { ol: 1 });
  lights(-21, 58.5);                                                                                 // roof lights
  mLine(M, [9, -13, 27, 6.5, -13, 39, 6.5, 13, 39, 9, 13, 27], STEEL, 1.8);                          // windscreen frame
  mFace(M, [9, -13, 27, 6.5, -13, 39, 6.5, 13, 39, 9, 13, 27], '#cfeef4', 0, 0, 33, { ds: 1, raw: 1, a: 0.3, noInk: 1 });
  mLine(M, [34, -13, 11, 38, -13, 21, 38, 13, 21, 34, 13, 11], '#8a817a', 2.4, { ol: 1 }); mLine(M, [38, -13, 16, 38, 13, 16], '#8a817a', 2, { ol: 1 }); // bull bar
  abood(); return M;
}
const MODELS = {}, carItems = [], modelOf = kind => MODELS[kind] || (MODELS[kind] = buildCar(kind));
const comb = (a, ka, b, kb, c, kc) => { const x = a[0] * ka + b[0] * kb + c[0] * kc, y = a[1] * ka + b[1] * kb + c[1] * kc, z = a[2] * ka + b[2] * kb + c[2] * kc, l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
function drawHead(c, hx, hy, r, f, s, u, mouth, sc) { // Abood's head: red shemagh, black agal, big eyes
  const hp = (v, m) => [hx + v[0] * m, hy + (v[1] * ES - v[2] * EC) * m], see = v => v[1] * EC + v[2] * ES;
  c.fillStyle = SHEMAGH; c.beginPath(); c.arc(hx, hy, r, 0, TAU); c.fill();
  c.save(); c.clip();
  const fd = comb(f, 1, u, -0.2, s, 0);
  if (see(fd) > -0.4) {
    let p = hp(fd, r * 0.5); const g = c.createRadialGradient(p[0], p[1] - r * 0.2, r * 0.1, p[0], p[1], r * 0.8); g.addColorStop(0, '#e0a978'); g.addColorStop(0.6, '#c98b5a'); g.addColorStop(1, '#a8704a');
    c.fillStyle = g; c.beginPath(); c.arc(p[0], p[1], r * 0.74, 0, TAU); c.fill(); c.strokeStyle = 'rgba(43,26,18,.55)'; c.lineWidth = 1.1 * sc; c.stroke();
    const look = hp(f, r * 0.07);
    for (const sd of [-1, 1]) { const e = comb(f, 0.86, s, sd * 0.5, u, 0.2); if (see(e) < 0.12) continue; p = hp(e, r * 0.93);
      c.fillStyle = '#fff'; c.strokeStyle = INK; c.lineWidth = 0.9 * sc; c.beginPath(); c.ellipse(p[0], p[1], r * 0.23, r * 0.26, 0, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = INK; c.beginPath(); c.arc(p[0] + look[0] - hx, p[1] + look[1] - hy, r * 0.14, 0, TAU); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(p[0] + look[0] - hx + r * 0.05, p[1] + look[1] - hy - r * 0.06, r * 0.05, 0, TAU); c.fill(); }
    for (const sd of [-1, 1]) { const ch = comb(f, 0.8, s, sd * 0.62, u, -0.22); if (see(ch) < 0.3) continue; p = hp(ch, r * 0.93); c.fillStyle = 'rgba(240,110,110,.4)'; c.beginPath(); c.arc(p[0], p[1], r * 0.13, 0, TAU); c.fill(); }
    const m = comb(f, 1, u, -0.3, s, 0);
    if (see(m) > 0.25) { p = hp(m, r * 0.93); c.strokeStyle = INK; c.lineWidth = 1.4 * sc; c.beginPath();
      if (mouth === 'o') { c.fillStyle = '#5a1414'; c.ellipse(p[0], p[1] - r * 0.05, r * 0.15, r * 0.19, 0, 0, TAU); c.fill(); c.stroke(); }
      else { c.arc(p[0], p[1] - r * 0.14, r * 0.2, 0.12 * Math.PI, 0.88 * Math.PI); c.stroke(); } }
  }
  c.restore();
  c.beginPath(); for (let i = 0; i < 16; i++) { const an = i / 16 * TAU, cs = Math.cos(an) * 0.82, sn = Math.sin(an) * 0.82, p = hp([u[0] * 0.5 + f[0] * cs + s[0] * sn, u[1] * 0.5 + f[1] * cs + s[1] * sn, u[2] * 0.5 + f[2] * cs + s[2] * sn], r); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
  c.closePath(); c.fillStyle = SHEMAGH; c.fill(); c.strokeStyle = '#121212'; c.lineWidth = 2.5 * sc; c.stroke();     // the top of the shemagh, ringed by the agal
  c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 1.3 * sc; c.beginPath(); c.arc(hx, hy - r * 0.42, r * 0.36, Math.PI * 1.15, Math.PI * 1.7); c.stroke();
  c.strokeStyle = INK; c.lineWidth = 1.5 * sc; c.beginPath(); c.arc(hx, hy, r, 0, TAU); c.stroke();
}
// o: ang (heading), pit and rol (tilt), lift (height off the ground), steer, spin (wheel turn), speed, lat (sideways speed), t, air, mouth, col
function drawCar3D(c, x, y, sc, o) {
  const GA = c.globalAlpha, col = o.col, k = CS * sc, th = o.pit || 0, ph = o.rol || 0, cp = Math.cos(th), sp = Math.sin(th), cr = Math.cos(ph), sr = Math.sin(ph), ca = Math.cos(o.ang), sa = Math.sin(o.ang);
  const yaw = (vx, vy, vz) => [vx * ca - vy * sa, vx * sa + vy * ca, vz];
  const F = yaw(cp, 0, sp), R = yaw(-sp * sr, cr, cp * sr), U = yaw(-sp * cr, -sr, cp * cr), oy = y - (o.lift || 0) * 0.7 * sc;
  const st = (o.steer || 0) * 0.5, spd = o.speed || 0, tt = o.t || 0, spin = o.spin || 0, D = [], Wl = [], kind = TRUCKS[o.truck] ? o.truck : 'classic', tk = TRUCKS[kind], lift = tk.lift;
  // wheels: the front pair turns with the steering, all four spin
  for (const [fx, fy] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    const front = fx > 0, rad = front ? tk.rf : tk.rr0, s = front ? st : 0, a = [-Math.sin(s), Math.cos(s), 0], u = [Math.cos(s), Math.sin(s), 0], v = [0, 0, 1], sg = fy, cx = fx * tk.wb, cy = fy * tk.wt, cz = rad, hr = rad * 0.53;
    mCyl(Wl, [cx, cy, cz], a, u, v, rad, tk.ww, 12, TYRE, '#3a3531');
    const hub = [], hx = cx + a[0] * sg * (tk.ww / 2 + 0.35), hy = cy + a[1] * sg * (tk.ww / 2 + 0.35); for (let i = 0; i < 6; i++) { const an = spin + i / 6 * TAU, cs = Math.cos(an) * hr, sn = Math.sin(an) * hr; hub.push(hx + u[0] * cs, hy + u[1] * cs, cz + sn); }
    const hf = mFace(Wl, hub, '#d9cfbd', cx, cy, cz, { b: 0.8 });
    mLine(Wl, [hub[0], hub[1], hub[2], hub[9], hub[10], hub[11]], '#6b635c', 1.3, { b: 1.2, n: hf.n }); mLine(Wl, [hub[3], hub[4], hub[5], hub[12], hub[13], hub[14]], '#6b635c', 1.3, { b: 1.2, n: hf.n });
    if (lift > 4) mLine(Wl, [cx, fy * (tk.wt - tk.ww / 2 - 1), cz, cx * 0.8, fy * 9, 8 + lift], '#e0a72a', 2.6, { ol: 1, b: -2 }); // a lifted truck shows its springs
  }
  for (const it of Wl) it.w = 1; // wheels stay on the ground; everything else rides at the body's height
  // Abood: arms on the wheel (up in the air on a jump), the steering wheel, the tail of his shemagh streaming back
  const up = o.air, hl = up ? [-3, -15, 64] : [2.6 - st * 2.4, -4.4, 31.8 + st * 2], hr = up ? [-3, 15, 64] : [2.6 + st * 2.4, 4.4, 31.8 - st * 2];
  mLine(D, [-8, -9, 37, hl[0], hl[1], hl[2]], '#fbfaf4', 4.6, { ol: 1 }); mLine(D, [-8, 9, 37, hr[0], hr[1], hr[2]], '#fbfaf4', 4.6, { ol: 1 });
  D.push({ k: 'd', c: hl, r: 3, col: '#c98b5a' }, { k: 'd', c: hr, r: 3, col: '#c98b5a' });
  const ring = []; for (let i = 0; i <= 10; i++) { const an = i / 10 * TAU + st * 2, cs = Math.cos(an) * 4.8, sn = Math.sin(an) * 4.8; ring.push(3.5 - sn * 0.45, cs, 31.5 + sn * 0.89); } mLine(D, ring, '#1b1715', 2);
  const fl = clamp(Math.abs(spd) * 0.07, 0, 20), wv = Math.sin(tt * 10) * (1.5 + fl * 0.12), lat = clamp(-(o.lat || 0) * 0.05, -7, 7), tx = -20 - fl, tz = 51 - Math.max(0, 16 - fl) + wv * 0.5;
  mFace(D, [-16, -8, 52, -16, 8, 52, -13.6, 9.4, 39, -13.6, -9.4, 39], SHEMAGH, -7, 0, 45, { ds: 1 });                    // shemagh over the shoulders
  mFace(D, [-17, -6.5, 55, -17, 6.5, 55, tx, lat + wv + 3.5, tz, tx, lat + wv - 3.5, tz], SHEMAGH, -7, 0, 20, { ds: 1 }); // and its tail
  mLine(D, [tx, lat + wv - 3.5, tz, tx, lat + wv + 3.5, tz], '#fff1e8', 1.6);
  D.push({ k: 'h', c: [-7, 0, 52], r: 12.5 });
  // the whip mast every dune car carries, with the UAE flag, leaning back with the speed
  const ln = clamp(-spd * 0.05, -15, 5) + Math.sin(tt * 9) * 1.2, bx = -34, by = -13, mx = bx + ln, my = by + lat, mz = 80;
  mLine(D, [bx, by, 25, bx + ln * 0.3, by + lat * 0.3, 52, mx, my, mz], INK, 1.2);
  const fw = Math.sin(tt * 12) * 1.5, band = (z0, z1, hex) => mFace(D, [mx - 4, my, mz - z0, mx - 15, my + fw, mz - z0, mx - 15, my + fw, mz - z1, mx - 4, my, mz - z1], hex, 0, 0, 0, { ds: 1, raw: 1, iw: 0.7 });
  band(0, 3, '#00732f'); band(3, 6, '#ffffff'); band(6, 9, '#111111'); mFace(D, [mx, my, mz, mx - 4, my, mz, mx - 4, my, mz - 9, mx, my, mz - 9], '#e8112d', 0, 0, 0, { ds: 1, raw: 1, iw: 0.7 });
  // sort back to front, dropping faces that point away
  carItems.length = 0;
  const add = it => {
    if (it.n) { const n = it.n, nx = F[0] * n[0] + R[0] * n[1] + U[0] * n[2], ny = F[1] * n[0] + R[1] * n[1] + U[1] * n[2], nz = F[2] * n[0] + R[2] * n[1] + U[2] * n[2], vis = ny * VY + nz * VZ;
      if (vis <= 0.02 && !it.ds) return; it.f = 0.72 + 0.4 * Math.max(0, (nx * SUNX + ny * SUNY + nz * SUNZ) * (vis < 0 ? -1 : 1)); }
    const m = it.c, mz = m[2] + (it.w ? 0 : lift); it.d = (F[1] * m[0] + R[1] * m[1] + U[1] * mz) * VY + (F[2] * m[0] + R[2] * m[1] + U[2] * mz) * VZ + (it.b || 0); carItems.push(it);
  };
  for (const it of modelOf(kind)) add(it); for (const it of D) add(it); for (const it of Wl) add(it);
  carItems.sort((a, b) => a.d - b.d);
  let zo = 0; // the height added to the part being drawn
  const path = m => { c.beginPath(); for (let i = 0; i < m.length; i += 3) { const z = m[i + 2] + zo, X = F[0] * m[i] + R[0] * m[i + 1] + U[0] * z, Y = F[1] * m[i] + R[1] * m[i + 1] + U[1] * z, Z = F[2] * m[i] + R[2] * m[i + 1] + U[2] * z; if (i) c.lineTo(x + X * k, oy + (Y - ZS * Z) * k); else c.moveTo(x + X * k, oy + (Y - ZS * Z) * k); } };
  const pt = m => { const z = m[2] + zo, X = F[0] * m[0] + R[0] * m[1] + U[0] * z, Y = F[1] * m[0] + R[1] * m[1] + U[1] * z, Z = F[2] * m[0] + R[2] * m[1] + U[2] * z; return [x + X * k, oy + (Y - ZS * Z) * k]; };
  c.lineJoin = 'round'; c.lineCap = 'round';
  for (const it of carItems) {
    const hex = it.col && (it.col[0] === '#' ? it.col : col[it.col]); zo = it.w ? 0 : lift;
    if (it.k === 'f') { path(it.m); c.closePath(); if (it.a) c.globalAlpha = it.a * GA; c.fillStyle = it.raw ? hex : shade(hex, it.f); c.fill(); if (it.a) c.globalAlpha = GA;
      if (!it.noInk) { c.strokeStyle = it.ink || INK; c.lineWidth = (it.iw || 1.25) * sc; c.stroke(); } }
    else if (it.k === 'l') { path(it.m); if (it.ol) { c.strokeStyle = INK; c.lineWidth = (it.w + 1.7) * k; c.stroke(); } c.strokeStyle = hex; c.lineWidth = it.w * k; c.stroke(); }
    else if (it.k === 'd') { const p = pt(it.c); c.fillStyle = hex; c.strokeStyle = INK; c.lineWidth = 1.2 * sc; c.beginPath(); c.arc(p[0], p[1], it.r * k, 0, TAU); c.fill(); c.stroke(); }
    else { const p = pt(it.c), hy = st * 0.7, ch = Math.cos(hy), sh = Math.sin(hy);
      drawHead(c, p[0], p[1], it.r * k, [F[0] * ch + R[0] * sh, F[1] * ch + R[1] * sh, F[2] * ch + R[2] * sh], [R[0] * ch - F[0] * sh, R[1] * ch - F[1] * sh, R[2] * ch - F[2] * sh], U, o.mouth, sc); }
  }
}

// ---------- art: scenery, drawn standing up on the sand (feet at 0,0) ----------
const ink = (c, w = 1.6) => { c.strokeStyle = INK; c.lineWidth = w; };
const fs = c => { c.fill(); c.stroke(); };
function uaeFlag(c, x, y, w, h) { c.fillStyle = '#00732f'; c.fillRect(x, y, w, h / 3); c.fillStyle = '#fff'; c.fillRect(x, y + h / 3, w, h / 3); c.fillStyle = '#111'; c.fillRect(x, y + h * 2 / 3, w, h / 3); c.fillStyle = '#e8112d'; c.fillRect(x, y, w * 0.28, h); ink(c, 1.3); c.strokeRect(x, y, w, h); }
function aPalm(c) {
  ink(c); c.fillStyle = '#9a6a3c'; c.beginPath(); c.moveTo(-5, 0); c.quadraticCurveTo(-1, -40, 3, -72); c.lineTo(9, -72); c.quadraticCurveTo(6, -40, 6, 0); c.closePath(); fs(c);
  c.strokeStyle = 'rgba(43,26,18,.45)'; c.lineWidth = 1.1; for (let i = 1; i < 8; i++) { c.beginPath(); c.moveTo(-4 + i * 0.9, -i * 9); c.lineTo(6 + i * 0.3, -i * 9 - 3); c.stroke(); }
  ink(c, 1.5);
  for (const [a, l, col] of [[-3.5, 30, '#3c9a58'], [0.35, 30, '#2f7d4a'], [-2.95, 40, '#2f7d4a'], [-0.2, 40, '#3c9a58'], [-2.4, 44, '#3c9a58'], [-0.75, 44, '#2f7d4a'], [-1.9, 40, '#2f7d4a'], [-1.25, 40, '#3c9a58']]) {
    const ex = 6 + Math.cos(a) * l, ey = -74 + Math.sin(a) * l * 0.8 + 14, mx = 6 + Math.cos(a) * l * 0.5, my = -74 + Math.sin(a) * l * 0.9 - 6;
    c.fillStyle = col; c.beginPath(); c.moveTo(6, -75); c.quadraticCurveTo(mx, my - 8, ex, ey); c.quadraticCurveTo(mx, my + 5, 6, -71); c.closePath(); fs(c);
  }
  c.fillStyle = '#c9772b'; c.beginPath(); c.ellipse(1, -64, 4, 6, 0.3, 0, TAU); fs(c); c.beginPath(); c.ellipse(11, -63, 3.5, 5.5, -0.3, 0, TAU); fs(c);
}
function aTent(c) { // bayt al-sha'ar: the black goat-hair tent with a red sadu band
  ink(c); c.fillStyle = '#f3e3c2'; c.beginPath(); c.moveTo(-70, 0); c.lineTo(-62, -34); c.lineTo(62, -34); c.lineTo(70, 0); c.closePath(); fs(c);
  c.fillStyle = SHEMAGH; c.beginPath(); c.roundRect(-50, -12, 38, 10, 4); fs(c); c.fillStyle = '#1f7a74'; c.beginPath(); c.roundRect(10, -12, 38, 10, 4); fs(c);
  c.strokeStyle = '#fffaf0'; c.lineWidth = 1.2; c.beginPath(); for (let i = -46; i < -14; i += 6) { c.moveTo(i, -11); c.lineTo(i, -3); } for (let i = 14; i < 46; i += 6) { c.moveTo(i, -11); c.lineTo(i, -3); } c.stroke();
  ink(c); c.fillStyle = '#2f2622'; c.beginPath(); c.moveTo(-86, -30); c.lineTo(-58, -52); c.lineTo(-30, -44); c.lineTo(0, -60); c.lineTo(30, -44); c.lineTo(58, -52); c.lineTo(86, -30); c.lineTo(74, -24); c.lineTo(-74, -24); c.closePath(); fs(c);
  c.fillStyle = SHEMAGH; c.fillRect(-74, -30, 148, 5); c.fillStyle = '#fffaf0'; for (let i = -70; i < 70; i += 12) { c.beginPath(); c.moveTo(i, -25); c.lineTo(i + 6, -30); c.lineTo(i + 12, -25); c.fill(); }
  ink(c, 1.3); c.strokeRect(-74, -30, 148, 5);
  c.strokeStyle = '#6b4a2b'; c.lineWidth = 3; c.beginPath(); c.moveTo(-62, 0); c.lineTo(-62, -30); c.moveTo(0, 0); c.lineTo(0, -30); c.moveTo(62, 0); c.lineTo(62, -30); c.stroke();
  ink(c, 1.2); c.beginPath(); c.moveTo(-86, -30); c.lineTo(-100, 0); c.moveTo(86, -30); c.lineTo(100, 0); c.stroke();
}
function aFire(c) {
  ink(c); c.fillStyle = '#6b4a2b'; c.save(); c.rotate(0.25); c.beginPath(); c.roundRect(-14, -5, 28, 6, 3); fs(c); c.restore(); c.save(); c.rotate(-0.25); c.beginPath(); c.roundRect(-14, -5, 28, 6, 3); fs(c); c.restore();
  c.fillStyle = '#f28c28'; c.beginPath(); c.moveTo(-8, -4); c.quadraticCurveTo(-12, -16, -2, -26); c.quadraticCurveTo(0, -18, 5, -22); c.quadraticCurveTo(12, -12, 8, -4); c.closePath(); fs(c);
  c.fillStyle = '#ffe07a'; c.beginPath(); c.moveTo(-3, -5); c.quadraticCurveTo(-5, -12, 0, -17); c.quadraticCurveTo(5, -11, 3, -5); c.closePath(); c.fill();
  c.fillStyle = '#e0a72a'; c.beginPath(); c.moveTo(20, 0); c.lineTo(18, -9); c.quadraticCurveTo(24, -19, 30, -9); c.lineTo(28, 0); c.closePath(); fs(c); // the dallah coffee pot
  c.beginPath(); c.moveTo(30, -10); c.lineTo(37, -14); c.stroke(); c.beginPath(); c.arc(16, -7, 4, Math.PI * 0.6, Math.PI * 1.5); c.stroke();
}
function aFort(c) {
  ink(c); c.fillStyle = '#d8a25f';
  c.beginPath(); c.moveTo(-70, 0); c.lineTo(-70, -58); for (let x = -70; x < 90; x += 16) { c.lineTo(x, -66); c.lineTo(x + 8, -66); c.lineTo(x + 8, -58); c.lineTo(x + 16, -58); } c.lineTo(90, 0); c.closePath(); fs(c);
  c.fillStyle = 'rgba(120,70,30,.18)'; c.fillRect(-70, -22, 160, 22);
  c.fillStyle = '#e3b271'; c.beginPath(); c.moveTo(-96, 0); c.lineTo(-92, -92); c.lineTo(-88, -100); c.lineTo(-80, -92); c.lineTo(-72, -100); c.lineTo(-64, -92); c.lineTo(-56, -100); c.lineTo(-52, -92); c.lineTo(-48, 0); c.closePath(); fs(c);
  c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(-90, -90, 10, 90);
  c.fillStyle = '#1f7a74'; c.beginPath(); c.moveTo(-4, 0); c.lineTo(-4, -26); c.quadraticCurveTo(10, -44, 24, -26); c.lineTo(24, 0); c.closePath(); fs(c);
  c.beginPath(); c.moveTo(10, 0); c.lineTo(10, -35); c.stroke(); c.fillStyle = '#e0a72a'; for (const [x, y] of [[3, -10], [3, -20], [17, -10], [17, -20]]) { c.beginPath(); c.arc(x, y, 1.3, 0, TAU); c.fill(); }
  c.fillStyle = '#4a2d18'; for (const x of [-34, 48, 70]) { c.beginPath(); c.roundRect(x, -44, 8, 14, 4); fs(c); } c.beginPath(); c.roundRect(-76, -70, 8, 14, 4); fs(c);
  c.strokeStyle = '#6b4a2b'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-72, -98); c.lineTo(-72, -132); c.stroke(); uaeFlag(c, -72, -132, 28, 15);
}
// Animals of the Liwa sands, drawn side-on and facing right, in four walking frames (q = 0..3).
function tube(c, p, w, col) { // a limb or horn: a thick line with an ink edge
  c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.strokeStyle = INK; c.lineWidth = w + 2.6; c.stroke(); c.strokeStyle = col; c.lineWidth = w; c.stroke();
}
function leg(c, hx, hy, a, up, lo, w, col, back, foot, band) { // hip, swing, upper and lower length; hind legs bend the other way
  const kx = hx + Math.sin(a) * up, ky = hy + Math.cos(a) * up, b = a * 0.4 + (back ? -0.2 : 0.12), sx = Math.sin(b), cy = Math.cos(b), fx = kx + sx * lo, fy = ky + cy * lo;
  tube(c, [kx, ky, fx, fy], w * 0.7, col); tube(c, [hx, hy, kx, ky], w, col);
  if (band) { c.strokeStyle = band; c.lineWidth = w * 0.7; c.beginPath(); c.moveTo(kx + sx * lo * 0.7, ky + cy * lo * 0.7); c.lineTo(kx + sx * lo * 0.9, ky + cy * lo * 0.9); c.stroke(); }
  c.fillStyle = foot; c.strokeStyle = INK; c.lineWidth = 1.3; c.beginPath(); c.ellipse(fx + 1.2, fy, w * 0.72, w * 0.42, 0, 0, TAU); c.fill(); c.stroke();
}
function aCamel(c, q) { // the dromedary: one hump, long curved neck, long legs on broad pads, a red rope halter
  const A = q * Math.PI / 2, sw = o => Math.sin(A + o) * 0.3, body = '#d6ab70', dark = '#b3884f', pad = '#8a6a44';
  leg(c, -18, -54, sw(0), 26, 27, 7, dark, 1, pad); leg(c, 20, -54, sw(Math.PI), 26, 27, 6.4, dark, 0, pad);
  tube(c, [-31, -66, -36, -54, -35, -44], 2.6, body); c.fillStyle = '#6b4a2b'; c.beginPath(); c.ellipse(-35, -40, 2.6, 5, 0.1, 0, TAU); c.fill();
  const shape = () => { c.beginPath(); c.moveTo(-30, -66); c.bezierCurveTo(-30, -82, -20, -84, -14, -92); c.quadraticCurveTo(-6, -106, 4, -90); c.quadraticCurveTo(10, -82, 18, -82);
    c.bezierCurveTo(28, -84, 30, -104, 40, -110); c.quadraticCurveTo(46, -115, 54, -109); c.lineTo(62, -101); c.quadraticCurveTo(65, -96, 58, -94.5); c.quadraticCurveTo(50, -95, 46, -98);
    c.bezierCurveTo(39, -88, 35, -66, 22, -56); c.quadraticCurveTo(0, -45, -22, -52); c.quadraticCurveTo(-32, -56, -30, -66); c.closePath(); };
  const g = c.createLinearGradient(0, -108, 0, -46); g.addColorStop(0, '#ecd09c'); g.addColorStop(0.45, body); g.addColorStop(1, dark);
  shape(); c.fillStyle = g; c.fill(); c.save(); c.clip();
  c.fillStyle = 'rgba(120,80,40,.18)'; c.beginPath(); c.ellipse(-2, -50, 30, 8, 0, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.ellipse(-8, -96, 9, 4, -0.2, 0, TAU); c.fill();
  c.strokeStyle = 'rgba(120,80,40,.45)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-12, -96); c.lineTo(-10, -90); c.moveTo(-6, -99); c.lineTo(-5, -92); c.moveTo(0, -95); c.lineTo(0, -89); c.moveTo(24, -78); c.quadraticCurveTo(30, -84, 32, -94); c.stroke(); c.restore();
  shape(); c.strokeStyle = INK; c.lineWidth = 1.6; c.stroke();
  c.fillStyle = body; c.beginPath(); c.moveTo(41, -110); c.quadraticCurveTo(38, -118, 43, -116); c.quadraticCurveTo(45, -113, 45, -110); c.closePath(); c.fill(); c.stroke();      // ear
  c.strokeStyle = SHEMAGH; c.lineWidth = 1.7; c.beginPath(); c.moveTo(56.5, -106.5); c.lineTo(57.5, -95); c.moveTo(56.8, -104); c.lineTo(45, -109); c.moveTo(57, -97); c.quadraticCurveTo(50, -84, 44, -80); c.stroke(); // halter and rope
  c.fillStyle = INK; c.beginPath(); c.ellipse(51, -106, 1.6, 1.3, 0, 0, TAU); c.fill(); c.strokeStyle = INK; c.lineWidth = 1.1; c.beginPath(); c.moveTo(48.6, -108); c.lineTo(53.6, -107.6); c.moveTo(60.5, -100.5); c.lineTo(62, -99.5); c.moveTo(58, -97.4); c.lineTo(63, -97.8); c.stroke();
  leg(c, -24, -53, sw(Math.PI), 26, 26, 7.4, body, 1, pad); leg(c, 15, -53, sw(0), 26, 26, 6.8, body, 0, pad);
}
function aOryx(c, q) { // Arabian oryx: bright white, brown legs with white above the hooves, black face stripes, long ringed horns, tufted tail
  const A = q * Math.PI / 2, sw = o => Math.sin(A + o) * 0.3, white = '#f8f6f0', brown = '#5b3b25', far = '#452b1a', hoof = '#1d1410', mark = '#33211a';
  leg(c, -14, -41, sw(0), 19, 21, 4.6, far, 1, hoof); leg(c, 16, -41, sw(Math.PI), 19, 21, 4.4, far, 0, hoof);
  tube(c, [-24, -58, -29, -47, -28, -38], 2, white); c.fillStyle = mark; c.beginPath(); c.ellipse(-28, -33, 2.6, 5.4, 0.1, 0, TAU); c.fill();
  for (const [x0, x1, x2] of [[30, 20, 13], [27.5, 16, 7]]) { tube(c, [x0, -85, x1, -108, x2, -131], 2.3, '#3a2a20');       // horns, nearly straight, ringed on the lower half
    c.strokeStyle = 'rgba(255,240,220,.4)'; c.lineWidth = 0.9; c.beginPath(); for (let i = 1; i < 7; i++) { const k = i / 12, hx = x0 + (x1 - x0) * k * 2, hy = -85 - 23 * k * 2; c.moveTo(hx - 1.2, hy - 0.5); c.lineTo(hx + 1.2, hy + 0.5); } c.stroke(); }
  const shape = () => { c.beginPath(); c.moveTo(-25, -56); c.bezierCurveTo(-24, -68, -8, -66, 2, -66); c.quadraticCurveTo(10, -73, 16, -68); c.quadraticCurveTo(20, -78, 26, -85);
    c.quadraticCurveTo(37, -85, 43, -68); c.quadraticCurveTo(44.5, -63, 40, -63); c.quadraticCurveTo(34, -66, 30, -70); c.quadraticCurveTo(28, -58, 22, -50); c.quadraticCurveTo(0, -36, -18, -42); c.quadraticCurveTo(-27, -46, -25, -56); c.closePath(); };
  const g = c.createLinearGradient(0, -84, 0, -38); g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, white); g.addColorStop(1, '#d6d0c2');
  shape(); c.fillStyle = g; c.fill(); c.save(); c.clip();
  c.strokeStyle = '#8a6a4a'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(20, -49); c.quadraticCurveTo(0, -36.5, -18, -42.5); c.stroke();                       // brown line along the belly
  c.fillStyle = mark; c.save(); c.translate(37.5, -73); c.rotate(1.02); c.beginPath(); c.ellipse(0, 0, 6.5, 2.5, 0, 0, TAU); c.fill(); c.restore();           // nose blaze
  c.beginPath(); c.ellipse(29, -83.5, 3.4, 2, 0.5, 0, TAU); c.fill();                                                                                         // forehead patch
  c.strokeStyle = mark; c.lineWidth = 2.3; c.beginPath(); c.moveTo(27.5, -84); c.quadraticCurveTo(30, -76, 36, -65); c.stroke();                               // stripe from the horn, across the eye, to the mouth
  c.lineWidth = 2; c.beginPath(); c.moveTo(22, -74); c.quadraticCurveTo(25, -68, 30, -68.5); c.stroke(); c.restore();                                         // throat stripe
  shape(); c.strokeStyle = INK; c.lineWidth = 1.6; c.stroke();
  c.fillStyle = white; c.beginPath(); c.moveTo(25, -84); c.quadraticCurveTo(17, -90, 18, -84); c.quadraticCurveTo(20, -81, 24, -81); c.closePath(); c.fill(); c.stroke();   // ear
  c.fillStyle = '#0d0907'; c.beginPath(); c.arc(31, -77.6, 1.4, 0, TAU); c.fill(); c.beginPath(); c.arc(42, -65.4, 0.9, 0, TAU); c.fill();
  leg(c, -20, -42, sw(Math.PI), 19, 21, 5, brown, 1, hoof, white); leg(c, 12, -42, sw(0), 19, 21, 4.8, brown, 0, hoof, white);
}
function aGazelle(c, q) { // reem, the Arabian sand gazelle: pale sandy back, white belly and face, curved ringed horns, short black tail
  const A = q * Math.PI / 2, sw = o => Math.sin(A + o) * 0.34, sandy = '#e3c690', far = '#c9a973', hoof = '#2a1c14';
  leg(c, -9, -28, sw(0), 13, 15, 3, far, 1, hoof); leg(c, 11, -28, sw(Math.PI), 13, 15, 2.8, far, 0, hoof);
  tube(c, [-16, -40, -19.5, -34], 2.2, '#231710');
  tube(c, [18.5, -60, 16, -70, 20, -79], 1.7, '#2a1c14'); tube(c, [16.5, -60, 12, -70, 14.5, -80], 1.7, '#2a1c14');
  const shape = () => { c.beginPath(); c.moveTo(-16, -38); c.bezierCurveTo(-15, -48, -4, -46, 4, -46); c.quadraticCurveTo(10, -48, 13, -57); c.quadraticCurveTo(14, -61, 16, -61.5);
    c.quadraticCurveTo(22, -62, 25.5, -54); c.quadraticCurveTo(26, -51, 22.5, -51); c.quadraticCurveTo(19.5, -52, 18, -48); c.quadraticCurveTo(17, -40, 12, -32); c.quadraticCurveTo(0, -26, -11, -30); c.quadraticCurveTo(-17, -32, -16, -38); c.closePath(); };
  shape(); c.fillStyle = sandy; c.fill(); c.save(); c.clip();
  c.fillStyle = '#fbf8f0'; c.beginPath(); c.ellipse(-1, -28, 17, 6.5, -0.08, 0, TAU); c.fill(); c.beginPath(); c.ellipse(21, -56, 6, 6, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(-16, -37, 3.6, 5, 0, 0, TAU); c.fill();
  c.strokeStyle = 'rgba(150,110,60,.55)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-13, -34.5); c.quadraticCurveTo(0, -32, 13, -35.5); c.stroke(); c.restore();
  shape(); c.strokeStyle = INK; c.lineWidth = 1.4; c.stroke();
  c.fillStyle = sandy; c.beginPath(); c.moveTo(14, -60.5); c.quadraticCurveTo(7, -67, 8.5, -60); c.quadraticCurveTo(10.5, -57.5, 13.5, -57.5); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = '#0d0907'; c.beginPath(); c.arc(19.6, -56.6, 1.2, 0, TAU); c.fill(); c.beginPath(); c.arc(24.6, -52.6, 0.8, 0, TAU); c.fill();
  leg(c, -12, -29, sw(Math.PI), 13, 15, 3.2, sandy, 1, hoof); leg(c, 8, -29, sw(0), 13, 15, 3, sandy, 0, hoof);
}
function aGhaf(c) { // the ghaf, the UAE's desert tree
  ink(c); c.fillStyle = '#7a5433'; c.beginPath(); c.moveTo(-5, 0); c.quadraticCurveTo(-2, -20, -12, -38); c.lineTo(-4, -40); c.quadraticCurveTo(2, -30, 3, -22); c.quadraticCurveTo(8, -32, 16, -38); c.lineTo(20, -33); c.quadraticCurveTo(8, -20, 7, 0); c.closePath(); fs(c);
  c.fillStyle = '#5f9a55'; c.beginPath(); c.moveTo(-44, -40); c.quadraticCurveTo(-48, -62, -22, -64); c.quadraticCurveTo(-8, -78, 12, -66); c.quadraticCurveTo(40, -68, 44, -46); c.quadraticCurveTo(46, -34, 26, -36); c.quadraticCurveTo(4, -28, -16, -36); c.quadraticCurveTo(-40, -30, -44, -40); c.closePath(); fs(c);
  c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.ellipse(-8, -58, 20, 6, -0.1, 0, TAU); c.fill(); c.fillStyle = 'rgba(0,40,0,.16)'; c.beginPath(); c.ellipse(8, -40, 26, 5, 0, 0, TAU); c.fill();
}
function aPerch(c) { // a hunting falcon on its block (wakir), wearing the leather hood falconers use
  ink(c); c.fillStyle = '#7a5433'; c.beginPath(); c.roundRect(-2.5, -36, 5, 36, 2); fs(c); c.fillStyle = '#1f7a74'; c.beginPath(); c.roundRect(-13, -44, 26, 9, 4.5); fs(c);
  c.strokeStyle = '#e0a72a'; c.lineWidth = 2; c.beginPath(); c.moveTo(-3, -44); c.lineTo(-4, -48); c.moveTo(3, -44); c.lineTo(4, -48); c.stroke();                       // yellow feet
  ink(c); c.fillStyle = '#4a3324'; c.beginPath(); c.moveTo(-7, -48); c.lineTo(-10, -30); c.lineTo(-3, -44); c.closePath(); fs(c);                                        // tail and wing tips
  const body = () => { c.beginPath(); c.moveTo(-8, -50); c.quadraticCurveTo(-12, -70, -3, -80); c.quadraticCurveTo(7, -82, 9, -70); c.quadraticCurveTo(10, -56, 4, -47); c.quadraticCurveTo(-2, -44, -8, -50); c.closePath(); };
  body(); c.fillStyle = '#f1e2c4'; c.fill(); c.save(); c.clip();
  c.fillStyle = '#6b4a30'; c.beginPath(); c.ellipse(-9, -62, 8, 20, 0.12, 0, TAU); c.fill();                                                                             // folded wing, brown back
  c.fillStyle = '#5a3d25'; for (const [x, y] of [[2, -70], [5, -65], [1, -62], [5, -58], [2, -54], [6, -52], [0, -50]]) { c.beginPath(); c.ellipse(x, y, 1, 1.9, 0.2, 0, TAU); c.fill(); } c.restore();
  body(); ink(c); c.stroke();
  c.fillStyle = '#8a5a34'; c.beginPath(); c.arc(1, -83, 7, 0, TAU); fs(c); c.fillStyle = SHEMAGH; c.beginPath(); c.arc(1, -84, 7, Math.PI * 1.05, Math.PI * 1.95); c.closePath(); fs(c);   // the hood
  c.strokeStyle = '#e0a72a'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-1, -90); c.lineTo(-1, -95); c.moveTo(1, -90); c.lineTo(2, -96); c.moveTo(3, -90); c.lineTo(5, -94); c.stroke();
  ink(c, 1.3); c.fillStyle = '#e0a72a'; c.beginPath(); c.moveTo(7, -85); c.lineTo(10, -84.5); c.lineTo(10, -82); c.lineTo(7, -81); c.closePath(); fs(c);                     // yellow cere
  c.fillStyle = '#3a3531'; c.beginPath(); c.moveTo(10, -84.5); c.quadraticCurveTo(14, -83, 11.5, -78.5); c.lineTo(10, -82); c.closePath(); fs(c);                           // hooked beak
}
function aWell(c) {
  ink(c); c.strokeStyle = '#6b4a2b'; c.lineWidth = 4; c.beginPath(); c.moveTo(-22, -10); c.lineTo(-22, -56); c.moveTo(22, -10); c.lineTo(22, -56); c.stroke();
  ink(c); c.fillStyle = '#8a5a34'; c.beginPath(); c.roundRect(-28, -60, 56, 7, 3); fs(c); c.beginPath(); c.moveTo(0, -53); c.lineTo(0, -34); c.stroke();
  c.fillStyle = '#7a5433'; c.beginPath(); c.moveTo(-6, -34); c.lineTo(6, -34); c.lineTo(5, -24); c.lineTo(-5, -24); c.closePath(); fs(c);
  c.fillStyle = '#c9b08a'; c.beginPath(); c.moveTo(-28, -4); c.lineTo(-28, -18); c.quadraticCurveTo(0, -28, 28, -18); c.lineTo(28, -4); c.quadraticCurveTo(0, 8, -28, -4); c.closePath(); fs(c);
  c.strokeStyle = 'rgba(43,26,18,.4)'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(-28, -11); c.quadraticCurveTo(0, -1, 28, -11); for (let x = -18; x <= 18; x += 12) { c.moveTo(x, -8); c.lineTo(x, 1); } c.stroke();
  ink(c); c.fillStyle = '#2f5f73'; c.beginPath(); c.ellipse(0, -18, 28, 7, 0, 0, TAU); fs(c);
}
function aStall(c) { // the date festival stall
  ink(c); c.strokeStyle = '#6b4a2b'; c.lineWidth = 3; c.beginPath(); c.moveTo(-58, 0); c.lineTo(-58, -64); c.moveTo(58, 0); c.lineTo(58, -64); c.stroke(); ink(c);
  c.fillStyle = '#8a5a34'; c.beginPath(); c.roundRect(-62, -26, 124, 26, 3); fs(c); c.fillStyle = 'rgba(0,0,0,.14)'; c.fillRect(-62, -10, 124, 10);
  for (const x of [-38, 0, 38]) { c.fillStyle = '#6b3d1c'; c.beginPath(); c.arc(x, -30, 15, Math.PI, 0); c.closePath(); fs(c); c.fillStyle = '#d9b57f'; c.beginPath(); c.moveTo(x - 17, -30); c.lineTo(x + 17, -30); c.lineTo(x + 13, -20); c.lineTo(x - 13, -20); c.closePath(); fs(c);
    c.fillStyle = '#a05a24'; for (const [dx, dy] of [[-6, -35], [1, -39], [7, -34]]) { c.beginPath(); c.ellipse(x + dx, dy, 3.4, 2.2, 0.4, 0, TAU); c.fill(); } }
  for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#fffaf0' : '#1f7a74'; c.beginPath(); c.moveTo(-68 + i * 17, -66); c.lineTo(-51 + i * 17, -66); c.lineTo(-51 + i * 17, -52); c.quadraticCurveTo(-59.5 + i * 17, -44, -68 + i * 17, -52); c.closePath(); fs(c); }
  c.fillStyle = SHEMAGH; c.beginPath(); c.roundRect(-70, -72, 140, 8, 3); fs(c);
}
function aGate(c) {
  ink(c); c.fillStyle = '#8a5a34'; for (const x of [-74, 66]) { c.beginPath(); c.roundRect(x, -92, 8, 92, 3); fs(c); }
  c.fillStyle = '#f3dfb8'; c.beginPath(); c.roundRect(-82, -112, 164, 30, 6); fs(c); c.strokeStyle = SHEMAGH; c.lineWidth = 2; c.beginPath(); c.roundRect(-78, -108, 156, 22, 4); c.stroke();
  c.fillStyle = INK; c.font = '800 15px "Baloo Bhaijaan 2", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(T('gateSign'), 0, -96.5);
}
function aSummit(c) {
  ink(c); c.strokeStyle = '#6b4a2b'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -74); c.stroke(); ink(c);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) { c.fillStyle = (i + j) % 2 ? '#fffaf0' : SHEMAGH; c.fillRect(2 + i * 9, -74 + j * 8, 9, 8); } c.strokeRect(2, -74, 36, 24);
  c.fillStyle = '#e0a72a'; c.beginPath(); c.arc(0, -76, 3, 0, TAU); fs(c);
}
function aRose(c) { // a desert rose: blades of sand-coloured crystal standing in a rosette
  ink(c, 1.4);
  for (const [x, y, w, h, a, col] of [[-16, -2, 13, 9, -0.5, '#c79a72'], [14, -3, 14, 10, 0.5, '#d2a67c'], [-6, -8, 13, 12, -0.25, '#e0b88c'], [8, -9, 12, 12, 0.3, '#d9ad82'], [1, -3, 15, 9, 0, '#ecc9a0'], [0, -15, 9, 10, 0.05, '#e6c096']]) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, w, h, a, Math.PI, 0); c.closePath(); fs(c); }
  c.strokeStyle = 'rgba(255,250,240,.7)'; c.lineWidth = 1.2; c.beginPath(); c.arc(1, -3, 10, 3.6, 4.6); c.stroke(); c.beginPath(); c.arc(-6, -9, 8, 3.7, 4.5); c.stroke();
}
function aStands(c) { // the grandstand at the foot of Tal Moreeb: three tiers of benches under a striped awning, and a crowd
  ink(c); c.strokeStyle = '#6b4a2b'; c.lineWidth = 3; c.beginPath(); c.moveTo(-64, 0); c.lineTo(-64, -76); c.moveTo(64, 0); c.lineTo(64, -76); c.stroke(); ink(c);
  for (let i = 0; i < 3; i++) { c.fillStyle = ['#8a5a34', '#9a6a3c', '#a8784a'][i]; c.beginPath(); c.roundRect(-60 + i * 6, -16 - i * 14, 120 - i * 12, 16, 2); fs(c); }
  for (let i = 0; i < 3; i++) for (let k = 0; k < 6 - i; k++) { c.fillStyle = (k + i) % 3 ? '#fffaf0' : SHEMAGH; c.beginPath(); c.arc(-44 + i * 8 + k * (17.5 - i * 0.6), -22 - i * 14, 5, 0, TAU); fs(c); } // heads in white ghutra and red shemagh
  for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#fffaf0' : SHEMAGH; c.beginPath(); c.moveTo(-72 + i * 18, -78); c.lineTo(-54 + i * 18, -78); c.lineTo(-54 + i * 18, -64); c.quadraticCurveTo(-63 + i * 18, -56, -72 + i * 18, -64); c.closePath(); fs(c); }
  c.fillStyle = '#1f7a74'; c.beginPath(); c.roundRect(-74, -84, 148, 8, 3); fs(c);
}
function aArch(c) { // a start and finish arch: two posts and a chequered banner
  ink(c); c.fillStyle = '#8a5a34'; for (const x of [-70, 62]) { c.beginPath(); c.roundRect(x, -84, 8, 84, 3); fs(c); }
  for (let j = 0; j < 2; j++) for (let i = 0; i < 14; i++) { c.fillStyle = (i + j) % 2 ? '#fffaf0' : INK; c.fillRect(-70 + i * 10, -98 + j * 9, 10, 9); } ink(c); c.strokeRect(-70, -98, 140, 18);
}
function aTower(c) { // a mud-brick watchtower, round and tapering, with a flag for whoever is on lookout
  ink(c); c.fillStyle = '#e3b271'; c.beginPath(); c.moveTo(-26, 0); c.lineTo(-19, -104); c.lineTo(-22, -110); c.lineTo(-22, -120); for (let x = -22; x < 22; x += 11) { c.lineTo(x, -128); c.lineTo(x + 5.5, -128); c.lineTo(x + 5.5, -120); c.lineTo(x + 11, -120); } c.lineTo(22, -110); c.lineTo(19, -104); c.lineTo(26, 0); c.closePath(); fs(c);
  c.fillStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.moveTo(-20, -4); c.lineTo(-15, -102); c.lineTo(-8, -102); c.lineTo(-11, -4); c.closePath(); c.fill(); c.fillStyle = 'rgba(120,70,30,.18)'; c.fillRect(-25, -22, 50, 22);
  c.strokeStyle = 'rgba(43,26,18,.35)'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(-20, -104); c.lineTo(20, -104); c.moveTo(-23, -60); c.lineTo(23, -60); c.stroke(); ink(c);
  c.fillStyle = '#4a2d18'; c.beginPath(); c.roundRect(-7, -22, 14, 22, [7, 7, 0, 0]); fs(c); for (const [x, y] of [[-4, -88], [6, -50], [-9, -42]]) { c.beginPath(); c.roundRect(x, y, 6, 11, 3); fs(c); }
  c.strokeStyle = '#6b4a2b'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(0, -126); c.lineTo(0, -160); c.stroke(); uaeFlag(c, 0, -160, 26, 14);
}
function aDrum(c) { // fuel drums with a jerrycan on top: the sign that a tank can be filled here
  ink(c); for (const [x, col] of [[-13, SHEMAGH], [13, '#1f7a74']]) { c.fillStyle = col; c.beginPath(); c.roundRect(x - 11, -30, 22, 30, 3); fs(c); c.strokeStyle = 'rgba(43,26,18,.45)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x - 11, -20); c.lineTo(x + 11, -20); c.moveTo(x - 11, -10); c.lineTo(x + 11, -10); c.stroke(); ink(c); c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(x - 8, -28, 4, 26); }
  c.save(); c.translate(0, -31); aCan(c); c.restore();
}
function aHouse(c) { // a mud-brick house: roof beams poking through the wall, a teal door, two shuttered windows
  ink(c); c.fillStyle = '#e3b271'; c.beginPath(); c.moveTo(-46, 0); c.lineTo(-46, -50); c.lineTo(-40, -50); c.lineTo(-40, -56); c.lineTo(-30, -56); c.lineTo(-30, -50); c.lineTo(30, -50); c.lineTo(30, -56); c.lineTo(40, -56); c.lineTo(40, -50); c.lineTo(46, -50); c.lineTo(46, 0); c.closePath(); fs(c);
  c.fillStyle = 'rgba(120,70,30,.18)'; c.fillRect(-45, -16, 90, 16);
  c.strokeStyle = '#6b4a2b'; c.lineWidth = 3; c.beginPath(); for (const x of [-34, -12, 10, 32]) { c.moveTo(x, -46); c.lineTo(x, -41); } c.stroke(); ink(c);
  c.fillStyle = '#1f7a74'; c.beginPath(); c.roundRect(-9, -30, 18, 30, [9, 9, 0, 0]); fs(c); c.fillStyle = '#e0a72a'; c.beginPath(); c.arc(4, -14, 1.5, 0, TAU); c.fill();
  for (const x of [-34, 24]) { c.fillStyle = '#4a2d18'; c.beginPath(); c.roundRect(x, -36, 10, 13, 2); fs(c); c.strokeStyle = '#e3b271'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x + 5, -36); c.lineTo(x + 5, -23); c.moveTo(x, -29.5); c.lineTo(x + 10, -29.5); c.stroke(); ink(c); }
}
function aBarjeel(c) { // a house with a wind tower, the barjeel that catches the breeze and sends it down into the room
  ink(c); c.fillStyle = '#d8a25f'; c.beginPath(); c.roundRect(-40, -44, 80, 44, 2); fs(c); c.fillStyle = 'rgba(120,70,30,.18)'; c.fillRect(-39, -14, 78, 14);
  c.fillStyle = '#e3b271'; c.beginPath(); c.rect(4, -112, 30, 68); fs(c); c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(6, -110, 4, 64);
  c.fillStyle = '#4a2d18'; for (const x of [11, 21]) { c.beginPath(); c.roundRect(x, -104, 7, 32, 3); fs(c); }
  c.fillStyle = '#c98f4f'; c.beginPath(); c.roundRect(0, -118, 38, 8, 2); fs(c);
  c.fillStyle = '#1f7a74'; c.beginPath(); c.roundRect(-30, -28, 16, 28, [8, 8, 0, 0]); fs(c); c.fillStyle = '#4a2d18'; c.beginPath(); c.roundRect(12, -30, 12, 14, 2); fs(c);
}
function aSign(c) { ink(c); c.fillStyle = '#8a5a34'; c.beginPath(); c.roundRect(-2.5, -34, 5, 34, 2); fs(c); c.fillStyle = '#fffaf0'; c.beginPath(); c.moveTo(-18, -44); c.lineTo(14, -44); c.lineTo(22, -37); c.lineTo(14, -30); c.lineTo(-18, -30); c.closePath(); fs(c);
  c.strokeStyle = '#1f7a74'; c.lineWidth = 2; c.beginPath(); c.moveTo(-12, -37); c.lineTo(10, -37); c.stroke(); }
function aTrough(c) { ink(c); c.fillStyle = '#8a5a34'; c.beginPath(); c.moveTo(-30, -16); c.lineTo(30, -16); c.lineTo(24, 0); c.lineTo(-24, 0); c.closePath(); fs(c); c.fillStyle = '#4f8fa8'; c.beginPath(); c.ellipse(0, -16, 29, 4, 0, 0, TAU); fs(c); }
function aBasket(c) { ink(c); c.fillStyle = '#6b3d1c'; c.beginPath(); c.arc(0, -12, 12, Math.PI, 0); c.closePath(); fs(c); c.fillStyle = '#d9b57f'; c.beginPath(); c.moveTo(-14, -12); c.lineTo(14, -12); c.lineTo(10, 0); c.lineTo(-10, 0); c.closePath(); fs(c);
  c.strokeStyle = 'rgba(43,26,18,.4)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-12, -6); c.lineTo(12, -6); c.stroke(); }
function aShrub(c) { ink(c, 1.3); c.fillStyle = '#8a9a52'; for (const [x, w, h] of [[-8, 7, 12], [0, 8, 17], [8, 7, 11]]) { c.beginPath(); c.moveTo(x - w, 0); c.quadraticCurveTo(x - w * 0.6, -h, x, -h - 2); c.quadraticCurveTo(x + w * 0.6, -h, x + w, 0); c.closePath(); fs(c); } }
function aPost(c) { ink(c, 1.3); c.fillStyle = '#8a5a34'; c.beginPath(); c.roundRect(-2, -30, 4, 30, 1.5); fs(c); c.fillStyle = SHEMAGH; c.beginPath(); c.moveTo(2, -30); c.lineTo(17, -25); c.lineTo(2, -20); c.closePath(); fs(c); }
function aFlag(c) { ink(c); c.strokeStyle = '#6b4a2b'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -92); c.stroke(); uaeFlag(c, 0, -92, 36, 19); }
function aDate(c) { ink(c, 1.4); c.fillStyle = '#8a4b25'; c.beginPath(); c.ellipse(0, 0, 5.2, 8, 0.25, 0, TAU); fs(c); c.fillStyle = 'rgba(255,220,160,.55)'; c.beginPath(); c.ellipse(-1.6, -2.5, 1.4, 3.2, 0.25, 0, TAU); c.fill(); c.fillStyle = '#e0a72a'; c.beginPath(); c.ellipse(-1.4, -7.4, 2.2, 1.5, 0.25, 0, TAU); fs(c); }
function aCan(c) { ink(c); c.fillStyle = SHEMAGH; c.beginPath(); c.roundRect(-9, -22, 18, 22, 3); fs(c); c.fillStyle = '#8e141d'; c.fillRect(-8, -6, 16, 5); c.beginPath(); c.roundRect(-6, -27, 8, 6, 2); c.fillStyle = '#2a2623'; fs(c);
  c.strokeStyle = '#fffaf0'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-5, -18); c.lineTo(5, -8); c.moveTo(5, -18); c.lineTo(-5, -8); c.stroke(); }
// kind -> [drawing, bake box x0,y0,w,h, collision radius]
const KIND = {
  palm: [aPalm, [-44, -124, 98, 128], 9], tent: [aTent, [-104, -64, 208, 68], 60], fire: [aFire, [-18, -30, 60, 36], 14], fort: [aFort, [-100, -136, 196, 140], 84],
  ghaf: [aGhaf, [-52, -82, 104, 86], 10], perch: [aPerch, [-18, -100, 38, 104], 9], well: [aWell, [-34, -64, 68, 76], 28], stall: [aStall, [-74, -76, 148, 80], 58],
  gate: [aGate, [-86, -116, 172, 120], 0], summit: [aSummit, [-6, -82, 50, 86], 5], sign: [aSign, [-22, -48, 48, 52], 5], trough: [aTrough, [-34, -24, 68, 28], 26],
  rose: [aRose, [-34, -30, 68, 34], 12], stands: [aStands, [-78, -88, 156, 92], 56], arch: [aArch, [-74, -102, 148, 106], 0], tower: [aTower, [-30, -164, 60, 168], 24],
  drum: [aDrum, [-28, -64, 56, 68], 16], house: [aHouse, [-50, -60, 100, 64], 40], barjeel: [aBarjeel, [-44, -122, 88, 126], 36],
  basket: [aBasket, [-18, -28, 36, 32], 12], shrub: [aShrub, [-18, -24, 36, 28], 0], post: [aPost, [-6, -34, 28, 38], 0], flag: [aFlag, [-6, -96, 48, 100], 4],
  baba: [c => person(c, 0, 0, 0.6, BABA), [-58, -102, 96, 108], 13], date: [aDate, [-9, -12, 18, 24], 0], can: [aCan, [-12, -30, 24, 34], 0],
  camel: [aCamel, [-42, -122, 112, 128], 26], oryx: [aOryx, [-36, -138, 86, 144], 20], gazelle: [aGazelle, [-26, -86, 58, 90], 11],
};
const SPR = new Map(), BR = 2;
function spr(kind, q) {
  const key = q === undefined ? kind : kind + q; let e = SPR.get(key); if (e) return e;
  const [fn, b] = KIND[kind], cv = mk(b[2] * BR, b[3] * BR), g = cv.getContext('2d');
  g.scale(BR, BR); g.translate(-b[0], -b[1]); g.lineJoin = 'round'; g.lineCap = 'round'; fn(g, q);
  e = { c: cv, x: b[0], y: b[1], w: b[2], h: b[3] }; SPR.set(key, e); return e;
}
function blit(c, e, x, y, flip) {
  if (flip) { c.save(); c.translate(x, y); c.scale(-1, 1); c.drawImage(e.c, e.x, e.y, e.w, e.h); c.restore(); }
  else c.drawImage(e.c, x + e.x, y + e.y, e.w, e.h);
}

// ---------- things placed on the map ----------
const dayKey = (d = new Date()) => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let v = Math.imul(seed ^ seed >>> 15, 1 | seed); v = v + Math.imul(v ^ v >>> 7, 61 | v) ^ v; return ((v ^ v >>> 14) >>> 0) / 4294967296; }; }
const PROPS = [], DATES = [], CANS = [], ANIMALS = [], RAMPS = [], HOOPS = [], PADS = [], GOLD = [], CLIMB = []; // CLIMB: other cars out on the 'arqoubs
let worldDay = '', dealDay = null; // the day the dates, jerrycans and golden dates were last dealt for, and the function that deals them
(function place() {
  const P = (kind, x, y, flip) => PROPS.push({ kind, x, y, flip: !!flip, rad: KIND[kind][2] });
  // The camp stands to the south-west of where the car sets off, behind it: the whole journey lies to the north, and nothing may block the way out.
  let q = site('camp'); P('tent', q.x - 120, q.y + 150); P('fire', q.x - 226, q.y + 60); P('baba', q.x - 40, q.y + 196); P('palm', q.x - 236, q.y + 150); P('flag', q.x - 150, q.y + 60);
  q = site('moreeb'); P('summit', q.x, q.y);
  q = site('oasis'); for (let k = 0; k < 9; k++) { const a = k / 9 * TAU + 0.3; P('palm', q.x + Math.cos(a) * (150 + (k % 3) * 22), q.y + 20 + Math.sin(a) * (92 + (k % 2) * 18), k % 2); }
  q = site('fort'); P('fort', q.x, q.y - 20); P('palm', q.x - 150, q.y + 34); P('palm', q.x + 152, q.y + 12, 1);
  q = site('camels'); P('trough', q.x, q.y); q = site('oryx'); P('ghaf', q.x, q.y - 30);
  q = site('falcon'); P('perch', q.x, q.y); q = site('well'); P('well', q.x, q.y); P('palm', q.x + 82, q.y - 40);
  q = site('sabkha'); P('sign', q.x, q.y);
  q = site('festival'); P('stall', q.x, q.y - 30); P('palm', q.x - 122, q.y - 8); P('palm', q.x + 126, q.y, 1); P('basket', q.x + 44, q.y + 44); P('basket', q.x - 34, q.y + 54);
  q = site('gate'); P('gate', q.x, q.y); PROPS.push({ kind: 'post', x: q.x - 70, y: q.y, rad: 7, hide: 1 }, { kind: 'post', x: q.x + 70, y: q.y, rad: 7, hide: 1 });
  const arch = (x, y) => { P('arch', x, y); PROPS.push({ kind: 'post', x: x - 66, y, rad: 7, hide: 1 }, { kind: 'post', x: x + 66, y, rad: 7, hide: 1 }); }; // only its two posts are solid
  q = site('camp'); P('drum', q.x - 236, q.y - 20); q = site('well'); P('drum', q.x - 76, q.y + 14); // fuel drums mark the three places that fill the tank
  q = site('roses'); P('rose', q.x, q.y); for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + 0.4, d = 52 + (k % 3) * 34; P('rose', q.x + Math.cos(a) * d, q.y + Math.sin(a) * d * 0.75, k % 2); }
  q = site('stands'); P('stands', q.x - 20, q.y - 50); P('flag', q.x - 128, q.y - 40); arch(q.x + 96, q.y + 70);
  q = site('tower'); P('tower', q.x, q.y - 10); P('palm', q.x - 78, q.y + 18, 1);
  q = site('farcamp'); P('tent', q.x, q.y - 62); P('fire', q.x + 100, q.y + 30); P('drum', q.x - 118, q.y + 14); P('flag', q.x - 96, q.y - 92); P('palm', q.x + 144, q.y - 44, 1); // the tent stands on the far side: everyone arrives from the south
  q = site('track'); arch(q.x, q.y - 104); P('trough', q.x - 30, q.y + 24); P('palm', q.x + 44, q.y + 30); P('flag', q.x - 96, q.y + 6);
  q = site('farm'); P('house', q.x - 150, q.y - 120); P('basket', q.x - 96, q.y - 84); P('basket', q.x - 150, q.y - 60); for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) P('palm', q.x - 40 + i * 110, q.y - 60 + j * 100, (i + j) % 2);
  q = site('village'); P('drum', q.x + 150, q.y + 40); P('barjeel', q.x, q.y - 126); P('house', q.x - 134, q.y - 36); P('house', q.x + 126, q.y - 60, 1); P('palm', q.x + 66, q.y + 64); P('basket', q.x - 196, q.y + 6); P('well', q.x - 6, q.y + 74);
  for (let k = 0; k < 800; k++) { const a = k / 800 * TAU; P('post', CX + Math.cos(a) * (R + 12), CY + Math.sin(a) * (R + 12)); } // the ring of flags round the reserve
  // How much of each thing a region gets, in the order of REG, against 1 for the home sands: lines of dates, jerrycans, the golden dates
  // that move each day, and shrubs. The oasis belt is rich in dates, the Empty Quarter is short of fuel and long on gold, nothing grows on the salt.
  const CAN_Q = [3, 9, 8], D_DATE = [1, 0.35, 0.9, 0.55, 0.8, 2.2], D_CAN = [1, 1, 1, 0.3, 1, 1.2], D_GOLD = [0.5, 0.4, 0.6, 1, 0.4, 0.4], D_SHRUB = [1, 0, 0.6, 0.35, 1.6, 2.2];
  const dens = (x, y, d) => { region(x, y); let v = 0; for (let i = 0; i < 6; i++) v += RW[i] * d[i]; return v; };
  for (let j = -106; j <= 9; j++) for (let i = -58; i <= 58; i++) { // scattered desert shrubs, and in the oasis belt palms standing alone on the sand, to weave between
    const x = (i + hash2(i + 7, j)) * 280, y = (j + hash2(i, j - 7)) * 280, clear = m => rimD(x, y) < R - 80 - m && SITES.every(s => Math.hypot(s.x - x, s.y - y) > s.r + 30 + m);
    if (hash2(i, j + 99) < 0.3 * dens(x, y, D_SHRUB) && clear(0)) P('shrub', x, y, hash2(i, j) > 0.5);
    else if (RW[5] > 0.75 && hash2(i + 31, j - 17) < 0.2 && clear(120)) P('palm', x, y, hash2(i, j) > 0.5);
  }
  // What is scattered on the sand: 180 lines of dates curving across the dunes, and 21 jerrycans a long way apart, a few more of them
  // towards the middle than out by the rim. Fuel has to be looked for on the map. The first jerrycan is always in the same place near
  // the camp, so a first run can always reach one.
  const scatter = r => { const dates = [], cans = [{ x: 540, y: -280 }];
    for (let k = 0, tries = 0; k < 900 && tries < 18000; tries++) {
      const a = r() * TAU, d = Math.sqrt(r()) * (R - 260); let x = CX + Math.cos(a) * d, y = CY + Math.sin(a) * d; if (Math.hypot(x, y) < 300 || r() * 2.2 > dens(x, y, D_DATE)) continue; k++;
      const bend = (r() - 0.5) * 0.3, n = 5 + (r() * 3 | 0); let an = r() * TAU;
      for (let i = 0; i < n; i++) { if (rimD(x, y) < R - 120) dates.push({ x, y }); an += bend; x += Math.cos(an) * 48; y += Math.sin(an) * 48; }
    }
    // jerrycans, so many to each area (home, second, third) and never on the face of an 'arqoub
    const got = [0, 0, 0]; for (let tries = 0; cans.length < 21 && tries < 12000; tries++) { const a = r() * TAU, d = Math.sqrt(r()) * (R - 500), x = CX + Math.cos(a) * d, y = CY + Math.sin(a) * d, z = zoneAt(x, y);
      if (got[z] < CAN_Q[z] && WH[0] + WH[1] < 50 && Math.hypot(x - MRB.x, y - MRB.y) > 3200 && r() * 1.2 < dens(x, y, D_CAN) && cans.every(o => Math.hypot(o.x - x, o.y - y) > 3000) && SITES.every(s => Math.hypot(s.x - x, s.y - y) > 150)) { cans.push({ x, y }); got[z]++; } }
    return { dates, cans }; };
  // The dates and jerrycans are dealt afresh every day (dealDay, below). The playground has its own fixed stream of numbers, so it never moves.
  const r = rng(20261119);
  // The playground. Ramps: wooden kickers that throw the car into the air, each turned to face the longest drop it can find. Half of them
  // have a hoop to fly through, and some a boost strip on the run-up, so a strip, a ramp and a hoop make one line to drive.
  const slope = (x, y) => Math.hypot(H(x + 6, y) - H(x - 6, y), H(x, y + 6) - H(x, y - 6)) / 12;
  const SOLID = PROPS.filter(q => q.rad), open = (x, y, m) => rimD(x, y) < R - 420 && SITES.every(s => Math.hypot(s.x - x, s.y - y) > s.r + m) && SOLID.every(q => Math.hypot(q.x - x, q.y - y) > q.rad + 90); // SOLID: the things a car cannot drive through
  for (let tries = 0; RAMPS.length < 220 && tries < 90000; tries++) {
    const first = !RAMPS.length, a = first ? -0.25 - r() * 1.1 : r() * TAU, d = first ? 420 + r() * 160 : Math.sqrt(r()) * (R - 600), x = (first ? 0 : CX) + Math.cos(a) * d, y = (first ? 0 : CY) + Math.sin(a) * d; // the first ramp is by the camp, for the lesson
    if (slope(x, y) > 0.15 || RAMPS.some(o => Math.hypot(o.x - x, o.y - y) < 800) || !open(x, y, 170) || Math.hypot(x - 540, y + 280) < 300 || Math.hypot(x - 300, y - 85) < 330) continue; // and clear of the first jerrycan and the lesson's trail of dates
    let dir = -1, low = 1e9; for (let k = 0; k < 16; k++) { const an = k / 16 * TAU, cs = Math.cos(an), sn = Math.sin(an);
      if (slope(x - cs * 150, y - sn * 150) > 0.3 || H(x - cs * 150, y - sn * 150) > H(x, y) + 22 || !open(x - cs * 200, y - sn * 200, 0) || !open(x + cs * 320, y + sn * 320, 40)) continue; // the run-up has to be drivable, and neither it nor the landing may be in a camp or against a palm
      const hh = H(x + cs * 150, y + sn * 150) + H(x + cs * 300, y + sn * 300); if (hh < low) { low = hh; dir = an; } }
    if (dir < 0) continue;
    const cs = Math.cos(dir), sn = Math.sin(dir), i = RAMPS.length; RAMPS.push({ kind: 'ramp', x, y, a: dir, cs, sn });
    if (i % 2 === 0) HOOPS.push({ kind: 'hoop', x: x + cs * 145, y: y + sn * 145, a: dir, cs, sn }); // close enough that the car is at ring height as it passes, slow or boosted
    if (i % 3 === 0 && open(x - cs * 330, y - sn * 330, 60)) PADS.push({ x: x - cs * 330, y: y - sn * 330, a: dir, cs, sn, cd: 0 });
  }
  for (let tries = 0, n = PADS.length + 90; PADS.length < n && tries < 40000; tries++) { // more boost strips out on the open sand, pointing downwind where the crests are
    const a = r() * TAU, d = Math.sqrt(r()) * (R - 700), x = CX + Math.cos(a) * d, y = CY + Math.sin(a) * d, dir = Math.atan2(WY, WX) + (r() - 0.5) * 0.9;
    if (slope(x, y) < 0.2 && open(x, y, 120) && PADS.every(o => Math.hypot(o.x - x, o.y - y) > 600) && RAMPS.every(o => Math.hypot(o.x - x, o.y - y) > 200)) PADS.push({ x, y, a: dir, cs: Math.cos(dir), sn: Math.sin(dir), cd: 0 });
  }
  // Today's sand. The lines of dates, the jerrycans and twenty-two of the golden dates are placed from the date, so every day is a different
  // map to learn, and everyone playing that day has the same one. What never moves: the trail of six dates out of the camp, the first
  // jerrycan, a golden date (worth ten) on the top of every big dune, and the ramps, hoops and boost strips.
  dealDay = () => {
    worldDay = dayKey(); let h = 11; for (const ch of worldDay) h = Math.imul(h, 31) + ch.charCodeAt(0) | 0;
    const g = rng(h), s = scatter(rng(h ^ 0x51ed270b));
    DATES.length = 0; for (let i = 0; i < 6; i++) DATES.push({ x: 170 + i * 48, y: 91 - i * 13.8 }); for (const o of s.dates) DATES.push(o); // the lesson's trail lies dead ahead of where the car starts (resetCar), so driving straight on collects all six
    CANS.length = 0; for (const o of s.cans) CANS.push(o);
    GOLD.length = 0; for (const q of HILLS) GOLD.push({ x: q.x, y: q.y });
    for (let tries = 0; GOLD.length < HILLS.length + 22 && tries < 9000; tries++) { const a = g() * TAU, d = Math.sqrt(g()) * (R - 800), x = CX + Math.cos(a) * d, y = CY + Math.sin(a) * d; ridgeT(x, y); if (WH[0] + WH[1] < 50 && Math.hypot(x - MRB.x, y - MRB.y) > 3200 && g() < dens(x, y, D_GOLD) && open(x, y, 80) && GOLD.every(o => Math.hypot(o.x - x, o.y - y) > 900)) GOLD.push({ x, y }); }
  };
  dealDay();
  const herd = (kind, id, n, spread) => { const s = typeof id === 'string' ? site(id) : id; for (let k = 0; k < n; k++) { const a = k / n * TAU + 0.6, x = s.x + Math.cos(a) * spread, y = s.y + Math.sin(a) * spread * 0.7;
    ANIMALS.push({ kind, x, y, hx: s.x, hy: s.y, tx: x, ty: y, ph: k, dir: k % 2 ? 1 : -1, wait: 1 + k, run: 0, rx: 0, ry: 0, rad: KIND[kind][2] }); } };
  herd('camel', 'camels', 5, 130); herd('oryx', 'oryx', 4, 110); herd('camel', 'track', 4, 185); // racing camels round their track
  // Other cars on the 'arqoubs: each crawls up the southern face, rests on the crest and comes back down, over and over. They are
  // there for scale, and because nobody climbs a great dune alone.
  for (let k = 0; k < 2; k++) for (let i = 0; i < 15; i++) { const x = -12600 + i * 1800 + (hash2(i, k + 40) - 0.5) * 1000, y0 = RNG[k].y + RNG[k].fs * 0.85, y1 = RNG[k].y + 140; if (rimD(x, y0) > R - 500 || rimD(x, y1) > R - 500) continue;
    CLIMB.push({ kind: 'npc', x, y: y1 + (y0 - y1) * hash2(i, k + 60), y0, y1, dir: -1, wait: 0, sp: 55 + hash2(i, k + 80) * 45, truck: ['classic', 'pickup', 'buggy', 'monster'][(i + k) % 4], col: Object.values(COLORS)[(i * 2 + k) % 5], rad: 20 }); }
  herd('gazelle', { x: 1750, y: -330 }, 5, 90); herd('gazelle', { x: -1900, y: 700 }, 4, 80); herd('gazelle', { x: -200, y: 950 }, 3, 70); herd('camel', { x: 1250, y: 380 }, 2, 60); herd('gazelle', { x: 4300, y: 500 }, 4, 80); herd('oryx', { x: -4200, y: -900 }, 3, 80); // loose herds on the home sands
  herd('gazelle', { x: -4500, y: -11000 }, 5, 90); herd('gazelle', { x: 4000, y: -8800 }, 4, 80); herd('camel', { x: -5000, y: -7400 }, 3, 70); herd('oryx', { x: 900, y: -8200 }, 4, 90); herd('gazelle', { x: 3600, y: -11700 }, 5, 90); herd('camel', { x: -900, y: -12400 }, 3, 70); herd('gazelle', { x: -9400, y: -11400 }, 4, 80); herd('oryx', { x: 2500, y: -6300 }, 3, 80); // the second area; most of them on the gravel plain
  herd('gazelle', { x: -2900, y: -23300 }, 4, 80); herd('gazelle', { x: 600, y: -20900 }, 4, 80); herd('camel', { x: 10000, y: -22000 }, 3, 70); herd('gazelle', { x: -9300, y: -24300 }, 4, 80); // and the third
})();

// ---------- state ----------
let st = 'load', t = 0, W = 0, Hh = 0, zoom = 1, dpr = 1, rs = 1, camx = 0, camy = 0, shake = 0, noteT = 0, slow = 0, hudKey = '', miniTick = 0, edgeT = 0, hitT = 0;
const car = {}, run = { dist: 0, dates: 0, air: 0, rolls: 0, cards: [], fuel: 100, max: 100, over: 0, low: false, seen: {}, vis: [], live: false };
const PH = { acc: 350, grip: 3.4, rr: 26, tip: 0.4, pick: 1700, hop: 1.15, cl: 0.6, turbo: 0, drag: 1, gear: 0 }; // what the upgrades change, set at the start of a run
const flyers = [], parts = [], floats = [], tracks = [[], [], [], []], keys = {}, joy = { on: false, hard: false, src: '', id: 0, ox: 0, oy: 0, x: 0, y: 0 }; // tracks: two tyre marks, and two darker ones laid down while sliding
const rings = []; let camZ = 1; // rings: circles of dust spreading on the sand; camZ: the view pulls back a little at speed and in the air
let stallT = 0, hintT = 0; // stuck on a steep face with the engine pulling, and how long until the next hint about it
// What the ground under the car changes, by region (in the order of REG): drag, soft-sand resistance, and sideways grip. On the level
// the first car tops out near 430 on the home sands, 530 on the salt, 480 on the gravel and 350 in the soft sand of the Empty Quarter.
const G_DRAG = [1, 0.84, 1, 1.12, 0.93, 1], G_RR = [1, 0.6, 1, 2.2, 0.6, 1], G_GRIP = [0, -0.4, 0, -0.3, 0.8, 0];
let gDrag = 1, gRr = 1, gGrip = 0, wallT = 0; // wallT: seconds until Baba may say again what a ridge needs
const ACC = 350, BRAKE = 520, DRAG = 0.75, RR = 26, GR = 700, GRIP = 3.4, // base values; see PH
   TURN = 2.7, GRAV = 520, BURN = 100 / 110, JOY_R = 56, HARD_R = 96, TIP = 0.4; // the pad: full throttle at JOY_R from where the finger went down; past HARD_R is pressing hard
function resetCar() {
  Object.assign(car, { x: 70, y: 120, ang: -0.28, vx: 0, vy: 0, z: H(70, 120), vz: 0, gvz: 0, air: false, airT: 0, steer: 0, thr: 0, tip: 0, roll: 0, rollT: 0, rdx: 0, rdy: 0, safe: 0, sf: 0, trk: 0, pit: 0, rol: 0, spin: 0, rside: 1,
    drift: false, dsc: 0, dyaw: 0, dT: 0, dsn: 0, dl: 0, boostT: 0, rampT: 0, tside: 1, twoT: 0, lean: 0, fp: 0, fy: 0, a0: 0, rev: false, sx: 70, sy: 120, st: 0, tb: 0, tbOn: false, pthr: 0, wt: [9, 9], crash: 0, mom: 0, onFace: 0 });
  for (const a of tracks) a.length = 0; parts.length = floats.length = rings.length = flyers.length = 0; stallT = 0; camZ = 1;
}
const cv = $('cv'), ctx = cv.getContext('2d', { alpha: false });
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2) * rs; // phones start at a lower render resolution
  const w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr));
  if (w !== cv.width || h !== cv.height) { cv.width = w; cv.height = h; }
  W = w; Hh = h; zoom = Math.sqrt(W * Hh / (800 * 470)); // every screen shape sees about the same amount of desert
}
function note(text, cls, secs = 2.4) { const n = $('note'); n.textContent = text; n.className = cls || ''; n.hidden = false; noteT = secs; notePlace(); }
function notePlace() { // During the first lesson a note must not cover Baba's card: it goes in the gap between the card and the round map, or under the card if that gap is too narrow.
  const n = $('note'); n.style.cssText = ''; if (!run.tut || n.hidden) return;
  if (matchMedia('(max-height:480px)').matches) { n.style.top = 'auto'; n.style.bottom = 'calc(18px + env(safe-area-inset-bottom,0px))'; return; } // a phone held sideways: the card is a strip across the top middle (see the style sheet), so a note goes to the foot of the screen, clear of the car
  const a = $('tut').getBoundingClientRect(), m = $('miniBtn').getBoundingClientRect(), x0 = Math.min(a.right, m.right) + 10, x1 = Math.max(a.left, m.left) - 10;
  if (x1 - x0 >= 210) { n.style.left = (x0 + x1) / 2 + 'px'; n.style.maxWidth = x1 - x0 + 'px'; n.style.minWidth = '0'; } else n.style.top = Math.round(Math.max(a.bottom, m.bottom) + 8) + 'px'; // under whichever of the card and the map reaches lower
}
function float(x, y, txt, col) { floats.push({ x, y, txt, col: col || '#fffaf0', life: 1.3 }); if (floats.length > 12) floats.shift(); }
// particles. c: 0 dust, 1 thrown wet sand, 2 smoke, 3 flame, 4 gold sparks (sparks fly out and shrink; the rest drift and swell)
const PCOL = ['244,214,160', '168,112,66', '96,86,80', '255,150,50', '255,232,140', '150,214,255'];
function puff(x, y, vx, vy, n, big, c = 0) { for (let i = 0; i < n && parts.length < 230; i++) parts.push({ x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 10, vx: vx + (Math.random() - 0.5) * 70, vy: vy + (Math.random() - 0.5) * 70, life: 0.5 + Math.random() * 0.4, r: (big ? 7 : 4) + Math.random() * 4, c }); }
// exhaust smoke: grey, rising, thinning. k 0..1 is how hard the engine is working, which makes it thicker and darker.
function smoke(x, y, vx, vy, k) { if (parts.length < 260) parts.push({ x, y, vx: vx + (Math.random() - 0.5) * 30, vy: vy + (Math.random() - 0.5) * 30, life: 0.6 + Math.random() * 0.5, r: 4 + 6.5 * k + Math.random() * 3, c: 2, up: 34, a: 0.26 + 0.42 * k }); }
function spark(x, y, n, c = 4) { for (let i = 0; i < n && parts.length < 150; i++) { const a = Math.random() * TAU, v = 90 + Math.random() * 170; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.35 + Math.random() * 0.3, r: 3 + Math.random() * 3, c, s: 1 }); } }
function ring(x, y, col, r = 16) { rings.push({ x, y, r, life: 1, col }); if (rings.length > 8) rings.shift(); }

// ---------- missions, levels, races ----------
// What keeps a run worth starting: three missions at a time (a new one replaces each finished one, harder as the
// level rises), levels from experience, and timed races between places with bronze, silver and gold times.
const UPS = ['engine', 'turbo', 'gear', 'exhaust', 'tyres', 'balance', 'tank', 'magnet'], UP_COST = [100, 250, 500, 900, 1500], ENGINE_COST = [100, 250, 500, 1200, 2000], TURBO_COST = [2000, 5000]; // the engine and the turbo are what the 'arqoubs ask for, and cost more than the rest
const upMax = uid => uid === 'turbo' ? 2 : 5, upCost = (uid, lv) => uid === 'turbo' ? TURBO_COST[lv] : uid === 'engine' ? ENGINE_COST[lv] : UP_COST[lv]; // the turbo comes in two steps, single then twin; the rest in five
// What the car amounts to with its truck and upgrades, each from 0 to 1, for the bars in the garage: pull, top speed, how fast it goes up
// a great dune, grip, how hard it is to roll, and how far a tank takes it.
function carStats() { const u = save.up, tk = truckOf(), acc = (1 + 0.07 * u.engine) * tk.acc, drag = (1 + 0.02 * u.engine) * (1 - 0.025 * u.exhaust);
  return [acc * (1 + 0.18 * u.turbo) / 2.15, (ACC * acc * (1 + 0.036 * u.turbo) - RR) / (DRAG * drag) / 860, (125 + 45 * Math.max(0, u.engine - 3) + 22 * u.gear + (u.turbo ? 65 : 0)) / 390, (GRIP + 0.45 * u.tyres + tk.grip) / 6.2, (TIP + 0.022 * u.balance + tk.tip) / 0.6, (100 + 12 * u.tank + tk.tank) / 180].map(v => clamp(v, 0.04, 1)); }
const wallGoal = () => { const k = nextGate(); return k > 3 ? '' : T('wallGoal', T('wallName')[k - 1], T('need')[k - 1]); }; // what stands between the player and the next layer
const xpNeed = l => 70 + 50 * l + 5 * l * l, RANKS = [1, 3, 6, 10, 15];
// what each level opens. The next one is always on show, on the results card and the missions sheet, so there is something to play for.
const UNLOCKS = [[3, 't_pickup'], [4, 'un_slot'], [6, 't_buggy'], [8, 'un_slot'], [10, 't_monster'], [13, 't_wagon'], [15, 't_rally'], [18, 't_rail']]; // the challenge arenas open with the engine instead (ARENAS)
const nextUnlock = () => { const u = UNLOCKS.find(q => q[0] > save.lvl); return u ? T('unNext', u[0], T(u[1])) : ''; };
function rankRow(top) { // rank, level, a bar of experience towards the next level
  const mkEl = (tag, txt) => { const e = document.createElement(tag); if (txt !== undefined) e.textContent = txt; return e; }, bar = mkEl('div'), fill = mkEl('i'); bar.className = 'pbar'; fill.style.width = Math.round(save.xp / xpNeed(save.lvl) * 100) + '%'; bar.append(fill);
  top.textContent = ''; top.append(mkEl('b', T('rank')[rankOf(save.lvl)]), mkEl('span', T('lv', save.lvl)), bar, mkEl('small', nf(save.xp) + ' / ' + nf(xpNeed(save.lvl))));
}
const CH_WIN = 3.2, CH_MAX = 5, CH_MIN = 15; // combo: seconds to land the next stunt, the top multiplier, and the smallest stunt that counts
const rankOf = l => { let r = 0; for (let i = 0; i < RANKS.length; i++) if (l >= RANKS[i]) r = i; return r; };
function addXP(n) {
  save.xp += Math.round(n);
  while (save.xp >= xpNeed(save.lvl)) { save.xp -= xpNeed(save.lvl); save.lvl++; const c = 20 * save.lvl, un = UNLOCKS.find(q => q[0] === save.lvl); save.coins += c; run.lvlUp = save.lvl; note(T('lvlUp', save.lvl, c) + (un ? ' · ' + T('unNow', T(un[1])) : ''), 'card', 3.8); play('zone', 1.2);
    if (run.live && !run.ch && st === 'play') { run.fuel = Math.min(run.max, run.fuel + 20); run.low = false; spark(car.x, car.y - 60, 20); } } // a new level in the middle of a run tops up the tank
}
// Missions are dealt at random from the kinds below. Each kind has: its category, the level it first appears at, its target at
// level 1, how much the target grows per level, a cap, a rounding step, and a prize weight. Three things make missions harder as the
// level rises: targets grow, hard (three-star) missions get more likely, and from level 5 some must be done without rolling the car.
// Categories: c collecting, d driving, s stunts, e exploring, r races, t adds up over several runs.
const MK = {
  fog: ['e', 2, 5, 1, 20, 1, 1.3], regions: ['e', 2, 2, 0.3, 6, 1, 1.3], rdates: ['c', 2, 10, 3, 60, 5, 1.3], rdist: ['d', 3, 300, 80, 2500, 50, 1.3], rdrift: ['s', 3, 150, 40, 1500, 10, 1.4], rair: ['s', 3, 2.5, 0.5, 14, 0.5, 1.4], // the regions: see mRaw
  dates: ['c', 1, 20, 5, 100, 5, 1], rush: ['c', 3, 10, 2, 36, 1, 1.3], cans: ['c', 2, 1, 0.34, 6, 1, 1], earn: ['c', 4, 15, 4, 110, 5, 1.2], gold: ['c', 2, 1, 0.3, 5, 1, 1.4],
  dist: ['d', 1, 800, 200, 4500, 100, 1], noroll: ['d', 1, 650, 150, 3000, 50, 1], speed: ['d', 2, 140, 5, 210, 5, 1.1], far: ['d', 2, 250, 100, 3400, 10, 1],
  air: ['s', 1, 2.5, 0.5, 12, 0.5, 1.2], jump: ['s', 1, 0.6, 0.05, 1.6, 0.1, 1.2], drift: ['s', 1, 280, 80, 3000, 20, 1.2], bigdrift: ['s', 3, 120, 20, 500, 10, 1.3],
  donut: ['s', 3, 1, 0.3, 5, 1, 1.3], two: ['s', 2, 2, 0.4, 10, 0.5, 1.4], twohold: ['s', 4, 1, 0.12, 3, 0.1, 1.5], flip: ['s', 2, 1, 0.2, 4, 1, 1.5],
  spin: ['s', 2, 1, 0.25, 5, 1, 1.3], stunt: ['s', 1, 550, 150, 8000, 50, 1.2], combo: ['s', 2, 2, 0.34, CH_MAX, 1, 1.3],
  ramp: ['s', 1, 2, 0.5, 10, 1, 1.1], hoop: ['s', 2, 1, 0.34, 6, 1, 1.4], boost: ['d', 1, 2, 0.5, 8, 1, 1],
  visit: ['e', 1, 2, 0.34, 6, 1, 1.2], goto: ['e', 1, 1, 0, 1, 1, 1], dash: ['e', 3, 1, 0, 1, 1, 1.4], deliver: ['e', 2, 2, 0, 2, 1, 1.5], summit: ['e', 3, 1, 0, 1, 1, 1.5], reem: ['e', 2, 3, 0.6, 10, 1, 1.2],
  race: ['r', 2, 1, 0, 1, 1, 1.3], win: ['r', 3, 1, 0, 1, 1, 1.7], chgold: ['r', 3, 8, 1, 40, 1, 1.5], // r: the golden date challenge: play one, win one, gather so many in one
  tdates: ['t', 2, 110, 30, 1e9, 10, 1.4], tdist: ['t', 2, 3600, 600, 1e9, 100, 1.4], tstunt: ['t', 3, 2500, 600, 1e9, 100, 1.4], tair: ['t', 3, 12, 2.5, 1e9, 1, 1.4], tvisit: ['t', 3, 8, 1.5, 1e9, 1, 1.4],
};
const CAT_W = { c: 3, d: 3, s: 4, e: 3, r: 1, t: 1.5 }, DEC = { air: 1, jump: 1, two: 1, twohold: 1, rair: 1 }; // how often each category is dealt; the kinds counted in tenths
const RKIND = new Set(['regions', 'rdates', 'rdist', 'rdrift', 'rair']), slots = () => 3 + (save.lvl >= 4) + (save.lvl >= 8), swapCost = () => 10 + 5 * save.lvl;      // three missions at a time, a fourth from level 4, a fifth from level 8
// A mission can also be dealt in the middle of a run, to take the place of one just finished. It then counts from that moment: kinds that add
// up (ADD) start from what the run has already done, and the others are only dealt if the run is still under half way to their target.
const ADD = new Set(['dates', 'cans', 'earn', 'gold', 'dist', 'boost', 'air', 'drift', 'donut', 'two', 'flip', 'spin', 'stunt', 'ramp', 'hoop', 'visit', 'reem', 'regions', 'rdates', 'rdist', 'rdrift', 'rair', 'fog']), NOT_LIVE = new Set(['rush', 'dash', 'race', 'chgold', 'win']);
save.missions = save.missions.filter(m => MK[m.t]); // a mission of a kind that is no more (the race medals) gives way to a new one
function newMission(avoid, live) { // avoid: the kind being swapped away, which must not come straight back
  const L = save.lvl, act = save.missions.filter(m => !m.done), catN = c => act.filter(m => MK[m.t][0] === c).length, bad = live ? new Set(NOT_LIVE) : new Set();
  for (let tries = 0; ; tries++) { const m = dealMission(avoid, bad, L, act, catN); if (!live) return m;
    if (m.nr && run.rolls) delete m.nr; // a no-roll twist is no use in a run that has already rolled
    const raw = mProg(m), left = { dates: DATES.filter(o => !o.off).length, cans: CANS.filter(o => !o.off).length, gold: GOLD.filter(o => !o.off).length, hoop: HOOPS.filter(o => !o.off).length, visit: SITES.length - Object.keys(run.seen).length, regions: 6 - run.regN, fog: Math.floor((FOG_TOT - fogIn) / FOG_TOT * 100), reem: ANIMALS.filter(a => a.kind === 'gazelle' && !a.seen).length }[m.t];
    if (MK[m.t][0] === 't') m.p = -raw; else if (ADD.has(m.t)) { if (left !== undefined && left < m.n) { if (left < 1 || tries > 8) { bad.add(m.t); continue; } m.n = left; } m.o = raw; } else if (raw >= m.n * 0.5) { bad.add(m.t); continue; }
    return m; }
}
function dealMission(avoid, bad, L, act, catN) {
  // A mission never sends the player to a place that is not on their map yet: those are found by exploring, not by being told.
  const gm = gateMax(), known = SITES.filter(q => save.cards.includes(q.id) && canReach(q)), near0 = a => a.filter(o => inReach(o.x, o.y)).length, there = known.filter(q => q.id !== 'camp' && !q.hill).sort((q1, q2) => Math.hypot(q1.x, q1.y) - Math.hypot(q2.x, q2.y));
  const can = k => k === 'goto' || k === 'dash' ? there.length > 0 : k === 'deliver' ? known.filter(q => !q.hill).length > 1 : k === 'summit' ? gm > 2 && save.cards.includes('moreeb') : k === 'fog' ? gm > 0 && fogIn < FOG_TOT * 0.7 : RKIND.has(k) ? gm > 0 : k === 'hoop' ? near0(HOOPS) > 0 : k === 'gold' ? near0(GOLD) > 0 : true; // the region missions (regions, rdates, rdist, rdrift, rair) wait until the first ridge is crossed
  let pool = Object.keys(MK).filter(k => k !== avoid && !bad.has(k) && can(k) && MK[k][1] <= L && !act.some(m => m.t === k) && !('rt'.includes(MK[k][0]) && catN(MK[k][0]))); // one race mission and one long mission at a time
  if (!pool.length) pool = ['dist', 'stunt', 'dates', 'air', 'drift', 'boost'].filter(k => !act.some(m => m.t === k)); if (!pool.length) pool = ['dist'];
  const fresh = pool.filter(k => !save.mrec.includes(k)); if (fresh.length >= 4) pool = fresh;                                         // not one you had a moment ago
  const cats = [...new Set(pool.map(k => MK[k][0]))], low = Math.min(...cats.map(catN)), want = cats.filter(c => catN(c) === low);      // spread across the categories
  let roll = Math.random() * want.reduce((sum, c) => sum + CAT_W[c], 0), cat = want[0]; for (const c of want) { roll -= CAT_W[c]; if (roll < 0) { cat = c; break; } }
  const t = pick(pool.filter(k => MK[k][0] === cat)), [, , base, grow, cap, stepN, w0] = MK[t];
  const hard = clamp(0.05 + 0.03 * L, 0, 0.45), easy = clamp(0.45 - 0.04 * L, 0.1, 0.45), r = Math.random(), d = r < hard ? 3 : r > 1 - easy ? 1 : 2; // one, two or three stars
  const Le = Math.max(1, L + [-2, 0, 4][d - 1]), m = { t, n: 1, p: 0, d }; let w = w0;                                                   // an easy mission is set as if two levels lower, a hard one four higher
  m.n = Math.min(cap, Math.max(base, Math.round((base + grow * (Le - 1)) * (0.9 + Math.random() * 0.2) / stepN) * stepN)); if (DEC[t]) m.n = Math.round(m.n * 10) / 10;
  if (t === 'far') m.n = Math.min(m.n, [900, 2000, 3400, 3400][gm]); else if (t === 'visit') m.n = Math.min(m.n, SITES.filter(canReach).length); else if (t === 'hoop') m.n = Math.min(m.n, near0(HOOPS)); else if (t === 'gold') m.n = Math.min(m.n, near0(GOLD)); else if (t === 'cans') m.n = Math.min(m.n, Math.max(1, near0(CANS))); // never more than the layers in reach hold
  if (t === 'goto' || t === 'dash') { // a place to drive to: further out as the level rises, and for a dash, against the clock
    const q = pick(there.slice(0, Math.min(there.length, 2 + Le))), far = Math.hypot(q.x, q.y);
    m.a = q.id; w += far / 27000 * 0.5; if (t === 'dash') m.s = Math.ceil(far / Math.min(230, 140 + 10 * Le)) + 3;
  } else if (t === 'deliver') { const ids = known.filter(q => !q.hill).map(q => q.id); m.a = pick(ids); m.b = pick(ids.filter(id => id !== m.a)); }
  if (L >= 5 && 'cds'.includes(cat) && t !== 'noroll' && Math.random() < (d === 3 ? 0.3 : 0.15)) { m.nr = 1; w *= 1.35; }                 // the twist: do it without rolling
  m.rw = Math.max(5, Math.round((25 + L * 5) * w * [0.75, 1, 1.5][d - 1] / 5) * 5); m.xp = Math.round(40 * w * [0.8, 1, 1.4][d - 1]);
  save.mrec.push(t); if (save.mrec.length > 8) save.mrec.shift(); return m;
}
function fillMissions(avoid) { save.missions = save.missions.filter(m => !m.done && MK[m.t]); while (save.missions.length < slots()) save.missions.push(newMission(avoid)); }
function mProg(m) { const v = mRaw(m); return m.o ? Math.max(0, v - m.o) : v; }
function mRaw(m) { // how far a mission has got, counting the run in progress
  const on = run.live; if (MK[m.t][0] !== 't' && (!on || (m.nr && run.rolls))) return 0; // after a roll, a no-roll mission starts again on the next run
  switch (m.t) {
    case 'fog': return run.fogNew / FOG_TOT * 100; // how much of the big map this run has uncovered, in hundredths of the reserve
    case 'regions': return run.regN;          // how many of the six regions the run has driven in, the home sands included
    case 'rdates': return run.rDates;         // dates picked up in the oasis belt
    case 'rdist': return run.rDist / 8;       // metres driven in the Empty Quarter
    case 'rdrift': return run.rDrift;         // drift points scored on the salt plain
    case 'rair': return run.rAir;             // seconds of clean jumps landed in the Moreeb dunes
    case 'dates': return run.dates;
    case 'rush': return run.d60;
    case 'cans': return run.cans;
    case 'gold': return run.gold;
    case 'ramp': return run.ramps;
    case 'hoop': return run.hoops;
    case 'boost': return run.boosts;
    case 'earn': return Math.floor(run.dates / 2) + Math.floor(run.dist / 2000) + Math.floor(run.stunt / 50);
    case 'dist': return run.dist / 8;
    case 'noroll': return run.noRoll / 8;
    case 'speed': return run.maxSp * 0.45;
    case 'far': return run.far / 8;
    case 'air': return run.air;
    case 'jump': return run.maxAir;
    case 'drift': return run.drift + car.dsc;
    case 'bigdrift': return Math.max(run.maxDrift, car.dsc);
    case 'donut': return run.donuts;
    case 'two': return run.two;
    case 'twohold': return Math.max(run.maxTwo, car.twoT);
    case 'flip': return run.flips;
    case 'spin': return run.spins;
    case 'stunt': return run.stunt;
    case 'combo': return run.combo;
    case 'visit': return Object.keys(run.seen).length;
    case 'goto': return run.seen[m.a] ? 1 : 0;
    case 'dash': return run.seenT[m.a] <= m.s ? 1 : 0;
    case 'deliver': { const i = run.vis.indexOf(m.a); return i < 0 ? 0 : run.vis.indexOf(m.b, i + 1) >= 0 ? 2 : 1; }
    case 'summit': return run.seen.moreeb ? 1 : 0;
    case 'reem': return run.reem;
    case 'race': return run.done ? 1 : 0;
    case 'win': return run.done && run.done.place === 1 && !run.done.tie ? 1 : 0; // first in a challenge, outright
    case 'chgold': return run.done ? run.done.sc : 0;
    case 'tdates': return m.p + (on ? run.dates : 0);
    case 'tdist': return m.p + (on ? run.dist / 8 : 0);
    case 'tstunt': return m.p + (on ? run.stunt : 0);
    case 'tair': return m.p + (on ? run.air : 0);
    default: return m.p + (on ? Object.keys(run.seen).length : 0); // tvisit
  }
}
const mText = m => (m.t === 'deliver' ? T('m_deliver', T('s_' + m.a), T('s_' + m.b)) : m.t === 'goto' ? T('m_goto', T('s_' + m.a)) : m.t === 'dash' ? T('m_dash', T('s_' + m.a), m.s) : T('m_' + m.t, m.n)) + (m.nr ? T('m_nr') : '');
const mVal = (m, v) => DEC[m.t] ? v.toFixed(1) : nf(Math.floor(v));
function checkMissions() {
  for (const m of save.missions) if (!m.done && mProg(m) >= m.n) {
    m.done = 1; m.at = run.t; save.coins += m.rw; run.mdone++; run.mcoins += m.rw; addXP(m.xp); play('zone'); note(T('mDone', mText(m), m.rw), 'card', 3.4);
    if (run.mdone % 3 === 0) { const b = 20 + 5 * save.lvl; save.coins += b; run.mcoins += b; float(car.x, car.y - 170, T('mTriple', run.mdone, b), '#bff0c0'); spark(car.x, car.y - 60, 18); } // every third mission in one run pays a bonus
    persist(); coinsUI(); misHud(true);
  }
  // a finished mission stays ticked on the screen for a moment, then a new one takes its place and counts from there
  if (run.live && !run.ch && st === 'play') for (let i = 0; i < save.missions.length; i++) { const m = save.missions[i]; if (m.done && run.t - m.at > 2.6) { save.missions[i] = newMission(m.t, true); save.missions[i].fresh = run.t; persist(); misHud(true); } }
}
// The three targets on the screen while driving: the first three missions, each with a bar that fills, a tick when it is done, then its replacement.
let misKey = '';
function misHud(force) {
  const el = $('mis'); if (run.ch) return; if (run.tut) { el.hidden = true; return; } // the targets wait while Baba is teaching
  const show3 = save.missions.slice(0, 3), key = show3.map(m => m.t + (m.done ? 'D' : '') + '|' + mVal(m, Math.min(m.n, mProg(m))) + '|' + m.n + (m.fresh && run.t - m.fresh < 2 ? 'F' : '')).join(';') + getLang();
  if (!force && key === misKey) return; misKey = key;
  while (el.children.length > show3.length) el.lastChild.remove();
  show3.forEach((m, i) => { let row = el.children[i]; if (!row) { row = document.createElement('div'); row.append(document.createElement('i'), document.createElement('span'), document.createElement('b')); el.append(row); }
    const v = Math.min(m.n, mProg(m)), cls = 'mi' + (m.done ? ' done' : '') + (m.fresh && run.t - m.fresh < 2 ? ' fresh' : ''); if (row.className !== cls) row.className = cls;
    row.children[0].style.transform = `scaleX(${m.done ? 1 : clamp(v / m.n, 0, 1)})`; const tx = mText(m), val = m.done ? '✓' : mVal(m, v) + ' / ' + mVal(m, m.n);
    if (row.children[1].textContent !== tx) row.children[1].textContent = tx; if (row.children[2].textContent !== val) row.children[2].textContent = val; });
  el.hidden = !show3.length;
}
// ---------- the first lesson ----------
// A new player's first run is taught by Baba, one thing at a time, and each step ends when the player has really done it: drive, collect
// the trail of dates out of the camp, fly off the first ramp, drift, pick up the jerrycan. Meanwhile the fuel does not run down, the mission
// targets wait, and Skip is always there. Afterwards the run simply carries on. It is never given in a race.
const TUT = ['drive', 'dates', 'jump', 'drift', 'can'], TUT_PAY = 30;
let padUsed = coarse, tutKey = ''; // padUsed: teach with the words for the pad (a finger or the mouse) or for the keyboard, whichever was used last
function tutGoal() { // where this step's ring and arrow go, if it has a place
  const k = TUT[run.tut.i];
  if (k === 'dates') { let best = null, bd = 1e9; for (let i = 0; i < 6; i++) { const o = DATES[i], d = Math.hypot(o.x - car.x, o.y - car.y); if (!o.off && d < bd) { bd = d; best = o; } } return best && { x: best.x, y: best.y, r: 30 }; }
  if (k === 'jump') { const o = RAMPS[0], dx = car.x - o.x, dy = car.y - o.y, lined = dx * o.cs + dy * o.sn < -70 && Math.abs(dy * o.cs - dx * o.sn) < 90; // first to the start of the run-up, then up the ramp
    return lined ? { x: o.x, y: o.y, r: 46, ramp: o } : { x: o.x - o.cs * 200, y: o.y - o.sn * 200, r: 40, ramp: o }; }
  if (k === 'can') return { x: CANS[0].x, y: CANS[0].y, r: 34 };
  return null;
}
function tutHud(p, n) { // Baba's card; the page is only touched when what it says changes
  const u = run.tut, k = TUT[u.i], ok = u.ok > 0, key = u.i + (ok ? 'k' : '') + '|' + p + '|' + padUsed + getLang(); if (key === tutKey) return; tutKey = key;
  $('tutStep').textContent = (u.i + 1) + ' / ' + TUT.length; $('tutFill').style.width = Math.round((u.i + (ok ? 1 : 0)) / TUT.length * 100) + '%';
  $('tutText').textContent = ok ? T('tutOk')[u.i] : T('tut_' + k + (k === 'drive' || k === 'drift' ? (padUsed ? '_p' : '_k') : ''));
  $('tutCount').textContent = !ok && n ? p + ' / ' + n : ''; $('tut').classList.toggle('ok', ok); notePlace(); // the card may have grown or shrunk under a note
}
function tutTick(dt) {
  const u = run.tut, k = TUT[u.i]; let p = 0, n = 0;
  if (u.ok > 0) { // a moment of praise, then the next thing
    if ((u.ok -= dt) > 0) return;
    if (++u.i >= TUT.length) { tutEnd(true); return; }
    u.d0 = run.dist; u.r0 = run.ramps; u.f0 = run.drift + (car.drift ? car.dsc : 0);
  } else {
    let done;
    if (k === 'drive') done = run.dist - u.d0 > 240;                                              // 30 m
    else if (k === 'dates') { n = 6; for (let i = 0; i < 6; i++) if (DATES[i].off) p++; done = p >= n; }
    else if (k === 'jump') done = run.ramps > u.r0 || (car.air && car.airT > 0.3);                // off the ramp, or off any crest
    else if (k === 'drift') done = run.drift + (car.drift ? car.dsc : 0) - u.f0 >= 30;            // a real slide, scoring
    else done = CANS[0].off || run.cans > 0;
    if (done) { u.ok = 1.1; play('zone', 1.05 + u.i * 0.07); buzz(20); spark(car.x, car.y - 60, 10); }
  }
  if (TUT[u.i] === 'dates') { n = 6; p = 0; for (let i = 0; i < 6; i++) if (DATES[i].off) p++; }
  tutHud(p, n);
}
function tutEnd(finished) { // finished, skipped, or the run ended under it
  if (!run.tut) return; run.tut = null; show('tut', false); notePlace();
  if (finished) { const first = !save.tut; if (first) save.coins += TUT_PAY; note(first ? T('tutDone', TUT_PAY) : T('tutDone0'), 'card', 4.2); play('power', 1.3); spark(car.x, car.y - 60, 22); coinsUI(); }
  if (finished !== undefined && !save.tut) { save.tut = 1; persist(); } // finishing or skipping settles it; a run that just ended leaves it for next time
  if (st === 'play' || st === 'pause') misHud(true);
}
// races: drive through the places in order against the clock. The daily race changes every day.
// ---------- the golden date challenge ----------
// It took the place of the races. An arena of open sand is strewn thick with golden dates, and whoever has gathered the most when the
// clock runs out (one minute or three) wins. Alone it is Abood against two drivers in the game, Salem and Hamad; online it is two or
// three friends (online.js). Every car is solid: cars bump, push and block each other, the drivers in the game too.
// The field is dealt from a seed, so every phone in an online room sees the same dates: the arena's n of them at once, each placed from the seed,
// its number and how many times it has been taken (g), so a date that is taken comes back somewhere else in the arena a moment later.
// Three arenas, one in each area, opened by the engine of the car in use, as the great dunes are: the camp sands from the start, the salt
// flat at engine 3 and the northern sands at engine 5. Each is the widest open sand found there by sampling the ground (no great dune face
// inside, little standing in the way): r is its radius, n how many golden dates lie in it at once, about one every 360 px, room to drive.
const ARENAS = [{ id: 'home', x: -4000, y: -200, r: 1800, n: 64, eng: 0 }, { id: 'salt', x: 9400, y: -8000, r: 2400, n: 110, eng: 3 }, { id: 'far', x: -7400, y: -21200, r: 2400, n: 110, eng: 5 }];
const CH_DUR = [60, 180], CAR_L = 20, CAR_W = 32, CH_BACK = 0.6; // a car's solid shape: a capsule, a line 2 CAR_L long along its heading with CAR_W round it, so about 104 by 64 like the body drawn
const arenaOf = id => ARENAS.find(a => a.id === id) || ARENAS[0];
const arenaOpen = a => save.up.engine >= a.eng; // the engine of the car in use
const CH_PAY = [[50, 25, 10], [140, 70, 30]]; // dirhams for first, second and third place, in one minute and in three; and 1 for each golden date
// The two drivers in the game. They are not on rails: each drives its own car, picks which date to go for, slows for a tight turn and
// for a climb, steers round palms and tents, backs out when it is stuck, and is pushed about by every other car. Salem is easy-going;
// Hamad is quicker, thinks faster, and leaves alone a date the player is closer to.
const BOTS = [{ truck: 'pickup', col: 'teal', top: 150, acc: 240, turn: 2.1, react: 1.7, noise: 950, lag: 0.9, smart: 0 }, { truck: 'buggy', col: 'yellow', top: 190, acc: 300, turn: 2.4, react: 1.2, noise: 650, lag: 0.55, smart: 1 }]; // measured with an autopilot: a greedy driver gathers 50 to 70 a minute and a casual one 30 to 50; Salem gets about 28, Hamad about 40
const chStartAt = (a, slot) => ({ x: a.x + [0, -115, 115][slot % 3], y: a.y + 60 + (slot > 2 ? 110 : 0), ang: -Math.PI / 2 }); // three abreast on the line, facing north
function chSpot(d) { // where date d lies in its g'th life: first in its own patch of the arena, then in a patch drawn from the seed; open sand, clear of anything standing, and of the start line at first
  const ch = run.ch, a = ch.arena, n = a.n, r = rng((ch.seed ^ Math.imul(d.i + 1, 0x9E3779B1) ^ Math.imul(d.g + 7, 0x85EBCA6B)) | 0), cell = a.r * 0.92 * Math.sqrt(Math.PI / n) * 0.45;
  const j = d.g ? Math.floor(r() * n) : d.i; // the patches lie on a sunflower spiral, so they share the arena evenly
  for (let k = 0; ; k++) { const pr = a.r * 0.92 * Math.sqrt((j + 0.5) / n), pa = j * 2.39996323, x = Math.round(a.x + Math.cos(pa) * pr + (r() * 2 - 1) * cell), y = Math.round(a.y + Math.sin(pa) * pr + (r() * 2 - 1) * cell); // rounded, so two phones never disagree over a last digit
    if (k < 12 && ((d.g === 0 && Math.abs(x - a.x) < 230 && Math.abs(y - a.y - 60) < 120) || PROPS.some(p => p.rad && Math.abs(p.x - x) < 220 && Math.abs(p.y - y) < 220 && Math.hypot(p.x - x, p.y - p.rad * 0.35 - y) < p.rad + 34))) continue;
    d.x = x; d.y = y; return; } }
function chStart(cfg) { // cfg: arena, dur, seed; online also ro (the players) and me (my id)
  const a = arenaOf(cfg.arena), dur = CH_DUR.includes(cfg.dur) ? cfg.dur : 60, ch = run.ch = { arena: a, dur, left: dur, seed: (cfg.seed >>> 0) || 1, online: !!cfg.ro, host: !!cfg.host, dates: [], riv: [], sc: 0, pend: 0, over: false, wait: 0, beep: 0, fenceT: 0, boardT: 0, bumps: 0 };
  for (let i = 0; i < a.n; i++) { const d = { i, g: 0, x: 0, y: 0, off: false, pend: false, back: 0 }; chSpot(d); ch.dates.push(d); }
  let mine = 1; // alone, Abood starts in the middle with a driver on each side
  if (ch.online) { const me = cfg.ro.find(p => p.pid === cfg.me); mine = me ? me.slot : 0; for (const p of cfg.ro) if (p.pid !== cfg.me) ch.riv.push(Object.assign(rival(chStartAt(a, p.slot)), { peer: true, pid: p.pid, name: p.name || T('abood'), truck: p.truck, col: p.col, slot: p.slot })); }
  else BOTS.forEach((b, i) => ch.riv.push(Object.assign(rival(chStartAt(a, i * 2)), { bot: b, pid: 'bot' + i, name: T('rivals')[i], truck: b.truck, col: b.col })));
  const s = chStartAt(a, mine); Object.assign(car, { x: s.x, y: s.y, sx: s.x, sy: s.y, ang: s.ang, z: H(s.x, s.y) });
}
function rival(s) { return { x: s.x, y: s.y, ang: s.ang, vx: 0, vy: 0, z: H(s.x, s.y), pit: 0, rol: 0, spin: 0, steer: 0, speed: 0, lift: 0, sc: 0, tgt: null, think: 0, rev: 0, stuck: 0, lag: 0, gone: false, vis: true }; }
const chMine = () => run.ch.sc + run.ch.pend, meName = () => run.ch && run.ch.online ? O.myRaceName() : T('abood');
function chScores() { const o = { [O.myPid()]: run.ch.sc }; for (const p of run.ch.riv) o[p.pid] = p.sc; return o; }
function chScoresIn(sc) { const ch = run.ch, me = O.myPid(); if (typeof sc[me] === 'number') ch.sc = sc[me]; for (const p of ch.riv) if (typeof sc[p.pid] === 'number') p.sc = sc[p.pid]; }
function chFx(d, mine) { // a golden date taken: loud and bright for your own, a glint for someone else's
  if (mine) { play('date', 1.5 + (chMine() % 6) * 0.05); play('power', 1.7, 0.6); buzz(25); float(d.x, d.y - 44, '+1', '#ffe07a'); spark(d.x, d.y - 10, 14); ring(d.x, d.y, '#ffe07a'); }
  else if (Math.abs(d.x - camx) < 900 && Math.abs(d.y - camy) < 600) { spark(d.x, d.y - 10, 7); play('date', 0.8, 0.35); } }
function chTake(d, p) { // p: the rival who drove over it, or nothing for Abood
  const ch = run.ch; if (d.off || ch.over) return;
  if (ch.online && !ch.host) { if (p) return; d.off = true; d.pend = true; d.pt = 0; ch.pend++; chFx(d, true); O.claim(d.i, d.g); return; } // a guest asks the host, who decides who was first
  chGive(d, p || null);
}
function chGive(d, p) { // the date is p's (or Abood's): count it and send it on to its next place
  const ch = run.ch; if (p) p.sc++; else ch.sc++;
  chFx(d, !p); d.g++; chSpot(d); d.off = true; d.back = CH_BACK;
  if (ch.online && ch.host) O.award(d.i, d.g, p ? p.pid : O.myPid(), chScores());
}
function botDrive(b, dt) {
  const ch = run.ch, a = ch.arena, B = b.bot, cs = Math.cos(b.ang), sn = Math.sin(b.ang);
  if ((b.think -= dt) <= 0 || !b.tgt || b.tgt.off) { // which date to go for: near, not too far round, the one already chosen a little more, and some doubt
    b.think = B.react * (0.6 + Math.random() * 0.8); let best = null, bs = 1e18;
    for (const d of ch.dates) { if (d.off) continue; const dx = d.x - b.x, dy = d.y - b.y; if (Math.abs(dx) > 1500 || Math.abs(dy) > 1500) continue; const dd = Math.hypot(dx, dy);
      let s = dd + Math.abs(wrap(Math.atan2(dy, dx) - b.ang)) * 170 + Math.random() * B.noise - (d === b.tgt ? 140 : 0);
      if (B.smart && Math.hypot(d.x - car.x, d.y - car.y) < dd * 0.7) s += 280; for (const q of ch.riv) if (q !== b && q.tgt === d) s += 200; if (s < bs) { bs = s; best = d; } }
    b.tgt = best; }
  let want = b.tgt ? Math.atan2(b.tgt.y - b.y, b.tgt.x - b.x) : Math.atan2(a.y - b.y, a.x - b.x);
  for (const p of PROPS) { if (!p.rad || Math.abs(p.x - b.x) > 260 || Math.abs(p.y - b.y) > 260) continue; // something standing just ahead: steer round it
    const px = p.x - b.x, py = p.y - p.rad * 0.35 - b.y, f = px * cs + py * sn, l = -px * sn + py * cs; if (f > 0 && f < 230 && Math.abs(l) < p.rad + 48) want = b.ang + (l > 0 ? -1.1 : 1.1); }
  const e = 4, gx = (H(b.x + e, b.y) - H(b.x - e, b.y)) / (2 * e), gy = (H(b.x, b.y + e) - H(b.x, b.y - e)) / (2 * e), up = gx * cs + gy * sn, da = wrap(want - b.ang), sp = Math.hypot(b.vx, b.vy);
  let vmax = B.top * (1 - 0.5 * Math.min(1, Math.abs(da) / 1.5)) * clamp(1 - up * 0.8, 0.5, 1.15); // slower round a tight turn and up a slope, a little faster down one
  if (b.tgt && Math.abs(da) > 0.9 && Math.hypot(b.tgt.x - b.x, b.tgt.y - b.y) < 160) vmax *= 0.55; // a date close by and well round: slow down to make the turn
  if (b.lag > 0) { b.lag -= dt; vmax *= 0.4; } // just took one: a look round before the next
  if (b.rev > 0) { b.rev -= dt; vmax = -150; } // stuck against something: back out
  b.steer += (clamp(da * 2, -1, 1) * (b.rev > 0 ? -1 : 1) - b.steer) * Math.min(1, dt * 8);
  b.ang = wrap(b.ang + clamp(da * 2.5, -1, 1) * B.turn * dt * clamp(sp / 110, 0.25, 1));
  const vf = b.vx * cs + b.vy * sn, vl = -b.vx * sn + b.vy * cs, nf = vf + clamp(vmax - vf, -520 * dt, B.acc * dt), nl = vl * Math.max(0, 1 - 5 * dt); // the tyres take the sideways slide out, as the player's do
  b.vx = cs * nf - sn * nl; b.vy = sn * nf + cs * nl; b.x += b.vx * dt; b.y += b.vy * dt;
  if (sp < 25 && !(b.rev > 0) && run.t > 1) { if ((b.stuck += dt) > 1.1) { b.stuck = 0; b.rev = 0.9; } } else b.stuck = 0;
  for (const p of PROPS) if (p.rad && Math.abs(p.x - b.x) < 140 && Math.abs(p.y - b.y) < 140) { const dx = b.x - p.x, dy = b.y - (p.y - p.rad * 0.35), rr = p.rad + 27, d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue;
    const dd = Math.sqrt(d2) || 1, nx = dx / dd, ny = dy / dd, vn = b.vx * nx + b.vy * ny; b.x += nx * (rr - dd); b.y += ny * (rr - dd); if (vn < 0) { b.vx -= nx * vn * 1.3; b.vy -= ny * vn * 1.3; } }
  const kt = Math.min(1, dt * 9); b.z = H(b.x, b.y); b.pit += (Math.atan(up) - b.pit) * kt; b.rol += (Math.atan(gy * cs - gx * sn) - b.rol) * kt; b.speed = nf; b.spin += nf / (12.5 * CS) * dt;
  if (Math.abs(nf) > 160 && Math.random() < dt * 14 && Math.abs(b.x - camx) < 900 && Math.abs(b.y - camy) < 600) puff(b.x - cs * 30, b.y - sn * 30, -cs * 50, -sn * 50, 1, false);
  for (const d of ch.dates) if (!d.off && (d.x - b.x) ** 2 + (d.y - b.y) ** 2 < 4400) { chTake(d, b); b.lag = B.lag; }
}
function peerPose(p, dt) { // a friend's car, where their phone last said it was (online.js keeps it a moment behind and smooth)
  const s = O.peerAt(p.pid); p.vis = !!s; if (!s) return;
  p.x = +s.x || 0; p.y = +s.y || 0; p.ang = +s.a || 0; p.vx = +s.vx || 0; p.vy = +s.vy || 0; p.lift = clamp(+s.l || 0, 0, 400); p.pit = +s.p || 0; p.rol = +s.r || 0; p.speed = +s.sp || 0; p.steer = +s.st || 0; p.z = H(p.x, p.y) + p.lift; p.spin += p.speed / (12.5 * CS) * dt;
}
// Cars are solid. Each is a capsule the size of its body, turned with it, so they meet nose to door as they look. Each pair that touches
// is pushed apart and bounces: Abood and the drivers in the game share the push; a friend's car is moved by their own phone, so here it is
// as solid as a wall that moves, and Abood takes all of the bounce (their phone does the same with Abood's car).
function capsGap(A, B) { // the closest points of the two cars' centre lines: [x on A, y on A, x on B, y on B]
  const ax = A.x - Math.cos(A.ang) * CAR_L, ay = A.y - Math.sin(A.ang) * CAR_L, ux = Math.cos(A.ang) * 2 * CAR_L, uy = Math.sin(A.ang) * 2 * CAR_L;
  const bx = B.x - Math.cos(B.ang) * CAR_L, by = B.y - Math.sin(B.ang) * CAR_L, vx = Math.cos(B.ang) * 2 * CAR_L, vy = Math.sin(B.ang) * 2 * CAR_L;
  const rx = ax - bx, ry = ay - by, aa = ux * ux + uy * uy, ee = vx * vx + vy * vy, ff = vx * rx + vy * ry, cc = ux * rx + uy * ry, bb = ux * vx + uy * vy, den = aa * ee - bb * bb;
  let s = den > 1e-6 ? clamp((bb * ff - cc * ee) / den, 0, 1) : 0, t = (bb * s + ff) / ee;
  if (t < 0) { t = 0; s = clamp(-cc / aa, 0, 1); } else if (t > 1) { t = 1; s = clamp((bb - cc) / aa, 0, 1); }
  return [ax + ux * s, ay + uy * s, bx + vx * t, by + vy * t];
}
function chCollide() {
  const ch = run.ch, me = { x: car.x, y: car.y, vx: car.vx, vy: car.vy, ang: car.ang, me: true, lift: car.z - H(car.x, car.y) }, all = [me];
  for (const p of ch.riv) if (!p.gone && p.vis) all.push(p);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const A = all[i], B = all[j]; if (Math.abs(B.x - A.x) > 110 || Math.abs(B.y - A.y) > 110) continue;
    if ((A.lift || 0) > 45 || (B.lift || 0) > 45) continue; // one is flying over the other
    const ia = A.peer ? 0 : 1, ib = B.peer ? 0 : 1; if (!ia && !ib) continue;
    const q = capsGap(A, B), dx = q[2] - q[0], dy = q[3] - q[1], d2 = dx * dx + dy * dy; if (d2 >= 4 * CAR_W * CAR_W) continue;
    const d = Math.sqrt(d2), nx = d > 0.01 ? dx / d : Math.cos(A.ang + Math.PI / 2), ny = d > 0.01 ? dy / d : Math.sin(A.ang + Math.PI / 2), pen = 2 * CAR_W - d, k = pen / (ia + ib);
    A.x -= nx * k * ia; A.y -= ny * k * ia; B.x += nx * k * ib; B.y += ny * k * ib;
    const vr = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny; if (vr >= 0) continue;
    const jj = -1.35 * vr / (ia + ib); A.vx -= nx * jj * ia; A.vy -= ny * jj * ia; B.vx += nx * jj * ib; B.vy += ny * jj * ib;
    const hx = (q[0] + q[2]) / 2, hy = (q[1] + q[3]) / 2; // where they met
    if (vr < -110 && (A.me || B.me) && hitT <= 0) { play('hit', 1.1); shake = 7; hitT = 0.35; buzz(45); puff(hx, hy, 0, 0, 6, true); ch.bumps++; }
    else if (vr < -110) puff(hx, hy, 0, 0, 4, false);
  }
  car.x = me.x; car.y = me.y; car.vx = me.vx; car.vy = me.vy;
}
function chFence(o, dt, mine) { // the edge of the arena: the sand there turns a car back in
  const a = run.ch.arena, dx = o.x - a.x, dy = o.y - a.y, d = Math.hypot(dx, dy); if (d < a.r) return;
  const nx = dx / d, ny = dy / d, vn = o.vx * nx + o.vy * ny; if (vn > 0) { o.vx -= nx * vn * Math.min(1, dt * 6); o.vy -= ny * vn * Math.min(1, dt * 6); } o.vx -= nx * 420 * dt; o.vy -= ny * 420 * dt;
  if (d > a.r + 120) { o.x = a.x + nx * (a.r + 120); o.y = a.y + ny * (a.r + 120); }
  if (mine && run.ch.fenceT <= 0) { run.ch.fenceT = 5; note(T('chFence'), 'baba', 2.4); }
}
function chTick(dt) { // every frame of a challenge, after the car has moved
  const ch = run.ch; ch.fenceT -= dt;
  // a claim lost in a dropped connection is asked again each second; after 4 s unanswered the date comes back. While the host cannot be
  // reached at all the claims just wait (the date stays yours on the screen) and are asked again when it is back
  if (ch.online && !ch.host && ch.pend && O.linked()) for (const d of ch.dates) { if (!d.pend) continue; const t0 = d.pt; d.pt += dt; if (d.pt > 4) { d.pend = false; d.off = false; ch.pend = Math.max(0, ch.pend - 1); } else if (Math.floor(d.pt) > Math.floor(t0)) O.claim(d.i, d.g); }
  for (const d of ch.dates) if (d.back > 0 && (d.back -= dt) <= 0) { d.back = 0; if (!d.pend) d.off = false; }
  for (const p of ch.riv) if (p.gone) continue; else if (p.bot) { if (!ch.over) botDrive(p, dt); else { p.vx *= 0.94; p.vy *= 0.94; p.x += p.vx * dt; p.y += p.vy * dt; } } else peerPose(p, dt);
  chCollide(); chFence(car, dt, true); for (const p of ch.riv) if (p.bot) chFence(p, dt);
  if (ch.over) { if (ch.online && !ch.host && (ch.wait -= dt) <= 0) chFinish(); return; } // a guest waits for the host's last word, but not for ever
  if (!car.air || car.z - H(car.x, car.y) < 60) { const r2 = PH.pick + 1200; for (const d of ch.dates) if (!d.off && (d.x - car.x) ** 2 + (d.y - car.y) ** 2 < r2) chTake(d); } // the date basket upgrade reaches further here too
  ch.left -= dt; const s = Math.ceil(ch.left);
  if (s <= 10 && s > 0 && s !== ch.beep) { ch.beep = s; play('tek', 1.4, 1.4); if (s === 10) note(T('chLast'), 'baba', 2); }
  if (ch.left <= 0) { ch.left = 0; ch.over = true;
    if (!ch.online || ch.host) { chFinish(); return; }
    ch.wait = 6; note(T('chWait'), 'big', 6); play('zone'); } // a guest: time is up here, the host has the final count
}
// The end of a challenge: places by golden dates, prize money for the place, and the best score kept for each arena and time.
function chFinish() {
  const ch = run.ch; if (!ch || run.done) return; ch.over = true;
  const me = { name: meName(), sc: chMine(), me: true, col: save.color }, stand = [me, ...ch.riv.map(p => ({ name: p.name, sc: p.sc, col: p.col, gone: p.gone }))].sort((a, b) => b.sc - a.sc || (a.me ? -1 : b.me ? 1 : 0));
  const place = 1 + stand.filter(q => q.sc > me.sc).length, tie = stand.some(q => !q.me && q.sc === me.sc), di = ch.dur === 180 ? 1 : 0, key = ch.arena.id + ':' + ch.dur;
  const gain = me.sc + (CH_PAY[di][place - 1] || 0) * (tie && place === 1 ? 0.6 : 1) | 0, isBest = me.sc > (save.chBest[key] || 0);
  if (isBest) save.chBest[key] = me.sc; if (place === 1 && !tie) save.chWins++;
  if (ch.online && ch.host) O.end(chScores()); // the host's count is the one that stands
  save.coins += gain; run.done = { place, tie, sc: me.sc, gain, isBest, stand, online: ch.online }; addXP(30 + me.sc * 2 + (place === 1 ? 40 : 0)); endRun(false);
}
function chBoard() { // the standings on the strip at the top: leader first
  const ch = run.ch, rows = [{ n: meName(), s: chMine(), me: 1 }, ...ch.riv.filter(p => !p.gone).map(p => ({ n: p.name, s: p.sc }))].sort((a, b) => b.s - a.s || b.me - (a.me || 0));
  const mi = $('mis'); mi.textContent = rows.map(r => r.n + ' ' + r.s).join('  ·  '); }

// ---------- driving ----------
// ---------- stunts ----------
// Drift: the back steps out and the car slides sideways under power. Two wheels: lean far enough on a slope or in a
// fast turn and one side lifts; hold it there without going over. In the air: spins and flips, landed on the wheels.
// Combo: a stunt landed within CH_WIN seconds of the last one is worth x2, the next x3, up to CH_MAX. The clock waits while a
// stunt is under way, and a roll sends the multiplier back to the start. Points are banked at once, so a roll never takes them back.
function stunt(pts, label) {
  pts = Math.round(pts); if (pts <= 0) return;
  const counts = pts >= CH_MIN, m = counts ? Math.min(CH_MAX, run.chain + 1) : 1, total = pts * m;
  if (counts) { run.chain = Math.min(CH_MAX, run.chain + 1); run.chainT = CH_WIN; if (m > run.combo) run.combo = m; }
  run.stunt += total; float(car.x, car.y - 125, label + ' +' + total + (m > 1 ? ' ×' + m : ''), m > 1 ? '#ffb84a' : '#ffe07a'); play('date', 0.75 + (m - 1) * 0.09, 1.2); if (m > 1) buzz(15);
}
function endDrift(clean) { // clean: the slide was driven out of, not ended by a jump or a roll
  if (!car.drift) return; car.drift = false;
  if (car.dsc > 20) { run.drift += car.dsc; if (car.dsc > run.maxDrift) run.maxDrift = car.dsc; if (regAt(car.x, car.y) === 1) run.rDrift += car.dsc; stunt(car.dsc, T('st_drift'));
    if (clean && car.dsc > 45) { const b = Math.min(130, 35 + car.dsc * 0.3), cs = Math.cos(car.ang), sn = Math.sin(car.ang); // a good slide ends with a shove forward: the reason to drift, beyond the points
      car.vx += cs * b; car.vy += sn * b; car.boostT = 0.7; play('power', 1.5, 0.45); buzz(20); puff(car.x - cs * 40, car.y - sn * 40, -cs * 160, -sn * 160, 10, true); float(car.x, car.y - 100, T('st_boost'), '#bff0c0'); } }
  car.dsc = 0;
}
function endTwo() { if (car.twoT > run.maxTwo) run.maxTwo = car.twoT; if (car.twoT > 0.4) stunt(car.twoT * 70, T('st_two', car.twoT.toFixed(1))); car.twoT = 0; }
function startRoll(dx, dy) { // the car goes over and tumbles in the direction (dx, dy)
  endDrift(); car.twoT = 0;
  const m = Math.hypot(dx, dy) || 1; car.roll = 1; car.rollT = 0; car.rdx = dx / m; car.rdy = dy / m; car.rside = car.rdy * Math.cos(car.ang) - car.rdx * Math.sin(car.ang) < 0 ? -1 : 1; car.air = false; car.tip = 0; car.fp = car.fy = 0;
  if (run.chain > 1) float(car.x, car.y - 85, T('comboLost'), '#ffd9d0'); run.chain = 0;
  run.rolls++; run.nr = 0; if (!run.ch && !run.tut) run.fuel -= 4; shake = 12; buzz(120); play('smash'); puff(car.x, car.y, 0, 0, 14, true); puff(car.x, car.y, 0, 0, 8, false, 1); spark(car.x, car.y - 20, 8, 3); ring(car.x, car.y, '#ffd9d0', 24);
  float(car.x, car.y - 40, T('rolled'), '#ffd9d0'); note(pick(T('baba')), 'baba', 2.6);
}
function rescue() { // move a trapped car to the nearest open, fairly level sand, looking behind it first
  const e = 4, free = (x, y) => rimD(x, y) < R - 70 && !lockAt(x, y).k && Math.hypot(H(x + e, y) - H(x - e, y), H(x, y + e) - H(x, y - e)) / (2 * e) < 0.4 && PROPS.every(p => !p.rad || Math.hypot(p.x - x, p.y - p.rad * 0.35 - y) > p.rad + 62) && ANIMALS.every(a => Math.hypot(a.x - x, a.y - y) > 70);
  car.st = 0; car.sx = car.x; car.sy = car.y; run.tows = (run.tows || 0) + 1;
  for (const d of [80, 120, 170, 230, 300, 400]) for (let k = 0; k < 12; k++) { const a = car.ang + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * TAU / 12, x = car.x + Math.cos(a) * d, y = car.y + Math.sin(a) * d; if (!free(x, y)) continue;
    puff(car.x, car.y, 0, 0, 10, true); Object.assign(car, { x, y, sx: x, sy: y, vx: 0, vy: 0, z: H(x, y), gvz: 0, tip: 0, safe: 1.2, rev: false, ang: Math.atan2(y - car.y, x - car.x) }); endDrift();
    puff(x, y, 0, 0, 10, true); play('whoosh', 0.8, 0.7); buzz(30); note(T('towed'), 'baba', 2.6); return; }
}
function update(dt) {
  if (run.cd > 0) { // race countdown: 3, 2, 1, go
    run.cd -= dt; const n = Math.ceil(run.cd);
    if (n !== run.cdn) { run.cdn = n; if (n > 0) { note(String(n), 'big', 0.95); play('tek', 0.8, 2); } else { note(T('go'), 'big', 0.9); play('zone', 1.3); } }
    camx = car.x; camy = car.y; engine(0, 0.3); return;
  }
  let thr = 0, steer = 0, hb = false, spinIn = 0, flipIn = 0; // hb: handbrake, which starts a drift
  if (joy.on) { // the pad: drag the way you want to go, further to go faster. Past the outer ring is pressing hard: that slides the car, and in the air does tricks.
    let dx = joy.x - joy.ox, dy = joy.y - joy.oy, m = Math.hypot(dx, dy);
    if (m > HARD_R * 1.3) { const k = HARD_R * 1.3 / m; joy.ox = joy.x - dx * k; joy.oy = joy.y - dy * k; dx *= k; dy *= k; m = HARD_R * 1.3; } // the pad follows a finger that has gone past its edge
    joy.hard = m > HARD_R * (joy.hard ? 0.86 : 1);                                                                                     // a little slack, so the edge of the ring does not flicker
    if (m > 8) { const d = wrap(Math.atan2(dy, dx) - car.ang); steer = clamp(d * 2.4, -1, 1); thr = clamp(m / JOY_R, 0.25, 1) * (Math.abs(d) > 2 ? 0.55 : 1);
      // The pad pulled back behind a car that is standing still or held by something: it backs out, swinging its nose round to the finger,
      // then drives off. Without this a car nose-first against a tent or a palm could not leave: it only steers while it is rolling.
      if (car.rev ? Math.abs(d) < 1.15 || car.air : Math.abs(d) > 2.1 && car.vx * Math.cos(car.ang) + car.vy * Math.sin(car.ang) < 40 && !car.air && !car.drift) { car.rev = !car.rev; car.revS = d < 0 ? -1 : 1; } // the side it swings to is chosen once, so a finger held dead behind cannot leave it backing in a straight line
      if (car.rev) { thr = -1; steer = -car.revS; }
      else if (joy.hard) { hb = car.drift || Math.abs(d) > 0.5;                                                                             // pressed hard into a sharp turn: the back steps out. Hard and straight ahead is just driving.
        const c0 = Math.cos(car.a0), s0 = Math.sin(car.a0), side = (dy * c0 - dx * s0) / m, fwd = (dx * c0 + dy * s0) / m;             // in the air, read against the way the jump is going:
        if (Math.abs(side) > 0.7) spinIn = Math.sign(side); else if (fwd < -0.5) flipIn = -1; } }                                      // hard across it is a spin, hard back is a backflip
    else car.rev = false;
  } else { car.rev = false; thr = (keys.ArrowUp || keys.KeyW ? 1 : 0) - (keys.ArrowDown || keys.KeyS ? 1 : 0); steer = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    hb = !!(keys.Space || keys.ShiftLeft || keys.ShiftRight); if (hb) { spinIn = steer; flipIn = steer ? 0 : thr < 0 ? -1 : 0; } if (keys.KeyF) flipIn = 1; } // keyboard: hold Space for a drift; in the air Space with left or right spins, Space with down is a backflip, F a front flip
  if (run.fuel <= 0) thr = 0;
  car.steer += (steer - car.steer) * Math.min(1, dt * 9); car.thr = thr; car.safe -= dt;
  car.x += car.vx * dt; car.y += car.vy * dt;
  const e = 3, h0 = H(car.x, car.y), gx = (H(car.x + e, car.y) - H(car.x - e, car.y)) / (2 * e), gy = (H(car.x, car.y + e) - H(car.x, car.y - e)) / (2 * e);
  // A great ridge this car cannot climb yet: the sand takes its speed away as it goes up the face, and near the crest it gets no further.
  // This is done to the car's motion towards the far side, on the ground or in the air, so no run-up or jump gets over.
  lockAt(car.x, car.y); const lockB = LK.b, lockNx = LK.nx, lockNy = LK.ny;
  if (LK.k) { const v = car.vx * lockNx + car.vy * lockNy; if (v > 0) { const k = Math.min(1, (LK.hard ? 16 : 5 * lockB) * dt); car.vx -= lockNx * v * k; car.vy -= lockNy * v * k; } if (LK.hard) { car.vx -= lockNx * 260 * dt; car.vy -= lockNy * 260 * dt; }
    if (lockB > 0.45 && wallT <= 0 && !run.ch) { wallT = 8; note(T('wall', T('need')[LK.k - 1]), 'baba', 4); play('lose', 1.3, 0.5); } }
  wallT -= dt;
  // An 'arqoub the car is ready for is still a long climb: the sand lets it go up the face only so fast. A stronger engine than the
  // 'arqoub asks for climbs faster, and so does a turbo that is on. upX, upY: the way up; upCap: the climbing speed, 0 away from any such face.
  let upX = 0, upY = 0, upCap = 0;
  // The knife of a crest. Going north over the top of an 'arqoub the ground drops away at once, so how the car arrives decides what
  // happens next: eased over under CREST_V it tips into the drop and slides down on its wheels, and scores; flat out it flies off the
  // top and comes down tumbling. With an engine stronger than the dune needs, or the turbo on, that means lifting off before the top.
  if (car.crash > 0 && (car.crash -= dt) <= 0) car.crash = 0;
  if (!LK.k) { ridgeT(car.x, car.y); for (let k = 0; k < 2; k++) { const tn = WT[k], tp = car.wt[k]; car.wt[k] = tn; if (tp === 9 || tn === 9 || tp >= 0 || tn < 0 || car.roll || run.t < run.crestT) continue;
      run.crestT = run.t + 4; const v = Math.hypot(car.vx, car.vy); if (v > CREST_V) { car.crash = 4; if (!run.ch) note(T('crestFast'), 'baba', 3.4); } else { stunt(70, T('crestOk')); run.crests++; } } }
  if (!LK.k) { ridgeT(car.x, car.y); const t1 = WT[0], t2 = WT[1], on = t => t !== 9 && t > -0.95 && t < 0.95 && (t > 0.04 || t < 0), k = on(t2) ? 2 : on(t1) ? 1 : 0;
    if (k) { upY = (k === 2 ? t2 : t1) < 0 ? -1 : 1; upCap = 125 + 45 * (save.up.engine - GATES[k].engine) + 22 * PH.gear; }
    else { const dx = MRB.x - car.x, dy = MRB.y - car.y, dm = Math.hypot(dx, dy); if (dm < 3100 && dm > 90) { upX = dx / dm; upY = dy / dm; upCap = 125 + 22 * PH.gear; } } }
  // A run-up counts. The speed a car brings onto a face is not lost at once: it is carried up as momentum that the sand takes back
  // bit by bit, so a car that charges the dune is well up it before it is down to a crawl, and one that starts from rest crawls all the way.
  if (upCap && !car.onFace) car.mom = clamp(Math.hypot(car.vx, car.vy) - upCap, 0, 320);
  car.onFace = upCap > 0; car.mom = Math.max(0, car.mom - 55 * dt);
  region(car.x, car.y); gDrag = gRr = gGrip = 0; for (let i = 0; i < 6; i++) { gDrag += RW[i] * G_DRAG[i]; gRr += RW[i] * G_RR[i]; gGrip += RW[i] * G_GRIP[i]; }
  let sp = Math.hypot(car.vx, car.vy); run.dist += sp * dt; run.nr += sp * dt; if (run.nr > run.noRoll) run.noRoll = run.nr; if (RW[3] > 0.5) run.rDist += sp * dt;
  // A ramp: crossed the right way, on the wheels or skimming just above the sand, it throws the car up. Faster in is higher out.
  if ((car.rampT -= dt) <= 0 && !car.roll && car.z - h0 < 16) for (const o of RAMPS) { const dx = car.x - o.x, dy = car.y - o.y; if (dx > 60 || dx < -60 || dy > 60 || dy < -60) continue;
    const al = dx * o.cs + dy * o.sn, vd = car.vx * o.cs + car.vy * o.sn; if (al < -14 || al > 40 || Math.abs(dy * o.cs - dx * o.sn) > 38 || vd < 120) continue;
    if (!car.air) { car.air = true; car.airT = 0; endTwo(); car.a0 = car.ang; car.trick = null; car.fp = car.fy = 0; }
    car.vz = clamp(100 + vd * 0.62, 180, 400) * PH.hop; car.z = Math.max(car.z, h0); car.rampT = 0.5; run.ramps++; play('whoosh', 1.25, 0.9); buzz(25); puff(car.x, car.y, 0, 0, 6, true); ring(car.x, car.y, '#fff1d6'); break; }
  if (car.roll) { // tumbling down the slope: no control until the buggy lands back on its wheels
    car.rollT += dt; const k = car.rollT / 1.15, f = Math.min(1, dt * 5), v = 200 * (1 - k * 0.8);
    car.vx += (car.rdx * v - car.vx) * f; car.vy += (car.rdy * v - car.vy) * f; car.z = h0;
    if (Math.random() < dt * 30) puff(car.x, car.y, 0, 0, 1, true);
    if (k >= 1) { car.roll = 0; car.safe = 1.6; car.vx *= 0.4; car.vy *= 0.4; car.gvz = 0; }
  } else if (car.air) {
    car.vz -= GRAV * dt; car.z += car.vz * dt; car.airT += dt;
    // A trick is one full turn, paced to finish before the wheels touch down, so a flip or spin started on a big enough jump lands clean.
    const left = (car.vz + Math.sqrt(Math.max(0, car.vz * car.vz + 2 * GRAV * Math.max(0, car.z - h0)))) / GRAV; // seconds until landing, on level ground
    if (!car.trick && (flipIn || spinIn) && left > 0.42) car.trick = { flip: flipIn, spin: flipIn ? 0 : spinIn, rate: Math.min(17, TAU / Math.max(0.36, left * 0.78)), left: TAU };
    if (car.trick) { const tk = car.trick, d = Math.min(tk.left, tk.rate * dt); tk.left -= d; car.fp += tk.flip * d; car.fy += tk.spin * d; car.ang += tk.spin * d; if (tk.left <= 0) car.trick = null; } // fp: how far the car has flipped, nose down positive
    else car.ang += car.steer * 0.25 * dt; // barely any steering in the air, so a jump lands pointing the way it is travelling
    if (car.vz < 0 && (car.z - h0) / Math.max(60, -car.vz) < 0.22) { const e = wrap(car.fp); if (Math.abs(e) < 1.1) car.fp -= e * Math.min(1, dt * 14); } // close to the ground: ease the wheels level
    if (car.z <= h0) { // landing
      const cs = Math.cos(car.ang), sn = Math.sin(car.ang), l = -car.vx * sn + car.vy * cs, sl = -gx * sn + gy * cs, gm = Math.hypot(gx, gy), upside = Math.abs(wrap(car.fp)) > 0.8;
      const flips = Math.round(car.fp / TAU), spins = Math.round(car.fy / Math.PI);
      car.air = false; car.z = h0; car.gvz = gx * car.vx + gy * car.vy; car.fp = car.fy = 0; car.trick = null;
      if (car.drift && car.airT > 0.4) endDrift();
      if (car.airT > 0.32 || upside) {
        shake = Math.min(9, 3 + car.airT * 5); play('hit', 0.8, 0.6); puff(car.x, car.y, car.vx * 0.2, car.vy * 0.2, 8, true); buzz(30); ring(car.x, car.y, '#fff1d6', 22);
        const flew = car.crash > 0; car.crash = 0; // came over the crest of an 'arqoub too fast
        if (upside || flew || (car.safe <= 0 && ((Math.abs(l) > 0.5 * sp && sp > 150) || Math.abs(sl) > PH.tip + 0.13))) { if (gm > 0.08) startRoll(-gx, -gy); else startRoll(-sn * (l || 1), cs * (l || 1)); }
        else { // a clean landing banks the jump and any tricks done in it
          run.air += car.airT; if (car.airT > run.maxAir) run.maxAir = car.airT; if (regAt(car.x, car.y) === 2) run.rAir += car.airT;
          let pts = car.airT * 40, label = T('jump', car.airT.toFixed(1));
          if (spins) { const deg = Math.abs(spins) * 180; pts += Math.abs(spins) * 70; label = deg + '!'; run.spins += Math.abs(spins) >> 1; }
          if (flips) { pts += Math.abs(flips) * 160; label = T(flips < 0 ? 'st_back' : 'st_front', Math.abs(flips)) + (spins ? ' ' + Math.abs(spins) * 180 : ''); run.flips += Math.abs(flips); }
          stunt(pts, label); if (flips || Math.abs(spins) > 1 || car.airT > 0.9) note(pick(T('wow')), '', 1.4);
        }
      }
    }
  } else {
    let cs = Math.cos(car.ang), sn = Math.sin(car.ang);
    const want = hb && sp > 150 && Math.abs(car.steer) > 0.3; if (want && !car.drift) { car.drift = true; car.dsc = 0; car.dyaw = 0; car.dT = 0; car.dsn = 0; play('whoosh', 0.7, 0.6); buzz(15); }
    // A slide holds an angle rather than spinning the car round: it starts with a kick that throws the back out, then the further the car is
    // already sideways the less it turns in, so the nose stays ahead of the way it is going by about fifty degrees and most of the speed carries.
    const f0 = car.vx * cs + car.vy * sn, l0 = -car.vx * sn + car.vy * cs, slip = Math.atan2(Math.abs(l0), Math.abs(f0) + 1), deeper = car.steer * l0 < 0;
    const dmul = car.drift ? (1.3 + 0.9 * Math.max(0, 1 - car.dT / 0.3)) * (deeper ? 1 - 0.82 * sstep(0.45, 0.95, slip) : 1.15) : 1;
    let tf = clamp(f0 / 150, -1, 1); if (thr > 0.2 && tf > -0.05 && tf < 0.3) tf = 0.3; else if (thr < -0.2 && tf < 0.05 && tf > -0.3) tf = -0.3; // under power the wheels dig round even at a standstill, so a car held against something can turn away from it
    const yr = car.steer * TURN * tf * dmul; // how fast the car is turning
    car.ang += yr * dt; cs = Math.cos(car.ang); sn = Math.sin(car.ang);
    let f = car.vx * cs + car.vy * sn, l = -car.vx * sn + car.vy * cs; const sf = gx * cs + gy * sn, sl = -gx * sn + gy * cs; car.sf = sf;
    // Climbing: pointing uphill the engine pulls 60% harder at any speed, so the car charges a dune and has speed left to fly off the crest,
    // and at a crawl low gear adds as much again and more. From rest it pulls 3 × 350 = 1050 against 700 per unit of slope plus the sand's 26,
    // so it climbs a slope of 1.46; the steepest slip face outside Tal Moreeb is 1.10. On the level the car pulls away as it always has.
    const up = sstep(0.1, 0.4, sf), low = 1 + up * (PH.cl + 1.4 * clamp(1 - Math.abs(f) / 170, 0, 1));
    // The turbo: after most of a second with the foot flat down it comes on, and gives the engine more pull for as long as it stays down.
    if (PH.turbo) { car.tb = thr > 0.85 && !car.rev ? Math.min(1, car.tb + dt * 1.3) : Math.max(0, car.tb - dt * 3); const on = car.tb >= 1;
      if (on && !car.tbOn) { play('whoosh', 1.7, 0.7); buzz(25); shake = Math.max(shake, 4); float(car.x, car.y - 122, T('turboOn')[PH.turbo - 1], '#bfe6ff'); car.boostT = Math.max(car.boostT, 0.5); } if (!on && car.tbOn) hiss(0.09, 3200, 0.4); car.tbOn = on; } // letting go of the throttle: the turbo sighs
    // (The turbo is for pulling: all of it up to a fair speed, and only a fifth of it flat out, so it climbs and gets away but does not turn the car into a rocket.)
    const hold = lockB > 0 && cs * lockNx + sn * lockNy > 0.15 ? 1 - 0.85 * lockB : 1; // the engine of a car that is not ready digs in on a ridge face instead of pulling
    const push = (thr > 0 ? thr * PH.acc * low * (car.tbOn ? 1 + 0.18 * PH.turbo * clamp((430 - f) / 170, 0.2, 1) : 1) : thr < 0 ? (f > 20 ? -BRAKE : thr * PH.acc * (car.rev ? 0.8 : 0.5)) : 0) * hold;
    f += (push - GR * sf - DRAG * gDrag * PH.drag * f) * dt; f -= clamp(f, -PH.rr * gRr * dt, PH.rr * gRr * dt);   // engine, gravity along the slope, drag, soft-sand resistance
    if (upCap) { const cu = cs * upX + sn * upY; if (cu > 0.25) { const cap = (upCap + car.mom + (car.tbOn ? 65 : 0)) / cu; if (f > cap) f -= (f - cap) * Math.min(1, 5 * dt); } } // going up a great ridge
    l += -GR * sl * dt; l *= Math.exp(-(car.drift ? (want ? 1.05 + 3 * Math.max(0, slip - 0.85) : 3) : PH.grip + gGrip) * dt); // the slope pulls sideways; the tyres only half hold in sand, hardly at all in a slide, and bite again once it is let go
    car.vx = cs * f - sn * l; car.vy = sn * f + cs * l; sp = Math.hypot(car.vx, car.vy);
    const gvz = gx * car.vx + gy * car.vy;
    if ((car.gvz - gvz) / dt > GRAV * (0.75 + 0.9 * sstep(400, 560, sp)) && sp > 120) { car.air = true; car.vz = car.gvz; car.airT = 0; car.z = h0; play('whoosh', 1, 0.7); } // the ground drops away faster than gravity: take off. Boosted well past its own top speed the car holds the sand harder, or it would skim every swell with no steering.
    else car.z = h0;
    car.gvz = gvz;
    if (thr > 0.5 && sp < 35 && sf > 0.36 && lockB <= 0) { stallT += dt; if (stallT > 0.9 && hintT <= 0) { hintT = 12; note(T('stall'), 'baba', 3.2); } } else stallT = 0; // stopped on a face too steep even for low gear (Tal Moreeb has them): Baba says how to get up it
    if (car.air) { endTwo(); car.a0 = car.ang; // a slide is not ended by taking off: a short hop over a crest carries it through
      car.trick = null; car.fp = car.fy = 0; if (car.vz > 0) car.vz *= PH.hop; }
    if (car.drift) { // points for how sideways and how fast; a full circle is a donut
      car.dsc += Math.atan2(Math.abs(l), Math.abs(f) + 1) * sp * dt * 0.3; car.dyaw += yr * dt;
      if (Math.abs(car.dyaw) > TAU) { car.dyaw -= Math.sign(car.dyaw) * TAU; car.dsc += 120; run.donuts++; float(car.x, car.y - 150, T('st_donut'), '#ffe07a'); }
      car.dT += dt; if ((car.dsn -= dt) <= 0) { car.dsn = 0.2; play('whoosh', 0.5 + Math.random() * 0.18, 0.2); } // the hiss of sliding sand
      if (!want && Math.abs(l) < 45) endDrift(true);
    }
    // what tips the car: the slope across it, and the pull of a fast turn (much less while it is sliding)
    const q = sl + f * yr / GR * (car.drift ? 0.15 : 0.62), ex = Math.abs(q) - PH.tip;
    if (car.safe <= 0 && ex > 0 && sp > 60 && !car.air) { car.tip += ex * 3.2 * dt * (0.6 + sp / 400) * (1 - 0.5 * car.tip); // slower near the top, so there is a moment to catch it
      if (Math.abs(sl) < PH.tip * 0.6) car.tip = Math.min(car.tip, 0.8); // a fast turn on level sand lifts two wheels but cannot roll the car on its own
      car.tside = q > 0 ? 1 : -1; if (car.tip >= 1) startRoll(sn * car.tside, -cs * car.tside); }
    else car.tip = Math.max(0, car.tip - dt * 1.3);
    if (car.tip > 0.3 && !car.roll && !car.air) { car.twoT += dt; run.two += dt; } else if (car.twoT > 0) endTwo(); // on two wheels
    if (!car.roll && !car.air) {
      // The foot down throws sand: a heavy tail from both back wheels while the car is pulling away or climbing, a thinner one at speed.
      // And the moment the throttle is stamped on from nothing, the back end squats and kicks up a burst with a cough of smoke.
      const load = clamp(thr * (1 - sp / 520) + Math.max(0, sf) * 1.6, 0, 1);
      if (thr > 0.5 && Math.random() < dt * (8 + 62 * load)) { const w = Math.random() < 0.5 ? 24 : -24, v = 150 + 170 * load + sf * 160; puff(car.x - cs * 38 - sn * w, car.y - sn * 38 + cs * w, -cs * v, -sn * v, 1, load > 0.45, 1); }
      if (thr > 0.8 && car.pthr < 0.3 && sp < 380) { for (const w of [24, -24]) puff(car.x - cs * 38 - sn * w, car.y - sn * 38 + cs * w, -cs * 240, -sn * 240, 5, true, 1); for (let i = 0; i < 4; i++) smoke(car.x - cs * 46, car.y - sn * 46 - 9, -cs * 90, -sn * 90, 1); shake = Math.max(shake, 2.5); hiss(0.05, 900, 0.18); }
      if ((thr > 0.3 && sp > 50) || Math.abs(l) > 55) { if (Math.random() < dt * (14 + sp * 0.06) * (car.drift ? 4 : 1)) puff(car.x - cs * 38 + (Math.random() - 0.5) * 50 * sn, car.y - sn * 38 - (Math.random() - 0.5) * 50 * cs, -car.vx * 0.25 - (car.drift ? sn * l * 0.5 : 0), -car.vy * 0.25 + (car.drift ? cs * l * 0.5 : 0), 1, car.drift); }
      // The exhaust: a wisp at a steady speed, a thick grey plume when the engine is working hard, pulling away or climbing.
      const exx = car.x - cs * 46 + sn * 10, exy = car.y - sn * 46 - cs * 10 - 9;
      if (car.tbOn && Math.random() < dt * 34 * PH.turbo) { const sd = PH.turbo > 1 && Math.random() < 0.5 ? -1 : 1; parts.push({ x: car.x - cs * 46 + sn * 10 * sd, y: car.y - sn * 46 - cs * 10 * sd - 9, vx: -cs * (120 + Math.random() * 80), vy: -sn * (120 + Math.random() * 80), life: 0.16 + Math.random() * 0.14, r: 3 + Math.random() * 2.5, c: 5, s: 1 }); } // the turbo's blue flame, from both pipes when there are two
      if (thr > 0.3) { if (Math.random() < dt * (9 + 46 * load)) smoke(exx, exy, -cs * 46, -sn * 46, load); }
      else if (car.pthr > 0.8 && sp > 240) { for (let i = 0; i < 4; i++) parts.push({ x: exx, y: exy, vx: -cs * (90 + Math.random() * 90) + (Math.random() - 0.5) * 50, vy: -sn * (90 + Math.random() * 90) + (Math.random() - 0.5) * 50, life: 0.22 + Math.random() * 0.14, r: 3 + Math.random() * 2.5, c: 3, s: 1 }); smoke(exx, exy, -cs * 60, -sn * 60, 0.8); hiss(0.07, 420, 0.12); play('tek', 0.42, 1.1); } // the throttle snapped shut at speed: a lick of flame
      // A slide ploughs sand out sideways from the back wheels, the way the car is sliding, in darker thrown sand that shows against the dune.
      if (car.drift && Math.abs(l) > 45 && Math.random() < dt * Math.min(70, Math.abs(l) * 0.24) && parts.length < 190) { const sd = l > 0 ? 1 : -1, w = Math.random() < 0.5 ? 27 : -27, v = Math.abs(l) * (0.55 + Math.random() * 0.4);
        parts.push({ x: car.x - cs * 34 - sn * w, y: car.y - sn * 34 + cs * w, vx: -sn * sd * v - cs * 90 + (Math.random() - 0.5) * 70, vy: cs * sd * v - sn * 90 + (Math.random() - 0.5) * 70, life: 0.32 + Math.random() * 0.3, r: 3.5 + Math.random() * 4.5, c: 1 }); }
      car.trk += sp * dt; if (car.trk > 13) { car.trk = 0; for (const s of [0, 1]) { const w = s ? 27 : -27, a = tracks[s]; const mx = car.x - cs * 34 - sn * w, my = car.y - sn * 34 + cs * w; a.push(mx, my); if (a.length > 520) a.splice(0, 2);
        const k = tracks[2 + s]; if (car.drift) { k.push(mx, my); if (k.length > 420) k.splice(0, 2); } else if (k.length && !isNaN(k[k.length - 1])) k.push(NaN, NaN); } }
    }
  }
  car.pthr = thr; // last frame's throttle, to catch it being snapped shut
  if (run.chain && !car.air && !car.drift && car.twoT <= 0 && (run.chainT -= dt) <= 0) run.chain = 0; // the combo clock runs only between stunts
  if (car.air || car.roll) for (const a of tracks) if (a.length && !isNaN(a[a.length - 1])) a.push(NaN, NaN); // break the tyre marks
  // the rim of the reserve turns the buggy back
  const d = Math.hypot(car.x, car.y); run.t += dt; if (d > run.far) run.far = d; if (sp > run.maxSp) run.maxSp = sp; // for the missions: the clock, how far from the camp, top speed
  { const rd = rimD(car.x, car.y); if (rd > R - 30) { const k = (rd - (R - 30)) * 5 * dt; car.vx -= (car.x - CX) / rd * k * 60; car.vy -= (car.y - CY) / rd * k * 60; if (rd > R + 60) { car.x = CX + (car.x - CX) * (R + 60) / rd; car.y = CY + (car.y - CY) * (R + 60) / rd; } if (edgeT <= 0) { note(T('edge'), '', 2); edgeT = 4; } } }
  edgeT -= dt; hitT -= dt; hintT -= dt;
  if (car.boostT > 0) { car.boostT -= dt; if (!car.roll && Math.random() < dt * 60) { const cs = Math.cos(car.ang), sn = Math.sin(car.ang); puff(car.x - cs * 46, car.y - sn * 46 - (car.z - h0) * 0.7, -cs * 220, -sn * 220, 1, false, Math.random() < 0.6 ? 3 : 2); } } // flame and smoke from the exhaust
  // the last resort: the engine has been pulling for a while and the car has not moved a car's length. Baba tows it to open sand close by.
  if (Math.abs(thr) > 0.3 && !car.air && !car.roll && lockB < 0.02) { if (Math.hypot(car.x - car.sx, car.y - car.sy) > 34) { car.sx = car.x; car.sy = car.y; car.st = 0; } else if ((car.st += dt) > 2.4) rescue(); }
  else { car.sx = car.x; car.sy = car.y; car.st = 0; }
  // solid things: bump and slow down
  const bump = (o, oy) => { const dx = car.x - o.x, dy = car.y - (o.y - oy), rr = o.rad + 27, d2 = dx * dx + dy * dy; if (d2 >= rr * rr || car.air) return false;
    const dd = Math.sqrt(d2) || 1, nx = dx / dd, ny = dy / dd, vn2 = car.vx * nx + car.vy * ny; car.x += nx * (rr - dd); car.y += ny * (rr - dd);
    if (vn2 < 0) { car.vx -= nx * vn2 * 1.3; car.vy -= ny * vn2 * 1.3; if (vn2 < -90 && hitT <= 0) { play('hit'); shake = 6; hitT = 0.4; buzz(40); } } return true; };
  for (const p of PROPS) if (p.rad && Math.abs(p.x - car.x) < 140 && Math.abs(p.y - car.y) < 140) bump(p, p.rad * 0.35);
  for (const a of ANIMALS) { // animals wander near home and trot away from a fast buggy
    const dx = a.x - car.x, dy = a.y - car.y, dc = Math.hypot(dx, dy);
    const shy = a.kind === 'gazelle'; // gazelles bolt early and fast; camels and oryx only step aside
    if (shy && dc < 240 && !a.seen) { a.seen = 1; run.reem++; } // each gazelle counts once a run for the gazelle mission
    if (dc < (shy ? 230 : 115) && sp > (shy ? 60 : 110) && a.run <= 0) { a.run = shy ? 2.2 : 1.5; a.rx = dx / (dc || 1); a.ry = dy / (dc || 1); }
    let mx = 0, my = 0;
    if (a.run > 0) { a.run -= dt; mx = a.rx * (shy ? 210 : 90); my = a.ry * (shy ? 210 : 90); }
    else if (a.wait > 0) a.wait -= dt;
    else { const tx = a.tx - a.x, ty = a.ty - a.y, m = Math.hypot(tx, ty); if (m < 6) { a.wait = 1 + Math.random() * 4; const an = Math.random() * TAU, rr = 40 + Math.random() * 110; a.tx = a.hx + Math.cos(an) * rr; a.ty = a.hy + Math.sin(an) * rr * 0.7; } else { mx = tx / m * 20; my = ty / m * 20; } }
    if (mx || my) { a.x += mx * dt; a.y += my * dt; a.ph += dt * (a.run > 0 ? 13 : 4.5); if (Math.abs(mx) > 2) a.dir = mx > 0 ? 1 : -1; }
    if (dc < 60) bump(a, 8);
  }
  for (const o of CLIMB) { // the other cars keep at their climbing
    if (o.wait > 0) o.wait -= dt; else { o.y += o.dir * (o.dir < 0 ? o.sp : 170) * dt; if (o.y <= o.y1) { o.y = o.y1; o.dir = 1; o.wait = 3 + o.sp % 3; } else if (o.y >= o.y0) { o.y = o.y0; o.dir = -1; o.wait = 2; }
      if (Math.abs(o.x - car.x) < 700 && Math.abs(o.y - car.y) < 520 && Math.random() < dt * 9) puff(o.x, o.y + (o.dir < 0 ? 34 : -34), 0, o.dir < 0 ? 70 : -40, 1, true, 1); }
    if (Math.abs(o.x - car.x) < 80 && Math.abs(o.y - car.y) < 80) bump(o, 0); }
  // pick-ups
  if (!run.ch) for (const o of DATES) if (!o.off) { const dx = o.x - car.x, dy = o.y - car.y; if (dx * dx + dy * dy < PH.pick) { o.off = true; run.dates++; if (run.t < 60) run.d60++; if (regAt(o.x, o.y) === 5) run.rDates++; play('date', 1 + (run.dates % 8) * 0.06); if (dx * dx + dy * dy > 2500 && flyers.length < 40) flyers.push({ x: o.x, y: o.y, life: 1 }); else spark(o.x, o.y - 6, 3); } } // a date picked up from a distance flies into the basket
  if (!run.ch) for (const o of GOLD) if (!o.off) { const dx = o.x - car.x, dy = o.y - car.y; if (dx * dx + dy * dy < PH.pick + 1200) { o.off = true; run.dates += 10; run.gold++; play('power', 1.6); buzz(30); float(o.x, o.y - 44, T('goldPlus'), '#ffe07a'); spark(o.x, o.y - 10, 16); ring(o.x, o.y, '#ffe07a'); } }
  for (const o of PADS) { o.cd -= dt; if (o.cd > 0 || car.air || car.roll) continue; const dx = o.x - car.x, dy = o.y - car.y; // a boost strip: a shove the way its arrows point
    if (dx * dx + dy * dy < 2600) { o.cd = 2; car.vx += o.cs * 240; car.vy += o.sn * 240; car.boostT = 1.4; run.boosts++; play('power', 1.4, 0.8); buzz(25); float(car.x, car.y - 100, T('st_boost'), '#bff0c0'); ring(o.x, o.y, '#bff0c0', 30); } }
  if (car.air) for (const o of HOOPS) if (!o.off) { const dx = car.x - o.x, dy = car.y - o.y; if (dx > 70 || dx < -70 || dy > 70 || dy < -70) continue; // a hoop: flown through, off a ramp
    if (Math.abs(dx * o.cs + dy * o.sn) < 30 && Math.abs(dy * o.cs - dx * o.sn) < 52 && car.z - h0 > 12) { o.off = true; run.hoops++; stunt(120, T('st_hoop')); play('zone', 1.5); buzz(30); spark(o.x, o.y - 84, 18); } }
  if (!run.ch) for (const o of CANS) if (!o.off) { const dx = o.x - car.x, dy = o.y - car.y; if (dx * dx + dy * dy < 2200) { o.off = true; run.cans++; run.fuel = Math.min(run.max, run.fuel + 26); run.low = false; play('power'); float(o.x, o.y - 30, T('canPlus'), '#bff0c0'); } }
  let cur = '';
  // in a challenge no places are found: the car was carried to the arena
  for (const s of run.ch ? [] : SITES) { const dx = s.x - car.x, dy = s.y - car.y, rr = reach(s); if (dx * dx + dy * dy >= rr * rr) continue; cur = s.id;
    if (!run.seen[s.id]) { run.seen[s.id] = 1; run.seenT[s.id] = run.t; if (!save.cards.includes(s.id)) { save.cards.push(s.id); save.coins += s.coins; run.cards.push(s.id); addXP(30); persist(); coinsUI(); play('zone'); note(T('found', T('s_' + s.id), s.coins), 'card', 3.2); } } }
  if (cur !== run.cur) { run.cur = cur; if (cur) { run.vis.push(cur); if (run.vis.length > 60) run.vis.shift(); } } // the order places were entered, for delivery missions
  // The two camps and the old well each put 40% of a tank back, once a run. They wait until there is room for all of it, so driving past with fuel to spare does not use one up.
  if (REST[cur] && !run.rest[cur] && !run.ch && !run.tut && run.fuel < run.max * 0.6) { run.rest[cur] = 1; run.fuel += run.max * 0.4; run.low = false; play('power', 0.9); buzz(30); float(car.x, car.y - 110, T('canPlus'), '#bff0c0'); note(T('rest', T('s_' + cur)), 'baba', 3); }
  run.mt -= dt; if (run.mt <= 0) { run.mt = 0.25; checkMissions(); misHud();
    // which region the car is in. Crossing into another one is announced by name. A postcard, a finished mission or a new level is left to be read first; anything slighter gives way.
    const rg = regAt(car.x, car.y); if (RW[rg] > 0.6 && rg !== run.reg) { run.reg = rg; if (!run.regs[rg]) { run.regs[rg] = 1; run.regN++; } if (!run.tut && !run.ch && run.t > 2) run.regNote = rg; }
    if (run.regNote >= 0 && (noteT <= 0 || $('note').className !== 'card')) { note(T('reg')[run.regNote], 'zone', 2.6); run.regNote = -1; }
    // over a great ridge for the first time: a prize, and word of it
    { const z = zoneAt(car.x, car.y); if (z > save.wall && !run.tut) { for (let k = save.wall + 1; k <= z; k++) { const c = [0, 100, 300][k]; save.coins += c; note(T('crossed', T('wallName')[k - 1], c), 'card', 5); } save.wall = z; persist(); coinsUI(); play('power', 1.2); spark(car.x, car.y - 60, 26); } }
    // the big map clears round the car, and a place that comes within range goes on both maps as a question mark
    if (!run.ch) run.fogNew += uncover(car.x, car.y); const quiet = noteT <= 0 || $('note').className !== 'card';
    if (!run.ch) for (const q of SITES) if (!save.cards.includes(q.id) && !save.spot.includes(q.id) && (q.x - car.x) ** 2 + (q.y - car.y) ** 2 < SPOT_R * SPOT_R) { save.spot.push(q.id); persist(); if (quiet && !run.tut) note(T('spot'), '', 2.6); play('tek', 1.3, 1.4); }
    // Early in a free run Baba says which way the nearest place still to be found lies, so there is always somewhere to head for.
    if (!run.rum && run.t > 1.5 && !run.tut && !run.ch && (quiet || run.t > 12)) { run.rum = 1; let best = null, bd = 1e9, beyond = false; for (const q of SITES) if (!save.cards.includes(q.id)) { if (!canReach(q)) { beyond = true; continue; } const d = Math.hypot(q.x - car.x, q.y - car.y); if (d < bd) { bd = d; best = q; } }
      if (best && quiet) note(T('rumour', T('dir')[Math.round(Math.atan2(best.x - car.x, car.y - best.y) / (Math.PI / 4) + 8) % 8]), 'baba', 4.2);
      else if (beyond && quiet) note(T('rumourWall', T('wallName')[nextGate() - 1], T('need')[nextGate() - 1]), 'baba', 5); } } // everything in reach is found: what is left lies over the next ridge
  if (run.tut) tutTick(dt);
  if (run.ch) { // the golden date challenge: the clock, the other cars, the dates. Fuel does not run down.
    chTick(dt); if (st !== 'play') return;
  } else {
    if (!run.tut) run.fuel -= dt * (0.25 + 0.75 * Math.abs(thr)) * BURN; // the tank stays full during the first lesson
    if (!run.low && run.fuel < run.max * 0.2 && run.fuel > 0) { run.low = true; note(T('fuelLow'), '', 3); }
    if (run.fuel <= 0) { run.fuel = 0; if (sp < 30 && !car.air && !car.roll) { run.over += dt; if (run.over > 0.9) { endRun(false); return; } } }
  }
  // camera looks a little ahead of the buggy
  // the car leans with the ground under it, and noses up or down in the air
  const c2 = Math.cos(car.ang), s2 = Math.sin(car.ang), kt = Math.min(1, dt * 9);
  car.pit += ((car.air ? clamp(car.vz / 380, -0.5, 0.55) : car.roll ? 0 : Math.atan(gx * c2 + gy * s2)) - car.pit) * kt;
  car.rol += ((car.air || car.roll ? 0 : Math.atan(gy * c2 - gx * s2)) - car.rol) * kt;
  { const c3 = Math.cos(car.ang), s3 = Math.sin(car.ang); car.dl += ((car.drift ? clamp((-car.vx * s3 + car.vy * c3) / 500, -0.15, 0.15) : 0) - car.dl) * Math.min(1, dt * 8); } // the body leans out of a slide
  car.lean += ((car.air || car.roll ? 0 : car.tside * clamp((car.tip - 0.1) / 0.9, 0, 1) * 0.62) - car.lean) * Math.min(1, dt * 10); // one side lifts as the car tips
  car.spin += (car.vx * c2 + car.vy * s2) / (12.5 * CS) * dt;
  const k = Math.min(1, dt * 4); camx += (car.x + car.vx * 0.3 - camx) * k; camy += (car.y + car.vy * 0.3 - (car.z - h0) * 0.4 - camy) * k; // and up with a high jump, so the car stays in the picture
  camZ += (1 - 0.2 * sstep(150, 430, sp) - 0.08 * clamp((car.z - h0) / 150, 0, 1) - 0.42 * sstep(110, 600, h0) - camZ) * Math.min(1, dt * 2.2); // pull back at speed and on a big jump, so there is more to see ahead
  engine(sp, thr);
}

// ---------- drawing a frame ----------
const draws = [];
function drawCar(c) {
  const alt = Math.max(0, car.z - H(car.x, car.y)), col = COLORS[save.color] || COLORS.white, cs = Math.cos(car.ang), sn = Math.sin(car.ang);
  const f = car.vx * cs + car.vy * sn, l = -car.vx * sn + car.vy * cs, ss = 1 - Math.min(0.4, alt / 400);
  c.save(); c.translate(car.x + 7 + alt * 0.4, car.y + 9 + alt * 0.3); c.rotate(car.ang); c.scale(ss, ss);
  c.fillStyle = 'rgba(60,30,15,' + (0.3 - Math.min(0.15, alt / 800)) + ')'; c.beginPath(); c.roundRect(-52, -33, 104, 66, 18); c.fill(); c.restore();
  const tumble = car.roll ? -car.rside * car.rollT / 1.15 * TAU * 2 : car.lean - car.dl + car.tip * 0.05 * Math.sin(t * 24);
  drawCar3D(c, car.x, car.y, 1, { ang: car.ang, pit: car.pit - car.fp, rol: car.rol + tumble, lift: alt + (car.roll ? 8 + Math.abs(Math.sin(tumble)) * 16 : Math.abs(Math.sin(car.lean)) * 34 + Math.abs(Math.sin(car.fp)) * 20), steer: car.steer, spin: car.spin,
    speed: f, lat: l, t, air: car.air && car.airT > 0.12, mouth: car.air || car.roll || car.tip > 0.35 ? 'o' : '', col, truck: save.truck });
  const live = car.drift && car.dsc > 12 ? T('st_drift') + ' ' + Math.round(car.dsc) : car.twoT > 0.25 ? T('st_two', car.twoT.toFixed(1)) : ''; // the stunt in progress, counted above the car
  if (live) { c.font = '800 22px "Baloo Bhaijaan 2", sans-serif'; c.textAlign = 'center'; c.lineWidth = 5; c.strokeStyle = INK; c.strokeText(live, car.x, car.y - 150); c.fillStyle = '#ffe07a'; c.fillText(live, car.x, car.y - 150); }
  if (run.live && run.chain > 0 && !car.roll) { // the combo: what the next stunt is multiplied by, and the time left to land it
    const m = Math.min(CH_MAX, run.chain + 1), y = car.y + 76, top = m >= CH_MAX;
    c.font = '800 28px "Baloo Bhaijaan 2", sans-serif'; c.textAlign = 'center'; c.lineWidth = 5; c.strokeStyle = INK; c.strokeText('×' + m, car.x, y); c.fillStyle = top ? '#ff8a3c' : '#ffe07a'; c.fillText('×' + m, car.x, y);
    c.fillStyle = INK; c.beginPath(); c.roundRect(car.x - 33, y + 6, 66, 9, 4.5); c.fill(); c.fillStyle = top ? '#ff8a3c' : '#ffe07a'; c.beginPath(); c.roundRect(car.x - 31, y + 8, 62 * clamp(run.chainT / CH_WIN, 0, 1), 5, 2.5); c.fill();
  }
  if (car.tip > 0.7 && !car.roll) { c.fillStyle = SHEMAGH; c.strokeStyle = '#fffaf0'; c.lineWidth = 4; c.font = '800 32px "Baloo Bhaijaan 2", sans-serif'; c.textAlign = 'center'; c.strokeText('!', car.x, car.y - 122); c.fillText('!', car.x, car.y - 122); }
}
function drawRamp(c, o) { // a wooden kicker: low at the back, 26 high at the lip, with arrows up it
  const { x, y, cs, sn } = o, L0 = -54, L1 = 36, WD = 34, UP = 26, P = (al, ac, z) => [x + cs * al - sn * ac, y + sn * al + cs * ac - z], zz = al => UP * (al - L0) / (L1 - L0);
  const poly = (pts, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); c.fill(); if (col[0] === '#') c.stroke(); };
  const a = P(L0, -WD, 0), b = P(L0, WD, 0), e = P(L1, WD, 0), d = P(L1, -WD, 0), e2 = P(L1, WD, UP), d2 = P(L1, -WD, UP), back = () => poly([d, e, e2, d2], '#6b4226');
  c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = 2;
  poly([a, b, e, d].map(q => [q[0] + 7, q[1] + 9]), 'rgba(60,30,15,.22)');
  if (cs > 0) poly([a, d, d2], '#8a5a34'); else poly([b, e, e2], '#8a5a34');  // the side facing away
  if (sn <= 0) back();
  poly([a, b, e2, d2], '#d19a5c');
  c.strokeStyle = 'rgba(43,26,18,.35)'; c.lineWidth = 1.4; c.beginPath(); for (let k = 1; k < 5; k++) { const al = L0 + (L1 - L0) * k / 5, p = P(al, -WD, zz(al)), q = P(al, WD, zz(al)); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); } c.stroke();
  for (const al of [-30, 0]) { const p = P(al - 9, -17, zz(al - 9)), q = P(al + 9, 0, zz(al + 9)), r2 = P(al - 9, 17, zz(al - 9)); c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.lineTo(r2[0], r2[1]); c.strokeStyle = INK; c.lineWidth = 9; c.stroke(); c.strokeStyle = '#fffaf0'; c.lineWidth = 5; c.stroke(); }
  c.strokeStyle = INK; c.lineWidth = 2;
  if (cs > 0) poly([b, e, e2], '#a8713f'); else poly([a, d, d2], '#a8713f');   // the side facing the viewer
  if (sn > 0) back();
}
function drawHoop(c, o) { // a ring on two posts, set across the line of a ramp; it fades once flown through
  const { x, y, cs, sn } = o, r = 50, hc = 84, ux = -sn, uy = cs, GA = c.globalAlpha; if (o.off) c.globalAlpha = GA * 0.3;
  c.fillStyle = 'rgba(60,30,15,.2)'; c.beginPath(); c.ellipse(x + 4, y + 3, 8 + Math.abs(ux) * r, 6 + Math.abs(uy) * r * 0.5, 0, 0, TAU); c.fill();
  c.lineCap = 'round'; for (const sg of [-1, 1]) { const px = x + ux * r * sg, py = y + uy * r * sg; c.strokeStyle = INK; c.lineWidth = 7; c.beginPath(); c.moveTo(px, py); c.lineTo(px, py - hc); c.stroke(); c.strokeStyle = '#8a817a'; c.lineWidth = 4; c.stroke(); }
  const loop = () => { c.beginPath(); for (let i = 0; i <= 28; i++) { const an = i / 28 * TAU, px = x + ux * r * Math.cos(an), py = y + uy * r * Math.cos(an) - hc - r * 0.82 * Math.sin(an); if (i) c.lineTo(px, py); else c.moveTo(px, py); } };
  loop(); c.strokeStyle = INK; c.lineWidth = 13; c.stroke(); c.strokeStyle = o.off ? '#8a817a' : SHEMAGH; c.lineWidth = 9; c.stroke();
  c.strokeStyle = '#fffaf0'; c.setLineDash([14, 18]); c.lineDashOffset = -t * 30; c.lineCap = 'butt'; c.stroke(); c.setLineDash([]); c.lineCap = 'round'; c.globalAlpha = GA;
}
function decals(c, x0, y0, x1, y1) { // flat things painted on the ground under everything else
  let s = site('oasis');
  if (s.x > x0 - 320 && s.x < x1 + 320 && s.y > y0 - 320 && s.y < y1 + 320) {
    c.fillStyle = 'rgba(96,150,70,.5)'; c.beginPath(); c.ellipse(s.x, s.y + 20, 200, 130, 0, 0, TAU); c.fill();
    c.fillStyle = '#3f93ad'; c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.ellipse(s.x, s.y + 20, 96, 52, 0, 0, TAU); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2; c.beginPath(); c.ellipse(s.x - 14, s.y + 12, 46, 18, 0, 3.4, 5); c.stroke(); c.beginPath(); c.ellipse(s.x + 20, s.y + 34, 40, 12, 0, 0.3, 1.9); c.stroke();
  }
  s = SAB;
  if (s.x > x0 - s.r && s.x < x1 + s.r && s.y > y0 - s.r && s.y < y1 + s.r) { // salt crust cracks
    c.strokeStyle = 'rgba(120,96,70,.35)'; c.lineWidth = 1.4; c.beginPath();
    for (let k = 0; k < 60; k++) { const a = hash2(k, 5) * TAU, d = Math.sqrt(hash2(k, 9)) * s.r * 0.72, x = s.x + Math.cos(a) * d, y = s.y + Math.sin(a) * d, b = hash2(k, 3) * TAU; if (x < x0 - 50 || x > x1 + 50 || y < y0 - 50 || y > y1 + 50) continue;
      c.moveTo(x, y); c.lineTo(x + Math.cos(b) * 26, y + Math.sin(b) * 26); c.lineTo(x + Math.cos(b) * 26 + Math.cos(b + 1.1) * 20, y + Math.sin(b) * 26 + Math.sin(b + 1.1) * 20); c.moveTo(x, y); c.lineTo(x + Math.cos(b + 2.2) * 22, y + Math.sin(b + 2.2) * 22); }
    c.stroke();
  }
  for (const o of PADS) if (o.x > x0 - 80 && o.x < x1 + 80 && o.y > y0 - 80 && o.y < y1 + 80) { // boost strips: arrows that run along the sand
    c.save(); c.translate(o.x, o.y); c.rotate(o.a); c.fillStyle = 'rgba(43,26,18,.3)'; c.beginPath(); c.roundRect(-52, -34, 104, 68, 14); c.fill(); c.lineJoin = 'round'; c.lineCap = 'round';
    for (let i = 0; i < 3; i++) { const k = 0.5 + 0.5 * Math.sin(t * 9 - i * 1.3), x = -30 + i * 26; c.beginPath(); c.moveTo(x - 10, -22); c.lineTo(x + 10, 0); c.lineTo(x - 10, 22);
      c.strokeStyle = INK; c.lineWidth = 12; c.stroke(); c.strokeStyle = `rgb(255,${150 + 90 * k | 0},${60 + 120 * k | 0})`; c.lineWidth = 7; c.stroke(); }
    c.restore(); }
  s = site('track');
  if (s.x > x0 - 300 && s.x < x1 + 300 && s.y > y0 - 300 && s.y < y1 + 300) { // the camel track: an oval of raked sand between two white rails
    c.strokeStyle = 'rgba(120,84,50,.32)'; c.lineWidth = 58; c.beginPath(); c.ellipse(s.x, s.y + 10, 200, 112, 0, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(255,250,240,.85)'; c.lineWidth = 3; c.setLineDash([14, 10]); c.beginPath(); c.ellipse(s.x, s.y + 10, 231, 143, 0, 0, TAU); c.stroke(); c.beginPath(); c.ellipse(s.x, s.y + 10, 169, 81, 0, 0, TAU); c.stroke(); c.setLineDash([]);
  }
  s = site('farm');
  if (s.x > x0 - 320 && s.x < x1 + 320 && s.y > y0 - 320 && s.y < y1 + 320) { // the date farm: a watered field, and a falaj channel along each row of palms
    c.fillStyle = 'rgba(96,150,70,.42)'; c.beginPath(); c.roundRect(s.x - 86, s.y - 104, 318, 296, 34); c.fill();
    c.strokeStyle = 'rgba(63,147,173,.75)'; c.lineWidth = 5; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); for (let j = 0; j < 3; j++) { c.moveTo(s.x - 70, s.y - 34 + j * 100); c.lineTo(s.x + 214, s.y - 34 + j * 100); } c.moveTo(s.x - 70, s.y - 34); c.lineTo(s.x - 70, s.y + 166); c.stroke();
  }
  s = site('camp');
  if (s.x > x0 - 200 && s.x < x1 + 200 && s.y > y0 - 200 && s.y < y1 + 200) { // the sadu rug in front of the tent
    c.save(); c.translate(s.x - 120, s.y + 200); c.fillStyle = SHEMAGH; c.strokeStyle = INK; c.lineWidth = 1.6; c.beginPath(); c.roundRect(-56, -22, 112, 44, 4); c.fill(); c.stroke();
    c.fillStyle = '#2f2622'; c.fillRect(-56, -14, 112, 5); c.fillRect(-56, 9, 112, 5); c.fillStyle = '#fffaf0'; for (let i = -50; i < 50; i += 12) { c.beginPath(); c.moveTo(i, 4); c.lineTo(i + 6, -4); c.lineTo(i + 12, 4); c.closePath(); c.fill(); } c.restore();
  }
}
function render(dt) {
  const c = ctx; bakeBudget = st === 'play' ? 2 : 3;
  let shx = 0, shy = 0; if (shake > 0.2) { shx = (Math.random() - 0.5) * shake * dpr; shy = (Math.random() - 0.5) * shake * dpr; shake *= Math.pow(0.02, dt); }
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#e3ad68'; c.fillRect(0, 0, W, Hh);
  const zm = zoom * camZ;
  c.setTransform(zm, 0, 0, zm, W / 2 - camx * zm + shx, Hh / 2 - camy * zm + shy);
  const hw = W / 2 / zm + 8, hh = Hh / 2 / zm + 8, x0 = camx - hw, x1 = camx + hw, y0 = camy - hh, y1 = camy + hh;
  for (let iy = Math.floor(y0 / TS); iy <= Math.floor(y1 / TS); iy++) for (let ix = Math.floor(x0 / TS); ix <= Math.floor(x1 / TS); ix++) { const tl = tile(ix, iy); if (tl) c.drawImage(tl, ix * TS, iy * TS, TS + 0.6, TS + 0.6); }
  decals(c, x0, y0, x1, y1);
  const goal = null, chOn = run.ch && st !== 'menu' && st !== 'load';
  if (chOn) { // the edge of the arena: a dashed line on the sand with a pole and a red pennant every so often
    const a = run.ch.arena; c.strokeStyle = 'rgba(255,250,240,.75)'; c.lineWidth = 8; c.setLineDash([30, 22]); c.lineDashOffset = -t * 20; c.beginPath(); c.arc(a.x, a.y, a.r, 0, TAU); c.stroke(); c.setLineDash([]);
    for (let i = 0, np = Math.round(a.r / 27); i < np; i++) { const an = i / np * TAU, x = a.x + Math.cos(an) * a.r, y = a.y + Math.sin(an) * a.r; if (x < x0 - 60 || x > x1 + 60 || y < y0 - 90 || y > y1 + 30) continue;
      c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 58); c.stroke(); c.fillStyle = i % 2 ? SHEMAGH : '#fffaf0'; c.beginPath(); c.moveTo(x, y - 58); c.lineTo(x + 26 + Math.sin(t * 6 + i) * 3, y - 50); c.lineTo(x, y - 42); c.closePath(); c.fill(); c.lineWidth = 2; c.stroke(); } }
  const tg = run.tut && !(run.tut.ok > 0) && (st === 'play' || st === 'pause') ? tutGoal() : null;
  if (tg) { // the first lesson's target: a turning ring and a column of light, and for the ramp, chevrons running up to it
    c.strokeStyle = 'rgba(200,32,43,.9)'; c.lineWidth = 6; c.setLineDash([16, 12]); c.lineDashOffset = -t * 40; c.beginPath(); c.arc(tg.x, tg.y, tg.r, 0, TAU); c.stroke(); c.setLineDash([]);
    const lg = c.createLinearGradient(0, tg.y - 380, 0, tg.y); lg.addColorStop(0, 'rgba(255,250,240,0)'); lg.addColorStop(1, 'rgba(255,250,240,.5)'); c.fillStyle = lg; c.fillRect(tg.x - 14, tg.y - 380, 28, 380);
    if (tg.ramp) { const o = tg.ramp; c.strokeStyle = 'rgba(255,250,240,.9)'; c.lineWidth = 7; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
      for (let i = 0; i < 4; i++) { const d = -205 + (i * 37.5 + t * 60) % 150, x = o.x + o.cs * d, y = o.y + o.sn * d; c.moveTo(x - o.cs * 13 - o.sn * 17, y - o.sn * 13 + o.cs * 17); c.lineTo(x, y); c.lineTo(x - o.cs * 13 + o.sn * 17, y - o.sn * 13 - o.cs * 17); } c.stroke(); }
  }
  c.strokeStyle = 'rgba(110,62,34,.3)'; c.lineWidth = 9; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); // tyre marks
  const marks = a => { let pen = false; for (let i = 0; i < a.length; i += 2) { if (isNaN(a[i])) { pen = false; continue; } if (pen) c.lineTo(a[i], a[i + 1]); else c.moveTo(a[i], a[i + 1]); pen = true; } };
  marks(tracks[0]); marks(tracks[1]); c.stroke();
  c.strokeStyle = 'rgba(96,48,24,.34)'; c.lineWidth = 13; c.beginPath(); marks(tracks[2]); marks(tracks[3]); c.stroke(); // where the car slid, the sand is ploughed deeper
  const inView = (x, y, m) => x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m;
  for (let i = rings.length - 1; i >= 0; i--) { const q = rings[i]; q.life -= dt * 1.7; if (q.life <= 0) { rings.splice(i, 1); continue; } c.globalAlpha = q.life * 0.75; c.strokeStyle = q.col; c.lineWidth = 2 + q.life * 5; c.beginPath(); c.ellipse(q.x, q.y, q.r + (1 - q.life) * 70, (q.r + (1 - q.life) * 70) * 0.8, 0, 0, TAU); c.stroke(); }
  c.globalAlpha = 1;
  if (st !== 'menu' && st !== 'load') {
    const eD = spr('date'), eC = spr('can'); c.fillStyle = 'rgba(60,30,15,.2)';
    for (let i = flyers.length - 1; i >= 0; i--) { const f = flyers[i]; f.life -= dt * 5.5; if (f.life <= 0) { flyers.splice(i, 1); continue; } const k = 1 - f.life, e = k * k; blit(c, eD, f.x + (car.x - f.x) * e, f.y + (car.y - 20 - f.y) * e - Math.sin(k * Math.PI) * 26); }
    if (!run.ch) for (let i = 0; i < DATES.length; i++) { const o = DATES[i]; if (o.off || !inView(o.x, o.y, 20)) continue; c.beginPath(); c.ellipse(o.x + 2, o.y + 8, 6, 2.5, 0, 0, TAU); c.fill(); blit(c, eD, o.x, o.y - 5 - Math.sin(t * 3 + i) * 2.5); }
    if (!run.ch) for (let i = 0; i < CANS.length; i++) { const o = CANS[i]; if (o.off || !inView(o.x, o.y, 30)) continue; c.beginPath(); c.ellipse(o.x + 2, o.y + 3, 12, 4, 0, 0, TAU); c.fill(); blit(c, eC, o.x, o.y - 3 - Math.sin(t * 2.4 + i) * 3); }
    for (let i = 0, G = run.ch ? run.ch.dates : GOLD; i < G.length; i++) { const o = G[i]; if (o.off || !inView(o.x, o.y, 60)) continue; const by = o.y - 12 - Math.sin(t * 2.6 + i) * 4, pu = 0.5 + 0.5 * Math.sin(t * 5 + i); // a golden date, glowing
      c.fillStyle = 'rgba(60,30,15,.2)'; c.beginPath(); c.ellipse(o.x + 2, o.y + 8, 12, 4.5, 0, 0, TAU); c.fill();
      c.fillStyle = `rgba(255,214,70,${0.28 + 0.2 * pu})`; c.beginPath(); c.arc(o.x, by, 22 + pu * 6, 0, TAU); c.fill();
      c.save(); c.translate(o.x, by); c.scale(1.9, 1.9); c.drawImage(eD.c, eD.x, eD.y, eD.w, eD.h); c.restore();
      c.fillStyle = 'rgba(255,214,70,.55)'; c.beginPath(); c.ellipse(o.x, by, 9, 14, 0.25, 0, TAU); c.fill();
      c.strokeStyle = '#fffaf0'; c.lineWidth = 2; c.beginPath(); const sx = o.x + 12, sy = by - 14, sr = 4 + pu * 5; c.moveTo(sx - sr, sy); c.lineTo(sx + sr, sy); c.moveTo(sx, sy - sr); c.lineTo(sx, sy + sr); c.stroke(); c.fillStyle = 'rgba(60,30,15,.2)'; }
  }
  // standing things and the buggy, sorted so nearer ones overlap farther ones
  draws.length = 0;
  for (const p of PROPS) if (!p.hide && inView(p.x, p.y, 130)) draws.push(p);
  for (const a of ANIMALS) if (inView(a.x, a.y, 90)) draws.push(a); for (const o of CLIMB) if (inView(o.x, o.y, 90)) draws.push(o);
  for (const o of RAMPS) if (inView(o.x, o.y, 90)) draws.push(o); for (const o of HOOPS) if (inView(o.x, o.y, 150)) draws.push(o);
  if (chOn) for (const p of run.ch.riv) if (!p.gone && p.vis && inView(p.x, p.y, 120)) draws.push({ kind: 'rival', x: p.x, y: p.y, p }); // the other cars in the challenge
  draws.push(car); draws.sort((a, b) => (a.kind === 'ramp' ? a.y - 44 : a.y) - (b.kind === 'ramp' ? b.y - 44 : b.y)); // a ramp lies flat, so anything on it is drawn over it
  for (const o of draws) {
    if (o === car) { drawCar(c); continue; } if (o.kind === 'ramp') { drawRamp(c, o); continue; } if (o.kind === 'hoop') { drawHoop(c, o); continue; }
    if (o.kind === 'rival') { const p = o.p, col = COLORS[p.col] || COLORS.white, cs = Math.cos(p.ang), sn = Math.sin(p.ang), al = p.lift || 0, ss = 1 - Math.min(0.4, al / 400);
      c.save(); c.translate(p.x + 7 + al * 0.4, p.y + 9 + al * 0.3); c.rotate(p.ang); c.scale(ss, ss); c.fillStyle = 'rgba(60,30,15,.28)'; c.beginPath(); c.roundRect(-52, -33, 104, 66, 18); c.fill(); c.restore();
      drawCar3D(c, p.x, p.y, 1, { ang: p.ang, pit: p.pit, rol: p.rol, lift: al, steer: p.steer, spin: p.spin, speed: p.speed, lat: -p.vx * sn + p.vy * cs, t, air: al > 20, col, truck: TRUCKS[p.truck] ? p.truck : 'classic' });
      const tag = p.name + '  ' + p.sc; c.font = '800 18px "Baloo Bhaijaan 2", sans-serif'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = INK; c.strokeText(tag, p.x, p.y - 124 - al); c.fillStyle = p.col === 'white' || p.col === 'black' ? '#ffe07a' : col.main; c.fillText(tag, p.x, p.y - 124 - al); continue; }
    if (o.kind === 'npc') { drawCar3D(c, o.x, o.y, 1, { ang: o.dir < 0 ? -Math.PI / 2 : Math.PI / 2, speed: o.wait > 0 ? 0 : 120, spin: o.wait > 0 ? 0 : t * 7, t, col: o.col, truck: o.truck }); continue; }
    const e = o.hx !== undefined ? spr(o.kind, (o.ph | 0) % 4) : spr(o.kind);
    c.fillStyle = 'rgba(60,30,15,.2)'; c.beginPath(); c.ellipse(o.x + e.w * 0.06, o.y + 1, e.w * 0.34, Math.min(9, e.w * 0.08), 0, 0, TAU); c.fill();
    blit(c, e, o.x, o.y, o.hx !== undefined ? o.dir < 0 : o.flip);
  }
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94;
    if (p.up) p.y -= p.up * dt;
    c.fillStyle = 'rgba(' + PCOL[p.c || 0] + ',' + Math.min(p.a || (p.s ? 1 : 0.6), p.life * (p.s ? 3 : 1)) + ')'; c.beginPath(); c.arc(p.x, p.y, p.s ? p.r * Math.min(1, p.life * 2.5) : p.r * (1.4 - p.life), 0, TAU); c.fill(); }
  if (st === 'play' && (car.boostT > 0 || Math.hypot(car.vx, car.vy) > 440)) { // streaks of air past the car when it is really moving
    const v = Math.hypot(car.vx, car.vy) || 1, ux = car.vx / v, uy = car.vy / v; c.strokeStyle = 'rgba(255,250,240,.22)'; c.lineWidth = 3; c.beginPath();
    for (let i = 0; i < 7; i++) { const px = camx + (Math.random() - 0.5) * hw * 1.8, py = camy + (Math.random() - 0.5) * hh * 1.8, l = 50 + Math.random() * 90; c.moveTo(px, py); c.lineTo(px - ux * l, py - uy * l); } c.stroke(); }
  c.font = '800 20px "Baloo Bhaijaan 2", sans-serif'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = INK;
  for (let i = floats.length - 1; i >= 0; i--) { const f = floats[i]; f.life -= dt; if (f.life <= 0) { floats.splice(i, 1); continue; } f.y -= 26 * dt; c.globalAlpha = Math.min(1, f.life * 2); c.strokeText(f.txt, f.x, f.y); c.fillStyle = f.col; c.fillText(f.txt, f.x, f.y); }
  c.globalAlpha = 1;
  const ptr = goal || tg;
  if (ptr && st === 'play') { // an arrow at the edge of the view, pointing to the next checkpoint, or to what the first lesson is asking for
    const dx = ptr.x - car.x, dy = ptr.y - car.y, d = Math.hypot(dx, dy);
    if (d > (goal ? 300 : 200)) { const a = Math.atan2(dy, dx), ax = W / 2 + Math.cos(a) * W * 0.34, ay = Hh / 2 + Math.sin(a) * Hh * 0.3, u = dpr;
      c.setTransform(u, 0, 0, u, ax, ay); c.rotate(a); c.fillStyle = goal ? '#1f7a74' : SHEMAGH; c.strokeStyle = '#fffaf0'; c.lineWidth = 3; c.lineJoin = 'round'; c.beginPath(); c.moveTo(24, 0); c.lineTo(-12, -16); c.lineTo(-4, 0); c.lineTo(-12, 16); c.closePath(); c.fill(); c.stroke();
      c.setTransform(u, 0, 0, u, ax - Math.cos(a) * 34, ay - Math.sin(a) * 34); c.font = '800 15px "Baloo Bhaijaan 2", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 4; c.strokeStyle = INK; c.strokeText(nf(d / 8), 0, 0); c.fillStyle = '#fffaf0'; c.fillText(nf(d / 8), 0, 0); c.textBaseline = 'alphabetic'; }
  }
  if (st === 'play') { const hh = H(car.x, car.y); if (hh > 150) { const tx = T('alt', Math.round(hh / 3)); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.font = '800 20px "Baloo Bhaijaan 2", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 4; c.strokeStyle = INK; c.globalAlpha = sstep(150, 230, hh); c.strokeText(tx, W / dpr / 2, 112); c.fillStyle = '#fffaf0'; c.fillText(tx, W / dpr / 2, 112); c.globalAlpha = 1; c.textBaseline = 'alphabetic'; } } // how high the car stands, in metres, once it is up on a mountain
  if (joy.on && st === 'play') { // the pad under the finger: the inner ring is driving, the outer ring is where pressing hard begins
    c.setTransform(dpr, 0, 0, dpr, 0, 0); const dx = joy.x - joy.ox, dy = joy.y - joy.oy, m = Math.hypot(dx, dy) || 1, k = Math.min(1, HARD_R * 1.12 / m), hard = joy.hard;
    c.strokeStyle = 'rgba(255,250,240,.7)'; c.lineWidth = 3; c.beginPath(); c.arc(joy.ox, joy.oy, JOY_R, 0, TAU); c.stroke();
    c.strokeStyle = hard ? 'rgba(255,138,60,.95)' : 'rgba(255,250,240,.4)'; c.lineWidth = hard ? 5 : 2.5; c.setLineDash(hard ? [] : [7, 9]); c.beginPath(); c.arc(joy.ox, joy.oy, HARD_R, 0, TAU); c.stroke(); c.setLineDash([]);
    c.fillStyle = hard ? 'rgba(255,138,60,.95)' : 'rgba(200,32,43,.8)'; c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.arc(joy.ox + dx * k, joy.oy + dy * k, hard ? 24 : 20, 0, TAU); c.fill(); c.stroke();
  }
}
const fogCv = mk(FOG_N, FOG_N); let fogShown = -1;
function fogPaint() { // the haze as a small picture, one dot a square, redrawn only when more has been uncovered
  if (fogShown === fogAll) return; fogShown = fogAll; const g = fogCv.getContext('2d'), img = g.createImageData(FOG_N, FOG_N), d = img.data;
  for (let p = 0; p < FOG.length; p++) { d[p * 4] = 226; d[p * 4 + 1] = 206; d[p * 4 + 2] = 170; d[p * 4 + 3] = FOG[p] ? 0 : 226; } g.putImageData(img, 0, 0);
}
const RADAR = 4200; // how far the round map in the corner sees, each way from the car
function drawMap(cnv, big) { // big: the whole reserve, for the map sheet. Otherwise the round map: north up, the car in the middle
  const g = cnv.getContext('2d'), S = cnv.width, u = S / 264, live = st === 'play' || st === 'pause', cx = big ? CX : car.x, cy = big ? CY : car.y;
  const k = S / (big ? 2 * R * 1.04 : 2 * RADAR), px = x => S / 2 + (x - cx) * k, py = y => S / 2 + (y - cy) * k, e = k * 2 * R * 1.04 / MS, lim = S / 2 - 9 * u;
  const seen = (x, y) => big || (Math.abs(x - cx) < RADAR && Math.abs(y - cy) < RADAR);
  const rim = (x, y) => { const dx = (x - cx) * k, dy = (y - cy) * k, d = Math.hypot(dx, dy); return d > lim ? [S / 2 + dx / d * lim, S / 2 + dy / d * lim, 1] : [S / 2 + dx, S / 2 + dy, 0]; }; // a far-off thing is pinned to the edge of the round map, in its direction
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S); if (!big) { g.fillStyle = '#785442'; g.fillRect(0, 0, S, S); } g.imageSmoothingEnabled = true;
  g.setTransform(e, 0, 0, e, px(CX - R * 1.04), py(CY - R * 1.04)); g.drawImage(miniBase, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
  if (big) { fogPaint(); g.save(); g.beginPath(); g.arc(px(CX), py(CY), R * k, 0, TAU); g.clip(); g.drawImage(fogCv, px(CX - FOG_O), py(CY - FOG_O), 2 * FOG_O * k, 2 * FOG_O * k); g.restore(); } // the haze over what has not been driven yet, soft at its edges
  g.strokeStyle = INK; g.lineWidth = 2 * u; g.beginPath(); g.arc(px(CX), py(CY), R * k, 0, TAU); g.stroke();
  g.fillStyle = '#fffaf0'; g.strokeStyle = INK; g.lineWidth = u; const ra = big ? 0.8 * u : u, shown = (x, y) => seen(x, y) && (!big || fogAt(x, y)); // on the big map, ramps and golden dates show only where the haze has cleared
  for (const o of RAMPS) if (shown(o.x, o.y)) { g.save(); g.translate(px(o.x), py(o.y)); g.rotate(o.a); g.beginPath(); g.moveTo(4.5 * ra, 0); g.lineTo(-3 * ra, -3.4 * ra); g.lineTo(-3 * ra, 3.4 * ra); g.closePath(); g.fill(); g.stroke(); g.restore(); } // ramps, pointing the way they throw
  if (live && !run.ch) { let best = null, bd = 1e9, any = false; g.fillStyle = SHEMAGH; g.strokeStyle = '#fffaf0'; g.lineWidth = 1.2 * u;
    for (const o of CANS) if (!o.off) { const d = Math.hypot(o.x - cx, o.y - cy); if (d < bd) { bd = d; best = o; } if (!seen(o.x, o.y)) continue; if (d * k < lim) any = true; g.beginPath(); g.arc(px(o.x), py(o.y), (big ? 2.6 : 4) * u, 0, TAU); g.fill(); g.stroke(); }
    if (!big && !any && best) { const q = rim(best.x, best.y); g.beginPath(); g.arc(q[0], q[1], 4 * u, 0, TAU); g.fill(); g.stroke(); } // no jerrycan in sight: the nearest one shows at the edge, the way to drive for it
    g.fillStyle = '#ffd23c'; g.strokeStyle = INK; g.lineWidth = u; for (const o of GOLD) if (!o.off && shown(o.x, o.y)) { g.beginPath(); g.arc(px(o.x), py(o.y), (big ? 3.1 : 4) * u, 0, TAU); g.fill(); g.stroke(); } }
  g.font = `800 ${Math.round(big ? 9 * u : 12 * u)}px "Baloo Bhaijaan 2", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  SITES.forEach((s, i) => { const on = save.cards.includes(s.id), home = !big && s.id === 'camp', r = (big ? 7 : 7.5) * u; if (!on && !save.spot.includes(s.id) && s.id !== 'camp') return; if (!home && !seen(s.x, s.y)) return; const q = home ? rim(s.x, s.y) : [px(s.x), py(s.y), 0]; // a place is on the maps once it has been found, or come near; the camp never leaves the round map
    g.fillStyle = on ? '#1f7a74' : '#d9b57f'; g.strokeStyle = q[2] ? '#fffaf0' : INK; g.lineWidth = 1.5 * u; g.beginPath(); g.arc(q[0], q[1], q[2] ? r * 0.8 : r, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = on ? '#fffaf0' : INK; g.fillText(!on ? '?' : big ? String(i + 1) : '', q[0], q[1] + 0.5 * u);
    if (live && on && REST[s.id] && !run.rest[s.id] && !run.ch) { g.fillStyle = SHEMAGH; g.strokeStyle = '#fffaf0'; g.lineWidth = 1.2 * u; g.beginPath(); g.arc(q[0] + r * 0.8, q[1] - r * 0.8, 3.2 * u, 0, TAU); g.fill(); g.stroke(); } }); // a red dot: this place can still fill the tank
  if (big) { const names = T('reg'); g.font = `800 ${Math.round(8 * u)}px "Baloo Bhaijaan 2", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; // the five regions by name, each in the middle of its slice
    [[9800, -5600], [9000, -22400], [-8200, -25400], [900, -9000], [-9800, -5400]].forEach(([wx, wy], i) => { const x = px(wx), y = py(wy); g.lineWidth = 3 * u; g.strokeStyle = 'rgba(255,250,240,.8)'; g.strokeText(names[i + 1], x, y); g.fillStyle = INK; g.fillText(names[i + 1], x, y); });
    T('wallMap').forEach((nm, i) => { const x = px(-200), y = py(RNG[i].y + 700); g.lineWidth = 3 * u; g.strokeStyle = 'rgba(43,26,18,.75)'; g.strokeText(nm, x, y); g.fillStyle = '#fffaf0'; g.fillText(nm, x, y); }); } // and the two 'arqoubs, in white
  if (run.ch && live) { const ch = run.ch, a = ch.arena; // the challenge: the arena's edge, its golden dates, and the other cars as dots in their colours
    g.strokeStyle = '#fffaf0'; g.lineWidth = 2 * u; g.setLineDash([5 * u, 4 * u]); g.beginPath(); g.arc(px(a.x), py(a.y), a.r * k, 0, TAU); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#ffd23c'; g.strokeStyle = INK; g.lineWidth = 0.8 * u; for (const d of ch.dates) if (!d.off) { g.beginPath(); g.arc(px(d.x), py(d.y), (big ? 1.6 : 2.6) * u, 0, TAU); g.fill(); g.stroke(); }
    for (const p of ch.riv) if (!p.gone && p.vis) { const w = big ? [px(p.x), py(p.y)] : rim(p.x, p.y); g.fillStyle = (COLORS[p.col] || COLORS.white).main; g.strokeStyle = INK; g.lineWidth = 1.4 * u; g.beginPath(); g.arc(w[0], w[1], 4.4 * u, 0, TAU); g.fill(); g.stroke(); } }
  if (live) { g.save(); g.translate(px(car.x), py(car.y)); g.rotate(car.ang); g.fillStyle = SHEMAGH; g.strokeStyle = '#fffaf0'; g.lineWidth = 1.6 * u; const a = big ? 0.8 * u : 1.15 * u;
    g.beginPath(); g.moveTo(9 * a, 0); g.lineTo(-6 * a, -6 * a); g.lineTo(-3 * a, 0); g.lineTo(-6 * a, 6 * a); g.closePath(); g.fill(); g.stroke(); g.restore(); }
}
function hud() { // only touch the page when a value changes
  if (run.ch) { const ch = run.ch, sec = Math.ceil(ch.left), key = sec + '|' + chMine() + '|' + ch.riv.map(p => p.sc).join(); if (key === hudKey) return; hudKey = key; // the time left, my golden dates, and the standings
    $('mDist').textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); $('distBox').classList.toggle('hot', sec <= 10 && !ch.over); $('mDates').textContent = nf(chMine()); chBoard(); return; }
  const m = Math.round(run.dist / 8), f = Math.round(run.fuel / run.max * 100), key = m + '|' + f + '|' + run.dates; if (key === hudKey) return; hudKey = key;
  $('mDist').textContent = nf(m); $('mDates').textContent = nf(run.dates);
  $('fuelFill').style.transform = `scaleX(${f / 100})`; $('bar').classList.toggle('danger', f < 20);
}
// ---------- the loop ----------
let last = 0, avPh = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const cap = st === 'play' ? 1000 / 62 : 1000 / 31; // at most 60 frames a second in a run, 30 behind the menus
  if (now - last < cap - 1.5) return;
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; t += dt;
  if (st === 'play') {
    update(dt); if (st === 'play' && run.ch && run.ch.online) O.tick(dt); if (st === 'play') { hud(); if (++miniTick % 6 === 0) drawMap($('mini')); }
    slow = dt > 0.024 ? slow + dt : Math.max(0, slow - dt * 0.5); // frames running slow for a few seconds: lower the render resolution
    if (slow > 3 && rs > 0.6) { rs = Math.max(0.6, rs - 0.15); slow = 0; resize(); }
  } else if (st === 'menu' || st === 'load') { camx = Math.cos(t * 0.07) * 150; camy = 20 + Math.sin(t * 0.07) * 90; engine(0, 0); }
  else engine(0, 0);
  if (st !== 'load') render(dt);
  if (noteT > 0 && (noteT -= dt) <= 0) $('note').hidden = true;
  avPh += dt * 5; if (st === 'menu' && !$('menu').hidden) drawAvatar($('avMenu'), avPh, 'grin'); else if (st === 'over') drawAvatar($('avOver'), avPh, run.cards.length || run.newBest ? 'grin' : 'o');
  music();
}

// ---------- screens ----------
const show = (id, on) => { $(id).hidden = !on; };
function coinsUI() { document.querySelectorAll('.coinVal').forEach(e => { e.textContent = nf(save.coins); }); document.querySelectorAll('.lvVal').forEach(e => { e.textContent = T('lv', save.lvl); }); }
const ICON_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>', ICON_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5"/></svg>';
function muteUI() { $('menuMute').innerHTML = save.muted ? ICON_OFF : ICON_ON; $('menuMute').setAttribute('aria-pressed', save.muted); $('mute').textContent = save.muted ? '×' : '♪'; if (master) master.gain.value = save.muted ? 0 : 1; }
function toggleMute() { save.muted = !save.muted; persist(); unlockAudio(); muteUI(); }
function dayGift() { // once a day: the gift for coming back, and word that the sand has been dealt afresh
  const today = dayKey(); if (save.day === today) return;
  const y = new Date(), back = !!save.day; y.setDate(y.getDate() - 1); save.streak = save.day === dayKey(y) ? save.streak + 1 : 1; save.day = today;
  const c = 15 * Math.min(7, save.streak); save.coins += c; persist(); coinsUI(); note(T('daily', save.streak, c) + (back ? ' · ' + T('newSand') : ''), 'card', back ? 6 : 4.5); return true;
}
function newDay() { if (dayKey() === worldDay) return; dealDay(); dayGift(); } // the game was left open past midnight: checked between runs, never during one
function resetWorld() { for (const a of [DATES, CANS, GOLD, HOOPS]) for (const o of a) o.off = false; for (const o of PADS) o.cd = 0; }
function showMenu() {
  st = 'menu'; tutEnd(); newDay(); resetCar(); resetWorld();
  ['hud', 'mis', 'tut', 'miniBtn', 'pauseBtn', 'mute', 'over', 'pausePop', 'sheet'].forEach(id => show(id, false)); show('menu', true); coinsUI();
  const b = $('menuBest'); b.hidden = !save.best; b.textContent = T('best', save.best); releaseWake();
}
function startRun(cfg, lesson) { // cfg: a golden date challenge (arena, dur, seed; online also the players), or nothing for a free safari. lesson: give the first lesson again, asked for from How to play
  unlockAudio(); st = 'play'; newDay(); resetCar(); resetWorld();
  const u = save.up, tk = truckOf(); Object.assign(PH, { acc: ACC * (1 + 0.07 * u.engine) * tk.acc, grip: GRIP + 0.45 * u.tyres + tk.grip, rr: RR - 2.5 * u.tyres + tk.rr, tip: TIP + 0.022 * u.balance + tk.tip, pick: (56 + 24 * u.magnet) ** 2, hop: tk.hop, cl: tk.cl, turbo: u.turbo, drag: (1 + 0.02 * u.engine) * (1 - 0.025 * u.exhaust), gear: u.gear }); // drag: a stronger engine is mostly pull, for climbing and getting away; top speed rises with it only half as fast
  Object.assign(run, { dist: 0, dates: 0, air: 0, rolls: 0, cards: [], max: 100 + u.tank * 12 + tk.tank, over: 0, low: false, seen: {}, newBest: false, live: true, maxAir: 0, cans: 0, t: 0, d60: 0, maxSp: 0, far: 0, maxDrift: 0, maxTwo: 0, donuts: 0, reem: 0, seenT: {}, ramps: 0, hoops: 0, boosts: 0, gold: 0, tows: 0, stunt: 0, drift: 0, two: 0, flips: 0, spins: 0, chain: 0, chainT: 0, combo: 0, nr: 0, noRoll: 0, vis: [], cur: '', mdone: 0, mcoins: 0, lvlUp: 0, mt: 0, reg: 0, regs: { 0: 1 }, regN: 1, regNote: -1, rDist: 0, rAir: 0, rDrift: 0, rDates: 0, fogNew: 0, rum: 0, rest: {}, crestT: 1, crests: 0,
    ch: null, chCfg: cfg || null, cd: cfg ? 3 : 0, cdn: 0, done: null }); run.fuel = run.max;
  run.tut = !cfg && (lesson || !save.tut) ? { i: 0, ok: 0, d0: 0, r0: 0, f0: 0 } : null; tutKey = ''; show('tut', !!run.tut); if (run.tut) tutHud(0, 0);
  if (cfg) chStart(cfg);
  $('distLbl').textContent = cfg ? '' : T('m'); $('dateLbl').textContent = cfg ? T('chGold') : T('dates'); show('fuelBox', !cfg); $('dateBox').classList.toggle('goldbox', !!cfg); $('distBox').classList.remove('hot');
  const mi = $('mis'); mi.textContent = ''; misKey = ''; mi.hidden = !cfg; mi.classList.toggle('race', !!cfg); if (cfg) chBoard(); else { for (const q of save.missions) { delete q.o; delete q.fresh; } misHud(true); }
  camx = car.x; camy = car.y; hudKey = ''; joy.on = joy.hard = false; hintT = 0; for (const k in keys) keys[k] = 0;
  ['menu', 'over', 'pausePop', 'sheet'].forEach(id => show(id, false)); ['hud', 'miniBtn', 'pauseBtn', 'mute'].forEach(id => show(id, true)); if (cfg && cfg.ro) show('pauseBtn', false); // an online challenge cannot be paused: the friends play on
  O.hideLobby(); for (const a of ANIMALS) a.seen = 0;
  save.runs++; persist(); drawMap($('mini')); wake();
}
function pause() { if (st !== 'play' || (run.ch && run.ch.online)) return; st = 'pause'; joy.on = false; show('pausePop', true); releaseWake(); }
function resume() { if (st !== 'pause') return; unlockAudio(); st = 'play'; show('pausePop', false); show('sheet', false); last = performance.now(); wake(); }
async function endRun(early) {
  if (st !== 'play' && st !== 'pause') return;
  const dn = run.done, raced = !!run.ch;
  tutEnd(); st = 'over'; joy.on = false; play(dn ? 'power' : 'lose'); releaseWake(); ['hud', 'mis', 'miniBtn', 'pauseBtn', 'pausePop', 'sheet'].forEach(id => show(id, false)); $('note').hidden = true;
  const m = Math.round(run.dist / 8), air = Math.round(run.air * 10) / 10, cS = Math.floor(run.dates / 2), cD = Math.floor(m / 250), cA = Math.floor(run.stunt / 50), total = raced ? 0 : cS + cD + cA; // a challenge pays its own prize (chFinish), not the safari's exchange
  run.newBest = !raced && m > save.best; if (run.newBest) save.best = m; save.coins += total;
  endDrift(); endTwo(); checkMissions(); addXP(m / 40 + run.dates / 2 + run.stunt / 25);
  for (const q of save.missions) { if (!q.done && MK[q.t][0] === 't') q.p = Math.min(q.n, mProg(q)); delete q.o; delete q.fresh; } // missions that add up over several runs keep their progress; the rest start again next run
  run.live = false; fillMissions(); persist();
  // ads hook, the same one the other Abood games offer: the results card waits for it, for 15 seconds at most
  try { if (typeof window.aboodAfterRun === 'function') await Promise.race([window.aboodAfterRun({ distance: m, dates: run.dates }), new Promise(r => setTimeout(r, 15000))]); } catch (e) {}
  $('overQuote').textContent = pick(T('overQuote')); $('overTitle').textContent = raced ? (dn ? (dn.tie && dn.place === 1 ? T('chTie') : T('place')[dn.place - 1]) : T('chQuit')) : run.newBest ? T('newBest') : T(early ? 'overTitleEnd' : 'overTitle');
  $('overMsg').textContent = raced ? (dn ? T('chMsg', dn.sc) : T('chQuitMsg')) : T('overMsg', m, run.dates);
  $('sDist').textContent = nf(m); $('sAir').textContent = air.toFixed(1); $('sBest').textContent = nf(save.best);
  $('swDates').textContent = nf(run.dates); $('swCoins').textContent = '+' + nf(total);
  $('swPartS').textContent = T('partS', run.dates, cS); $('swPartD').textContent = T('partD', m, cD); $('swPartA').textContent = T('partA', run.stunt, cA);
  const extra = []; if (dn && dn.gain) extra.push(T('chPrize', dn.gain)); if (dn && dn.isBest) extra.push(T('chRecord')); if (run.mdone) extra.push(T('overMis', run.mdone, run.mcoins)); if (run.combo > 1) extra.push(T('overCombo', run.combo)); if (run.lvlUp) extra.push(T('overLvl', run.lvlUp));
  if (run.cards.length) extra.push(T('overCards', run.cards.map(id => T('s_' + id)).join(getLang() === 'ar' ? '، ' : ', ')));
  rankRow($('overRank')); if (wallGoal()) extra.push(wallGoal()); if (nextUnlock()) extra.push(nextUnlock());
  const oc = $('overCards'); oc.hidden = !extra.length; oc.textContent = extra.join(' · ');
  const ic = $('swDateIc').getContext('2d'); ic.setTransform(1, 0, 0, 1, 0, 0); ic.clearRect(0, 0, 64, 64); ic.setTransform(2.6, 0, 0, 2.6, 32, 34); aDate(ic);
  chResults(raced ? dn : null); coinsUI(); show('over', true);
}
// The results card of a challenge: everyone's golden dates, best first, in place of the safari's numbers, and the buttons for what comes next.
function chResults(dn) {
  const box = $('chBox'); $('over').classList.toggle('ch', !!run.ch); box.hidden = !dn; box.innerHTML = '';
  if (dn) dn.stand.forEach((q, i) => { const row = document.createElement('div'), n = document.createElement('span'), v = document.createElement('b'), top = q.sc === dn.stand[0].sc;
    row.className = 'ch-row' + (q.me ? ' me' : '') + (top ? ' win' : ''); n.textContent = (i + 1) + '. ' + q.name + (q.gone ? ' · ' + T('chLeft') : ''); v.textContent = nf(q.sc); v.dir = 'ltr'; row.append(n, v); box.append(row); });
  chButtons();
}
function chButtons() { // online, only the host starts the next round, once everyone is back from this one; the menu button leaves the room
  const on = O.active() && st === 'over', again = $('againBtn'), host = O.isHost();
  again.hidden = on && !host; again.disabled = on && !O.canRematch(); again.textContent = on ? T('mp_rematch') : run.ch ? T('chAgain') : T('again');
  $('overMenuBtn').textContent = on ? T('mp_leave') : T('b_menu'); $('chHint').textContent = on ? (host ? (O.peers().filter(p => !p.gone).length < 3 && O.roomCode() ? T('mp_codeLine', O.roomCode()) : '') : T('mp_hint')) : ''; }
function again() { if (O.active()) { if (O.isHost()) O.rematch(); return; } startRun(run.chCfg ? chCfg(run.chCfg.arena, run.chCfg.dur) : null); }
const chCfg = (arena, dur) => ({ arena, dur, seed: crypto.getRandomValues(new Uint32Array(1))[0] || 1 }); // alone, every challenge is dealt afresh

// sheets: postcards, garage, map, how to play
let sheetId = null;
function siteIcon(cnv, id) {
  const g = cnv.getContext('2d'), S = cnv.width; g.setTransform(1, 0, 0, 1, 0, 0);
  const sky = g.createLinearGradient(0, 0, 0, S); sky.addColorStop(0, '#fbeccd'); sky.addColorStop(0.62, '#f6d6a0'); sky.addColorStop(0.63, '#e3ad68'); sky.addColorStop(1, '#d09556'); g.fillStyle = sky; g.fillRect(0, 0, S, S);
  const main = { camp: 'tent', oasis: 'palm', fort: 'fort', camels: 'camel', oryx: 'oryx', falcon: 'perch', well: 'well', festival: 'stall', gate: 'gate', moreeb: 'summit', sabkha: 'sign', roses: 'rose', stands: 'stands', tower: 'tower', farcamp: 'drum', track: 'arch', farm: 'house', village: 'barjeel' }[id];
  if (id === 'moreeb') { g.fillStyle = '#e9b872'; g.strokeStyle = INK; g.lineWidth = S / 60; g.beginPath(); g.moveTo(-4, S * 0.86); g.quadraticCurveTo(S * 0.4, S * 0.2, S * 0.62, S * 0.34); g.quadraticCurveTo(S * 0.8, S * 0.6, S + 4, S * 0.8); g.lineTo(S + 4, S + 4); g.lineTo(-4, S + 4); g.closePath(); g.fill(); g.stroke(); }
  if (id === 'sabkha') { g.fillStyle = '#efe6d6'; g.beginPath(); g.ellipse(S / 2, S * 0.8, S * 0.44, S * 0.13, 0, 0, TAU); g.fill(); }
  const e = main === 'camel' || main === 'oryx' ? spr(main, 0) : spr(main), k = Math.min(S * 0.8 / e.w, S * (id === 'moreeb' ? 0.4 : 0.72) / e.h);
  const bx = id === 'moreeb' ? S * 0.6 : S / 2 - (e.x + e.w / 2) * k, by = id === 'moreeb' ? S * 0.36 : S * 0.86;
  g.setTransform(k, 0, 0, k, bx, by); g.drawImage(e.c, e.x, e.y, e.w, e.h);
}
function openSheet(id) {
  sheetId = id; const body = $('sheetBody'); body.innerHTML = ''; $('sheetTitle').textContent = T({ cards: 'cardsTitle', garage: 'garageTitle', map: 'mapTitle', help: 'helpTitle', missions: 'misTitle', challenge: 'chTitle' }[id]);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  if (id === 'cards') {
    body.append(el('p', 'label', T('cardsNote', save.cards.length, SITES.length))); const grid = el('div', 'cards');
    for (const s of SITES) { const on = save.cards.includes(s.id), card = el('div', 'card' + (on ? '' : ' locked')), cn = mk(192, 192); siteIcon(cn, s.id); card.append(cn, el('b', '', on ? T('s_' + s.id) : T('unknown')), el('small', '', `+${s.coins}`)); grid.append(card); }
    body.append(grid);
  } else if (id === 'garage') {
    if (wallGoal()) body.append(el('p', 'hint goal', wallGoal())); body.append(el('p', 'label', T('garageNote')), el('p', 'label', T('trTitle'))); const tg = el('div', 'cards'), mineT = COLORS[save.color] || COLORS.white;
    for (const [tid, tk] of Object.entries(TRUCKS)) { // four trucks, opened by level and then bought
      const own = save.trucks.includes(tid), on = save.truck === tid, locked = !own && save.lvl < tk.lvl, card = el('div', 'card' + (on ? ' on' : '') + (locked ? ' locked' : '')), cn = mk(192, 192), g = cn.getContext('2d');
      g.fillStyle = '#e9b872'; g.fillRect(0, 0, 192, 192); drawCar3D(g, 94, 160, tid === 'monster' ? 1.02 : tid === 'wagon' || tid === 'rail' ? 1.0 : 1.12, { ang: 0.95, steer: 0.5, speed: 90, t: 1, col: mineT, truck: tid });
      const btn = el('button', on || own ? 'sec' : '', on ? T('using') : own ? T('use') : locked ? T('locked', tk.lvl) : T('buy', tk.cost)); btn.type = 'button'; btn.disabled = on || locked;
      btn.onclick = () => { if (!own) { if (save.coins < tk.cost) return note(T('notEnough')); save.coins -= tk.cost; save.trucks.push(tid); note(T('bought')); play('power'); } save.truck = tid; persist(); coinsUI(); openSheet('garage'); };
      card.append(cn, el('b', '', T('t_' + tid)), el('small', '', T('td_' + tid))); if (own) { const uu = upOf(tid); card.append(el('small', 'upc', T('upCount', UPS.reduce((n, k) => n + uu[k], 0), UPS.reduce((n, k) => n + upMax(k), 0)))); } card.append(btn); tg.append(card); } // how far each car you own has been built up
    body.append(tg, el('p', 'label', T('colTitle'))); const grid = el('div', 'cards');
    for (const [cid, col] of Object.entries(COLORS)) {
      const own = save.colors.includes(cid), on = save.color === cid, card = el('div', 'card' + (on ? ' on' : '')), cn = mk(192, 192), g = cn.getContext('2d');
      g.fillStyle = '#e9b872'; g.fillRect(0, 0, 192, 192); drawCar3D(g, 92, 158, 1.18, { ang: 0.95, steer: 0.5, speed: 90, t: 1, col, truck: save.truck });
      const btn = el('button', on || own ? 'sec' : '', on ? T('using') : own ? T('use') : T('buy', col.cost)); btn.type = 'button'; btn.disabled = on;
      btn.onclick = () => { if (!own) { if (save.coins < col.cost) return note(T('notEnough')); save.coins -= col.cost; save.colors.push(cid); note(T('bought')); play('power'); } save.color = cid; persist(); coinsUI(); openSheet('garage'); };
      card.append(cn, el('b', '', T('c_' + cid)), el('small', '', col.cost ? nf(col.cost) : T('free')), btn); grid.append(card);
    }
    { const sb = el('div', 'stats'); carStats().forEach((v, i) => { const bar = el('div', 'pbar'), fill = el('i'); fill.style.width = Math.round(v * 100) + '%'; bar.append(fill); sb.append(el('span', '', T('stat')[i]), bar); }); body.append(grid, el('p', 'label', T('statTitle')), sb, el('p', 'label', T('upFor', T('t_' + save.truck))), el('p', 'hint', T('upNote'))); } // the car as it stands, in six bars
    const ug = el('div', 'cards'), mine = COLORS[save.color] || COLORS.white;
    for (const uid of UPS) { // six upgrades
      const lv = save.up[uid], card = el('div', 'card'), cn = mk(192, 192), g = cn.getContext('2d'); g.fillStyle = '#e9b872'; g.fillRect(0, 0, 192, 192);
      if (uid === 'tank') { g.setTransform(5, 0, 0, 5, 96, 168); aCan(g); }
      else if (uid === 'magnet') { for (const [x, y, k] of [[60, 120, 4], [112, 86, 5.5], [140, 140, 3.4]]) { g.setTransform(k, 0, 0, k, x, y); aDate(g); } }
      else drawCar3D(g, 92, 158, 1.18, Object.assign({ t: 1, col: mine, truck: save.truck }, uid === 'engine' || uid === 'turbo' || uid === 'exhaust' ? { ang: 0.25, speed: 320 } : uid === 'gear' ? { ang: -1.15, speed: 80, pit: 0.3 } : uid === 'tyres' ? { ang: 1.25, steer: 1, speed: 60 } : { ang: 0.6, rol: 0.42, speed: 60 }));
      if (uid === 'exhaust') { g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = INK; g.lineWidth = 1.6; for (const [x, y, r, a] of [[40, 128, 9, 0.75], [24, 118, 13, 0.55], [8, 104, 17, 0.38]]) { g.fillStyle = `rgba(96,86,80,${a})`; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); } } // a plume from the pipe
      if (uid === 'gear') { g.setTransform(1, 0, 0, 1, 150, 44); g.fillStyle = '#e0a72a'; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, r = i % 2 ? 22 : 15; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#e9b872'; g.beginPath(); g.arc(0, 0, 6, 0, TAU); g.fill(); g.stroke(); } // a cog
      if (uid === 'turbo') { g.setTransform(1, 0, 0, 1, 0, 0); for (const [x, y, k] of [[34, 124, 1], [22, 142, 0.8]]) { g.fillStyle = 'rgba(150,214,255,.9)'; g.strokeStyle = INK; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x + 22 * k, y - 7 * k); g.quadraticCurveTo(x, y - 12 * k, x - 22 * k, y + 2 * k); g.quadraticCurveTo(x + 2 * k, y + 9 * k, x + 22 * k, y + 5 * k); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#fffaf0'; g.beginPath(); g.ellipse(x + 10 * k, y - 1 * k, 9 * k, 3.5 * k, -0.15, 0, TAU); g.fill(); } }
      const maxed = lv >= upMax(uid), btn = el('button', '', maxed ? T('upMax') : T('buy', upCost(uid, lv))); btn.type = 'button'; btn.disabled = maxed;
      btn.onclick = () => { const cost = upCost(uid, save.up[uid]); if (save.coins < cost) return note(T('notEnough')); save.coins -= cost; save.up[uid]++; persist(); coinsUI(); note(T('bought')); play('power'); openSheet('garage'); };
      const pips = el('span', 'pips'); for (let i = 0; i < upMax(uid); i++) pips.append(el('i', i < lv ? 'on' : ''));
      card.append(cn, el('b', '', T('u_' + uid)), el('small', '', T('ud_' + uid)), pips, btn); ug.append(card);
    }
    body.append(ug);
  } else if (id === 'map') {
    const wrap2 = el('div', 'map-wrap'), cn = mk(600, 600), ul = el('ul', 'legend'); drawMap(cn, true);
    SITES.forEach((s, i) => { const on = save.cards.includes(s.id), li = el('li', on ? '' : 'off'); li.append(el('i', '', String(i + 1)), el('span', '', on ? T('s_' + s.id) : T('unknown'))); ul.append(li); });
    const side = el('div', 'menu-text'); side.append(el('b', '', T('explored', fogPct(), save.cards.length, SITES.length)), el('p', 'label', T('mapNote')), ul); wrap2.append(cn, side); body.append(wrap2);
  } else if (id === 'missions') {
    const top = el('div', 'rank'); rankRow(top); body.append(top); if (nextUnlock()) body.append(el('p', 'hint', nextUnlock()));
    for (const m of save.missions) { const row = el('div', 'mrow' + (m.done ? ' done' : '')), v = Math.min(m.n, mProg(m)), pb = el('div', 'pbar'), pf = el('i'), ttl = el('b'); pf.style.width = Math.round(v / m.n * 100) + '%'; pb.append(pf);
      ttl.append(el('span', 'stars', '★'.repeat(m.d || 2)), ' ' + mText(m));
      const rw = el('span', 'rw'); rw.append(el('i', 'coin'), el('b', '', '+' + m.rw)); row.append(ttl, rw, pb, el('small', '', m.done ? T('mDoneShort') : mVal(m, v) + ' / ' + mVal(m, m.n)));
      if (!m.done && !run.live) { const sb = el('button', 'mswap', T('swap', swapCost())); sb.type = 'button'; // a mission you do not fancy can be swapped for a few dirhams
        sb.onclick = () => { const cost = swapCost(); if (save.coins < cost) return note(T('notEnough')); save.coins -= cost; save.missions.splice(save.missions.indexOf(m), 1); fillMissions(m.t); persist(); coinsUI(); play('power'); openSheet('missions'); }; row.append(sb); }
      body.append(row); }
    body.append(el('p', 'hint', T('misNote', save.streak)));
  } else if (id === 'challenge') { // the golden date challenge: how long, where, and against whom
    body.append(el('p', 'label', T('chNote')));
    const dr = el('div', 'ch-durs'); dr.append(el('b', '', T('chTime'))); for (const d of CH_DUR) { const b = el('button', 'chip' + (save.chD === d ? ' on' : ''), T('chDur', d)); b.type = 'button'; b.setAttribute('aria-pressed', save.chD === d); b.onclick = () => { save.chD = d; persist(); openSheet('challenge'); }; dr.append(b); } body.append(dr);
    if (!arenaOpen(arenaOf(save.chA))) save.chA = 'home';
    const ar = el('div', 'ch-arenas'); // the three arenas side by side, so the start buttons below never need a scroll
    for (const a of ARENAS) { const open = arenaOpen(a), on = save.chA === a.id, best = Math.max(save.chBest[a.id + ':60'] || 0, save.chBest[a.id + ':180'] || 0), b = el('button', 'ch-arena' + (on ? ' on' : '') + (open ? '' : ' shut'));
      b.type = 'button'; b.disabled = !open; b.setAttribute('aria-pressed', on); b.append(el('b', '', T('a_' + a.id)), el('small', '', open ? T('ad_' + a.id) : T('chEngine', a.eng)));
      if (open && best) b.append(el('small', 'won', T('chBest1', best)));
      b.onclick = () => { save.chA = a.id; persist(); openSheet('challenge'); }; ar.append(b); }
    body.append(ar);
    const go = el('div', 'ch-go'), solo = el('button', 'btn', T('chSolo')), fr = el('button', 'btn alt', T('mp_btn')); solo.type = fr.type = 'button';
    solo.onclick = () => { closeSheet(); startRun(chCfg(save.chA, save.chD)); }; fr.onclick = () => { closeSheet(); O.open(); };
    go.append(solo, fr); body.append(go, el('p', 'hint', T('chFoot', save.chWins)));
  } else { const ol = el('ol', 'help-list'); for (const line of T('help')) ol.append(el('li', '', line));
    if (st === 'menu') { const again = el('button', 'ghost again', T('tutAgain')); again.type = 'button'; again.onclick = () => { closeSheet(); startRun(null, true); }; body.append(again); } // Baba's first lesson, for anyone who wants it again
    // one line for support: the version, where it is running, and what the screen has reported (touches started / moved / cancelled, pointers down / cancelled, focus lost)
    const pv = el('div', 'help-privacy'); pv.append(el('p', '', T('help_privacy'))); if (O.gateDone()) { const rb = el('button', 'ghost', T('help_privacyReset')); rb.type = 'button'; rb.onclick = () => { O.resetGate(); openSheet('help'); }; pv.append(rb); } // online play: what is shared, and the grown-up's yes taken back
    body.append(ol, pv, el('p', 'diag', `${BUILD.startsWith('__') ? 'dev' : BUILD} · ${IOS ? 'iOS' : 'web'}${APP ? ' app' : ''} · touch ${diag.ts}/${diag.tm}/${diag.tc} · pointer ${diag.pd}/${diag.pc} · blur ${diag.bl}`)); }
  show('sheet', true);
}
function closeSheet() { show('sheet', false); sheetId = null; if (st === 'pause' && $('pausePop').hidden) resume(); }

// screen stays awake during a run
let wl = null;
async function wake() { try { if (navigator.wakeLock && !wl) { wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => { wl = null; }); } } catch (e) {} }
function releaseWake() { try { wl && wl.release(); } catch (e) {} wl = null; }

// ---------- input ----------
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return; keys[e.code] = 1; if (/^(Arrow|Key[WASD]$|Space)/.test(e.code)) padUsed = false;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyP' || e.code === 'Escape') { if (!$('sheet').hidden) closeSheet(); else if (st === 'play') pause(); else if (st === 'pause') resume(); }
  if (e.code === 'Enter' && $('sheet').hidden && $('langPick').hidden) { if (st === 'menu' && $('friend').hidden) startRun(); else if (st === 'over') again(); else if (st === 'pause') resume(); }
});
addEventListener('keyup', e => { keys[e.code] = 0; });
// Steering: put a finger down and drag. Fingers are read from touch events where the browser has them, and each one is answered
// with preventDefault, so the browser's own gestures (scroll, zoom, the text loupe, drag and drop) can never take the finger away.
// That matters most on iPad and iPhone, above all in the home-screen app. A mouse or a pen comes through pointer events.
const TOUCH = 'ontouchstart' in window, own = e => { if (e.cancelable) e.preventDefault(); }, diag = { ts: 0, tm: 0, tc: 0, pd: 0, pc: 0, bl: 0 }; // counts of what the screen has reported, shown at the foot of How to play
const joyStart = (src, id, x, y) => { if (st !== 'play') return; padUsed = true; joy.on = true; joy.hard = false; joy.src = src; joy.id = id; joy.ox = joy.x = x; joy.oy = joy.y = y; }; // the newest finger takes over, so steering can never get stuck on a lost one
const joyMove = (src, id, x, y) => { if (!joy.on) joyStart(src, id, x, y); else if (joy.src === src && joy.id === id) { joy.x = x; joy.y = y; } }; // a finger that is still moving after the steering was dropped picks it up again
const joyEnd = (src, id) => { if (joy.on && joy.src === src && joy.id === id) joy.on = false; };
if (TOUCH) {
  cv.addEventListener('touchstart', e => { own(e); diag.ts++; const t = e.changedTouches[e.changedTouches.length - 1]; joyStart('t', t.identifier, t.clientX, t.clientY); }, { passive: false });
  cv.addEventListener('touchmove', e => { own(e); diag.tm++; for (const t of e.changedTouches) joyMove('t', t.identifier, t.clientX, t.clientY); }, { passive: false });
  cv.addEventListener('touchend', e => { own(e); if (st === 'play') unlockAudio(); for (const t of e.changedTouches) joyEnd('t', t.identifier); }, { passive: false });
  cv.addEventListener('touchcancel', e => { diag.tc++; for (const t of e.changedTouches) joyEnd('t', t.identifier); });
}
const viaTouch = e => TOUCH && e.pointerType === 'touch'; // that finger is already handled above
cv.addEventListener('pointerdown', e => { diag.pd++; if (st !== 'play') return; unlockAudio(); if (viaTouch(e)) return; joyStart('p', e.pointerId, e.clientX, e.clientY); try { cv.setPointerCapture(e.pointerId); } catch (err) {} });
cv.addEventListener('pointermove', e => { if (joy.on && joy.src === 'p' && e.pointerId === joy.id) { joy.x = e.clientX; joy.y = e.clientY; } });
const pointerEnd = e => joyEnd('p', e.pointerId);
for (const ev of ['pointerup', 'pointercancel']) { cv.addEventListener(ev, pointerEnd); addEventListener(ev, pointerEnd); }
addEventListener('pointercancel', () => { diag.pc++; });
addEventListener('blur', () => { diag.bl++; joy.on = false; for (const k in keys) keys[k] = 0; });
cv.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
$('startBtn').onclick = () => startRun(); $('againBtn').onclick = again; $('overMenuBtn').onclick = () => { if (O.active()) O.leave(true); showMenu(); }; $('friendBtn').onclick = () => { unlockAudio(); O.open(); };
$('pauseBtn').onclick = pause; $('resumeBtn').onclick = resume; $('pauseMenuBtn').onclick = () => endRun(true);
$('tutSkip').onclick = () => tutEnd(false);
$('mute').onclick = toggleMute; $('menuMute').onclick = toggleMute; $('sheetClose').onclick = closeSheet;
$('miniBtn').onclick = () => { if (st === 'play' && !(run.ch && run.ch.online)) { st = 'pause'; joy.on = false; releaseWake(); openSheet('map'); } };
document.querySelectorAll('[data-sheet]').forEach(b => { b.onclick = () => { unlockAudio(); openSheet(b.dataset.sheet); }; });
document.addEventListener('click', e => { const b = e.target.closest('[data-lang]'); if (b) setLang(b.dataset.lang); const p = e.target.closest('[data-pick]'); if (p) { setLang(p.dataset.pick); show('langPick', false); unlockAudio(); } });
const fsEl = document.documentElement;
if (fsEl.requestFullscreen && !IOS && !APP) { // not on iPad or iPhone: their full screen ends on a downward swipe, which a steering drag would trigger; the home-screen app is the way there
  show('fsBtn', true); $('fsBtn').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else fsEl.requestFullscreen().catch(() => {}); }; }
onLang(() => { SPR.delete('gate'); tutKey = ''; coinsUI(); const b = $('menuBest'); b.textContent = T('best', save.best); if (sheetId && !$('sheet').hidden) openSheet(sheetId); });
if (location.hash === '#debug') window.liwa = { car, run, save, joy, H, MK, TUT, startRun, showMenu, newDay, PH, TRUCKS, DATES, CANS, addXP, xpNeed, PROPS, SITES, R, RAMPS, HOOPS, PADS, GOLD, HILLS, newMission, fillMissions, mProg, mText, slots, startRoll, ARENAS, BOTS, chCfg, chSpot, drawMap, openSheet, region, regAt, RW, REG, ANIMALS, FOG, uncover, fogAt, fogPct, persist, parts, zoneAt, ridgeT, WT, WH, RNG, CX, CY, rimD, gateOK, gateMax, lockAt, arenaOpen, upOf, O, carStats, WAYS, site, get audio() { return { state: actx && actx.state, engine: !!eng, gear: eng ? eng.gear : -1 }; }, step(n, dt = 1 / 60) { for (let i = 0; i < n && st === 'play'; i++) update(dt); }, get hb() { return joy.hard; }, get st() { return st; } }; // a handle for testing from the console
// Online challenges (online.js): what it needs from the game, and what it tells the game. The host judges every golden date.
O.init({ T, getLang,
  save: () => save, persist, note: (m, ms) => note(m, '', (ms || 2600) / 1000), play, buzz, unlock: unlockAudio, toMenu: showMenu,
  trucks: () => Object.keys(TRUCKS), myCar: () => ({ truck: save.truck, col: save.color }),
  choice: () => ({ arena: arenaOpen(arenaOf(save.chA)) ? save.chA : 'home', dur: save.chD }),
  cycle: k => { if (k === 'dur') save.chD = save.chD === 60 ? 180 : 60; else { const open = ARENAS.filter(arenaOpen), i = open.findIndex(a => a.id === save.chA); save.chA = open[(i + 1) % open.length].id; } persist(); },
  drawCarCard: (cn, truck, col) => { const g = cn.getContext('2d'); g.fillStyle = '#e9b872'; g.fillRect(0, 0, 192, 192); drawCar3D(g, 94, 160, 1.05, { ang: 0.95, steer: 0.5, speed: 90, t: 1, col: COLORS[col] || COLORS.white, truck: TRUCKS[truck] ? truck : 'classic' }); },
  onGo: cfg => { show('sheet', false); sheetId = null; startRun(cfg); },
  snapshot: () => ({ x: Math.round(car.x), y: Math.round(car.y), a: Math.round(car.ang * 1000) / 1000, vx: Math.round(car.vx), vy: Math.round(car.vy), l: Math.round(Math.max(0, car.z - H(car.x, car.y))), p: Math.round(car.pit * 100) / 100, r: Math.round(car.rol * 100) / 100, sp: Math.round(car.vx * Math.cos(car.ang) + car.vy * Math.sin(car.ang)), st: Math.round(car.steer * 100) / 100 }),
  onClaim: (pid, i, g) => { const ch = run.ch; if (!ch || !ch.online || !ch.host || ch.over) return; const d = ch.dates[i], p = ch.riv.find(q => q.pid === pid); if (d && p && d.g === g) chGive(d, p); else if (d && p) O.award(d.i, d.g, '', chScores(), pid); }, // first to ask is first served; a late or out-of-date ask is told where that date is now
  onAward: m => { const ch = run.ch; if (!ch || !ch.online || ch.host) return; const d = ch.dates[m.i]; chScoresIn(m.sc); if (!d || m.g <= d.g) return;
    const mine = m.w === O.myPid(); if (d.pend) { d.pend = false; ch.pend = Math.max(0, ch.pend - 1); if (!mine) float(d.x, d.y - 40, T('chBeat'), '#ffb0a0'); } else if (!mine) chFx(d, false);
    d.g = m.g; chSpot(d); d.off = true; d.back = CH_BACK; },
  onEnd: m => { const ch = run.ch; if (!ch || !ch.online || ch.host || run.done) return; chScoresIn(m.sc); for (const d of ch.dates) d.pend = false; ch.pend = 0; if (st === 'play' || st === 'pause') chFinish(); },
  syncState: () => ({ seed: run.ch.seed, left: run.ch.left, gens: run.ch.dates.map(d => d.g), sc: chScores() }),
  onSync: m => { const ch = run.ch; if (!ch || !ch.online || ch.host) return; (Array.isArray(m.gens) ? m.gens : []).forEach((g, i) => { const d = ch.dates[i]; if (d && g > d.g) { d.g = g; chSpot(d); d.off = false; d.back = 0; if (d.pend) { d.pend = false; ch.pend = Math.max(0, ch.pend - 1); } } }); chScoresIn(m.sc || {}); if (typeof m.left === 'number') ch.left = Math.min(ch.left, m.left); },
  onPeers: () => { const ch = run.ch; if (ch && ch.online) for (const p of ch.riv) { const q = O.peers().find(x => x.pid === p.pid); if (!q || q.gone) p.gone = true; } if (st === 'over') chButtons(); },
  onHostGone: () => { const ch = run.ch; if (!ch || !ch.online || run.done) { if (st === 'over') chButtons(); return; } // the host left mid-round: this phone plays the round out on its own, keeping every date it was waiting on
    for (const d of ch.dates) if (d.pend) { d.pend = false; ch.sc++; d.g++; chSpot(d); d.back = CH_BACK; } ch.pend = 0; ch.host = true; ch.alone = true; for (const p of ch.riv) p.gone = true; note(T('chAlone'), 'baba', 3.5); if (ch.over) chFinish(); },
  onLeave: () => { if (st === 'over') chButtons(); else if ((st === 'play' || st === 'pause') && run.ch && run.ch.online && !run.done) endRun(true); }, // left the room mid-round: that round is not finished
});
onLang(() => O.relang());
new ResizeObserver(resize).observe(cv); // after layout, before paint: the picture is never shown stretched

// ---------- loading ----------
(async function boot() {
  applyLang(); muteUI(); resize(); requestAnimationFrame(frame);
  $('flagAr').innerHTML = FLAG.ar; $('flagEn').innerHTML = FLAG.en;
  const tips = T('tips'); $('ldTip').textContent = pick(tips);
  const prog = p => { $('ldFill').style.transform = `scaleX(${p})`; $('ldPct').textContent = Math.round(p * 100) + '%'; drawLoader(); };
  const drawLoader = () => { const c = $('ldCv').getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 480, 300); c.setTransform(3, 0, 0, 3, 250, 270 - Math.abs(Math.sin(performance.now() / 160)) * 14); person(c, 0, 0, performance.now() / 200, Object.assign({}, ABOOD, { arm: 'wave' })); };
  $('ldMsg').textContent = T('loading'); prog(0.03);
  try { await Promise.race([Promise.all([document.fonts.load('800 20px "Baloo Bhaijaan 2"', 'عبود'), document.fonts.load('800 20px "Baloo Bhaijaan 2"', 'Abood')]), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
  prog(0.12); await nextFrame();
  await initAudio(); prog(0.3);
  await bakeMini(p => prog(0.3 + p * 0.25)); prog(0.55); await nextFrame();
  let n = 0; for (let iy = -3; iy <= 2; iy++) for (let ix = -4; ix <= 3; ix++) { bakeBudget = 1; tile(ix, iy); if (++n % 4 === 0) { prog(0.55 + n / 48 * 0.35); await nextFrame(); } }
  for (const k of Object.keys(KIND)) { if (k === 'camel' || k === 'oryx' || k === 'gazelle') for (let q = 0; q < 4; q++) spr(k, q); else spr(k); } // bake every sprite once
  { const fc = $('tutFace').getContext('2d'); fc.setTransform(2, 0, 0, 2, 40, 190); fc.lineJoin = fc.lineCap = 'round'; person(fc, 0, 0, 0.6, BABA); } // Baba's face for the first lesson's card
  prog(1); $('ldMsg').textContent = T('ready'); await nextFrame();
  fillMissions(); showMenu(); $('loader').classList.add('done');
  const gift = dayGift(); setTimeout(() => { $('loader').hidden = true; }, 500);
  if (grew) setTimeout(() => { if (st === 'menu') note(T('grew'), 'card', 8); }, gift ? 6400 : 900); // after the daily gift's note, if there was one
  if (!hasStoredLang()) show('langPick', true);
  if (IOS && !APP) show('iosHint', true);
  // offline cache, and a note when a new version has been installed
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('./sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) show('toast', true); }); $('toastBtn').onclick = () => location.reload();
  }
})();
