/* 显卡特效：细浪合成、板与水的互动波纹、泡沫纹理、云、环境反射、后期 */
(function (G) {
'use strict';
const { clamp, lerp } = G.WS, HF = THREE.HalfFloatType, V2 = (x, y) => new THREE.Vector2(x || 0, y || 0);
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const HASH = `vec2 h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }`;

/* 云：密度取自可平铺噪声，朝太阳方向取样得到明暗 */
G.CLOUD = `uniform sampler2D uCl; uniform vec3 uCloud,uCS; uniform float uT,uCov;
float cd(vec2 p){ float a=texture2D(uCl,p).r, b=texture2D(uCl,p*3.1+.37).g; return a*.76+b*.24; }
vec3 clouds(vec3 c,vec3 d){ if(d.y<.003) return c; float s=max(dot(d,uSun),0.); vec2 p=d.xz/(d.y+.16)*.105+uT*vec2(-.0006,.0005); float n=cd(p), lo=.60-uCov; float k=smoothstep(lo,lo+.2,n);
 vec2 l=normalize(uSun.xz+1e-4)*.012; float occ=(cd(p+l)-lo)+(cd(p+l*2.3)-lo)*.8+(cd(p+l*4.5)-lo)*.6; float lit=exp(-max(occ,0.)*4.2); float thick=smoothstep(lo+.05,lo+.42,n);
 vec3 cc=mix(uCS,uCloud,lit*.85+.15*(1.-thick)); cc+=uSunC*uGi*.55*pow(s,6.)*(1.-thick*.75); cc=mix(cc,skyCol(normalize(vec3(d.x,.02,d.z))),exp(-d.y*9.)*.8);
 float ci=smoothstep(.42,.8,texture2D(uCl,d.xz/(d.y+.35)*vec2(.035,.11)+.6).g); c=mix(c,mix(c,uCloud,.75),ci*.35*smoothstep(.03,.3,d.y)); return mix(c,cc,k*smoothstep(.0,.07,d.y)*.95); }`;

class FX {
  constructor(rn) {
    this.lens = new G.Lens();
    this.rn = rn; this.sc = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.sc.add(this.q);
    const gl = rn.getContext(); this.ok = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  }
  rt(w, h, o) { return new THREE.WebGLRenderTarget(w, h, Object.assign({ type: this.ok ? HF : THREE.UnsignedByteType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }, o)); }
  mat(fs, u = {}, o) { return new THREE.ShaderMaterial(Object.assign({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false }, o)); }
  pass(m, t) { this.q.material = m; const a = this.rn.shadowMap.autoUpdate; this.rn.shadowMap.autoUpdate = false; this.rn.setRenderTarget(t); this.rn.render(this.sc, this.cam); this.rn.setRenderTarget(null); this.rn.shadowMap.autoUpdate = a; }

  /* 一次性：云噪声和泡沫花纹 */
  bake() {
    const rep = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, type: THREE.UnsignedByteType }, cl = this.rt(512, 512, rep), fo = this.rt(512, 512, rep);
    this.pass(this.mat(HASH + `float vn(vec2 p,float n){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); vec2 o=vec2(1.,0.); float a=h2(mod(i,n)).x,b=h2(mod(i+o.xy,n)).x,c=h2(mod(i+o.yx,n)).x,d=h2(mod(i+o.xx,n)).x; return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
     float wo(vec2 p,float n){ vec2 i=floor(p),f=fract(p); float m=9.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 g=vec2(x,y); vec2 r=g+h2(mod(i+g,n)+7.)-f; m=min(m,dot(r,r)); } return 1.-sqrt(m); }
     void main(){ float a=0.,w=.5,n=4.; for(int i=0;i<6;i++){ a+=w*vn(vUv*n,n); w*=.52; n*=2.; } float b=wo(vUv*6.,6.)*.55+wo(vUv*13.,13.)*.3+wo(vUv*29.,29.)*.15; float c=0.; w=.5; n=8.; for(int i=0;i<6;i++){ c+=w*vn(vUv*n+3.,n); w*=.55; n*=2.; } gl_FragColor=vec4(clamp(mix(a,b,.42)*1.25-.12,0.,1.),c*.95,b,1.); }`), cl);
    this.pass(this.mat(HASH + `vec2 w2(vec2 p,float n){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 g=vec2(x,y),r=g+h2(mod(i+g,n)+3.)-f; float d=length(r); if(d<a){b=a;a=d;}else if(d<b)b=d; } return vec2(a,b-a); }
     void main(){ vec2 u=vUv+vec2(sin(vUv.y*18.85),cos(vUv.x*18.85))*.012; float l=0.; l=max(l,1.-smoothstep(.0,.20,w2(u*7.,7.).y)); l=max(l,(1.-smoothstep(.0,.26,w2(u*15.,15.).y))*.86); l=max(l,(1.-smoothstep(.0,.34,w2(u*33.,33.).y))*.7); float f=1.-w2(u*46.,46.).x; float g=1.-w2(u*11.,11.).x; gl_FragColor=vec4(l,f*.6+g*.4,g,1.); }`), fo);
    this.cl = cl.texture; this.foam = fo.texture;
  }

  /* 两层细浪，每帧重新合成斜率图。随机但固定的波组，斜率总量按风力归一 */
  waves(wdTo, q) {
    let s = 9; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const N = 26, mk = (L, lo, hi, tgt) => {
      const K = [], P = []; let ms = 0; for (let i = 0; i < N; i++) { const m = lo * Math.pow(hi / lo, (i + rnd() * .6) / N), g = (rnd() + rnd() + rnd() - 1.5) * 1.25, a = wdTo + g, kx = Math.round(Math.sin(a) * m), ky = Math.round(-Math.cos(a) * m), kk = Math.hypot(kx, ky) || 1, k = 6.28318 * kk / L, st = Math.pow(kk / lo, -.18); K.push(new THREE.Vector4(kx, ky, st, Math.sqrt(9.81 * k + .00007 * k * k * k))); P.push(rnd() * 6.28); ms += st * st * .27; } const n = tgt / Math.sqrt(ms); K.forEach(v => v.z *= n);
      const t = this.rt(q ? 256 : 192, q ? 256 : 192, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }); t.texture.anisotropy = 8;
      const m = this.mat(`uniform vec4 uK[${N}]; uniform float uP[${N}],uT; void main(){ vec2 s=vec2(0.); float c=0.; for(int i=0;i<${N};i++){ vec4 k=uK[i]; float p=6.28318*dot(k.xy,vUv)-k.w*uT+uP[i]; float e=exp(1.35*(sin(p)-1.)); s+=normalize(k.xy)*k.z*e*cos(p)*1.75; c+=k.z*(e-.42); } gl_FragColor=vec4(s,c,1.); }`, { uK: { value: K }, uP: { value: P }, uT: { value: 0 } }); return { t, m };
    };
    if (this.A) { this.A.t.dispose(); this.B.t.dispose(); this.A.m.dispose(); this.B.m.dispose(); } this.A = mk(23, 3, 17, .105); this.B = mk(5.3, 3, 30, .165);
  }
  runWaves(t) { for (const w of [this.A, this.B]) { w.m.uniforms.uT.value = t % 3600; this.pass(w.m, w.t); } }

  /* 板附近的水：波动方程 + 会留下来的泡沫。r 高度 g 上一步高度 b 泡沫 a 新鲜度 */
  initSim(U, q) {
    const n = this.sn = q ? 448 : 320, S = this.sS = 54; this.sa = this.rt(n, n); this.sb = this.rt(n, n); this.sc2 = V2(1e9, 0); this.acc = 0; this.splash = new THREE.Vector4(0, 0, 0, 0);
    this.sm = this.mat(`uniform sampler2D uPrev,uCl; uniform vec2 uOff,uSC2,uPx,uTail,uTail0,uPos,uDir; uniform vec4 uSpl; uniform float uSpd,uPl,uCarve,uT,uWind; uniform vec4 uW1[5],uW2[5]; uniform vec4 uRiv[4];
     vec4 T(vec2 u){ return (u.x<0.||u.y<0.||u.x>1.||u.y>1.)?vec4(0.):texture2D(uPrev,u); }
     float seg(vec2 p,vec2 a,vec2 b){ vec2 d=b-a; return length(p-a-d*clamp(dot(p-a,d)/max(dot(d,d),1e-5),0.,1.)); }
     void main(){ vec2 u=vUv+uOff; vec4 c=T(u),e=T(u+vec2(uPx.x,0.)),w=T(u-vec2(uPx.x,0.)),n=T(u+vec2(0.,uPx.x)),s=T(u-vec2(0.,uPx.x));
      float h=c.r+(c.r-c.g)*.985+.085*(e.r+w.r+n.r+s.r-4.*c.r); h*=.9965; vec2 W=uSC2+(vUv-.5)*${S.toFixed(1)}; vec2 D=W-uPos; float a=dot(D,uDir), b=dot(D,vec2(-uDir.y,uDir.x));
      float hull=smoothstep(.42,.2,abs(b))*smoothstep(1.35,.9,a)*smoothstep(-1.3,-.9,a); float press=hull*mix(1.,smoothstep(.35,-.4,a),uPl); h=mix(h,-.05-.05*uPl,press*min(1.,.12+uSpd*.09)); 
      float cap=smoothstep(.9,1.5,a)*smoothstep(1.9,1.4,a)*smoothstep(.5,.1,abs(b)); h+=cap*uSpd*.0016*(1.-uPl);
      float f=c.b*.80+(e.b+w.b+n.b+s.b)*.05; f*=.9966; float fr=c.a*.972; float t=seg(W,uTail0,uTail); float nz=texture2D(uCl,W*.31+uT*.02).g;
      float add=smoothstep(.36+.16*uPl,.05,t+(nz-.5)*.25)*smoothstep(1.4,6.5,uSpd); f=max(f,add*(.55+.5*nz)); fr=max(fr,add);
      float rail=smoothstep(.12,.02,abs(abs(b)-.34)+(nz-.5)*.1)*smoothstep(.5,.1,a)*smoothstep(-1.1,-.8,a)*uPl*(.35+uCarve); f=max(f,rail*.85);
      for(int i=0;i<4;i++){ if(uRiv[i].w>0.){ float r=length(W-uRiv[i].xy); float k=smoothstep(.5,.1,r+(nz-.5)*.3)*uRiv[i].w; f=max(f,k*.9); fr=max(fr,k); h-=k*.012; } }
      if(uSpl.w>0.){ float r=length(W-uSpl.xy); h-=uSpl.w*.14*smoothstep(uSpl.z,0.,r); f=max(f,uSpl.w*smoothstep(uSpl.z*1.5,uSpl.z*.3,r+(nz-.5)*1.2)); fr=max(fr,f*uSpl.w); }
      float y=0.,am=0.; for(int i=0;i<4;i++){ vec4 q=uW1[i],v=uW2[i]; y+=q.w*sin(q.z*dot(q.xy,W)-v.x*uT+v.z); am+=q.w; } float br=smoothstep(.64,.88,y/am)*smoothstep(.56,.68,texture2D(uCl,W/61.+uT*.004).r+min(uWind-.8,.5)*.16)*smoothstep(.42,.62,texture2D(uCl,W/9.).g); f=max(f,br*(.35+.45*nz)); fr=max(fr,br*.5);
      vec2 q=abs(vUv-.5)*2.; float ed=1.-smoothstep(.9,1.,max(q.x,q.y)); h*=mix(.9,1.,ed); gl_FragColor=vec4(clamp(h,-.5,.5),clamp(c.r,-.5,.5),clamp(f,0.,1.2),fr); }`,
      { uPrev: { value: null }, uCl: { value: this.cl }, uOff: { value: V2() }, uSC2: { value: V2() }, uPx: { value: V2(1 / n, S / n) }, uTail: { value: V2() }, uTail0: { value: V2() }, uPos: { value: V2() }, uDir: { value: V2(0, -1) }, uSpl: { value: this.splash }, uSpd: { value: 0 }, uPl: { value: 0 }, uCarve: { value: 0 }, uT: U.uT, uWind: U.uWind, uW1: U.uW1, uW2: U.uW2, uRiv: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) } });
  }
  resetSim() { this.sc2.set(1e9, 0); }
  runSim(dt, s, rivals) {
    if (!this.ok) return; const u = this.sm.uniforms, dx = this.sS / this.sn; this.acc = Math.min(.05, this.acc + dt); const tx = s.x - s.f[0] * 1.14, tz = s.z - s.f[1] * 1.14; if (Math.abs(this.sc2.x) > 1e8) { u.uTail0.value.set(tx, tz); this.sc2.set(s.x, s.z); u.uOff.value.set(9, 9); this.fresh = true; }
    while (this.acc >= 1 / 60) {
      this.acc -= 1 / 60; const cx = Math.round((s.x + s.f[0] * 6) / dx) * dx, cz = Math.round((s.z + s.f[1] * 6) / dx) * dx; if (!this.fresh) u.uOff.value.set((cx - this.sc2.x) / this.sS, (cz - this.sc2.y) / this.sS); this.fresh = false; this.sc2.set(cx, cz); u.uSC2.value.copy(this.sc2);
      if (this.lx != null) u.uTail0.value.set(this.lx, this.lz); if (Math.hypot(tx - u.uTail0.value.x, tz - u.uTail0.value.y) > 3) u.uTail0.value.set(tx, tz); u.uTail.value.set(tx, tz); this.lx = tx; this.lz = tz; u.uPos.value.set(s.x, s.z); u.uDir.value.set(s.f[0], s.f[1]); u.uSpd.value = Math.max(0, s.u); u.uPl.value = s.plane; u.uCarve.value = Math.abs(s.bx) * s.plane;
      for (let i = 0; i < 4; i++) { const r = rivals && rivals[i]; u.uRiv.value[i].set(r ? r.x - r.f[0] : 0, r ? r.z - r.f[1] : 0, 0, r ? clamp(r.u / 7, 0, 1) : 0); }
      u.uPrev.value = this.sa.texture; this.pass(this.sm, this.sb); const t = this.sa; this.sa = this.sb; this.sb = t; this.splash.w = 0;
    }
  }

  /* 环境：把天空（含云）烤成全景图，水面反射和人物受光都用它 */
  env(U, SKY) {
    if (!this.er) { this.er = this.rt(1024, 512, { wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }); this.er.texture.mapping = THREE.EquirectangularReflectionMapping; this.em = this.mat(SKY + G.CLOUD + `uniform vec3 uDeep; void main(){ float a=(vUv.x-.5)*6.28318, e=(vUv.y-.5)*3.14159; vec3 d=vec3(cos(a)*cos(e),sin(e),sin(a)*cos(e)); vec3 c; if(d.y>0.) c=clouds(skyCol(d),d); else c=mix(skyCol(vec3(d.x,.02,d.z)),uDeep*1.1,smoothstep(0.,-.25,d.y)); gl_FragColor=vec4(min(c,vec3(12.)),1.); }`, U); this.pm = new THREE.PMREMGenerator(this.rn); }
    this.pass(this.em, this.er); const o = this.pmr; this.pmr = this.pm.fromEquirectangular(this.er.texture); if (o) o.dispose(); return this.pmr.texture;
  }

  /* 后期：泛光、色调映射、调色、速度模糊、镜头水珠 */
  size(w, h, msaa) {
    this.w = w; this.h = h; if (!this.ok) return; if (this.main) this.main.dispose(); this.main = this.rt(w, h, { depthBuffer: true, samples: msaa }); (this.bl || []).forEach(t => t.dispose()); this.bl = []; let a = w >> 1, b = h >> 1; for (let i = 0; i < 5; i++) { this.bl.push(this.rt(Math.max(4, a), Math.max(4, b))); a >>= 1; b >>= 1; }
    if (this.dn) return;
    this.dn = this.mat(`uniform sampler2D t; uniform vec2 p; uniform float f; void main(){ vec3 c=texture2D(t,vUv).rgb*.25; c+=(texture2D(t,vUv+p).rgb+texture2D(t,vUv-p).rgb+texture2D(t,vUv+vec2(p.x,-p.y)).rgb+texture2D(t,vUv+vec2(-p.x,p.y)).rgb)*.1875; if(f>.5){ c=min(c,vec3(14.)); float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.95,2.6,l); } gl_FragColor=vec4(c,1.); }`, { t: { value: null }, p: { value: V2() }, f: { value: 0 } });
    this.up = this.mat(`uniform sampler2D t; uniform vec2 p; void main(){ vec3 c=texture2D(t,vUv).rgb*.28; for(int i=0;i<8;i++){ float a=float(i)*.7854; c+=texture2D(t,vUv+vec2(cos(a),sin(a))*p*1.5).rgb*.09; } gl_FragColor=vec4(c*.85,1.); }`, { t: { value: null }, p: { value: V2() } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.fin = this.mat(`uniform sampler2D t,b,uFo,uDr; uniform float uE,uWet,uSpeed,uT,uAs; uniform vec2 uSunS,uPix; uniform float uSunV; uniform vec3 uSunC;
     vec3 aces(vec3 x){ x*=.62; const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),o=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=a*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.432951)+.238081); return clamp(o*x,0.,1.); }
     float h1(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
     void main(){ vec2 u=vUv,d=u-.5; vec3 dl=vec3(0.); if(uWet>.5){ vec4 q=texture2D(uDr,u); vec2 o=(q.rg-.5)*2.; float m=smoothstep(.12,.6,q.a); u-=o*m*vec2(.17/uAs,.17); float e=length(o); dl=vec3(1.)*(pow(max(0.,dot(o,normalize(vec2(-.5,.8)))),4.)*smoothstep(.35,.7,e)*.75+smoothstep(.45,.95,e)*max(0.,-o.y)*.3-smoothstep(.5,.95,e)*max(0.,o.y+.35)*.26)*m; }
      vec3 c=texture2D(t,u).rgb; { vec2 e=uPix; vec3 n=(texture2D(t,u+vec2(e.x,0.)).rgb+texture2D(t,u-vec2(e.x,0.)).rgb+texture2D(t,u+vec2(0.,e.y)).rgb+texture2D(t,u-vec2(0.,e.y)).rgb)*.25; vec3 q=c-n; c=max(c+clamp(q*.55/(1.+dot(n,vec3(.33))),-.12,.12),0.); }
      c+=texture2D(b,u).rgb*.42; if(uSunV>0.){ vec2 s=(u-uSunS)*vec2(uAs,1.); float l=length(s); c+=uSunC*uSunV*(.05/(1.+l*9.)+.03*exp(-l*2.2)); vec2 g=u-(1.-uSunS); c+=uSunC*vec3(.5,.8,1.)*uSunV*.02*smoothstep(.10,.07,length(g*vec2(uAs,1.))); }
      c=aces(c*uE); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.10); c=mix(c*vec3(.94,1.,1.05),c*vec3(1.045,1.005,.95),smoothstep(.12,.75,l)); c*=1.-dot(d,d)*.3; c=mix(12.92*c,1.055*pow(max(c,1e-5),vec3(.41666))-.055,step(.0031308,c)); c+=(h1(vUv*917.+fract(uT))-.5)*.014; c+=dl; gl_FragColor=vec4(c,1.); }`, { t: { value: null }, b: { value: null }, uFo: { value: this.foam }, uE: { value: 1 }, uWet: { value: 0 }, uDr: { value: null }, uSpeed: { value: 0 }, uPix: { value: V2() }, uT: { value: 0 }, uAs: { value: 1 }, uSunS: { value: V2() }, uSunV: { value: 0 }, uSunC: { value: null } });
  }
  render(scene, cam, o) {
    const rn = this.rn; if (!this.ok) { rn.toneMappingExposure = o.exp; rn.render(scene, cam); return; } rn.setRenderTarget(this.main); rn.render(scene, cam); rn.setRenderTarget(null); let src = this.main, w = this.w, h = this.h; const ac = rn.autoClear;
    this.bl.forEach((t, i) => { const u = this.dn.uniforms; u.t.value = src.texture; u.p.value.set(1 / w, 1 / h); u.f.value = i ? 0 : 1; this.pass(this.dn, t); src = t; w = t.width; h = t.height; }); rn.autoClear = false; for (let i = this.bl.length - 1; i > 0; i--) { const s = this.bl[i]; this.up.uniforms.t.value = s.texture; this.up.uniforms.p.value.set(1 / s.width, 1 / s.height); this.pass(this.up, this.bl[i - 1]); } rn.autoClear = ac;
    this.lens.draw(this.rn, this.w / this.h); const f = this.fin.uniforms; f.t.value = this.main.texture; f.b.value = this.bl[0].texture; f.uE.value = o.exp; f.uWet.value = this.lens.n ? 1 : 0; f.uDr.value = this.lens.rt.texture; f.uPix.value.set(1 / this.w, 1 / this.h); f.uT.value = o.t; f.uAs.value = this.w / this.h; f.uSunS.value.copy(o.sunS); f.uSunV.value = o.sunV; f.uSunC.value = o.sunC; this.pass(this.fin, null);
  }
}
G.FX = FX;
})(window);
