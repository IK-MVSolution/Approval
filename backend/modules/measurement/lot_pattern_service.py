from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from datetime import date, datetime


@dataclass(frozen=True)
class LotValidationResult:
    valid: bool
    normalized_lot: str
    customer_type: str
    pattern_name: str
    lot_type: str
    message: str
    errors: list[str]
    warnings: list[str]
    digit_codes: list[str]

    def to_dict(self) -> dict:
        return {
            "valid": self.valid,
            "normalizedLot": self.normalized_lot,
            "customerType": self.customer_type,
            "patternName": self.pattern_name,
            "lotType": self.lot_type,
            "message": self.message,
            "errors": self.errors,
            "warnings": self.warnings,
            "digitCodes": self.digit_codes,
        }


class LotPatternService:
    # Customer screenshots and answer sheet confirm these 2 families of lot patterns.
    # The workbook-provided digit tables are reliable for family/customer-type mapping,
    # but not complete enough to safely hard-block every per-version digit code. So:
    # - structural violations are blocking errors
    # - unknown workbook digit codes become warnings
    SGT_MONTH_CODES = set("123456789XYZ")
    SGT_REGEX = re.compile(r"^[PT][0-9]{2}[0-9][1-9XYZ][A-Z0-9][0-9]{3}$")
    WD_GENERIC_REGEX = re.compile(r"^[A-Z0-9]{9}$")
    WD_INITIAL_SUPPLIERS = {"E", "B"}
    WD_INITIAL_LINE_CODES = {"01", "02", "03", "04", "05"}
    WD_IMPROVEMENT_SUPPLIERS = {"N", "A", "B"}
    WD_IMPROVEMENT_LINE_CODES = {"1", "2", "3", "4", "5"}
    WD_IMPROVEMENT_PROGRAM_REGEX = re.compile(r"^[A-Z1-9]$")

    def __init__(self, catalog_path: str, wd_improvement_cutover_date: str | None = None):
        self.catalog_path = catalog_path
        self._catalog = None
        self.wd_improvement_cutover_date = self._parse_cutover_date(
            wd_improvement_cutover_date or os.getenv("MEASUREMENT_WD_IMPROVEMENT_CUTOVER_DATE")
        )

    def _load_catalog(self) -> dict:
        if self._catalog is not None:
            return self._catalog

        payload = {"families": {}}
        try:
            with open(self.catalog_path, "r", encoding="utf-8") as handle:
                payload = json.load(handle)
        except FileNotFoundError:
            payload = {"families": {}}

        self._catalog = payload
        return payload

    @staticmethod
    def _normalize_family(value: str | None) -> str:
        return str(value or "").strip().upper()

    @staticmethod
    def normalize_lot(value: str | None) -> str:
        return re.sub(r"\s+", "", str(value or "").strip().upper())

    @staticmethod
    def _parse_cutover_date(value: str | None) -> date | None:
        text = str(value or "").strip()
        if not text:
            return None
        try:
            return datetime.strptime(text, "%Y-%m-%d").date()
        except ValueError:
            return None

    def get_family_entry(self, model_family: str | None) -> dict:
        key = self._normalize_family(model_family)
        families = self._load_catalog().get("families") or {}
        return families.get(key) or {}

    def get_customer_type(self, model_family: str | None) -> str:
        entry = self.get_family_entry(model_family)
        customer_type = str(entry.get("customerType") or "").strip().upper()
        return customer_type or "SGT"

    @staticmethod
    def infer_lot_type(lot_number: str | None) -> str:
        text = str(lot_number or "").strip()
        if not text:
            return ""
        digit_matches = re.findall(r"[0-9]", text)
        if not digit_matches:
            return ""
        last_digit = digit_matches[-1]
        if last_digit == "4":
            return "LOT_4"
        if last_digit == "9":
            return "LOT_9"
        return ""

    def _validate_sgt(self, normalized_lot: str, digit_codes: list[str], model_family: str | None) -> tuple[str, list[str], list[str]]:
        errors: list[str] = []
        warnings: list[str] = []
        pattern_name = "SGT_THAI_PART_9"

        if len(normalized_lot) != 9:
            errors.append("Lot no. แบบ SGT ต้องยาว 9 หลัก/ตัวอักษร")
            return pattern_name, errors, warnings
        if not self.SGT_REGEX.fullmatch(normalized_lot):
            errors.append(
                "Lot no. แบบ SGT ต้องเป็นรูปแบบ P/T + line 2 digits + year + month + model digit + running 3 digits"
            )
            return pattern_name, errors, warnings

        month_code = normalized_lot[4]
        if month_code not in self.SGT_MONTH_CODES:
            errors.append("Digit 5 ของ Lot SGT ต้องเป็นเดือนผลิต (1-9, X, Y, Z)")

        if digit_codes:
            digit_six = normalized_lot[5]
            if digit_six not in digit_codes:
                warnings.append(
                    f"Digit 6 = '{digit_six}' ไม่อยู่ในรายการ digit code ของ workbook สำหรับ {model_family}"
                )

        return pattern_name, errors, warnings

    def _validate_wd_initial(self, normalized_lot: str) -> tuple[str, list[str], list[str]]:
        errors: list[str] = []
        warnings: list[str] = []
        pattern_name = "WD_INITIAL_9"

        if len(normalized_lot) != 9:
            errors.append("Lot no. แบบ WD Initial ต้องยาว 9 หลัก/ตัวอักษร")
            return pattern_name, errors, warnings
        if not self.WD_GENERIC_REGEX.fullmatch(normalized_lot):
            errors.append("Lot no. แบบ WD Initial ต้องเป็นตัวอักษร/ตัวเลข 9 หลักเท่านั้น")
            return pattern_name, errors, warnings

        if normalized_lot[0] not in self.WD_INITIAL_SUPPLIERS:
            errors.append("Digit 1 ของ WD Initial ต้องเป็น E หรือ B")
        if normalized_lot[1:3] not in self.WD_INITIAL_LINE_CODES:
            errors.append("Digit 2-3 ของ WD Initial ต้องเป็น line code 01-05")
        if not normalized_lot[3].isdigit():
            errors.append("Digit 4 ของ WD Initial ต้องเป็นปีผลิต (0-9)")
        if normalized_lot[4] not in self.SGT_MONTH_CODES:
            errors.append("Digit 5 ของ WD Initial ต้องเป็นเดือนผลิต (1-9, X, Y, Z)")
        if not normalized_lot[5].isalnum():
            errors.append("Digit 6 ของ WD Initial ต้องเป็น Program no. แบบตัวอักษรหรือตัวเลข")
        if not normalized_lot[6:8].isdigit():
            errors.append("Digit 7-8 ของ WD Initial ต้องเป็น Serial no. 2 หลัก")
        if not normalized_lot[8].isdigit():
            errors.append("Digit 9 ของ WD Initial ต้องเป็น Sub no. 1 หลัก")

        return pattern_name, errors, warnings

    def _validate_wd_improvement(
        self,
        normalized_lot: str,
        digit_codes: list[str],
        model_family: str | None,
    ) -> tuple[str, list[str], list[str]]:
        errors: list[str] = []
        warnings: list[str] = []
        pattern_name = "WD_IMPROVEMENT_9"

        if len(normalized_lot) != 9:
            errors.append("Lot no. แบบ WD Improvement ต้องยาว 9 หลัก/ตัวอักษร")
            return pattern_name, errors, warnings
        if not self.WD_GENERIC_REGEX.fullmatch(normalized_lot):
            errors.append("Lot no. แบบ WD Improvement ต้องเป็นตัวอักษร/ตัวเลข 9 หลักเท่านั้น")
            return pattern_name, errors, warnings

        if normalized_lot[0] not in self.WD_IMPROVEMENT_SUPPLIERS:
            errors.append("Digit 1 ของ WD Improvement ต้องเป็น N, A หรือ B")
        if not self.WD_IMPROVEMENT_PROGRAM_REGEX.fullmatch(normalized_lot[1]):
            errors.append("Digit 2 ของ WD Improvement ต้องเป็น A-Z หรือ 1-9")
        if not normalized_lot[2].isalnum():
            errors.append("Digit 3 ของ WD Improvement ต้องเป็น model/tab code แบบตัวอักษรหรือตัวเลข")
        if normalized_lot[3] not in self.WD_IMPROVEMENT_LINE_CODES:
            errors.append("Digit 4 ของ WD Improvement ต้องเป็น line code 1-5")
        if not normalized_lot[4].isdigit():
            errors.append("Digit 5 ของ WD Improvement ต้องเป็นปีผลิต (0-9)")
        if normalized_lot[5] not in self.SGT_MONTH_CODES:
            errors.append("Digit 6 ของ WD Improvement ต้องเป็นเดือนผลิต (1-9, X, Y, Z)")
        if not normalized_lot[6:8].isdigit():
            errors.append("Digit 7-8 ของ WD Improvement ต้องเป็น Serial no. 2 หลัก")
        if not normalized_lot[8].isdigit():
            errors.append("Digit 9 ของ WD Improvement ต้องเป็น Sub no. 1 หลัก")

        if not errors and digit_codes:
            model_tab_code = normalized_lot[2]
            if model_tab_code not in digit_codes:
                warnings.append(
                    f"Digit 3 = '{model_tab_code}' ไม่อยู่ในรายการ model/tab code ของ workbook สำหรับ {model_family}"
                )

        return pattern_name, errors, warnings

    def _validate_wd(
        self,
        normalized_lot: str,
        digit_codes: list[str],
        model_family: str | None,
        evaluation_date: date,
    ) -> tuple[str, list[str], list[str]]:
        initial_pattern, initial_errors, initial_warnings = self._validate_wd_initial(normalized_lot)
        improvement_pattern, improvement_errors, improvement_warnings = self._validate_wd_improvement(
            normalized_lot,
            digit_codes,
            model_family,
        )

        cutover_date = self.wd_improvement_cutover_date

        if cutover_date and evaluation_date >= cutover_date:
            if not improvement_errors:
                return improvement_pattern, improvement_errors, improvement_warnings
            if not initial_errors:
                errors = [
                    f"Lot no. แบบ WD Improvement ถูกบังคับใช้ตั้งแต่ {cutover_date.isoformat()}",
                    "Lot no. นี้ตรง WD Initial แต่ไม่ตรง WD Improvement",
                ]
                return improvement_pattern, errors, initial_warnings
        else:
            if not initial_errors:
                return initial_pattern, initial_errors, initial_warnings
            if not improvement_errors:
                warnings = list(improvement_warnings)
                if cutover_date:
                    warnings.append(
                        f"Lot no. นี้ตรง WD Improvement ก่อน cutover date {cutover_date.isoformat()}"
                    )
                return improvement_pattern, improvement_errors, warnings

        if not initial_errors:
            return initial_pattern, initial_errors, initial_warnings
        if not improvement_errors:
            return improvement_pattern, improvement_errors, improvement_warnings

        errors = [
            "Lot no. แบบ WD ต้องตรงกับ WD Initial หรือ WD Improvement",
            f"WD Initial: {initial_errors[0]}",
            f"WD Improvement: {improvement_errors[0]}",
        ]
        return "WD_UNKNOWN_9", errors, []

    def validate(
        self,
        *,
        lot_number: str | None,
        model_family: str | None,
        evaluation_date: date | None = None,
    ) -> LotValidationResult:
        normalized_lot = self.normalize_lot(lot_number)
        customer_type = self.get_customer_type(model_family)
        digit_codes = list((self.get_family_entry(model_family).get("digitCodes") or []))
        lot_type = self.infer_lot_type(normalized_lot)
        errors: list[str] = []
        warnings: list[str] = []
        evaluation_date = evaluation_date or date.today()

        if not normalized_lot:
            errors.append("Lot no. is required.")
            return LotValidationResult(
                valid=False,
                normalized_lot=normalized_lot,
                customer_type=customer_type,
                pattern_name="",
                lot_type=lot_type,
                message=errors[0],
                errors=errors,
                warnings=warnings,
                digit_codes=digit_codes,
            )

        if customer_type == "SGT":
            pattern_name, errors, warnings = self._validate_sgt(normalized_lot, digit_codes, model_family)
        else:
            pattern_name, errors, warnings = self._validate_wd(
                normalized_lot,
                digit_codes,
                model_family,
                evaluation_date,
            )

        valid = not errors
        if valid and warnings:
            message = f"Lot no. ผ่าน pattern {pattern_name} แต่มี warning จาก workbook/image rule"
        elif valid:
            message = f"Lot no. format is valid ({pattern_name})."
        else:
            message = errors[0]

        return LotValidationResult(
            valid=valid,
            normalized_lot=normalized_lot,
            customer_type=customer_type,
            pattern_name=pattern_name,
            lot_type=lot_type,
            message=message,
            errors=errors,
            warnings=warnings,
            digit_codes=digit_codes,
        )


def build_default_lot_pattern_service(backend_root: str) -> LotPatternService:
    catalog_path = os.path.join(backend_root, "data", "measurement", "lot_pattern_catalog.json")
    return LotPatternService(catalog_path=catalog_path)
