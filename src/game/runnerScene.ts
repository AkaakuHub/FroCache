import { Group, MathUtils } from 'three';
import type { Avatar } from '../stage/decodeAvatar';
import type { StageHandoff, StagePlacement } from '../stage/scene';
import { createEntranceBlend } from '../stage/viewportPose';
import type { StageWorld } from '../stage/world';
import { createCelRamp } from './cel';
import {
  flightLandingLane,
  inSpace,
  lanePosition,
  lapTime,
  path,
  smoothLane,
  travel,
} from './course';
import { createCourseArrival, entranceStep } from './courseEntrance';
import { createCourse } from './courseMesh';
import { addCourseLights, createCourseCamera } from './courseRendering';
import {
  attachCourseRenderer,
  drawCourseFrame,
  publishCourseProgress,
  sizeCourse,
  sizeCourseCamera,
} from './courseViewport';
import { createEntranceWarmup, type PrepareFrame, warmCourse } from './courseWarmup';
import { type CourseAttachment, createCourseWorld } from './courseWorld';
import { createRefuges } from './refuge';
import { createRefugeSweat } from './refugeSweat';
import {
  courseTime,
  createRun,
  game,
  knockoutProgress,
  pose,
  type Run,
  recoveryPose,
  runPace,
} from './runner';
import {
  createFallSupport,
  createRunnerAvatar,
  createRunnerShadow,
  createRunnerTilt,
  placeRunnerBody,
  warmRunnerAvatar,
} from './runnerAvatar';
import { createRunnerBackdrop } from './runnerBackdrop';
import { createRunnerGates } from './runnerGates';

