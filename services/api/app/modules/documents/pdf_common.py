"""Building blocks shared by every generated PDF (RAB, quotation, invoice, SPK, BAST).

Deterministic (ReportLab `invariant`), embedded Vera font, and one rule for all user text: it is
XML-escaped before it reaches a Paragraph, because ReportLab paragraph markup can load files
(`<img src>`) and create links. Nothing here calculates money.
"""

from __future__ import annotations

import hashlib
import io
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

import reportlab
from reportlab import rl_config
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_RIGHT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    Flowable,
    HRFlowable,
    Image,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.modules.documents import formatting as fmt

# No timestamps or random document IDs in the output: identical snapshots → identical bytes.
rl_config.invariant = 1

FONT = "RMSans"
FONT_BOLD = "RMSans-Bold"
FONT_ITALIC = "RMSans-Italic"
_FONT_FILES = {
    FONT: "Vera.ttf",
    FONT_BOLD: "VeraBd.ttf",
    FONT_ITALIC: "VeraIt.ttf",
    "RMSans-BoldItalic": "VeraBI.ttf",
}

MARGIN = 15 * mm
# A tall kop is scaled down to this height so the document body still starts on page 1.
MAX_LETTERHEAD_HEIGHT = 50 * mm
GREY = colors.HexColor("#5F6B7A")
LINE = colors.HexColor("#C9D1DB")
DANGER = colors.HexColor("#B42318")

Draw = Callable[[canvas.Canvas, int, int], None]

LOGO_BOX = (28 * mm, 22 * mm)
SIGNATURE_BOX = (55 * mm, 22 * mm)
STAMP_SIZE = 30 * mm
SIGN_AREA_HEIGHT = 30 * mm
# Stamps are pressed by hand, slightly turned; drawn the same way as on rab-mate's documents.
STAMP_ANGLE = 12


@dataclass(frozen=True)
class DocImages:
    """Image bytes for one rendering; each is checked against the SHA-256 in the snapshot."""

    letterhead: bytes | None = None
    logo: bytes | None = None
    signature: bytes | None = None
    stamp: bytes | None = None


def _register_fonts() -> None:
    # Bitstream Vera ships with ReportLab (permissive licence); embedded so text is selectable
    # and renders the same everywhere. Covers Latin-1 plus common punctuation (dashes, middle
    # dot, multiplication and comparison signs, euro).
    if FONT in pdfmetrics.getRegisteredFontNames():
        return
    font_dir = Path(reportlab.__file__).parent / "fonts"
    for name, filename in _FONT_FILES.items():
        pdfmetrics.registerFont(TTFont(name, str(font_dir / filename)))
    pdfmetrics.registerFontFamily(
        FONT, normal=FONT, bold=FONT_BOLD, italic=FONT_ITALIC, boldItalic="RMSans-BoldItalic"
    )


_register_fonts()


def esc(value: object) -> str:
    """User text → safe Paragraph markup (escaped, line breaks kept)."""
    return escape(str(value)).replace("\r\n", "\n").replace("\n", "<br/>")


def tint(color: colors.Color, amount: float) -> colors.Color:
    """Mix `color` with white; amount=0.1 → 10% colour."""
    return colors.Color(
        1 - (1 - color.red) * amount, 1 - (1 - color.green) * amount, 1 - (1 - color.blue) * amount
    )


def content_width(pagesize: tuple[float, float]) -> float:
    # SimpleDocTemplate's frame keeps 6pt padding on each side.
    return pagesize[0] - 2 * MARGIN - 12


