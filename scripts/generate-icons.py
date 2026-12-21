#!/usr/bin/env python3
"""VOXLAB — Reproducible Windows App & System Tray Icon Generator.

Rasterizes the canonical pure-SVG brand sources in `src-tauri/icons/`:
  - `voxlab-app-icon.svg` -> `icon.png` (256x256), `128x128@2x.png` (256x256),
                             `128x128.png`, `32x32.png`, `icon.ico` (16..256)
  - `voxlab-tray.svg`     -> `tray-16.png` (16x16), `tray-32.png` (32x32),
                             `tray.ico` (16..48)

Supported SVG rasterizers (auto-detected in order):
  1. Native `librsvg-2` + `libcairo` shared libraries via ctypes (Linux/macOS)
  2. `rsvg-convert` CLI (librsvg2-bin / Homebrew / MSYS2)
  3. `resvg` CLI (cargo install resvg)
  4. `cairosvg` Python package (pip install cairosvg)
  5. `inkscape` CLI

Usage:
  npm run icons:generate
  # or directly:
  python3 scripts/generate-icons.py
"""

from __future__ import annotations

import ctypes
import ctypes.util
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    print(
        "[voxlab-icons] Pillow is required to pack PNG/ICO assets: pip install pillow",
        file=sys.stderr,
    )
    sys.exit(1)

REPO_ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = REPO_ROOT / "src-tauri" / "icons"
APP_SVG = ICONS_DIR / "voxlab-app-icon.svg"
TRAY_SVG = ICONS_DIR / "voxlab-tray.svg"


class _RsvgRectangle(ctypes.Structure):
    _fields_ = [
        ("x", ctypes.c_double),
        ("y", ctypes.c_double),
        ("width", ctypes.c_double),
        ("height", ctypes.c_double),
    ]


def _render_via_ctypes_rsvg(svg_path: Path, png_path: Path, size: int) -> bool:
    cairo_name = ctypes.util.find_library("cairo")
    rsvg_name = ctypes.util.find_library("rsvg-2")
    if not cairo_name or not rsvg_name:
        return False

    cairo = ctypes.CDLL(cairo_name)
    rsvg = ctypes.CDLL(rsvg_name)

    rsvg.rsvg_handle_new_from_file.argtypes = [ctypes.c_char_p, ctypes.c_void_p]
    rsvg.rsvg_handle_new_from_file.restype = ctypes.c_void_p
    rsvg.rsvg_handle_render_document.argtypes = [
        ctypes.c_void_p,
        ctypes.c_void_p,
        ctypes.POINTER(_RsvgRectangle),
        ctypes.c_void_p,
    ]
    rsvg.rsvg_handle_render_document.restype = ctypes.c_bool

    cairo.cairo_image_surface_create.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int]
    cairo.cairo_image_surface_create.restype = ctypes.c_void_p
    cairo.cairo_create.argtypes = [ctypes.c_void_p]
    cairo.cairo_create.restype = ctypes.c_void_p
    cairo.cairo_surface_write_to_png.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
    cairo.cairo_surface_write_to_png.restype = ctypes.c_int
    cairo.cairo_destroy.argtypes = [ctypes.c_void_p]
    cairo.cairo_surface_destroy.argtypes = [ctypes.c_void_p]

    handle = rsvg.rsvg_handle_new_from_file(str(svg_path).encode("utf-8"), None)
    if not handle:
        return False

    surface = cairo.cairo_image_surface_create(0, size, size)  # CAIRO_FORMAT_ARGB32 = 0
    ctx = cairo.cairo_create(surface)
    rect = _RsvgRectangle(0.0, 0.0, float(size), float(size))
    ok = bool(rsvg.rsvg_handle_render_document(handle, ctx, ctypes.byref(rect), None))
    status = cairo.cairo_surface_write_to_png(surface, str(png_path).encode("utf-8"))
    cairo.cairo_destroy(ctx)
    cairo.cairo_surface_destroy(surface)
    return ok and status == 0


