#!/usr/bin/env python3
"""Gera o Pacific Browser v8 (rail mínimo com vistas atalhos/separadores + painel sobreposto + leme em canto) em 4 variantes."""
import sys, os, math

OUT = sys.argv[1] if len(sys.argv) > 1 else "."

TXT = "#102B38"
SEC = "#4A6267"   # texto secundário (contraste >= 6:1 sobre branco)
MID = "#2E4A52"
TX, TW, CX = 1360, 40, 1380   # rail: x do alvo, largura do alvo, centro

import base64, io
HERE = os.path.dirname(os.path.abspath(__file__))

def _logo(name, w):
    """Devolve (data-uri, largura, altura) do logótipo, redimensionado para w px se o PIL existir."""
    p = os.path.join(HERE, name)
    if not os.path.exists(p):
        p = os.path.join("/mnt/user-data/uploads", name)
    try:
        from PIL import Image
        im = Image.open(p).convert("RGBA")
        bb = im.getchannel("A").getbbox()      # corta a margem transparente
        if bb: im = im.crop(bb)
        h = round(im.height * w / im.width)
        im = im.resize((w, h), Image.LANCZOS)
        b = io.BytesIO(); im.save(b, "PNG", optimize=True); raw = b.getvalue(); W, H = w, h
    except ImportError:
        raw = open(p, "rb").read(); W, H = 983, 507
    return "data:image/png;base64," + base64.b64encode(raw).decode(), W, H

AWL, AWL_W, AWL_H = _logo("logo-light.png", 560)   # logótipo preto (fundos claros)
AWD, AWD_W, AWD_H = _logo("logo-dark.png", 360)    # logótipo branco (fundos escuros)


def logo(kind, x, y, w):
    """Desenha o logótipo com largura w, canto superior esquerdo em (x, y)."""
    W, H = (AWL_W, AWL_H) if kind == "L" else (AWD_W, AWD_H)
    k = w / W
    return f'<use href="#aw{kind}" transform="translate({x:g} {y:g}) scale({k:.4f})"/>'


def t(x, y, s, size=12, fill=SEC, w=400, anchor=None, cls=None, extra=""):
    a = f' text-anchor="{anchor}"' if anchor else ""
    c = f' class="{cls}"' if cls else ""
    return (f'<text{c} x="{x}" y="{y}" font-size="{size}" font-weight="{w}" '
            f'fill="{fill}"{a}{extra}>{s}</text>')


S = 'fill="none" stroke="#365962" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"'

# ---------- glifos (centrados em 0,0) ----------
G_BACK = f'<path {S} d="M2.5 -6L-3.5 0l6 6"/>'
G_FWD = ('<path fill="none" stroke="#B3C4C1" stroke-width="1.7" stroke-linecap="round" '
         'stroke-linejoin="round" d="M-2.5 -6L3.5 0l-6 6"/>')
G_RELOAD = f'<g {S}><path d="M4.4 -3.6A6 6 0 1 0 5.4 2.2"/><path d="M5.4 -7.2V-2.6H.8"/></g>'
G_PANEL = f'<g {S}><rect x="-7.5" y="-6" width="15" height="12" rx="3"/><path d="M2.5 -6V6"/></g>'
G_SEARCH = ('<rect class="pill" x="-20" y="-15" width="40" height="30" rx="15" fill="#D9EEEA"/>'
            '<circle cx="-1.5" cy="-1.5" r="4.6" fill="none" stroke="#075C70" stroke-width="1.7"/>'
            '<line x1="1.8" y1="1.8" x2="5.5" y2="5.5" stroke="#075C70" stroke-width="1.7" stroke-linecap="round"/>')
GMAIL = ('<path d="M-9.4 -6V6.6" stroke="#4285F4" stroke-width="2.6"/>'
         '<path d="M9.4 -6V6.6" stroke="#34A853" stroke-width="2.6"/>'
         '<path d="M-9.4 -6.4L0 1.6L9.4 -6.4" fill="none" stroke="#EA4335" stroke-width="2.6" '
         'stroke-linecap="round" stroke-linejoin="round"/>')
YT = ('<rect x="-11" y="-7.7" width="22" height="15.4" rx="4.6" fill="#FF0000"/>'
      '<path d="M-2.8 -4.2L5 0L-2.8 4.2Z" fill="#FFFFFF"/>')
CAL = ('<rect x="-9.5" y="-9.5" width="19" height="19" rx="3.2" fill="#FFFFFF" stroke="#4285F4" stroke-width="1.6"/>'
       '<path d="M-9.5 -3.5H9.5V-6.3A3.2 3.2 0 0 0 6.3 -9.5H-6.3A3.2 3.2 0 0 0 -9.5 -6.3Z" fill="#4285F4"/>'
       '<text x="0" y="6.4" font-size="9.5" font-weight="700" fill="#1967D2" text-anchor="middle">4</text>')
DRIVE = ('<g fill="none" stroke-width="3.2" stroke-linecap="round"><path d="M0 -7L-8.6 7" stroke="#0F9D58"/>'
         '<path d="M-8.6 7H8.6" stroke="#4285F4"/><path d="M0 -7L8.6 7" stroke="#F4B400"/></g>')
MAPS = ('<path d="M0 9C-6 2.5 -8 0 -8 -3.5A8 8 0 0 1 8 -3.5C8 0 6 2.5 0 9Z" fill="#EA4335"/>'
        '<circle cx="0" cy="-3.5" r="3" fill="#FFFFFF"/>')
PLUS = f'<path {S} d="M0 -6V6M-6 0H6"/>'
BOOK = ('<path fill="none" stroke="#3E8E82" stroke-width="1.7" stroke-linejoin="round" '
        'd="M-4.8 -7h9.6v14l-4.8 -3.4l-4.8 3.4z"/>')


def fav_f(s=22):
    w = s * .72
    h = w * AWL_H / AWL_W
    return (f'<rect x="{-s/2}" y="{-s/2}" width="{s}" height="{s}" rx="{s*0.3:.1f}" fill="#FFFFFF" stroke="#CFE3DF"/>'
            + logo("L", -w / 2, -h / 2, w))


def fav_p(s=22):
    k = s / 18
    return (f'<rect x="{-s/2}" y="{-s/2}" width="{s}" height="{s}" rx="{s*0.3:.1f}" fill="#BDEBE4"/>'
            f'<path transform="scale({k:.3f})" d="M-5.5 -2q2.75 -3.2 5.5 0t5.5 0M-5.5 2.4q2.75 -3.2 5.5 0t5.5 0" '
            'fill="none" stroke="#075C70" stroke-width="1.4" stroke-linecap="round"/>')


def fav_l(s=22):
    k = s / 18
    return (f'<rect x="{-s/2}" y="{-s/2}" width="{s}" height="{s}" rx="{s*0.3:.1f}" fill="#5E6AD2"/>'
            f'<g transform="scale({k:.3f})"><circle r="4.4" fill="none" stroke="#FFFFFF" stroke-width="1.4"/>'
            '<path d="M0 0v-2.2a2.2 2.2 0 0 1 2.2 2.2z" fill="#FFFFFF"/></g>')


def fav_w(s=22):
    return (f'<rect x="{-s/2}" y="{-s/2}" width="{s}" height="{s}" rx="{s*0.3:.1f}" fill="#F3F0E8" stroke="#E0D9C6"/>'
            f'<text x="0" y="{s*0.22:.1f}" font-size="{s*0.6:.1f}" font-weight="700" fill="#2B2B2B" text-anchor="middle" '
            'style="font-family:Georgia,\'Linux Libertine\',\'Times New Roman\',serif">W</text>')


# ---------- ondas (barras de progresso dos separadores) ----------
def wave_path(x0, w, yb, A, L, ybot):
    """Área sob uma sinusoide (comprimento de onda L, amplitude A) que cobre w + L, para a animação deslizar sem falhas."""
    n = math.ceil((w + L) / (L / 2))
    d = f"M{x0:g} {yb:g}q{L/4:g} {-A:g} {L/2:g} 0" + f"t{L/2:g} 0" * (n - 1)
    return f'<path d="{d}V{ybot:g}H{x0:g}Z"/>'


def wave_bar(d):
    x, y, w, h, f = d["x"], d["y"], d["w"], d["h"], d["frac"]
    cw = w * f
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{h/2:g}" fill="#DCE9E6"/>'
            f'<g clip-path="url(#{d["id"]})">'
            f'<g class="w24" fill="#8CCBC4" fill-opacity=".75">' + wave_path(x, cw, y + h * .25, h * .28, 24, y + h) + '</g>'
            f'<g class="w16" fill="#197C92">' + wave_path(x, cw, y + h * .42, h * .25, 16, y + h) + '</g></g>')


