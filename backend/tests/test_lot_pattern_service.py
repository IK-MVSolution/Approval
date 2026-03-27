import importlib.util
import sys
import unittest
from datetime import date
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = ROOT / "backend" / "modules" / "measurement" / "lot_pattern_service.py"
CATALOG_PATH = ROOT / "backend" / "data" / "measurement" / "lot_pattern_catalog.json"


def _load_lot_pattern_module():
    spec = importlib.util.spec_from_file_location("measurement_lot_pattern_service_test", MODULE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


lot_pattern_module = _load_lot_pattern_module()
LotPatternService = lot_pattern_module.LotPatternService


class LotPatternServiceTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.service = LotPatternService(str(CATALOG_PATH))
        cls.cutover_service = LotPatternService(str(CATALOG_PATH), wd_improvement_cutover_date="2026-06-01")

    def test_sgt_valid_structure_with_digit_warning(self):
        result = self.service.validate(lot_number="T4728C024", model_family="Trident 4.x.x")

        self.assertTrue(result.valid)
        self.assertEqual(result.pattern_name, "SGT_THAI_PART_9")
        self.assertEqual(result.lot_type, "LOT_4")
        self.assertTrue(result.warnings)

    def test_sgt_invalid_structure_is_blocked(self):
        result = self.service.validate(lot_number="Q4728C024", model_family="Trident 4.x.x")

        self.assertFalse(result.valid)
        self.assertEqual(result.pattern_name, "SGT_THAI_PART_9")
        self.assertIn("Lot no. แบบ SGT", result.errors[0])

    def test_wd_initial_valid(self):
        result = self.service.validate(lot_number="E015ZA015", model_family="KAGRA")

        self.assertTrue(result.valid)
        self.assertEqual(result.pattern_name, "WD_INITIAL_9")
        self.assertEqual(result.warnings, [])

    def test_wd_initial_invalid_line_code_is_blocked(self):
        result = self.service.validate(lot_number="E065ZA015", model_family="KAGRA")

        self.assertFalse(result.valid)
        self.assertEqual(result.pattern_name, "WD_UNKNOWN_9")
        self.assertTrue(any("WD Initial" in error for error in result.errors))

    def test_wd_improvement_valid(self):
        result = self.service.validate(lot_number="B5B124015", model_family="KAGRA")

        self.assertTrue(result.valid)
        self.assertEqual(result.pattern_name, "WD_IMPROVEMENT_9")
        self.assertEqual(result.warnings, [])

    def test_wd_improvement_unknown_model_tab_warns(self):
        result = self.service.validate(lot_number="B5C124015", model_family="KAGRA")

        self.assertTrue(result.valid)
        self.assertEqual(result.pattern_name, "WD_IMPROVEMENT_9")
        self.assertTrue(any("Digit 3" in warning for warning in result.warnings))

    def test_wd_improvement_invalid_line_code_is_blocked(self):
        result = self.service.validate(lot_number="B5B624015", model_family="KAGRA")

        self.assertFalse(result.valid)
        self.assertEqual(result.pattern_name, "WD_UNKNOWN_9")
        self.assertTrue(any("WD Improvement" in error for error in result.errors))

    def test_wd_improvement_before_cutover_warns(self):
        result = self.cutover_service.validate(
            lot_number="B5B124015",
            model_family="KAGRA",
            evaluation_date=date(2026, 5, 20),
        )

        self.assertTrue(result.valid)
        self.assertEqual(result.pattern_name, "WD_IMPROVEMENT_9")
        self.assertTrue(any("cutover date 2026-06-01" in warning for warning in result.warnings))

    def test_wd_initial_after_cutover_is_blocked(self):
        result = self.cutover_service.validate(
            lot_number="E015ZA015",
            model_family="KAGRA",
            evaluation_date=date(2026, 6, 1),
        )

        self.assertFalse(result.valid)
        self.assertEqual(result.pattern_name, "WD_IMPROVEMENT_9")
        self.assertIn("2026-06-01", result.errors[0])


if __name__ == "__main__":
    unittest.main()
