// Lighting shared by the 3D view's terrain and models (inserted by withLight).
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform float uNight;
uniform vec4 uHaze; // rgb, strength
uniform highp sampler2DShadow uShadowMap;
uniform mat4 uShadowMat;
uniform float uShadowOn;

float sunlight(vec3 world) {
  if (uShadowOn < 0.5) return 1.0;
  vec3 q = (uShadowMat * vec4(world, 1.0)).xyz * 0.5 + 0.5;
  if (q.x <= 0.0 || q.x >= 1.0 || q.y <= 0.0 || q.y >= 1.0 || q.z >= 1.0)
    return 1.0;
  vec2 t = 1.0 / vec2(textureSize(uShadowMap, 0));
  float s = 0.0;
  s += texture(uShadowMap, vec3(q.xy + t * vec2(-0.7, -0.35), q.z));
  s += texture(uShadowMap, vec3(q.xy + t * vec2(0.35, -0.7), q.z));
  s += texture(uShadowMap, vec3(q.xy + t * vec2(0.7, 0.35), q.z));
  s += texture(uShadowMap, vec3(q.xy + t * vec2(-0.35, 0.7), q.z));
  return s * 0.25;
}

vec3 toLinear(vec3 c) { return c * c * (0.305306 * c + 0.682171) + 0.012523 * c; }

vec3 toScreenColor(vec3 c) {
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
}

// Air between the eye and a point; w is the view depth (1 at the centre).
vec3 throughAir(vec3 col, float w) {
  return mix(col, uHaze.rgb, uHaze.a * smoothstep(0.9, 2.6, w));
}
