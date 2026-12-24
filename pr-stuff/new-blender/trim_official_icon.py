import os
import numpy as np
import bpy

SRC = r"d:\Projects\Website\pixacity-website-1\src\assets\images\logo_transparent.png"
OUT = r"d:\Projects\Website\pixacity-website-1\pr-stuff\new-blender\logo_icon_official.png"

img = bpy.data.images.load(SRC)
img.colorspace_settings.name = 'Non-Color'
w, h = img.size
arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
# Flip to top-down for clean bbox calculation
arr_td = arr[::-1, :, :]
alpha = arr_td[:, :, 3]
ys, xs = np.where(alpha > 0.04)
pad = 10
y0 = max(0, int(ys.min()) - pad)
y1 = min(h, int(ys.max()) + 1 + pad)
x0 = max(0, int(xs.min()) - pad)
x1 = min(w, int(xs.max()) + 1 + pad)
trimmed = arr_td[y0:y1, x0:x1, :]
th, tw = trimmed.shape[:2]

out_img = bpy.data.images.new("OfficialIconTrimmed", width=tw, height=th, alpha=True)
out_img.colorspace_settings.name = 'Non-Color'
out_img.pixels.foreach_set(trimmed[::-1, :, :].ravel())
out_img.filepath_raw = OUT
out_img.file_format = 'PNG'
out_img.save()
print(f"SAVED_OFFICIAL_ICON: {tw}x{th} -> {OUT}")
