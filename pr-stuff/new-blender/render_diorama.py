import math
import os
import bpy
from mathutils import Vector, Euler

OUT_DIR = r"d:\Projects\Website\pixacity-website-1\pr-stuff\new-blender"
os.makedirs(OUT_DIR, exist_ok=True)

OBS_BLEND = r"d:\Projects\Website\pixacity-website-1\3d_models\obstacle-rush-space\obstacle_rush_space.blend"
BOY_BLEND = r"d:\Projects\Website\pixacity-website-1\3d_models\Boy-1\lowpoly_character.blend"
GIRL_BLEND = r"d:\Projects\Website\pixacity-website-1\3d_models\Girl-1\lowpoly_character.blend"


def hex_to_linear(hex_str):
    h = hex_str.lstrip("#")
    srgb = [int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
    def ch(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (ch(srgb[0]), ch(srgb[1]), ch(srgb[2]), 1.0)


def make_clean_mat(name, hex_str, roughness=0.62, spec_ior=0.22):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_linear(hex_str)
        bsdf.inputs["Roughness"].default_value = roughness
        sp = bsdf.inputs.get("Specular IOR Level")
        if sp:
            sp.default_value = spec_ior
    return m


def append_objects_by_prefix(blend_path, prefix_list, exclude_names=()):
    with bpy.data.libraries.load(blend_path, link=False) as (data_from, data_to):
        matched = [
            name for name in data_from.objects
            if any(name.startswith(p) for p in prefix_list) and name not in exclude_names
        ]
        data_to.objects = matched
    col = bpy.context.scene.collection
    loaded = []
    for obj in data_to.objects:
        if obj is not None:
            col.objects.link(obj)
            loaded.append(obj)
    return loaded


def place_hex_tile(template_parts, name_tag, x, y, top_z, top_color_hex, scale_xy=0.40, scale_z=0.58):
    # template_parts is dict {'top': obj, 'rim': obj, 'hull': obj}
    # Compute base center from 'top'
    top_t = template_parts["top"]
    base_center = top_t.location.copy()
    # Calculate unscaled top max z relative to base_center.z
    rel_top_z = max(v.co.z for v in top_t.data.vertices)

    # Create fresh vibrant material for top pad
    top_mat = make_clean_mat(f"TileTop_{name_tag}", top_color_hex, roughness=0.52, spec_ior=0.28)
    rim_mat = make_clean_mat(f"TileRim_{name_tag}", "#F8FBFF", roughness=0.45, spec_ior=0.30)
    hull_mat = make_clean_mat(f"TileHull_{name_tag}", "#2A3D61", roughness=0.68, spec_ior=0.18)

    group = []
    for key, mat in (("top", top_mat), ("rim", rim_mat), ("hull", hull_mat)):
        src = template_parts[key]
        dup = src.copy()
        dup.data = src.data.copy()
        dup.name = f"Tile_{name_tag}_{key}"
        dup.data.materials.clear()
        dup.data.materials.append(mat)
        offset = src.location - base_center
        dup.location = Vector((
            x + offset.x * scale_xy,
            y + offset.y * scale_xy,
            (top_z - rel_top_z * scale_z) + offset.z * scale_z,
        ))
        dup.scale = Vector((scale_xy, scale_xy, scale_z))
        # Rotate hex slightly so flat edge faces front nicely
        dup.rotation_euler = Euler((0.0, 0.0, math.radians(30.0)), 'XYZ')
        bpy.context.scene.collection.objects.link(dup)
        group.append(dup)
    return group


def place_balloon(parts, name_tag, x, y, z, scale=0.30, rot_z_deg=0.0):
    # Find centroid of parts
    cx = sum(p.location.x for p in parts) / len(parts)
    cy = sum(p.location.y for p in parts) / len(parts)
    cz = min(p.location.z for p in parts)
    base = Vector((cx, cy, cz))
    grp = []
    for i, src in enumerate(parts):
        dup = src.copy()
        dup.data = src.data.copy()
        dup.name = f"Bal_{name_tag}_{i}"
        rel = src.location - base
        dup.location = Vector((x + rel.x * scale, y + rel.y * scale, z + rel.z * scale))
        dup.scale = Vector((scale, scale, scale))
        dup.rotation_euler = Euler((0.0, 0.0, math.radians(rot_z_deg)), 'XYZ')
        bpy.context.scene.collection.objects.link(dup)
        grp.append(dup)
    return grp


def add_character(blend_path, rig_name, tag, loc, rot_z_deg, colors, pose_dict, scale=1.0, skip_freestyle_col=None):
    # Load armature + all mesh objects except Studio_ShadowFloor
    with bpy.data.libraries.load(blend_path, link=False) as (data_from, data_to):
        want = []
        for n in data_from.objects:
            if n == "Studio_ShadowFloor" or n == "Reference_Camera" or n.endswith("_Light") or n == "Top_Light" or n == "Fill_Light" or n == "Key_Light" or n == "Rim_Light":
                continue
            want.append(n)
        data_to.objects = want

    col = bpy.context.scene.collection
    new_arm = None
    meshes = []
    for obj in data_to.objects:
        if obj is None:
            continue
        if obj.type not in ('ARMATURE', 'MESH'):
            continue
        obj.name = f"{tag}_{obj.name}"
        col.objects.link(obj)
        if obj.type == 'ARMATURE':
            new_arm = obj
        elif obj.type == 'MESH':
            meshes.append(obj)

    if new_arm is None:
        raise RuntimeError(f"Could not find armature {rig_name} for {tag} in {blend_path}")

    # Create fresh unique materials per character so colors never collide
    mat_map = {}
    for orig_mat_name, hex_c in colors.items():
        rough = 0.25 if "Eyes" in orig_mat_name else (0.52 if "Shoes" in orig_mat_name else 0.66)
        spec = 0.35 if "Eyes" in orig_mat_name else 0.18
        mat_map[orig_mat_name] = make_clean_mat(f"{tag}_{orig_mat_name}", hex_c, roughness=rough, spec_ior=spec)

    for mobj in meshes:
        # Remap armature modifier to this character's rig
        for mod in mobj.modifiers:
            if mod.type == 'ARMATURE':
                mod.object = new_arm
        # Parent cleanly if not already parented to this rig
        if mobj.parent != new_arm:
            mobj.parent = new_arm
            mobj.matrix_parent_inverse = new_arm.matrix_world.inverted()
        # Swap materials by original base name prefix
        for idx, slot_mat in enumerate(mobj.data.materials):
            if slot_mat is None:
                continue
            # Strip trailing .001/.002 suffix added by Blender on repeated load
            base_mname = slot_mat.name.split(".")[0]
            if base_mname in mat_map:
                mobj.data.materials[idx] = mat_map[base_mname]
        # Exclude Eyes from Freestyle ink clutter so eyes stay crisp black rectangles
        if skip_freestyle_col is not None and "_Eyes" in mobj.name:
            skip_freestyle_col.objects.link(mobj)

    # Apply pose
    bpy.context.view_layer.objects.active = new_arm
    bpy.ops.object.mode_set(mode='POSE')
    for pb in new_arm.pose.bones:
        pb.rotation_mode = 'XYZ'
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
    for bname, (rx, ry, rz) in pose_dict.items():
        pb = new_arm.pose.bones.get(bname)
        if pb:
            pb.rotation_mode = 'XYZ'
            pb.rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), 'XYZ')
    bpy.ops.object.mode_set(mode='OBJECT')

    new_arm.location = Vector(loc)
    new_arm.rotation_euler = Euler((0.0, 0.0, math.radians(rot_z_deg)), 'XYZ')
    new_arm.scale = Vector((scale, scale, scale))
    return new_arm, meshes


