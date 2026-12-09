#!/usr/bin/env python3
"""Generuoja README diagramas (SVG). Paleidimas: python3 docs/diagrams/generate.py"""
import os
import sys
from xml.sax.saxutils import escape

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)

SANS = "Segoe UI, Helvetica Neue, Helvetica, Arial, sans-serif"
MONO = "SFMono-Regular, Consolas, Menlo, Liberation Mono, monospace"

ACTOR = {"U": "#2563eb", "V": "#ea580c", "A": "#7c3aed", "S": "#334155", "UV": "#475569"}
ACTOR_NAME = {"U": "Užsakovas", "V": "Vykdytojas", "A": "Arbitras", "S": "Sutartis"}
# fill, border, text
KIND = {
    "state": ("#f1f5f9", "#64748b", "#1e293b"),
    "next": ("#eff6ff", "#3b82f6", "#1e3a8a"),
    "cancel": ("#fef2f2", "#dc2626", "#7f1d1d"),
    "complete": ("#f0fdf4", "#16a34a", "#14532d"),
    "resolve": ("#f0fdfa", "#0d9488", "#134e4a"),
    "neutral": ("#f8fafc", "#94a3b8", "#334155"),
}


def tw(text, size, mono=False):
    return len(text) * size * (0.61 if mono else 0.58)


def markers(colors):
    out = []
    for key, col in colors.items():
        out.append(
            f'<marker id="ah-{key}" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="12" '
            f'markerHeight="12" markerUnits="userSpaceOnUse" orient="auto">'
            f'<path d="M1,1 L11,6 L1,11 z" fill="{col}"/></marker>'
        )
    return "<defs>" + "".join(out) + "</defs>"


def text(x, y, s, size=14, color="#0f172a", anchor="middle", weight="normal", mono=False,
         halo=None, italic=False):
    fam = MONO if mono else SANS
    extra = ""
    if halo:
        extra = f' stroke="{halo}" stroke-width="6" stroke-linejoin="round" paint-order="stroke"'
    style = ' font-style="italic"' if italic else ""
    return (f'<text x="{x:.1f}" y="{y:.1f}" font-family="{fam}" font-size="{size}" fill="{color}" '
            f'text-anchor="{anchor}" font-weight="{weight}"{style}{extra}>{escape(s)}</text>')


def svg(w, h, body, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" '
            f'role="img" aria-label="{escape(title)}">\n<title>{escape(title)}</title>\n'
            f'<rect x="0" y="0" width="{w}" height="{h}" rx="14" fill="#ffffff"/>\n'
            + "\n".join(body) + "\n</svg>\n")


# ---------------------------------------------------------------- sequence diagrams

