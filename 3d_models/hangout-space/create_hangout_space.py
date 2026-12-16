"""
Procedural Low-Poly 3D Hangout Space Generator for Pixacity (Blender 4.0.2)
Spacious 20.0 m x 15.0 m Layout (Comfortable for 15+ Avatars & Proximity Chat)

Zones:
  - 01_Architecture: 20x15m loft & balcony, 5m ceiling with wood rafters, 8m-wide open glass doors
  - 02_Stage_And_Screen: Raised stage deck, 5.33x3.00m Screen_Display (clean 0-1 UVs),
    acoustic wood slats, tower speakers, credenza, podium, neon sign, floating shelves
  - 03_Main_Lounge: Large woven rug, wide U-shaped teal sectional sofa, wide coffee table,
    beanbags, low knit floor poufs
  - 04_Cafe_Bar: NW Cafe/Boba bar, mint mini-fridge, espresso machine, barstools & pendants;
    SW Carrom Lounge with elevated Carrom table, wooden board, coins, striker & pendant lamp
  - 05_Games_And_Music: NE Games_Space_Portal archway + neon gamepad; Games Zone with
    elevated Snakes & Ladders table (10x10 board, 3D snakes, ladders, pawns, dice), Vinyl console & Dual Arcades
  - 06_Balcony_Lounge: Cedar sunset deck, glass/wood railings, Edison string lights,
    West L-bench pod, 4-stool railing viewpoint bar, East fire-bowl & 3 lounge chairs

Usage:
  blender --background --python create_hangout_space.py
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Vector


# ---------------------------------------------------------------------------
# Color & Material Helpers (Blender 4.0+ compatible)
# ---------------------------------------------------------------------------
def srgb_to_linear(c: float) -> float:
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def rgba_from_srgb(r: int, g: int, b: int, a: float = 1.0):
    return (
        srgb_to_linear(r / 255.0),
        srgb_to_linear(g / 255.0),
        srgb_to_linear(b / 255.0),
        a,
    )


def set_bsdf_input(bsdf, names, value):
    for name in names:
        if name in bsdf.inputs:
            bsdf.inputs[name].default_value = value
            return


def create_matte_material(name: str, r: int, g: int, b: int, roughness: float = 0.88, specular: float = 0.12):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    color = rgba_from_srgb(r, g, b)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = roughness
        set_bsdf_input(bsdf, ("Specular IOR Level", "Specular"), specular)
    mat.diffuse_color = color
    return mat


def create_metal_material(name: str, r: int, g: int, b: int, metallic: float = 0.85, roughness: float = 0.35):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    color = rgba_from_srgb(r, g, b)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    mat.diffuse_color = color
    return mat


def create_emissive_material(name: str, r: int, g: int, b: int, strength: float = 2.4, base_factor: float = 0.85):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    color = rgba_from_srgb(r, g, b)
    base_col = rgba_from_srgb(int(r * base_factor), int(g * base_factor), int(b * base_factor))
    if bsdf:
        bsdf.inputs["Base Color"].default_value = base_col
        bsdf.inputs["Roughness"].default_value = 0.35
        set_bsdf_input(bsdf, ("Emission Color", "Emission"), color)
        set_bsdf_input(bsdf, ("Emission Strength",), strength)
    mat.diffuse_color = color
    return mat


def create_glass_material(name: str, r: int = 110, g: int = 155, b: int = 185, alpha: float = 0.045):
    """Ultra-clear thin architectural glass that avoids milky haze in Cycles and Three.js."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    color = rgba_from_srgb(r, g, b, alpha)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba_from_srgb(r, g, b, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.04
        set_bsdf_input(bsdf, ("Alpha",), alpha)
        set_bsdf_input(bsdf, ("Specular IOR Level", "Specular"), 0.85)
    mat.diffuse_color = color
    if hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    if hasattr(mat, "shadow_method"):
        mat.shadow_method = "NONE"
    return mat


