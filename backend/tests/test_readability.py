import unittest
from backend.resume_readability import analyze_readability


class ReadabilityTests(unittest.TestCase):
    def test_extracted_bullet_formats(self):
        for text in ["•Built APIs\n▪Tested services", "\uf0b7\nBuilt APIs\n\uf0a7 Tested services",
                     "• Built APIs • Tested services", "– Built APIs\n- Tested services"]:
            self.assertEqual(analyze_readability(text).findings[4].status, "found")

    def test_summary_is_not_evidence_of_missing_bullets(self):
        text = "Summary\n" + "Experienced software developer " * 6 + "\nExperience\nBuilt APIs"
        finding = analyze_readability(text).findings[4]
        self.assertEqual(finding.status, "review")
        self.assertFalse(finding.excerpt)

    def test_specific_issues(self):
        report = analyze_readability("dev@example.com\n\nTech stack: SQL\nDeveloped reporting tools")
        issues = {item.id: item for item in report.findings}
        self.assertIn("phone number", issues["contact"].detail)
        self.assertNotIn("email", issues["contact"].detail)
        self.assertEqual(issues["skills"].line_number, 3)
        self.assertEqual(issues["impact"].excerpt, "Developed reporting tools")
        self.assertTrue(all(item.example and item.suggestion for item in report.findings))

    def test_passes_and_percentage(self):
        report = analyze_readability("Dev@example.com +91 98765 43210\nExperience\n- Reduced costs 25%.\n- Built tools\nEducation\nSkills")
        self.assertEqual(report.passed_checks, 6)
        self.assertFalse(any(item.example for item in report.findings))

    def test_year_range_is_not_phone(self):
        report = analyze_readability("dev@example.com\nExperience\n2019 - 2024\n- Built APIs")
        self.assertEqual(report.findings[0].status, "review")
        self.assertIn("Only 1", report.findings[4].detail)
