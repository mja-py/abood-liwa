// Online challenge with friends: the connection layer. One player creates a room and gets a 6-digit code; up to two
// friends type the code to join, so a room holds two or three players. The browsers talk directly over WebRTC (PeerJS)
// in a star: every guest is connected to the host only, and the host passes on what one guest says to the other. The
// public PeerJS server only introduces them (and relays through its TURN servers on networks that block direct play),
// so the code works across different networks. Nothing touches the network until a player opens the lobby.
// No chat: the game only sends its own small messages (see online.js).
//
// Dropped connections: each side sends a heartbeat every second and treats 5 s of silence as a drop. A guest then
// keeps trying to reconnect to the same code; the host keeps the room and its place open. online.js decides what a
// returning player means.
export const PROTO = 3;                                   // bump when the message shape changes
export const MAX_GUESTS = 2;                              // a room is the host and up to two friends
const PFX = 'abood-liwa-v1-';                             // room ids on the broker: one namespace for this game
const LIB = new URL('./vendor/peerjs.min.js', import.meta.url).href;
const BEAT = 1000, SILENT = 5000, RETRY = 2500, WAIT = 75000; // WAIT: give a slow (waking) server up to 75 s
// How the phones find each other: Google's free public STUN server tells each phone its own public address, and the
// free PeerJS TURN relay is used on networks that block direct connections. These are PeerJS's own defaults.
const ICE = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
];
const OPTS = { debug: 0, config: { iceServers: ICE } };

// links: the open connections, by the other player's id. A guest has at most one (the host's); the host one per guest.
let peer = null, role = null, code = null, timer = 0, beat = 0, retryT = 0, lib = null, myPid = '', pending = null;
const links = new Map();
const H = {};
export const on = (ev, fn) => { H[ev] = fn; };               // stage · hosting · open(pid) · error · lost(pid) · data(d, pid)
const LOG = []; // testing: the last connection events, read by dbg()
const emit = (ev, ...a) => { if (ev !== 'data') { LOG.push([Date.now() % 100000, ev, String(a[0] || '').slice(0, 8)]); if (LOG.length > 30) LOG.shift(); } try { H[ev] && H[ev](...a); } catch (e) { console.error(e); } };

function loadLib() {
  if (window.Peer) return Promise.resolve();
  return lib || (lib = new Promise((ok, bad) => {
    const s = document.createElement('script'); s.src = LIB; s.async = true;
    s.onload = () => (window.Peer ? ok() : bad(new Error('lib')));
    s.onerror = () => { lib = null; s.remove(); bad(new Error('lib')); };
    document.head.appendChild(s);
  }));
}
const newCode = () => String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
export const cleanCode = s => String(s || '').replace(/\D/g, '').slice(0, 6);
export const showCode = c => (c && c.length === 6 ? c.slice(0, 3) + ' ' + c.slice(3) : c || '');
export const isOpen = () => [...links.values()].some(l => l.c.open);
export const count = () => links.size;
export const getRole = () => role;
export const getCode = () => code;

function startBeat() {
  if (beat) return;
  beat = setInterval(() => {
    const now = Date.now();
    for (const [pid, l] of links) { if (now - l.rx > SILENT) { drop(pid, l.c); continue; } try { l.c.send({ t: 'k' }); } catch (e) {} } // a side that went quiet counts as a drop
  }, BEAT);
}
function drop(pid, c) {
  const l = links.get(pid); if (!l || l.c !== c) return;
  links.delete(pid); try { c.close(); } catch (e) {}
  if (!links.size) { clearInterval(beat); beat = 0; }
  emit('lost', pid);
  if (role === 'guest') scheduleRetry();
}
function wire(c, pid) {
  c.on('open', () => {
    if (role === 'host') {
      // a new player is let in while there is room; a player coming back (the same id) always is, and replaces the old link
      if (!links.has(pid) && links.size >= MAX_GUESTS) { try { c.send({ t: 'full' }); } catch (e) {} setTimeout(() => { try { c.close(); } catch (e) {} }, 300); return; }
      const old = links.get(pid); if (old && old.c !== c) { try { old.c.close(); } catch (e) {} }
    } else { for (const [, l] of links) if (l.c !== c) { try { l.c.close(); } catch (e) {} } links.clear(); }
    links.set(pid, { c, rx: Date.now() }); clearTimeout(timer); clearTimeout(retryT); retryT = 0; startBeat(); emit('open', pid);
  });
  c.on('data', d => { const l = links.get(pid); if (!l || l.c !== c) return; l.rx = Date.now(); if (d && typeof d.t === 'string' && d.t !== 'k') emit('data', d, pid); });
  c.on('close', () => drop(pid, c));
  c.on('error', () => drop(pid, c));
}
function fail(why) { clearTimeout(timer); emit('error', why); leave(); }
const offlineErr = t => t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed';
function keepBroker(p) { p.on('disconnected', () => { if (peer === p && !p.destroyed) setTimeout(() => { try { if (peer === p && p.disconnected) p.reconnect(); } catch (e) {} }, 1500); }); }

