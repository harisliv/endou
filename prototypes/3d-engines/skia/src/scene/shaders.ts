// SkSL: the lit ground (cloud shadows, wind gusts, rain rings, settling snow), the sky over the top of
// the frame (sun, moon, stars, drifting cloud) and world-space fog. The camera is wire.ts's pinhole,
// run backwards per pixel, so everything on the ground turns with the map and drifts with the true wind.

const NOISE = `
float h21(float2 p){ float3 q = fract(float3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(float2 p){
  float2 i = floor(p), f = fract(p);
  f = f*f*(3. - 2.*f);
  return mix(mix(h21(i), h21(i + float2(1,0)), f.x), mix(h21(i + float2(0,1)), h21(i + float2(1,1)), f.x), f.y);
}
float fbm(float2 p){
  float a = .5, s = 0.;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + float2(17.1, 9.2); a *= .5; }
  return s;
}
`;

const CAMERA = `
uniform float4 cam;   // cx, cy, focal, dist
uniform float4 rot;   // cos yaw, sin yaw, cos pitch, sin pitch
// The world point at height z that screen point p looks at; .z is 0 when it looks above the horizon.
float3 hit(float2 p, float z){
  float u = (p.x - cam.x) / cam.z, w = (cam.y - p.y) / cam.z;
  float cp = rot.z, sp = rot.w, D = cam.w;
  float below = sp - w * cp;
  if (below < .02) return float3(0, 0, 0);
  float h = D * sp - z;
  float dy = (h * cp + w * h * sp) / below;
  float depth = dy * cp + h * sp;
  float rx = u * depth, ry = dy - D * cp;
  return float3(rx * rot.x + ry * rot.y, -rx * rot.y + ry * rot.x, 1);
}
`;

export const GROUND_SKSL = `
${CAMERA}
uniform float time;
uniform float2 wind;      // unit vector the air moves towards, world x east, y north
uniform float gust;       // world units per second
uniform float3 dark;
uniform float3 lit;
uniform float3 sun;
uniform float4 amount;    // cloud, wet, snow, shine
uniform float night;
uniform float flash;
${NOISE}
half4 main(float2 p){
  float3 g = hit(p, 0.);
  if (g.z == 0.) return half4(dark, 1);
  float2 q = g.xy;
  float r = length(q) / 900.;
  float3 c = mix(lit, dark, smoothstep(0., 1.5, r));
  // Fine tooth so the flat ground has a surface.
  c += (vnoise(q * .35) - .5) * .018;
  // Light falls from the east-south-east, where the morning sun stands.
  float side = clamp(dot(q, float2(.9, -.43)) / 1400. + .5, 0., 1.);
  c += sun * amount.w * (night > .5 ? .05 : .13) * side * side;
  // Cloud shadows, carried by the wind.
  float2 drift = q - wind * gust * time * .55;
  float cl = smoothstep(.52 - .14 * amount.x, .78 - .1 * amount.x, fbm(drift / 330.));
  c *= 1. - cl * (.16 + .2 * amount.x) * (1. - .4 * night);
  // Gusts: noise stretched along the wind, sliding with it.
  float2 a = float2(dot(q, wind) - gust * time, dot(q, float2(-wind.y, wind.x)));
  float st = fbm(float2(a.x / 260., a.y / 38.));
  c += smoothstep(.56, .82, st) * (.055 - .025 * night) * (1. - .5 * amount.z);
  if (amount.y > 0.) {
    // Wet ground darkens, puddles mirror the sky, drops ring on them.
    float pud = smoothstep(.48, .7, fbm(q / 170. + 3.1));
    c = mix(c, c * .78 + sun * .035, amount.y * pud);
    float2 cell = floor(q / 46.);
    float rings = 0.;
    for (int j = 0; j < 2; j++) {
      float2 cj = cell + float(j) * 37.;
      float2 off = float2(h21(cj), h21(cj + 5.3)) * .6 + .2;
      float age = fract(time * 1.5 + h21(cj + 11.7));
      float d = length(q / 46. - cell - off);
      rings += smoothstep(.035, 0., abs(d - age * .42)) * (1. - age);
    }
    c += rings * amount.y * (.05 + .14 * pud);
  }
  if (amount.z > 0.) {
    float settle = smoothstep(0., 12., time) * .35 + .45;
    float sn = smoothstep(.62 - .3 * settle, .82 - .2 * settle, fbm(q / 120.) * .75 + vnoise(q / 11.) * .25);
    c = mix(c, mix(float3(.80, .86, .95), float3(.30, .38, .56), night), sn * .38 * amount.z);
    c += step(.995, h21(floor(q / 5.))) * (.5 + .5 * sin(time * 3. + h21(floor(q / 5.)) * 60.)) * .25 * amount.z;
  }
  c += flash * float3(.27, .30, .44) * (1. - .4 * cl);
  return half4(half3(c), 1);
}
`;

