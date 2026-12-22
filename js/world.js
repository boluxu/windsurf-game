/* 世界：天空、海面、海岸、浮标、远处帆船、海鸥 */
(function (G) {
'use strict';
const { NOISE, NN, GUST_SCALE, noiseAt, waveAt, smooth, lerp, clamp, D } = G.WS;
const C = h => new THREE.Color(h);

/* ---------- 地形：正数是陆地高度，负数是水深 ---------- */
const shoreX = z => -230 + 42 * Math.sin(z / 260) + 18 * Math.sin(z / 97 + 1);
function capsule(x, z, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(x - ax - dx * t, z - az - dz * t); }
function landH(x, z) {
  const n = noiseAt(x / 700, z / 700) - 0.5, n2 = noiseAt(x / 190 + .3, z / 190) - 0.5, d = shoreX(z) - x;
  let h = d < 0 ? Math.max(-26, d * 0.032) : Math.min(d * 0.07, 3.2) + smooth(70, 520, d) * (34 + 60 * n + 22 * n2) + smooth(500, 1300, d) * (60 + 120 * n);
  const head = (ax, az, bx, bz, r, H) => { const c = capsule(x, z, ax, az, bx, bz) + n2 * 60 - r; const k = smooth(16, -20, c); if (c < 160) h = Math.max(h, lerp(-c * 0.13 - 0.5, H * (1 + n * .5) + n2 * 9, k)); };
  head(-460, -640, 150, -720, 78, 40); head(-460, 800, 20, 930, 66, 27);
  head(1080, 560, 1200, 640, 70, 44); head(620, -1500, 760, -1560, 90, 58);
  return G.raise(h, x, z, n, n2);
}
const depth = (x, z) => -landH(x, z);

/* ---------- 时段 ---------- */
const TIMES = {
  dawn: { name: '清晨', az: 118, el: 13, sun: '#ffc98f', si: 3.6, zen: '#3f86d2', hor: '#ffe6cd', glow: '#ffb67c', gi: .8, deep: '#0b5a72', shal: '#2fb5ae', amb: '#9fc0e6', ai: .95, exp: 1.72, cov: .10, cloud: '#fff0e2', cs: '#a98fa6' },
  noon: { name: '正午', az: 40, el: 56, sun: '#fff3dd', si: 4.2, zen: '#2a72cc', hor: '#cfe6f5', glow: '#fff1cf', gi: 0.45, deep: '#065a86', shal: '#25c6bd', amb: '#b4d6f5', ai: .85, exp: 1.72, cov: .08, cloud: '#ffffff', cs: '#9db4cd' },
  dusk: { name: '黄昏', az: 250, el: 9, sun: '#ff9a55', si: 3.6, zen: '#4f7cc4', hor: '#ffcfa2', glow: '#ff9152', gi: 1.0, deep: '#114a6b', shal: '#2c8f98', amb: '#b9b4dc', ai: 1.1, exp: 1.9, cov: .13, cloud: '#ffd2ad', cs: '#6f5c86' },
  night: { name: '夜里', az: 262, el: 24, sun: '#4f6796', si: 2.6, zen: '#0a1a42', hor: '#2c4779', glow: '#4f74b8', gi: .55, deep: '#062a4a', shal: '#1c6a80', amb: '#6f8fce', ai: .62, exp: 1.42, cov: .06, cloud: '#6f86b8', cs: '#22305a' }
};
const SKY = `
uniform vec3 uSun,uZen,uHor,uGlow,uSunC; uniform float uGi;
vec3 skyCol(vec3 d){ float h=max(d.y,0.); vec3 c=mix(uHor,uZen,1.-exp(-h*3.4)); float s=max(dot(d,uSun),0.);
 c=mix(c,uGlow,(pow(s,5.)*.32+pow(s,24.)*.35)*uGi*(1.-smoothstep(0.,.75,h)*.6)); return c; }`;

function dataTex(arr, n, fmt) { const t = new THREE.DataTexture(arr, n, n, fmt || THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }
function noiseTex() { const a = new Uint8Array(NN * NN * 4); for (let i = 0; i < NN * NN; i++) { const v = NOISE[i] * 255; a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = v; a[i * 4 + 3] = 255; } return dataTex(a, NN); }
const DR = 3600; // 水深贴图覆盖范围
function depthTex() { const n = 512, a = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const h = landH(((x + .5) / n - .5) * DR, ((y + .5) / n - .5) * DR), i = (y * n + x) * 4; a[i] = clamp((h + 12) / 16 * 255, 0, 255); a[i + 3] = 255; } const t = dataTex(a, n); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; }

class World {
  constructor(scene, q, fx) {
    this.scene = scene; this.fx = fx; fx.bake(); this.nt = noiseTex(); this.dt = depthTex();
    this.refl = new THREE.WebGLRenderTarget(q > 0 ? 768 : 512, q > 0 ? 768 : 512, { type: fx.ok ? THREE.HalfFloatType : THREE.UnsignedByteType }); this.rcam = new THREE.PerspectiveCamera();
    this.U = {
      uSun: { value: new THREE.Vector3(0, 1, 0) }, uZen: { value: C('#fff') }, uHor: { value: C('#fff') }, uGlow: { value: C('#fff') }, uSunC: { value: C('#fff') }, uGi: { value: 1 },
      uT: { value: 0 }, uNoise: { value: this.nt }, uCl: { value: fx.cl }, uCov: { value: 0 }, uFoam: { value: fx.foam }, uEnv: { value: null }, uSim: { value: null }, uWA: { value: null }, uWB: { value: null }, uSC: { value: new THREE.Vector2() }, uDep: { value: this.dt }, uCloud: { value: C('#fff') }, uCS: { value: C('#fff') },
      uDeep: { value: C('#fff') }, uShal: { value: C('#fff') }, uAmb: { value: C('#fff') }, uC: { value: new THREE.Vector2() }, uGustO: { value: new THREE.Vector2() }, uGusty: { value: .25 }, uWind: { value: .8 }, uWdir: { value: new THREE.Vector2() },
      uW1: { value: Array.from({ length: 5 }, () => new THREE.Vector4()) }, uW2: { value: Array.from({ length: 5 }, () => new THREE.Vector4()) },
      uRef: { value: this.refl.texture }, uRM: { value: new THREE.Matrix4() }, uRon: { value: 1 }, uTurb: { value: 0 }, uVis: { value: 1 }, uBoard: { value: new THREE.Vector4() }
    };
    this.sun = new THREE.DirectionalLight('#fff', 3); this.sun.castShadow = true; const sc = this.sun.shadow; sc.mapSize.set(1024, 1024); Object.assign(sc.camera, { left: -4, right: 4, top: 5, bottom: -3, near: 1, far: 60 }); sc.bias = -0.0006; sc.normalBias = 0.02;
    this.hemi = new THREE.HemisphereLight('#fff', '#357', 1); this.sun.layers.enable(1); this.hemi.layers.enable(1); scene.add(this.sun, this.sun.target, this.hemi);
    fx.initSim(this.U, q); this.sky(); this.ocean(q); this.land(); this.props();
  }
  sky() {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: this.U, vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
      fragmentShader: SKY + G.CLOUD + `varying vec3 vD; void main(){ vec3 d=normalize(vD); float s=max(dot(d,uSun),0.); vec3 c=skyCol(d); c+=uSunC*(smoothstep(.99962,.99985,s)*26.+pow(s,1400.)*2.2+pow(s,120.)*.16); c=clouds(c,d); gl_FragColor=vec4(c,1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
      }` });
    const o = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), m); o.frustumCulled = false; o.renderOrder = -10; this.scene.add(o);
  }
  ocean(q) {
    const nr = q > 0 ? 190 : 140, na = q > 0 ? 220 : 160, pos = new Float32Array((nr + 1) * na * 3), idx = [];
    for (let i = 0; i <= nr; i++) { const r = i === 0 ? 0 : (q > 0 ? .2 : .26) * i + Math.pow(i / nr, 5) * 7000; for (let j = 0; j < na; j++) { const a = (j + (i % 2) * .5) / na * Math.PI * 2, k = (i * na + j) * 3; pos[k] = Math.cos(a) * r; pos[k + 2] = Math.sin(a) * r; } }
    for (let i = 0; i < nr; i++) for (let j = 0; j < na; j++) { const a = i * na + j, b = i * na + (j + 1) % na, c = a + na, d = b + na; if (i % 2) idx.push(a, b, d, a, d, c); else idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
    const m = this.om = new THREE.ShaderMaterial({ uniforms: this.U, side: THREE.DoubleSide,
      vertexShader: `uniform vec2 uC,uSC; uniform float uT,uWind; uniform vec4 uW1[5],uW2[5]; uniform mat4 uRM; uniform sampler2D uSim,uWA; varying vec3 vW; varying vec2 vP; varying float vY; varying vec4 vR;
      void main(){ vec2 p=position.xz+uC; vP=p; float dist=length(position.xz); vec3 o=vec3(p.x,0.,p.y);
       for(int i=0;i<5;i++){ vec4 a=uW1[i],b=uW2[i]; float L=6.283/a.z, f=1.-smoothstep(L*9.,L*26.,dist); if(f<=0.) continue; float ph=a.z*dot(a.xy,p)-b.x*uT+b.z, A=a.w*f; o.xz+=a.xy*(b.y*A*cos(ph)); o.y+=A*sin(ph); }
       vY=o.y; if(dist<30.){ vec2 u=(o.xz-uSC)/54.+.5; float k=1.-smoothstep(20.,28.,dist); o.y+=texture2D(uSim,u).r*k; o.y+=texture2D(uWA,o.xz/23.).b*.10*uWind*k*smoothstep(1.2,4.,dist); }
       vW=o; vR=uRM*vec4(o.x,0.,o.z,1.); gl_Position=projectionMatrix*viewMatrix*vec4(o,1.); }`,
      fragmentShader: SKY + `uniform sampler2D uNoise,uDep,uRef,uSim,uWA,uWB,uFoam,uEnv,uCl; uniform float uT,uGusty,uWind,uRon,uTurb,uVis; uniform vec4 uW1[5],uW2[5],uBoard; uniform vec2 uGustO,uWdir,uSC; uniform vec3 uDeep,uShal,uAmb; varying vec3 vW; varying vec2 vP; varying float vY; varying vec4 vR;
      vec3 envl(vec3 d,float l){ return textureLod(uEnv,vec2(atan(d.z,d.x)*.1591549+.5,asin(clamp(d.y,-1.,1.))*.3183099+.5),l).rgb; }
      void main(){ vec3 V=cameraPosition-vW; float dist=length(V); V/=dist; vec2 P=vW.xz;
       vec2 s=vec2(0.); float am=0.; for(int i=0;i<5;i++){ vec4 a=uW1[i],b=uW2[i]; float L=6.283/a.z; float f=1.-smoothstep(L*14.,L*80.,dist); s+=a.xy*(a.z*a.w*f*cos(a.z*dot(a.xy,vP)-b.x*uT+b.z)); am+=a.w; }
       float gu=texture2D(uNoise,(P-uGustO)*${(1 / GUST_SCALE).toFixed(8)}).r*2.-1.; float g=clamp(gu*uGusty*2.6,-.8,1.1); float rough=uWind*(1.+g*.7); vec2 wq=vec2(dot(P,uWdir),dot(P,vec2(-uWdir.y,uWdir.x))); float paw=smoothstep(.48,.72,texture2D(uNoise,vec2(wq.x/520.-uT*.0115,wq.y/130.)).r)*clamp(.55+g*1.3,0.,1.2); rough*=1.+paw*.6; // 猫爪风：一片片深色细纹顺着风跑
       vec4 wa=texture2D(uWA,P/23.); vec2 q=vec2(P.x*.7986+P.y*.6018,-P.x*.6018+P.y*.7986); vec2 w2=texture2D(uWA,q/61.3+.31).xy; w2=vec2(w2.x*.7986-w2.y*.6018,w2.x*.6018+w2.y*.7986);
       vec4 wb=texture2D(uWB,P/5.3); vec2 w3=texture2D(uWB,q/2.17+.17).xy; w3=vec2(w3.x*.7986-w3.y*.6018,w3.x*.6018+w3.y*.7986);
       vec2 su=(P-uSC)/54.+.5; vec4 sm=vec4(0.); vec2 ss=vec2(0.); if(su.x>0.&&su.y>0.&&su.x<1.&&su.y<1.){ vec2 e=abs(su-.5)*2.; float ed=1.-smoothstep(.8,1.,max(e.x,e.y)); sm=texture2D(uSim,su)*ed; float o=1./320.; ss=vec2(texture2D(uSim,su+vec2(o,0.)).r-texture2D(uSim,su-vec2(o,0.)).r,texture2D(uSim,su+vec2(0.,o)).r-texture2D(uSim,su-vec2(0.,o)).r)*ed/(108.*o); }
       float calm=1.-clamp(sm.b*.9,0.,.55); s+=(wa.xy*.85+w2*.55)*rough+(wb.xy*.8+w3*.45*(1.4-1.4*smoothstep(5.,45.,dist)))*rough*calm; s+=ss*1.15;
       float var=.0009+.030*rough*rough*(1.-exp(-dist/70.))+.02*sm.a;
       vec3 N=normalize(vec3(-s.x,1.,-s.y)); float nv=dot(N,V); if(nv<.05){ N=normalize(N+V*(.06-nv)); nv=max(dot(N,V),.05); }
       float F=.02+.98*pow(1.-nv,5.)/(1.+16.*var*(1.-nv)); F*=mix(1.,.72,smoothstep(20.,500.,dist));
       vec3 R=reflect(-V,N); R.y=abs(R.y)+var*1.6+.004; R=normalize(R); vec3 sky=envl(R,.6+var*70.);
       if(uRon>.5){ vec2 uv=vR.xy/vR.w+N.xz*vec2(.10,.17)*clamp(12./dist,.10,1.); vec4 rf=texture2D(uRef,uv); if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.) sky=mix(sky,rf.rgb,rf.a*.82); }
       float dep=12.-texture2D(uDep,P/${DR.toFixed(1)}+.5).r*16.; float sh=exp(-max(dep,0.)*.26); float sunK=clamp(uSun.y*1.5+.28,0.,1.); float cs=mix(.78,1.06,smoothstep(.35,.6,texture2D(uCl,P/1500.+uT*.0004).r));
       vec2 rp=P-V.xz/max(V.y,.2)*min(dep,3.)*.4; float reef=smoothstep(.45,.75,texture2D(uNoise,rp/160.).r)*smoothstep(1.,4.,dep);
       vec3 body=mix(uDeep,uShal,clamp(sh*(1.-reef*.6),0.,1.)); vec3 bed=vec3(.80,.70,.48)*(.75+.5*texture2D(uFoam,rp/7.+s*.4).r*smoothstep(4.,.5,dep)); body=mix(body,bed*vec3(.75,1.,.95),smoothstep(2.4,.1,dep)*.75);
       float aer=clamp(sm.b*.55+sm.a*.25,0.,1.); body=mix(body,uShal*1.15,aer*.75); body*=uAmb*.55+uSunC*.80*sunK*cs;
       vec3 L=normalize(vec3(uSun.x,.10,uSun.z)); float back=pow(max(dot(-V,L),0.),3.); float hgt=clamp(vY/am*.75+.35,0.,1.3); float face=clamp(dot(s,-normalize(uSun.xz+1e-4))*2.2+.25,0.,1.4);
       body+=uShal*uSunC*(back*(.10+.75*hgt*hgt*face)+.05*hgt)*(.45+sunK)*(1.-smoothstep(150.,900.,dist)*.7); body*=(1.-clamp(g,0.,1.)*.34)*(1.-paw*.36);
       vec3 c=mix(body,sky,F); vec3 H=normalize(uSun+V); float nh=max(dot(N,H),0.),nl=max(dot(N,uSun),.02),a2=max(var*1.7,.0016); float dn=nh*nh*(a2-1.)+1.; float D=a2/(3.14159*dn*dn); float fs=.02+.98*pow(1.-max(dot(H,V),0.),5.); c+=uSunC*3.2*min(D*fs*nl/(4.*max(nv*nl,.045)),14.)*cs*smoothstep(-.02,.06,uSun.y);
       // 泡沫：近处用会留存的模拟结果，远处用浪峰估计
       float cn=texture2D(uCl,P/61.+uT*.004).r+(uWind-.8)*.26; float far=smoothstep(14.,30.,dist); float cap=smoothstep(.55,.95,vY/am+(wa.b+.05)*1.2)*smoothstep(.50,.64,cn); float cap2=smoothstep(.60,.72,texture2D(uCl,(P-uWdir*uT*1.3)/vec2(83.,47.)).b*.55+texture2D(uCl,P/29.-uT*.01).g*.45+g*.08+(uWind-1.)*.12)*smoothstep(40.,170.,dist);
       vec2 fu=P+s*.35; vec3 f1=texture2D(uFoam,fu/2.3).rgb,f2=texture2D(uFoam,fu.yx/.83+.4).rgb; float lace=max(f1.r*.8+f2.r*.2,f2.r*.45), fro=f1.g*.45+f2.g*.55;
       float amt=max(sm.b,max(cap*far*.9,cap2*.75)); float ln=texture2D(uNoise,vec2(wq.x/1500.-uT*.0012,wq.y/64.+.02*sin(wq.x*.03))).r*.62+texture2D(uNoise,vec2(wq.x/420.-uT*.004,wq.y/27.)).r*.38; amt=max(amt,smoothstep(.56,.70,ln)*smoothstep(.62,1.05,uWind*(1.+g*.5))*smoothstep(3.,12.,dist)*(1.-smoothstep(200.,500.,dist))*.56); float wash=sin(dep*3.2+uT*.75+texture2D(uNoise,P/33.).r*7.)*.5+.5; amt=max(amt,smoothstep(1.9,.1,dep)*(.25+.75*wash)); float rk=smoothstep(3.2,.4,dep)*step(P.x,9999.)*smoothstep(.5,.75,texture2D(uCl,P/37.+uT*.01).g); amt=max(amt,rk*.7);
       float pat=mix(lace,mix(lace,1.,fro),smoothstep(.45,1.,amt)); float foam=smoothstep(1.02-amt,1.36-amt*.95,pat+.16*sm.a); foam*=smoothstep(.02,.16,amt); foam=mix(foam,amt*.5,smoothstep(60.,260.,dist)*step(.001,amt));
       vec3 fN=normalize(N+vec3(f2.g-.5,0.,f1.g-.5)*.9); vec3 fc=(uAmb*.62+uSunC*1.15*clamp(dot(fN,uSun)*.8+.25,0.,1.)*cs)*(.68+.36*fro); c=mix(c,fc,clamp(foam,0.,1.)*.93);
       float bl=1.-smoothstep(.15,1.,length((P-uBoard.xy)/uBoard.z)); c*=1.-bl*.35*(1.-foam*.6);
       float fg=1.-exp(-pow(dist/(3300.*uVis),1.5)); vec3 hd=normalize(vec3(-V.x,.012,-V.z)); c=mix(c,skyCol(hd),fg); gl_FragColor=vec4(min(c,vec3(40.)),1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
      }` });
    const o = this.sea = new THREE.Mesh(g, m); o.frustumCulled = false; this.scene.add(o);
  }
  land() {
    const mat = this.lm = new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: `varying vec3 vW,vN; void main(){ vW=(modelMatrix*vec4(position,1.)).xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      fragmentShader: SKY + `uniform sampler2D uNoise,uCl; uniform vec3 uAmb; uniform float uVis; varying vec3 vW,vN;
      void main(){ vec3 N=normalize(vN); float a=texture2D(uNoise,vW.xz/83.).r,b=texture2D(uNoise,vW.xz/19.).r,h=vW.y;
       float strat=texture2D(uNoise,vec2((vW.x+vW.z)/240.,h/21.)).r, vert=texture2D(uNoise,vec2((vW.x-vW.z)/17.,h/70.)).r;
       vec3 rock=mix(vec3(.30,.19,.10),vec3(.66,.45,.25),strat)*(.6+.65*vert);
       vec3 an=abs(N); vec2 q1=an.x>an.z?vW.zy:vW.xy; float d1=texture2D(uCl,q1*vec2(1.,.55)/19.).r,d2=texture2D(uCl,q1*vec2(1.,1.5)/6.3+.3).g,crk=smoothstep(.40,.52,texture2D(uCl,q1*vec2(1.,.34)/34.+.6).r); // 近看有裂纹和颗粒
       float ca=step(vW.z,-965.)*step(-130.,vW.x)*step(vW.x,531.), ka=1.-smoothstep(235.,262.,length(vW.xz-vec2(560.,905.)));
       float band=texture2D(uNoise,vec2((vW.x+vW.z)/300.,h/9.)).r; rock=mix(rock,mix(vec3(.50,.17,.08),vec3(.90,.47,.24),smoothstep(.3,.7,band*.6+strat*.4))*(.72+.5*vert),ca); rock=mix(rock,mix(vec3(.34,.33,.29),vec3(.74,.71,.62),vert*.65+a*.35),ka); rock*=(.62+.5*d1+.38*d2)*mix(.6,1.,crk);
       vec3 grass=mix(vec3(.055,.11,.03),vec3(.20,.25,.075),a*.65+b*.4); grass=mix(grass,vec3(.025,.06,.022),smoothstep(.56,.68,b)*.8);
       vec3 sand=mix(vec3(.72,.57,.36),vec3(.85,.72,.50),b); sand=mix(vec3(.38,.29,.18),sand,smoothstep(.1,.9,h));
       float cl=smoothstep(.83,.66,N.y+(b-.5)*.14); vec3 c=mix(sand,grass,smoothstep(2.4,4.6,h+(a-.5)*2.4)); c=mix(c,rock,cl); c=mix(c,vec3(.07,.15,.04)*(.7+d2),ka*cl*smoothstep(.52,.62,b*.55+d1*.3+a*.2)*smoothstep(2.,6.,h)*.85); c=mix(c,rock*.35,smoothstep(1.6,.2,h)*cl);
       N=normalize(N+vec3(b-.5+(d1-.5)*cl*.9,(d2-.5)*cl*.5,vert-.5+(d2-.5)*cl*.9)*.62); float df=max(dot(N,uSun),0.); c*=uSunC*df*.95+uAmb*(.40+.24*N.y+.12*cl)+uSunC*.05*cl;
       vec3 v=vW-cameraPosition; float d=length(v); v/=d; float fg=1.-exp(-pow(d/(2500.*uVis),1.25)); c=mix(c,skyCol(normalize(vec3(v.x,.03,v.z)))*.97,fg); gl_FragColor=vec4(c,1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
      }` });
    const patch = (x0, x1, z0, z1, st) => {
      const nx = Math.round((x1 - x0) / st), nz = Math.round((z1 - z0) / st), p = [], id = [], hs = [];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + i * st, z = z0 + j * st, h = landH(x, z); hs.push(h); p.push(x, Math.max(h, -4), z); }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; if (Math.max(hs[a], hs[b], hs[c], hs[d]) < -1.5) continue; id.push(a, c, b, b, c, d); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); const o = new THREE.Mesh(g, mat); o.layers.enable(1); this.scene.add(o);
    };
    patch(-560, 340, -960, 1140, 9); patch(-2100, -560, -2400, 2400, 34); patch(-560, -150, -2400, -960, 24); patch(-560, -150, 1140, 2400, 24); patch(900, 1380, 400, 820, 9); patch(534, 960, -1740, -1360, 11); patch(-112, 528, -1572, -962, 7); patch(560, 1080, -860, -360, 8); patch(790, 1210, -40, 380, 5);
  }
  props() {
    const S = this.scene, std = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .8 }, o)), M = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    let s = 3; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    // 诺福克松
    const cones = []; for (let i = 0; i < 6; i++) { const g = new THREE.ConeGeometry(2.5 * (1 - i * .15), 1.6, 7, 1, true); g.translate(0, 3 + i * 2.1, 0); cones.push(g); } const tr = new THREE.CylinderGeometry(.14, .32, 15, 5); tr.translate(0, 7, 0); cones.push(tr);
    const tg = merge(cones), trees = new THREE.InstancedMesh(tg, std('#1f3d24', { side: THREE.DoubleSide }), 190); let k = 0;
    for (let t = 0; t < 4000 && k < 190; t++) { const z = -560 + rnd() * 1300, x = shoreX(z) - 62 - Math.pow(rnd(), 2) * 260, h = landH(x, z); if (h < 3 || h > 60 || landH(x + 6, z) - h > 3) continue; const a = .6 + rnd() * .75; trees.setMatrixAt(k++, M.compose(v.set(x, h - .5, z), q.identity(), sc.set(a, a * (0.9 + rnd() * .4), a))); } trees.count = k; trees.layers.enable(1); S.add(trees);
    // 山坡房子
    const hg = merge([new THREE.BoxGeometry(11, 6, 9).translate(0, 3, 0)]), rg = new THREE.ConeGeometry(9.2, 3.4, 4).rotateY(Math.PI / 4).translate(0, 7.7, 0), hs = new THREE.InstancedMesh(hg, std('#ffffff'), 70), rs = new THREE.InstancedMesh(rg, std('#ffffff'), 70); k = 0; const col = new THREE.Color();
    for (let t = 0; t < 3000 && k < 70; t++) { const z = -480 + rnd() * 1150, x = shoreX(z) - 130 - rnd() * 330, h = landH(x, z); if (h < 6) continue; q.setFromAxisAngle(v.set(0, 1, 0), Math.PI / 2 + (rnd() - .5) * .7); const a = .8 + rnd() * .6; M.compose(v.set(x, h - 1, z), q, sc.set(a, a, a)); hs.setMatrixAt(k, M); rs.setMatrixAt(k, M); hs.setColorAt(k, col.set(['#f4efe6', '#e8dccb', '#ffffff', '#d9e3e6'][k % 4])); rs.setColorAt(k, col.set(['#a5482f', '#6b5a50', '#8c3f2d', '#4b5660'][(k * 7) % 4])); k++; } hs.count = rs.count = k; S.add(hs, rs);
    // 灯塔
    const L = new THREE.Group(); const w = std('#f7f4ec', { roughness: .6 }), rd = std('#c2362b'); const add = (g, m, y) => { const o = new THREE.Mesh(g, m); o.position.y = y; o.layers.enable(1); L.add(o); }; add(new THREE.CylinderGeometry(2.6, 4, 20, 20), w, 10); add(new THREE.CylinderGeometry(4, 4, .8, 20), rd, 20.4); add(new THREE.CylinderGeometry(2, 2, 3.6, 12), std('#ffe9a8', { emissive: '#ffc860', emissiveIntensity: .7 }), 22.4); add(new THREE.SphereGeometry(2.5, 16, 8, 0, 7, 0, 1.6), rd, 24.1); L.position.set(110, landH(110, -712) - 1, -712); S.add(L);
    // 远处帆船
    this.yachts = [[330, 260, 50, 5], [520, -180, 210, 4], [760, 420, 330, 6], [240, -430, 120, 3.4], [980, -190, 200, 5]].map(([x, z, h, sp], i) => { const g = new THREE.Group(); const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8, 0, 7, Math.PI / 2, Math.PI / 2).scale(1.5, 1.3, 5), std(['#fff', '#1d3f5e', '#fff', '#b3392c', '#fff'][i], { side: THREE.DoubleSide })); hull.position.y = 1; const deck = new THREE.Mesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2).scale(1.5, 1, 5), std('#d9c39c')); deck.position.y = 1; const sm = std('#fbf7ee', { side: THREE.DoubleSide, emissive: '#fff', emissiveIntensity: .12 }); const tri = (a, b, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); g.computeVertexNormals(); return new THREE.Mesh(g, sm); }; g.add(hull, deck, tri([0, 2, 0], [1.4, 2, 4.4], [.2, 13, .2]), tri([0, 1.6, -4.6], [1, 2, -.6], [0, 11, -.2])); g.userData = { h: h * D, sp }; g.position.set(x, 0, z); g.traverse(o => o.layers.enable(1)); S.add(g); return g; });
    // 海鸥
    this.gulls = Array.from({ length: 7 }, (_, i) => { const g = new THREE.Group(), m = std('#f6f8fa', { side: THREE.DoubleSide }), wing = s => { const w = new THREE.Group(), b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -.13, 0, 0, .13, s * .45, .06, .08, 0, 0, -.13, s * .45, .06, .08, s * .45, .06, -.12, s * .45, .06, -.12, s * .45, .06, .08, s * .95, -.02, .16], 3)); b.computeVertexNormals(); w.add(new THREE.Mesh(b, m)); return w; }; const l = wing(-1), r = wing(1); g.add(l, r, new THREE.Mesh(new THREE.SphereGeometry(.1, 8, 6).scale(1, 1, 3), m)); g.userData = { l, r, p: i * 1.7, R: 14 + i * 5, y: 7 + (i * 3.7) % 9 }; S.add(g); return g; });
    this.gc = new THREE.Vector3(); this.places = G.buildPlaces(S, landH, this.lm, merge, rnd); this.realm = G.buildRealm(S, landH, this.lm, merge); this.mix = { d: C('#000'), s: C('#000'), k: 0, vis: 1, wave: 1 };
  }
  buoy(color) {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color, roughness: .45 }); const a = new THREE.Mesh(new THREE.CylinderGeometry(.55, .75, 1.7, 18), m); a.position.y = .7; const b = new THREE.Mesh(new THREE.SphereGeometry(.55, 18, 8, 0, 7, 0, 1.57).scale(1, .5, 1), m); b.position.y = 1.55; const c = new THREE.Mesh(new THREE.CylinderGeometry(.665, .69, .32, 18), new THREE.MeshStandardMaterial({ color: '#fff', roughness: .5 })); c.position.y = .8; g.add(a, b, c); g.traverse(o => o.layers.enable(1)); this.scene.add(g); return g;
  }
  /* 白天从清晨慢慢走到黄昏，k 从 0 到 1 */
  dayTime(k) {
    const a = k < .5 ? TIMES.dawn : TIMES.noon, b = k < .5 ? TIMES.noon : TIMES.dusk, q = k < .5 ? smooth(.02, .4, k) : smooth(.55, .98, k), T = {}; for (const i in a) T[i] = typeof a[i] === 'number' ? lerp(a[i], b[i], q) : a[i][0] === '#' ? '#' + C(a[i]).lerp(C(b[i]), q).getHexString() : a[i]; T.az = lerp(118, 250, k); T.el = lerp(13, 9, k) + Math.sin(Math.PI * k) * 34; this.setTime(T);
  }
  setTime(id) {
    const T = this.T = typeof id === 'string' ? TIMES[id] : id, U = this.U, a = T.az * D, e = T.el * D; U.uSun.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); U.uZen.value.set(T.zen); U.uHor.value.set(T.hor); U.uGlow.value.set(T.glow); U.uSunC.value.set(T.sun); U.uGi.value = T.gi; U.uDeep.value.set(T.deep); U.uShal.value.set(T.shal); U.uAmb.value.set(T.amb); U.uCloud.value.set(T.cloud); U.uCS.value.set(T.cs);
    this.sun.color.set(T.sun); this.sun.intensity = T.si; this.hemi.color.set(T.amb); this.hemi.groundColor.set(T.deep).lerp(C('#5d8f98'), .5); this.hemi.intensity = T.ai; this.scene.fog = new THREE.FogExp2(C(T.hor), .00028); this.exposure = T.exp; U.uCov.value = T.cov; this.scene.environment = this.fx.env(U, SKY); U.uEnv.value = this.fx.er.texture;
  }
  /* 水色、雾、浪随所在水域慢慢变 */
  zone(dt, sim, now, rush) {
    const sg = rush ? rush.surge : 1, st = rush ? rush.storm : 0;
    const { q, w } = G.zoneMix(sim.x, sim.z), m = this.mix, K = now ? 1 : 1 - Math.exp(-dt * .9), tint = q && q.deep ? w : 0; if (tint > 0) { const j = m.k < .02 ? 1 : K; m.d.lerp(C(q.deep), j); m.s.lerp(C(q.shal), j); } m.k += (tint - m.k) * K; m.vis += (lerp(1, q && q.vis || 1, w) - m.vis) * K; m.wave += (lerp(1, q && q.wave || 1, w) - m.wave) * K;
    const U = this.U; U.uDeep.value.set(this.T.deep).lerp(m.d, m.k * .85); U.uShal.value.set(this.T.shal).lerp(m.s, m.k * .85); const vis = lerp(m.vis, Math.min(m.vis, .3), st); U.uVis.value = vis; this.scene.fog.density = .00028 / Math.pow(vis, 1.1); this.dim = 1 - st * .12; if (st > .002 || this.wasSt) { const gr = (u, c, t, k) => u.value.set(c).lerp(C(t), st * k); gr(U.uZen, this.T.zen, '#59646c', .92); gr(U.uHor, this.T.hor, '#a3adb0', .92); gr(U.uGlow, this.T.glow, '#a3adb0', .9); gr(U.uSunC, this.T.sun, '#4a5258', .85); gr(U.uCloud, this.T.cloud, '#8b959a', .9); U.uCov.value = lerp(this.T.cov, .42, st); this.sun.intensity = this.T.si * (1 - st * .7); this.scene.fog.color.copy(U.uHor.value); U.uDeep.value.lerp(C('#24434d'), st * .6); this.wasSt = st > .002; const e = Math.round(st * 5); if (e !== this.envSt) { this.envSt = e; this.scene.environment = this.fx.env(U, SKY); U.uEnv.value = this.fx.er.texture; } } sim.waves.forEach((v, i) => { if (v.A0 == null) v.A0 = v.A; v.A = v.A0 * (m.wave + st * .3) * (v.k < .22 ? 1 + (sg - 1) * 2.2 : sg > 1 ? 1 + (sg - 1) * .3 : 1); U.uW1.value[i].w = v.A; });
    this.realm.lampM.emissiveIntensity = lerp(.35, 2.6, smooth(34, 10, this.T.el));
  }
  setSim(sim) { sim.waves.forEach((w, i) => { this.U.uW1.value[i].set(w.dx, w.dz, w.k, w.A); this.U.uW2.value[i].set(w.w, w.q, w.ph, 0); }); this.U.uGusty.value = sim.gusty; this.U.uWind.value = clamp(sim.windKn / 16, .35, 1.45); this.U.uWdir.value.set(-Math.sin(sim.wd), Math.cos(sim.wd)); this.fx.waves(sim.wd + Math.PI, 1); this.fx.resetSim(); }
  gpu(dt, sim, rivals) { const f = this.fx, U = this.U; f.runWaves(sim.t); f.runSim(dt, sim, rivals); U.uWA.value = f.A.t.texture; U.uWB.value = f.B.t.texture; U.uSim.value = f.sa.texture; U.uSC.value.copy(f.sc2); }
  update(dt, sim, cam) {
    const U = this.U, t = sim.t; U.uT.value = t; U.uC.value.set(sim.x, sim.z); const w = sim.windKn / G.WS.KN * .8; U.uGustO.value.set(-Math.sin(sim.wd) * w * t, Math.cos(sim.wd) * w * t); U.uBoard.value.set(sim.x, sim.z, 1.1, 0);
    this.sun.target.position.set(sim.x, 1, sim.z); this.sun.position.copy(U.uSun.value).multiplyScalar(30).add(this.sun.target.position);
    const o = { y: 0, sx: 0, sz: 0 };
    for (const y of this.yachts) { const u = y.userData; y.position.x += Math.sin(u.h) * u.sp * dt; y.position.z -= Math.cos(u.h) * u.sp * dt; if (Math.hypot(y.position.x - 500, y.position.z) > 900) u.h += dt * .25; if (depth(y.position.x, y.position.z) < 6) u.h += dt * .5; if (G.inDense(y.position.x, y.position.z, 34)) u.h += dt * .9; waveAt(sim.waves, y.position.x, y.position.z, t, o); y.position.y = o.y * .7; y.rotation.set(0, -u.h, Math.sin(t * .7 + u.sp) * .04 + .12); }
    if (this.splash) this.places.update(dt, sim, waveAt, this.splash);
    this.gc.lerp(new THREE.Vector3(sim.x, 0, sim.z), Math.min(1, dt * .25)); for (const g of this.gulls) { const u = g.userData, a = t * .28 + u.p; g.position.set(this.gc.x + Math.cos(a) * u.R + 8, u.y + Math.sin(t * .4 + u.p) * 1.3, this.gc.z + Math.sin(a) * u.R - 14); g.rotation.set(0, -a - Math.PI, .3); const f = Math.sin(t * (7 + u.p % 2) + u.p) * (.5 + .5 * Math.sin(t * .5 + u.p)) * .6; u.l.rotation.z = -f; u.r.rotation.z = f; }
  }
  reflect(rn, cam) {
    const r = this.rcam, f = new THREE.Vector3(), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); cam.getWorldDirection(f); r.position.copy(cam.position); r.position.y *= -1; r.up.set(u.x, -u.y, u.z); r.lookAt(r.position.x + f.x, r.position.y - f.y, r.position.z + f.z); r.projectionMatrix.copy(cam.projectionMatrix); r.projectionMatrixInverse.copy(cam.projectionMatrixInverse); r.updateMatrixWorld(); r.layers.set(1);
    this.U.uRM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(r.projectionMatrix).multiply(r.matrixWorldInverse);
    const sh = rn.shadowMap.autoUpdate; rn.shadowMap.autoUpdate = false; rn.setRenderTarget(this.refl); rn.setClearColor(0, 0); rn.clear(); rn.render(this.scene, r); rn.setRenderTarget(null); rn.shadowMap.autoUpdate = sh;
  }
}
function merge(gs) { let n = 0; gs = gs.map(g => g.index ? g.toNonIndexed() : g); for (const g of gs) n += g.attributes.position.count; const p = new Float32Array(n * 3), m = new Float32Array(n * 3); let o = 0; for (const g of gs) { p.set(g.attributes.position.array, o); m.set(g.attributes.normal.array, o); o += g.attributes.position.array.length; } const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(p, 3)); r.setAttribute('normal', new THREE.BufferAttribute(m, 3)); return r; }
G.World = World; G.TIMES = TIMES; G.depthAt = depth; G.landAt = landH; G.shoreX = shoreX;
})(window);
