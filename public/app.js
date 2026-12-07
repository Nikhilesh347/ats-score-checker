const form = document.getElementById("atsForm");
const resumeFileInput = document.getElementById("resumeFile");
const browseBtn = document.getElementById("browseBtn");
const dropzone = document.getElementById("dropzone");
const fileLabel = document.getElementById("fileLabel");
const resumeTextInput = document.getElementById("resumeText");
const jobDescriptionInput = document.getElementById("jobDescription");
const jobTitleInput = document.getElementById("jobTitle");
const candidateNameInput = document.getElementById("candidateName");
const errorBanner = document.getElementById("errorBanner");
const analyzeBtn = document.getElementById("analyzeBtn");
const clearBtn = document.getElementById("clearBtn");
const loadSampleBtn = document.getElementById("loadSampleBtn");
const dbBadge = document.getElementById("dbBadge");

const emptyState = document.getElementById("emptyState");
const resultsView = document.getElementById("resultsView");
const gaugeFill = document.getElementById("gaugeFill");
const overallScoreValue = document.getElementById("overallScoreValue");
const keywordScoreVal = document.getElementById("keywordScoreVal");
const similarityScoreVal = document.getElementById("similarityScoreVal");
const formattingScoreVal = document.getElementById("formattingScoreVal");
const keywordBar = document.getElementById("keywordBar");
const similarityBar = document.getElementById("similarityBar");
const formattingBar = document.getElementById("formattingBar");
const matchedKeywordsEl = document.getElementById("matchedKeywords");
const missingKeywordsEl = document.getElementById("missingKeywords");
const suggestionsList = document.getElementById("suggestionsList");
const historyBody = document.getElementById("historyBody");
const refreshHistoryBtn = document.getElementById("refreshHistoryBtn");

let selectedFile = null;

function setSelectedFile(file) {
  selectedFile = file || null;
  if (selectedFile) {
    fileLabel.textContent = `Selected: ${selectedFile.name} (${Math.round(selectedFile.size / 1024)} KB)`;
  } else {
    fileLabel.innerHTML =
      'Drag &amp; drop PDF, DOCX, or TXT resume here, or <button type="button" id="browseBtnInner" class="link-btn">browse</button>';
    const inner = document.getElementById("browseBtnInner");
    if (inner) inner.addEventListener("click", () => resumeFileInput.click());
  }
}

browseBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  resumeFileInput.click();
});

dropzone.addEventListener("click", () => resumeFileInput.click());
dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  if (e.dataTransfer.files && e.dataTransfer.files[0]) {
    setSelectedFile(e.dataTransfer.files[0]);
  }
});

resumeFileInput.addEventListener("change", () => {
  if (resumeFileInput.files && resumeFileInput.files[0]) {
    setSelectedFile(resumeFileInput.files[0]);
  }
});

function renderChips(container, items, className, fallbackText) {
  container.innerHTML = "";
  if (!items || items.length === 0) {
    const span = document.createElement("span");
    span.className = "subtitle";
    span.textContent = fallbackText;
    container.appendChild(span);
    return;
  }
  items.forEach((kw) => {
    const chip = document.createElement("span");
    chip.className = `chip ${className}`;
    chip.textContent = kw;
    container.appendChild(chip);
  });
}

function renderResults(data) {
  emptyState.classList.add("hidden");
  resultsView.classList.remove("hidden");

  const score = Math.round(data.overall_score);
  overallScoreValue.textContent = score;

  const circumference = 326.72;
  const offset = circumference - (Math.min(100, Math.max(0, score)) / 100) * circumference;
  gaugeFill.style.strokeDashoffset = String(offset);
  gaugeFill.style.stroke = score >= 75 ? "#22c55e" : score >= 50 ? "#f59e0b" : "#ef4444";

  keywordScoreVal.textContent = `${data.keyword_score}%`;
  similarityScoreVal.textContent = `${data.similarity_score}%`;
  formattingScoreVal.textContent = `${data.formatting_score}%`;

  keywordBar.style.width = `${Math.min(100, data.keyword_score)}%`;
  similarityBar.style.width = `${Math.min(100, data.similarity_score)}%`;
  formattingBar.style.width = `${Math.min(100, data.formatting_score)}%`;

  renderChips(matchedKeywordsEl, data.matched_keywords, "chip-match", "No matched keywords found.");
  renderChips(missingKeywordsEl, data.missing_keywords, "chip-miss", "No missing keywords!");

  suggestionsList.innerHTML = "";
  (data.suggestions || []).forEach((tip) => {
    const li = document.createElement("li");
    li.textContent = tip;
    suggestionsList.appendChild(li);
  });
}

