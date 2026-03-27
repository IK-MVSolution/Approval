from __future__ import annotations

from pathlib import Path
import subprocess


PARTS = [
    {
        "key": "part1",
        "lines": [
            "Part 1 : Initial change request",
            "and Preliminary Impact or",
            "concerned Assessment",
        ],
        "width": 320,
    },
    {
        "key": "part2",
        "lines": [
            "Part 2 :",
            "Implement",
            "request change",
        ],
        "width": 245,
    },
    {
        "key": "part31",
        "lines": [
            "Part 3.1 : TNHK",
            "PCN Review result and",
            "preliminary approval",
        ],
        "width": 270,
    },
    {
        "key": "part32",
        "lines": [
            "Part 3.2 : Review",
            "result and final",
            "approval",
        ],
        "width": 245,
    },
    {
        "key": "part4",
        "lines": [
            "Part 4 : Closure",
            "change request",
        ],
        "width": 220,
    },
]

PREVIOUS_FILL = "#7dd39d"
ACTIVE_FILL = "#08b952"
UPCOMING_FILL = "#d9d9d9"
PREVIOUS_TEXT = "#0a2f1c"
ACTIVE_TEXT = "#ffffff"
UPCOMING_TEXT = "#121212"
PREVIOUS_BORDER = "#0c4f31"
ACTIVE_BORDER = "#053b24"
UPCOMING_BORDER = "#17384b"
GAP = 8
HEIGHT = 98
TIP = 36
NOTCH = 26
STROKE = 4
PADDING_LEFT_FIRST = 22
PADDING_LEFT_OTHER = 30
FONT_FAMILY = "Arial, Helvetica, sans-serif"


def arrow_points(x: int, y: int, width: int, height: int, first: bool) -> str:
    right_base = x + width - TIP
    right_tip = x + width
    bottom = y + height
    mid_y = y + (height // 2)
    if first:
        points = [
            (x, y),
            (right_base, y),
            (right_tip, mid_y),
            (right_base, bottom),
            (x, bottom),
        ]
    else:
        points = [
            (x + NOTCH, mid_y),
            (x, y),
            (right_base, y),
            (right_tip, mid_y),
            (right_base, bottom),
            (x, bottom),
        ]
    return " ".join(f"{px},{py}" for px, py in points)


def line_block(lines: list[str], x: int, y: int, fill: str) -> str:
    line_height = 18
    font_size = 14
    center_y = y + 39
    start_y = center_y - ((len(lines) - 1) * line_height) / 2 + 5
    segments = []
    for index, line in enumerate(lines):
        baseline = start_y + (index * line_height)
        segments.append(
            f'<text x="{x}" y="{baseline}" font-family="{FONT_FAMILY}" font-size="{font_size}" '
            f'font-weight="700" fill="{fill}">{line}</text>'
        )
    return "".join(segments)


def build_svg(active_part_key: str) -> str:
    width = sum(part["width"] for part in PARTS) + (len(PARTS) - 1) * GAP
    inner_height = HEIGHT - 2 * STROKE
    y = STROKE // 2
    x = 0
    active_index = next((index for index, part in enumerate(PARTS) if part["key"] == active_part_key), 0)
    shapes: list[str] = []
    text_items: list[str] = []

    for index, part in enumerate(PARTS):
        if index < active_index:
            fill = PREVIOUS_FILL
            text = PREVIOUS_TEXT
            border = PREVIOUS_BORDER
        elif index == active_index:
            fill = ACTIVE_FILL
            text = ACTIVE_TEXT
            border = ACTIVE_BORDER
        else:
            fill = UPCOMING_FILL
            text = UPCOMING_TEXT
            border = UPCOMING_BORDER

        points = arrow_points(x, y, part["width"], inner_height, first=index == 0)
        shapes.append(
            f'<polygon points="{points}" fill="{fill}" stroke="{border}" stroke-width="{STROKE}" />'
        )
        padding_left = PADDING_LEFT_FIRST if index == 0 else PADDING_LEFT_OTHER
        text_items.append(line_block(part["lines"], x + padding_left, y + 6, text))
        x += part["width"] + GAP

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{HEIGHT}" viewBox="0 0 {width} {HEIGHT}">'
        + "".join(shapes)
        + "".join(text_items)
        + "</svg>"
    )


def main() -> None:
    project_root = Path(__file__).resolve().parents[2]
    output_dir = project_root / "frontend" / "public" / "email-progress"
    output_dir.mkdir(parents=True, exist_ok=True)

    for part in PARTS:
        key = part["key"]
        svg_path = output_dir / f"internal-change-progress-{key}.svg"
        png_path = output_dir / f"internal-change-progress-{key}.png"
        svg_path.write_text(build_svg(key), encoding="utf-8")
        subprocess.run(
            ["sips", "-s", "format", "png", str(svg_path), "--out", str(png_path)],
            check=True,
            capture_output=True,
            text=True,
        )
        print(f"generated {png_path}")


if __name__ == "__main__":
    main()
