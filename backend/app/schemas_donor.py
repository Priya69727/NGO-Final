"""Pydantic validation schemas for Donor Management donations and material items."""
from __future__ import annotations

from datetime import date
from decimal import Decimal
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.services.material_catalog import DAL_VARIETIES, MATERIAL_CATEGORIES, MATERIAL_UNITS

_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class MaterialDonationItemIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: str = Field(..., min_length=1, max_length=120)
    subcategory: str = Field("", max_length=160)
    itemDetail: str = Field("", max_length=250)
    quantity: Decimal = Field(..., gt=0, lt=Decimal("100000000"))
    unit: str = Field("pieces", min_length=1, max_length=40)
    notes: str = Field("", max_length=500)

    @field_validator("category", "subcategory", "itemDetail", "unit", "notes", mode="before")
    @classmethod
    def _strip_strings(cls, value):
        if value is None:
            return ""
        return str(value).strip()

    @model_validator(mode="after")
    def _validate_catalog(self):
        if self.category not in MATERIAL_CATEGORIES:
            raise ValueError(f"Unsupported material category '{self.category}'.")
        cat_spec = MATERIAL_CATEGORIES[self.category]
        allowed_subs: list[str] = cat_spec["subcategories"]  # type: ignore[assignment]

        if self.category == "Other Materials":
            if not self.subcategory:
                self.subcategory = "Custom Material"
            if not self.itemDetail and self.subcategory == "Custom Material":
                raise ValueError("Please specify the material item under 'Other Materials'.")
        else:
            if not self.subcategory or self.subcategory not in allowed_subs:
                raise ValueError(
                    f"Subcategory '{self.subcategory}' is invalid for '{self.category}'."
                )
            if self.subcategory == "Pulses (Dal)" and self.itemDetail and self.itemDetail not in DAL_VARIETIES:
                if len(self.itemDetail) < 2:
                    raise ValueError("Specify the Dal variety.")
            if self.subcategory.startswith("Other ") and not self.itemDetail:
                raise ValueError(f"Please specify details for '{self.subcategory}'.")

        unit_lower = self.unit.lower()
        if unit_lower not in MATERIAL_UNITS:
            raise ValueError(f"Unit must be one of: {', '.join(MATERIAL_UNITS)}.")
        self.unit = unit_lower
        return self


class ContributionCreateIn(BaseModel):
    model_config = ConfigDict(extra="ignore")

    donorId: str | None = None
    donorName: str | None = Field(default=None, max_length=200)
    donorEmail: str | None = Field(default=None, max_length=200)
    donorPhone: str | None = Field(default=None, max_length=40)
    donorType: Literal["Individual", "Corporate", "Foundation", "Government", "Other"] = "Individual"
    whatsappOptIn: bool = False

    donationType: Literal["Monetary", "Material"] = "Monetary"
    campaignId: str | None = None
    projectId: str | None = None
    category: str = Field(default="Online Donations", max_length=120)
    streamGroup: str = Field(default="Public & Small", max_length=120)
    amount: Decimal | None = Field(default=None, ge=0, lt=Decimal("1000000000000"))
    currency: str = Field(default="INR", max_length=10)
    contributedOn: date | None = None
    paymentMethod: str | None = Field(default=None, max_length=80)
    transactionReference: str | None = Field(default=None, max_length=120)
    status: Literal["Pledged", "Pending", "Received", "Failed", "Cancelled", "Refunded"] = "Received"
    receiptNumber: str | None = Field(default=None, max_length=120)

    deliveryMode: Literal["Not Applicable", "Pickup", "Drop-off"] = "Not Applicable"
    pickupAddress: str = Field(default="", max_length=500)
    notes: str = Field(default="", max_length=2000)

    materialItems: list[MaterialDonationItemIn] = Field(default_factory=list)

    @field_validator("donorEmail", mode="before")
    @classmethod
    def _clean_email(cls, value):
        if value is None:
            return None
        cleaned = str(value).strip().lower()
        if not cleaned:
            return None
        if not _EMAIL_RE.fullmatch(cleaned):
            raise ValueError("Enter a valid donor email address.")
        return cleaned

    @model_validator(mode="after")
    def _validate_donation(self):
        if not self.donorId and not (self.donorName or "").strip():
            raise ValueError("Select an existing donor or enter a donor name.")
        if self.donationType == "Monetary":
            if self.amount is None or self.amount <= 0:
                raise ValueError("Donation amount must be greater than zero for monetary donations.")
            self.deliveryMode = "Not Applicable"
            self.pickupAddress = ""
        else:
            if not self.materialItems:
                raise ValueError("Add at least one material item for a Material Donation.")
            if self.amount is None:
                self.amount = Decimal("0")
            if self.deliveryMode == "Not Applicable":
                self.deliveryMode = "Drop-off"
            if self.deliveryMode == "Pickup" and not (self.pickupAddress or "").strip():
                raise ValueError("Pickup address is required when Pickup delivery is selected.")
            if self.category in ("", "Online Donations"):
                cats = list(dict.fromkeys(item.category for item in self.materialItems))
                self.category = f"Material: {', '.join(cats[:2])}" + ("…" if len(cats) > 2 else "")
            if self.streamGroup in ("", "Public & Small"):
                self.streamGroup = "Material & In-Kind"
        return self
