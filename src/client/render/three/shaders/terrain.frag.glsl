#version 300 es
precision highp float;

in vec3 vWorld;
in float vDepth;

uniform mat3 uGround;    // world → clip of the ground picture
uniform vec2 uMap;
uniform vec2 uTexel;     // one height texel, in map tiles (x), max height (y)
uniform float uPxPerTile;
uniform float uTime;
uniform float uClouds;
uniform sampler2D uPicture;
uniform sampler2D uHeight;
uniform sampler2D uNoise;

out vec4 fragColor;

//LIGHT

float heightAt(vec2 p) { return texture(uHeight, p / uMap).r; }

void main() {
  vec3 q = uGround * vec3(vWorld.xy, 1.0);
  vec3 c = texture(uPicture, q.xy / q.z * 0.5 + 0.5).rgb;
  vec2 p = vWorld.xy;

  float lit = 1.0;
  vec3 n = vec3(0.0, 0.0, 1.0);
  float open = 1.0;
  if (p.x > 0.0 && p.y > 0.0 && p.x < uMap.x && p.y < uMap.y) {
    float e = max(uTexel.x, 0.75 / uPxPerTile);
    float hl = heightAt(p - vec2(e, 0.0));
    float hr = heightAt(p + vec2(e, 0.0));
    float hu = heightAt(p - vec2(0.0, e));
    float hd = heightAt(p + vec2(0.0, e));
    vec2 g = vec2(hr - hl, hd - hu) / (2.0 * e);
    // From orbit the satellite picture's own shading is enough.
    float boost = mix(0.3, 1.0, smoothstep(0.5, 3.0, uPxPerTile));
    float grainy = smoothstep(2.5, 8.0, uPxPerTile) * smoothstep(0.05, 0.5, vWorld.z);
    if (grainy > 0.0) {
      vec2 t = vec2(0.09, 0.0);
      float a = texture(uNoise, p / 2.6).g + texture(uNoise, p / 7.7).a;
      float b = texture(uNoise, (p + t.xy) / 2.6).g + texture(uNoise, (p + t.xy) / 7.7).a;
      float d = texture(uNoise, (p + t.yx) / 2.6).g + texture(uNoise, (p + t.yx) / 7.7).a;
      g += vec2(b - a, d - a) / t.x * 0.055 * grainy * (0.5 + min(1.5, length(g) * 2.0));
    }
    n = normalize(vec3(-g * boost, 1.0));
    // Mountains shade the valleys behind them.
    float top = uTexel.y;
    if (vWorld.z < top) {
      vec2 dir = uSunDir.xy / uSunDir.z;
      float block = 0.0;
      for (int i = 1; i <= 7; i++) {
        float up = top * 0.75 * float(i * i) / 49.0;
        float over = textureLod(uHeight, (p + dir * up) / uMap, 0.0).r - vWorld.z - up;
        block = max(block, over / (0.12 + up * 0.22));
      }
      lit = 1.0 - clamp(block, 0.0, 1.0) * 0.9 * boost;
    }
    // Valley floors see less of the sky.
    float around = textureLod(uHeight, p / uMap, 3.0).r;
    open = mix(1.0, clamp(1.0 + (vWorld.z - around) * 0.10, 0.72, 1.1), boost);
  }
  lit *= sunlight(vWorld);
  if (uClouds > 0.0) {
    vec2 k = p + vec2(uTime * 0.9, uTime * 0.35);
    float cl = texture(uNoise, k / 640.0).r * 0.65 + texture(uNoise, k / 190.0).r * 0.35;
    lit *= 1.0 - uClouds * smoothstep(0.5, 0.8, cl) * smoothstep(0.8, 3.0, uPxPerTile);
  }

  vec3 flatLight = uSunColor * uSunDir.z + uSkyColor;
  vec3 light = uSunColor * max(dot(n, uSunDir), 0.0) * lit + mix(uGroundColor, uSkyColor, n.z * 0.5 + 0.5) * open;
  // The picture is already what flat open ground looks like.
  c *= pow(light / flatLight, vec3(0.4545));
  fragColor = vec4(throughAir(c, vDepth), 1.0);
}
