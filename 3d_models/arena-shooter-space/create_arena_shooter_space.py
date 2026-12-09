"""
Procedural Low-Poly 3D Indian-Themed Arena Shooter Generator for Pixacity (Blender 4.0.2)
36.0 m x 36.0 m Courtyard & Rooftop Chowk (Balanced for 3-10 Players, 1st & 3rd Person)

Collections:
  - 01_Ground_And_Perimeter : Sandstone courtyard, decorative inlays, 4-sided Haveli facade ring
                              with corner chhatri towers, and 10 brass-trimmed Spawn Pads
  - 02_Central_Chowk        : Octagonal raised plinth (4 smooth ramps), diagonal balustrades,
                              8-pillar open Chhatri pavilion with ribbed dome & kalash finial,
                              Center_Objective pedestal, and 4 diagonal planter islands
  - 03_Terraces_And_Ramps   : NW "Blue Chhat" & SE "Pink Chhat" walkable rooftop terraces (Z=3.0m)
                              with open underpasses, smooth ramps, parapets, drop-down gaps & water tanks;
                              plus SW & NE mid-level bazaar plinths (Z=1.40m)
  - 04_Bazaar_And_Chai      : Ground-floor Chai Tapri kiosk (kettle, kulhads, tin awning, bench),
                              NE Spice & Textile stalls, West Auto-Rickshaw, East Wooden Handcart (Thela)
  - 05_Props_And_Cover      : N/S mid-avenue divider walls, bazaar crate & matka stacks, L-walls,
                              and 4 courtyard neem trees (canopies >= 2.9m for clean 3rd-person cameras)
  - 06_Buntings_And_Canopies: Festive catenary string lights & toran pennants + draped shade canopies

Usage:
  blender --background --python create_arena_shooter_space.py
"""

import math
import os
import random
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


def create_metal_material(name: str, r: int, g: int, b: int, metallic: float = 0.85, roughness: float = 0.30):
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
        bsdf.inputs["Roughness"].default_value = 0.30
        set_bsdf_input(bsdf, ("Emission Color", "Emission"), color)
        set_bsdf_input(bsdf, ("Emission Strength",), strength)
    mat.diffuse_color = color
    return mat