def setup_bright_daylight_scene(scene):
    # Clean cheerful sky ambient
    world = bpy.data.worlds.new("PixacityDaylight")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_to_linear("#C8E8FF")
        bg.inputs["Strength"].default_value = 0.95

    # Warm cheerful sun light angled from front-upper-right so crisp shadows fall across hex tiles
    sun_data = bpy.data.lights.new("Sun_PixacityDay", type='SUN')
    sun_data.energy = 2.4
    sun_data.color = hex_to_linear("#FFF6DF")[:3]
    sun_data.angle = math.radians(8.5)
    sun_obj = bpy.data.objects.new("Sun_PixacityDay", sun_data)
    scene.collection.objects.link(sun_obj)
    sun_dir = Vector((-0.45, 0.65, -0.78))
    sun_obj.rotation_euler = sun_dir.to_track_quat('-Z', 'Y').to_euler()

    # Soft front fill light so every face is bright, warm, and inviting
    fill_data = bpy.data.lights.new("Fill_SoftFront", type='AREA')
    fill_data.energy = 120.0
    fill_data.color = hex_to_linear("#FFFFFF")[:3]
    fill_data.size = 6.0
    fill_obj = bpy.data.objects.new("Fill_SoftFront", fill_data)
    scene.collection.objects.link(fill_obj)
    fill_obj.location = Vector((-2.0, -5.5, 2.8))
    d = Vector((0.0, 0.0, 1.0)) - fill_obj.location
    fill_obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

    # Gentle warm bounce from below-front so dark pants & tile hulls never turn pitch black
    bounce_data = bpy.data.lights.new("Bounce_WarmFloor", type='AREA')
    bounce_data.energy = 60.0
    bounce_data.color = hex_to_linear("#D6F0FF")[:3]
    bounce_data.size = 8.0
    bounce_obj = bpy.data.objects.new("Bounce_WarmFloor", bounce_data)
    scene.collection.objects.link(bounce_obj)
    bounce_obj.location = Vector((0.5, -3.5, -1.2))
    d2 = Vector((0.0, 0.0, 1.0)) - bounce_obj.location
    bounce_obj.rotation_euler = d2.to_track_quat('-Z', 'Y').to_euler()


