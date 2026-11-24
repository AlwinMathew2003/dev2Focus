#!/usr/bin/env python3
"""Build the break-overlay dog sprite sheets from the generated artwork.

The source PNGs are AI-generated "sprite sheet" illustrations with a baked-in
checkerboard. This script removes that checkerboard, finds every dog (the grid
is not regular, and the first run row has five dogs instead of four), aligns
the frames by the red collar and the ground line, and writes uniform sheets.

Usage:
    python3 electron/scripts/build-dog-sprites.py

Requires Pillow and numpy.
"""

from __future__ import annotations

import os
import sys
import tempfile

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.normpath(os.path.join(HERE, "..", "assets"))
PREVIEW_DIR = os.environ.get("DOG_SPRITE_PREVIEW_DIR") or os.path.join(
    tempfile.gettempdir(), "dog-sprites"
)


# ---------------------------------------------------------------------------
# Background removal
# ---------------------------------------------------------------------------


def _background_candidates(rgb: np.ndarray) -> np.ndarray:
    """Neutral, reasonably bright pixels: the checkerboard tones."""
    a = rgb.astype(np.int16)
    mx = a.max(2)
    mn = a.min(2)
    return ((mx - mn) <= 16) & (mx >= 78)


def _flood_from_border(candidate: np.ndarray) -> np.ndarray:
    """Keep only candidate pixels connected to the image border."""
    h, w = candidate.shape
    out = np.zeros_like(candidate, dtype=bool)
    stack: list[tuple[int, int]] = []

    def push(y: int, x: int) -> None:
        if candidate[y, x] and not out[y, x]:
            out[y, x] = True
            stack.append((y, x))

    for x in range(w):
        push(0, x)
        push(h - 1, x)
    for y in range(h):
        push(y, 0)
        push(y, w - 1)

    while stack:
        y, x = stack.pop()
        if y > 0:
            push(y - 1, x)
        if y + 1 < h:
            push(y + 1, x)
        if x > 0:
            push(y, x - 1)
        if x + 1 < w:
            push(y, x + 1)

    return out


