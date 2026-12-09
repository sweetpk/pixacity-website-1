"""
Procedural Low-Poly Female Character Generator & Game-Ready Rig ("Girl-1") for Blender 4.x
Female player-character counterpart to "Boy-1":
- Same faceted flat-shaded low-poly art style and color palette
- Stylized low-poly brown female hairstyle (swept bangs, face-framing side locks, layered shoulder-length back hair)
- Softer tapered female jawline/chin and expressive notched low-poly eyes
- White V-neck top and open red button-up overshirt with female hourglass waist/bust contour,
  solid gap-free shoulders, unified manifold collar, and rolled 3/4 sleeve cuffs
- Slimmer low-poly forearms and anatomically oriented hands (-18 deg natural pronation, solid thumb, cohesive finger block)
- Unified seamless dark taupe/charcoal trousers with feminine waist-to-hip curve, knee articulation, and rolled ankle cuffs
- Proportional low-poly white sneakers with heel counter, ankle collar, padded tongue, sloped lace deck, horizontal toe box, and rubber cupsole
- Identical 25-Bone Humanoid Game Rig (`Girl_1_Rig`) with standardized bone rolls and analytical vertex skinning
  (100% animation-compatible with `Boy_1_Rig` for Three.js / Babylon.js / glTF web games)

Usage:
  blender --background --python create_lowpoly_character.py
"""

import bpy
import bmesh
import math
import os
from mathutils import Vector


# ---------------------------------------------------------------------------
# Helpers: Color & Materials
# ---------------------------------------------------------------------------
def srgb_to_linear(c: float) -> float:
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def rgba_from_srgb(r: int, g: int, b: int, a: float = 1.0):
    return (srgb_to_linear(r / 255.0), srgb_to_linear(g / 255.0), srgb_to_linear(b / 255.0), a)


def create_matte_material(name: str, r: int, g: int, b: int, roughness: float = 0.90, specular: float = 0.08):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba_from_srgb(r, g, b)
        bsdf.inputs["Roughness"].default_value = roughness
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = specular
        elif "Specular" in bsdf.inputs:
            bsdf.inputs["Specular"].default_value = specular
    mat.diffuse_color = rgba_from_srgb(r, g, b)
    return mat


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge1 == edge0:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------------------
# Helpers: Mesh Construction
# ---------------------------------------------------------------------------
def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in list(bpy.data.meshes):
        bpy.data.meshes.remove(block)
    for block in list(bpy.data.armatures):
        bpy.data.armatures.remove(block)
    for block in list(bpy.data.actions):
        bpy.data.actions.remove(block)
    for block in list(bpy.data.materials):
        bpy.data.materials.remove(block)
    for block in list(bpy.data.lights):
        bpy.data.lights.remove(block)
    for block in list(bpy.data.cameras):
        bpy.data.cameras.remove(block)


def finalize_lowpoly_object(obj, material=None, collection=None, mirror_x=False, mirror_clip=False):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    signed_vol = sum(f.calc_area() * f.calc_center_median().dot(f.normal) for f in bm.faces)
    if signed_vol < 0.0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = False
    bm.to_mesh(mesh)
    bm.free()

    if isinstance(material, (list, tuple)):
        obj.data.materials.clear()
        for mat in material:
            obj.data.materials.append(mat)
    elif material is not None:
        if len(obj.data.materials) == 0:
            obj.data.materials.append(material)
        else:
            obj.data.materials[0] = material

    if mirror_x:
        mod = obj.modifiers.new(name="MirrorX", type="MIRROR")
        mod.use_axis[0] = True
        mod.use_bisect_axis[0] = mirror_clip
        mod.use_clip = mirror_clip
        mod.merge_threshold = 0.001

    if collection and obj.name not in collection.objects:
        collection.objects.link(obj)
        if obj.name in bpy.context.scene.collection.objects:
            bpy.context.scene.collection.objects.unlink(obj)

    return obj


def make_object_from_pydata(
    name,
    verts,
    faces,
    material=None,
    collection=None,
    mirror_x=False,
    mirror_clip=False,
    face_mat_indices=None,
):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    mesh.from_pydata(verts, [], faces)
    if isinstance(material, (list, tuple)):
        for mat in material:
            mesh.materials.append(mat)
    if face_mat_indices is not None:
        for poly, m_idx in zip(mesh.polygons, face_mat_indices):
            poly.material_index = m_idx
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return finalize_lowpoly_object(
        obj,
        material=None if isinstance(material, (list, tuple)) else material,
        collection=collection,
        mirror_x=mirror_x,
        mirror_clip=mirror_clip,
    )


def make_lofted_sections(
    name,
    sections,
    material=None,
    collection=None,
    mirror_x=False,
    mirror_clip=False,
    cap_bottom=True,
    cap_top=True,
    open_indices=None,
):
    verts = []
    faces = []
    n_pts = len(sections[0])
    open_indices = open_indices or set()
    for sec in sections:
        assert len(sec) == n_pts, f"Section vertex count mismatch in {name}"
        verts.extend(sec)

    num_sec = len(sections)
    for s in range(num_sec - 1):
        base0 = s * n_pts
        base1 = (s + 1) * n_pts
        for i in range(n_pts):
            if i in open_indices:
                continue
            ni = (i + 1) % n_pts
            faces.append((base0 + i, base0 + ni, b1 + ni if False else base1 + ni, base1 + i))

    if cap_bottom:
        faces.append(tuple(reversed(range(n_pts))))
    if cap_top:
        top_base = (num_sec - 1) * n_pts
        faces.append(tuple(top_base + i for i in range(n_pts)))

    return make_object_from_pydata(
        name,
        verts,
        faces,
        material=material,
        collection=collection,
        mirror_x=mirror_x,
        mirror_clip=mirror_clip,
    )


# ---------------------------------------------------------------------------
# Character Parts Builders ("Girl-1")
# ---------------------------------------------------------------------------
def build_head_and_neck(mats, coll):
    """Builds the softer, tapered female low-poly head, ears, eyelash-notched eyes, and slender neck."""
    def head_ring(z, wx, front_x, front_y, cheek_y, side_y, back_x, back_y):
        return [
            ( front_x,      front_y, z),
            ( wx,           cheek_y, z),
            ( wx * 0.93,    side_y,  z),
            ( back_x,       back_y,  z),
            (-back_x,       back_y,  z),
            (-wx * 0.93,    side_y,  z),
            (-wx,           cheek_y, z),
            (-front_x,      front_y, z),
        ]

    # Slightly softer V-tapered chin & jawline than Boy-1
    sections = [
        head_ring(1.422, wx=0.038, front_x=0.028, front_y=-0.088, cheek_y=-0.068, side_y=-0.008, back_x=0.032, back_y=0.036),
        head_ring(1.462, wx=0.076, front_x=0.049, front_y=-0.098, cheek_y=-0.072, side_y=0.015, back_x=0.054, back_y=0.070),
        head_ring(1.510, wx=0.088, front_x=0.055, front_y=-0.100, cheek_y=-0.074, side_y=0.022, back_x=0.062, back_y=0.085),
        head_ring(1.570, wx=0.090, front_x=0.055, front_y=-0.100, cheek_y=-0.074, side_y=0.026, back_x=0.065, back_y=0.089),
        head_ring(1.625, wx=0.088, front_x=0.053, front_y=-0.097, cheek_y=-0.070, side_y=0.024, back_x=0.063, back_y=0.087),
        head_ring(1.665, wx=0.062, front_x=0.036, front_y=-0.072, cheek_y=-0.048, side_y=0.018, back_x=0.046, back_y=0.065),
    ]
    make_lofted_sections("Head", sections, material=mats["skin"], collection=coll)

    # 2. Ears (Mirrored on X)
    ear_sec = [
        [(0.081, -0.026, 1.496), (0.081, 0.008, 1.496), (0.081, 0.012, 1.552), (0.081, -0.022, 1.554)],
        [(0.105, -0.018, 1.500), (0.108, 0.010, 1.502), (0.112, 0.014, 1.546), (0.108, -0.016, 1.548)],
        [(0.109, -0.012, 1.508), (0.112, 0.007, 1.510), (0.115, 0.010, 1.538), (0.112, -0.010, 1.540)],
    ]
    make_lofted_sections("Ears", ear_sec, material=mats["skin"], collection=coll, mirror_x=True)

    # 3. Expressive Low-Poly Eyes with longer feminine outer eyelash notch and level friendly top line (Mirrored on X)
    y_f, y_b = -0.103, -0.096
    eye_poly_xz = [
        (0.025, 1.528),
        (0.046, 1.528),
        (0.046, 1.565),
        (0.058, 1.565),
        (0.058, 1.575),
        (0.025, 1.575),
    ]
    eye_front = [(x, y_f, z) for (x, z) in eye_poly_xz]
    eye_back = [(x, y_b, z) for (x, z) in eye_poly_xz]
    make_lofted_sections("Eyes", [eye_back, eye_front], material=mats["eyes"], collection=coll, mirror_x=True)

    # 4. Slender Female Neck & Clavicle Skin
    def neck_ring(z, rx, ry_front, ry_back, y_off=0.0):
        return [
            ( rx * 0.52, y_off - ry_front,        z),
            ( rx,        y_off - ry_front * 0.48, z),
            ( rx * 0.90, y_off + ry_back * 0.50,  z),
            ( rx * 0.45, y_off + ry_back,         z),
            (-rx * 0.45, y_off + ry_back,         z),
            (-rx * 0.90, y_off + ry_back * 0.50,  z),
            (-rx,        y_off - ry_front * 0.48, z),
            (-rx * 0.52, y_off - ry_front,        z),
        ]

    neck_sections = [
        neck_ring(1.310, rx=0.048, ry_front=0.058, ry_back=0.038, y_off=-0.004),
        neck_ring(1.355, rx=0.044, ry_front=0.044, ry_back=0.042, y_off=-0.005),
        neck_ring(1.400, rx=0.039, ry_front=0.039, ry_back=0.039, y_off=-0.006),
        neck_ring(1.445, rx=0.039, ry_front=0.039, ry_back=0.039, y_off=-0.008),
    ]
    make_lofted_sections("Neck", neck_sections, material=mats["skin"], collection=coll)


