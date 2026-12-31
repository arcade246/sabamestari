"""Tekee tähtifontin (kokonainen tähti U+2605 ja puoliksi täynnä oleva U+2BEA, jonka oikea puoli on himmeä) ja vaihtaa sen index.html:n @font-face-sääntöön.
Käyttö projektin juuressa: python tools/stars.py"""
import base64, math, re, struct

EM, R, WIDE, CX, CY = 1000, 440, 880, 440, 290
INNER, LINE = 0.42, 58  # sakaroiden syvyys ja puolikkaan ääriviivan paksuus


def star(scale=1.0):
    out = []
    for k in range(10):  # ylhäältä myötäpäivään
        r, a = (R if k % 2 == 0 else R * INNER) * scale, math.pi / 2 - k * math.pi / 5
        out.append((CX + r * math.cos(a), CY + r * math.sin(a)))
    return out


full = star()
(ax, ay), (bx, by) = full[0], full[1]
edge = abs((bx - ax) * (CY - ay) - (by - ay) * (CX - ax)) / math.hypot(bx - ax, by - ay)  # keskipisteestä sivuun
hole = star((edge - LINE) / edge)[:6][::-1]  # oikea puoli, vastapäivään = reikä


def glyph(contours):
    pts = [(round(x), round(y)) for c in contours for x, y in c]
    ends, n = [], 0
    for c in contours:
        n += len(c); ends.append(n - 1)
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    data = struct.pack('>hhhhh', len(contours), min(xs), min(ys), max(xs), max(ys)) + struct.pack(f'>{len(ends)}H', *ends) + struct.pack('>H', 0) + b'\x01' * len(pts)
    for axis in (0, 1):
        was = 0
        for p in pts:
            data += struct.pack('>h', p[axis] - was); was = p[axis]
    return data + b'\0' * (-len(data) % 4), (min(xs), min(ys), max(xs), max(ys))


box = [(100, 0), (100, 600), (500, 600), (500, 0)]
right = [p for p in full[:6]]; left = [full[5], *full[6:], full[0]]  # puolikkaan väritetyt osat, ääriviivallinen on selaimille ilman värifontteja
glyphs = [glyph([box]), glyph([full]), glyph([full, hole]), glyph([left]), glyph([right])]
DIM = (0x8A, 0x93, 0xB8, 0x80)  # himmeä puoli: punainen, vihreä, sininen, peitto
glyf, loca = b'', [0]
for g, _ in glyphs:
    glyf += g; loca.append(len(glyf))
bounds = (min(b[0] for _, b in glyphs), min(b[1] for _, b in glyphs), max(b[2] for _, b in glyphs), max(b[3] for _, b in glyphs))
seg = [(0x2605, 0x2605, 1), (0x2BEA, 0x2BEA, 2), (0xFFFF, 0xFFFF, 0)]
n = len(seg)
sub = struct.pack('>HHHH', n * 2, 4, 1, n * 2 - 4) + struct.pack(f'>{n}H', *(s[1] for s in seg)) + b'\0\0' + struct.pack(f'>{n}H', *(s[0] for s in seg))
sub += struct.pack(f'>{n}H', *(((g - a) if g else 1) & 0xFFFF for a, _, g in seg)) + b'\0\0' * n
sub = struct.pack('>HHH', 4, len(sub) + 6, 0) + sub
names = [(1, 'Stars'), (2, 'Regular'), (3, 'Stars'), (4, 'Stars'), (5, 'Version 1.0'), (6, 'Stars')]
text, recs = b'', b''
for i, s in names:
    e = s.encode('utf-16-be'); recs += struct.pack('>HHHHHH', 3, 1, 0x409, i, len(e), len(text)); text += e
tables = {
    b'COLR': struct.pack('>HHIIH', 0, 1, 14, 20, 2) + struct.pack('>HHH', 2, 0, 2) + struct.pack('>HHHH', 3, 0xFFFF, 4, 0),
    b'CPAL': struct.pack('>HHHHIH', 0, 1, 1, 1, 14, 0) + bytes((DIM[2], DIM[1], DIM[0], DIM[3])),
    b'OS/2': struct.pack('>HhHHHhhhhhhhhhhh', 4, WIDE, 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0) + b'\0' * 10 + struct.pack('>IIII', 0, 0, 0, 0) + b'NONE'
        + struct.pack('>HHHhhhHHIIhhHHH', 0x40, 0x2605, 0x2BEA, 800, -200, 0, 800, 200, 1, 0, 500, 700, 0, 32, 1),
    b'cmap': struct.pack('>HHHHI', 0, 1, 3, 1, 12) + sub,
    b'glyf': glyf,
    b'head': struct.pack('>IIIIHHqqhhhhHHhhh', 0x10000, 0x10000, 0, 0x5F0F3CF5, 3, EM, 0, 0, *bounds, 0, 8, 2, 1, 0),
    b'hhea': struct.pack('>IhhhHhhhhhhhhhhhH', 0x10000, 800, -200, 0, WIDE, 0, 0, bounds[2], 1, 0, 0, 0, 0, 0, 0, 0, len(glyphs)),
    b'hmtx': b''.join(struct.pack('>Hh', WIDE, b[0]) for _, b in glyphs),
    b'loca': struct.pack(f'>{len(loca)}I', *loca),
    b'maxp': struct.pack('>IHHHHHHHHHHHHHH', 0x10000, len(glyphs), 20, 2, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0),
    b'name': struct.pack('>HHH', 0, len(names), 6 + len(recs)) + recs + text,
    b'post': struct.pack('>IIhhIIIII', 0x30000, 0, -100, 50, 0, 0, 0, 0, 0),
}


def total(b):
    b += b'\0' * (-len(b) % 4)
    return sum(struct.unpack(f'>{len(b) // 4}I', b)) & 0xFFFFFFFF


count = len(tables); power = 2 ** int(math.log2(count))
head = struct.pack('>IHHHH', 0x10000, count, power * 16, int(math.log2(power)), count * 16 - power * 16)
at, body, rows = 12 + 16 * count, b'', b''
for tag, data in sorted(tables.items()):
    rows += tag + struct.pack('>III', total(data), at + len(body), len(data)); body += data + b'\0' * (-len(data) % 4)
font = head + rows + body
where = tables[b'head']; spot = font.index(where) + 8
font = font[:spot] + struct.pack('>I', (0xB1B0AFBA - total(font)) & 0xFFFFFFFF) + font[spot + 4:]
rule = '@font-face{font-family:Stars;src:url(data:font/ttf;base64,' + base64.b64encode(font).decode() + ') format("truetype");font-weight:400 700;unicode-range:U+2605,U+2BEA}'
page = open('index.html', encoding='utf8', newline='').read()
page, hits = re.subn(r'@font-face\{font-family:Stars;[^}]*\}', lambda _: rule, page)
if not hits:
    page = page.replace('<style>', '<style>\n  ' + rule, 1)
assert rule in page
open('index.html', 'w', encoding='utf8', newline='').write(page)
print('fontti', len(font), 'tavua')
