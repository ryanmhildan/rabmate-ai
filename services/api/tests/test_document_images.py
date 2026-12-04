"""Logo, signature, and company stamp (ADR-052): image rules, PDFs, issue options, and the API."""

from __future__ import annotations

import io
from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.modules.documents import letterhead
from app.modules.documents.pdf_common import DocImages, LetterheadMismatchError
from app.modules.documents.render_billing import render_invoice_pdf, render_quotation_pdf
from app.modules.documents.render_pdf import render_rab_pdf
from app.modules.documents.render_workorders import render_bast_pdf, render_spk_pdf
from tests.document_samples import (
    bast_snapshot,
    invoice_snapshot,
    quotation_snapshot,
    sample_snapshot,
    spk_snapshot,
)
from tests.factories import Tenant
from tests.test_billing_api import (  # noqa: F401
    THIRTY_FORTY_THIRTY,
    Roles,
    act,
    approve_rab,
    client_id,
    rab,
    roles,
)
from tests.test_letterhead import images_per_page, png
from tests.test_rab_api import Rab, ok

URL = "/api/v1/document-settings/images"


def ink_on_white(width: int = 600, height: int = 300, fmt: str = "JPEG") -> bytes:
    """A blue scribble on white paper, as a phone photo of a signature would be."""
    image = Image.new("RGB", (width, height), "white")
    image.paste((20, 40, 160), (100, 140, 500, 160))
    buffer = io.BytesIO()
    image.save(buffer, format=fmt)
    return buffer.getvalue()


def ref(image: letterhead.NormalizedImage) -> dict[str, Any]:
    return {"sha256": image.sha256, "width_px": image.width, "height_px": image.height}


SIGNATURE = letterhead.normalize(ink_on_white(), letterhead.SIGNATURE)
STAMP = letterhead.normalize(ink_on_white(400, 400), letterhead.STAMP)
LOGO = letterhead.normalize(png(400, 400), letterhead.LOGO)
IMAGES = DocImages(logo=LOGO.png, signature=SIGNATURE.png, stamp=STAMP.png)


def signed(build: Callable[..., dict[str, Any]], **signer: str | None) -> dict[str, Any]:
    return build(
        settings={
            "logo": ref(LOGO),
            "signature": ref(SIGNATURE),
            "stamp": ref(STAMP),
            "signer": {"name": signer.get("name", "Budi Santoso"), "title": "Direktur"},
        }
    )


def last_page(content: bytes) -> int:
    return images_per_page(content)[-1]


def text(content: bytes) -> str:
    from pypdf import PdfReader

    return " ".join(
        " ".join(page.extract_text().split()) for page in PdfReader(io.BytesIO(content)).pages
    )


# --------------------------------------------------------------------------- image rules


def test_signature_paper_white_becomes_transparent_and_ink_stays() -> None:
    image = Image.open(io.BytesIO(SIGNATURE.png))
    assert image.mode == "RGBA"
    alpha = image.getchannel("A")
    assert alpha.getpixel((5, 5)) == 0  # paper
    assert alpha.getpixel((300, 150)) == 255  # ink


def test_logo_may_be_square_but_a_letterhead_may_not() -> None:
    assert LOGO.width == 400
    with pytest.raises(letterhead.LetterheadImageError, match="melebar"):
        letterhead.normalize(png(800, 800))


def test_tiny_signature_is_refused() -> None:
    with pytest.raises(letterhead.LetterheadImageError, match="200 piksel"):
        letterhead.normalize(ink_on_white(100, 60), letterhead.SIGNATURE)


# --------------------------------------------------------------------------- PDFs

RENDERERS = [
    (render_rab_pdf, sample_snapshot),
    (render_quotation_pdf, quotation_snapshot),
    (render_invoice_pdf, invoice_snapshot),
]


@pytest.mark.parametrize(("render", "build"), RENDERERS)
def test_company_column_carries_signer_signature_and_stamp(
    render: Callable[..., bytes], build: Callable[..., dict[str, Any]]
) -> None:
    content = render(signed(build), "a" * 64, IMAGES)
    assert images_per_page(content)[0] >= 1  # the logo in the kop
    assert last_page(content) >= 2  # stamp + signature over the signer's name
    words = text(content)
    assert "Budi Santoso" in words and "Direktur" in words
    assert content == render(signed(build), "a" * 64, IMAGES), "must stay deterministic"