def build_hair(mats, coll):
    """
    Builds a stylized low-poly female hairstyle in three manifold parts:
    1. `Hair_Main`: Swept asymmetric bangs and voluminous faceted crown
    2. `Hair_SideLocks`: Face-framing tapered side locks descending past the cheeks/jawline (Mirrored on X)
    3. `Hair_Back`: Shoulder-length layered back hair cascading down behind the neck & upper back
    """
    # 1. Main Hair Crown & Swept Bangs
    hair_sections = [
        # Section 0: Lower hairline rim around forehead & nape
        [
            ( 0.025, -0.098, 1.616),
            ( 0.062, -0.095, 1.605),
            ( 0.092, -0.070, 1.568),
            ( 0.102, -0.022, 1.555),
            ( 0.102,  0.032, 1.525),
            ( 0.084,  0.086, 1.488),
            ( 0.035,  0.110, 1.475),
            (-0.035,  0.110, 1.475),
            (-0.086,  0.086, 1.488),
            (-0.104,  0.032, 1.525),
            (-0.108, -0.024, 1.555),
            (-0.092, -0.076, 1.568),
            (-0.052, -0.098, 1.580),
            (-0.010, -0.100, 1.584),
        ],
        # Section 1: Lower-mid overhanging bangs & fuller side volume
        [
            ( 0.030, -0.116, 1.622),
            ( 0.076, -0.110, 1.608),
            ( 0.132, -0.065, 1.618),
            ( 0.134, -0.012, 1.615),
            ( 0.128,  0.042, 1.605),
            ( 0.104,  0.098, 1.595),
            ( 0.042,  0.126, 1.590),
            (-0.042,  0.126, 1.590),
            (-0.108,  0.098, 1.595),
            (-0.136,  0.040, 1.608),
            (-0.145, -0.040, 1.624),
            (-0.124, -0.092, 1.602),
            (-0.064, -0.122, 1.585),
            (-0.008, -0.124, 1.592),
        ],
        # Section 2: Mid-upper crown
        [
            ( 0.034, -0.112, 1.676),
            ( 0.084, -0.100, 1.668),
            ( 0.120, -0.056, 1.666),
            ( 0.126, -0.008, 1.668),
            ( 0.120,  0.042, 1.664),
            ( 0.098,  0.094, 1.662),
            ( 0.040,  0.122, 1.660),
            (-0.040,  0.122, 1.660),
            (-0.102,  0.094, 1.662),
            (-0.130,  0.038, 1.666),
            (-0.138, -0.038, 1.674),
            (-0.116, -0.094, 1.668),
            (-0.058, -0.118, 1.668),
            (-0.005, -0.118, 1.672),
        ],
        # Section 3: Upper crown bevel
        [
            ( 0.028, -0.082, 1.714),
            ( 0.068, -0.070, 1.708),
            ( 0.096, -0.038, 1.700),
            ( 0.098, -0.004, 1.702),
            ( 0.092,  0.032, 1.704),
            ( 0.072,  0.070, 1.704),
            ( 0.030,  0.090, 1.704),
            (-0.030,  0.090, 1.704),
            (-0.074,  0.070, 1.704),
            (-0.096,  0.030, 1.706),
            (-0.104, -0.030, 1.706),
            (-0.082, -0.070, 1.708),
            (-0.042, -0.086, 1.710),
            (-0.004, -0.086, 1.712),
        ],
        # Section 4: Top crown peak (Z=1.730)
        [
            ( 0.016, -0.030, 1.730),
            ( 0.034, -0.024, 1.728),
            ( 0.045, -0.012, 1.726),
            ( 0.046,  0.000, 1.726),
            ( 0.042,  0.014, 1.726),
            ( 0.032,  0.028, 1.726),
            ( 0.014,  0.036, 1.726),
            (-0.014,  0.036, 1.726),
            (-0.032,  0.028, 1.726),
            (-0.042,  0.014, 1.726),
            (-0.045, -0.010, 1.726),
            (-0.035, -0.024, 1.728),
            (-0.018, -0.030, 1.729),
            (-0.002, -0.031, 1.730),
        ],
    ]
    make_lofted_sections("Hair_Main", hair_sections, material=mats["hair"], collection=coll)

    # 2. Face-Framing Side Locks descending in front of the ears down to Z=1.390 (Mirrored on X)
    def sidelock_ring(x_in, x_out, y_front, y_back, z):
        xm = 0.5 * (x_in + x_out)
        ym = 0.5 * (y_front + y_back)
        return [
            (x_in,  ym,      z),
            (xm,    y_front, z),
            (x_out, ym,      z),
            (xm,    y_back,  z),
        ]

    sidelock_sections = [
        # Tapered tip near jawline/upper neck (Z=1.392)
        sidelock_ring(x_in=0.072, x_out=0.092, y_front=-0.088, y_back=-0.056, z=1.392),
        # Lower cheek level (Z=1.440)
        sidelock_ring(x_in=0.078, x_out=0.108, y_front=-0.095, y_back=-0.045, z=1.440),
        # Mid cheek / in front of ear (Z=1.505)
        sidelock_ring(x_in=0.080, x_out=0.116, y_front=-0.094, y_back=-0.025, z=1.505),
        # Temple root inside main hair cap (Z=1.585)
        sidelock_ring(x_in=0.078, x_out=0.114, y_front=-0.088, y_back=-0.018, z=1.585),
    ]
    make_lofted_sections("Hair_SideLocks", sidelock_sections, material=mats["hair"], collection=coll, mirror_x=True)

    # 3. Shoulder-Length Layered Back Hair (`Hair_Back`)
    # Cascades down behind the neck and collar from Z=1.575 to Z=1.350 (kept at Y >= +0.078 at collar level so it clears Red_Collar!)
    def back_hair_ring(z, wx_out, wx_mid, y_in, y_out_mid, y_out_center):
        return [
            ( 0.000,   y_in,              z),  # 0: inner center facing neck/back
            ( wx_mid,  y_in + 0.004,      z),  # 1: inner right
            ( wx_out,  y_in + 0.016,      z),  # 2: outer right edge
            ( wx_mid,  y_out_mid,         z),  # 3: back right facet
            ( 0.000,   y_out_center,      z),  # 4: back center ridge
            (-wx_mid,  y_out_mid,         z),  # 5: back left facet
            (-wx_out,  y_in + 0.016,      z),  # 6: outer left edge
            (-wx_mid,  y_in + 0.004,      z),  # 7: inner left
        ]

    back_hair_sections = [
        # Bottom tapered tips resting behind upper back / collar (Z=1.352)
        back_hair_ring(1.352, wx_out=0.106, wx_mid=0.062, y_in=0.080, y_out_mid=0.112, y_out_center=0.120),
        # Lower-mid flare at collar height (Z=1.405)
        back_hair_ring(1.405, wx_out=0.118, wx_mid=0.072, y_in=0.076, y_out_mid=0.122, y_out_center=0.130),
        # Mid nape flare (Z=1.468)
        back_hair_ring(1.468, wx_out=0.115, wx_mid=0.070, y_in=0.064, y_out_mid=0.118, y_out_center=0.126),
        # Upper root embedded inside Hair_Main (Z=1.545)
        back_hair_ring(1.545, wx_out=0.098, wx_mid=0.060, y_in=0.055, y_out_mid=0.106, y_out_center=0.114),
    ]
    make_lofted_sections("Hair_Back", back_hair_sections, material=mats["hair"], collection=coll)


