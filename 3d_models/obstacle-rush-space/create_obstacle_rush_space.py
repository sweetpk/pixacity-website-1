"""
Procedural Low-Poly 3D Obstacle Rush Course Generator for Pixacity (Blender 4.0.2)
Bright, Lively Fall Guys-Inspired Sky Stadium Course (~165 m, 5 Sections + 4 Checkpoints)
Built for 5-12 Simultaneous Players & 1-2 Minute Rounds.

Game-Ready Named Objects & Pivots:
  - Start_01 .. Start_12     : 12-slot starting grid medallions (Y = -2.6, +0.6; Z = 0.0)
  - Start_Gate_Bar           : Pivoted striped barrier at (0.0, 4.4, 0.65)
  - Checkpoint_01 .. _04     : Glowing cyan checkpoint arches & strips at Y = 33.0, 63.0, 103.5, 129.0
  - Sweeper_01               : Pivoted 2-arm padded rotating beam at exact origin (0.0, 76.2, 1.38)
  - Sweeper_02               : Pivoted 3-arm padded rotating beam at exact origin (0.0, 92.6, 1.38)
  - Finish_Line              : Checkered finish line strip at Y = 153.2, Z = 3.40
  - Podium_1st / _2nd / _3rd : Winners' podium blocks on Finish Plaza (Y = 160.2)

Collections:
  - 00_Start_Plaza
  - 01_Stepping_Stones
  - 02_The_Hurdles
  - 03_Rotating_Bars
  - 04_Narrow_Bridge
  - 05_Final_Stretch_And_Finish
  - 06_Sky_Decor

Usage:
  blender --background --python create_obstacle_rush_space.py
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix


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


def create_matte_material(name: str, r: int, g: int, b: int, roughness: float = 0.88, specular: float = 0.14):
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


def create_metal_material(name: str, r: int, g: int, b: int, metallic: float = 0.85, roughness: float = 0.25):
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


def create_emissive_material(name: str, r: int, g: int, b: int, strength: float = 3.0, base_factor: float = 0.85):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    color = rgba_from_srgb(r, g, b)
    base_col = rgba_from_srgb(int(r * base_factor), int(g * base_factor), int(b * base_factor))
    if bsdf:
        bsdf.inputs["Base Color"].default_value = base_col
        bsdf.inputs["Roughness"].default_value = 0.28
        set_bsdf_input(bsdf, ("Emission Color", "Emission"), color)
        set_bsdf_input(bsdf, ("Emission Strength",), strength)
    mat.diffuse_color = color
    return mat


def build_materials():
    return {
        # Glossy / Satin Candy Plastics
        "coral_pink": create_matte_material("Candy_CoralPink", 0xFF, 0x5C, 0x7A, roughness=0.38, specular=0.45),
        "sunny_yellow": create_matte_material("Candy_SunnyYellow", 0xFF, 0xD2, 0x3F, roughness=0.38, specular=0.45),
        "mint_teal": create_matte_material("Candy_MintTeal", 0x2E, 0xD4, 0xBF, roughness=0.40, specular=0.45),
        "sky_blue": create_matte_material("Candy_SkyBlue", 0x38, 0xA8, 0xF5, roughness=0.40, specular=0.45),
        "tangerine": create_matte_material("Candy_Tangerine", 0xFF, 0x8A, 0x3D, roughness=0.40, specular=0.45),
        "lavender": create_matte_material("Candy_Lavender", 0x9B, 0x6D, 0xFF, roughness=0.40, specular=0.45),
        "bubblegum": create_matte_material("Candy_Bubblegum", 0xFF, 0x8C, 0xC6, roughness=0.40, specular=0.45),
        "gloss_white": create_matte_material("Candy_GlossWhite", 0xF7, 0xF9, 0xFC, roughness=0.42, specular=0.42),
        "slate_navy": create_matte_material("Hull_SlateNavy", 0x27, 0x33, 0x52, roughness=0.48, specular=0.35),
        "check_dark": create_matte_material("Check_Dark", 0x23, 0x29, 0x3A, roughness=0.45, specular=0.38),
        # Clouds & Metals
        "cloud_white": create_matte_material("Cloud_White", 0xFF, 0xFD, 0xF9, roughness=0.94, specular=0.05),
        "cloud_pastel": create_matte_material("Cloud_Pastel", 0xEE, 0xF6, 0xFF, roughness=0.94, specular=0.05),
        "trophy_gold": create_metal_material("Metal_TrophyGold", 0xF5, 0xC0, 0x32, metallic=0.85, roughness=0.24),
        "silver_metal": create_metal_material("Metal_Silver", 0xD2, 0xDC, 0xE8, metallic=0.85, roughness=0.26),
        "bronze_metal": create_metal_material("Metal_Bronze", 0xD9, 0x82, 0x4B, metallic=0.80, roughness=0.30),
        # Emissive Game-Show Accents
        "glow_red": create_emissive_material("Glow_Red", 0xFF, 0x3B, 0x4E, strength=3.0),
        "glow_yellow": create_emissive_material("Glow_Yellow", 0xFF, 0xD4, 0x3B, strength=3.0),
        "glow_green": create_emissive_material("Glow_Green", 0x2E, 0xE8, 0x80, strength=3.0),
        "glow_cyan": create_emissive_material("Glow_Cyan", 0x48, 0xE5, 0xFF, strength=2.6),
        "glow_gold": create_emissive_material("Glow_Gold", 0xFF, 0xE1, 0x69, strength=2.4),
    }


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


def add_cylinder(name, radius1, radius2, depth, segments, center, material, collection, rot=(0, 0, 0), cap_ends=True, cast_shadow=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=cap_ends, cap_tris=False, segments=segments,
        radius1=radius1, radius2=radius2, depth=depth
    )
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


def add_prism_ramp(name, p_start, p_end, width, z_start, z_end, deck_thick, material, collection, hull_mat=None):
    """Smooth walkable ramp deck between p_start(z_start) and p_end(z_end) with tapered underside hull."""
    sx, sy = p_start
    ex, ey = p_end
    dx, dy = ex - sx, ey - sy
    length = math.hypot(dx, dy)
    ux, uy = dx / length, dy / length
    nx, ny = -uy * (width * 0.5), ux * (width * 0.5)

    v = [
        (sx - nx, sy - ny, z_start - deck_thick),
        (sx + nx, sy + ny, z_start - deck_thick),
        (ex + nx, ey + ny, z_end - deck_thick),
        (ex - nx, ey - ny, z_end - deck_thick),
        (sx - nx, sy - ny, z_start),
        (sx + nx, sy + ny, z_start),
        (ex + nx, ey + ny, z_end),
        (ex - nx, ey - ny, z_end),
    ]
    faces = [
        (0, 3, 2, 1),
        (4, 5, 6, 7),
        (0, 1, 5, 4),
        (2, 3, 7, 6),
        (0, 4, 7, 3),
        (1, 2, 6, 5),
    ]
    ramp_obj = add_pydata_mesh(name, v, faces, material=material, collection=collection)

    if hull_mat is not None:
        hnx, hny = -uy * (width * 0.36), ux * (width * 0.36)
        hv = [
            (sx - hnx, sy - hny, z_start - deck_thick - 0.55),
            (sx + hnx, sy + hny, z_start - deck_thick - 0.55),
            (ex + hnx, ey + hny, z_end - deck_thick - 0.55),
            (ex - hnx, ey - hny, z_end - deck_thick - 0.55),
            (sx - nx * 0.92, sy - ny * 0.92, z_start - deck_thick),
            (sx + nx * 0.92, sy + ny * 0.92, z_start - deck_thick),
            (ex + nx * 0.92, ey + ny * 0.92, z_end - deck_thick),
            (ex - nx * 0.92, ey - ny * 0.92, z_end - deck_thick),
        ]
        add_pydata_mesh(f"{name}_Hull", hv, faces, material=hull_mat, collection=collection)
    return ramp_obj


def build_pivoted_mesh(name, parts, pivot_xyz, collection, cast_shadow=True):
    """
    Combines multiple primitive parts into ONE multi-material mesh object whose
    object origin sits cleanly at pivot_xyz (ideal for Three.js rotation/animation).
    Each entry in `parts` is a dict:
      - type: "box" or "cylinder"
      - mat: bpy.types.Material
      - local_pos: (lx, ly, lz) relative to pivot_xyz
      - rot: (rx, ry, rz) optional Euler radians
      - for box: size=(sx, sy, sz), bevel=0.0
      - for cylinder: r1, r2, depth, segments
    """
    bm = bmesh.new()
    mat_list = []
    mat_index = {}

    for part in parts:
        mat = part["mat"]
        if mat not in mat_index:
            mat_index[mat] = len(mat_list)
            mat_list.append(mat)
        m_idx = mat_index[mat]

        sub = bmesh.new()
        if part["type"] == "box":
            bmesh.ops.create_cube(sub, size=1.0)
            bmesh.ops.scale(sub, vec=part["size"], verts=sub.verts)
            bev = part.get("bevel", 0.0)
            if bev > 0.0:
                bmesh.ops.bevel(sub, geom=list(sub.edges), offset=bev, segments=1, affect="EDGES", clamp_overlap=True)
        elif part["type"] == "cylinder":
            bmesh.ops.create_cone(
                sub,
                cap_ends=True,
                cap_tris=False,
                segments=part.get("segments", 12),
                radius1=part["r1"],
                radius2=part["r2"],
                depth=part["depth"],
            )
        elif part["type"] == "icosphere":
            bmesh.ops.create_icosphere(sub, subdivisions=part.get("subdivisions", 1), radius=part["radius"])
            if "scale" in part:
                bmesh.ops.scale(sub, vec=part["scale"], verts=sub.verts)

        rx, ry, rz = part.get("rot", (0.0, 0.0, 0.0))
        xform = Matrix.Translation(part["local_pos"]) @ Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rx, 4, "X")
        bmesh.ops.transform(sub, matrix=xform, verts=sub.verts)

        vert_map = {}
        for v in sub.verts:
            vert_map[v] = bm.verts.new(v.co)
        for f in sub.faces:
            try:
                nf = bm.faces.new([vert_map[v] for v in f.verts])
                nf.material_index = m_idx
                nf.smooth = False
            except ValueError:
                pass
        sub.free()

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = pivot_xyz
    for m in mat_list:
        obj.data.materials.append(m)
    obj.visible_shadow = cast_shadow
    link_to_collection(obj, collection)
    return obj


def add_floating_deck(prefix, x0, x1, y0, y1, top_z, top_mat, trim_mat, hull_mat, coll, deck_h=0.68, hull_h=0.72):
    """Builds a chunky Fall Guys-style floating deck: bright top plate, white bumper rim, tapered slate hull."""
    # Main top slab
    add_box_bounds(f"{prefix}_Deck", x0, x1, y0, y1, top_z - deck_h, top_z, top_mat, coll)
    # Chunky outer bumper collar sitting cleanly around the lower half of the slab (no coplanar top!)
    add_box_bounds(f"{prefix}_Collar", x0 - 0.16, x1 + 0.16, y0 - 0.16, y1 + 0.16, top_z - deck_h - 0.06, top_z - 0.16, trim_mat, coll)
    # Tapered underside hull
    hx0, hx1 = x0 + 0.75, x1 - 0.75
    hy0, hy1 = y0 + 0.75, y1 - 0.75
    if hx1 > hx0 and hy1 > hy0:
        z_top = top_z - deck_h - 0.06
        z_bot = z_top - hull_h
        tx0, tx1 = x0 + 0.10, x1 - 0.10
        ty0, ty1 = y0 + 0.10, y1 - 0.10
        v = [
            (hx0, hy0, z_bot), (hx1, hy0, z_bot), (hx1, hy1, z_bot), (hx0, hy1, z_bot),
            (tx0, ty0, z_top), (tx1, ty0, z_top), (tx1, ty1, z_top), (tx0, ty1, z_top),
        ]
        f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        add_pydata_mesh(f"{prefix}_Hull", v, f, material=hull_mat, collection=coll)


def add_checkpoint_arch(name, y_pos, z_deck, width, mats, coll):
    """Builds a bright glowing cyan Checkpoint Arch + flush checkpoint strip."""
    half_w = width * 0.5
    # Flush glowing cyan activation strip on deck (Z = z_deck + 0.015)
    add_box(name, (width - 1.2, 0.90, 0.03), (0.0, y_pos, z_deck + 0.015), mats["glow_cyan"], coll, cast_shadow=False)

    # Left & Right Chunky Pillars + Glowing Rings
    for sgn, side in ((-1.0, "L"), (1.0, "R")):
        px = sgn * (half_w - 0.55)
        add_cylinder(f"{name}_PillarBase_{side}", 0.52, 0.44, 0.40, 8, (px, y_pos, z_deck + 0.20), mats["gloss_white"], coll)
        add_cylinder(f"{name}_Pillar_{side}", 0.34, 0.32, 3.80, 8, (px, y_pos, z_deck + 2.30), mats["mint_teal"], coll)
        add_cylinder(f"{name}_GlowBand_{side}", 0.38, 0.38, 0.28, 8, (px, y_pos, z_deck + 2.30), mats["glow_cyan"], coll, cast_shadow=False)
        add_icosphere(f"{name}_TopOrb_{side}", 0.36, 1, (px, y_pos, z_deck + 4.42), (1.0, 1.0, 1.0), mats["sunny_yellow"], coll)

    # Top Banner Crossbeam
    add_box(f"{name}_CrossBeam", (width - 0.9, 0.56, 0.68), (0.0, y_pos, z_deck + 4.15), mats["gloss_white"], coll, bevel=0.06)
    add_box(f"{name}_BannerInset", (width - 1.7, 0.62, 0.38), (0.0, y_pos, z_deck + 4.15), mats["glow_cyan"], coll, cast_shadow=False)


def add_bumper_post(name, x, y, z_deck, height, main_mat, cap_mat, coll):
    add_cylinder(f"{name}_Base", 0.36, 0.34, 0.16, 10, (x, y, z_deck + 0.08), cap_mat, coll)
    add_cylinder(f"{name}_Body", 0.30, 0.30, height - 0.24, 10, (x, y, z_deck + 0.16 + (height - 0.24) * 0.5), main_mat, coll)
    add_icosphere(f"{name}_Cap", 0.31, 1, (x, y, z_deck + height - 0.06), (1.0, 1.0, 0.72), cap_mat, coll)


# ---------------------------------------------------------------------------
# 0. Start Plaza + 12 Start Pads + Countdown Arch + Start_Gate_Bar
# ---------------------------------------------------------------------------
def build_start_plaza(mats, coll):
    # Main floating deck: X in [-8.0, +8.0], Y in [-6.0, +6.0], Z = 0.0
    add_floating_deck("StartPlaza", -8.0, 8.0, -6.0, 6.0, 0.0, mats["sky_blue"], mats["gloss_white"], mats["slate_navy"], coll, deck_h=0.80, hull_h=0.80)

    # Padded side & back bumper rails (open at front Y=+6.0 into Stepping Stones)
    add_box_bounds("Start_Rail_Back", -8.0, 8.0, -6.0, -5.45, 0.0, 0.72, mats["gloss_white"], coll, bevel=0.06)
    add_box_bounds("Start_Rail_L", -8.0, -7.45, -5.45, 6.0, 0.0, 0.72, mats["gloss_white"], coll, bevel=0.06)
    add_box_bounds("Start_Rail_R", 7.45, 8.0, -5.45, 6.0, 0.0, 0.72, mats["gloss_white"], coll, bevel=0.06)
    # Coral bumper top cushions along side rails
    add_box_bounds("Start_RailCap_L", -7.92, -7.53, -5.35, 5.90, 0.72, 0.86, mats["coral_pink"], coll)
    add_box_bounds("Start_RailCap_R", 7.53, 7.92, -5.35, 5.90, 0.72, 0.86, mats["coral_pink"], coll)

    # Decorative bright lane chevrons inlaid on deck
    for idx, cy in enumerate((-4.2, -1.0, 2.4)):
        add_box(f"Start_Stripe_{idx}", (12.6, 0.36, 0.016), (0.0, cy, 0.008), mats["sunny_yellow"], coll, cast_shadow=False)

    # 12 Starting Grid Medallions (2 rows of 6)
    xs = [-5.5, -3.3, -1.1, 1.1, 3.3, 5.5]
    ys = [-2.6, 0.6]
    pad_idx = 1
    for py in ys:
        for px in xs:
            sname = f"Start_{pad_idx:02d}"
            add_cylinder(sname, 0.66, 0.70, 0.024, 8, (px, py, 0.012), mats["coral_pink"], coll, cast_shadow=False)
            add_cylinder(f"{sname}_Center", 0.46, 0.46, 0.038, 8, (px, py, 0.019), mats["gloss_white"], coll, cast_shadow=False)
            pad_idx += 1

    # Giant START Countdown Arch at Y = +4.4
    for sgn, side in ((-1.0, "L"), (1.0, "R")):
        px = sgn * 7.05
        add_cylinder(f"StartArch_Base_{side}", 0.78, 0.68, 0.55, 10, (px, 4.4, 0.275), mats["gloss_white"], coll)
        add_cylinder(f"StartArch_Pillar_{side}", 0.52, 0.48, 5.20, 10, (px, 4.4, 3.15), mats["coral_pink"], coll)
        add_cylinder(f"StartArch_Ring_{side}", 0.58, 0.58, 0.32, 10, (px, 4.4, 3.15), mats["sunny_yellow"], coll)
        add_icosphere(f"StartArch_Top_{side}", 0.56, 1, (px, 4.4, 6.05), (1.0, 1.0, 0.95), mats["gloss_white"], coll)

    # Header Bridge & 3 Glowing Countdown Lights (Red, Yellow, Green)
    add_box("StartArch_Header", (14.4, 0.85, 1.15), (0.0, 4.4, 5.65), mats["slate_navy"], coll, bevel=0.08)
    add_box("StartArch_TrimTop", (14.6, 0.92, 0.22), (0.0, 4.4, 6.32), mats["sunny_yellow"], coll)
    for lx, lmat, lname in ((-1.6, mats["glow_red"], "Red"), (0.0, mats["glow_yellow"], "Yellow"), (1.6, mats["glow_green"], "Green")):
        add_cylinder(f"StartArch_LightPod_{lname}", 0.40, 0.40, 0.96, 12, (lx, 4.4, 5.65), mats["gloss_white"], coll, rot=(math.pi * 0.5, 0.0, 0.0))
        add_icosphere(f"StartArch_Light_{lname}", 0.32, 1, (lx, 4.4, 5.65), (1.0, 1.45, 1.0), lmat, coll, cast_shadow=False)

    # Start_Gate_Bar: single multi-material pivoted mesh at (0.0, 4.4, 0.65)
    gate_parts = []
    num_segs = 11
    seg_w = 13.0 / num_segs
    for i in range(num_segs):
        sx = -6.5 + (i + 0.5) * seg_w
        mat = mats["sunny_yellow"] if i % 2 == 0 else mats["coral_pink"]
        gate_parts.append({
            "type": "box",
            "size": (seg_w, 0.30, 0.38),
            "local_pos": (sx, 0.0, 0.0),
            "mat": mat,
        })
    for sgn in (-1.0, 1.0):
        gate_parts.append({
            "type": "cylinder",
            "r1": 0.24,
            "r2": 0.24,
            "depth": 0.42,
            "segments": 10,
            "local_pos": (sgn * 6.55, 0.0, 0.0),
            "rot": (0.0, math.pi * 0.5, 0.0),
            "mat": mats["gloss_white"],
        })
    build_pivoted_mesh("Start_Gate_Bar", gate_parts, (0.0, 4.4, 0.65), coll)


# ---------------------------------------------------------------------------
# 1. Section 1: The Stepping Stones (17 Floating Pads, Y in [7.6, 31.2])
# ---------------------------------------------------------------------------
def build_stepping_stones(mats, coll):
    stone_mats = [mats["mint_teal"], mats["coral_pink"], mats["sunny_yellow"], mats["lavender"], mats["tangerine"]]
    # 5 rows creating multiple jump routes for 5-12 players with 1.45-1.85m jumpable gaps
    rows = [
        # (y, z_top, radius, segments, x_list)
        (9.4,  0.05, 2.05, 6, [-4.5, 0.0, 4.5]),
        (13.9, 0.22, 1.78, 8, [-5.9, -2.0, 2.0, 5.9]),
        (18.5, 0.40, 1.95, 6, [-4.3, 0.0, 4.3]),
        (23.1, 0.58, 1.75, 8, [-5.4, -1.8, 1.8, 5.4]),
        (27.5, 0.74, 1.95, 6, [-3.9, 0.0, 3.9]),
    ]
    stone_idx = 1
    for r_idx, (ry, rz, rad, segs, xs) in enumerate(rows):
        for c_idx, rx in enumerate(xs):
            top_mat = stone_mats[(r_idx + c_idx) % len(stone_mats)]
            sname = f"StepStone_{stone_idx:02d}"
            # Top candy pad
            add_cylinder(sname, rad, rad * 0.98, 0.44, segs, (rx, ry, rz - 0.22), top_mat, coll)
            # Crisp white bumper collar below top cap
            add_cylinder(f"{sname}_Rim", rad + 0.14, rad + 0.12, 0.20, segs, (rx, ry, rz - 0.36), mats["gloss_white"], coll)
            # Tapered navy floating underside hull
            add_cylinder(f"{sname}_Hull", rad * 0.55, rad * 0.94, 0.72, segs, (rx, ry, rz - 0.82), mats["slate_navy"], coll)
            stone_idx += 1


# ---------------------------------------------------------------------------
# 2. Section 2: Checkpoint 1 -> The Hurdles -> Checkpoint 2
# ---------------------------------------------------------------------------
def build_padded_hurdle(name, cx, cy, z_deck, width, height, body_mat, mats, coll):
    """Chunky padded Fall Guys hurdle with rounded top cushion and weighted feet."""
    # Foot pads
    for sgn in (-1.0, 1.0):
        fx = cx + sgn * (width * 0.5 - 0.25)
        add_box(f"{name}_Foot_{sgn}", (0.36, 0.68, 0.14), (fx, cy, z_deck + 0.07), mats["gloss_white"], coll)
    # Main lower wall body
    body_h = height - 0.22
    add_box(f"{name}_Body", (width, 0.36, body_h), (cx, cy, z_deck + body_h * 0.5), body_mat, coll)
    # Thick glossy white rounded-top foam bolster
    add_cylinder(f"{name}_TopBolster", 0.21, 0.21, width + 0.08, 8, (cx, cy, z_deck + height - 0.18), mats["gloss_white"], coll, rot=(0.0, math.pi * 0.5, 0.0))


def build_the_hurdles(mats, coll):
    z = 0.80
    # Checkpoint 1 Deck (Y in [31.0, 37.2], X in [-7.0, +7.0])
    add_floating_deck("CP1_Deck", -7.0, 7.0, 31.0, 37.2, z, mats["mint_teal"], mats["gloss_white"], mats["slate_navy"], coll)
    add_checkpoint_arch("Checkpoint_01", 33.2, z, 13.6, mats, coll)

    # Main Hurdle Sprint Track (Y in [37.2, 61.2], X in [-6.3, +6.3])
    add_floating_deck("HurdleTrack", -6.3, 6.3, 37.2, 61.2, z, mats["sky_blue"], mats["gloss_white"], mats["slate_navy"], coll)
    # Track lane divider stripes (flush Z = z + 0.012)
    for lx in (-2.2, 2.2):
        add_box(f"HurdleLane_{lx}", (0.22, 23.2, 0.02), (lx, 49.2, z + 0.010), mats["gloss_white"], coll, cast_shadow=False)
    # Side bumper rails
    for sgn, side in ((-1.0, "L"), (1.0, "R")):
        rx = sgn * 6.02
        add_box(f"HurdleRail_{side}", (0.48, 24.0, 0.68), (rx, 49.2, z + 0.34), mats["gloss_white"], coll, bevel=0.05)
        add_box(f"HurdleRailTop_{side}", (0.34, 23.8, 0.14), (rx, 49.2, z + 0.74), mats["sunny_yellow"], coll)

    # 5 Staggered Padded Hurdle Rows (jump-friendly heights 0.72 - 0.84m)
    # Row 1 (Y = 40.5): Full-width coral hurdle
    build_padded_hurdle("Hurdle_R1", 0.0, 40.5, z, 11.2, 0.72, mats["coral_pink"], mats, coll)

    # Row 2 (Y = 45.0): 3-lane split with 2 chunky bumper bollards
    build_padded_hurdle("Hurdle_R2_L", -3.9, 45.0, z, 3.2, 0.82, mats["sunny_yellow"], mats, coll)
    build_padded_hurdle("Hurdle_R2_C", 0.0, 45.0, z, 3.0, 0.70, mats["mint_teal"], mats, coll)
    build_padded_hurdle("Hurdle_R2_R", 3.9, 45.0, z, 3.2, 0.82, mats["sunny_yellow"], mats, coll)
    add_bumper_post("Hurdle_Bollard_L", -1.9, 45.0, z, 1.35, mats["coral_pink"], mats["gloss_white"], coll)
    add_bumper_post("Hurdle_Bollard_R", 1.9, 45.0, z, 1.35, mats["coral_pink"], mats["gloss_white"], coll)

    # Row 3 (Y = 49.5): Staggered 3-lane lavender/tangerine hurdles
    build_padded_hurdle("Hurdle_R3_L", -3.8, 48.9, z, 3.4, 0.78, mats["lavender"], mats, coll)
    build_padded_hurdle("Hurdle_R3_C", 0.0, 50.2, z, 3.6, 0.78, mats["tangerine"], mats, coll)
    build_padded_hurdle("Hurdle_R3_R", 3.8, 48.9, z, 3.4, 0.78, mats["lavender"], mats, coll)

    # Row 4 (Y = 54.0): Full-width turquoise hurdle with accent pillows
    build_padded_hurdle("Hurdle_R4", 0.0, 54.0, z, 11.2, 0.80, mats["mint_teal"], mats, coll)

    # Row 5 (Y = 58.5): Twin tangerine hurdles + central bumper post
    build_padded_hurdle("Hurdle_R5_L", -3.2, 58.5, z, 4.6, 0.74, mats["tangerine"], mats, coll)
    build_padded_hurdle("Hurdle_R5_R", 3.2, 58.5, z, 4.6, 0.74, mats["tangerine"], mats, coll)
    add_bumper_post("Hurdle_Bollard_C", 0.0, 58.5, z, 1.40, mats["sunny_yellow"], mats["gloss_white"], coll)

    # Checkpoint 2 Deck (Y in [61.2, 67.2], X in [-7.0, +7.0])
    add_floating_deck("CP2_Deck", -7.0, 7.0, 61.2, 67.2, z, mats["mint_teal"], mats["gloss_white"], mats["slate_navy"], coll)
    add_checkpoint_arch("Checkpoint_02", 63.4, z, 13.6, mats, coll)


# ---------------------------------------------------------------------------
# 3. Section 3: The Rotating Bars (2 Circular Arenas + Pivoted Sweepers) + CP3
# ---------------------------------------------------------------------------
def build_sweeper_arena(name, cy, z_deck, radius, main_mat, ring_mat, mats, coll):
    add_cylinder(f"{name}_Deck", radius, radius * 0.99, 0.68, 16, (0.0, cy, z_deck - 0.34), main_mat, coll)
    add_cylinder(f"{name}_Rim", radius + 0.18, radius + 0.16, 0.22, 16, (0.0, cy, z_deck - 0.44), mats["gloss_white"], coll)
    add_cylinder(f"{name}_Hull", radius * 0.56, radius * 0.94, 0.85, 16, (0.0, cy, z_deck - 1.06), mats["slate_navy"], coll)
    # Concentric non-overlapping floor ring inlay (WebGL-safe >=16mm separation)
    add_cylinder(f"{name}_RingInlay", radius * 0.64, radius * 0.64, 0.020, 16, (0.0, cy, z_deck + 0.010), ring_mat, coll, cast_shadow=False)
    add_cylinder(f"{name}_InnerDisk", radius * 0.44, radius * 0.44, 0.036, 16, (0.0, cy, z_deck + 0.018), main_mat, coll, cast_shadow=False)
    # Stationary central hub base plinth (sits beneath sweeper pivot)
    add_cylinder(f"{name}_CenterBase", 1.15, 1.02, 0.44, 12, (0.0, cy, z_deck + 0.22), mats["gloss_white"], coll)


def build_pivoted_sweeper(name, pivot_xyz, num_arms, arm_len, arm_mat1, arm_mat2, cap_mat, mats, coll):
    """Builds a single multi-material Sweeper_XX mesh with exact object origin at pivot_xyz."""
    parts = [
        # Central rotating cap & dome
        {"type": "cylinder", "r1": 0.98, "r2": 0.86, "depth": 0.46, "segments": 12, "local_pos": (0.0, 0.0, 0.06), "mat": mats["gloss_white"]},
        {"type": "icosphere", "radius": 0.72, "subdivisions": 1, "scale": (1.0, 1.0, 0.65), "local_pos": (0.0, 0.0, 0.34), "mat": cap_mat},
    ]
    # Striped padded foam arms radiating from center (beam center Z_local = 0.0 => Z_world = pivot_z = 1.38 = 0.58m above deck!)
    num_stripes = 5
    start_r = 0.88
    seg_len = (arm_len - start_r) / num_stripes
    for a_idx in range(num_arms):
        ang = (2.0 * math.pi * a_idx) / num_arms
        ux, uy = math.cos(ang), math.sin(ang)
        # Cylinder axis in local mesh space rotated onto (ux, uy, 0)
        rot_q = Vector((0, 0, 1)).rotation_difference(Vector((ux, uy, 0.0))).to_euler()
        for s_idx in range(num_stripes):
            r_mid = start_r + (s_idx + 0.5) * seg_len
            parts.append({
                "type": "cylinder",
                "r1": 0.21,
                "r2": 0.21,
                "depth": seg_len,
                "segments": 10,
                "local_pos": (ux * r_mid, uy * r_mid, 0.0),
                "rot": (rot_q.x, rot_q.y, rot_q.z),
                "mat": arm_mat1 if s_idx % 2 == 0 else arm_mat2,
            })
        # Cushioned end cap
        parts.append({
            "type": "icosphere",
            "radius": 0.25,
            "subdivisions": 1,
            "local_pos": (ux * (arm_len + 0.05), uy * (arm_len + 0.05), 0.0),
            "mat": cap_mat,
        })
    return build_pivoted_mesh(name, parts, pivot_xyz, coll)


def build_rotating_bars(mats, coll):
    z = 0.80
    # Entry Bridge (tucked cleanly to Y = 69.10 with top Z = 0.79 to avoid coplanar Z-fighting with SpinArena_01)
    add_floating_deck("SpinEntry_Bridge", -3.4, 3.4, 67.2, 69.15, z - 0.01, mats["gloss_white"], mats["sunny_yellow"], mats["slate_navy"], coll, deck_h=0.58, hull_h=0.55)

    # Spinner Arena 1 (center Y = 76.2, R = 7.2) + Sweeper_01 (2-arm, pivot (0, 76.2, 1.38))
    build_sweeper_arena("SpinArena_01", 76.2, z, 7.2, mats["sunny_yellow"], mats["coral_pink"], mats, coll)
    build_pivoted_sweeper("Sweeper_01", (0.0, 76.2, z + 0.58), 2, 6.85, mats["coral_pink"], mats["gloss_white"], mats["lavender"], mats, coll)

    # Mid Connector Deck (Y in [83.25, 85.55], top Z = 0.79 -> zero Z-fighting with circular arenas)
    add_floating_deck("SpinMid_Deck", -3.2, 3.2, 83.25, 85.55, z - 0.01, mats["gloss_white"], mats["mint_teal"], mats["slate_navy"], coll, deck_h=0.58, hull_h=0.55)
    add_bumper_post("SpinMid_Post_L", -2.55, 84.4, z - 0.01, 1.20, mats["coral_pink"], mats["gloss_white"], coll)
    add_bumper_post("SpinMid_Post_R", 2.55, 84.4, z - 0.01, 1.20, mats["coral_pink"], mats["gloss_white"], coll)

    # Spinner Arena 2 (center Y = 92.6, R = 7.2) + Sweeper_02 (3-arm, pivot (0, 92.6, 1.38))
    build_sweeper_arena("SpinArena_02", 92.6, z, 7.2, mats["bubblegum"], mats["sky_blue"], mats, coll)
    build_pivoted_sweeper("Sweeper_02", (0.0, 92.6, z + 0.58), 3, 6.85, mats["sunny_yellow"], mats["coral_pink"], mats["mint_teal"], mats, coll)

    # Exit Bridge (Y in [99.65, 101.85], top Z = 0.79) -> Checkpoint 3 Deck (Y in [101.8, 107.4])
    add_floating_deck("SpinExit_Bridge", -3.4, 3.4, 99.65, 101.85, z - 0.01, mats["gloss_white"], mats["sunny_yellow"], mats["slate_navy"], coll, deck_h=0.58, hull_h=0.55)
    add_floating_deck("CP3_Deck", -6.5, 6.5, 101.8, 107.4, z, mats["mint_teal"], mats["gloss_white"], mats["slate_navy"], coll)
    add_checkpoint_arch("Checkpoint_03", 104.0, z, 12.6, mats, coll)


# ---------------------------------------------------------------------------
# 4. Section 4: The Narrow Bridge (Y in [107.4, 132.4], Z = 0.80 -> 1.60)
# ---------------------------------------------------------------------------
def build_narrow_bridge_segment(name, p0, p1, width, z0, z1, mats, coll):
    """Precision open-sided narrow plank ramp with bright yellow edge warning stripes."""
    add_prism_ramp(name, p0, p1, width, z0, z1, 0.44, mats["gloss_white"], coll, hull_mat=mats["slate_navy"])
    # Center coral stripe slightly proud (+0.012m)
    sx, sy = p0
    ex, ey = p1
    dx, dy = ex - sx, ey - sy
    length = math.hypot(dx, dy)
    ux, uy = dx / length, dy / length
    nx, ny = -uy * 0.24, ux * 0.24
    v = [
        (sx - nx, sy - ny, z0),
        (sx + nx, sy + ny, z0),
        (ex + nx, ey + ny, z1),
        (ex - nx, ey - ny, z1),
        (sx - nx, sy - ny, z0 + 0.018),
        (sx + nx, sy + ny, z0 + 0.018),
        (ex + nx, ey + ny, z1 + 0.018),
        (ex - nx, ey - ny, z1 + 0.018),
    ]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (0, 4, 7, 3), (1, 2, 6, 5)]
    add_pydata_mesh(f"{name}_Stripe", v, faces, material=mats["coral_pink"], collection=coll, cast_shadow=False)


def build_narrow_bridge(mats, coll):
    # Segment A: Straight ramp (0, 107.4, 0.80) -> (0, 114.4, 1.15), width 1.85m
    build_narrow_bridge_segment("Bridge_SegA", (0.0, 107.4), (0.0, 114.4), 1.85, 0.80, 1.15, mats, coll)

    # Midpoint Precision Breather Pad (Y in [114.4, 117.4], Z = 1.15)
    add_floating_deck("Bridge_MidIsland", -1.85, 1.85, 114.4, 117.4, 1.15, mats["sunny_yellow"], mats["gloss_white"], mats["slate_navy"], coll, deck_h=0.52, hull_h=0.58)
    add_bumper_post("Bridge_MidPost_L", -1.45, 115.9, 1.15, 0.85, mats["coral_pink"], mats["gloss_white"], coll)
    add_bumper_post("Bridge_MidPost_R", 1.45, 115.9, 1.15, 0.85, mats["coral_pink"], mats["gloss_white"], coll)

    # Segment B: Gentle 3-part chicane over open pit (width 1.65m, Z = 1.15 -> 1.60; turn pads proud +16mm)
    build_narrow_bridge_segment("Bridge_Chicane_1", (0.0, 117.4), (1.75, 120.8), 1.65, 1.15, 1.30, mats, coll)
    add_cylinder("Bridge_Pivot_1", 1.05, 1.00, 0.46, 8, (1.75, 120.8, 1.316 - 0.23), mats["sunny_yellow"], coll)
    build_narrow_bridge_segment("Bridge_Chicane_2", (1.75, 120.8), (1.75, 124.0), 1.65, 1.30, 1.45, mats, coll)
    add_cylinder("Bridge_Pivot_2", 1.05, 1.00, 0.46, 8, (1.75, 124.0, 1.466 - 0.23), mats["sunny_yellow"], coll)
    build_narrow_bridge_segment("Bridge_Chicane_3", (1.75, 124.0), (0.0, 127.4), 1.65, 1.45, 1.60, mats, coll)

    # Checkpoint 4 Deck (Y in [127.4, 132.4], Z = 1.60)
    add_floating_deck("CP4_Deck", -6.5, 6.5, 127.4, 132.4, 1.60, mats["mint_teal"], mats["gloss_white"], mats["slate_navy"], coll)
    add_checkpoint_arch("Checkpoint_04", 129.2, 1.60, 12.6, mats, coll)


# ---------------------------------------------------------------------------
# 5. Section 5: Final Stretch, Grand Finish Arch + Crown & Winners' Podium
# ---------------------------------------------------------------------------
def build_final_stretch_and_finish(mats, coll):
    # 3 Rising Final Jump Platforms (1.50m gaps, +0.40m per step)
    steps = [
        ("FinalStep_01", -4.6, 4.6, 133.9, 137.0, 2.00, mats["sunny_yellow"]),
        ("FinalStep_02", -4.2, 4.2, 138.5, 141.6, 2.40, mats["coral_pink"]),
        ("FinalStep_03", -4.8, 4.8, 143.1, 146.4, 2.80, mats["mint_teal"]),
    ]
    for sname, x0, x1, y0, y1, sz, smat in steps:
        add_floating_deck(sname, x0, x1, y0, y1, sz, smat, mats["gloss_white"], mats["slate_navy"], coll, deck_h=0.62, hull_h=0.65)

    # Cheeky final low padded hurdle on FinalStep_02
    build_padded_hurdle("Final_LastHurdle", 0.0, 140.05, 2.40, 7.6, 0.70, mats["lavender"], mats, coll)

    # Final Victory Ramp (1.40m final jump onto uphill sprint Z = 2.80 -> 3.40)
    add_prism_ramp("Final_VictoryRamp", (0.0, 147.8), (0.0, 151.6), 11.4, 2.80, 3.40, 0.65, mats["sky_blue"], coll, hull_mat=mats["slate_navy"])
    # Rainbow lane chevrons on Victory Ramp
    for idx, (lx, lmat) in enumerate(((-3.6, mats["coral_pink"]), (-1.2, mats["sunny_yellow"]), (1.2, mats["mint_teal"]), (3.6, mats["lavender"]))):
        add_prism_ramp(f"Final_RampLane_{idx}", (lx, 147.9), (lx, 151.5), 1.4, 2.815, 3.415, 0.04, lmat, coll)

    # Finish Plaza (Y in [151.6, 165.0], X in [-8.4, +8.4], Z = 3.40)
    z_fin = 3.40
    add_floating_deck("FinishPlaza", -8.4, 8.4, 151.6, 165.0, z_fin, mats["gloss_white"], mats["sunny_yellow"], mats["slate_navy"], coll, deck_h=0.85, hull_h=0.95)
    for sgn, side in ((-1.0, "L"), (1.0, "R")):
        add_box_bounds(f"Finish_Rail_{side}", sgn * 7.82 if sgn > 0 else -8.4, 8.4 if sgn > 0 else sgn * 7.82, 151.6, 164.4, z_fin, z_fin + 0.75, mats["coral_pink"], coll)
    add_box_bounds("Finish_Rail_Back", -8.4, 8.4, 164.4, 165.0, z_fin, z_fin + 0.75, mats["coral_pink"], coll)

    # Finish_Line: Checkered navy & white tiles at Y = 153.2 (zero overlapping faces!)
    tile_w = 1.0
    tile_d = 0.75
    cols = 14
    rows = 2
    x_start = -cols * tile_w * 0.5
    y_start = 153.2 - rows * tile_d * 0.5
    check_parts = []
    for r in range(rows):
        for c in range(cols):
            mat = mats["check_dark"] if (r + c) % 2 == 0 else mats["gloss_white"]
            check_parts.append({
                "type": "box",
                "size": (tile_w, tile_d, 0.03),
                "local_pos": (x_start + (c + 0.5) * tile_w, (r - 0.5) * tile_d, 0.0),
                "mat": mat,
            })
    build_pivoted_mesh("Finish_Line", check_parts, (0.0, 153.2, z_fin + 0.015), coll, cast_shadow=False)

    # Grand FINISH Archway + Golden Crown (Y = 153.2)
    for sgn, side in ((-1.0, "L"), (1.0, "R")):
        px = sgn * 7.45
        add_cylinder(f"FinishArch_Base_{side}", 0.85, 0.75, 0.65, 10, (px, 153.2, z_fin + 0.325), mats["trophy_gold"], coll)
        add_cylinder(f"FinishArch_Pillar_{side}", 0.56, 0.50, 5.80, 10, (px, 153.2, z_fin + 3.55), mats["coral_pink"], coll)
        add_cylinder(f"FinishArch_Glow_{side}", 0.60, 0.60, 0.35, 10, (px, 153.2, z_fin + 3.55), mats["glow_gold"], coll, cast_shadow=False)

    # Curved 5-segment arch top with staggered depths so joints never Z-fight
    arch_pts = [(-7.45, z_fin + 6.40), (-5.1, z_fin + 7.85), (-2.2, z_fin + 8.45), (2.2, z_fin + 8.45), (5.1, z_fin + 7.85), (7.45, z_fin + 6.40)]
    for i in range(len(arch_pts) - 1):
        x0, z0 = arch_pts[i]
        x1, z1 = arch_pts[i + 1]
        mid_x = (x0 + x1) * 0.5
        mid_z = (z0 + z1) * 0.5
        dx, dz = x1 - x0, z1 - z0
        seg_len = math.hypot(dx, dz)
        ang = math.atan2(dz, dx)
        mat = mats["sunny_yellow"] if i % 2 == 0 else mats["coral_pink"]
        y_thick = 0.98 if i % 2 == 0 else 0.90
        z_thick = 0.92 if i % 2 == 0 else 0.84
        add_box(f"FinishArch_Seg_{i}", (seg_len + 0.30, y_thick, z_thick), (mid_x, 153.2, mid_z), mat, coll, rot=(0.0, -ang, 0.0))

    # Chunky Low-Poly Golden Crown atop Finish Arch!
    crown_z = z_fin + 8.95
    add_cylinder("Finish_Crown_Band", 1.35, 1.50, 0.48, 8, (0.0, 153.2, crown_z + 0.24), mats["trophy_gold"], coll)
    for i in range(6):
        ang = (2.0 * math.pi * i) / 6.0
        cx = math.cos(ang) * 1.26
        cy = 153.2 + math.sin(ang) * 1.26
        add_cylinder(f"Finish_Crown_Spike_{i}", 0.26, 0.04, 0.72, 6, (cx, cy, crown_z + 0.78), mats["trophy_gold"], coll)
        add_icosphere(f"Finish_Crown_Gem_{i}", 0.16, 1, (cx, cy, crown_z + 1.18), (1.0, 1.0, 1.0), mats["glow_red"] if i % 2 == 0 else mats["glow_cyan"], coll, cast_shadow=False)

    # Winners' Podium (Y = 160.2) — clean named blocks for end-of-round results
    # Podium_1st (Center, +1.25m), Podium_2nd (Left, +0.85m), Podium_3rd (Right, +0.55m)
    podiums = [
        ("Podium_1st", 0.0,  160.2, 2.20, 1.90, 1.25, mats["trophy_gold"], mats["gloss_white"]),
        ("Podium_2nd", -2.35, 160.2, 2.00, 1.75, 0.85, mats["sky_blue"], mats["silver_metal"]),
        ("Podium_3rd", 2.35, 160.2, 2.00, 1.75, 0.55, mats["coral_pink"], mats["bronze_metal"]),
    ]
    for pname, px, py, pw, pd, ph, pmat, rim_mat in podiums:
        add_box(pname, (pw, pd, ph - 0.14), (px, py, z_fin + (ph - 0.14) * 0.5), pmat, coll)
        add_box(f"{pname}_Cap", (pw + 0.14, pd + 0.14, 0.14), (px, py, z_fin + ph - 0.07), rim_mat, coll)

    # Flanking celebratory trophy pillars & balloon clusters on Finish Plaza
    for sgn in (-1.0, 1.0):
        add_bumper_post(f"Finish_TrophyPost_{sgn}", sgn * 6.2, 162.4, z_fin, 2.2, mats["lavender"], mats["trophy_gold"], coll)
        for b_idx, (bx_off, by_off, bz_off, bmat) in enumerate((
            (-0.45, 0.0, 3.0, mats["coral_pink"]),
            (0.35, 0.25, 3.4, mats["sunny_yellow"]),
            (0.0, -0.35, 3.8, mats["mint_teal"]),
        )):
            bx, by, bz = sgn * 6.2 + bx_off, 162.4 + by_off, z_fin + bz_off
            add_cylinder(f"Finish_BalloonRope_{sgn}_{b_idx}", 0.015, 0.015, bz_off - 2.0, 5, (bx, by, z_fin + 2.0 + (bz_off - 2.0) * 0.5), mats["gloss_white"], coll, cast_shadow=False)
            add_icosphere(f"Finish_Balloon_{sgn}_{b_idx}", 0.42, 1, (bx, by, bz), (0.95, 0.95, 1.18), bmat, coll)


# ---------------------------------------------------------------------------
# 6. Sky Decor: Fluffy Clouds, Floating Candy Rings & Hot-Air Balloons
# ---------------------------------------------------------------------------
def build_sky_decor(mats, coll):
    # 18 Fluffy Low-Poly Pastel Clouds below and beside the course
    cloud_spots = [
        (-18.0,  -4.0, -4.5, 1.4), ( 20.0,   4.0, -5.2, 1.5),
        (-22.0,  22.0, -3.8, 1.7), ( 22.0,  28.0, -6.0, 1.6),
        (-16.0,  48.0, -4.2, 1.5), ( 20.0,  52.0, -3.6, 1.4),
        (-24.0,  76.0, -4.0, 1.8), ( 24.0,  84.0, -5.5, 1.7),
        (-18.0, 108.0, -3.5, 1.5), ( 21.0, 118.0, -4.2, 1.6),
        (-22.0, 144.0, -2.5, 1.7), ( 22.0, 152.0, -2.0, 1.8),
        (  0.0,  18.0, -7.5, 2.0), (  0.0,  64.0, -8.5, 2.2),
        (  0.0, 114.0, -7.0, 2.0), (  0.0, 158.0, -6.5, 2.2),
        (-28.0, 130.0,  2.5, 1.4), ( 28.0,  40.0,  3.0, 1.3),
    ]
    for idx, (cx, cy, cz, sc) in enumerate(cloud_spots):
        cmat = mats["cloud_white"] if idx % 2 == 0 else mats["cloud_pastel"]
        puffs = [
            (0.0, 0.0, 0.0, (2.2 * sc, 1.6 * sc, 1.05 * sc)),
            (-1.4 * sc, 0.3 * sc, -0.15 * sc, (1.5 * sc, 1.25 * sc, 0.85 * sc)),
            (1.4 * sc, -0.2 * sc, -0.10 * sc, (1.55 * sc, 1.3 * sc, 0.90 * sc)),
            (0.3 * sc, 0.8 * sc, 0.25 * sc, (1.3 * sc, 1.15 * sc, 0.80 * sc)),
        ]
        for p_idx, (ox, oy, oz, psc) in enumerate(puffs):
            add_icosphere(f"Cloud_{idx:02d}_{p_idx}", 1.0, 1, (cx + ox, cy + oy, cz + oz), psc, cmat, coll, cast_shadow=False)

    # 6 Giant Floating Candy Stadium Rings flanking the course
    ring_spots = [
        (-19.5,  24.0,  4.5, 4.2, 22, mats["coral_pink"]),
        ( 24.5,  50.0,  5.5, 4.6, -18, mats["sunny_yellow"]),
        (-21.0,  82.0,  6.0, 4.8, 16, mats["mint_teal"]),
        ( 21.0, 102.0,  5.5, 4.4, -24, mats["lavender"]),
        (-19.0, 138.0,  7.0, 4.5, 20, mats["sky_blue"]),
        ( 19.5, 154.0,  8.5, 4.8, -16, mats["bubblegum"]),
    ]
    for r_idx, (rx, ry, rz, rad, tilt_deg, rmat) in enumerate(ring_spots):
        segs = 14
        ring_rot = Matrix.Rotation(math.radians(tilt_deg), 3, "Y") @ Matrix.Rotation(math.radians(15 if rx < 0 else -15), 3, "Z")
        for i in range(segs):
            a0 = (2.0 * math.pi * i) / segs
            a1 = (2.0 * math.pi * (i + 1)) / segs
            p0 = ring_rot @ Vector((0.0, math.cos(a0) * rad, math.sin(a0) * rad))
            p1 = ring_rot @ Vector((0.0, math.cos(a1) * rad, math.sin(a1) * rad))
            mid = (p0 + p1) * 0.5
            seg = p1 - p0
            rot_q = Vector((0, 0, 1)).rotation_difference(seg.normalized()).to_euler()
            seg_r = 0.42 if i % 2 == 0 else 0.405
            add_cylinder(f"SkyRing_{r_idx}_{i}", seg_r, seg_r, seg.length + 0.14, 8, (rx + mid.x, ry + mid.y, rz + mid.z), rmat, coll, rot=rot_q, cast_shadow=False)

    # 6 Low-Poly Striped Hot-Air Balloons in the distant sunny sky
    balloon_spots = [
        (-24.0,  14.0, 12.0, mats["coral_pink"], mats["sunny_yellow"]),
        ( 26.0,  36.0, 15.0, mats["sky_blue"], mats["gloss_white"]),
        (-26.0,  66.0, 14.0, mats["mint_teal"], mats["sunny_yellow"]),
        ( 25.0,  96.0, 16.0, mats["lavender"], mats["bubblegum"]),
        (-25.0, 126.0, 15.5, mats["tangerine"], mats["gloss_white"]),
        ( 26.0, 156.0, 18.0, mats["coral_pink"], mats["mint_teal"]),
    ]
    for b_idx, (bx, by, bz, m1, m2) in enumerate(balloon_spots):
        # Basket + ropes + striped envelope tiers
        add_box(f"Balloon_{b_idx}_Basket", (0.9, 0.9, 0.75), (bx, by, bz - 2.8), mats["tangerine"], coll, cast_shadow=False)
        for rx in (-0.36, 0.36):
            add_cylinder(f"Balloon_{b_idx}_Rope_{rx}", 0.02, 0.02, 1.3, 5, (bx + rx, by, bz - 1.9), mats["gloss_white"], coll, cast_shadow=False)
        tiers = [
            (0.0, 0.6, 0.55, 1.15, m1),
            (0.6, 1.5, 1.15, 1.75, m2),
            (1.5, 2.5, 1.75, 1.65, m1),
            (2.5, 3.3, 1.65, 0.90, m2),
            (3.3, 3.8, 0.90, 0.22, m1),
        ]
        for t_idx, (z0, z1, r0, r1, tmat) in enumerate(tiers):
            add_cylinder(f"Balloon_{b_idx}_Env_{t_idx}", r0, r1, z1 - z0, 10, (bx, by, bz - 1.4 + (z0 + z1) * 0.5), tmat, coll, cast_shadow=False)


# ---------------------------------------------------------------------------
# World, Bright Daytime Stadium Lighting & Cameras
# ---------------------------------------------------------------------------
def add_area_light(name, loc, target, energy, size, color_rgb, coll):
    ldata = bpy.data.lights.new(name=name, type="AREA")
    ldata.energy = energy
    ldata.size = size
    ldata.color = rgba_from_srgb(*color_rgb)[:3]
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
    scene.view_settings.exposure = 0.05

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
    remap = nt.nodes.new("ShaderNodeMath")
    remap.operation = "MULTIPLY_ADD"
    remap.inputs[1].default_value = 0.5
    remap.inputs[2].default_value = 0.5
    nt.links.new(sep_xyz.outputs["Z"], remap.inputs[0])
    nt.links.new(remap.outputs["Value"], ramp.inputs["Fac"])

    # Cheerful bright Fall Guys sky gradient across both downward & upward view rays (0.5 = horizon)
    ramp.color_ramp.elements[0].position = 0.16
    ramp.color_ramp.elements[0].color = rgba_from_srgb(142, 214, 255)
    e1 = ramp.color_ramp.elements.new(0.42)
    e1.color = rgba_from_srgb(198, 240, 255)
    e2 = ramp.color_ramp.elements.new(0.50)
    e2.color = rgba_from_srgb(244, 244, 232)
    e3 = ramp.color_ramp.elements.new(0.57)
    e3.color = rgba_from_srgb(112, 198, 255)
    ramp.color_ramp.elements[1].position = 0.74
    ramp.color_ramp.elements[1].color = rgba_from_srgb(42, 132, 242)

    bg_node.inputs["Strength"].default_value = 0.95
    nt.links.new(ramp.outputs["Color"], bg_node.inputs["Color"])
    nt.links.new(bg_node.outputs["Background"], out_node.inputs["Surface"])

    # Bright sunny daytime key sun casting crisp readable shadows
    sun_data = bpy.data.lights.new(name="Sun_StadiumDay", type="SUN")
    sun_data.energy = 4.2
    sun_data.angle = math.radians(2.0)
    sun_data.color = rgba_from_srgb(255, 244, 224)[:3]
    sun_obj = bpy.data.objects.new(name="Sun_StadiumDay", object_data=sun_data)
    sun_obj.location = (-30.0, 20.0, 42.0)
    sun_dir = Vector((0.0, 75.0, 0.0)) - sun_obj.location
    sun_obj.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()
    link_to_collection(sun_obj, light_coll)

    # Gentle celebratory fills on Start Plaza and Finish Podium
    add_area_light("Light_Start_Fill", (0.0, -2.0, 9.0), (0.0, 4.0, 0.5), 220.0, 6.0, (255, 248, 234), light_coll)
    add_area_light("Light_Finish_Fill", (0.0, 158.0, 13.0), (0.0, 159.0, 4.0), 320.0, 7.0, (255, 245, 220), light_coll)


def create_camera(name, loc, target, lens, coll):
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = lens
    cam_data.clip_end = 500.0
    cam_data.sensor_width = 36.0
    cam_obj = bpy.data.objects.new(name, cam_data)
    cam_obj.location = loc
    direction = Vector(target) - Vector(loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    link_to_collection(cam_obj, coll)
    return cam_obj


def setup_cameras(light_coll):
    return {
        "hero_overview": create_camera(
            "Cam_Hero_Overview",
            loc=(-32.0, -25.0, 26.0),
            target=(0.0, 68.0, 1.5),
            lens=21.0,
            coll=light_coll,
        ),
        "start_and_stones": create_camera(
            "Cam_Start_And_Stones",
            loc=(-10.8, -8.8, 6.6),
            target=(0.5, 13.5, 1.2),
            lens=23.0,
            coll=light_coll,
        ),
        "hurdles_and_bars": create_camera(
            "Cam_Hurdles_And_Bars",
            loc=(18.5, 43.5, 11.2),
            target=(-0.5, 72.0, 1.0),
            lens=23.0,
            coll=light_coll,
        ),
        "bridge_and_finish": create_camera(
            "Cam_Bridge_And_Finish",
            loc=(-16.5, 112.0, 11.5),
            target=(0.5, 149.0, 3.8),
            lens=23.0,
            coll=light_coll,
        ),
        "topdown_plan": create_camera(
            "Cam_TopDown_Plan",
            loc=(-85.0, 78.0, 135.0),
            target=(0.0, 78.0, 1.0),
            lens=34.0,
            coll=light_coll,
        ),
        "avatars_scale": create_camera(
            "Cam_Avatars_Scale",
            loc=(-7.8, 68.5, 4.2),
            target=(0.2, 77.5, 1.6),
            lens=24.0,
            coll=light_coll,
        ),
    }


# ---------------------------------------------------------------------------
# Verification & Temporary 12-Avatar Scale Placement
# ---------------------------------------------------------------------------
def verify_obstacle_rush(env_coll):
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

    for idx in range(1, 13):
        assert bpy.data.objects.get(f"Start_{idx:02d}") is not None, f"Start_{idx:02d} missing!"
    for idx in range(1, 5):
        assert bpy.data.objects.get(f"Checkpoint_{idx:02d}") is not None, f"Checkpoint_{idx:02d} missing!"
    assert bpy.data.objects.get("Start_Gate_Bar") is not None, "Start_Gate_Bar missing!"
    assert bpy.data.objects.get("Finish_Line") is not None, "Finish_Line missing!"
    for pname in ("Podium_1st", "Podium_2nd", "Podium_3rd"):
        assert bpy.data.objects.get(pname) is not None, f"{pname} missing!"

    sw1 = bpy.data.objects.get("Sweeper_01")
    sw2 = bpy.data.objects.get("Sweeper_02")
    assert sw1 is not None and sw2 is not None, "Sweeper_01 / Sweeper_02 missing!"
    assert (sw1.location - Vector((0.0, 76.2, 1.38))).length < 1e-3, f"Sweeper_01 pivot invalid: {sw1.location}"
    assert (sw2.location - Vector((0.0, 92.6, 1.38))).length < 1e-3, f"Sweeper_02 pivot invalid: {sw2.location}"

    print(
        f"OBSTACLE_RUSH_VERIFIED: objects={len(mesh_objs)}, triangles={total_tris}, "
        f"bounds=({min_co.x:.2f}..{max_co.x:.2f}, {min_co.y:.2f}..{max_co.y:.2f}, {min_co.z:.2f}..{max_co.z:.2f}), "
        f"starts=12, checkpoints=4, sweepers=2"
    )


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

    # 12 avatars distributed across Start Grid, Stepping Stones, Hurdles, Sweepers, Narrow Bridge & Podium!
    placements = [
        (boy_objs,  boy_z_off,         -1.1,   0.6,   0),     # Start Grid
        (girl_objs, girl_z_off,         1.1,   0.6,   0),     # Start Grid
        (boy_objs,  boy_z_off + 0.05,   0.0,   9.4,   8),     # Stepping Stone 1
        (girl_objs, girl_z_off + 0.40, -4.3,  18.5,  -12),    # Stepping Stone 3
        (boy_objs,  boy_z_off + 0.80,  -2.2,  43.8,   5),     # Hurdles
        (girl_objs, girl_z_off + 0.80,  2.1,  52.6,  -8),     # Hurdles
        (boy_objs,  boy_z_off + 0.80,  -3.0,  73.6,  -18),    # Spinner Arena 1 (near Sweeper_01!)
        (girl_objs, girl_z_off + 0.80,  2.4,  75.2,   15),    # Spinner Arena 1 (opposite side!)
        (boy_objs,  boy_z_off + 0.80,  -1.8,  79.4,  -25),    # Spinner Arena 1 rear
        (girl_objs, girl_z_off + 1.15,  0.0, 115.9,   0),     # Narrow Bridge mid island
        (boy_objs,  boy_z_off + 4.65,  0.0, 160.2,  180),    # Podium_1st!
        (girl_objs, girl_z_off + 4.25, -2.35, 160.2, 180),    # Podium_2nd!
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

    root_coll = make_collection("Obstacle_Rush_Space")
    c_start = make_collection("00_Start_Plaza", root_coll)
    c_stones = make_collection("01_Stepping_Stones", root_coll)
    c_hurdles = make_collection("02_The_Hurdles", root_coll)
    c_bars = make_collection("03_Rotating_Bars", root_coll)
    c_bridge = make_collection("04_Narrow_Bridge", root_coll)
    c_finish = make_collection("05_Final_Stretch_And_Finish", root_coll)
    c_sky = make_collection("06_Sky_Decor", root_coll)
    c_lights = make_collection("Lighting_And_Cameras")

    build_start_plaza(mats, c_start)
    build_stepping_stones(mats, c_stones)
    build_the_hurdles(mats, c_hurdles)
    build_rotating_bars(mats, c_bars)
    build_narrow_bridge(mats, c_bridge)
    build_final_stretch_and_finish(mats, c_finish)
    build_sky_decor(mats, c_sky)

    setup_world_and_lighting(c_lights)
    cams = setup_cameras(c_lights)

    bpy.context.view_layer.update()
    verify_obstacle_rush(root_coll)

    out_dir = os.path.dirname(os.path.abspath(__file__))
    blend_path = os.path.join(out_dir, "obstacle_rush_space.blend")
    glb_path = os.path.join(out_dir, "obstacle_rush_space.glb")
    fbx_path = os.path.join(out_dir, "obstacle_rush_space.fbx")

    bpy.context.scene.camera = cams["hero_overview"]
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

    render_cam(cams["hero_overview"], "preview_hero_overview.png")
    render_cam(cams["start_and_stones"], "preview_start_and_stones.png")
    render_cam(cams["hurdles_and_bars"], "preview_hurdles_and_bars.png")
    render_cam(cams["bridge_and_finish"], "preview_bridge_and_finish.png")
    render_cam(cams["topdown_plan"], "preview_topdown_plan.png")

    if place_scale_check_avatars(out_dir):
        render_cam(cams["avatars_scale"], "preview_avatars_scale.png")

    print(f"SUCCESS: Generated Obstacle_Rush_Space in {out_dir}")


if __name__ == "__main__":
    main()
