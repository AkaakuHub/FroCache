from array import array
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory

import bpy
from mathutils import Quaternion
from io_scene_fbx.import_fbx import FbxImportHelperNode

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from uniform_materials import bind_materials, pack_materials, read_materials
from unity_package import unpack, unpack_shader


MODELS = {
    "kohaku": "Utc",
    "misaki": "Misaki",
    "yuko": "Yuko",
}
SEASONS = {"summer": "sum", "winter": "win"}
MOTION = "SD_Uniform_KohakuChanz_motion_humaoid.fbx"
CLIPS = {"Standing@loop", "Walking@loop", "Running@loop"}


def fix_fbx_armatures():
    find_fake_bones = FbxImportHelperNode.find_fake_bones

    def assign_armature(node, in_armature=False):
        find_fake_bones(node, in_armature)
        # Unity FBX exports some deforming joints as Nulls. Blender 4.0 promotes them
        # after assigning armatures, so fill the armature reference before reading skins.
        if node.is_bone and node.armature is None:
            parent = node.parent
            while parent is not None and not parent.is_armature:
                parent = parent.parent
            node.armature = parent

    FbxImportHelperNode.find_fake_bones = assign_armature


def human_bones(path):
    return {
        human: bone for bone, human in re.findall(
            r"boneName: (\S+)\s+humanName: (\w+)", path.read_text()
        )
    }


def joint_axis(bone, child):
    if child:
        return child.head_local - bone.head_local
    return bone.tail_local - bone.head_local


def bind_joints(source, target, source_names, target_names, source_axes):
    lookup = {
        bone.name: bone.name for bone in target.data.bones if bone.name in source.data.bones
    }
    lookup.update({
        target_name: source_names[human]
        for human, target_name in target_names.items()
        if human in source_names and source_names[human] in source.data.bones
    })
    joints = []
    for bone in target.data.bones:
        if bone.name not in lookup:
            continue
        original = source.data.bones[lookup[bone.name]]
        child = bone.children.get("Character1_Spine") if bone.name == target_names["Hips"] else None
        if child is None:
            child = next((child for child in bone.children if child.name in lookup), None)
        original_child = source.data.bones[lookup[child.name]] if child else None
        alignment = joint_axis(bone, child).rotation_difference(source_axes @ joint_axis(original, original_child))
        rest = bone.matrix_local.to_quaternion()
        parent_rest = bone.parent.matrix_local.to_quaternion() if bone.parent else Quaternion()
        offset = original.matrix_local.to_quaternion().inverted() @ source_axes.inverted() @ alignment @ rest
        joints.append((bone, source.pose.bones[original.name], parent_rest.inverted() @ rest, offset))
    return joints