def build_torso(mats, coll):
    """
    Builds:
    1. Unified single-surface watertight `Torso_And_Pants` mesh with female hourglass waist, subtle bust contour,
       welded pants + white undershirt front + red overshirt outer shell so Mixamo & game engines never clip.
    2. Unified manifold `Red_Collar` hugging the slimmer female neck.
    """
    verts = []
    faces = []
    face_mats = []

    def add_ring(pts):
        base = len(verts)
        verts.extend(pts)
        return list(range(base, base + len(pts)))

    def add_face(quad, mat_idx):
        faces.append(quad)
        face_mats.append(mat_idx)

    # 1. Lower leg rings (Z=0.180..0.765), 7 verts each so l0..l5 match pelvis ring 1-to-1
    def leg_half_ring(z, x_in_front, x_in_mid, x_in_back, x_out_front, x_out_side, y_front, y_back, cy=0.0):
        return [
            (x_in_front,                        cy - y_front, z),
            (0.5 * (x_in_front + x_out_front),  cy - y_front, z),
            (x_out_front,                       cy - y_front, z),
            (x_out_side,                        cy,           z),
            (x_out_front,                       cy + y_back,  z),
            (x_in_back,                         cy + y_back,  z),
            (x_in_mid,                          cy,           z),
        ]

    leg_rings = [
        add_ring(leg_half_ring(0.180, 0.086, 0.060, 0.086, 0.144, 0.170, y_front=0.055,  y_back=0.055,  cy= 0.014)),
        add_ring(leg_half_ring(0.248, 0.084, 0.058, 0.084, 0.145, 0.172, y_front=0.057,  y_back=0.057,  cy= 0.010)),
        add_ring(leg_half_ring(0.455, 0.074, 0.0465,0.074, 0.139, 0.167, y_front=0.0595, y_back=0.0595, cy=-0.0048)),
        add_ring(leg_half_ring(0.500, 0.072, 0.044, 0.072, 0.138, 0.166, y_front=0.060,  y_back=0.060,  cy=-0.008)),
        add_ring(leg_half_ring(0.545, 0.068, 0.040, 0.068, 0.136, 0.165, y_front=0.0615, y_back=0.062,  cy=-0.007)),
        add_ring(leg_half_ring(0.680, 0.056, 0.028, 0.056, 0.130, 0.162, y_front=0.066,  y_back=0.068,  cy=-0.004)),
        add_ring(leg_half_ring(0.765, 0.038, 0.016, 0.038, 0.122, 0.158, y_front=0.070,  y_back=0.073,  cy=-0.002)),
    ]

    add_face(tuple(reversed(leg_rings[0])), 2)

    # Crotch merge ring (Z=0.818)
    crotch_ring = add_ring([
        (0.000, -0.074, 0.818),
        (0.056, -0.074, 0.818),
        (0.114, -0.074, 0.818),
        (0.154,  0.000, 0.818),
        (0.114,  0.078, 0.818),
        (0.000,  0.078, 0.818),
        (0.000,  0.000, 0.818),
    ])
    leg_rings.append(crotch_ring)

    for s in range(len(leg_rings) - 1):
        r0, r1 = leg_rings[s], leg_rings[s + 1]
        for i in range(7):
            ni = (i + 1) % 7
            add_face((r0[i], r0[ni], r1[ni], r1[i]), 2)

    # 2. Pelvis top & Jacket Hem at Z=0.890
    pelvis_top = add_ring([
        (0.000, -0.074, 0.890),
        (0.056, -0.074, 0.890),
        (0.108, -0.074, 0.890),
        (0.146,  0.000, 0.890),
        (0.108,  0.078, 0.890),
        (0.000,  0.078, 0.890),
    ])
    for i in range(5):
        add_face((crotch_ring[i], crotch_ring[i + 1], pelvis_top[i + 1], pelvis_top[i]), 2)

    hem_outer = add_ring([
        (0.056, -0.090,        0.890),
        (0.118, -0.090 * 0.92, 0.890),
        (0.156,  0.000,        0.890),
        (0.118,  0.088 * 0.92, 0.890),
        (0.000,  0.088,        0.890),
    ])
    hem_ring = [pelvis_top[0], pelvis_top[1]] + hem_outer

    for i in range(4):
        add_face((pelvis_top[i + 1], pelvis_top[i + 2], hem_outer[i + 1], hem_outer[i]), 0)

    # 3. Single-surface Torso Rings (Z=0.955..1.368)
    def torso_ring(
        z_open, z_mid, z_side, z_front_mid, z_front_edge,
        wy_front, x_open, x_mid, x_side, y_front_out, y_back_out
    ):
        return [
            (0.000,  -wy_front,           z_front_mid),
            (x_open, -wy_front * 0.96,    z_front_edge),
            (x_open,  y_front_out,        z_open),
            (x_mid,   y_front_out * 0.92, z_mid),
            (x_side,  0.000,              z_side),
            (x_mid,   y_back_out * 0.92,  z_mid),
            (0.000,   y_back_out,         z_open),
        ]

    torso_specs = [
        (0.955, 0.955, 0.955, 0.955, 0.955, 0.069, 0.053,  0.112,  0.146,  -0.088,  0.086,  2),  # waistband strip=pants
        (1.020, 1.020, 1.020, 1.020, 1.020, 0.068, 0.050,  0.106,  0.136,  -0.086,  0.084,  1),
        (1.080, 1.080, 1.080, 1.080, 1.080, 0.075, 0.0493, 0.1096, 0.1404, -0.0904, 0.0847, 1),
        (1.135, 1.135, 1.135, 1.135, 1.135, 0.082, 0.0486, 0.1130, 0.1444, -0.0944, 0.0854, 1),
        (1.185, 1.185, 1.185, 1.185, 1.185, 0.088, 0.048,  0.116,  0.148,  -0.098,  0.086,  1),
        (1.260, 1.260, 1.260, 1.260, 1.260, 0.074, 0.046,  0.124,  0.156,  -0.090,  0.086,  1),
        (1.305, 1.305, 1.305, 1.305, 1.305, 0.070, 0.045,  0.136,  0.166,  -0.086,  0.083,  1),
        (1.346, 1.350, 1.350, 1.316, 1.344, 0.066, 0.044,  0.148,  0.176,  -0.082,  0.080,  1),
    ]

    prev_ring = hem_ring
    for spec in torso_specs:
        zo, zm, zs, zfm, zfe, wyf, xo, xm, xs, yfo, ybo, fmat = spec
        cur_ring = add_ring(torso_ring(zo, zm, zs, zfm, zfe, wyf, xo, xm, xs, yfo, ybo))
        for i in range(6):
            mat_i = fmat if i == 0 else 0
            add_face((prev_ring[i], prev_ring[i + 1], cur_ring[i + 1], cur_ring[i]), mat_i)
        prev_ring = cur_ring

    roof_ring = add_ring([
        (0.000, -0.040,        1.316),
        (0.034, -0.034,        1.344),
        (0.043, -0.072,        1.368),
        (0.144, -0.072 * 0.92, 1.370),
        (0.170,  0.000,        1.368),
        (0.144,  0.070 * 0.92, 1.370),
        (0.000,  0.070,        1.368),
    ])
    for i in range(6):
        add_face((prev_ring[i], prev_ring[i + 1], roof_ring[i + 1], roof_ring[i]), 1 if i == 0 else 0)

    cap_ring = add_ring([
        (0.000, -0.026, 1.316),
        (0.028, -0.024, 1.344),
        (0.034, -0.020, 1.364),
        (0.035, -0.008, 1.364),
        (0.035,  0.004, 1.364),
        (0.032,  0.020, 1.364),
        (0.000,  0.030, 1.364),
    ])
    for i in range(6):
        add_face((roof_ring[i], roof_ring[i + 1], cap_ring[i + 1], cap_ring[i]), 1 if i == 0 else 0)
    for i in range(1, 6):
        add_face((cap_ring[0], cap_ring[i], cap_ring[i + 1]), 0)

    make_object_from_pydata(
        "Torso_And_Pants",
        verts,
        faces,
        material=[mats["red_shirt"], mats["white_shirt"], mats["pants"]],
        collection=coll,
        mirror_x=True,
        mirror_clip=True,
        face_mat_indices=face_mats,
    )

    # 3. Unified Manifold Shirt Collar (`Red_Collar`) hugging the slimmer female neck
    def collar_half_ring(
        x_front, y_front_out, y_front_in, z_front_out, z_front_in,
        x_wing_out, x_wing_in, y_wing_out, y_wing_in, z_wing_out, z_wing_in,
        x_side_out, x_side_in, y_side, z_side,
        y_back_out, y_back_in, z_back
    ):
        return [
            (x_front,    y_front_out, z_front_out),
            (x_wing_out, y_wing_out,  z_wing_out),
            (x_side_out, y_side,      z_side),
            (0.000,      y_back_out,  z_back),
            (0.000,      y_back_in,   z_back),
            (x_side_in,  y_side,      z_side),
            (x_wing_in,  y_wing_in,   z_wing_in),
            (x_front,    y_front_in,  z_front_in),
        ]

    c_secs = [
        collar_half_ring(
            x_front=0.042, y_front_out=-0.090, y_front_in=-0.060, z_front_out=1.342, z_front_in=1.358,
            x_wing_out=0.088, x_wing_in=0.039, y_wing_out=-0.080, y_wing_in=-0.034, z_wing_out=1.336, z_wing_in=1.362,
            x_side_out=0.078, x_side_in=0.038, y_side=0.014, z_side=1.366,
            y_back_out=0.068, y_back_in=0.037, z_back=1.368,
        ),
        collar_half_ring(
            x_front=0.042, y_front_out=-0.080, y_front_in=-0.056, z_front_out=1.368, z_front_in=1.376,
            x_wing_out=0.082, x_wing_in=0.039, y_wing_out=-0.068, y_wing_in=-0.031, z_wing_out=1.370, z_wing_in=1.380,
            x_side_out=0.074, x_side_in=0.038, y_side=0.015, z_side=1.384,
            y_back_out=0.066, y_back_in=0.037, z_back=1.386,
        ),
        collar_half_ring(
            x_front=0.042, y_front_out=-0.068, y_front_in=-0.050, z_front_out=1.388, z_front_in=1.390,
            x_wing_out=0.074, x_wing_in=0.038, y_wing_out=-0.052, y_wing_in=-0.028, z_wing_out=1.394, z_wing_in=1.394,
            x_side_out=0.068, x_side_in=0.037, y_side=0.015, z_side=1.398,
            y_back_out=0.062, y_back_in=0.036, z_back=1.400,
        ),
    ]

    c_verts = []
    for sec in c_secs:
        c_verts.extend(sec)
    c_faces = []
    cn_pts = 8
    for s in range(len(c_secs) - 1):
        b0 = s * cn_pts
        b1 = (s + 1) * cn_pts
        for i in range(cn_pts):
            if i == 3:
                continue
            ni = (i + 1) % cn_pts
            c_faces.append((b0 + i, b0 + ni, b1 + ni, b1 + i))

    c_top_b = (len(c_secs) - 1) * cn_pts
    for i in range(3):
        c_faces.append((i + 1, i, 7 - i, 7 - (i + 1)))
        c_faces.append((c_top_b + i, c_top_b + i + 1, c_top_b + 7 - (i + 1), c_top_b + 7 - i))

    make_object_from_pydata(
        "Red_Collar",
        c_verts,
        c_faces,
        material=mats["red_shirt"],
        collection=coll,
        mirror_x=True,
        mirror_clip=True,
    )


