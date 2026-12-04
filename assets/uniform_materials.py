import json
import re
from shutil import copyfile
import struct
import subprocess


def bind_materials(bpy, source, prefab):
    guid = {
        re.search(r"^guid: (\w+)", path.read_text(), re.M)[1]: path.name.removesuffix(".mat.meta")
        for path in source.glob("*.mat.meta")
    }
    blocks = {
        int(identifier): (int(kind), content)
        for kind, identifier, content in re.findall(
            r"^--- !u!(\d+) &(\d+)\s*\n([\s\S]+?)(?=^--- !u!|\Z)",
            prefab.read_text(), re.M,
        )
    }
    for kind, renderer in blocks.values():
        if kind not in (23, 137):
            continue
        identifier = int(re.search(r"m_GameObject: {fileID: (\d+)", renderer)[1])
        name = re.search(r"^  m_Name: (.+)", blocks[identifier][1], re.M)[1]
        mesh = bpy.data.objects[name].data
        entries = re.search(r"^  m_Materials:\n((?:  - [^\n]*\n)+)", renderer, re.M)[1]
        materials = [guid[reference] for reference in re.findall(r"guid: (\w+)", entries)]
        if len(materials) != len(mesh.materials):
            raise ValueError(f"Unity material assignments do not match {name}")
        for index, material in enumerate(materials):
            mesh.materials[index] = bpy.data.materials.get(material) or bpy.data.materials.new(material)


def read_materials(source):
    guid = {
        re.search(r"^guid: (\w+)", path.read_text(), re.M)[1]: path.name.removesuffix(".meta")
        for path in source.glob("*.tga.meta")
    }
    materials = {}
    for path in source.glob("*.mat"):
        text = path.read_text()
        maps = {
            key: guid[value]
            for key, value in re.findall(r"^    - (_\w+):\s*\n *m_Texture: {fileID: \d+, guid: (\w+),", text, re.M)
            if key in {"_MainTex", "_NormalMap"}
        }
        floats = {
            key: float(value)
            for key, value in re.findall(r"^    - (_\w+): (-?[\d.eE+-]+)\r?$", text, re.M)
        }
        colors = {
            key: [float(entry) for entry in values]
            for key, *values in re.findall(
                r"^    - (_\w+): {r: ([-.\d]+), g: ([-.\d]+), b: ([-.\d]+), a: ([-.\d]+)}",
                text, re.M,
            )
        }
        materials[path.stem] = {
            "maps": maps, "floats": floats, "colors": colors,
            "outline": "disabledShaderPasses:\n  - ALWAYS" not in text,
        }
    return materials


def as_linear(value):
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def pack_materials(path, source, materials, unity_textures):
    data = path.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20:20 + size])
    binary = bytearray(data[28 + size:])
    images, textures = gltf.setdefault("images", []), gltf.setdefault("textures", [])
    indices = {}

    def pack(name):
        if name not in indices:
            image_path = source / name.replace(".tga", ".jpg")
            if not image_path.exists():
                subprocess.run([
                    "ffmpeg", "-nostdin", "-v", "error", "-y", "-threads", "1", "-filter_threads", "1",
                    "-i", str(source / name), "-vf", "scale=min(1024\\,iw):min(1024\\,ih):flags=lanczos",
                    "-frames:v", "1", "-q:v", "2", "-pix_fmt", "yuvj444p", str(image_path),
                ], check=True)
            image = image_path.read_bytes()
            view = len(gltf["bufferViews"])
            gltf["bufferViews"].append({"buffer": 0, "byteOffset": len(binary), "byteLength": len(image)})
            binary.extend(image)
            binary.extend(b"\0" * (-len(binary) % 4))
            textures.append({"source": len(images)})
            indices[name] = len(textures) - 1
            images.append({"name": image_path.stem, "bufferView": view, "mimeType": "image/jpeg"})
        return indices[name]

    for material in gltf["materials"]:
        settings = materials[material["name"]]
        maps, floats, colors = settings["maps"], settings["floats"], settings["colors"]
        original_color = unity_textures / maps["_MainTex"]
        if not original_color.exists():
            copyfile(source / original_color.name, original_color)
        red, green, blue, alpha = colors["_BaseColor"]
        material["pbrMetallicRoughness"] = {
            "baseColorFactor": [as_linear(red), as_linear(green), as_linear(blue), alpha],
            "baseColorTexture": {"index": pack(maps["_MainTex"])},
            "metallicFactor": 0, "roughnessFactor": 1,
        }
        material["normalTexture"] = {"index": pack(maps["_NormalMap"]), "scale": floats["_BumpScale"]}
        material["doubleSided"] = floats["_CullMode"] == 0
        material["extras"] = {"uts2": {
            "floats": floats, "colors": colors, "outline": settings["outline"],
        }}

    gltf["buffers"][0]["byteLength"] = len(binary)
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode()
    json_bytes += b" " * (-len(json_bytes) % 4)
    with path.open("wb") as stream:
        stream.write(struct.pack("<4sIII4s", b"glTF", 2, 28 + len(json_bytes) + len(binary), len(json_bytes), b"JSON"))
        stream.write(json_bytes)
        stream.write(struct.pack("<I4s", len(binary), b"BIN\0"))
        stream.write(binary)
