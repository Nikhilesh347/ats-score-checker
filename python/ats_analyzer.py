"""Python ATS resume parser and compatibility scoring engine."""

from __future__ import annotations

import json
import math
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Set, Tuple

STOPWORDS: Set[str] = {
    "a", "an", "the", "and", "or", "but", "if", "in", "on", "at", "to", "for",
    "of", "with", "by", "from", "as", "is", "are", "was", "were", "be", "been",
    "being", "have", "has", "had", "do", "does", "did", "will", "would", "should",
    "could", "can", "may", "might", "must", "this", "that", "these", "those",
    "we", "you", "they", "our", "your", "their", "it", "its", "into", "about",
    "over", "under", "using", "use", "used", "work", "working", "experience",
    "years", "year", "role", "team", "strong", "good", "skills", "ability",
    "knowledge", "looking", "candidate", "required", "preferred", "responsibilities",
    "requirements", "including", "such", "well", "also", "more", "within", "across",
}

CANONICAL_ALIASES: Dict[str, str] = {
    "js": "javascript",
    "node": "node.js",
    "nodejs": "node.js",
    "reactjs": "react",
    "react.js": "react",
    "expressjs": "express.js",
    "express": "express.js",
    "postgres": "postgresql",
    "py": "python",
    "ml": "machine learning",
    "dl": "deep learning",
    "ai": "artificial intelligence",
    "cv": "computer vision",
    "oop": "object-oriented programming",
    "dbms": "database management",
    "dsa": "data structures",
    "k8s": "kubernetes",
    "ts": "typescript",
    "rest": "rest api",
    "restful": "rest api",
    "github": "git",
}

KNOWN_TECH_SKILLS: Set[str] = {
    "python", "c", "c++", "java", "javascript", "typescript", "html", "css",
    "react", "node.js", "express.js", "django", "flask", "fastapi", "spring",
    "mysql", "postgresql", "mongodb", "sqlite", "redis", "sql", "nosql",
    "git", "docker", "kubernetes", "aws", "azure", "gcp", "linux",
    "machine learning", "deep learning", "scikit-learn", "opencv", "tensorflow",
    "pytorch", "pandas", "numpy", "jupyter", "data structures", "algorithms",
    "object-oriented programming", "database management", "operating systems",
    "computer networking", "rest api", "graphql", "ci/cd", "agile", "scrum",
    "testing", "unit testing", "microservices", "nlp", "computer vision",
}

ACTION_VERBS: Set[str] = {
    "developed", "designed", "implemented", "built", "created", "engineered",
    "led", "optimized", "automated", "analyzed", "deployed", "integrated",
    "improved", "reduced", "increased", "managed", "collaborated", "architected",
}

STANDARD_SECTIONS: Dict[str, Tuple[str, ...]] = {
    "education": ("education", "academic", "bachelor", "university", "degree"),
    "experience": ("experience", "internship", "intern", "employment", "work history"),
    "skills": ("skills", "technical skills", "technologies", "tools stack", "tech stack"),
    "projects": ("projects", "academic projects", "personal projects"),
    "certifications": ("certifications", "certification", "achievement", "achievements", "courses"),
}


def extract_text_from_file(file_path: Path) -> str:
    """Extract text from PDF, DOCX, or plain text resume files."""
    if not file_path.exists():
        raise FileNotFoundError(f"Resume file not found: {file_path}")

    suffix = file_path.suffix.lower()
    if suffix in {".txt", ".md"}:
        return file_path.read_text(encoding="utf-8", errors="ignore")

    if suffix == ".docx":
        with zipfile.ZipFile(file_path, "r") as zf:
            xml_bytes = zf.read("word/document.xml")
        root = ET.fromstring(xml_bytes)
        paragraphs = []
        for elem in root.iter():
            if elem.tag.endswith("}t") and elem.text:
                paragraphs.append(elem.text)
            elif elem.tag.endswith("}p"):
                paragraphs.append("\n")
        return " ".join(paragraphs)

    if suffix == ".pdf":
        try:
            from pypdf import PdfReader  # type: ignore

            reader = PdfReader(str(file_path))
            pages = [page.extract_text() or "" for page in reader.pages]
            text = "\n".join(pages).strip()
            if text:
                return text
        except Exception:
            pass

        # Fallback: extract printable ASCII chunks if pypdf is unavailable
        raw = file_path.read_bytes().decode("latin-1", errors="ignore")
        chunks = re.findall(r"\(([^()]{2,})\)", raw)
        return " ".join(chunks)

    return file_path.read_text(encoding="utf-8", errors="ignore")


