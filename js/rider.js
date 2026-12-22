/* 板、帆、水手：程序化模型 + 关节解算，姿势全部由物理状态推出 */
(function (G) {
'use strict';
const { clamp, lerp, smooth, waveAt, D } = G.WS;
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const std = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .6 }, o));
const MASTZ = -0.12;
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/* Techno 293：长 2.93、宽 0.79 米。桅杆座距板尾约 1.34 米；中央板、六个脚套、46 厘米尾鳍 */
const NOSE = -1.71, LEN = 2.93, HW = [.09, .272, .335, .368, .386, .394, .396, .391, .376, .342, .278, .178];
const boardHW = z => { const q = clamp((z - NOSE) / LEN, 0, 1) * (HW.length - 1), i = Math.min(HW.length - 2, Math.floor(q)), f = q - i, a = HW[Math.max(0, i - 1)], b = HW[i], c = HW[i + 1], d = HW[Math.min(HW.length - 1, i + 2)]; if (q < 1) return HW[1] * Math.pow(q, .42); return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };
const STRAP = { f: [.25, .56], b: [.18, .93], u: [.3, .14] };
/* 对手的板和帆：同色共用一张小图 */
const TX = {}; function shared(k, lo, w, h, f) { return lo ? TX[k] || (TX[k] = canvas(w / 2, h / 2, c => { c.scale(.5, .5); f(c, w, h); })) : canvas(w, h, f); }
function boardMesh(pal, lo) {
  const g = new THREE.Group(), N = 60, R = 22, p = [], uv = [], id = [], rock = t => .2 * Math.pow(1 - Math.min(1, t / .5), 2.3) + .012 * Math.pow(t, 6), at = i => { const q = i / N; return q - .13 * Math.sin(q * Math.PI * 2); }; // 两头密一些，轮廓才圆
  for (let i = 0; i <= N; i++) { const t = at(i), z = NOSE + t * LEN, w = boardHW(z) * (i === N ? .8 : 1), th = .066 * Math.pow(Math.sin(Math.PI * clamp(t * .9 + .05, 0, 1)), .33); for (let j = 0; j <= R; j++) { const a = j / R * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), x = Math.sign(c) * Math.pow(Math.abs(c), .5) * w, y = Math.sign(q) * Math.pow(Math.abs(q), .7) * th; p.push(x, y + rock(t), z); uv.push(q >= -.05 ? .5 + x / .42 * .47 : .006, 1 - t); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) { const a = i * (R + 1) + j, b = a + 1, c = a + R + 1, d = c + 1; id.push(a, b, c, b, d, c); }
  const cap = (i, f) => { const o = p.length / 3, b = i * (R + 1); let y = 0; for (let j = 0; j < R; j++) y += p[(b + j) * 3 + 1] / R; p.push(0, y, p[b * 3 + 2]); uv.push(.5, 1 - at(i)); for (let j = 0; j < R; j++) f ? id.push(o, b + j, b + j + 1) : id.push(o, b + j + 1, b + j); }; cap(0, true); cap(N, false);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(id); geo.computeVertexNormals();
  const tex = shared('b' + pal.a + pal.b, lo, 512, 1788, (c, w, h) => {
    const X = x => (.5 + x / .42 * .47) * w, Z = z => (z - NOSE) / LEN * h, pg = (col, ...q) => { c.fillStyle = col; c.beginPath(); q.forEach(([x, z], i) => c[i ? 'lineTo' : 'moveTo'](X(x), Z(z))); c.fill(); };
    const px = w * .47 / .42, ru = (k, z, x, f) => { c.save(); c.translate(X(k * x), Z(z)); c.rotate(k > 0 ? -Math.PI / 2 : Math.PI / 2); f(); c.restore(); }; // px：一米是多少像素；ru：沿着板边写字，从外侧看是正的
    c.fillStyle = '#fdfdfb'; c.fillRect(0, 0, w, h); c.lineJoin = 'round';
    /* 板头灰色镶边和眼形标 */
    { const q = []; for (let z = -1.66; z < -1.34; z += .02) q.push([boardHW(z) - .05, z]); q.push([.255, -1.33], [.235, -1.27]); const ln = (col, lw) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); [...q.slice().reverse().map(([x, z]) => [-x, z]), ...q].forEach(([x, z], i) => c[i ? 'lineTo' : 'moveTo'](X(x), Z(z))); c.stroke(); }; ln('#8fa0ad', 17); ln('#d3dbe0', 7); pg('#b9c2c8', [-.1, -1.69], [.1, -1.69], [.13, -1.62], [-.13, -1.62]); }
    c.save(); c.translate(X(0), Z(-1.33)); c.fillStyle = '#1c2226'; c.beginPath(); c.ellipse(0, 0, .105 * px, .05 * px, 0, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.ellipse(.012 * px, 0, .036 * px, .03 * px, 0, 0, 7); c.fill(); c.fillStyle = '#8d979d'; c.beginPath(); c.arc(.012 * px, 0, .012 * px, 0, 7); c.fill(); c.restore();
    /* 两侧板边的字和橙色条：ONE DESIGN / T / 293 */
    for (const k of [-1, 1]) {
      ru(k, -.62, .27, () => { const f = k > 0 ? 1 : -1; c.fillStyle = pal.a; c.beginPath(); c.moveTo(-190, -40); c.lineTo(36, -40); c.lineTo(28, -14); c.lineTo(-26, -14); c.lineTo(-40, 42); c.lineTo(-74, 42); c.lineTo(-60, -14); c.lineTo(-190, -14); c.fill(); c.textAlign = 'left'; c.lineWidth = 7; c.strokeStyle = pal.a; c.fillStyle = '#e8ecee'; c.font = 'italic 900 50px Arial'; c.strokeText('ONE', 50, -8); c.fillText('ONE', 50, -8); c.fillStyle = '#76828b'; c.font = 'italic 800 34px Arial'; c.fillText('DESIGN', 2, 32); c.font = 'italic 900 40px Arial'; c.fillStyle = '#aab4ba'; c.fillText('293', -178, 26); });
      pg(pal.a, [k * .085, -.62], [k * .115, -.62], [k * .115, -.05], [k * .085, .1]); pg(pal.a, [k * .16, .3], [k * .33, .26], [k * .355, .3], [k * .345, .42], [k * .2, .45]);
    }
    /* 脚垫：每个脚套下一块灰色防滑垫 */
    const pad = (x, z, a, b) => { c.save(); c.beginPath(); c.ellipse(X(x), Z(z), a * px, b * px, 0, 0, 7); c.fillStyle = '#c3cbd0'; c.fill(); c.beginPath(); c.ellipse(X(x), Z(z), (a - .012) * px, (b - .012) * px, 0, 0, 7); c.fillStyle = '#6f7b84'; c.fill(); c.clip(); c.fillStyle = 'rgba(25,32,38,.55)'; for (let i = -14; i < 15; i++) for (let j = -18; j < 19; j++) c.fillRect(X(x) + i * 11 + (j & 1) * 5, Z(z) + j * 9, 6, 5); c.restore(); }; for (const k of [-1, 1]) { pad(k * .275, .13, .1, .115); pad(k * .225, .6, .125, .15); pad(k * .165, .93, .115, .16); }
    c.fillStyle = '#14191c'; c.fillRect(X(-.014), Z(-.62), X(.014) - X(-.014), Z(.02) - Z(-.62)); c.fillStyle = '#dfe4e6'; c.fillRect(0, 0, 9, h);
  });
  const m = new THREE.Mesh(geo, std('#fff', { map: tex, roughness: .26, envMapIntensity: 1.1 })); m.castShadow = m.receiveShadow = true; g.add(m); const blk = std('#15242c', { roughness: .4 });
  const blade = (pts, th) => { const q = new THREE.Shape(); pts.forEach((v, i) => q[i ? 'lineTo' : 'moveTo'](...v)); return new THREE.ExtrudeGeometry(q, { depth: th, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(th / 2, 0, 0); };
  g.add(new THREE.Mesh(blade([[0, 0], [.05, -.2], [.13, -.38], [.19, -.46], [.2, -.4], [.18, -.2], [.17, 0]], .012).translate(0, -.045, .9), blk));
  { const d = g.userData.dag = new THREE.Group(); d.add(new THREE.Mesh(blade([[0, .07], [-.01, -.1], [.05, -.42], [.13, -.6], [.22, -.6], [.24, -.3], [.2, .07]], .02), blk)); const hd = new THREE.Mesh(new THREE.BoxGeometry(.034, .06, .17).translate(0, .075, .09), blk); d.add(hd); d.position.set(0, 0, .1); g.add(d); const rim = new THREE.Mesh(new THREE.BoxGeometry(.03, .006, .62).translate(0, .065, .4), blk); g.add(rim); } // 中央板：顶风放下，快了收起
  const web = std('#1d2a31', { roughness: .8 }), pad = std('#3a464e', { roughness: .8 }); for (const k of [-1, 1]) for (const [q, ry] of [[STRAP.u, -.25], [STRAP.f, -.55], [STRAP.b, -.3]]) { const o = new THREE.Group(); o.add(new THREE.Mesh(new THREE.TorusGeometry(.082, .009, 8, 18, Math.PI).scale(1, .88, 4.2), web), new THREE.Mesh(new THREE.TorusGeometry(.0905, .004, 6, 18, Math.PI * .6).rotateZ(Math.PI * .2).scale(1, .9, 6), pad)); o.position.set(k * q[0], .056, q[1]); o.rotation.y = Math.PI / 2 + k * ry; o.children[0].castShadow = true; g.add(o); }
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.032, .055, .11, 14), std('#111')); base.position.set(0, .1, MASTZ); g.add(base); g.traverse(o => o.layers.enable(1)); return g;
}

