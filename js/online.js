// "Challenge your friends" (تحدّى ربعك): the lobby, the grown-up gate, the nickname and room-code pop cards, the list of
// players, and the messages of a golden date challenge played by two or three people. Built on the family's "race a
// friend" (Run, Abood!), with room for a third player. This module owns the DOM of #friend and #fPop; game.js gives it
// hooks (init) and runs the challenge itself.
//
// Who decides what: the host. The host picks the arena and the time, starts every round with a seed, and is the judge
// of the golden dates: a guest that drives over one asks for it ('c'), the host gives it to whoever asked first and
// tells everyone ('G'), and when the host's clock runs out it sends the final scores ('end'). Positions go 20 times a
// second; the host passes each guest's on to the other guest.
//
// Messages: hi (version, id, nickname, car) · ro (the room: players, arena, time, whether a round is on) · go (seed,
// arena, time, players) · p (position) · c (a guest asks for a date) · G (a date taken: by whom, the scores) · end ·
// sync (a guest back mid-round catches up) · bye · full · k (heartbeat, net.js).
import * as N from './net.js';
// the game's own text functions come in through init(), so this file shares its one copy of i18n.js
let T = k => k, getLang = () => 'ar';

const $ = id => document.getElementById(id);
const num = v => (Number.isFinite(+v) ? +v : 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const GHOST_DELAY = 110, LOST_GIVEUP = 60000, SEND_EVERY = 0.05, COLS = ['white', 'red', 'teal', 'yellow', 'black'];
let race = null, H = {}, popKind = null, raf = 0;
const S = () => H.save();
const mp = () => { const d = S(); if (!d.mp) d.mp = { pid: '', name: '', ok: 0 }; if (!d.mp.pid) { d.mp.pid = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join(''); H.persist(); } return d.mp; };
// Race names are typed by the player: letters only, in the game's language (Arabic letters in Arabic, English letters
// in English), 2 to 12, single spaces; no numbers or symbols. Only the friends in the room see it.
const NAME_AR = /^[ء-غف-ي]+( [ء-غف-ي]+)*$/, NAME_EN = /^[A-Za-z]+( [A-Za-z]+)*$/;
const nameOk = n => typeof n === 'string' && n.length <= 12 && n.replace(/ /g, '').length >= 2 && (NAME_AR.test(n) || NAME_EN.test(n));
const nameFilter = v => (getLang() === 'ar' ? v.replace(/[^ء-غف-ي ]/g, '') : v.replace(/[^A-Za-z ]/g, '')).replace(/^ +/, '').replace(/ {2,}/g, ' ').slice(0, 12);
const myName = () => (nameOk(mp().name) ? mp().name : T('abood'));
const cleanCar = c => ({ truck: H.trucks().includes(c && c.truck) ? c.truck : 'classic', col: COLORS_OK(c && c.col) });
const COLORS_OK = c => (COLS.includes(c) ? c : 'white');
const newPeer = (pid, slot) => ({ pid, slot, name: '', truck: 'classic', col: 'white', here: true, lost: false, lostAt: 0, gone: false, buf: [], off: null, snap: null });

export const active = () => !!race;
export const isHost = () => !!race && race.role === 'host';
export const myPid = () => mp().pid;
export const inRound = () => !!race && race.live;
export const linked = () => N.isOpen(); // a working connection right now (a guest: to the host)
export const peers = () => (race ? race.ro : []);
export const myRaceName = () => myName();
export const roomCode = () => (race && race.code ? N.showCode(race.code) : '');
export const peerName = p => (p.pid === mp().pid ? myName() : p.name || T('abood'));

export function init(hooks) {
  if (hooks.T) T = hooks.T; if (hooks.getLang) getLang = hooks.getLang;
  H = hooks || {};
  $('fLeave').onclick = () => { H.unlock(); leave(); };
  $('fJoin').onclick = () => { H.unlock(); openPop('code'); };
  $('fGo').onclick = () => { H.unlock(); const a = $('fGo').dataset.act; if (a === 'mp_start') hostGo(); else if (a === 'mp_gateOk') gateOk(); else if (a === 'mp_host') goHost(); };
  $('fNameBtn').onclick = () => { H.unlock(); openPop('name'); };
  $('fArena').onclick = () => { H.unlock(); if (!isHost() || race.live) return; H.cycle('arena'); sendRoom(); renderFriend(); };
  $('fDur').onclick = () => { H.unlock(); if (!isHost() || race.live) return; H.cycle('dur'); sendRoom(); renderFriend(); };
  $('fPopOk').onclick = () => { H.unlock(); popOk(); };
  $('fPopCancel').onclick = () => { H.unlock(); closePop(); };
  $('fGateA').addEventListener('keydown', e => { if (e.key === 'Enter') gateOk(); });
  $('fPopName').addEventListener('input', e => { if (e.isComposing) return; const v = e.target.value, f = nameFilter(v); if (f !== v) e.target.value = f; });
  $('fPopName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); popOk(); } else if (e.key === 'Escape') closePop(); });
  codeBoxes().forEach((b, i, all) => {
    b.addEventListener('input', () => { const d = b.value.replace(/\D/g, ''); if (d.length > 1) { fillCode(d, i); return; } b.value = d; if (d && i < 5) all[i + 1].focus(); if (all.every(x => x.value)) popOk(); });
    b.addEventListener('keydown', e => {
      if (e.key === 'Backspace' && !b.value && i > 0) { e.preventDefault(); all[i - 1].value = ''; all[i - 1].focus(); }
      else if (e.key === 'Enter') { e.preventDefault(); popOk(); } else if (e.key === 'Escape') closePop();
    });
    b.addEventListener('paste', e => { const d = ((e.clipboardData && e.clipboardData.getData('text')) || '').replace(/\D/g, ''); if (d) { e.preventDefault(); fillCode(d, i); } });
  });
  setInterval(giveUpCheck, 1000);
}
export const relang = () => renderFriend();

// ---- lobby ----
export function open() {
  if (race) leave(true);
  race = { role: null, fs: 'choose', err: '', code: '', seed: 0, live: false, done: false, sendT: 0, ro: [], arena: '', dur: 0 };
  $('friend').hidden = false;
  if (!mp().ok) { race.fs = 'gate'; newGateQ(); renderFriend(); setTimeout(() => $('fGateA').focus(), 50); return; } // a grown-up agrees once, before the first challenge
  renderFriend();
}
function newGateQ() { const a = 12 + Math.floor(Math.random() * 8), b = 3 + Math.floor(Math.random() * 7); race.gate = a * b; $('fGateQ').textContent = T('mp_gateQ', a, b); $('fGateQ').dataset.ab = a + 'x' + b; $('fGateA').value = ''; }
function gateOk() {
  if (!race || race.fs !== 'gate') return;
  if (parseInt($('fGateA').value.replace(/\D/g, ''), 10) !== race.gate) { H.note(T('mp_gateWrong')); newGateQ(); $('fGateA').focus(); return; }
  mp().ok = 1; H.persist(); race.fs = 'choose'; renderFriend();
}
export function resetGate() { const d = S(); if (d.mp) { d.mp.ok = 0; H.persist(); } }
export const gateDone = () => !!(S().mp && S().mp.ok);
// Pop-up cards over the lobby: one for the race name, one for the room code (six boxes).
const codeBoxes = () => [...$('fPopCode').querySelectorAll('input')];
function openPop(kind) {
  if (!canStart()) return;
  const name = kind === 'name', ar = getLang() === 'ar'; popKind = kind; $('fPop').hidden = false;
  $('fPopName').hidden = !name; $('fPopCode').hidden = name; $('fPopHint').classList.remove('bad');
  $('fPopTitle').textContent = T(name ? 'mp_namePop' : 'mp_codePop');
  $('fPopHint').textContent = T(name ? (ar ? 'mp_nameHintAr' : 'mp_nameHintEn') : 'mp_codeHint');
  $('fPopOk').textContent = T(name ? 'mp_save' : 'mp_join');
  if (name) { const inp = $('fPopName'); inp.value = nameFilter(mp().name || ''); inp.dir = ar ? 'rtl' : 'ltr'; inp.lang = ar ? 'ar' : 'en'; inp.placeholder = T('abood'); setTimeout(() => inp.focus(), 60); }
  else { for (const b of codeBoxes()) b.value = ''; setTimeout(() => codeBoxes()[0].focus(), 60); }
}
function closePop() { $('fPop').hidden = true; popKind = null; }
function popBad(msg) { const h = $('fPopHint'); h.textContent = msg; h.classList.add('bad'); H.buzz(30); }
function popOk() {
  if (popKind === 'name') {
    const n = nameFilter($('fPopName').value).trim();
    if (n && !nameOk(n)) { popBad(T(getLang() === 'ar' ? 'mp_nameBadAr' : 'mp_nameBadEn')); return; }
    mp().name = n; H.persist(); closePop(); renderFriend(); return; // an empty name means Abood's own name
  }
  if (popKind === 'code') {
    const c = codeBoxes().map(b => b.value).join('');
    if (c.length !== 6) { popBad(T('mp_err_badcode')); return; }
    closePop(); goJoin(c);
  }
}
function fillCode(d, from) { const all = codeBoxes(); for (let k = 0; k < d.length && from + k < 6; k++) all[from + k].value = d[k]; all[Math.min(5, from + d.length)].focus(); if (all.every(x => x.value)) popOk(); }
// While connecting, the lobby shows a progress bar with each step, and the buttons are gone, so a slow (or waking)
// server never tempts a second tap; goHost/goJoin also ignore taps that arrive mid-connect.
function setConnecting() { race.fs = 'connecting'; race.stage = 'lib'; race.loadAt = race.stageAt = performance.now(); race.slow = false; cancelAnimationFrame(raf); raf = requestAnimationFrame(friendLoad); }
const canStart = () => race && (race.fs === 'choose' || race.fs === 'err');
const STAGE = { host: { lib: [0.05, 0.25, 'mp_st_lib'], server: [0.25, 0.85, 'mp_st_make'], retry: [0.5, 0.85, 'mp_st_retry'] },
  guest: { lib: [0.05, 0.25, 'mp_st_lib'], server: [0.25, 0.6, 'mp_st_server'], peer: [0.6, 0.95, 'mp_st_peer'] } };
const stageOf = () => (STAGE[race.role] || STAGE.host)[race.stage] || STAGE.host.lib;
function friendLoad() { // the bar creeps forward within the current step
  if (!race || race.fs !== 'connecting' || $('friend').hidden) return;
  const [a, b] = stageOf(), now = performance.now(), p = a + (b - a) * (1 - Math.exp(-(now - race.stageAt) / 6000));
  $('fLoadFill').style.transform = 'scaleX(' + p.toFixed(3) + ')';
  const slow = now - race.loadAt > 6000;
  if (slow !== race.slow) { race.slow = slow; $('fLoadHint').textContent = T(slow ? 'mp_slow' : 'mp_noTap'); }
  raf = requestAnimationFrame(friendLoad);
}
const meEntry = () => Object.assign(newPeer(mp().pid, 0), { name: nameOk(mp().name) ? mp().name : '' }, cleanCar(H.myCar()));
function goHost() { if (!canStart()) return; race.role = 'host'; race.ro = [meEntry()]; const c = H.choice(); race.arena = c.arena; race.dur = c.dur; setConnecting(); renderFriend(); N.host(mp().pid); }
function goJoin(code) {
  if (!canStart()) return; const c = N.cleanCode(code);
  if (c.length !== 6) { race.fs = 'err'; race.err = 'badcode'; renderFriend(); return; }
  race.role = 'guest'; race.ro = []; setConnecting(); renderFriend(); N.join(c, mp().pid);
}
export function leave(quiet) {
  N.leave(); const was = race; race = null; cancelAnimationFrame(raf); closePop();
  if (was && !$('friend').hidden) { $('friend').hidden = true; if (!quiet) H.toMenu(); }
  H.onLeave && H.onLeave(!!(was && was.live));
}
export function hideLobby() { $('friend').hidden = true; }
const findP = pid => race && race.ro.find(p => p.pid === pid);
const roOut = () => race.ro.filter(p => !p.gone).map(p => ({ pid: p.pid, slot: p.slot, name: nameOk(p.name) ? p.name : '', truck: p.truck, col: p.col }));
function sendRoom() { if (!isHost()) return; const c = H.choice(); race.arena = c.arena; race.dur = c.dur; N.send({ t: 'ro', ro: roOut(), arena: race.arena, dur: race.dur, live: race.live }); }
function hello() { const c = cleanCar(H.myCar()); N.send({ t: 'hi', v: N.PROTO, pid: mp().pid, name: nameOk(mp().name) ? mp().name : '', truck: c.truck, col: c.col, seed: race.seed }); }
N.on('stage', s => { if (!race || race.fs !== 'connecting') return; race.stage = s; race.stageAt = performance.now(); renderFriend(); });
N.on('hosting', ({ code }) => { if (!race) return; race.code = code; if (race.fs === 'connecting') race.fs = 'room'; renderFriend(); });
N.on('open', () => { if (!race) return; if (race.role === 'guest') { race.fs = 'room'; hello(); } renderFriend(); });
N.on('error', why => { if (!race) return; race.fs = 'err'; race.err = why; race.ro = []; renderFriend(); });
N.on('lost', pid => {
  if (!race) return;
  const p = race.role === 'guest' ? null : findP(pid);
  if (race.role === 'guest') { race.lostHost = Date.now(); H.note(T('mp_reconnecting'), 2500); renderFriend(); return; } // the host is gone: net.js keeps trying
  if (!p || p.gone || p.lost) return;
  p.lost = true; p.lostAt = Date.now(); p.buf = [];
  H.note(T('mp_lost', peerName(p)), 2500); renderFriend(); H.onPeers && H.onPeers();
});
function giveUpCheck() { // a friend who stays away for a minute is out, with the dates they had
  if (!race) return;
  if (race.role === 'guest' && race.lostHost && Date.now() - race.lostHost > LOST_GIVEUP && !N.isOpen()) { race.lostHost = 0; N.leave(); H.note(T('mp_hostLeft'), 3500); hostGone(); return; }
  for (const p of race.ro) if (p.lost && Date.now() - p.lostAt > LOST_GIVEUP) { p.lost = false; dropPeer(p); }
}
function dropPeer(p) { // a player has left: in the lobby the place is freed; mid-round the car leaves the sand and the score stays
  if (p.gone) return; p.gone = true; p.lost = false;
  H.note(T('mp_left', peerName(p)), 3000);
  if (isHost()) { if (!race.live) race.ro = race.ro.filter(q => q !== p); N.send({ t: 'gone', pid: p.pid }); sendRoom(); }
  renderFriend(); H.onPeers && H.onPeers();
}
function hostGone() { // the host closed the room, or could not be reached for a minute
  if (!race) return; const live = race.live;
  race.ro = []; N.leave();
  if (live) { H.onHostGone && H.onHostGone(); race.live = false; race.fs = 'err'; race.err = 'noroom'; return; }
  race.fs = 'err'; race.err = 'noroom'; renderFriend();
}
N.on('data', (d, from) => {
  if (!race) return;
  const host = race.role === 'host';
  if (d.t === 'p') {
    const pid = host ? from : String(d.f || ''), p = findP(pid); if (!p || p.pid === mp().pid) return;
    if (host) N.send(Object.assign({}, d, { f: pid }), pid); // pass it on to the other guest
    if (num(d.r) !== race.seed || !race.live) return; // a position from a round we are not in
    const now = performance.now(), ts = num(d.ts), off = now - ts, b = p.buf;
    p.off = p.off == null || off < p.off ? off : p.off + (off - p.off) * 0.01; // the smallest delay seen, drifting slowly
    const last = b[b.length - 1], at = last ? Math.max(last.t + 1, ts + p.off) : ts + p.off;
    b.push({ t: at, s: d.s || {} }); if (b.length > 40) b.shift(); p.snap = d.s || {};
  } else if (d.t === 'hi' && host) {
    if (d.v !== N.PROTO) { N.sendTo(from, { t: 'ver' }); N.kick(from); return; }
    let p = findP(from); const back = !!p;
    if (!p) { if (race.live) { N.sendTo(from, { t: 'busy' }); N.kick(from); return; } const used = race.ro.map(q => q.slot); let slot = 1; while (used.includes(slot)) slot++; p = newPeer(from, slot); race.ro.push(p); }
    Object.assign(p, cleanCar(d), { name: nameOk(d.name) ? d.name : '', here: true, gone: false, lost: false, buf: [], off: null });
    if (!back) H.note(T('mp_joined', peerName(p)), 2500); else H.note(T('mp_back', peerName(p)), 2000);
    H.play('tek', 1.3, 1.2); sendRoom();
    if (race.live && back) N.sendTo(from, Object.assign({ t: 'sync' }, H.syncState())); // back in the middle of a round: catch up
    renderFriend(); H.onPeers && H.onPeers();
  } else if (d.t === 'ro' && !host) {
    const me = mp().pid; race.arena = String(d.arena || ''); race.dur = num(d.dur);
    const old = race.ro; race.ro = (Array.isArray(d.ro) ? d.ro : []).slice(0, 3).map(q => { const pid = String(q.pid || '').slice(0, 40), o = old.find(x => x.pid === pid) || newPeer(pid, num(q.slot) | 0); return Object.assign(o, { slot: num(q.slot) | 0, name: pid === me ? (nameOk(mp().name) ? mp().name : '') : nameOk(q.name) ? q.name : '', here: true, lost: false }, cleanCar(q)); });
    for (const o of old) if (!race.ro.includes(o) && race.live) { o.gone = true; race.ro.push(o); } // mid-round a player who left keeps a line on the scores
    if (race.lostHost) { race.lostHost = 0; H.note(T('mp_hostBack'), 2000); }
    renderFriend(); H.onPeers && H.onPeers();
  } else if (d.t === 'go' && !host) {
    race.seed = num(d.seed) >>> 0; race.arena = String(d.arena || ''); race.dur = num(d.dur); begin();
  } else if (d.t === 'c' && host) {
    if (race.live) H.onClaim(from, num(d.i) | 0, num(d.g) | 0);
  } else if (d.t === 'G' && !host) {
    if (num(d.r) === race.seed) H.onAward({ i: num(d.i) | 0, g: num(d.g) | 0, w: String(d.w || ''), sc: d.sc || {} });
  } else if (d.t === 'end' && !host) {
    if (num(d.r) === race.seed) { race.live = false; race.done = true; H.onEnd({ sc: d.sc || {} }); renderFriend(); }
  } else if (d.t === 'sync' && !host) {
    if (num(d.seed) >>> 0 === race.seed && race.live) H.onSync(d);
  } else if (d.t === 'gone' && !host) {
    const p = findP(String(d.pid || '')); if (p && !p.gone) { p.gone = true; H.note(T('mp_left', peerName(p)), 3000); if (!race.live) race.ro = race.ro.filter(q => q !== p); renderFriend(); H.onPeers && H.onPeers(); }
  } else if (d.t === 'bye') {
    if (host) { const p = findP(from); if (p) dropPeer(p); } else { H.note(T('mp_hostLeft'), 3500); hostGone(); }
  } else if (d.t === 'full' || d.t === 'busy' || d.t === 'ver') {
    H.note(T(d.t === 'full' ? 'mp_full' : d.t === 'busy' ? 'mp_busy' : 'mp_version'), 4000); leave();
  }
});
// The host starts a round once at least one friend is in the room and nobody is still finishing the last one.
const canGo = () => isHost() && !race.live && race.ro.some(p => p.pid !== mp().pid && !p.gone && !p.lost);
function hostGo() {
  if (!canGo()) return;
  race.ro = race.ro.filter(p => !p.gone); sendRoom();
  race.seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  N.send({ t: 'go', seed: race.seed, arena: race.arena, dur: race.dur }); begin();
}
export const rematch = hostGo;
function begin() {
  if (!race) return;
  for (const p of race.ro) Object.assign(p, { buf: [], off: null, snap: null });
  race.live = true; race.done = false; race.sendT = 0; $('friend').hidden = true;
  H.onGo({ seed: race.seed, arena: race.arena, dur: race.dur, ro: race.ro, me: mp().pid, host: isHost() });
}
// every frame from the game while a round is on: positions 20 times a second
export function tick(dt) {
  if (!race || !race.live) return;
  race.sendT -= dt; if (race.sendT > 0) return; race.sendT = SEND_EVERY;
  N.send({ t: 'p', f: mp().pid, r: race.seed, ts: Math.round(performance.now()), s: H.snapshot() });
}
export function claim(i, g) { if (race && race.live && !isHost()) N.send({ t: 'c', i, g }); }
export function award(i, g, w, sc, to) { if (!isHost()) return; const m = { t: 'G', r: race.seed, i, g, w, sc }; if (to) N.sendTo(to, m); else N.send(m); } // to: only that guest (an answer to an out-of-date ask)
export function end(sc) { if (!isHost()) return; race.live = false; race.done = true; N.send({ t: 'end', r: race.seed, sc }); renderFriend(); }
export const canRematch = () => canGo();
// where a friend's car is now: GHOST_DELAY ms in the past, between the two positions around that moment (numbers blend; the heading turns the short way)
export function peerAt(pid) {
  const p = findP(pid); if (!p || p.gone || !race.live) return null;
  const b = p.buf; if (!b.length) return null;
  const rt = performance.now() - GHOST_DELAY;
  if (rt - b[b.length - 1].t > 1500) return null; // nothing from that car for a while (its phone dropped): take it off the sand, so nobody hits a car frozen in place
  let i = b.length - 1; while (i > 0 && b[i].t > rt) i--;
  const a = b[i], q = b[i + 1];
  if (!q) { const s = Object.assign({}, a.s), ex = clamp((rt - a.t) / 1000, 0, 0.25); if (typeof s.x === 'number') { s.x += num(s.vx) * ex; s.y += num(s.vy) * ex; } return s; } // a little past the last one: carry it on
  const f = clamp((rt - a.t) / Math.max(1, q.t - a.t), 0, 1), s = Object.assign({}, q.s);
  for (const k in s) if (typeof s[k] === 'number' && typeof a.s[k] === 'number') s[k] = k === 'a' ? a.s.a + Math.atan2(Math.sin(s.a - a.s.a), Math.cos(s.a - a.s.a)) * f : a.s[k] + (s[k] - a.s[k]) * f;
  return s;
}
export function renderFriend() {
  if (!race || !$('friend') || $('friend').hidden) return;
  const host = race.role === 'host', fs = race.fs, me = mp().pid, others = race.ro.filter(p => p.pid !== me && !p.gone); let msg = '', go = null;
  const gate = fs === 'gate', choose = fs === 'choose' || fs === 'err', room = fs === 'room';
  const showCode = host && !!race.code && room && race.ro.filter(p => !p.gone).length < 3;
  $('fLoad').hidden = fs !== 'connecting'; $('fGate').hidden = !gate; $('fChoose').hidden = !choose; $('fJoin').hidden = !choose; $('fCodeBig').hidden = !showCode;
  if (choose) $('fNameTxt').textContent = myName();
  if (showCode) $('fCodeBig').textContent = N.showCode(race.code);
  const list = $('fVs'), sets = $('fSets'); list.hidden = !room || (!others.length && !(!host && race.ro.length)); sets.hidden = !room || (!host && !race.arena);
  if (gate) { msg = T('mp_gateLead'); go = 'mp_gateOk'; const ab = ($('fGateQ').dataset.ab || '').split('x'); if (ab.length === 2) $('fGateQ').textContent = T('mp_gateQ', ab[0], ab[1]); }
  else if (choose) { msg = fs === 'err' ? T('mp_err_' + race.err) : T('mp_choose'); go = 'mp_host'; }
  else if (fs === 'connecting') { msg = T(stageOf()[2]); $('fLoadHint').textContent = T(race.slow ? 'mp_slow' : 'mp_noTap'); }
  else if (!host && race.lostHost) msg = T('mp_reconnecting');
  else if (!host && !race.ro.length) msg = T('mp_hello');
  else if (host && !others.length) msg = T('mp_send');
  else { msg = host ? (others.length < 2 ? T('mp_more') : T('mp_ready')) : T('mp_waitHost'); if (host) go = 'mp_start'; }
  if (!list.hidden) { // the players, each with their car
    list.innerHTML = ''; [...race.ro].filter(p => !p.gone).sort((a, b) => a.slot - b.slot).forEach((p, i) => {
      if (i) { const v = document.createElement('em'); v.textContent = T('mp_vs'); list.append(v); }
      const box = document.createElement('div'), cn = document.createElement('canvas'), b = document.createElement('b'); cn.width = cn.height = 192; H.drawCarCard(cn, p.truck, p.col);
      b.textContent = peerName(p) + (p.pid === me ? ' (' + T('mp_me') + ')' : '') + (p.lost ? ' …' : ''); if (p.slot === 0) box.className = 'host'; box.append(cn, b); list.append(box); });
  }
  if (!sets.hidden) { $('fArena').textContent = T('a_' + race.arena); $('fDur').textContent = T('chDur', race.dur); $('fArena').disabled = $('fDur').disabled = !host; sets.classList.toggle('ro', !host); }
  $('fStatus').textContent = msg; $('fGo').hidden = !go; if (go) { $('fGo').textContent = T(go); $('fGo').dataset.act = go; $('fGo').disabled = go === 'mp_start' && !canGo(); }
}
export const debug = { dropNet: () => N.testDrop(), net: () => N.dbg(), state: () => race && { role: race.role, fs: race.fs, seed: race.seed, live: race.live, code: race.code, lostHost: race.lostHost, ro: race.ro.map(p => ({ pid: p.pid, slot: p.slot, name: p.name, lost: p.lost, gone: p.gone, buf: p.buf.length })) } };