def wave_tile(d):
    x, y, w, h, f = d["x"], d["y"], d["w"], d["h"], d["frac"]
    top = y + h * (1 - f)
    return (f'<g clip-path="url(#{d["id"]})">'
            f'<g class="w24" fill="#BFE2DC" fill-opacity=".85">' + wave_path(x, w, top - 1.6, 2.2, 24, y + h) + '</g>'
            f'<g class="w16" fill="#A3D6CE" fill-opacity=".9">' + wave_path(x, w, top + .4, 2.0, 16, y + h) + '</g></g>')


PB = dict(id="pbClip", x=1124, y=414, w=204, h=8, frac=.4)
LB = dict(id="lbClip", x=1160, y=588, w=152, h=6, frac=.62)
DB = dict(id="dbClip", x=1126, y=634, w=150, h=6, frac=1, clipf=.58)
RW = dict(id="rwClip", x=1360, y=333, w=40, h=34, frac=.4)


# ---------- leme em canto (controlos de janela, como no v7) ----------
LEME = '''  <path d="M1305 876A103 103 0 0 1 1408 773L1408 876Z" fill="#EFF5F3" clip-path="url(#winClip)"/>
  <g class="seg" role="button" tabindex="0"><title>Minimizar (Ctrl M)</title>
    <path class="hit2" d="M1350.0 876.0L1308.0 876.0A100 100 0 0 1 1321.4 826.0L1357.8 847.0A58 58 0 0 0 1350.0 876.0Z" fill="#FFFFFF" fill-opacity="0"/>
    <path class="v" d="M1345.1 872.0L1313.2 870.0A95 95 0 0 1 1322.9 833.8L1351.6 848.0A63 63 0 0 0 1345.1 872.0Z" stroke-width="5" stroke-linejoin="round"/>
    <g class="ic" transform="translate(1331.7 855.6) scale(1.15)" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="-6.5" y="-5" width="13" height="10" rx="2.5"/><path d="M-3 -1.6L0 1.6L3 -1.6"/></g>
    <g class="tip"><rect x="1268" y="744" width="128" height="22" rx="11" fill="#063B4F"/><text x="1282" y="758.6" font-size="10" font-weight="600" fill="#FFFFFF">Minimizar</text><text x="1384" y="758.6" font-size="9" fill="#9FE3D8" text-anchor="end">Ctrl M</text></g>
  </g>
  <g class="seg" role="button" tabindex="0"><title>Encaixar (Ctrl ← →)</title>
    <path class="hit2" d="M1357.8 847.0L1321.4 826.0A100 100 0 0 1 1358.0 789.4L1379.0 825.8A58 58 0 0 0 1357.8 847.0Z" fill="#FFFFFF" fill-opacity="0"/>
    <path class="v" d="M1355.5 841.1L1328.9 823.4A95 95 0 0 1 1355.4 796.9L1373.1 823.5A63 63 0 0 0 1355.5 841.1Z" stroke-width="5" stroke-linejoin="round"/>
    <g class="ic" transform="translate(1352.1 820.1) scale(1.15)" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="-6.5" y="-5" width="13" height="10" rx="2.5"/><path d="M0 -5H4A2.5 2.5 0 0 1 6.5 -2.5V2.5A2.5 2.5 0 0 1 4 5H0Z" fill="currentColor"/></g>
    <g class="tip"><rect x="1268" y="744" width="128" height="22" rx="11" fill="#063B4F"/><text x="1282" y="758.6" font-size="10" font-weight="600" fill="#FFFFFF">Encaixar</text><text x="1384" y="758.6" font-size="9" fill="#9FE3D8" text-anchor="end">Ctrl ← →</text></g>
  </g>
  <g class="seg" role="button" tabindex="0"><title>Maximizar (Ctrl ↑)</title>
    <path class="hit2" d="M1379.0 825.8L1358.0 789.4A100 100 0 0 1 1408.0 776.0L1408.0 818.0A58 58 0 0 0 1379.0 825.8Z" fill="#FFFFFF" fill-opacity="0"/>
    <path class="v" d="M1380.0 819.6L1365.8 790.9A95 95 0 0 1 1402.0 781.2L1404.0 813.1A63 63 0 0 0 1380.0 819.6Z" stroke-width="5" stroke-linejoin="round"/>
    <g class="ic" transform="translate(1387.6 799.7) scale(1.15)" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M-6.5 -2.5V-6.5H-2.5M2.5 -6.5H6.5V-2.5M6.5 2.5V6.5H2.5M-2.5 6.5H-6.5V2.5"/><rect x="-2" y="-2" width="4" height="4" rx="1" fill="currentColor"/></g>
    <g class="tip"><rect x="1268" y="744" width="128" height="22" rx="11" fill="#063B4F"/><text x="1282" y="758.6" font-size="10" font-weight="600" fill="#FFFFFF">Maximizar</text><text x="1384" y="758.6" font-size="9" fill="#9FE3D8" text-anchor="end">Ctrl ↑</text></g>
  </g>
  <a href="#fechar" tabindex="-1"><g class="hub" role="button" tabindex="0"><title>Fechar (Alt F4)</title>
    <path class="hb" d="M1356 876A52 52 0 0 1 1408 824L1408 876Z" clip-path="url(#winClip)"/>
    <path class="fr" d="M1356 876A52 52 0 0 1 1408 824L1408 876Z" clip-path="url(#winClip)"/>
    <path d="M1384.8 852.8L1394.4 862.4M1394.4 852.8L1384.8 862.4" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/>
    <g class="tip"><rect x="1268" y="744" width="128" height="22" rx="11" fill="#063B4F"/><text x="1282" y="758.6" font-size="10" font-weight="600" fill="#FFFFFF">Fechar</text><text x="1384" y="758.6" font-size="9" fill="#9FE3D8" text-anchor="end">Alt F4</text></g>
  </g></a>'''


def leme():
    return LEME


# ---------- rail ----------
def tip(label, key, y, h):
    w = int(len(label) * 6.5 + (len(key) * 6.4 + 16 if key else 0) + 28)
    x1 = 1344
    x0 = x1 - w
    cy = y + h / 2
    s = (f'<g class="tip"><rect x="{x0}" y="{cy-13}" width="{w}" height="26" rx="13" fill="#063B4F"/>'
         + t(x0 + 14, cy + 4, label, 11.5, "#FFFFFF", 600))
    if key:
        s += t(x1 - 14, cy + 4, key, 11, "#9FE3D8", 400, "end")
    return s + "</g>"


def btn(y, h, label, key, glyph, cls="ib", href=None, tiplabel=None, extra=""):
    g = (f'<g class="{cls}" role="button" tabindex="0" aria-label="{label}"{extra}>'
         f'<rect class="hit" x="{TX}" y="{y}" width="{TW}" height="{h}" rx="10"/>'
         f'<g transform="translate({CX} {y + h/2})">{glyph}</g>'
         + tip(tiplabel or label, key, y, h) + "</g>")
    if href:
        g = f'<a href="{href}" tabindex="-1">{g}</a>'
    return g


def tabi(y, label, fav, active=False, dot=False):
    h = 34
    cy = y + h / 2
    cls = "ib tabi" + (" on" if active else "")
    cur = ' aria-current="true"' if active else ""
    s = f'<g class="{cls}" role="button" tabindex="0" aria-label="{label}"{cur}>'
    if active:
        s += f'<rect x="{TX}" y="{y}" width="{TW}" height="{h}" rx="10" fill="#E3F0ED"/>'
        s += f'<rect x="1352" y="{y+6}" width="3" height="{h-12}" rx="1.5" fill="#075C70"/>'
    s += f'<rect class="hit" x="{TX}" y="{y}" width="{TW}" height="{h}" rx="10"/>'
    if active:
        s += wave_tile(RW)
    s += f'<g transform="translate({CX} {cy})">{fav}</g>'
    if dot:
        s += f'<circle cx="{CX+11}" cy="{cy-10}" r="4.2" fill="#D99A2B" stroke="#F4F9F8" stroke-width="1.6"/>'
    s += tip(label, None, y, h) + "</g>"
    return s


def pager():
    """Dois traços no fundo do rail: alternam entre atalhos e separadores (também com a roda do rato)."""
    def pg(x, label, vista, sel, cls):
        return (f'<g class="ib pgb {cls}" role="tab" tabindex="0" aria-label="{label}" aria-selected="{sel}" data-vista="{vista}">'
                f'<rect class="hit" x="{x}" y="622" width="20" height="24" rx="8"/>'
                f'<rect class="d" x="{x+3}" y="632.5" width="14" height="3" rx="1.5"/>'
                + tip(label, None, 622, 24) + '</g>')
    return ('<g id="pager" role="tablist" aria-label="Vista do rail: atalhos ou separadores">'
            + pg(1360, "Atalhos", "atalhos", "false", "pg1")
            + pg(1380, "Separadores", "tabs", "true", "pg2") + '</g>')


