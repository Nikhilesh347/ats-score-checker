"""Unit tests for the Python ATS analyzer engine."""

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))

from ats_analyzer import analyze_resume, extract_text_from_file  # noqa: E402


class TestATSAnalyzer(unittest.TestCase):
    def test_high_match_resume_scores_well(self) -> None:
        resume = """
        Nikhilesh Das
        nikhilesh@example.com | +91 9876543210 | github.com/nikhilesh
        Education: B.Tech Computer Science
        Experience: Developed REST APIs using Python, Node.js, Express.js, and MySQL.
        Skills: Python, JavaScript, Node.js, Express.js, MySQL, Git, HTML, CSS
        Projects: Built ATS Score Checker achieving 92% parsing accuracy.
        Certifications: Google IT Automation with Python
        """
        jd = "Looking for a Python, Node.js, Express.js, MySQL, JavaScript, HTML, CSS, Git developer."
        result = analyze_resume(resume, jd)
        self.assertGreaterEqual(result["overall_score"], 75.0)
        self.assertIn("python", result["matched_keywords"])
        self.assertIn("mysql", result["matched_keywords"])

    def test_missing_keywords_detected(self) -> None:
        resume = "Skills: HTML, CSS. Built static pages."
        jd = "Requires Python, Docker, Kubernetes, PostgreSQL, and React."
        result = analyze_resume(resume, jd)
        self.assertLess(result["overall_score"], 55.0)
        self.assertIn("docker", result["missing_keywords"])
        self.assertIn("kubernetes", result["missing_keywords"])

    def test_txt_file_extraction(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "resume.txt"
            p.write_text("Python MySQL Express.js", encoding="utf-8")
            extracted = extract_text_from_file(p)
            self.assertIn("Python", extracted)


if __name__ == "__main__":
    unittest.main()
