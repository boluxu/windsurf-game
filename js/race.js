/* 竞速：随机赛道，十二条帆板倒计时后一起冲线。对手和玩家用同一套航行物理，自己抢风换舷、绕标、摇帆 */
(function (G) {
'use strict';
const { Sim, waveAt, clamp, lerp, smooth, wrap, D } = G.WS, R = Math.random, O = { y: 0, sx: 0, sz: 0 }, hyp = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), jit = v => (R() - .5) * 2 * v, WD = 45 * D, U = [Math.sin(WD), -Math.cos(WD)], V = [Math.cos(WD), Math.sin(WD)];
const W = (c, u, r) => ({ x: c.x + U[0] * u + V[0] * r, z: c.z + U[1] * u + V[1] * r }), up = (a, b) => (b.x - a.x) * U[0] + (b.z - a.z) * U[1], ac = (a, b) => (b.x - a.x) * V[0] + (b.z - a.z) * V[1];
/* 赛道画在风的坐标里：u 朝上风，r 横着。最后一个点是终点 */
const KIND = [
  { n: '迎顺风赛', t: '迎风绕标，再顺风冲回来，跑两圈', s: [-98, 0], m: [[104, -12], [-66, 8], [104, -12]], f: [-98, 6] },
  { n: '三角赛', t: '一段迎风，两段横风和顺风', s: [-98, -20], m: [[104, -30], [18, 88], [-84, -56]], f: [-62, 84] },
  { n: '梯形赛', t: '迎风、横风、顺风，再横风冲线', s: [-98, -40], m: [[100, -52], [62, 74], [-84, 78]], f: [-92, -52] },
  { n: '障碍滑行', t: '全程横风，一个标接一个标换舷', s: [98, -86], m: [[84, 84], [34, -82], [-14, 84], [-62, -82]], f: [-98, 62], reach: 1 }
];
const FLEET = ['法国 12', '英国 7', '意大利 31', '西班牙 9', '新西兰 4', '日本 18', '中国 66', '希腊 22', '波兰 15', '荷兰 3', '巴西 11'];
const PAL = [['#1f6fe0', '#e23b3b', '#ffd23f'], ['#19b58a', '#23303a', '#ffffff'], ['#e2314f', '#1d2f52', '#8fe0ff'], ['#7a3fc4', '#efb71c', '#111820'], ['#f0c01c', '#c8352b', '#22405c']];
const cross = (a, b, p, q) => { const o = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x); return o(a, b, p) * o(a, b, q) < 0 && o(p, q, a) * o(p, q, b) < 0; };
/* 从 A 到 B 怎么走：顶风就拆成几段之字，正顺风也拆一折，别的直走 */
function leg(A, B, o) {
  o = o || {}; const du = up(A, B), dr = ac(A, B), an = Math.atan2(Math.abs(dr), du) / D; let t = an < 57 ? 55 : an > 158 && Math.abs(du) > 60 ? 150 : 0; if (!t) return [B]; const L = du / Math.cos(t * D), d = dr / Math.sin(t * D), a = Math.max(0, (L + d) / 2), b = Math.max(0, (L - d) / 2), k = o.k || Math.max(1, Math.ceil(Math.abs(du) / (t < 90 ? 105 : 240))), s = o.side || (R() < .5 ? 1 : -1), P = []; let p = A;
  for (let i = 0; i < k; i++) for (const q of [s, -s]) { const l = (q > 0 ? a : b) / k; if (l < 4) continue; const c = Math.cos(t * D) * l, e = Math.sin(t * D) * l * q; p = { x: p.x + U[0] * c + V[0] * e, z: p.z + U[1] * c + V[1] * e }; P.push(p); } if (!P.length) return [B]; P[P.length - 1] = B; return P;
}
class Race {
  constructor(scene, world, ui) {
    this.sc = scene; this.world = world; this.ui = ui; this.on = false; this.pool = null; this.g = new THREE.Group(); scene.add(this.g); this.g.visible = false;
    /* 水面上的航线：一条亮带，箭头往前跑 */
    this.N = 64; const g = new THREE.PlaneGeometry(1, 1, 2, this.N); this.rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: 2, uniforms: { uT: { value: 0 } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; uniform float uT; void main(){ float c=abs(vU.x-.5)*2.; float s=fract(vU.y*.22-uT*1.1+c*.32); float k=smoothstep(.5,.56,s)*smoothstep(.98,.92,s); float ed=smoothstep(.8,.9,c)*smoothstep(1.,.95,c); float a=(k*.75*smoothstep(.86,.74,c)+ed*.6+.1)*smoothstep(0.,6.,vU.y)*smoothstep(190.,130.,vU.y); gl_FragColor=vec4(mix(vec3(1.,.82,.22),vec3(1.,.97,.8),k),a); }' }); this.route = new THREE.Mesh(g, this.rm); this.route.frustumCulled = false; this.route.renderOrder = 2; this.g.add(this.route);
    const lm = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .85, depthWrite: false, side: 2, fog: false }); this.lines = ['#ffffff', '#ff5a36'].map(c => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 24, 1), lm(c)); m.frustumCulled = false; m.renderOrder = 2; this.g.add(m); return m; });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, 26, 12, 1, true).translate(0, 13, 0), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: .32, depthWrite: false, side: 2, fog: false })); this.g.add(this.beam); this.marks3 = []; this.gates3 = [];
  }
  /* 充气标：带编号的大圆柱 */
  mark(txt, col, k) { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 512, 256); x.fillStyle = '#fff'; x.fillRect(0, 0, 512, 26); x.fillRect(0, 230, 512, 26); x.font = '900 150px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; for (const p of [64, 192, 320, 448]) x.fillText(txt, p, 134, 120); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ map: t, roughness: .45, emissive: '#fff', emissiveMap: t, emissiveIntensity: .25 }); const b = new THREE.Mesh(new THREE.CylinderGeometry(.95, 1.1, 2.5, 22, 1).translate(0, 1.05, 0), m), d = new THREE.Mesh(new THREE.SphereGeometry(.95, 20, 8, 0, 7, 0, 1.57).scale(1, .35, 1).translate(0, 2.3, 0), new THREE.MeshStandardMaterial({ color: col, roughness: .45 })); g.add(b, d); g.traverse(o => { o.layers.enable(1); o.castShadow = true; }); g.scale.setScalar(k || 1); this.g.add(g); return g; }
  fleet() { if (this.pool) return; this.pool = FLEET.map((n, i) => { const p = PAL[i % PAL.length], r = new G.Rider(this.sc, { lo: 1, pal: { a: p[0], b: p[1], c: p[2], shirt: p[1], pants: '#1d2a33', skin: ['#ffffff', '#c98f6a', '#8a5a3c'][i % 3] } }); r.root.traverse(o => { o.castShadow = false; if (o !== r.rig.sail) o.layers.disable(1); }); r.mesh.layers.disable(1); r.eyes.layers.disable(1); r.show(false); return { n, r, c: p[0] }; }); }
  /* 挑一块开阔的水面，摆下随机赛道 */
  plan() {
    let K = KIND.filter(k => k !== this.K); K = this.K = this.force != null ? KIND[this.force] : K[Math.floor(R() * K.length)]; const mir = R() < .5 ? 1 : -1;
    for (const sc of [1, .94, .86, .78, .7]) for (let i = 0; i < 90; i++) {
      const c = { x: -60 + R() * 1620, z: -1400 + R() * 2400 }, hu = 130 * sc, hr = 118 * sc; if (Math.max(Math.abs(c.x - 700) / 1180, Math.abs(c.z + 230) / 1520) > .84) continue; let ok = true; for (let a = -hu; a <= hu && ok; a += 15) for (let b = -hr; b <= hr && ok; b += 15) { const p = W(c, a, b); if (G.landAt(p.x, p.z) > -1.8) ok = false; } if (!ok) continue; if (G.SOLIDS.some(o => { const a = up(c, o), b = ac(c, o); return Math.abs(a) < hu + o.r && Math.abs(b) < hr + o.r; })) continue;
      const k = sc * (.9 + R() * .1), pt = (q, j) => W(c, q[0] * k + jit(j), q[1] * k * mir + jit(j)); this.c = c; this.k = k; this.S = pt(K.s, 3); this.M = K.m.map(q => pt(q, 8)); if (K === KIND[0]) this.M[2] = Object.assign({}, this.M[0]); this.F = pt(K.f, 5); this.build(K, mir); return;
    }
    this.K = null; this.force = this.force == null ? null : this.force; this.plan();
  }
  build(K, mir) {
    const M = this.M, n = M.length, dir = (a, b) => { const l = hyp(a, b) || 1; return [(b.x - a.x) / l, (b.z - a.z) / l]; };
    /* 每个标：外侧那条射线要穿过去才算绕过；turn = 1 标在右手边 */
    M.forEach((m, i) => { const A = i ? M[i - 1] : this.S, B = i < n - 1 ? M[i + 1] : this.F, a = dir(A, m), b = dir(m, B), cr = a[0] * b[1] - a[1] * b[0], dt = a[0] * b[0] + a[1] * b[1]; m.turn = dt < -.93 ? -mir : Math.sign(cr) || 1; let ox = a[0] - b[0], oz = a[1] - b[1]; const l = Math.hypot(ox, oz) || 1; m.o = [ox / l, oz / l]; m.a = a; m.b = b; m.i = i; });
    const f = dir(M[n - 1], this.F); this.F.d = f; const sd = K.reach ? dir(this.S, M[0]) : U; this.S.d = sd; const ln = (p, d, w) => ({ a: { x: p.x - d[1] * w, z: p.z + d[0] * w }, b: { x: p.x + d[1] * w, z: p.z - d[0] * w } }); this.SL = ln(this.S, sd, K.reach ? 34 : 42); this.FL = ln(this.F, f, 20); this.side0 = K.reach ? 0 : -mir;
    for (const o of this.marks3.concat(this.gates3)) this.g.remove(o); const seen = []; this.marks3 = M.map((m, i) => { const q = seen.find(s => hyp(s.m, m) < 1); if (q) return q.o; const o = this.mark(String(i + 1), '#ff6a1c'); seen.push({ m, o }); return o; }); this.gates3 = [[this.SL, '起', '#1f6fe0'], [this.FL, '终', '#d8283a']].flatMap(([l, t, c]) => [l.a, l.b].map(p => { const o = this.mark(t, c, .72); o.userData.p = p; return o; }));
    this.solids = M.map(m => ({ x: m.x, z: m.z, r: 1.1, h: .5 })).concat([this.SL.a, this.SL.b, this.FL.a, this.FL.b].map(p => ({ x: p.x, z: p.z, r: .8, h: .5 }))); this.plan0 = this.path(this.S, 0, { side: this.side0 }); this.len = this.plan0.reduce((s, p, i, a) => s + (i ? hyp(p, a[i - 1]) : 0), 0);
  }
  /* 从某处开始、绕完剩下的标、冲过终点的整条路 */
  path(from, k, o) {
    o = o || {}; const P = [], r = 6.5 + (o.w || 0); let p = from, first = true; for (let i = k; i < this.M.length; i++) { const m = this.M[i], q = (d, l) => ({ x: m.x + d[1] * m.turn * l, z: m.z - d[0] * m.turn * l }), e = q(m.a, r), x = q(m.b, r), t = { x: m.x + m.o[0] * r, z: m.z + m.o[1] * r, m: i + 1 }; P.push(...leg(p, e, first ? { side: o.side, k: o.k } : { k: o.k2 })); P.push(t, x); p = x; first = false; }
    const f = { x: this.F.x - this.F.d[1] * (o.f || 0), z: this.F.z + this.F.d[0] * (o.f || 0) }; P.push(...leg(p, f, first ? { side: o.side } : {})); P[P.length - 1].m = this.M.length + 1; P.push({ x: f.x + this.F.d[0] * 45, z: f.z + this.F.d[1] * 45 }); return P;
  }
  /* 出发位置：线后一字排开 */
  spots() { const d = this.S.d, n = FLEET.length + 1, gap = this.K.reach ? 5.4 : 6.2, q = this.plan0[0], h = this.K.reach ? Math.atan2(d[0], -d[1]) : Math.atan2(q.x - this.S.x, -(q.z - this.S.z)), sh = this.K.reach ? 0 : 16; return Array.from({ length: n }, (_, i) => { const e = (i - (n - 1) / 2) * gap; return { x: this.S.x - d[0] * 18 - d[1] * e - Math.sin(h) * sh * .4, z: this.S.z - d[1] * 18 + d[0] * e + Math.cos(h) * sh * .4, h: h / D }; }); }
  prep() { this.fleet(); this.plan(); this.sp = this.spots(); this.me = 3 + Math.floor(R() * 6); return this.sp[this.me]; }
  begin(s) {
    this.on = true; this.g.visible = true; this.s = s; s.solids = G.SOLIDS.concat(this.solids); this.t = -10; this.cd = 99; this.early = 0; this.k = 0; this.done = 0; this.res = []; this.fin = null; this.rT = 0; this.fr = 0; this.px = { x: s.x, z: s.z }; this.dirt = 0; this.near = 99; const sk = FLEET.map((_, i) => lerp(.94, .77, i / 10)).sort(() => R() - .5); let j = 0;
    this.B = this.pool.map((b, i) => { if (j === this.me) j++; const q = this.sp[j++], r = new Sim({ depth: s.depth, x: q.x, z: q.z, h: q.h, wd: s.wd / D, wind: s.windKn, gusty: s.gusty }); r.waves = s.waves; r.t = s.t; r.arcInit(); r.solids = this.solids; r.sd = Math.sign(wrap(s.wd - r.h)) || 1; r.base = s.sm * sk[i]; r.sm = r.base; r.turnK = 1.25; r.area = s.area; r.stF = .6; r.ph = R() * 9; const go = this.K.reach ? 18 : 30; b.s = r; b.k = 0; b.fin = 0; b.go = -(go / 6.1 + 1.5) + .25 + R() * 1.3; b.P = this.path(r, 0, { side: this.side0, k: 1 + Math.floor(R() * 2.6), k2: 1 + Math.floor(R() * 2.4), w: R() * 5, f: jit(13) }); b.j = 0; b.pd = 1 + R(); b.act = 0; b.q = null; b.r.root.position.set(q.x, 0, q.z); b.r.show(true); b.dt = 0; b.first = true; b.r.y = 0; return b; }); this.reroute();
  }
  stop() { if (!this.on) return; this.on = false; this.g.visible = false; for (const b of this.pool) b.r.show(false); }
  /* 玩家的航线：偏了就从现在的位置重新画 */
  reroute() { const s = this.s, m = this.M[this.k], d = m && hyp(s, m); let P = this.path(s, this.k, { side: this.t < 0 ? this.side0 : -Math.sign(wrap(s.wa - s.h)) || 1 }); if (this.t < 0) P = this.path(this.S, 0, { side: this.side0 }); const L = [{ x: this.t < 0 ? this.S.x : s.x, z: this.t < 0 ? this.S.z : s.z }]; for (const p of P) { const a = L[L.length - 1], l = hyp(a, p), n = Math.max(1, Math.round(l / 3)); for (let i = 1; i <= n; i++) L.push({ x: lerp(a.x, p.x, i / n), z: lerp(a.z, p.z, i / n) }); } for (let e = 0; e < 3; e++) for (let i = 1; i < L.length - 1; i++) { L[i].x = (L[i - 1].x + L[i].x * 2 + L[i + 1].x) / 4; L[i].z = (L[i - 1].z + L[i].z * 2 + L[i + 1].z) / 4; } this.L = L; this.li = 0; this.rT = 1.6; }
  follow(s) { let b = 1e9, bi = this.li; for (let i = this.li; i < Math.min(this.L.length, this.li + 14); i++) { const d = hyp(this.L[i], s); if (d < b) { b = d; bi = i; } } this.li = bi; return b; }
  ribbon(s) { const p = this.route.geometry.attributes.position, uv = this.route.geometry.attributes.uv, L = this.L, N = this.N, w = 1.5; for (let j = 0, i = 0; j <= N; j++) { const a = L[Math.min(L.length - 1, this.li + j)], b = L[Math.min(L.length - 1, this.li + j + 1)], c = L[Math.max(0, Math.min(L.length - 1, this.li + j) - 1)], dx = b.x - c.x, dz = b.z - c.z, l = Math.hypot(dx, dz) || 1; for (let q = 0; q < 3; q++, i++) { const e = (q - 1) * w, x = a.x - dz / l * e, z = a.z + dx / l * e; p.setXYZ(i, x, waveAt(s.waves, x, z, s.t, O).y + .17, z); uv.setXY(i, q / 2, j * 3); } } p.needsUpdate = uv.needsUpdate = true; this.rm.uniforms.uT.value = s.t; }
  line(m, l, s) { const p = m.geometry.attributes.position, dx = l.b.x - l.a.x, dz = l.b.z - l.a.z, n = Math.hypot(dx, dz); for (let i = 0; i < p.count; i++) { const u = (i % 25) / 24, e = i > 24 ? .3 : -.3, x = l.a.x + dx * u - dz / n * e, z = l.a.z + dz * u + dx / n * e; p.setXYZ(i, x, waveAt(s.waves, x, z, s.t, O).y + .16, z); } p.needsUpdate = true; }
  /* 还差多远：名次用。没绕的标越多越靠后 */
  left(q, k) { const T = i => i < this.M.length ? this.M[i] : this.F, cost = (a, b) => { const u = up(a, b), d = hyp(a, b), A = Math.acos(clamp(u / (d || 1), -1, 1)) / D; return A < 55 ? u / .5736 * 1 : d; }; let v = 0, p = q; for (let i = k; i <= this.M.length; i++) { v += cost(p, T(i)); p = T(i); } return v; }
  get rank() { if (this.done) return this.done; const v = this.left(this.s, this.k); return 1 + this.B.filter(b => b.fin || b.lf < v).length; }
  /* 对手怎么开：盯着自己路线上的下一个点；直线顶风就贴着风走，能直达了再换舷 */
  drive(b, dt, me) {
    const s = b.s, i = { arc: 1, turn: 0, hold: true, sx: null, ry: 0 }; if (this.t < b.go) { i.hold = false; return i; } if (b.j >= b.P.length) { i.hold = false; i.turn = 0; return i; }
    /* 绕标和玩家一个标准：真的从外侧穿过去才算；切了弯就回头重绕 */
    const at = { x: s.x, z: s.z }, m0 = this.M[b.k]; if (m0 && b.q && cross(m0, { x: m0.x + m0.o[0] * 70, z: m0.z + m0.o[1] * 70 }, b.q, at)) { b.k++; while (b.j < b.P.length && b.P[b.j].m !== b.k) b.j++; b.j++; } b.q = at;
    let p = b.P[b.j]; const pass = () => { const d = hyp(p, s); if (d < 4.5) return true; if (d > 26) return false; const q = b.j ? b.P[b.j - 1] : null, a = q ? [p.x - q.x, p.z - q.z] : [p.x - s.x, p.z - s.z]; return (s.x - p.x) * a[0] + (s.z - p.z) * a[1] > 0; }; for (let g = 0; g < 4 && p && pass(); g++) { if (p.m && p.m <= this.M.length) { if (hyp(p, s) < 14) break; b.P = this.path(s, b.k, { k: 1 }); b.j = 0; p = b.P[0]; break; } if (p.m && !b.fin) { b.fin = this.t; this.res.push(b); } b.j++; p = b.P[b.j]; } if (!p) return i;
    const to = Math.atan2(p.x - s.x, -(p.z - s.z)), off = wrap(to - s.wa); let want = to; if (Math.abs(off) < 50 * D) { const sd = -s.sd; want = s.wa + sd * 54 * D; if (off * sd < 0 && Math.abs(off) > 46 * D) want = s.wa - sd * 54 * D; } else if (Math.abs(off) < 54 * D) want = s.wa + Math.sign(off) * 54 * D;
    /* 别撞上前面的船 */
    for (const q of me) { if (q === s) continue; const dx = q.x - s.x, dz = q.z - s.z, d = Math.hypot(dx, dz); if (d < 7.5 && d > .1) { const e = wrap(Math.atan2(dx, -dz) - s.h); if (Math.abs(e) < 1 && s.sp > q.sp - .5) want -= (Math.sign(e) || 1) * .3 * (1 - d / 7.5); } }
    const er = wrap(want - s.h); i.turn = clamp(er * 2.4, -1, 1); const m = s.mv; if (m) { i.turn = m.k === 'tack' ? s.sd : -s.sd; const c = s.cue; if (c && c.ok) { b.act += dt; if (b.act > .12 + .2 * (1 - s.base)) { b.act = 0; if (c.w === 'let') i.hold = false; else i[c.w] = true; } } else b.act = 0; if (m.k === 'gybe' && m.s === 1 && s.as >= 167) i.hold = false; }
    if (s.canG && !m && Math.abs(er) < .3 && (b.hk = (b.hk || 0) + dt) > 1.2) { i.hookOn = true; b.hk = 0; } if ((b.pd -= dt) <= 0) { b.pd = s.sp < 5.5 && s.stam > .3 ? .6 + R() * .25 : 2.5 + R() * 4; if (!m && !s.gl) i.pump = true; } return i;
  }
  update(dt, s) {
    const t0 = this.t; this.t += dt; this.fr++; const T = this.t, ui = this.ui;
    if (T < 0) { const c = Math.ceil(-T); if (c !== this.cd) { this.cd = c; ui.count(c); } } else if (t0 < 0) { this.cd = 0; ui.gun(); if (this.early) { this.pen = 4; ui.early(); } this.reroute(); }
    /* 玩家：抢航、绕标、冲线 */
    const a = this.px, b = { x: s.x, z: s.z }; if (T < 0) { const over = (s.x - this.S.x) * this.S.d[0] + (s.z - this.S.z) * this.S.d[1] > .5; if (over !== !!this.early) { this.early = over ? 1 : 0; if (over) ui.warn(); } } this.pen = Math.max(0, (this.pen || 0) - dt);
    if (T >= 0 && !this.done) { const m = this.M[this.k]; if (m) { const e = { x: m.x + m.o[0] * 70, z: m.z + m.o[1] * 70 }, d = hyp(s, m); if (cross(m, e, a, b)) { this.k++; this.near = 99; this.reroute(); ui.mark(this.k, this.M.length); } else { this.near = Math.min(this.near, d); if (this.near < 11 && d > this.near + 22) { this.near = 99; ui.missed(m); this.reroute(); } } } else if (cross(this.FL.a, this.FL.b, a, b)) { this.done = 1 + this.B.filter(q => q.fin).length; this.fin = T; this.res.push({ me: 1, fin: T }); ui.finish(this.done, T); } }
    this.px = b;
    /* 对手 */
    const all = this.B.map(q => q.s).concat(s), mv = this.done ? 0 : this.left(s, this.k), n = Math.max(1, Math.round(dt / .025)), h = dt / n;
    for (const q of this.B) { const r = q.s; q.lf = q.fin ? 0 : this.left(r, q.k); if (T > 6 && !this.done && !q.fin) r.sm = r.base * (1 + clamp((q.lf - mv) / 900, -.05, .05)); r.rushK = 1; const i = this.drive(q, dt, all); for (let e = 0; e < n; e++) { r.step(h, i); i.up = i.down = i.pump = i.hookOn = false; } r.t = s.t; r.ev.length = 0; }
    /* 碰到一起互相推开；别人帆后面的风是乱的 */
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const p = all[i], q = all[j], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d > 2.3 || d < .01) continue; const e = (2.3 - d) / d * Math.min(.5, dt * 5); p.x -= dx * e; p.z -= dz * e; q.x += dx * e; q.z += dz * e; if (q === s && !(this.bT > T)) { this.bT = T + 2; s.sp *= .9; ui.bump(); } }
    let dirt = 0; const wx = -Math.sin(s.wa), wz = Math.cos(s.wa); if (!this.done) for (const q of this.B) { const dx = s.x - q.s.x, dz = s.z - q.s.z, f = dx * wx + dz * wz, e = Math.abs(dx * -wz + dz * wx); if (f > 1.5 && f < 15 && e < 1.5 + f * .16) dirt = Math.max(dirt, smooth(15, 5, f)); } this.dirt += (dirt - this.dirt) * Math.min(1, dt * 2.5); s.calmK = 1 - .13 * this.dirt; s.slowK = this.pen > 0 ? .4 : 1; if (this.dirt > .5 && !this.told) { this.told = 1; ui.dirty(); } s.rushK = s.hopK = 1;
    /* 画面 */
    const cx = s.x, cz = s.z; this.B.forEach((q, i) => { q.d = hyp(q.s, s); q.dt += dt; const e = q.d < 55 ? 1 : q.d < 110 ? 2 : 3; if ((this.fr + i) % e && !q.first) return; q.first = false; q.r.update(Math.min(.06, q.dt), q.s, 0); q.dt = 0; if (q.d < 60 && q.s.sp > 4 && R() < .5) ui.spray(q.s, q.r.y); });
    if (T > 0 && !this.done) { this.rT -= dt; const d = this.follow(s); if (d > 13 && this.rT <= 0) this.reroute(); } this.ribbon(s); this.route.visible = !this.done; this.line(this.lines[0], this.SL, s); this.line(this.lines[1], this.FL, s); this.lines[0].visible = T < 25;
    this.M.forEach((m, i) => { const o = this.marks3[i]; waveAt(s.waves, m.x, m.z, s.t, O); o.position.set(m.x, O.y, m.z); o.rotation.set(O.sz * .5, .3 * Math.sin(s.t * .3 + i), -O.sx * .5); }); for (const o of this.gates3) { const p = o.userData.p; waveAt(s.waves, p.x, p.z, s.t, O); o.position.set(p.x, O.y, p.z); } const nx = this.M[this.k] || this.F; this.beam.visible = !this.done && hyp(nx, s) > 14; this.beam.position.set(nx.x, 0, nx.z);
    this.wk = this.B.slice().sort((a, b) => a.d - b.d).slice(0, 4).map(q => q.s);
  }
  goal(s) { if (this.done) return null; if (this.t < 0) return { x: this.S.x, z: this.S.z, t: '起航线', near: 1 }; const m = this.M[this.k]; if (!m) return { x: this.F.x, z: this.F.z, t: '冲向终点', near: 1 }; return { x: m.x + m.o[0] * 4, z: m.z + m.o[1] * 4, t: `${this.k + 1} 号标留${m.turn > 0 ? '右' : '左'}手边`, near: 1 }; }
  /* 成绩表 */
  table() { const L = this.res.map(b => ({ n: b.me ? '你' : b.n, me: b.me, t: b.fin, c: b.c })), rest = this.B.filter(b => !b.fin).sort((a, b) => a.lf - b.lf).map(b => ({ n: b.n, c: b.c })); return L.concat(rest); }
  /* 地图上画赛道：P 把世界坐标变成画布坐标 */
  draw(g, P, k) { const li = (L, c, w, d) => { g.strokeStyle = c; g.lineWidth = w; g.setLineDash(d || []); g.beginPath(); L.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...P(p.x, p.z))); g.stroke(); g.setLineDash([]); }; g.lineJoin = 'round'; li([this.S].concat(this.plan0.slice(0, -1)), 'rgba(6,38,54,.55)', 9 * k); li([this.S].concat(this.plan0.slice(0, -1)), '#ffd23f', 4.5 * k); li([this.SL.a, this.SL.b], '#fff', 6 * k); li([this.FL.a, this.FL.b], '#ff5a36', 6 * k); g.textAlign = 'center'; g.textBaseline = 'middle'; this.M.forEach((m, i) => { if (this.K === KIND[0] && i === 2) return; const [x, y] = P(m.x, m.z), on = i === this.k || this.K === KIND[0] && i === 0 && this.k === 2; g.fillStyle = on ? '#ff5a36' : '#0a3a50'; g.strokeStyle = '#fff'; g.lineWidth = 3 * k; g.beginPath(); g.arc(x, y, 13 * k, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.font = `700 ${17 * k}px sans-serif`; g.fillText(i + 1, x, y + k); }); g.textBaseline = 'alphabetic'; for (const b of this.B) { const [x, y] = P(b.s.x, b.s.z); g.fillStyle = b.c; g.strokeStyle = '#fff'; g.lineWidth = 2 * k; g.beginPath(); g.arc(x, y, 6 * k, 0, 7); g.fill(); g.stroke(); } }
}
G.Race = Race; G.RACES = KIND;
})(window);
