"""Découpe Paybooc-Bold.woff2 en quatre fichiers et affiche leurs plages (cf. README.md).

Usage : python3 src/fonts/split-paybooc.py src/fonts/Paybooc-Bold.woff2 src/fonts
"""

import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

# Un caractère va au PREMIER groupe qui le réclame ; ce qui reste forme `symbols`.
GROUPS = {
    "hangul": [(0x1100, 0x11FF), (0x3130, 0x318F), (0xA960, 0xA97F), (0xAC00, 0xD7FF)],
    "kana": [(0x3000, 0x30FF), (0x31F0, 0x31FF), (0xFF00, 0xFFEF)],
    # Plus les signes isolés que l'interface emploie : Δ € ™ flèches − ⓒ ─ ★ ☆.
    "latin": [
        (0x0000, 0x024F), (0x02BB, 0x02DD), (0x0394, 0x0394), (0x2000, 0x206F),
        (0x20AC, 0x20AC), (0x2122, 0x2122), (0x2190, 0x2199), (0x2212, 0x2212),
        (0x24D2, 0x24D2), (0x2500, 0x2500), (0x2605, 0x2606),
    ],
}


def ranges(codes):
    out = []
    for c in sorted(codes):
        if out and c == out[-1][1] + 1:
            out[-1][1] = c
        else:
            out.append([c, c])
    return ", ".join(f"U+{a:04X}" if a == b else f"U+{a:04X}-{b:04X}" for a, b in out)


def main(source, out_dir):
    left = set(TTFont(source).getBestCmap())
    parts = {}
    for name, spans in GROUPS.items():
        parts[name] = {c for c in left if any(a <= c <= b for a, b in spans)}
        left -= parts[name]
    parts["symbols"] = left
    for name, codes in parts.items():
        opts = subset.Options(flavor="woff2", layout_features=["*"], name_IDs=["*"], notdef_outline=True)
        opts.drop_tables += ["FFTM"]
        font = subset.load_font(source, opts)
        subsetter = subset.Subsetter(opts)
        subsetter.populate(unicodes=codes)
        subsetter.subset(font)
        path = os.path.join(out_dir, f"Paybooc-Bold.{name}.woff2")
        subset.save_font(font, path, opts)
        print(f"{name} : {len(codes)} caractères, {os.path.getsize(path)} octets\n  {ranges(codes)}")


main(*sys.argv[1:3])
