"""Produce all three deliverables from the same immutable plan revision."""

from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches, Pt
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen import canvas

FORMATS = {
    "pdf": "application/pdf",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}
NAVY = "19223C"
PURPLE = "6156D9"
PALE = "F1F2FB"
MUTED = "54627E"
TEAL = "098878"
WHITE = "FFFFFF"


def metrics(p):
    return [
        ("Demand", f"{p['demand']:,}"),
        ("Allocated", f"{p['allocated']:,}"),
        ("Unfilled", f"{p['gap']:,}"),
        ("Coverage", f"{p['coverage']:g}%"),
    ]


def info(p):
    return f"{p['sku']}   /   {p['source']}   /   Revision {p['revision']}   /   {p['status']}"


def takeaway(p):
    if p["warnings"]:
        return " ".join(p["warnings"])
    return f"All {p['minimum']:,} committed units covered. " + (
        f"Replenish {p['gap']:,} units to fill remaining orders."
        if p["gap"]
        else f"{p['surplus']:,} units available after fulfilling all orders."
    )


def excel(p, out):
    book = Workbook()
    book.remove(book.active)

    def sheet(name, headers, rows, widths):
        ws = book.create_sheet(name)
        ws.sheet_view.showGridLines = False
        ws.freeze_panes = "B2"
        for line, values in enumerate([headers, *rows], 1):
            ws.row_dimensions[line].height = 34 if line == 1 else 42
            for i, value in enumerate(values, 1):
                cell = ws.cell(line, i, value)
                if isinstance(value, str):
                    cell.data_type = "s"
                cell.fill = PatternFill(
                    "solid", fgColor=NAVY if line == 1 else PALE if line % 2 == 0 else WHITE
                )
                cell.font = Font(
                    name="Calibri", size=11, bold=line == 1, color=WHITE if line == 1 else NAVY
                )
                cell.alignment = Alignment(vertical="center", wrap_text=True, indent=1)
                if type(value) is int:
                    cell.number_format = "#,##0"
        for i, width in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = width
        ws.auto_filter.ref = ws.dimensions

    sheet(
        "Brief",
        ["Smart Allocation", "Scenario"],
        [
            ["Plan", info(p)],
            ["As of", p["time"]],
            ["Recommendation", takeaway(p)],
            *[
                [key, p[key]]
                for key in ("available", "allocated", "minimum", "risk", "gap", "surplus")
            ],
            *list(p["policy"].items()),
        ],
        [26, 88],
    )
    fields = [
        "rank",
        "name",
        "region",
        "score",
        "demand",
        "minimum",
        "allocated",
        "gap",
        "risk",
        "reason",
        "contract",
    ]
    sheet(
        "Accounts",
        [x.title() for x in fields],
        [[a[k] for k in fields] for a in p["rows"]],
        [11, 28, 23, 13, 15, 16, 15, 12, 12, 74, 18],
    )
    sheet(
        "Scorecard",
        ["ID", "Account", *[f"{k} / {v}" for k, v in p["weights"].items()], "Score", "Missing CX"],
        [
            [r["id"], r["name"], *r["points"].values(), r["score"], r["missingCX"]]
            for r in p["rows"]
        ],
        [16, 27, 21, 21, 17, 21, 19, 14, 17],
    )
    sheet(
        "Regions",
        ["Region", "Demand", "Allocated", "Share (%)", "Prior (%)", "Change (pp)"],
        [
            [
                r["name"],
                r["demand"],
                r["allocated"],
                r["share"],
                r["priorShare"],
                round(r["share"] - r["priorShare"], 1),
            ]
            for r in p["regions"]
        ],
        [26, 17, 17, 18, 18, 18],
    )
    book.save(out)


def pdf(p, out):
    doc = canvas.Canvas(out, pagesize=(620, 850))
    doc.setTitle("Smart Allocation | Executive brief")

    def box(x, y, w, h, color):
        doc.setFillColor("#" + color)
        doc.roundRect(x, 850 - y - h, w, h, 6, fill=1, stroke=0)

    def text(x, y, value, size=10, color=NAVY, bold=False, right=False):
        doc.setFillColor("#" + color)
        doc.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        (doc.drawRightString if right else doc.drawString)(x, 850 - y, str(value))

    def header(title):
        text(32, 36, "OPERATIONS   /   SMART ALLOCATION", 10, PURPLE, True)
        text(587, 36, p["time"][:10], 10, MUTED, right=True)
        text(32, 74, title, 25, NAVY, True)
        text(32, 98, info(p), 10, MUTED)

    header("Allocation overview")
    for i, (name, val) in enumerate(metrics(p)):
        x = 32 + i * 141
        box(x, 121, 132, 68, PALE)
        text(x + 12, 144, name, 10, MUTED)
        text(x + 12, 174, val, 19, NAVY, True)
    for i, line in enumerate(simpleSplit(takeaway(p), "Helvetica-Bold", 11, 550)):
        text(32, 218 + i * 14, line, 11, TEAL if not p["warnings"] else "AB3B22", True)
    text(32, 266, "Top 10 priority accounts", 15, NAVY, True)
    for i, values in enumerate(
        [["Account", "Score", "Demand", "SLA min.", "Allocated", "Gap"]]
        + [
            [r["name"], r["score"], r["demand"], r["minimum"], r["allocated"], r["gap"]]
            for r in p["rows"][:10]
        ]
    ):
        y = 292 + i * 24
        if not i % 2:
            box(32, y - 14, 556, 23, NAVY if not i else PALE)
        for j, (x, value) in enumerate(zip([42, 258, 335, 419, 506, 577], values)):
            text(
                x,
                y,
                f"{value:,}" if type(value) is int else str(value)[:31],
                10,
                WHITE if not i else NAVY,
                not i or j == 4,
                j > 0,
            )
    text(32, 586, "Regional allocation", 15, NAVY, True)
    for i, r in enumerate(p["regions"][:6]):
        y = 617 + i * 25
        text(32, y, r["name"][:22])
        box(162, y - 9, 235, 10, PALE)
        if r["share"]:
            box(162, y - 9, 2.35 * r["share"], 10, PURPLE)
        text(455, y, f"{r['share']:.1f}%", 10, NAVY, True, True)
        text(587, y, f"{r['share'] - r['priorShare']:+.1f} pp vs prior", 10, MUTED, right=True)
    text(
        32,
        798,
        "ALLOC-01   /   Contract minimums first. Score determines the order of additional allocations.",
        10,
        MUTED,
    )
    doc.showPage()
    for i, r in enumerate(p["rows"]):
        if i % 7 == 0:
            if i:
                doc.showPage()
            header("Account recommendations")
        y = 146 + i % 7 * 96
        text(32, y, f"{i + 1}. {r['name'][:36]}   /   {r['contract']}", 12, NAVY, True)
        text(587, y, f"{r['allocated']:,} of {r['demand']:,}", 12, PURPLE, True, True)
        for n, line in enumerate(simpleSplit(r["reason"], "Helvetica", 10, 545)):
            text(32, y + 20 + n * 12, line)
        text(
            32,
            y + 55,
            "   |   ".join(f"{k} {v:g}" for k, v in r["points"].items()) + f"   =   {r['score']:g}",
            9,
            MUTED,
        )
    doc.save()


