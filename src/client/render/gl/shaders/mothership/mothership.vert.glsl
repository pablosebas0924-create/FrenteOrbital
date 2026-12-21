#version 300 es
precision highp float;

// Frente Orbital: one quad per layer of an alien saucer coming down. The
// CPU works out each quad's bounds in world space.
layout(location = 0) in vec2 aPos;      // unit quad corner, 0..1
layout(location = 1) in vec4 aBox;      // min x, min y, max x, max y (world)
layout(location = 2) in vec4 aSites;    // landing site xy, saucer xy (world)
layout(location = 3) in vec4 aParams;   // size (tiles), scale, alpha, beam
layout(location = 4) in vec2 aLayer;    // 0 = shadow + beam, 1 = saucer; seed

uniform mat3 uCamera;

out vec2 vWorld;
flat out vec4 vSites;
flat out vec4 vParams;
flat out vec2 vLayer;

void main() {
  vec2 world = mix(aBox.xy, aBox.zw, aPos);
  vec3 clip = uCamera * vec3(world, 1.0);
  gl_Position = vec4(clip.xy, 0.0, clip.z);
  vWorld = world;
  vSites = aSites;
  vParams = aParams;
  vLayer = aLayer;
}
