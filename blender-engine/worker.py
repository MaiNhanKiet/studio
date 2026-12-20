import bpy
import bmesh
from mathutils import Vector
import json
from pathlib import Path
import sys
import shutil
import math

work = Path(sys.argv[sys.argv.index("--") + 1])
job = json.loads((work / "job.json").read_text(encoding="utf-8"))
op = job["operation"]
opts = job["params"]
warnings = []

def meshes():
    return sorted((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: o.name)

def clear_scene():
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

def activate(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o

def bounds(o):
    points = [o.matrix_world @ Vector(v) for v in o.bound_box]
    lo = Vector([min(v[i] for v in points) for i in range(3)])
    hi = Vector([max(v[i] for v in points) for i in range(3)])
    return lo, hi

def seam_distance(o):
    box = o.bound_box
    extent = max(max(v[i] for v in box) - min(v[i] for v in box) for i in range(3))
    return max(extent * 1e-6, 1e-10)

def weld_bmesh(bm, o):
    if bm.verts:
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=seam_distance(o))

def weld_mesh(o):
    bm = bmesh.new()
    try:
        bm.from_mesh(o.data)
        weld_bmesh(bm, o)
        bm.to_mesh(o.data)
        o.data.update()
    finally:
        bm.free()

def stats(o):
    me = o.data
    if len(me.vertices) > 1000000:
        raise RuntimeError("Mesh exceeds 1 million vertices per object")
    # GLB duplicates vertices at UV and normal seams. Analyze a welded copy.
    bm = bmesh.new()
    try:
        bm.from_mesh(me)
        weld_bmesh(bm, o)
        bm.verts.index_update()
        boundary = sum(e.is_boundary for e in bm.edges)
        nonmanifold = sum(not e.is_manifold for e in bm.edges)
        parents = list(range(len(bm.verts)))
        def root(i):
            while parents[i] != i:
                parents[i] = parents[parents[i]]
                i = parents[i]
            return i
        for e in bm.edges:
            a, b = (v.index for v in e.verts)
            parents[root(a)] = root(b)
        islands = len({root(i) for i in range(len(parents))})
    finally:
        bm.free()
    me.calc_loop_triangles()
    lo, hi = bounds(o)
    return {
        "name": o.name, "vertices": len(me.vertices), "faces": len(me.polygons),
        "triangles": len(me.loop_triangles), "loose_parts": islands, "boundary_edges": boundary,
        "non_manifold_edges": nonmanifold,
        "bounds_min": list(lo), "bounds_max": list(hi),
        "dimensions_mm": [round(v * 1000, 4) for v in hi-lo],
        "materials": [m.name if m else None for m in me.materials],
    }

def inspect():
    bpy.context.view_layer.update()
    parts = [stats(o) for o in meshes()]
    if not parts:
        raise RuntimeError("No mesh geometry in GLB")
    return {"mesh_count": len(parts), "vertex_count": sum(p["vertices"] for p in parts),
            "triangle_count": sum(p["triangles"] for p in parts),
            "loose_parts": sum(p["loose_parts"] for p in parts),
            "boundary_edges": sum(p["boundary_edges"] for p in parts),
            "non_manifold_edges": sum(p["non_manifold_edges"] for p in parts),
            "parts": parts}

def import_glb(path):
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()

def export_glb(path):
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_extras=True)

def targets(required=False):
    names = opts.get("objects", [])
    if not isinstance(names, list) or any(not isinstance(n, str) for n in names):
        raise ValueError("Invalid objects list")
    available = {o.name: o for o in meshes()}
    if any(n not in available for n in names):
        raise ValueError("Unknown selected mesh. Inspect the source version again.")
    if required and not names:
        raise ValueError("Select at least one object")
    return [available[n] for n in dict.fromkeys(names)] if names else list(available.values())

def demo():
    bpy.ops.mesh.primitive_torus_add(major_segments=96, minor_segments=24, major_radius=0.01, minor_radius=0.0018)
    band = bpy.context.object
    silver = bpy.data.materials.new("Silver")
    silver.diffuse_color = (0.72, 0.77, 0.82, 1)
    silver.use_nodes = True
    bs = silver.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = silver.diffuse_color
    bs.inputs["Metallic"].default_value = 1
    bs.inputs["Roughness"].default_value = .22
    band.data.materials.append(silver)
    for p in band.data.polygons:
        p.use_smooth = True
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=.0022, location=(0, .015, 0))
    stone = bpy.context.object
    blue = bpy.data.materials.new("Sapphire")
    blue.diffuse_color = (.035, .18, .7, 1)
    blue.use_nodes = True
    bs = blue.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = blue.diffuse_color
    bs.inputs["Roughness"].default_value = .15
    stone.data.materials.append(blue)
    # The two disconnected islands intentionally share one object.
    activate(band)
    stone.select_set(True)
    bpy.ops.object.join()
    band.name = "Ring_Combined"