export const SKY_SKSL = `
uniform float time;
uniform float drift;      // screen pixels per second the wind pushes the clouds sideways
uniform float3 top;
uniform float3 low;
uniform float3 sun;
uniform float2 sunPos;
uniform float4 amount;    // cloud, fog, shine, night
uniform float flash;
${NOISE}
half4 main(float2 p){
  float fade = 1. - smoothstep(150., 700., p.y);
  float3 c = mix(top, low, smoothstep(0., 600., p.y));
  float alpha = fade;
  float night = amount.w;
  float d = length(p - sunPos);
  float clear = 1. - smoothstep(.35, 1., amount.x);
  if (night > .5) {
    float2 cell = floor(p / 26.);
    float2 off = float2(h21(cell), h21(cell + 2.7));
    float star = smoothstep(2.4, 0., length(p - (cell + off) * 26.)) * step(.82, h21(cell + 9.1));
    float tw = .65 + .35 * sin(time * 2.4 + h21(cell + 4.4) * 30.);
    c += star * tw * clear * fade;
    alpha = max(alpha, star * tw * clear * (1. - smoothstep(380., 620., p.y)));
    float moon = smoothstep(50., 47., d) * smoothstep(43., 47., length(p - sunPos - float2(-22, -12)));
    float vis = .35 + .65 * clear;
    c = mix(c, sun, moon * vis);
    float halo = exp(-d / 130.) * .35 * vis;
    c += sun * halo;
    alpha = max(alpha, max(moon * vis, halo));
  } else if (amount.z > 0.) {
    float disc = smoothstep(60., 54., d);
    float glow = exp(-d / 150.) * .85 + exp(-d / 520.) * .35;
    float ang = atan(p.y - sunPos.y, p.x - sunPos.x);
    float rays = pow(.5 + .5 * sin(ang * 11. + time * .35), 4.) * pow(.5 + .5 * sin(ang * 5. - time * .22), 2.);
    glow += rays * exp(-d / 420.) * .28;
    float s = amount.z;
    c += sun * (glow * s);
    c = mix(c, float3(1., .99, .94), smoothstep(74., 38., d) * s);
    alpha = max(alpha, clamp(max(disc, glow * .55) * s, 0., 1.));
  }
  if (amount.x > 0.) {
    float2 q = float2(p.x - drift * time, p.y * 1.9) / 260.;
    float n = fbm(q + fbm(q * 1.7) * .6);
    float cov = smoothstep(.72 - .36 * amount.x, .98 - .3 * amount.x, n);
    float cfade = 1. - smoothstep(260., 660., p.y);
    float3 cc = mix(low, float3(1), .34 - .24 * night);
    cc = mix(cc, top, smoothstep(.55, .9, fbm(q * 2.1 + 4.)) * .5);
    c = mix(c, cc, cov * cfade * .82);
    alpha = max(alpha, cov * cfade * .82);
  }
  c = mix(c, low, amount.y * .6);
  c += flash * float3(.6, .62, .85) * (.5 + .5 * fbm(p / 210.));
  // Nothing may reach the bottom edge of the rectangle this is drawn in.
  alpha = clamp(alpha + flash * .25 * fade, 0., 1.) * .96 * (1. - smoothstep(500., 715., p.y));
  return half4(half3(clamp(c, 0., 1.) * alpha), half(alpha));
}
`;

/** Two sheets of drifting fog at real heights: they slide over each other as the map turns. */
export const FOG_SKSL = `
${CAMERA}
uniform float time;
uniform float2 wind;
uniform float gust;
uniform float3 tint;
uniform float density;
uniform float2 height;    // world heights of the two sheets
${NOISE}
half4 main(float2 p){
  float a = 0.;
  for (int i = 0; i < 2; i++) {
    float z = i == 0 ? height.x : height.y;
    float3 g = hit(p, z);
    if (g.z == 0.) continue;
    float2 q = (g.xy - wind * gust * time * (i == 0 ? .7 : 1.15)) / (i == 0 ? 260. : 180.);
    float n = fbm(q + fbm(q * .6 + float(i) * 7.) * 1.1);
    a += smoothstep(.36, .76, n) * .55;
  }
  float far = 1. - smoothstep(250., 1200., p.y);
  a = clamp((a + far * .45) * density, 0., .92);
  return half4(half3(tint * a), half(a));
}
`;
