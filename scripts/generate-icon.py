#!/usr/bin/env python3
"""Generate the QuillDesk PNG icon without external dependencies."""

import math
import os
import struct
import zlib

SIZE = 256
OUT = os.path.join(os.path.dirname(os.path.dirname(__file__)), "build", "icon.png")


def rounded_rect(x, y, radius=52):
    for cx, cy in ((radius, radius), (SIZE - radius, radius),
                   (radius, SIZE - radius), (SIZE - radius, SIZE - radius)):
        if ((x < radius and cx == radius or x > SIZE - radius and cx == SIZE - radius)
                and (y < radius and cy == radius or y > SIZE - radius and cy == SIZE - radius)):
            if math.hypot(x - cx, y - cy) > radius:
                return False
    return 0 <= x < SIZE and 0 <= y < SIZE


def distance_to_segment(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def point_in_poly(x, y, points):
    inside = False
    j = len(points) - 1
    for i in range(len(points)):
        xi, yi = points[i]
        xj, yj = points[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


FEATHER = [(163, 62), (190, 42), (212, 44), (214, 70), (192, 95), (168, 108), (154, 88)]
NIB = [(52, 200), (84, 168), (101, 185), (66, 206)]


def pixel(x, y):
    if not rounded_rect(x, y):
        return (0, 0, 0, 0)

    t = (x + y) / (2 * SIZE)
    r = int(79 + t * 40)
    g = int(70 + t * 44)
    b = int(229 + t * 20)
    color = (r, g, b, 255)

    if distance_to_segment(x, y, 72, 188, 178, 82) < 9:
        color = (255, 255, 255, 255)
    if point_in_poly(x, y, FEATHER):
        color = (255, 255, 255, 255)
    if point_in_poly(x, y, NIB):
        color = (255, 255, 255, 255)
    if distance_to_segment(x, y, 178, 82, 206, 54) < 5:
        color = (255, 255, 255, 255)
    return color


def main():
    raw = bytearray()
    for y in range(SIZE):
        raw.append(0)
        for x in range(SIZE):
            raw.extend(pixel(x, y))

    def chunk(kind, data):
        return (struct.pack(">I", len(data)) + kind + data
                + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF))

    header = struct.pack(">IIBBBBB", SIZE, SIZE, 8, 6, 0, 0, 0)
    png = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", header)
           + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
           + chunk(b"IEND", b""))

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "wb") as handle:
        handle.write(png)
    print(f"Wrote {OUT} ({len(png)} bytes)")


if __name__ == "__main__":
    main()
