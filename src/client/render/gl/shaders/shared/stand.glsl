// Labels in the 3D view (see utils/Stand.ts): `anchor` stands on the relief,
// `at` is laid out around it flat on the screen. Off (2D), a plain transform.
uniform float uStandOn;
uniform vec3 uStandUp;
uniform vec2 uStandScale;
uniform vec2 uStandMap;
uniform sampler2D uStandHeight;

vec4 stand(vec2 anchor, vec2 at) {
  if (uStandOn < 0.5) {
    vec3 c = uCamera * vec3(at, 1.0);
    return vec4(c.xy, 0.0, c.z);
  }
  float h = textureLod(uStandHeight, anchor / uStandMap, 0.0).r;
  vec3 c = uCamera * vec3(anchor, 1.0) + uStandUp * h;
  c.xy += (at - anchor) * vec2(uStandScale.x, -uStandScale.y);
  return vec4(c.xy, 0.0, c.z);
}
