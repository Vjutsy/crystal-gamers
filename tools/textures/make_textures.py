"""
Generates the level surface textures (SPEC-0005 / ADR-0004): tileable, hand-painted-looking
watercolour swatches in the game's muted, dusty, earthy palette (see CLAUDE.md, art style).

Everything is made from seeded noise, so the files are reproducible and owe nothing to anyone:
    python3 tools/textures/make_textures.py   -> apps/client/public/textures/*.png

Each texture tiles seamlessly: every noise field is periodic (filtered in the frequency domain).
"""

from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 512
OUT = Path(__file__).resolve().parents[2] / "apps" / "client" / "public" / "textures"


def noise(rng: np.random.Generator, scale: float, size: int = SIZE) -> np.ndarray:
    """Periodic smooth noise in 0..1; `scale` ~ size of the blotches in pixels."""
    white = rng.standard_normal((size, size))
    f = np.fft.fftfreq(size)
    fx, fy = np.meshgrid(f, f)
    r = np.sqrt(fx**2 + fy**2)
    spectrum = np.fft.fft2(white) * np.exp(-((r * scale) ** 2))
    n = np.real(np.fft.ifft2(spectrum))
    return (n - n.min()) / (n.max() - n.min() + 1e-9)


def streaks(rng: np.random.Generator, along: float, across: float) -> np.ndarray:
    """Periodic noise stretched along U (long in x, short in y): wood grain."""
    white = rng.standard_normal((SIZE, SIZE))
    f = np.fft.fftfreq(SIZE)
    fx, fy = np.meshgrid(f, f)
    spectrum = np.fft.fft2(white) * np.exp(-((fx * along) ** 2 + (fy * across) ** 2))
    n = np.real(np.fft.ifft2(spectrum))
    return (n - n.min()) / (n.max() - n.min() + 1e-9)


def fbm(rng: np.random.Generator, scales: list[float], weights: list[float]) -> np.ndarray:
    n = sum(w * noise(rng, s) for s, w in zip(scales, weights))
    return (n - n.min()) / (n.max() - n.min() + 1e-9)


def hex_rgb(h: str) -> np.ndarray:
    h = h.lstrip("#")
    return np.array([int(h[i : i + 2], 16) for i in (0, 2, 4)], dtype=float) / 255


def palette(t: np.ndarray, colors: list[str]) -> np.ndarray:
    """Maps 0..1 to a smooth ramp through the colours."""
    cs = np.array([hex_rgb(c) for c in colors])
    x = np.clip(t, 0, 1) * (len(cs) - 1)
    i = np.clip(np.floor(x).astype(int), 0, len(cs) - 2)
    k = (x - i)[..., None]
    return cs[i] * (1 - k) + cs[i + 1] * k


def watercolour(rng: np.random.Generator, base: np.ndarray, blot: float = 90, strength: float = 0.18) -> np.ndarray:
    """Washes, darker pigment pooling at wash edges, granulation and paper grain."""
    wash = noise(rng, blot)
    # Pigment pools where a wash dries: darken along iso-lines of the wash field.
    bands = np.abs(np.sin(wash * np.pi * 5))
    edges = np.clip(1 - bands * 6, 0, 1) * 0.35
    # No pixel-sized detail: on screen a texture pixel is about a screen pixel, and pixel-sized
    # grain shimmers as the camera glides.
    gran = noise(rng, 5)
    paper = noise(rng, 4) * 0.6 + noise(rng, 9) * 0.4
    shade = 1 - strength * (wash - 0.5) * 2 - edges * strength - (gran - 0.5) * 0.08
    img = base * shade[..., None]
    # Paper shows through a little: lift towards warm paper white.
    paper_col = hex_rgb("#efe6d2")
    img = img * (0.93 + 0.07 * paper[..., None]) + paper_col * 0.04
    return np.clip(img, 0, 1)


def soften(img: np.ndarray, sigma: float = 3.0, contrast: float = 0.5) -> np.ndarray:
    """Calms a texture for the eyes (playtest, 2026-12-01: "textures too sharp, eyes tire").

    Pulls every pixel halfway to the texture's mean colour and blurs it with a periodic
    Gaussian (in Fourier space), so the tile still wraps without a seam.
    """
    mean = img.reshape(-1, img.shape[-1]).mean(axis=0)
    img = mean + (img - mean) * contrast
    fy = np.fft.fftfreq(img.shape[0])[:, None]
    fx = np.fft.fftfreq(img.shape[1])[None, :]
    kernel = np.exp(-2 * (np.pi * sigma) ** 2 * (fx**2 + fy**2))
    out = np.empty_like(img)
    for c in range(img.shape[-1]):
        out[..., c] = np.real(np.fft.ifft2(np.fft.fft2(img[..., c]) * kernel))
    return out


def save(name: str, img: np.ndarray):
    img = soften(img)
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(OUT / f"{name}.png", optimize=True)
    print("wrote", OUT / f"{name}.png")


def rock(rng):
    t = fbm(rng, [120, 40, 12], [0.5, 0.35, 0.15])
    # Strata: soft horizontal bands, wobbling.
    y = np.arange(SIZE)[:, None] / SIZE
    strata = 0.5 + 0.5 * np.sin((y + noise(rng, 60) * 0.08) * np.pi * 2 * 6)
    t = t * 0.75 + strata * 0.25
    base = palette(t, ["#5d5650", "#7a7068", "#948a7c", "#a89c8a"])
    # Lichen speckles, sea-greenish, sparse.
    lichen = (noise(rng, 6) > 0.78).astype(float) * noise(rng, 30)
    base = base * (1 - lichen[..., None] * 0.5) + hex_rgb("#7d8a6a") * lichen[..., None] * 0.5
    return watercolour(rng, base, 110, 0.16)