def rail():
    r = ['<g id="rail">']
    r.append('<rect x="1352" y="24" width="56" height="852" fill="url(#dockbg)"/>'
             '<line x1="1352" y1="24" x2="1352" y2="876" stroke="#DCE9E6"/>')
    r.append(btn(30, 34, "Painel", "Ctrl B", G_PANEL, href="#painel"))
    r.append(btn(66, 34, "Recuar", "Alt ←", G_BACK))
    r.append(btn(102, 34, "Avançar (indisponível)", None, G_FWD, extra=' aria-disabled="true"', tiplabel="Avançar"))
    r.append(btn(138, 34, "Recarregar", "Ctrl R", G_RELOAD))
    r.append(btn(176, 34, "Pesquisar ou escrever endereço", "Ctrl K", G_SEARCH, cls="ib srch",
                 href="#pesquisa", tiplabel="Pesquisar"))
    r.append('<line x1="1364" y1="220" x2="1396" y2="220" stroke="#E1ECE9"/>')
    # vista 1: atalhos
    r.append('<g id="v-atalhos" class="vpg">')
    r.append(btn(333, 34, "Gmail, 3 novos", "Alt 1", GMAIL, tiplabel="Gmail · 3 novos"))
    r.append(f'<circle cx="{CX+10}" cy="341" r="4.4" fill="#C5221F" stroke="#F4F9F8" stroke-width="1.6" pointer-events="none"/>')
    r.append(btn(369, 34, "YouTube", "Alt 2", YT))
    r.append(btn(405, 34, "Calendário", "Alt 3", CAL))
    r.append(btn(441, 34, "Drive", "Alt 4", DRIVE))
    r.append(btn(477, 34, "Mapas", "Alt 5", MAPS))
    r.append('</g>')
    # vista 2: separadores
    r.append('<g id="v-tabs" class="vpg">')
    r.append(tabi(333, "Area Way Search 2", fav_f(), active=True))
    r.append('<g class="rr" id="rr-pac">' + tabi(369, "Pacific — Design", fav_p()) + '</g>')
    r.append('<g class="rr" id="rr-lin">' + tabi(405, "Linear — Roteiro Q4", fav_l()) + '</g>')
    r.append('<g class="rr" id="rr-grp">' + tabi(441, "Wikipédia — Maré · grupo Investigação", fav_w(), dot=True) + '</g>')
    r.append('<g class="rr" id="rr-new">' + btn(477, 34, "Novo separador", "Ctrl T", PLUS) + '</g>')
    r.append('</g>')
    r.append(pager())
    r.append('<line x1="1364" y1="656" x2="1396" y2="656" stroke="#E1ECE9"/>')
    bk = BOOK + ('<circle cx="9" cy="-8" r="7.5" fill="#075C70" stroke="#F4F9F8" stroke-width="1.5"/>'
                 '<text id="bkN" x="9" y="-4.2" font-size="11" font-weight="700" fill="#FFFFFF" text-anchor="middle">2</text>')
    r.append(btn(660, 34, "Guardado, 2 itens", None, bk, tiplabel="Guardado · 2", href="#guardado"))
    dl = (f'<g {S}><path d="M0 -7v9.5M-4 -1.6l4 4.1 4-4.1"/><path d="M-7 3.5v2.5a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 7 6V3.5"/></g>'
          '<circle id="dlDot" cx="8" cy="-7" r="4.2" fill="#197C92" stroke="#F4F9F8" stroke-width="1.6"/>')
    r.append(btn(696, 34, "Transferências, 1 em curso", None, dl, tiplabel="Transferências · 1 em curso", href="#transferencias"))
    acc = ('<rect x="-16" y="-16" width="32" height="32" rx="11" fill="url(#avt)"/>'
           '<text x="0" y="4.2" font-size="11.5" font-weight="700" fill="#FFFFFF" text-anchor="middle" class="h">MC</text>'
           '<circle cx="11" cy="11" r="5" fill="#168F63" stroke="#F4F9F8" stroke-width="2"/>')
    r.append(btn(734, 40, "Marta Costa, conta pessoal, sincronizada", None, acc, tiplabel="Marta Costa · sincronizada", href="#conta"))
    r.append('</g>')
    r.append(leme())
    return "\n".join(r)


# ---------- painel (sobreposto, com rótulos) ----------
def hd(x, y, s, extra=""):
    return t(x, y, s, 12, "#3E565B", 600, extra=' letter-spacing=".2"' + extra)


def prow(y, glyph, label, key=None, badge=None, h=30, k=.85):
    s = (f'<g class="ib" role="button" tabindex="0" aria-label="{label}">'
         f'<rect class="hit" x="1106" y="{y}" width="238" height="{h}" rx="9"/>'
         f'<g transform="translate(1128 {y+h/2}) scale({k})">{glyph}</g>'
         + t(1152, y + h / 2 + 4.5, label, 13, MID, 500))
    if badge:
        s += (f'<rect x="1204" y="{y+h/2-9}" width="56" height="18" rx="9" fill="#FBE4E3"/>'
              + t(1232, y + h / 2 + 4, badge, 11, "#A5251F", 600, "middle"))
    if key:
        s += t(1330, y + h / 2 + 4, key, 11, SEC, 400, "end")
    return s + "</g>"


def trow(y, fav, label, sub, h=48, indent=0, bar=None, subfill=SEC, x0=1106, w=238, key=""):
    cy = y + 24
    s = (f'<g class="ib tab" role="button" tabindex="0" aria-label="{label}">'
         f'<rect class="hit" x="{x0}" y="{y}" width="{w}" height="{h}" rx="12"/>'
         f'<g transform="translate({x0+28+indent} {cy})">{fav(28)}</g>'
         + t(x0 + 54 + indent, cy - 2, label, 13, TXT, 600)
         + t(x0 + 54 + indent, cy + 13, sub, 11, subfill, 500 if bar else 400))
    if bar:
        s += wave_bar(bar)
    cx = x0 + w - 18
    s += (f'<g class="xb" data-c="{key}" role="button" tabindex="0" aria-label="Fechar separador"><circle class="xh" cx="{cx}" cy="{cy}" r="11" '
          'fill="#C9DEDA" fill-opacity="0"/>'
          f'<path class="x" transform="translate({cx} {cy})" d="M-3 -3l6 6m0-6l-6 6" '
          'fill="none" stroke="#5E777A" stroke-width="1.4" stroke-linecap="round"/></g></g>')
    return s


def action(i, label, glyph, title, y0=436):
    x = 1118 + i * 54
    return (f'<g class="ib" id="ac{i}" role="button" tabindex="0" aria-label="{title}">'
            f'<rect class="hit" x="{x}" y="{y0}" width="52" height="42" rx="9"/>'
            f'<g transform="translate({x+26} {y0+13})">{glyph}</g>'
            + t(x + 26, y0 + 35, label, 11, MID, 500, "middle") + "</g>")