def slides(p, out):
    deck = Presentation()
    deck.slide_width, deck.slide_height = Inches(13.33), Inches(7.5)

    def box(x, y, w, h, color):
        shape = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h)
        )
        shape.fill.solid()
        shape.fill.fore_color.rgb = RGBColor.from_string(color)
        shape.line.fill.background()

    def text(x, y, w, h, value, size=15, color=NAVY, bold=False):
        frame = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)).text_frame
        frame.word_wrap = True
        frame.text = str(value)
        font = frame.paragraphs[0].font
        font.name = "Arial"
        font.size = Pt(size)
        font.bold = bold
        font.color.rgb = RGBColor.from_string(color)

    for title in ("Supply & demand", "Top 10 priority accounts", "Regional distribution"):
        slide = deck.slides.add_slide(deck.slide_layouts[6])
        text(0.54, 0.27, 11, 0.4, "SMART ALLOCATION    /    OPERATIONS", 12, PURPLE, True)
        text(0.5, 0.68, 12, 0.7, title, 31, NAVY, True)
        text(0.54, 6.89, 12, 0.42, info(p), 12, MUTED)
        if title.startswith("Supply"):
            for j, (key, value) in enumerate(metrics(p)):
                x = 0.6 + j * 3.06
                box(x, 1.88, 2.84, 1.62, PALE)
                text(x + 0.15, 2.07, 2.6, 0.4, key, 15, MUTED)
                text(x + 0.15, 2.55, 2.6, 0.72, value, 29, NAVY, True)
            text(
                0.54, 4.12, 12, 1.2, takeaway(p), 21, TEAL if not p["warnings"] else "A83322", True
            )
            text(
                0.54,
                5.6,
                12,
                0.8,
                "Allocate binding minimums first, then distribute remaining units by account score. Review the plan before recording a decision.",
                16,
                MUTED,
            )
        elif title.startswith("Top"):
            for i, values in enumerate(
                [["Account", "Score", "Demand", "Minimum", "Allocation", "Unfilled"]]
                + [
                    [r["name"], r["score"], r["demand"], r["minimum"], r["allocated"], r["gap"]]
                    for r in p["rows"][:10]
                ]
            ):
                y = 1.55 + i * 0.46
                if not i % 2:
                    box(0.58, y, 12.15, 0.46, NAVY if not i else PALE)
                for j, (x, v) in enumerate(zip([0.7, 4.5, 5.96, 7.62, 9.48, 11.36], values)):
                    text(
                        x,
                        y + 0.02,
                        3.8 if not j else 1.55,
                        0.43,
                        f"{v:,}" if type(v) is int else str(v)[:26],
                        13,
                        WHITE if not i else NAVY,
                        not i or j == 4,
                    )
        else:
            for i, r in enumerate(p["regions"][:5]):
                y = 1.72 + i * 0.9
                text(0.54, y, 2.65, 0.5, r["name"], 16, NAVY, True)
                box(3.4, y + 0.09, 5.4, 0.32, PALE)
                if r["share"]:
                    box(3.4, y + 0.09, 0.054 * r["share"], 0.32, PURPLE)
                text(9, y, 1.46, 0.5, f"{r['share']:.1f}%", 16, NAVY, True)
                text(
                    10.52,
                    y,
                    2.48,
                    0.5,
                    f"{r['share'] - r['priorShare']:+.1f} pp vs prior",
                    14,
                    MUTED,
                )
            text(
                0.54,
                6.14,
                12,
                0.4,
                f"Comparison baseline: {p['prior']:,} available units with identical demand and priority rules.",
                14,
                MUTED,
            )
    deck.save(out)


def render(plan, kind):
    buffer = BytesIO()
    {"pdf": pdf, "xlsx": excel, "pptx": slides}[kind](plan, buffer)
    return buffer.getvalue()
