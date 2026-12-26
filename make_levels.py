#!/usr/bin/env python3
"""Turns the app's level packs into the web game's compact files.

Only needed when the packs change:  python3 make_levels.py
Reads  ../games/pipes/src/main/assets/packs/*.json
Writes pipes/levels/*.txt and the pack list between the markers in pipes/index.html

One level per line:  <rows><cols> <dots> [extras]
Every number is one character of A below, a cell is two of them (row, column). Dots are four
characters per colour, or comma separated when a colour has three dots. Extras are a letter and
cells: x missing cells, b bridges, p portal pairs, w wrap-around pairs, h hexagonal board.
"""
import json
import pathlib
import re

A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
HERE = pathlib.Path(__file__).resolve().parent
PACKS = HERE.parent / "games/pipes/src/main/assets/packs"
SHAPES = {  # file name: (German, English)
    "tower": ("Turm", "Tower"), "hourglass": ("Sanduhr", "Hourglass"), "blob": ("Klecks", "Blob"),
    "inkblot": ("Tintenfleck", "Inkblot"), "walls": ("Mauern", "Walls"),
    "blockers": ("Hindernisse", "Blockers"), "bridges": ("Brücken", "Bridges"),
    "hexes": ("Sechsecke", "Hexes"), "portals": ("Portale", "Portals"),
    "triplets": ("Drillinge", "Triplets"), "wrap": ("Randsprung", "Wrap"),
}
KNOWN = {"id", "rows", "cols", "endpoints", "optimalMoves", "cells", "bridges", "portals", "extraEdges", "grid"}
MAX_DAILY_SIDE = 14  # DailyLevels.MAX_DAILY_SIDE


def cells(items):
    return "".join(A[r] + A[c] for r, c in items)


def line(level):
    assert set(level) <= KNOWN, set(level) - KNOWN
    dots = level["endpoints"]
    assert [d["color"] for d in dots] == list(range(len(dots))) and level["optimalMoves"] == len(dots)
    pairs = all(len(d["cells"]) == 2 for d in dots)
    out = [A[level["rows"]] + A[level["cols"]], ("" if pairs else ",").join(cells(d["cells"]) for d in dots)]
    if "cells" in level:
        have = {tuple(c) for c in level["cells"]}
        gone = [(r, c) for r in range(level["rows"]) for c in range(level["cols"]) if (r, c) not in have]
        if gone:
            out.append("x" + cells(gone))
    for key, letter in (("portals", "p"), ("extraEdges", "w")):
        if level.get(key):
            out.append(letter + "".join(cells(pair) for pair in level[key]))
    if level.get("bridges"):
        out.append("b" + cells(level["bridges"]))
    if level.get("grid") == "hex":
        out.append("h")
    return " ".join(out)


def custom(level):
    """LevelData.isCustomTopology: such boards never become a daily puzzle."""
    return any(level.get(k) for k in ("bridges", "portals", "extraEdges", "grid")) or any(
        len(d["cells"]) != 2 for d in level["endpoints"])


def main():
    names = [f"{n}x{n}" for n in range(5, 41)] + list(SHAPES)
    assert {p.stem for p in PACKS.glob("*.json")} == set(names)
    links = {False: [], True: []}
    for name in names:
        levels = json.loads((PACKS / f"{name}.json").read_text())["levels"]
        (HERE / "pipes/levels" / f"{name}.txt").write_text("\n".join(map(line, levels)) + "\n")
        daily = {max(l["rows"], l["cols"]) <= MAX_DAILY_SIDE and not custom(l) for l in levels}
        assert len(daily) == 1, name  # the web game decides per pack
        shape = SHAPES.get(name)
        title = f'<span lang="de">{shape[0]}</span><span lang="en">{shape[1]}</span>' if shape else name.replace("x", "×")
        links[bool(shape)].append(
            f'<a href="#{name}" data-n="{len(levels)}" data-rows="{levels[0]["rows"]}"{" data-daily" if daily.pop() else ""}>'
            f'<b>{title}</b> <i>0/{len(levels)}</i><progress max="{len(levels)}" value="0"></progress></a>')
    page = HERE / "pipes/index.html"
    if page.exists():
        text = page.read_text()
        for mark, special in (("sizes", False), ("shapes", True)):
            text = re.sub(rf"(<!-- {mark} -->).*?(<!-- /{mark} -->)",
                          lambda m: m[1] + "\n" + "\n".join(links[special]) + "\n" + m[2], text, flags=re.S)
        page.write_text(text)


main()
