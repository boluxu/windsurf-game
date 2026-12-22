/* 帆板物理核心：不依赖画面，可在 node 里单独测试。
   坐标：x 向东，z 向南，航向 h 按罗盘（0=北，顺时针）。单位 米/秒/牛。
   sd = 水手站的一侧：+1 右舷，-1 左舷（正常情况下就是上风侧）。
   as = 风相对船头的夹角，按水手那侧为正：0 顶风，90 横风，180 正顺风。 */
(function (G) {
'use strict';
const PI = Math.PI, D = PI / 180, KN = 1.94384;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const wrap = a => { a = (a + PI) % (2 * PI); if (a < 0) a += 2 * PI; return a - PI; };
const wrapB = d => { d = d % 360; if (d < -90) d += 360; if (d >= 270) d -= 360; return d; };

/* ---------- 可平铺噪声：阵风场，CPU 和着色器共用同一份数据 ---------- */
function makeNoise(n, seed) {
  let s = seed || 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out = new Float32Array(n * n);
  let amp = 1, tot = 0;
  for (let f = 4; f <= 32; f *= 2) {
    const g = new Float32Array(f * f); for (let i = 0; i < g.length; i++) g[i] = rnd();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = x / n * f, fy = y / n * f, x0 = fx | 0, y0 = fy | 0;
      let tx = fx - x0, ty = fy - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const x1 = (x0 + 1) % f, y1 = (y0 + 1) % f;
      out[y * n + x] += amp * lerp(lerp(g[y0 * f + x0], g[y0 * f + x1], tx), lerp(g[y1 * f + x0], g[y1 * f + x1], tx), ty);
    }
    tot += amp; amp *= 0.5;
  }
  let lo = 9, hi = -9; for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
  return out;
}
const NN = 128, NOISE = makeNoise(NN, 11), GUST_SCALE = 520;
function noiseAt(u, v) {
  u = (u - Math.floor(u)) * NN; v = (v - Math.floor(v)) * NN;
  const x0 = Math.floor(u) % NN, y0 = Math.floor(v) % NN, tx = u - Math.floor(u), ty = v - Math.floor(v), x1 = (x0 + 1) % NN, y1 = (y0 + 1) % NN;
  return lerp(lerp(NOISE[y0 * NN + x0], NOISE[y0 * NN + x1], tx), lerp(NOISE[y1 * NN + x0], NOISE[y1 * NN + x1], tx), ty);
}

/* ---------- 海浪：Gerstner 波组 ---------- */
function makeWaves(windMs, wdFrom) {
  const to = wdFrom + PI, w = clamp(windMs / 10, 0.25, 1.4);
  const defs = [ // 相对风向的偏角, 波长, 振幅, 尖锐度
    [-0.5, 46, 0.30 + 0.12 * w, 0.5], [0.15, 24, 0.17 * w, 0.6], [-0.22, 13.5, 0.105 * w, 0.7],
    [0.55, 8.2, 0.06 * w, 0.75], [-0.75, 5.1, 0.034 * w, 0.8]];
  return defs.map(([da, L, A, Q], i) => {
    const an = to + da, k = 2 * PI / L;
    return { dx: Math.sin(an), dz: -Math.cos(an), k, A, w: Math.sqrt(9.81 * k), q: Q * 0.8, ph: i * 1.7 };
  });
}
function waveAt(ws, x, z, t, out) {
  let px = x, pz = z, y = 0, sx = 0, sz = 0;
  for (let it = 0; it < 3; it++) {
    let ox = 0, oz = 0; y = 0; sx = 0; sz = 0;
    for (const w of ws) {
      const p = w.k * (w.dx * px + w.dz * pz) - w.w * t + w.ph, c = Math.cos(p), s = Math.sin(p);
      ox += w.q * w.A * w.dx * c; oz += w.q * w.A * w.dz * c;
      y += w.A * s; sx += w.dx * w.k * w.A * c; sz += w.dz * w.k * w.A * c;
    }
    px = x - ox; pz = z - oz;
  }
  out.y = y; out.sx = sx; out.sz = sz; return out;
}

/* ---------- 帆：升力/阻力系数，迎角用度 ---------- */
function coef(al) {
  let cl;
  if (al < 16) cl = 1.45 * Math.sin(clamp(al, 0, 16) / 16 * PI / 2);
  else if (al < 24) cl = 1.45;
  else if (al < 50) cl = lerp(1.45, 0.95, (al - 24) / 26);
  else cl = 0.965 * Math.sin(2 * al * D);
  const s = Math.sin(clamp(al, 0, 180) * D);
  return [cl, 0.07 + 0.05 * cl * cl + 1.2 * s * s];
}

const STATIONS = ['桅杆旁', '板中', '板后', '脚套'];
const optStation = u => u < 1.8 ? smooth(0.3, 1.8, u) * 0.8 : u < 4.2 ? lerp(0.8, 2, (u - 1.8) / 2.4) : lerp(2, 3, clamp((u - 4.2) / 2.6, 0, 1));

class Sim {
  constructor(o) {
    o = o || {};
    this.windKn = o.wind || 12; this.wd = (o.wd == null ? 45 : o.wd) * D; this.gusty = o.gusty == null ? 0.25 : o.gusty;
    this.assist = o.assist == null ? 2 : o.assist;          // 2 新手 1 标准 0 真实
    this.area = o.area || Sim.sailFor(this.windKn);
    this.depth = o.depth || (() => 20);
    this.waves = makeWaves(this.windKn / KN, this.wd);
    this.t = 0; this.x = o.x || 0; this.z = o.z || 0; this.h = (o.h == null ? 135 : o.h) * D;
    this.vx = this.vz = 0; this.r = 0; this.u = 0; this.v = 0;
    this.st = 1; this.stF = 1; this.s = 0.2; this.hook = false; this.bal = 0; this.L = 0;
    this.state = o.state || 'sail'; this.stT = 0; this.rig = this.state === 'sail' || this.state === 'luff' ? 1 : 0;
    this.climb = 0; this.lift = 0; this.wp = 0;
    this.sd = Math.sign(wrap(this.wd - this.h)) || 1;
    this.man = null; this.lastMan = null; this.ev = []; this.manualS = 0;
    this.delta = 60; this.alpha = 0; this.F = 0; this.P = 0; this.luff = 1; this.bx = 0; this.rk = 0; this.plane = 0; this.stepCd = 0;
    this.irons = 0; this.sBest = 0.5; this.dist = 0; this.falls = 0; this.nMan = 0; this.topU = 0; this.w = { y: 0, sx: 0, sz: 0 }; this.backT = 0; this.grace = 0; this.wet = 0; this.wasPlane = false; this.stam = 1; this.pumpT = 0; this.pumpCd = 0; this.shade = 0; this.drag = 1;
    this.wind(); this.derive();
  }
  static sailFor(kn) { return kn < 9 ? 7.8 : kn < 13.5 ? 6.5 : kn < 18 ? 5.3 : kn < 23 ? 4.5 : 3.7; }
  emit(type, d) { this.ev.push(Object.assign({ type }, d)); }
  gustAt(x, z) {
    const w = this.windKn / KN * 0.8, k = 1 / GUST_SCALE, ux = -Math.sin(this.wd), uz = Math.cos(this.wd);
    return noiseAt((x - ux * w * this.t) * k, (z - uz * w * this.t) * k) * 2 - 1;
  }
  wind() {
    this.gust = this.gustAt(this.x, this.z);
    this.W = this.windKn / KN * (1 + this.gusty * this.gust) * (1 - this.shade);
    this.wa = this.wd + 0.09 * Math.sin(this.t * 0.07) * (this.gusty * 3);
  }
  derive() {
    this.a = wrap(this.wa - this.h);
    this.as = wrapB(this.a / D * this.sd);
    const f = [Math.sin(this.h), -Math.cos(this.h)], r = [Math.cos(this.h), Math.sin(this.h)];
    this.u = this.vx * f[0] + this.vz * f[1]; this.v = this.vx * r[0] + this.vz * r[1];
    const ax = -Math.sin(this.wa) * this.W - this.vx, az = Math.cos(this.wa) * this.W - this.vz;
    this.awf = ax * f[0] + az * f[1]; this.awr = ax * r[0] + az * r[1];
    this.aw = Math.hypot(this.awf, this.awr);
    this.b = wrapB(Math.atan2(-this.awr, -this.awf) / D * this.sd);
    this.f = f; this.ri = r;
  }
  /* 动作按钮此刻的含义，界面据此显示 */
  action() {
    const m = this.man;
    if (this.state === 'water') return { id: 'climb', label: '爬上板' };
    if (this.state === 'climb') return { id: 'climb', label: '用力撑' };
    if (this.state === 'uphaul') return null;
    if (this.state === 'luff') return { id: 'grab', label: '抓帆杆' };
    if (this.state !== 'sail' || !m) return null;
    if (m.type === 'tack') {
      if (m.stage === 0 && this.as < 34) return { id: 'cross', label: '绕桅换边', good: this.as < 15 && this.as > -6 };
      if (m.stage === 1 && !m.grab) { const p = m.p; return { id: 'grab2', label: '抓新帆杆', ring: p, good: p > 0.68 && p < 1.05 }; }
    } else {
      if (m.stage === 0 && this.as > 143) return { id: 'feet', label: '换脚', good: this.as > 158 && this.as < 194 };
      if (m.stage === 1 && m.p >= 1) return { id: 'flip', label: '翻帆', good: this.as > 184 && this.as < 232 };
    }
    return null;
  }
  fall(kind) {
    if (this.state === 'fall' || this.state === 'water') return;
    const m = this.man; this.falls++; this.state = 'fall'; this.stT = 0; this.fallKind = kind; this.fallDir = this.bal >= 0 ? -this.sd : this.sd;
    if (kind === 'catapult') this.fallDir = -this.sd;
    this.man = null; this.hook = false; this.emit('fall', { kind, man: m && m.type });
  }
  press() {
    const A = this.action(); if (!A) return false; const m = this.man;
    switch (A.id) {
      case 'climb': if (this.state === 'water') { this.state = 'climb'; this.climb = 0.15; this.stT = 0; } else this.climb += 0.2; break;
      case 'grab': {
        const g = Math.abs(this.a / D);
        if (g < 50) { this.emit('hint', { msg: '船头太顶风，抓了帆也没有力。帆向前倒，让船头转离风' }); return false; }
        this.sd = Math.sign(this.a) || 1; this.state = 'sail'; this.s = this.assist === 2 ? 0.35 : 0.2; this.stT = 0; this.grace = 2.5; this.bal = 0; this.L = 0.1; this.emit('sail'); break;
      }
      case 'cross': {
        const q = this.as > 12 ? 1 - (this.as - 12) / 26 : this.as < -5 ? 1 - (-5 - this.as) / 22 : 1;
        m.q.time = clamp(q, 0.05, 1); m.angle = this.as; m.stage = 1; m.p = 0; m.early = this.as > 12;
        m.T = [1.05, 1.3, 1.75, 2.1][this.st] * (this.assist === 2 ? 0.9 : 1); m.q.feet = [1, 0.8, 0.4, 0.15][this.st];
        if (this.hook) { this.fall('hooked'); return true; }
        this.bal += (1 - m.q.time) * 0.35 * (Math.random() < .5 ? 1 : -1); this.emit('step'); break;
      }
      case 'grab2': m.grab = true; m.q.hand = m.p > 0.68 ? 1 : clamp(m.p / 0.68, 0.1, 0.8); if (m.p < 0.5) this.bal += 0.25; this.emit('grab'); break;
      case 'feet': {
        if (this.hook) { this.fall('hooked'); return true; }
        const g = this.as; m.q.feet = clamp(g < 160 ? 1 - (160 - g) / 26 : g > 192 ? 1 - (g - 192) / 34 : 1, 0.05, 1);
        m.stage = 1; m.p = 0; m.T = 0.55; this.bal += (1 - m.q.feet) * 0.3; this.emit('step'); break;
      }
      case 'flip': {
        const g = this.as; m.q.time = clamp(g < 186 ? 1 - (186 - g) / 34 : g > 228 ? 1 - (g - 228) / 24 : 1, 0.05, 1);
        m.stage = 2; m.p = 0; m.T = 0.75; this.bal += (1 - m.q.time) * 0.4; this.emit('flip'); break;
      }
    }
    return true;
  }
  toggleHook() {
    if (this.state === 'water') {
      if (this.W * KN < 10.5) { this.emit('hint', { msg: '风不到 11 节，拉不起人，先爬上板拉帆' }); return; }
      this.state = 'wstart'; this.lift = 0; this.wp = 0; this.stT = 0; this.emit('wstart'); return;
    }
    if (this.state !== 'sail') return;
    if (!this.hook) {
      if (this.man) { this.emit('hint', { msg: '转向途中不要挂钩' }); return; }
      if (this.P < 60) { this.emit('hint', { msg: '帆还没吃上力，挂钩会往后坐进水里' }); return; }
    }
    this.hook = !this.hook; this.emit('hook', { on: this.hook });
  }
  /* 摇帆：快速把帆拉向自己一下，给一股推力，费体力。节奏太快没用 */
  pump() {
    if (this.state !== 'sail' || this.pumpCd > 0 || (this.man && this.man.stage > 0) || this.b < 25) return;
    if (this.stam < .1) { this.emit('hint', { msg: '手臂没力了，挂钩歇一下' }); this.pumpCd = .6; return; }
    this.pumpT = .32; this.pumpCd = .42; this.stam -= this.hook ? .05 : .065; this.emit('pump');
  }
  move(d) {
    if (this.state !== 'sail' && this.state !== 'luff') return;
    if (this.stepCd > 0 || (this.man && this.man.stage === 1)) return;
    const n = clamp(this.st + d, 0, 3); if (n === this.st) return;
    if (n === 3 && this.u < 3.4) { this.emit('hint', { msg: '速度不够就进脚套，板尾会沉。先滑起来' }); this.stepCd = 0.4; return; }
    this.st = n; this.stepCd = 0.28; this.emit('move', { st: n });
  }

  step(dt, i) {
    if (i.arc) return this.arc(dt, i); // 玩家和对手走街机物理（js/arc.js）
    this.t += dt; this.stT += dt; this.stepCd -= dt; this.manualS -= dt; this.grace -= dt;
    this.bx += (clamp(i.bx || 0, -1, 1) - this.bx) * Math.min(1, dt * 9);
    this.rk += (clamp(i.rk || 0, -1, 1) - this.rk) * Math.min(1, dt * 7);
    this.stF += (this.st - this.stF) * Math.min(1, dt * 6);
    if (i.step) this.move(i.step); if (i.hook) this.toggleHook(); if (i.pump) this.pump(); this.pumpT -= dt; this.pumpCd -= dt; if (i.act) this.press();
    this.wind(); waveAt(this.waves, this.x, this.z, this.t, this.w); this.derive();
    let ff = 0, fr = 0, ry = 0; const onRig = this.state === 'sail';
    const cross = this.man && this.man.type === 'tack' && this.man.stage === 1;
    const flip = this.man && this.man.type === 'gybe' && this.man.stage === 2;

    /* 帆力 */
    this.luff = 1; this.P = 0; let F = 0;
    if (onRig) {
      const ds = i.ds || 0, as0 = this.assist;
      if (Math.abs(ds) > 0.002) this.manualS = 2.5;
      let rate = 0; const s0 = this.s; this.s = clamp(this.s + ds, 0, 1); rate = (this.s - s0) / dt;
      if (as0 === 0 && i.free && !this.hook && !this.man) this.s = Math.max(0, this.s - dt * .05); // 真实难度：不挂钩又松手，帆会慢慢滑出去
      const b = this.b, dBest = clamp(b - 18, 3, 100);
      this.sBest = clamp((100 - dBest) / 97, 0, 1);
      if (this.assist === 2 && this.manualS <= 0) { // 新手：帆自动找角度，快被拉倒时自动放一点
        const over = this.P0 > this.cap * 0.95 ? 0.2 : 0;
        this.s += (this.sBest - over - this.s) * Math.min(1, dt * 1.6); rate = 0;
      }
      const dset = lerp(100, 3, this.s) + (b > 180 ? Math.min(35, b - 180) : 0);
      let al, CL, CD;
      if (cross || flip) { this.delta = b < 0 ? 0 : Math.min(b, 175); al = 0; CL = 0; CD = 0.12; this.luff = 1; }
      else if (b >= 0) {
        this.delta = Math.min(dset, b); al = b - this.delta; [CL, CD] = coef(al); this.luff = 1 - smooth(2, 9, al);
      } else { this.delta = 2; al = 0; CL = 0; CD = 0.95 * Math.min(1, -b / 22); this.luff = 0.4; }
      this.alpha = al;
      const q = 0.6 * this.area * this.aw * this.aw, er = this.awr / (this.aw || 1), ef = this.awf / (this.aw || 1);
      const lr = this.sd > 0 ? ef : -ef, lf = this.sd > 0 ? -er : er;
      const T = q * CL, Dg = q * CD;
      ff = T * lf + Dg * ef; fr = T * lr + Dg * er; F = Math.hypot(ff, fr);
      if (rate > 0.8 && al > 3) ff += Math.min(130, rate * 38) * smooth(1, 4, this.aw); // 摇帆
      if (this.pumpT > 0) ff += 205 * smooth(1.5, 5, this.aw) * (1 - .6 * smooth(5, 9, this.u)) * Math.sin(Math.PI * clamp(this.pumpT / .32, 0, 1)) * (this.luff < .8 ? 1 : .35);
      if (F > 900) { ff *= 900 / F; fr *= 900 / F; F = 900; }
    }
    this.F = F; this.P += ((b => b < 0 ? 0 : F)(this.b) - this.P); this.P0 = this.P; this.ff = ff; this.fr = fr;

    /* 板体阻力：排水 -> 驼峰 -> 滑水，站位不对阻力变大 */
    const u = this.u, au = Math.abs(u);
    const hy = this.plane > 0.6 ? 0.6 : 0; this.plane = smooth(3.2 - hy, 5.2 - hy, au);
    const opt = optStation(au), mis = this.stF - opt; this.mis = mis;
    let R = lerp(15 * au * au + 8 * au, 62 + 2.35 * au * au, this.plane) * (1 + 0.3 * Math.min(4, mis * mis)) * (1 + 0.25 * Math.abs(this.bx) * this.plane) * this.drag;
    if (this.state !== 'sail') R += 40 * au;
    const m = 95;
    ff -= Math.sign(u) * R; fr -= this.v * m * (1.3 + 1.5 * au) * (this.rig < .5 ? .6 : 1);
    const sl = this.w.sx * this.f[0] + this.w.sz * this.f[1]; ff -= sl * m * 9.81 * 0.35; // 浪坡推力
    this.vx += (ff * this.f[0] + fr * this.ri[0]) / m * dt; this.vz += (ff * this.f[1] + fr * this.ri[1]) / m * dt;
    if (!onRig) { this.vx += -Math.sin(this.wa) * this.W * 0.012 * dt; this.vz += Math.cos(this.wa) * this.W * 0.012 * dt; }

    /* 转向：低速靠帆的前后倾，滑水后靠压板边 */
    if (onRig) {
      const pw = 0.5 + 0.5 * Math.min(1, F / 110);
      ry = -this.rk * this.sd * pw * lerp(33, 15, this.plane) * D * (0.55 + 0.45 * smooth(0, 1.4, au));
      ry += this.bx * lerp(5, 40, this.plane) * D * smooth(0.3, 2, au);
      if (mis > 1.2 && this.plane < 0.5) ry += this.sd * 9 * D * (mis - 1.2) * (Math.abs(this.as) < 150 ? 1 : 0);
      if (this.b < -3 && !cross) ry += 0;
    } else if (this.state === 'luff' || this.state === 'uphaul') {
      ry = -this.rk * (Math.sign(this.a) || 1) * 24 * D * (this.state === 'luff' ? 1 : 0.7);
    } else ry = wrap(this.wa - (Math.sign(this.a) || 1) * 95 * D - this.h) * 0.12;
    this.r += (ry - this.r) * Math.min(1, dt * lerp(2.6, 4.5, this.plane));
    this.h = wrap(this.h + this.r * dt);
    { // 滑水时板边咬水：速度方向跟着板头转，少量损失
      const k = this.r * dt * 0.9 * this.plane, c = Math.cos(k), n = Math.sin(k), vx = this.vx; this.vx = vx * c - this.vz * n; this.vz = vx * n + this.vz * c;
    }
    this.x += this.vx * dt; this.z += this.vz * dt; this.dist += Math.hypot(this.vx, this.vz) * dt; if (onRig) this.topU = Math.max(this.topU, u);
    const dep = this.depth(this.x, this.z);
    if (dep < 0.7) { // 搁浅：推回深水
      const e = 4, gx = this.depth(this.x + e, this.z) - this.depth(this.x - e, this.z), gz = this.depth(this.x, this.z + e) - this.depth(this.x, this.z - e), g = Math.hypot(gx, gz) || 1;
      this.vx = this.vx * 0.9 + gx / g * 0.35; this.vz = this.vz * 0.9 + gz / g * 0.35;
      if (!this.aground || this.t - this.aground > 6) { this.aground = this.t; this.emit('hint', { msg: '尾鳍擦到沙底了，掉头回深水' }); }
      if (u > 4.5) this.fall('ground');
    }

    if (onRig) this.balance(dt, cross, flip); this.maneuver(dt); this.recover(dt, i);
    const pl = this.plane > 0.7; if (pl && !this.wasPlane && onRig) this.emit('plane'); if (this.plane > .7) this.wasPlane = true; if (this.plane < 0.2) this.wasPlane = false;
  }

  balance(dt, cross, flip) {
    const as = this.assist, pl = this.plane, cap = this.cap = (this.hook ? 640 : 410) * [0.7, 0.9, 1, 1.1][this.st] * lerp(.74, 1, smooth(0, .5, this.stam));
    this.stam = clamp(this.stam + dt * (this.hook ? .07 : this.P < 170 ? .045 : -[.05, .034, .016][as] * (this.P - 170) / 240), 0, 1);
    const need = this.P / cap; this.need = need;
    this.L += (clamp(need, 0, 1) - this.L) * Math.min(1, dt * [3, 4.5, 7][as]);
    const bw = this.bx * this.sd, ex = need - this.L;
    const rec = [0.9, 1.6, 2.8][as] * (1 + pl * 1.2), busy = cross || flip || (this.man && this.man.stage === 1);
    const sea = clamp(this.windKn / 14, 0.5, 1.6), t = this.t;
    const wob = (Math.sin(t * 1.9) + Math.sin(t * 3.1 + 1) * 0.7 + Math.sin(t * 0.83 + 2)) * 0.22 * sea * [1.5, 1, 0.55][as] * (1 - 0.75 * pl) * (busy ? 1.9 : 1);
    let d = ex * (this.hook ? 4.2 : 3.2) - bw * lerp(2.1, 0.5, pl) + wob - this.bal * rec;
    if (this.stF > 2.6 && this.u < 2.6) d -= (2.6 - this.u) * 0.9;                 // 板尾下沉
    if (this.b < -4 && !cross && this.grace <= 0) {                                 // 反受风：帆把人往上风侧推
      this.backT += dt; d -= Math.min(1, -this.b / 25) * this.aw * [0.62, 0.45, 0.3][as] * smooth(0, 0.8, this.backT);
    } else this.backT = Math.max(0, this.backT - dt * 2);
    if (this.as > 236 && !flip) d += (this.as - 236) * 0.12;                         // 帆后缘朝前太久
    if (this.stF < 0.6 && pl > 0.6 && this.as > 100) d += 0.9;                       // 站太前插板头
    this.bal += d * dt; if (this.grace > 0) this.bal = clamp(this.bal, -0.7, 0.7);
    if (Math.abs(this.bal) > 1) {
      let k = 'wobble';
      if (this.backT > 0.3) k = 'backwind';
      else if (this.as > 236) k = 'clew';
      else if (this.stF > 2.6 && this.u < 2.6) k = 'tail';
      else if (this.stF < 0.6 && pl > 0.6) k = 'nose';
      else if (this.bal > 0 && need > 0.95) k = this.hook ? 'catapult' : 'over';
      else if (this.bal < 0 && ex < -0.05) k = 'lull';
      this.fall(k);
    }
  }

  maneuver(dt) {
    if (this.state !== 'sail') return; let m = this.man; const as = this.as;
    const up = this.r * this.sd; // >0 转向上风
    if (!m) {
      if (as < 40 && as > -20 && up > 0.03) m = this.man = { type: 'tack', stage: 0, t: 0, u0: this.u, p: 0, q: { speed: smooth(0.7, 2, this.u) * 0.75 + 0.25 }, mb: 0 };
      else if (as > 138 && as < 200 && up < -0.03) m = this.man = { type: 'gybe', stage: 0, t: 0, u0: this.u, p: 0, q: { speed: clamp(this.u / Math.min(5.5, this.W * 0.75), 0.2, 1) }, mb: 0, lean: 0, ln: 0, fast: this.u > 4.4 };
      if (m) this.emit('man', { man: m.type });
      return;
    }
    m.t += dt; m.mb = Math.max(m.mb, Math.abs(this.bal));
    if (m.type === 'tack') {
      if (m.stage === 0) { m.u0 = Math.max(m.u0, this.u); if (as > 52) this.man = null; }
      else if (m.stage === 1) {
        m.p += dt / m.T;
        if (m.p >= 1 && !m.grab && this.assist === 2) { m.grab = true; m.q.hand = 0.8; }
        if (m.p >= 1.7 && !m.grab) { m.grab = true; m.q.hand = 0.1; this.bal += 0.45; }
        if (m.p >= 1 && m.grab) {
          this.sd = -this.sd; m.stage = 2; m.t2 = 0; this.s = 0.3; this.st = 0; this.L = 0.1; this.grace = this.assist === 2 ? 2.6 : 1.7; this.backT = 0; this.derive(); this.emit('switched');
        }
      } else {
        m.t2 += dt;
        if (this.as > 46 && this.u > 0.9) { m.q.exit = clamp(1.25 - m.t2 / 11, 0.2, 1); this.finish(m); }
        else if (m.t2 > 14) { m.q.exit = 0.1; this.emit('hint', { msg: '卡在顶风里了。帆向前倒，船头才会转开' }); this.finish(m); }
      }
    } else {
      if (m.stage < 2) { const k = -this.bx * this.sd * (as > 180 ? 1 : 1); m.lean += clamp(k, -1, 1) * dt; m.ln += dt; if (m.stage === 0) m.u0 = Math.max(m.u0, this.u); }
      if (as < 126 && m.stage < 2) { this.man = null; return; }
      if (m.stage === 1) m.p += dt / m.T;
      if (m.stage === 0 && as > 222) { this.bal += dt * 1.4; }
      if (m.stage === 2) {
        m.p += dt / m.T;
        if (m.p >= 1) { this.sd = -this.sd; m.stage = 3; m.t2 = 0; this.s = 0.35; this.st = Math.min(this.st, 2); this.L = 0.15; this.grace = this.assist === 2 ? 2 : 1.2; this.derive(); this.emit('switched'); }
      } else if (m.stage === 3) {
        m.t2 += dt;
        if ((this.as < 128 && m.t2 > 0.5) || m.t2 > 9) {
          m.q.exit = clamp(this.u / Math.max(1.5, m.u0) * 1.25, 0.1, 1);
          if (m.fast) { const l = m.lean / (m.ln || 1); m.q.carve = clamp(l > 0.95 ? 0.85 : l / 0.5, 0.1, 1); }
          this.finish(m);
        }
      }
    }
  }
  finish(m) {
    m.q.balance = clamp(1.15 - m.mb, 0.1, 1);
    const v = Object.values(m.q); m.score = Math.round(100 * (0.65 * v.reduce((a, b) => a + b, 0) / v.length + 0.35 * Math.min(...v)));
    m.score = clamp(m.score, 5, 100); m.uOut = this.u; this.man = null; this.lastMan = m; this.nMan++; this.emit('done', { m });
  }

  recover(dt, i) {
    const S = this.state; if (S === 'sail') { this.rig = 1; return; }
    if (S === 'fall') { this.rig = Math.max(0, this.rig - dt * 1.3); this.vx *= 1 - dt * 1.2; this.vz *= 1 - dt * 1.2; if (this.stT > 1.7) { this.state = 'water'; this.stT = 0; this.rig = 0; this.emit('water'); } return; }
    if (S === 'water') { this.bal = 0; this.stam = Math.min(1, this.stam + dt * .1); this.rig = 0; return; }
    const g = Math.abs(this.a / D); this.sd = Math.sign(this.a) || 1; this.derive();
    if (S === 'climb') {
      this.climb += (i.pull || 0) * 0.5 - dt * 0.05; this.climb = Math.max(0.05, this.climb);
      if (this.climb >= 1) { this.state = 'uphaul'; this.stT = 0; this.rig = 0; this.bal = 0; this.st = 0; this.stF = 0; this.emit('up'); }
      return;
    }
    if (S === 'wstart') {
      const p = Math.max(0, this.rk) * this.W * this.W / 36 * (this.area / 5.3); this.wp += (p - this.wp) * Math.min(1, dt * 3);
      const lo = 0.55, hi = 1.15; this.wOk = this.wp > lo && this.wp < hi;
      if (this.wOk) this.lift += dt * 0.42; else this.lift -= dt * (this.wp > hi ? 0.35 : 0.12); this.lift = Math.max(0, this.lift);
      if (this.wp > 1.75 + this.assist * 0.5) { this.state = 'water'; this.stT = 0; this.emit('hint', { msg: '帆举得太猛，被风掀到下风了。阵风来时把右手降低一点' }); }
      if (this.lift >= 1) { this.state = 'sail'; this.rig = 1; this.s = 0.45; this.st = 1; this.bal = 0; this.L = 0.3; this.grace = 2.5; this.vx += this.f[0] * 1.2; this.vz += this.f[1] * 1.2; this.emit('sail', { ws: true }); }
      return;
    }
    /* 站在板上：摇晃 + 左手平衡 */
    const k = [1.5, 1, 0.55][this.assist], t = this.t;
    let d = (Math.sin(t * 1.7) + Math.sin(t * 2.9 + 1)) * 0.3 * k * clamp(this.windKn / 14, .5, 1.5) - this.bx * this.sd * 1.9 - this.bal * [0.8, 1.3, 2.2][this.assist];
    if (S === 'uphaul') {
      const sq = clamp(1 - Math.abs(g - 90) / 60, 0.25, 1); this.square = sq;
      const pull = i.pull || 0, eff = sq * (this.rig < 0.3 ? 0.5 : 1); // 帆面压着水，前三成最沉
      this.rig += pull * 0.42 * eff; const pr = pull / dt;
      if (this.rig < 0.3 && pr > 2.6) d -= (pr - 2.6) * 0.4 * k;        // 猛拉会往后仰
      this.rig -= dt * (pull > 0 ? 0 : 0.05); this.rig = clamp(this.rig, 0, 1);
      if (this.rig >= 1) { this.state = 'luff'; this.stT = 0; this.emit('luff'); }
    }
    this.bal += d * dt; if (Math.abs(this.bal) > 1) this.fall('uphaul');
  }
}

/* ---------- 自动驾驶：教练示范、菜单背景、测试共用 ---------- */
class Pilot {
  constructor(sim, twa, side) { this.s = sim; this.twa = twa || 90; this.want = side || sim.sd; this.cd = 0; this.via = null; }
  go(twa, side, via) { this.twa = twa; if (side) this.want = side; this.via = via || (Math.abs(this.s.as) < 100 ? 'tack' : 'gybe'); }
  input(dt) {
    const s = this.s, i = { bx: 0, rk: 0, ds: 0 }; this.cd -= dt; const m = s.man, A = s.action(), pl = s.plane;
    const act = () => { if (this.cd <= 0) { i.act = true; this.cd = 0.35; } };
    if (s.state === 'water' || s.state === 'climb') { act(); return i; }
    if (s.state === 'uphaul') { i.pull = dt * (s.rig < 0.3 ? 1.6 : 1.9); i.bx = clamp(s.bal * s.sd * 1.6, -1, 1); const e = Math.abs(s.a / D) - 90; i.rk = clamp(-e / 25, -1, 1); return i; }
    if (s.state === 'luff') { const e = Math.abs(s.a / D) - 85; i.rk = clamp(-e / 25, -1, 1); i.bx = clamp(s.bal * s.sd * 1.6, -1, 1); if (s.stT > 1 && Math.abs(e) < 30) act(); return i; }
    if (s.state !== 'sail') return i;
    const turning = s.sd !== this.want; let dir = 0; // dir: +1 转向上风
    if (turning) {
      if (s.hook && this.cd <= 0) { i.hook = true; this.cd = 0.5; }
      dir = this.via === 'gybe' ? -1 : 1;
      if (this.via === 'tack' && s.as < 60 && s.st > 0 && s.stepCd <= 0) i.step = -1;
      if (A && this.cd <= 0) {
        if (A.id === 'cross' && s.as < 9) act(); if (A.id === 'grab2' && m.p > 0.8) act();
        if (A.id === 'feet' && s.as > 166) act(); if (A.id === 'flip' && s.as > 196) act();
      }
    } else dir = clamp((s.as - this.twa) / 14, -1, 1) - s.r * s.sd * 0.8;
    if (m && m.stage === 1 && m.type === 'tack') dir = 0.6;
    if (pl > 0.35) { i.bx = clamp(dir * s.sd * 0.75, -1, 1); i.rk = clamp(-dir * 0.4, -1, 1); }
    else { i.rk = clamp(-dir, -1, 1); i.bx = clamp(s.bal * s.sd * 1.4, -1, 1); }
    let tgt = s.sBest; if (s.P > (s.cap || 400) * 0.93) tgt -= 0.25; i.ds = clamp((tgt - s.s) * 3 * dt, -dt * 2, dt * 2);
    if (!m && !turning && s.stepCd <= 0) { const o = Math.round(optStation(s.u) - 0.1); if (o > s.st) i.step = 1; else if (o < s.st - 0) i.step = -1; }
    if (!turning && !m && !s.hook && s.P > 170 && s.u > 3 && this.cd <= 0 && s.stT > 3) { i.hook = true; this.cd = 1; }
    return i;
  }
}
/* 自动绕标：对手和测试共用 */
class Nav {
  constructor(sim) { this.s = sim; this.p = new Pilot(sim, 90); this.k = 0; }
  input(dt, m) {
    const s = this.s, pl = this.p;
    if (m && !s.man && s.state === 'sail' && s.sd === pl.want && (this.k++ % 20) === 0) {
      const br = Math.atan2(m.x - s.x, -(m.z - s.z)), rel = wrap(s.wd - br) / D, tw = Math.abs(rel), side = Math.sign(rel), d = Math.hypot(m.x - s.x, m.z - s.z);
      if (tw < 48) { pl.twa = 47; if (Math.abs(wrap(br - s.h) / D) > 94) pl.go(47, -s.sd, 'tack'); }
      else if (tw > 150 && d > 25) { pl.twa = 138; if (Math.abs(wrap(br - s.h) / D) > 62) pl.go(138, -s.sd, 'gybe'); }
      else if (side !== s.sd) pl.go(Math.min(tw, 150), side, tw < 70 && s.as < 100 ? 'tack' : 'gybe'); else pl.twa = Math.min(tw, 160);
    }
    return pl.input(dt);
  }
}
G.WS = { Nav, Sim, Pilot, waveAt, makeWaves, noiseAt, makeNoise, NOISE, NN, GUST_SCALE, STATIONS, optStation, coef, clamp, lerp, smooth, wrap, D, KN };
if (typeof module !== 'undefined') module.exports = G.WS;
})(typeof window !== 'undefined' ? window : globalThis);
