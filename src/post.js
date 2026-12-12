import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Final "camera" pass: speed blur, chromatic aberration, vignette, grading, film grain.
export const CinematicShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    boost: { value: 0 },     // 0..1 radial speed blur
    damage: { value: 0 },    // 0..1 red pulse + extra aberration
    aberration: { value: 0.0016 },
    vignette: { value: 0.55 },
    grain: { value: 0.035 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float time, boost, damage, aberration, vignette, grain; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 c=vUv-0.5; float r2=dot(c,c);
      float ab=aberration*(0.5+r2*5.0)*(1.0+damage*3.0+boost*1.5);
      vec3 col;
      if(boost>0.01){
        vec3 acc=vec3(0.0); float tot=0.0;
        for(int i=0;i<7;i++){
          float f=float(i)/6.0; float s=1.0-f*0.06*boost;
          vec2 uv=0.5+c*s; float w=1.0-f*0.6;
          acc+=vec3(texture2D(tDiffuse,uv+c*ab).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-c*ab).b)*w; tot+=w;
        }
        col=acc/tot;
      } else {
        col=vec3(texture2D(tDiffuse,vUv+c*ab).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-c*ab).b);
      }
      // grading: cool shadows, warm highlights, a little contrast
      float l=dot(col,vec3(0.2126,0.7152,0.0722));
      col=mix(col,col*vec3(0.94,1.0,1.1),1.0-smoothstep(0.0,0.4,l));
      col=mix(col,col*vec3(1.06,1.0,0.93),smoothstep(0.55,1.0,l));
      col=mix(vec3(l),col,1.08);
      col=col*col*(3.0-2.0*col)*0.35+col*0.65;
      // vignette
      col*=1.0-vignette*smoothstep(0.15,0.95,r2*2.2);
      col+=vec3(0.6,0.02,0.04)*damage*smoothstep(0.1,0.5,r2)*0.6;
      // grain
      col+=(rnd(vUv*vec2(1920.0,1080.0)+time)-0.5)*grain;
      gl_FragColor=vec4(col,1.0);
    }`,
};

export function createCinematicPass() {
  const pass = new ShaderPass(CinematicShader);
  return pass;
}
void THREE;
