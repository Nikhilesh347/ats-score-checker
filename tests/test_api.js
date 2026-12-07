const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { createApp } = require("../server");
const { AnalysisRepository } = require("../src/db");

test("ATS API health, analyze, history, and delete endpoints", async () => {
  process.env.USE_LOCAL_DB = "true";
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ats-test-"));
  const repo = new AnalysisRepository({
    fallbackFile: path.join(tmpDir, "history.json"),
  });

  const app = await createApp({
    repo,
    uploadsDir: path.join(tmpDir, "uploads"),
  });

  const server = await new Promise((resolve, reject) => {
    const srv = app.listen(0, "127.0.0.1", () => resolve(srv));
    srv.on("error", reject);
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, "ok");

    const form = new FormData();
    form.append("candidateName", "Nikhilesh Das");
    form.append("jobTitle", "Backend Developer");
    form.append(
      "resumeText",
      [
        "Nikhilesh Das | nikhilesh@example.com | +91 6371149052 | github.com/nikhilesh | linkedin.com/in/nikhilesh",
        "Education: Bachelor of Technology in Computer Science and Engineering (GPA: 7.17/10).",
        "Experience: Python Intern - Developed REST APIs and database-backed web applications using Python, Django, Node.js, Express.js, and MySQL.",
        "Skills: Python, JavaScript, Node.js, Express.js, MySQL, MongoDB, HTML, CSS, Git, Object-Oriented Programming, DBMS.",
        "Projects: Designed and implemented a full-stack ATS Score Checker using Python, Node.js, Express.js, and MySQL improving resume screening speed by 40%.",
        "Built a Dynamic Vehicle Routing System in Python using Dijkstra's Algorithm and graph data structures.",
        "Certifications: Google IT Automation with Python (Coursera), Innovation by Design (NPTEL).",
      ].join("\n")
    );
    form.append(
      "jobDescription",
      "Hiring Backend Developer skilled in Python, Node.js, Express.js, MySQL, JavaScript, Git, and Docker."
    );

    const analyzeRes = await fetch(`${baseUrl}/api/analyze`, {
      method: "POST",
      body: form,
    });
    assert.equal(analyzeRes.status, 200);
    const analysis = await analyzeRes.json();
    assert.ok(analysis.overall_score > 60);
    assert.ok(analysis.matched_keywords.includes("python"));
    assert.ok(analysis.missing_keywords.includes("docker"));

    const historyRes = await fetch(`${baseUrl}/api/history`);
    assert.equal(historyRes.status, 200);
    const history = await historyRes.json();
    assert.equal(history.items.length, 1);

    const delRes = await fetch(`${baseUrl}/api/history/${analysis.id}`, {
      method: "DELETE",
    });
    assert.equal(delRes.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await repo.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
