/**
 * Express server for the ATS Score Checker full-stack application.
 */

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const express = require("express");
const multer = require("multer");

const { AnalysisRepository } = require("./src/db");

function resolvePythonExecutable() {
  if (process.env.PYTHON_PATH && fs.existsSync(process.env.PYTHON_PATH)) {
    return process.env.PYTHON_PATH;
  }

  const candidates = [
    path.join(
      process.env.LOCALAPPDATA || "",
      "Programs",
      "Python",
      "Python312",
      "python.exe"
    ),
    path.join(
      process.env.LOCALAPPDATA || "",
      "Programs",
      "Python",
      "Python311",
      "python.exe"
    ),
    "python",
    "python3",
    "py",
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const check = spawnSync(candidate, ["--version"], {
        encoding: "utf-8",
        timeout: 3000,
      });
      if (check.status === 0) {
        return candidate;
      }
    } catch (_err) {
      // Try next candidate
    }
  }
  return "python";
}

function runPythonAnalyzer(pythonBin, payload) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, "python", "ats_analyzer.py");
    const proc = spawn(pythonBin, [scriptPath], { stdio: ["pipe", "pipe", "pipe"] });

    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf-8");
    });
    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf-8");
    });
    proc.on("error", (err) => reject(err));
    proc.on("close", (code) => {
      if (code !== 0) {
        return reject(new Error(stderr || `Python analyzer exited with code ${code}`));
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (err) {
        reject(new Error(`Invalid JSON from analyzer: ${err.message}`));
      }
    });

    proc.stdin.write(JSON.stringify(payload));
    proc.stdin.end();
  });
}

async function createApp(options = {}) {
  const app = express();
  const uploadsDir = options.uploadsDir || path.join(__dirname, "uploads");
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const upload = multer({
    dest: uploadsDir,
    limits: { fileSize: 5 * 1024 * 1024 },
  });

  const repo = options.repo || new AnalysisRepository();
  await repo.init();
  const pythonBin = options.pythonBin || resolvePythonExecutable();

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(express.static(path.join(__dirname, "public")));

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      dbMode: repo.mode,
      pythonExecutable: pythonBin,
    });
  });

  app.post("/api/analyze", upload.single("resume"), async (req, res) => {
    const uploadedFile = req.file;
    try {
      const jobDescription = (req.body.jobDescription || "").trim();
      const resumeText = (req.body.resumeText || "").trim();
      const jobTitle = (req.body.jobTitle || "Target Role").trim();
      const candidateName = (req.body.candidateName || "Candidate").trim();

      if (!jobDescription) {
        return res.status(400).json({ error: "Job description is required." });
      }
      if (!uploadedFile && !resumeText) {
        return res
          .status(400)
          .json({ error: "Upload a resume file or paste resume text." });
      }

      let filePathForPython = null;
      if (uploadedFile) {
        const ext = path.extname(uploadedFile.originalname || ".txt");
        filePathForPython = `${uploadedFile.path}${ext}`;
        fs.renameSync(uploadedFile.path, filePathForPython);
      }

      const analysis = await runPythonAnalyzer(pythonBin, {
        filePath: filePathForPython,
        resumeText,
        jobDescription,
      });

      const saved = await repo.saveAnalysis({
        candidate_name: candidateName,
        filename: uploadedFile ? uploadedFile.originalname : "pasted-resume.txt",
        job_title: jobTitle,
        overall_score: analysis.overall_score,
        keyword_score: analysis.keyword_score,
        similarity_score: analysis.similarity_score,
        formatting_score: analysis.formatting_score,
        matched_keywords: analysis.matched_keywords,
        missing_keywords: analysis.missing_keywords,
        suggestions: analysis.suggestions,
      });

      return res.json({
        id: saved.id,
        dbMode: repo.mode,
        candidate_name: saved.candidate_name,
        filename: saved.filename,
        job_title: saved.job_title,
        ...analysis,
      });
    } catch (err) {
      return res.status(500).json({ error: err.message || "Failed to analyze resume." });
    } finally {
      if (uploadedFile) {
        const ext = path.extname(uploadedFile.originalname || ".txt");
        const renamed = `${uploadedFile.path}${ext}`;
        [uploadedFile.path, renamed].forEach((p) => {
          if (fs.existsSync(p)) {
            fs.unlinkSync(p);
          }
        });
      }
    }
  });

  app.get("/api/history", async (_req, res) => {
    const items = await repo.listAnalyses(25);
    res.json({ dbMode: repo.mode, items });
  });

  app.delete("/api/history/:id", async (req, res) => {
    const deleted = await repo.deleteAnalysis(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "Record not found." });
    }
    return res.json({ deleted: true });
  });

  app.locals.repo = repo;
  return app;
}

if (require.main === module) {
  const PORT = Number(process.env.PORT || 3000);
  createApp()
    .then((app) => {
      app.listen(PORT, () => {
        console.log(
          `ATS Score Checker running at http://localhost:${PORT} (DB: ${app.locals.repo.mode})`
        );
      });
    })
    .catch((err) => {
      console.error("Failed to start server:", err);
      process.exit(1);
    });
}

module.exports = { createApp, resolvePythonExecutable };
