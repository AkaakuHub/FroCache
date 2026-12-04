import {
  Color,
  DirectionalLight,
  Fog,
  type Group,
  HemisphereLight,
  MathUtils,
  Matrix4,
  PerspectiveCamera,
  type Scene,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { setAvatarLight } from '../stage/materials';
import { path, spaceEnd, spaceStart } from './course';
import { game } from './runner';
import { scrollShadow } from './shadowScroll';

function floorLift(distance: number, x: number, y: number) {
  const rear = distance - game.cameraDistance;
  const shoulder = game.refugeOffset + game.refugeHalfWidth;
  const reach = shoulder * game.laneWidth;
  const gap =
    MathUtils.smoothstep(rear, spaceStart + reach, spaceStart + reach + game.cameraDistance) *
    (1 - MathUtils.smoothstep(rear, spaceEnd - reach - game.cameraDistance, spaceEnd - reach));
  if (gap === 1) return 0;
  const center = path(rear, 0);
  const edge = path(rear, shoulder);
  const ahead = path(rear + 0.08, 0);
  // Project the bank edge along the course tangent to the camera's Z plane.
  const shift = edge.z / 0.08;
  const across = MathUtils.clamp(
    (x - center.x) / (edge.x - center.x + (ahead.x - center.x) * shift),
    -1,
    1,
  );
  const floor = center.y + across * (edge.y - center.y + (ahead.y - center.y) * shift);
  const lift = floor + 2 - y;
  const blend = MathUtils.clamp(lift, 0, 1);
  return (Math.max(0, lift - 1) + blend * blend * 0.5) * (1 - gap);
}

export function createCourseCamera() {
  const camera = new PerspectiveCamera(
    game.cameraFov,
    1,
    0.1,
    game.viewDistance + game.cameraDistance + 12,
  );
  const look = new Vector3(0, game.cameraTargetY, game.cameraTargetZ);
  const target = new Vector3();
  const framing = new Vector2();
  let followY = game.cameraHeight;
  camera.position.set(0, game.cameraHeight, game.cameraDistance);
  camera.lookAt(look);
  return {
    camera,
    reset() {
      followY = game.cameraHeight;
      framing.set(0, 0);
      look.set(0, game.cameraTargetY, game.cameraTargetZ);
      camera.position.set(0, followY, game.cameraDistance);
      camera.lookAt(look);
    },
    follow(
      distance: number,
      center: { x: number; y: number },
      body: Vector3,
      contact: number,
      falling: boolean,
      delta: number,
    ) {
      const ahead = path(distance + 15, 0);
      const speed = MathUtils.lerp(12, 5, contact);
      const reliefX = body.x - center.x;
      const reliefY = body.y - center.y;
      camera.position.x = MathUtils.damp(
        camera.position.x,
        center.x + reliefX * MathUtils.lerp(0.68, 0.78, contact),
        speed,
        delta,
      );
      followY = MathUtils.damp(
        followY,
        game.cameraHeight + (center.y + reliefY * MathUtils.lerp(0.65, 1, contact)) * 0.83,
        speed,
        delta,
      );
      camera.position.y = followY + floorLift(distance, camera.position.x, followY);
      target.set(
        camera.position.x +
          MathUtils.clamp(ahead.x - center.x, -3.4, 3.4) * MathUtils.lerp(0.22, 0.43, contact),
        game.cameraTargetY +
          center.y +
          MathUtils.clamp(ahead.y - center.y, -2.25, 2.25) * 0.48 +
          reliefY * 0.65,
        game.cameraTargetZ,
      );
      look.lerp(target, 1 - Math.exp(-7 * delta));
      camera.lookAt(look);
      const reframe = 1 - Math.exp(-24 * delta);
      if (falling) {
        framing.multiplyScalar(1 - reframe);
      } else {
        camera.updateMatrixWorld();
        target.copy(body).addScaledVector(camera.up, 1.18).project(camera);
        const vertical = Math.tan(MathUtils.degToRad(camera.fov * 0.5));
        const horizontal = vertical * camera.aspect;
        const yaw = -Math.atan((target.x - MathUtils.clamp(target.x, -0.67, 0.67)) * horizontal);
        const pitch = Math.atan((target.y - MathUtils.clamp(target.y, -0.64, 0.64)) * vertical);
        const yawMargin = horizontal * 0.18;
        const pitchMargin = vertical * 0.18;
        framing.x = MathUtils.clamp(
          MathUtils.lerp(framing.x, yaw, reframe),
          yaw - yawMargin,
          yaw + yawMargin,
        );
        framing.y = MathUtils.clamp(
          MathUtils.lerp(framing.y, pitch, reframe),
          pitch - pitchMargin,
          pitch + pitchMargin,
        );
      }
      camera.rotateY(framing.x);
      camera.rotateX(framing.y);
    },
  };
}

export function addCourseLights(scene: Scene, course: Group) {
  const fog = new Fog(0x090a0d, game.viewDistance, game.viewDistance + 20);
  scene.fog = fog;
  const ambient = new HemisphereLight(0xc3d7ec, 0x77624d, 1.45);
  const sun = new DirectionalLight(0xffe1b0, 2.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(512, 1024);
  Object.assign(sun.shadow.camera, {
    left: -28,
    right: 28,
    top: 35,
    bottom: -35,
    near: 0.5,
    far: 128,
  });
  sun.shadow.normalBias = 0.12;
  sun.shadow.bias = -0.0015;
  sun.shadow.radius = 2;
  course.add(ambient, sun, sun.target);
  const daylight = new Color(0xffe1b0);
  const moonlight = new Color(0xadc4ff);
  const vertical = new Vector3(0, 1, 0);
  const lightAxis = new Vector3();
  const shadowRight = new Vector3();
  const shadowUp = new Vector3();
  const courseTarget = new Vector3();
  let shadowFrame = 0;
  let skipShadow = false;
  let travel = 0;
  let sampledTravel = 0;
  let hasShadowSample = false;
  const sampledShadow = new Matrix4();
  function sampleShadows() {
    sampledShadow.copy(sun.shadow.matrix);
    sampledTravel = travel;
    hasShadowSample = true;
  }
  return {
    sun,
    removeFog() {
      if (scene.fog === fog) scene.fog = null;
    },
    sampleShadows,
    invalidateShadows() {
      hasShadowSample = false;
    },
    fadeShadows(opacity: number) {
      sun.shadow.intensity *= hasShadowSample ? opacity : 0;
    },
    setShadows(orbit: number, daylight: number) {
      sun.shadow.autoUpdate = orbit < 1;
      sun.shadow.intensity = (1 - orbit) * MathUtils.lerp(0.42, 0.94, daylight);
    },
    warmShadows(visible: boolean, draw: VoidFunction) {
      sun.shadow.intensity = visible ? 0.94 : 0;
      sun.castShadow = visible;
      try {
        draw();
      } finally {
        sun.castShadow = true;
      }
    },
    render(
      renderer: WebGLRenderer,
      camera: PerspectiveCamera,
      now: number,
      entering: boolean,
      allowUpdate: boolean,
    ) {
      sun.castShadow = !entering || sun.shadow.intensity > 0;
      if (entering || !sun.shadow.autoUpdate) {
        skipShadow = false;
        renderer.render(scene, camera);
        return;
      }

      const update =
        !hasShadowSample || (allowUpdate && !skipShadow && now - shadowFrame >= 1000 / 30);
      skipShadow = update;
      if (update) {
        renderer.shadowMap.needsUpdate = true;
        shadowFrame = now;
      } else if (hasShadowSample) {
        scrollShadow(sun.shadow.matrix, sampledShadow, travel - sampledTravel);
      }
      renderer.render(scene, camera);
      if (update) sampleShadows();
    },
    lightAvatar(day: number, blend: number) {
      const from = sun.position;
      const to = sun.target.position;
      setAvatarLight(
        from.x - to.x,
        from.y - to.y,
        from.z - to.z,
        MathUtils.lerp(0.6, 1.12, day),
        blend,
      );
    },
    update(elapsed: number, x: number, y: number, traveled: number) {
      travel = traveled;
      const period = game.dayDuration + game.nightDuration;
      const time = elapsed % period;
      const angle = (time * 2 * Math.PI) / period;
      const day = Math.max(
        1 - MathUtils.smoothstep(time, game.dayDuration - game.daylightBlend, game.dayDuration),
        MathUtils.smoothstep(time, period - game.daylightBlend, period),
      );
      fog.near = MathUtils.lerp(game.nightSightStart, game.viewDistance, day);
      fog.far = MathUtils.lerp(game.nightSight, game.viewDistance + 20, day);
      sun.color.copy(moonlight).lerp(daylight, day);
      sun.intensity = MathUtils.lerp(0.36, 2.45, day);
      ambient.intensity = MathUtils.lerp(0.18, 1.74, day);
      sun.target.position.set(x, y, -24);
      sun.position.set(
        x + Math.sin(angle) * 26,
        y + 11 + Math.abs(Math.cos(angle)) * 16,
        -24 + MathUtils.lerp(6.4, 13, day),
      );
      // Keep the shadow texel grid fixed relative to the scrolling course.
      lightAxis.subVectors(sun.position, sun.target.position).normalize();
      shadowRight.crossVectors(vertical, lightAxis).normalize();
      shadowUp.crossVectors(lightAxis, shadowRight);
      courseTarget.set(x, y, -24 - traveled);
      const gridX = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x;
      const gridY = (sun.shadow.camera.top - sun.shadow.camera.bottom) / sun.shadow.mapSize.y;
      const offsetX = courseTarget.dot(shadowRight);
      const offsetY = courseTarget.dot(shadowUp);
      const snap = courseTarget
        .copy(shadowRight)
        .multiplyScalar(Math.round(offsetX / gridX) * gridX - offsetX)
        .addScaledVector(shadowUp, Math.round(offsetY / gridY) * gridY - offsetY);
      sun.position.add(snap);
      sun.target.position.add(snap);
      return day;
    },
  };
}
