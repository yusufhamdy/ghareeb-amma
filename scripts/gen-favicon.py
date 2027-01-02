#!/usr/bin/env python3
"""Writes public/favicon.svg: the tile of the site's logo (public/logo-night.svg), the letter ghain with a gold star
for its dot, on navy. One identity everywhere: no dark variant.

    python scripts/gen-favicon.py

Then run scripts/gen-icons.mjs, which renders every icon PNG and favicon.ico from public/favicon.svg.
"""
import os
import re

PUBLIC = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public"))
NAVY, GLOW, TEAL = "#1F2B58", "#4A67B8", "#1B6670"
TILE = '<rect width="100" height="100" rx="24" %s/>'


def glow(name, x, y, r, color, opacity):
    return (
        '<radialGradient id="%s" gradientUnits="userSpaceOnUse" cx="%d" cy="%d" r="%d"><stop offset="0" stop-color="%s" '
        'stop-opacity="%s"/><stop offset="1" stop-color="%s" stop-opacity="0"/></radialGradient>'
        % (name, x, y, r, color, opacity, color)
    )


def main():
    with open(os.path.join(PUBLIC, "logo-night.svg"), encoding="utf-8") as f:
        tile = re.search(r'<svg x="[\d.]+" width="38" height="38" viewBox="0 0 100 100">(.*?)</svg>', f.read()).group(1)
    letter, star = re.findall(r"<path .*?/>", tile)
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><defs>'
        + glow("g1", 92, 0, 85, GLOW, "0.75") + glow("g2", 0, 100, 70, TEAL, "0.6") + "</defs>"
        + TILE % ('fill="%s"' % NAVY) + TILE % 'fill="url(#g1)"' + TILE % 'fill="url(#g2)"'
        + letter.replace("<path ", '<path class="f" ') + star + "</svg>\n"
    )
    with open(os.path.join(PUBLIC, "favicon.svg"), "w", encoding="utf-8", newline="\n") as f:
        f.write(svg)
    print("wrote favicon.svg", len(svg), "bytes")


if __name__ == "__main__":
    main()