class Rig {
constructor(pal, lo) { this.pal = pal; this.g = new THREE.Group(); this.g.rotation.order = 'ZXY'; this.lo = lo; this.nu = lo ? 8 : 24; this.nv = lo ? 12 : 42; this.build(); }
  /* T293 One Design 5.8：前缘 4.32 米、帆杆 1.90 米，照用户给的产品图：上半橙、下半透明白膜、白帆骨、宽平帆顶、斜帆脚 */
  build() {
    if (this.area) return; this.area = 5.8; this.g.clear(); this.Lm = 4.32; this.Lb = 1.82; this.bh = 1.25; this.foot = .12; this.bat = [.155, .335, .49, .63, .773, .916]; // 前缘处的高度，向后各抬高约 5%
    const carbon = std('#20272b', { roughness: .4 });
    this.curve = y => .10 * Math.pow(y / this.Lm, 2.2) * this.Lm * .55;
    const pts = []; for (let i = 0; i <= 12; i++) { const y = i / 12 * this.Lm; pts.push(V(0, y, this.curve(y))); }
    const mast = new THREE.Group(), seg = (y0, y1, rd, mt) => { const q = []; for (let i = 0; i <= 6; i++) { const y = lerp(y0, y1, i / 6); q.push(V(0, y, this.curve(y) + (rd > .025 ? .012 : 0))); } const o = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 12, rd, 10), mt); o.castShadow = true; mast.add(o); }, slv = c => std(c, { roughness: .5, emissive: c, emissiveIntensity: .18 }); seg(0, .24, .023, carbon); seg(.22, 1.08, .031, slv('#f6f6f3')); seg(1.06, 1.5, .023, carbon); seg(1.48, this.Lm, .03, slv(this.pal.a)); // 桅杆藏在前缘袋里，只在帆杆开口处和底部露出来
    const bz = this.curve(this.bh), bm = s => { const c = new THREE.CatmullRomCurve3([V(0, this.bh, bz - .09), V(s * .13, this.bh, bz + .12), V(s * .2, this.bh, bz + this.Lb * .45), V(s * .1, this.bh, bz + this.Lb * .88), V(0, this.bh, bz + this.Lb + .1)]); const g = new THREE.Group(), tl = new THREE.CatmullRomCurve3([.8, .85, .9, .95, 1].map(t => c.getPoint(t))); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 26, .0155, 8), std('#717d8b', { roughness: .45 })), new THREE.Mesh(new THREE.TubeGeometry(tl, 10, .0172, 8), std('#d3222a', { roughness: .4 }))); if (s > 0) { const h = new THREE.Mesh(new THREE.BoxGeometry(.085, .075, .13).translate(0, this.bh, bz - .035), std('#1a1e22', { roughness: .5 })); g.add(h); } g.children.forEach(o => o.castShadow = true); return g; };
    this.bz = bz; this.boomX = t => .2 * Math.sin(Math.PI * clamp(t * .86 + .1, 0, 1));
    const nu = this.nu, nv = this.nv, geo = this.geo = new THREE.BufferGeometry(), uv = [], id = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) uv.push(i / nu, j / nv); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; id.push(a, b, c, b, d, c); }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((nu + 1) * (nv + 1) * 3), 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(id);
    const pal = this.pal; this.tex = this.tex || shared('s' + pal.a, this.lo, 1024, 2048, (c, w, h) => { // u：前缘到帆尾；v：帆脚到帆顶
      c.clearRect(0, 0, w, h); const P = (col, al, ...q) => { c.globalAlpha = al; c.fillStyle = col; c.beginPath(); q.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x * w, (1 - y) * h)); c.closePath(); c.fill(); }, L = (col, lw, ...q) => { c.globalAlpha = 1; c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); q.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x * w, (1 - y) * h)); c.stroke(); }, B = this.bat, by = (i, u) => i ? B[i] + .05 * u : lerp(B[0], .012, u), O = pal.a;
      /* 透明白膜，中间偏蓝，四周是加强网格 */
      { const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(176,200,218,.52)'); gr.addColorStop(.6, 'rgba(214,227,236,.40)'); gr.addColorStop(1, 'rgba(244,247,249,.62)'); c.globalAlpha = 1; c.fillStyle = gr; c.fillRect(0, 0, w, h); }
      const mesh = (...q) => { P('#f3f6f7', .5, ...q); c.save(); c.clip(); c.globalAlpha = .5; c.strokeStyle = '#9fb0ba'; c.lineWidth = 1.6; for (let k = -h; k < w + h; k += 30) { c.beginPath(); c.moveTo(k, h); c.lineTo(k + h * .7, 0); c.stroke(); c.beginPath(); c.moveTo(k, h); c.lineTo(k - h * .7, 0); c.stroke(); } c.restore(); };
      mesh([0, 0], [1, 0], [1, .02], [.1, by(0, .1)], [0, B[0]]); mesh([.84, .03], [1, .0], [1, by(2, 1)], [.88, by(2, .88)]);
      /* 上半截橙色，前缘内侧一条灰蓝、帆尾一条网格 */
      P(O, .98, [0, by(2, 0)], [1, by(2, 1)], [1, 1], [0, 1]); c.save(); c.globalCompositeOperation = 'destination-out'; P('#000', 1, [.12, by(2, .12)], [.2, by(2, .2)], [.24, by(5, .24)], [.12, by(5, .12)]); P('#000', 1, [.87, by(2, .87)], [.975, by(2, .975)], [.975, .985], [.84, .985]); P('#000', 1, [.12, by(5, .12)], [.975, by(5, .975)], [.975, .985], [.12, .985]); c.restore();
      P('#c3d3de', .72, [.12, by(2, .12)], [.2, by(2, .2)], [.24, by(5, .24)], [.12, by(5, .12)]); mesh([.87, by(2, .87)], [.975, by(2, .975)], [.975, .985], [.84, .985]); mesh([.12, by(5, .12)], [.975, by(5, .975)], [.975, .985], [.12, .985]);
      /* 橙白斜条 */
      c.save(); c.beginPath(); [[.17, by(2, .17)], [.76, by(2, .76)], [.17, by(1, .17) + .01]].forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x * w, (1 - y) * h)); c.closePath(); c.clip(); for (let i = 0; i < 12; i++) { const y = by(2, .17) - .004 - i * .0132; L(i < 9 ? O : '#fff', 17 - i * .55, [.17, y], [.95, y + .19]); } c.restore();
      /* 前缘袋：上段橙，帆杆以下白；橙色包边 */
      P(O, 1, [0, by(1, 0)], [.115, by(1, .115)], [.12, 1], [0, 1]); P('#fbfbf9', .97, [0, 0], [.135, 0], [.115, by(1, .115)], [0, by(1, 0)]); L(O, 13, [0, .003], [1, .003]); L(O, 13, [.994, 0], [.994, 1]); L(O, 10, [0, .997], [1, .997]);
      for (let i = 0; i < 6; i++) L('#fdfdfb', i === 2 ? 13 : 19, [i > 1 ? .115 : .1, by(i, .1)], [.985, by(i, .985)]); L(O, 12, [0, by(2, 0) - .006], [.99, by(2, .99) - .006]); for (const v of [.705, .85]) L('#fdfdfb', 13, [.8, v + .04], [1, v + .05]); L('#fdfdfb', 13, [.8, .605], [1, .615]); L('rgba(250,252,253,.9)', 9, [.2, by(0, .2)], [.2, by(2, .2)]);
      /* T293 字标：红 T、白字黑边 */
      const logo = (x, y, k, rot) => { c.save(); c.globalAlpha = 1; c.translate(x * w, (1 - y) * h); c.rotate(rot); c.scale(k * 1.3, k); c.lineJoin = 'round'; const T = () => { c.beginPath(); c.moveTo(-122, -62); c.lineTo(96, -62); c.lineTo(80, -30); c.lineTo(-30, -30); c.lineTo(-54, 44); c.lineTo(-104, 44); c.lineTo(-80, -30); c.lineTo(-112, -30); c.closePath(); }; T(); c.strokeStyle = '#111'; c.lineWidth = 12; c.stroke(); c.fillStyle = '#e01b22'; c.fill(); c.font = 'italic 900 78px Arial'; c.textAlign = 'left'; c.lineWidth = 17; c.strokeText('293', -40, 44); c.fillStyle = '#fff'; c.fillText('293', -40, 44); c.restore(); };
      logo(.5, .862, .95, 0); logo(.068, .165, .72, -Math.PI / 2); c.save(); c.globalAlpha = 1; c.translate(.5 * w, (1 - .022) * h); c.scale(1.5, 1); c.textAlign = 'right'; c.font = '900 50px Arial'; c.fillStyle = '#e01b22'; c.fillText('5.8', -40, 0); c.textAlign = 'left'; c.font = '800 30px Arial'; c.fillStyle = '#15191c'; c.fillText('ONE DESIGN', -32, 0); c.restore();
    }); const sm = this.sm = new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, side: THREE.DoubleSide, roughness: .22, envMapIntensity: .9, emissive: '#ffffff', emissiveMap: this.tex, emissiveIntensity: .16, depthWrite: true, alphaTest: .05 });
    sm.onBeforeCompile = q => { const CH = THREE.ShaderChunk, f = k => CH[k].replace(/texture2D\( *(map|emissiveMap), *v\w+Uv *\)/, 'textureGrad( $1, suv, dFdx(vMapUv), dFdy(vMapUv) )'); q.fragmentShader = q.fragmentShader.replace('#include <map_fragment>', 'vec2 suv=vMapUv; bool bk=!gl_FrontFacing;\n#ifdef FLIP_SIDED\nbk=true;\n#endif\nif(bk){ if(suv.x>.3&&suv.x<.7&&suv.y>.822&&suv.y<.908) suv.x=1.-suv.x; else if(suv.x>.012&&suv.x<.112&&suv.y>.075&&suv.y<.255) suv.y=.33-suv.y; else if(suv.x>.24&&suv.x<.76&&suv.y>.014&&suv.y<.048) suv.x=1.-suv.x; }\n' + f('map_fragment')).replace('#include <emissivemap_fragment>', f('emissivemap_fragment')); }; // 帆号两面都是正的
    this.sail = new THREE.Mesh(geo, sm); this.sail.frustumCulled = false; this.sail.castShadow = true; const a = bm(1), b = bm(-1); a.castShadow = true; this.g.add(mast, a, b, this.sail); this.g.traverse(o => { o.layers.enable(1); o.frustumCulled = false; }); this.load = 0; this.lee = -1; this.shape(0, 0, 1, -1);
  }
  chord(v) { const C = [[0, .86], [.13, .95], [.27, 1], [.4, .945], [.545, .86], [.688, .735], [.83, .565], [.93, .43], [.975, .365], [1, .28]]; let i = 0; while (i < C.length - 2 && C[i + 1][0] < v) i++; return this.Lb * lerp(C[i][1], C[i + 1][1], clamp((v - C[i][0]) / (C[i + 1][0] - C[i][0]), 0, 1)); } // 从产品图上量的
  shape(t, load, luff, lee) {
    this.load += (load - this.load) * .15; this.lee += (lee - this.lee) * .14; const p = this.geo.attributes.position.array, nu = this.nu, nv = this.nv, L = this.load, B = this.bat; let k = 0;
    for (let j = 0; j <= nv; j++) {
      const v = j / nv, y0 = this.foot + v * (this.Lm - this.foot - .03), c = this.chord(v), tw = this.lee * (.04 + L * .3) * Math.pow(v, 1.7), ft = v < .27 ? .84 * (1 - v / .27) : 0, cb = lerp(1.1, .75, v);
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, w = u * c, vv = v > .3 ? v - .05 * u : v; let q = 0; while (q < 6 && B[q] < vv) q++; const a = q ? B[q - 1] : 0, e = q < 6 ? B[q] : 1, rb = Math.sin(Math.PI * clamp((vv - a) / (e - a), 0, 1)) * .016 * (.3 + L), camb = Math.sin(Math.PI * Math.pow(u, .62)) * c * (.055 + .07 * L) * cb * this.lee * (1 - luff * .55), fl = luff * u * (.03 + .1 * u) * c * Math.sin(u * 7 - t * 17 + v * 5) * (.5 + .5 * Math.sin(t * 2.7 + v * 3)); // 凸轮撑着前缘，抖帆时前半截也不塌
        p[k++] = camb + fl + rb * Math.sin(Math.PI * u) * this.lee + Math.sin(tw) * w; p[k++] = y0 + u * ft; p[k++] = this.curve(y0) + Math.cos(tw) * w;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals();
  }
  boom(t, side, out) { t *= .92; return out.set(side * this.boomX(t), this.bh, this.bz + t * this.Lb).applyQuaternion(this.g.quaternion).add(this.g.position); }
  mastPt(y, out) { return out.set(0, y, this.curve(y)).applyQuaternion(this.g.quaternion).add(this.g.position); }
}