def setup_freestyle(scene, skip_col, thickness=1.5):
    scene.render.use_freestyle = True
    vl = scene.view_layers[0]
    vl.use_freestyle = True
    vl.freestyle_settings.crease_angle = math.radians(62)
    fs = vl.freestyle_settings
    # Clear existing linesets
    while len(fs.linesets) > 0:
        fs.linesets.remove(fs.linesets[0])
    ls = fs.linesets.new("CelInk")
    ls.select_silhouette = True
    ls.select_border = True
    ls.select_crease = True
    ls.select_contour = False
    ls.select_external_contour = True
    ls.select_material_boundary = False
    ls.select_edge_mark = False
    # Exclude Eyes collection so tiny black eyes never bloat
    ls.select_by_collection = True
    ls.collection = skip_col
    ls.collection_negation = 'EXCLUSIVE'

    style = ls.linestyle
    style.color = hex_to_linear("#11131C")[:3]
    style.thickness = thickness
    style.caps = 'ROUND'
    style.chaining = 'PLAIN'


def configure_render(scene, filepath, w, h, samples=48):
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '8'
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = -0.10
    scene.render.filepath = filepath


def add_cam(name, loc, target, lens=40.0):
    cdata = bpy.data.cameras.new(name)
    cdata.lens = lens
    cdata.sensor_width = 36.0
    cobj = bpy.data.objects.new(name, cdata)
    bpy.context.scene.collection.objects.link(cobj)
    cobj.location = Vector(loc)
    direction = Vector(target) - cobj.location
    cobj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return cobj


# =========================================================================
# BUILD CLEAN COHESIVE PIXACITY DIORAMA SCENE
# =========================================================================
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# Collection for objects skipped by Freestyle outlines (e.g. tiny eyes)
skip_col = bpy.data.collections.new("SkipFreestyle")
scene.collection.children.link(skip_col)

setup_bright_daylight_scene(scene)
setup_freestyle(scene, skip_col, thickness=1.45)