class Styles:
    def __init__(self, accent: colors.Color) -> None:
        base = ParagraphStyle("base", fontName=FONT, fontSize=8.5, leading=10.5)
        self.body = base
        self.small = ParagraphStyle("small", parent=base, fontSize=7.5, leading=9, textColor=GREY)
        self.cell = ParagraphStyle("cell", parent=base, fontSize=8, leading=10)
        self.cell_right = ParagraphStyle("cell_right", parent=self.cell, alignment=TA_RIGHT)
        self.company = ParagraphStyle(
            "company", parent=base, fontName=FONT_BOLD, fontSize=13, leading=16
        )
        self.doc_title = ParagraphStyle(
            "doc_title",
            parent=base,
            fontName=FONT_BOLD,
            fontSize=12,
            leading=15,
            textColor=accent,
            alignment=TA_RIGHT,
        )
        self.right = ParagraphStyle("right", parent=base, alignment=TA_RIGHT)
        self.kop_name = ParagraphStyle(
            "kop_name",
            parent=base,
            fontName=FONT_BOLD,
            fontSize=15,
            leading=18,
            alignment=TA_CENTER,
        )
        self.kop_line = ParagraphStyle("kop_line", parent=base, alignment=TA_CENTER, leading=11)
        # Title block under an uploaded kop: centred, black, like the heading of a formal letter.
        self.title_center = ParagraphStyle(
            "title_center",
            parent=base,
            fontName=FONT_BOLD,
            fontSize=13,
            leading=17,
            alignment=TA_CENTER,
        )
        self.center = ParagraphStyle("center", parent=base, alignment=TA_CENTER, leading=12)
        self.center_small = ParagraphStyle("center_small", parent=self.small, alignment=TA_CENTER)
        self.heading = ParagraphStyle(
            "heading", parent=base, fontName=FONT_BOLD, fontSize=9, leading=12, spaceBefore=6
        )
        self.banner = ParagraphStyle(
            "banner", parent=base, fontName=FONT_BOLD, textColor=DANGER, fontSize=8.5
        )
        self.th = ParagraphStyle(
            "th", parent=self.cell, fontName=FONT_BOLD, fontSize=7.5, textColor=colors.white
        )
        self.th_right = ParagraphStyle("th_r", parent=self.th, alignment=TA_RIGHT)


def _numbered_canvas(draw: Draw) -> type[canvas.Canvas]:
    """Canvas that knows the total page count when drawing headers/footers ("Halaman 1 dari 3")."""

    class NumberedCanvas(canvas.Canvas):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, **kwargs)
            self._pages: list[dict[str, Any]] = []

        def showPage(self) -> None:
            self._pages.append(dict(self.__dict__))
            # Start a fresh page without emitting the current one yet (classic ReportLab recipe
            # for "page X of Y"); _startPage is not in the type stubs.
            self._startPage()  # type: ignore[attr-defined]

        def save(self) -> None:
            total = len(self._pages)
            for state in self._pages:
                self.__dict__.update(state)
                draw(self, self.getPageNumber(), total)
                super().showPage()
            super().save()

    return NumberedCanvas


def page_furniture(
    *,
    pagesize: tuple[float, float],
    running_title: str,
    footer_left: str,
    footer_text: str | None,
    preview: bool,
) -> Draw:
    """Watermark (preview), running title from page 2, footer line, "Halaman X dari Y"."""

    def draw(c: canvas.Canvas, page: int, total: int) -> None:
        c.saveState()
        page_width, page_height = pagesize
        if preview:
            c.setFillColor(colors.Color(0.85, 0.2, 0.15, alpha=0.08))
            c.setFont(FONT_BOLD, 70)
            c.translate(page_width / 2, page_height / 2)
            c.rotate(35)
            c.drawCentredString(0, 0, "PRATINJAU")
            c.rotate(-35)
            c.translate(-page_width / 2, -page_height / 2)
        if page > 1:
            c.setFont(FONT, 7.5)
            c.setFillColor(GREY)
            c.drawString(MARGIN, page_height - 10 * mm, f"{running_title} (lanjutan)")
        c.setStrokeColor(LINE)
        c.setLineWidth(0.5)
        c.line(MARGIN, 12 * mm, page_width - MARGIN, 12 * mm)
        c.setFont(FONT, 7)
        c.setFillColor(GREY)
        c.drawString(MARGIN, 8 * mm, footer_left)
        c.drawRightString(page_width - MARGIN, 8 * mm, f"Halaman {page} dari {total}")
        if footer_text:
            c.drawCentredString(page_width / 2, 4.5 * mm, footer_text[:160])
        c.restoreState()

    return draw


def footer_left(number: str | None, verification_code: str | None, preview: bool) -> str:
    if preview:
        return "PRATINJAU: bukan dokumen resmi"
    return f"{number}  ·  Kode verifikasi: {(verification_code or '-')[:16]}"


class LetterheadMismatchError(RuntimeError):
    """The snapshot names an image (kop, logo, signature, stamp) but the bytes do not match."""


def checked_image(settings: dict[str, Any], key: str, image: bytes | None) -> bytes | None:
    """The image bytes to print, checked against the SHA-256 the snapshot recorded.

    A snapshot without that image (including every snapshot made before the image existed)
    prints without it, whatever bytes are passed.
    """
    expected = settings.get(key)
    if not expected:
        return None
    if image is None or hashlib.sha256(image).hexdigest() != expected["sha256"]:
        raise LetterheadMismatchError(f"Gambar {key} tidak cocok dengan snapshot dokumen.")
    return image