/* 蒙皮人物：网格来自 js/body.js，骨骼由姿势解算直接给出 */
const GEO = {}; function bodyGeo(k) {
  if (GEO[k]) return GEO[k]; const b = BODY[k], D = (t, T) => new T(Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer), g = new THREE.BufferGeometry(), A = (n, a, z, q) => g.setAttribute(n, new THREE.BufferAttribute(a, z, q));
  A('position', Float32Array.from(D(b.p, Int16Array), v => v / 30000), 3); A('normal', D(b.nr, Int8Array), 3, true); A('color', Float32Array.from(D(b.c, Uint8Array), v => (v / 255) ** 2), 3); A('skinIndex', D(b.b, Uint8Array), 4); A('skinWeight', D(b.w, Uint8Array), 4, true); g.setIndex(new THREE.BufferAttribute(D(b.i, b.wide ? Uint32Array : Uint16Array), 1)); return GEO[k] = g;
}
function headGeo(k) { if (GEO[k]) return GEO[k]; const b = BODY[k], D = (t, T) => new T(Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer), g = new THREE.BufferGeometry(), A = (n, a, z, q) => g.setAttribute(n, new THREE.BufferAttribute(a, z, q)); A('position', Float32Array.from(D(b.p, Int16Array), v => v / 120000), 3); A('normal', D(b.nr, Int8Array), 3, true); A('uv', Float32Array.from(D(b.uv, Uint16Array), v => v / 32000), 2); g.setIndex(new THREE.BufferAttribute(D(b.i, b.wide ? Uint32Array : Uint16Array), 1)); return GEO[k] = g; }
let FT = null, FQ = []; function faceTex(cb) { if (FT) return cb(FT); FQ.push(cb); if (FQ.length > 1) return; const o = {}, ld = (k, s) => { const i = new Image(); i.onload = () => { const t = o[k] = new THREE.Texture(i); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; if (s) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; if (o.map && o.bump && o.riv) { FT = o; FQ.forEach(f => f(o)); } }; i.src = 'data:image/jpeg;base64,' + BODY.tex[k]; }; ld('map', true); ld('riv', true); ld('bump'); }
const BN = ['pel', 'chest', 'head', 'uaR', 'faR', 'hR', 'thR', 'shR', 'fR', 'uaL', 'faL', 'hL', 'thL', 'shL', 'fL'];
const frame = (() => { const x = V(), y = V(), z = V(); return (o, d, p, m) => { y.copy(d).normalize(); z.copy(p).addScaledVector(y, -p.dot(y)); if (z.lengthSq() < 1e-6) z.set(0, 0, 1).addScaledVector(y, -y.z); z.normalize(); x.crossVectors(y, z); return m.makeBasis(x, y, z).setPosition(o); }; })();
const REST = (() => { const R = {}, F = (n, o, d, p) => { R[n] = frame(o, d, p, new THREE.Matrix4()).invert(); }, fw = V(0, 0, -1); F('pel', V(), UP, fw); F('chest', V(0, .5, 0), UP, fw); F('head', V(0, .592, -.004), UP, fw); for (const [e, s] of [['R', 1], ['L', -1]]) { const X = V(s, 0, 0), dn = V(0, -1, 0); F('ua' + e, V(s * .185, .445, 0), X, dn); F('fa' + e, V(s * .475, .445, 0), X, dn); F('h' + e, V(s * .779, .43, 0), X, fw); F('th' + e, V(s * .085, -.03, 0), dn, fw); F('sh' + e, V(s * .085, -.47, 0), dn, fw); F('f' + e, V(s * .085, -.91, 0), dn, fw); } return R; })();
const q0 = new THREE.Quaternion(), t0 = V(), t1 = V(), t2 = V(), t3 = V();
const t0g = s => s.t * 9;
function span(m, a, b) { t0.subVectors(b, a); const l = t0.length() || 1e-4; m.position.copy(a); m.quaternion.setFromUnitVectors(UP, t0.multiplyScalar(1 / l)); m.scale.set(1, l, 1); }
function ik(a, b, l1, l2, pole, mid) { // 求肘/膝
  t1.subVectors(b, a); let d = t1.length(); const mx = l1 + l2 - .004; if (d > mx) { t1.multiplyScalar(mx / d); b.copy(a).add(t1); d = mx; } if (d < .05) d = .05; t1.normalize(); const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); t2.copy(pole).addScaledVector(t1, -pole.dot(t1)).normalize(); mid.copy(a).addScaledVector(t1, x).addScaledVector(t2, h);
}