def painel():
    p = []
    p.append('<g id="painel">')
    p.append('<a href="#" tabindex="-1" aria-label="Fechar painel"><rect x="32" y="24" width="1064" height="852" '
             'fill="#000" fill-opacity="0"/></a>')
    p.append('<g filter="url(#psh)"><rect x="1096" y="24" width="256" height="852" fill="url(#dockbg)"/></g>')
    # endereço / pesquisa
    p.append('<a href="#pesquisa" tabindex="-1"><g class="ib" role="button" tabindex="0" aria-label="Endereço e pesquisa (Ctrl L)">'
             '<rect class="fld" x="1112" y="36" width="228" height="36" rx="12" fill="#E7F0ED"/>'
             '<g transform="translate(1130 54)" fill="none" stroke="#3E8E82" stroke-width="1.5" stroke-linecap="round">'
             '<rect x="-4.5" y="-1" width="9" height="7" rx="1.8"/><path d="M-2.8 -1V-3a2.8 2.8 0 0 1 5.6 0V-1"/></g>'
             + t(1146, 58.5, "areaway.search", 12, MID, 500) + '</g></a>')
    # atalhos
    p.append(hd(1114, 100, "Atalhos"))
    p.append(prow(108, GMAIL, "Gmail", "Alt 1", badge="3 novos"))
    p.append(prow(140, YT, "YouTube", "Alt 2"))
    p.append(prow(172, CAL, "Calendário", "Alt 3"))
    p.append(prow(204, DRIVE, "Drive", "Alt 4"))
    p.append(prow(236, MAPS, "Mapas", "Alt 5"))
    p.append(prow(268, f'<g transform="scale(1.1)">{PLUS}</g>', "Adicionar atalho"))
    # separadores
    p.append('<line x1="1112" y1="312" x2="1340" y2="312" stroke="#E1ECE9"/>')
    p.append(hd(1114, 336, "Separadores") + t(1196, 336, "4", 12, SEC, 500, extra=' id="tn"'))
    p.append('<g filter="url(#cardsh)"><rect x="1112" y="346" width="228" height="134" rx="14" fill="url(#cardbg)"/></g>'
             '<rect x="1112" y="346" width="228" height="134" rx="14" fill="none" stroke="#BDE6E0" stroke-width="1.5"/>'
             '<g clip-path="url(#cardClip)"><rect x="1112" y="346" width="3" height="134" fill="#075C70"/>'
             '<rect x="1112" y="432" width="228" height="48" fill="#EFF6F4"/></g>')
    p.append(f'<g transform="translate(1137 372)">{fav_f(26)}</g>')
    p.append(t(1160, 369, "Area Way Search 2", 13, TXT, 600))
    p.append(t(1160, 385, "areaway.search", 11.5, SEC))
    p.append('<g class="xb" role="button" tabindex="0" aria-label="Fechar separador"><circle class="xh" cx="1322" cy="366" r="12" '
             'fill="#E3EEEB" fill-opacity="0"/><path d="M1318.8 362.8l6.4 6.4m0-6.4l-6.4 6.4" fill="none" stroke="#5E777A" '
             'stroke-width="1.4" stroke-linecap="round"/></g>')
    p.append(t(1124, 408, "Página inicial · Pesquisa", 11, SEC, 500))
    shield = ('<path d="M0 -8l-6.5 2.4v4.6c0 3.4 2.8 6 6.5 7.4 3.7-1.4 6.5-4 6.5-7.4v-4.6z" fill="#E3F2EF" stroke="#2F7F73" '
              'stroke-width="1.4" stroke-linejoin="round"/><path d="M-3 0.4l2.3 2.3 4-4.2" fill="none" stroke="#2F7F73" '
              'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>')
    book2 = ('<g fill="none" stroke="#4E6E74" stroke-width="1.4" stroke-linejoin="round"><path d="M-7 -5v10c2.4-1.1 4.8-1.1 7 0V-5c-2.2-1.1-4.6-1.1-7 0z"/>'
             '<path d="M0 -5v10c2.2-1.1 4.6-1.1 7 0V-5c-2.4-1.1-4.8-1.1-7 0z"/></g>')
    mark = '<path id="mk" d="M-4.5 -7h9v13.5l-4.5-3.3-4.5 3.3z" fill="none" stroke="#4E6E74" stroke-width="1.4" stroke-linejoin="round"/>'
    find = ('<g fill="none" stroke="#4E6E74" stroke-width="1.4" stroke-linecap="round"><rect x="-7" y="-7" width="10" height="13" rx="2"/>'
            '<circle cx="3" cy="2" r="3.3" fill="#EFF6F4"/><path d="M5.4 4.4l2.4 2.4"/></g>')
    p.append(action(0, "Proteção", shield, "Proteção ativa, 12 rastreadores bloqueados"))
    p.append(action(1, "Leitura", book2, "Modo de leitura"))
    p.append(action(2, "Guardar", mark, "Guardar página"))
    p.append(action(3, "Procurar", find, "Procurar na página (Ctrl F)"))
    p.append('<g class="rw" id="rp-pac">' + trow(492, fav_p, "Pacific — Design", "pacific.app/design", key="pac") + '</g>')
    p.append('<g class="rw" id="rp-lin">' + trow(544, fav_l, "Linear — Roteiro Q4", "A carregar · 62 %", h=56, bar=LB, subfill="#0B6E83", key="lin") + '</g>')
    G = 612
    p.append('<g class="rw" id="rp-grp">')
    # grupo: cartão âmbar com etiqueta e separador interior
    p.append('<g class="grp">'
             f'<rect x="1112" y="{G}" width="228" height="100" rx="16" fill="#FDF5E3" stroke="#F0DDB0"/>'
             '<g class="ib" role="button" tabindex="0" aria-label="Grupo Investigação, 1 separador">'
             f'<rect class="hit" x="1112" y="{G+4}" width="228" height="28" rx="10"/>'
             f'<path d="M1122 {G+16}l4 4 4-4" fill="none" stroke="#9A6B12" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'
             f'<rect x="1138" y="{G+7}" width="98" height="22" rx="11" fill="#D99A2B"/>'
             f'<circle cx="1150" cy="{G+18}" r="3" fill="#FFF3D6"/>'
             + t(1158, G + 22, "Investigação", 11.5, "#FFFFFF", 600)
             + t(1328, G + 22, "1 separador", 11, "#9A6B12", 500, "end") + '</g>'
             f'<rect x="1118" y="{G+36}" width="216" height="52" rx="12" fill="#FFFFFF" fill-opacity=".85"/>'
             f'<rect x="1118" y="{G+46}" width="3" height="32" rx="1.5" fill="#E3A93B"/>')
    p.append(trow(G + 38, fav_w, "Wikipédia — Maré", "pt.wikipedia.org/wiki/Maré", h=48, x0=1124, w=206, key="grp"))
    p.append('</g></g>')
    # novo separador: centrado, no mesmo sítio
    NY = G + 112
    p.append('<g class="rw" id="rp-new">')
    p.append(f'<g class="ib" role="button" tabindex="0" aria-label="Novo separador (Ctrl T)">'
             f'<rect class="hit" x="1112" y="{NY}" width="228" height="40" rx="12"/>'
             f'<rect x="1112.5" y="{NY+.5}" width="227" height="39" rx="11.5" fill="none" stroke="#C5DCD7" stroke-dasharray="4 4" pointer-events="none"/>'
             f'<path d="M1175 {NY+14}v12M1169 {NY+20}h12" stroke="#365962" stroke-width="1.7" stroke-linecap="round" pointer-events="none"/>'
             + t(1191, NY + 24.5, "Novo separador", 13, MID, 500) + '</g></g>')
    # separadores a dormir: mesmo no fundo do painel
    SY = 840
    p.append(f'<g class="ib" role="button" tabindex="0" aria-label="Mostrar 1 separador a dormir">'
             f'<rect class="hit" x="1106" y="{SY}" width="190" height="30" rx="9"/>'
             f'<path transform="translate(1127 {SY+7.5}) scale(.6)" d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" '
             'fill="none" stroke="#5E777A" stroke-width="2.2" stroke-linejoin="round"/>'
             + t(1152, SY + 19, "1 separador a dormir", 12, SEC)
             + f'<path d="M1282 {SY+10}l4 4-4 4" fill="none" stroke="#5E777A" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></g>')
    p.append('</g>')
    return "\n".join(p)


