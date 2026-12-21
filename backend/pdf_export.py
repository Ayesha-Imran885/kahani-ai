import base64
import io
import os
from pathlib import Path
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Image as RLImage,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

BASE_DIR = Path(__file__).resolve().parent
GENERATED_ROOT = (
    Path("/tmp/generated_stories")
    if os.getenv("VERCEL")
    else (BASE_DIR.parent / "generated_stories")
)
PDF_DIR = GENERATED_ROOT / "pdfs"
PDF_DIR.mkdir(parents=True, exist_ok=True)


def _page_image_source(page: dict[str, Any]):
    local_path = page.get("localPath")
    if local_path and Path(local_path).exists():
        return str(local_path)
    url = str(page.get("imageUrl") or "")
    if url.startswith("data:image/") and "," in url:
        try:
            raw = base64.b64decode(url.split(",", 1)[1])
            return io.BytesIO(raw)
        except Exception:
            return None
    return None


def _register_unicode_font() -> tuple[str, str]:
    regular_candidates = [
        r"C:\Windows\Fonts\arial.ttf",
        r"C:\Windows\Fonts\tahoma.ttf",
        r"C:\Windows\Fonts\segoeui.ttf",
    ]
    bold_candidates = [
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\tahomabd.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf",
    ]
    reg_name = "Helvetica"
    bold_name = "Helvetica-Bold"
    for p in regular_candidates:
        if os.path.exists(p):
            try:
                if "KahaniUnicode" not in pdfmetrics.getRegisteredFontNames():
                    pdfmetrics.registerFont(TTFont("KahaniUnicode", p))
                reg_name = "KahaniUnicode"
                break
            except Exception:
                pass
    for p in bold_candidates:
        if os.path.exists(p):
            try:
                if "KahaniUnicodeBold" not in pdfmetrics.getRegisteredFontNames():
                    pdfmetrics.registerFont(TTFont("KahaniUnicodeBold", p))
                bold_name = "KahaniUnicodeBold"
                break
            except Exception:
                pass
    return reg_name, bold_name


def _escape_xml(text: str) -> str:
    return (
        str(text)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def export_story_pdf(story: dict[str, Any]) -> Path:
    story_id = story.get("id", "preview")
    pdf_path = PDF_DIR / f"kahani_story_{story_id}.pdf"
    reg_font, bold_font = _register_unicode_font()

    doc = SimpleDocTemplate(
        str(pdf_path),
        pagesize=A4,
        rightMargin=0.75 * inch,
        leftMargin=0.75 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
        title=story.get("title", "Kahani AI Storybook"),
        author="Kahani AI (PDC Project)",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "KahaniTitle",
        parent=styles["Title"],
        fontName=bold_font,
        fontSize=24,
        leading=30,
        textColor=colors.HexColor("#2B2350"),
        alignment=1,
        spaceAfter=14,
    )
    subtitle_style = ParagraphStyle(
        "KahaniSub",
        parent=styles["Normal"],
        fontName=reg_font,
        fontSize=12,
        leading=18,
        textColor=colors.HexColor("#5C5280"),
        alignment=1,
        spaceAfter=10,
    )
    moral_style = ParagraphStyle(
        "KahaniMoral",
        parent=styles["Normal"],
        fontName=bold_font,
        fontSize=13,
        leading=20,
        textColor=colors.HexColor("#1E6B52"),
        alignment=1,
        spaceAfter=18,
    )
    page_head_style = ParagraphStyle(
        "PageHead",
        parent=styles["Heading2"],
        fontName=bold_font,
        fontSize=14,
        textColor=colors.HexColor("#5B3FA0"),
        spaceAfter=10,
    )
    body_style = ParagraphStyle(
        "KahaniBody",
        parent=styles["Normal"],
        fontName=reg_font,
        fontSize=14,
        leading=22,
        textColor=colors.HexColor("#221C3A"),
        spaceBefore=12,
        spaceAfter=12,
    )
    meta_style = ParagraphStyle(
        "KahaniMeta",
        parent=styles["Normal"],
        fontName=reg_font,
        fontSize=10,
        leading=14,
        textColor=colors.HexColor("#6A618A"),
        alignment=1,
    )

    elements: list[Any] = []

    # Cover Page
    elements.append(Spacer(1, 0.5 * inch))
    elements.append(Paragraph("KAHANI AI STORYBOOK", meta_style))
    elements.append(Spacer(1, 0.15 * inch))
    elements.append(Paragraph(_escape_xml(story.get("title", "Magical Story")), title_style))
    elements.append(
        Paragraph(
            _escape_xml(
                f"Written specially for {story.get('child_name') or 'a curious reader'} "
                f"(Age {story.get('age', '6')})  •  Language: {story.get('language', 'English')}"
            ),
            subtitle_style,
        )
    )
    elements.append(Spacer(1, 0.2 * inch))

    pages = story.get("pages", [])
    if pages:
        cover_src = _page_image_source(pages[0])
        if cover_src is not None:
            elements.append(RLImage(cover_src, width=5.6 * inch, height=3.67 * inch))
            elements.append(Spacer(1, 0.25 * inch))

    elements.append(
        Paragraph(_escape_xml(f"Moral: {story.get('moral', '')}"), moral_style)
    )

    # PDC & Safety Summary Table on Cover
    metrics = story.get("metrics", {})
    safety = story.get("safety", {})
    summary_data = [
        ["Execution Mode", str(metrics.get("execution_mode", "parallel")), "Workers Used", str(metrics.get("workers_used", 1))],
        ["Total Time", f"{metrics.get('total_time_sec', 0)}s", "Safety Score", f"{safety.get('score', 100)}/100 (Safe)"],
    ]
    tbl = Table(summary_data, colWidths=[1.4 * inch, 1.8 * inch, 1.4 * inch, 1.8 * inch])
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F5F2FF")),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#2B2350")),
                ("FONTNAME", (0, 0), (0, -1), bold_font),
                ("FONTNAME", (2, 0), (2, -1), bold_font),
                ("FONTNAME", (1, 0), (1, -1), reg_font),
                ("FONTNAME", (3, 0), (3, -1), reg_font),
                ("FONTSIZE", (0, 0), (-1, -1), 10),
                ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#D2C6F5")),
                ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E4DCFA")),
                ("PADDING", (0, 0), (-1, -1), 7),
            ]
        )
    )
    elements.append(tbl)
    elements.append(PageBreak())

    # Story Pages
    for idx, pg in enumerate(pages, start=1):
        elements.append(
            Paragraph(f"Page {pg.get('page_number', idx)} of {len(pages)}", page_head_style)
        )
        img_src = _page_image_source(pg)
        if img_src is not None:
            elements.append(RLImage(img_src, width=6.2 * inch, height=4.06 * inch))
            elements.append(Spacer(1, 0.2 * inch))

        elements.append(Paragraph(_escape_xml(pg.get("text", "")), body_style))
        if idx < len(pages):
            elements.append(PageBreak())

    doc.build(elements)
    return pdf_path