def build_arms_and_hands(mats, coll):
    """Builds proportional female 3/4 sleeves, rolled cuffs, slimmer forearms, and anatomically oriented hands."""
    def sleeve_ring_from_span(x_in, z_in, x_out, z_out, ry_front, ry_back, cy=-0.004):
        cx = 0.5 * (x_in + x_out)
        cz = 0.5 * (z_in + z_out)
        dx = 0.5 * (x_out - x_in)
        dz = 0.5 * (z_out - z_in)
        return [
            (cx - dx * 0.64, cy - ry_front * 0.94, cz - dz * 0.64),
            (cx + dx * 0.66, cy - ry_front * 0.90, cz + dz * 0.66),
            (x_out,          cy,                   z_out),
            (cx + dx * 0.66, cy + ry_back * 0.90,  cz + dz * 0.66),
            (cx - dx * 0.64, cy + ry_back * 0.94,  cz - dz * 0.64),
            (x_in,           cy,                   z_in),
        ]

    # Proportional female upper-arm sleeve (upright shoulder cap at X=0.168..0.196, tapering smoothly to cuff)
    sleeve_sections = [
        sleeve_ring_from_span(x_in=0.122, z_in=1.346, x_out=0.168, z_out=1.354, ry_front=0.052, ry_back=0.052, cy=-0.002),
        sleeve_ring_from_span(x_in=0.118, z_in=1.340, x_out=0.196, z_out=1.342, ry_front=0.068, ry_back=0.066, cy=-0.003),
        sleeve_ring_from_span(x_in=0.125, z_in=1.284, x_out=0.208, z_out=1.292, ry_front=0.064, ry_back=0.062, cy=-0.004),
        sleeve_ring_from_span(x_in=0.135, z_in=1.212, x_out=0.222, z_out=1.226, ry_front=0.058, ry_back=0.056, cy=-0.005),
        sleeve_ring_from_span(x_in=0.148, z_in=1.140, x_out=0.236, z_out=1.156, ry_front=0.055, ry_back=0.053, cy=-0.006),
        sleeve_ring_from_span(x_in=0.162, z_in=1.072, x_out=0.252, z_out=1.092, ry_front=0.052, ry_back=0.050, cy=-0.007),
        sleeve_ring_from_span(x_in=0.168, z_in=1.045, x_out=0.250, z_out=1.064, ry_front=0.046, ry_back=0.045, cy=-0.007),
    ]
    make_lofted_sections("Red_Sleeves", sleeve_sections, material=mats["red_shirt"], collection=coll, mirror_x=True)

    def oriented_hex_ring(center, radius_x, radius_y, tilt_z_deg=-15.0):
        cx, cy, cz = center
        ang = math.radians(tilt_z_deg)
        cos_a, sin_a = math.cos(ang), math.sin(ang)
        local_pts = [
            ( 0.0,      -radius_y),
            ( radius_x, -radius_y * 0.62),
            ( radius_x,  radius_y * 0.62),
            ( 0.0,       radius_y),
            (-radius_x,  radius_y * 0.62),
            (-radius_x, -radius_y * 0.62),
        ]
        ring = []
        for (u, v) in local_pts:
            rx = u * cos_a
            rz = u * sin_a
            ring.append((cx + rx, cy + v, cz + rz))
        return ring

    cuff_sections = [
        oriented_hex_ring((0.212, -0.007, 1.044), radius_x=0.046, radius_y=0.048, tilt_z_deg=-12.0),
        oriented_hex_ring((0.213, -0.007, 1.040), radius_x=0.058, radius_y=0.060, tilt_z_deg=-12.0),
        oriented_hex_ring((0.200, -0.006, 1.106), radius_x=0.057, radius_y=0.060, tilt_z_deg=-12.0),
        oriented_hex_ring((0.199, -0.006, 1.110), radius_x=0.048, radius_y=0.050, tilt_z_deg=-12.0),
    ]
    make_lofted_sections("Red_Sleeve_Cuffs", cuff_sections, material=mats["red_shirt"], collection=coll, mirror_x=True)

    def hand_box_ring(cx, cy, z_front, z_back, rx, ry, yaw_deg=-18.0):
        ang = math.radians(yaw_deg)
        ca, sa = math.cos(ang), math.sin(ang)
        local_pts = [
            (-rx * 0.62, -ry,        z_front),
            ( rx * 0.62, -ry,        z_front),
            ( rx,        -ry * 0.55, 0.7 * z_front + 0.3 * z_back),
            ( rx,         ry * 0.55, 0.3 * z_front + 0.7 * z_back),
            ( rx * 0.62,  ry,        z_back),
            (-rx * 0.62,  ry,        z_back),
            (-rx,         ry * 0.55, 0.3 * z_front + 0.7 * z_back),
            (-rx,        -ry * 0.55, 0.7 * z_front + 0.3 * z_back),
        ]
        ring = []
        for (lx, ly, lz) in local_pts:
            wx = cx + lx * ca - ly * sa
            wy = cy + lx * sa + ly * ca
            ring.append((wx, wy, lz))
        return ring

    # Slimmer female forearm, wrist, palm, and cohesive finger block
    forearm_hand_sections = [
        hand_box_ring(cx=0.211, cy=-0.007, z_front=1.070, z_back=1.070, rx=0.035, ry=0.036, yaw_deg=-8.0),
        hand_box_ring(cx=0.214, cy=-0.007, z_front=1.040, z_back=1.040, rx=0.035, ry=0.036, yaw_deg=-10.0),
        hand_box_ring(cx=0.226, cy=-0.009, z_front=0.962, z_back=0.962, rx=0.031, ry=0.033, yaw_deg=-12.0),
        hand_box_ring(cx=0.236, cy=-0.011, z_front=0.860, z_back=0.860, rx=0.022, ry=0.029, yaw_deg=-18.0),
        hand_box_ring(cx=0.240, cy=-0.012, z_front=0.820, z_back=0.822, rx=0.023, ry=0.035, yaw_deg=-18.0),
        hand_box_ring(cx=0.241, cy=-0.012, z_front=0.782, z_back=0.786, rx=0.021, ry=0.034, yaw_deg=-18.0),
        hand_box_ring(cx=0.236, cy=-0.011, z_front=0.744, z_back=0.750, rx=0.018, ry=0.031, yaw_deg=-18.0),
        hand_box_ring(cx=0.226, cy=-0.009, z_front=0.715, z_back=0.722, rx=0.014, ry=0.026, yaw_deg=-18.0),
    ]
    make_lofted_sections("Forearms_And_Hands", forearm_hand_sections, material=mats["skin"], collection=coll, mirror_x=True)

    ang_t = math.radians(-18.0)
    ca_t, sa_t = math.cos(ang_t), math.sin(ang_t)

    def thumb_ring(local_x, local_y, cz, rx, ry):
        local_pts = [
            (-rx * 0.65, -ry, cz),
            ( rx * 0.65, -ry, cz),
            ( rx,        0.0, cz),
            ( rx * 0.65,  ry, cz),
            (-rx * 0.65,  ry, cz),
            (-rx,        0.0, cz),
        ]
        ring = []
        for (lx, ly, lz) in local_pts:
            tx = local_x + lx
            ty = local_y + ly
            wx = 0.240 + tx * ca_t - ty * sa_t
            wy = -0.012 + tx * sa_t + ty * ca_t
            ring.append((wx, wy, lz))
        return ring

    thumb_sections = [
        thumb_ring(local_x=-0.007, local_y=-0.022, cz=0.838, rx=0.015, ry=0.015),
        thumb_ring(local_x=-0.014, local_y=-0.038, cz=0.806, rx=0.014, ry=0.013),
        thumb_ring(local_x=-0.015, local_y=-0.041, cz=0.778, rx=0.012, ry=0.012),
        thumb_ring(local_x=-0.014, local_y=-0.039, cz=0.754, rx=0.011, ry=0.010),
    ]
    make_lofted_sections("Hands_Thumb", thumb_sections, material=mats["skin"], collection=coll, mirror_x=True)