export function createRunnerScene(sharedWorld?: StageWorld) {
  const world = createCourseWorld(sharedWorld);
  const { renderer, scene, course } = world;
  let attachment: CourseAttachment | undefined;
  let disposed = false;
  const lighting = addCourseLights(scene, course);
  const { camera, follow, reset } = createCourseCamera();
  const warmEntrance = createEntranceWarmup(renderer, scene, camera);
  const ramp = createCelRamp();
  const road = createCourse(ramp);
  course.add(road.root);
  const backdrop = createRunnerBackdrop();
  course.add(backdrop.mesh);

  const gates = createRunnerGates(course, ramp);
  const refuges = createRefuges(course);
  const showCourseArrival = createCourseArrival(road.root, refuges, backdrop);

  const avatarRoot = new Group();
  const tilt = createRunnerTilt();
  const supportFall = createFallSupport();
  let blendEntrance = createEntranceBlend();
  let entranceProgress: ReturnType<typeof blendEntrance> | undefined;
  let entering = false;
  let initialRun = createRun();
  const holder = new Group();
  const sweat = createRefugeSweat();
  avatarRoot.add(holder, sweat.mesh);
  course.add(avatarRoot);
  const shadow = createRunnerShadow(course);
  const avatar = createRunnerAvatar(holder);
  let lightTime = 0;
  let x = 0;
  let lateral = { position: 0, velocity: 0 };
  let y = 0;
  let previous = performance.now();
  let needsFrame = true;
  let frozenRun: Run | undefined;
  let activeRun: Run | undefined;
  const resize = new ResizeObserver(size);
  function size() {
    if (attachment && sizeCourse(renderer, camera, backdrop.viewport)) needsFrame = true;
  }
  function resetPose() {
    x = y = lightTime = 0;
    lateral = { position: 0, velocity: 0 };
    reset();
  }

  const view = {
    get initialRun() {
      return initialRun;
    },
    attach(host: HTMLElement, tick: CourseAttachment['tick'], handoff?: StageHandoff) {
      attachment = { tick, handoff };
      entering = Boolean(handoff);
      blendEntrance = createEntranceBlend();
      attachCourseRenderer(renderer, host, Boolean(handoff));
      size();
      resize.observe(renderer.domElement);
      previous = performance.now();
      renderer.setAnimationLoop(render);
    },
    warm() {
      const canRender = () => !disposed && !attachment && !renderer.getContext().isContextLost();
      return warmCourse(renderer, scene, camera, gates.ready, canRender, (run) =>
        view.draw(run, 1, false, 0),
      );
    },
    warmAvatar(rig: Avatar, pose: StagePlacement, frame: PrepareFrame, signal: AbortSignal) {
      const viewport = renderer.getSize(backdrop.viewport);
      sizeCourseCamera(camera, viewport.x, viewport.y);
      resetPose();
      view.draw(initialRun, 1, false, 0);
      return warmEntrance(rig.scene, frame, signal, (progress, render) => {
        showCourseArrival(progress);
        gates.draw(initialRun, 0, 0, 1, progress);
        avatarRoot.scale.setScalar(progress < 0.42 ? 1.6 : 1);
        lighting.warmShadows(progress === 1, () =>
          warmRunnerAvatar(holder, rig.scene, pose, render),
        );
      }).then(lighting.sampleShadows);
    },
    setAvatar(gltf: Avatar, owned: boolean) {
      avatar.set(gltf, owned, attachment?.handoff);
    },
    draw(run: Run, lane: number, active: boolean, delta: number) {
      if (!active && frozenRun === run && !needsFrame) return;
      needsFrame = true;
      frozenRun = !active && run.lives === 0 ? run : undefined;
      const progress = knockoutProgress(run);
      if (active && activeRun !== run) {
        activeRun = run;
        resetPose();
      }
      const elapsed = courseTime(run);
      const time = lapTime(elapsed);
      const lap = Math.floor(elapsed / game.duration);
      const distance = travel(time);
      const floating = inSpace(time);
      road.move(distance);
      const center = path(distance, 0);
      if (active && !entering) lightTime += delta;
      const daylight = lighting.update(lightTime, center.x, center.y, travel(elapsed));
      const orbit =
        MathUtils.smoothstep(time, game.spaceStart - 0.48, game.spaceStart + 0.18) *
        (1 - MathUtils.smoothstep(time, game.spaceEnd - 0.22, game.spaceEnd + 0.36));
      backdrop.motion.set(elapsed, camera.position.x, daylight, orbit);
      lighting.setShadows(orbit, daylight);
      refuges.draw(run, lane, distance, daylight);
      const recovery = recoveryPose(run);
      const approach = floating
        ? MathUtils.smoothstep(time, game.spaceEnd - game.flightApproach, game.spaceEnd)
        : 0;
      const landing = approach > 0 ? flightLandingLane(run.flightX, run.flightY) : lane;
      const targetLane = lanePosition(recovery.active ? recovery.lane : landing);
      lateral = recovery.active
        ? { position: targetLane, velocity: 0 }
        : smoothLane(lateral.position, lateral.velocity, targetLane, delta);
      const ground = path(distance, floating ? targetLane : lateral.position);
      const target = floating
        ? MathUtils.lerp(center.x + run.flightX, ground.x, approach)
        : ground.x;
      x =
        recovery.active || floating
          ? target
          : MathUtils.damp(x, target, game.positionResponse, delta);
      y = floating
        ? MathUtils.lerp(center.y + run.flightY, ground.y, approach)
        : MathUtils.damp(y, ground.y, game.positionResponse, delta);
      const stance = floating ? { lift: 0, slide: 0 } : pose(run);
      avatarRoot.visible = recovery.visible;
      const fall = placeRunnerBody(
        avatarRoot,
        x,
        y + stance.lift + recovery.lift,
        ground.z * (floating ? approach : 1),
        stance.slide,
        progress,
      );
      const sway = sweat.draw(
        elapsed,
        active && run.refugeStreak === 1 && lane === run.strainedLane && run.lives > 0,
      );
      const contact = floating
        ? Math.max(
            approach,
            1 - MathUtils.smoothstep(time, game.spaceStart, game.spaceStart + 0.24),
          )
        : 1;
      follow(distance, center, avatarRoot.position, contact, recovery.active, entering ? 0 : delta);
      tilt(
        avatarRoot,
        distance,
        contact,
        stance.slide * 0.34 - fall * 1.39 + Math.sin(Math.PI * Math.min(1, progress / 0.42)) * 0.16,
        MathUtils.clamp((x - target) * 0.082, -0.18, 0.18) + fall * 0.24 + sway,
      );
      if (attachment?.handoff && entering && active)
        entranceProgress = blendEntrance(avatarRoot, camera, attachment.handoff.pose, delta);
      const arrival = entranceProgress?.course ?? 1;
      const motion = avatar.motion;
      if (motion) lighting.lightAvatar(daylight, entranceStep(arrival, 0, 0.72));
      shadow(
        ground,
        distance,
        stance.lift,
        (floating || recovery.active ? 0 : 1 - orbit) * entranceStep(arrival, 0.72, 1),
      );
      showCourseArrival(arrival);
      lighting.fadeShadows(entranceStep(arrival, 0.88, 1));
      gates.draw(run, lap, distance, daylight, arrival);
      if (motion) {
        motion.update(
          active,
          run.lives > 0,
          run.lives > 0 ? 1.37 * runPace(run) * (1 - stance.slide * 0.75) : 0,
          entranceProgress?.step ?? delta,
        );
        supportFall(
          avatarRoot,
          holder,
          distance,
          ground,
          run.lives === 0 && !floating && !recovery.active,
        );
      }
    },
    detach() {
      if (!attachment) return;
      const { handoff } = attachment;
      attachment = undefined;
      if (!handoff) renderer.setAnimationLoop(null);
      resize.disconnect();
      avatar.detach();
      lighting.invalidateShadows();
      initialRun = createRun();
      activeRun = frozenRun = undefined;
      handoff?.entranceTarget?.classList.remove('course-covers-home');
      world.detach(handoff);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      view.detach();
      gates.dispose();
      lighting.removeFog();
      lighting.sun.shadow.dispose();
      ramp.dispose();
      world.dispose();
    },
  };
  function render(now: number) {
    const seconds = previous ? Math.min(0.25, Math.max(0, (now - previous) / 1000)) : 0;
    previous = now;
    if (document.hidden) return;
    attachment?.tick(seconds, entering);
    if (needsFrame) {
      drawCourseFrame(renderer, backdrop.mesh.visible, () =>
        lighting.render(renderer, camera, now, entering, lightTime >= 0.64 || !attachment?.handoff),
      );
      if (entranceProgress !== undefined) {
        entering = entranceProgress.course < 1;
        if (!entering) previous = 0;
        publishCourseProgress(attachment?.handoff?.entranceTarget, entranceProgress);
        entranceProgress = undefined;
      }
      needsFrame = false;
    }
  }
  return view;
}

export type PreparedCourse = ReturnType<typeof createRunnerScene>;
