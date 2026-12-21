#version 300 es
precision highp float;

// One puff of smoke, dust, steam or fire.

in vec2 vCorner;
in vec2 vTurned;
flat in vec4 vColor;
flat in vec4 vLook;
in float vDepth;

uniform sampler2D uNoise;
uniform vec3 uTint; // light on the smoke

out vec4 fragColor;

void main() {
  float r = length(vCorner);
  if (r > 1.0) discard;
  float n = texture(uNoise, vTurned * 0.17 + vLook.z).r * 0.65 + texture(uNoise, vTurned * 0.42 + vLook.z * 3.1).g * 0.35;
  float body = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.75);
  float a = body * vColor.a;
  // Lit from the upper left, darker underneath.
  float shade = 0.72 + 0.34 * dot(vCorner, normalize(vec2(-0.7, 0.72))) + (n - 0.5) * 0.35;
  vec3 smoke = vColor.rgb * uTint * shade;
  float hot = vLook.y;
  vec3 fire = vColor.rgb * (0.65 + 0.9 * body) * (0.75 + 0.5 * n);
  vec3 c = mix(smoke, fire, hot);
  // Premultiplied: fire adds light, smoke covers.
  fragColor = vec4(c * a, a * (1.0 - hot * 0.75));
}
