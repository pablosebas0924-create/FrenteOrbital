#version 300 es
precision highp float;

// One quad per hurricane, in world space.
layout(location = 0) in vec2 aPos;          // unit quad corner, 0..1
layout(location = 1) in vec4 aStorm;        // x, y, radius, strength (0..1)
layout(location = 2) in float aSeed;

uniform mat3 uCamera;

out vec2 vLocal;      // -1..1 across the quad
flat out vec4 vStorm;
flat out float vSeed;

void main() {
  // The cloud reaches past the damaging radius, like a real storm's shield.
  // Thunderstorms (seed >= 150) spread less.
  float reach = aStorm.z * (aSeed >= 150.0 ? 1.35 : 1.45);
  vec2 local = (aPos - 0.5) * 2.0;
  vec2 world = aStorm.xy + local * reach;
  vec3 clip = uCamera * vec3(world, 1.0);
  gl_Position = vec4(clip.xy, 0.0, clip.z);
  vLocal = local;
  vStorm = aStorm;
  vSeed = aSeed;
}