/* 给客人穿 T 恤和短裤：按静止姿势的位置上色，衣服比皮肤稍微鼓出来 */
function dress(h, pal) {
  h.uniforms.uSh = { value: new THREE.Color(pal.shirt) }; h.uniforms.uPa = { value: new THREE.Color(pal.pants || '#28414f') };
  h.vertexShader = 'varying vec2 vDr;\n' + h.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float ax=abs(position.x); float a=smoothstep(-.10,-.085,position.y)*(1.-smoothstep(.375,.39,ax))*(1.-smoothstep(.485,.50,position.y+max(0.,.07-ax)*.6)); float b=(1.-step(-.10,position.y))*smoothstep(-.40,-.39,position.y)*step(ax,.3); vDr=vec2(a,b); transformed+=objectNormal*(a*.017+b*.02); }');
  h.fragmentShader = 'uniform vec3 uSh,uPa; varying vec2 vDr;\n' + h.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(mix(diffuseColor.rgb,uPa,smoothstep(.4,.6,vDr.y)),uSh,smoothstep(.4,.6,vDr.x));');
}
class Rider {
  constructor(scene, o) {
    o = o || {}; const pal = Object.assign({ a: '#f0701a', b: '#60738f', c: '#ffffff', n: 'AU 45' }, o.pal), lo = !!o.lo; this.lo = lo;
    this.root = new THREE.Group(); scene.add(this.root); this.board = boardMesh(pal, this.lo); this.root.add(this.board); this.rig = new Rig(pal, lo); this.rig.g.position.set(0, .15, MASTZ); this.root.add(this.rig.g); this.theta = 0; this.psi = 0; this.phi = 0; this.sheen = 0;
    const mat = this.skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .56, clearcoat: 0, clearcoatRoughness: .22, sheen: .25, sheenRoughness: .5, sheenColor: new THREE.Color('#ff8a5c') }); if (pal.skin) mat.color.set(pal.skin);
    mat.onBeforeCompile = h => { h.fragmentShader = h.fragmentShader.replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n#if NUM_DIR_LIGHTS > 0\n{ float nl=dot(normal,directionalLights[0].direction); reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*vec3(.13,.035,.012)*smoothstep(-.45,.1,nl)*smoothstep(.55,.05,nl); reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.62,.58,.55)*(1.-.75*smoothstep(-.1,.6,nl)); }\n#endif'); if (pal.shirt) dress(h, pal); }; if (pal.shirt) mat.customProgramCacheKey = () => 'dress'; // 明暗交界处的皮下散射
    const bones = BN.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }), I = BN.map(() => new THREE.Matrix4()); this.bone = {}; BN.forEach((n, i) => this.bone[n] = bones[i]);
    const m = this.mesh = new THREE.SkinnedMesh(bodyGeo(lo ? 'lo' : 'hi'), mat); m.bind(new THREE.Skeleton(bones, I), new THREE.Matrix4()); m.bindMode = 'detached'; m.frustumCulled = false; m.castShadow = !lo; m.receiveShadow = !lo; m.layers.enable(1); scene.add(m);
    // 头是单独的高精度网格，皮肤用手绘贴图（柱面展开）
    const hm = this.hskin = new THREE.MeshPhysicalMaterial({ roughness: .56, clearcoat: 0, clearcoatRoughness: .22, bumpScale: lo ? 0 : 1.1 }); if (pal.skin) hm.color.set(pal.skin); hm.onBeforeCompile = pal.shirt ? () => { } : mat.onBeforeCompile; faceTex(t => { hm.map = lo ? t.riv : t.map; if (!lo) hm.bumpMap = t.bump; hm.needsUpdate = true; });
    this.eyes = new THREE.Mesh(headGeo(lo ? 'headLo' : 'head'), hm); this.eyes.matrixAutoUpdate = false; this.eyes.frustumCulled = false; this.eyes.castShadow = this.eyes.receiveShadow = !lo; this.eyes.layers.enable(1); this.head0 = new THREE.Matrix4().makeTranslation(0, .592, -.004); scene.add(this.eyes);
    this.hk = new THREE.Mesh(new THREE.TorusGeometry(.022, .006, 6, 12, 4.4).rotateY(Math.PI / 2), std('#cfd6d8', { metalness: .9, roughness: .25 })); this.hk.matrixAutoUpdate = false; this.hk0 = new THREE.Matrix4().makeTranslation(0, .055, -.152); if (!lo) scene.add(this.hk);
    this.rope = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, 1, 6).translate(0, .5, 0), std('#ffb648')); this.rope.layers.enable(1); this.root.add(this.rope); this.line = new THREE.Mesh(new THREE.CylinderGeometry(.007, .007, 1, 5).translate(0, .5, 0), std('#e8f2f2')); this.root.add(this.line); this.line2 = this.line.clone(); this.root.add(this.line2);
    if (!lo) { const g = new THREE.BufferGeometry(), id = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(132), 3)); for (const o of [0, 22]) for (let i = 0; i < 10; i++) { const a = o + i * 2; id.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(id); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#e9ff3d', side: THREE.DoubleSide })); m.frustumCulled = false; scene.add(m); this.rib = { g, m, x: 1, z: 0, a: 6 }; }
    this.P = { pel: V(0, 1, .4), nk: V(0, 1.5, .4), fL: V(), fR: V(), hL: V(), hR: V() }; this.T = {}; for (const k in this.P) this.T[k] = V(); this.toe = { fL: V(-1, 0, -.3), fR: V(-1, 0, -.3) }; this.face = V(-1, 0, 0); this.tf = V(-1, 0, 0); this.fallP = V(); this.y = 0; this.pit = 0; this.rol = 0; this.pull = 0; this.grip = 1;
  }
  /* 桅杆上的风向带：跟着视风飘，风弱了就垂下来 */
  ribbon(dt, s) {
    const ax = -Math.sin(s.wa) * s.W - s.vx, az = Math.cos(s.wa) * s.W - s.vz, a = Math.hypot(ax, az) || 1, K = 1 - Math.exp(-dt * 7), R = this.rib; R.x += (ax / a - R.x) * K; R.z += (az / a - R.z) * K; R.a += (a - R.a) * K; const l = Math.hypot(R.x, R.z) || 1, dx = R.x / l, dz = R.z / l, dr = Math.exp(-R.a * .42), p = R.g.attributes.position.array, w = V(); let k = 0; s.ripple = 0;
    for (const [h, len] of [[1.92, .72], [this.rig.Lm - .02, .95]]) { w.set(0, h, this.rig.curve(h)).applyMatrix4(this.rig.g.matrixWorld); for (let i = 0; i <= 10; i++) { const u = i / 10, f = Math.sin(u * 9 - s.t * (9 + R.a * 1.6) + h) * u * .085 * Math.min(1, R.a / 5), d = u * len, x = w.x + dx * d * (1 - dr * .8) - dz * f, z = w.z + dz * d * (1 - dr * .8) + dx * f, y = w.y - d * dr * .9 - u * u * .03 + Math.sin(u * 6 - s.t * 11) * u * .02, b = .026 * (1 - u * .35); p[k++] = x; p[k++] = y + b; p[k++] = z; p[k++] = x; p[k++] = y - b; p[k++] = z; } } R.g.attributes.position.needsUpdate = true;
  }
  /* 每帧：物理状态 -> 姿势 */
  update(dt, s, pullAmt) {
    const r = this.root, rig = this.rig, sd = s.sd, t = s.t; const K = k => 1 - Math.exp(-dt * k);
    /* 板的浮态 */
    const f = s.f, ri = s.ri, sf = s.w.sx * f[0] + s.w.sz * f[1], sr = s.w.sx * ri[0] + s.w.sz * ri[1], pl = s.plane, sail = s.state === 'sail';
    const chop = pl * Math.sin(t * 13) * .012 * clamp(s.u / 8, 0, 1.4); this.y += (s.w.y + .085 + pl * .04 + chop - this.y) * K(18);
    const trim = clamp(s.mis || 0, -1.5, 2) * .055 * (sail ? 1 : .3) + (s.u > 2.4 && pl < .6 ? .075 * (1 - pl) * .55 : 0) + pl * .02; const alt = s.alt || 0; this.pit += (alt > 0 ? clamp(s.vy * .085 + .1, -.22, .5) - this.pit : Math.atan(sf) * (1 - pl * .35) + trim - this.pit) * K(8);
    const rl = sail ? s.bx * (.09 + pl * .16) - s.bal * sd * .13 : -(s.bal || 0) * sd * .15; this.rol += (-Math.atan(sr) * .8 * -1 + -rl - this.rol) * K(8);
    const la = s.loopA || 0, cy = 1.05; r.position.set(s.x, this.y + alt, s.z); r.rotation.set(this.pit + la, -s.h, this.rol, 'YXZ');
    if (la) { const c = 1 - Math.cos(la), n = Math.sin(la) * cy; r.position.x += f[0] * n; r.position.z += f[1] * n; r.position.y += cy * c; } // 空翻绕着人的重心转 r.updateMatrixWorld();
    { const d = this.board.userData.dag, A = Math.abs(s.a || 0) / D, up = Math.max(smooth(66, 88, A), smooth(6.5, 8, s.arcOn ? s.sp : s.u)); this.dg = lerp(this.dg == null ? up : this.dg, up, K(2.5)); if (d) { d.rotation.x = -this.dg * 1.5; d.position.y = -.165 * this.dg; } }
    /* 帆：倾角与开角 */
    const m = s.man, tack = m && m.type === 'tack' && m.stage === 1, flip = m && m.type === 'gybe' && m.stage === 2; let th, psi, phi;
    const de = s.delta * D;
    if (sail) {
      th = -sd * de; const pk = s.pumpT > 0 ? Math.sin(Math.PI * s.pumpT / .32) : 0; this.pk = pk; phi = .09 + pl * .1 - s.rk * .3 + pk * .12; th += sd * pk * .22; psi = -sd * (lerp(.1, .4, smooth(20, 100, s.delta)) + s.L * .1 + .02 + pk * .1) + s.bal * sd * .25;
      this.gk = lerp(this.gk || 0, s.gl ? 1 : 0, K(4.5)); if (this.gk > .01) { const g = clamp(s.gust || 0, 0, 1), k = this.gk; phi = lerp(phi, .28 - s.rk * .1, k); psi = lerp(psi, -sd * (.32 + .05 * g + .05 * clamp(s.tn * sd, -1, 1)), k); } // 滑行：桅杆后倾，帆脚贴近板面，整张帆略倒向上风
      if (tack) { phi = lerp(phi, .1, .6); psi *= 1 - smooth(0, .4, m.p); th = -clamp(s.a, -.6, .6) * .9; }
      if (flip) { const p = smooth(0, 1, m.p); th = -sd * lerp(de, 2 * Math.PI - 1.35, p); psi *= Math.cos(p * Math.PI) * .6 + .2; phi = .02; }
    } else {
      const b = clamp(Math.abs(s.a), 0, Math.PI); phi = -s.rk * .22 + .06;
      if (s.state === 'fall') { th = this.theta; psi = (s.fallDir === -sd ? sd : sd) * 1.5 * (1 - s.rig); }
      else if (s.state === 'uphaul' || s.state === 'luff') { const g = smooth(0, 1, s.rig); psi = sd * lerp(1.5, -.1, Math.pow(g, .8)); th = -sd * b * smooth(.55, 1, s.rig); }
      else if (s.state === 'wstart') { const p = clamp(s.wp, 0, 1.6); psi = -sd * lerp(1.35, .3, clamp(s.lift * .75 + p * .22, 0, 1)); th = -sd * .5; }
      else { psi = sd * 1.52; th = 0; phi = 0; }
    }
    let dth = th - this.theta; if (!flip) { while (dth > Math.PI) { dth -= 2 * Math.PI; this.theta += 2 * Math.PI; } while (dth < -Math.PI) { dth += 2 * Math.PI; this.theta -= 2 * Math.PI; } }
    this.theta += (th - this.theta) * K(flip ? 16 : 9); this.psi += (psi - this.psi) * K(9); this.phi += (phi - this.phi) * K(9); rig.g.rotation.set(this.phi, this.theta, this.psi); rig.g.quaternion.setFromEuler(rig.g.rotation); rig.g.updateMatrixWorld(true);
    const lf = sail ? s.luff : (s.state === 'luff' ? 1 : s.state === 'uphaul' ? s.rig * .8 : 0); rig.shape(t, clamp(s.F / 330, 0, 1.15), lf, s.b > 200 ? sd : -sd);
    if (this.rib) this.ribbon(dt, s);
    this.pose(dt, s, K, tack, flip, pullAmt); this.solve(s);
    this.lift = this.lift || 0;
  }
  pose(dt, s, K, tack, flip, pullAmt) {
    const T = this.T, P = this.P, rig = this.rig, sd = s.sd, m = s.man, fr = sd > 0 ? 'R' : 'L', bk = sd > 0 ? 'L' : 'R', F = T['f' + fr], B = T['f' + bk], HF = T['h' + fr], HB = T['h' + bk], dk = .075, S = s.state; let kP = 10, gripF = 0, gripB = 0; this.rope.visible = this.line.visible = false; this.local = true;
    const dl = clamp(s.delta / 95, 0, 1);
    if (S === 'sail' && !tack && !flip) {
      const feet = m && m.type === 'gybe' && m.stage === 1; this.stance(s, F, B, feet, dk); const PF = P['f' + fr], PB = P['f' + bk], mx = sd * (PF.x + PB.x) / 2, mz = (PF.z + PB.z) / 2;
      const lean = clamp(s.L * (s.hook ? .82 : .68) + .06 + (this.pk || 0) * .24 + s.bx * sd * .3 * (1 - s.plane * .4) - s.bal * .6, -.6, 1.2) * lerp(1, .55, dl), sq = .82 - .1 * s.plane - (s.cr || 0) * .26 - Math.abs(s.bx) * .05 - (feet ? .1 : 0), cz = mz - .02 + s.rk * -.05 + (s.tn || 0) * sd * .05;
      T.pel.set(sd * (mx * .85 + Math.sin(lean) * sq) + sd * .05 * (1 - dl), dk + Math.cos(lean) * sq, cz + .04); const tl = lean * .78 - .05; T.nk.set(T.pel.x + sd * Math.sin(tl) * .5, T.pel.y + Math.cos(tl) * .5, T.pel.z - .04 - s.rk * .08);
      rig.boom(lerp(.24, .1, dl), sd, HF); rig.boom(lerp(.52, .4, dl), sd, HB); gripF = gripB = 1; this.tf.set(-sd * lerp(1, .35, dl), 0, -lerp(.35, 1, dl));
      if (this.gk > .01) { // 滑行：脚进脚套，脚、髋、肩连成一条斜线倒向上风，手臂伸直，体重挂在腰钩上
        const k = this.gk, F1 = V(sd * STRAP.f[0], dk, STRAP.f[1]), B1 = V(sd * STRAP.b[0], dk, STRAP.b[1]), A = rig.boom(.19, sd, V()), C = rig.boom(.45, sd, V()), hx = (A.x + C.x) / 2 * sd, hy = (A.y + C.y) / 2, fx0 = .2, fy0 = dk + .03;
        const ux = hx - fx0, uy = hy - fy0, d = Math.hypot(ux, uy), leg = 1.352 - .05 * Math.sin(t0g(s)) * .3, arm = .605, a = clamp((d * d + leg * leg - arm * arm) / (2 * d), .4, leg - .02), h = Math.sqrt(leg * leg - a * a), nx = fx0 + ux / d * a + uy / d * h, ny = fy0 + uy / d * a - ux / d * h, L = Math.hypot(nx - fx0, ny - fy0), lx = (nx - fx0) / L, ly = (ny - fy0) / L, zc = (A.z + C.z) / 2;
        const nk = V(sd * nx, ny, zc - .02), pel = V(sd * (fx0 + lx * .845 + ly * .035), fy0 + ly * .845 - lx * .035, lerp(.79, zc, .5) - .03);
        F.lerp(F1, k); B.lerp(B1, k); T.pel.lerp(pel, k); T.nk.lerp(nk, k); HF.lerp(A, k); HB.lerp(C, k); this.tf.lerp(t3.set(-sd, 0, -.42), k);
      }
      if (s.hook) { this.line.visible = true; this.hookPt = rig.boom(.28, sd, V()); this.hookPt2 = rig.boom(.36, sd, V()); }
    } else if (tack) { // 绕桅
      const p = clamp(m.p, 0, 1), a = smooth(0, 1, p) * Math.PI, cx = Math.cos(a) * sd, cz = -Math.sin(a);
      F.set(cx * .16 - cz * .1, dk, MASTZ + cz * .3 + .02); B.set(cx * .2 + cz * .12, dk, MASTZ + cz * .28 + .22 * Math.abs(cx)); T.pel.set(cx * .34, .84, MASTZ + cz * .42 + .06); T.nk.set(cx * .3, 1.36, MASTZ + cz * .38 + .04); rig.mastPt(1.25, HF); rig.mastPt(1.42, HB); if (p > .72) rig.boom(.2, -sd, HB); gripF = gripB = 1; this.tf.set(-cx, 0, -cz); kP = 13;
    } else if (flip) { const p = clamp(m.p, 0, 1), x = lerp(sd, -sd, smooth(.1, .9, p)), q = smooth(.5, .8, p), bk2 = smooth(0, .3, p) * (1 - q); /* 从帆后面绕：在板尾横过中线，再由原来的后脚领着往前站 */ if (p <= .5) { F.set(-sd * .06, dk, .7); B.set(-sd * .16, dk, .97); } else { F.set(-sd * .06, dk, .84); B.set(-sd * .15, dk, .42); } T.pel.set(x * .2, .8 - bk2 * .04, lerp(.56, .74, bk2)); T.nk.set(x * .16, 1.29, lerp(.42, .52, bk2)); rig.mastPt(1.4, HF); if (p < .3) rig.boom(.3, sd, HB); else if (p > .75) rig.boom(.3, -sd, HB); else rig.mastPt(1.2, HB); gripF = gripB = 1; this.tf.set(-x * .3, 0, -1); kP = 12; }
    else if (S === 'fall') {
      const p = Math.min(1.2, s.stT / .75), d = s.fallDir, cat = s.fallKind === 'catapult', R = cat ? 2.6 : 1.25; if (s.stT < dt * 2) this.fallP.copy(P.pel); const x = lerp(this.fallP.x, d * R, Math.min(1, p)), y = Math.max(-.55, lerp(this.fallP.y, -.5, p * p) + Math.sin(Math.min(1, p) * Math.PI) * (cat ? .9 : .18)), z = lerp(this.fallP.z, cat ? -1.6 : .3, Math.min(1, p));
      T.pel.set(x, y, z); T.nk.set(x + d * .42, y + .3 - p * .35, z - (cat ? .3 : 0)); const w = s.t * 9; F.set(x - d * .5, y - .35 + p * .5, z + .2 + Math.sin(w) * .1); B.set(x - d * .45, y - .45 + p * .6, z - .25); HF.set(x + d * .7, y + .75 - p * .3, z + .4); HB.set(x + d * .65, y + .8 - p * .4 + Math.sin(w) * .1, z - .45); this.tf.set(d, -.2, 0); kP = 16;
    } else if (S === 'water' || S === 'climb') {
      const c = S === 'climb' ? smooth(.1, 1, s.climb) : 0, b = Math.sin(s.t * 2.2) * .03, x = lerp(.72, .02, c); T.pel.set(sd * x, lerp(-.42, .42, c) + b, .32); T.nk.set(sd * (x - lerp(.1, .22, c)), lerp(.06, .72, c) + b, .2); F.set(sd * (x + lerp(.12, -.05, c)), lerp(-1.1, .1, c), .1 + Math.sin(s.t * 3) * .12 * (1 - c)); B.set(sd * (x + lerp(.2, .1, c)), lerp(-1.1, .1, c), .62 - Math.sin(s.t * 3) * .12 * (1 - c)); HF.set(sd * lerp(.24, -.12, c), .11, -.02); HB.set(sd * lerp(.26, -.1, c), .11, .5); this.tf.set(-sd, 0, 0); kP = 7;
    } else if (S === 'uphaul' || S === 'luff') {
      this.pull += (pullAmt || 0) * 2.2; const up = s.rig, ln = S === 'uphaul' ? lerp(.42, .14, up) - s.bal * .35 : .1 - s.bal * .3, sq = lerp(.66, .84, up); F.set(sd * .02, dk, MASTZ - .27); B.set(sd * .02, dk, MASTZ + .34); T.pel.set(sd * (.08 + Math.sin(ln) * sq), dk + Math.cos(ln) * sq, MASTZ + .03); const tl = ln * .5 + (S === 'uphaul' ? -.12 : 0); T.nk.set(T.pel.x + sd * Math.sin(tl) * .5, T.pel.y + Math.cos(tl) * .5, MASTZ + .02); this.tf.set(-sd, 0, 0); gripF = gripB = 1;
      if (S === 'luff') { rig.mastPt(1.28, HF); rig.mastPt(1.12, HB); }
      else { rig.mastPt(rig.bh - .06, t3); const a = t3.clone(), c = V(T.nk.x - sd * .5, T.nk.y - .42, MASTZ + .03), k1 = .5 + .5 * Math.sin(this.pull * 5), k2 = 1 - k1; HF.lerpVectors(c, a, k1 * .3); HB.lerpVectors(c, a, k2 * .3); if (up > .82) { rig.mastPt(1.2, HF); } this.rope.visible = true; this.ropeA = a; this.ropeB = t3.lerpVectors(c, a, -.05).clone(); }
    } else if (S === 'wstart') { const l = smooth(0, 1, s.lift); T.pel.set(sd * lerp(.85, .35, l), lerp(-.38, .6, l), .5); T.nk.set(sd * lerp(1.05, .55, l), lerp(.07, 1.1, l), .4); F.set(sd * lerp(.4, .1, l), lerp(-.3, dk, smooth(0, .5, l)), .45); B.set(sd * .16, dk, .8); rig.boom(.25, sd, HF); rig.boom(.5, sd, HB); gripF = gripB = 1; this.tf.set(-sd, .1, -.2); kP = 7; }
    if (gripF) { t1.addVectors(HF, HB).multiplyScalar(.5).sub(T.nk); t1.y += .06; const d = t1.length(), mx = lerp(.5, .64, S === 'sail' ? this.gk || 0 : 0); if (d > mx) { t1.multiplyScalar((d - mx) / d); T.nk.addScaledVector(t1, .95); T.pel.x += t1.x * .7; T.pel.z += t1.z * .7; } }
    /* 平滑到目标；手抓住帆杆时跟紧 */
    for (const k of ['pel', 'nk']) P[k].lerp(T[k], K(kP)); for (const e of ['L', 'R']) { if (S !== 'sail') P['f' + e].lerp(T['f' + e], K(11)); P['h' + e].lerp(T['h' + e], K(gripF ? 22 : 12)); }
    if (S === 'sail') this.walk(dt, dk, tack || flip); else this.gait = null;
    { const w = tack || flip ? 1 : clamp(1 - Math.abs(this.tf.x), 0, 1), a = this.toe['f' + fr], b = this.toe['f' + bk]; a.lerp(t3.set(lerp(-sd * .72, this.tf.x, w), 0, lerp(-.7, this.tf.z, w)), K(9)); b.lerp(t3.set(lerp(-sd, this.tf.x - sd * .5, w), 0, lerp(-.12, this.tf.z, w)), K(9)); } // 前脚斜着朝前，后脚横在板上
    this.face.lerp(this.tf, K(8));
    /* 不许穿帆：骨盆、胸、头都要在帆的上风侧，离帆面留出身体的厚度 */
    if (S === 'sail' && !tack && !flip) { const q = q0.copy(rig.g.quaternion).invert(), nx = t2.set(sd, 0, 0).applyQuaternion(rig.g.quaternion); const out = (p, up, min) => { t3.copy(p); t3.y += up; t3.sub(rig.g.position).applyQuaternion(q); const bt = (t3.z - rig.bz) / rig.Lb; if (Math.abs(t3.y - rig.bh) < .3 && bt > -.1 && bt < 1) min = Math.max(min, rig.boomX(clamp(bt, 0, 1)) + (up ? .2 : .16)); const d = min - sd * t3.x; return d > 0 && t3.z > -.35 ? d : 0; }; const dn = Math.max(out(P.nk, 0, .40), out(P.nk, .27, .34)); P.nk.addScaledVector(nx, dn); P.pel.addScaledVector(nx, Math.max(dn * .55, out(P.pel, 0, .34))); }
  }
  /* 站哪儿由左手、风角和速度决定（x 朝上风侧为正）：起步站在桅杆后，跑起来退进脚套，顶风站上风板边，顺风两脚分开横跨中线。
     压上风边：两脚外移、后脚后撤；压下风边：前脚收向中线，后脚跨到下风板边 */
  stance(s, F, B, sw, dk) {
    const sd = s.sd, A = Math.abs(s.a) / D, pl = smooth(.35, .8, s.plane), to = (s.tn || 0) * sd, up = smooth(74, 58, A) * (1 - pl * .45), dn = smooth(132, 158, A), rk = (s.rk || 0) * .1, L = (a, b, k) => a + (b - a) * k; let fx = L(.1, STRAP.f[0], pl), fz = L(.1, STRAP.f[1], pl), bx = L(.12, STRAP.b[0], pl), bz = L(.5, STRAP.b[1], pl);
    fx = L(fx, .29, up); fz = L(fz, L(.12, .46, pl), up); bx = L(bx, .27, up); bz = L(bz, L(.56, .86, pl), up); fx = L(fx, .15, dn); fz = L(fz, .42, dn); bx = L(bx, -.1, dn); bz = L(bz, .84, dn);
    if (s.gl || s.alt > 0) { fx = STRAP.f[0]; fz = STRAP.f[1]; bx = STRAP.b[0]; bz = STRAP.b[1]; }
    else if (sw) { fx = .05; fz = .66; bx = -.13; bz = .97; } // 两脚往板尾退，给翻过来的帆让出地方
    else { const w = Math.max(0, to), l = Math.max(0, -to); fx += .11 * w - .13 * l; bx += .13 * w - .4 * l; fz += .13 * w - .1 * l - rk; bz += .12 * w - .04 * l - rk; }
    const put = (T, x, z) => { z = clamp(z, -.02, 1.04); const e = boardHW(z) - .085; T.set(sd * clamp(x, -e, e), dk, z); }; put(F, fx, fz); put(B, bx, bz);
  }
  /* 迈步：一次只动一只脚，抬起、落下，踩实的脚钉在板上不滑 */
  walk(dt, dk, quick) {
    const P = this.P, T = this.T; if (!this.gait) { this.gait = {}; for (const k of ['fL', 'fR']) this.gait[k] = { x: P[k].x, z: P[k].z, t: -1 }; } const G2 = this.gait; let busy = null; for (const k in G2) if (G2[k].t >= 0) busy = k;
    if (!busy) { let bd = quick ? .1 : .065; for (const k in G2) { const g = G2[k], d = Math.hypot(T[k].x - g.x, T[k].z - g.z) - (k === this.lastF ? .02 : 0); if (d > bd) { bd = d; busy = k; } } if (busy) { const g = G2[busy]; g.t = 0; g.x0 = g.x; g.z0 = g.z; this.lastF = busy; this.nStep = (this.nStep || 0) + 1; } }
    for (const k in G2) { const g = G2[k]; let y = dk; if (g.t >= 0) { const d = Math.hypot(T[k].x - g.x0, T[k].z - g.z0); g.t += dt / (quick ? .13 : clamp(.13 + d * .22, .14, .24)); const u = smooth(0, 1, Math.min(1, g.t)); g.x = lerp(g.x0, T[k].x, u); g.z = lerp(g.z0, T[k].z, u); y += Math.sin(Math.PI * Math.min(1, g.t)) * clamp(.045 + d * .16, .05, .11); if (g.t >= 1) g.t = -1; } P[k].set(g.x, y, g.z); }
  }
  solve(s) {
    const P = this.P, R = this.root, w = {}, B = this.bone, M = this._m || (this._m = new THREE.Matrix4()); for (const k in P) w[k] = R.localToWorld(P[k].clone()); const fc = this.face.clone().setY(0).normalize().transformDirection(R.matrixWorld);
    const set = (n, o, d, p) => B[n].matrixWorld.multiplyMatrices(frame(o, d, p, M), REST[n]), ax = t0.subVectors(w.nk, w.pel).clone().normalize(), right = V().crossVectors(fc, ax).normalize(), fwd = V().crossVectors(ax, right).normalize(); w.nk.copy(w.pel).addScaledVector(ax, .5);
    // 骨盆介于躯干和大腿之间，坐姿时腰会自然弯
    const up2 = w.pel.clone().multiplyScalar(2).sub(w.fL).sub(w.fR).normalize(), pa = ax.clone().multiplyScalar(.62).addScaledVector(up2, .38).normalize(), pr = V().crossVectors(fc, pa).normalize(), pf = V().crossVectors(pa, pr); set('pel', w.pel, pa, pf); set('chest', w.nk, ax, fwd);
    const el = V(), kn = V(), pole = V(), d = V(), bm = V(0, 0, 1).applyQuaternion(this.rig.g.quaternion).transformDirection(R.matrixWorld);
    for (const e of ['L', 'R']) {
      const sg = e === 'R' ? 1 : -1, sh = w.nk.clone().addScaledVector(right, sg * .185).addScaledVector(ax, -.055), hp = w.pel.clone().addScaledVector(pr, sg * .085).addScaledVector(pa, -.03), hd = w['h' + e], ft = w['f' + e]; ft.addScaledVector(V(0, 1, 0).transformDirection(R.matrixWorld), .062); pole.copy(ax).multiplyScalar(-1).addScaledVector(right, sg * .45).addScaledVector(fwd, -.15);
      ik(sh, hd, .29, .28, pole, el); const p1 = V().subVectors(el, sh).add(t3.subVectors(el, hd)); if (p1.lengthSq() < .0008) p1.copy(pole); set('ua' + e, sh, d.subVectors(el, sh), p1); set('fa' + e, el, d.subVectors(hd, el), p1);
      const ga = bm.clone(); if (ga.dot(right) * sg > 0) ga.negate(); if (Math.abs(ga.dot(d.normalize())) > .8) ga.copy(ax); set('h' + e, hd, d, ga);
      pole.copy(pf).addScaledVector(pr, sg * .3); ik(hp, ft, .44, .44, pole, kn); const p2 = V().subVectors(kn, hp).add(t3.subVectors(kn, ft)); if (p2.lengthSq() < .0008) p2.copy(pole); set('th' + e, hp, d.subVectors(kn, hp), p2); set('sh' + e, kn, d.subVectors(ft, kn), p2);
      const dn = V(0, -1, 0).transformDirection(R.matrixWorld).multiplyScalar(s.state === 'fall' || s.state === 'water' ? .15 : 1).add(d.normalize().multiplyScalar(s.state === 'fall' || s.state === 'water' ? 1 : .12)); set('f' + e, ft, dn, s.state === 'sail' ? this.toe['f' + e].clone().normalize().transformDirection(R.matrixWorld) : V().copy(pf).addScaledVector(pr, sg * .35));
    }
    const la = s.loopA || 0, lk = V(s.f[0] * Math.cos(la), s.state === 'sail' ? Math.sin(la) : -.25, s.f[1] * Math.cos(la)).multiplyScalar(s.state === 'sail' ? 1.15 : .25).add(fc).normalize(); if (this.gaze) lk.lerp(this.gaze.clone().sub(w.nk).add(V(0, .32, 0)).normalize(), .85).normalize(); this.lk = (this.lk || lk.clone()).lerp(lk, .15); const hu = V(0, 1, 0).lerp(ax, la ? 1 : .5).normalize(); set('head', w.nk.clone().addScaledVector(ax, .062), hu, this.lk);
    this.eyes.matrix.multiplyMatrices(B.head.matrixWorld, this.head0); this.eyes.matrixWorldNeedsUpdate = true; this.hk.matrix.multiplyMatrices(B.pel.matrixWorld, this.hk0); this.hk.matrixWorldNeedsUpdate = true;
    const wet = s.state === 'fall' || s.state === 'water' || s.state === 'climb' || s.state === 'wstart'; this.sheen = clamp(this.sheen + (wet ? .1 : -.0004), .12, 1); this.skin.clearcoat = this.sheen * .75; this.skin.roughness = lerp(.58, .42, this.sheen); this.hskin.clearcoat = this.skin.clearcoat * .8; this.hskin.roughness = this.skin.roughness;
    if (this.rope.visible) span(this.rope, this.ropeA, this.ropeB); if (this.line.visible) { const h = R.worldToLocal(V(0, .055, -.16).applyMatrix4(B.pel.matrixWorld)); span(this.line, this.hookPt, h); span(this.line2, this.hookPt2, h); } this.line2.visible = this.line.visible; this.w = w;
  }
  show(v) { this.root.visible = this.mesh.visible = this.eyes.visible = this.hk.visible = v; }
  setPal(o) { const pal = Object.assign({ a: '#f0701a', b: '#60738f', c: '#ffffff', n: 'AU 45' }, o); this.root.remove(this.board, this.rig.g); this.board = boardMesh(pal, this.lo); this.root.add(this.board); this.rig = new Rig(pal, this.lo); this.rig.g.position.set(0, .15, MASTZ); this.root.add(this.rig.g); }
  dispose(sc) { sc.remove(this.root, this.mesh, this.eyes, this.hk); }
}

