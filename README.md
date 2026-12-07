# ATS Score Checker

Full-stack Applicant Tracking System (ATS) compatibility scoring web application built with **Node.js**, **Express.js**, **Python**, **MySQL**, **HTML**, **CSS**, and **JavaScript**.

## Features
- **Multi-Format Resume Parsing (Python)**: Extracts text from `.pdf`, `.docx`, `.txt`, and `.md` uploads or pasted resume text.
- **Weighted ATS Scoring Engine**:
  - **Keyword Match (45%)**: Canonicalizes aliases (`nodejs` -> `node.js`, `ml` -> `machine learning`, etc.) and compares technical/domain keywords.
  - **TF-IDF Cosine Similarity (30%)**: Measures contextual vocabulary overlap between resume and job description.
  - **Structure & Formatting (25%)**: Checks contact details, standard ATS sections, action verbs, and quantifiable metrics.
- **MySQL Persistence with Automatic Fallback**: Stores analysis history in MySQL (`database/schema.sql`), with automatic fallback to `data/history.json` when no MySQL server is running locally.
- **Interactive Web UI**: Drag-and-drop upload, animated radial score gauge, matched/missing keyword chips, actionable suggestions, and scan history.

## Project Structure
```text
ats-score-checker/
├── database/
│   └── schema.sql
├── public/
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── python/
│   ├── ats_analyzer.py
│   └── requirements.txt
├── src/
│   └── db.js
├── tests/
│   ├── test_analyzer.py
│   └── test_api.js
├── .env.example
├── package.json
├── server.js
└── README.md
```

## Quick Start
```bash
npm install
pip install -r python/requirements.txt
# Optional: configure .env for MySQL (otherwise uses local JSON fallback automatically)
npm start
```
Then open `http://localhost:3000`.

## Running Tests
```bash
python -m unittest discover -s tests -v
npm test
```