async function fetchHealth() {
  try {
    const res = await fetch("/api/health");
    const data = await res.json();
    dbBadge.textContent =
      data.dbMode === "mysql" ? "DB: MySQL Connected" : "DB: Local JSON Fallback";
  } catch (_err) {
    dbBadge.textContent = "Server Offline";
  }
}

async function loadHistory() {
  try {
    const res = await fetch("/api/history");
    const data = await res.json();
    historyBody.innerHTML = "";
    if (!data.items || data.items.length === 0) {
      const tr = document.createElement("tr");
      tr.innerHTML = '<td colspan="6" class="subtitle">No analyses recorded yet.</td>';
      historyBody.appendChild(tr);
      return;
    }

    data.items.forEach((item) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${escapeHtml(item.candidate_name)}</td>
        <td>${escapeHtml(item.job_title)}</td>
        <td>${escapeHtml(item.filename)}</td>
        <td><strong>${Number(item.overall_score).toFixed(1)}%</strong></td>
        <td>${Number(item.keyword_score).toFixed(1)}%</td>
        <td>
          <button type="button" class="link-btn view-btn">View</button>
          <button type="button" class="link-btn del-btn" style="margin-left:10px;color:#f87171;">Delete</button>
        </td>
      `;
      tr.querySelector(".view-btn").addEventListener("click", () => renderResults(item));
      tr.querySelector(".del-btn").addEventListener("click", async () => {
        await fetch(`/api/history/${item.id}`, { method: "DELETE" });
        loadHistory();
      });
      historyBody.appendChild(tr);
    });
  } catch (_err) {
    // Ignore transient load error
  }
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorBanner.classList.add("hidden");
  analyzeBtn.disabled = true;
  analyzeBtn.textContent = "Analyzing...";

  try {
    const formData = new FormData();
    formData.append("candidateName", candidateNameInput.value || "Candidate");
    formData.append("jobTitle", jobTitleInput.value || "Target Role");
    formData.append("jobDescription", jobDescriptionInput.value);
    formData.append("resumeText", resumeTextInput.value);
    if (selectedFile) {
      formData.append("resume", selectedFile);
    }

    const res = await fetch("/api/analyze", { method: "POST", body: formData });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Analysis failed.");
    }

    renderResults(data);
    await loadHistory();
  } catch (err) {
    errorBanner.textContent = err.message;
    errorBanner.classList.remove("hidden");
  } finally {
    analyzeBtn.disabled = false;
    analyzeBtn.textContent = "Analyze ATS Score";
  }
});

clearBtn.addEventListener("click", () => {
  form.reset();
  setSelectedFile(null);
  errorBanner.classList.add("hidden");
});

loadSampleBtn.addEventListener("click", () => {
  candidateNameInput.value = "Nikhilesh Das";
  jobTitleInput.value = "Full-Stack & Python Engineer";
  setSelectedFile(null);
  resumeTextInput.value = `Nikhilesh Das
Bhubaneswar, India | nikhileshdas348@gmail.com | +91 6371149052 | linkedin.com/in/nikhileshdas

Education
Bachelor in Technology, Computer Science and Engineering (GPA: 7.17/10)
Coursework: Machine Learning, OOP, DBMS, Data Structures and Algorithms, OS, Computer Networking.

Skills
Languages: Python, C, JavaScript
Frameworks: React.js, Node.js, Express.js, Django, HTML, CSS
Database & Tools: MySQL, MongoDB, Git, GitHub, scikit-learn, OpenCV

Experience
Python Intern - CTTC Bhubaneswar (June 2025 - July 2025)
- Developed practical applications using Python, OOP, Django, GUI programming, and database programming.

Projects
- Plant Disease Prediction: Built an image classification ML pipeline using Python, scikit-learn, OpenCV, and Jupyter Notebook.
- Dynamic Vehicle Routing System: Implemented a Bhubaneswar navigation system using Graphs and Dijkstra's Algorithm.
- ATS Score Checker: Developed a full-stack resume scoring web app using Python, MySQL, Node.js, Express.js, HTML, CSS, and JavaScript.`;

  jobDescriptionInput.value = `We are seeking a Full-Stack Software Engineer with strong proficiency in Python, JavaScript, Node.js, Express.js, React, and MySQL or MongoDB.
Responsibilities:
- Design and build scalable REST APIs and responsive HTML/CSS web interfaces.
- Implement file parsing, NLP keyword scoring algorithms, and database integrations.
- Collaborate using Git and write automated unit tests. Docker and AWS experience is a plus.`;
});

refreshHistoryBtn.addEventListener("click", loadHistory);

fetchHealth();
loadHistory();
