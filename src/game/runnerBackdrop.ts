import { Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector4 } from 'three';

export function createRunnerBackdrop() {
  const viewport = new Vector2(1, 1);
  const motion = new Vector4(0, 0, 1, 0);
  const arrival = new Vector2(1, 1);
  const material = new ShaderMaterial({
    depthWrite: false,
    uniforms: {
      viewport: { value: viewport },
      motion: { value: motion },
      arrival: { value: arrival },
    },
    vertexShader: `
      varying vec2 screen;
      void main() {
        screen = vec2(uv.x, 1.0 - uv.y);
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 screen;
      uniform vec2 viewport;
      uniform vec4 motion;
      uniform vec2 arrival;
      float line(float d, float w) {
        return 1.0 - smoothstep(w * 0.35, w, abs(d));
      }
      vec3 orbitColor(vec2 uv) {
        vec2 field = uv * viewport / 31.0 + vec2(-motion.y * 0.18, motion.x * 1.4);
        vec2 cell = floor(field);
        float seed = fract(dot(cell, vec2(0.7548777, 0.5698403)));
        vec2 spot = vec2(seed, fract(seed * 13.21)) * 0.68 + 0.16;
        float star = 1.0 - smoothstep(0.022, 0.046, length(fract(field) - spot));
        vec3 sky = vec3(0.055) + vec3(0.82) * star * seed;
        vec2 p = (uv - vec2(0.18 - motion.y * 0.002, 0.46)) * viewport /
          (min(viewport.x, viewport.y) * 0.126);
        if (dot(p, p) > 4.3) return sky;
        vec2 tilt = mat2(0.91, 0.41, -0.41, 0.91) * p;
        float orbit = length(vec2(tilt.x, tilt.y * 3.4));
        float bands = line(orbit - 1.39, 0.018) + line(orbit - 1.61, 0.025) + line(orbit - 1.88, 0.014);
        float disc = 1.0 - smoothstep(0.96, 1.0, length(p));
        float shade = smoothstep(0.13, 0.15, p.x + p.y * 0.7);
        float hatch = step(0.8, fract((p.x - p.y) * 17.0));
        sky = mix(sky, vec3(0.62), bands * (1.0 - disc));
        sky = mix(sky, vec3(0.64 - shade * (0.35 + hatch * 0.1)), disc);
        return mix(sky, vec3(0.80), bands * disc * step(0.0, tilt.y));
      }
      void main() {
        vec2 uv = screen;
        if (motion.w >= 0.999) {
          gl_FragColor = vec4(orbitColor(uv), 1.0);
          return;
        }
        float bend = sin(motion.x * 0.48) * 0.045 + motion.y * 0.013;
        float edge = 0.65 * pow(clamp(1.0 - uv.x + bend, 0.0, 1.1), 2.3) - 0.035;
        float diagonal = uv.y - edge - 0.22 * (1.0 - arrival.x);
        float dark = smoothstep(-0.0015, 0.0015, diagonal);
        float pitch = max(6.0, min(viewport.x, viewport.y) * 0.01);
        vec2 grain = uv * viewport / pitch + vec2(-motion.y * 0.8, motion.x * 2.4);
        grain.x -= mod(floor(grain.y + 0.5), 2.0) * 0.4;
        float dots = length(fract(grain + 0.5) - 0.5);
        float radius = mix(clamp((0.8 - uv.x - uv.y) * 0.8, 0.0, 0.37),
                           clamp((uv.x + uv.y - 0.60) * 0.22, 0.0, 0.34), dark);
        float print = (1.0 - smoothstep(radius - 0.05, radius + 0.05, dots)) * step(0.06, radius);
        float day = motion.z;
        vec3 ink = vec3(mix(0.034, 0.086, day));
        vec3 paper = vec3(mix(0.075, 0.985, day));
        vec3 color = mix(mix(paper, ink, print * 0.4), mix(ink, paper, print * 0.17), dark);
        float seamDistance = abs(diagonal - 0.026);
        if (seamDistance < 0.035) {
          float seam = exp(-seamDistance * 300.0);
          float gap = smoothstep(0.17, 0.22, fract(uv.x * 2.5 - motion.x * 0.28));
          color = mix(color, vec3(1.0, 0.796, 0.275), seam * gap * mix(0.05, 0.52, day));
        }
        vec2 sunPosition = vec2(0.22 + 0.15 * (1.0 - arrival.y), 0.23 + 0.16 * (1.0 - arrival.y));
        vec2 disc = (uv - sunPosition) * viewport / (min(viewport.x, viewport.y) * 0.067);
        if (dot(disc, disc) < 2.25) {
          float r = length(disc);
          float moon = max(r - 1.0, 0.92 - length(disc - vec2(0.43, -0.30)));
          float hatch = step(0.78, fract((disc.x - disc.y) * 13.0));
          float shade = smoothstep(0.16, 0.19, disc.y + disc.x * 0.6);
          float border = smoothstep(0.89, 0.92, r);
          float rayAxis = disc.x * disc.x / max(dot(disc, disc), 0.00001);
          float ray = smoothstep(0.82, 0.89, abs(((32.0 * rayAxis - 48.0) * rayAxis + 18.0) * rayAxis - 1.0));
          ray *= smoothstep(1.16, 1.20, r) * (1.0 - smoothstep(1.38, 1.48, r));
          vec3 edgeInk = mix(ink, paper, dark);
          vec3 sunFace = mix(vec3(0.96 - shade * (0.13 + 0.46 * hatch)), ink, border);
          vec3 moonFace = mix(vec3(0.93 - shade * 0.35 * hatch), ink, smoothstep(-0.12, -0.075, moon));
          color = mix(color, edgeInk, ray * day * arrival.y);
          color = mix(color, moonFace, (1.0 - smoothstep(-0.03, 0.01, moon)) * (1.0 - day) * arrival.y);
          color = mix(color, sunFace, (1.0 - smoothstep(0.98, 1.01, r)) * day * arrival.y);
        }
        gl_FragColor = vec4(motion.w > 0.0 ? mix(color, orbitColor(uv), motion.w) : color, arrival.x);
        #include <premultiplied_alpha_fragment>
      }
    `,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  material.premultipliedAlpha = true;
  return {
    mesh,
    motion,
    viewport,
    arrive(sky: number, sun: number) {
      mesh.visible = sky > 0;
      arrival.set(sky, sun);
    },
  };
}
