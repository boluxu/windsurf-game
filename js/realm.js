/* 十五片水域。密集水域的障碍物用固定随机数摆放，任意两块之间都留出能过板的水道；碰撞写进 SOLIDS，每片有自己的水色、雾和浪 */
(function (G) {
'use strict';
const { smooth, lerp, clamp, D } = G.WS;
const sq = /[?&]seed=(\d+)/.exec(location.search); let seed = sq ? +sq[1] : 1 + Math.floor(Math.random() * 2e9); // 每次打开，石峰、浮冰、红树都重新摆
 const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, SOL = G.SOLIDS;
const Z = G.ZONES = [
  { id: 'port', name: '帆船港', sub: '在停泊的船之间绕行', x: -60, z: 340, r: 75, wave: .5 },
  { id: 'reef', name: '礁石阵', sub: '矮的能跳过去，高的只能绕', x: 480, z: -60, r: 125, deep: '#07586a', shal: '#38c9b4', wave: .8, dense: 1 },
  { id: 'arch', name: '海蚀拱门', sub: '拱下只有 20 米宽，对准中线', x: 545, z: 325, r: 60 },
  { id: 'village', name: '水上村', sub: '屋子之间的水巷有十几米宽', x: 285, z: 560, r: 105, deep: '#0c5a58', shal: '#4fc0a0', wave: .35, vis: .8, dense: 1 },
  { id: 'mangrove', name: '红树林', sub: '水只到胸口，水道弯弯曲曲', x: -20, z: 620, r: 135, deep: '#1f5a3c', shal: '#8fb464', wave: .16, vis: .6, dense: 1 },
  { id: 'karst', name: '石林湾', sub: '几十座石峰立在雾里', x: 560, z: 905, r: 235, deep: '#0b5f55', shal: '#3fbf9a', wave: .3, vis: .34, dense: 1 },
  { id: 'whale', name: '红叶岛', sub: '一年四季都是秋天', x: 1140, z: 600, r: 190 },
  { id: 'atoll', name: '白沙环礁', sub: '缺口在下风侧，里面水只到腰', x: 1000, z: 170, r: 130, deep: '#0790a6', shal: '#5fe6d2', wave: .5 },
  { id: 'wind', name: '海上风车', sub: '叶片永远对着风', x: 1490, z: -10, r: 200, wave: 1.2 },
  { id: 'wreck', name: '搁浅的货轮', sub: '1987 年的一场风暴留下的', x: 1165, z: -345, r: 70, wave: 1.1 },
  { id: 'pine', name: '松岛', sub: '松林一直长到水边', x: 830, z: -600, r: 175 },
  { id: 'ice', name: '浮冰海', sub: '薄冰能跳过去，冰山要绕', x: 1130, z: -1090, r: 235, deep: '#0d4a68', shal: '#7fdcec', wave: .45, vis: .5, dense: 1 },
  { id: 'bridge', name: '松岛大桥', sub: '从桥塔之间穿过去', x: 430, z: -648, r: 90 },
  { id: 'light', name: '灯塔角', sub: '岬角外侧的浪更大，适合起跳', x: 265, z: -790, r: 95, wave: 1.55 },
  { id: 'canyon', name: '红岩峡谷', sub: '两边是崖壁，跟着水道拐弯', x: 200, z: -1260, r: 200, deep: '#0a5560', shal: '#4bbfae', wave: .28, wave: .28, vis: .8 }
]; G.PLACES = Z; const by = id => Z.find(q => q.id === id);
/* 峡谷：中线从西北到东南，左右摆，两岸是崖 */
const CA = { x: 10, z: -1450, L: 538 }, SQ = Math.SQRT1_2, mid = s => 30 * Math.sin(s / 62) + 10 * Math.sin(s / 27);
G.canyonAt = s => [CA.x + (s - mid(s)) * SQ, CA.z + (s + mid(s)) * SQ]; const raise0 = G.raise, MG = by('mangrove'), VG = by('village'), RF = by('reef');
G.raise = (h, x, z, n, n2) => {
  h = raise0(h, x, z, n, n2);
  if (z < -960 && z > -1580 && x < 540 && x > -120) { const dx = x - CA.x, dz = z - CA.z, s = (dx + dz) * SQ, p = (dz - dx) * SQ - mid(s), a = Math.abs(p), hw = 21 + 5 * Math.sin(s / 41), en = smooth(-34, 22, s + n2 * 40) * smooth(CA.L + 34, CA.L - 22, s - n2 * 40); if (en > 0 && a < 130) h = Math.max(h, lerp(-9, 30 + 40 * n + 16 * n2 + 8 * Math.sin(s / 33), smooth(hw, hw + 11, a) * smooth(112, 62, a + n2 * 26) * en)); }
  for (const [q, b] of [[MG, -1.75], [VG, -2.6], [RF, -4]]) { const d = Math.hypot(x - q.x, z - q.z); if (d < q.r * 1.3) h = Math.max(h, lerp(-26, b + n2 * .7, smooth(q.r * 1.3, q.r * .9, d))); }
  return h;
};
/* 摆放：两块之间至少留 gap 米的水 */
const scatter = (q, n, gap, size, far) => { const L = []; for (let t = 0; t < 9000 && L.length < n; t++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * q.r * (far || 1), x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d, o = size(d / q.r); if (L.some(b => Math.hypot(b.x - x, b.z - z) < b.r + o.r + gap)) continue; L.push(Object.assign(o, { x, z })); } for (const o of L) SOL.push({ x: o.x, z: o.z, r: o.r, low: !!o.low, h: o.h }); return L; };
const TOW = scatter(by('karst'), 74, 17, () => { const r = 6 + Math.pow(rnd(), 1.6) * 15; return { r, h: r * (1.9 + rnd() * 1.9) }; });
const CLU = scatter(MG, 58, 10.5, () => { const r = 3.6 + rnd() * 5; return { r, h: 5 }; });
const ROC = scatter(RF, 78, 9.5, () => { const low = rnd() < .5; return low ? { r: 1.3 + rnd() * 1.5, h: .55, low } : { r: 1.8 + rnd() * 3.4, h: 2 + rnd() * 5 }; });
const ICE = scatter(by('ice'), 105, 11, () => { const k = rnd(); return k < .62 ? { r: 1.6 + rnd() * 3.6, h: .5, low: true } : k < .88 ? { r: 5 + rnd() * 6, h: 5 + rnd() * 8 } : { r: 13 + rnd() * 10, h: 20 + rnd() * 20 }; });
/* 水上村：一排排屋子，巷子顺着横风的方向 */
const HUT = []; { const u = [SQ, SQ], v = [-SQ, SQ]; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { if (rnd() < .16) continue; const a = i * 25 + (j % 2 ? 9 : -4) + (rnd() - .5) * 4, b = j * 27 + (rnd() - .5) * 3; if (Math.hypot(a, b) > 96) continue; HUT.push({ x: VG.x + u[0] * a + v[0] * b, z: VG.z + u[1] * a + v[1] * b, a: -45 * D + (rnd() - .5) * .3, k: Math.floor(rnd() * 5), w: 6.5 + rnd() * 2 }); } for (const q of HUT) SOL.push({ x: q.x, z: q.z, r: 5.6, h: 7 }); }

G.buildRealm = (S, landH, lm, merge) => {
  const std = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .85 }, o)), M = new THREE.Matrix4(), qt = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const add = (gs, m) => { const o = new THREE.Mesh(merge(gs), m); o.geometry.computeBoundingSphere(); o.layers.enable(1); S.add(o); return o; };
  const chunk = (L, q, f, m) => { const c = [[], [], [], []]; for (const o of L) c[(o.x > q.x ? 1 : 0) + (o.z > q.z ? 2 : 0)].push(...[].concat(f(o))); for (const g of c) if (g.length) add(g, m); }; // 分四块，看不见的不画
  const inst = (g, m, L, cols) => { const o = new THREE.InstancedMesh(g, m, L.length), c = new THREE.Color(); L.forEach(([x, y, z, s, r, sy], i) => { o.setMatrixAt(i, M.compose(v.set(x, y, z), qt.setFromAxisAngle(up, r || 0), sc.set(s, s * (sy || 1), s))); if (cols) o.setColorAt(i, c.set(cols[i % cols.length])); }); o.frustumCulled = false; o.layers.enable(1); S.add(o); return o; };
  const nz = (x, y, z) => Math.sin(x * .55 + y * .31) * .5 + Math.sin(z * .47 - y * .53 + 1.3) * .5 + Math.sin((x + z) * 1.3 + y * .9) * .3;
  /* 石峰：水线内收，中段鼓，顶上圆，长着灌木 */
  const bush = []; const tower = (o, wd, hs, k) => { const H = o.h + 5, g = new THREE.CylinderGeometry(1, 1, 1, wd, hs), p = g.attributes.position, lean = rnd() * 6.28, li = rnd() * .13; for (let i = 0; i < p.count; i++) { const t = p.getY(i) + .5, y = -5 + t * H, a = Math.atan2(p.getZ(i), p.getX(i)), cen = Math.hypot(p.getX(i), p.getZ(i)) < .01, prof = (y < 1.4 ? .9 : lerp(1, .93, t)) * Math.sqrt(Math.max(.02, 1 - Math.pow(t, 5) * .93)), R = cen ? 0 : o.r * prof * (1 + k * nz(o.x + Math.cos(a) * o.r, y * .7, o.z + Math.sin(a) * o.r)); p.setXYZ(i, o.x + Math.cos(a) * R + Math.cos(lean) * li * y, y + (cen ? o.r * .16 : 0), o.z + Math.sin(a) * R + Math.sin(lean) * li * y); } g.computeVertexNormals(); return g; };
  chunk(TOW, by('karst'), o => { for (let i = 0; i < 9; i++) { const a = rnd() * 6.28, t = i < 6 ? 1 : .35 + rnd() * .5, d = i < 6 ? Math.sqrt(rnd()) * o.r * .34 : o.r * .86; bush.push([o.x + Math.cos(a) * d, o.h * t - (i < 6 ? .4 : 0), o.z + Math.sin(a) * d, o.r * (.17 + rnd() * .13), a, .75]); } return tower(o, 15, 9, .13); }, lm); inst(new THREE.IcosahedronGeometry(1, 1), std('#ffffff', { flatShading: true }), bush, ['#2c5a2d', '#3d6b30', '#24492b', '#567a34']);
  /* 礁石 */
  chunk(ROC, RF, o => tower({ x: o.x, z: o.z, r: o.r, h: o.h }, 9, 4, .16), lm);
  /* 红树林：树冠压得很低，气根插进水里 */
  { const leaf = [], root = []; for (const o of CLU) { const n = 5 + Math.floor(o.r); for (let i = 0; i < n; i++) { const a = i / n * 6.28 + rnd(), d = i ? o.r * (.35 + rnd() * .45) : 0; leaf.push([o.x + Math.cos(a) * d, 2.9 + rnd() * 1.9 + (i ? 0 : 1.6), o.z + Math.sin(a) * d, o.r * (.36 + rnd() * .16), a, .62]); } for (let i = 0; i < n * 2; i++) { const a = rnd() * 6.28, d = o.r * (.2 + rnd() * .62), g = new THREE.CylinderGeometry(.07, .1, 5.6, 4, 1, true); g.rotateZ((rnd() - .5) * .75).rotateY(a); root.push(g.translate(o.x + Math.cos(a) * d, .6, o.z + Math.sin(a) * d)); } } inst(new THREE.IcosahedronGeometry(1, 1), std('#ffffff', { flatShading: true }), leaf, ['#33602c', '#4c7a33', '#2a5029', '#6a8f3c', '#3b6b30']); add(root, std('#5b4632')); }
  /* 浮冰和冰山 */
  { const rock = o => { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .24 * nz(x * 5 + o.x, y * 5, z * 5 + o.z); p.setXYZ(i, o.x + x * k * o.r, y > 0 ? y * k * o.h * (1 + .35 * Math.sin(x * 3 + o.x)) : y * 4, o.z + z * k * o.r); } g.computeVertexNormals(); return g; }, floe = o => { const n = 6 + Math.floor(rnd() * 4), g = new THREE.CylinderGeometry(o.r * .96, o.r * .86, .9, n), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + .14 * Math.sin(a * 3 + o.x); p.setXYZ(i, p.getX(i) * k + o.x, p.getY(i) + .08, p.getZ(i) * k + o.z); } const h = g.toNonIndexed(); h.computeVertexNormals(); return h; };
    const q = by('ice'); chunk(ICE.filter(o => !o.low), q, rock, std('#d9eef6', { roughness: .32, emissive: '#2f86a8', emissiveIntensity: .16, flatShading: true })); chunk(ICE.filter(o => o.low), q, floe, std('#f4fbff', { roughness: .5, emissive: '#5fb4cc', emissiveIntensity: .1 })); }
  /* 水上村 */
  const lampM = std('#ffd48a', { emissive: '#ff9a3c', emissiveIntensity: .4 }); { const wall = [[], [], [], [], []], roof = [[], []], wood = [], lamp = []; for (const q of HUT) { const put = g => g.rotateY(q.a).translate(q.x, 0, q.z), w = q.w, box = (a, b, c, x, y, z) => new THREE.BoxGeometry(a, b, c).translate(x, y, z); wood.push(put(box(9, .28, 8.4, 0, 1.75, 0))); for (const x of [-4, 0, 4]) for (const z of [-3.7, 3.7]) wood.push(put(new THREE.CylinderGeometry(.15, .17, 6, 6).translate(x, -1, z))); wall[q.k].push(put(box(w, 3.1, 5.2, 0, 3.4, -.7))); roof[q.k % 2].push(put(new THREE.CylinderGeometry(.01, 3.9, 2.3, 4, 1).rotateY(Math.PI / 4).scale((w + 1.8) / 5.5, 1, 1.28).translate(0, 6, -.7))); wood.push(put(box(1.2, 2.1, .1, 0, 2.95, 1.95)), put(box(8.8, .1, .1, 0, 2.7, 4.1))); for (const x of [-3.9, 3.9]) { wood.push(put(box(.12, 2.4, .12, x, 3, 4.1))); lamp.push(put(new THREE.SphereGeometry(.3, 8, 6).scale(1, 1.25, 1).translate(x, 3.9, 4.1))); } lamp.push(put(box(1, .9, .06, -w * .3, 3.6, 1.93)), put(box(1, .9, .06, w * .3, 3.6, 1.93))); } ['#e8dcc2', '#3f8f94', '#d9784f', '#e6b94e', '#5f86ad'].forEach((c, i) => wall[i].length && add(wall[i], std(c))); add(roof[0], std('#8c4a34')); if (roof[1].length) add(roof[1], std('#5a5048')); add(wood, std('#7a5c40')); add(lamp, lampM); }
  /* 红叶岛：树冠 */
  { const L = [], T = []; for (let i = 0; i < 4000 && L.length < 330; i++) { const x = 990 + rnd() * 310, z = 470 + rnd() * 260, h = landH(x, z); if (h < 3.4 || Math.abs(landH(x + 5, z) - h) > 3.6) continue; const s = 2.3 + rnd() * 1.9; L.push([x, h + s * 1.35, z, s, rnd() * 6, .88]); T.push([x, h + 1, z, s * .3, 0, 1.6]); } if (L.length) { inst(new THREE.IcosahedronGeometry(1, 1), std('#ffffff', { flatShading: true }), L, ['#d8432a', '#e8742c', '#f0a332', '#b8321f', '#e25a2a']); inst(new THREE.CylinderGeometry(.3, .42, 3, 5), std('#4e3a2c'), T); } }
  /* 冰拱门 */
  { const q = G.ICEARCH; const g = new THREE.TorusGeometry(15, 5.4, 9, 22, Math.PI).scale(1, 1.15, 1).translate(0, -2, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + .09 * nz(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * (k + .1)); } const h = g.toNonIndexed().rotateY(q.r).translate(q.x, 0, q.z); h.computeVertexNormals(); add([h], std('#cdeaf5', { roughness: .3, emissive: '#2f86a8', emissiveIntensity: .22 })); }
  return { lampM };
};
/* 冰拱门立在浮冰海入口，先清出位置 */
{ const q = by('ice'), a = G.ICEARCH = { x: q.x - 60, z: q.z + 40, r: 45 * D }; for (const L of [ICE, SOL]) for (let i = L.length - 1; i >= 0; i--) { const o = L[i]; if (Math.hypot(o.x - a.x, o.z - a.z) < 34 + o.r) L.splice(i, 1); } for (const k of [-1, 1]) SOL.push({ x: a.x + Math.cos(a.r) * 15 * k, z: a.z - Math.sin(a.r) * 15 * k, r: 6, h: 15 }); }
/* 每片水域的气氛：越靠近中心越浓 */
G.zoneMix = (x, z) => { let b = null, w = 0; for (const q of Z) { const k = smooth(q.r * 1.55 + 30, q.r * .8, Math.hypot(x - q.x, z - q.z)); if (k > w) { w = k; b = q; } } return { q: b, w }; };
G.inDense = (x, z, m) => Z.some(q => q.dense && Math.hypot(x - q.x, z - q.z) < q.r + m);
/* 出发点：横风能直接滑进去，前面 40 米没有东西 */
G.startFor = (q, landH, wd) => { for (const m of [45, 70, 100, 20]) for (const a of [90, -90, 75, -75, 110, -110, 130, -130]) { const h = (wd - a) * D, s = Math.sin(h), c = -Math.cos(h); const x = q.x - s * (q.r + m), z = q.z - c * (q.r + m); let ok = true; for (let d = -10; d <= 50 && ok; d += 5) { const X = x + s * d, Y = z + c * d; if (landH(X, Y) > -1.6 || SOL.some(o => Math.hypot(o.x - X, o.z - Y) < o.r + 5)) ok = false; } if (ok && Math.abs(x - 700) < 1150) return { x, z, h: h / D }; } return { x: 70, z: 0, h: 135 }; };
})(window);