def foreground_mask(path: str) -> tuple[np.ndarray, np.ndarray]:
    rgb = np.array(Image.open(path).convert("RGB"))
    bg = _flood_from_border(_background_candidates(rgb))
    fg = ~bg

    # Remove the light anti-aliased fringe left where the dog meets the
    # checkerboard, then feather the edge back for clean downscaling.
    fg = np.array(Image.fromarray((fg * 255).astype(np.uint8), "L").filter(ImageFilter.MinFilter(3))) > 127
    fg = np.array(Image.fromarray((fg * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(0.6))) > 110
    return rgb, fg


# ---------------------------------------------------------------------------
# Frame detection
# ---------------------------------------------------------------------------


def _bands(projection: np.ndarray, min_count: int, min_gap: int) -> list[tuple[int, int]]:
    occupied = projection >= min_count
    out: list[tuple[int, int]] = []
    start: int | None = None
    gap = 0
    for i, on in enumerate(occupied):
        if on:
            if start is None:
                start = i
            gap = 0
        elif start is not None:
            gap += 1
            if gap >= min_gap:
                out.append((start, i - gap))
                start = None
                gap = 0
    if start is not None:
        out.append((start, len(occupied) - 1))
    return out


def _split_wide_band(projection: np.ndarray, band: tuple[int, int], typical: int) -> list[tuple[int, int]]:
    """Two dogs sometimes touch, leaving no empty column between them."""
    x0, x1 = band
    if x1 - x0 + 1 < typical * 1.6:
        return [band]
    lo = x0 + int((x1 - x0 + 1) * 0.30)
    hi = x0 + int((x1 - x0 + 1) * 0.70)
    split = lo + int(np.argmin(projection[lo:hi + 1]))
    return _split_wide_band(projection, (x0, split), typical) + _split_wide_band(
        projection, (split + 1, x1), typical
    )


def detect_frames(path: str) -> tuple[np.ndarray, np.ndarray, list[tuple[int, int, int, int]]]:
    rgb, fg = foreground_mask(path)
    rows = _bands(fg.sum(1), min_count=3, min_gap=10)
    frames: list[tuple[int, int, int, int]] = []

    for y0, y1 in rows:
        sub = fg[y0:y1 + 1]
        cols = _bands(sub.sum(0), min_count=2, min_gap=12)
        typical = int(np.median([x1 - x0 + 1 for x0, x1 in cols]))
        for col in cols:
            for x0, x1 in _split_wide_band(sub.sum(0), col, typical):
                frames.append((x0, y0, x1, y1))

    return rgb, fg, frames


# ---------------------------------------------------------------------------
# Per-frame measurements
# ---------------------------------------------------------------------------


def _main_component(mask: np.ndarray) -> np.ndarray:
    """Mask containing only the largest connected blob (drops motion lines)."""
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    best_pts: list[tuple[int, int]] = []
    for sy in range(h):
        for sx in range(w):
            if not mask[sy, sx] or seen[sy, sx]:
                continue
            stack = [(sy, sx)]
            seen[sy, sx] = True
            pts: list[tuple[int, int]] = []
            while stack:
                y, x = stack.pop()
                pts.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
            if len(pts) > len(best_pts):
                best_pts = pts
    out = np.zeros_like(mask, dtype=bool)
    for y, x in best_pts:
        out[y, x] = True
    return out


def measure(rgb: np.ndarray, fg: np.ndarray, box: tuple[int, int, int, int]) -> dict:
    x0, y0, x1, y1 = box
    crop = rgb[y0:y1 + 1, x0:x1 + 1]
    alpha = fg[y0:y1 + 1, x0:x1 + 1]
    main = _main_component(alpha)

    ys, xs = np.where(main)
    mx0, my0, mx1, my1 = xs.min(), ys.min(), xs.max(), ys.max()
    head = main[my0:my0 + max(4, int((my1 - my0 + 1) * 0.30))]
    hys, hxs = np.where(head)
    head_width = int(hxs.max() - hxs.min() + 1) if len(hxs) else 1

    # Red collar: strong red, low green/blue. Restrict to rows that contain a
    # meaningful run of red so stray reddish outline pixels do not skew it.
    r = crop[:, :, 0].astype(np.int16)
    g = crop[:, :, 1].astype(np.int16)
    b = crop[:, :, 2].astype(np.int16)
    red = (r > 160) & (g < 115) & (b < 95) & ((r - g) > 70) & alpha
    row_counts = red.sum(1)
    rows_ok = row_counts >= max(8, row_counts.max() * 0.25)
    red = red & rows_ok[:, None]
    rys, rxs = np.where(red)
    if len(rxs):
        collar_x, collar_y = float(rxs.mean()), float(rys.mean())
    else:
        collar_x, collar_y = (mx0 + mx1) / 2, (my0 + my1) / 2

    return {
        "crop": crop,
        "alpha": alpha,
        "main": main,
        "collar": (collar_x, collar_y),
        "head_width": head_width,
        "bbox": (mx0, my0, mx1, my1),
    }


# ---------------------------------------------------------------------------
# Sheet composition
# ---------------------------------------------------------------------------


def render_frame(metrics: dict, scale: float, cell: int, collar_x: float, baseline: int) -> Image.Image:
    crop = metrics["crop"]
    alpha = (metrics["alpha"] * 255).astype(np.uint8)
    rgba = Image.fromarray(np.dstack([crop, alpha]), "RGBA")

    new_w = max(1, round(rgba.width * scale))
    new_h = max(1, round(rgba.height * scale))
    rgba = rgba.resize((new_w, new_h), Image.LANCZOS)

    # Bottom of the (main) dog relative to the crop, then scaled.
    my1 = metrics["bbox"][3]
    bottom = round(my1 * scale)
    # Left edge of the crop maps to the scaled crop origin; collar_x is in crop
    # coordinates, so the paste offset keeps the collar and the feet fixed.
    left = round(collar_x - metrics["collar"][0] * scale)
    top = baseline - bottom

    canvas = Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
    canvas.alpha_composite(rgba, (left, top))
    return canvas


def build_sheet(
    frames: list[dict],
    order: list[int],
    cols: int,
    cell: int,
    scale_fn,
    collar_x: float,
    baseline: int,
) -> Image.Image:
    rows = (len(order) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * cell, rows * cell), (0, 0, 0, 0))
    for i, idx in enumerate(order):
        frame = render_frame(frames[idx], scale_fn(frames[idx]), cell, collar_x, baseline)
        x = (i % cols) * cell
        y = (i // cols) * cell
        sheet.alpha_composite(frame, (x, y))
    return sheet


def preview_gif(frames: list[Image.Image], path: str, ms: int = 80) -> None:
    if not frames:
        return
    frames[0].save(
        path,
        save_all=True,
        append_images=frames[1:],
        duration=ms,
        loop=0,
        disposal=2,
        transparency=0,
    )


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def main() -> int:
    os.makedirs(PREVIEW_DIR, exist_ok=True)

    wag_rgb, wag_fg, wag_boxes = detect_frames(os.path.join(ASSETS, "dog-wagging-tail.png"))
    run_rgb, run_fg, run_boxes = detect_frames(os.path.join(ASSETS, "dog-running.png"))
    wag = [measure(wag_rgb, wag_fg, b) for b in wag_boxes]
    run = [measure(run_rgb, run_fg, b) for b in run_boxes]

    print(f"wag frames: {len(wag)}  run frames: {len(run)}")

    # Row 1 is one clean sweep of the tail (down -> up); play it as a
    # ping-pong loop so the tail swings both ways without a jump.
    wag_order = [0, 1, 2, 3, 4, 3, 2, 1]
    wag_sheet = build_sheet(
        wag,
        wag_order,
        cols=4,
        cell=288,
        scale_fn=lambda f: 136.0 / f["head_width"],
        collar_x=196,
        baseline=280,
    )
    wag_path = os.path.join(ASSETS, "dog-wagging-tail-sprite-sheet.png")
    wag_sheet.save(wag_path, optimize=True)
    print("wrote", wag_path, wag_sheet.size)

    # The first two run-sheet poses are sitting. The overlay already has a
    # dedicated sitting/wagging sheet, so start the run sheet at the crouch.
    run_order = list(range(2, len(run)))
    head_ref = float(np.median([f["head_width"] for f in wag]))
    run_head = float(np.median([run[i]["head_width"] for i in (0, 1)]))
    run_scale = head_ref / run_head
    run_sheet = build_sheet(
        run,
        run_order,
        cols=5,
        cell=360,
        scale_fn=lambda _f: run_scale,
        collar_x=250,
        baseline=350,
    )
    run_path = os.path.join(ASSETS, "dog-run-sprite-sheet.png")
    run_sheet.save(run_path, optimize=True)
    print("wrote", run_path, run_sheet.size, f"scale={run_scale:.3f}")

    # Preview: wag, then crouch/leap/run.
    wag_frames = [
        render_frame(wag[i], 136.0 / wag[i]["head_width"], 288, 196, 280) for i in wag_order
    ]
    run_frames = [render_frame(run[i], run_scale, 360, 250, 350) for i in run_order]
    preview_gif(wag_frames, os.path.join(PREVIEW_DIR, "dog-wag-preview.gif"), 70)
    preview_gif(run_frames, os.path.join(PREVIEW_DIR, "dog-run-preview.gif"), 65)
    preview_gif(wag_frames + run_frames, os.path.join(PREVIEW_DIR, "dog-sequence-preview.gif"), 70)
    print("previews written to", PREVIEW_DIR)

    # Sanity check: no frame should touch the cell edge.
    for label, sheet, cols, cell, count in (
        ("wag", wag_sheet, 4, 288, len(wag_order)),
        ("run", run_sheet, 5, 360, len(run_order)),
    ):
        a = np.array(sheet)[:, :, 3]
        rows = (count + cols - 1) // cols
        for i in range(count):
            x = (i % cols) * cell
            y = (i // cols) * cell
            cell_a = a[y:y + cell, x:x + cell]
            ys, xs = np.where(cell_a > 10)
            if not len(xs):
                print(f"  WARNING {label}[{i}] empty")
                continue
            if xs.min() == 0 or ys.min() == 0 or xs.max() == cell - 1 or ys.max() == cell - 1:
                print(f"  WARNING {label}[{i}] touches cell edge")
    return 0


if __name__ == "__main__":
    sys.exit(main())
