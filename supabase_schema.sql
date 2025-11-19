-- ═══════════════════════════════════════════════════════════════
-- SUPABASE DATABASE SCHEMA
-- Medical Document Processing & Case Study Management System
-- 
-- Run this SQL in your Supabase SQL Editor to create all tables
-- ═══════════════════════════════════════════════════════════════

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ═══════════════════════════════════════════════════════════════
-- NEW FEATURES: CHAT, COMPARISON, STATISTICAL ANALYSIS
-- ═══════════════════════════════════════════════════════════════

-- Chat Messages Table
CREATE TABLE IF NOT EXISTS chat_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    study_id UUID,
    patient_id TEXT,
    user_message TEXT NOT NULL,
    ai_response TEXT NOT NULL,
    context JSONB,
    citations JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_study ON chat_messages(study_id);
CREATE INDEX IF NOT EXISTS idx_chat_patient ON chat_messages(patient_id);
CREATE INDEX IF NOT EXISTS idx_chat_created ON chat_messages(created_at DESC);

-- Comparison Sessions Table
CREATE TABLE IF NOT EXISTS comparison_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    study_ids UUID[] NOT NULL,
    parameters TEXT[] NOT NULL,
    config JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comparison_created ON comparison_sessions(created_at DESC);

-- Statistical Test Results Cache
CREATE TABLE IF NOT EXISTS statistical_results (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    comparison_id UUID REFERENCES comparison_sessions(id) ON DELETE CASCADE,
    test_type TEXT NOT NULL,
    groups_compared TEXT[] NOT NULL,
    results JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_statistical_comparison ON statistical_results(comparison_id);
CREATE INDEX IF NOT EXISTS idx_statistical_type ON statistical_results(test_type);

-- ═══════════════════════════════════════════════════════════════
-- PATIENTS TABLE
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS patients (
    patient_id BIGSERIAL PRIMARY KEY,
    name TEXT,
    age INTEGER,
    gender TEXT,
    contact TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ═══════════════════════════════════════════════════════════════
-- BLOOD TESTS TABLE
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS blood_tests (
    test_id BIGSERIAL PRIMARY KEY,
    patient_id BIGINT REFERENCES patients(patient_id) ON DELETE CASCADE,
    test_date DATE,
    hemoglobin REAL,
    wbc_count REAL,
    rbc_count REAL,
    platelet_count REAL,
    glucose REAL,
    cholesterol REAL,
    triglycerides REAL,
    creatinine REAL,
    alt_sgpt REAL,
    ast_sgot REAL,
    uploaded_file TEXT,
    raw_data TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_blood_tests_patient ON blood_tests(patient_id);
CREATE INDEX IF NOT EXISTS idx_blood_tests_date ON blood_tests(test_date);

-- ═══════════════════════════════════════════════════════════════
-- DOCUMENTS TABLE (Markdown extracted content only)
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS documents (
    doc_id BIGSERIAL PRIMARY KEY,
    patient_id BIGINT REFERENCES patients(patient_id) ON DELETE CASCADE,
    file_name TEXT,
    file_type TEXT,
    markdown_content TEXT,  -- Extracted markdown content
    processed_text TEXT,
    uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_documents_patient ON documents(patient_id);

-- ═══════════════════════════════════════════════════════════════
-- DOCUMENT SECTIONS (Markdown structure)
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS document_sections (
    section_id BIGSERIAL PRIMARY KEY,
    doc_id BIGINT REFERENCES documents(doc_id) ON DELETE CASCADE,
    section_type TEXT,  -- header, paragraph, table, list
    section_level INTEGER,
    section_title TEXT,
    markdown_content TEXT,
    section_order INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_document_sections_doc ON document_sections(doc_id);

-- ═══════════════════════════════════════════════════════════════
-- TEST PARAMETERS (Dynamic key-value storage)
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS test_parameters (
    param_id BIGSERIAL PRIMARY KEY,
    test_id BIGINT REFERENCES blood_tests(test_id) ON DELETE CASCADE,
    parameter_name TEXT,
    normalized_name TEXT,
    value REAL,
    value_text TEXT,
    unit TEXT,
    ref_min REAL,
    ref_max REAL,
    category TEXT,
    raw_name TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_test_parameters_test ON test_parameters(test_id);
CREATE INDEX IF NOT EXISTS idx_test_parameters_name ON test_parameters(normalized_name);
CREATE INDEX IF NOT EXISTS idx_test_parameters_category ON test_parameters(category);

-- ═══════════════════════════════════════════════════════════════
-- STUDIES TABLE
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS studies (
    study_id BIGSERIAL PRIMARY KEY,
    study_name TEXT NOT NULL,
    description TEXT,
    disease_type TEXT,
    tags TEXT,
    hospital TEXT,
    doctor_name TEXT,
    start_date DATE,
    end_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    status TEXT DEFAULT 'active'
);

CREATE INDEX IF NOT EXISTS idx_studies_status ON studies(status);
CREATE INDEX IF NOT EXISTS idx_studies_disease ON studies(disease_type);

-- ═══════════════════════════════════════════════════════════════
-- STUDY GROUPS TABLE
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS study_groups (
    group_id BIGSERIAL PRIMARY KEY,
    study_id BIGINT REFERENCES studies(study_id) ON DELETE CASCADE,
    group_name TEXT NOT NULL,
    description TEXT,
    color TEXT DEFAULT '#3B82F6',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_groups_study ON study_groups(study_id);

-- ═══════════════════════════════════════════════════════════════
-- STUDY PATIENTS (Many-to-many relationship)
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS study_patients (
    id BIGSERIAL PRIMARY KEY,
    study_id BIGINT REFERENCES studies(study_id) ON DELETE CASCADE,
    patient_id BIGINT REFERENCES patients(patient_id) ON DELETE CASCADE,
    group_id BIGINT REFERENCES study_groups(group_id) ON DELETE SET NULL,
    added_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(study_id, patient_id)
);

CREATE INDEX IF NOT EXISTS idx_study_patients_study ON study_patients(study_id);
CREATE INDEX IF NOT EXISTS idx_study_patients_patient ON study_patients(patient_id);
CREATE INDEX IF NOT EXISTS idx_study_patients_group ON study_patients(group_id);

-- ═══════════════════════════════════════════════════════════════
-- STUDY PARAMETERS (Selected parameters for analysis)
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS study_parameters (
    id BIGSERIAL PRIMARY KEY,
    study_id BIGINT REFERENCES studies(study_id) ON DELETE CASCADE,
    parameter_name TEXT NOT NULL,
    normalized_name TEXT NOT NULL,
    parameter_type TEXT,
    is_selected BOOLEAN DEFAULT true,
    display_order INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_study_parameters_study ON study_parameters(study_id);

-- ═══════════════════════════════════════════════════════════════
-- STUDY ANALYTICS (Cached analysis results)
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS study_analytics (
    analytics_id BIGSERIAL PRIMARY KEY,
    study_id BIGINT REFERENCES studies(study_id) ON DELETE CASCADE,
    analysis_type TEXT,  -- correlation, group_comparison, trend, outlier
    parameters JSONB,
    results JSONB,
    visualization_data TEXT,  -- Base64 image or chart data
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_analytics_study ON study_analytics(study_id);
CREATE INDEX IF NOT EXISTS idx_study_analytics_type ON study_analytics(analysis_type);

-- ═══════════════════════════════════════════════════════════════
-- STUDY FILES (Track uploaded files metadata)
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS study_files (
    file_id BIGSERIAL PRIMARY KEY,
    study_id BIGINT REFERENCES studies(study_id) ON DELETE CASCADE,
    patient_id BIGINT REFERENCES patients(patient_id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    file_type TEXT,
    markdown_content TEXT,  -- Extracted markdown
    upload_status TEXT DEFAULT 'pending',
    uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_files_study ON study_files(study_id);
CREATE INDEX IF NOT EXISTS idx_study_files_patient ON study_files(patient_id);

-- ═══════════════════════════════════════════════════════════════
-- ROW LEVEL SECURITY (RLS) - Optional but recommended
-- ═══════════════════════════════════════════════════════════════

-- Enable RLS on all tables
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE blood_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE test_parameters ENABLE ROW LEVEL SECURITY;
ALTER TABLE studies ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_parameters ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_files ENABLE ROW LEVEL SECURITY;

-- Create policies for service role (full access)
-- You can customize these policies based on your authentication needs

CREATE POLICY "Enable all access for service role" ON patients
    FOR ALL USING (true);

CREATE POLICY "Enable all access for service role" ON blood_tests
    FOR ALL USING (true);

CREATE POLICY "Enable all access for service role" ON documents
    FOR ALL USING (true);

CREATE POLICY "Enable all access for service role" ON document_sections
    FOR ALL USING (true);

CREATE POLICY "Enable all access for service role" ON test_parameters
    FOR ALL USING (true);

CREATE POLICY "Enable all access for service role" ON studies
    FOR ALL USING (true);

CREATE POLICY "Enable all access for service role" ON study_groups
    FOR ALL USING (true);

CREATE POLICY "Enable all access for service role" ON study_patients
    FOR ALL USING (true);

CREATE POLICY "Enable all access for service role" ON study_parameters
    FOR ALL USING (true);

CREATE POLICY "Enable all access for service role" ON study_analytics
    FOR ALL USING (true);

CREATE POLICY "Enable all access for service role" ON study_files
    FOR ALL USING (true);

-- ═══════════════════════════════════════════════════════════════
-- FUNCTIONS & TRIGGERS
-- ═══════════════════════════════════════════════════════════════

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_patients_updated_at BEFORE UPDATE ON patients
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_studies_updated_at BEFORE UPDATE ON studies
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ═══════════════════════════════════════════════════════════════
-- VIEWS FOR COMMON QUERIES
-- ═══════════════════════════════════════════════════════════════

-- View: Patient with latest test
CREATE OR REPLACE VIEW patient_latest_test AS
SELECT 
    p.patient_id,
    p.name,
    p.age,
    p.gender,
    bt.test_id,
    bt.test_date,
    bt.hemoglobin,
    bt.glucose,
    bt.cholesterol
FROM patients p
LEFT JOIN blood_tests bt ON p.patient_id = bt.patient_id
WHERE bt.test_date = (
    SELECT MAX(test_date) 
    FROM blood_tests 
    WHERE patient_id = p.patient_id
);

-- View: Study summary
CREATE OR REPLACE VIEW study_summary AS
SELECT 
    s.study_id,
    s.study_name,
    s.disease_type,
    s.status,
    COUNT(DISTINCT sp.patient_id) as patient_count,
    COUNT(DISTINCT sg.group_id) as group_count,
    s.created_at
FROM studies s
LEFT JOIN study_patients sp ON s.study_id = sp.study_id
LEFT JOIN study_groups sg ON s.study_id = sg.study_id
GROUP BY s.study_id;

-- ═══════════════════════════════════════════════════════════════
-- RPC FUNCTIONS (for complex queries)
-- ═══════════════════════════════════════════════════════════════

-- Function to get patient parameters with test date
CREATE OR REPLACE FUNCTION get_patient_parameters(p_patient_id INTEGER)
RETURNS TABLE (
    param_id INTEGER,
    test_id INTEGER,
    patient_id INTEGER,
    test_date DATE,
    parameter_name TEXT,
    normalized_name TEXT,
    value NUMERIC,
    value_text TEXT,
    unit TEXT,
    ref_min NUMERIC,
    ref_max NUMERIC,
    category TEXT,
    raw_name TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        tp.param_id,
        tp.test_id,
        bt.patient_id,
        bt.test_date,
        tp.parameter_name,
        tp.normalized_name,
        tp.value,
        tp.value_text,
        tp.unit,
        tp.ref_min,
        tp.ref_max,
        tp.category,
        tp.raw_name
    FROM test_parameters tp
    JOIN blood_tests bt ON tp.test_id = bt.test_id
    WHERE bt.patient_id = p_patient_id
    ORDER BY bt.test_date DESC, tp.parameter_name;
END;
$$ LANGUAGE plpgsql;

-- ═══════════════════════════════════════════════════════════════
-- COMPLETED!
-- ═══════════════════════════════════════════════════════════════
-- 
-- Next steps:
-- 1. Copy .env.example to .env and add your Supabase credentials
-- 2. Run this SQL in Supabase SQL Editor
-- 3. Update requirements.txt to include supabase-py
-- 4. Use the new supabase_database.py module
-- 
-- ═══════════════════════════════════════════════════════════════