def build_legs_and_shoes(mats, coll):
    """Builds rolled pant cuffs, ankles, and sneakers (trousers body is welded into Torso_And_Pants)."""
    def leg_ring(cx, cy, cz, rx, ry):
        return [
            (cx - rx * 0.52, cy - ry, cz),
            (cx + rx * 0.52, cy - ry, cz),
            (cx + rx,        cy,      cz),
            (cx + rx * 0.52, cy + ry, cz),
            (cx - rx * 0.52, cy + ry, cz),
            (cx - rx,        cy,      cz),
        ]

    pant_cuff_sections = [
        leg_ring(cx=0.115, cy=0.014, cz=0.172, rx=0.056, ry=0.055),
        leg_ring(cx=0.115, cy=0.014, cz=0.175, rx=0.067, ry=0.064),
        leg_ring(cx=0.115, cy=0.011, cz=0.244, rx=0.066, ry=0.064),
        leg_ring(cx=0.115, cy=0.011, cz=0.248, rx=0.057, ry=0.056),
    ]
    make_lofted_sections("Pants_Cuffs", pant_cuff_sections, material=mats["pant_cuffs"], collection=coll, mirror_x=True)

    ankle_sections = [
        leg_ring(cx=0.116, cy=0.018, cz=0.105, rx=0.037, ry=0.039),
        leg_ring(cx=0.116, cy=0.016, cz=0.180, rx=0.040, ry=0.041),
    ]
    make_lofted_sections("Ankles", ankle_sections, material=mats["skin"], collection=coll, mirror_x=True)

    def sneaker_y_slice(cx, y, hw_bottom, hw_mid, hw_top, z_bottom, z_mid, z_top, crown_dz=0.006):
        return [
            (cx - hw_bottom * 0.82, y, z_bottom),
            (cx + hw_bottom * 0.82, y, z_bottom),
            (cx + hw_mid,           y, z_mid),
            (cx + hw_top,           y, z_top),
            (cx + hw_top * 0.38,    y, z_top + crown_dz),
            (cx - hw_top * 0.38,    y, z_top + crown_dz),
            (cx - hw_top,           y, z_top),
            (cx - hw_mid,           y, z_mid),
        ]

    sole_y_sections = [
        sneaker_y_slice(cx=0.116, y= 0.078, hw_bottom=0.033, hw_mid=0.036, hw_top=0.036, z_bottom=0.003, z_mid=0.017, z_top=0.032, crown_dz=0.0),
        sneaker_y_slice(cx=0.116, y= 0.048, hw_bottom=0.045, hw_mid=0.049, hw_top=0.048, z_bottom=0.000, z_mid=0.016, z_top=0.031, crown_dz=0.0),
        sneaker_y_slice(cx=0.117, y= 0.005, hw_bottom=0.043, hw_mid=0.047, hw_top=0.046, z_bottom=0.000, z_mid=0.016, z_top=0.030, crown_dz=0.0),
        sneaker_y_slice(cx=0.119, y=-0.058, hw_bottom=0.051, hw_mid=0.054, hw_top=0.053, z_bottom=0.000, z_mid=0.016, z_top=0.030, crown_dz=0.0),
        sneaker_y_slice(cx=0.120, y=-0.095, hw_bottom=0.052, hw_mid=0.055, hw_top=0.054, z_bottom=0.000, z_mid=0.016, z_top=0.030, crown_dz=0.0),
        sneaker_y_slice(cx=0.121, y=-0.132, hw_bottom=0.047, hw_mid=0.050, hw_top=0.049, z_bottom=0.000, z_mid=0.016, z_top=0.031, crown_dz=0.0),
        sneaker_y_slice(cx=0.121, y=-0.162, hw_bottom=0.034, hw_mid=0.037, hw_top=0.036, z_bottom=0.003, z_mid=0.017, z_top=0.034, crown_dz=0.002),
    ]
    make_lofted_sections("Shoes_Soles", sole_y_sections, material=mats["shoes"], collection=coll, mirror_x=True)

    upper_y_sections = [
        sneaker_y_slice(cx=0.116, y= 0.074, hw_bottom=0.031, hw_mid=0.033, hw_top=0.024, z_bottom=0.026, z_mid=0.076, z_top=0.122, crown_dz=0.004),
        sneaker_y_slice(cx=0.116, y= 0.048, hw_bottom=0.043, hw_mid=0.045, hw_top=0.040, z_bottom=0.026, z_mid=0.072, z_top=0.115, crown_dz=0.002),
        sneaker_y_slice(cx=0.117, y= 0.014, hw_bottom=0.041, hw_mid=0.043, hw_top=0.041, z_bottom=0.026, z_mid=0.068, z_top=0.110, crown_dz=0.002),
        sneaker_y_slice(cx=0.118, y=-0.022, hw_bottom=0.044, hw_mid=0.045, hw_top=0.036, z_bottom=0.026, z_mid=0.070, z_top=0.118, crown_dz=0.005),
        sneaker_y_slice(cx=0.119, y=-0.058, hw_bottom=0.049, hw_mid=0.048, hw_top=0.034, z_bottom=0.026, z_mid=0.060, z_top=0.091, crown_dz=0.006),
        sneaker_y_slice(cx=0.120, y=-0.092, hw_bottom=0.050, hw_mid=0.048, hw_top=0.038, z_bottom=0.026, z_mid=0.048, z_top=0.065, crown_dz=0.005),
        sneaker_y_slice(cx=0.121, y=-0.130, hw_bottom=0.045, hw_mid=0.043, hw_top=0.034, z_bottom=0.026, z_mid=0.044, z_top=0.059, crown_dz=0.004),
        sneaker_y_slice(cx=0.121, y=-0.158, hw_bottom=0.031, hw_mid=0.030, hw_top=0.023, z_bottom=0.030, z_mid=0.040, z_top=0.046, crown_dz=0.003),
    ]
    make_lofted_sections("Shoes_Uppers", upper_y_sections, material=mats["shoes"], collection=coll, mirror_x=True)

    tongue_sections = [
        [
            (0.091, -0.030, 0.108),
            (0.145, -0.030, 0.108),
            (0.141, -0.015, 0.108),
            (0.095, -0.015, 0.108),
        ],
        [
            (0.093, -0.039, 0.126),
            (0.143, -0.039, 0.126),
            (0.139, -0.022, 0.126),
            (0.097, -0.022, 0.126),
        ],
        [
            (0.098, -0.042, 0.140),
            (0.138, -0.042, 0.140),
            (0.134, -0.028, 0.139),
            (0.102, -0.028, 0.139),
        ],
    ]
    make_lofted_sections("Shoes_Tongues", tongue_sections, material=mats["shoes"], collection=coll, mirror_x=True)


