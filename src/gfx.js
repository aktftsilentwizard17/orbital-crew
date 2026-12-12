// Graphics toolkit: GPU texture baking, procedural sky, planet surfaces, panel textures.
import * as THREE from 'three';

export const GLSL_NOISE = /* glsl */ `
float hash13(vec3 p){ p=fract(p*0.3183099+vec3(.71,.113,.419)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
vec3 hash33(vec3 p){
  p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6)));
  return fract(sin(p)*43758.5453123);
}
float vnoise(vec3 x){
  vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){ float s=0.0,a=0.5; for(int i=0;i<6;i++){ s+=a*vnoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return s; }
float fbm4(vec3 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return s; }
`;

const BAKE_HEAD = /* glsl */ `
precision highp float;
varying vec2 vUv;
const float PI=3.14159265359;
vec3 dirFromUv(vec2 uv){ float lon=uv.x*2.0*PI; float lat=(uv.y-0.5)*PI; return vec3(cos(lat)*cos(lon), sin(lat), cos(lat)*sin(lon)); }
`;

const quadGeo = new THREE.PlaneGeometry(2, 2);

// Render a fragment shader once into a (mip-mapped, half-float, linear) texture.
export function bake(renderer, fragment, uniforms = {}, w = 2048, h = 1024) {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    generateMipmaps: true, depthBuffer: false,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping,
  });
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: BAKE_HEAD + GLSL_NOISE + fragment,
    depthTest: false, depthWrite: false,
  });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(quadGeo, mat));
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(prev);
  mat.dispose();
  rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return rt.texture;
}

