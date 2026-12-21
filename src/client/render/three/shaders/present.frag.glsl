#version 300 es
precision highp float;

// The finished 3D picture on its way to the screen: a touch of sharpness and
// darker corners.

in vec2 vNdc;

uniform sampler2D uScene;
uniform vec2 uTexel;
uniform float uVignette;

out vec4 fragColor;

void main() {
  vec2 uv = vNdc * 0.5 + 0.5;
  vec3 c = texture(uScene, uv).rgb;
  vec3 near = 0.25 * (texture(uScene, uv + vec2(uTexel.x, 0.0)).rgb +
                      texture(uScene, uv - vec2(uTexel.x, 0.0)).rgb +
                      texture(uScene, uv + vec2(0.0, uTexel.y)).rgb +
                      texture(uScene, uv - vec2(0.0, uTexel.y)).rgb);
  c = clamp(c + (c - near) * 0.35, 0.0, 1.0);
  c *= 1.0 - uVignette * smoothstep(0.55, 1.5, length(vNdc));
  fragColor = vec4(c, 1.0);
}
