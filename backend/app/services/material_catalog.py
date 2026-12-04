"""Material Donation categories, subcategories, Dal varieties, and measurement units."""
from __future__ import annotations

MATERIAL_CATEGORIES: dict[str, dict[str, object]] = {
    "Clothes": {
        "label": "Clothes",
        "subcategories": [
            "Men's Clothing",
            "Women's Clothing",
            "Children's Clothing",
            "Winter Wear",
            "Blankets",
            "Footwear",
            "Other Clothing Items",
        ],
        "defaultUnit": "pieces",
        "allowCustom": False,
    },
    "Food": {
        "label": "Food",
        "subcategories": [
            "Rice",
            "Wheat",
            "Wheat Flour (Atta)",
            "Pulses (Dal)",
            "Cooking Oil",
            "Sugar",
            "Salt",
            "Spices",
            "Biscuits",
            "Packaged Food",
            "Other Food Items",
        ],
        "subVarieties": {
            "Pulses (Dal)": [
                "Toor Dal",
                "Moong Dal",
                "Masoor Dal",
                "Chana Dal",
                "Urad Dal",
            ],
        },
        "defaultUnit": "kg",
        "allowCustom": False,
    },
    "Educational Materials": {
        "label": "Educational Materials",
        "subcategories": [
            "Books",
            "Notebooks",
            "School Stationery",
            "School Bags",
            "Pens and Pencils",
            "Other Educational Materials",
        ],
        "defaultUnit": "pieces",
        "allowCustom": False,
    },
    "Household Essentials": {
        "label": "Household Essentials",
        "subcategories": [
            "Utensils",
            "Cleaning Supplies",
            "Bedding",
            "Furniture",
            "Other Household Items",
        ],
        "defaultUnit": "pieces",
        "allowCustom": False,
    },
    "Medical Supplies": {
        "label": "Medical Supplies",
        "subcategories": [
            "First Aid Supplies",
            "Hygiene Products",
            "Sanitary Products",
            "Other Medical Supplies",
        ],
        "defaultUnit": "boxes",
        "allowCustom": False,
    },
    "Other Materials": {
        "label": "Other Materials",
        "subcategories": [
            "Custom Material",
        ],
        "defaultUnit": "pieces",
        "allowCustom": True,
    },
}

MATERIAL_UNITS = [
    "kg",
    "grams",
    "litres",
    "packets",
    "pieces",
    "boxes",
    "sets",
    "pairs",
    "cartons",
    "other",
]

DAL_VARIETIES = ["Toor Dal", "Moong Dal", "Masoor Dal", "Chana Dal", "Urad Dal"]


def format_material_item_label(category: str, subcategory: str, item_detail: str | None = None) -> str:
    cat = (category or "").strip()
    sub = (subcategory or "").strip()
    detail = (item_detail or "").strip()
    if cat == "Other Materials" and detail:
        return f"{detail} (Other Materials)"
    if detail and detail.lower() != sub.lower():
        return f"{sub} — {detail}"
    return sub or cat