# Load StepStone_01 template & Balloon_0/1 from obstacle_rush_space.blend
raw_obs = append_objects_by_prefix(OBS_BLEND, ["StepStone_01", "Balloon_0", "Balloon_1"])
stone_tmpl = {
    "top": bpy.data.objects["StepStone_01"],
    "rim": bpy.data.objects["StepStone_01_Rim"],
    "hull": bpy.data.objects["StepStone_01_Hull"],
}
bal0_parts = [o for o in raw_obs if o.name.startswith("Balloon_0")]
bal1_parts = [o for o in raw_obs if o.name.startswith("Balloon_1")]

# Place 7 joyful colorful hex tiles in a tight staggered cluster
TILES = [
    # (tag, x, y, top_z, hex)
    ("Alex",     -1.92, -0.18,  0.00, "#2ED8B6"),   # Mint Teal
    ("Rohan",     0.00, -0.58,  0.04, "#FF5D8F"),   # Coral Pink (center front hero!)
    ("Vikram",    1.92, -0.18,  0.00, "#FFCB2B"),   # Sunny Yellow
    ("Ananya",   -0.98,  0.64,  0.18, "#4AC7FF"),   # Sky Cyan
    ("Meera",     0.98,  0.64,  0.18, "#9B7BFF"),   # Soft Lavender
    ("AccentL",  -2.82,  0.88, -0.18, "#FF8A3D"),   # Tangerine accent
    ("AccentR",   2.82,  0.88, -0.18, "#52E5B7"),   # Bright Mint accent
]
for tag, tx, ty, tz, hex_c in TILES:
    place_hex_tile(stone_tmpl, tag, tx, ty, tz, hex_c, scale_xy=0.39, scale_z=0.58)

# Place 2 charming real 3D hot-air balloons cleanly inside the frame with generous sky margin
place_balloon(bal0_parts, "Left",  -3.55, 3.05, 1.15, scale=0.23, rot_z_deg=18)
place_balloon(bal1_parts, "Right",  3.58, 3.25, 1.38, scale=0.21, rot_z_deg=-22)

# Remove raw template objects so they don't appear off in the distance
for o in raw_obs:
    bpy.data.objects.remove(o, do_unlink=True)

# -------------------------------------------------------------------------
# 5 CANONICAL PIXACITY CHARACTERS — distinct, asymmetric, joyful poses!
# -------------------------------------------------------------------------

# 1. ALEX (Far-left, Red overshirt, chestnut hair — right arm sky-high cheer, left arm relaxed)
add_character(
    BOY_BLEND, "Boy_1_Rig", "Alex",
    loc=(-1.92, -0.18, 0.00),
    rot_z_deg=14,
    colors={
        "Mat_Skin": "#F0B48A",
        "Mat_Hair": "#5A341C",
        "Mat_Eyes": "#151722",
        "Mat_RedShirt": "#E53935",
        "Mat_WhiteShirt": "#F8FAFC",
        "Mat_Pants": "#4E403C",
        "Mat_PantCuffs": "#63514C",
        "Mat_Shoes": "#F1F5F9",
    },
    pose_dict={
        "Hips": (0, 6, 2),
        "Spine": (-3, 4, -2),
        "Chest": (-5, 6, -2),
        "Neck": (2, -2, 1),
        "Head": (4, -6, -3),
        # Right arm (outer viewer left): pumped UP toward the sky (curved slightly inward!)
        "Shoulder.R": (0, 0, -6),
        "UpperArm.R": (-20, 0, 154),
        "Forearm.R": (-16, 0, 16),
        "Hand.R": (-6, 0, 0),
        # Left arm (inner viewer right): relaxed naturally down at side
        "Shoulder.L": (0, 0, 2),
        "UpperArm.L": (-10, 0, -14),
        "Forearm.L": (-26, 0, 8),
        # Confident slight forward stride
        "UpperLeg.R": (-16, 0, 4),
        "LowerLeg.R": (22, 0, 0),
        "UpperLeg.L": (10, 0, -4),
        "LowerLeg.L": (10, 0, 0),
    },
    scale=1.0,
    skip_freestyle_col=skip_col,
)

