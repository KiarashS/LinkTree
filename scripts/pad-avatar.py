#!/usr/bin/env python3
"""Pad a portrait photo out to a square, so the avatar's circle shows all of it.

    python3 scripts/pad-avatar.py photo.jpg avatar.jpg [TOP:HEIGHT]

TOP:HEIGHT picks the vertical window to keep first — the one this photo ships
with is `7:290`, which starts just above the hair and ends below the tie.  Doing
it here rather than with a separate `convert -crop` keeps the photo to a single
JPEG generation.  Without it the whole height is kept.

`object-fit: cover` fills the square avatar box from whatever it is given, so a
portrait keeps the circle intact and quietly loses its top and bottom instead.
Padding the photo sideways to a square makes cover a no-op and the framing
survives.

The obvious way to pad is ImageMagick's `-virtual-pixel Edge`, which repeats the
frame's edge column outward.  Do not use it on a portrait.  It is seamless only
while the edge pixel is backdrop; the moment the subject's shoulder reaches the
frame, it smears that shoulder sideways as a flat slab with a dead-straight top,
and the circle shows two horizontal bands.

So the padding here is the backdrop alone.  Each padding column takes the
backdrop colour of its own row, read from the photo's edge.  Below the row where
the subject first touches that edge there is no backdrop left anywhere in the
photo to read, so the colour is carried on from the last clean rows, continuing
the gradient gently rather than holding it flat.

The subject then stops short of the rim with backdrop beside it, which is what a
portrait shot wider would have looked like.  Needs ImageMagick on PATH.
"""

import subprocess
import sys

DARK = 120          # mean channel below this is subject, not backdrop
QUALITY = '86'


def read(path):
    """The image as {(x, y): (r, g, b)}, plus its size."""
    out = subprocess.run(['convert', path, '-depth', '8', 'txt:-'],
                         capture_output=True, text=True, check=True).stdout
    px, w, h = {}, 0, 0
    for line in out.splitlines()[1:]:
        xy, rest = line.split(':', 1)
        x, y = (int(v) for v in xy.split(','))
        hexes = rest.split('#')[1].split()[0][:6]
        px[(x, y)] = tuple(int(hexes[i:i + 2], 16) for i in (0, 2, 4))
        w, h = max(w, x + 1), max(h, y + 1)
    return px, w, h


def contact(px, h, col):
    """The first row at which the subject reaches this frame edge."""
    for y in range(h):
        if sum(px[(col, y)]) / 3 < DARK:
            return y
    return h


def plateau(px, col, at):
    """The backdrop colour to carry downward: the median of the last clean
    rows, stopping short of the contact row so the few that are already
    shading into the shoulder cannot drag it dark."""
    rows = [px[(col, y)] for y in range(max(0, at - 9), max(1, at - 2))]
    return tuple(sorted(r[i] for r in rows)[len(rows) // 2] for i in range(3))


def backdrop(px, col, at, plat, y):
    if y < at - 2:
        return px[(col, y)]
    # Past the contact row the gradient is extrapolated.  Over the rows where
    # it is still measurable it is flattening out, so it is continued gently
    # rather than held flat or run on at its earlier slope.
    step = min((y - (at - 3)) * 0.07, 7.0)
    return tuple(min(255, round(v + step)) for v in plat)


def main(src_path, out_path, window):
    px, w, h = read(src_path)
    top, keep = (0, h) if window is None else window
    if top + keep > h:
        sys.exit('%s is only %d rows tall — %d:%d runs past its bottom'
                 % (src_path, h, top, keep))
    if w >= keep:
        sys.exit('%s is %dx%d — already square or wider, nothing to pad' % (src_path, w, keep))

    side = (keep - w) // 2                   # padding columns per edge
    size = w + side * 2
    left, right = contact(px, h, 0), contact(px, h, w - 1)
    pl, pr = plateau(px, 0, left), plateau(px, w - 1, right)

    rows = []
    for y in range(top, top + min(keep, size)):
        bl = backdrop(px, 0, left, pl, y)
        br = backdrop(px, w - 1, right, pr, y)
        rows.append([bl] * side + [px[(x, y)] for x in range(w)] + [br] * side)

    ppm = (b'P6\n%d %d\n255\n' % (size, len(rows))
           + bytes(v for row in rows for p in row for v in p))
    subprocess.run(['convert', 'ppm:-', '-strip', '-quality', QUALITY, out_path],
                   input=ppm, check=True)
    print('%dx%d -> %dx%d; subject meets the frame at rows %d (left) and %d (right), '
          'backdrop carried on from %s and %s' % (w, h, size, len(rows), left, right, pl, pr))


if __name__ == '__main__':
    if len(sys.argv) not in (3, 4):
        sys.exit(__doc__)
    win = None
    if len(sys.argv) == 4:
        try:
            top, keep = (int(v) for v in sys.argv[3].split(':'))
        except ValueError:
            sys.exit('the window must be written TOP:HEIGHT, e.g. 7:290')
        win = (top, keep)
    main(sys.argv[1], sys.argv[2], win)