def normalize_token(token: str) -> str:
    """Normalize a token using lowercase and canonical aliases."""
    cleaned = token.strip().lower().strip(",.;:()[]{}")
    return CANONICAL_ALIASES.get(cleaned, cleaned)


def tokenize(text: str) -> List[str]:
    """Tokenize text preserving tech symbols like +, #, ., /."""
    raw_tokens = re.findall(r"[a-zA-Z0-9][a-zA-Z0-9+#./-]*", text.lower())
    tokens: List[str] = []
    for tok in raw_tokens:
        norm = normalize_token(tok)
        if len(norm) >= 2 and norm not in STOPWORDS:
            tokens.append(norm)
    return tokens


def extract_keywords(text: str) -> Set[str]:
    """Extract canonical single-word and multi-word keywords from text."""
    lowered = text.lower()
    found: Set[str] = set()

    # Check multi-word known skills first
    for skill in KNOWN_TECH_SKILLS:
        if " " in skill and skill in lowered:
            found.add(skill)

    tokens = tokenize(text)
    for tok in tokens:
        if tok in KNOWN_TECH_SKILLS or len(tok) >= 3:
            found.add(tok)

    # Also resolve multi-word aliases like "ml" -> "machine learning"
    for alias, target in CANONICAL_ALIASES.items():
        if re.search(rf"\b{re.escape(alias)}\b", lowered):
            found.add(target)

    return found


def compute_tfidf_cosine(text_a: str, text_b: str) -> float:
    """Compute TF-IDF cosine similarity (0..1) between two texts."""
    tokens_a = tokenize(text_a)
    tokens_b = tokenize(text_b)
    if not tokens_a or not tokens_b:
        return 0.0

    tf_a = Counter(tokens_a)
    tf_b = Counter(tokens_b)
    vocab = set(tf_a.keys()) | set(tf_b.keys())

    vec_a: Dict[str, float] = {}
    vec_b: Dict[str, float] = {}
    for term in vocab:
        df = int(term in tf_a) + int(term in tf_b)
        idf = math.log((2 + 1) / (df + 1)) + 1.0
        vec_a[term] = (tf_a[term] / len(tokens_a)) * idf
        vec_b[term] = (tf_b[term] / len(tokens_b)) * idf

    dot = sum(vec_a[t] * vec_b[t] for t in vocab)
    norm_a = math.sqrt(sum(v * v for v in vec_a.values()))
    norm_b = math.sqrt(sum(v * v for v in vec_b.values()))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return max(0.0, min(1.0, dot / (norm_a * norm_b)))