// Host: register a 6-digit room code with the broker and wait for friends. The code is the host's id on the PeerJS
// server, and the server lets only one live peer hold an id, so two open rooms can never share a code: if the code is
// taken ('unavailable-id'), we pick a new one and try again. The code is freed when the host leaves.
export async function host(pid) {
  leave(); role = 'host'; myPid = pid; const me = role;
  emit('stage', 'lib');
  try { await loadLib(); } catch (e) { fail('offline'); return; }
  if (role !== me) return; // left while loading
  emit('stage', 'server');
  timer = setTimeout(() => { if (role === 'host' && !(peer && peer.open)) fail('timeout'); }, WAIT);
  const tryOpen = n => {
    if (n) emit('stage', 'retry'); // that code was taken: try another
    code = newCode();
    const p = peer = new window.Peer(PFX + code, OPTS);
    keepBroker(p);
    p.on('open', () => { clearTimeout(timer); emit('hosting', { code }); });
    p.on('connection', c => { const pid = String((c.metadata && c.metadata.pid) || '').slice(0, 40); if (!pid) { try { c.close(); } catch (e) {} return; } wire(c, pid); });
    p.on('error', e => {
      if (peer !== p) return;
      if (e.type === 'unavailable-id' && n < 5) { try { p.destroy(); } catch (x) {} tryOpen(n + 1); return; }
      if (code && !offlineErr(e.type) && e.type !== 'unavailable-id') return; // trouble with one connection: the room stays open
      if (isOpen()) return; // the game keeps going if only the broker drops; keepBroker reconnects it
      if (!p.open) fail(offlineErr(e.type) ? 'offline' : 'error');
    });
  };
  tryOpen(0);
}

// Guest: connect to the host's room code, and keep trying again after a drop.
export async function join(c, pid) {
  leave(); role = 'guest'; code = cleanCode(c); myPid = pid;
  if (code.length !== 6) { fail('badcode'); return; }
  emit('stage', 'lib');
  try { await loadLib(); } catch (e) { fail('offline'); return; }
  if (role !== 'guest') return; // left while loading
  emit('stage', 'server');
  const p = peer = new window.Peer(OPTS);
  keepBroker(p);
  p.on('open', () => { if (!isOpen()) emit('stage', 'peer'); connect(); });
  p.on('error', e => {
    if (peer !== p) return;
    if (retryT || isOpen()) { if (e.type === 'peer-unavailable' && !isOpen()) scheduleRetry(); return; } // already reconnecting
    fail(e.type === 'peer-unavailable' ? 'noroom' : offlineErr(e.type) ? 'offline' : 'error');
  });
  timer = setTimeout(() => { if (!isOpen() && role === 'guest' && !retryT) fail('timeout'); }, WAIT);
}
function connect() {
  if (!peer || peer.destroyed) return;
  if (pending && !pending.open) { try { pending.close(); } catch (e) {} } // drop the last attempt that never opened
  try { pending = peer.connect(PFX + code, { reliable: true, metadata: { pid: myPid } }); wire(pending, 'host'); } catch (e) {}
}
function scheduleRetry() {
  clearTimeout(retryT);
  retryT = setTimeout(() => {
    retryT = 0; if (role !== 'guest' || !peer || isOpen()) return;
    try { if (peer.disconnected) peer.reconnect(); } catch (e) {}
    connect(); scheduleRetry(); // keep trying until the game gives up (leave) or a connection opens
  }, RETRY);
}

export function testDrop() { for (const [, l] of links) { try { l.c.close(); } catch (e) {} } } // testing: cut the connections without a goodbye
// send: a guest talks to the host; the host talks to every guest, or (sendTo) to one, or to all but one (skip)
export function send(o, skip) { for (const [pid, l] of links) if (pid !== skip && l.c.open) { try { l.c.send(o); } catch (e) {} } }
export function sendTo(pid, o) { const l = links.get(pid); if (l && l.c.open) { try { l.c.send(o); } catch (e) {} } }
export function kick(pid) { const l = links.get(pid); if (!l) return; links.delete(pid); try { l.c.send({ t: 'bye' }); } catch (e) {} setTimeout(() => { try { l.c.close(); } catch (e) {} }, 150); }
export function leave() {
  clearTimeout(timer); clearTimeout(retryT); retryT = 0; clearInterval(beat); beat = 0;
  const ls = [...links.values()], p = peer; links.clear(); peer = null; role = null; code = null; pending = null;
  for (const l of ls) { try { l.c.send({ t: 'bye' }); } catch (e) {} setTimeout(() => { try { l.c.close(); } catch (e) {} }, 150); }
  if (p) setTimeout(() => { try { p.destroy(); } catch (e) {} }, 200);
}
// testing: what each link looks like (open, ms since it last spoke, bytes waiting to go), and the broker
export const dbg = () => ({ log: LOG.slice(), role, peer: !!peer && { open: peer.open, disc: peer.disconnected }, retry: !!retryT, links: [...links].map(([k, l]) => ({ k: k.slice(0, 6), open: l.c.open, quiet: Date.now() - l.rx, buf: l.c.dataChannel ? l.c.dataChannel.bufferedAmount : -1, ice: l.c.peerConnection ? l.c.peerConnection.iceConnectionState : '' })) });