// ---------------------------------------------------------------- sky
const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 sunDir;
${GLSL_NOISE}
void main(){
  vec3 d=normalize(vDir);
  vec3 gn=normalize(vec3(0.25,0.9,-0.35));
  float lat=dot(d,gn);
  float band=exp(-lat*lat*14.0);
  float core=exp(-lat*lat*50.0);
  float cloud=fbm4(d*2.6+1.3);
  float dust=fbm4(d*6.0+7.0);
  float dust2=fbm4(d*13.0-3.0);
  vec3 col=vec3(0.002,0.0035,0.009);
  vec3 glow=mix(vec3(0.07,0.09,0.17), vec3(0.42,0.30,0.2), core);
  float lanes=smoothstep(0.42,0.68,dust);
  col+=glow*band*(0.45+0.9*cloud)*(1.0-0.82*lanes*band);
  float n1=smoothstep(0.56,0.84,fbm4(d*3.1+11.0));
  col+=vec3(0.30,0.06,0.24)*n1*0.30*smoothstep(0.3,0.9,dust2);
  float n2=smoothstep(0.58,0.86,fbm4(d*2.3-5.0));
  col+=vec3(0.03,0.16,0.30)*n2*0.38;
  col+=vec3(0.75,0.8,1.0)*pow(fbm4(d*70.0),7.0)*band*1.3;   // unresolved star haze
  // the sun: bright disc plus corona
  float s=max(dot(d,sunDir),0.0);
  col+=vec3(9.0,7.2,4.6)*smoothstep(0.99955,0.99985,s);
  col+=vec3(1.0,0.78,0.5)*pow(s,900.0)*3.0 + vec3(1.0,0.7,0.42)*pow(s,120.0)*0.55 + vec3(0.9,0.6,0.4)*pow(s,10.0)*0.06;
  gl_FragColor=vec4(col,1.0);
}`;

export function bakeSky(renderer, sunDir, size = 1024) {
  const cubeRT = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(
    new THREE.SphereGeometry(5, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthTest: false, depthWrite: false,
      uniforms: { sunDir: { value: sunDir.clone() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: SKY_FRAG,
    })
  ));
  new THREE.CubeCamera(0.1, 20, cubeRT).update(renderer, scene);
  return cubeRT.texture;
}

export function makeStars(count = 9000) {
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    // concentrate some stars toward the galactic band
    pos[i * 3] = s * Math.cos(th) * 15000; pos[i * 3 + 1] = u * 15000; pos[i * 3 + 2] = s * Math.sin(th) * 15000;
    const mag = Math.pow(Math.random(), 7);
    const b = 0.25 + mag * 3.2;
    const temp = Math.random();
    const c = temp < 0.15 ? [1.0, 0.75, 0.55] : temp < 0.65 ? [0.9, 0.93, 1.0] : [0.65, 0.78, 1.0];
    col[i * 3] = c[0] * b; col[i * 3 + 1] = c[1] * b; col[i * 3 + 2] = c[2] * b;
    size[i] = 1.2 + mag * 3.4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { px: { value: Math.min(window.devicePixelRatio, 2) } },
    vertexShader: `attribute vec3 aCol; attribute float aSize; uniform float px; varying vec3 vCol;
      void main(){ vCol=aCol; gl_PointSize=aSize*px; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vCol; void main(){ float d=length(gl_PointCoord-0.5)*2.0; float a=clamp(1.0-d,0.0,1.0); a*=a; gl_FragColor=vec4(vCol*a,1.0); }`,
    blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: false,
  });
  const pts = new THREE.Points(g, m);
  pts.renderOrder = -9;
  pts.frustumCulled = false;
  return pts;
}

// ---------------------------------------------------------------- planets
const CRATERS = /* glsl */ `
vec2 craterLayer(vec3 p, float scale, float density, float seed){
  vec3 q=p*scale+seed; vec3 ip=floor(q); float bowl=0.0, rim=0.0;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){
    vec3 g=ip+vec3(float(x),float(y),float(z));
    vec3 r=hash33(g);
    if(r.x>density) continue;
    vec3 c=g+0.15+0.7*hash33(g+13.7);
    float rad=mix(0.20,0.48,r.y*r.y);
    float d=length(q-c)/rad;
    if(d<1.0) bowl+=(1.0-d*d)*(0.45+0.55*r.z);
    rim+=exp(-pow((d-1.03)*5.5,2.0))*(0.25+0.45*r.z);
  }
  return vec2(bowl,rim);
}
`;

export function bakeMoon(renderer) {
  const common = /* glsl */ `
  uniform int mode;
  ${CRATERS}
  void main(){
    vec3 p=dirFromUv(vUv);
    float mare=smoothstep(0.52,0.6,fbm4(p*1.35+4.0));
    float base=fbm(p*3.0+2.0);
    vec2 c1=craterLayer(p,5.0,0.42,0.0);
    vec2 c2=craterLayer(p,12.0,0.38,31.0);
    vec2 c3=craterLayer(p,30.0,0.34,57.0);
    vec2 c4=craterLayer(p,70.0,0.3,91.0);
    float bowl=c1.x*0.9+c2.x*0.6+c3.x*0.4+c4.x*0.25;
    float rim=c1.y*0.9+c2.y*0.6+c3.y*0.4+c4.y*0.25;
    float h=0.5+(base-0.5)*mix(0.5,0.12,mare)-bowl*0.30+rim*0.13-mare*0.08+(fbm(p*90.0)-0.5)*0.04;
    if(mode==1){ gl_FragColor=vec4(vec3(clamp(h,0.0,1.0)),1.0); return; }
    float g=mix(0.30,0.48,fbm(p*7.0+9.0));
    vec3 col=vec3(g)*vec3(1.0,0.96,0.9);
    col=mix(col,vec3(0.13,0.14,0.16),mare*0.85);
    col*=1.0-clamp(bowl,0.0,1.0)*0.25;
    col+=vec3(0.22)*clamp(rim,0.0,1.0)*(1.0-mare*0.6);
    col*=0.85+0.3*fbm(p*140.0);
    gl_FragColor=vec4(col*0.9,1.0);
  }`;
  return {
    map: bake(renderer, common, { mode: { value: 0 } }),
    height: bake(renderer, common, { mode: { value: 1 } }),
  };
}

export function bakeGasGiant(renderer) {
  return bake(renderer, /* glsl */ `
  void main(){
    vec3 p=dirFromUv(vUv);
    float lat=p.y;
    float turb=fbm(vec3(p.x*2.2,lat*7.0,p.z*2.2)+3.0)-0.5;
    float b=lat*7.5+turb*1.7+(fbm(p*9.0)-0.5)*0.45;
    float band=0.5+0.5*sin(b*5.4);
    float band2=0.5+0.5*sin(b*13.0+1.3);
    vec3 cA=vec3(0.82,0.68,0.47), cB=vec3(0.50,0.29,0.15), cC=vec3(0.94,0.87,0.72), cD=vec3(0.30,0.17,0.10);
    vec3 col=mix(cB,cA,band);
    col=mix(col,cC,smoothstep(0.55,1.0,band2)*0.5);
    col=mix(col,cD,smoothstep(0.75,1.0,1.0-band)*0.55);
    float streak=fbm(vec3(p.x*7.0,lat*70.0,p.z*7.0));
    col*=0.78+0.44*streak;
    col*=0.9+0.2*fbm(p*30.0);
    // great storm
    float lon=atan(p.z,p.x);
    vec2 s=vec2(mod(lon-1.2+PI,2.0*PI)-PI, lat+0.30);
    float rr=length(vec2(s.x/0.42, s.y/0.12));
    float ang=atan(s.y/0.12, s.x/0.42);
    float swirl=fbm(vec3(cos(ang+rr*3.0),sin(ang+rr*3.0),rr*1.5)+5.0);
    float spot=1.0-smoothstep(0.55,1.0,rr);
    col=mix(col,mix(vec3(0.62,0.20,0.10),vec3(0.86,0.5,0.32),swirl),spot*0.9);
    col*=mix(1.0,0.72,smoothstep(0.7,1.0,abs(lat)));
    gl_FragColor=vec4(col*0.92,1.0);
  }`);
}

export function bakeOcean(renderer) {
  const frag = /* glsl */ `
  uniform int mode;
  const float SEA=0.505;
  float elev(vec3 p){ float e=fbm(p*1.55+vec3(3.0,1.0,7.0)); return e+0.10*(fbm(p*5.0+2.0)-0.5); }
  void main(){
    vec3 p=dirFromUv(vUv);
    float e=elev(p);
    float lat=abs(p.y);
    float land=smoothstep(SEA-0.006,SEA+0.006,e);
    if(mode==2){
      vec3 q=p*vec3(3.0,5.0,3.0);
      float w=fbm4(p*2.0+9.0);
      float c=fbm(q+w*1.6);
      c=smoothstep(0.50,0.78,c);
      c*=1.0-smoothstep(0.88,1.0,lat)*0.5;
      gl_FragColor=vec4(vec3(c),1.0); return;
    }
    float pop=smoothstep(0.52,0.75,fbm(p*9.0+50.0))*smoothstep(0.45,0.7,fbm(p*2.5+70.0));
    if(mode==1){
      float lights=land*pop*(0.35+0.65*smoothstep(0.4,0.8,fbm(p*80.0)))*(1.0-smoothstep(0.6,0.8,lat));
      lights*=step(e,0.66);
      gl_FragColor=vec4(vec3(1.0,0.72,0.38)*lights*2.6,1.0); return;
    }
    float moist=fbm(p*3.0+20.0);
    float temp=1.0-lat*1.15+(fbm(p*2.0+33.0)-0.5)*0.3-max(0.0,e-0.62)*1.6;
    float depth=SEA-e;
    vec3 deep=vec3(0.004,0.022,0.075), shallow=vec3(0.012,0.12,0.2), coast=vec3(0.05,0.30,0.32);
    vec3 ocean=mix(shallow,deep,smoothstep(0.0,0.2,depth));
    ocean=mix(ocean,coast,exp(-depth*45.0)*0.8);
    vec3 desert=vec3(0.46,0.34,0.20), grass=vec3(0.11,0.2,0.055), forest=vec3(0.035,0.1,0.04);
    vec3 rock=vec3(0.26,0.23,0.21), snow=vec3(0.9,0.93,0.98), tundra=vec3(0.30,0.31,0.25);
    vec3 lc=mix(desert,mix(grass,forest,smoothstep(0.5,0.75,moist)),smoothstep(0.36,0.58,moist));
    lc=mix(lc,tundra,smoothstep(0.55,0.3,temp));
    lc=mix(lc,rock,smoothstep(0.60,0.72,e));
    lc=mix(lc,snow,smoothstep(0.36,0.2,temp));
    float ice=smoothstep(0.80,0.88,lat+(fbm(p*5.0)-0.5)*0.12);
    ocean=mix(ocean,snow*0.95,ice);
    vec3 col=mix(ocean,lc,land);
    col*=0.82+0.36*fbm(p*45.0);
    float oceanMask=(1.0-land)*(1.0-ice);
    gl_FragColor=vec4(col,oceanMask);
  }`;
  return {
    day: bake(renderer, frag, { mode: { value: 0 } }),
    night: bake(renderer, frag, { mode: { value: 1 } }),
    clouds: bake(renderer, frag, { mode: { value: 2 } }),
  };
}

// Earth-like surface shader: day/night, specular ocean glint, limb haze, city lights.
export function oceanMaterial(tex, sunDir) {
  return new THREE.ShaderMaterial({
    uniforms: { dayMap: { value: tex.day }, nightMap: { value: tex.night }, sunDir: { value: sunDir.clone() } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D dayMap, nightMap; uniform vec3 sunDir; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 N=normalize(vN), V=normalize(cameraPosition-vW);
        float ndl=dot(N,sunDir);
        float lit=clamp(ndl,0.0,1.0);
        vec4 day=texture2D(dayMap,vUv);
        vec3 col=day.rgb*(lit*1.15+0.02);
        vec3 H=normalize(sunDir+V);
        float spec=pow(max(dot(N,H),0.0),110.0)*day.a*step(0.0,ndl)*2.0;
        col+=vec3(1.0,0.93,0.8)*spec;
        float fr=pow(1.0-max(dot(N,V),0.0),3.0);
        col+=vec3(0.16,0.32,0.62)*fr*0.55*smoothstep(-0.25,0.5,ndl);
        col+=vec3(1.0,0.42,0.14)*fr*exp(-pow(ndl*5.0,2.0))*0.5;
        float nightK=1.0-smoothstep(-0.06,0.16,ndl);
        col+=texture2D(nightMap,vUv).rgb*nightK;
        gl_FragColor=vec4(col,1.0);
      }`,
  });
}