def sequence(fname, title, cols, steps, width):
    """cols: {actor: x}. steps: list of ("msg", [...]) / ("note", text, kind) /
    ("group", header, [(label, kind, steps)])."""
    bands, arrows, labels, notes, strips = [], [], [], [], []
    y = 112

    def do_steps(items, bg):
        nonlocal y
        for st in items:
            if st[0] == "msg":
                extra = 18 * max(m["label"].count("\n") for m in st[1])
                ay = y + 34 + extra
                for m in st[1]:
                    frm, to, lab = m["from"], m["to"], m["label"]
                    x1, x2 = cols[frm], cols[to]
                    d = 1 if x2 > x1 else -1
                    col = ACTOR[frm if frm != "S" else to]
                    key = frm if frm != "S" else to
                    dash = ' stroke-dasharray="7 5"' if m.get("ret") else ""
                    arrows.append(
                        f'<line x1="{x1 + d * 2}" y1="{ay}" x2="{x2 - d * 2}" y2="{ay}" stroke="{col}" '
                        f'stroke-width="2"{dash} marker-end="url(#ah-{key})"/>')
                    cx = m.get("cx", (x1 + x2) / 2)
                    for k, line in enumerate(reversed(lab.split("\n"))):
                        labels.append(text(cx, ay - 9 - 18 * k, line, 14, col, weight="600",
                                           mono=not m.get("ret"), halo=bg))
                y += 50 + extra
            elif st[0] == "note":
                _, s, kind = st
                fill, border, tcol = KIND[kind]
                w = tw(s, 13.5) + 32
                x = cols["S"] - w / 2
                notes.append(
                    f'<rect x="{x:.1f}" y="{y + 8}" width="{w:.1f}" height="32" rx="8" fill="{fill}" '
                    f'stroke="{border}" stroke-width="1.5"/>')
                notes.append(text(cols["S"], y + 29, s, 13.5, tcol, weight="600"))
                y += 48
            elif st[0] == "group":
                _, header, branches = st
                strips.append(f'<rect x="16" y="{y + 4}" width="{width - 32}" height="26" fill="#ffffff"/>')
                labels.append(text(24, y + 22, header, 13, "#64748b", anchor="start", italic=True))
                y += 32
                for i, (lab, kind, inner) in enumerate(branches, 1):
                    top = y
                    fill, border, tcol = KIND[kind]
                    y += 36
                    do_steps(inner, "#f8fafc")
                    y += 8
                    bands.append(
                        f'<rect x="16" y="{top}" width="{width - 32}" height="{y - top}" rx="10" '
                        f'fill="#f8fafc" stroke="#e2e8f0"/>')
                    strips.append(
                        f'<path d="M22,{top + 1} H{width - 26} a9,9 0 0 1 9,9 V{top + 32} H22 Z" fill="{fill}"/>'
                        f'<line x1="22" y1="{top + 32}" x2="{width - 17}" y2="{top + 32}" stroke="{border}" '
                        f'stroke-opacity="0.35"/>'
                        f'<rect x="16" y="{top}" width="6" height="{y - top}" rx="3" fill="{border}"/>')
                    labels.append(text(34, top + 22, f"{i}. {lab}", 14, tcol,
                                       anchor="start", weight="700"))
                    y += 12

    do_steps(steps, "#ffffff")
    bottom = y + 6
    life, heads = [], []
    for a, x in cols.items():
        col = ACTOR[a]
        life.append(f'<line x1="{x}" y1="96" x2="{x}" y2="{bottom}" stroke="{col}" stroke-opacity="0.45" '
                    f'stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/>')
        name = ACTOR_NAME[a]
        w = tw(name, 15) + 36
        r = 6 if a == "S" else 20
        heads.append(f'<rect x="{x - w / 2:.1f}" y="58" width="{w:.1f}" height="38" rx="{r}" fill="{col}"/>')
        heads.append(text(x, 82, name, 15, "#ffffff", weight="700"))
    body = [markers(ACTOR), text(24, 36, title, 18, "#0f172a", anchor="start", weight="700")]
    body += bands + life + strips + heads + arrows + notes + labels
    with open(os.path.join(OUT, fname), "w") as f:
        f.write(svg(width, bottom + 18, body, title))


def M(frm, to, label, **kw):
    return dict({"from": frm, "to": to, "label": label}, **kw)


ONE = "Įvyksta tik vienas iš variantų:"
std = {"U": 150, "S": 480, "V": 850}

sequence("seka-1-sukurimas.svg", "2.1. Sukūrimas ir priėmimas (Funded)", std, [
    ("msg", [M("U", "S", "createJob + ETH")]),
    ("note", "Funded – įmoka užrakinta sutartyje", "state"),
    ("group", ONE, [
        ("Užsakovas atšaukia nepriimtą darbą", "cancel", [
            ("msg", [M("U", "S", "cancelJob")]),
            ("note", "Cancelled – visa įmoka užsakovui → 2.5", "cancel")]),
        ("Vykdytojas atsisako", "cancel", [
            ("msg", [M("V", "S", "refundClient")]),
            ("note", "Cancelled – visa įmoka užsakovui → 2.5", "cancel")]),
        ("Vykdytojas priima iki darbo termino", "next", [
            ("msg", [M("V", "S", "acceptJob")]),
            ("note", "InProgress → 2.2", "next")]),
    ]),
], 1000)

sequence("seka-2-vykdymas.svg", "2.2. Vykdymas (InProgress)", std, [
    ("note", "InProgress", "state"),
    ("group", ONE, [
        ("Vykdytojas pateikia rezultatą iki darbo termino", "next", [
            ("msg", [M("V", "S", "submitWork(workHash)")]),
            ("note", "Submitted → 2.3", "next")]),
        ("Darbo terminas praėjo, rezultatas nepateiktas", "cancel", [
            ("msg", [M("U", "S", "refundExpiredJob")]),
            ("note", "Cancelled – visa įmoka užsakovui → 2.5", "cancel")]),
        ("Vykdytojas atsisako", "cancel", [
            ("msg", [M("V", "S", "refundClient")]),
            ("note", "Cancelled – visa įmoka užsakovui → 2.5", "cancel")]),
    ]),
], 1000)

