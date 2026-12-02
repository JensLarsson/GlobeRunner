# One-off: converts the source avatar FBX into the GLB the game loads.
# The result is Y-up, faces +Z, has its feet at the origin, and carries no
# texture (the game assigns one of the face PNGs at runtime).
#
# Usage:
#   blender --background --python tools/convert-avatar.py -- \
#     public/models/avatar/sm_avatar_HP.fbx public/models/avatar/avatar.glb
import sys

import bpy

src, dst = sys.argv[sys.argv.index("--") + 1 :]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.fbx_import(filepath=src)

obj = next(o for o in bpy.context.scene.objects if o.type == "MESH")
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True)
bpy.context.view_layer.objects.active = obj

# The FBX places the model away from the world origin; centre it and bake the
# importer's axis-conversion rotation into the vertices.
obj.location = (0, 0, 0)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
obj.name = obj.data.name = "avatar"

# Leftover add-on properties and the texture link to a path that no longer exists.
for key in list(obj.keys()):
    del obj[key]
for material in obj.data.materials:
    nodes = material.node_tree.nodes
    for node in [n for n in nodes if n.type in {"TEX_IMAGE", "NORMAL_MAP"}]:
        nodes.remove(node)

bpy.ops.export_scene.gltf(
    filepath=dst,
    export_format="GLB",
    export_yup=True,
    export_image_format="NONE",
    export_animations=False,
    export_skins=False,
    export_morph=False,
    export_cameras=False,
    export_lights=False,
    export_extras=False,
)
