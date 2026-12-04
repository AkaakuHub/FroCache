import { Group, Scene } from 'three';
import { disposeMeshes } from '../stage/avatarGeometry';
import type { StageHandoff } from '../stage/scene';
import type { StageWorld } from '../stage/world';
import { createCourseRenderer, releaseCourseRenderer } from './courseViewport';

export type CourseAttachment = {
  tick: (seconds: number, entering: boolean) => void;
  handoff?: StageHandoff;
};

export function createCourseWorld(sharedWorld?: StageWorld) {
  const renderer = sharedWorld?.renderer ?? createCourseRenderer();
  const scene = sharedWorld?.scene ?? new Scene();
  const course = new Group();
  scene.add(course);
  return {
    renderer,
    scene,
    course,
    detach(handoff?: StageHandoff) {
      if (handoff) releaseCourseRenderer(renderer, true, handoff);
    },
    dispose() {
      course.removeFromParent();
      disposeMeshes(course);
      releaseCourseRenderer(renderer, Boolean(sharedWorld));
    },
  };
}