sequence("seka-3-perziura.svg", "2.3. Peržiūra (Submitted)", std, [
    ("note", "Submitted – prasideda peržiūros terminas", "state"),
    ("group", ONE, [
        ("Užsakovas patvirtina rezultatą", "complete", [
            ("msg", [M("U", "S", "approveWork")]),
            ("note", "Completed – visa suma vykdytojui → 2.5", "complete")]),
        ("Peržiūros terminas praėjo be atsakymo", "complete", [
            ("msg", [M("V", "S", "claimAfterDeadline")]),
            ("note", "Completed – visa suma vykdytojui → 2.5", "complete")]),
        ("Vykdytojas atsisako", "cancel", [
            ("msg", [M("V", "S", "refundClient")]),
            ("note", "Cancelled – visa įmoka užsakovui → 2.5", "cancel")]),
        ("Ginčas per peržiūros terminą (pradeda bet kuri šalis)", "next", [
            ("msg", [M("U", "S", "openDispute"), M("V", "S", "openDispute")]),
            ("note", "Disputed → 2.4", "next")]),
    ]),
], 1000)

disp = {"U": 150, "S": 480, "A": 690, "V": 850}
sequence("seka-4-gincas.svg", "2.4. Ginčas (Disputed)", disp, [
    ("note", "Disputed – arbitrui skiriamos 7 dienos", "state"),
    ("group", ONE, [
        ("Arbitras sprendžia per 7 dienas", "resolve", [
            ("msg", [M("A", "S", "resolveDispute\n(freelancerAmount)")]),
            ("note", "Resolved – freelancerAmount vykdytojui, likutis užsakovui → 2.5", "resolve")]),
        ("Arbitras neatsako 7 dienas (kviečia bet kuri šalis)", "resolve", [
            ("msg", [M("U", "S", "expireDispute"), M("V", "S", "expireDispute", cx=770)]),
            ("note", "Resolved – suma pusiau, nelyginis wei užsakovui → 2.5", "resolve")]),
        ("Vykdytojas atsisako", "cancel", [
            ("msg", [M("V", "S", "refundClient", cx=770)]),
            ("note", "Cancelled – visa įmoka užsakovui → 2.5", "cancel")]),
    ]),
], 1000)

sequence("seka-5-atsiemimas.svg", "2.5. Lėšų atsiėmimas", std, [
    ("note", "Completed, Cancelled arba Resolved – dalys įrašytos į balances", "state"),
    ("group", "Kiekvienas gavėjas atsiima atskirai, kai jam skirta lėšų:", [
        ("Užsakovui skirta grąža", "neutral", [
            ("msg", [M("U", "S", "withdraw")]),
            ("msg", [M("S", "U", "Grąžinamos lėšos", ret=True)])]),
        ("Vykdytojui skirta mokėjimo dalis", "neutral", [
            ("msg", [M("V", "S", "withdraw")]),
            ("msg", [M("S", "V", "Skirta mokėjimo dalis", ret=True)])]),
    ]),
], 1000)


# ---------------------------------------------------------------- state diagram