def sand(rng):
    t = fbm(rng, [100, 25, 3], [0.5, 0.3, 0.2])
    # Wind ripples.
    y = np.arange(SIZE)[:, None] / SIZE
    x = np.arange(SIZE)[None, :] / SIZE
    ripples = 0.5 + 0.5 * np.sin((y * 14 + np.sin(x * np.pi * 2 * 2) * 0.3 + noise(rng, 50) * 0.6) * np.pi * 2)
    t = t * 0.8 + ripples * 0.2
    base = palette(t, ["#b8a37c", "#cbb68e", "#d9c7a0", "#e3d4b0"])
    return watercolour(rng, base, 140, 0.1)


def grass(rng):
    t = fbm(rng, [90, 30, 4], [0.45, 0.35, 0.2])
    base = palette(t, ["#4d5a3c", "#5f6c45", "#73784e", "#8a8a5c"])
    # Short brush strokes of lighter and darker green.
    strokes = noise(rng, 2.5)
    s = np.clip((strokes - 0.62) * 6, 0, 1)
    base = base * (1 - 0.25 * s[..., None]) + hex_rgb("#a39f6a") * 0.25 * s[..., None]
    return watercolour(rng, base, 100, 0.16)


def dirt(rng):
    t = fbm(rng, [110, 30, 5], [0.5, 0.3, 0.2])
    base = palette(t, ["#5e4a38", "#715a43", "#866c50", "#98805f"])
    pebbles = np.clip((noise(rng, 5) - 0.7) * 5, 0, 1)
    base = base * (1 - 0.3 * pebbles[..., None]) + hex_rgb("#b4a487") * 0.3 * pebbles[..., None]
    return watercolour(rng, base, 120, 0.15)


def wood(rng):
    """Planks running along U, with grain and dark gaps."""
    planks = 6
    y = np.arange(SIZE)[:, None].repeat(SIZE, 1) / SIZE
    x = np.arange(SIZE)[None, :].repeat(SIZE, 0) / SIZE
    idx = np.floor(y * planks)
    v = y * planks - idx
    # Each plank its own tone; grain: stretched noise warped along the plank.
    tone = (np.sin(idx * 12.9898) * 43758.5453) % 1
    grain = streaks(rng, 60, 2)
    grain = 0.5 + 0.5 * np.sin((v * 9 + grain * 4 + tone * 3) * np.pi)
    t = 0.45 * tone + 0.4 * grain + 0.15 * noise(rng, 40)
    base = palette(t, ["#5a3e2a", "#6e4c33", "#84603f", "#9a744d"])
    gap = np.clip(1 - np.minimum(v, 1 - v) * planks * 9, 0, 1)
    base = base * (1 - 0.6 * gap[..., None])
    return watercolour(rng, base, 80, 0.12)


def masonry(rng, colors, rows=4, cols=3):
    """Hand-laid stone blocks with wobbly mortar lines."""
    y = np.arange(SIZE)[:, None].repeat(SIZE, 1) / SIZE
    x = np.arange(SIZE)[None, :].repeat(SIZE, 0) / SIZE
    wob = (noise(rng, 30) - 0.5) * 0.04
    yy = (y + wob) * rows
    row = np.floor(yy)
    xx = (x + wob + (row % 2) * (0.5 / cols)) * cols
    col = np.floor(xx)
    fy = yy - row
    fx = xx - col
    mortar = np.clip(1 - np.minimum(np.minimum(fx, 1 - fx) * 14, np.minimum(fy, 1 - fy) * 10), 0, 1)
    tone = (np.sin((row * 7.1 + col * 3.7) * 12.9898) * 43758.5453) % 1
    t = 0.55 * tone + 0.45 * fbm(rng, [50, 10], [0.6, 0.4])
    base = palette(t, colors)
    base = base * (1 - 0.55 * mortar[..., None]) + hex_rgb("#3e3934") * 0.15 * mortar[..., None]
    return watercolour(rng, base, 90, 0.14)


def sea(rng):
    """Deep, dark sea-green water with soft, broad wave bands (laid along U).

    Dark on purpose: a gap in the cliff path must read as a drop at a glance. No thin bright
    crests either: they shimmered as the sea drifted.
    """
    t = fbm(rng, [140, 50, 16], [0.5, 0.35, 0.15])
    base = palette(t, ["#1d343c", "#244049", "#2c4b52", "#36575b"])
    crests = streaks(rng, 50, 7)
    s = np.clip((crests - 0.62) * 3, 0, 1)
    base = base * (1 - 0.25 * s[..., None]) + hex_rgb("#5f8580") * 0.25 * s[..., None]
    return watercolour(rng, base, 120, 0.12)


def main():
    rng = np.random.default_rng(20261201)
    save("rock", rock(rng))
    save("sand", sand(rng))
    save("grass", grass(rng))
    save("dirt", dirt(rng))
    save("wood", wood(rng))
    save("block", masonry(rng, ["#7b7064", "#8d8170", "#a1937e", "#b3a48c"]))
    save("step", masonry(rng, ["#6c6862", "#7d786f", "#8f897d", "#a09a8c"], rows=2, cols=2))
    save("ramp", masonry(rng, ["#76685a", "#887866", "#9a8a74", "#ab9a82"], rows=3, cols=2))
    save("sea", sea(rng))


if __name__ == "__main__":
    main()
