/* 镜头上的水滴：先把水滴的折射方向画进一张小图，最后合成时读一次，手机上也便宜 */
(function (G) {
'use strict';
const MAX = 44, R = Math.random;
class Lens {
  constructor() {
    this.d = []; this.n = 0; this.q = 0; this.rt = new THREE.WebGLRenderTarget(768, 384, { depthBuffer: false, stencilBuffer: false }); this.sc = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); g.setAttribute('a', this.a); g.setAttribute('b', this.b); this.g = g;
    this.m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uAs: { value: 2 } }, vertexShader: 'attribute vec4 a,b; uniform float uAs; varying vec2 p; varying vec3 k; void main(){ p=position.xy*1.25; k=vec3(a.w,b.z,b.w); vec2 q=p*a.z*vec2(1.,b.x); float c=cos(b.y),s=sin(b.y); q=vec2(q.x*c-q.y*s,q.x*s+q.y*c); gl_Position=vec4(a.xy+q*vec2(1./uAs,1.),0.,1.); }',
      fragmentShader: 'varying vec2 p; varying vec3 k; void main(){ float t=atan(p.y,p.x); float w=1.+.09*sin(t*2.+k.y)+.06*sin(t*3.+k.y*2.3)+.03*sin(t*5.-k.y); vec2 q=p; q.x*=1.+max(0.,p.y)*k.z; float l=length(q)/w; if(l>1.) discard; gl_FragColor=vec4(q/w*.5+.5,1.,smoothstep(1.,.72,l)*k.x); }' });
    const o = new THREE.Mesh(g, this.m); o.frustumCulled = false; this.sc.add(o);
  }
  clear() { this.d.length = 0; this.n = 0; this.q = 0; }
  /* 大多落在画面四周，中间留给前方的路 */
  add(big, v) { if (this.d.length >= MAX) this.d.shift(); let x, y, i = 0; do { x = R() * 2 - 1; y = R() * 2 - 1; } while (Math.hypot(x * .95, y) < .52 + R() * .3 && i++ < 12); const r = big ? .085 + R() * .085 : .024 + R() * .04; this.d.push({ x, y, r, s: r, t: 0, T: big ? 1.6 + R() * 1.6 : 1 + R() * 1.5, run: big && R() < .55 ? .15 + R() * .3 : 0, p: R() * 6.3, v: v || 0 }); }
  burst(k) { const n = Math.round(9 + 17 * k); for (let i = 0; i < n; i++) this.add(R() < .42, .3); }
  /* rate：每秒溅上来几滴；wind：速度越快，水滴越往外跑 */
  update(dt, rate, wind) {
    this.q += rate * dt; while (this.q >= 1) { this.q--; this.add(R() < .3); }
    let n = 0; const A = this.a.array, B = this.b.array; this.d = this.d.filter(d => (d.t += dt) < d.T && d.y > -1.15 && Math.abs(d.x) < 1.15);
    for (const d of this.d) { const out = wind * (.12 + d.s * 2.4), l = Math.hypot(d.x, d.y) || 1; const vx = d.x / l * out, vy = d.y / l * out - d.run * (.35 + .65 * Math.max(0, Math.sin(d.t * 5 + d.p))) * Math.min(1, d.t * 3); d.x += vx * dt; d.y += vy * dt; const sp = Math.hypot(vx, vy), g = Math.min(1, d.t / .06), f = Math.min(1, (d.T - d.t) / .45), i = n * 4; A[i] = d.x; A[i + 1] = d.y; A[i + 2] = d.r * (.7 + .3 * g) * (.6 + .4 * f); A[i + 3] = g * f; B[i] = 1 + Math.min(1.1, sp * 2.4); B[i + 1] = sp > .03 ? Math.atan2(vy, vx) + Math.PI / 2 : 0; B[i + 2] = d.p; B[i + 3] = Math.min(.9, sp * 2); n++; }
    this.n = n; this.g.instanceCount = n; this.a.needsUpdate = this.b.needsUpdate = true;
  }
  draw(rn, as) { if (!this.n) return; this.m.uniforms.uAs.value = as; const c = rn.getClearColor(new THREE.Color()), a = rn.getClearAlpha(), ac = rn.autoClear; rn.autoClear = false; rn.setRenderTarget(this.rt); rn.setClearColor(new THREE.Color().setRGB(.5, .5, 0), 0); rn.clear(); rn.render(this.sc, this.cam); rn.setClearColor(c, a); rn.autoClear = ac; }
}
G.Lens = Lens;
})(window);