def states(fname):
    W, H = 1000, 760
    cx, bw, bh = 520, 180, 52
    rows = {"Funded": 120, "InProgress": 250, "Submitted": 380, "Disputed": 510, "Resolved": 640}
    body = [markers({"g": "#475569"}),
            text(24, 36, "3. Darbo būsenos", 18, "#0f172a", anchor="start", weight="700")]
    lines, labs, boxes = [], [], []

    def arrow(x1, y1, x2, y2):
        lines.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#475569" stroke-width="2" '
                     f'marker-end="url(#ah-g)"/>')

    def fn(x, y, parts, anchor="start"):
        # parts: list of (text, actor) on one line; drawn as tspans
        fam = MONO
        sp = "".join(f'<tspan fill="{ACTOR[a]}">{escape(t)}</tspan>' for t, a in parts)
        labs.append(f'<text x="{x}" y="{y}" font-family="{fam}" font-size="14" font-weight="600" '
                    f'text-anchor="{anchor}" fill="#475569">{sp}</text>')

    def box(name, x, y, kind, w=bw, h=bh, final=False, sub=None):
        fill, border, tcol = KIND[kind]
        boxes.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{fill}" '
                     f'stroke="{border}" stroke-width="{3 if final else 2}"/>')
        if final:
            boxes.append(f'<rect x="{x + 5}" y="{y + 5}" width="{w - 10}" height="{h - 10}" rx="8" '
                         f'fill="none" stroke="{border}" stroke-width="1"/>')
        if sub:
            boxes.append(text(x + w / 2, y + h / 2 - 3, name, 16, tcol, weight="700"))
            boxes.append(text(x + w / 2, y + h / 2 + 16, sub, 12.5, tcol))
        else:
            boxes.append(text(x + w / 2, y + h / 2 + 6, name, 16, tcol, weight="700"))

    # start
    boxes.append(f'<circle cx="{cx}" cy="62" r="9" fill="#0f172a"/>')
    arrow(cx, 72, cx, rows["Funded"] - 2)
    fn(cx + 14, 101, [("createJob", "U")])

    left = cx - bw / 2
    for name in ["Funded", "InProgress", "Submitted", "Disputed"]:
        box(name, left, rows[name], "state")
    box("Resolved", left, rows["Resolved"], "resolve", final=True, sub="padalijimas")

    vert = [("Funded", "InProgress", [[("acceptJob", "V")]]),
            ("InProgress", "Submitted", [[("submitWork", "V")]]),
            ("Submitted", "Disputed", [[("openDispute", "UV")]]),
            ("Disputed", "Resolved", [[("resolveDispute", "A"), (" /", "UV")], [("expireDispute", "UV")]])]
    for a, b, lab in vert:
        y1, y2 = rows[a] + bh, rows[b]
        arrow(cx, y1 + 2, cx, y2 - 2)
        mid = (y1 + y2) / 2
        if len(lab) == 1:
            fn(cx + 14, mid + 5, lab[0])
        else:
            fn(cx + 14, mid - 4, lab[0])
            fn(cx + 14, mid + 14, lab[1])

    # Completed on the right of Submitted
    cy_s = rows["Submitted"] + bh / 2
    comp_x = 800
    box("Completed", comp_x, rows["Submitted"] - 8, "complete", w=180, h=bh + 16, final=True,
        sub="visa suma vykdytojui")
    arrow(left + bw + 2, cy_s, comp_x - 2, cy_s)
    mid = (left + bw + comp_x) / 2
    fn(mid, cy_s - 28, [("approveWork", "U"), (" /", "UV")], anchor="middle")
    fn(mid, cy_s - 10, [("claimAfterDeadline", "V")], anchor="middle")

    # Cancelled bar on the left
    bx, bwid = 30, 190
    top, bot = rows["Funded"] - 8, rows["Disputed"] + bh + 8
    fill, border, tcol = KIND["cancel"]
    boxes.append(f'<rect x="{bx}" y="{top}" width="{bwid}" height="{bot - top}" rx="12" fill="{fill}" '
                 f'stroke="{border}" stroke-width="3"/>')
    boxes.append(f'<rect x="{bx + 5}" y="{top + 5}" width="{bwid - 10}" height="{bot - top - 10}" rx="8" '
                 f'fill="none" stroke="{border}" stroke-width="1"/>')
    my = (top + bot) / 2
    boxes.append(text(bx + bwid / 2, my - 4, "Cancelled", 16, tcol, weight="700"))
    boxes.append(text(bx + bwid / 2, my + 16, "visa įmoka užsakovui", 12.5, tcol))
    lefts = {"Funded": [[("cancelJob", "U"), (" /", "UV")], [("refundClient", "V")]],
             "InProgress": [[("refundExpiredJob", "U"), (" /", "UV")], [("refundClient", "V")]],
             "Submitted": [[("refundClient", "V")]],
             "Disputed": [[("refundClient", "V")]]}
    for name, lab in lefts.items():
        y = rows[name] + bh / 2
        arrow(left - 2, y, bx + bwid + 2, y)
        mid = (left + bx + bwid) / 2
        if len(lab) == 1:
            fn(mid, y - 10, lab[0], anchor="middle")
        else:
            fn(mid, y - 28, lab[0], anchor="middle")
            fn(mid, y - 10, lab[1], anchor="middle")

    # legend
    ly = 724
    items = [("Užsakovas", "U"), ("Vykdytojas", "V"), ("Arbitras", "A"), ("bet kuri šalis", "UV")]
    labs.append(text(30, ly, "Funkcijos spalva – kas ją kviečia:", 13, "#475569", anchor="start"))
    x = 262
    for s, a in items:
        labs.append(f'<rect x="{x}" y="{ly - 11}" width="12" height="12" rx="3" fill="{ACTOR[a]}"/>')
        labs.append(text(x + 18, ly, s, 13, "#334155", anchor="start"))
        x += 18 + tw(s, 13) + 26
    labs.append(f'<rect x="{x + 10}" y="{ly - 13}" width="22" height="16" rx="4" fill="#fff" '
                f'stroke="#64748b" stroke-width="3"/><rect x="{x + 13}" y="{ly - 10}" width="16" height="10" '
                f'rx="2" fill="none" stroke="#64748b"/>')
    labs.append(text(x + 40, ly, "galutinė būsena", 13, "#334155", anchor="start"))

    body += lines + boxes + labs
    with open(os.path.join(OUT, fname), "w") as f:
        f.write(svg(W, H, body, "Darbo būsenos"))


states("busenos.svg")
print("ok")
