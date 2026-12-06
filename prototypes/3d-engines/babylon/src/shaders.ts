// The four custom shaders, each written twice: WGSL for WebGPU and GLSL for WebGL2. Babylon could translate
// GLSL to WGSL at run time, but only by downloading glslang and twgsl, so both are kept by hand.
// Everything is a function of the time uniform and per-vertex seeds: no state between frames.

import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';

const GLSL_NOISE = `
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=p*2.03+vec2(17.1,9.2); a*=0.5; } return v; }
`;

const WGSL_NOISE = `
fn hash(p0: vec2f) -> f32 { var p = fract(p0*vec2f(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
fn noise(p: vec2f) -> f32 { let i=floor(p); var f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2f(1,0)),f.x), mix(hash(i+vec2f(0,1)),hash(i+vec2f(1,1)),f.x), f.y); }
fn fbm(p0: vec2f) -> f32 { var p=p0; var v=0.0; var a=0.5; for(var i=0;i<5;i++){ v+=a*noise(p); p=p*2.03+vec2f(17.1,9.2); a*=0.5; } return v; }
fn modf2(a: f32, b: f32) -> f32 { return a - b*floor(a/b); }
`;

// ---------------------------------------------------------------- sky (full screen)

ShaderStore.ShadersStore.skyVertexShader = `
precision highp float;
attribute vec3 position;
varying vec2 vUV;
void main(){ vUV = position.xy*0.5+0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

ShaderStore.ShadersStore.skyFragmentShader = `
precision highp float;
varying vec2 vUV;
uniform vec4 uTop, uHorizon, uGround, uCloud;
uniform vec4 uA; // time, stars, sun, night
uniform vec4 uB; // cover, flash, windScreenX, windScreenY
${GLSL_NOISE}
void main(){
  float y = 1.0 - vUV.y; // 0 at the top
  vec2 px = vec2(vUV.x*1080.0, y*1920.0);
  vec3 col = mix(uTop.rgb, uHorizon.rgb, smoothstep(0.0, 0.2, y));
  col = mix(col, uGround.rgb, smoothstep(0.17, 0.36, y));
  vec2 sun = vec2(860.0, 150.0);
  float d = length(px - sun);
  float night = uA.w;
  if (night < 0.5) {
    col += vec3(1.0,0.82,0.55) * uA.z * (exp(-d/170.0)*0.42 + exp(-d*d/1500.0)*0.95);
    float ang = atan(px.y-sun.y, px.x-sun.x);
    float rays = noise(vec2(ang*9.0, uA.x*0.12)) * noise(vec2(ang*23.0 + 4.0, -uA.x*0.08));
    col += vec3(1.0,0.86,0.62) * uA.z * rays * exp(-d/620.0) * 0.38;
  } else {
    float moon = 1.0 - smoothstep(33.0, 36.0, d);
    float bite = 1.0 - smoothstep(31.0, 34.0, length(px - sun - vec2(15.0,-11.0)));
    col = mix(col, vec3(0.93,0.95,1.0), moon*(1.0-bite)*uA.z);
    col += vec3(0.45,0.55,0.85) * uA.z * exp(-d/150.0) * 0.32;
    vec2 cell = floor(px/30.0);
    float h = hash(cell);
    if (h > 0.86) {
      vec2 c = (cell + vec2(hash(cell+7.0), hash(cell+13.0)))*30.0;
      float tw = 0.6 + 0.4*sin(uA.x*(2.0+h*3.0) + h*40.0);
      col += vec3(0.85,0.9,1.0) * uA.y * tw * exp(-dot(px-c,px-c)/2.6) * (1.0 - smoothstep(0.12, 0.34, y));
    }
  }
  float n = fbm(vec2(px.x*0.0032, px.y*0.009) - uB.zw*uA.x*0.16);
  float clouds = smoothstep(1.0-uB.x, 1.25-uB.x*0.6, n) * (1.0 - smoothstep(0.1, 0.3, y));
  col = mix(col, uCloud.rgb, clouds*0.75);
  col += vec3(0.55,0.6,0.85) * uB.y * (1.0 - y*0.7) * (0.35 + 0.65*fbm(px*0.004 + 3.0));
  gl_FragColor = vec4(col, 1.0);
}`;

ShaderStore.ShadersStoreWGSL.skyVertexShader = `
attribute position: vec3f;
varying vUV: vec2f;
@vertex fn main(input: VertexInputs) -> FragmentInputs {
  vertexOutputs.vUV = vertexInputs.position.xy*0.5+0.5;
  vertexOutputs.position = vec4f(vertexInputs.position.xy, 0.0, 1.0);
}`;

ShaderStore.ShadersStoreWGSL.skyFragmentShader = `
varying vUV: vec2f;
uniform uTop: vec4f; uniform uHorizon: vec4f; uniform uGround: vec4f; uniform uCloud: vec4f;
uniform uA: vec4f;
uniform uB: vec4f;
${WGSL_NOISE}
@fragment fn main(input: FragmentInputs) -> FragmentOutputs {
  let y = 1.0 - fragmentInputs.vUV.y;
  let px = vec2f(fragmentInputs.vUV.x*1080.0, y*1920.0);
  var col = mix(uniforms.uTop.rgb, uniforms.uHorizon.rgb, smoothstep(0.0, 0.2, y));
  col = mix(col, uniforms.uGround.rgb, smoothstep(0.17, 0.36, y));
  let sun = vec2f(860.0, 150.0);
  let d = length(px - sun);
  let night = uniforms.uA.w;
  let t = uniforms.uA.x;
  if (night < 0.5) {
    col += vec3f(1.0,0.82,0.55) * uniforms.uA.z * (exp(-d/170.0)*0.42 + exp(-d*d/1500.0)*0.95);
    let ang = atan2(px.y-sun.y, px.x-sun.x);
    let rays = noise(vec2f(ang*9.0, t*0.12)) * noise(vec2f(ang*23.0 + 4.0, -t*0.08));
    col += vec3f(1.0,0.86,0.62) * uniforms.uA.z * rays * exp(-d/620.0) * 0.38;
  } else {
    let moon = 1.0 - smoothstep(33.0, 36.0, d);
    let bite = 1.0 - smoothstep(31.0, 34.0, length(px - sun - vec2f(15.0,-11.0)));
    col = mix(col, vec3f(0.93,0.95,1.0), moon*(1.0-bite)*uniforms.uA.z);
    col += vec3f(0.45,0.55,0.85) * uniforms.uA.z * exp(-d/150.0) * 0.32;
    let cell = floor(px/30.0);
    let h = hash(cell);
    if (h > 0.86) {
      let c = (cell + vec2f(hash(cell+7.0), hash(cell+13.0)))*30.0;
      let tw = 0.6 + 0.4*sin(t*(2.0+h*3.0) + h*40.0);
      col += vec3f(0.85,0.9,1.0) * uniforms.uA.y * tw * exp(-dot(px-c,px-c)/2.6) * (1.0 - smoothstep(0.12, 0.34, y));
    }
  }
  let n = fbm(vec2f(px.x*0.0032, px.y*0.009) - uniforms.uB.zw*t*0.16);
  let clouds = smoothstep(1.0-uniforms.uB.x, 1.25-uniforms.uB.x*0.6, n) * (1.0 - smoothstep(0.1, 0.3, y));
  col = mix(col, uniforms.uCloud.rgb, clouds*0.75);
  col += vec3f(0.55,0.6,0.85) * uniforms.uB.y * (1.0 - y*0.7) * (0.35 + 0.65*fbm(px*0.004 + 3.0));
  fragmentOutputs.color = vec4f(col, 1.0);
}`;

// ---------------------------------------------------------------- ground (map sketch, cloud shadows, ripples, snow)

ShaderStore.ShadersStore.groundVertexShader = `
precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
varying vec2 vW;
varying vec4 vClip;
void main(){ vW = position.xz; vClip = viewProjection * vec4(position,1.0); gl_Position = vClip; }`;

ShaderStore.ShadersStore.groundFragmentShader = `
precision highp float;
varying vec2 vW;
varying vec4 vClip;
uniform sampler2D mapTex;
uniform vec4 uRect; // x0, z0, w, h of the map texture
uniform vec4 uGround, uGlow, uLine, uWater, uPark, uCloud;
uniform vec4 uA; // time, windX, windZ, cover
uniform vec4 uB; // shadow, rain, snow, flash
uniform vec4 uC; // map reveal, wind speed, night, unused
${GLSL_NOISE}
void main(){
  float t = uA.x;
  float r = length(vW)/700.0;
  vec3 col = mix(uGlow.rgb, uGround.rgb, smoothstep(0.0, 1.25, r));
  vec2 uv = (vW - uRect.xy)/uRect.zw;
  vec3 m = texture2D(mapTex, uv).rgb;
  float inside = step(0.0,uv.x)*step(uv.x,1.0)*step(0.0,uv.y)*step(uv.y,1.0);
  float reveal = smoothstep(r*0.55, r*0.55+0.25, uC.x*1.6) * inside;
  float far = 1.0 - 0.55*smoothstep(0.55, 1.5, r);
  col = mix(col, uPark.rgb, m.b*0.85*reveal*far);
  float shimmer = 0.82 + 0.18*sin(vW.x*0.06 + vW.y*0.045 - t*2.4);
  col = mix(col, uWater.rgb, clamp(m.g*shimmer*reveal*far, 0.0, 1.0));
  col = mix(col, uLine.rgb, m.r*0.8*reveal*far);
  vec2 drift = vW - uA.yz * t * uC.y;
  float n = fbm(drift*0.0034);
  float shade = smoothstep(0.66 - uA.w*0.36, 0.86 - uA.w*0.36, n);
  col *= 1.0 - shade*uB.x;
  if (uB.y > 0.0) {
    for (int k=0;k<2;k++){
      vec2 g = vW/42.0 + float(k)*0.5;
      vec2 cell = floor(g);
      float h = hash(cell + float(k)*31.0);
      float age = fract(t*(1.3+h*0.7) + h*9.0);
      vec2 c = cell + 0.25 + 0.5*vec2(hash(cell+3.0), hash(cell+5.0));
      float ring = exp(-pow((length(g-c) - age*0.42)*34.0, 2.0));
      col += vec3(0.55,0.75,0.95) * ring * (1.0-age) * (1.0-age) * uB.y * 0.26;
    }
    float puddle = smoothstep(0.55, 0.78, fbm(vW*0.012 + 7.0));
    col = mix(col, uCloud.rgb, puddle*0.14*uB.y);
  }
  if (uB.z > 0.0) {
    float cover = smoothstep(0.42, 0.8, fbm(vW*0.017) + fbm(vW*0.09)*0.18);
    col = mix(col, vec3(0.86,0.9,0.96), cover*0.34*uB.z*(1.0 - m.r*0.7));
    vec2 cell = floor(vW/9.0);
    float h = hash(cell);
    col += vec3(1.0) * step(0.965, h) * (1.0 - smoothstep(0.15, 0.45, length(fract(vW/9.0)-0.5))) * (0.5+0.5*sin(t*3.0+h*60.0)) * cover * uB.z * 0.3;
  }
  col += vec3(0.42,0.48,0.75) * uB.w * (0.35 + 0.4*fbm(vW*0.004));
  float sy = 0.5 - 0.5*vClip.y/vClip.w; // 0 at the top of the screen
  float alpha = smoothstep(0.1, 0.34, sy);
  gl_FragColor = vec4(col, alpha);
}`;

ShaderStore.ShadersStoreWGSL.groundVertexShader = `
attribute position: vec3f;
uniform viewProjection: mat4x4f;
varying vW: vec2f;
varying vClip: vec4f;
@vertex fn main(input: VertexInputs) -> FragmentInputs {
  let clip = uniforms.viewProjection * vec4f(vertexInputs.position,1.0);
  vertexOutputs.vW = vertexInputs.position.xz;
  vertexOutputs.vClip = clip;
  vertexOutputs.position = clip;
}`;

ShaderStore.ShadersStoreWGSL.groundFragmentShader = `
varying vW: vec2f;
varying vClip: vec4f;
var mapTexSampler: sampler;
var mapTex: texture_2d<f32>;
uniform uRect: vec4f;
uniform uGround: vec4f; uniform uGlow: vec4f; uniform uLine: vec4f; uniform uWater: vec4f; uniform uPark: vec4f; uniform uCloud: vec4f;
uniform uA: vec4f;
uniform uB: vec4f;
uniform uC: vec4f;
${WGSL_NOISE}
@fragment fn main(input: FragmentInputs) -> FragmentOutputs {
  let w = fragmentInputs.vW;
  let t = uniforms.uA.x;
  let r = length(w)/700.0;
  var col = mix(uniforms.uGlow.rgb, uniforms.uGround.rgb, smoothstep(0.0, 1.25, r));
  let uv = (w - uniforms.uRect.xy)/uniforms.uRect.zw;
  let m = textureSample(mapTex, mapTexSampler, uv).rgb;
  let inside = step(0.0,uv.x)*step(uv.x,1.0)*step(0.0,uv.y)*step(uv.y,1.0);
  let reveal = smoothstep(r*0.55, r*0.55+0.25, uniforms.uC.x*1.6) * inside;
  let far = 1.0 - 0.55*smoothstep(0.55, 1.5, r);
  col = mix(col, uniforms.uPark.rgb, m.b*0.85*reveal*far);
  let shimmer = 0.82 + 0.18*sin(w.x*0.06 + w.y*0.045 - t*2.4);
  col = mix(col, uniforms.uWater.rgb, clamp(m.g*shimmer*reveal*far, 0.0, 1.0));
  col = mix(col, uniforms.uLine.rgb, m.r*0.8*reveal*far);
  let drift = w - uniforms.uA.yz * t * uniforms.uC.y;
  let n = fbm(drift*0.0034);
  let shade = smoothstep(0.66 - uniforms.uA.w*0.36, 0.86 - uniforms.uA.w*0.36, n);
  col *= 1.0 - shade*uniforms.uB.x;
  if (uniforms.uB.y > 0.0) {
    for (var k=0;k<2;k++){
      let g = w/42.0 + f32(k)*0.5;
      let cell = floor(g);
      let h = hash(cell + f32(k)*31.0);
      let age = fract(t*(1.3+h*0.7) + h*9.0);
      let c = cell + 0.25 + 0.5*vec2f(hash(cell+3.0), hash(cell+5.0));
      let e = (length(g-c) - age*0.42)*34.0;
      let ring = exp(-e*e);
      col += vec3f(0.55,0.75,0.95) * ring * (1.0-age) * (1.0-age) * uniforms.uB.y * 0.26;
    }
    let puddle = smoothstep(0.55, 0.78, fbm(w*0.012 + 7.0));
    col = mix(col, uniforms.uCloud.rgb, puddle*0.14*uniforms.uB.y);
  }
  if (uniforms.uB.z > 0.0) {
    let cover = smoothstep(0.42, 0.8, fbm(w*0.017) + fbm(w*0.09)*0.18);
    col = mix(col, vec3f(0.86,0.9,0.96), cover*0.34*uniforms.uB.z*(1.0 - m.r*0.7));
    let cell = floor(w/9.0);
    let h = hash(cell);
    col += vec3f(1.0) * step(0.965, h) * (1.0 - smoothstep(0.15, 0.45, length(fract(w/9.0)-0.5))) * (0.5+0.5*sin(t*3.0+h*60.0)) * cover * uniforms.uB.z * 0.3;
  }
  col += vec3f(0.42,0.48,0.75) * uniforms.uB.w * (0.35 + 0.4*fbm(w*0.004));
  let sy = 0.5 - 0.5*fragmentInputs.vClip.y/fragmentInputs.vClip.w;
  let alpha = smoothstep(0.1, 0.34, sy);
  fragmentOutputs.color = vec4f(col, alpha);
}`;

// ---------------------------------------------------------------- particles: wind streamlines, rain, snow
// position = three seeds; uv = (along the trail 0..1, side -1..1); uv2 = two more seeds.

ShaderStore.ShadersStore.partVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec2 uv2;
uniform mat4 viewProjection;
uniform vec4 uA; // time, windX, windZ, mode (0 wind, 1 rain, 2 snow)
uniform vec4 uB; // speed, width px, area, length
varying vec2 vUV;
varying float vAlpha;
vec3 streamline(float along, vec3 seed, vec2 w, vec2 side, float area){
  float lat = (seed.y-0.5)*area
    + sin(along*0.0085 + seed.z*6.2831 + seed.y*20.0)*34.0
    + sin(along*0.021 + uv2.x*12.0)*11.0;
  float h = 10.0 + uv2.y*uv2.y*190.0 + sin(along*0.012 + seed.x*30.0)*9.0;
  vec2 g = w*along + side*lat;
  return vec3(g.x, h, g.y);
}
void main(){
  float t = uA.x; float mode = uA.w; float area = uB.z;
  vec2 w = uA.yz; vec2 side = vec2(-w.y, w.x);
  vec3 seed = position;
  vec2 res = vec2(1080.0, 1920.0);
  if (mode < 1.5) {
    vec3 a; vec3 b; float alpha; float width = uB.y;
    if (mode < 0.5) {
      float speed = uB.x*(0.75 + 0.5*uv2.x);
      float head = mod(seed.x*area + t*speed, area) - area*0.5;
      float len = uB.w*(0.6 + 0.8*uv2.y);
      float s = head - uv.x*len;
      a = streamline(s, seed, w, side, area);
      b = streamline(s + 5.0, seed, w, side, area);
      float edge = smoothstep(0.0, 0.16, 0.5 - abs(head/area));
      float gust = 0.45 + 0.55*sin(t*(0.7+uv2.x) + seed.z*30.0)*sin(t*0.4 + seed.y*17.0);
      alpha = pow(1.0 - uv.x, 1.6) * edge * clamp(gust, 0.08, 1.0);
      width *= (1.0 - uv.x*0.75);
    } else {
      float top = 520.0;
      float fall = 620.0*(0.8 + 0.45*uv2.x);
      float y = mod(seed.y*top - t*fall, top);
      vec2 slant = w * (uB.x*1.6/620.0);
      vec2 base = (vec2(seed.x, seed.z)-0.5)*area;
      vec2 g = base + slant*(top - y);
      vec3 vel = normalize(vec3(slant.x, -1.0, slant.y));
      a = vec3(g.x, y, g.y) - vel*uv.x*uB.w;
      b = a + vel*8.0;
      alpha = (1.0 - uv.x) * (0.35 + 0.65*uv2.y) * smoothstep(0.0, 30.0, y) * (1.0 - smoothstep(top-90.0, top, y));
    }
    vec4 ca = viewProjection * vec4(a,1.0);
    vec4 cb = viewProjection * vec4(b,1.0);
    vec2 dir = normalize((cb.xy/cb.w - ca.xy/ca.w) * res + vec2(1e-5, 0.0));
    vec2 nrm = vec2(-dir.y, dir.x);
    ca.xy += nrm * uv.y * width / res * ca.w;
    gl_Position = ca;
    vUV = vec2(uv.x, uv.y);
    vAlpha = alpha;
  } else {
    float top = 460.0;
    float y = mod(seed.y*top - t*(46.0 + 40.0*uv2.x), top);
    vec2 base = (vec2(seed.x, seed.z)-0.5)*area + w*t*uB.x;
    base = mod(base + area*0.5, area) - area*0.5;
    base += vec2(sin(t*1.7 + uv2.y*30.0), cos(t*1.3 + uv2.x*30.0))*11.0;
    vec4 c = viewProjection * vec4(base.x, y, base.y, 1.0);
    float size = uB.y*(0.35 + uv2.y*uv2.y*1.4);
    vec2 corner = vec2(uv.x*2.0-1.0, uv.y);
    c.xy += corner * size / res * c.w;
    gl_Position = c;
    vUV = corner;
    vAlpha = smoothstep(0.0, 25.0, y) * (1.0 - smoothstep(top-70.0, top, y)) * (0.95 - 0.35*uv2.y);
  }
}`;

