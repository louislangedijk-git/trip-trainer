"""Draws the app icon (speech bubble on teal) as PNGs with the standard library only."""
import zlib, struct, pathlib, math
OUT = pathlib.Path(__file__).resolve().parent.parent / "icons"
def png(size, path):
    bg, fg, dot = (19, 133, 122), (245, 247, 249), (19, 133, 122)
    rows = []
    cx, cy, rx, ry = size * 0.5, size * 0.46, size * 0.30, size * 0.24
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            c = bg
            if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1: c = fg
            # tail
            tx, ty = x - size * 0.34, y - size * 0.62
            if 0 <= ty <= size * 0.14 and 0 <= tx <= size * 0.12 - ty * 0.85: c = fg
            for k in (-1, 0, 1):
                if math.hypot(x - (cx + k * size * 0.11), y - cy) <= size * 0.035: c = dot
            row += bytes(c)
        rows.append(bytes(row))
    raw = zlib.compress(b"".join(rows), 9)
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + chunk(b"IDAT", raw) + chunk(b"IEND", b"")
    path.write_bytes(data)
for s in (180, 192, 512): png(s, OUT / f"icon-{s}.png")
print("icons ok")