# ---------------------------------------------------------------------------
# Game-Ready Humanoid Rigging & Analytical Skinning (25-Bone Web Game Rig)
# ---------------------------------------------------------------------------
def build_humanoid_rig_and_skin(char_coll):
    """
    Creates the 25-bone humanoid armature `Girl_1_Rig` with the exact same bone names
    and standardized bone rolls as `Boy_1_Rig` so web game animations are 100% interchangeable.
    """
    bpy.ops.object.select_all(action="DESELECT")
    mesh_objects = [obj for obj in char_coll.objects if obj.type == "MESH"]
    for obj in mesh_objects:
        bpy.context.view_layer.objects.active = obj
        for mod in list(obj.modifiers):
            if mod.type == "MIRROR":
                bpy.ops.object.modifier_apply(modifier=mod.name)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        signed_vol = sum(f.calc_area() * f.calc_center_median().dot(f.normal) for f in bm.faces)
        if signed_vol < 0.0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        for f in bm.faces:
            f.smooth = False
        bm.to_mesh(obj.data)
        bm.free()

    arm_data = bpy.data.armatures.new("Girl_1_Armature")
    arm_data.display_type = "OCTAHEDRAL"
    rig_obj = bpy.data.objects.new("Girl_1_Rig", arm_data)
    char_coll.objects.link(rig_obj)
    rig_obj.show_in_front = True

    bpy.context.view_layer.objects.active = rig_obj
    bpy.ops.object.mode_set(mode="EDIT")
    ebones = arm_data.edit_bones

    def add_bone(name, head, tail, parent_name=None, connect=False, align_vec=(0.0, -1.0, 0.0)):
        b = ebones.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent_name and parent_name in ebones:
            b.parent = ebones[parent_name]
            b.use_connect = connect
        b.align_roll(Vector(align_vec))
        return b

    # Core Spine Hierarchy (identical bone names & roll conventions to Boy_1_Rig)
    add_bone("Hips",  (0.0,  0.000, 0.840), (0.0,  0.000, 0.960), parent_name=None,    connect=False, align_vec=(0.0, -1.0, 0.0))
    add_bone("Spine", (0.0,  0.000, 0.960), (0.0,  0.000, 1.130), parent_name="Hips",  connect=True,  align_vec=(0.0, -1.0, 0.0))
    add_bone("Chest", (0.0,  0.000, 1.130), (0.0, -0.003, 1.325), parent_name="Spine", connect=True,  align_vec=(0.0, -1.0, 0.0))
    add_bone("Neck",  (0.0, -0.005, 1.325), (0.0, -0.007, 1.430), parent_name="Chest", connect=False, align_vec=(0.0, -1.0, 0.0))
    add_bone("Head",  (0.0, -0.007, 1.430), (0.0, -0.010, 1.705), parent_name="Neck",  connect=True,  align_vec=(0.0, -1.0, 0.0))

    for side, sx in (("L", 1.0), ("R", -1.0)):
        # Arm Chain
        add_bone(
            f"Shoulder.{side}",
            (sx * 0.040, -0.004, 1.340),
            (sx * 0.154, -0.004, 1.340),
            parent_name="Chest",
            connect=False,
            align_vec=(0.0, 0.0, 1.0),
        )
        add_bone(
            f"UpperArm.{side}",
            (sx * 0.154, -0.004, 1.340),
            (sx * 0.210, -0.007, 1.065),
            parent_name=f"Shoulder.{side}",
            connect=True,
            align_vec=(0.0, 1.0, 0.0),
        )
        add_bone(
            f"Forearm.{side}",
            (sx * 0.210, -0.007, 1.065),
            (sx * 0.236, -0.011, 0.860),
            parent_name=f"UpperArm.{side}",
            connect=True,
            align_vec=(0.0, 1.0, 0.0),
        )
        add_bone(
            f"Hand.{side}",
            (sx * 0.236, -0.011, 0.860),
            (sx * 0.240, -0.012, 0.784),
            parent_name=f"Forearm.{side}",
            connect=True,
            align_vec=(0.0, 1.0, 0.0),
        )
        add_bone(
            f"Fingers.{side}",
            (sx * 0.240, -0.012, 0.784),
            (sx * 0.226, -0.009, 0.715),
            parent_name=f"Hand.{side}",
            connect=True,
            align_vec=(0.0, 1.0, 0.0),
        )
        add_bone(
            f"Thumb.{side}",
            (sx * 0.216, -0.038, 0.812),
            (sx * 0.214, -0.045, 0.754),
            parent_name=f"Hand.{side}",
            connect=False,
            align_vec=(0.0, 1.0, 0.0),
        )

        # Leg Chain
        add_bone(
            f"UpperLeg.{side}",
            (sx * 0.088,  0.000, 0.840),
            (sx * 0.106, -0.008, 0.500),
            parent_name="Hips",
            connect=False,
            align_vec=(0.0, 1.0, 0.0),
        )
        add_bone(
            f"LowerLeg.{side}",
            (sx * 0.106, -0.008, 0.500),
            (sx * 0.116,  0.016, 0.125),
            parent_name=f"UpperLeg.{side}",
            connect=True,
            align_vec=(0.0, 1.0, 0.0),
        )
        add_bone(
            f"Foot.{side}",
            (sx * 0.116,  0.016, 0.125),
            (sx * 0.120, -0.082, 0.030),
            parent_name=f"LowerLeg.{side}",
            connect=True,
            align_vec=(0.0, 0.0, 1.0),
        )
        add_bone(
            f"Toe.{side}",
            (sx * 0.120, -0.082, 0.030),
            (sx * 0.121, -0.160, 0.024),
            parent_name=f"Foot.{side}",
            connect=True,
            align_vec=(0.0, 0.0, 1.0),
        )

    bpy.ops.object.mode_set(mode="OBJECT")
    all_bone_names = [b.name for b in arm_data.bones]

    def compute_vertex_weights(obj_name: str, co: Vector) -> dict:
        x, y, z = co.x, co.y, co.z
        side = "L" if x >= 0.0 else "R"
        ax = abs(x)
        w = {}

        if obj_name in ("Head", "Ears", "Eyes", "Hair_Main", "Hair_SideLocks"):
            if z < 1.440:
                t = smoothstep(1.385, 1.440, z)
                w["Head"] = 0.75 + 0.25 * t
                w["Neck"] = 0.25 * (1.0 - t)
            else:
                w["Head"] = 1.0

        elif obj_name == "Hair_Back":
            # Smoothly blend long back hair from Head -> Neck -> Chest so it follows head turns without breaking
            if z > 1.460:
                w["Head"] = 1.0
            elif z > 1.385:
                t = smoothstep(1.385, 1.460, z)
                w["Head"] = t
                w["Neck"] = 1.0 - t
            else:
                t = smoothstep(1.350, 1.385, z)
                w["Neck"] = 0.55 + 0.45 * t
                w["Chest"] = 0.45 * (1.0 - t)

        elif obj_name == "Neck":
            if z < 1.345:
                t = smoothstep(1.305, 1.345, z)
                w["Neck"] = t
                w["Chest"] = 1.0 - t
            elif z > 1.415:
                t = smoothstep(1.415, 1.445, z)
                w["Head"] = t
                w["Neck"] = 1.0 - t
            else:
                w["Neck"] = 1.0

        elif obj_name == "Red_Collar":
            w["Chest"] = 1.0
            if z > 1.240 and ax > 0.070:
                sh_t = smoothstep(1.240, 1.345, z) * smoothstep(0.070, 0.155, ax) * 0.75
                w["Chest"] = w.get("Chest", 0.0) * (1.0 - sh_t)
                w[f"Shoulder.{side}"] = sh_t

        elif obj_name == "Torso_And_Pants":
            if z > 1.180:
                w["Chest"] = 1.0
                if z > 1.240 and ax > 0.070:
                    sh_t = smoothstep(1.240, 1.345, z) * smoothstep(0.070, 0.155, ax) * 0.75
                    w["Chest"] = 1.0 - sh_t
                    w[f"Shoulder.{side}"] = sh_t
            elif z > 1.080:
                t = smoothstep(1.080, 1.180, z)
                w["Chest"] = t
                w["Spine"] = 1.0 - t
            elif z > 0.990:
                w["Spine"] = 1.0
            elif z > 0.910:
                t = smoothstep(0.910, 0.990, z)
                w["Spine"] = t
                w["Hips"] = 1.0 - t
            elif z > 0.865:
                w["Hips"] = 1.0
            elif z > 0.785:
                t_z = smoothstep(0.785, 0.865, z)
                t_x = smoothstep(0.015, 0.070, ax)
                leg_w = (1.0 - t_z) * (0.35 + 0.65 * t_x)
                w["Hips"] = 1.0 - leg_w
                w[f"UpperLeg.{side}"] = leg_w
            elif z > 0.535:
                w[f"UpperLeg.{side}"] = 1.0
            elif z > 0.465:
                t = smoothstep(0.465, 0.535, z)
                w[f"UpperLeg.{side}"] = t
                w[f"LowerLeg.{side}"] = 1.0 - t
            elif z > 0.140:
                w[f"LowerLeg.{side}"] = 1.0
            else:
                t = smoothstep(0.105, 0.140, z)
                w[f"LowerLeg.{side}"] = t
                w[f"Foot.{side}"] = 1.0 - t

        elif obj_name in ("Red_Sleeves", "Red_Sleeve_Cuffs"):
            if obj_name == "Red_Sleeve_Cuffs":
                w[f"UpperArm.{side}"] = 1.0
            elif z > 1.325:
                t = smoothstep(1.325, 1.365, z)
                w[f"Shoulder.{side}"] = t * 0.65
                w[f"UpperArm.{side}"] = 1.0 - t * 0.65
            else:
                w[f"UpperArm.{side}"] = 1.0

        elif obj_name == "Forearms_And_Hands":
            if z > 1.042:
                t = smoothstep(1.042, 1.070, z)
                w[f"UpperArm.{side}"] = t
                w[f"Forearm.{side}"] = 1.0 - t
            elif z > 0.875:
                w[f"Forearm.{side}"] = 1.0
            elif z > 0.840:
                t = smoothstep(0.840, 0.875, z)
                w[f"Forearm.{side}"] = t
                w[f"Hand.{side}"] = 1.0 - t
            elif z > 0.794:
                w[f"Hand.{side}"] = 1.0
            elif z > 0.768:
                t = smoothstep(0.768, 0.794, z)
                w[f"Hand.{side}"] = t
                w[f"Fingers.{side}"] = 1.0 - t
            else:
                w[f"Fingers.{side}"] = 1.0

        elif obj_name == "Hands_Thumb":
            if z > 0.802:
                t = smoothstep(0.802, 0.838, z)
                w[f"Hand.{side}"] = t
                w[f"Thumb.{side}"] = 1.0 - t
            else:
                w[f"Thumb.{side}"] = 1.0

        elif obj_name in ("Pants_Cuffs", "Ankles"):
            if z > 0.140:
                w[f"LowerLeg.{side}"] = 1.0
            else:
                t = smoothstep(0.105, 0.140, z)
                w[f"LowerLeg.{side}"] = t
                w[f"Foot.{side}"] = 1.0 - t

        elif obj_name in ("Shoes_Soles", "Shoes_Uppers", "Shoes_Tongues"):
            if y < -0.070:
                t = smoothstep(-0.110, -0.070, y)
                w[f"Foot.{side}"] = t
                w[f"Toe.{side}"] = 1.0 - t
            elif z > 0.110:
                t = smoothstep(0.110, 0.140, z)
                w[f"LowerLeg.{side}"] = t * 0.35
                w[f"Foot.{side}"] = 1.0 - t * 0.35
            else:
                w[f"Foot.{side}"] = 1.0

        total = sum(w.values())
        if total > 0.0:
            w = {k: v / total for k, v in w.items() if v > 1e-4}
        return w

    for obj in mesh_objects:
        obj.parent = rig_obj
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = rig_obj
        vgroups = {bname: obj.vertex_groups.new(name=bname) for bname in all_bone_names}
        for v in obj.data.vertices:
            weights = compute_vertex_weights(obj.name, v.co)
            for bname, weight in weights.items():
                vgroups[bname].add([v.index], weight, "REPLACE")

    return rig_obj


