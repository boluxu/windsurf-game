/* 航行：右手十字滑条管帆（左右 = 放帆、收帆，上下 = 前倾、后倾），左手压板转向，上划起跳。帆角合适就快，不合适只是慢，不会落水 */
(function (G) {
'use strict';
const { Sim, waveAt, clamp, lerp, smooth, wrap, D } = G.WS, TAU = Math.PI * 2, TOP = 7.4, GRAV = 9.6, JMIN = 5.6, GMIN = 5.1, GA = [62, 158]; G.GLIDE = { min: GMIN, a: GA }; G.JMIN = JMIN;
Object.assign(Sim.prototype, {
  arcInit() { Object.assign(this, { arcOn: true, tn: 0, pw: 0, alt: 0, vy: 0, sv: 0, lp: null, loops: 0, loopA: 0, sm: 1, turnK: 1, cargo: 0, air: 0, cr: 0, need: .6, hitT: 0, crs: this.h, sp: 0, delta: 50, luff: .6, gz: false, eff: 1, sx: 0, ry: 0, ideal: 0, mm: 0, fit: 1, cx: 0, cz: 0, mv: null, cue: null, gl: false, glT: 0, glx: 0, canG: false, off: 0, slowK: 1, calmK: 1, towK: 1, towW: 0, grab: 0, pb: 0, lastP: -9 }); this.solids = this.solids || []; },
  arc(dt, i) {
    if (!this.arcOn) this.arcInit(); this.t += dt; this.stT += dt; this.hitT -= dt; this.wind(); waveAt(this.waves, this.x, this.z, this.t, this.w); this.derive();
    this.tn += (clamp(i.turn || 0, -1, 1) - this.tn) * Math.min(1, dt * 5); this.F = 330 * this.pw; this.P = 0; this.bal = 0; this.hook = this.gl; this.rig = 1; this.state = 'sail';
    this.keep = i.hold && !(this.mv && this.mv.s >= 2) ? 0 : Math.max(0, (this.keep || 0) - dt); if (this.mv && this.mv.k === 'gybe' && this.mv.s) this.keep = 3; const pull = i.hold || this.keep > 0 || this.gl; // 翻帆松手不等于停船，转完还有 3 秒惯性
    this.pw += clamp((pull ? 1 : 0) - this.pw, -dt * 1.4, dt * 1.5); const fly = this.alt > 0; this.grab -= dt; if (i.pump) this.pumpArc(); this.pumpT -= dt; this.pb *= Math.exp(-dt * .75); this.stam = Math.min(1, this.stam + dt * (this.gl ? .1 : .06));
    { const A = Math.abs(this.a) / D, k = Math.min(1, dt * 9); this.ideal = clamp((95 - A) / 55, -.85, .75); const auto = i.sx == null; this.sx += ((i.hold && !auto ? clamp(i.sx, -1, 1) : i.hold || this.gl ? this.ideal : 0) - this.sx) * k; this.ry += ((i.hold ? clamp(i.ry || 0, -1, 1) : 0) - this.ry) * k; // 合适的帆角随风向变：顶风收紧，顺风放开
      const m = this.mm = this.sx - this.ideal, e = Math.abs(m); this.fit = e < .5 ? 1 + (auto ? 0 : .07 * smooth(.3, .12, e)) : m < 0 ? lerp(1, .22, smooth(.5, 1.6, e)) : lerp(1, .6, smooth(.5, 1.5, e)); }
    if (fly) { if (this.mv && !this.man) { this.mv = null; this.cue = null; }
      if (i.hookOff) this.unhook('user');
      this.air += dt; this.vy -= GRAV * dt; this.alt += this.vy * dt; this.r += (this.tn * .5 - this.r) * Math.min(1, dt * 4); this.h = wrap(this.h + this.r * dt);
      if (i.jump && !this.lp) { const left = (this.vy + Math.sqrt(this.vy * this.vy + 2 * GRAV * this.alt)) / GRAV; if (left > .66) { this.lp = { p: 0, T: Math.min(.8, left - .06) }; this.emit('loop0'); } } // 时间不够就不翻，所以不会摔
      if (this.lp) { this.lp.p += dt / this.lp.T; this.loopA = -TAU * smooth(0, 1, this.lp.p); if (this.lp.p >= 1) { this.lp = null; this.loopA = 0; this.loops++; } }
      if (this.alt <= 0) { const imp = -this.vy; if (this.lp) this.loops++; this.alt = 0; this.vy = 0; this.lp = null; this.loopA = 0; this.emit('land', { t: this.air, loops: this.loops, imp }); this.loops = 0; }
    } else {
      const u = this.sp, sl = this.w.sx * this.f[0] + this.w.sz * this.f[1], A = Math.abs(this.a) / D;
      const wantUp = this.mv && !this.mv.up; if ((i.up || i.jump) && wantUp) this.mv.up = 1; else if (i.jump && !this.mv && !this.man && u < JMIN) this.emit('noJump'); else if (i.jump && !this.mv && !this.man) { this.vy = (4.6 + u * .12 + clamp(sl * u * 1.2, 0, 1.6)) * (this.hopK || 1); this.alt = .02; this.air = 0; this.loops = 0; this.emit('jump', { kind: 'hop' }); }
      const ry = this.steer(dt, i, A, u) * D * this.turnK * lerp(1, .8, clamp(this.towW / 3, 0, 1)); this.r += (ry - this.r) * Math.min(1, dt * (this.mv && this.mv.s ? 5 : 1.9)); this.h = wrap(this.h + this.r * dt);
      const wf = lerp(.03, 1, smooth(30, 56, A)) * lerp(1, .9, smooth(150, 180, A)), g = clamp(this.gust, 0, 1); this.eff = wf; const gz = this.gust > .42; if (gz !== this.gz && (gz || this.gust < .3)) { this.gz = gz; if (gz) this.emit('gust'); }
      const vt = this.pw * TOP * wf * this.fit * this.sm * this.slowK * this.calmK * this.towK * (1 + .3 * g) * (1 - .16 * this.cargo) * (1 - .1 * Math.abs(this.tn)) * (this.gl ? 1.3 : 1) * (1 + (this.gl ? .1 : .2) * this.pb) * (this.rushK || 1); this.sp = Math.max(0, this.sp + clamp(vt - this.sp, -dt * (lerp(2.6, 1.4, this.pw * Math.min(1, this.fit)) + (1 - this.slowK) * 5), dt * 2.4) - sl * dt * 3 * this.pw); // 下浪会推一把
      this.crs = wrap(this.crs + wrap(this.h - this.crs) * Math.min(1, dt * 6));
      const dep = this.depth(this.x, this.z); if (dep < 1) { const e = 4, gx = this.depth(this.x + e, this.z) - this.depth(this.x - e, this.z), gz2 = this.depth(this.x, this.z + e) - this.depth(this.x, this.z - e), l = Math.hypot(gx, gz2) || 1, out = Math.atan2(gx / l, -gz2 / l); this.x += gx / l * dt * 6 * (1 - dep); this.z += gz2 / l * dt * 6 * (1 - dep); if (this.sp > .8) { this.crs += wrap(out - this.crs) * Math.min(1, dt * 2.5); this.h += wrap(out - this.h) * Math.min(1, dt * 2.5); } this.sp *= 1 - dt * .8; }
      this.steps(dt, i); if (!this.mv) this.cue = null; this.glide(dt, i, Math.abs(this.a) / D);
    }
    this.move2(dt); this.derive(); this.plane = this.gl ? 1 : smooth(3.6, 6.4, this.sp); this.cr += ((fly && this.lp ? .9 : this.grab > 0 ? 1.15 : 0) - this.cr) * Math.min(1, dt * 12); this.luff += (Math.max(lerp(.62, 0, smooth(0, .5, this.pw)), this.mm < 0 ? .55 * smooth(.5, 1.3, -this.mm) : 0) - this.luff) * Math.min(1, dt * 4);
    if (!fly) this.delta += (clamp((this.gl ? clamp(this.b - 25, 9, 46) : clamp(this.b - 18, 12, 84)) - this.mm * 24 * this.pw, 8, 92) + (1 - this.pw) * 14 - this.delta) * Math.min(1, dt * 5); this.stF += (.6 + 2 * this.plane - this.stF) * Math.min(1, dt * 3); this.bx = this.tn * .8; this.rk = this.ry * .85; this.topU = Math.max(this.topU, this.sp); this.dist += this.sp * dt;
    this.L += ((fly ? .38 : .28 + .28 * this.pw + .1 * this.plane + .2 * clamp(this.gust, 0, 1) * this.pw + clamp(this.tn * this.sd, -.35, 1) * .2) - this.L) * Math.min(1, dt * 4);
  },
  /* 摇帆：把帆往怀里拉一下，推一把。隔半秒到一秒一下最有劲，太快没用，体力用完要歇 */
  pumpArc() {
    if (this.alt > 0 || this.mv || this.man || this.pw < .3) return; const g = this.t - this.lastP; if (g < .26) return; if (this.stam < .1) { this.emit('tired'); return; }
    const q = smooth(.26, .52, g) * .75 + .25, A = Math.abs(this.a) / D; this.lastP = this.t; this.pumpT = .32; this.stam -= .075; if (A < 40) return; this.pb = Math.min(1, this.pb + .3 * q); this.sp += .34 * q * smooth(9, 4, this.sp); this.emit('pump', { q });
  },
  /* 滑行：速度够、风角对，双手下划挂上腰钩，体重吊住帆，松开右手也不掉速。风角不对撑 1.2 秒就脱钩 */
  glide(dt, i, A) {
    const ok = A > GA[0] && A < GA[1]; this.canG = !this.gl && !this.mv && !this.man && ok && A > GA[0] + 5 && A < GA[1] - 6 && this.sp > GMIN && this.fit > .8;
    if (!this.gl) { if (i.hookOn) { if (this.canG) { this.gl = true; this.glT = 0; this.glx = 0; this.emit('glide'); } else if (!this.mv && !this.man) this.emit('noGlide', { why: this.sp <= GMIN ? 'slow' : 'angle' }); } return; }
    this.glT += dt; this.glx = ok ? Math.max(0, this.glx - dt * 2) : this.glx + dt; const why = i.hookOff ? 'user' : this.mv || this.man ? 'turn' : this.glx > 1.2 ? 'angle' : this.sp < 3.2 && this.glT > 1 ? 'slow' : null; if (why) this.unhook(why);
  },
  unhook(why) { if (!this.gl) return; this.gl = false; this.glx = 0; this.keep = why === 'user' ? 1 : 3; this.emit('unhook', { why }); },
  /* 转向速度（度/秒）：快的时候靠脚压板边，慢的时候靠帆前后倾，一起用才转得快 */
  steer(dt, i, A, u) {
    const sg = Math.sign(this.a) || 1, m = this.mv, back = this.ry < 0, foot = this.tn * lerp(8, 27, smooth(1, 5.5, u)) * (this.gl ? .85 : 1), rake = this.ry * -sg * lerp(20, 17, smooth(2, 6, u)) * this.pw * (back ? 1 : smooth(178, 164, A)); let v = foot + rake; this.off -= dt;
    if (m && m.k === 'tack' && m.s >= 1) v = this.sd * (this.as > -50 ? 38 : 0); // 绕过桅杆后板头自己穿过风口
    else if (m && m.k === 'tack' && this.as < 2) v = this.sd * Math.min(0, v * this.sd); else if (this.off > 0 && A < 50) v = -this.sd * 40; // 没迈步，板头被风推回去
    else if (A < 40 && !m && Math.abs(v) < 6) v += -sg * 9; if (m && m.k === 'gybe') { const top = m.s ? 194 : 177, cap = m.s ? 24 : 15; let w = -v * this.sd; if (w > 0) w = Math.min(w, cap) * smooth(top, top - 5, this.as); v = m.s >= 2 ? (this.as < 192 ? -this.sd * 34 : 0) : -w * this.sd; } return v; // 等着迈步：转得慢，到位就停住
  },
  /* 两种转向的步伐。as 是风从原来那一侧来的角度：0 正对风，180 正顺风 */
  steps(dt, i) {
    const as = this.as, to = this.tn * this.sd + Math.max(0, -this.ry) * .8, aw = -this.tn * this.sd + Math.max(0, this.ry) * .5; let m = this.mv; const M = this.man;
    if (!m) { this.cue = null; if (M) { M.p += dt / .7; if (M.p >= 1) { this.sd = -this.sd; this.man = null; this.derive(); } return; }
      if (as < -12 || as > 205) { this.man = { type: Math.abs(this.a) < 1.57 ? 'tack' : 'gybe', stage: Math.abs(this.a) < 1.57 ? 1 : 2, p: 0 }; this.emit('flip'); return; } // 被撞过去的，直接换边
      if (this.off > 0) return; if (as < 30 && to > .25) m = this.mv = { k: 'tack', s: 0, t: 0, q1: 0, q2: 0 }; else if (as > 150 && aw > .25) m = this.mv = { k: 'gybe', s: 0, t: 0, q1: 0, q2: 0 }; else return; }
    m.t += dt;
    if (m.k === 'tack') {
      if (m.s === 0) { this.cue = { t: '绕桅', w: 'up', lo: -4, hi: 18, ok: as <= 18 }; if (m.up) { m.q1 = smooth(31, 17, as); m.s = 1; m.t = 0; i.down = false; this.man = { type: 'tack', stage: 1, p: 0 }; this.emit('step', { n: 1, q: m.q1 }); } else if (to < -.15 || as > 38) this.mv = null; else if (m.t > 4.5) { this.mv = null; this.off = 1.6; this.sp *= .3; this.emit('miss', { k: 'tack' }); } }
      else if (m.s === 1) { M.p = Math.min(.5, M.p + dt / .8); const rd = M.p >= .5 && as < 0; this.cue = { t: '落脚换手', w: 'down', lo: -50, hi: -13, ok: rd && as <= -13 }; if (rd && i.down || m.t > 3.4) { m.q2 = i.down ? smooth(0, -13, as) : 0; m.late = !i.down; m.s = 2; this.emit('step', { n: 2, q: m.q2 }); this.emit('flip'); } }
      else { this.cue = null; M.p += dt / .8; if (M.p >= 1) this.endTurn(m, .6); }
    } else {
      /* 顺风：先往板尾退（下划），松手让帆从前面翻过去，再从帆后面绕到新的一侧往前站（上划） */
      if (m.s === 0) { this.cue = { t: '退到板尾', w: 'down', lo: 155, hi: 176, ok: as >= 155 }; if (i.down) { m.q1 = smooth(146, 154, as); m.s = 1; m.t = 0; m.up = 0; i.down = false; this.man = { type: 'gybe', stage: 1, p: 0 }; this.emit('step', { n: 1, q: m.q1 }); } else if (as < 146) this.mv = null; else if (aw > .25) m.t = 0; else if (m.t > 1.5) this.mv = null; }
      else if (m.s === 1) { this.cue = { t: '翻帆', w: 'let', lo: 167, hi: 194, ok: as >= 167 }; if (as < 163) m.up = 0; if ((!i.hold || m.up) && as >= 163 && m.t > .15) { m.q2 = smooth(158, 169, as); m.s = 2; m.t = 0; M.stage = 2; M.p = 0; this.emit('step', { n: 2, q: m.q2 }); this.emit('flip'); } else if (as < 148) { this.mv = null; this.man = null; } }
      else if (m.s === 2) { M.p = Math.min(.5, M.p + dt / .8); const rd = M.p >= .3; this.cue = { t: '往前站', w: 'up', lo: 167, hi: 194, ok: rd }; if (rd && m.up || m.t > 2.6) { m.late = !m.up; if (m.late) m.q2 *= .3; m.s = 3; this.emit('step', { n: 3, q: m.late ? 0 : 1 }); } }
      else { this.cue = null; M.p += dt / .7; if (M.p >= 1) this.endTurn(m, 1); }
    }
  },
  endTurn(m, K) { const q = (m.q1 + m.q2) / 2; this.sd = -this.sd; this.man = null; this.mv = null; this.cue = null; this.derive(); this.sp = m.k === 'tack' ? Math.max(this.sp, lerp(2.6, 4.4, q)) : Math.max(3, this.sp * lerp(.75, 1.05, q)); this.emit('turn', { k: m.k, q, q1: m.q1, q2: m.q2, late: m.late }); },
  move2(dt) {
    this.vx = Math.sin(this.crs) * this.sp; this.vz = -Math.cos(this.crs) * this.sp; this.x += (this.vx + this.cx) * dt; this.z += (this.vz + this.cz) * dt;
    for (const c of this.solids) { if (c.low && this.alt > .12) continue; const dx = this.x - c.x, dz = this.z - c.z, R = c.r + .8; if (Math.abs(dx) > R || Math.abs(dz) > R) continue; const d = Math.hypot(dx, dz); if (d >= R) continue; const nx = dx / (d || 1), nz = dz / (d || 1), vn = this.vx * nx + this.vz * nz; this.x = c.x + nx * R; this.z = c.z + nz * R; if (vn < 0) { const vx = this.vx - nx * vn * 1.2, vz = this.vz - nz * vn * 1.2; this.crs = Math.atan2(vx, -vz); this.sp = Math.hypot(vx, vz) * .8; this.h = wrap(this.h + wrap(this.crs - this.h) * .5); if (this.hitT <= 0 && vn < -1.5) { this.hitT = 1; this.unhook('hit'); this.emit('bonk', { v: -vn }); } } }
  }
});
})(typeof window !== 'undefined' ? window : globalThis);
