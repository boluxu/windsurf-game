/* 随机的海：隔一阵来一件意外，加上贴着障碍冲的连击。没有道具，没有任务 */
(function (G) {
'use strict';
const { waveAt, clamp, lerp, smooth, wrap, D } = G.WS, R0 = Math.random, pick = a => a[Math.floor(R0() * a.length)], O = { y: 0, sx: 0, sz: 0 };
const free = (x, z, m) => G.landAt(x, z) < -1.4 && !G.SOLIDS.some(o => Math.abs(o.x - x) < o.r + m && Math.hypot(o.x - x, o.z - z) < o.r + m);
class Rush {
  constructor(scene, ui) {
    this.ui = ui; this.sc = scene; const mat = (f, o) => new THREE.ShaderMaterial(Object.assign({ transparent: true, depthWrite: false, side: 2, uniforms: { uT: { value: 0 }, uA: { value: 0 } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*viewMatrix*vec4((modelMatrix*vec4(position,1.)).xyz,1.); }', fragmentShader: 'varying vec2 vU; uniform float uT,uA; ' + f }, o));
    /* 风道：一条发亮的水带，亮纹往前跑 */
    const g = new THREE.PlaneGeometry(1, 1, 6, 60); this.lm = mat('void main(){ float e=smoothstep(0.,.12,vU.x)*smoothstep(1.,.88,vU.x); float s=fract(vU.y*11.-uT*1.6+abs(vU.x-.5)*1.5); float k=smoothstep(.55,.9,s)*smoothstep(1.,.95,s); float ed=smoothstep(.16,.02,vU.x)+smoothstep(.84,.98,vU.x); float a=(.07+.5*k)*e+ed*.55*e; a*=smoothstep(0.,.05,vU.y)*smoothstep(1.,.9,vU.y); gl_FragColor=vec4(mix(vec3(.25,1.,.85),vec3(.9,1.,1.),k),a*uA); }'); this.lane = new THREE.Mesh(g, this.lm); this.lane.frustumCulled = false; this.lane.renderOrder = 2; this.lane.visible = false; scene.add(this.lane);
    /* 彩虹：在太阳对面 */
    this.bm = mat('void main(){ float h=vU.x; vec3 c=clamp(vec3(abs(h*6.-3.)-1.,2.-abs(h*6.-2.),2.-abs(h*6.-4.)),0.,1.); float a=smoothstep(0.,.25,vU.x)*smoothstep(1.,.75,vU.x); gl_FragColor=vec4(c,a*uA*.42); }', { blending: THREE.AdditiveBlending }); const rb = new THREE.PlaneGeometry(1, 1, 1, 60), p = rb.attributes.position, u = rb.attributes.uv; for (let i = 0; i < p.count; i++) { const a = u.getY(i) * Math.PI, r = 1000 + (1 - u.getX(i)) * 95; p.setXYZ(i, Math.cos(a) * r, Math.sin(a) * r, 0); u.setX(i, .02 + u.getX(i) * .8); } this.bow = new THREE.Mesh(rb, this.bm); this.bow.frustumCulled = false; this.bow.visible = false; scene.add(this.bow);
    /* 雨 */
    this.N = 420; const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.N * 6), 3)); this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#cfe0ea', transparent: true, opacity: .4, depthWrite: false, fog: false })); this.rain.frustumCulled = false; this.rain.visible = false; scene.add(this.rain); this.dr = Array.from({ length: this.N }, () => [R0() * 26, R0() * 14, R0() * 26]);
    /* 鲸 */
    const w = new THREE.Group(), dk = new THREE.MeshStandardMaterial({ color: '#2b3d49', roughness: .35 }), lt = new THREE.MeshStandardMaterial({ color: '#c9d2d2', roughness: .5 }), b = new THREE.SphereGeometry(1, 26, 18).scale(1.55, 1.5, 6.2), q = b.attributes.position; for (let i = 0; i < q.count; i++) { const z = q.getZ(i); if (z > 0) { const k = 1 - .78 * Math.pow(z / 6.2, 1.3); q.setX(i, q.getX(i) * k); q.setY(i, q.getY(i) * k); } } b.computeVertexNormals(); const add = (g, m) => { const o = new THREE.Mesh(g, m); o.layers.enable(1); w.add(o); }; add(b, dk); add(new THREE.SphereGeometry(1, 20, 12).scale(1.32, 1.1, 3.9).translate(0, -.52, -1.6), lt); for (const k of [-1, 1]) { add(new THREE.SphereGeometry(1, 10, 8).scale(2.3, .14, .62).rotateZ(-k * .5).rotateY(-k * .4).translate(k * 2.7, -1.2, -1.4), dk); add(new THREE.SphereGeometry(1, 10, 6).scale(1.5, .12, .7).rotateY(k * .55).translate(k * 1.2, 0, 6.5), dk); } this.whale = w; w.visible = false; scene.add(w);
    this.best = ui.best(); this.reset();
  }
  reset() { this.n = 0; this.pts = 0; this.T = 0; this.ev = null; this.next = 14 + R0() * 14; this.last = ''; this.storm = 0; this.surge = 1; this.bowT = 0; this.near = new Map(); this.wallT = 0; this.wd0 = null; this.wdT = null; this.lane.visible = this.rain.visible = this.whale.visible = this.bow.visible = false; this.inLane = 0; }
  /* 连击：7 秒内接上下一个就往上叠，撞了就断 */
  hit(name, v, cls) { if (this.mute) return; this.n++; const m = Math.min(10, 1 + Math.floor(this.n / 2)); this.pts += v * m; this.T = 7; this.ui.combo(this.n, name, cls); }
  end(crash) { if (!this.n) return; const n = this.n, p = this.pts; this.n = 0; this.pts = 0; this.T = 0; const rec = p > this.best && n > 2; if (rec) this.best = p; this.ui.end(n, p, rec, crash); }
  start(k, s) {
    const e = { k, t: 0 };
    if (k === 'lane') { let ok = null; for (let i = 0; i < 40 && !ok; i++) { const off = (R0() - .5) * 1.1, h = s.h + off, A = Math.abs(wrap(s.wa - h)) / D; if (A < 66 || A > 148) continue; const a0 = s.h + (R0() - .5) * .5, x = s.x + Math.sin(a0) * 42, z = s.z - Math.cos(a0) * 42; let L = 0; while (L < 150 && [-5, 0, 5].every(o => free(x + Math.sin(h) * L + Math.cos(h) * o, z - Math.cos(h) * L + Math.sin(h) * o, 2))) L += 6; if (L >= 66) ok = { x, z, h, L }; } if (!ok) return false; Object.assign(e, ok, { T: 26 }); this.lane.visible = true; }
    else if (k === 'surge') { if (G.inDense(s.x, s.z, 60)) return false; e.T = 24; } else if (k === 'storm') { e.T = 28; }
    else if (k === 'shift') { this.wd0 = s.wd; let d = (R0() < .5 ? -1 : 1) * (15 + R0() * 13) * D; if (Math.abs(wrap(s.wd + d - 45 * D)) > 32 * D) d = -d; this.wdT = s.wd + d; e.T = 7; e.dir = d; }
    else if (k === 'dolphin') { if (G.depthAt(s.x, s.z) < 2.2 || s.sp < 4 || G.inDense(s.x, s.z, 0)) return false; e.T = 17; e.c = 0; }
    else if (k === 'whale') { const a = s.h + (R0() < .5 ? -1 : 1) * (.35 + R0() * .25), x = s.x + Math.sin(a) * 62, z = s.z - Math.cos(a) * 62; if (G.depthAt(x, z) < 7 || !free(x, z, 14)) return false; Object.assign(e, { x, z, h: s.h + (R0() < .5 ? 1.2 : -1.2), T: 5.2 }); }
    this.ev = e; this.last = k; this.ui.event(k, e); return true;
  }
  update(dt, s, cam, world) {
    /* 贴边、飞越 */
    if (this.n && (this.T -= dt * (s.gl ? .8 : 1)) <= 0) this.end(false);
    for (const o of s.solids) { const dx = s.x - o.x, dz = s.z - o.z, R = o.r + 6; if (Math.abs(dx) > R || Math.abs(dz) > R) { if (this.near.size && this.near.has(o)) this.near.delete(o); continue; } const d = Math.hypot(dx, dz) - o.r - .8; let m = this.near.get(o); if (!m) this.near.set(o, m = { d, t: s.t, done: false }); if (m.done) continue; if (s.hitT > 0) { m.done = true; continue; }
      if (o.low && s.alt > .25 && d < -.2) { m.done = true; this.hit('飞越', 25, 'h'); if (this.ui.over) this.ui.over(o); } else if (d < m.d) m.d = d; else if (d > m.d + .25) { m.done = true; if (m.d < 2.6 && s.sp > 5 && s.alt < .3) { const g = Math.max(.1, m.d); this.hit('擦边 ' + g.toFixed(1) + ' 米', g < 1 ? 30 : g < 1.8 ? 18 : 10, g < 1 ? 'h' : 'g'); } } }
    if (s.sp > 5.5 && s.alt < .3) { const px = Math.cos(s.crs), pz = Math.sin(s.crs); if (G.landAt(s.x + px * 6.5, s.z + pz * 6.5) > 1 || G.landAt(s.x - px * 6.5, s.z - pz * 6.5) > 1) { if ((this.wallT += dt) > 1.1) { this.wallT = -1; this.hit('贴岸', 15, 'g'); } } else this.wallT = 0; }
    /* 意外 */
    if (!this.ev) { if (!this.hold && s.sp > 2 && !s.mv && (this.next -= dt) <= 0) { const w = { lane: 34, surge: 15, storm: 13, shift: 14, dolphin: 16, whale: 8 }, L = []; for (const k in w) if (k !== this.last) for (let i = 0; i < w[k]; i++) L.push(k); if (!this.start(pick(L), s)) this.next = 1.5; } }
    else { const e = this.ev; e.t += dt; DO[e.k].call(this, dt, s, e, world); if (e.t > e.T) { if (e.k === 'storm') this.bowT = 40; this.ev = null; this.next = 13 + R0() * 24; this.lane.visible = this.whale.visible = false; } }
    const e = this.ev, K = 1 - Math.exp(-dt * .8); this.storm += ((e && e.k === 'storm' && e.t < e.T - 4 ? 1 : 0) - this.storm) * K; this.surge += ((e && e.k === 'surge' && e.t < e.T - 5 ? 2.3 : 1) - this.surge) * K * .8; if (this.wdT != null) { const d = wrap(this.wdT - s.wd); s.wd += clamp(d, -dt * 5.5 * D, dt * 5.5 * D); if (Math.abs(d) < .002) this.wdT = null; world.places.rot.forEach(q => q.parent.rotation.y = -s.wd); world.U.uWdir.value.set(-Math.sin(s.wd), Math.cos(s.wd)); }
    this.inLane = Math.max(0, this.inLane - dt); s.rushK = Math.min(1.36, (this.inLane > 0 ? 1.26 : 1) * (1 + .1 * this.storm) * (1 + .012 * Math.min(8, this.n))); s.hopK = this.surge > 1.4 ? 1.2 : 1;
    this.sky(dt, s, cam, world);
  }
  lane_(e, s) { const dx = s.x - e.x, dz = s.z - e.z, u = Math.sin(e.h), v = -Math.cos(e.h); return [dx * u + dz * v, dx * -v + dz * u]; }
  lane_mesh(e, s) { const p = this.lane.geometry.attributes.position, u = Math.sin(e.h), v = -Math.cos(e.h); for (let j = 0, i = 0; j <= 60; j++) for (let k = 0; k <= 6; k++, i++) { const a = (1 - j / 60) * e.L, b = (k / 6 - .5) * 11, x = e.x + u * a - v * b, z = e.z + v * a + u * b; p.setXYZ(i, x, waveAt(s.waves, x, z, s.t, O).y + .16, z); } p.needsUpdate = true; }
  sky(dt, s, cam, world) {
    const on = this.storm > .03; this.rain.visible = on; if (on) { const p = this.rain.geometry.attributes.position.array, c = cam.position, wx = -Math.sin(s.wa) * 7, wz = Math.cos(s.wa) * 7, m = (v, n) => ((v % n) + n) % n; this.dr.forEach((d, i) => { d[0] += wx * dt; d[1] -= 15 * dt; d[2] += wz * dt; const x = c.x + m(d[0] - c.x, 26) - 13, y = c.y + m(d[1] - c.y, 14) - 6, z = c.z + m(d[2] - c.z, 26) - 13, q = i * 6; p[q] = x; p[q + 1] = y; p[q + 2] = z; p[q + 3] = x - wx * .035; p[q + 4] = y + .55; p[q + 5] = z - wz * .035; }); this.rain.geometry.attributes.position.needsUpdate = true; this.rain.material.opacity = .42 * this.storm; }
    this.bowT -= dt; const A = this.bowT > 0 ? smooth(0, 8, this.bowT) * smooth(40, 34, this.bowT) * (1 - this.storm) : 0; this.bow.visible = A > .01; if (A > .01) { const u = world.U.uSun.value, l = Math.hypot(u.x, u.z) || 1; this.bow.position.set(s.x - u.x / l * 1900, -160 - u.y * 420, s.z - u.z / l * 1900); this.bow.rotation.y = Math.atan2(u.x, u.z); this.bm.uniforms.uA.value = A; }
  }
}
G.Rush = Rush;
/* 每种意外每帧做的事 */
const DO = {
  lane(dt, s, e) { this.lane_mesh(e, s); this.lm.uniforms.uT.value = s.t; this.lm.uniforms.uA.value = smooth(0, 1.2, e.t) * smooth(e.T, e.T - 3, e.t); const [a, b] = this.lane_(e, s); if (a > 0 && a < e.L && Math.abs(b) < 6) { if (!e.in) { e.in = 1; this.hit('进风道', 20, 'h'); this.ui.boost(); } this.inLane = 1.6; e.T = Math.max(e.T, e.t + 3); } else if (e.in && e.t < e.T - 2.5) e.T = e.t + 2.5; if (!e.in && a > e.L + 8) e.T = Math.min(e.T, e.t + 2); },
  surge() { }, storm() { }, shift() { },
  dolphin(dt, s, e, world) { const P = world.places; if (e.t < 1 && !e.s) { e.s = 1; P.dt = 0; P.dh = null; } if (e.t > 9 && e.s === 1) { e.s = 2; P.dt = 0; P.dh = null; for (const k of P.dol) k.o.visible = false; } e.c += dt; if (e.c > 4 && s.sp > 5 && P.dh && Math.hypot(P.dh.x - s.x, P.dh.z - s.z) < 32) { e.c = 0; this.hit('海豚同行', 15, 'g'); } },
  whale(dt, s, e) { const w = this.whale, t = e.t - 1.2; if (t < 0) { if (Math.random() < dt * 20) this.ui.splash(e.x + (R0() - .5) * 7, 0, e.z + (R0() - .5) * 7, 8, 1.6); return; } const u = t / 2.9; w.visible = u < 1; if (u >= 1) { if (!e.b) { e.b = 1; for (let i = 0; i < 8; i++) this.ui.splash(e.x + Math.sin(e.h) * 11 + (R0() - .5) * 9, .3, e.z - Math.cos(e.h) * 11 + (R0() - .5) * 9, 46, 6); this.ui.boom(); if (Math.hypot(e.x - s.x, e.z - s.z) < 60) this.hit('鲸跃', 40, 'h'); } return; } if (!e.a) { e.a = 1; for (let i = 0; i < 5; i++) this.ui.splash(e.x + (R0() - .5) * 5, .3, e.z + (R0() - .5) * 5, 40, 5); } const y = -7.5 + Math.sin(u * Math.PI) * 9.6; w.position.set(e.x + Math.sin(e.h) * u * 11, y, e.z - Math.cos(e.h) * u * 11); w.rotation.set(lerp(1.2, .12, smooth(.35, 1, u)), -e.h, smooth(.3, 1, u) * 1.5, 'YXZ'); }
};
})(window);
