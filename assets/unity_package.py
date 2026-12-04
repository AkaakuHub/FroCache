import argparse
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import tarfile
from urllib.request import urlopen


SHADER_FILES = {
    "Toon_DoubleShadeWithFeather.shader",
    "UCTS_DoubleShadeWithFeather.cginc",
    "UCTS_Outline.cginc",
    "UCTS_ShadowCaster.cginc",
}


def unpack(package, output, include):
    output.mkdir(parents=True, exist_ok=True)
    options = {"fileobj": package} if isinstance(package, BytesIO) else {"name": package}
    with tarfile.open(mode="r:gz", **options) as archive:
        for entry in archive:
            if not entry.name.endswith("/pathname"):
                continue
            path = Path(archive.extractfile(entry).read().decode().strip())
            if include(path):
                root = entry.name.rsplit("/", 1)[0]
                (output / path.name).write_bytes(archive.extractfile(root + "/asset").read())
                (output / (path.name + ".meta")).write_bytes(archive.extractfile(root + "/asset.meta").read())


def unpack_shader(package, output):
    unpack(package, output, lambda path: path.name in SHADER_FILES)


def install_shader():
    url = "https://unity3d.jp/unity-chan_contents/download.php?id=UTS2_0&v=2.0.9"
    with urlopen(url, timeout=30) as response:
        data = response.read()
    if sha256(data).hexdigest() != "b93edaf800af17e5ce6dd430224df0aaf57a66026ed63f8a7b8ff53d9b79335f":
        raise ValueError("Unexpected SHA-256 for UTS2 2.0.9")
    unpack_shader(BytesIO(data), Path("unity/Assets/FroCache/Resources/UTS2"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--install-shader", action="store_true", required=True)
    parser.parse_args()
    install_shader()