def verify_game_ready(char_coll, rig_obj):
    """Validates manifold geometry, positive volume, transforms, unified torso/pants mesh, and normalized <=4 bone skinning."""
    mesh_objs = [o for o in char_coll.objects if o.type == "MESH"]
    mesh_names = {o.name for o in mesh_objs}
    assert "Torso_And_Pants" in mesh_names, "Missing unified Torso_And_Pants mesh"
    for forbidden in ("White_TShirt", "Red_Jacket_Body", "Pants"):
        assert forbidden not in mesh_names, f"Old overlapping mesh {forbidden} must not exist"

    total_tris = 0
    max_influences = 0

    for obj in mesh_objs:
        assert obj.location.length < 1e-5, f"{obj.name} has non-zero location {obj.location}"
        assert Vector(obj.rotation_euler).length < 1e-5, f"{obj.name} has non-zero rotation {obj.rotation_euler}"
        assert (obj.scale - Vector((1.0, 1.0, 1.0))).length < 1e-5, f"{obj.name} has non-unit scale {obj.scale}"

        bm = bmesh.new()
        bm.from_mesh(obj.data)
        non_manifold = sum(1 for e in bm.edges if not e.is_manifold)
        loose_verts = sum(1 for v in bm.verts if not v.link_faces)
        degen_faces = sum(1 for f in bm.faces if f.calc_area() < 1e-8)
        signed_vol = sum(f.calc_area() * f.calc_center_median().dot(f.normal) for f in bm.faces)
        tris = sum(max(1, len(f.verts) - 2) for f in bm.faces)
        total_tris += tris
        bm.free()

        assert non_manifold == 0, f"{obj.name} has {non_manifold} non-manifold edges"
        assert loose_verts == 0, f"{obj.name} has {loose_verts} loose verts"
        assert degen_faces == 0, f"{obj.name} has {degen_faces} degenerate faces"
        assert signed_vol > 0.0, f"{obj.name} has non-positive signed volume {signed_vol}"

        if obj.name == "Torso_And_Pants":
            assert len(obj.data.materials) == 3, f"Torso_And_Pants expected 3 materials, got {len(obj.data.materials)}"
            mat_counts = [0, 0, 0]
            for poly in obj.data.polygons:
                mat_counts[poly.material_index] += 1
            assert all(c > 0 for c in mat_counts), f"Torso_And_Pants has empty material slot: {mat_counts}"

        for v in obj.data.vertices:
            n_grp = len(v.groups)
            assert 1 <= n_grp <= 4, f"{obj.name} vert {v.index} has {n_grp} bone influences"
            max_influences = max(max_influences, n_grp)
            w_sum = sum(g.weight for g in v.groups)
            assert abs(w_sum - 1.0) < 1e-3, f"{obj.name} vert {v.index} weight sum={w_sum}"

    print(
        f"GAME_READY_VERIFIED: meshes={len(mesh_objs)}, total_tris={total_tris}, "
        f"max_bone_influences={max_influences}, rig={rig_obj.name}"
    )


def apply_test_pose(rig_obj, enable=True):
    """Applies or resets a lively wave + walk-step test pose to verify joint deformation."""
    bpy.context.view_layer.objects.active = rig_obj
    bpy.ops.object.mode_set(mode="POSE")
    pbones = rig_obj.pose.bones

    for pb in pbones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)

    if enable:
        pbones["Spine"].rotation_euler = (math.radians(3.0), math.radians(-5.0), 0.0)
        pbones["Chest"].rotation_euler = (math.radians(2.0), math.radians(-6.0), 0.0)
        pbones["Head"].rotation_euler = (math.radians(4.0), math.radians(10.0), math.radians(-4.0))

        pbones["UpperArm.R"].rotation_euler = (math.radians(-28.0), math.radians(-15.0), math.radians(-18.0))
        pbones["Forearm.R"].rotation_euler = (math.radians(-62.0), math.radians(-10.0), 0.0)
        pbones["Hand.R"].rotation_euler = (math.radians(-8.0), 0.0, math.radians(10.0))

        pbones["UpperArm.L"].rotation_euler = (math.radians(10.0), math.radians(8.0), math.radians(6.0))
        pbones["Forearm.L"].rotation_euler = (math.radians(-32.0), 0.0, 0.0)

        pbones["UpperLeg.L"].rotation_euler = (math.radians(-18.0), 0.0, 0.0)
        pbones["LowerLeg.L"].rotation_euler = (math.radians(16.0), 0.0, 0.0)
        pbones["Foot.L"].rotation_euler = (math.radians(6.0), 0.0, 0.0)

        pbones["UpperLeg.R"].rotation_euler = (math.radians(14.0), 0.0, 0.0)
        pbones["LowerLeg.R"].rotation_euler = (math.radians(18.0), 0.0, 0.0)
        pbones["Foot.R"].rotation_euler = (math.radians(-12.0), 0.0, 0.0)

    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()


def apply_extreme_bend_pose(rig_obj):
    """Poses an aggressive 115-degree forward crouch + shoulder roll + deep knee bend to stress-test back clipping."""
    bpy.context.view_layer.objects.active = rig_obj
    bpy.ops.object.mode_set(mode="POSE")
    pbones = rig_obj.pose.bones

    for pb in pbones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)

    pbones["Hips"].rotation_euler = (math.radians(45.0), 0.0, 0.0)
    pbones["Spine"].rotation_euler = (math.radians(35.0), math.radians(10.0), 0.0)
    pbones["Chest"].rotation_euler = (math.radians(35.0), math.radians(10.0), 0.0)
    pbones["Head"].rotation_euler = (math.radians(-25.0), math.radians(-10.0), 0.0)

    pbones["Shoulder.L"].rotation_euler = (0.0, math.radians(25.0), math.radians(20.0))
    pbones["Shoulder.R"].rotation_euler = (0.0, math.radians(-25.0), math.radians(-20.0))

    pbones["UpperLeg.L"].rotation_euler = (math.radians(-85.0), 0.0, 0.0)
    pbones["LowerLeg.L"].rotation_euler = (math.radians(95.0), 0.0, 0.0)
    pbones["UpperLeg.R"].rotation_euler = (math.radians(-65.0), 0.0, 0.0)
    pbones["LowerLeg.R"].rotation_euler = (math.radians(75.0), 0.0, 0.0)

    pbones["UpperArm.R"].rotation_euler = (math.radians(-65.0), math.radians(-15.0), math.radians(-15.0))
    pbones["Forearm.R"].rotation_euler = (math.radians(-80.0), 0.0, 0.0)
    pbones["UpperArm.L"].rotation_euler = (math.radians(-55.0), math.radians(15.0), math.radians(15.0))
    pbones["Forearm.L"].rotation_euler = (math.radians(-70.0), 0.0, 0.0)

    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    # Programmatic back & top-down raycast check inspecting hit face material on evaluated meshes
    depsgraph = bpy.context.evaluated_depsgraph_get()
    white_hits = 0
    total_hits = 0

    def check_ray(origin, rdir):
        nonlocal white_hits, total_hits
        hit, _loc, _norm, face_idx, hit_obj, _mat = bpy.context.scene.ray_cast(depsgraph, origin, rdir)
        if hit and hit_obj is not None:
            total_hits += 1
            eval_obj = hit_obj.evaluated_get(depsgraph)
            if eval_obj.type == "MESH" and 0 <= face_idx < len(eval_obj.data.polygons):
                mat_idx = eval_obj.data.polygons[face_idx].material_index
                if mat_idx < len(eval_obj.data.materials) and eval_obj.data.materials[mat_idx] is not None:
                    if eval_obj.data.materials[mat_idx].name == "Mat_WhiteShirt":
                        white_hits += 1

    for rdir in (
        Vector((0.0, -1.0, 0.0)).normalized(),
        Vector((0.46, -1.0, 0.0)).normalized(),
        Vector((-0.46, -1.0, 0.0)).normalized(),
    ):
        for ix in range(41):
            x = -0.25 + 0.50 * (ix / 40.0)
            for iz in range(51):
                z = 0.45 + 0.95 * (iz / 50.0)
                check_ray(Vector((x - rdir.x * 2.5, 2.5, z)), rdir)

    down_dir = Vector((0.0, 0.0, -1.0))
    for ix in range(41):
        x = -0.25 + 0.50 * (ix / 40.0)
        for iy in range(41):
            y = -0.80 + 1.05 * (iy / 40.0)
            check_ray(Vector((x, y, 2.5)), down_dir)

    assert white_hits == 0, f"Back/top raycast detected {white_hits} hits on Mat_WhiteShirt!"
    print(f"BACK_RAYCAST_VERIFIED: total_hits={total_hits}, white_shirt_mat_hits={white_hits}")


