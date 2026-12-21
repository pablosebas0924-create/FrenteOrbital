#version 300 es
precision highp float;

// A city's streets, flat on the map: painted into the ground picture.
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec4 aLook;

uniform mat3 uCamera;

out vec2 vPos;
out vec4 vLook;

void main() {
  vPos = aPos;
  vLook = aLook;
  vec3 q = uCamera * vec3(aPos, 1.0);
  gl_Position = vec4(q.xy, 0.0, q.z);
}