def letterhead_image(settings: dict[str, Any], image: bytes | None) -> bytes | None:
    return checked_image(settings, "letterhead", image)


@dataclass(frozen=True)
class Marks:
    """What a rendering prints for the company: checked images plus the configured signer."""

    letterhead: bytes | None
    logo: bytes | None
    signature: bytes | None
    stamp: bytes | None
    signer_name: str | None
    signer_title: str | None

    @property
    def company_signs(self) -> bool:
        return bool(self.signer_name or self.signature or self.stamp)


def marks(settings: dict[str, Any], images: DocImages | None) -> Marks:
    images = images or DocImages()
    signer = settings.get("signer") or {}
    return Marks(
        letterhead=checked_image(settings, "letterhead", images.letterhead),
        logo=checked_image(settings, "logo", images.logo),
        signature=checked_image(settings, "signature", images.signature),
        stamp=checked_image(settings, "stamp", images.stamp),
        signer_name=signer.get("name"),
        signer_title=signer.get("title"),
    )


def _fit(image: bytes, box: tuple[float, float]) -> tuple[ImageReader, float, float]:
    reader = ImageReader(io.BytesIO(image))
    pixel_width, pixel_height = reader.getSize()
    scale = min(box[0] / pixel_width, box[1] / pixel_height)
    return reader, pixel_width * scale, pixel_height * scale


class SignArea(Flowable):
    """The space above the signer's name: company stamp turned slightly, signature over it.

    Transparent PNGs (the server clears the paper white on upload) let the stamp show through
    the signature the way ink overlaps on paper.
    """

    def __init__(self, width: float, signature: bytes | None, stamp: bytes | None) -> None:
        super().__init__()
        self.width = width
        self.height = SIGN_AREA_HEIGHT
        self._signature = signature
        self._stamp = stamp

    def wrap(self, avail_width: float, avail_height: float) -> tuple[float, float]:
        return self.width, self.height

    def draw(self) -> None:
        c = self.canv
        if self._stamp is not None:
            reader, w, h = _fit(self._stamp, (STAMP_SIZE, STAMP_SIZE))
            c.saveState()
            c.translate(self.width / 2 - 10 * mm, self.height / 2)
            c.rotate(STAMP_ANGLE)
            c.drawImage(reader, -w / 2, -h / 2, w, h, mask="auto")
            c.restoreState()
        if self._signature is not None:
            reader, w, h = _fit(self._signature, SIGNATURE_BOX)
            c.drawImage(reader, (self.width - w) / 2, (self.height - h) / 2, w, h, mask="auto")


@dataclass(frozen=True)
class CompanySign:
    """The company's signing column: "Kota, tanggal", company, stamp + signature, name, title."""

    heading: str
    company: str
    name: str | None
    title: str | None
    signature: bytes | None
    stamp: bytes | None


def _letterhead_picture(image: bytes, width: float) -> Image:
    """The kop scaled to the content width, or to MAX_LETTERHEAD_HEIGHT if it is tall."""
    pixel_width, pixel_height = ImageReader(io.BytesIO(image)).getSize()
    scale = min(width / pixel_width, MAX_LETTERHEAD_HEIGHT / pixel_height)
    picture = Image(
        io.BytesIO(image), width=pixel_width * scale, height=pixel_height * scale, mask="auto"
    )
    picture.hAlign = "CENTER"
    return picture


def letterhead(
    company: dict[str, Any],
    settings: dict[str, Any],
    right: Sequence[str],
    styles: Styles,
    width: float,
    accent: colors.Color,
    image: bytes | None = None,
    logo: bytes | None = None,
) -> list[Flowable]:
    """The kop on the first page, then the document title block centred under it (ADR-052).

    Without an uploaded kop image the kop is built from the organization profile: logo on the
    left, company name and contacts centred, a double rule under it. `right[0]` is the document
    title (already safe markup), `right[1]` the number (or the preview mark), the rest safe
    markup lines such as dates.
    """
    if image is not None:
        return [_letterhead_picture(image, width), Spacer(1, 5 * mm), *_title_block(right, styles)]

    block: list[Flowable] = [
        Paragraph(esc((company["legal_name"] or company["name"]).upper()), styles.kop_name)
    ]
    if settings.get("tagline"):
        block.append(Paragraph(f"<i>{esc(settings['tagline'])}</i>", styles.kop_line))
    address = ", ".join(x for x in (company["address"], company["city"]) if x)
    if address:
        block.append(Paragraph(esc(address), styles.kop_line))
    contact = "  |  ".join(
        x
        for x in (
            company["phone"] and f"Telp. {company['phone']}",
            company["email"],
            company["website"],
        )
        if x
    )
    if contact:
        block.append(Paragraph(esc(contact), styles.kop_line))
    if company["tax_id"]:
        block.append(Paragraph(f"NPWP: {esc(company['tax_id'])}", styles.kop_line))

    side = LOGO_BOX[0] + 2 * mm
    left: Flowable | str = ""
    if logo is not None:
        _, w, h = _fit(logo, LOGO_BOX)
        left = Image(io.BytesIO(logo), width=w, height=h, mask="auto")
    # The empty right column mirrors the logo's, so the company block stays centred on the page.
    head = Table(
        [[left, block, ""]],
        colWidths=[side, width - 2 * side, side],
        style=TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ]
        ),
    )
    return [
        head,
        Spacer(1, 2 * mm),
        HRFlowable(width="100%", thickness=1.8, color=colors.black, spaceAfter=0.8 * mm),
        HRFlowable(width="100%", thickness=0.6, color=colors.black, spaceAfter=5 * mm),
        *_title_block(right, styles),
    ]


