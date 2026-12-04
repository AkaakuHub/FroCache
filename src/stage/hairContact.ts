import { Bone, MathUtils, Matrix4, type Object3D, Quaternion, Vector3 } from 'three';

const contactRadius = 0.38;

export function createHairContact(root: Object3D) {
  const strands: { bone: Bone; tip?: Bone; pose: Quaternion }[] = [];
  root.traverse((object) => {
    if (!(object instanceof Bone) || !/hair/i.test(object.name)) return;
    const tip = object.children.find((child) => child instanceof Bone);
    if (!(tip instanceof Bone) && object.parent instanceof Bone && /hair/i.test(object.parent.name))
      return;
    strands.push({
      bone: object,
      tip: tip instanceof Bone ? tip : undefined,
      pose: new Quaternion(),
    });
  });
  const arms = ['Left', 'Right'].flatMap((side) => {
    const shoulder = root.getObjectByName(`Character1_${side}Arm`);
    const palm = root.getObjectByName(`Character1_${side}HandMiddle1`);
    return shoulder?.parent && palm ? [{ shoulder, palm, pose: new Quaternion() }] : [];
  });
  const joints = new Set<Object3D>();
  function trackJoint(joint: Object3D) {
    if (joint === root || joints.has(joint)) return;
    if (joint.parent) trackJoint(joint.parent);
    joints.add(joint);
  }
  for (const { bone, tip } of strands) trackJoint(tip ?? bone);
  for (const { shoulder, palm } of arms) {
    trackJoint(shoulder);
    trackJoint(palm);
  }

  const center = new Vector3();
  const across = new Vector3();
  const up = new Vector3();
  const start = new Vector3();
  const segment = new Vector3();
  const palm = new Vector3();
  const offset = new Vector3();
  const push = new Vector3();
  const local = new Matrix4();
  const from = new Vector3();
  const to = new Vector3();
  const bend = new Quaternion();
  const neutral = new Quaternion();
  let posed = false;

  function updateBranch(joint: Object3D) {
    joint.updateWorldMatrix(false, false);
    for (const child of joint.children) {
      if (joints.has(child)) updateBranch(child);
    }
  }

  function turn(part: Object3D, point: Vector3, displacement: Vector3, limit: number) {
    const parent = part.parent;
    if (!parent) return;
    local.copy(parent.matrixWorld).invert();
    from.copy(point).applyMatrix4(local).sub(part.position).normalize();
    to.copy(point).add(displacement).applyMatrix4(local).sub(part.position).normalize();
    bend.setFromUnitVectors(from, to);
    const angle = neutral.angleTo(bend);
    if (angle > 0) {
      part.quaternion.premultiply(bend.slerp(neutral, 1 - Math.min(1, limit / angle)));
      updateBranch(part);
    }
  }

  function restore() {
    if (!posed) return;
    for (const { bone, pose } of strands) bone.quaternion.copy(pose);
    for (const { shoulder, pose } of arms) shoulder.quaternion.copy(pose);
    posed = false;
  }

  function solve() {
    if (strands.length === 0 || arms.length === 0) return;
    posed = true;
    root.updateWorldMatrix(true, false);
    for (const joint of joints) joint.updateWorldMatrix(false, false);
    center.setFromMatrixPosition(root.matrixWorld);
    across.set(1, 0, 0).transformDirection(root.matrixWorld);
    up.set(0, 1, 0).transformDirection(root.matrixWorld);
    for (const { bone, pose } of strands) pose.copy(bone.quaternion);
    for (const { shoulder, palm: hand, pose } of arms) {
      pose.copy(shoulder.quaternion);
      palm.setFromMatrixPosition(hand.matrixWorld);
      const side = Math.sign(offset.copy(palm).sub(center).dot(across));
      let deepest = 0;
      for (const { bone, tip } of strands) {
        start.setFromMatrixPosition(bone.matrixWorld);
        offset.copy(palm).sub(start);
        if (tip) {
          segment.setFromMatrixPosition(tip.matrixWorld).sub(start);
          const lengthSquared = segment.lengthSq();
          if (lengthSquared > 1e-8) {
            const t = MathUtils.clamp(offset.dot(segment) / lengthSquared, 0, 1);
            offset.addScaledVector(segment, -t);
          }
        }
        const squared = offset.lengthSq();
        if (squared >= contactRadius * contactRadius || squared < 1e-10) continue;
        const distance = Math.sqrt(squared);
        const depth = contactRadius - distance;
        offset.multiplyScalar(depth / distance);
        deepest = Math.max(deepest, depth);
        // Bending the strand keeps its root attached to the scalp.
        if (tip) turn(bone, start.add(segment), offset.multiplyScalar(-0.42), 0.32);
      }
      if (deepest > 0) {
        push
          .copy(across)
          .multiplyScalar(2.1 * side)
          .addScaledVector(up, -0.75);
        turn(shoulder, palm, push.multiplyScalar(deepest), 0.29);
      }
    }
  }

  return { restore, solve };
}