ShaderStore.ShadersStore.partFragmentShader = `
precision highp float;
varying vec2 vUV;
varying float vAlpha;
uniform vec4 uA;
uniform vec4 uColor; // rgb, opacity
void main(){
  float a = vAlpha * uColor.a;
  if (uA.w > 1.5) a *= 1.0 - smoothstep(0.35, 1.0, length(vUV));
  else a *= 1.0 - smoothstep(0.35, 1.0, abs(vUV.y));
  gl_FragColor = vec4(uColor.rgb, a);
}`;

ShaderStore.ShadersStoreWGSL.partVertexShader = `
attribute position: vec3f;
attribute uv: vec2f;
attribute uv2: vec2f;
uniform viewProjection: mat4x4f;
uniform uA: vec4f;
uniform uB: vec4f;
varying vUV: vec2f;
varying vAlpha: f32;
${WGSL_NOISE}
fn streamline(along: f32, seed: vec3f, extra: vec2f, w: vec2f, side: vec2f, area: f32) -> vec3f {
  let lat = (seed.y-0.5)*area
    + sin(along*0.0085 + seed.z*6.2831 + seed.y*20.0)*34.0
    + sin(along*0.021 + extra.x*12.0)*11.0;
  let h = 10.0 + extra.y*extra.y*190.0 + sin(along*0.012 + seed.x*30.0)*9.0;
  let g = w*along + side*lat;
  return vec3f(g.x, h, g.y);
}
@vertex fn main(input: VertexInputs) -> FragmentInputs {
  let t = uniforms.uA.x; let mode = uniforms.uA.w; let area = uniforms.uB.z;
  let w = uniforms.uA.yz; let side = vec2f(-w.y, w.x);
  let seed = vertexInputs.position;
  let uv = vertexInputs.uv;
  let uv2 = vertexInputs.uv2;
  let res = vec2f(1080.0, 1920.0);
  if (mode < 1.5) {
    var a: vec3f; var b: vec3f; var alpha: f32; var width = uniforms.uB.y;
    if (mode < 0.5) {
      let speed = uniforms.uB.x*(0.75 + 0.5*uv2.x);
      let head = modf2(seed.x*area + t*speed, area) - area*0.5;
      let len = uniforms.uB.w*(0.6 + 0.8*uv2.y);
      let s = head - uv.x*len;
      a = streamline(s, seed, uv2, w, side, area);
      b = streamline(s + 5.0, seed, uv2, w, side, area);
      let edge = smoothstep(0.0, 0.16, 0.5 - abs(head/area));
      let gust = 0.45 + 0.55*sin(t*(0.7+uv2.x) + seed.z*30.0)*sin(t*0.4 + seed.y*17.0);
      alpha = pow(1.0 - uv.x, 1.6) * edge * clamp(gust, 0.08, 1.0);
      width *= (1.0 - uv.x*0.75);
    } else {
      let top = 520.0;
      let fall = 620.0*(0.8 + 0.45*uv2.x);
      let y = modf2(seed.y*top - t*fall, top);
      let slant = w * (uniforms.uB.x*1.6/620.0);
      let base = (vec2f(seed.x, seed.z)-0.5)*area;
      let g = base + slant*(top - y);
      let vel = normalize(vec3f(slant.x, -1.0, slant.y));
      a = vec3f(g.x, y, g.y) - vel*uv.x*uniforms.uB.w;
      b = a + vel*8.0;
      alpha = (1.0 - uv.x) * (0.35 + 0.65*uv2.y) * smoothstep(0.0, 30.0, y) * (1.0 - smoothstep(top-90.0, top, y));
    }
    var ca = uniforms.viewProjection * vec4f(a,1.0);
    let cb = uniforms.viewProjection * vec4f(b,1.0);
    let dir = normalize((cb.xy/cb.w - ca.xy/ca.w) * res + vec2f(1e-5, 0.0));
    let nrm = vec2f(-dir.y, dir.x);
    ca = vec4f(ca.xy + nrm * uv.y * width / res * ca.w, ca.z, ca.w);
    vertexOutputs.position = ca;
    vertexOutputs.vUV = vec2f(uv.x, uv.y);
    vertexOutputs.vAlpha = alpha;
  } else {
    let top = 460.0;
    let y = modf2(seed.y*top - t*(46.0 + 40.0*uv2.x), top);
    var base = (vec2f(seed.x, seed.z)-0.5)*area + w*t*uniforms.uB.x;
    base = vec2f(modf2(base.x + area*0.5, area), modf2(base.y + area*0.5, area)) - area*0.5;
    base += vec2f(sin(t*1.7 + uv2.y*30.0), cos(t*1.3 + uv2.x*30.0))*11.0;
    var c = uniforms.viewProjection * vec4f(base.x, y, base.y, 1.0);
    let size = uniforms.uB.y*(0.35 + uv2.y*uv2.y*1.4);
    let corner = vec2f(uv.x*2.0-1.0, uv.y);
    c = vec4f(c.xy + corner * size / res * c.w, c.z, c.w);
    vertexOutputs.position = c;
    vertexOutputs.vUV = corner;
    vertexOutputs.vAlpha = smoothstep(0.0, 25.0, y) * (1.0 - smoothstep(top-70.0, top, y)) * (0.95 - 0.35*uv2.y);
  }
}`;