@pytest.mark.parametrize(("render", "build"), RENDERERS)
def test_issued_without_signature_or_stamp(
    render: Callable[..., bytes], build: Callable[..., dict[str, Any]]
) -> None:
    snapshot = signed(build)
    snapshot["settings"]["signature"] = None
    snapshot["settings"]["stamp"] = None
    content = render(snapshot, "a" * 64, IMAGES)
    assert last_page(content) == (1 if len(images_per_page(content)) == 1 else 0)
    assert "Budi Santoso" in text(content)  # the signer's name is still printed


def test_images_must_match_the_snapshot() -> None:
    with pytest.raises(LetterheadMismatchError):
        render_rab_pdf(signed(sample_snapshot), "a" * 64, DocImages(logo=LOGO.png))


def test_spk_prints_the_signature_only_above_the_signers_own_name() -> None:
    matching = signed(spk_snapshot, name="Sari Wulandari")  # the SPK's company signatory
    other = signed(spk_snapshot, name="Budi Santoso")
    with_signature = last_page(render_spk_pdf(matching, "a" * 64, IMAGES))
    stamp_only = last_page(render_spk_pdf(other, "a" * 64, IMAGES))
    assert with_signature == stamp_only + 1


def test_bast_company_column_gets_the_stamp() -> None:
    plain = bast_snapshot()
    content = render_bast_pdf(signed(bast_snapshot, name="Sari Wulandari"), "a" * 64, IMAGES)
    assert last_page(content) > last_page(render_bast_pdf(plain, "a" * 64))


# --------------------------------------------------------------------------- API


def upload(browser: TestClient, kind: str, content: bytes) -> Any:
    return browser.put(
        f"{URL}/{kind}", files={"file": (f"{kind}.jpg", content, "application/octet-stream")}
    )


def test_upload_issue_with_and_without_marks(
    tenant: Tenant,
    roles: Roles,  # noqa: F811
    rab: Rab,  # noqa: F811
) -> None:
    browser = tenant.browser
    assert ok(browser.get(URL)) == {"logo": None, "signature": None, "stamp": None}
    signature = ok(upload(browser, "signature", ink_on_white()))
    ok(upload(browser, "stamp", ink_on_white(400, 400)))
    assert ok(browser.get(URL))["signature"]["sha256"] == signature["sha256"]
    assert browser.get(f"{URL}/signature/image").headers["content-type"] == "image/png"
    assert (
        roles.viewer.put(
            f"{URL}/logo", files={"file": ("l.png", png(400, 400), "image/png")}
        ).status_code
        == 403
    )

    settings = ok(browser.get("/api/v1/document-settings"))
    ok(
        browser.put(
            "/api/v1/document-settings",
            json={**settings, "signer_name": "Budi Santoso", "signer_title": "Direktur"},
        )
    )

    version_id = approve_rab(rab)

    def issue(body: dict[str, bool] | None) -> dict[str, Any]:
        quotation = ok(
            roles.estimator.post("/api/v1/quotations", json={"rab_version_id": version_id}), 201
        )
        quotation = ok(
            roles.estimator.put(
                f"/api/v1/quotations/{quotation['id']}/terms",
                json={"version": quotation["version"], "terms": THIRTY_FORTY_THIRTY},
            )
        )
        ok(act(roles.estimator, "quotations", quotation, "submit"))
        ok(act(roles.approver, "quotations", quotation, "approve"))
        issued: dict[str, Any] = ok(
            roles.finance.post(f"/api/v1/quotations/{quotation['id']}/issue", json=body), 201
        )
        return issued

    with_marks = issue(None)
    detail = ok(browser.get(f"/api/v1/documents/{with_marks['id']}"))
    assert detail["snapshot"]["settings"]["signature"]["sha256"] == signature["sha256"]
    assert detail["snapshot"]["settings"]["signer"] == {"name": "Budi Santoso", "title": "Direktur"}

    without = issue({"signature": False, "stamp": False})
    bare = ok(browser.get(f"/api/v1/documents/{without['id']}"))["snapshot"]["settings"]
    assert bare["signature"] is None and bare["stamp"] is None

    # Replacing the signature later does not touch documents already issued.
    assert browser.delete(f"{URL}/signature").status_code == 204
    stored = browser.get(f"/api/v1/documents/{with_marks['id']}/files/pdf")
    assert stored.status_code == 200 and last_page(stored.content) >= 2
    assert browser.delete(f"{URL}/signature").status_code == 404
