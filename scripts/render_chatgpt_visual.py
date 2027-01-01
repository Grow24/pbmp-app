#!/usr/bin/env python3
"""Render ChatGPT cards and tables as PNG files for WhatsApp."""

import json
import sys
from io import BytesIO

from PIL import Image, ImageDraw, ImageFont

FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
]
BOLD_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
]

TONES = {
    "blue": ((239, 246, 255), (37, 99, 235)),
    "green": ((236, 253, 245), (16, 185, 129)),
    "purple": ((250, 245, 255), (147, 51, 234)),
    "slate": ((248, 250, 252), (100, 116, 139)),
}


def load_font(size, bold=False):
    for path in BOLD_CANDIDATES if bold else FONT_CANDIDATES:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def wrap_text(draw, text, font, width):
    words = str(text or "").replace("\n", " ").split()
    if not words:
        return [""]
    lines = []
    current = words[0]
    for word in words[1:]:
        trial = current + " " + word
        if draw.textlength(trial, font=font) <= width:
            current = trial
        else:
            lines.append(current)
            current = word
    lines.append(current)
    return lines


def text_height(lines, size, gap=4):
    return max(1, len(lines)) * (size + gap)


def render_cards(spec):
    title = str(spec.get("title") or "").strip()
    subtitle = str(spec.get("subtitle") or "").strip()
    items = spec.get("items") or []
    columns = max(1, min(3, int(spec.get("columns") or min(3, max(1, len(items))) or 1)))
    width = 1080
    pad = 28
    gap = 16
    inner = width - pad * 2
    card_w = (inner - gap * (columns - 1)) // columns
    title_font = load_font(28, bold=True)
    sub_font = load_font(16)
    item_title_font = load_font(18, bold=True)
    item_body_font = load_font(15)
    probe = Image.new("RGB", (width, 100), "white")
    draw = ImageDraw.Draw(probe)

    header_h = 24
    if title:
        header_h += 36
    if subtitle:
        header_h += 26

    wrapped_items = []
    card_h = 0
    for item in items:
        heading = wrap_text(draw, item.get("title") or "", item_title_font, card_w - 28)
        body = wrap_text(draw, item.get("body") or "", item_body_font, card_w - 28)
        height = 24 + text_height(heading, 18) + 8 + text_height(body, 15)
        wrapped_items.append((heading, body, height, item.get("tone") or "slate"))
        card_h = max(card_h, height)

    rows = (len(wrapped_items) + columns - 1) // columns if wrapped_items else 0
    height = pad + header_h + (rows * card_h + max(0, rows - 1) * gap) + pad
    image = Image.new("RGB", (width, max(height, 160)), "white")
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((8, 8, width - 9, image.height - 9), radius=24, outline=(226, 232, 240), width=2)

    y = pad
    if title:
        tw = draw.textlength(title, font=title_font)
        draw.text(((width - tw) / 2, y), title, fill=(15, 23, 42), font=title_font)
        y += 36
    if subtitle:
        sw = draw.textlength(subtitle, font=sub_font)
        draw.text(((width - sw) / 2, y), subtitle, fill=(100, 116, 139), font=sub_font)
        y += 28
    y += 8

    for index, (heading, body, _height, tone) in enumerate(wrapped_items):
        row = index // columns
        col = index % columns
        x = pad + col * (card_w + gap)
        top = y + row * (card_h + gap)
        fill, accent = TONES.get(tone, TONES["slate"])
        draw.rounded_rectangle((x, top, x + card_w, top + card_h), radius=16, fill=fill, outline=accent, width=2)
        ty = top + 14
        for line in heading:
            lw = draw.textlength(line, font=item_title_font)
            draw.text((x + (card_w - lw) / 2, ty), line, fill=(15, 23, 42), font=item_title_font)
            ty += 22
        ty += 6
        for line in body:
            lw = draw.textlength(line, font=item_body_font)
            draw.text((x + (card_w - lw) / 2, ty), line, fill=(51, 65, 85), font=item_body_font)
            ty += 19

    out = BytesIO()
    image.save(out, format="PNG")
    return out.getvalue()


def render_table(spec):
    headers = [str(cell or "") for cell in (spec.get("headers") or [])]
    rows = [[str(cell or "") for cell in row] for row in (spec.get("rows") or [])]
    columns = max(len(headers), max((len(row) for row in rows), default=0), 1)
    headers += [""] * (columns - len(headers))
    rows = [row + [""] * (columns - len(row)) for row in rows]
    width = 1200
    pad = 20
    col_w = (width - pad * 2) // columns
    header_font = load_font(16, bold=True)
    cell_font = load_font(15)
    probe = Image.new("RGB", (width, 100), "white")
    draw = ImageDraw.Draw(probe)

    def row_lines(values, font):
        wrapped = [wrap_text(draw, value, font, col_w - 20) for value in values]
        height = 16 + max(text_height(lines, 16 if font == header_font else 15) for lines in wrapped)
        return wrapped, height

    header_wrapped, header_h = row_lines(headers, header_font)
    body = [row_lines(row, cell_font) for row in rows]
    height = pad + header_h + sum(item[1] for item in body) + pad
    image = Image.new("RGB", (width, max(height, 120)), "white")
    draw = ImageDraw.Draw(image)

    y = pad
    draw.rectangle((pad, y, width - pad, y + header_h), fill=(241, 245, 249))
    for index, lines in enumerate(header_wrapped):
        x = pad + index * col_w + 10
        ty = y + 8
        for line in lines:
            draw.text((x, ty), line, fill=(15, 23, 42), font=header_font)
            ty += 20
    y += header_h

    for row_index, (wrapped, row_h) in enumerate(body):
        if row_index % 2 == 0:
            draw.rectangle((pad, y, width - pad, y + row_h), fill=(248, 250, 252))
        draw.line((pad, y, width - pad, y), fill=(226, 232, 240), width=1)
        for index, lines in enumerate(wrapped):
            x = pad + index * col_w + 10
            ty = y + 8
            for line in lines:
                draw.text((x, ty), line, fill=(30, 41, 59), font=cell_font)
                ty += 19
        y += row_h

    draw.rectangle((pad, pad, width - pad, y), outline=(203, 213, 225), width=2)
    for index in range(1, columns):
        x = pad + index * col_w
        draw.line((x, pad, x, y), fill=(226, 232, 240), width=1)

    out = BytesIO()
    image.save(out, format="PNG")
    return out.getvalue()


def convert_image(raw):
    image = Image.open(BytesIO(raw))
    if image.mode not in ("RGB", "L"):
        image = image.convert("RGB")
    elif image.mode == "L":
        image = image.convert("RGB")
    out = BytesIO()
    image.save(out, format="JPEG", quality=88)
    return out.getvalue()


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "render"
    raw = sys.stdin.buffer.read()
    if mode == "convert":
        sys.stdout.buffer.write(convert_image(raw))
        return
    spec = json.loads(raw.decode("utf-8"))
    kind = spec.get("kind")
    if kind == "table":
        sys.stdout.buffer.write(render_table(spec))
        return
    sys.stdout.buffer.write(render_cards(spec))


if __name__ == "__main__":
    main()