def render_svg_to_png(svg_path: Path, out_png: Path, size: int) -> None:
    """Rasterize `svg_path` cleanly at `size x size` pixels (RGBA PNG)."""
    if _render_via_ctypes_rsvg(svg_path, out_png, size):
        return

    if shutil.which("rsvg-convert"):
        subprocess.run(
            ["rsvg-convert", "-w", str(size), "-h", str(size), "-o", str(out_png), str(svg_path)],
            check=True,
        )
        return

    if shutil.which("resvg"):
        subprocess.run(
            ["resvg", "-w", str(size), "-h", str(size), str(svg_path), str(out_png)],
            check=True,
        )
        return

    try:
        import cairosvg  # type: ignore

        cairosvg.svg2png(
            url=str(svg_path),
            write_to=str(out_png),
            output_width=size,
            output_height=size,
        )
        return
    except ImportError:
        pass

    if shutil.which("inkscape"):
        subprocess.run(
            [
                "inkscape",
                str(svg_path),
                "--export-type=png",
                f"--export-filename={out_png}",
                f"--export-width={size}",
                f"--export-height={size}",
            ],
            check=True,
        )
        return

    raise RuntimeError(
        "No SVG rasterizer found. Install `resvg` (cargo install resvg), "
        "`librsvg2-bin` (rsvg-convert), or `cairosvg` (pip install cairosvg)."
    )


def save_supersampled(master_rgba: Image.Image, target: Path, size: int) -> Image.Image:
    resized = master_rgba.resize((size, size), Image.Resampling.LANCZOS)
    resized.save(target, format="PNG", optimize=True)
    return resized


def main() -> int:
    for src in (APP_SVG, TRAY_SVG):
        if not src.exists():
            print(f"[voxlab-icons] Missing source SVG: {src}", file=sys.stderr)
            return 1

    with tempfile.TemporaryDirectory(prefix="voxlab-icons-") as tmpdir:
        tmp = Path(tmpdir)
        app_master_png = tmp / "app-1024.png"
        tray_master_png = tmp / "tray-512.png"

        # Render oversampled masters for ultra-crisp Lanczos anti-aliasing at every size
        render_svg_to_png(APP_SVG, app_master_png, 1024)
        render_svg_to_png(TRAY_SVG, tray_master_png, 512)

        app_master = Image.open(app_master_png).convert("RGBA")
        tray_master = Image.open(tray_master_png).convert("RGBA")

        # 1. Windows App & Tauri bundle PNGs (champagne gold on rounded obsidian #0B0D12)
        save_supersampled(app_master, ICONS_DIR / "icon.png", 256)
        save_supersampled(app_master, ICONS_DIR / "128x128@2x.png", 256)
        save_supersampled(app_master, ICONS_DIR / "128x128.png", 128)
        save_supersampled(app_master, ICONS_DIR / "32x32.png", 32)

        # Multi-resolution Windows app .ico (16 -> 256 px)
        app_master.save(
            ICONS_DIR / "icon.ico",
            format="ICO",
            sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
        )

        # 2. Windows System Tray icons (high-contrast backgroundless V mark)
        save_supersampled(tray_master, ICONS_DIR / "tray-32.png", 32)
        save_supersampled(tray_master, ICONS_DIR / "tray-16.png", 16)
        tray_master.save(
            ICONS_DIR / "tray.ico",
            format="ICO",
            sizes=[(16, 16), (24, 24), (32, 32), (48, 48)],
        )

    print("[voxlab-icons] Generated Windows app & System Tray icons in src-tauri/icons/:")
    for name in (
        "icon.png",
        "128x128@2x.png",
        "128x128.png",
        "32x32.png",
        "icon.ico",
        "tray-32.png",
        "tray-16.png",
        "tray.ico",
    ):
        p = ICONS_DIR / name
        print(f"  - {name:16s} ({p.stat().st_size:,} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
