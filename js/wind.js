/* 画在水面上的风：板子周围一圈，风从箭头那边来，红色一段是顶风区，绿色一段是这一步该做动作的角度 */
(function (G) {
'use strict';
const { waveAt, clamp, lerp, D } = G.WS;
class WindRing {
  constructor(scene) {
    const N = this.N = 120, n = (N + 1) * 2, g = this.g = new THREE.BufferGeometry(), id = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); for (let i = 0; i < N; i++) { const a = i * 2; id.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } g.setIndex(id);
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: 2, fog: false }); this.m = new THREE.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = 2; scene.add(this.m);
    const s = new THREE.Shape(); s.moveTo(0, .62); s.lineTo(.62, -.2); s.lineTo(.62, -.62); s.lineTo(0, .18); s.lineTo(-.62, -.62); s.lineTo(-.62, -.2); this.ch = [0, 1, 2, 3].map(() => { const c = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, depthWrite: false, side: 2, fog: false })); c.renderOrder = 3; c.frustumCulled = false; scene.add(c); return c; });
    const p = new THREE.Shape(); p.moveTo(0, .55); p.lineTo(.3, 0); p.lineTo(-.3, 0); this.nose = new THREE.Mesh(new THREE.ShapeGeometry(p).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, side: 2, fog: false })); this.nose.renderOrder = 3; scene.add(this.nose); this.o = { y: 0, sx: 0, sz: 0 }; this.on = true; this.k = 0;
  }
  show(v) { this.m.visible = this.nose.visible = v; for (const c of this.ch) c.visible = v; }
  put(c, s, r, a, rot) { const x = s.x + Math.sin(a) * r, z = s.z - Math.cos(a) * r; waveAt(s.waves, x, z, s.t, this.o); c.position.set(x, this.o.y + .2, z); c.rotation.set(0, -rot, 0); }
  update(dt, s) {
    const vis = s.alt < .3; this.show(vis); if (!vis) return; const P = this.g.attributes.position, C = this.g.attributes.color, N = this.N, w = s.mv && s.cue ? s.cue : s.gl || s.canG ? { lo: G.GLIDE.a[0], hi: G.GLIDE.a[1] } : null, A = Math.abs(s.a) / D; this.k += ((w || Math.abs(s.r) > .12 || A < 48 ? 1 : .55) - this.k) * Math.min(1, dt * 4); const K = this.k;
    for (let i = 0; i <= N; i++) { const d = (i / N) * 360 - 180, h = s.wa + d * D, ab = Math.abs(d), no = ab < 40, tick = [45, 90, 135, 180].some(t => Math.abs(ab - t) < 1.6); let R = 1, g = 1, b = 1, al = tick ? .95 : .26, r0 = tick ? 3.3 : 3.72, r1 = 4; if (no) { R = 1; g = .27; b = .16; al = .62; r0 = 3.45; }
      if (w && w.lo != null) { const as = -d * s.sd; const q = as < -90 ? as + 360 : as; if (q >= w.lo && q <= w.hi) { R = .3; g = 1; b = .7; al = 1; r0 = 3.2; } }
      const sh = Math.sin(h), ch = Math.cos(h); waveAt(s.waves, s.x + sh * 3.8, s.z - ch * 3.8, s.t, this.o); const y = this.o.y + .15; P.setXYZ(i * 2, s.x + sh * r0, y, s.z - ch * r0); P.setXYZ(i * 2 + 1, s.x + sh * r1, y, s.z - ch * r1); C.setXYZW(i * 2, R, g, b, al * K); C.setXYZW(i * 2 + 1, R, g, b, al * K); }
    P.needsUpdate = C.needsUpdate = true; this.ch.forEach((c, i) => { const u = (s.t * .55 + i / 4) % 1; this.put(c, s, lerp(8.6, 4.5, u), s.wa, s.wa + Math.PI); c.material.opacity = Math.sin(Math.PI * u) * .95; c.scale.setScalar(1.35 + .25 * clamp(s.gust, 0, 1)); }); this.put(this.nose, s, 3.05, s.h, s.h); this.nose.material.opacity = .95 * K; this.nose.material.color.set(A < 40 ? '#ff5a36' : '#ffffff');
  }
}
G.WindRing = WindRing;
})(window);