def separate(kind):
    selected = targets()
    for o in selected:
        if kind == "LOOSE":
            weld_mesh(o)
        activate(o)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.separate(type=kind)
        bpy.ops.object.mode_set(mode="OBJECT")
    if kind == "LOOSE":
        warnings.append("Coincident seam vertices were welded before separation. Parts touching at identical vertices may remain joined.")

def repair():
    distance_mm = float(opts.get("merge_distance_mm", .001))
    if not math.isfinite(distance_mm) or not 0 <= distance_mm <= .1:
        raise ValueError("merge_distance_mm must be between 0 and 0.1")
    for o in targets():
        activate(o)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bm = bmesh.new()
        try:
            bm.from_mesh(o.data)
            if distance_mm > 0:
                bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=distance_mm/1000)
            if opts.get("fill_holes", False):
                edges = [e for e in bm.edges if e.is_boundary]
                if edges:
                    bmesh.ops.holes_fill(bm, edges=edges, sides=0)
            if bm.faces:
                bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
            bm.to_mesh(o.data)
            o.data.update()
        finally:
            bm.free()
    warnings.append("Repair is approximate. Filling all boundary loops can alter intentional openings.")

def vector_option(name, default, lower, upper):
    val = opts.get(name, default)
    if not isinstance(val, list) or len(val) != 3:
        raise ValueError(name + " must have three numbers")
    v = Vector([float(x) for x in val])
    if any(not math.isfinite(x) or not lower <= x <= upper for x in v):
        raise ValueError(name + " is outside allowed range")
    return v

def cut():
    selected = targets(required=True)
    if len(selected) != 1:
        raise ValueError("Boolean cut requires exactly one selected mesh")
    o = selected[0]
    weld_mesh(o)
    lo, hi = bounds(o)
    span = hi - lo
    center = vector_option("center_pct", [50, 85, 50], -100, 200)
    size = vector_option("size_pct", [30, 20, 100], 1, 200)
    loc = Vector([lo[i] + span[i]*center[i]/100 for i in range(3)])
    dims = Vector([max(span[i]*size[i]/100, 0.00001) for i in range(3)])
    shape = opts.get("shape", "box")
    if shape == "box":
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    elif shape == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=.5, location=loc)
    elif shape == "cylinder":
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=.5, depth=1, location=loc)
    else:
        raise ValueError("Unknown cutter shape")
    cutter = bpy.context.object
    cutter.dimensions = dims
    bpy.context.view_layer.update()
    activate(cutter)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    activate(o)
    mod = o.modifiers.new(name="Memora Boolean Cut", type="BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cutter
    try:
        bpy.ops.object.modifier_apply(modifier=mod.name)
    finally:
        bpy.data.objects.remove(cutter, do_unlink=True)
    if not len(o.data.polygons):
        raise RuntimeError("Cut removed all geometry; choose a smaller cutter")
    warnings.append("Boolean cut may introduce invalid geometry on non-manifold input. Inspect result before use.")

clear_scene()
if op == "demo":
    demo()
    before = inspect()
else:
    import_glb(work / "input.glb")
    before = inspect()
    if op == "separate_loose":
        separate("LOOSE")
    elif op == "separate_material":
        separate("MATERIAL")
    elif op == "delete_objects":
        chosen = targets(required=True)
        if len(chosen) >= len(meshes()):
            raise ValueError("Cannot remove every mesh")
        for obj in chosen:
            bpy.data.objects.remove(obj, do_unlink=True)
    elif op == "repair":
        repair()
    elif op == "boolean_cut":
        cut()
    elif op != "inspect":
        raise ValueError("Unsupported operation")

if op == "inspect":
    shutil.copyfile(work / "input.glb", work / "result.glb")
    after = before
else:
    if not meshes():
        raise RuntimeError("Operation produced no meshes")
    export_glb(work / "result.glb")
    # Inspect the actual re-imported output to keep names consistent for the next job.
    clear_scene()
    import_glb(work / "result.glb")
    after = inspect()
if after["non_manifold_edges"]:
    warnings.append("Output contains non-manifold edges (including boundaries). Not validated for manufacture.")
if op != "inspect":
    warnings.append("Topology may have changed. Recreate or remap previous engraving/gemstone anchors.")
(work / "report.json").write_text(json.dumps({"blender_version": bpy.app.version_string,
    "operation": op, "before": before, "after": after, "warnings": warnings}, indent=2), encoding="utf-8")