# ---------- página ----------
def page():
    p = []
    LH = AWL_H * 230 / AWL_W
    SEA = round(128 + LH / 2)            # nível do mar = meio do ícone do motor de busca
    import random
    R = random.Random(11)
    # céu + nuvens + mar: imagem gerada a partir da referência (make_ocean.py)
    p.append(f'<g clip-path="url(#pgclip)"><image x="32" y="24" width="1320" height="852" preserveAspectRatio="none" href="{OCEAN}"/></g>')
    # barra de topo
    p.append(logo("L", 72, 44, 40))
    p.append(t(122, 64, "Area Way", 16, TXT, 700, cls="h", extra=' letter-spacing="-.3"'))
    p.append('<rect x="1204" y="40" width="108" height="30" rx="15" fill="#075C70"/>')
    p.append(t(1258, 59.5, "Entrar", 12, "#FFFFFF", 600, "middle"))
    # logótipo + nome
    p.append(logo("L", 577, 128, 230))
    p.append('<g mask="url(#sub)">' + logo("D", 577, 128, 230) + '</g>')
    p.append(f'<g clip-path="url(#pgclip)">'
             f'<rect x="577" y="{SEA+14}" width="230" height="1.6" rx=".8" fill="#FFFFFF" fill-opacity=".22"/>'
             f'<rect x="600" y="{SEA+28}" width="170" height="1.6" rx=".8" fill="#04408A" fill-opacity=".14"/></g>')
    p.append(t(692, 308, "Area Way Search 2", 28, "#FFFFFF", 700, "middle", cls="h", extra=' letter-spacing="-.9"'))
    p.append(t(692, 334, "Pesquisa rápida, limpa e sem distrações.", 13.5, "#FFFFFF", 400, "middle"))
    # caixa de pesquisa (abre a paleta de pesquisa) — estilo barra de pesquisa com +, voz, lente e Modo IA
    INK = "#1F1F1F"
    p.append('<a href="#pesquisa" tabindex="-1"><g class="cta" role="button" tabindex="0" aria-label="Pesquisar com o Area Way">'
             '<g filter="url(#cardsh)"><rect x="392" y="364" width="600" height="56" rx="28" fill="#FFFFFF"/></g>'
             '<rect x="392.5" y="364.5" width="599" height="55" rx="27.5" fill="none" stroke="#DADCE0"/>'
             # +
             f'<path d="M420 392h14M427 385v14" stroke="{INK}" stroke-width="1.9" stroke-linecap="round"/>'
             + t(452, 397, "Pesquisar com o Area Way", 15.5, "#80868B")
             # microfone
             + f'<g transform="translate(786 392) scale(.8333) translate(-12 -12)" fill="{INK}"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/></g>'
             # lente
             + f'<g transform="translate(824 392)" fill="none" stroke="{INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
               '<path d="M-8.5 -3.5v-3a2 2 0 0 1 2-2h3M3.5 -8.5h3a2 2 0 0 1 2 2v3M8.5 3.5v3a2 2 0 0 1-2 2h-3M-3.5 8.5h-3a2 2 0 0 1-2-2v-3"/>'
               f'<circle cx="0" cy="0" r="3" fill="{INK}" stroke="none"/></g>'
             # botão Modo IA
             + '<rect class="mia" x="866" y="372" width="118" height="40" rx="20" fill="#F1F3F4"/>'
             + f'<g transform="translate(891 392)"><circle cx="-1.5" cy="1" r="5" fill="none" stroke="{INK}" stroke-width="1.8"/>'
               f'<path d="M2.2 4.7l5 5" stroke="{INK}" stroke-width="1.8" stroke-linecap="round"/>'
               f'<path d="M5.5 -9.5l1.1 3.4 3.4 1.1-3.4 1.1-1.1 3.4-1.1-3.4-3.4-1.1 3.4-1.1z" fill="{INK}"/></g>'
             + t(906, 397, "Modo IA", 13.5, INK, 600) + '</g></a>')
    # cartões por baixo da barra
    def chip(x, title, sub, glyph):
        return (f'<g class="chipc" role="button" tabindex="0" aria-label="{title}">'
                f'<rect class="cb" x="{x}" y="438" width="240" height="56" rx="14" fill="#282828"/>' + glyph
                + t(x + 56, 461, title, 13.5, "#FFFFFF", 600) + t(x + 56, 479, sub, 11.5, "#C4C7C5") + '</g>')
    g_ai = ('<g transform="translate(%d 466)"><circle cx="-1.5" cy="1" r="5" fill="none" stroke="#E3E3E3" stroke-width="1.7"/>'
            '<path d="M2.2 4.7l5 5" stroke="#E3E3E3" stroke-width="1.7" stroke-linecap="round"/>'
            '<path d="M5.5 -9.5l1.1 3.4 3.4 1.1-3.4 1.1-1.1 3.4-1.1-3.4-3.4-1.1 3.4-1.1z" fill="#E3E3E3"/></g>')
    g_ban = ('<g transform="translate(%d 466)"><path d="M-8 -5C-7 3 -2 8 7 7.5C8.5 7.4 9 5.8 7.6 5.2C2 3.5 .5 -1 .8 -7L-4 -8.2C-6 -8 -8 -7.5 -8 -5z" fill="#F7D23E"/>'
             '<path d="M.8 -7L-4 -8.2l.5-2.2 4.2.9z" fill="#8A6A22"/><path d="M-7.2 -3C-6 4 -1.5 7.6 5 7.2" fill="none" stroke="#C9A21F" stroke-width="1"/></g>')
    p.append(chip(445, "Faça mais com o Modo IA", "Crie, resuma e planeie", g_ai % 470))
    p.append(chip(699, "Criar imagens", "Reinvente, ilustre e edite", g_ban % 724))
    # separadores de tipo de pesquisa
    x = 482
    for lbl, w, on in [("Tudo", 58, True), ("Imagens", 84, False), ("Notícias", 88, False), ("Mapas", 74, False), ("Vídeos", 76, False)]:
        p.append(f'<g class="ib" role="button" tabindex="0" aria-label="{lbl}"><rect class="hit" x="{x}" y="516" width="{w}" height="30" rx="15"/>'
                 f'<rect x="{x}" y="516" width="{w}" height="30" rx="15" fill="{"#FFFFFF" if on else "#FFFFFF"}" fill-opacity="{1 if on else .16}"/>'
                 + t(x + w / 2, 535, lbl, 12, "#075C70" if on else "#FFFFFF", 700 if on else 500, "middle") + '</g>')
        x += w + 10
    # faixa inferior com o logótipo branco
    p.append('<rect x="72" y="676" width="1240" height="100" rx="20" fill="url(#heroband)"/>'
             '<g clip-path="url(#bandclip)" fill="none" stroke="#DFF4EF" stroke-opacity=".22">'
             '<circle cx="1312" cy="776" r="70"/><circle cx="1312" cy="776" r="105"/><circle cx="1312" cy="776" r="140"/></g>')
    p.append(logo("D", 104, 698, 104))
    p.append(t(240, 722, "Area Way Search 2", 19, "#F2FBF8", 700, cls="h"))
    p.append(t(240, 747, "O teu motor de busca, agora no Pacific Browser.", 12.5, "#E6F6F2"))
    p.append('<g class="cta" role="button" tabindex="0" aria-label="Definir como motor de busca predefinido">'
             '<rect class="b" x="1000" y="706" width="264" height="40" rx="20" fill="#FFFFFF"/>'
             + t(1132, 731, "Definir como motor predefinido", 13, "#075C70", 600, "middle") + '</g>')
    # rodapé
    p.append(t(692, 826, "Privacidade  ·  Termos  ·  Definições  ·  Sobre", 11.5, "#042A52", 400, "middle"))
    return "\n".join(p)


# ---------- pesquisa (paleta central) ----------
def pesquisa():
    def hint(dy, label):
        return (f'<g class="hint" transform="translate(0 {dy})">' + t(938, 414, label, 11, SEC, 400, "end") +
                '<rect x="946" y="399" width="30" height="22" rx="6" fill="#FFFFFF" stroke="#CFE3DF"/>'
                '<path d="M966 404.5v6h-10M959 407.5l-3.2 3 3.2 3" fill="none" stroke="#5B757B" stroke-width="1.4" '
                'stroke-linecap="round" stroke-linejoin="round"/></g>')

    def chip(x, w, label, on=False):
        return (f'<rect x="{x}" y="325" width="{w}" height="26" rx="13" fill="{"#FFFFFF" if on else "#FFFFFF"}" fill-opacity="{1 if on else .16}"/>'
                + t(x + w / 2, 342, label, 11.5, "#FFFFFF" if on else MID, 600 if on else 500, "middle"))

    q = []
    q.append('<g id="pesquisa"><a href="#" tabindex="-1" aria-label="Fechar pesquisa"><rect x="32" y="24" width="1376" height="852" '
             'fill="#062E3D" fill-opacity=".4" clip-path="url(#winClip)"/></a>')
    q.append('<g class="pop"><g filter="url(#pop)"><rect x="440" y="246" width="560" height="408" rx="18" fill="#FFFFFF"/></g>'
             '<rect x="440.5" y="246.5" width="559" height="407" rx="17.5" fill="none" stroke="#DCE9E6"/>'
             '<circle cx="478" cy="280" r="7" fill="none" stroke="#075C70" stroke-width="1.9"/>'
             '<line x1="483.2" y1="285.2" x2="488" y2="290" stroke="#075C70" stroke-width="1.9" stroke-linecap="round"/>'
             '<text x="504" y="286" font-size="18" font-weight="500" fill="#102B38">area way<tspan class="caret" dx="2" fill="#197C92" font-weight="300">|</tspan></text>'
             '<a href="#" tabindex="-1"><g role="button" tabindex="0" aria-label="Fechar (Esc)"><rect x="936" y="267" width="44" height="26" rx="7" fill="#EEF4F2" stroke="#DCE9E6"/>'
             + t(958, 284.5, "Esc", 11, MID, 600, "middle") + '</g></a>'
             '<line x1="440" y1="314" x2="1000" y2="314" stroke="#EDF3F1"/>')
    q.append(chip(464, 52, "Tudo", True) + chip(524, 92, "Separadores") + chip(624, 76, "Guardado") + chip(708, 50, "Web")
             + t(976, 342, "3 resultados", 11, SEC, 400, "end"))
    q.append(t(464, 378, "SEPARADORES", 10.5, SEC, 600, extra=' letter-spacing="1.6"'))
    q.append('<g class="res on" role="option" aria-selected="true" tabindex="0"><rect class="hit" x="452" y="388" width="536" height="44" rx="11" fill="#EAF5F3" stroke="#CFE9E5"/>'
             '<rect x="464" y="396" width="28" height="28" rx="8" fill="#075C70"/>'
             + t(478, 416.5, "A", 12.5, "#FFFFFF", 700, "middle")
             + '<text x="504" y="408" font-size="13" font-weight="600" fill="#173B45"><tspan fill="#0B6E83" font-weight="700">Area Way</tspan> Search 2</text>'
             + t(504, 424, "areaway.search · separador ativo", 11, SEC) + hint(0, "Ir para o separador") + '</g>')
    q.append(t(464, 456, "GUARDADO", 10.5, SEC, 600, extra=' letter-spacing="1.6"'))
    q.append('<g class="res" role="option" aria-selected="false" tabindex="0"><rect class="hit" x="452" y="466" width="536" height="44" rx="11" fill="#F2F8F6"/>'
             '<rect x="464" y="474" width="28" height="28" rx="8" fill="#E3F2EF"/>'
             '<path d="M473.5 482.5h9v11l-4.5-3-4.5 3z" fill="none" stroke="#3E8E82" stroke-width="1.3" stroke-linejoin="round"/>'
             '<text x="504" y="486" font-size="13" font-weight="600" fill="#173B45"><tspan fill="#0B6E83" font-weight="700">Area Way</tspan> Imagens</text>'
             + t(504, 502, "areaway.search/imagens · guardado", 11, SEC) + hint(78, "Abrir") + '</g>')
    q.append(t(464, 534, "WEB", 10.5, SEC, 600, extra=' letter-spacing="1.6"'))
    q.append('<g class="res" role="option" aria-selected="false" tabindex="0"><rect class="hit" x="452" y="544" width="536" height="44" rx="11" fill="#F2F8F6"/>'
             '<rect x="464" y="552" width="28" height="28" rx="8" fill="#EEF4F2"/>'
             '<circle cx="476.8" cy="565.2" r="4.6" fill="none" stroke="#4E6E74" stroke-width="1.5"/>'
             '<line x1="480.2" y1="568.6" x2="483.4" y2="571.8" stroke="#4E6E74" stroke-width="1.5" stroke-linecap="round"/>'
             '<text x="504" y="564" font-size="13" font-weight="600" fill="#173B45">Pesquisar “<tspan fill="#0B6E83" font-weight="700">area way</tspan>” na internet</text>'
             + t(504, 580, "Abre os resultados num novo separador", 11, SEC) + hint(156, "Abrir") + '</g>')
    q.append('<line x1="440" y1="606" x2="1000" y2="606" stroke="#EDF3F1"/>'
             '<text x="464" y="634" font-size="11" fill="#4A6267"><tspan font-weight="700" fill="#2E4A52">↑↓</tspan> navegar'
             '<tspan dx="18" font-weight="700" fill="#2E4A52">↵</tspan> abrir<tspan dx="18" font-weight="700" fill="#2E4A52">Esc</tspan> fechar</text>'
             + t(976, 634, "Escreve um endereço para o abrir", 11, SEC, 400, "end") + '</g></g>')
    return "\n".join(q)