def _title_block(lines: Sequence[str], styles: Styles) -> list[Flowable]:
    """Document title centred and underlined, number under it, then one line of dates."""
    out: list[Flowable] = [Paragraph(f"<u>{lines[0]}</u>", styles.title_center)]
    if len(lines) > 1:
        out.append(Paragraph(lines[1], styles.center))
    if len(lines) > 2:
        out.append(Paragraph("  ·  ".join(lines[2:]), styles.center_small))
    out.append(Spacer(1, 5 * mm))
    return out


def preview_banner(markup: str, styles: Styles, width: float) -> list[Flowable]:
    return [
        Table(
            [[Paragraph(markup, styles.banner)]],
            colWidths=[width],
            style=TableStyle(
                [
                    ("BOX", (0, 0), (-1, -1), 0.75, DANGER),
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FEF3F2")),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            ),
        ),
        Spacer(1, 3 * mm),
    ]


def label_value_table(
    rows: Sequence[tuple[str, str, str, str]],
    styles: Styles,
    width: float,
    fractions: tuple[float, float, float, float] = (0.12, 0.38, 0.1, 0.4),
) -> Table:
    """Two label/value pairs per row; values are safe markup."""

    def p(text: str) -> Paragraph:
        return Paragraph(text, styles.body)

    return Table(
        [[p(a), p(b), p(c), p(d)] for a, b, c, d in rows],
        colWidths=[width * f for f in fractions],
        style=TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TEXTCOLOR", (0, 0), (0, -1), GREY),
                ("TEXTCOLOR", (2, 0), (2, -1), GREY),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 1.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5),
            ]
        ),
    )


def amounts_table(
    lines: Sequence[tuple[str, str]],
    total: tuple[str, str],
    styles: Styles,
    width: float,
    accent: colors.Color,
) -> Table:
    """Right-aligned label/amount lines ending with a bold total (all plain text, escaped here)."""
    rows: list[list[Any]] = [
        [Paragraph(esc(label), styles.right), Paragraph(esc(value), styles.right)]
        for label, value in lines
    ]
    grand = ParagraphStyle(
        "grand", parent=styles.right, fontName=FONT_BOLD, fontSize=10, leading=13
    )
    rows.append([Paragraph(esc(total[0]), grand), Paragraph(esc(total[1]), grand)])
    return Table(
        rows,
        # Wide enough for a bold total in the hundreds of billions on one line.
        colWidths=[width * 0.28, width * 0.3],
        hAlign="RIGHT",
        style=TableStyle(
            [
                ("LINEABOVE", (0, -1), (-1, -1), 1, accent),
                ("BACKGROUND", (0, -1), (-1, -1), tint(accent, 0.1)),
                ("TOPPADDING", (0, 0), (-1, -1), 2),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
            ]
        ),
    )


def text_sections(sections: Sequence[tuple[str, str | None]], styles: Styles) -> list[Flowable]:
    out: list[Flowable] = []
    for title, text in sections:
        if text:
            out += [Paragraph(esc(title), styles.heading), Paragraph(esc(text), styles.body)]
    return out