def evaluate_formatting_and_sections(resume_text: str) -> Tuple[float, Dict[str, Any], List[str]]:
    """Evaluate ATS structure, contact info, standard sections, and impact indicators."""
    lowered = resume_text.lower()
    words = re.findall(r"\b\w+\b", resume_text)
    word_count = len(words)

    has_email = bool(re.search(r"[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+", resume_text))
    has_phone = bool(re.search(r"(\+?\d[\d\s\-()]{7,}\d)", resume_text))
    has_profile_link = any(k in lowered for k in ("linkedin", "github", "portfolio", "http"))

    found_sections = {
        section: any(marker in lowered for marker in markers)
        for section, markers in STANDARD_SECTIONS.items()
    }
    section_count = sum(1 for present in found_sections.values() if present)

    action_verb_hits = sum(1 for verb in ACTION_VERBS if re.search(rf"\b{verb}\b", lowered))
    has_metrics = bool(re.search(r"\b\d+(?:\.\d+)?%|\b\d+\+|\b\d+\.\d+/\d+", resume_text))

    score = 0.0
    if has_email:
        score += 15.0
    if has_phone:
        score += 10.0
    if has_profile_link:
        score += 10.0

    score += (section_count / len(STANDARD_SECTIONS)) * 35.0
    score += min(15.0, action_verb_hits * 3.0)
    if has_metrics:
        score += 5.0
    if 180 <= word_count <= 1200:
        score += 10.0
    elif word_count >= 80:
        score += 5.0

    suggestions: List[str] = []
    if not has_email or not has_phone:
        suggestions.append("Include both a professional email address and phone number in the header.")
    if not has_profile_link:
        suggestions.append("Add links to your GitHub or LinkedIn profile for technical verification.")
    missing_sections = [sec.capitalize() for sec, present in found_sections.items() if not present]
    if missing_sections:
        suggestions.append(f"Consider adding standard ATS sections: {', '.join(missing_sections)}.")
    if action_verb_hits < 3:
        suggestions.append("Start bullet points with strong action verbs (e.g., Developed, Implemented, Designed).")
    if not has_metrics:
        suggestions.append("Quantify achievements with measurable metrics (e.g., percentages, latency, accuracy).")
    if word_count < 180:
        suggestions.append("Resume looks brief; expand project descriptions with tools and outcomes.")

    checklist = {
        "word_count": word_count,
        "has_email": has_email,
        "has_phone": has_phone,
        "has_profile_link": has_profile_link,
        "sections": found_sections,
        "action_verb_count": action_verb_hits,
        "has_quantifiable_metrics": has_metrics,
    }
    return round(min(100.0, score), 2), checklist, suggestions


def analyze_resume(resume_text: str, job_description: str) -> Dict[str, Any]:
    """Compare resume text against a job description and return ATS score breakdown."""
    if not resume_text.strip():
        raise ValueError("Resume text is empty or could not be extracted.")
    if not job_description.strip():
        raise ValueError("Job description cannot be empty.")

    jd_keywords = extract_keywords(job_description)
    resume_keywords = extract_keywords(resume_text)

    # Prioritize recognized technical keywords first when ordering matched/missing
    matched = sorted(
        jd_keywords & resume_keywords,
        key=lambda k: (k not in KNOWN_TECH_SKILLS, k),
    )
    missing = sorted(
        jd_keywords - resume_keywords,
        key=lambda k: (k not in KNOWN_TECH_SKILLS, k),
    )

    if jd_keywords:
        # Weight known technical skills slightly higher than generic JD words
        total_weight = sum(2.0 if kw in KNOWN_TECH_SKILLS else 1.0 for kw in jd_keywords)
        matched_weight = sum(2.0 if kw in KNOWN_TECH_SKILLS else 1.0 for kw in (jd_keywords & resume_keywords))
        keyword_score = round((matched_weight / total_weight) * 100.0, 2)
    else:
        keyword_score = 0.0

    raw_cosine = compute_tfidf_cosine(resume_text, job_description)
    # Rescale cosine similarity slightly so strong domain overlap maps meaningfully to 0-100
    similarity_score = round(min(100.0, raw_cosine * 145.0), 2)

    formatting_score, checklist, suggestions = evaluate_formatting_and_sections(resume_text)

    prioritized_missing = [kw for kw in missing if kw in KNOWN_TECH_SKILLS][:8]
    if prioritized_missing:
        suggestions.insert(
            0,
            f"Add or highlight relevant missing skills from the job description: {', '.join(prioritized_missing)}.",
        )

    overall_score = round(
        0.45 * keyword_score + 0.30 * similarity_score + 0.25 * formatting_score,
        2,
    )

    return {
        "overall_score": overall_score,
        "keyword_score": keyword_score,
        "similarity_score": similarity_score,
        "formatting_score": formatting_score,
        "matched_keywords": matched[:40],
        "missing_keywords": missing[:25],
        "checklist": checklist,
        "suggestions": suggestions,
        "extracted_preview": resume_text.strip()[:500],
    }


def main() -> None:
    payload_raw = sys.stdin.read()
    payload = json.loads(payload_raw)

    file_path_str = payload.get("filePath")
    resume_text = payload.get("resumeText") or ""
    if file_path_str:
        resume_text = extract_text_from_file(Path(file_path_str))

    job_description = payload.get("jobDescription") or ""
    result = analyze_resume(resume_text, job_description)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