# ---------- confirmação ao fechar ----------
def fechar():
    return ('<g id="fechar"><a href="#" tabindex="-1" aria-label="Cancelar"><rect x="32" y="24" width="1376" height="852" '
            'fill="#062E3D" fill-opacity=".4" clip-path="url(#winClip)"/></a>'
            '<g class="pop"><g filter="url(#pop)"><rect x="520" y="346" width="400" height="208" rx="18" fill="#FFFFFF"/></g>'
            '<rect x="520.5" y="346.5" width="399" height="207" rx="17.5" fill="none" stroke="#DCE9E6"/>'
            + t(552, 392, "Fechar a janela?", 19, TXT, 700, cls="h")
            + t(552, 418, "Tens 4 separadores abertos e 1 a dormir.", 13, MID)
            + t(552, 438, "Reabre-os com Ctrl Shift T ou em Histórico.", 12.5, SEC)
            + '<a href="#" tabindex="-1"><g class="dg" role="button" tabindex="0" aria-label="Cancelar"><rect class="b2" x="552" y="476" width="150" height="42" rx="21" fill="#EEF4F2" stroke="#CFE3DF"/>'
            + t(627, 502, "Cancelar", 13.5, MID, 600, "middle") + '</g></a>'
            '<a href="#" tabindex="-1"><g class="dg dgx" role="button" tabindex="0" aria-label="Fechar janela"><rect class="b" x="718" y="476" width="170" height="42" rx="21" fill="#C2453F"/>'
            + t(803, 502, "Fechar janela", 13.5, "#FFFFFF", 600, "middle") + '</g></a></g></g>')


def popup(id, y0, h, py, body):
    return (f'<g id="{id}"><a href="#" tabindex="-1" aria-label="Fechar"><rect x="32" y="24" width="1376" height="852" fill="#062E3D" fill-opacity="0" clip-path="url(#winClip)"/></a>'
            f'<g class="pop"><g filter="url(#pop)"><rect x="1068" y="{y0}" width="272" height="{h}" rx="16" fill="#FFFFFF"/></g>'
            f'<rect x="1068.5" y="{y0+.5}" width="271" height="{h-1}" rx="15.5" fill="none" stroke="#DCE9E6"/>'
            f'<path d="M1339 {py-9}l9 9-9 9z" fill="#FFFFFF" stroke="#DCE9E6"/><path d="M1338 {py-8}v16" stroke="#FFFFFF" stroke-width="2"/>'
            + body + '</g></g>')


def tile(x, y, fill, lbl, col):
    return f'<rect x="{x}" y="{y}" width="26" height="30" rx="6" fill="{fill}"/>' + t(x + 13, y + 19, lbl, 8.5, col, 700, "middle")


def popups():
    y0 = 548
    dl = (t(1090, y0 + 30, "Transferências", 14, TXT, 700, cls="h") + t(1320, y0 + 30, "Ctrl J", 10.5, SEC, 400, "end")
          + tile(1090, y0 + 52, "#FBE4E3", "PDF", "#A5251F")
          + t(1126, y0 + 65, "Relatório-Q4.pdf", 12.5, TXT, 600)
          + t(1126, y0 + 79, "12,4 de 21 MB · 58 %", 10.5, "#0B6E83", 500, extra=' id="dlSub"')
          + wave_bar(DB)
          + '<g class="ib" id="dlP" role="button" tabindex="0" aria-label="Pausar transferência"><circle class="hit" cx="1310" cy="615" r="14"/>'
            '<g transform="translate(1310 615)"><path id="dlI" d="M-2.6 -4.5v9M2.6 -4.5v9" fill="none" stroke="#365962" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g></g>'
          + tile(1090, y0 + 116, "#E3EEF8", "ZIP", "#2F6AA8")
          + t(1126, y0 + 129, "Fotos-maré.zip", 12.5, TXT, 600) + t(1126, y0 + 143, "Concluída · 38 MB", 10.5, "#2F7F73", 500)
          + t(1320, y0 + 139, "Abrir pasta", 11, "#0B6E83", 600, "end")
          + f'<line x1="1088" y1="{y0+160}" x2="1320" y2="{y0+160}" stroke="#EDF3F1"/>'
          + t(1090, y0 + 184, "Mostrar todas as transferências", 12, "#0B6E83", 600))
    gd = (t(1090, 550, "Guardado", 14, TXT, 700, cls="h") + t(1320, 550, "2 itens", 11, SEC, 400, "end")
          + tile(1090, 566, "#E3F2EF", "★", "#2F7F73") + t(1126, 580, "Area Way Imagens", 12.5, TXT, 600) + t(1126, 595, "areaway.search/imagens", 10.5, SEC)
          + tile(1090, 610, "#EEF4F2", "★", "#4E6E74") + t(1126, 624, "Area Way Mapas", 12.5, TXT, 600) + t(1126, 639, "areaway.search/mapas", 10.5, SEC)
          + '<line x1="1088" y1="654" x2="1320" y2="654" stroke="#EDF3F1"/>' + t(1090, 678, "Ver tudo o que guardaste", 12, "#0B6E83", 600))
    ct = ('<rect x="1090" y="612" width="40" height="40" rx="13" fill="url(#avt)"/>' + t(1110, 637, "MC", 13, "#FFFFFF", 700, "middle")
          + t(1142, 629, "Marta Costa", 13.5, TXT, 700, cls="h") + t(1142, 645, "marta@pacific.app · sincronizada", 10.5, "#2F7F73", 500)
          + '<line x1="1088" y1="668" x2="1320" y2="668" stroke="#EDF3F1"/>'
          + t(1090, 692, "Definições", 12.5, MID, 500) + t(1090, 718, "Mudar de perfil", 12.5, MID, 500) + t(1090, 744, "Terminar sessão", 12.5, "#A5251F", 500))
    return "\n".join([popup("transferencias", y0, 200, 713, dl), popup("guardado", 530, 168, 677, gd), popup("conta", 590, 176, 754, ct)])