ShaderStore.ShadersStoreWGSL.partFragmentShader = `
varying vUV: vec2f;
varying vAlpha: f32;
uniform uA: vec4f;
uniform uColor: vec4f;
@fragment fn main(input: FragmentInputs) -> FragmentOutputs {
  var a = fragmentInputs.vAlpha * uniforms.uColor.a;
  if (uniforms.uA.w > 1.5) { a *= 1.0 - smoothstep(0.35, 1.0, length(fragmentInputs.vUV)); }
  else { a *= 1.0 - smoothstep(0.35, 1.0, abs(fragmentInputs.vUV.y)); }
  fragmentOutputs.color = vec4f(uniforms.uColor.rgb, a);
}`;

// ---------------------------------------------------------------- layers: clouds and fog (0), curtain (1), flag (2)

ShaderStore.ShadersStore.layerVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 viewProjection;
uniform mat4 world;
varying vec2 vUV;
varying vec2 vW;
void main(){ vec4 p = world*vec4(position,1.0); vUV = uv; vW = p.xz; gl_Position = viewProjection*p; }`;

ShaderStore.ShadersStore.layerFragmentShader = `
precision highp float;
varying vec2 vUV;
varying vec2 vW;
uniform vec4 uColor; // rgb, opacity
uniform vec4 uA; // time, windX, windZ, mode
uniform vec4 uB; // speed, scale, cover, hollow
${GLSL_NOISE}
void main(){
  float a = uColor.a;
  vec3 col = uColor.rgb;
  if (uA.w < 0.5) {
    vec2 p = (vW - uA.yz*uA.x*uB.x)*uB.y;
    float n = fbm(p + fbm(p*2.1 + uA.x*0.05)*0.7);
    a *= smoothstep(1.0 - uB.z, 1.32 - uB.z, n + 0.12);
    float r = length(vW)/950.0;
    a *= (1.0 - smoothstep(0.65, 1.0, r)) * mix(1.0, smoothstep(0.18, 0.75, r), uB.w);
  } else if (uA.w < 1.5) {
    a *= 0.08 + 0.92*pow(vUV.y, 1.4);
  } else {
    col *= 0.78 + 0.22*sin(vUV.x*10.0 - uA.x*9.0);
  }
  gl_FragColor = vec4(col, a);
}`;

ShaderStore.ShadersStoreWGSL.layerVertexShader = `
attribute position: vec3f;
attribute uv: vec2f;
uniform viewProjection: mat4x4f;
uniform world: mat4x4f;
varying vUV: vec2f;
varying vW: vec2f;
@vertex fn main(input: VertexInputs) -> FragmentInputs {
  let p = uniforms.world*vec4f(vertexInputs.position,1.0);
  vertexOutputs.vUV = vertexInputs.uv;
  vertexOutputs.vW = p.xz;
  vertexOutputs.position = uniforms.viewProjection*p;
}`;

ShaderStore.ShadersStoreWGSL.layerFragmentShader = `
varying vUV: vec2f;
varying vW: vec2f;
uniform uColor: vec4f;
uniform uA: vec4f;
uniform uB: vec4f;
${WGSL_NOISE}
@fragment fn main(input: FragmentInputs) -> FragmentOutputs {
  var a = uniforms.uColor.a;
  var col = uniforms.uColor.rgb;
  let w = fragmentInputs.vW;
  if (uniforms.uA.w < 0.5) {
    let p = (w - uniforms.uA.yz*uniforms.uA.x*uniforms.uB.x)*uniforms.uB.y;
    let n = fbm(p + fbm(p*2.1 + uniforms.uA.x*0.05)*0.7);
    a *= smoothstep(1.0 - uniforms.uB.z, 1.32 - uniforms.uB.z, n + 0.12);
    let r = length(w)/950.0;
    a *= (1.0 - smoothstep(0.65, 1.0, r)) * mix(1.0, smoothstep(0.18, 0.75, r), uniforms.uB.w);
  } else if (uniforms.uA.w < 1.5) {
    a *= 0.08 + 0.92*pow(fragmentInputs.vUV.y, 1.4);
  } else {
    col *= 0.78 + 0.22*sin(fragmentInputs.vUV.x*10.0 - uniforms.uA.x*9.0);
  }
  fragmentOutputs.color = vec4f(col, a);
}`;
