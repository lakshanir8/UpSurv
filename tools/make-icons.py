#!/usr/bin/env python3
"""Generate the UpSurv brand assets (free tooling: Pillow only).
Outputs into page/assets (served by the worker) and docs/ (README + GitHub social preview)."""
import pathlib, io
from PIL import Image, ImageDraw, ImageFont, ImageFilter

root = pathlib.Path(__file__).resolve().parent.parent
A = root / 'page' / 'assets'; D = root / 'docs'
A.mkdir(parents=True, exist_ok=True); D.mkdir(exist_ok=True)
INK = (22, 20, 15); GREEN = (18, 183, 106); ORANGE = (249, 115, 22); CREAM = (247, 243, 234)
S = 4  # supersample

PULSE = [(150, 560), (330, 560), (410, 360), (530, 730), (620, 470), (680, 560), (770, 560)]
DOT = (830, 560)

def mark(size, bg=True, scale=1.0, bgcolor=INK, rounded=True, line=GREEN, dot=ORANGE):
    n = size * S
    im = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if bg:
        r = int(n * 0.22) if rounded else 0
        d.rounded_rectangle((0, 0, n - 1, n - 1), radius=r, fill=bgcolor + (255,))
    k = n / 1024 * scale
    off = (n - 1024 * k) / 2
    pts = [(off + x * k, off + y * k) for x, y in PULSE]
    w = int(58 * k)
    d.line(pts, fill=line + (255,), width=w, joint='curve')
    for p in (pts[0], pts[-1]):
        d.ellipse((p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2), fill=line + (255,))
    cx, cy = off + DOT[0] * k, off + DOT[1] * k
    ro = 74 * k
    ring = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    ImageDraw.Draw(ring).ellipse((cx - ro, cy - ro, cx + ro, cy + ro), outline=dot + (110,), width=int(14 * k))
    im.alpha_composite(ring)
    ri = 44 * k
    d.ellipse((cx - ri, cy - ri, cx + ri, cy + ri), fill=dot + (255,))
    return im.resize((size, size), Image.LANCZOS)

def save(im, path): im.save(path, optimize=True); print('wrote', path.relative_to(root))

# app / favicon set
for s in (16, 32, 48, 96, 192, 512):
    save(mark(s), A / f'icon-{s}.png')
save(mark(180, rounded=False), A / 'apple-touch-icon.png')       # iOS rounds it itself
save(mark(512, rounded=False, scale=0.62), A / 'icon-maskable-512.png')  # safe zone for Android masks
save(mark(192, rounded=False, scale=0.62), A / 'icon-maskable-192.png')
ico = [mark(s) for s in (16, 32, 48)]
ico[2].save(A / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)], append_images=ico[:2]); print('wrote page/assets/favicon.ico')

# vector logo
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="512" height="512" role="img" aria-label="UpSurv">
<rect width="1024" height="1024" rx="225" fill="rgb{INK}"/>
<polyline points="{' '.join(f'{x},{y}' for x, y in PULSE)}" fill="none" stroke="rgb{GREEN}" stroke-width="58" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="{DOT[0]}" cy="{DOT[1]}" r="67" fill="none" stroke="rgb{ORANGE}" stroke-opacity=".43" stroke-width="14"/>
<circle cx="{DOT[0]}" cy="{DOT[1]}" r="44" fill="rgb{ORANGE}"/>
</svg>
'''
(A / 'icon.svg').write_text(svg); print('wrote page/assets/icon.svg')
(D / 'logo.svg').write_text(svg)

def font(size, bold=True):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'):
        if pathlib.Path(p).exists(): return ImageFont.truetype(p, size)
    return ImageFont.load_default()

def card(w, h, path, dark=True):
    bg = INK if dark else CREAM; fg = CREAM if dark else INK
    im = Image.new('RGB', (w, h), bg)
    glow = Image.new('RGB', (w, h), bg)
    g = ImageDraw.Draw(glow)
    g.ellipse((w * 0.55, -h * 0.5, w * 1.15, h * 0.6), fill=(58, 29, 5) if dark else (253, 227, 196))
    g.ellipse((-w * 0.15, -h * 0.55, w * 0.4, h * 0.45), fill=(11, 29, 68) if dark else (207, 224, 255))
    glow = glow.filter(ImageFilter.GaussianBlur(h * 0.18))
    im = glow
    m = mark(int(h * 0.36))
    im.paste(m, (int(w * 0.08), int(h * 0.2)), m)
    d = ImageDraw.Draw(im)
    d.text((int(w * 0.08), int(h * 0.60)), 'UpSurv', font=font(int(h * 0.17)), fill=fg)
    sub = (140, 137, 126) if dark else (119, 113, 95)
    d.text((int(w * 0.08), int(h * 0.80)), 'Self-hosted uptime status page on Cloudflare Workers', font=font(int(h * 0.05), False), fill=sub)
    # fake status bars along the bottom
    import random; r = random.Random(7)
    bw = w * 0.84 / 60
    for i in range(60):
        c = GREEN if r.random() > 0.06 else (245, 182, 23)
        x = w * 0.08 + i * bw
        d.rounded_rectangle((x, h * 0.91, x + bw * 0.7, h * 0.95), radius=int(bw * 0.2), fill=c)
    im.save(path, optimize=True); print('wrote', path.relative_to(root))

card(1200, 630, A / 'og-card.png')
card(1280, 640, D / 'social-preview.png')
# README banner
card(1200, 420, D / 'banner.png')