import base64 as _b64, os as _os
OCEAN = "data:image/jpeg;base64," + _b64.b64encode(open(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "ocean_v8.jpg"), "rb").read()).decode()
DEFS = '''<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#EDF4F2"/><stop offset="1" stop-color="#F7FAF9"/></linearGradient>
    <linearGradient id="hero" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0D6074"/><stop offset="0.5" stop-color="#167A89"/><stop offset="1" stop-color="#56A9A0"/></linearGradient>
    <linearGradient id="card1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#12697C"/><stop offset="1" stop-color="#5FB3A8"/></linearGradient>
    <linearGradient id="card2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8FC9C1"/><stop offset="1" stop-color="#DCEDE8"/></linearGradient>
    <linearGradient id="card3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C7D9E0"/><stop offset="1" stop-color="#EFF5F6"/></linearGradient>
    <filter id="win" x="-8%" y="-8%" width="116%" height="124%"><feDropShadow dx="0" dy="22" stdDeviation="30" flood-color="#062E3D" flood-opacity="0.18"/></filter>
    <filter id="pop" x="-12%" y="-12%" width="124%" height="140%"><feDropShadow dx="0" dy="24" stdDeviation="28" flood-color="#062E3D" flood-opacity=".32"/></filter>
    <filter id="psh" x="-30%" y="-5%" width="140%" height="110%"><feDropShadow dx="-8" dy="0" stdDeviation="12" flood-color="#062E3D" flood-opacity=".16"/></filter>
    <filter id="cardsh" x="-10%" y="-20%" width="120%" height="150%"><feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="#075C70" flood-opacity=".14"/></filter>
    <linearGradient id="cardbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#F0FAF8"/></linearGradient>
    <linearGradient id="tfn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#075C70"/><stop offset="1" stop-color="#1A7F94"/></linearGradient>
    <linearGradient id="avt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#075C70"/><stop offset="1" stop-color="#197C92"/></linearGradient>
    <linearGradient id="dockbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FAFCFC"/><stop offset="1" stop-color="#F4F9F8"/></linearGradient>
    <linearGradient id="bandbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#EAF5F2"/><stop offset="1" stop-color="#F6FBF9"/></linearGradient>
    <clipPath id="winClip"><rect x="32" y="24" width="1376" height="852" rx="16"/></clipPath>
    <clipPath id="heroClip"><rect x="72" y="92" width="1240" height="210" rx="12"/></clipPath>
    <clipPath id="cardClip"><rect x="1112" y="346" width="228" height="134" rx="14"/></clipPath>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5DB6E6"/><stop offset=".7" stop-color="#A8DAF2"/><stop offset="1" stop-color="#D5F0FA"/></linearGradient>
    <radialGradient id="sun" cx="1" cy="0" r=".7"><stop offset="0" stop-color="#8EE1FF" stop-opacity=".85"/><stop offset="1" stop-color="#8EE1FF" stop-opacity="0"/></radialGradient>
    <linearGradient id="haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9F8FD" stop-opacity="0"/><stop offset="1" stop-color="#E9F8FD" stop-opacity=".75"/></linearGradient>
    <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5CCBF2"/><stop offset=".035" stop-color="#0C7AD2"/><stop offset=".45" stop-color="#0A6EC4"/><stop offset="1" stop-color="#1A98E0"/></linearGradient>
    <linearGradient id="heroband" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#084F9E"/><stop offset=".55" stop-color="#0B6FC6"/><stop offset="1" stop-color="#2DA3E4"/></linearGradient>
    <linearGradient id="subg" x1="0" y1="178" x2="0" y2="206" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#FFF"/></linearGradient>
    <mask id="sub" maskUnits="userSpaceOnUse" x="32" y="24" width="1320" height="852"><rect x="32" y="24" width="1320" height="852" fill="url(#subg)"/></mask>
    <clipPath id="pgclip"><rect x="32" y="24" width="1320" height="852"/></clipPath>
    <clipPath id="seaclip"><rect x="32" y="184" width="1320" height="692"/></clipPath>
    <clipPath id="skyclip"><rect x="32" y="24" width="1320" height="160"/></clipPath>
    <clipPath id="bandclip"><rect x="72" y="676" width="1240" height="100" rx="20"/></clipPath>
    <!--CLIPS-->
    <style>
      text { font-family: "DM Sans","Inter",system-ui,-apple-system,sans-serif; }
      .h { font-family: "Manrope","DM Sans",system-ui,sans-serif; }
      a, .ib, .seg, .hub, .cta, .res, .xb, .dg { cursor:pointer; }
      g:focus, a:focus { outline:none; }
      .ib .hit { opacity:0; fill:#E1EDEA; }
      .ib:hover .hit { opacity:1; }
      .ib:focus-visible .hit { opacity:1; stroke:#0A6C85; stroke-width:2; }
      .srch .pill { fill:#D9EEEA; } .srch:hover .pill { fill:#C6E5E0; }
      .fld { transition:fill .12s; } .ib:hover .fld { fill:#DAE9E5; }
      .tip { opacity:0; pointer-events:none; }
      .ib:hover .tip, .ib:focus-visible .tip, .seg:hover .tip, .seg:focus-visible .tip, .hub:hover .tip, .hub:focus-visible .tip { opacity:1; }
      .seg .v { fill:#D9E8E4; stroke:#D9E8E4; } .seg:hover .v { fill:#C2DED8; stroke:#C2DED8; }
      .seg .ic { color:#365962; } .seg:hover .ic { color:#075C70; }
      .seg:focus-visible .hit2 { stroke:#0A6C85; stroke-width:2.5; }
      .hub .hb { fill:#063B4F; } .hub:hover .hb { fill:#C2453F; }
      .hub .fr { fill:none; stroke:none; } .hub:focus-visible .fr { stroke:#9FE3D8; stroke-width:5; }
      .tab .x { opacity:0; } .tab:hover .x, .tab:focus-within .x { opacity:1; }
      .xb:hover .xh { fill-opacity:1; } .xb:focus-visible .xh { fill-opacity:1; stroke:#0A6C85; stroke-width:2; }
      .chipc { cursor:pointer; } .chipc:hover .cb { fill:#383838; } .chipc:focus-visible .cb { stroke:#9FE3D8; stroke-width:2.5; }
      .cta:hover .mia { fill:#E4E7E9; }
      .cta:hover .b { fill:#0A6C85; } .cta g:focus-visible .b { stroke:#9FE3D8; stroke-width:3; }
      .res .hit { opacity:0; fill:#F2F8F6; }
      .res:hover .hit { opacity:1; } .res.on .hit { opacity:1; fill:#EAF5F3; stroke:#CFE9E5; }
      .res:focus-visible .hit { stroke:#0A6C85; stroke-width:2; }
      .res .hint { opacity:0; } .res.on .hint, .res:hover .hint { opacity:1; }
      .dg:hover .b2 { fill:#E1EDEA; } .dgx:hover .b { fill:#A8352F; }
      .dg:focus-visible .b, .dg:focus-visible .b2 { stroke:#0A6C85; stroke-width:2.5; }
      #painel, #pesquisa, #fechar, #transferencias, #guardado, #conta { display:none; }
      #painel:target, #pesquisa:target, #fechar:target, #transferencias:target, #guardado:target, #conta:target { display:inline; }
      svg.rd #pg { filter:sepia(.6) saturate(.85); }
      .pop { animation:pop .16s ease-out both; }
      @keyframes pop { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
      .caret { animation:blink 1.1s steps(1) infinite; }
      @keyframes blink { 50% { fill:transparent; } }
      .wsA { animation:wsA 9s linear infinite; } .wsB { animation:wsB 6s linear infinite reverse; }
      @keyframes wsA { to { transform:translateX(-96px); } } @keyframes wsB { to { transform:translateX(-64px); } }
      .w16 { animation:w16 1.5s linear infinite; } .w24 { animation:w24 2.6s linear infinite reverse; }
      @keyframes w16 { to { transform:translateX(-16px); } } @keyframes w24 { to { transform:translateX(-24px); } }
      @media (prefers-reduced-motion:reduce) { .pop, .caret, svg.sw .vpg, .w16, .w24, .wsA, .wsB { animation:none; } }
      #v-tabs { display:none; }
      svg.vt #v-atalhos { display:none; } svg.vt #v-tabs { display:inline; }
      svg.sw .vpg { animation:vin .16s ease-out both; }
      @keyframes vin { from { opacity:0; transform:translateY(6px); } to { opacity:1; transform:translateY(0); } }
      .pgb .d { fill:#B3C8C5; transition:fill .12s; } .pgb:hover .d { fill:#6F979B; }
      svg:not(.vt) .pg1 .d, svg.vt .pg2 .d { fill:#075C70; }
      /*VARIANT*/
    </style>
  </defs>'''

def _clip(d):
    return (f'<clipPath id="{d["id"]}"><rect x="{d["x"]}" y="{d["y"]}" width="{d["w"] * (d.get("clipf", d["frac"]) if d is not RW else 1):g}" '
            f'height="{d["h"]}" rx="{(d["h"] / 2 if d is not RW else 10):g}"/></clipPath>')


DEFS = DEFS.replace("<defs>", f'<defs>\n    <image id="awL" width="{AWL_W}" height="{AWL_H}" href="{AWL}"/>\n    <image id="awD" width="{AWD_W}" height="{AWD_H}" href="{AWD}"/>', 1)
DEFS = DEFS.replace("<!--CLIPS-->", "\n    ".join(_clip(d) for d in (PB, LB, RW, DB)))

