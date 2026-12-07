/**
 * Database layer supporting MySQL (primary) with automatic local JSON fallback
 * when a MySQL server is not configured or reachable.
 */

const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

class AnalysisRepository {
  constructor(options = {}) {
    this.fallbackFile =
      options.fallbackFile || path.join(__dirname, "..", "data", "history.json");
    this.pool = null;
    this.mode = "local-json";
    this.mysqlConfig = options.mysqlConfig || {
      host: process.env.MYSQL_HOST || "localhost",
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER || "root",
      password: process.env.MYSQL_PASSWORD || "",
      database: process.env.MYSQL_DATABASE || "ats_checker",
    };
  }

  async init() {
    if (process.env.USE_LOCAL_DB === "true") {
      this._ensureFallbackFile();
      this.mode = "local-json";
      return this.mode;
    }

    try {
      const connection = await mysql.createConnection({
        host: this.mysqlConfig.host,
        port: this.mysqlConfig.port,
        user: this.mysqlConfig.user,
        password: this.mysqlConfig.password,
        connectTimeout: 2500,
      });
      await connection.query(
        `CREATE DATABASE IF NOT EXISTS \`${this.mysqlConfig.database}\``
      );
      await connection.end();

      this.pool = mysql.createPool({
        ...this.mysqlConfig,
        waitForConnections: true,
        connectionLimit: 5,
      });

      await this.pool.query(`
        CREATE TABLE IF NOT EXISTS analyses (
          id INT AUTO_INCREMENT PRIMARY KEY,
          candidate_name VARCHAR(150) NOT NULL DEFAULT 'Candidate',
          filename VARCHAR(255) NOT NULL DEFAULT 'pasted-resume.txt',
          job_title VARCHAR(200) NOT NULL DEFAULT 'Target Role',
          overall_score DECIMAL(5, 2) NOT NULL,
          keyword_score DECIMAL(5, 2) NOT NULL,
          similarity_score DECIMAL(5, 2) NOT NULL,
          formatting_score DECIMAL(5, 2) NOT NULL,
          matched_keywords JSON NOT NULL,
          missing_keywords JSON NOT NULL,
          suggestions JSON NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);
      this.mode = "mysql";
    } catch (_err) {
      this.pool = null;
      this._ensureFallbackFile();
      this.mode = "local-json";
    }
    return this.mode;
  }

  _ensureFallbackFile() {
    const dir = path.dirname(this.fallbackFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.fallbackFile)) {
      fs.writeFileSync(this.fallbackFile, "[]", "utf-8");
    }
  }

  _readLocal() {
    this._ensureFallbackFile();
    try {
      return JSON.parse(fs.readFileSync(this.fallbackFile, "utf-8"));
    } catch (_err) {
      return [];
    }
  }

  _writeLocal(records) {
    this._ensureFallbackFile();
    fs.writeFileSync(this.fallbackFile, JSON.stringify(records, null, 2), "utf-8");
  }

  async saveAnalysis(entry) {
    if (this.mode === "mysql" && this.pool) {
      const [result] = await this.pool.execute(
        `INSERT INTO analyses (
          candidate_name, filename, job_title,
          overall_score, keyword_score, similarity_score, formatting_score,
          matched_keywords, missing_keywords, suggestions
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          entry.candidate_name,
          entry.filename,
          entry.job_title,
          entry.overall_score,
          entry.keyword_score,
          entry.similarity_score,
          entry.formatting_score,
          JSON.stringify(entry.matched_keywords),
          JSON.stringify(entry.missing_keywords),
          JSON.stringify(entry.suggestions),
        ]
      );
      return { id: result.insertId, ...entry, created_at: new Date().toISOString() };
    }

    const records = this._readLocal();
    const nextId = records.length ? Math.max(...records.map((r) => r.id)) + 1 : 1;
    const saved = {
      id: nextId,
      ...entry,
      created_at: new Date().toISOString(),
    };
    records.unshift(saved);
    this._writeLocal(records.slice(0, 100));
    return saved;
  }

  async listAnalyses(limit = 20) {
    if (this.mode === "mysql" && this.pool) {
      const [rows] = await this.pool.query(
        "SELECT * FROM analyses ORDER BY created_at DESC, id DESC LIMIT ?",
        [limit]
      );
      return rows.map((row) => ({
        ...row,
        overall_score: Number(row.overall_score),
        keyword_score: Number(row.keyword_score),
        similarity_score: Number(row.similarity_score),
        formatting_score: Number(row.formatting_score),
        matched_keywords:
          typeof row.matched_keywords === "string"
            ? JSON.parse(row.matched_keywords)
            : row.matched_keywords,
        missing_keywords:
          typeof row.missing_keywords === "string"
            ? JSON.parse(row.missing_keywords)
            : row.missing_keywords,
        suggestions:
          typeof row.suggestions === "string"
            ? JSON.parse(row.suggestions)
            : row.suggestions,
      }));
    }
    return this._readLocal().slice(0, limit);
  }

  async deleteAnalysis(id) {
    const numericId = Number(id);
    if (this.mode === "mysql" && this.pool) {
      const [result] = await this.pool.execute("DELETE FROM analyses WHERE id = ?", [
        numericId,
      ]);
      return result.affectedRows > 0;
    }

    const records = this._readLocal();
    const filtered = records.filter((item) => item.id !== numericId);
    if (filtered.length === records.length) return false;
    this._writeLocal(filtered);
    return true;
  }

  async close() {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}

module.exports = { AnalysisRepository };