# ---------------------------------------------------------------------------
# Studio Lighting, Shadow-Catcher Floor & Camera Setup
# ---------------------------------------------------------------------------
def setup_studio_and_camera():
    scene = bpy.context.scene

    scene.render.engine = "CYCLES"
    scene.cycles.samples = 32
    scene.cycles.use_denoising = False

    scene.render.resolution_x = 682
    scene.render.resolution_y = 1024
    scene.render.resolution_percentage = 100

    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0

    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out_node = nt.nodes.new("ShaderNodeOutputWorld")
    mix_node = nt.nodes.new("ShaderNodeMixShader")
    lp_node = nt.nodes.new("ShaderNodeLightPath")
    bg_ambient = nt.nodes.new("ShaderNodeBackground")
    bg_camera = nt.nodes.new("ShaderNodeBackground")

    bg_color = rgba_from_srgb(39, 38, 46)
    bg_ambient.inputs["Color"].default_value = bg_color
    bg_ambient.inputs["Strength"].default_value = 0.55

    bg_camera.inputs["Color"].default_value = bg_color
    bg_camera.inputs["Strength"].default_value = 1.0

    nt.links.new(lp_node.outputs["Is Camera Ray"], mix_node.inputs["Fac"])
    nt.links.new(bg_ambient.outputs["Background"], mix_node.inputs[1])
    nt.links.new(bg_camera.outputs["Background"], mix_node.inputs[2])
    nt.links.new(mix_node.outputs["Shader"], out_node.inputs["Surface"])

    backdrop_mat = create_matte_material("Studio_Backdrop", 39, 38, 46, roughness=0.98, specular=0.02)
    floor_verts = [(-3.0, -3.0, 0.0), (3.0, -3.0, 0.0), (3.0, 3.0, 0.0), (-3.0, 3.0, 0.0)]
    floor_obj = make_object_from_pydata("Studio_ShadowFloor", floor_verts, [(0, 1, 2, 3)], material=backdrop_mat)
    floor_obj.is_shadow_catcher = True

    cam_data = bpy.data.cameras.new("Reference_Camera")
    cam_data.lens = 85.0
    cam_data.sensor_width = 36.0
    cam_obj = bpy.data.objects.new("Reference_Camera", cam_data)
    scene.collection.objects.link(cam_obj)
    cam_obj.location = (0.0, -5.05, 0.895)
    cam_obj.rotation_euler = (math.radians(89.6), 0.0, 0.0)
    scene.camera = cam_obj

    key_data = bpy.data.lights.new(name="Key_Light", type="AREA")
    key_data.energy = 145.0
    key_data.size = 3.4
    key_data.color = (1.0, 0.96, 0.93)
    key_obj = bpy.data.objects.new(name="Key_Light", object_data=key_data)
    scene.collection.objects.link(key_obj)
    key_obj.location = (0.85, -3.2, 2.45)
    direction = Vector((0.0, 0.0, 1.0)) - key_obj.location
    key_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    fill_data = bpy.data.lights.new(name="Fill_Light", type="AREA")
    fill_data.energy = 55.0
    fill_data.size = 3.6
    fill_data.color = (0.95, 0.96, 1.0)
    fill_obj = bpy.data.objects.new(name="Fill_Light", object_data=fill_data)
    scene.collection.objects.link(fill_obj)
    fill_obj.location = (-2.2, -2.5, 1.35)
    direction_f = Vector((0.0, 0.0, 0.95)) - fill_obj.location
    fill_obj.rotation_euler = direction_f.to_track_quat("-Z", "Y").to_euler()

    top_data = bpy.data.lights.new(name="Top_Light", type="AREA")
    top_data.energy = 42.0
    top_data.size = 2.8
    top_data.color = (1.0, 0.97, 0.94)
    top_obj = bpy.data.objects.new(name="Top_Light", object_data=top_data)
    scene.collection.objects.link(top_obj)
    top_obj.location = (0.0, -0.8, 3.2)
    direction_t = Vector((0.0, 0.0, 1.1)) - top_obj.location
    top_obj.rotation_euler = direction_t.to_track_quat("-Z", "Y").to_euler()

    return cam_obj


# ---------------------------------------------------------------------------
# Main Entry Point
# ---------------------------------------------------------------------------
def main():
    clear_scene()

    char_coll = bpy.data.collections.new("Girl_1")
    bpy.context.scene.collection.children.link(char_coll)

    mats = {
        "skin":        create_matte_material("Mat_Skin",        236, 156, 106, roughness=0.90, specular=0.08),
        "hair":        create_matte_material("Mat_Hair",         96,  56,  43, roughness=0.92, specular=0.06),
        "eyes":        create_matte_material("Mat_Eyes",         42,  24,  19, roughness=0.94, specular=0.04),
        "red_shirt":   create_matte_material("Mat_RedShirt",    172,  50,  48, roughness=0.90, specular=0.08),
        "white_shirt": create_matte_material("Mat_WhiteShirt",  230, 212, 210, roughness=0.92, specular=0.06),
        "pants":       create_matte_material("Mat_Pants",        84,  66,  68, roughness=0.92, specular=0.06),
        "pant_cuffs":  create_matte_material("Mat_PantCuffs",    98,  79,  81, roughness=0.92, specular=0.06),
        "shoes":       create_matte_material("Mat_Shoes",       232, 215, 213, roughness=0.88, specular=0.10),
    }

    build_head_and_neck(mats, char_coll)
    build_hair(mats, char_coll)
    build_torso(mats, char_coll)
    build_arms_and_hands(mats, char_coll)
    build_legs_and_shoes(mats, char_coll)

    rig_obj = build_humanoid_rig_and_skin(char_coll)
    verify_game_ready(char_coll, rig_obj)
    cam_obj = setup_studio_and_camera()

    out_dir = os.path.dirname(os.path.abspath(__file__))
    blend_path = os.path.join(out_dir, "lowpoly_character.blend")
    glb_path = os.path.join(out_dir, "lowpoly_character.glb")
    fbx_path = os.path.join(out_dir, "lowpoly_character.fbx")
    render_front_path = os.path.join(out_dir, "preview_render.png")
    render_3q_path = os.path.join(out_dir, "preview_3quarter.png")
    render_posed_path = os.path.join(out_dir, "preview_posed.png")
    render_collar_path = os.path.join(out_dir, "preview_collar_closeup.png")
    render_back_bend_path = os.path.join(out_dir, "preview_back_bend.png")

    def safe_render(filepath):
        try:
            if os.path.exists(filepath):
                os.remove(filepath)
        except Exception:
            pass
        bpy.context.scene.render.filepath = filepath
        bpy.ops.render.render(write_still=True)

    # Save Rest-Pose .blend, .glb, and .fbx (ready for web games!)
    apply_test_pose(rig_obj, enable=False)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in char_coll.objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        use_selection=True,
        export_apply=False,
        export_skins=True,
        export_animations=True,
    )
    bpy.ops.export_scene.fbx(
        filepath=fbx_path,
        use_selection=True,
        apply_scale_options="FBX_SCALE_ALL",
        add_leaf_bones=False,
    )

    # 1. Render Rest-Pose Front View
    safe_render(render_front_path)

    # 2. Render Rest-Pose 3/4 View
    angle_3q = math.radians(28.0)
    dist_3q = 5.05
    cam_obj.location = (dist_3q * math.sin(angle_3q), -dist_3q * math.cos(angle_3q), 0.92)
    look_3q = Vector((0.0, 0.0, 0.88)) - cam_obj.location
    cam_obj.rotation_euler = look_3q.to_track_quat("-Z", "Y").to_euler()
    safe_render(render_3q_path)

    # 3. Render High-Angle Top-Down Collar & Shoulder Close-Up
    cam_obj.location = (0.0, -1.15, 1.90)
    look_c = Vector((0.0, -0.02, 1.37)) - cam_obj.location
    cam_obj.rotation_euler = look_c.to_track_quat("-Z", "Y").to_euler()
    safe_render(render_collar_path)

    # 4. Render Posed 3/4 Full View
    apply_test_pose(rig_obj, enable=True)
    angle = math.radians(24.0)
    dist = 5.05
    cam_obj.location = (dist * math.sin(angle), -dist * math.cos(angle), 0.92)
    look_dir = Vector((0.0, 0.0, 0.88)) - cam_obj.location
    cam_obj.rotation_euler = look_dir.to_track_quat("-Z", "Y").to_euler()
    safe_render(render_posed_path)

    # 5. Render Extreme Back-Bend Stress Test View (with temporary back light)
    apply_extreme_bend_pose(rig_obj)
    back_light_data = bpy.data.lights.new(name="Temp_Back_Light", type="AREA")
    back_light_data.energy = 160.0
    back_light_data.size = 3.4
    back_light_data.color = (1.0, 0.98, 0.96)
    back_light_obj = bpy.data.objects.new(name="Temp_Back_Light", object_data=back_light_data)
    bpy.context.scene.collection.objects.link(back_light_obj)
    back_light_obj.location = (1.5, 3.2, 2.2)
    back_light_dir = Vector((0.0, -0.1, 0.9)) - back_light_obj.location
    back_light_obj.rotation_euler = back_light_dir.to_track_quat("-Z", "Y").to_euler()

    cam_obj.location = (1.9, 3.2, 2.2)
    look_back = Vector((0.0, -0.25, 0.85)) - cam_obj.location
    cam_obj.rotation_euler = look_back.to_track_quat("-Z", "Y").to_euler()
    safe_render(render_back_bend_path)

    bpy.data.objects.remove(back_light_obj, do_unlink=True)
    bpy.data.lights.remove(back_light_data)

    # Reset back to rest pose and re-save .blend
    apply_test_pose(rig_obj, enable=False)
    cam_obj.location = (0.0, -5.05, 0.895)
    cam_obj.rotation_euler = (math.radians(89.6), 0.0, 0.0)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    print(f"SUCCESS: Built and rigged Girl_1 and saved {blend_path}, {glb_path}, {fbx_path}, and renders.")


if __name__ == "__main__":
    main()