SCRIPT = '''<script><![CDATA[
    (function () {
      var rs = [].slice.call(document.querySelectorAll('.res'));
      function cur() { for (var i = 0; i < rs.length; i++) if (rs[i].classList.contains('on')) return i; return 0; }
      function sel(i) { rs.forEach(function (r, k) { r.classList.toggle('on', k === i); r.setAttribute('aria-selected', k === i ? 'true' : 'false'); }); }
      function is(h) { return location.hash === '#' + h; }
      addEventListener('keydown', function (e) {
        var k = e.key;
        if (k === 'Escape') { location.hash = ''; return; }
        if ((e.ctrlKey || e.metaKey) && (k.toLowerCase() === 'k' || k.toLowerCase() === 'l')) { e.preventDefault(); location.hash = 'pesquisa'; return; }
        if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'b') { e.preventDefault(); location.hash = is('painel') ? '' : 'painel'; return; }
        if (is('pesquisa') && (k === 'ArrowDown' || k === 'ArrowUp')) { e.preventDefault(); var n = rs.length; sel((cur() + (k === 'ArrowDown' ? 1 : n - 1)) % n); return; }
        if (is('pesquisa') && k === 'Enter') { location.hash = ''; return; }
        var t = e.target;
        if ((k === 'Enter' || k === ' ') && t && t.getAttribute && /^(button|tab)$/.test(t.getAttribute('role'))) { e.preventDefault(); t.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
      });
      rs.forEach(function (r, k) { r.addEventListener('mouseenter', function () { sel(k); }); r.addEventListener('click', function () { location.hash = ''; }); });
      var rail = document.getElementById('rail'), svg = rail.ownerSVGElement, dots = [].slice.call(document.querySelectorAll('.pgb')), t0 = 0;
      function vista(v) {
        svg.classList.add('sw');
        svg.classList.toggle('vt', v === 'tabs');
        dots.forEach(function (d) { d.setAttribute('aria-selected', d.getAttribute('data-vista') === v ? 'true' : 'false'); });
      }
      dots.forEach(function (d) { d.addEventListener('click', function () { vista(d.getAttribute('data-vista')); }); });
      rail.addEventListener('wheel', function (e) {
        e.preventDefault();
        var n = Date.now(); if (n - t0 < 280) return; t0 = n;
        vista(svg.classList.contains('vt') ? 'atalhos' : 'tabs');
      }, { passive: false });

      var $ = function (i) { return document.getElementById(i); };
      var P = .58, pz = false, dc = document.querySelector('#dbClip rect');
      function dls() {
        dc.setAttribute('width', 150 * P);
        $('dlSub').textContent = P >= 1 ? 'Concluída · 21 MB' : (pz ? 'Em pausa · ' : '') + (21 * P).toFixed(1).replace('.', ',') + ' de 21 MB · ' + Math.round(P * 100) + ' %';
        var i = $('dlI');
        if (P >= 1) { i.setAttribute('d', 'M-4.5 0l3.2 3.4 6-6.8'); i.setAttribute('fill', 'none'); $('dlDot').setAttribute('fill', '#2F7F73'); }
        else if (pz) { i.setAttribute('d', 'M-2.5 -4.5l7 4.5-7 4.5z'); i.setAttribute('fill', '#365962'); }
        else { i.setAttribute('d', 'M-2.6 -4.5v9M2.6 -4.5v9'); i.setAttribute('fill', 'none'); }
      }
      setInterval(function () { if (!pz && P < 1) { P = Math.min(1, P + .008); dls(); } }, 250);
      $('dlP').addEventListener('click', function () { if (P < 1) { pz = !pz; dls(); } });
      var R = [['pac', 52, 36], ['lin', 68, 36], ['grp', 112, 36], ['new', 0, 0]], closed = [];
      function reflow() {
        var sp = 0, sr = 0;
        R.forEach(function (r) {
          var a = $('rp-' + r[0]), b = $('rr-' + r[0]), c = closed.indexOf(r[0]) > -1;
          [a, b].forEach(function (e, j) { if (e) { if (c) e.setAttribute('display', 'none'); else { e.removeAttribute('display'); e.setAttribute('transform', 'translate(0 ' + -(j ? sr : sp) + ')'); } } });
          if (c) { sp += r[1]; sr += r[2]; }
        });
        $('tn').textContent = 4 - closed.length;
      }
      [].forEach.call(document.querySelectorAll('[data-c]'), function (x) {
        x.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); closed.push(x.getAttribute('data-c')); reflow(); });
      });
      function reabrir() { closed.pop(); reflow(); }
      $('rp-new').addEventListener('click', reabrir);
      var sv = false;
      function bm() { sv = !sv; $('mk').setAttribute('fill', sv ? '#075C70' : 'none'); $('bkN').textContent = sv ? 3 : 2; }
      $('ac2').addEventListener('click', bm);
      $('ac1').addEventListener('click', function () { svg.classList.toggle('rd'); });
      addEventListener('keydown', function (e) {
        var k = e.key.toLowerCase();
        if (e.ctrlKey && k === 'j') { e.preventDefault(); location.hash = 'transferencias'; }
        else if (e.ctrlKey && k === 'd') { e.preventDefault(); bm(); }
        else if (e.ctrlKey && e.shiftKey && k === 't') { e.preventDefault(); reabrir(); }
      });
    })();
  ]]></script>'''

LABEL = ('Pacific Browser v8: o site ocupa quase toda a janela. À direita há um rail fino só com ícones (painel, navegação, pesquisa global; ao centro, atalhos ou separadores, que alternam com dois traços ou com a roda do rato; em baixo, guardado e conta). O botão Painel abre por cima um painel com rótulos, endereço, atalhos e a lista de separadores com grupos; o separador ativo mostra o progresso de leitura e ações (proteção, leitura, guardar, procurar), e os separadores a carregar têm uma barra de ondas animadas. No canto inferior direito, um leme em arco com Minimizar, Encaixar e Maximizar à volta de Fechar (com confirmação).')


def build(variant_css, name):
    svg = ('<?xml version="1.0" encoding="UTF-8"?>\n'
           f'<svg xmlns="http://www.w3.org/2000/svg" xml:lang="pt-PT" lang="pt-PT" viewBox="0 0 1440 900" width="1440" height="900" '
           f'class="vt" role="group" aria-label="{LABEL}">\n  '
           + DEFS.replace("/*VARIANT*/", variant_css) + '\n'
           '  <rect width="1440" height="900" fill="url(#bg)"/>\n'
           '  <circle cx="110" cy="850" r="320" fill="none" stroke="#DCEAE7" stroke-opacity=".5"/>\n'
           '  <circle cx="1360" cy="60" r="270" fill="none" stroke="#DCEAE7" stroke-opacity=".45"/>\n'
           '  <g filter="url(#win)"><rect x="32" y="24" width="1376" height="852" rx="16" fill="#FFFFFF"/></g>\n'
           '  <g clip-path="url(#winClip)">\n'
           '<!-- PÁGINA (1320 px de largura útil) -->\n' + '<g id="pg">' + page() + '</g>' + '\n'
           '<!-- PAINEL sobreposto -->\n' + painel() + '\n'
           '<!-- RAIL -->\n' + rail() + '\n  </g>\n'
           '<!-- PESQUISA -->\n' + pesquisa() + popups() + '\n'
           '<!-- CONFIRMAÇÃO AO FECHAR -->\n' + fechar() + '\n  ' + SCRIPT + '\n</svg>\n')
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        f.write(svg)


def build_engine(name):
    svg = ('<?xml version="1.0" encoding="UTF-8"?>\n'
           '<svg xmlns="http://www.w3.org/2000/svg" xml:lang="pt-PT" lang="pt-PT" viewBox="32 24 1320 852" width="1320" height="852" '
           'role="group" aria-label="Area Way Search 2: página inicial do motor de busca, com céu e mar, logótipo, barra de pesquisa com microfone, lente e Modo IA, dois cartões (Modo IA e Criar imagens) e separadores Tudo, Imagens, Notícias, Mapas e Vídeos.">\n  '
           + DEFS.replace("/*VARIANT*/", "") + '\n<g id="pg">' + page() + '</g>\n</svg>\n')
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        f.write(svg)

STATIC = ".pop, .caret { animation:none; }"
build("", "pacific-browser-v8.svg")
build("#painel { display:inline; } " + STATIC, "pacific-browser-v8-painel-aberto.svg")
build("#pesquisa { display:inline; } " + STATIC, "pacific-browser-v8-pesquisa-aberta.svg")
build(STATIC, "pacific-browser-v8-separadores.svg")
build("#transferencias { display:inline; } " + STATIC, "pacific-browser-v8-transferencias.svg")
build_engine("area-way-search-2.svg")
print("ok")
