CREATE DATABASE IF NOT EXISTS ats_checker;
USE ats_checker;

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
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_created_at (created_at)
);