def create_screen_placeholder_material(name: str):
    """Rich twilight-sunset & wave graphic for Screen_Display (preserves exact [0,1] UVs)."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sep_xyz = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    wave = nt.nodes.new("ShaderNodeTexWave")
    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"

    nt.links.new(tex_coord.outputs["UV"], sep_xyz.inputs["Vector"])
    comb = nt.nodes.new("ShaderNodeMath")
    comb.operation = "MULTIPLY_ADD"
    comb.inputs[1].default_value = 0.25
    nt.links.new(sep_xyz.outputs["X"], comb.inputs[0])
    nt.links.new(sep_xyz.outputs["Y"], comb.inputs[2])

    ramp.color_ramp.elements[0].position = 0.08
    ramp.color_ramp.elements[0].color = rgba_from_srgb(26, 24, 68)
    e1 = ramp.color_ramp.elements.new(0.45)
    e1.color = rgba_from_srgb(122, 46, 118)
    e2 = ramp.color_ramp.elements.new(0.78)
    e2.color = rgba_from_srgb(218, 92, 84)
    ramp.color_ramp.elements[1].position = 1.05
    ramp.color_ramp.elements[1].color = rgba_from_srgb(244, 174, 78)
    nt.links.new(comb.outputs["Value"], ramp.inputs["Fac"])

    wave.wave_type = "BANDS"
    wave.bands_direction = "DIAGONAL"
    wave.inputs["Scale"].default_value = 1.8
    wave.inputs["Distortion"].default_value = 1.6
    nt.links.new(tex_coord.outputs["UV"], wave.inputs["Vector"])

    mix_col.inputs["Factor"].default_value = 0.10
    nt.links.new(ramp.outputs["Color"], mix_col.inputs[6])
    nt.links.new(wave.outputs["Color"], mix_col.inputs[7])

    bsdf.inputs["Roughness"].default_value = 0.22
    nt.links.new(mix_col.outputs[2], bsdf.inputs["Base Color"])
    if "Emission Color" in bsdf.inputs:
        nt.links.new(mix_col.outputs[2], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.05
    nt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])
    mat.diffuse_color = rgba_from_srgb(168, 64, 108)
    return mat


# ---------------------------------------------------------------------------
# Scene & Mesh Construction Helpers
# ---------------------------------------------------------------------------
def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for coll in list(bpy.data.collections):
        bpy.data.collections.remove(coll)
    for block_list in (
        bpy.data.meshes,
        bpy.data.armatures,
        bpy.data.actions,
        bpy.data.materials,
        bpy.data.lights,
        bpy.data.cameras,
        bpy.data.images,
    ):
        for block in list(block_list):
            block_list.remove(block)


def make_collection(name, parent=None):
    coll = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(coll)
    else:
        parent.children.link(coll)
    return coll


def link_to_collection(obj, collection):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    collection.objects.link(obj)


def finalize_mesh(obj, material=None, collection=None, cast_shadow=True):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = False
    bm.to_mesh(mesh)
    bm.free()

    if material is not None:
        obj.data.materials.clear()
        if isinstance(material, (list, tuple)):
            for m in material:
                obj.data.materials.append(m)
        else:
            obj.data.materials.append(material)

    obj.visible_shadow = cast_shadow
    if collection is not None:
        link_to_collection(obj, collection)
    return obj


def add_pydata_mesh(name, verts, faces, material=None, collection=None, loc=(0, 0, 0), rot=(0, 0, 0), cast_shadow=True):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    return finalize_mesh(obj, material=material, collection=collection, cast_shadow=cast_shadow)


def add_box(name, size, center, material, collection, rot=(0, 0, 0), bevel=0.0, cast_shadow=True):
    sx, sy, sz = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = False
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    obj.rotation_euler = rot
    return finalize_mesh(obj, material=material, collection=collection, cast_shadow=cast_shadow)


def add_box_bounds(name, x0, x1, y0, y1, z0, z1, material, collection, bevel=0.0, cast_shadow=True):
    size = (x1 - x0, y1 - y0, z1 - z0)
    center = ((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5)
    return add_box(name, size, center, material, collection, bevel=bevel, cast_shadow=cast_shadow)


def add_merged_boxes(name, box_specs, material, collection, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, cast_shadow=True):
    bm = bmesh.new()
    for center, size in box_specs:
        sx, sy, sz = size
        cx, cy, cz = center
        ret = bmesh.ops.create_cube(bm, size=1.0)
        verts = ret["verts"]
        bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=verts)
        bmesh.ops.translate(bm, vec=(cx, cy, cz), verts=verts)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = False
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    return finalize_mesh(obj, material=material, collection=collection, cast_shadow=cast_shadow)


def add_merged_quads(name, quad_specs, material, collection, loc=(0, 0, 0), rot=(0, 0, 0), cast_shadow=False):
    """Build flat front-facing (-Y) pixel quads in 1 mesh (2 tris per rect, guaranteed -Y normal)."""
    bm = bmesh.new()
    for center, size in quad_specs:
        cx, cy, cz = center
        sx, _, sz = size
        hx, hz = sx * 0.5, sz * 0.5
        v0 = bm.verts.new((cx - hx, cy, cz - hz))
        v1 = bm.verts.new((cx + hx, cy, cz - hz))
        v2 = bm.verts.new((cx + hx, cy, cz + hz))
        v3 = bm.verts.new((cx - hx, cy, cz + hz))
        f = bm.faces.new((v0, v1, v2, v3))
        f.smooth = False
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    if material is not None:
        obj.data.materials.append(material)
    obj.visible_shadow = cast_shadow
    if collection is not None:
        link_to_collection(obj, collection)
    return obj


def add_flat_ring(name, inner_r, outer_r, z0, z1, segments, center_xy, material, collection, start_angle=0.0, end_angle=2.0 * math.pi, cast_shadow=False):
    """Low-poly flush floor ring decal (top surface + subtle edge bevel, omitting hidden bottom)."""
    bm = bmesh.new()
    cx, cy = center_xy
    is_closed = abs((end_angle - start_angle) - 2.0 * math.pi) < 1e-4
    n_steps = segments if is_closed else segments + 1

    top_in, top_out = [], []
    for i in range(n_steps):
        t = i / segments
        ang = start_angle + t * (end_angle - start_angle)
        ca, sa = math.cos(ang), math.sin(ang)
        top_in.append(bm.verts.new((cx + inner_r * ca, cy + inner_r * sa, z1)))
        top_out.append(bm.verts.new((cx + outer_r * ca, cy + outer_r * sa, z1)))

    for i in range(segments):
        j = (i + 1) % segments if is_closed else i + 1
        f = bm.faces.new((top_in[i], top_out[i], top_out[j], top_in[j]))
        f.smooth = False

    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    if material is not None:
        obj.data.materials.append(material)
    obj.visible_shadow = cast_shadow
    if collection is not None:
        link_to_collection(obj, collection)
    return obj


def add_cylinder(name, radius1, radius2, depth, segments, center, material, collection, rot=(0, 0, 0), cap_ends=True, cast_shadow=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap_ends, cap_tris=False, segments=segments, radius1=radius1, radius2=radius2, depth=depth)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = False
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    obj.rotation_euler = rot
    return finalize_mesh(obj, material=material, collection=collection, cast_shadow=cast_shadow)


def add_icosphere(name, radius, subdivisions, center, scale, material, collection, rot=(0, 0, 0), cast_shadow=True):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = False
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    obj.rotation_euler = rot
    return finalize_mesh(obj, material=material, collection=collection, cast_shadow=cast_shadow)


def add_cushion(name, size, center, material, collection, rot=(0, 0, 0), bevel=0.035):
    return add_box(name, size, center, material, collection, rot=rot, bevel=bevel)


def add_potted_plant(name_prefix, base_xy, scale, pot_mat, soil_mat, leaf_mat, collection, style="monstera"):
    if len(base_xy) == 2:
        bx, by, bz = base_xy[0], base_xy[1], 0.0
    else:
        bx, by, bz = base_xy
    s = scale

    pot_h = 0.42 * s
    add_cylinder(f"{name_prefix}_Pot", 0.17 * s, 0.23 * s, pot_h, 8, (bx, by, bz + pot_h * 0.5), pot_mat, collection)
    add_cylinder(f"{name_prefix}_PotRim", 0.24 * s, 0.245 * s, 0.06 * s, 8, (bx, by, bz + pot_h - 0.02 * s), pot_mat, collection)
    add_cylinder(f"{name_prefix}_Soil", 0.20 * s, 0.20 * s, 0.03 * s, 8, (bx, by, bz + pot_h - 0.04 * s), soil_mat, collection)

    rng = random.Random(hash(name_prefix) & 0xFFFFFFFF)
    n_leaves = 9 if style == "monstera" else 11
    for i in range(n_leaves):
        ang = (2.0 * math.pi * i) / n_leaves + rng.uniform(-0.18, 0.18)
        tier = i % 3
        stem_h = (0.34 + 0.16 * tier) * s
        tilt = math.radians(24 + 14 * (2 - tier) + rng.uniform(-4, 4))
        dx, dy = math.cos(ang), math.sin(ang)

        sx = bx + dx * 0.07 * s
        sy = by + dy * 0.07 * s
        sz = bz + pot_h + stem_h * 0.42
        add_cylinder(
            f"{name_prefix}_Stem_{i}", 0.016 * s, 0.011 * s, stem_h, 5,
            (sx, sy, sz), leaf_mat, collection, rot=(dy * tilt, -dx * tilt, ang),
        )

        lx = bx + dx * (0.14 + 0.18 * math.sin(tilt)) * s
        ly = by + dy * (0.14 + 0.18 * math.sin(tilt)) * s
        lz = bz + pot_h + stem_h * math.cos(tilt * 0.65) + 0.06 * s
        leaf_len = (0.28 + 0.04 * (tier % 2)) * s
        leaf_w = (0.18 if style == "monstera" else 0.09) * s
        verts = [
            (0.0, 0.0, 0.0),
            (leaf_len * 0.45, leaf_w * 0.5, 0.03 * s),
            (leaf_len, 0.0, -0.05 * s),
            (leaf_len * 0.45, -leaf_w * 0.5, 0.03 * s),
            (leaf_len * 0.48, 0.0, 0.05 * s),
        ]
        faces = [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (0, 3, 2, 1)]
        pitch = math.radians(18 + 10 * (2 - tier))
        add_pydata_mesh(
            f"{name_prefix}_Leaf_{i}", verts, faces, material=leaf_mat, collection=collection,
            loc=(lx, ly, lz), rot=(0.0, pitch, ang),
        )


def add_string_light_strand(name_prefix, p0, p1, sag, num_bulbs, wire_mat, bulb_mat, collection):
    p0, p1 = Vector(p0), Vector(p1)
    segs = max(10, num_bulbs * 2)
    pts = []
    for i in range(segs + 1):
        t = i / segs
        pos = p0.lerp(p1, t)
        pos.z -= sag * 4.0 * t * (1.0 - t)
        pts.append(pos)

    for i in range(segs):
        a, b = pts[i], pts[i + 1]
        diff = b - a
        if diff.length < 1e-4:
            continue
        add_cylinder(
            f"{name_prefix}_Wire_{i}", 0.008, 0.008, diff.length + 0.005, 5,
            (a + b) * 0.5, wire_mat, collection, rot=diff.to_track_quat("Z", "Y").to_euler(), cast_shadow=False,
        )

    for b_idx in range(1, num_bulbs + 1):
        t = b_idx / (num_bulbs + 1)
        pos = p0.lerp(p1, t)
        pos.z -= sag * 4.0 * t * (1.0 - t)
        add_cylinder(f"{name_prefix}_Socket_{b_idx}", 0.015, 0.015, 0.032, 6, (pos.x, pos.y, pos.z - 0.016), wire_mat, collection, cast_shadow=False)
        add_icosphere(f"{name_prefix}_Bulb_{b_idx}", 0.040, 1, (pos.x, pos.y, pos.z - 0.062), (0.88, 0.88, 1.15), bulb_mat, collection, cast_shadow=False)


# ---------------------------------------------------------------------------
# Material Palette (Golden-Hour Cozy Loft)
# ---------------------------------------------------------------------------
def build_materials():
    return {
        "floor_loft": create_matte_material("Mat_Floor_WarmOak", 158, 112, 74, roughness=0.78, specular=0.18),
        "floor_loft_alt": create_matte_material("Mat_Floor_WarmOak_Alt", 145, 102, 66, roughness=0.80, specular=0.16),
        "floor_balcony": create_matte_material("Mat_Balcony_Cedar", 124, 79, 48, roughness=0.84, specular=0.12),
        "floor_balcony_alt": create_matte_material("Mat_Balcony_Cedar_Alt", 112, 70, 42, roughness=0.86, specular=0.12),
        "wall_plaster": create_matte_material("Mat_Wall_WarmPlaster", 232, 222, 208, roughness=0.92, specular=0.06),
        "wall_accent": create_matte_material("Mat_Wall_SageSlate", 64, 76, 86, roughness=0.90, specular=0.08),
        "ceiling": create_matte_material("Mat_Ceiling_Cream", 224, 214, 200, roughness=0.94, specular=0.05),
        "wood_rafter": create_matte_material("Mat_Wood_Rafter", 108, 70, 44, roughness=0.84, specular=0.12),
        "wood_walnut": create_matte_material("Mat_Wood_Walnut", 86, 54, 35, roughness=0.80, specular=0.15),
        "wood_slat": create_matte_material("Mat_Wood_Slat", 174, 122, 78, roughness=0.82, specular=0.14),
        "wood_cue": create_matte_material("Mat_Wood_Cue", 214, 178, 124, roughness=0.72, specular=0.18),
        "metal_dark": create_metal_material("Mat_Metal_Charcoal", 36, 38, 44, metallic=0.82, roughness=0.38),
        "metal_brass": create_metal_material("Mat_Metal_Brass", 214, 174, 96, metallic=0.88, roughness=0.28),
        "metal_chrome": create_metal_material("Mat_Metal_Chrome", 205, 210, 216, metallic=0.92, roughness=0.22),
        "glass": create_glass_material("Mat_Window_Glass", 110, 155, 185, alpha=0.045),
        "wire_dark": create_matte_material("Mat_Wire_Dark", 28, 28, 32, roughness=0.85, specular=0.10),

        "stage_deck": create_matte_material("Mat_Stage_Deck", 116, 76, 49, roughness=0.80, specular=0.14),
        "screen_bezel": create_matte_material("Mat_Screen_Bezel", 26, 27, 32, roughness=0.65, specular=0.20),
        "screen_display": create_screen_placeholder_material("Mat_Screen_Display"),
        "speaker_body": create_matte_material("Mat_Speaker_Body", 38, 40, 46, roughness=0.78, specular=0.16),
        "speaker_cone": create_matte_material("Mat_Speaker_Cone", 22, 23, 27, roughness=0.65, specular=0.22),

        "sofa_teal": create_matte_material("Mat_Sofa_Teal", 46, 124, 130, roughness=0.92, specular=0.06),
        "sofa_base": create_matte_material("Mat_Sofa_Base", 38, 96, 102, roughness=0.92, specular=0.06),
        "cushion_cream": create_matte_material("Mat_Cushion_Cream", 236, 224, 204, roughness=0.92, specular=0.06),
        "cushion_mustard": create_matte_material("Mat_Cushion_Mustard", 224, 166, 56, roughness=0.90, specular=0.06),
        "cushion_coral": create_matte_material("Mat_Cushion_Coral", 214, 94, 78, roughness=0.90, specular=0.06),
        "cushion_terracotta": create_matte_material("Mat_Terracotta", 194, 92, 64, roughness=0.88, specular=0.08),
        "pouf_sage": create_matte_material("Mat_Pouf_Sage", 122, 152, 126, roughness=0.92, specular=0.05),
        "pouf_rose": create_matte_material("Mat_Pouf_Rose", 198, 132, 136, roughness=0.92, specular=0.05),
        "rug_cream": create_matte_material("Mat_Rug_Cream", 228, 214, 194, roughness=0.96, specular=0.04),
        "rug_indigo": create_matte_material("Mat_Rug_Indigo", 54, 62, 106, roughness=0.95, specular=0.04),

        "counter_cream": create_matte_material("Mat_Counter_Cream", 238, 230, 216, roughness=0.72, specular=0.16),
        "fridge_mint": create_matte_material("Mat_Fridge_Mint", 136, 206, 186, roughness=0.55, specular=0.25),
        "cafe_tile": create_matte_material("Mat_Cafe_Tile", 216, 206, 192, roughness=0.85, specular=0.10),
        "ceramic_white": create_matte_material("Mat_Ceramic_White", 242, 238, 232, roughness=0.45, specular=0.28),
        "boba_pink": create_matte_material("Mat_Boba_Pink", 228, 146, 168, roughness=0.60, specular=0.20),
        "boba_matcha": create_matte_material("Mat_Boba_Matcha", 156, 196, 118, roughness=0.60, specular=0.20),
        "snack_gold": create_matte_material("Mat_Snack_Gold", 236, 192, 92, roughness=0.85, specular=0.08),
        "guitar_body": create_matte_material("Mat_Guitar_Amber", 186, 112, 46, roughness=0.62, specular=0.22),

        "pot_terracotta": create_matte_material("Mat_Pot_Terracotta", 188, 98, 66, roughness=0.88, specular=0.08),
        "pot_stone": create_matte_material("Mat_Pot_Stone", 168, 164, 158, roughness=0.88, specular=0.08),
        "soil": create_matte_material("Mat_Soil", 58, 42, 32, roughness=0.96, specular=0.02),
        "leaf_green": create_matte_material("Mat_Leaf_Green", 68, 134, 72, roughness=0.84, specular=0.10),
        "leaf_olive": create_matte_material("Mat_Leaf_Olive", 94, 148, 78, roughness=0.84, specular=0.10),

        "portal_indigo": create_matte_material("Mat_Portal_Indigo", 34, 32, 62, roughness=0.78, specular=0.15),
        "carrom_plywood": create_matte_material("Mat_Carrom_Plywood", 238, 212, 166, roughness=0.40, specular=0.22),
        "carrom_ink": create_matte_material("Mat_Carrom_Ink", 32, 28, 30, roughness=0.75, specular=0.10),
        "carrom_queen": create_matte_material("Mat_Carrom_Queen", 204, 34, 72, roughness=0.55, specular=0.20),
        "sl_tile_cream": create_matte_material("Mat_SL_Tile_Cream", 248, 240, 218, roughness=0.72, specular=0.12),
        "sl_tile_saffron": create_matte_material("Mat_SL_Tile_Saffron", 244, 192, 74, roughness=0.72, specular=0.12),
        "sl_tile_teal": create_matte_material("Mat_SL_Tile_Teal", 78, 178, 168, roughness=0.72, specular=0.12),
        "sl_tile_coral": create_matte_material("Mat_SL_Tile_Coral", 232, 108, 92, roughness=0.72, specular=0.12),
        "sl_snake_green": create_matte_material("Mat_SL_Snake_Green", 42, 148, 72, roughness=0.58, specular=0.18),
        "sl_snake_purple": create_matte_material("Mat_SL_Snake_Purple", 132, 62, 176, roughness=0.58, specular=0.18),
        "team_red": create_matte_material("Mat_Team_Red", 206, 58, 56, roughness=0.76, specular=0.15),
        "team_blue": create_matte_material("Mat_Team_Blue", 54, 114, 208, roughness=0.76, specular=0.15),
        "arcade_purple": create_matte_material("Mat_Arcade_Purple", 74, 52, 132, roughness=0.72, specular=0.18),
        "arcade_coral": create_matte_material("Mat_Arcade_Coral", 186, 68, 74, roughness=0.72, specular=0.18),
        "vinyl_black": create_matte_material("Mat_Vinyl_Black", 20, 20, 24, roughness=0.45, specular=0.30),
        "book_blue": create_matte_material("Mat_Book_Blue", 68, 118, 178, roughness=0.86, specular=0.08),
        "book_coral": create_matte_material("Mat_Book_Coral", 214, 96, 82, roughness=0.86, specular=0.08),
        "book_gold": create_matte_material("Mat_Book_Gold", 224, 178, 66, roughness=0.86, specular=0.08),

        "emissive_warm": create_emissive_material("Mat_Emissive_Warm", 255, 186, 86, strength=4.0),
        "emissive_led_warm": create_emissive_material("Mat_Emissive_LED_Warm", 255, 168, 78, strength=2.4),
        "emissive_coral": create_emissive_material("Mat_Emissive_Coral", 242, 68, 92, strength=2.2),
        "emissive_cyan": create_emissive_material("Mat_Emissive_Cyan", 38, 210, 245, strength=2.2),
        "emissive_violet": create_emissive_material("Mat_Emissive_Violet", 148, 64, 245, strength=2.2),
        "emissive_fire": create_emissive_material("Mat_Emissive_Fire", 255, 108, 24, strength=5.0),
        "emissive_portal": create_emissive_material("Mat_Emissive_Portal", 58, 78, 215, strength=1.25),
    }


# ---------------------------------------------------------------------------
# Zone 1: Spacious 20 m x 15 m Architecture
# ---------------------------------------------------------------------------
def build_architecture(mats, coll):
    # Structural floor slab under entire 20m x 15m footprint
    add_box_bounds("Slab_Foundation", -10.24, 10.24, -7.74, 7.74, -0.26, -0.004, mats["metal_dark"], coll)

    # Loft planked warm oak floor (X: -10.0 .. +10.0, Y: -2.8 .. +7.5)
    num_planks_x = 20
    plank_w = 20.0 / num_planks_x
    for i in range(num_planks_x):
        x0 = -10.0 + i * plank_w + 0.004
        x1 = -10.0 + (i + 1) * plank_w - 0.004
        mat = mats["floor_loft"] if i % 2 == 0 else mats["floor_loft_alt"]
        add_box_bounds(f"Floor_LoftPlank_{i}", x0, x1, -2.8, 7.5, -0.015, 0.0, mat, coll)

    # Balcony cedar deck planks (X: -10.0 .. +10.0, Y: -7.5 .. -2.8)
    num_deck_y = 12
    deck_d = 4.7 / num_deck_y
    for j in range(num_deck_y):
        y0 = -7.5 + j * deck_d + 0.005
        y1 = -7.5 + (j + 1) * deck_d - 0.005
        mat = mats["floor_balcony"] if j % 2 == 0 else mats["floor_balcony_alt"]
        add_box_bounds(f"Floor_BalconyPlank_{j}", -10.0, 10.0, y0, y1, -0.015, 0.0, mat, coll)

    # Exterior Walls (outside [-10.0, +10.0] x [-2.8, +7.5])
    add_box_bounds("Wall_North", -10.24, 10.24, 7.50, 7.74, 0.0, 5.18, mats["wall_accent"], coll)
    add_box_bounds("Wall_West", -10.24, -10.00, -2.85, 7.50, 0.0, 5.18, mats["wall_plaster"], coll)
    add_box_bounds("Wall_East", 10.00, 10.24, -2.85, 7.50, 0.0, 5.18, mats["wall_plaster"], coll)

    # Baseboards
    add_box_bounds("Trim_Base_West", -10.00, -9.97, -2.75, 7.50, 0.0, 0.12, mats["wood_walnut"], coll)
    add_box_bounds("Trim_Base_East_S", 9.97, 10.00, -2.75, 3.60, 0.0, 0.12, mats["wood_walnut"], coll)
    add_box_bounds("Trim_Base_East_N", 9.97, 10.00, 6.00, 7.50, 0.0, 0.12, mats["wood_walnut"], coll)

    # Ceiling Slab & Exposed Wood Rafters (Z = 5.00 m)
    add_box_bounds("Ceiling_Slab", -10.24, 10.24, -2.88, 7.74, 5.00, 5.24, mats["ceiling"], coll)
    add_box_bounds("Ceiling_Overhang", -10.24, 10.24, -3.30, -2.88, 4.94, 5.24, mats["wood_rafter"], coll)

    for idx, y_beam in enumerate((-2.30, -0.45, 1.40, 3.25, 5.10, 6.95)):
        add_box_bounds(f"Ceiling_Beam_{idx}", -10.00, 10.00, y_beam - 0.09, y_beam + 0.09, 4.74, 5.00, mats["wood_rafter"], coll)

    # -----------------------------------------------------------------------
    # South Panoramic Glass Wall & Wide-Open 8m Sliding Doors (Y = -2.80)
    # -----------------------------------------------------------------------
    add_box_bounds("GlassWall_HeaderBeam", -10.0, 10.0, -2.87, -2.73, 3.45, 3.60, mats["metal_dark"], coll)
    add_box_bounds("GlassWall_TopTrack", -10.0, 10.0, -2.87, -2.73, 4.90, 5.00, mats["metal_dark"], coll)
    add_box_bounds("GlassWall_FloorTrack", -10.0, 10.0, -2.83, -2.77, 0.0, 0.025, mats["metal_dark"], coll)

    mullion_xs = (-9.95, -8.10, -6.20, -4.00, 4.00, 6.20, 8.10, 9.95)
    for idx, mx in enumerate(mullion_xs):
        add_box_bounds(f"GlassWall_Mullion_{idx}", mx - 0.05, mx + 0.05, -2.86, -2.74, 0.0, 4.92, mats["metal_dark"], coll)

    for idx, mx in enumerate((-2.00, 0.0, 2.00)):
        add_box_bounds(f"GlassWall_TransomMullion_{idx}", mx - 0.04, mx + 0.04, -2.85, -2.75, 3.60, 4.92, mats["metal_dark"], coll)

    fixed_panes = [
        ("GlassPane_LeftOuter_1", -9.90, -8.15, 0.03, 3.45),
        ("GlassPane_LeftOuter_2", -8.05, -6.25, 0.03, 3.45),
        ("GlassPane_RightOuter_1", 6.25, 8.05, 0.03, 3.45),
        ("GlassPane_RightOuter_2", 8.15, 9.90, 0.03, 3.45),
        ("GlassPane_Transom_L2", -9.90, -6.25, 3.60, 4.90),
        ("GlassPane_Transom_L1", -6.15, -4.05, 3.60, 4.90),
        ("GlassPane_Transom_C1", -3.95, -2.04, 3.60, 4.90),
        ("GlassPane_Transom_C2", -1.96, -0.04, 3.60, 4.90),
        ("GlassPane_Transom_C3", 0.04, 1.96, 3.60, 4.90),
        ("GlassPane_Transom_C4", 2.04, 3.95, 3.60, 4.90),
        ("GlassPane_Transom_R1", 4.05, 6.15, 3.60, 4.90),
        ("GlassPane_Transom_R2", 6.25, 9.90, 3.60, 4.90),
    ]
    for name, x0, x1, z0, z1 in fixed_panes:
        add_box_bounds(name, x0, x1, -2.81, -2.79, z0, z1, mats["glass"], coll, cast_shadow=False)

    # Retracted sliding glass doors parked at [-6.20, -4.00] and [+4.00, +6.20]
    for side, x0, x1 in (("Left", -6.15, -4.05), ("Right", 4.05, 6.15)):
        add_box_bounds(f"GlassPane_Sidelight_{side}", x0, x1, -2.83, -2.81, 0.03, 3.45, mats["glass"], coll, cast_shadow=False)
        add_box_bounds(f"SlidingDoor_FrameTop_{side}", x0, x1, -2.74, -2.69, 3.37, 3.44, mats["metal_dark"], coll)
        add_box_bounds(f"SlidingDoor_FrameBot_{side}", x0, x1, -2.74, -2.69, 0.03, 0.10, mats["metal_dark"], coll)
        add_box_bounds(f"SlidingDoor_FrameL_{side}", x0, x0 + 0.06, -2.74, -2.69, 0.10, 3.37, mats["metal_dark"], coll)
        add_box_bounds(f"SlidingDoor_FrameR_{side}", x1 - 0.06, x1, -2.74, -2.69, 0.10, 3.37, mats["metal_dark"], coll)
        add_box_bounds(f"SlidingDoor_Pane_{side}", x0 + 0.06, x1 - 0.06, -2.725, -2.705, 0.10, 3.37, mats["glass"], coll, cast_shadow=False)
        hx = x1 - 0.12 if side == "Left" else x0 + 0.12
        add_box_bounds(f"SlidingDoor_Handle_{side}", hx - 0.015, hx + 0.015, -2.69, -2.65, 1.00, 1.42, mats["metal_brass"], coll)


# ---------------------------------------------------------------------------
# Zone 2: Grand Stage & Screen (North Wall, Y = +7.5)
# ---------------------------------------------------------------------------
def build_screen_mesh(name, x0, x1, y, z0, z1, material, collection):
    """Builds the standalone 16:9 Screen_Display plane facing -Y with exact [0, 1] planar UVs."""
    verts = [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
    faces = [(0, 1, 2, 3)]
    mesh = bpy.data.meshes.new(name + "_Mesh")
    mesh.from_pydata(verts, [], faces)

    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for face in bm.faces:
        face.smooth = False
        face.normal_update()
        if face.normal.y > 0.0:
            face.normal_flip()
        for loop, uv in zip(face.loops, uvs):
            loop[uv_layer].uv = uv
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.clear()
    obj.data.materials.append(material)
    obj.visible_shadow = False
    link_to_collection(obj, collection)
    return obj


def build_stage_and_screen(mats, coll):
    # Stage deck (X: -4.80 .. +4.80, Y: 5.95 .. 7.49, Z: 0.0 .. 0.20)
    add_box_bounds("Stage_Deck", -4.80, 4.80, 5.95, 7.49, 0.0, 0.20, mats["stage_deck"], coll, bevel=0.015)
    add_box_bounds("Stage_Trim_Front", -4.80, 4.80, 5.93, 5.96, 0.15, 0.20, mats["wood_walnut"], coll)
    add_box_bounds("Stage_LED_UnderStrip", -4.72, 4.72, 5.935, 5.96, 0.02, 0.06, mats["emissive_led_warm"], coll, cast_shadow=False)

    # Acoustic wood slats (X: -5.40 .. +5.40)
    add_box_bounds("Stage_AcousticBacking", -5.45, 5.45, 7.46, 7.50, 0.20, 4.98, mats["screen_bezel"], coll)
    slat_x = -5.36
    slat_idx = 0
    while slat_x <= 5.36:
        add_box_bounds(f"Stage_WoodSlat_{slat_idx}", slat_x - 0.034, slat_x + 0.034, 7.41, 7.46, 0.20, 4.98, mats["wood_slat"], coll)
        slat_x += 0.13
        slat_idx += 1

    # Grand 16:9 Screen (5.33 m x 3.00 m: X in [-2.665, +2.665], Z in [1.50, 4.50])
    add_box_bounds("Screen_Halo_Left", -2.80, -2.74, 7.36, 7.39, 1.38, 4.62, mats["emissive_cyan"], coll, cast_shadow=False)
    add_box_bounds("Screen_Halo_Right", 2.74, 2.80, 7.36, 7.39, 1.38, 4.62, mats["emissive_coral"], coll, cast_shadow=False)
    add_box_bounds("Screen_Halo_Top", -2.80, 2.80, 7.36, 7.39, 4.57, 4.63, mats["emissive_led_warm"], coll, cast_shadow=False)
    add_box_bounds("Screen_Bezel", -2.76, 2.76, 7.272, 7.36, 1.41, 4.59, mats["screen_bezel"], coll, bevel=0.015)
    build_screen_mesh("Screen_Display", -2.665, 2.665, 7.265, 1.50, 4.50, mats["screen_display"], coll)

    # Wide Media Credenza (X: -2.55 .. +2.55, Y: 6.80 .. 7.34, Z: 0.20 .. 0.78)
    add_box_bounds("Credenza_Body", -2.55, 2.55, 6.80, 7.34, 0.32, 0.74, mats["wood_walnut"], coll, bevel=0.012)
    add_box_bounds("Credenza_Top", -2.58, 2.58, 6.78, 7.35, 0.74, 0.78, mats["wood_slat"], coll, bevel=0.008)
    for lx in (-2.40, -0.82, 0.82, 2.40):
        for ly in (6.86, 7.28):
            add_cylinder(f"Credenza_Leg_{lx:.1f}_{ly:.1f}", 0.026, 0.02, 0.12, 6, (lx, ly, 0.26), mats["metal_dark"], coll)
    add_box_bounds("Soundbar", -0.88, 0.88, 6.88, 7.02, 0.78, 0.87, mats["speaker_body"], coll, bevel=0.01)
    add_box_bounds("Soundbar_Glow", -0.35, 0.35, 6.875, 6.885, 0.81, 0.835, mats["emissive_cyan"], coll, cast_shadow=False)
    add_box_bounds("GameConsole", 1.35, 1.72, 6.90, 7.22, 0.78, 0.87, mats["ceramic_white"], coll, bevel=0.01)
    add_box_bounds("GameConsole_Core", 1.40, 1.67, 6.895, 7.225, 0.80, 0.85, mats["metal_dark"], coll)
    add_box("Credenza_Controller_1", (0.14, 0.09, 0.035), (1.10, 6.96, 0.798), mats["metal_dark"], coll, rot=(0, 0, 0.3), bevel=0.008)
    add_box("Credenza_Controller_2", (0.14, 0.09, 0.035), (1.94, 6.96, 0.798), mats["ceramic_white"], coll, rot=(0, 0, -0.4), bevel=0.008)
    add_cylinder("Credenza_LampBase", 0.09, 0.07, 0.06, 8, (-2.05, 7.05, 0.81), mats["metal_brass"], coll)
    add_icosphere("Credenza_LampOrb", 0.14, 1, (-2.05, 7.05, 0.94), (1, 1, 0.92), mats["emissive_warm"], coll, cast_shadow=False)

    # Tower Speakers (X = +-3.45, Y = 6.92)
    for side, sx in (("Left", -3.45), ("Right", 3.45)):
        add_box_bounds(f"Speaker_Cab_{side}", sx - 0.24, sx + 0.24, 6.70, 7.14, 0.20, 1.68, mats["speaker_body"], coll, bevel=0.018)
        add_box_bounds(f"Speaker_Plinth_{side}", sx - 0.26, sx + 0.26, 6.68, 7.16, 0.20, 0.26, mats["wood_walnut"], coll)
        for wz, wr in ((0.56, 0.14), (0.94, 0.14), (1.28, 0.10)):
            add_cylinder(f"Speaker_Driver_{side}_{wz:.1f}", wr, wr * 0.82, 0.04, 10, (sx, 6.695, wz), mats["speaker_cone"], coll, rot=(math.radians(90), 0, 0))
        add_cylinder(f"Speaker_TweeterRing_{side}", 0.06, 0.06, 0.025, 10, (sx, 6.692, 1.50), mats["metal_brass"], coll, rot=(math.radians(90), 0, 0))

    # Presenter Podium (X = +4.25, Y = 6.45)
    add_box_bounds("Podium_Base", 4.02, 4.48, 6.26, 6.64, 0.20, 0.26, mats["metal_dark"], coll)
    add_cylinder("Podium_Stem", 0.055, 0.055, 1.00, 8, (4.25, 6.45, 0.76), mats["metal_dark"], coll)
    add_box("Podium_Top", (0.58, 0.44, 0.045), (4.25, 6.42, 1.26), mats["wood_slat"], coll, rot=(math.radians(16), 0, math.radians(-18)), bevel=0.01)
    add_box("Podium_Laptop", (0.32, 0.22, 0.018), (4.24, 6.42, 1.295), mats["metal_chrome"], coll, rot=(math.radians(16), 0, math.radians(-18)))
    add_cylinder("Podium_MicArm", 0.009, 0.007, 0.28, 6, (4.10, 6.35, 1.40), mats["metal_dark"], coll, rot=(math.radians(22), math.radians(-15), 0))
    add_icosphere("Podium_MicHead", 0.026, 1, (4.06, 6.30, 1.52), (0.85, 0.85, 1.2), mats["metal_chrome"], coll)

    # Upper-Left North Wall: Stylized Neon Sign (X: -9.15 .. -6.25, Z: 2.95 .. 4.05)
    add_box_bounds("NeonSign_Backing", -9.15, -6.25, 7.44, 7.49, 2.95, 4.05, mats["screen_bezel"], coll, bevel=0.02)
    add_box_bounds("NeonSign_FrameTop", -9.08, -6.32, 7.42, 7.445, 3.96, 4.00, mats["emissive_coral"], coll, cast_shadow=False)
    add_box_bounds("NeonSign_FrameBot", -9.08, -6.32, 7.42, 7.445, 3.00, 3.04, mats["emissive_cyan"], coll, cast_shadow=False)
    add_box("NeonSign_Diamond", (0.34, 0.03, 0.34), (-8.42, 7.42, 3.50), mats["emissive_warm"], coll, rot=(0, math.radians(45), 0), cast_shadow=False)
    add_box("NeonSign_InnerDiamond", (0.16, 0.04, 0.16), (-8.42, 7.41, 3.50), mats["emissive_coral"], coll, rot=(0, math.radians(45), 0), cast_shadow=False)
    bar_heights = (0.42, 0.66, 0.48, 0.74, 0.38, 0.56)
    bar_mats = (mats["emissive_cyan"], mats["emissive_violet"], mats["emissive_coral"], mats["emissive_warm"], mats["emissive_cyan"], mats["emissive_violet"])
    for idx, (bh, bmat) in enumerate(zip(bar_heights, bar_mats)):
        bx = -7.85 + idx * 0.24
        add_box_bounds(f"NeonSign_Bar_{idx}", bx - 0.055, bx + 0.055, 7.415, 7.44, 3.50 - bh * 0.5, 3.50 + bh * 0.5, bmat, coll, cast_shadow=False)

    # Upper-Right North Wall: Floating Walnut Shelves (X: +6.05 .. +9.05)
    for s_idx, sz in enumerate((2.25, 3.10)):
        add_box_bounds(f"NorthShelf_{s_idx}", 6.05, 9.05, 7.16, 7.49, sz - 0.04, sz, mats["wood_walnut"], coll, bevel=0.008)
    book_specs = [
        (6.22, 0.06, 0.28, mats["book_coral"]),
        (6.29, 0.05, 0.25, mats["book_gold"]),
        (6.35, 0.065, 0.30, mats["book_blue"]),
        (6.42, 0.05, 0.24, mats["cushion_cream"]),
    ]
    for idx, (bx, bw, bh, bmat) in enumerate(book_specs):
        add_box_bounds(f"ShelfBook_{idx}", bx, bx + bw, 7.22, 7.44, 2.25, 2.25 + bh, bmat, coll)
    add_box("ShelfVinyl_1", (0.30, 0.03, 0.30), (7.35, 7.36, 2.40), mats["emissive_coral"], coll, rot=(math.radians(-10), 0, 0))
    add_box("ShelfVinyl_2", (0.30, 0.03, 0.30), (7.60, 7.39, 2.40), mats["book_blue"], coll, rot=(math.radians(-8), 0, 0))
    add_potted_plant("NorthShelfPlant", (8.65, 7.32, 2.25), 0.46, mats["pot_terracotta"], mats["soil"], mats["leaf_green"], coll, style="succulent")
    add_box("UpperShelfFrame_1", (0.34, 0.03, 0.38), (6.55, 7.41, 3.29), mats["cushion_mustard"], coll, rot=(math.radians(-8), 0, 0))
    add_box("UpperShelfFrame_2", (0.30, 0.03, 0.34), (7.05, 7.41, 3.27), mats["sofa_teal"], coll, rot=(math.radians(-8), 0, 0))
    add_cylinder("UpperShelfTrophy", 0.07, 0.10, 0.24, 8, (8.25, 7.32, 3.22), mats["metal_brass"], coll)


# ---------------------------------------------------------------------------
# Zone 3: Spacious Viewing Lounge
# ---------------------------------------------------------------------------
def build_main_lounge(mats, coll):
    # Large woven geometric rug (X: -4.65 .. +4.65, Y: 0.00 .. +5.15)
    add_box_bounds("Lounge_Rug_Base", -4.65, 4.65, 0.00, 5.15, 0.001, 0.014, mats["rug_cream"], coll)
    add_box_bounds("Lounge_Rug_BorderN", -4.45, 4.45, 4.82, 5.04, 0.002, 0.017, mats["cushion_terracotta"], coll)
    add_box_bounds("Lounge_Rug_BorderS", -4.45, 4.45, 0.12, 0.34, 0.002, 0.017, mats["cushion_terracotta"], coll)
    add_box_bounds("Lounge_Rug_Stripe", -3.15, 3.15, 2.15, 2.75, 0.002, 0.016, mats["sofa_teal"], coll)

    # Wide U-Shaped Teal Sectional Sofa (X: -3.30 .. +3.30, Y: 0.95 .. 3.25)
    add_box_bounds("Sofa_BaseBack", -3.38, 3.38, 0.96, 1.94, 0.06, 0.18, mats["sofa_base"], coll)
    add_box_bounds("Sofa_BaseLeft", -3.38, -2.35, 1.94, 3.24, 0.06, 0.18, mats["sofa_base"], coll)
    add_box_bounds("Sofa_BaseRight", 2.35, 3.38, 1.94, 3.24, 0.06, 0.18, mats["sofa_base"], coll)
    for lx in (-3.28, -2.20, -0.75, 0.75, 2.20, 3.28):
        for ly in (1.04, 1.86):
            add_cylinder(f"Sofa_Leg_{lx:.1f}_{ly:.1f}", 0.026, 0.018, 0.06, 6, (lx, ly, 0.03), mats["wood_walnut"], coll)
    for lx in (-3.28, -2.42, 2.42, 3.28):
        add_cylinder(f"Sofa_LegWing_{lx:.1f}", 0.026, 0.018, 0.06, 6, (lx, 3.16, 0.03), mats["wood_walnut"], coll)

    # 8 generous seat cushions across back (each ~0.79 m wide)
    for idx in range(8):
        x0 = -3.30 + idx * 0.828
        add_box_bounds(f"Sofa_SeatBack_{idx}", x0, x0 + 0.79, 1.20, 1.95, 0.18, 0.44, mats["sofa_teal"], coll, bevel=0.035)
    add_box_bounds("Sofa_SeatLeftWing", -3.30, -2.35, 1.96, 3.24, 0.18, 0.44, mats["sofa_teal"], coll, bevel=0.035)
    add_box_bounds("Sofa_SeatRightWing", 2.35, 3.30, 1.96, 3.24, 0.18, 0.44, mats["sofa_teal"], coll, bevel=0.035)

    add_box_bounds("Sofa_Backrest", -3.38, 3.38, 0.94, 1.22, 0.18, 0.88, mats["sofa_teal"], coll, bevel=0.04)
    add_box_bounds("Sofa_ArmLeft", -3.56, -3.28, 0.94, 3.26, 0.18, 0.66, mats["sofa_teal"], coll, bevel=0.035)
    add_box_bounds("Sofa_ArmRight", 3.28, 3.56, 0.94, 3.26, 0.18, 0.66, mats["sofa_teal"], coll, bevel=0.035)

    pillows = [
        ("Pillow_1", (-2.88, 1.34, 0.58), (0.40, 0.16, 0.35), (math.radians(16), 0, math.radians(15)), mats["cushion_mustard"]),
        ("Pillow_2", (-1.65, 1.32, 0.58), (0.40, 0.16, 0.35), (math.radians(15), 0, math.radians(-6)), mats["cushion_cream"]),
        ("Pillow_3", (-0.40, 1.32, 0.58), (0.42, 0.16, 0.36), (math.radians(15), 0, math.radians(4)), mats["cushion_coral"]),
        ("Pillow_4", (0.85, 1.32, 0.58), (0.40, 0.16, 0.35), (math.radians(15), 0, math.radians(-5)), mats["cushion_cream"]),
        ("Pillow_5", (2.05, 1.32, 0.58), (0.40, 0.16, 0.35), (math.radians(15), 0, math.radians(10)), mats["cushion_coral"]),
        ("Pillow_6", (2.92, 1.34, 0.58), (0.40, 0.16, 0.35), (math.radians(16), 0, math.radians(-18)), mats["cushion_mustard"]),
        ("Pillow_7", (-3.10, 2.65, 0.58), (0.16, 0.40, 0.34), (0, math.radians(-16), math.radians(6)), mats["cushion_coral"]),
        ("Pillow_8", (3.10, 2.65, 0.58), (0.16, 0.40, 0.34), (0, math.radians(16), math.radians(-6)), mats["cushion_cream"]),
    ]
    for name, loc, size, rot, pmat in pillows:
        add_cushion(name, size, loc, pmat, coll, rot=rot, bevel=0.03)

    # Wide Coffee Table (X: -1.25 .. +1.25, Y: 2.65 .. 3.55, Z: 0.0 .. 0.38)
    add_box_bounds("CoffeeTable_Top", -1.25, 1.25, 2.65, 3.55, 0.32, 0.38, mats["wood_slat"], coll, bevel=0.015)
    add_box_bounds("CoffeeTable_Shelf", -1.06, 1.06, 2.75, 3.45, 0.14, 0.17, mats["wood_walnut"], coll)
    for lx in (-1.10, 1.10):
        for ly in (2.75, 3.45):
            add_cylinder(f"CoffeeTable_Leg_{lx:.1f}_{ly:.1f}", 0.028, 0.022, 0.32, 6, (lx, ly, 0.16), mats["metal_dark"], coll)
    add_cylinder("CoffeeTable_Bowl", 0.12, 0.18, 0.11, 8, (0.0, 3.10, 0.435), mats["cushion_coral"], coll)
    add_icosphere("CoffeeTable_Popcorn", 0.13, 1, (0.0, 3.10, 0.49), (1.0, 1.0, 0.65), mats["snack_gold"], coll)
    add_cylinder("CoffeeTable_Coaster1", 0.065, 0.065, 0.012, 6, (-0.68, 2.95, 0.386), mats["wood_walnut"], coll)
    add_cylinder("CoffeeTable_Mug1", 0.042, 0.046, 0.095, 8, (-0.68, 2.95, 0.44), mats["ceramic_white"], coll)
    add_cylinder("CoffeeTable_Coaster2", 0.065, 0.065, 0.012, 6, (0.68, 3.05, 0.386), mats["wood_walnut"], coll)
    add_cylinder("CoffeeTable_Mug2", 0.042, 0.046, 0.095, 8, (0.68, 3.05, 0.44), mats["fridge_mint"], coll)
    add_box("CoffeeTable_Controller", (0.15, 0.095, 0.032), (-0.52, 3.28, 0.396), mats["metal_dark"], coll, rot=(0, 0, -0.35), bevel=0.008)

    # 2 Smooth Oversized Beanbags angled toward Screen_Display
    for side, bx, by, rot_z, bmat in (
        ("Left", -4.15, 4.25, math.radians(-28), mats["cushion_terracotta"]),
        ("Right", 4.15, 4.25, math.radians(28), mats["cushion_mustard"]),
    ):
        add_icosphere(f"Beanbag_Base_{side}", 0.49, 2, (bx, by, 0.22), (1.08, 1.12, 0.50), bmat, coll, rot=(0, 0, rot_z))
        add_icosphere(
            f"Beanbag_Back_{side}", 0.35, 2,
            (bx - math.sin(rot_z) * 0.20, by - math.cos(rot_z) * 0.20, 0.36),
            (1.05, 0.85, 0.65), bmat, coll, rot=(0, 0, rot_z),
        )

    # 2 Low Knit Floor Poufs
    for side, px, py, pmat in (
        ("Left", -1.35, 4.60, mats["pouf_sage"]),
        ("Right", 1.35, 4.60, mats["pouf_rose"]),
    ):
        add_cylinder(f"FloorPouf_{side}", 0.38, 0.35, 0.28, 12, (px, py, 0.14), pmat, coll)
        add_cylinder(f"FloorPouf_Top_{side}", 0.35, 0.24, 0.05, 12, (px, py, 0.30), pmat, coll)


# ---------------------------------------------------------------------------
# Zone 4: West Wing — Cafe / Boba Bar (NW) + Pool / Billiards Lounge (SW)
# ---------------------------------------------------------------------------
def build_cafe_bar_and_pool(mats, coll):
    # --- NW Cafe / Boba Bar ---
    add_box_bounds("Cafe_BackCab", -9.98, -9.24, 2.00, 5.20, 0.0, 0.91, mats["wood_walnut"], coll)
    add_box_bounds("Cafe_BackTop", -9.98, -9.18, 1.98, 5.22, 0.91, 0.96, mats["counter_cream"], coll, bevel=0.008)
    add_box_bounds("Cafe_Backsplash", -9.995, -9.955, 2.00, 5.20, 0.96, 1.86, mats["cafe_tile"], coll)

    # Mint Mini-Fridge (Y: 5.26 .. 6.02)
    add_box_bounds("Cafe_Fridge_Body", -9.96, -9.22, 5.26, 6.02, 0.05, 1.52, mats["fridge_mint"], coll, bevel=0.04)
    add_box_bounds("Cafe_Fridge_Base", -9.92, -9.26, 5.30, 5.98, 0.0, 0.06, mats["metal_dark"], coll)
    add_box_bounds("Cafe_Fridge_Handle1", -9.21, -9.16, 5.34, 5.39, 0.74, 0.96, mats["metal_chrome"], coll)
    add_box_bounds("Cafe_Fridge_Handle2", -9.21, -9.16, 5.34, 5.39, 1.15, 1.36, mats["metal_chrome"], coll)

    # Espresso Machine, Grinder, Pastry Dome, Boba Cups
    add_box_bounds("Espresso_Body", -9.86, -9.40, 2.95, 3.45, 0.96, 1.36, mats["metal_chrome"], coll, bevel=0.015)
    add_box_bounds("Espresso_Accent", -9.40, -9.34, 2.98, 3.42, 1.22, 1.36, mats["cushion_coral"], coll)
    add_box_bounds("Espresso_DripTray", -9.40, -9.30, 2.97, 3.43, 0.96, 1.00, mats["metal_dark"], coll)
    add_cylinder("Espresso_Cup", 0.036, 0.042, 0.075, 8, (-9.36, 3.20, 1.04), mats["ceramic_white"], coll)
    add_box_bounds("Grinder_Base", -9.78, -9.52, 3.56, 3.78, 0.96, 1.16, mats["metal_dark"], coll)
    add_cylinder("Grinder_Hopper", 0.05, 0.09, 0.16, 8, (-9.65, 3.67, 1.24), mats["glass"], coll, cast_shadow=False)

    add_cylinder("Pastry_Plate", 0.15, 0.15, 0.025, 10, (-9.55, 2.48, 0.972), mats["wood_slat"], coll)
    add_icosphere("Pastry_Dome", 0.14, 1, (-9.55, 2.48, 0.99), (1.0, 1.0, 0.85), mats["glass"], coll, cast_shadow=False)
    add_icosphere("Pastry_Croissant", 0.055, 1, (-9.55, 2.48, 1.01), (1.3, 0.8, 0.7), mats["snack_gold"], coll)
    for idx, (by, bmat) in enumerate(((4.15, mats["boba_pink"]), (4.40, mats["boba_matcha"]), (4.65, mats["cushion_mustard"]))):
        add_cylinder(f"Boba_Cup_{idx}", 0.038, 0.048, 0.14, 8, (-9.48, by, 1.03), bmat, coll)
        add_cylinder(f"Boba_Lid_{idx}", 0.051, 0.051, 0.015, 8, (-9.48, by, 1.105), mats["ceramic_white"], coll)
        add_cylinder(f"Boba_Straw_{idx}", 0.006, 0.006, 0.10, 5, (-9.48, by, 1.15), mats["metal_dark"], coll, rot=(0.12, 0.08, 0))

    for idx, sz in enumerate((1.92, 2.50)):
        add_box_bounds(f"Cafe_Shelf_{idx}", -9.98, -9.60, 2.15, 5.00, sz, sz + 0.04, mats["wood_slat"], coll, bevel=0.006)
    add_box_bounds("Cafe_Shelf_LED", -9.96, -9.88, 2.18, 4.96, 1.89, 1.92, mats["emissive_led_warm"], coll, cast_shadow=False)
    for idx, (jy, jmat) in enumerate(((2.40, mats["boba_matcha"]), (2.68, mats["snack_gold"]), (2.96, mats["boba_pink"]), (4.35, mats["cushion_coral"]), (4.65, mats["book_blue"]))):
        add_cylinder(f"Cafe_Jar_{idx}", 0.06, 0.06, 0.16, 8, (-9.76, jy, 2.04), jmat, coll)
        add_cylinder(f"Cafe_JarLid_{idx}", 0.055, 0.055, 0.02, 8, (-9.76, jy, 2.13), mats["wood_walnut"], coll)

    add_box_bounds("Cafe_MenuFrame", -9.98, -9.92, 2.75, 4.45, 2.85, 3.65, mats["wood_walnut"], coll)
    add_box_bounds("Cafe_MenuBoard", -9.94, -9.91, 2.82, 4.38, 2.92, 3.58, mats["screen_bezel"], coll)
    for idx, (mz, mw, mmat) in enumerate(((3.42, 0.78, mats["emissive_warm"]), (3.27, 1.04, mats["cushion_cream"]), (3.14, 0.88, mats["boba_pink"]), (3.01, 0.96, mats["boba_matcha"]))):
        add_box_bounds(f"Cafe_MenuLine_{idx}", -9.915, -9.895, 2.98, 2.98 + mw, mz, mz + 0.04, mmat, coll, cast_shadow=False)

    # Slatted Front Bar Counter (X: -8.18 .. -7.40, Y: 2.10 .. 5.45)
    add_box_bounds("Cafe_FrontCore", -8.14, -7.46, 2.14, 5.41, 0.0, 0.99, mats["wood_walnut"], coll)
    add_box_bounds("Cafe_FrontTop", -8.22, -7.36, 2.08, 5.47, 0.99, 1.05, mats["counter_cream"], coll, bevel=0.012)
    add_box_bounds("Cafe_FrontToeLED", -7.47, -7.43, 2.18, 5.36, 0.02, 0.055, mats["emissive_led_warm"], coll, cast_shadow=False)
    sy = 2.18
    s_idx = 0
    while sy <= 5.36:
        add_box_bounds(f"Cafe_FrontSlat_{s_idx}", -7.46, -7.425, sy - 0.025, sy + 0.025, 0.07, 0.98, mats["wood_slat"], coll)
        sy += 0.095
        s_idx += 1

    add_cylinder("Bar_SnackPlate", 0.14, 0.11, 0.02, 8, (-7.76, 3.25, 1.06), mats["ceramic_white"], coll)
    add_icosphere("Bar_Snack1", 0.038, 1, (-7.78, 3.22, 1.09), (1.0, 1.0, 0.6), mats["snack_gold"], coll)
    add_icosphere("Bar_Snack2", 0.038, 1, (-7.72, 3.28, 1.09), (1.0, 1.0, 0.6), mats["cushion_terracotta"], coll)
    add_cylinder("Bar_Boba", 0.040, 0.050, 0.14, 8, (-7.74, 4.30, 1.12), mats["boba_pink"], coll)
    add_cylinder("Bar_BobaStraw", 0.006, 0.006, 0.10, 5, (-7.74, 4.30, 1.22), mats["metal_dark"], coll, rot=(0.15, 0, 0))
    add_box_bounds("Bar_NapkinHolder", -7.84, -7.70, 2.45, 2.60, 1.05, 1.16, mats["metal_brass"], coll)

    for idx, sy in enumerate((2.55, 3.40, 4.25, 5.10)):
        sx = -6.92
        add_cylinder(f"BarStool_Seat_{idx}", 0.19, 0.18, 0.055, 10, (sx, sy, 0.72), mats["cushion_terracotta"] if idx % 2 == 0 else mats["cushion_mustard"], coll)
        add_box_bounds(f"BarStool_LowBack_{idx}", sx + 0.13, sx + 0.19, sy - 0.13, sy + 0.13, 0.74, 0.85, mats["wood_walnut"], coll, bevel=0.01)
        for lx_off in (-0.11, 0.11):
            for ly_off in (-0.11, 0.11):
                add_cylinder(
                    f"BarStool_Leg_{idx}_{lx_off:.1f}_{ly_off:.1f}", 0.018, 0.014, 0.70, 6,
                    (sx + lx_off * 1.15, sy + ly_off * 1.15, 0.35), mats["metal_dark"], coll, rot=(-ly_off * 0.45, lx_off * 0.45, 0),
                )
        add_cylinder(f"BarStool_FootRing_{idx}", 0.15, 0.15, 0.02, 8, (sx, sy, 0.25), mats["metal_brass"], coll)

    for idx, py in enumerate((2.65, 3.75, 4.85)):
        px = -7.79
        add_cylinder(f"BarPendant_Cord_{idx}", 0.01, 0.01, 2.28, 6, (px, py, 3.86), mats["wire_dark"], coll)
        add_cylinder(f"BarPendant_Shade_{idx}", 0.23, 0.07, 0.19, 10, (px, py, 2.68), mats["metal_brass"], coll)
        add_icosphere(f"BarPendant_Bulb_{idx}", 0.06, 1, (px, py, 2.61), (1, 1, 1), mats["emissive_warm"], coll, cast_shadow=False)

    # --- SW Carrom Lounge (Game #1: Elevated Table + Carrom Board) ---
    add_box_bounds("Carrom_Rug_Base", -9.20, -5.20, -2.25, 1.05, 0.001, 0.014, mats["rug_indigo"], coll)
    add_box_bounds("Carrom_Rug_Trim", -9.00, -5.40, -2.05, 0.85, 0.002, 0.016, mats["cushion_terracotta"], coll)
    add_box_bounds("Carrom_Rug_Inner", -8.88, -5.52, -1.93, 0.73, 0.003, 0.018, mats["rug_indigo"], coll)

    cx, cy = -7.15, -0.55
    # Elevated Carrom Table / Stand (outer footprint 1.18m x 1.18m, X in [-7.74, -6.56], Y in [-1.14, +0.04])
    for lx in (cx - 0.46, cx + 0.46):
        for ly in (cy - 0.46, cy + 0.46):
            add_cylinder(f"Carrom_Leg_{lx:.2f}_{ly:.2f}", 0.036, 0.052, 0.64, 8, (lx, ly, 0.365), mats["wood_walnut"], coll)
            add_cylinder(f"Carrom_Foot_{lx:.2f}_{ly:.2f}", 0.042, 0.042, 0.045, 8, (lx, ly, 0.0225), mats["metal_brass"], coll)
    add_merged_boxes("Carrom_Table_Stretchers", [
        ((cx - 0.46, cy, 0.22), (0.045, 0.90, 0.045)),
        ((cx + 0.46, cy, 0.22), (0.045, 0.90, 0.045)),
        ((cx, cy, 0.22), (0.90, 0.045, 0.045)),
    ], mats["wood_walnut"], coll)
    add_box_bounds("Carrom_Table_Apron", cx - 0.50, cx + 0.50, cy - 0.50, cy + 0.50, 0.63, 0.72, mats["wood_walnut"], coll, bevel=0.01)
    add_box_bounds("Carrom_TableTop", cx - 0.59, cx + 0.59, cy - 0.59, cy + 0.59, 0.72, 0.76, mats["wood_slat"], coll, bevel=0.01)

    # Carrom Board resting on the TableTop (1.04m x 1.04m, Z = 0.76..0.825)
    add_box_bounds("Carrom_Playfield", cx - 0.44, cx + 0.44, cy - 0.44, cy + 0.44, 0.76, 0.788, mats["carrom_plywood"], coll)
    add_box_bounds("Carrom_Rail_N", cx - 0.52, cx + 0.52, cy + 0.44, cy + 0.52, 0.76, 0.825, mats["wood_walnut"], coll, bevel=0.008)
    add_box_bounds("Carrom_Rail_S", cx - 0.52, cx + 0.52, cy - 0.52, cy - 0.44, 0.76, 0.825, mats["wood_walnut"], coll, bevel=0.008)
    add_box_bounds("Carrom_Rail_W", cx - 0.52, cx - 0.44, cy - 0.44, cy + 0.44, 0.76, 0.825, mats["wood_walnut"], coll, bevel=0.008)
    add_box_bounds("Carrom_Rail_E", cx + 0.44, cx + 0.52, cy - 0.44, cy + 0.44, 0.76, 0.825, mats["wood_walnut"], coll, bevel=0.008)
    add_merged_boxes("Carrom_CornerCaps", [
        ((cx - 0.48, cy - 0.48, 0.826), (0.082, 0.082, 0.006)),
        ((cx + 0.48, cy - 0.48, 0.826), (0.082, 0.082, 0.006)),
        ((cx - 0.48, cy + 0.48, 0.826), (0.082, 0.082, 0.006)),
        ((cx + 0.48, cy + 0.48, 0.826), (0.082, 0.082, 0.006)),
    ], mats["metal_brass"], coll)

    # 4 Corner Pockets + Brass Trim Rings
    for pk_idx, (px_off, py_off) in enumerate(((-0.39, -0.39), (0.39, -0.39), (-0.39, 0.39), (0.39, 0.39))):
        add_cylinder(f"Carrom_Pocket_{pk_idx}", 0.045, 0.045, 0.005, 14, (cx + px_off, cy + py_off, 0.7885), mats["vinyl_black"], coll, cast_shadow=False)
        add_flat_ring(f"Carrom_PocketRing_{pk_idx}", 0.045, 0.053, 0.7885, 0.7892, 14, (cx + px_off, cy + py_off), mats["metal_brass"], coll, cast_shadow=False)

    # Flush Carrom Playfield Markings (Z = 0.789)
    add_cylinder("Carrom_CenterSpot_Queen", 0.028, 0.028, 0.0018, 16, (cx, cy, 0.7890), mats["carrom_queen"], coll, cast_shadow=False)
    add_flat_ring("Carrom_CenterRing_Red", 0.095, 0.103, 0.7885, 0.7896, 20, (cx, cy), mats["team_red"], coll, cast_shadow=False)
    add_flat_ring("Carrom_CenterRing_Ink", 0.112, 0.124, 0.7885, 0.7896, 24, (cx, cy), mats["carrom_ink"], coll, cast_shadow=False)

    add_merged_boxes("Carrom_Baselines", [
        ((cx, cy + 0.31, 0.7892), (0.52, 0.006, 0.0016)),
        ((cx, cy + 0.35, 0.7892), (0.52, 0.006, 0.0016)),
        ((cx, cy - 0.31, 0.7892), (0.52, 0.006, 0.0016)),
        ((cx, cy - 0.35, 0.7892), (0.52, 0.006, 0.0016)),
        ((cx + 0.31, cy, 0.7892), (0.006, 0.52, 0.0016)),
        ((cx + 0.35, cy, 0.7892), (0.006, 0.52, 0.0016)),
        ((cx - 0.31, cy, 0.7892), (0.006, 0.52, 0.0016)),
        ((cx - 0.35, cy, 0.7892), (0.006, 0.52, 0.0016)),
    ], mats["carrom_ink"], coll, cast_shadow=False)

    end_circle_coords = [
        (-0.26, 0.33), (0.26, 0.33), (-0.26, -0.33), (0.26, -0.33),
        (0.33, -0.26), (0.33, 0.26), (-0.33, -0.26), (-0.33, 0.26),
    ]
    for ec_i, (ex, ey) in enumerate(end_circle_coords):
        add_cylinder(f"Carrom_BaseDot_{ec_i}", 0.020, 0.020, 0.0018, 12, (cx + ex, cy + ey, 0.7893), mats["team_red"], coll, cast_shadow=False)

    for fa_i, (sx_s, sy_s) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        add_box(
            f"Carrom_FoulArrow_{fa_i}",
            (0.34, 0.007, 0.0016),
            (cx + sx_s * 0.21, cy + sy_s * 0.21, 0.7892),
            mats["carrom_ink"],
            coll,
            rot=(0, 0, math.atan2(sy_s, sx_s)),
            cast_shadow=False,
        )

    # Carrom Coins (Center Queen + 6 inner + 12 outer hex rack) + Striker
    add_cylinder("Carrom_Piece_Queen", 0.020, 0.020, 0.013, 12, (cx, cy, 0.7945), mats["carrom_queen"], coll)
    coin_idx = 0
    for ring_idx, (n_coins, ring_r) in enumerate(((6, 0.043), (12, 0.086))):
        for k in range(n_coins):
            ang = (2.0 * math.pi * k) / n_coins + (0.0 if ring_idx == 0 else math.pi / 12.0)
            px_c = cx + math.cos(ang) * ring_r
            py_c = cy + math.sin(ang) * ring_r
            c_mat = mats["ceramic_white"] if (coin_idx % 2 == 0) else mats["vinyl_black"]
            add_cylinder(f"Carrom_Coin_{coin_idx}", 0.020, 0.020, 0.013, 12, (px_c, py_c, 0.7945), c_mat, coll)
            coin_idx += 1

    add_cylinder("Carrom_Striker", 0.027, 0.027, 0.015, 14, (cx + 0.05, cy - 0.33, 0.7955), mats["cushion_mustard"], coll)
    add_cylinder("Carrom_Striker_Dot", 0.009, 0.009, 0.002, 10, (cx + 0.05, cy - 0.33, 0.8032), mats["team_red"], coll, cast_shadow=False)

    # Warm Dome Pendant Lamp over Carrom Table (Z = 2.74 .. 3.99 m)
    add_cylinder("CarromLamp_Cord", 0.01, 0.01, 1.98, 6, (cx, cy, 3.99), mats["wire_dark"], coll)
    add_cylinder("CarromLamp_Cap", 0.036, 0.036, 0.12, 10, (cx, cy, 2.95), mats["metal_brass"], coll)
    add_cylinder("CarromLamp_Shade", 0.34, 0.10, 0.22, 12, (cx, cy, 2.82), mats["cushion_cream"], coll)
    add_icosphere("CarromLamp_Bulb", 0.065, 1, (cx, cy, 2.74), (1, 1, 1), mats["emissive_warm"], coll, cast_shadow=False)

    # SW Corner Decor (Monstera, Brass Arc Lamp, Guitar on Stand, Skateboard)
    add_potted_plant("SW_Corner_Monstera", (-9.42, -2.28), 1.35, mats["pot_terracotta"], mats["soil"], mats["leaf_green"], coll, style="monstera")
    add_cylinder("ArcLamp_Base", 0.20, 0.18, 0.045, 10, (-9.55, -1.35, 0.022), mats["metal_dark"], coll)
    add_cylinder("ArcLamp_Pole1", 0.02, 0.02, 1.65, 6, (-9.55, -1.35, 0.85), mats["metal_brass"], coll)
    add_cylinder("ArcLamp_Pole2", 0.018, 0.016, 0.68, 6, (-9.33, -1.35, 1.90), mats["metal_brass"], coll, rot=(0, math.radians(52), 0))
    add_cylinder("ArcLamp_Shade", 0.22, 0.13, 0.20, 10, (-9.05, -1.35, 1.98), mats["cushion_cream"], coll)
    add_icosphere("ArcLamp_Bulb", 0.055, 1, (-9.05, -1.35, 1.92), (1, 1, 1), mats["emissive_warm"], coll, cast_shadow=False)

    gx, gy = -8.72, -2.35
    g_rot = (math.radians(-16), 0, math.radians(-38))
    add_box("Guitar_StandL", (0.025, 0.34, 0.025), (gx - 0.11, gy - 0.05, 0.015), mats["metal_dark"], coll, rot=(0, 0, math.radians(-38)))
    add_box("Guitar_StandR", (0.025, 0.34, 0.025), (gx + 0.11, gy + 0.05, 0.015), mats["metal_dark"], coll, rot=(0, 0, math.radians(-38)))
    add_cylinder("Guitar_LowerBout", 0.19, 0.19, 0.09, 10, (gx, gy, 0.28), mats["guitar_body"], coll, rot=(math.radians(74), 0, math.radians(-38)))
    add_cylinder("Guitar_UpperBout", 0.145, 0.145, 0.09, 10, (gx - 0.05, gy - 0.04, 0.50), mats["guitar_body"], coll, rot=(math.radians(74), 0, math.radians(-38)))
    add_cylinder("Guitar_Soundhole", 0.055, 0.055, 0.096, 8, (gx - 0.03, gy - 0.02, 0.42), mats["metal_dark"], coll, rot=(math.radians(74), 0, math.radians(-38)))
    add_box("Guitar_Neck", (0.048, 0.035, 0.52), (gx - 0.12, gy - 0.10, 0.78), mats["wood_walnut"], coll, rot=g_rot)
    add_box("Guitar_Headstock", (0.072, 0.03, 0.14), (gx - 0.16, gy - 0.14, 1.06), mats["wood_walnut"], coll, rot=g_rot)
    add_box("Skateboard_Deck", (0.21, 0.025, 0.78), (-9.86, -0.75, 0.38), mats["emissive_coral"], coll, rot=(0, math.radians(-16), 0), bevel=0.008)
    for wz in (0.22, 0.56):
        add_cylinder(f"Skateboard_Wheels_{wz:.1f}", 0.028, 0.028, 0.18, 8, (-9.82, -0.75, wz), mats["cushion_cream"], coll, rot=(math.radians(90), 0, 0))


# ---------------------------------------------------------------------------
# Zone 5: East Wing — Games Space Portal + Snakes & Ladders + Vinyl + Dual Arcades
# ---------------------------------------------------------------------------
def build_games_and_music(mats, coll):
    # Games_Space_Portal Archway (X: 9.60 .. 10.00, Y: 3.60 .. 6.00, Z: 0.0 .. 3.35)
    add_box_bounds("Games_Space_Portal_PillarS", 9.60, 10.00, 3.60, 3.96, 0.0, 3.32, mats["portal_indigo"], coll, bevel=0.02)
    add_box_bounds("Games_Space_Portal_PillarN", 9.60, 10.00, 5.64, 6.00, 0.0, 3.32, mats["portal_indigo"], coll, bevel=0.02)
    add_box_bounds("Games_Space_Portal_Lintel", 9.58, 10.00, 3.58, 6.02, 2.98, 3.38, mats["portal_indigo"], coll, bevel=0.02)

    add_box_bounds("Portal_Neon_S", 9.58, 9.70, 3.96, 4.01, 0.02, 2.98, mats["emissive_cyan"], coll, cast_shadow=False)
    add_box_bounds("Portal_Neon_N", 9.58, 9.70, 5.59, 5.64, 0.02, 2.98, mats["emissive_violet"], coll, cast_shadow=False)
    add_box_bounds("Portal_Neon_Top", 9.58, 9.70, 3.96, 5.64, 2.93, 2.98, mats["emissive_cyan"], coll, cast_shadow=False)
    add_box_bounds("Games_Space_Portal", 9.92, 9.98, 4.01, 5.59, 0.02, 2.93, mats["emissive_portal"], coll, cast_shadow=False)

    add_box_bounds("Portal_Mat_Base", 8.85, 9.92, 3.85, 5.75, 0.002, 0.014, mats["portal_indigo"], coll)
    for idx, cx in enumerate((9.08, 9.38, 9.68)):
        add_box(f"Portal_Chevron_A_{idx}", (0.20, 0.07, 0.010), (cx, 4.62, 0.016), mats["emissive_cyan"], coll, rot=(0, 0, math.radians(-35)), cast_shadow=False)
        add_box(f"Portal_Chevron_B_{idx}", (0.20, 0.07, 0.010), (cx, 4.98, 0.016), mats["emissive_cyan"], coll, rot=(0, 0, math.radians(35)), cast_shadow=False)

    add_box_bounds("Portal_SignBack", 9.66, 9.98, 4.22, 5.38, 3.44, 4.00, mats["screen_bezel"], coll, bevel=0.015)
    add_box("Gamepad_Body", (0.04, 0.48, 0.24), (9.64, 4.80, 3.72), mats["emissive_violet"], coll, cast_shadow=False)
    add_box("Gamepad_GripL", (0.04, 0.15, 0.24), (9.64, 4.52, 3.63), mats["emissive_violet"], coll, rot=(math.radians(22), 0, 0), cast_shadow=False)
    add_box("Gamepad_GripR", (0.04, 0.15, 0.24), (9.64, 5.08, 3.63), mats["emissive_violet"], coll, rot=(math.radians(-22), 0, 0), cast_shadow=False)
    add_box("Gamepad_DPad_H", (0.03, 0.12, 0.04), (9.61, 4.60, 3.73), mats["emissive_cyan"], coll, cast_shadow=False)
    add_box("Gamepad_DPad_V", (0.03, 0.04, 0.12), (9.61, 4.60, 3.73), mats["emissive_cyan"], coll, cast_shadow=False)
    add_icosphere("Gamepad_Btn1", 0.028, 1, (9.61, 4.96, 3.76), (0.6, 1, 1), mats["emissive_coral"], coll, cast_shadow=False)
    add_icosphere("Gamepad_Btn2", 0.028, 1, (9.61, 5.03, 3.69), (0.6, 1, 1), mats["emissive_warm"], coll, cast_shadow=False)

    # Games Zone Geometric Rug (X: 5.25 .. 9.60, Y: -2.35 .. +2.85)
    add_box_bounds("Games_Rug_Base", 5.25, 9.60, -2.35, 2.85, 0.001, 0.014, mats["rug_indigo"], coll)
    add_box_bounds("Games_Rug_Inset", 5.45, 9.40, -2.15, 2.65, 0.002, 0.017, mats["cushion_mustard"], coll)
    add_box_bounds("Games_Rug_Center", 5.56, 9.29, -2.04, 2.54, 0.003, 0.019, mats["rug_indigo"], coll)

    # Game #2 — Elevated Snakes & Ladders Game Table (Centered in Games Zone at X = 7.05, Y = +0.25)
    # Outer footprint: X in [6.43, 7.67] (1.24m), Y in [-0.37, +0.87] (1.24m), tabletop Z = 0.76
    sx, sy = 7.05, 0.25
    sl_legs = []
    sl_feet = []
    for lx in (sx - 0.50, sx + 0.50):
        for ly in (sy - 0.50, sy + 0.50):
            sl_legs.append(((lx, ly, 0.37), (0.07, 0.07, 0.66)))
            sl_feet.append(((lx, ly, 0.02), (0.09, 0.09, 0.04)))
    sl_legs.append(((sx - 0.50, sy, 0.20), (0.045, 0.94, 0.045)))
    sl_legs.append(((sx + 0.50, sy, 0.20), (0.045, 0.94, 0.045)))
    sl_legs.append(((sx, sy, 0.20), (0.94, 0.045, 0.045)))
    add_merged_boxes("SL_Table_Legs", sl_legs, mats["metal_dark"], coll)
    add_merged_boxes("SL_Table_Feet", sl_feet, mats["metal_brass"], coll)

    add_box_bounds("SL_Table_Apron", sx - 0.54, sx + 0.54, sy - 0.54, sy + 0.54, 0.63, 0.72, mats["wood_walnut"], coll, bevel=0.01)
    add_box_bounds("SL_TableTop", sx - 0.62, sx + 0.62, sy - 0.62, sy + 0.62, 0.72, 0.76, mats["wood_slat"], coll, bevel=0.01)

    # Snakes & Ladders Board resting on the TableTop (1.00m x 1.00m, Z = 0.76..0.788)
    add_box_bounds("SL_Board_Frame", sx - 0.50, sx + 0.50, sy - 0.50, sy + 0.50, 0.76, 0.788, mats["wood_walnut"], coll, bevel=0.006)
    add_merged_boxes("SL_Board_Corners", [
        ((sx - 0.475, sy - 0.475, 0.789), (0.05, 0.05, 0.004)),
        ((sx + 0.475, sy - 0.475, 0.789), (0.05, 0.05, 0.004)),
        ((sx - 0.475, sy + 0.475, 0.789), (0.05, 0.05, 0.004)),
        ((sx + 0.475, sy + 0.475, 0.789), (0.05, 0.05, 0.004)),
    ], mats["metal_brass"], coll)

    # 10x10 Colorful Checkered Grid (0.90m x 0.90m, cell = 0.09m, merged into 4 meshes)
    sl_cell = 0.09
    tile_buckets = [[], [], [], []]
    for row in range(10):
        for col in range(10):
            tx = sx - 0.45 + (col + 0.5) * sl_cell
            ty = sy - 0.45 + (row + 0.5) * sl_cell
            tile_buckets[(row * 3 + col) % 4].append(((tx, ty, 0.790), (0.085, 0.085, 0.004)))

    for b_name, b_mat, b_specs in (
        ("SL_Tiles_Cream", mats["sl_tile_cream"], tile_buckets[0]),
        ("SL_Tiles_Saffron", mats["sl_tile_saffron"], tile_buckets[1]),
        ("SL_Tiles_Teal", mats["sl_tile_teal"], tile_buckets[2]),
        ("SL_Tiles_Coral", mats["sl_tile_coral"], tile_buckets[3]),
    ):
        add_merged_boxes(b_name, b_specs, b_mat, coll, cast_shadow=False)

    def sl_cell_xy(c_idx, r_idx):
        return (sx - 0.45 + (c_idx + 0.5) * sl_cell, sy - 0.45 + (r_idx + 0.5) * sl_cell)

    def add_board_ladder(name, c0, r0, c1, r1, mat):
        x0, y0 = sl_cell_xy(c0, r0)
        x1, y1 = sl_cell_xy(c1, r1)
        dx, dy = x1 - x0, y1 - y0
        length = math.hypot(dx, dy)
        ang = math.atan2(dy, dx)
        nx, ny = -dy / length, dx / length
        mx, my = (x0 + x1) * 0.5, (y0 + y1) * 0.5
        half_w = 0.021
        add_box(f"{name}_RailL", (length, 0.009, 0.007), (mx + nx * half_w, my + ny * half_w, 0.7955), mat, coll, rot=(0, 0, ang))
        add_box(f"{name}_RailR", (length, 0.009, 0.007), (mx - nx * half_w, my - ny * half_w, 0.7955), mat, coll, rot=(0, 0, ang))
        n_rungs = max(3, int(length / 0.048))
        for r_i in range(1, n_rungs):
            t = r_i / n_rungs
            rx = x0 + dx * t
            ry = y0 + dy * t
            add_box(f"{name}_Rung_{r_i}", (0.007, half_w * 2.0, 0.006), (rx, ry, 0.7955), mat, coll, rot=(0, 0, ang))

    def add_board_snake(name, c0, r0, c1, r1, mat):
        x0, y0 = sl_cell_xy(c0, r0)
        x1, y1 = sl_cell_xy(c1, r1)
        dx, dy = x1 - x0, y1 - y0
        length = math.hypot(dx, dy)
        nx, ny = -dy / length, dx / length
        pts = []
        n_segs = 8
        for i in range(n_segs + 1):
            t = i / n_segs
            wave = math.sin(t * math.pi * 2.5) * 0.032 * (1.0 - 0.25 * t)
            pts.append(Vector((x0 + dx * t + nx * wave, y0 + dy * t + ny * wave, 0.7975)))
        add_icosphere(f"{name}_Head", 0.016, 1, (pts[0].x, pts[0].y, 0.7985), (1.15, 0.9, 0.75), mat, coll)
        for i in range(n_segs):
            a, b = pts[i], pts[i + 1]
            diff = b - a
            r1 = 0.012 - 0.006 * (i / n_segs)
            r2 = 0.012 - 0.006 * ((i + 1) / n_segs)
            add_cylinder(
                f"{name}_Seg_{i}", r1, r2, diff.length + 0.006, 7,
                (a + b) * 0.5, mat, coll, rot=diff.to_track_quat("Z", "Y").to_euler(),
            )

    # 5 Miniature 3D Ladders
    for l_i, (c0, r0, c1, r1) in enumerate((
        (1, 0, 2, 3),
        (6, 0, 8, 3),
        (1, 4, 3, 7),
        (7, 4, 8, 8),
        (3, 6, 5, 9),
    )):
        add_board_ladder(f"SL_Ladder_{l_i}", c0, r0, c1, r1, mats["wood_cue"])

    # 5 Stylized Low-Poly 3D Snakes
    for s_i, (c0, r0, c1, r1, smat) in enumerate((
        (4, 3, 2, 1, mats["sl_snake_green"]),
        (5, 6, 4, 2, mats["team_red"]),
        (8, 6, 6, 2, mats["sl_snake_purple"]),
        (2, 9, 1, 5, mats["sl_snake_green"]),
        (7, 9, 5, 7, mats["team_red"]),
    )):
        add_board_snake(f"SL_Snake_{s_i}", c0, r0, c1, r1, smat)

    # 4 Player Pawns on the board
    pawn_specs = (
        (0, 0, mats["team_red"]),
        (1, 1, mats["team_blue"]),
        (3, 2, mats["cushion_mustard"]),
        (5, 4, mats["sl_snake_green"]),
    )
    for p_i, (pc, pr, pmat) in enumerate(pawn_specs):
        px_p, py_p = sl_cell_xy(pc, pr)
        add_cylinder(f"SL_PawnBase_{p_i}", 0.017, 0.015, 0.008, 10, (px_p, py_p, 0.796), pmat, coll)
        add_cylinder(f"SL_PawnBody_{p_i}", 0.013, 0.006, 0.028, 10, (px_p, py_p, 0.813), pmat, coll)
        add_icosphere(f"SL_PawnHead_{p_i}", 0.010, 1, (px_p, py_p, 0.831), (1, 1, 1), pmat, coll)

    # 2 Dice resting on the oak tabletop margin beside the board
    for d_i, (dx_d, dy_d, dz_rot) in enumerate((
        (sx + 0.555, sy - 0.34, math.radians(18)),
        (sx + 0.555, sy - 0.25, math.radians(-24)),
    )):
        add_box(f"SL_Dice_{d_i}", (0.034, 0.034, 0.034), (dx_d, dy_d, 0.777), mats["ceramic_white"], coll, rot=(0, 0, dz_rot), bevel=0.004)
        add_cylinder(f"SL_DicePip_{d_i}", 0.0045, 0.0045, 0.002, 8, (dx_d, dy_d, 0.7945), mats["carrom_ink"], coll, cast_shadow=False)

    # Vinyl Turntable Console + Posters against East Wall (X: 9.36 .. 9.98, Y: 0.65 .. 2.35)
    add_box_bounds("Vinyl_CabBody", 9.36, 9.98, 0.65, 2.35, 0.16, 0.78, mats["wood_walnut"], coll, bevel=0.01)
    add_box_bounds("Vinyl_CabTop", 9.33, 9.98, 0.63, 2.37, 0.78, 0.82, mats["wood_slat"], coll)
    for lx in (9.42, 9.92):
        for ly in (0.72, 2.28):
            add_cylinder(f"Vinyl_Leg_{lx:.1f}_{ly:.1f}", 0.022, 0.016, 0.16, 6, (lx, ly, 0.08), mats["metal_dark"], coll)
    add_box_bounds("Turntable_Plinth", 9.45, 9.90, 1.25, 1.75, 0.82, 0.87, mats["ceramic_white"], coll, bevel=0.008)
    add_cylinder("Turntable_Vinyl", 0.165, 0.165, 0.012, 14, (9.68, 1.50, 0.878), mats["vinyl_black"], coll)
    add_cylinder("Turntable_Label", 0.055, 0.055, 0.015, 10, (9.68, 1.50, 0.880), mats["emissive_coral"], coll, cast_shadow=False)
    for sy in (0.95, 2.05):
        add_box_bounds(f"StudioMon_{sy:.1f}", 9.55, 9.86, sy - 0.10, sy + 0.10, 0.82, 1.12, mats["speaker_body"], coll, bevel=0.01)
        add_cylinder(f"StudioMon_Cone_{sy:.1f}", 0.065, 0.05, 0.02, 8, (9.545, sy, 0.94), mats["speaker_cone"], coll, rot=(0, math.radians(-90), 0))
    for r_i, (ry, rmat) in enumerate(((0.85, mats["book_coral"]), (0.92, mats["book_gold"]), (0.99, mats["book_blue"]), (1.06, mats["sofa_teal"]))):
        add_box_bounds(f"Vinyl_Sleeve_{r_i}", 9.42, 9.86, ry, ry + 0.03, 0.24, 0.56, rmat, coll)

    posters = [
        (0.95, 1.92, 0.46, 0.58, mats["cushion_coral"]),
        (1.52, 2.10, 0.44, 0.54, mats["cushion_mustard"]),
        (2.05, 1.85, 0.42, 0.52, mats["sofa_teal"]),
    ]
    for idx, (py, pz, pw, ph, pmat) in enumerate(posters):
        add_box_bounds(f"Poster_Frame_{idx}", 9.95, 9.995, py - pw * 0.5, py + pw * 0.5, pz - ph * 0.5, pz + ph * 0.5, mats["wood_walnut"], coll)
        add_box_bounds(f"Poster_Art_{idx}", 9.94, 9.96, py - pw * 0.42, py + pw * 0.42, pz - ph * 0.42, pz + ph * 0.42, pmat, coll)

    # Dual Retro Arcade Cabinets in SE Corner (facing -X into the room)
    # Local -Y faces world -X (toward player); local +X = player's right (-Y); local +Z = up (+Z)
    for a_idx, (ay, body_mat, trim_mat, marq_mat) in enumerate((
        (-2.10, mats["arcade_purple"], mats["emissive_cyan"], mats["emissive_warm"]),
        (-1.22, mats["arcade_coral"], mats["emissive_coral"], mats["emissive_cyan"]),
    )):
        ax = 9.48
        arot = math.radians(-90)
        scr_loc = (ax - 0.16, ay, 1.30)
        scr_rot = (math.radians(-16), 0, arot)
        marq_loc = (ax - 0.16, ay, 1.66)
        marq_rot = (0, 0, arot)

        add_box(f"Arcade_{a_idx}_LowerCab", (0.64, 0.62, 0.94), (ax, ay, 0.47), body_mat, coll, rot=(0, 0, arot), bevel=0.015)
        add_box(f"Arcade_{a_idx}_UpperCab", (0.64, 0.42, 0.84), (ax + 0.10, ay, 1.36), body_mat, coll, rot=(0, 0, arot), bevel=0.015)
        add_box(f"Arcade_{a_idx}_CtrlDeck", (0.64, 0.28, 0.08), (ax - 0.16, ay, 0.96), mats["metal_dark"], coll, rot=(math.radians(-10), 0, arot))

        # Coin Door + Recessed Coin Slots
        add_box(f"Arcade_{a_idx}_CoinDoor", (0.26, 0.02, 0.32), (ax - 0.312, ay, 0.44), mats["metal_dark"], coll, rot=(0, 0, arot))
        add_merged_quads(f"Arcade_{a_idx}_CoinSlots", [
            ((-0.055, -0.012, 0.05), (0.045, 0.0, 0.065)),
            ((0.055, -0.012, 0.05), (0.045, 0.0, 0.065)),
        ], mats["emissive_coral"], coll, loc=(ax - 0.312, ay, 0.44), rot=(0, 0, arot))

        # Neon T-Molding Edge Trim (merged)
        add_merged_boxes(f"Arcade_{a_idx}_TMolding", [
            ((-0.305, -0.302, 0.47), (0.018, 0.018, 0.92)),
            ((0.305, -0.302, 0.47), (0.018, 0.018, 0.92)),
            ((-0.305, -0.105, 1.36), (0.018, 0.018, 0.82)),
            ((0.305, -0.105, 1.36), (0.018, 0.018, 0.82)),
        ], trim_mat, coll, loc=(ax, ay, 0.0), rot=(0, 0, arot), cast_shadow=False)

        # Joystick (left hand = +Y) + 3 Action Buttons (right hand = -Y)
        add_cylinder(f"Arcade_{a_idx}_Joystick", 0.012, 0.012, 0.08, 6, (ax - 0.18, ay + 0.13, 1.03), mats["metal_chrome"], coll)
        add_icosphere(f"Arcade_{a_idx}_JoyBall", 0.028, 1, (ax - 0.18, ay + 0.13, 1.075), (1, 1, 1), mats["emissive_coral"], coll, cast_shadow=False)
        for b_idx, (by_off, bx_off, bmat) in enumerate((
            (-0.07, -0.17, mats["emissive_cyan"]),
            (-0.13, -0.19, mats["emissive_warm"]),
            (-0.19, -0.16, mats["emissive_coral"]),
        )):
            add_cylinder(f"Arcade_{a_idx}_Btn_{b_idx}", 0.018, 0.018, 0.018, 6, (ax + bx_off, ay + by_off, 1.005), bmat, coll, rot=(0, math.radians(-10), 0), cast_shadow=False)

        # Recessed CRT Bezel Housing (tucks cleanly into UpperCab) + Dark Screen Backing
        add_merged_boxes(f"Arcade_{a_idx}_ScreenBezel", [
            ((0.0, 0.042, 0.0), (0.54, 0.12, 0.44)),
        ], mats["screen_bezel"], coll, loc=scr_loc, rot=scr_rot)
        add_box(f"Arcade_{a_idx}_Screen", (0.48, 0.040, 0.38), scr_loc, mats["vinyl_black"], coll, rot=scr_rot, cast_shadow=False)

        # Crisp Retro Pixel-Art Graphics on CRT Screen (flat front-facing quads: 2 tris/rect!)
        px_y = -0.022
        if a_idx == 0:
            # Cabinet 0: Retro Space Invaders
            cyan_px = [
                ((-0.12, px_y, 0.155), (0.14, 0, 0.012)),
                ((-0.11, px_y, -0.068), (0.065, 0, 0.024)),
                ((0.11, px_y, -0.068), (0.065, 0, 0.024)),
            ]
            violet_px = []
            for ix in (-0.13, 0.0, 0.13):
                cyan_px.extend([
                    ((ix, px_y, 0.095), (0.056, 0, 0.022)),
                    ((ix - 0.018, px_y, 0.114), (0.012, 0, 0.012)),
                    ((ix + 0.018, px_y, 0.114), (0.012, 0, 0.012)),
                    ((ix - 0.022, px_y, 0.077), (0.012, 0, 0.012)),
                    ((ix + 0.022, px_y, 0.077), (0.012, 0, 0.012)),
                ])
                violet_px.extend([
                    ((ix, px_y, 0.028), (0.052, 0, 0.022)),
                    ((ix - 0.020, px_y, 0.045), (0.012, 0, 0.010)),
                    ((ix + 0.020, px_y, 0.045), (0.012, 0, 0.010)),
                    ((ix - 0.016, px_y, 0.010), (0.012, 0, 0.010)),
                    ((ix + 0.016, px_y, 0.010), (0.012, 0, 0.010)),
                ])
            warm_px = [
                ((0.12, px_y, 0.155), (0.016, 0, 0.012)),
                ((0.15, px_y, 0.155), (0.016, 0, 0.012)),
                ((0.18, px_y, 0.155), (0.016, 0, 0.012)),
                ((0.0, px_y, -0.042), (0.014, 0, 0.052)),
            ]
            coral_px = [
                ((0.0, px_y, -0.132), (0.082, 0, 0.022)),
                ((0.0, px_y, -0.114), (0.026, 0, 0.018)),
            ]
            add_merged_quads(f"Arcade_{a_idx}_Art_Cyan", cyan_px, mats["emissive_cyan"], coll, loc=scr_loc, rot=scr_rot)
            add_merged_quads(f"Arcade_{a_idx}_Art_Violet", violet_px, mats["emissive_violet"], coll, loc=scr_loc, rot=scr_rot)
            add_merged_quads(f"Arcade_{a_idx}_Art_Warm", warm_px, mats["emissive_warm"], coll, loc=scr_loc, rot=scr_rot)
            add_merged_quads(f"Arcade_{a_idx}_Art_Coral", coral_px, mats["emissive_coral"], coll, loc=scr_loc, rot=scr_rot)
        else:
            # Cabinet 1: Retro Neon Brick Breaker
            cyan_px = [
                ((-0.12, px_y, 0.155), (0.16, 0, 0.012)),
                ((0.03, px_y, -0.130), (0.13, 0, 0.022)),
                ((-0.205, px_y, 0.0), (0.012, 0, 0.30)),
                ((0.205, px_y, 0.0), (0.012, 0, 0.30)),
            ]
            coral_px = [
                ((-0.14, px_y, 0.105), (0.072, 0, 0.024)),
                ((-0.048, px_y, 0.105), (0.072, 0, 0.024)),
                ((0.14, px_y, 0.105), (0.072, 0, 0.024)),
            ]
            warm_px = [
                ((-0.14, px_y, 0.068), (0.072, 0, 0.024)),
                ((0.048, px_y, 0.068), (0.072, 0, 0.024)),
                ((0.14, px_y, 0.068), (0.072, 0, 0.024)),
                ((0.055, px_y, -0.025), (0.022, 0, 0.022)),
                ((0.040, px_y, -0.055), (0.014, 0, 0.014)),
                ((0.15, px_y, 0.155), (0.045, 0, 0.012)),
            ]
            violet_px = [
                ((-0.048, px_y, 0.031), (0.072, 0, 0.024)),
                ((0.048, px_y, 0.031), (0.072, 0, 0.024)),
                ((0.14, px_y, 0.031), (0.072, 0, 0.024)),
            ]
            add_merged_quads(f"Arcade_{a_idx}_Art_Cyan", cyan_px, mats["emissive_cyan"], coll, loc=scr_loc, rot=scr_rot)
            add_merged_quads(f"Arcade_{a_idx}_Art_Coral", coral_px, mats["emissive_coral"], coll, loc=scr_loc, rot=scr_rot)
            add_merged_quads(f"Arcade_{a_idx}_Art_Warm", warm_px, mats["emissive_warm"], coll, loc=scr_loc, rot=scr_rot)
            add_merged_quads(f"Arcade_{a_idx}_Art_Violet", violet_px, mats["emissive_violet"], coll, loc=scr_loc, rot=scr_rot)

        # Upgraded Framed Top Marquee with Pixel Title Emblem
        add_box(f"Arcade_{a_idx}_Marquee", (0.58, 0.06, 0.16), marq_loc, mats["screen_bezel"], coll, rot=marq_rot, cast_shadow=False)
        add_merged_quads(f"Arcade_{a_idx}_MarqueeTrim", [
            ((0.0, -0.032, 0.054), (0.52, 0, 0.016)),
            ((0.0, -0.032, -0.054), (0.52, 0, 0.016)),
            ((-0.19, -0.032, 0.0), (0.045, 0, 0.045)),
            ((0.19, -0.032, 0.0), (0.045, 0, 0.045)),
        ], marq_mat, coll, loc=marq_loc, rot=marq_rot)
        add_merged_quads(f"Arcade_{a_idx}_MarqueeTitle", [
            ((-0.09, -0.032, 0.0), (0.06, 0, 0.044)),
            ((-0.01, -0.032, 0.0), (0.06, 0, 0.044)),
            ((0.07, -0.032, 0.0), (0.06, 0, 0.044)),
        ], trim_mat, coll, loc=marq_loc, rot=marq_rot)


# ---------------------------------------------------------------------------
# Zone 6: Spacious Open-Air Sunset Balcony (Y: -7.5 .. -2.8)
# ---------------------------------------------------------------------------
def build_balcony_lounge(mats, coll):
    add_box_bounds("Balcony_RailTop_S", -10.02, 10.02, -7.52, -7.38, 1.04, 1.12, mats["wood_walnut"], coll, bevel=0.01)
    add_box_bounds("Balcony_RailTop_W", -10.02, -9.88, -7.52, -2.80, 1.04, 1.12, mats["wood_walnut"], coll, bevel=0.01)
    add_box_bounds("Balcony_RailTop_E", 9.88, 10.02, -7.52, -2.80, 1.04, 1.12, mats["wood_walnut"], coll, bevel=0.01)

    add_box_bounds("Balcony_Glass_S", -9.90, 9.90, -7.47, -7.44, 0.08, 1.04, mats["glass"], coll, cast_shadow=False)
    add_box_bounds("Balcony_Glass_W", -9.97, -9.94, -7.42, -2.86, 0.08, 1.04, mats["glass"], coll, cast_shadow=False)
    add_box_bounds("Balcony_Glass_E", 9.94, 9.97, -7.42, -2.86, 0.08, 1.04, mats["glass"], coll, cast_shadow=False)

    for idx, px in enumerate((-9.95, -6.65, -3.35, 0.0, 3.35, 6.65, 9.95)):
        add_box_bounds(f"Balcony_PostS_{idx}", px - 0.035, px + 0.035, -7.49, -7.41, 0.0, 1.05, mats["metal_dark"], coll)
    for idx, py in enumerate((-5.90, -4.35)):
        add_box_bounds(f"Balcony_PostW_{idx}", -9.99, -9.91, py - 0.035, py + 0.035, 0.0, 1.05, mats["metal_dark"], coll)
        add_box_bounds(f"Balcony_PostE_{idx}", 9.91, 9.99, py - 0.035, py + 0.035, 0.0, 1.05, mats["metal_dark"], coll)

    # Pergola Frame (Z = 3.60 m) & Edison String Lights
    for idx, (px, py) in enumerate(((-9.90, -7.40), (9.90, -7.40), (-9.90, -3.00), (9.90, -3.00))):
        add_box_bounds(f"Pergola_Post_{idx}", px - 0.06, px + 0.06, py - 0.06, py + 0.06, 0.0, 3.65, mats["metal_dark"], coll)
    add_box_bounds("Pergola_Beam_S", -9.96, 9.96, -7.46, -7.34, 3.55, 3.67, mats["metal_dark"], coll)
    add_box_bounds("Pergola_Beam_W", -9.96, -9.84, -7.46, -2.94, 3.55, 3.67, mats["metal_dark"], coll)
    add_box_bounds("Pergola_Beam_E", 9.84, 9.96, -7.46, -2.94, 3.55, 3.67, mats["metal_dark"], coll)

    add_string_light_strand("BalconyString_1", (-9.85, -3.10, 3.55), (9.85, -7.35, 3.55), sag=0.48, num_bulbs=13, wire_mat=mats["wire_dark"], bulb_mat=mats["emissive_warm"], collection=coll)
    add_string_light_strand("BalconyString_2", (9.85, -3.10, 3.55), (-9.85, -7.35, 3.55), sag=0.48, num_bulbs=13, wire_mat=mats["wire_dark"], bulb_mat=mats["emissive_warm"], collection=coll)
    add_string_light_strand("BalconyString_3", (-9.85, -5.20, 3.55), (9.85, -5.20, 3.55), sag=0.40, num_bulbs=12, wire_mat=mats["wire_dark"], bulb_mat=mats["emissive_warm"], collection=coll)
    # Interior Loft Strings
    add_string_light_strand("LoftString_1", (-9.85, 1.40, 4.72), (9.85, -2.30, 4.72), sag=0.42, num_bulbs=12, wire_mat=mats["wire_dark"], bulb_mat=mats["emissive_warm"], collection=coll)
    add_string_light_strand("LoftString_2", (9.85, 1.40, 4.72), (-9.85, -2.30, 4.72), sag=0.42, num_bulbs=12, wire_mat=mats["wire_dark"], bulb_mat=mats["emissive_warm"], collection=coll)
    add_string_light_strand("LoftString_3", (-9.85, 5.10, 4.72), (9.85, 1.40, 4.72), sag=0.42, num_bulbs=12, wire_mat=mats["wire_dark"], bulb_mat=mats["emissive_warm"], collection=coll)

    # West Balcony Pod: Generous L-Bench + Lantern Side Table + Plant
    add_box_bounds("BalcBench_BaseW", -9.68, -8.80, -7.18, -4.18, 0.08, 0.28, mats["wood_slat"], coll)
    add_box_bounds("BalcBench_BaseS", -8.80, -5.60, -7.18, -6.30, 0.08, 0.28, mats["wood_slat"], coll)
    add_box_bounds("BalcBench_CushW", -9.48, -8.80, -7.00, -4.22, 0.28, 0.44, mats["cushion_cream"], coll, bevel=0.03)
    add_box_bounds("BalcBench_CushS", -8.80, -5.64, -7.00, -6.30, 0.28, 0.44, mats["cushion_cream"], coll, bevel=0.03)
    add_box_bounds("BalcBench_BackW", -9.68, -9.46, -7.18, -4.18, 0.28, 0.80, mats["wood_walnut"], coll, bevel=0.02)
    add_box_bounds("BalcBench_BackS", -9.46, -5.60, -7.18, -6.96, 0.28, 0.80, mats["wood_walnut"], coll, bevel=0.02)
    add_cushion("BalcBench_Pillow1", (0.16, 0.44, 0.36), (-9.36, -5.45, 0.56), mats["cushion_terracotta"], coll, rot=(0, math.radians(-15), 0))
    add_cushion("BalcBench_Pillow2", (0.44, 0.16, 0.36), (-6.85, -6.86, 0.56), mats["cushion_mustard"], coll, rot=(math.radians(15), 0, 0))

    add_cylinder("BalcTable_Top", 0.42, 0.42, 0.04, 10, (-7.25, -5.35, 0.41), mats["wood_slat"], coll)
    add_cylinder("BalcTable_Ped", 0.06, 0.15, 0.39, 8, (-7.25, -5.35, 0.195), mats["metal_dark"], coll)
    add_box_bounds("BalcLantern_Frame", -7.33, -7.17, -5.43, -5.27, 0.43, 0.67, mats["metal_dark"], coll)
    add_icosphere("BalcLantern_Glow", 0.06, 1, (-7.25, -5.35, 0.54), (0.9, 0.9, 1.25), mats["emissive_warm"], coll, cast_shadow=False)
    add_potted_plant("BalcPlant_W", (-9.35, -3.45), 1.15, mats["pot_stone"], mats["soil"], mats["leaf_olive"], coll, style="palm")

    # Center Balcony Viewpoint: Wide 5.6m Railing Bar Shelf + 4 Barstools
    add_box_bounds("BalcView_Shelf", -2.80, 2.80, -7.38, -6.95, 1.00, 1.06, mats["wood_slat"], coll, bevel=0.01)
    for idx, sx in enumerate((-1.95, -0.65, 0.65, 1.95)):
        sy = -6.48
        add_cylinder(f"BalcStool_Seat_{idx}", 0.19, 0.18, 0.05, 10, (sx, sy, 0.72), mats["sofa_teal"], coll)
        for lx_off in (-0.10, 0.10):
            for ly_off in (-0.10, 0.10):
                add_cylinder(f"BalcStool_Leg_{idx}_{lx_off:.1f}_{ly_off:.1f}", 0.016, 0.013, 0.70, 6, (sx + lx_off, sy + ly_off, 0.35), mats["metal_dark"], coll)
        add_cylinder(f"BalcStool_Ring_{idx}", 0.14, 0.14, 0.02, 8, (sx, sy, 0.26), mats["metal_brass"], coll)
    add_cylinder("BalcView_Drink1", 0.038, 0.044, 0.13, 8, (-1.80, -7.12, 1.125), mats["boba_pink"], coll)
    add_cylinder("BalcView_Drink2", 0.038, 0.044, 0.13, 8, (0.72, -7.12, 1.125), mats["boba_matcha"], coll)

    # East Balcony Pod: Glowing Tabletop Fire-Bowl + 3 Angled Lounge Chairs + Planters
    fx, fy = 7.15, -5.45
    add_cylinder("FireTable_Base", 0.38, 0.46, 0.34, 8, (fx, fy, 0.17), mats["wall_accent"], coll)
    add_cylinder("FireTable_BowlRim", 0.50, 0.46, 0.12, 10, (fx, fy, 0.39), mats["metal_dark"], coll)
    add_cylinder("FireTable_Embers", 0.36, 0.36, 0.04, 10, (fx, fy, 0.41), mats["emissive_fire"], coll, cast_shadow=False)
    for f_i, (ox, oy, sc) in enumerate(((0.0, 0.0, 1.05), (0.10, 0.05, 0.76), (-0.09, -0.05, 0.80))):
        add_icosphere(
            f"Fire_Flame_{f_i}", 0.09 * sc, 1, (fx + ox, fy + oy, 0.48 + 0.04 * sc),
            (0.85, 0.85, 1.8), mats["emissive_warm"] if f_i == 0 else mats["emissive_fire"], coll, cast_shadow=False,
        )

    for idx, (cx, cy, c_rot) in enumerate((
        (5.95, -4.45, math.radians(50)),
        (8.25, -4.55, math.radians(-52)),
        (7.25, -6.58, math.radians(175)),
    )):
        add_box(f"BalcChair_Seat_{idx}", (0.72, 0.68, 0.14), (cx, cy, 0.34), mats["cushion_terracotta"], coll, rot=(0, 0, c_rot), bevel=0.03)
        add_box(f"BalcChair_Frame_{idx}", (0.76, 0.72, 0.10), (cx, cy, 0.22), mats["wood_walnut"], coll, rot=(0, 0, c_rot))
        back_vec = Vector((-math.sin(c_rot), math.cos(c_rot), 0)) * 0.28
        add_box(f"BalcChair_Back_{idx}", (0.72, 0.14, 0.46), (cx + back_vec.x, cy + back_vec.y, 0.56), mats["cushion_terracotta"], coll, rot=(math.radians(-14), 0, c_rot), bevel=0.03)
        for lx_l in (-0.30, 0.30):
            for ly_l in (-0.28, 0.28):
                off = Vector((lx_l * math.cos(c_rot) - ly_l * math.sin(c_rot), lx_l * math.sin(c_rot) + ly_l * math.cos(c_rot), 0))
                add_cylinder(f"BalcChair_Leg_{idx}_{lx_l:.1f}_{ly_l:.1f}", 0.02, 0.016, 0.20, 6, (cx + off.x, cy + off.y, 0.10), mats["metal_dark"], coll)

    add_potted_plant("BalcPlant_E1", (9.35, -3.45), 1.10, mats["pot_terracotta"], mats["soil"], mats["leaf_green"], coll, style="monstera")
    add_potted_plant("BalcPlant_E2", (9.35, -6.95), 0.90, mats["pot_stone"], mats["soil"], mats["leaf_olive"], coll, style="palm")


# ---------------------------------------------------------------------------
# Golden-Hour World Sky, Lighting & Preview Cameras
# ---------------------------------------------------------------------------
def add_point_light(name, loc, energy, color_srgb, radius, coll):
    ldata = bpy.data.lights.new(name=name, type="POINT")
    ldata.energy = energy
    ldata.color = rgba_from_srgb(*color_srgb)[:3]
    ldata.shadow_soft_size = radius
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    lobj.location = loc
    link_to_collection(lobj, coll)
    return lobj


def add_area_light(name, loc, target, energy, size, color_srgb, coll):
    ldata = bpy.data.lights.new(name=name, type="AREA")
    ldata.energy = energy
    ldata.size = size
    ldata.color = rgba_from_srgb(*color_srgb)[:3]
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    lobj.location = loc
    direction = Vector(target) - Vector(loc)
    lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    link_to_collection(lobj, coll)
    return lobj


def setup_world_and_lighting(light_coll):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 32
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 2
    scene.cycles.transparent_max_bounces = 6
    try:
        scene.cycles.use_denoising = True
    except Exception:
        pass

    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100

    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        try:
            scene.view_settings.view_transform = "Filmic"
            scene.view_settings.look = "None"
        except Exception:
            scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0.18

    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out_node = nt.nodes.new("ShaderNodeOutputWorld")
    bg_node = nt.nodes.new("ShaderNodeBackground")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sep_xyz = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")

    nt.links.new(tex_coord.outputs["Generated"], sep_xyz.inputs["Vector"])
    nt.links.new(sep_xyz.outputs["Z"], ramp.inputs["Fac"])

    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = rgba_from_srgb(245, 134, 68)
    e_peach = ramp.color_ramp.elements.new(0.06)
    e_peach.color = rgba_from_srgb(232, 112, 88)
    e_rose = ramp.color_ramp.elements.new(0.15)
    e_rose.color = rgba_from_srgb(154, 72, 118)
    e_twilight = ramp.color_ramp.elements.new(0.28)
    e_twilight.color = rgba_from_srgb(68, 52, 108)
    ramp.color_ramp.elements[1].position = 0.46
    ramp.color_ramp.elements[1].color = rgba_from_srgb(28, 36, 78)

    bg_node.inputs["Strength"].default_value = 0.95
    nt.links.new(ramp.outputs["Color"], bg_node.inputs["Color"])
    nt.links.new(bg_node.outputs["Background"], out_node.inputs["Surface"])

    sun_data = bpy.data.lights.new(name="Sun_GoldenHour", type="SUN")
    sun_data.energy = 4.2
    sun_data.angle = math.radians(2.8)
    sun_data.color = rgba_from_srgb(255, 186, 118)[:3]
    sun_obj = bpy.data.objects.new(name="Sun_GoldenHour", object_data=sun_data)
    sun_obj.location = (-10.0, -12.0, 5.5)
    sun_dir = Vector((0.5, 2.5, 0.0)) - sun_obj.location
    sun_obj.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()
    link_to_collection(sun_obj, light_coll)

    add_area_light("Light_MainLounge_Fill", (0.0, 2.2, 4.60), (0.0, 2.8, 0.3), 260.0, 5.5, (255, 224, 188), light_coll)
    add_area_light("Light_Stage_Key", (0.0, 4.6, 4.45), (0.0, 7.0, 2.2), 190.0, 4.5, (255, 214, 172), light_coll)
    add_area_light("Light_Screen_Bounce", (0.0, 6.8, 3.0), (0.0, 2.5, 1.0), 120.0, 3.8, (168, 198, 255), light_coll)

    for idx, py in enumerate((2.65, 3.75, 4.85)):
        add_point_light(f"Light_CafePendant_{idx}", (-7.79, py, 2.48), 90.0, (255, 206, 138), 0.35, light_coll)
    add_point_light("Light_CafeBack", (-9.0, 3.7, 2.4), 85.0, (255, 212, 152), 0.5, light_coll)

    # Carrom table & SW Corner warm lights
    add_point_light("Light_CarromLamp", (-7.15, -0.55, 2.55), 140.0, (255, 208, 142), 0.35, light_coll)
    add_point_light("Light_SW_ArcLamp", (-9.05, -1.35, 1.78), 75.0, (255, 202, 134), 0.35, light_coll)

    # Games Zone & Portal lights
    add_point_light("Light_Portal_Glow", (9.15, 4.80, 1.95), 110.0, (132, 178, 255), 0.55, light_coll)
    add_area_light("Light_GamesCorner_Fill", (7.1, 0.3, 4.45), (7.1, -0.2, 0.4), 190.0, 3.8, (255, 218, 176), light_coll)

    # Balcony warm lights
    add_point_light("Light_Balcony_Strings_W", (-6.2, -5.2, 3.05), 125.0, (255, 202, 128), 0.8, light_coll)
    add_point_light("Light_Balcony_Strings_E", (6.2, -5.2, 3.05), 125.0, (255, 202, 128), 0.8, light_coll)
    add_point_light("Light_Balcony_FireBowl", (7.15, -5.45, 0.72), 65.0, (255, 146, 62), 0.25, light_coll)
    add_point_light("Light_Balcony_Lantern", (-7.25, -5.35, 0.75), 55.0, (255, 198, 118), 0.22, light_coll)


def create_camera(name, loc, target, lens, coll):
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = lens
    cam_data.sensor_width = 36.0
    cam_obj = bpy.data.objects.new(name, cam_data)
    cam_obj.location = loc
    direction = Vector(target) - Vector(loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    link_to_collection(cam_obj, coll)
    return cam_obj


def setup_cameras(light_coll):
    return {
        "hero_wide": create_camera(
            "Cam_Hero_Wide",
            loc=(-3.20, -6.20, 2.45),
            target=(0.65, 3.20, 1.55),
            lens=20.0,
            coll=light_coll,
        ),
        "screen_stage": create_camera(
            "Cam_Screen_Stage",
            loc=(-1.55, -0.20, 2.05),
            target=(0.35, 7.00, 2.25),
            lens=23.0,
            coll=light_coll,
        ),
        "cafe_and_games": create_camera(
            "Cam_Cafe_And_Games",
            loc=(-8.65, 6.55, 2.65),
            target=(3.80, -0.75, 1.15),
            lens=20.0,
            coll=light_coll,
        ),
        "balcony_sunset": create_camera(
            "Cam_Balcony_Sunset",
            loc=(9.15, -6.80, 1.88),
            target=(-3.80, -3.20, 1.55),
            lens=20.0,
            coll=light_coll,
        ),
        "topdown_plan": create_camera(
            "Cam_TopDown_Plan",
            loc=(0.0, -9.8, 18.2),
            target=(0.0, 0.35, 0.0),
            lens=25.0,
            coll=light_coll,
        ),
        "avatars_scale": create_camera(
            "Cam_Avatars_Scale",
            loc=(-3.45, -4.35, 2.25),
            target=(1.35, 3.00, 1.30),
            lens=21.0,
            coll=light_coll,
        ),
        "carrom_closeup": create_camera(
            "Cam_Carrom_Closeup",
            loc=(-5.85, -1.85, 1.80),
            target=(-7.15, -0.55, 0.78),
            lens=34.0,
            coll=light_coll,
        ),
        "snakes_closeup": create_camera(
            "Cam_Snakes_Closeup",
            loc=(5.75, -1.05, 1.80),
            target=(7.05, 0.25, 0.78),
            lens=34.0,
            coll=light_coll,
        ),
    }


# ---------------------------------------------------------------------------
# Geometry & Three.js Integration Verification
# ---------------------------------------------------------------------------
def verify_hangout_space(env_coll):
    all_objs = list(env_coll.all_objects)
    mesh_objs = [o for o in all_objs if o.type == "MESH"]
    total_tris = 0
    min_co = Vector((1e9, 1e9, 1e9))
    max_co = Vector((-1e9, -1e9, -1e9))

    for obj in mesh_objs:
        for poly in obj.data.polygons:
            total_tris += max(1, len(poly.vertices) - 2)
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            min_co.x = min(min_co.x, wc.x)
            min_co.y = min(min_co.y, wc.y)
            min_co.z = min(min_co.z, wc.z)
            max_co.x = max(max_co.x, wc.x)
            max_co.y = max(max_co.y, wc.y)
            max_co.z = max(max_co.z, wc.z)

    screen = bpy.data.objects.get("Screen_Display")
    assert screen is not None, "Screen_Display object missing!"
    assert len(screen.data.uv_layers) > 0, "Screen_Display has no UV map!"
    uv_coords = [loop.uv for loop in screen.data.uv_layers[0].data]
    u_min = min(uv.x for uv in uv_coords)
    u_max = max(uv.x for uv in uv_coords)
    v_min = min(uv.y for uv in uv_coords)
    v_max = max(uv.y for uv in uv_coords)
    assert abs(u_min - 0.0) < 1e-4 and abs(u_max - 1.0) < 1e-4, f"Screen UV U range invalid: {u_min}..{u_max}"
    assert abs(v_min - 0.0) < 1e-4 and abs(v_max - 1.0) < 1e-4, f"Screen UV V range invalid: {v_min}..{v_max}"

    portal = bpy.data.objects.get("Games_Space_Portal")
    assert portal is not None, "Games_Space_Portal object missing!"

    print(
        f"HANGOUT_VERIFIED: objects={len(mesh_objs)}, triangles={total_tris}, "
        f"bounds=({min_co.x:.2f}..{max_co.x:.2f}, {min_co.y:.2f}..{max_co.y:.2f}, {min_co.z:.2f}..{max_co.z:.2f}), "
        f"Screen_Display UVs=[{u_min:.2f},{u_max:.2f}]x[{v_min:.2f},{v_max:.2f}]"
    )


# ---------------------------------------------------------------------------
# Temporary 15-Avatar Scale Placement (Only after exports!)
# ---------------------------------------------------------------------------
def place_scale_check_avatars(out_dir):
    root_dir = os.path.dirname(out_dir)
    boy_glb = os.path.join(root_dir, "Boy-1", "lowpoly_character.glb")
    girl_glb = os.path.join(root_dir, "Girl-1", "lowpoly_character.glb")

    if not (os.path.exists(boy_glb) and os.path.exists(girl_glb)):
        print("WARN: Boy-1 / Girl-1 GLB not found, skipping avatar scale check.")
        return False

    scale_coll = make_collection("Temp_Scale_Avatars")

    def import_template(filepath):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=filepath)
        imported = [o for o in bpy.data.objects if o not in before]
        clean_objs = []
        for o in imported:
            if o.type == "ARMATURE" or (o.parent is not None and (o.parent.type == "ARMATURE" or o.parent in imported)):
                if not o.name.startswith("Icosphere"):
                    link_to_collection(o, scale_coll)
                    clean_objs.append(o)
                    continue
            bpy.data.objects.remove(o, do_unlink=True)
        roots = [o for o in clean_objs if o.parent is None]
        return roots[0], clean_objs

    _, boy_objs = import_template(boy_glb)
    _, girl_objs = import_template(girl_glb)

    def get_root_min_z(objs):
        mz = 1e9
        bpy.context.view_layer.update()
        for o in objs:
            if o.type == "MESH":
                for c in o.bound_box:
                    wc = o.matrix_world @ Vector(c)
                    mz = min(mz, wc.z)
        return mz if mz < 1e8 else 0.0

    boy_z_off = -get_root_min_z(boy_objs)
    girl_z_off = -get_root_min_z(girl_objs)

    def spawn_avatar(template_objs, z_off, x, y, yaw_deg):
        bpy.ops.object.select_all(action="DESELECT")
        for o in template_objs:
            o.select_set(True)
        bpy.ops.object.duplicate(linked=False)
        dups = list(bpy.context.selected_objects)
        dup_roots = [o for o in dups if o.parent is None]
        for r in dup_roots:
            r.location = (x, y, z_off)
            r.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
        return dup_roots

    # 15 avatars distributed naturally across every zone
    placements = [
        # Stage presenter (Z = 0.20 stage deck)
        (boy_objs, boy_z_off + 0.20, 3.70, 6.38, -25),
        # Viewing Lounge (standing in spacious gap inside & around U-sofa)
        (girl_objs, girl_z_off, -1.85, 2.30, 175),
        (boy_objs, boy_z_off, -0.25, 2.30, 180),
        (girl_objs, girl_z_off, 1.75, 2.35, -165),
        (boy_objs, boy_z_off, 0.05, 4.35, 180),
        # Cafe Bar
        (girl_objs, girl_z_off, -6.30, 3.05, -95),
        (boy_objs, boy_z_off, -6.30, 4.25, -110),
        # Carrom Table Lounge (SW)
        (boy_objs, boy_z_off, -6.10, -0.55, -90),
        (girl_objs, girl_z_off, -8.20, -0.55, 90),
        # Snakes & Ladders & Arcades & Portal (East Wing)
        (boy_objs, boy_z_off, 7.05, 1.35, 180),
        (girl_objs, girl_z_off, 7.05, -0.85, 0),
        (boy_objs, boy_z_off, 8.68, -2.10, -90),
        (girl_objs, girl_z_off, 8.68, -1.22, -90),
        (boy_objs, boy_z_off, 8.20, 4.80, 95),
        # Sunset Balcony
        (girl_objs, girl_z_off, -1.30, -5.20, 15),
    ]
    for tmpl, z_off, px, py, yaw in placements:
        spawn_avatar(tmpl, z_off, px, py, yaw)

    for o in boy_objs + girl_objs:
        o.hide_render = True
        o.hide_viewport = True

    bpy.context.view_layer.update()
    return True


# ---------------------------------------------------------------------------
# Main Entry Point
# ---------------------------------------------------------------------------
def main():
    clear_scene()
    mats = build_materials()

    root_coll = make_collection("Hangout_Space")
    c_arch = make_collection("01_Architecture", root_coll)
    c_stage = make_collection("02_Stage_And_Screen", root_coll)
    c_lounge = make_collection("03_Main_Lounge", root_coll)
    c_cafe = make_collection("04_Cafe_Bar", root_coll)
    c_games = make_collection("05_Games_And_Music", root_coll)
    c_balcony = make_collection("06_Balcony_Lounge", root_coll)
    c_lights = make_collection("Lighting_And_Cameras")

    build_architecture(mats, c_arch)
    build_stage_and_screen(mats, c_stage)
    build_main_lounge(mats, c_lounge)
    build_cafe_bar_and_pool(mats, c_cafe)
    build_games_and_music(mats, c_games)
    build_balcony_lounge(mats, c_balcony)

    setup_world_and_lighting(c_lights)
    cams = setup_cameras(c_lights)

    bpy.context.view_layer.update()
    verify_hangout_space(root_coll)

    out_dir = os.path.dirname(os.path.abspath(__file__))
    blend_path = os.path.join(out_dir, "hangout_space.blend")
    glb_path = os.path.join(out_dir, "hangout_space.glb")
    fbx_path = os.path.join(out_dir, "hangout_space.fbx")

    bpy.context.scene.camera = cams["hero_wide"]
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in root_coll.all_objects:
        if obj.type == "MESH":
            obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        use_selection=True,
        export_apply=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    bpy.ops.export_scene.fbx(
        filepath=fbx_path,
        use_selection=True,
        apply_scale_options="FBX_SCALE_ALL",
    )

    def render_cam(cam_obj, filename):
        filepath = os.path.join(out_dir, filename)
        if os.path.exists(filepath):
            try:
                os.remove(filepath)
            except Exception:
                pass
        bpy.context.scene.camera = cam_obj
        bpy.context.scene.render.filepath = filepath
        bpy.ops.render.render(write_still=True)

    render_cam(cams["carrom_closeup"], "preview_carrom_table.png")
    render_cam(cams["snakes_closeup"], "preview_snakes_table.png")
    render_cam(cams["cafe_and_games"], "preview_cafe_and_games.png")

    ceiling_hide_objs = [o for o in c_arch.objects if o.name.startswith("Ceiling_")] + [
        o for o in c_balcony.objects if o.name.startswith("LoftString_")
    ]
    for o in ceiling_hide_objs:
        o.hide_render = True
    render_cam(cams["topdown_plan"], "preview_topdown_plan.png")
    for o in ceiling_hide_objs:
        o.hide_render = False

    print(f"SUCCESS: Generated spacious 20x15m Hangout_Space in {out_dir}")


if __name__ == "__main__":
    main()
