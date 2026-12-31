"""Bakes the game's original tileable textures into assets/.
Every texture wraps seamlessly. Run: python3 tools/bake_textures.py  (numpy, scipy, pillow)"""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from numpy.fft import fft2, ifft2, fftfreq
import os
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets')
rng = np.random.default_rng(7)

def norm(a, lo=0.2, hi=99.8):
    l, h = np.percentile(a, [lo, hi]); return np.clip((a - l) / (h - l), 0, 1)
def spectral(n, beta, kmin=1, kmax=1e9):
    kx, ky = np.meshgrid(fftfreq(n) * n, fftfreq(n) * n); k = np.hypot(kx, ky); k[0, 0] = 1
    amp = k ** (-beta / 2) * (k >= kmin) * (k <= kmax); amp[0, 0] = 0
    f = np.real(ifft2(fft2(rng.standard_normal((n, n))) * amp)); return f / f.std()
def warp(a, dx, dy):
    n = a.shape[0]; y, x = np.mgrid[0:n, 0:n].astype(float); x = (x + dx) % n; y = (y + dy) % n
    x0, y0 = x.astype(int) % n, y.astype(int) % n; fx, fy = x - np.floor(x), y - np.floor(y); x1, y1 = (x0+1) % n, (y0+1) % n
    return (a[y0, x0]*(1-fx)+a[y0, x1]*fx)*(1-fy)+(a[y1, x0]*(1-fx)+a[y1, x1]*fx)*fy
def normal_map(h, metres, height_m):
    n = h.shape[0]; s = height_m * n / metres / 2
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * s; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * s
    l = np.sqrt(gx*gx + gy*gy + 1); return -gx / l, -gy / l
def save(name, *ch):
    a = np.stack([np.clip(c, 0, 1) for c in ch], -1); Image.fromarray((a * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, name), optimize=True)

# --- Wind ripples: anisotropic Swift-Hohenberg pattern formation. Gives real ripple
# defects (Y-junctions, terminations) instead of warped sine waves.
n = 1024; waves = 24
kx, ky = np.meshgrid(fftfreq(n) * n, fftfreq(n) * n); k2 = (kx**2 + ky**2) / waves**2
L = 0.32 - (1 - k2)**2 - 1.5 * (ky / waves)**2
dt = 0.35; E = 1 / (1 - dt * np.clip(L, -1e5, .9)); u = 0.1 * rng.standard_normal((n, n))
for _ in range(420):
    u = np.real(ifft2(E * fft2(u + dt * (0.5 * u*u - u**3))))
u = warp(u, 26 * spectral(n, 3.4, 1, 7), 10 * spectral(n, 3.4, 1, 7))
h = norm(u); h = warp(h, -7.0 * (h - .5), 0)            # lean downwind: ripples are asymmetric too
h = h ** 1.25 * (0.72 + 0.28 * norm(spectral(n, 3, 1, 9))) + 0.035 * spectral(n, 1.2, 40)
h = norm(gaussian_filter(h, 1.0, mode='wrap'), .02, 99.98); nx, ny = normal_map(h, 8, 0.055)
save('ripple.png', nx * .5 + .5, ny * .5 + .5, h)

# --- Grains
n = 512; g = gaussian_filter(rng.standard_normal((n, n)), .8, mode='wrap'); g /= g.std()
g2 = gaussian_filter(rng.standard_normal((n, n)), 2.2, mode='wrap'); g2 /= g2.std()
g = g + .6 * g2; gx = np.roll(g, -1, 1) - np.roll(g, 1, 1); gy = np.roll(g, -1, 0) - np.roll(g, 1, 0)
save('grain.png', .5 - gx * .1, .5 - gy * .1, .5 + g * .13)

# --- General purpose noise: R large fbm, G mid fbm, B streaks along x (blown sand)
n = 512; a = spectral(n, 3.0); b = spectral(n, 2.0, 4); s = spectral(n, 1.6, 2)
kx, ky = np.meshgrid(fftfreq(n) * n, fftfreq(n) * n)
st = np.real(ifft2(fft2(rng.standard_normal((n, n))) * np.exp(-(kx / 9)**2 - (ky / 42)**2))); st = warp(st, 0, 9 * spectral(n, 3.4, 1, 5))
save('noise.png', norm(a), norm(b), norm(st))

# --- Rock: cracked, layered stone (normal.xy + height)
n = 1024; pts = rng.random((230, 2)) * n; y, x = np.mgrid[0:n, 0:n].astype(np.float32)
wx, wy = 16 * spectral(n, 3, 2, 60), 16 * spectral(n, 3, 2, 60)
d1 = np.full((n, n), 1e9, np.float32); d2 = d1.copy(); idx = np.zeros((n, n), int)
for i, (px, py) in enumerate(pts):
    dx = np.abs((x + wx - px) % n); dx = np.minimum(dx, n - dx); dy = np.abs((y + wy - py) % n) * 1.5; dy = np.minimum(dy, 1.5*n - dy)
    d = np.hypot(dx, dy); c = d < d1; d2 = np.where(c, d1, np.minimum(d2, d)); d1 = np.where(c, d, d1); idx = np.where(c, i, idx)
crack = np.clip((d2 - d1) / 11, 0, 1) ** .5; facet = rng.random(len(pts))[idx]
h = .5 * crack + .3 * facet * crack + .10 * spectral(n, 2.4, 2) + .02 * spectral(n, 1.0, 50)
h = norm(gaussian_filter(h, .9, mode='wrap')); nx, ny = normal_map(h, 8, .5); save('rock.png', nx * .5 + .5, ny * .5 + .5, h)

# --- Dust puffs, 2x2 atlas: RG = pseudo normal, B = density
m = 256; tiles = []
for _ in range(4):
    f = spectral(m, 2.6, 2); f = warp(f, 9 * spectral(m, 3, 1), 9 * spectral(m, 3, 1)); f = norm(f)
    y, x = np.mgrid[-1:1:m*1j, -1:1:m*1j]; r = np.hypot(x, y) + .20 * spectral(m, 3.2, 1, 12) * .5
    body = np.clip(1 - r / .82, 0, 1); dens = np.clip(body * 1.9 - (1 - f) * .85, 0, 1); dens = dens * np.clip((.98 - np.hypot(x, y)) / .2, 0, 1); dens = gaussian_filter(dens, 1.6)
    hh = gaussian_filter(np.sqrt(np.clip(1 - (r/.95)**2, 0, 1)) * 60 + 34 * f * body, 2.5); gy, gx = np.gradient(hh); l = np.sqrt(gx*gx + gy*gy + 1)
    tiles.append(np.stack([-gx / l * .5 + .5, gy / l * .5 + .5, dens], -1))
t = np.vstack([np.hstack(tiles[:2]), np.hstack(tiles[2:])]); save('puff.png', t[..., 0], t[..., 1], t[..., 2])