/* ---------- 尾流 + 水花 ---------- */
class Wake {
  constructor(scene, world, q) {
    const N = this.N = q ? 1500 : 800, sp = this.sg = new THREE.BufferGeometry(); this.p = Array.from({ length: N }, () => ({ l: 0, L: 1, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, s: 1, m: 0 })); this.pi = 0; sp.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); sp.setAttribute('k', new THREE.BufferAttribute(new Float32Array(N * 4), 4));
    this.sp = new THREE.Points(sp, new THREE.ShaderMaterial({ uniforms: Object.assign({ uPx: { value: 1 } }, world.U), transparent: true, depthWrite: false, vertexShader: 'attribute vec4 k; uniform float uPx; varying vec4 v; void main(){ v=k; vec4 m=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=clamp(k.y*uPx/-m.z,1.,150.); }',
      fragmentShader: `uniform sampler2D uFoam,uCl; uniform vec3 uAmb,uSunC,uSun; varying vec4 v; void main(){ vec2 q=gl_PointCoord-.5; float r=length(q)*2.; float a; if(v.w>.5){ float n=texture2D(uCl,gl_PointCoord*.35+v.z).g; a=smoothstep(1.,.1,r+(n-.5)*1.5)*.20; } else { vec3 f=texture2D(uFoam,gl_PointCoord*.42+v.z).rgb; a=smoothstep(1.,.3,r)*smoothstep(.62,.74,f.g+(1.-r)*.16); } vec3 V=normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])); float bk=pow(max(dot(-V,uSun),0.),3.); gl_FragColor=vec4(uAmb*.62+uSunC*(.75+bk*2.2+(.5-gl_PointCoord.y)*.4),a*v.x);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); this.sp.frustumCulled = false; this.sp.renderOrder = 3; scene.add(this.sp); this.acc = 0; this.o = { y: 0, sx: 0, sz: 0 };
  }
  reset() { for (const p of this.p) { p.l = 0; p.y = -99; } }
  emit(x, y, z, vx, vy, vz, l, s, m) { const p = this.p[this.pi = (this.pi + 1) % this.N]; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.l = p.L = l; p.s = s; p.m = m ? 1 : 0; p.r = Math.random(); }
  splash(x, y, z, n, pw) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = Math.random() * pw, m = i % 4 === 0; this.emit(x + Math.cos(a) * .35, y, z + Math.sin(a) * .35, Math.cos(a) * r * .5, (m ? .6 : 1.2) + Math.random() * pw * (m ? .5 : 1), Math.sin(a) * r * .5, .6 + Math.random() * .9, m ? .5 + Math.random() * .6 : .08 + Math.random() * .2, m); } }
  /* 板边水花：滑水时从压着的那条边甩出来，转弯时成片 */
  spray(dt, s, y, k) {
    const au = Math.max(0, s.u), cv = Math.abs(s.bx) * s.plane; this.acc += dt * k * (s.state === 'sail' && !(s.alt > .08) ? smooth(2.4, 8.5, au) * (420 + 700 * cv) : 0);
    while (this.acc > 1) { this.acc--; const sb = cv > .3 ? Math.sign(s.bx) : Math.random() < .66 ? -s.sd : s.sd, m = Math.random() < .16 - .07 * cv, z = m ? .95 + Math.random() * .5 : -.05 + Math.pow(Math.random(), .7) * 1.25, x = sb * (.37 - Math.max(0, z - .6) * .22), o = (.5 + Math.random() * 1.5) * (.5 + au / 8) * (1 + cv * 1.1); this.emit(s.x - s.f[0] * z + s.ri[0] * x, y, s.z - s.f[1] * z + s.ri[1] * x, s.vx * .5 + s.ri[0] * sb * o, (.45 + Math.random() * 1.7 * (.35 + au / 9)) * (1 + cv * .7), s.vz * .5 + s.ri[1] * sb * o, m ? .5 + Math.random() * .5 : .35 + Math.random() * .55, m ? .18 + Math.random() * .3 : .035 + Math.random() * .1, m); }
    if (s.state === 'sail' && !(s.alt > .08) && au > 1.5 && s.plane < .5 && Math.random() < dt * 22 * k) { const sb = Math.random() < .5 ? -1 : 1; this.emit(s.x + s.f[0] * 1.05 + s.ri[0] * sb * .2, y, s.z + s.f[1] * 1.05 + s.ri[1] * sb * .2, s.vx * .7 + s.ri[0] * sb * .8, .5 + Math.random() * .7, s.vz * .7 + s.ri[1] * sb * .8, .45, .07 + Math.random() * .1); }
  }
  update(dt, s, y) {
    this.spray(dt, s, y, 1); const wx = -Math.sin(s.wa) * s.W, wz = Math.cos(s.wa) * s.W, a = this.sg.attributes.position.array, k = this.sg.attributes.k.array;
    for (let i = 0; i < this.N; i++) { const q = this.p[i], j = i * 4; if (q.l > 0) { q.l -= dt; const dr = q.m ? 2.4 : .7; q.vy -= (q.m ? 3.2 : 9) * dt; q.vx += (wx - q.vx) * dr * dt * .5; q.vz += (wz - q.vz) * dr * dt * .5; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < y - .5) q.l = 0; } const t = q.l > 0 ? q.l / q.L : 0; a[i * 3] = q.x; a[i * 3 + 1] = q.l > 0 ? q.y : -99; a[i * 3 + 2] = q.z; k[j] = Math.min(1, t * 2.2) * .9; k[j + 1] = q.s * (q.m ? 2 - t : 1.35 - t * .35); k[j + 2] = q.r; k[j + 3] = q.m; } this.sg.attributes.position.needsUpdate = this.sg.attributes.k.needsUpdate = true;
  }
}
/* ---------- 不在板上的时候：游泳、站、走、干活 ---------- */
const qa = new THREE.Quaternion(), mA = new THREE.Matrix4(), RAG = { state: 'stand', f: [0, -1], loopA: 0 };
Object.assign(Rider.prototype, {
  /* 把人搬到另一个场景；sail 为真时连板带帆 */
  stage(scene, sail) { scene.add(this.root, this.mesh, this.eyes, this.hk); if (this.rib) { scene.add(this.rib.m); this.rib.m.visible = sail; } this.board.visible = this.rig.g.visible = sail; this.rope.visible = this.line.visible = false; this.lk = null; this.gaze = null; this.actQ = null; },
  /* o: x y z 位置，h 朝向；kind: walk | work；ph 步伐相位；v 0~1 动作幅度；aim 右手伸向的世界坐标 */
  act(dt, o) {
    const T = this.T, P = this.P, R = this.root, k = o.snap ? 1 : 1 - Math.exp(-dt * (o.kp || 14)), ph = o.ph || 0, v = o.v || 0; R.position.set(o.x, o.y, o.z);
    {
      R.rotation.set(0, -o.h, 0, 'YXZ'); const st = (q, x, f) => { f.set(x, Math.max(0, Math.cos(q)) * .13 * v, Math.sin(q) * -.3 * v); }; st(ph, -.1, T.fL); st(ph + Math.PI, .1, T.fR); const bob = Math.abs(Math.sin(ph)) * .035 * v; T.pel.set(0, .915 - .03 * v - bob, 0); T.nk.set(Math.sin(ph) * .012 * v, 1.41 - .03 * v - bob, -.03 - .06 * v + (o.kind === 'work' ? -.14 : 0));
      const sw = Math.sin(ph) * .26 * v, br = Math.sin((o.t || 0) * 1.6 + (o.p || 0)) * .008; T.nk.y += br; T.hL.set(-.25, .83 + Math.abs(sw) * .1, sw - .04); T.hR.set(.25, .83 + Math.abs(sw) * .1, -sw - .04);
      if (o.kind === 'work') { const w = Math.sin((o.t || 0) * 13); T.hL.set(-.16, 1.08, -.42); T.hR.set(.13, 1.14 + w * .13, -.44); } if (o.carry) { T.hL.set(-.17, 1.1, -.36); T.hR.set(.17, 1.1, -.36); } if (o.cheer) { const w = Math.sin((o.t || 0) * 9) * .06; T.hL.set(-.33, 1.85 + w, -.05); T.hR.set(.33, 1.85 - w, -.05); } if (o.wave) T.hR.set(.36 + Math.sin((o.t || 0) * 9) * .1, 1.78, -.1);
      this.tf.set(0, 0, -1); RAG.state = 'stand';
    }
    if (o.aim) { R.updateMatrixWorld(true); T.hR.copy(R.worldToLocal(t3.copy(o.aim))).sub(T.nk).setLength(.55).add(T.nk); }
    if (o.lift) { R.updateMatrixWorld(true); }
    for (const n in P) P[n].lerp(T[n], k); this.face.copy(this.tf); this.gaze = o.gaze || null; RAG.f = [Math.sin(o.h || 0), -Math.cos(o.h || 0)]; R.updateMatrixWorld(true); this.rope.visible = this.line.visible = false; this.solve(RAG);
    if (this.kit) for (const q of this.kit) if (q.g.visible) { q.g.matrix.multiplyMatrices(this.bone[q.b].matrixWorld, q.o); q.g.matrixWorldNeedsUpdate = true; } if (this.hat) { this.hat.matrix.copy(this.eyes.matrix); this.hat.matrixWorldNeedsUpdate = true; }
  },
  /* 帽子和头发，让每个客人不一样 */
  setHat(kind, col) {
    const g = this.hat = new THREE.Group(), m = std(col, { roughness: .85 }), M = q => { const o = new THREE.Mesh(q, m); o.layers.enable(1); o.frustumCulled = false; g.add(o); }; g.matrixAutoUpdate = false;
    const dome = (r, y, c) => new THREE.SphereGeometry(r, 20, 10, 0, 7, 0, c).scale(.98, 1.05, 1.08).translate(0, y, 0);
    if (kind === 'cap') { M(dome(.112, .125, 1.5)); M(new THREE.CylinderGeometry(.09, .09, .012, 20, 1, false, Math.PI / 2, Math.PI).scale(1, 1, 1.25).translate(0, .135, -.07)); } else if (kind === 'bucket') { M(dome(.114, .13, 1.45)); M(new THREE.CylinderGeometry(.112, .185, .07, 24, 1, true).translate(0, .125, 0)); m.side = THREE.DoubleSide; } else if (kind === 'straw') { M(dome(.114, .13, 1.45)); M(new THREE.CylinderGeometry(.25, .26, .012, 28).translate(0, .14, 0)); } else if (kind === 'long') { M(dome(.116, .12, 1.75)); M(new THREE.CapsuleGeometry(.082, .2, 6, 14).scale(1.12, 1, .6).translate(0, -.03, .075)); } else { M(dome(.114, .12, 1.7)); M(new THREE.SphereGeometry(.055, 12, 10).translate(0, .24, .04)); }
    this.mesh.parent.add(g); return this;
  }
});
G.boardMesh = boardMesh; G.faceReady = faceTex; G.Rider = Rider; G.Wake = Wake;
})(window);
