// Double Shade with Feather from Unity-chan Toon Shader 2.0.9 (© Unity Technologies Japan/UCL).
uniform vec3 toonShade1;
uniform vec3 toonShade2;
uniform vec4 toonSteps;
uniform float toonExposure;
flat varying vec3 toonViewKey;

float shadeMask(float light, float threshold, float inverseFeather) {
  return clamp((threshold - light) * inverseFeather, 0.0, 1.0);
}

vec3 shadeToon(vec3 base, vec3 normal) {
  float lambert = dot(normal, toonViewKey) * 0.5 + 0.5;
  float shade1 = shadeMask(lambert, toonSteps.x, toonSteps.y);
  float shade2 = shadeMask(lambert, toonSteps.z, toonSteps.w);
  return mix(base, mix(base * toonShade1, base * toonShade2, shade2), shade1) * toonExposure;
}