def company_sign(snapshot: dict[str, Any], m: Marks, approved_by: str | None) -> CompanySign | None:
    """The company column for RAB, quotation, and invoice; None keeps the older two-name layout.

    Used once the template names a signer or holds a signature or stamp. The signer's name falls
    back to whoever approved the document when no signer is set.
    """
    if not m.company_signs:
        return None
    document, company = snapshot["document"], snapshot["company"]
    when = document["generated_at"] if document["preview"] else document["issued_at"]
    heading = ", ".join(x for x in (company["city"], fmt.tanggal(when)) if x)
    return CompanySign(
        heading=heading,
        company=company["legal_name"] or company["name"],
        name=m.signer_name or approved_by,
        title=m.signer_title,
        signature=m.signature,
        stamp=m.stamp,
    )


def company_sign_cell(sign: CompanySign, styles: Styles, width: float) -> list[Flowable]:
    return [
        Paragraph(esc(sign.heading), styles.small),
        Paragraph(f"<b>{esc(sign.company)}</b>", styles.body),
        SignArea(width, sign.signature, sign.stamp),
        Paragraph(f"<u><b>{esc(sign.name or '-')}</b></u>", styles.body),
        Paragraph(esc(sign.title or ""), styles.small),
    ]


def signature_block(
    blocks: Sequence[tuple[str, str | None, str | None]],
    notes: Sequence[str],
    styles: Styles,
    width: float,
    company: CompanySign | None = None,
) -> list[Flowable]:
    """(label, name, ISO date) per column; names come from records.

    With `company`, the last column becomes the company's signing column (ADR-052): the signer
    set in the template with the uploaded signature and stamp, when the issuer kept them on.
    """

    def cell(label: str, name: str | None, when: str | None) -> list[Flowable]:
        return [
            Paragraph(esc(label), styles.small),
            Spacer(1, 16 * mm),
            Paragraph(f"<b>{esc(name or '-')}</b>", styles.body),
            Paragraph(esc(fmt.tanggal(when) if when else ""), styles.small),
        ]

    column = width / len(blocks)
    cells = [cell(*b) for b in blocks]
    if company is not None:
        cells[-1] = company_sign_cell(company, styles, column - 6 * mm)
    table = Table(
        [cells],
        colWidths=[width / len(blocks)] * len(blocks),
        style=TableStyle(
            [("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0)]
        ),
    )
    out: list[Flowable] = [Spacer(1, 6 * mm), table]
    out += [Paragraph(esc(note), styles.small) for note in notes]
    return out


def party_signature_block(
    blocks: Sequence[tuple[str, str | None, str | None, str | None]],
    notes: Sequence[str],
    styles: Styles,
    width: float,
    company_column: int | None = None,
    company_marks: Marks | None = None,
) -> list[Flowable]:
    """(role, party, person, position) per column for documents both parties sign on paper.

    Names and positions are what users typed. The client's column is always left blank. The
    company's column gets the stamp, and the signature only when the person named there is the
    signer set in the template: a signature is never printed above someone else's name.
    """
    column = width / len(blocks)

    def cell(
        index: int, role: str, party: str | None, name: str | None, position: str | None
    ) -> list[Any]:
        space: Flowable = Spacer(1, 20 * mm)
        if index == company_column and company_marks is not None:
            signature = (
                company_marks.signature if same_person(name, company_marks.signer_name) else None
            )
            if signature or company_marks.stamp:
                space = SignArea(column - 6 * mm, signature, company_marks.stamp)
        return [
            Paragraph(esc(role), styles.small),
            Paragraph(f"<b>{esc(party or '-')}</b>", styles.body),
            space,
            Paragraph(f"<u><b>{esc(name or '-')}</b></u>", styles.body),
            Paragraph(esc(position or ""), styles.small),
        ]

    table = Table(
        [[cell(i, *b) for i, b in enumerate(blocks)]],
        colWidths=[width / len(blocks)] * len(blocks),
        style=TableStyle(
            [("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0)]
        ),
    )
    out: list[Flowable] = [Spacer(1, 6 * mm), table, Spacer(1, 3 * mm)]
    out += [Paragraph(esc(note), styles.small) for note in notes]
    return out


def same_person(a: str | None, b: str | None) -> bool:
    def norm(value: str | None) -> str:
        return " ".join((value or "").split()).casefold()

    return bool(norm(a)) and norm(a) == norm(b)


def build_pdf(
    story: list[Flowable],
    *,
    pagesize: tuple[float, float],
    title: str,
    author: str,
    subject: str,
    furniture: Draw,
) -> bytes:
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=pagesize,
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=14 * mm,
        bottomMargin=18 * mm,
        title=title,
        author=author,
        subject=subject,
        creator="RABmate AI",
    )
    doc.build(story, canvasmaker=_numbered_canvas(furniture))
    return buffer.getvalue()