def store_curves(action, name, property_name, channels):
    for index, values in enumerate(channels):
        curve = action.fcurves.new(f'pose.bones["{name}"].{property_name}', index=index, action_group=name)
        curve.keyframe_points.add(len(values) // 2)
        curve.keyframe_points.foreach_set("co", values)
        curve.keyframe_points.foreach_set("interpolation", array("i", [1]) * (len(values) // 2))
        curve.update()


def retarget(source, target, source_names, target_names, first_frame, last_frame, name):
    source_axes = (target.matrix_world.inverted() @ source.matrix_world).to_quaternion()
    joints = bind_joints(source, target, source_names, target_names, source_axes)
    rotations = {bone.name: [array("f") for _ in range(4)] for bone, _, _, _ in joints}
    previous = {bone.name: Quaternion() for bone, _, _, _ in joints}
    hip = target.data.bones[target_names["Hips"]]
    original_hip = source.pose.bones[source_names["Hips"]]
    original_origin = original_hip.bone.head_local
    scale = hip.head_local.length / original_origin.length
    hip_basis = hip.matrix_local.to_quaternion().inverted()
    positions = [array("f") for _ in range(3)]
    scene = bpy.context.scene
    drift = original_hip.head.copy() * 0
    if name == "Running@loop":
        scene.frame_set(first_frame)
        start = original_hip.head.copy()
        scene.frame_set(last_frame)
        drift = source_axes @ (original_hip.head - start)
        drift.z = 0
    for frame in range(first_frame, last_frame + 1):
        scene.frame_set(frame)
        time = frame - first_frame
        pose = {}
        for bone, original, local_rest, offset in joints:
            parent = Quaternion()
            if bone.parent:
                parent = pose.get(bone.parent.name, bone.parent.matrix_local.to_quaternion())
            orientation = source_axes @ original.matrix.to_quaternion() @ offset
            rotation = (parent @ local_rest).inverted() @ orientation
            rotation.make_compatible(previous[bone.name])
            previous[bone.name] = rotation
            pose[bone.name] = orientation
            for channel, value in zip(rotations[bone.name], rotation):
                channel.extend((time, value))
        movement = source_axes @ (original_hip.head - original_origin)
        movement -= drift * (time / (last_frame - first_frame))
        for channel, value in zip(positions, hip_basis @ (movement * scale)):
            channel.extend((time, value))

    action = bpy.data.actions.new(name)
    target.animation_data_create().action = action
    for bone, _, _, _ in joints:
        target.pose.bones[bone.name].rotation_mode = "QUATERNION"
        store_curves(action, bone.name, "rotation_quaternion", rotations[bone.name])
    store_curves(action, hip.name, "location", positions)
    return action


def selected_clips(path):
    clips = {
        name: (int(first), int(last))
        for name, first, last in re.findall(
            r"name: (\w+@loop)\n(?:[^\n]*\n)*?\s+firstFrame: (\d+)\n\s+lastFrame: (\d+)",
            path.read_text(),
        )
        if name in CLIPS
    }
    if clips.keys() != CLIPS:
        raise ValueError("The official standing, walking and running clips could not be read")
    return clips


def export_model(source, output, materials, asset, filename):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(source / filename), use_anim=False)
    bind_materials(bpy, source, source / filename.replace(".fbx", ".prefab"))
    rig = next(obj for obj in bpy.data.objects if obj.type == "ARMATURE")
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=str(source / MOTION))
    imported = set(bpy.data.objects) - existing
    original = next(obj for obj in imported if obj.type == "ARMATURE")
    source_meta = source / (MOTION + ".meta")
    source_names = human_bones(source_meta)
    target_names = human_bones(source / (filename + ".meta"))
    clips = selected_clips(source_meta)

    animation = rig.animation_data_create()
    actions = []
    for name, (first, last) in clips.items():
        actions.append(retarget(original, rig, source_names, target_names, first + 1, last + 1, name))

    animation.action = None
    for action in actions:
        track = animation.nla_tracks.new()
        track.name = action.name
        track.strips.new(action.name, 0, action)
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)
    for action in tuple(bpy.data.actions):
        if action not in actions:
            bpy.data.actions.remove(action, do_unlink=True)

    scene = bpy.context.scene
    scene.frame_start = 0
    scene.frame_end = max(last - first for first, last in clips.values())
    scene.frame_set(0)
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    for obj in existing:
        if obj.type == "MESH":
            obj.select_set(True)

    path = output / f"{asset}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=True,
        export_animation_mode="NLA_TRACKS", export_anim_slide_to_zero=True,
        export_copyright="© Unity Technologies Japan/UCL", export_morph_normal=False,
    )
    pack_materials(path, source, materials, output / "tga")
    print(f"{asset}: {path.stat().st_size} bytes", flush=True)


def main():
    model, shader, output = (Path(arg).resolve() for arg in sys.argv[sys.argv.index("--") + 1 :])
    unpack_shader(shader, output / "UTS2")
    (output / "tga").mkdir()
    fix_fbx_armatures()
    with TemporaryDirectory(dir=output) as directory:
        source = Path(directory)
        unpack(model, source, lambda path: "SD_Kohaku_chanz" in path.parts and path.suffix in {
            ".fbx", ".mat", ".prefab", ".tga"
        })
        materials = read_materials(source)
        for character, prefix in MODELS.items():
            for season, suffix in SEASONS.items():
                export_model(source, output, materials, f"avatar-{character}-{season}", f"{prefix}_{suffix}_humanoid.fbx")


if __name__ == "__main__":
    main()