// Soft glow shell seen only outside the planet's limb.
export function halo(radius, ratio, color, sunDir, strength = 1.0, power = 1.6) {
  const dmax = Math.sqrt(1 - 1 / (ratio * ratio));
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius * ratio, 64, 40),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      uniforms: { color: { value: new THREE.Color(...color) }, sunDir: { value: sunDir.clone() }, dmax: { value: dmax }, strength: { value: strength }, power: { value: power } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vNW;
        void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vV=normalize(-mv.xyz); vNW=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 color; uniform vec3 sunDir; uniform float dmax, strength, power; varying vec3 vN; varying vec3 vV; varying vec3 vNW;
        void main(){
          float t=clamp(-dot(vN,vV)/dmax,0.0,1.0);
          float sun=0.12+0.88*smoothstep(-0.35,0.55,dot(vNW,sunDir));
          float i=pow(t,power)*sun*strength;
          vec3 c=mix(color,vec3(1.0,0.5,0.2),exp(-pow(dot(vNW,sunDir)*4.0,2.0))*0.5);
          gl_FragColor=vec4(c*i,1.0);
        }`,
    })
  );
}

// ---------------------------------------------------------------- hull panels
// Tileable panelled-metal texture: returns { map, bump, rough }.
export function panelTextures(base = '#9aa3b2', cells = 6, seed = 1) {
  const S = 512;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const cMap = mk(), cBump = mk(), cRough = mk();
  const m = cMap.getContext('2d'), b = cBump.getContext('2d'), r = cRough.getContext('2d');
  let rs = seed * 9301 + 49297;
  const rnd = () => ((rs = (rs * 9301 + 49297) % 233280) / 233280);
  m.fillStyle = base; m.fillRect(0, 0, S, S);
  b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
  r.fillStyle = '#777'; r.fillRect(0, 0, S, S);
  const cw = S / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const v = rnd();
      m.fillStyle = `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${Math.abs(v - 0.5) * 0.22})`;
      m.fillRect(x * cw, y * cw, cw, cw);
      const rv = 90 + rnd() * 110;
      r.fillStyle = `rgb(${rv},${rv},${rv})`; r.fillRect(x * cw, y * cw, cw, cw);
      b.fillStyle = `rgb(${128 + (rnd() - 0.5) * 24},0,0)`;
      const g = 128 + (rnd() - 0.5) * 20; b.fillStyle = `rgb(${g},${g},${g})`; b.fillRect(x * cw, y * cw, cw, cw);
      // seams
      m.strokeStyle = 'rgba(0,0,0,0.55)'; m.lineWidth = 2; m.strokeRect(x * cw + 1, y * cw + 1, cw - 2, cw - 2);
      b.strokeStyle = '#202020'; b.lineWidth = 3; b.strokeRect(x * cw + 1.5, y * cw + 1.5, cw - 3, cw - 3);
      // rivets
      for (const [ox, oy] of [[6, 6], [cw - 6, 6], [6, cw - 6], [cw - 6, cw - 6]]) {
        b.fillStyle = '#d0d0d0'; b.beginPath(); b.arc(x * cw + ox, y * cw + oy, 2, 0, 7); b.fill();
      }
      // occasional hatch / vent
      if (rnd() < 0.18) {
        m.fillStyle = 'rgba(0,0,0,0.3)'; m.fillRect(x * cw + cw * 0.25, y * cw + cw * 0.3, cw * 0.5, cw * 0.4);
        b.fillStyle = '#404040'; b.fillRect(x * cw + cw * 0.25, y * cw + cw * 0.3, cw * 0.5, cw * 0.4);
      }
    }
  }
  // scuffs and grime
  for (let i = 0; i < 1400; i++) {
    const x = rnd() * S, y = rnd() * S, l = 2 + rnd() * 12, a = rnd() * 6.28;
    m.strokeStyle = `rgba(0,0,0,${rnd() * 0.08})`; m.lineWidth = 1;
    m.beginPath(); m.moveTo(x, y); m.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); m.stroke();
  }
  const wrap = (t, srgb) => {
    const tex = new THREE.CanvasTexture(t);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return { map: wrap(cMap, true), bump: wrap(cBump, false), rough: wrap(cRough, false) };
}

export function flareTextures() {
  const mk = (draw, s = 128) => {
    const c = document.createElement('canvas'); c.width = c.height = s;
    draw(c.getContext('2d'), s);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const glow = mk((g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,230,190,0.5)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  }, 256);
  const ring = mk((g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.75, 'rgba(180,220,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  const hex = mk((g, s) => {
    g.beginPath();
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.lineTo(s / 2 + Math.cos(a) * s * 0.42, s / 2 + Math.sin(a) * s * 0.42); }
    g.closePath(); g.fillStyle = 'rgba(255,200,150,0.35)'; g.fill();
  });
  return { glow, ring, hex };
}