# 2. ANANYA (Mid-left behind, Teal overshirt, dark hair — cheerful wave & relaxed hip bend)
add_character(
    GIRL_BLEND, "Girl_1_Rig", "Ananya",
    loc=(-0.98, 0.64, 0.18),
    rot_z_deg=10,
    colors={
        "Mat_Skin": "#E3A678",
        "Mat_Hair": "#362118",
        "Mat_Eyes": "#151722",
        "Mat_RedShirt": "#14A8B8",
        "Mat_WhiteShirt": "#F8FAFC",
        "Mat_Pants": "#2B5DA8",
        "Mat_PantCuffs": "#3E73C2",
        "Mat_Shoes": "#F1F5F9",
    },
    pose_dict={
        "Hips": (0, 8, -2),
        "Spine": (-2, 4, 2),
        "Chest": (-4, 4, 2),
        "Neck": (0, -2, -2),
        "Head": (2, -6, 6),
        # Right arm (viewer left): friendly high wave curving gently inward/up
        "Shoulder.R": (0, 0, -5),
        "UpperArm.R": (-24, 0, 146),
        "Forearm.R": (-18, 0, 20),
        "Hand.R": (-6, 0, 0),
        # Left arm: relaxed natural bend down at side
        "Shoulder.L": (0, 0, 2),
        "UpperArm.L": (-12, 0, -14),
        "Forearm.L": (-28, 0, 8),
        # Playful hop with right knee bent
        "UpperLeg.R": (-28, 0, 5),
        "LowerLeg.R": (46, 0, 0),
        "UpperLeg.L": (-4, 0, -4),
        "LowerLeg.L": (6, 0, 0),
    },
    scale=0.98,
    skip_freestyle_col=skip_col,
)

# 3. ROHAN (Center-front hero jumping above coral-pink hex tile — rich gold overshirt, iconic V-cheer!)
add_character(
    BOY_BLEND, "Boy_1_Rig", "Rohan",
    loc=(0.00, -0.58, 0.28),
    rot_z_deg=0,
    colors={
        "Mat_Skin": "#E0A070",
        "Mat_Hair": "#1A1D26",
        "Mat_Eyes": "#11131C",
        "Mat_RedShirt": "#F5B800",
        "Mat_WhiteShirt": "#FFFFFF",
        "Mat_Pants": "#27334D",
        "Mat_PantCuffs": "#3A4B6E",
        "Mat_Shoes": "#F1F5F9",
    },
    pose_dict={
        "Hips": (0, 0, 0),
        "Spine": (-4, 0, 0),
        "Chest": (-6, 0, 0),
        "Neck": (4, 0, 0),
        "Head": (4, 0, -2),
        # Both arms raised HIGH UP curving naturally skyward in V-victory!
        "Shoulder.R": (0, 0, -8),
        "UpperArm.R": (-22, 0, 152),
        "Forearm.R": (-18, 0, 16),
        "Shoulder.L": (0, 0, 8),
        "UpperArm.L": (-22, 0, -152),
        "Forearm.L": (-18, 0, -16),
        # Joyful mid-air jump legs bent happily!
        "UpperLeg.R": (-30, 0, 7),
        "LowerLeg.R": (54, 0, 0),
        "UpperLeg.L": (-14, 0, -7),
        "LowerLeg.L": (34, 0, 0),
    },
    scale=1.03,
    skip_freestyle_col=skip_col,
)

