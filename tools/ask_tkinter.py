"""Ask Python's real turtle window what the one in dewcode ought to hold.

    python tools/ask_tkinter.py            (it needs tkinter, and a screen or xvfb-run)

tests/tkinters_answers.json has small programs, each a way of using the turtle.
This runs each with python/stdlib/turtle.py in a window of tkinter's, and
writes down beside it every item on the canvas at its end. It also asks
tkinter what each of its colours is. tests/test_turtle.py runs the same
programs on python/dewcode_window.py, which is to hold the same.

To try another way of using the turtle, add its program there and run this.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ANSWERS = ROOT / "tests" / "tkinters_answers.json"


def ask(code: str) -> dict:
    """What the window holds once this code has run in it."""
    sys.path.insert(0, str(ROOT / "python" / "stdlib"))
    import turtle
    names = {"__name__": "__main__"}
    exec(code, names)
    canvas = turtle.Turtle._screen.cv._canvas
    canvas.update_idletasks()

    def colour(name):
        return number(canvas, name) if name else ""

    items = []
    for n in canvas.find_all():
        kind = canvas.type(n)
        item = {"kind": kind, "at": [round(place, 2) + 0.0 for place in canvas.coords(n)]}
        if kind != "image":
            item["fill"] = colour(canvas.itemcget(n, "fill"))
        if kind == "polygon":
            item["outline"] = colour(canvas.itemcget(n, "outline"))
        if kind in ("line", "polygon"):
            item["width"] = float(canvas.itemcget(n, "width"))
        if kind == "text":
            item |= {"text": canvas.itemcget(n, "text"), "anchor": canvas.itemcget(n, "anchor")}
        items.append(item)
    return {"said": repr(names.get("said")), "paper": colour(canvas.cget("bg")), "items": items}


def number(widget, colour) -> str:
    return "#" + "".join(f"{part >> 8:02x}" for part in widget.winfo_rgb(colour))


def colours(names) -> dict:
    import tkinter
    root = tkinter.Tk()
    return {name: number(root, name) for name in names}


if __name__ == "__main__":
    answers = json.loads(ANSWERS.read_text(encoding="utf-8"))
    if len(sys.argv) > 1:   # one program, in a Python of its own
        print(json.dumps(ask(answers["programs"][sys.argv[1]]["code"])))
        sys.exit()
    for name, program in answers["programs"].items():
        done = subprocess.run([sys.executable, __file__, name], capture_output=True, text=True, check=True)
        program |= json.loads(done.stdout)
    answers["colours"] = colours(answers["colours"])
    lines = [f' {json.dumps(name)}: {{"code": {json.dumps(program["code"])}, "said": {json.dumps(program["said"])}, "paper": "{program["paper"]}", "items": [\n  '
             + ",\n  ".join(json.dumps(item) for item in program["items"]) + "]}" for name, program in answers["programs"].items()]
    ANSWERS.write_text('{"programs": {\n' + ",\n".join(lines) + '},\n"colours": ' + json.dumps(answers["colours"]) + "}\n", encoding="utf-8")
    print(f"{len(answers['programs'])} programs and {len(answers['colours'])} colours")
