#version 300 es
precision highp float;

// A grid laid over the screen, dropped onto the map and lifted by its relief.
layout(location = 0) in vec2 aCell; // 0–1 across the ground picture

uniform mat3 uInverse;
uniform mat4 uViewProj;
uniform vec2 uMap;
uniform sampler2D uHeight;
uniform float uLod;

out vec3 vWorld;
out float vDepth;

void main() {
  vec3 q = uInverse * vec3(aCell * 2.0 - 1.0, 1.0);
  vec2 p = q.xy / q.z;
  vec2 uv = p / uMap;
  float h = 0.0;
  // The relief runs out just before the edge of the world.
  vec2 rim = min(p, uMap - p);
  if (min(rim.x, rim.y) > 0.0)
    h = textureLod(uHeight, uv, uLod).r * smoothstep(0.0, 6.0, min(rim.x, rim.y));
  vWorld = vec3(p, h);
  gl_Position = uViewProj * vec4(vWorld, 1.0);
  vDepth = gl_Position.w;
}