def create_glass_material(name: str, r: int = 135, g: int = 180, b: int = 210, alpha: float = 0.16):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    color = rgba_from_srgb(r, g, b, alpha)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba_from_srgb(r, g, b, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.06
        set_bsdf_input(bsdf, ("Alpha",), alpha)
        set_bsdf_input(bsdf, ("Specular IOR Level", "Specular"), 0.85)
    mat.diffuse_color = color
    if hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    if hasattr(mat, "shadow_method"):
        mat.shadow_method = "NONE"
    return mat


def build_materials():
    return {
        "sandstone": create_matte_material("Sandstone_Courtyard", 0xDE, 0xC1, 0x9B, roughness=0.90),
        "sandstone_light": create_matte_material("Sandstone_Light", 0xEA, 0xD3, 0xB3, roughness=0.88),
        "sandstone_trim": create_matte_material("Sandstone_Trim", 0xC9, 0xA4, 0x77, roughness=0.88),
        "sandstone_dark": create_matte_material("Sandstone_Dark", 0xA6, 0x80, 0x59, roughness=0.90),
        "terracotta_pave": create_matte_material("Terracotta_Paving", 0xC6, 0x72, 0x52, roughness=0.88),
        "jaipur_pink": create_matte_material("Stucco_JaipurPink", 0xD9, 0x7E, 0x6E, roughness=0.90),
        "jodhpur_blue": create_matte_material("Stucco_JodhpurBlue", 0x5B, 0x96, 0xC8, roughness=0.90),
        "marigold_ochre": create_matte_material("Stucco_MarigoldOchre", 0xE2, 0xA4, 0x45, roughness=0.90),
        "cream_plaster": create_matte_material("Stucco_CreamPlaster", 0xF0, 0xE4, 0xD0, roughness=0.90),
        "sage_teal": create_matte_material("Accent_SageTeal", 0x3D, 0x8B, 0x86, roughness=0.85),
        "indigo_accent": create_matte_material("Accent_Indigo", 0x33, 0x48, 0x7A, roughness=0.85),
        "teak_dark": create_matte_material("Wood_TeakDark", 0x5D, 0x3A, 0x24, roughness=0.82),
        "wood_warm": create_matte_material("Wood_Warm", 0x8E, 0x5A, 0x36, roughness=0.84),
        "wood_crate": create_matte_material("Wood_Crate", 0xB8, 0x83, 0x4D, roughness=0.86),
        "wood_teal": create_matte_material("Wood_PaintedTeal", 0x2C, 0x6E, 0x73, roughness=0.78),
        "brass": create_metal_material("Metal_BrassGold", 0xD8, 0xA6, 0x48, metallic=0.85, roughness=0.28),
        "iron_dark": create_metal_material("Metal_WroughtIron", 0x2C, 0x2E, 0x35, metallic=0.80, roughness=0.45),
        "tin_corrugated": create_metal_material("Metal_CorrugatedTin", 0x7F, 0x88, 0x92, metallic=0.65, roughness=0.42),
        "auto_green": create_matte_material("Auto_ForestGreen", 0x19, 0x6A, 0x42, roughness=0.42, specular=0.45),
        "auto_yellow": create_matte_material("Auto_Yellow", 0xF2, 0xBF, 0x24, roughness=0.40, specular=0.45),
        "auto_canvas": create_matte_material("Auto_CharcoalCanvas", 0x35, 0x39, 0x42, roughness=0.90, specular=0.08),
        "auto_chrome": create_metal_material("Auto_ChromeSteel", 0xD4, 0xD8, 0xDE, metallic=0.88, roughness=0.24),
        "auto_taillight": create_emissive_material("Auto_TailLightRed", 0xD9, 0x2B, 0x2B, strength=1.6),
        "auto_seat": create_matte_material("Auto_SeatUpholstery", 0x36, 0x2B, 0x26, roughness=0.65, specular=0.20),
        "rubber": create_matte_material("Rubber_Dark", 0x24, 0x26, 0x2B, roughness=0.88, specular=0.10),
        "canvas_cream": create_matte_material("Canvas_Cream", 0xDD, 0xD4, 0xC0, roughness=0.92),
        "tank_black": create_matte_material("Tank_Black", 0x26, 0x29, 0x30, roughness=0.55, specular=0.30),
        "tank_yellow": create_matte_material("Tank_Yellow", 0xE8, 0xB6, 0x32, roughness=0.50, specular=0.35),
        "terracotta_pot": create_matte_material("Terracotta_Pot", 0xBD, 0x5D, 0x3A, roughness=0.86),
        "soil": create_matte_material("Soil_Dark", 0x42, 0x30, 0x24, roughness=0.95),
        "foliage_deep": create_matte_material("Foliage_DeepGreen", 0x3D, 0x7A, 0x47, roughness=0.86),
        "foliage_bright": create_matte_material("Foliage_BrightGreen", 0x57, 0x9B, 0x52, roughness=0.84),
        "bougainvillea": create_matte_material("Flower_Bougainvillea", 0xD4, 0x3E, 0x7A, roughness=0.82),
        "marigold_flower": create_matte_material("Spice_MarigoldOrange", 0xF2, 0x8D, 0x24, roughness=0.84),
        "chili_red": create_matte_material("Spice_ChiliRed", 0xC8, 0x3B, 0x32, roughness=0.86),
        "turmeric_gold": create_matte_material("Spice_TurmericGold", 0xE6, 0xB0, 0x22, roughness=0.86),
        "fabric_saffron": create_matte_material("Fabric_Saffron", 0xEC, 0x8A, 0x30, roughness=0.92),
        "fabric_coral": create_matte_material("Fabric_Coral", 0xD8, 0x5C, 0x54, roughness=0.92),
        "fabric_teal": create_matte_material("Fabric_Teal", 0x3A, 0x9B, 0x96, roughness=0.92),
        "glass_clear": create_glass_material("Glass_Clear", 140, 185, 215, alpha=0.18),
        "bulb_warm": create_emissive_material("Emissive_WarmBulb", 0xFF, 0xD9, 0x96, strength=3.2),
        "headlight": create_emissive_material("Emissive_Headlight", 0xFF, 0xE8, 0xB0, strength=2.0),
        "lantern_glow": create_emissive_material("Emissive_LanternGlow", 0xFF, 0xBE, 0x6B, strength=2.6),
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


def add_prism_ramp(name, p_start, p_end, width, z_start, z_end, material, collection, curb_mat=None, curb_h=0.14):
    """
    Smooth single-plane walkable wedge ramp from p_start (z_start) to p_end (z_end).
    Built as a solid watertight triangular/trapezoidal prism sitting down to min(z_start, z_end) - 0.02
    so there is never a floor gap or step lip.
    """
    sx, sy = p_start
    ex, ey = p_end
    dx, dy = ex - sx, ey - sy
    length = math.hypot(dx, dy)
    ux, uy = dx / length, dy / length
    nx, ny = -uy * (width * 0.5), ux * (width * 0.5)
    z_base = min(z_start, z_end)

    # Bottom vertices at z_base (4 verts) and top sloped plane (4 verts; start end has small 0.02m lip tucked at z_start)
    v = [
        (sx - nx, sy - ny, z_base),
        (sx + nx, sy + ny, z_base),
        (ex + nx, ey + ny, z_base),
        (ex - nx, ey - ny, z_base),
        (sx - nx, sy - ny, z_start + 0.015),
        (sx + nx, sy + ny, z_start + 0.015),
        (ex + nx, ey + ny, z_end),
        (ex - nx, ey - ny, z_end),
    ]
    faces = [
        (0, 3, 2, 1),  # bottom
        (4, 5, 6, 7),  # walkable ramp plane
        (0, 1, 5, 4),  # start toe
        (2, 3, 7, 6),  # end vertical face
        (0, 4, 7, 3),  # left side
        (1, 2, 6, 5),  # right side
    ]
    ramp_obj = add_pydata_mesh(name, v, faces, material=material, collection=collection)

    if curb_mat is not None and curb_h > 0.0:
        cw = 0.14
        for side_idx, sign in enumerate((-1.0, 1.0)):
            cx0 = sx + (-uy) * (width * 0.5 + cw * 0.5) * sign
            cy0 = sy + (ux) * (width * 0.5 + cw * 0.5) * sign
            cx1 = ex + (-uy) * (width * 0.5 + cw * 0.5) * sign
            cy1 = ey + (ux) * (width * 0.5 + cw * 0.5) * sign
            onx, ony = -uy * (cw * 0.5), ux * (cw * 0.5)
            cv = [
                (cx0 - onx, cy0 - ony, z_base),
                (cx0 + onx, cy0 + ony, z_base),
                (cx1 + onx, cy1 + ony, z_base),
                (cx1 - onx, cy1 - ony, z_base),
                (cx0 - onx, cy0 - ony, z_start + curb_h),
                (cx0 + onx, cy0 + ony, z_start + curb_h),
                (cx1 + onx, cy1 + ony, z_end + curb_h),
                (cx1 - onx, cy1 - ony, z_end + curb_h),
            ]
            add_pydata_mesh(f"{name}_Curb_{side_idx}", cv, faces, material=curb_mat, collection=collection)

    return ramp_obj


def rot_z_vec(x, y, z, yaw_rad):
    v = Vector((x, y, z))
    v.rotate(Matrix.Rotation(yaw_rad, 3, "Z"))
    return v


def add_lofted_shell(name, rings, material, collection, closed_u=False, cap_ends=False, loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0), cast_shadow=True):
    """Lofts a sequence of equal-length point rings into a crisp flat-shaded low-poly mesh."""
    n_rings = len(rings)
    n_pts = len(rings[0])
    verts = []
    for r in rings:
        verts.extend(r)
    faces = []
    u_count = n_pts if closed_u else (n_pts - 1)
    for k in range(n_rings - 1):
        b0 = k * n_pts
        b1 = (k + 1) * n_pts
        for i in range(u_count):
            j = (i + 1) % n_pts
            faces.append((b0 + i, b0 + j, b1 + j, b1 + i))
    if cap_ends and closed_u and n_pts >= 3:
        faces.append(tuple(range(n_pts - 1, -1, -1)))
        last_base = (n_rings - 1) * n_pts
        faces.append(tuple(last_base + i for i in range(n_pts)))
    return add_pydata_mesh(name, verts, faces, material=material, collection=collection, loc=loc, rot=rot, cast_shadow=cast_shadow)


def add_pointed_arch_bay(name_prefix, center_xy, yaw_rad, bay_w, wall_h, depth, arch_w, arch_spring_z, arch_peak_z, wall_mat, trim_mat, collection):
    """
    Creates a crisp low-poly Indian pointed/cusped archway wall bay centered at center_xy (Z=0 base).
    Built from 2 side piers + polygonal spandrel arch header + decorative arch trim molding.
    """
    cx, cy = center_xy
    rot = (0.0, 0.0, yaw_rad)
    hw = bay_w * 0.5
    ahw = arch_w * 0.5
    hd = depth * 0.5

    # Local X-Z profile of a 5-segment pointed Mughal/Rajput arch
    arch_pts = [
        (-ahw, 0.0),
        (-ahw, arch_spring_z),
        (-ahw * 0.72, arch_spring_z + (arch_peak_z - arch_spring_z) * 0.52),
        (-ahw * 0.30, arch_spring_z + (arch_peak_z - arch_spring_z) * 0.86),
        (0.0, arch_peak_z),
        (ahw * 0.30, arch_spring_z + (arch_peak_z - arch_spring_z) * 0.86),
        (ahw * 0.72, arch_spring_z + (arch_peak_z - arch_spring_z) * 0.52),
        (ahw, arch_spring_z),
        (ahw, 0.0),
    ]

    # Left and right solid piers up to wall_h, plus top lintel/spandrel block
    pier_w = hw - ahw
    if pier_w > 0.02:
        for side, sgn in (("L", -1.0), ("R", 1.0)):
            px = sgn * (ahw + pier_w * 0.5)
            wp = rot_z_vec(px, 0.0, wall_h * 0.5, yaw_rad)
            add_box(f"{name_prefix}_Pier_{side}", (pier_w, depth, wall_h), (cx + wp.x, cy + wp.y, wp.z), wall_mat, collection, rot=rot)

    # Top spandrel spanning [-ahw, ahw] from arch curve up to wall_h
    # Build solid prism slices between consecutive arch points and top edge wall_h
    for i in range(1, len(arch_pts) - 2):
        x0, z0 = arch_pts[i]
        x1, z1 = arch_pts[i + 1]
        v = [
            (x0, -hd, z0),
            (x1, -hd, z1),
            (x1, -hd, wall_h),
            (x0, -hd, wall_h),
            (x0, hd, z0),
            (x1, hd, z1),
            (x1, hd, wall_h),
            (x0, hd, wall_h),
        ]
        f = [
            (0, 1, 2, 3),
            (5, 4, 7, 6),
            (0, 4, 5, 1),
            (3, 2, 6, 7),
            (0, 3, 7, 4),
            (1, 5, 6, 2),
        ]
        add_pydata_mesh(f"{name_prefix}_Spandrel_{i}", v, f, material=wall_mat, collection=collection, loc=(cx, cy, 0.0), rot=rot)

    # Trim band along arch edge (extruded slightly proud in Y and 0.018m inward over arch edge so zero coplanar faces!)
    if trim_mat is not None:
        td = depth + 0.08
        htd = td * 0.5
        thick = 0.12
        inward = 0.018
        for i in range(1, len(arch_pts) - 2):
            x0, z0 = arch_pts[i]
            x1, z1 = arch_pts[i + 1]
            dx_seg, dz_seg = x1 - x0, z1 - z0
            seg_len = math.hypot(dx_seg, dz_seg)
            if seg_len < 1e-4:
                continue
            # Outward normal in XZ plane
            ux = -dz_seg / seg_len
            uz = dx_seg / seg_len
            nx_seg = ux * thick
            nz_seg = uz * thick
            ix_seg = -ux * inward
            iz_seg = -uz * inward
            v = [
                (x0 + ix_seg, -htd, z0 + iz_seg),
                (x1 + ix_seg, -htd, z1 + iz_seg),
                (x1 + nx_seg, -htd, z1 + nz_seg),
                (x0 + nx_seg, -htd, z0 + nz_seg),
                (x0 + ix_seg, htd, z0 + iz_seg),
                (x1 + ix_seg, htd, z1 + iz_seg),
                (x1 + nx_seg, htd, z1 + nz_seg),
                (x0 + nx_seg, htd, z0 + nz_seg),
            ]
            f = [
                (0, 1, 2, 3),
                (5, 4, 7, 6),
                (0, 4, 5, 1),
                (3, 2, 6, 7),
                (0, 3, 7, 4),
                (1, 5, 6, 2),
            ]
            add_pydata_mesh(f"{name_prefix}_ArchTrim_{i}", v, f, material=trim_mat, collection=collection, loc=(cx, cy, 0.0), rot=rot)


def add_potted_plant(name_prefix, base_xyz, scale, pot_mat, soil_mat, leaf_mats, collection, flower_mat=None):
    bx, by, bz = base_xyz
    s = scale
    pot_h = 0.42 * s
    add_cylinder(f"{name_prefix}_Pot", 0.19 * s, 0.26 * s, pot_h, 8, (bx, by, bz + pot_h * 0.5), pot_mat, collection)
    add_cylinder(f"{name_prefix}_Rim", 0.27 * s, 0.28 * s, 0.06 * s, 8, (bx, by, bz + pot_h - 0.02 * s), pot_mat, collection)
    add_cylinder(f"{name_prefix}_Soil", 0.22 * s, 0.22 * s, 0.04 * s, 8, (bx, by, bz + pot_h - 0.03 * s), soil_mat, collection)

    tufts = [
        (0.0, 0.0, pot_h + 0.22 * s, (0.28 * s, 0.28 * s, 0.24 * s)),
        (-0.14 * s, 0.08 * s, pot_h + 0.16 * s, (0.20 * s, 0.18 * s, 0.16 * s)),
        (0.14 * s, -0.07 * s, pot_h + 0.17 * s, (0.20 * s, 0.19 * s, 0.16 * s)),
    ]
    for idx, (ox, oy, oz, sc) in enumerate(tufts):
        mat = leaf_mats[idx % len(leaf_mats)]
        add_icosphere(f"{name_prefix}_Leaf_{idx}", 1.0, 1, (bx + ox, by + oy, bz + oz), sc, mat, collection)

    if flower_mat is not None:
        for idx, ang in enumerate((0.4, 2.5, 4.6)):
            fx = bx + math.cos(ang) * 0.17 * s
            fy = by + math.sin(ang) * 0.17 * s
            fz = bz + pot_h + (0.24 + (idx % 2) * 0.07) * s
            add_icosphere(f"{name_prefix}_Bloom_{idx}", 0.08 * s, 1, (fx, fy, fz), (1.0, 1.0, 0.85), flower_mat, collection)


def add_chhatri_pavilion(name_prefix, center_xyz, radius, pillar_h, dome_h, stone_mat, trim_mat, dome_mat, brass_mat, collection, num_pillars=8):
    """Builds a crisp octagonal Indian Chhatri pavilion (pillars, capitals, sloped chajja eaves, ribbed dome & kalash)."""
    cx, cy, cz = center_xyz
    # 8 pillars around ring
    for i in range(num_pillars):
        ang = (2.0 * math.pi * i) / num_pillars + (math.pi / num_pillars)
        px = cx + math.cos(ang) * radius
        py = cy + math.sin(ang) * radius
        # Plinth base block
        add_box(f"{name_prefix}_Base_{i}", (0.44, 0.44, 0.22), (px, py, cz + 0.11), trim_mat, collection, rot=(0, 0, ang))
        # Tapered octagonal shaft
        add_cylinder(f"{name_prefix}_Pillar_{i}", 0.17, 0.14, pillar_h - 0.44, 8, (px, py, cz + 0.22 + (pillar_h - 0.44) * 0.5), stone_mat, collection, rot=(0, 0, ang))
        # Bracket capital
        add_box(f"{name_prefix}_Cap_{i}", (0.46, 0.46, 0.22), (px, py, cz + pillar_h - 0.11), trim_mat, collection, rot=(0, 0, ang))

    # Octagonal ring beam & sloped chajja eaves (staggered heights so no coplanar Z-fighting!)
    eave_z = cz + pillar_h
    add_cylinder(f"{name_prefix}_ChajjaEave", radius + 0.92, radius + 0.34, 0.22, num_pillars, (cx, cy, eave_z + 0.08), stone_mat, collection, rot=(0, 0, math.pi / num_pillars))
    add_cylinder(f"{name_prefix}_BeamRing", radius + 0.28, radius + 0.28, 0.22, num_pillars, (cx, cy, eave_z + 0.26), trim_mat, collection, rot=(0, 0, math.pi / num_pillars))

    # Drum + sculpted 5-tier Rajasthani lotus dome
    drum_z = eave_z + 0.37
    add_cylinder(f"{name_prefix}_Drum", radius * 0.72, radius * 0.70, 0.38, num_pillars, (cx, cy, drum_z + 0.19), trim_mat, collection, rot=(0, 0, math.pi / num_pillars))

    dome_base_z = drum_z + 0.38
    dome_layers = [
        (0.00, 0.26, radius * 0.72, radius * 0.79),
        (0.26, 0.56, radius * 0.79, radius * 0.71),
        (0.56, 0.84, radius * 0.71, radius * 0.51),
        (0.84, 1.06, radius * 0.51, radius * 0.26),
        (1.06, 1.24, radius * 0.26, radius * 0.10),
    ]
    for idx, (t0, t1, r0, r1) in enumerate(dome_layers):
        z0 = dome_base_z + t0 * dome_h * 0.82
        z1 = dome_base_z + t1 * dome_h * 0.82
        mat = dome_mat if idx < 4 else trim_mat
        add_cylinder(f"{name_prefix}_Dome_{idx}", r0, r1, z1 - z0, 12, (cx, cy, (z0 + z1) * 0.5), mat, collection)

    # Brass Kalash finial
    fin_z = dome_base_z + dome_h * 1.01
    add_cylinder(f"{name_prefix}_KalashBase", 0.22, 0.08, 0.18, 8, (cx, cy, fin_z + 0.09), brass_mat, collection)
    add_icosphere(f"{name_prefix}_KalashOrb", 0.18, 1, (cx, cy, fin_z + 0.30), (1.0, 1.0, 1.15), brass_mat, collection)
    add_cylinder(f"{name_prefix}_KalashSpire", 0.09, 0.015, 0.46, 8, (cx, cy, fin_z + 0.60), brass_mat, collection)


# ---------------------------------------------------------------------------
# 1. Ground, Paving Inlays, Perimeter Haveli Ring & 10 Spawn Pads
# ---------------------------------------------------------------------------
def build_ground_and_perimeter(mats, coll):
    # Main courtyard ground slab (37m x 37m outer margin, playable 36x36m)
    add_box_bounds("Courtyard_Floor", -18.8, 18.8, -18.8, 18.8, -0.45, 0.0, mats["sandstone"], coll)

    # Flush decorative paving inlays (WebGL-safe >=12mm vertical separation, zero corner overlap)
    add_cylinder("Paving_CenterRingOuter", 7.8, 7.8, 0.022, 16, (0.0, 0.0, 0.011), mats["terracotta_pave"], coll)
    add_cylinder("Paving_CenterRingInner", 6.9, 6.9, 0.034, 16, (0.0, 0.0, 0.017), mats["sandstone_light"], coll)

    # Cardinal walkways (split EW around NS so zero coplanar overlap at center or borders!)
    add_box_bounds("Paving_Avenue_NS", -1.65, 1.65, -17.3, 17.3, 0.0, 0.012, mats["sandstone_light"], coll)
    add_box_bounds("Paving_Avenue_W", -17.3, -1.65, -1.65, 1.65, 0.0, 0.012, mats["sandstone_light"], coll)
    add_box_bounds("Paving_Avenue_E", 1.65, 17.3, -1.65, 1.65, 0.0, 0.012, mats["sandstone_light"], coll)
    add_box_bounds("Paving_Border_N", -18.0, 18.0, 17.3, 18.0, 0.0, 0.024, mats["terracotta_pave"], coll)
    add_box_bounds("Paving_Border_S", -18.0, 18.0, -18.0, -17.3, 0.0, 0.024, mats["terracotta_pave"], coll)
    add_box_bounds("Paving_Border_E", 17.3, 18.0, -17.3, 17.3, 0.0, 0.024, mats["terracotta_pave"], coll)
    add_box_bounds("Paving_Border_W", -18.0, -17.3, -17.3, 17.3, 0.0, 0.024, mats["terracotta_pave"], coll)

    # Helper to build one rich multi-bay Indian Haveli perimeter wall
    def build_haveli_facade(side_name, axis, sign, wall_mat, accent_mat, trim_mat, shutter_mat):
        # Playable face sits at +/-18.0; wall extends outward 1.8m
        wall_h = 6.6
        # Back continuous backing wall behind arches (shortened to +-18.55 so corners never overlap)
        if axis == "Y":
            y0 = sign * 18.55
            y1 = sign * 19.85
            add_box_bounds(f"Haveli_{side_name}_Back", -18.55, 18.55, min(y0, y1), max(y0, y1), 0.0, wall_h, wall_mat, coll)
            # Sandstone plinth dado along base (split around center gate opening [-1.76, +1.76])
            py0, py1 = sign * 17.92, sign * 18.55
            add_box_bounds(f"Haveli_{side_name}_Dado_L", -18.0, -1.76, min(py0, py1), max(py0, py1), 0.0, 0.95, mats["sandstone_trim"], coll)
            add_box_bounds(f"Haveli_{side_name}_Dado_R", 1.76, 18.0, min(py0, py1), max(py0, py1), 0.0, 0.95, mats["sandstone_trim"], coll)
            # Continuous chajja overhang & scalloped parapet
            cy0, cy1 = sign * 17.55, sign * 18.65
            add_box_bounds(f"Haveli_{side_name}_Chajja", -18.2, 18.2, min(cy0, cy1), max(cy0, cy1), 5.65, 5.92, mats["sandstone_light"], coll)
            ry0, ry1 = sign * 17.95, sign * 18.65
            add_box_bounds(f"Haveli_{side_name}_Parapet", -18.2, 18.2, min(ry0, ry1), max(ry0, ry1), 5.92, 6.75, accent_mat, coll)
            # Decorative crenellations along top
            for bx in range(-15, 16, 3):
                add_box(f"Haveli_{side_name}_Merlon_{bx}", (1.5, 0.42, 0.42), (bx, sign * 18.25, 6.96), mats["sandstone_light"], coll)
        else:
            x0 = sign * 18.55
            x1 = sign * 19.85
            add_box_bounds(f"Haveli_{side_name}_Back", min(x0, x1), max(x0, x1), -18.55, 18.55, 0.0, wall_h, wall_mat, coll)
            px0, px1 = sign * 17.92, sign * 18.55
            add_box_bounds(f"Haveli_{side_name}_Dado_L", min(px0, px1), max(px0, px1), -17.92, -1.76, 0.0, 0.95, mats["sandstone_trim"], coll)
            add_box_bounds(f"Haveli_{side_name}_Dado_R", min(px0, px1), max(px0, px1), 1.76, 17.92, 0.0, 0.95, mats["sandstone_trim"], coll)
            cx0, cx1 = sign * 17.55, sign * 18.65
            add_box_bounds(f"Haveli_{side_name}_Chajja", min(cx0, cx1), max(cx0, cx1), -18.2, 18.2, 5.65, 5.92, mats["sandstone_light"], coll)
            rx0, rx1 = sign * 17.95, sign * 18.65
            add_box_bounds(f"Haveli_{side_name}_Parapet", min(rx0, rx1), max(rx0, rx1), -18.2, 18.2, 5.92, 6.75, accent_mat, coll)
            for by in range(-15, 16, 3):
                add_box(f"Haveli_{side_name}_Merlon_{by}", (0.42, 1.5, 0.42), (sign * 18.25, by, 6.96), mats["sandstone_light"], coll)

        # Arched facade bays & closed Haveli doors / jharokha windows
        bay_centers = [-12.0, -6.0, 0.0, 6.0, 12.0]
        for idx, pos in enumerate(bay_centers):
            is_center = (pos == 0.0)
            bay_w = 5.4
            arch_w = 3.2 if is_center else 2.6
            arch_spring = 2.45 if is_center else 2.25
            arch_peak = 3.85 if is_center else 3.40
            if axis == "Y":
                cxy = (pos, sign * 18.25)
                yaw = 0.0 if sign > 0 else math.pi
            else:
                cxy = (sign * 18.25, pos)
                yaw = -math.pi * 0.5 if sign > 0 else math.pi * 0.5

            add_pointed_arch_bay(
                f"Haveli_{side_name}_Bay_{idx}",
                cxy, yaw, bay_w, 5.65, 0.62,
                arch_w, arch_spring, arch_peak,
                wall_mat, trim_mat, coll
            )

            # Closed full-height ornamental teak double doors in center bay; shuttered windows/niches in outer bays
            if is_center:
                if axis == "Y":
                    jd0, jd1 = min(sign * 17.88, sign * 18.55), max(sign * 17.88, sign * 18.55)
                    add_box_bounds(f"Haveli_{side_name}_GateJamb_L", -1.76, -1.58, jd0, jd1, 0.0, 2.44, mats["sandstone_trim"], coll)
                    add_box_bounds(f"Haveli_{side_name}_GateJamb_R", 1.58, 1.76, jd0, jd1, 0.0, 2.44, mats["sandstone_trim"], coll)
                    add_box_bounds(f"Haveli_{side_name}_GateThreshold", -1.58, 1.58, jd0, jd1, 0.0, 0.07, mats["sandstone_light"], coll)
                    add_box(f"Haveli_{side_name}_GateDoor", (3.24, 0.20, 3.84), (0.0, sign * 18.42, 1.98), mats["teak_dark"], coll)
                    add_box(f"Haveli_{side_name}_GateStrip", (0.13, 0.08, 3.78), (0.0, sign * 18.30, 1.95), mats["brass"], coll)
                    for leaf_idx, leaf_cx in (("L", -0.8175), ("R", 0.8175)):
                        for r_idx, bz in enumerate((0.45, 1.50, 2.45)):
                            add_box(f"Haveli_{side_name}_GateBar_{leaf_idx}_{r_idx}", (1.485, 0.06, 0.15), (leaf_cx, sign * 18.31, bz), mats["wood_warm"], coll)
                            add_icosphere(f"Haveli_{side_name}_Stud_{leaf_idx}_{r_idx}", 0.085, 1, (leaf_cx, sign * 18.27, bz), (1.0, 0.55, 1.0), mats["brass"], coll)
                    for side_h, hx in (("L", -0.34), ("R", 0.34)):
                        add_box(f"Haveli_{side_name}_GatePull_{side_h}", (0.07, 0.06, 0.24), (hx, sign * 18.29, 1.24), mats["brass"], coll)
                else:
                    jd0, jd1 = min(sign * 17.88, sign * 18.55), max(sign * 17.88, sign * 18.55)
                    add_box_bounds(f"Haveli_{side_name}_GateJamb_L", jd0, jd1, -1.76, -1.58, 0.0, 2.44, mats["sandstone_trim"], coll)
                    add_box_bounds(f"Haveli_{side_name}_GateJamb_R", jd0, jd1, 1.58, 1.76, 0.0, 2.44, mats["sandstone_trim"], coll)
                    add_box_bounds(f"Haveli_{side_name}_GateThreshold", jd0, jd1, -1.58, 1.58, 0.0, 0.07, mats["sandstone_light"], coll)
                    add_box(f"Haveli_{side_name}_GateDoor", (0.20, 3.24, 3.84), (sign * 18.42, 0.0, 1.98), mats["teak_dark"], coll)
                    add_box(f"Haveli_{side_name}_GateStrip", (0.08, 0.13, 3.78), (sign * 18.30, 0.0, 1.95), mats["brass"], coll)
                    for leaf_idx, leaf_cy in (("L", -0.8175), ("R", 0.8175)):
                        for r_idx, bz in enumerate((0.45, 1.50, 2.45)):
                            add_box(f"Haveli_{side_name}_GateBar_{leaf_idx}_{r_idx}", (0.06, 1.485, 0.15), (sign * 18.31, leaf_cy, bz), mats["wood_warm"], coll)
                            add_icosphere(f"Haveli_{side_name}_Stud_{leaf_idx}_{r_idx}", 0.085, 1, (sign * 18.27, leaf_cy, bz), (0.55, 1.0, 1.0), mats["brass"], coll)
                    for side_h, hy in (("L", -0.34), ("R", 0.34)):
                        add_box(f"Haveli_{side_name}_GatePull_{side_h}", (0.06, 0.07, 0.24), (sign * 18.29, hy, 1.24), mats["brass"], coll)
            else:
                # Upper Jharokha balcony window box with sandstone sill & carved lattice mullion
                if axis == "Y":
                    add_box(f"Haveli_{side_name}_Jharokha_{idx}", (1.9, 0.58, 1.35), (pos, sign * 17.88, 4.45), mats["sandstone_light"], coll)
                    add_box(f"Haveli_{side_name}_JharokhaWin_{idx}", (1.25, 0.18, 0.92), (pos, sign * 17.64, 4.45), shutter_mat, coll)
                    add_box(f"Haveli_{side_name}_JharokhaMullion_{idx}", (0.10, 0.22, 0.92), (pos, sign * 17.56, 4.45), mats["sandstone_light"], coll)
                    add_box(f"Haveli_{side_name}_JharokhaSill_{idx}", (2.10, 0.68, 0.16), (pos, sign * 17.84, 3.74), trim_mat, coll)
                    add_box(f"Haveli_{side_name}_JharokhaRoof_{idx}", (2.25, 0.75, 0.18), (pos, sign * 17.82, 5.20), trim_mat, coll)
                else:
                    add_box(f"Haveli_{side_name}_Jharokha_{idx}", (0.58, 1.9, 1.35), (sign * 17.88, pos, 4.45), mats["sandstone_light"], coll)
                    add_box(f"Haveli_{side_name}_JharokhaWin_{idx}", (0.18, 1.25, 0.92), (sign * 17.64, pos, 4.45), shutter_mat, coll)
                    add_box(f"Haveli_{side_name}_JharokhaMullion_{idx}", (0.22, 0.10, 0.92), (sign * 17.56, pos, 4.45), mats["sandstone_light"], coll)
                    add_box(f"Haveli_{side_name}_JharokhaSill_{idx}", (0.68, 2.10, 0.16), (sign * 17.84, pos, 3.74), trim_mat, coll)
                    add_box(f"Haveli_{side_name}_JharokhaRoof_{idx}", (0.75, 2.25, 0.18), (sign * 17.82, pos, 5.20), trim_mat, coll)

    # 4 distinct harmonious Indian courtyard facades
    build_haveli_facade("North", "Y", 1.0, mats["jaipur_pink"], mats["cream_plaster"], mats["sandstone_light"], mats["wood_teal"])
    build_haveli_facade("South", "Y", -1.0, mats["jodhpur_blue"], mats["cream_plaster"], mats["sandstone_light"], mats["teak_dark"])
    build_haveli_facade("East", "X", 1.0, mats["marigold_ochre"], mats["terracotta_pave"], mats["sandstone_trim"], mats["wood_teal"])
    build_haveli_facade("West", "X", -1.0, mats["cream_plaster"], mats["sage_teal"], mats["sandstone_trim"], mats["teak_dark"])

    # 4 Corner Haveli Towers with decorative skyline Chhatri domes (outside playable corner boundary)
    corner_towers = [
        ("NW", -19.2, 19.2, mats["jodhpur_blue"]),
        ("NE", 19.2, 19.2, mats["jaipur_pink"]),
        ("SE", 19.2, -19.2, mats["jaipur_pink"]),
        ("SW", -19.2, -19.2, mats["marigold_ochre"]),
    ]
    for cname, tx, ty, tmat in corner_towers:
        add_box(f"CornerTower_{cname}_Body", (3.6, 3.6, 8.2), (tx, ty, 4.1), tmat, coll)
        add_box(f"CornerTower_{cname}_Cornice", (4.0, 4.0, 0.35), (tx, ty, 8.25), mats["sandstone_light"], coll)
        add_chhatri_pavilion(
            f"CornerTower_{cname}_Chhatri",
            (tx, ty, 8.42),
            radius=1.18,
            pillar_h=1.75,
            dome_h=1.35,
            stone_mat=mats["sandstone_light"],
            trim_mat=mats["sandstone_trim"],
            dome_mat=mats["terracotta_pave"],
            brass_mat=mats["brass"],
            collection=coll,
            num_pillars=6,
        )

    # 10 Flush Spawn Pad Medallions (cover-protected pockets for 3-10 player matches)
    spawn_coords = [
        ("Spawn_01", -15.4, -15.4, 1.40),  # SW Mid Plinth corner
        ("Spawn_02",  15.4,  15.4, 1.40),  # NE Mid Plinth corner
        ("Spawn_03", -14.2,  14.2, 3.00),  # NW Blue Chhat terrace
        ("Spawn_04",  14.2, -14.2, 3.00),  # SE Pink Chhat terrace
        ("Spawn_05", -14.8,  14.8, 0.00),  # NW Under-terrace alcove
        ("Spawn_06",  14.8, -14.8, 0.00),  # SE Under-terrace alcove
        ("Spawn_07",  -3.6,  15.6, 0.00),  # North Haveli gate pocket (West)
        ("Spawn_08",   3.6, -15.6, 0.00),  # South Haveli gate pocket (East)
        ("Spawn_09",  15.6,  -3.6, 0.00),  # East Bazaar pocket (South)
        ("Spawn_10", -15.6,   3.6, 0.00),  # West Bazaar pocket (North)
    ]
    for sname, sx, sy, sz in spawn_coords:
        add_cylinder(sname, 0.62, 0.66, 0.030, 8, (sx, sy, sz + 0.015), mats["brass"], coll)
        add_cylinder(f"{sname}_Inner", 0.46, 0.46, 0.044, 8, (sx, sy, sz + 0.022), mats["sage_teal"], coll)


# ---------------------------------------------------------------------------
# 2. Central Chowk Pavilion & Diagonal Planters
# ---------------------------------------------------------------------------
def build_central_chowk(mats, coll):
    # Raised octagonal plinth (radius 4.8m, top Z = 0.65m)
    plinth_h = 0.65
    plinth_r = 4.85
    add_cylinder("Chowk_Plinth_Base", plinth_r + 0.14, plinth_r, plinth_h, 8, (0.0, 0.0, plinth_h * 0.5), mats["sandstone_trim"], coll, rot=(0, 0, math.pi / 8.0))
    add_cylinder("Chowk_Plinth_Inlay", plinth_r - 0.55, plinth_r - 0.55, 0.016, 8, (0.0, 0.0, plinth_h + 0.008), mats["terracotta_pave"], coll, rot=(0, 0, math.pi / 8.0))
    add_cylinder("Chowk_Plinth_InnerFloor", plinth_r - 0.95, plinth_r - 0.95, 0.030, 8, (0.0, 0.0, plinth_h + 0.015), mats["sandstone_light"], coll, rot=(0, 0, math.pi / 8.0))

    # 4 Smooth Cardinal Ramps leading onto the Central Chowk (N, S, E, W)
    # Octagon flat face sits at apothem = plinth_r * cos(pi/8) ≈ 4.48m
    apothem = plinth_r * math.cos(math.pi / 8.0) - 0.06
    ramp_len = 2.05
    ramp_w = 2.50
    cardinals = [
        ("N", (0.0, apothem + ramp_len), (0.0, apothem)),
        ("S", (0.0, -(apothem + ramp_len)), (0.0, -apothem)),
        ("E", (apothem + ramp_len, 0.0), (apothem, 0.0)),
        ("W", (-(apothem + ramp_len), 0.0), (-apothem, 0.0)),
    ]
    for cname, p0, p1 in cardinals:
        add_prism_ramp(f"Chowk_Ramp_{cname}", p0, p1, ramp_w, 0.0, plinth_h, mats["sandstone_light"], coll, curb_mat=mats["sandstone_trim"], curb_h=0.14)

    # 4 Diagonal Waist-High Balustrades (on NE, NW, SE, SW edges of the octagon -> Z = 0.65 -> 1.62m)
    bal_r = apothem - 0.20
    for idx, deg in enumerate((45, 135, 225, 315)):
        rad = math.radians(deg)
        bx = math.cos(rad) * bal_r
        by = math.sin(rad) * bal_r
        yaw = rad + math.pi * 0.5
        add_box(f"Chowk_Balustrade_{idx}", (2.65, 0.34, 0.92), (bx, by, plinth_h + 0.46), mats["sandstone_trim"], coll, rot=(0, 0, yaw))
        add_box(f"Chowk_BalustradeCap_{idx}", (2.82, 0.44, 0.12), (bx, by, plinth_h + 0.95), mats["sandstone_light"], coll, rot=(0, 0, yaw))

    # Open 8-Pillar Sandstone Chhatri Pavilion (Z = 0.65 -> 6.8m)
    add_chhatri_pavilion(
        "Central_Chhatri",
        (0.0, 0.0, plinth_h),
        radius=3.55,
        pillar_h=3.95,
        dome_h=2.05,
        stone_mat=mats["sandstone_light"],
        trim_mat=mats["sandstone_trim"],
        dome_mat=mats["terracotta_pave"],
        brass_mat=mats["brass"],
        collection=coll,
        num_pillars=8,
    )

    # Center Objective Pedestal (waist/ankle height, WebGL-safe vertical offsets)
    add_cylinder("Center_Objective", 0.95, 0.85, 0.22, 8, (0.0, 0.0, plinth_h + 0.11), mats["sandstone_trim"], coll)
    add_cylinder("Center_Objective_Ring", 0.68, 0.68, 0.25, 8, (0.0, 0.0, plinth_h + 0.125), mats["brass"], coll)
    add_cylinder("Center_Objective_Pad", 0.48, 0.48, 0.28, 8, (0.0, 0.0, plinth_h + 0.14), mats["sage_teal"], coll)

    # 4 Diagonal Courtyard Planter Islands (at +/-6.9, +/-6.9) to break cross-map sightlines
    for idx, (px, py) in enumerate(((-6.9, 6.9), (6.9, 6.9), (6.9, -6.9), (-6.9, -6.9))):
        add_cylinder(f"Chowk_PlanterWall_{idx}", 1.48, 1.42, 0.96, 8, (px, py, 0.48), mats["sandstone_trim"], coll)
        add_cylinder(f"Chowk_PlanterCap_{idx}", 1.54, 1.54, 0.10, 8, (px, py, 0.98), mats["sandstone_light"], coll)
        add_cylinder(f"Chowk_PlanterSoil_{idx}", 1.24, 1.24, 0.08, 8, (px, py, 0.94), mats["soil"], coll)
        # Lush low foliage mound + bougainvillea flowers (keeps total height ~1.55m for partial cover)
        add_icosphere(f"Chowk_PlanterBushMain_{idx}", 0.88, 1, (px, py, 1.22), (1.15, 1.15, 0.56), mats["foliage_deep"], coll)
        add_icosphere(f"Chowk_PlanterBushTop_{idx}", 0.58, 1, (px + 0.22, py - 0.18, 1.38), (1.0, 1.0, 0.55), mats["foliage_bright"], coll)
        for b_idx, b_ang in enumerate((0.2, 1.8, 3.4, 5.0)):
            fx = px + math.cos(b_ang) * 0.72
            fy = py + math.sin(b_ang) * 0.72
            add_icosphere(f"Chowk_PlanterBloom_{idx}_{b_idx}", 0.16, 1, (fx, fy, 1.32), (1.1, 1.1, 0.8), mats["bougainvillea"], coll)


# ---------------------------------------------------------------------------
# 3. Walkable Rooftop Terraces ("Chhat") & Mid-Level Bazaar Plinths
# ---------------------------------------------------------------------------
def build_terraces_and_ramps(mats, coll):
    def build_chhat_terrace(prefix, sx, sy, wall_mat, accent_mat, tank_mat):
        """
        Builds a full corner Chhat terrace (8.2m x 8.2m, deck top Z = 3.00m) in quadrant (sx, sy)
        where sx, sy in {-1, +1}. Has open pillared underpass, 2 smooth ramps, parapet with drop-down gap,
        water tank cover, charpai bench, and potted plants.
        """
        deck_z = 3.00
        slab_t = 0.26
        x_in = sx * 9.80
        x_out = sx * 18.00
        y_in = sy * 9.80
        y_out = sy * 18.00

        x0, x1 = min(x_in, x_out), max(x_in, x_out)
        y0, y1 = min(y_in, y_out), max(y_in, y_out)

        # Raised deck slab (leaves Z = 0.0 -> 2.74m completely open underneath!)
        add_box_bounds(f"{prefix}_DeckSlab", x0, x1, y0, y1, deck_z - slab_t, deck_z, wall_mat, coll)
        # Decorative terracotta floor trim border on top of terrace (18mm proud)
        add_box_bounds(f"{prefix}_DeckTopFloor", x0 + 0.35, x1 - 0.35, y0 + 0.35, y1 - 0.35, deck_z, deck_z + 0.018, mats["sandstone_light"], coll)
        # Underside sandstone fascia molding (non-overlapping abutment at inner corner)
        fy0 = min(y_in + sy * 0.18, y_out)
        fy1 = max(y_in + sy * 0.18, y_out)
        add_box_bounds(f"{prefix}_Fascia_X", x0, x1, y_in - sy * 0.18, y_in + sy * 0.18, deck_z - 0.36, deck_z - 0.06, mats["sandstone_trim"], coll)
        add_box_bounds(f"{prefix}_Fascia_Y", x_in - sx * 0.18, x_in + sx * 0.18, fy0, fy1, deck_z - 0.36, deck_z - 0.06, mats["sandstone_trim"], coll)

        # Support columns under inner corner and mid-spans (generous 3.6m+ wide pass-throughs)
        cols = [
            (sx * 10.15, sy * 10.15),
            (sx * 14.00, sy * 10.15),
            (sx * 10.15, sy * 14.00),
            (sx * 17.55, sy * 10.15),
            (sx * 10.15, sy * 17.55),
        ]
        for idx, (cx, cy) in enumerate(cols):
            add_box(f"{prefix}_ColBase_{idx}", (0.58, 0.58, 0.34), (cx, cy, 0.17), mats["sandstone_trim"], coll)
            add_box(f"{prefix}_ColShaft_{idx}", (0.44, 0.44, deck_z - slab_t - 0.34), (cx, cy, 0.34 + (deck_z - slab_t - 0.34) * 0.5), mats["sandstone_light"], coll)
            add_box(f"{prefix}_ColCap_{idx}", (0.64, 0.64, 0.22), (cx, cy, deck_z - slab_t - 0.11), mats["sandstone_trim"], coll)

        # Two smooth wide ramps climbing from Z=0.0 to Z=3.00m along the outer perimeter walls (end flush at 9.80)
        rx_center = sx * 16.55
        add_prism_ramp(
            f"{prefix}_Ramp_OuterX",
            (rx_center, sy * 2.60),
            (rx_center, sy * 9.80),
            width=2.45,
            z_start=0.0,
            z_end=deck_z,
            material=mats["sandstone_light"],
            collection=coll,
            curb_mat=accent_mat,
            curb_h=0.22,
        )
        ry_center = sy * 16.55
        add_prism_ramp(
            f"{prefix}_Ramp_OuterY",
            (sx * 2.60, ry_center),
            (sx * 9.80, ry_center),
            width=2.45,
            z_start=0.0,
            z_end=deck_z,
            material=mats["sandstone_light"],
            collection=coll,
            curb_mat=accent_mat,
            curb_h=0.22,
        )

        # Parapet walls (waist-high Z = 3.00 -> 4.02m) along inner edges, leaving a 2.2m jump-down gap near corner!
        # South/North parapet (along y_in): leave corner gap [x_in .. x_in + sx*2.1] and ramp landing open
        p_x0 = min(sx * 11.9, sx * 15.1)
        p_x1 = max(sx * 11.9, sx * 15.1)
        add_box_bounds(f"{prefix}_Parapet_X", p_x0, p_x1, min(y_in, y_in + sy * 0.34), max(y_in, y_in + sy * 0.34), deck_z, deck_z + 0.96, wall_mat, coll)
        add_box_bounds(f"{prefix}_ParapetCap_X", p_x0 - 0.06, p_x1 + 0.06, min(y_in - sy * 0.05, y_in + sy * 0.39), max(y_in - sy * 0.05, y_in + sy * 0.39), deck_z + 0.96, deck_z + 1.08, mats["sandstone_light"], coll)

        # East/West parapet (along x_in): leave corner gap [y_in .. y_in + sy*2.1] and ramp landing open
        p_y0 = min(sy * 11.9, sy * 15.1)
        p_y1 = max(sy * 11.9, sy * 15.1)
        add_box_bounds(f"{prefix}_Parapet_Y", min(x_in, x_in + sx * 0.34), max(x_in, x_in + sx * 0.34), p_y0, p_y1, deck_z, deck_z + 0.96, wall_mat, coll)
        add_box_bounds(f"{prefix}_ParapetCap_Y", min(x_in - sx * 0.05, x_in + sx * 0.39), max(x_in - sx * 0.05, x_in + sx * 0.39), p_y0 - 0.06, p_y1 + 0.06, deck_z + 0.96, deck_z + 1.08, mats["sandstone_light"], coll)

        # Corner pillar post marking the jump-down corner
        add_box(f"{prefix}_CornerPost", (0.48, 0.48, 1.18), (sx * 10.02, sy * 10.02, deck_z + 0.59), mats["sandstone_trim"], coll)
        add_icosphere(f"{prefix}_CornerFinial", 0.22, 1, (sx * 10.02, sy * 10.02, deck_z + 1.32), (1.0, 1.0, 1.2), accent_mat, coll)

        # Iconic Indian rooftop ribbed water tank on raised concrete plinth (doubles as full sniper cover!)
        tx, ty = sx * 15.6, sy * 15.6
        add_box(f"{prefix}_TankPlinth", (2.1, 2.1, 0.30), (tx, ty, deck_z + 0.15), mats["sandstone_trim"], coll)
        add_cylinder(f"{prefix}_WaterTankBody", 0.88, 0.88, 1.65, 12, (tx, ty, deck_z + 0.30 + 0.825), tank_mat, coll)
        for r_idx, rz in enumerate((0.55, 1.00, 1.45)):
            add_cylinder(f"{prefix}_WaterTankRib_{r_idx}", 0.93, 0.93, 0.10, 12, (tx, ty, deck_z + 0.30 + rz), tank_mat, coll)
        add_cylinder(f"{prefix}_WaterTankLid", 0.44, 0.42, 0.12, 10, (tx, ty, deck_z + 2.01), tank_mat, coll)

        # Low wooden charpai / terrace bench tucked along outer edge + potted plants
        bx, by = sx * 13.2, sy * 16.6
        add_box(f"{prefix}_CharpaiFrame", (1.85, 0.92, 0.12), (bx, by, deck_z + 0.42), mats["wood_warm"], coll)
        add_box(f"{prefix}_CharpaiWeave", (1.68, 0.78, 0.06), (bx, by, deck_z + 0.48), mats["canvas_cream"], coll)
        for lx in (-0.82, 0.82):
            for ly in (-0.36, 0.36):
                add_cylinder(f"{prefix}_CharpaiLeg_{lx}_{ly}", 0.05, 0.04, 0.40, 6, (bx + lx, by + ly, deck_z + 0.20), mats["teak_dark"], coll)

        add_potted_plant(f"{prefix}_Plant1", (sx * 11.4, sy * 10.6, deck_z), 1.05, mats["terracotta_pot"], mats["soil"], [mats["foliage_deep"], mats["foliage_bright"]], coll, flower_mat=mats["marigold_flower"])
        add_potted_plant(f"{prefix}_Plant2", (sx * 10.6, sy * 15.6, deck_z), 1.15, mats["terracotta_pot"], mats["soil"], [mats["foliage_deep"], mats["foliage_bright"]], coll, flower_mat=mats["bougainvillea"])

    # NW Blue Chhat (sx = -1, sy = +1) & SE Pink Chhat (sx = +1, sy = -1)
    build_chhat_terrace("Chhat_NW_Blue", -1.0, 1.0, mats["jodhpur_blue"], mats["sandstone_trim"], mats["tank_black"])
    build_chhat_terrace("Chhat_SE_Pink", 1.0, -1.0, mats["jaipur_pink"], mats["sandstone_trim"], mats["tank_yellow"])

    # SW & NE Mid-Level Bazaar Plinths (Z = 1.40m) for multi-height step-ups & safe spawns
    def build_mid_plinth(prefix, sx, sy, wall_mat, trim_mat):
        deck_z = 1.40
        x_in, x_out = sx * 12.6, sx * 18.0
        y_in, y_out = sy * 12.6, sy * 18.0
        x0, x1 = min(x_in, x_out), max(x_in, x_out)
        y0, y1 = min(y_in, y_out), max(y_in, y_out)

        add_box_bounds(f"{prefix}_Body", x0, x1, y0, y1, 0.0, deck_z - 0.14, wall_mat, coll)
        add_box_bounds(f"{prefix}_TopTrim", x0 - 0.08, x1 + 0.08, y0 - 0.08, y1 + 0.08, deck_z - 0.14, deck_z, mats["sandstone_light"], coll)
        add_box_bounds(f"{prefix}_FloorInlay", x0 + 0.45, x1 - 0.45, y0 + 0.45, y1 - 0.45, deck_z, deck_z + 0.018, trim_mat, coll)

        # Low waist-high corner parapet L-shield on inner corner (clean non-overlapping abutment + corner post)
        add_box_bounds(f"{prefix}_Shield_X", min(x_in + sx * 0.34, x_in + sx * 2.4), max(x_in + sx * 0.34, x_in + sx * 2.4), min(y_in, y_in + sy * 0.34), max(y_in, y_in + sy * 0.34), deck_z, deck_z + 0.96, wall_mat, coll)
        add_box_bounds(f"{prefix}_Shield_Y", min(x_in, x_in + sx * 0.34), max(x_in, x_in + sx * 0.34), min(y_in + sy * 0.34, y_in + sy * 2.4), max(y_in + sy * 0.34, y_in + sy * 2.4), deck_z, deck_z + 0.96, wall_mat, coll)
        add_box(f"{prefix}_Shield_CornerPost", (0.42, 0.42, 1.12), (x_in + sx * 0.17, y_in + sy * 0.17, deck_z + 0.56), mats["sandstone_light"], coll)

        # Two wide smooth ramps connecting flush to courtyard & plinth edge (12.60)
        add_prism_ramp(f"{prefix}_Ramp_X", (sx * 16.5, sy * 9.4), (sx * 16.5, sy * 12.60), 2.35, 0.0, deck_z, mats["sandstone_light"], coll, curb_mat=trim_mat, curb_h=0.14)
        add_prism_ramp(f"{prefix}_Ramp_Y", (sx * 9.4, sy * 16.5), (sx * 12.60, sy * 16.5), 2.35, 0.0, deck_z, mats["sandstone_light"], coll, curb_mat=trim_mat, curb_h=0.14)

    build_mid_plinth("Plinth_SW", -1.0, -1.0, mats["marigold_ochre"], mats["sandstone_trim"])
    build_mid_plinth("Plinth_NE", 1.0, 1.0, mats["sage_teal"], mats["sandstone_trim"])


# ---------------------------------------------------------------------------
# 4. Signature Indian Landmarks: Chai Tapri, Spice Bazaar, Auto-Rickshaw & Handcart
# ---------------------------------------------------------------------------
def build_chai_tapri(coll, mats):
    """Ground-floor Chai Tapri tucked cleanly along West-SW edge (X in [-17.8, -14.8], Y in [-8.7, -4.9], clear of SW ramp)."""
    bx, by = -16.4, -6.8

    # Raised wooden plinth & lower painted teal kiosk front + counter
    add_box("ChaiTapri_Platform", (2.6, 3.6, 0.16), (bx, by, 0.08), mats["sandstone_trim"], coll)
    add_box("ChaiTapri_CounterBase", (1.05, 3.0, 0.92), (bx + 0.48, by, 0.16 + 0.46), mats["wood_teal"], coll)
    add_box("ChaiTapri_CounterTop", (1.22, 3.18, 0.10), (bx + 0.48, by, 1.13), mats["wood_warm"], coll)
    # Back storage shelf & snack cabinet
    add_box("ChaiTapri_BackRack", (0.55, 3.0, 2.25), (bx - 0.85, by, 0.16 + 1.125), mats["teak_dark"], coll)

    # Four slim corner posts & sloped corrugated tin awning
    for px in (bx - 1.05, bx + 0.95):
        for py in (by - 1.55, by + 1.55):
            top_z = 3.12 if px < bx else 2.72
            add_box(f"ChaiTapri_Post_{px:.1f}_{py:.1f}", (0.13, 0.13, top_z - 0.16), (px, py, 0.16 + (top_z - 0.16) * 0.5), mats["teak_dark"], coll)

    # Sloped corrugated tin roof (higher at back, sloping down slightly toward +X)
    add_box("ChaiTapri_TinRoof", (2.85, 3.75, 0.09), (bx + 0.12, by, 2.94), mats["tin_corrugated"], coll, rot=(0.0, math.radians(9.0), 0.0))
    # Crisp marigold & cream fascia signboard tucked neatly under awning lip
    add_box("ChaiTapri_Signboard", (0.10, 2.40, 0.34), (bx + 1.12, by, 2.55), mats["marigold_ochre"], coll)
    add_box("ChaiTapri_SignInset", (0.12, 2.22, 0.22), (bx + 1.13, by, 2.55), mats["cream_plaster"], coll)

    # Authentic Chai Tapri counter props: brass kettle, kulhad stacks, snack jars, hanging lantern
    # Brass kettle + stove burner
    add_box("ChaiTapri_Stove", (0.38, 0.38, 0.12), (bx + 0.50, by - 0.72, 1.24), mats["iron_dark"], coll)
    add_cylinder("ChaiTapri_Kettle", 0.16, 0.11, 0.24, 10, (bx + 0.50, by - 0.72, 1.42), mats["brass"], coll)
    add_cylinder("ChaiTapri_KettleLid", 0.09, 0.04, 0.06, 8, (bx + 0.50, by - 0.72, 1.56), mats["brass"], coll)
    # Terracotta kulhads (stacked cups)
    for k_idx, (ky, kz) in enumerate(((0.15, 1.22), (0.32, 1.22), (0.24, 1.31), (0.48, 1.22))):
        add_cylinder(f"ChaiTapri_Kulhad_{k_idx}", 0.045, 0.06, 0.09, 8, (bx + 0.62, by + ky, kz), mats["terracotta_pot"], coll)
    # Glass biscuit / samosa jars
    for j_idx, jy in enumerate((0.88, 1.15)):
        add_cylinder(f"ChaiTapri_Jar_{j_idx}", 0.10, 0.10, 0.24, 8, (bx + 0.52, by + jy, 1.30), mats["glass_clear"], coll, cast_shadow=False)
        add_cylinder(f"ChaiTapri_JarLid_{j_idx}", 0.105, 0.105, 0.04, 8, (bx + 0.52, by + jy, 1.44), mats["brass"], coll)

    # Warm hanging lantern under awning (clear of signboard at Z=2.04)
    add_cylinder("ChaiTapri_LanternCord", 0.015, 0.015, 0.52, 6, (bx + 0.75, by + 0.25, 2.48), mats["iron_dark"], coll)
    add_cylinder("ChaiTapri_LanternGlow", 0.10, 0.08, 0.20, 8, (bx + 0.75, by + 0.25, 2.12), mats["lantern_glow"], coll, cast_shadow=False)
    add_cylinder("ChaiTapri_LanternCap", 0.15, 0.04, 0.08, 8, (bx + 0.75, by + 0.25, 2.25), mats["brass"], coll)

    # Outdoor wooden bench & round stools in front of Chai Tapri (doubles as low cover!)
    add_box("ChaiTapri_BenchSeat", (0.55, 2.00, 0.09), (bx + 2.25, by - 0.30, 0.46), mats["wood_warm"], coll)
    for ly in (-0.80, 0.80):
        add_box(f"ChaiTapri_BenchLeg_{ly}", (0.46, 0.10, 0.42), (bx + 2.25, by - 0.30 + ly, 0.21), mats["teak_dark"], coll)
    add_cylinder("ChaiTapri_Stool_1", 0.22, 0.22, 0.45, 8, (bx + 2.20, by + 1.05, 0.225), mats["wood_warm"], coll)


def build_spice_bazaar(coll, mats):
    """East-NE Spice & Textile Bazaar Stalls matching the footprint & detail density of Chai Tapri."""
    for sname, (sx, sy, _), awning_m1, awning_m2 in [
        ("Bazaar_SpiceStall", (16.4, 8.1, 0.0), mats["fabric_saffron"], mats["cream_plaster"]),
        ("Bazaar_TextileStall", (8.1, 16.4, 0.0), mats["fabric_coral"], mats["cream_plaster"]),
    ]:
        # Local space: faces -X for SpiceStall (yaw=pi), faces -Y for TextileStall (yaw=pi/2)
        rot_z = math.pi if sx > 12.0 else math.pi * 0.5

        def place_local(part, size, lx, ly, lz, mat, lrot=(0, 0, 0)):
            v = rot_z_vec(lx, ly, lz, rot_z)
            add_box(f"{sname}_{part}", size, (sx + v.x, sy + v.y, v.z), mat, coll, rot=(lrot[0], lrot[1], lrot[2] + rot_z))

        place_local("Platform", (2.5, 3.8, 0.14), 0.0, 0.0, 0.07, mats["sandstone_trim"])
        place_local("CounterBase", (1.0, 3.2, 0.88), 0.45, 0.0, 0.58, mats["wood_warm"])
        place_local("CounterTop", (1.18, 3.38, 0.09), 0.45, 0.0, 1.06, mats["wood_crate"])
        for px in (-0.95, 0.90):
            for py in (-1.65, 1.65):
                top_z = 3.00 if px < 0 else 2.60
                place_local(f"Post_{px}_{py}", (0.12, 0.12, top_z - 0.14), px, py, 0.14 + (top_z - 0.14) * 0.5, mats["teak_dark"])

        # Striped awning panels (5 strips)
        for a_idx in range(5):
            ay = -1.52 + a_idx * 0.76
            amat = awning_m1 if a_idx % 2 == 0 else awning_m2
            place_local(f"Awning_{a_idx}", (2.65, 0.76, 0.07), 0.12, ay, 2.82, amat, lrot=(0.0, math.radians(10.0), 0.0))

        # Conical spice bowls or rolled fabric bolts on counter
        if sname == "Bazaar_SpiceStall":
            spice_mats = [mats["turmeric_gold"], mats["chili_red"], mats["marigold_flower"], mats["foliage_bright"]]
            for sp_idx, sp_y in enumerate((-1.05, -0.35, 0.35, 1.05)):
                v = rot_z_vec(0.48, sp_y, 1.18, rot_z)
                add_cylinder(f"{sname}_Bowl_{sp_idx}", 0.20, 0.28, 0.15, 8, (sx + v.x, sy + v.y, v.z), mats["terracotta_pot"], coll)
                add_cylinder(f"{sname}_Spice_{sp_idx}", 0.25, 0.02, 0.24, 8, (sx + v.x, sy + v.y, v.z + 0.17), spice_mats[sp_idx], coll)
        else:
            bolt_mats = [mats["fabric_teal"], mats["fabric_saffron"], mats["jaipur_pink"], mats["indigo_accent"]]
            for b_idx, (bx_off, bz_off) in enumerate(((0.38, 1.22), (0.66, 1.22), (0.52, 1.42), (0.45, 1.22))):
                ly = -0.95 + b_idx * 0.58
                v = rot_z_vec(bx_off, ly, bz_off, rot_z)
                add_cylinder(f"{sname}_Bolt_{b_idx}", 0.13, 0.13, 0.85, 8, (sx + v.x, sy + v.y, v.z), bolt_mats[b_idx], coll, rot=(math.pi * 0.5, 0.0, rot_z))


def build_auto_rickshaw(coll, mats, origin=(-10.8, -0.8, 0.0), yaw_deg=18.0):
    """
    Sculpted Bajaj RE-style Low-Poly Indian Auto-Rickshaw (~2.68m long x 1.34m wide x 1.82m tall).
    Tapered curved front nose, arched mudguard, swept 3-panel windscreen with mirrors & wiper,
    open passenger cabin with visible seats/handlebar/fare-meter, rear louvers & tail lights,
    and domed charcoal canvas soft-top roof with rear window.
    """
    ox, oy, oz = origin
    yaw = math.radians(yaw_deg)
    loc = (ox, oy, oz)
    rot_base = (0.0, 0.0, yaw)

    def add_local_box(name, size, lx, ly, lz, mat, lrot=(0.0, 0.0, 0.0), cast_shadow=True):
        v = rot_z_vec(lx, ly, lz, yaw)
        add_box(f"Auto_{name}", size, (ox + v.x, oy + v.y, oz + v.z), mat, coll, rot=(lrot[0], lrot[1], lrot[2] + yaw), cast_shadow=cast_shadow)

    def add_local_cyl(name, r1, r2, depth, segs, lx, ly, lz, mat, lrot=(0.0, 0.0, 0.0), cast_shadow=True):
        v = rot_z_vec(lx, ly, lz, yaw)
        add_cylinder(f"Auto_{name}", r1, r2, depth, segs, (ox + v.x, oy + v.y, oz + v.z), mat, coll, rot=(lrot[0], lrot[1], lrot[2] + yaw), cast_shadow=cast_shadow)

    def add_local_loft(name, rings, mat, closed_u=True, cap_ends=True, cast_shadow=True):
        return add_lofted_shell(f"Auto_{name}", rings, mat, coll, closed_u=closed_u, cap_ends=cap_ends, loc=loc, rot=rot_base, cast_shadow=cast_shadow)

    def make_thick_u_ring(outer_pts, z, thickness=0.045):
        """Given an open polyline [(x, y), ...] from left to right, builds a closed manifold ring at Z."""
        n = len(outer_pts)
        inner_pts = []
        for i in range(n):
            p = Vector((outer_pts[i][0], outer_pts[i][1]))
            if i == 0:
                t = (Vector(outer_pts[1]) - p).normalized()
            elif i == n - 1:
                t = (p - Vector(outer_pts[n - 2])).normalized()
            else:
                t = (Vector(outer_pts[i + 1]) - Vector(outer_pts[i - 1])).normalized()
            # Inward normal assuming outer_pts goes left->front->right (clockwise in XY) or left->rear->right (CCW)
            # Determine inward vector toward origin (0, 0) cleanly:
            nrm = Vector((t.y, -t.x))
            if nrm.dot(-p) < 0:
                nrm = -nrm
            ip = p + nrm * thickness
            inner_pts.append((ip.x, ip.y, z))
        outer_3d = [(x, y, z) for (x, y) in outer_pts]
        return outer_3d + list(reversed(inner_pts))

    # 1. Three Chamfered Wheels (R = 0.23m, center Z = 0.23m) + Fork + Rear Axle
    wheel_coords = [
        ("FrontWheel", 0.0, 1.02, 0.23),
        ("RearWheel_L", -0.57, -0.78, 0.23),
        ("RearWheel_R", 0.57, -0.78, 0.23),
    ]
    for wname, wx, wy, wz in wheel_coords:
        add_local_cyl(f"{wname}_Tread", 0.23, 0.23, 0.125, 12, wx, wy, wz, mats["rubber"], lrot=(0.0, math.pi * 0.5, 0.0))
        add_local_cyl(f"{wname}_Sidewall", 0.20, 0.20, 0.145, 12, wx, wy, wz, mats["rubber"], lrot=(0.0, math.pi * 0.5, 0.0))
        add_local_cyl(f"{wname}_Rim", 0.13, 0.13, 0.155, 10, wx, wy, wz, mats["auto_chrome"], lrot=(0.0, math.pi * 0.5, 0.0))
        add_local_cyl(f"{wname}_Cap", 0.072, 0.072, 0.168, 8, wx, wy, wz, mats["auto_yellow"], lrot=(0.0, math.pi * 0.5, 0.0))

    # Rear axle tube & front telescopic fork struts
    add_local_cyl("RearAxle", 0.032, 0.032, 1.12, 8, 0.0, -0.78, 0.23, mats["iron_dark"], lrot=(0.0, math.pi * 0.5, 0.0))
    add_local_cyl("FrontAxle", 0.025, 0.025, 0.24, 8, 0.0, 1.02, 0.23, mats["auto_chrome"], lrot=(0.0, math.pi * 0.5, 0.0))
    for fx in (-0.095, 0.095):
        add_local_cyl(f"ForkStrut_{fx}", 0.026, 0.024, 0.52, 8, fx, 0.96, 0.47, mats["auto_chrome"], lrot=(math.radians(13.0), 0.0, 0.0))

    # Arched 5-segment Yellow Front Mudguard over front wheel (center y=1.02, z=0.23)
    mud_rings = []
    for deg in (18, 48, 78, 108, 138):
        ang = math.radians(deg)
        cy = 1.02 + math.cos(ang) * 0.275
        cz = 0.23 + math.sin(ang) * 0.275
        cy_out = 1.02 + math.cos(ang) * 0.305
        cz_out = 0.23 + math.sin(ang) * 0.305
        mud_rings.append([
            (-0.105, cy, cz),
            (0.105, cy, cz),
            (0.095, cy_out, cz_out),
            (-0.095, cy_out, cz_out),
        ])
    add_local_loft("FrontMudguard", mud_rings, mats["auto_yellow"], closed_u=True, cap_ends=True)

    # 2. Under-Chassis Pan, Floorboard & Side Step Sills
    add_local_box("ChassisSpine", (0.76, 2.12, 0.08), 0.0, -0.05, 0.27, mats["iron_dark"])
    add_local_box("FloorDeck", (1.16, 1.66, 0.05), 0.0, -0.10, 0.33, mats["iron_dark"])
    # Open doorway low side sills & chrome hip-guard grab rails (Y in [-0.34, +0.68])
    for sx in (-0.59, 0.59):
        add_local_box(f"DoorSill_Green_{sx}", (0.07, 1.04, 0.12), sx, 0.17, 0.37, mats["auto_green"])
        add_local_box(f"DoorSill_Step_{sx}", (0.11, 0.88, 0.035), sx + (0.02 if sx > 0 else -0.02), 0.17, 0.31, mats["rubber"])
        # Chrome hip-guard safety rail beside rear passenger entry
        add_local_cyl(f"SideGuardH_{sx}", 0.018, 0.018, 0.56, 8, sx, -0.06, 0.74, mats["auto_chrome"], lrot=(math.pi * 0.5, 0.0, 0.0))
        add_local_cyl(f"SideGuardV_{sx}", 0.018, 0.018, 0.32, 8, sx, 0.20, 0.58, mats["auto_chrome"])

    # 3. Sculpted Tapered Curved Front Nose with Front Wheel-Arch Cutout
    # Center front lifts to Z=0.56 so the front wheel, yellow mudguard & chrome fork show cleanly!
    def nose_ring(z_vals_per_pt, thickness=0.045):
        pts_xy = [
            (-0.60, 0.68),
            (-0.56, 0.96),
            (-0.39, 1.21),
            (0.0,   1.35),
            (0.39,  1.21),
            (0.56,  0.96),
            (0.60,  0.68),
        ]
        # Slope nose back as z rises from 0.33 to 0.98
        outer_3d = []
        inner_3d = []
        n = len(pts_xy)
        for i, ((px, py), pz) in enumerate(zip(pts_xy, z_vals_per_pt)):
            t_z = max(0.0, min(1.0, (pz - 0.33) / 0.65))
            w_sc = 1.0 - 0.04 * t_z
            y_back = (0.04, 0.10, 0.16, 0.24, 0.16, 0.10, 0.04)[i] * t_z
            ox_p, oy_p = px * w_sc, py - y_back
            outer_3d.append((ox_p, oy_p, pz))
        for i in range(n - 1, -1, -1):
            p = Vector((outer_3d[i][0], outer_3d[i][1]))
            if i == 0:
                t = (Vector((outer_3d[1][0], outer_3d[1][1])) - p).normalized()
            elif i == n - 1:
                t = (p - Vector((outer_3d[n - 2][0], outer_3d[n - 2][1]))).normalized()
            else:
                t = (Vector((outer_3d[i + 1][0], outer_3d[i + 1][1])) - Vector((outer_3d[i - 1][0], outer_3d[i - 1][1]))).normalized()
            nrm = Vector((t.y, -t.x))
            if nrm.dot(-p) < 0:
                nrm = -nrm
            ip = p + nrm * thickness
            inner_3d.append((ip.x, ip.y, outer_3d[i][2]))
        return outer_3d + inner_3d

    # Bottom edge: side legs sit at Z=0.33, arch rises cleanly to Z=0.56 over the front wheel!
    z_bot_arch = [0.33, 0.36, 0.50, 0.57, 0.50, 0.36, 0.33]
    z_mid_arch = [0.56, 0.58, 0.64, 0.68, 0.64, 0.58, 0.56]
    z_seam     = [0.79] * 7
    z_top      = [0.98] * 7

    add_local_loft("FrontNose_Green", [nose_ring(z_bot_arch), nose_ring(z_mid_arch), nose_ring(z_seam)], mats["auto_green"], closed_u=True, cap_ends=True)
    add_local_loft("FrontNose_Yellow", [nose_ring(z_seam), nose_ring(z_top)], mats["auto_yellow"], closed_u=True, cap_ends=True)

    # Front nose exterior details: Chrome bumper, recessed headlight, cheek blinkers, front number plate
    bumper_pts = [
        (-0.46, 1.24, 0.41),
        (-0.26, 1.38, 0.41),
        (0.26,  1.38, 0.41),
        (0.46,  1.24, 0.41),
    ]
    for i in range(len(bumper_pts) - 1):
        p0 = Vector(bumper_pts[i])
        p1 = Vector(bumper_pts[i + 1])
        mid = (p0 + p1) * 0.5
        seg = p1 - p0
        rot_q = Vector((0, 0, 1)).rotation_difference(seg.normalized()).to_euler()
        add_local_cyl(f"FrontBumper_{i}", 0.020, 0.020, seg.length + 0.015, 8, mid.x, mid.y, mid.z, mats["auto_chrome"], lrot=(rot_q.x, rot_q.y, rot_q.z))
    for bx in (-0.28, 0.28):
        add_local_cyl(f"FrontBumperStay_{bx}", 0.015, 0.015, 0.20, 6, bx, 1.26, 0.41, mats["iron_dark"], lrot=(math.pi * 0.5, 0.0, 0.0))

    # Front chrome headlight housing & slightly recessed warm-halogen lens
    add_local_cyl("HeadlightBezel", 0.125, 0.115, 0.085, 12, 0.0, 1.22, 0.72, mats["auto_chrome"], lrot=(math.radians(76.0), 0.0, 0.0))
    add_local_cyl("HeadlightGlow", 0.088, 0.088, 0.090, 12, 0.0, 1.225, 0.72, mats["headlight"], lrot=(math.radians(76.0), 0.0, 0.0), cast_shadow=False)
    # Cheek turn indicators + front license plate tucked neatly below headlight
    for sgn in (-1.0, 1.0):
        add_local_box(f"FrontBlinkerBase_{sgn}", (0.10, 0.065, 0.070), sgn * 0.37, 1.13, 0.87, mats["iron_dark"], lrot=(0.0, 0.0, sgn * math.radians(-28.0)))
        add_local_box(f"FrontBlinkerLens_{sgn}", (0.08, 0.045, 0.052), sgn * 0.38, 1.145, 0.87, mats["marigold_flower"], lrot=(0.0, 0.0, sgn * math.radians(-28.0)))
    add_local_box("FrontPlateBack", (0.26, 0.028, 0.092), 0.0, 1.31, 0.57, mats["iron_dark"], lrot=(math.radians(-18.0), 0.0, 0.0))
    add_local_box("FrontPlate", (0.23, 0.032, 0.070), 0.0, 1.315, 0.57, mats["cream_plaster"], lrot=(math.radians(-18.0), 0.0, 0.0))

    # 4. Swept 5-Point Curved Yellow Windscreen Frame (Flush with nose_ring top!) + Clear Glass + Wiper + Mirrors
    ws_bot = [(-0.576, 0.64), (-0.538, 0.86), (-0.374, 1.05), (0.0, 1.11), (0.374, 1.05), (0.538, 0.86), (0.576, 0.64)]
    ws_top = [(-0.565, 0.44), (-0.515, 0.65), (-0.365, 0.83), (0.0, 0.89), (0.365, 0.83), (0.515, 0.65), (0.565, 0.44)]

    def interp_ws(t):
        return [(ws_bot[i][0] * (1 - t) + ws_top[i][0] * t, ws_bot[i][1] * (1 - t) + ws_top[i][1] * t) for i in range(7)]

    # Lower sill & upper header bars
    add_local_loft("WindscreenSill", [make_thick_u_ring(interp_ws(0.0), 0.98, 0.042), make_thick_u_ring(interp_ws(0.10), 1.04, 0.042)], mats["auto_yellow"], closed_u=True, cap_ends=True)
    add_local_loft("WindscreenHeader", [make_thick_u_ring(interp_ws(0.88), 1.50, 0.042), make_thick_u_ring(interp_ws(1.00), 1.57, 0.042)], mats["auto_yellow"], closed_u=True, cap_ends=True)

    # Outer A-pillars & inner corner mullions connecting sill to header
    for idx, p_idx in enumerate((0, 6)):
        x0, y0 = ws_bot[p_idx]
        x1, y1 = ws_top[p_idx]
        tilt = math.atan2(y0 - y1, 1.57 - 0.98)
        add_local_box(f"APillar_{idx}", (0.065, 0.065, 0.63), (x0 + x1) * 0.5, (y0 + y1) * 0.5, 1.275, mats["auto_yellow"], lrot=(tilt, 0.0, 0.0))

    for idx, p_idx in enumerate((2, 4)):
        x0, y0 = ws_bot[p_idx]
        x1, y1 = ws_top[p_idx]
        tilt = math.atan2(y0 - y1, 1.57 - 0.98)
        add_local_box(f"WindscreenMullion_{idx}", (0.032, 0.032, 0.54), (x0 + x1) * 0.5, (y0 + y1) * 0.5, 1.27, mats["rubber"], lrot=(tilt, 0.0, 0.0))

    # Curved clear glass inside windscreen frame
    ws_glass_bot = [(x * 0.96, y * 0.985, 1.03) for (x, y) in interp_ws(0.08)]
    ws_glass_top = [(x * 0.96, y * 0.985, 1.51) for (x, y) in interp_ws(0.90)]
    add_local_loft("WindscreenGlass", [ws_glass_bot, ws_glass_top], mats["glass_clear"], closed_u=False, cap_ends=False, cast_shadow=False)

    # Wiper blade & side wing mirrors on chrome stalks
    add_local_box("WiperArm", (0.34, 0.024, 0.024), 0.12, 1.04, 1.08, mats["iron_dark"], lrot=(0.0, math.radians(10.0), 0.0))
    for sgn in (-1.0, 1.0):
        add_local_cyl(f"MirrorStalk_{sgn}", 0.012, 0.012, 0.16, 6, sgn * 0.62, 0.62, 1.16, mats["auto_chrome"], lrot=(0.0, sgn * math.radians(65.0), 0.0))
        add_local_box(f"MirrorHead_{sgn}", (0.04, 0.075, 0.11), sgn * 0.69, 0.61, 1.20, mats["iron_dark"], lrot=(0.0, 0.0, sgn * math.radians(-15.0)))

    # 5. Curved Open Passenger Cabin & Rear Engine Shell (Green Z=0.31->0.76, Yellow Z=0.76->0.98)
    def rear_u_profile(t_z):
        taper = 0.03 * t_z
        return [
            (-0.60 + taper, -0.34),
            (-0.61 + taper, -0.92),
            (-0.47 + taper, -1.12),
            (0.0,           -1.17 + 0.03 * t_z),
            (0.47 - taper,  -1.12),
            (0.61 - taper,  -0.92),
            (0.60 - taper,  -0.34),
        ]

    rear_green_rings = [
        make_thick_u_ring(rear_u_profile(0.0), 0.31, thickness=0.048),
        make_thick_u_ring(rear_u_profile(0.5), 0.54, thickness=0.048),
        make_thick_u_ring(rear_u_profile(0.68), 0.76, thickness=0.048),
    ]
    add_local_loft("CabinRear_Green", rear_green_rings, mats["auto_green"], closed_u=True, cap_ends=True)

    rear_yellow_rings = [
        make_thick_u_ring(rear_u_profile(0.68), 0.76, thickness=0.048),
        make_thick_u_ring(rear_u_profile(1.0), 0.98, thickness=0.048),
    ]
    add_local_loft("CabinRear_Yellow", rear_yellow_rings, mats["auto_yellow"], closed_u=True, cap_ends=True)

    # Arched Rear Wheel Fender Flares over rear tires (at +/-0.62, y=-0.78)
    for sgn in (-1.0, 1.0):
        flare_rings = []
        for deg in (20, 55, 90, 125, 160):
            ang = math.radians(deg)
            fy = -0.78 + math.cos(ang) * 0.285
            fz = 0.23 + math.sin(ang) * 0.285
            flare_rings.append([
                (sgn * 0.57, fy, fz - 0.02),
                (sgn * 0.65, fy, fz - 0.02),
                (sgn * 0.65, fy, fz + 0.035),
                (sgn * 0.57, fy, fz + 0.035),
            ])
        add_local_loft(f"RearFender_{sgn}", flare_rings, mats["auto_yellow"], closed_u=True, cap_ends=True)

    # Rear engine hatch, louver vents, tail lights, bumper & plate
    add_local_box("RearEngineHatch", (0.76, 0.07, 0.34), 0.0, -1.19, 0.53, mats["auto_green"])
    for l_idx, lz in enumerate((0.43, 0.49, 0.55, 0.61)):
        add_local_box(f"RearLouver_{l_idx}", (0.56, 0.02, 0.022), 0.0, -1.23, lz, mats["iron_dark"])
    add_local_cyl("RearBumper", 0.020, 0.020, 1.04, 8, 0.0, -1.25, 0.35, mats["auto_chrome"], lrot=(0.0, math.pi * 0.5, 0.0))
    for sgn in (-1.0, 1.0):
        add_local_cyl(f"RearBumperStay_{sgn}", 0.015, 0.015, 0.12, 6, sgn * 0.36, -1.20, 0.35, mats["iron_dark"], lrot=(math.pi * 0.5, 0.0, 0.0))
        add_local_box(f"TailLightPod_{sgn}", (0.16, 0.05, 0.085), sgn * 0.46, -1.15, 0.72, mats["iron_dark"], lrot=(0.0, 0.0, sgn * math.radians(16.0)))
        add_local_box(f"TailRed_{sgn}", (0.085, 0.055, 0.062), sgn * 0.43, -1.16, 0.72, mats["auto_taillight"], lrot=(0.0, 0.0, sgn * math.radians(16.0)), cast_shadow=False)
        add_local_box(f"TailAmber_{sgn}", (0.055, 0.055, 0.062), sgn * 0.50, -1.14, 0.72, mats["marigold_flower"], lrot=(0.0, 0.0, sgn * math.radians(16.0)))
    add_local_box("RearPlate", (0.24, 0.03, 0.08), 0.0, -1.21, 0.85, mats["cream_plaster"])

    # 6. Detailed Cabin Interior (Tucked cleanly inside curved shell; zero poke-through!)
    add_local_box("PassSeatBase", (0.92, 0.42, 0.16), 0.0, -0.76, 0.55, mats["auto_seat"])
    add_local_box("PassSeatBack", (0.86, 0.12, 0.40), 0.0, -0.96, 0.80, mats["auto_seat"], lrot=(math.radians(-10.0), 0.0, 0.0))
    for sgn in (-1.0, 1.0):
        add_local_box(f"PassArmrest_{sgn}", (0.07, 0.36, 0.13), sgn * 0.48, -0.76, 0.72, mats["auto_seat"])
    # Driver partition & contoured solo seat
    add_local_box("DriverPartition", (0.96, 0.06, 0.42), 0.0, -0.22, 0.55, mats["auto_green"])
    add_local_box("DriverSeat", (0.38, 0.34, 0.12), 0.0, 0.14, 0.57, mats["auto_seat"])
    add_local_box("DriverBackrest", (0.32, 0.08, 0.22), 0.0, -0.04, 0.70, mats["auto_seat"], lrot=(math.radians(-8.0), 0.0, 0.0))
    # Dashboard shelf, classic Bajaj fare meter with red flag & steering handlebar
    add_local_box("DashShelf", (0.72, 0.16, 0.08), 0.0, 0.84, 0.88, mats["iron_dark"])
    add_local_box("FareMeterBody", (0.14, 0.10, 0.15), 0.28, 0.83, 1.00, mats["auto_yellow"])
    add_local_box("FareMeterFace", (0.11, 0.02, 0.09), 0.28, 0.77, 1.00, mats["iron_dark"])
    add_local_box("FareMeterFlag", (0.02, 0.07, 0.05), 0.36, 0.83, 1.08, mats["chili_red"], lrot=(math.radians(-18.0), 0.0, 0.0))
    add_local_cyl("SteerColumn", 0.032, 0.032, 0.56, 8, 0.0, 0.68, 0.72, mats["iron_dark"], lrot=(math.radians(-18.0), 0.0, 0.0))
    add_local_cyl("HandlebarTube", 0.020, 0.020, 0.62, 8, 0.0, 0.61, 0.96, mats["auto_chrome"], lrot=(0.0, math.pi * 0.5, 0.0))
    for sgn in (-1.0, 1.0):
        add_local_cyl(f"HandleGrip_{sgn}", 0.027, 0.027, 0.12, 8, sgn * 0.28, 0.61, 0.96, mats["rubber"], lrot=(0.0, math.pi * 0.5, 0.0))

    # 7. Arched Domed Charcoal Canvas Soft-Top Roof, Chrome B/C Pillars & Rear Curtain Window
    for sx in (-0.57, 0.57):
        add_local_cyl(f"BPillar_{sx}", 0.022, 0.022, 0.62, 8, sx, -0.34, 1.28, mats["auto_chrome"])
        add_local_cyl(f"CPillar_{sx}", 0.022, 0.022, 0.62, 8, sx * 0.94, -1.04, 1.28, mats["auto_chrome"])

    def roof_arch_ring(y, width_scale=1.0, crown_boost=0.0):
        xs = [-0.61, -0.46, -0.23, 0.0, 0.23, 0.46, 0.61]
        zs_out = [1.56, 1.67, 1.76, 1.79 + crown_boost, 1.76, 1.67, 1.56]
        zs_in = [1.54, 1.63, 1.71, 1.74 + crown_boost, 1.71, 1.63, 1.54]
        outer = [(x * width_scale, y, z) for x, z in zip(xs, zs_out)]
        inner = [(x * width_scale * 0.95, y, z) for x, z in zip(reversed(xs), reversed(zs_in))]
        return outer + inner

    roof_rings = [
        roof_arch_ring(-1.12, 0.94, 0.0),
        roof_arch_ring(-0.80, 1.00, 0.01),
        roof_arch_ring(-0.22, 1.00, 0.02),
        roof_arch_ring(0.28,  1.00, 0.01),
        roof_arch_ring(0.49,  0.98, 0.0),
        roof_arch_ring(0.60,  0.93, -0.03),  # front visor lip over windscreen header
    ]
    add_local_loft("CanvasRoof", roof_rings, mats["auto_canvas"], closed_u=True, cap_ends=True)

    # Subtle raised roof-bow ribs (lifted +0.016m above CanvasRoof outer surface so zero Z-fighting!)
    for r_idx, ry in enumerate((-0.78, -0.22, 0.28)):
        xs = [-0.58, -0.44, -0.22, 0.0, 0.22, 0.44, 0.58]
        zs_top = [1.585, 1.695, 1.785, 1.820, 1.785, 1.695, 1.585]
        zs_bot = [1.555, 1.660, 1.745, 1.780, 1.745, 1.660, 1.555]
        ring0 = [(x, ry - 0.025, z) for x, z in zip(xs, zs_top)] + [(x, ry - 0.025, z) for x, z in zip(reversed(xs), reversed(zs_bot))]
        ring1 = [(x, ry + 0.025, z) for x, z in zip(xs, zs_top)] + [(x, ry + 0.025, z) for x, z in zip(reversed(xs), reversed(zs_bot))]
        add_local_loft(f"RoofRib_{r_idx}", [ring0, ring1], mats["auto_canvas"], closed_u=True, cap_ends=True)
    for sgn in (-1.0, 1.0):
        add_local_box(f"RoofGutter_{sgn}", (0.045, 1.66, 0.048), sgn * 0.59, -0.29, 1.56, mats["auto_yellow"])

    # Tapered charcoal rear curtain fitting snugly inside C-pillars & arched roof (zero face overlap)
    add_local_box("RearCurtain_Bot", (0.94, 0.04, 0.18), 0.0, -1.09, 1.06, mats["auto_canvas"])
    add_local_box("RearCurtain_Top", (0.88, 0.04, 0.17), 0.0, -1.09, 1.495, mats["auto_canvas"])
    add_local_box("RearCurtain_L", (0.18, 0.04, 0.26), -0.38, -1.09, 1.28, mats["auto_canvas"])
    add_local_box("RearCurtain_R", (0.18, 0.04, 0.26), 0.38, -1.09, 1.28, mats["auto_canvas"])
    add_local_box("RearWindowGlass", (0.58, 0.02, 0.26), 0.0, -1.09, 1.28, mats["glass_clear"], cast_shadow=False)


def build_wooden_handcart(coll, mats, origin=(10.8, 0.8, 0.0), yaw_deg=-18.0):
    """
    East mid-lane Indian Bazaar Handcart ("Thela") with produce crates & striped shade umbrella.
    Balances the West Auto-Rickshaw's cover footprint cleanly.
    """
    ox, oy, oz = origin
    yaw = math.radians(yaw_deg)

    def add_local_box(name, size, lx, ly, lz, mat, lrot=(0.0, 0.0, 0.0)):
        v = rot_z_vec(lx, ly, lz, yaw)
        add_box(f"Thela_{name}", size, (ox + v.x, oy + v.y, oz + v.z), mat, coll, rot=(lrot[0], lrot[1], lrot[2] + yaw))

    def add_local_cyl(name, r1, r2, depth, segs, lx, ly, lz, mat, lrot=(0.0, 0.0, 0.0)):
        v = rot_z_vec(lx, ly, lz, yaw)
        add_cylinder(f"Thela_{name}", r1, r2, depth, segs, (ox + v.x, oy + v.y, oz + v.z), mat, coll, rot=(lrot[0], lrot[1], lrot[2] + yaw))

    # 4 spoked cart wheels
    for wx in (-0.66, 0.66):
        for wy in (-0.75, 0.75):
            add_local_cyl(f"Wheel_{wx}_{wy}", 0.36, 0.36, 0.09, 12, wx, wy, 0.36, mats["teak_dark"], lrot=(0.0, math.pi * 0.5, 0.0))
            add_local_cyl(f"TireRim_{wx}_{wy}", 0.37, 0.37, 0.05, 12, wx, wy, 0.36, mats["iron_dark"], lrot=(0.0, math.pi * 0.5, 0.0))
            add_local_cyl(f"Hub_{wx}_{wy}", 0.09, 0.09, 0.14, 8, wx, wy, 0.36, mats["brass"], lrot=(0.0, math.pi * 0.5, 0.0))

    # Wooden cart bed & side rails + push handles
    add_local_box("Bed", (1.28, 2.35, 0.14), 0.0, 0.0, 0.78, mats["wood_warm"])
    for sx in (-0.60, 0.60):
        add_local_box(f"SideRail_{sx}", (0.08, 2.35, 0.20), sx, 0.0, 0.94, mats["teak_dark"])
        add_local_box(f"Handle_{sx}", (0.07, 0.58, 0.07), sx, -1.42, 0.86, mats["wood_warm"])

    # Produce crates & colorful fruit mounds (creates crisp waist-high cover ~1.25-1.45m)
    add_local_box("Crate_1", (0.62, 0.78, 0.48), -0.24, 0.55, 1.09, mats["wood_crate"], lrot=(0, 0, math.radians(5)))
    add_local_box("Crate_2", (0.58, 0.66, 0.44), 0.28, -0.45, 1.07, mats["wood_crate"], lrot=(0, 0, math.radians(-8)))
    add_local_box("Crate_3", (0.52, 0.58, 0.38), -0.18, -0.25, 1.28, mats["wood_warm"])
    # Fruit / vegetable spheres in crates
    for f_idx, (fx, fy, fz, fmat) in enumerate((
        (-0.24, 0.55, 1.38, mats["marigold_flower"]),
        (-0.10, 0.72, 1.36, mats["marigold_flower"]),
        (0.28, -0.45, 1.34, mats["foliage_bright"]),
        (0.18, -0.32, 1.33, mats["chili_red"]),
    )):
        v = rot_z_vec(fx, fy, fz, yaw)
        add_icosphere(f"Thela_Fruit_{f_idx}", 0.14, 1, (ox + v.x, oy + v.y, oz + v.z), (1.0, 1.0, 0.88), fmat, coll)

    # Tall striped Bazaar umbrella on the cart (headroom clear, iconic silhouette)
    add_local_cyl("UmbrellaPole", 0.035, 0.035, 1.78, 8, 0.10, 0.12, 1.72, mats["wood_warm"])
    add_local_cyl("UmbrellaCanopy", 1.15, 0.08, 0.42, 8, 0.10, 0.12, 2.58, mats["fabric_saffron"])
    add_local_cyl("UmbrellaTrim", 1.16, 1.14, 0.12, 8, 0.10, 0.12, 2.36, mats["cream_plaster"])


def build_bazaar_and_chai(mats, coll):
    build_chai_tapri(coll, mats)
    build_spice_bazaar(coll, mats)
    build_auto_rickshaw(coll, mats, origin=(-10.8, -0.8, 0.0), yaw_deg=18.0)
    build_wooden_handcart(coll, mats, origin=(10.8, 0.8, 0.0), yaw_deg=-18.0)


# ---------------------------------------------------------------------------
# 5. Gunfight Cover Clusters, Divider Walls & Courtyard Trees
# ---------------------------------------------------------------------------
def build_crate_and_matka_cluster(prefix, center_xy, yaw_deg, mats, coll):
    cx, cy = center_xy
    yaw = math.radians(yaw_deg)

    def place_box(name, size, lx, ly, lz, mat, lrot=0.0):
        v = rot_z_vec(lx, ly, lz, yaw)
        add_box(f"{prefix}_{name}", size, (cx + v.x, cy + v.y, v.z), mat, coll, rot=(0, 0, yaw + lrot))

    # Stacked slatted wooden crates (waist-high ~1.05m + full-cover corner ~1.95m)
    place_box("CrateLarge", (1.15, 0.95, 1.02), -0.45, 0.0, 0.51, mats["wood_crate"])
    place_box("CrateMid", (0.85, 0.82, 0.84), 0.62, 0.10, 0.42, mats["wood_warm"], lrot=math.radians(8))
    place_box("CrateTop", (0.76, 0.72, 0.78), -0.42, -0.04, 1.02 + 0.39, mats["wood_crate"], lrot=math.radians(-10))

    # Terracotta Matka water pots beside crates
    for m_idx, (mx, my, sc) in enumerate(((0.55, -0.68, 1.0), (-1.22, 0.42, 0.88))):
        v = rot_z_vec(mx, my, 0.0, yaw)
        px, py = cx + v.x, cy + v.y
        add_icosphere(f"{prefix}_Matka_{m_idx}", 0.28 * sc, 1, (px, py, 0.26 * sc), (1.0, 1.0, 0.95), mats["terracotta_pot"], coll)
        add_cylinder(f"{prefix}_MatkaNeck_{m_idx}", 0.11 * sc, 0.14 * sc, 0.14 * sc, 8, (px, py, 0.50 * sc), mats["terracotta_pot"], coll)


def build_courtyard_tree(prefix, base_xy, scale, mats, coll):
    """Stylized low-poly Neem tree with canopy >= 2.9m so 1st/3rd person movement & camera stay completely unobstructed."""
    bx, by = base_xy
    s = scale
    # Low octagonal stone tree-well curb
    add_cylinder(f"{prefix}_Well", 0.92 * s, 0.88 * s, 0.44, 8, (bx, by, 0.22), mats["sandstone_trim"], coll)
    add_cylinder(f"{prefix}_Soil", 0.74 * s, 0.74 * s, 0.36, 8, (bx, by, 0.22), mats["soil"], coll)
    # Tapered trunk + 2 upper branches starting at Z = 2.4m
    add_cylinder(f"{prefix}_Trunk", 0.24 * s, 0.15 * s, 2.75 * s, 7, (bx, by, 0.36 + 1.37 * s), mats["teak_dark"], coll)
    # Multi-puff faceted foliage canopy starting well above head/camera height (Z >= 3.0m)
    puffs = [
        (0.0, 0.0, 3.65 * s, (1.45 * s, 1.45 * s, 0.95 * s), mats["foliage_deep"]),
        (-0.85 * s, 0.45 * s, 3.35 * s, (1.05 * s, 1.00 * s, 0.78 * s), mats["foliage_bright"]),
        (0.85 * s, -0.45 * s, 3.45 * s, (1.10 * s, 1.02 * s, 0.80 * s), mats["foliage_deep"]),
        (0.20 * s, 0.75 * s, 3.85 * s, (0.95 * s, 0.95 * s, 0.72 * s), mats["foliage_bright"]),
    ]
    for idx, (ox, oy, oz, sc, mat) in enumerate(puffs):
        add_icosphere(f"{prefix}_Canopy_{idx}", 1.0, 1, (bx + ox, by + oy, oz), sc, mat, coll)


def build_props_and_cover(mats, coll):
    # North & South Mid-Avenue Divider Cover Islands (blocks cross-map spawn sniping, creates peek lanes)
    for cname, cy, accent in (("North", 11.0, mats["jaipur_pink"]), ("South", -11.0, mats["jodhpur_blue"])):
        add_box(f"Divider_{cname}_Wall", (4.20, 0.88, 1.06), (0.0, cy, 0.53), mats["sandstone_trim"], coll)
        add_box(f"Divider_{cname}_Cap", (4.36, 1.02, 0.12), (0.0, cy, 1.10), mats["sandstone_light"], coll)
        # Central taller sandstone pillar + brass finial for full cover center peek
        add_box(f"Divider_{cname}_Pillar", (0.92, 0.98, 2.25), (0.0, cy, 1.125), accent, coll)
        add_box(f"Divider_{cname}_PillarCap", (1.08, 1.12, 0.18), (0.0, cy, 2.34), mats["sandstone_light"], coll)
        add_icosphere(f"Divider_{cname}_Urn", 0.26, 1, (0.0, cy, 2.66), (1.0, 1.0, 1.25), mats["brass"], coll)

    # Symmetric Crate & Matka Cover Clusters in the 4 quadrant lanes
    clusters = [
        ("Cover_NW_Lane", (-9.4, 6.2), 25.0),
        ("Cover_SE_Lane", (9.4, -6.2), 205.0),
        ("Cover_NE_Lane", (5.8, 11.4), -32.0),
        ("Cover_SW_Lane", (-5.8, -11.4), 148.0),
    ]
    for cname, cxy, cyaw in clusters:
        build_crate_and_matka_cluster(cname, cxy, cyaw, mats, coll)

    # Low Sandstone L-Wall Cover near East/West flanks (clean non-overlapping abutment + coping cap)
    for cname, sx, sy in (("SW_Mid", -11.8, -5.8), ("NE_Mid", 11.8, 5.8)):
        sgn_x = 1.0 if sx < 0 else -1.0
        sgn_y = 1.0 if sy < 0 else -1.0
        add_box(f"LWall_{cname}_A", (1.80, 0.38, 0.98), (sx, sy, 0.49), mats["sandstone_trim"], coll)
        add_box(f"LWall_{cname}_B", (0.38, 1.30, 0.98), (sx + sgn_x * 0.71, sy + sgn_y * 0.84, 0.49), mats["sandstone_trim"], coll)
        add_box(f"LWall_{cname}_CapA", (1.88, 0.46, 0.10), (sx, sy, 1.03), mats["sandstone_light"], coll)
        add_box(f"LWall_{cname}_CapB", (0.46, 1.30, 0.10), (sx + sgn_x * 0.71, sy + sgn_y * 0.88, 1.03), mats["sandstone_light"], coll)

    # 4 Courtyard Neem Trees tucked in open edge pockets (clear of ramps & main lanes)
    tree_spots = [
        ("Tree_N_West", (-6.2, 13.8), 1.02),
        ("Tree_S_East", (6.2, -13.8), 1.02),
        ("Tree_W_North", (-13.6, 5.6), 0.96),
        ("Tree_E_South", (13.6, -5.6), 0.96),
    ]
    for tname, txy, tsc in tree_spots:
        build_courtyard_tree(tname, txy, tsc, mats, coll)


# ---------------------------------------------------------------------------
# 6. Festive Overhead Buntings, String Lights & Draped Shade Canopies
# ---------------------------------------------------------------------------
def build_buntings_and_canopies(mats, coll):
    # 8 Festive catenary strings radiating from Central Chhatri eaves (Z=4.75m) to outer Havelis/Terraces (Z=5.8-6.4m)
    flag_mats = [mats["marigold_flower"], mats["fabric_coral"], mats["fabric_teal"], mats["cream_plaster"]]
    strings = [
        ("N", (0.0, 3.85, 4.75), (0.0, 17.6, 5.85)),
        ("S", (0.0, -3.85, 4.75), (0.0, -17.6, 5.85)),
        ("E", (3.85, 0.0, 4.75), (17.6, 0.0, 5.85)),
        ("W", (-3.85, 0.0, 4.75), (-17.6, 0.0, 5.85)),
        ("NW", (-2.75, 2.75, 4.75), (-10.2, 10.2, 5.20)),
        ("SE", (2.75, -2.75, 4.75), (10.2, -10.2, 5.20)),
        ("NE", (2.75, 2.75, 4.75), (17.2, 17.2, 6.25)),
        ("SW", (-2.75, -2.75, 4.75), (-17.2, -17.2, 6.25)),
    ]
    for sname, p0, p1 in strings:
        v0, v1 = Vector(p0), Vector(p1)
        span = v1 - v0
        steps = 11
        sag = 0.55
        pts = []
        for i in range(steps + 1):
            t = i / steps
            pt = v0.lerp(v1, t)
            pt.z -= 4.0 * sag * t * (1.0 - t)
            pts.append(pt)

        # Cable segments
        for i in range(steps):
            a, b = pts[i], pts[i + 1]
            mid = (a + b) * 0.5
            seg = b - a
            rot_q = Vector((0, 0, 1)).rotation_difference(seg.normalized()).to_euler()
            add_cylinder(f"BuntingCable_{sname}_{i}", 0.015, 0.015, seg.length, 5, mid, mats["iron_dark"], coll, rot=rot_q, cast_shadow=False)

        # Alternating warm festival bulbs & triangular toran pennants
        for i in range(1, steps):
            pt = pts[i]
            if i % 2 == 1:
                add_icosphere(f"BuntingBulb_{sname}_{i}", 0.075, 1, (pt.x, pt.y, pt.z - 0.09), (1.0, 1.0, 1.25), mats["bulb_warm"], coll, cast_shadow=False)
            else:
                # Solid 0.016m-thick low-poly triangular pennant prism (visible & lit from both sides!)
                dir_xy = Vector((span.x, span.y, 0.0)).normalized()
                perp_xy = Vector((-dir_xy.y, dir_xy.x, 0.0))
                ht = 0.008
                pw = 0.17
                ph = 0.34
                fverts = [
                    (pt.x - dir_xy.x * pw + perp_xy.x * ht, pt.y - dir_xy.y * pw + perp_xy.y * ht, pt.z - 0.02),
                    (pt.x + dir_xy.x * pw + perp_xy.x * ht, pt.y + dir_xy.y * pw + perp_xy.y * ht, pt.z - 0.02),
                    (pt.x + perp_xy.x * ht,                 pt.y + perp_xy.y * ht,                 pt.z - 0.02 - ph),
                    (pt.x - dir_xy.x * pw - perp_xy.x * ht, pt.y - dir_xy.y * pw - perp_xy.y * ht, pt.z - 0.02),
                    (pt.x + dir_xy.x * pw - perp_xy.x * ht, pt.y + dir_xy.y * pw - perp_xy.y * ht, pt.z - 0.02),
                    (pt.x - perp_xy.x * ht,                 pt.y - perp_xy.y * ht,                 pt.z - 0.02 - ph),
                ]
                ffaces = [
                    (0, 1, 2),
                    (5, 4, 3),
                    (0, 3, 4, 1),
                    (1, 4, 5, 2),
                    (2, 5, 3, 0),
                ]
                add_pydata_mesh(f"BuntingFlag_{sname}_{i}", fverts, ffaces, material=flag_mats[i % len(flag_mats)], collection=coll, cast_shadow=False)

    # Grounded Wooden Pergola / Wall-Anchored Bazaar Shade Canopies (solid 0.045m thick slab -> lit cleanly underneath!)
    canopies = [
        ("Canopy_N_Bazaar", (8.1, 15.6, 4.65), 3.4, 3.8, mats["fabric_teal"], "N"),
        ("Canopy_NE", (15.6, 8.1, 4.65), 3.8, 3.4, mats["fabric_coral"], "E"),
        ("Canopy_S_Walk", (-8.1, -15.6, 4.65), 3.4, 3.8, mats["marigold_ochre"], "S"),
    ]
    for cname, (cx, cy, cz), wx, wy, cmat, side in canopies:
        nx, ny = 4, 2
        thick = 0.045
        verts = []
        faces = []
        stride = ny + 1
        top_count = (nx + 1) * stride
        # Top surface vertices [0 .. top_count-1], bottom surface vertices [top_count .. 2*top_count-1]
        for layer_z in (0.0, -thick):
            for ix in range(nx + 1):
                u = ix / nx - 0.5
                for iy in range(ny + 1):
                    v = iy / ny - 0.5
                    sag_z = -0.26 * (1.0 - 4.0 * u * u) * (1.0 - 2.2 * v * v)
                    verts.append((cx + u * wx, cy + v * wy, cz + sag_z + layer_z))
        # Top & bottom faces
        for ix in range(nx):
            for iy in range(ny):
                i0 = ix * stride + iy
                i1 = (ix + 1) * stride + iy
                i2 = (ix + 1) * stride + (iy + 1)
                i3 = ix * stride + (iy + 1)
                faces.append((i0, i1, i2, i3))
                faces.append((top_count + i3, top_count + i2, top_count + i1, top_count + i0))
        # Perimeter edge quads so canopy is 100% solid watertight 3D mesh
        for ix in range(nx):
            a0, a1 = ix * stride, (ix + 1) * stride
            faces.append((a0, top_count + a0, top_count + a1, a1))
            b0, b1 = ix * stride + ny, (ix + 1) * stride + ny
            faces.append((b1, top_count + b1, top_count + b0, b0))
        for iy in range(ny):
            c0, c1 = iy, iy + 1
            faces.append((c1, top_count + c1, top_count + c0, c0))
            d0, d1 = nx * stride + iy, nx * stride + iy + 1
            faces.append((d0, top_count + d0, top_count + d1, d1))
        add_pydata_mesh(cname, verts, faces, material=cmat, collection=coll, cast_shadow=True)

        # Grounded slim timber support posts on the inner courtyard corners + iron tie cords to Haveli wall
        hwx, hwy = wx * 0.5, wy * 0.5
        if side in ("N", "S"):
            inner_y = cy - hwy if side == "N" else cy + hwy
            outer_y = cy + hwy if side == "N" else cy - hwy
            wall_y = 17.95 if side == "N" else -17.95
            for px in (cx - hwx, cx + hwx):
                add_cylinder(f"{cname}_Post_{px:.1f}", 0.06, 0.055, cz, 8, (px, inner_y, cz * 0.5), mats["teak_dark"], coll)
                # Diagonal rope tie from outer canopy corner up to Haveli wall chajja
                a = Vector((px, outer_y, cz))
                b = Vector((px, wall_y, cz + 0.55))
                seg = b - a
                rot_q = Vector((0, 0, 1)).rotation_difference(seg.normalized()).to_euler()
                add_cylinder(f"{cname}_Tie_{px:.1f}", 0.015, 0.015, seg.length, 5, (a + b) * 0.5, mats["iron_dark"], coll, rot=rot_q, cast_shadow=False)
        else:
            inner_x = cx - hwx
            outer_x = cx + hwx
            wall_x = 17.95
            for py in (cy - hwy, cy + hwy):
                add_cylinder(f"{cname}_Post_{py:.1f}", 0.06, 0.055, cz, 8, (inner_x, py, cz * 0.5), mats["teak_dark"], coll)
                a = Vector((outer_x, py, cz))
                b = Vector((wall_x, py, cz + 0.55))
                seg = b - a
                rot_q = Vector((0, 0, 1)).rotation_difference(seg.normalized()).to_euler()
                add_cylinder(f"{cname}_Tie_{py:.1f}", 0.015, 0.015, seg.length, 5, (a + b) * 0.5, mats["iron_dark"], coll, rot=rot_q, cast_shadow=False)


# ---------------------------------------------------------------------------
# World, Golden-Hour Lighting & Cameras
# ---------------------------------------------------------------------------
def add_point_light(name, loc, energy, color_rgb, radius, coll):
    ldata = bpy.data.lights.new(name=name, type="POINT")
    ldata.energy = energy
    ldata.color = rgba_from_srgb(*color_rgb)[:3]
    ldata.shadow_soft_size = radius
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    lobj.location = loc
    link_to_collection(lobj, coll)
    return lobj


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
    scene.view_settings.exposure = 0.08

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

    # Warm Indian late-afternoon golden sky -> peach -> clear evening blue zenith
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = rgba_from_srgb(248, 174, 108)
    e1 = ramp.color_ramp.elements.new(0.08)
    e1.color = rgba_from_srgb(240, 146, 122)
    e2 = ramp.color_ramp.elements.new(0.20)
    e2.color = rgba_from_srgb(162, 134, 182)
    e3 = ramp.color_ramp.elements.new(0.36)
    e3.color = rgba_from_srgb(88, 118, 182)
    ramp.color_ramp.elements[1].position = 0.56
    ramp.color_ramp.elements[1].color = rgba_from_srgb(46, 78, 145)

    bg_node.inputs["Strength"].default_value = 0.90
    nt.links.new(ramp.outputs["Color"], bg_node.inputs["Color"])
    nt.links.new(bg_node.outputs["Background"], out_node.inputs["Surface"])

    # Golden-Hour Sun casting warm crisp diagonal shadows across the courtyard
    sun_data = bpy.data.lights.new(name="Sun_GoldenHour", type="SUN")
    sun_data.energy = 4.6
    sun_data.angle = math.radians(2.2)
    sun_data.color = rgba_from_srgb(255, 206, 148)[:3]
    sun_obj = bpy.data.objects.new(name="Sun_GoldenHour", object_data=sun_data)
    sun_obj.location = (-16.0, -14.0, 11.0)
    sun_dir = Vector((2.0, 2.0, 0.0)) - sun_obj.location
    sun_obj.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()
    link_to_collection(sun_obj, light_coll)

    # Practical warm lights so shaded underpasses, Chhatri interior & Chai Tapri pop clearly
    add_point_light("Light_Chhatri_Interior", (0.0, 0.0, 4.10), 260.0, (255, 214, 152), 0.75, light_coll)
    add_point_light("Light_ChaiTapri_Lantern", (-15.65, -6.55, 2.08), 140.0, (255, 198, 118), 0.35, light_coll)
    add_point_light("Light_UnderChhat_NW", (-14.0, 14.0, 2.35), 180.0, (255, 224, 178), 0.70, light_coll)
    add_point_light("Light_UnderChhat_SE", (14.0, -14.0, 2.35), 180.0, (255, 224, 178), 0.70, light_coll)
    add_point_light("Light_Auto_Headlight", (-11.24, 0.54, 0.70), 55.0, (255, 240, 200), 0.20, light_coll)
    add_area_light("Light_SpiceBazaar_Warm", (15.2, 8.1, 3.6), (16.4, 8.1, 1.0), 140.0, 2.5, (255, 220, 170), light_coll)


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
    auto_ox, auto_oy, auto_yaw = -10.8, -0.8, math.radians(18.0)
    f_off = rot_z_vec(-2.55, 2.95, 1.48, auto_yaw)
    r_off = rot_z_vec(2.45, -2.70, 1.55, auto_yaw)
    return {
        "auto_front34": create_camera(
            "Cam_Auto_Front34",
            loc=(auto_ox + f_off.x, auto_oy + f_off.y, f_off.z),
            target=(auto_ox, auto_oy + 0.05, 0.84),
            lens=35.0,
            coll=light_coll,
        ),
        "auto_rear34": create_camera(
            "Cam_Auto_Rear34",
            loc=(auto_ox + r_off.x, auto_oy + r_off.y, r_off.z),
            target=(auto_ox, auto_oy - 0.05, 0.92),
            lens=35.0,
            coll=light_coll,
        ),
        "hero_wide": create_camera(
            "Cam_Hero_Wide",
            loc=(-16.8, -16.8, 9.6),
            target=(1.5, 1.5, 1.8),
            lens=21.0,
            coll=light_coll,
        ),
        "topdown_plan": create_camera(
            "Cam_TopDown_Plan",
            loc=(0.0, -0.5, 44.0),
            target=(0.0, 0.0, 0.0),
            lens=26.0,
            coll=light_coll,
        ),
        "ground_pov": create_camera(
            "Cam_Ground_POV",
            loc=(-14.6, -2.6, 1.65),
            target=(1.2, 0.6, 1.55),
            lens=24.0,
            coll=light_coll,
        ),
        "chai_and_bazaar": create_camera(
            "Cam_Chai_And_Bazaar",
            loc=(-10.6, -11.4, 2.30),
            target=(-15.6, -6.7, 1.45),
            lens=24.0,
            coll=light_coll,
        ),
        "terrace_view": create_camera(
            "Cam_Terrace_View",
            loc=(-13.2, 13.2, 4.75),
            target=(5.5, -5.5, 1.60),
            lens=22.0,
            coll=light_coll,
        ),
        "avatars_scale": create_camera(
            "Cam_Avatars_Scale",
            loc=(-13.6, -4.8, 2.40),
            target=(-4.8, 1.6, 1.35),
            lens=23.0,
            coll=light_coll,
        ),
    }


# ---------------------------------------------------------------------------
# Verification & Temporary 10-Avatar Scale Check
# ---------------------------------------------------------------------------
def verify_arena_space(env_coll):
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

    for idx in range(1, 11):
        sp = bpy.data.objects.get(f"Spawn_{idx:02d}")
        assert sp is not None, f"Spawn_{idx:02d} missing!"
    assert bpy.data.objects.get("Center_Objective") is not None, "Center_Objective missing!"

    print(
        f"ARENA_VERIFIED: objects={len(mesh_objs)}, triangles={total_tris}, "
        f"bounds=({min_co.x:.2f}..{max_co.x:.2f}, {min_co.y:.2f}..{max_co.y:.2f}, {min_co.z:.2f}..{max_co.z:.2f}), "
        f"spawns=10"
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

    # 10 avatars placed at key combat positions across the arena
    placements = [
        (boy_objs, boy_z_off, -11.9, -1.6, -35),           # Peeking beside Auto-Rickshaw
        (girl_objs, girl_z_off, -9.2, -0.4, -75),           # Covering near Auto-Rickshaw front
        (boy_objs, boy_z_off + 0.65, -1.8, -1.2, -45),      # Inside Central Chhatri behind balustrade
        (girl_objs, girl_z_off + 0.65, 1.4, 1.5, 135),      # Central Chhatri East side
        (boy_objs, boy_z_off, -13.6, -6.5, 80),             # Ordering at Chai Tapri
        (girl_objs, girl_z_off, -8.8, 5.2, -135),           # Peeking behind NW crate cluster
        (boy_objs, boy_z_off + 3.00, -10.8, 12.8, -145),    # On NW Blue Chhat terrace parapet
        (girl_objs, girl_z_off + 3.00, 12.8, -10.8, 35),    # On SE Pink Chhat terrace parapet
        (boy_objs, boy_z_off, 9.6, 0.2, 85),                # Behind East Handcart (Thela)
        (girl_objs, girl_z_off, -0.9, -9.8, 0),             # Peeking around South mid-avenue divider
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

    root_coll = make_collection("Arena_Shooter_Space")
    c_ground = make_collection("01_Ground_And_Perimeter", root_coll)
    c_chowk = make_collection("02_Central_Chowk", root_coll)
    c_terraces = make_collection("03_Terraces_And_Ramps", root_coll)
    c_bazaar = make_collection("04_Bazaar_And_Chai", root_coll)
    c_props = make_collection("05_Props_And_Cover", root_coll)
    c_buntings = make_collection("06_Buntings_And_Canopies", root_coll)
    c_lights = make_collection("Lighting_And_Cameras")

    build_ground_and_perimeter(mats, c_ground)
    build_central_chowk(mats, c_chowk)
    build_terraces_and_ramps(mats, c_terraces)
    build_bazaar_and_chai(mats, c_bazaar)
    build_props_and_cover(mats, c_props)
    build_buntings_and_canopies(mats, c_buntings)

    setup_world_and_lighting(c_lights)
    cams = setup_cameras(c_lights)

    bpy.context.view_layer.update()
    verify_arena_space(root_coll)

    out_dir = os.path.dirname(os.path.abspath(__file__))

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

    if "--auto-only" in sys.argv:
        bpy.context.scene.cycles.samples = 24
        render_cam(cams["auto_front34"], "preview_auto_front34.png")
        render_cam(cams["auto_rear34"], "preview_auto_rear34.png")
        print(f"AUTO_ONLY_RENDERED in {out_dir}")
        return

    blend_path = os.path.join(out_dir, "arena_shooter_space.blend")
    glb_path = os.path.join(out_dir, "arena_shooter_space.glb")
    fbx_path = os.path.join(out_dir, "arena_shooter_space.fbx")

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

    render_cam(cams["auto_front34"], "preview_auto_closeup.png")
    render_cam(cams["hero_wide"], "preview_hero_wide.png")
    render_cam(cams["ground_pov"], "preview_ground_pov.png")
    render_cam(cams["chai_and_bazaar"], "preview_chai_and_bazaar.png")
    render_cam(cams["terrace_view"], "preview_terrace_view.png")

    # Hide overhead buntings & canopies for crisp top-down layout verification
    top_hide = list(c_buntings.objects)
    for o in top_hide:
        o.hide_render = True
    render_cam(cams["topdown_plan"], "preview_topdown_plan.png")
    for o in top_hide:
        o.hide_render = False

    if place_scale_check_avatars(out_dir):
        render_cam(cams["avatars_scale"], "preview_avatars_scale.png")

    print(f"SUCCESS: Generated 36x36m Arena_Shooter_Space in {out_dir}")


if __name__ == "__main__":
    main()