# 4. MEERA (Mid-right behind, Violet overshirt, blonde hair — BOTH hands up celebrating!)
add_character(
    GIRL_BLEND, "Girl_1_Rig", "Meera",
    loc=(0.98, 0.64, 0.18),
    rot_z_deg=-10,
    colors={
        "Mat_Skin": "#F4C5A2",
        "Mat_Hair": "#E8BF52",
        "Mat_Eyes": "#151722",
        "Mat_RedShirt": "#9262F5",
        "Mat_WhiteShirt": "#F8FAFC",
        "Mat_Pants": "#612947",
        "Mat_PantCuffs": "#7D375C",
        "Mat_Shoes": "#F1F5F9",
    },
    pose_dict={
        "Hips": (0, -8, 2),
        "Spine": (-3, -4, -2),
        "Chest": (-5, -4, -2),
        "Neck": (0, 2, 2),
        "Head": (2, 7, -6),
        # BOTH arms raised joyfully in a cute yay pose (distinct from Ananya!)
        "Shoulder.L": (0, 0, 6),
        "UpperArm.L": (-24, 0, -150),
        "Forearm.L": (-18, 0, -18),
        "Shoulder.R": (0, 0, -6),
        "UpperArm.R": (-20, 0, 144),
        "Forearm.R": (-18, 0, 18),
        # Playful hop with left knee bent
        "UpperLeg.L": (-28, 0, -5),
        "LowerLeg.L": (46, 0, 0),
        "UpperLeg.R": (-4, 0, 4),
        "LowerLeg.R": (6, 0, 0),
    },
    scale=0.98,
    skip_freestyle_col=skip_col,
)

# 5. VIKRAM (Far-right, Pixacity Orange overshirt, auburn hair — relaxed left, right chest-level fist pump!)
add_character(
    BOY_BLEND, "Boy_1_Rig", "Vikram",
    loc=(1.92, -0.18, 0.00),
    rot_z_deg=-14,
    colors={
        "Mat_Skin": "#E8A478",
        "Mat_Hair": "#8F4120",
        "Mat_Eyes": "#151722",
        "Mat_RedShirt": "#FF7A21",
        "Mat_WhiteShirt": "#F8FAFC",
        "Mat_Pants": "#588A5E",
        "Mat_PantCuffs": "#6DA374",
        "Mat_Shoes": "#F1F5F9",
    },
    pose_dict={
        "Hips": (0, -6, -2),
        "Spine": (-3, -4, 2),
        "Chest": (-5, -6, 2),
        "Neck": (2, 2, -1),
        "Head": (4, 6, 3),
        # Right arm (inner viewer left): energetic bent fist-pump at chest level!
        "Shoulder.R": (0, 0, -4),
        "UpperArm.R": (-26, 0, 32),
        "Forearm.R": (-92, 0, -8),
        "Hand.R": (-12, 0, 0),
        # Left arm (outer viewer right): upbeat high pump curved inward
        "Shoulder.L": (0, 0, 6),
        "UpperArm.L": (-20, 0, -152),
        "Forearm.L": (-16, 0, -16),
        "Hand.L": (-6, 0, 0),
        # Confident playful stance
        "UpperLeg.L": (-14, 0, -4),
        "LowerLeg.L": (20, 0, 0),
        "UpperLeg.R": (10, 0, 4),
        "LowerLeg.R": (10, 0, 0),
    },
    scale=1.0,
    skip_freestyle_col=skip_col,
)

# -------------------------------------------------------------------------
# RENDER 1: Wide 16:9 Hero Shot (balloons + cast + tiles cleanly framed)
# -------------------------------------------------------------------------
cam_hero = add_cam("Cam_Hero_16x9", loc=(0.0, -8.55, 1.55), target=(0.0, 0.25, 0.68), lens=38.0)
scene.camera = cam_hero
out_hero = os.path.join(OUT_DIR, "diorama_hero_16x9.png")
configure_render(scene, out_hero, w=1920, h=1080, samples=48)
print("RENDERING diorama_hero_16x9.png...")
bpy.ops.render.render(write_still=True)
print("DONE diorama_hero_16x9.png")

# -------------------------------------------------------------------------
# RENDER 2: Tight Self-Contained Island Shot for LinkedIn Banners (full margins!)
# -------------------------------------------------------------------------
cam_li = add_cam("Cam_LinkedIn", loc=(0.0, -7.85, 1.58), target=(0.0, 0.25, 0.92), lens=38.0)
scene.camera = cam_li
out_li = os.path.join(OUT_DIR, "diorama_linkedin.png")
configure_render(scene, out_li, w=1400, h=900, samples=48)
print("RENDERING diorama_linkedin.png...")
bpy.ops.render.render(write_still=True)
print("DONE diorama_linkedin.png")
