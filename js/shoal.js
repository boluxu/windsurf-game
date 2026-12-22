/* 海里的鱼：在前方跃出水面，追上去碰到就算抓住，记进图鉴。越稀有游得越快，还会急转躲人 */
(function (G) {
'use strict';
const { waveAt, clamp, lerp, smooth, wrap, D } = G.WS, R = Math.random, O = { y: 0, sx: 0, sz: 0 }, hyp = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), GR = 7.5;
const free = (x, z, m) => G.landAt(x, z) < -1.4 && !G.SOLIDS.some(o => Math.abs(o.x - x) < o.r + m && Math.hypot(o.x - x, o.z - z) < o.r + m);
const GANG = { sardine: 6, mackerel: 4, flying: 4, mullet: 2, clown: 2, idol: 2 }, ODDS = [52, 30, 14, 4];
class Shoal {
  constructor(scene, ui) { this.ui = ui; this.sc = scene; this.pool = {}; this.fly = []; this.L = []; this.rg = new THREE.RingGeometry(.82, 1, 40).rotateX(-Math.PI / 2); this.rm = G.RARE.map(r => new THREE.MeshBasicMaterial({ color: r[1], transparent: true, opacity: .7, depthWrite: false, side: 2, fog: false })); this.rings = []; for (const id of ['sardine', 'flying', 'mola', 'manta', 'oar', 'white']) this.back(this.take(G.FISH.find(f => f.id === id))); /* 先编译好，出场时不卡 */ this.t = 0; this.reset(); }
  take(sp) { const p = this.pool[sp.id] || (this.pool[sp.id] = []); let m = p.pop(); if (!m) { m = G.fishMesh(sp); m.sp = sp; this.sc.add(m); } m.visible = true; return m; }
  back(m) { m.visible = false; this.pool[m.sp.id].push(m); }
  ring() { let r = this.rings.find(q => !q.visible); if (!r) { r = new THREE.Mesh(this.rg, this.rm[0]); r.renderOrder = 3; this.sc.add(r); this.rings.push(r); } r.visible = true; return r; }
  drop(f) { f.m.forEach(q => this.back(q.o)); f.ring.visible = false; f.dead = 1; }
  reset() { this.L.forEach(f => this.drop(f)); this.fly.forEach(q => this.back(q.o)); this.L = []; this.fly = []; this.next = 2.5; this.tg = null; }
  /* 先定稀有度，再挑鱼种：在它常出没的水域机会大得多，没抓过的机会也大一些 */
  pick(s) {
    const zn = G.ZONES.filter(z => Math.hypot(z.x - s.x, z.z - s.z) < z.r + 90).map(z => z.id), dex = this.ui.dex(), W = f => (f.z.some(z => zn.includes(z)) ? 7 : f.r === 3 ? .35 : 1) * (dex[f.id] ? 1 : 1.8) * (this.last === f.id ? .25 : 1), roll = (a, w) => { let t = 0; for (const x of a) t += w(x); t *= R(); for (const x of a) if ((t -= w(x)) <= 0) return x; return a[0]; };
    const r = roll([0, 1, 2, 3], i => ODDS[i] * (G.FISH.some(f => f.r === i && !dex[f.id]) ? 1.3 : 1)); return roll(G.FISH.filter(f => f.r === r), W);
  }
  okH(s, h) { const A = Math.abs(wrap(s.wa - h)) / D; return A > 57 && A < 160; }
  spawn(s, id) {
    const sp = id ? G.FISH.find(f => f.id === id) : this.pick(s); let q = null; for (let i = 0; i < 30 && !q; i++) { const a = s.crs + (R() - .5) * 1.25, d = 30 + R() * 28, x = s.x + Math.sin(a) * d, z = s.z - Math.cos(a) * d; if (Math.abs(wrap(s.wa - a)) > 52 * D && free(x, z, 2 + sp.L * .4)) q = { x, z, a }; } if (!q) return null;
    let h = q.a + (R() - .5) * 1.1; if (!this.okH(s, h)) h = q.a; const u = Math.pow(R(), 1.6), cm = Math.round(lerp(sp.cm[0], sp.cm[1], u)), k = (sp.L < 1.1 ? 2.5 : sp.L < 1.5 ? 2.1 : sp.L < 3 ? 1.45 : 1.15) * lerp(.88, 1.14, u) / (sp.hy > .5 && !sp.flat ? 1.1 : 1), n = GANG[sp.id] || 1, f = { sp, cm, k, x: q.x, z: q.z, h, t: 0, T: [26, 28, 40, 52][sp.r], v: 0, dg: Math.max(0, sp.r - 1), cd: 0, seed: R() * 9, m: [], ring: this.ring() };
    for (let i = 0; i < n; i++) { const o = this.take(sp); o.scale.setScalar(sp.L * k); f.m.push({ o, ox: i ? (R() - .5) * 5 : 0, oz: i ? (R() - .5) * 6 : 0, w: i ? -R() * 1.1 : 0, up: false, H: 0, y: 0 }); } f.ring.material = this.rm[sp.r]; this.L.push(f); this.last = sp.id; this.ui.seen(sp, !this.ui.dex()[sp.id]); return f;
  }
  /* 现在最值得追的那条：没抓过的优先，其次稀有，再其次近 */
  goal(s) {
    const dex = this.ui.dex(), v = f => (dex[f.sp.id] ? 0 : 40) + f.sp.r * 22 - hyp(f, s) * .55 + (f === this.tg ? 12 : 0); let b = null; for (const f of this.L) if (hyp(f, s) < 105 && (!b || v(f) > v(b))) b = f; this.tg = b; if (!b) return null; const nw = !dex[b.sp.id]; return { x: b.x, z: b.z, t: nw ? '没见过的鱼' : b.sp.s || b.sp.n, r: b.sp.r, near: 1, nw };
  }
  show(v) { if (!v) this.reset(); }
  update(dt, s) {
    this.t += dt; G.fishTime.value = this.t; const wy = (x, z) => waveAt(s.waves, x, z, s.t, O).y;
    if ((this.next -= dt) <= 0) { this.next = 1; if (s.sp > 1.2 && this.L.length < 3) { const f = this.spawn(s); if (f) this.next = 2.6 + R() * 3.4; } }
    for (const f of this.L) {
      const sp = f.sp, r = sp.r, d = hyp(f, s); f.t += dt; f.cd -= dt;
      /* 游动：比板慢一截，越游越累；快被追上时，稀有的会急转一下 */
      const base = clamp(s.sp * [.36, .46, .54, .58][r], 1.6, [3.6, 4.6, 5.6, 6][r]) * lerp(1, .55, smooth(8, f.T * .8, f.t)); if (f.dg > 0 && f.cd <= 0 && d < 9) { f.dg--; f.cd = 4.5; f.v = 4.2; f.side = Math.sin(Math.atan2(s.x - f.x, -(s.z - f.z)) - f.h) > 0 ? -1 : 1; if (!this.okH(s, f.h + f.side)) f.side *= -1; this.ui.splash(f.x, wy(f.x, f.z), f.z, 26, 2.4); } f.v *= Math.exp(-dt * 1.7);
      let tn = Math.sin(f.t * .9 + f.seed) * (.22 + r * .1) + (f.v > 1 ? f.side * 1.5 : 0); const pr = a => { for (let e = 4; e <= 16; e += 4) if (!free(f.x + Math.sin(f.h + a) * e, f.z - Math.cos(f.h + a) * e, 1.5 + sp.L * .3)) return e; return 99; }; if (pr(0) < 99) tn = pr(.6) >= pr(-.6) ? 2.4 : -2.4; else if (!this.okH(s, f.h)) { const e = wrap(s.wa - f.h); tn = Math.sign(e) * (Math.abs(e) > 1.6 ? 1.1 : -1.1); }
      f.h = wrap(f.h + tn * dt); const v = base + f.v, nx = f.x + Math.sin(f.h) * v * dt, nz = f.z - Math.cos(f.h) * v * dt; if (free(nx, nz, 1)) { f.x = nx; f.z = nz; }
      const S = Math.sin(f.h), C = -Math.cos(f.h), len = sp.L * f.k; let hit = null, air = false;
      for (const q of f.m) {
        const o = q.o, x = f.x + S * q.oz - C * q.ox, z = f.z + C * q.oz + S * q.ox, y0 = wy(x, z); q.w += dt;
        if (!q.up && q.w > 0) { q.up = true; q.w = 0; q.H = sp.glide ? 1 + R() * .4 : (sp.id === 'oar' ? 1.1 : clamp(.9 + len * .42, 1.2, 2.7)) * (.85 + R() * .3); q.A = sp.glide ? 2.6 : 2 * Math.sqrt(2 * (q.H + .5) / GR); q.rl = sp.id === 'mola' ? 1.1 : sp.flat ? (R() - .5) * .8 : (R() - .5) * .9; this.ui.splash(x, y0, z, 8 + len * 9 | 0, 1.3 + len * .35); if (d < 45 && q === f.m[0]) this.ui.plop(len, d); }
        let y, p; if (q.up) { const u = q.w / q.A; if (u >= 1) { q.up = false; q.w = -(1 + R() * 1.3 + r * .15); this.ui.splash(x, y0, z, 14 + len * 14 | 0, 1.5 + len * .5); } y = sp.glide ? -.4 + (q.H + .4) * Math.min(1, smooth(0, .16, u) * smooth(1, .8, u)) : -.5 + (q.H + .5) * 4 * u * (1 - u); p = sp.glide ? lerp(.45, -.35, u) : Math.atan((q.H + .5) * 4 * (1 - 2 * u) / q.A / Math.max(3.2, v)) * .95; air = air || y > .1; o.rotation.set(p, -f.h, q.rl * Math.sin(u * Math.PI), 'YXZ'); } else { y = -1.1 - len * .3; o.rotation.set(0, -f.h, 0, 'YXZ'); }
        q.y = y; o.position.set(x, y0 + y, z); o.visible = q.up || y > -1; if (Math.hypot(x - s.x, z - s.z) < 1.7 + len * .34 && Math.max(0, y) - s.alt < 2.5 && s.alt < Math.max(0, y) + 1.5) hit = q;
      }
      /* 水面上的一圈水纹：鱼在水下时看它追 */
      const g = f.ring, ph = (this.t * .9 + f.seed) % 1; g.position.set(f.x, wy(f.x, f.z) + .16, f.z); g.scale.setScalar((1 + len * .3) * (.75 + ph * .55) * smooth(0, .6, f.t)); g.visible = true; if (!air && R() < dt * 5) this.ui.splash(f.x, wy(f.x, f.z), f.z, 3, .8);
      if (hit) { this.ui.splash(f.x, wy(f.x, f.z), f.z, 40, 3); f.m.splice(f.m.indexOf(hit), 1); this.fly.push({ o: hit.o, t: 0, x: hit.o.position.x, y: hit.o.position.y, z: hit.o.position.z, k: len }); this.drop(f); this.ui.got(sp, f.cm); this.next = Math.max(this.next, 1.6); continue; }
      const dx = f.x - s.x, dz = f.z - s.z; if (f.t > f.T || d > 125 || d > (r > 1 ? 65 : 42) && dx * s.f[0] + dz * s.f[1] < 0) { if (f.t > f.T && d < 40 && r > 1) this.ui.lost(sp); this.drop(f); }
    }
    if (this.L.some(f => f.dead)) this.L = this.L.filter(f => !f.dead);
    /* 抓到的那条跃起来，落进怀里 */
    for (const q of this.fly) { q.t += dt / .55; const u = Math.min(1, q.t); q.o.position.set(lerp(q.x, s.x, u), lerp(q.y, s.w.y + s.alt + 1.3, u) + Math.sin(u * Math.PI) * 1.5, lerp(q.z, s.z, u)); q.o.rotation.x += dt * 7; q.o.scale.setScalar(Math.max(.02, q.k * (1 - smooth(.45, 1, u)))); if (u >= 1) this.back(q.o); } this.fly = this.fly.filter(q => q.t < 1);
  }
}
G.Shoal = Shoal;
})(window);
