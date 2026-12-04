"""Renders the product shot. The pipeline runs it with: blender -b -P make_shot.py"""
import bpy

SAMPLES = 64
CAMERA_DISTANCE = 2.0
OUTPUT = "//shot_####.png"


def main():
    scene = bpy.context.scene
    scene.cycles.samples = SAMPLES
    scene.render.filepath = OUTPUT
    scene.camera.location.y = -CAMERA_DISTANCE
    bpy.ops.render.render(animation=True)


main()
