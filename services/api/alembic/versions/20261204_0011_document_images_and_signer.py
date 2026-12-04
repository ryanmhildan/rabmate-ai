"""document images and signer

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-04 23:11:44.057953

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Logo, signature, and company stamp images for documents (ADR-052): one of each kind per
    # organization. Issued documents keep their own stored PDFs, so replacing or deleting a row
    # never changes an issued document.
    op.create_table(
        "document_images",
        sa.Column("organization_id", sa.Uuid(), nullable=False),
        sa.Column(
            "kind",
            sa.Enum(
                "logo",
                "signature",
                "stamp",
                name="document_image_kind",
                native_enum=False,
                create_constraint=False,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=100), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("width_px", sa.Integer(), nullable=False),
        sa.Column("height_px", sa.Integer(), nullable=False),
        sa.Column("content", sa.LargeBinary(), nullable=False),
        sa.Column("uploaded_by_id", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("clock_timestamp()"),
            nullable=False,
        ),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.CheckConstraint(
            "kind IN ('logo', 'signature', 'stamp')",
            name=op.f("ck_document_images_document_image_kind"),
        ),
        sa.CheckConstraint("sha256 ~ '^[0-9a-f]{64}$'", name=op.f("ck_document_images_sha256_hex")),
        sa.CheckConstraint(
            "size_bytes > 0 AND size_bytes = octet_length(content)",
            name=op.f("ck_document_images_size_matches"),
        ),
        sa.CheckConstraint(
            "width_px > 0 AND height_px > 0", name=op.f("ck_document_images_dimensions_positive")
        ),
        sa.ForeignKeyConstraint(
            ["organization_id"],
            ["organizations.id"],
            name=op.f("fk_document_images_organization_id_organizations"),
        ),
        sa.ForeignKeyConstraint(
            ["uploaded_by_id"], ["users.id"], name=op.f("fk_document_images_uploaded_by_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_document_images")),
        sa.UniqueConstraint(
            "organization_id", "kind", name=op.f("uq_document_images_organization_id_kind")
        ),
    )
    op.add_column(
        "document_settings", sa.Column("signer_name", sa.String(length=200), nullable=True)
    )
    op.add_column(
        "document_settings", sa.Column("signer_title", sa.String(length=200), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("document_settings", "signer_title")
    op.drop_column("document_settings", "signer_name")
    op.drop_table("document_images")
