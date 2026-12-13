-- database/schema.sql — PostgreSQL Schema for IGNOU BLIS & MLIS Platform

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users & RBAC Roles
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(180) UNIQUE NOT NULL,
    ignou_enrollment_no VARCHAR(20),
    programme_track VARCHAR(10) CHECK (programme_track IN ('BLIS', 'MLIS')),
    role VARCHAR(20) NOT NULL DEFAULT 'STUDENT_FREE'
         CHECK (role IN ('STUDENT_FREE', 'STUDENT_PRO', 'ADMIN_CURATOR')),
    preferred_lang VARCHAR(5) NOT NULL DEFAULT 'hi' CHECK (preferred_lang IN ('en', 'hi')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. IGNOU Courses (BLIS & MLIS)
CREATE TABLE IF NOT EXISTS courses (
    id SERIAL PRIMARY KEY,
    programme VARCHAR(10) NOT NULL CHECK (programme IN ('BLIS', 'MLIS')),
    course_code VARCHAR(15) UNIQUE NOT NULL,
    title_en VARCHAR(220) NOT NULL,
    title_hi VARCHAR(220) NOT NULL,
    course_type VARCHAR(20) NOT NULL CHECK (course_type IN ('THEORY', 'PRACTICAL', 'PROJECT', 'ELECTIVE')),
    credits INT NOT NULL DEFAULT 4 CHECK (credits > 0)
);

-- 3. Blocks, Units & Bilingual Study Assets
CREATE TABLE IF NOT EXISTS study_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_code VARCHAR(15) NOT NULL REFERENCES courses(course_code) ON DELETE CASCADE,
    block_no INT NOT NULL DEFAULT 1 CHECK (block_no > 0),
    unit_no INT NOT NULL DEFAULT 1 CHECK (unit_no > 0),
    title_en VARCHAR(240) NOT NULL,
    title_hi VARCHAR(240) NOT NULL,
    asset_type VARCHAR(30) NOT NULL
               CHECK (asset_type IN ('EGYANKOSH_LINK', 'PRO_NOTES', 'PRACTICAL_WORKBOOK', 'TEE_QA')),
    access_tier VARCHAR(10) NOT NULL DEFAULT 'FREE' CHECK (access_tier IN ('FREE', 'PRO')),
    egyankosh_url TEXT,
    private_s3_key_en TEXT,
    private_s3_key_hi TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Server-Authoritative Payment Orders & Webhooks
CREATE TABLE IF NOT EXISTS payment_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    gateway_order_id VARCHAR(120) UNIQUE NOT NULL,
    gateway_payment_id VARCHAR(120) UNIQUE,
    plan_code VARCHAR(40) NOT NULL,
    amount_paise INT NOT NULL CHECK (amount_paise > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'CREATED'
           CHECK (status IN ('CREATED', 'PAID', 'FAILED', 'REFUNDED')),
    webhook_event_id VARCHAR(140) UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at TIMESTAMPTZ
);

-- 5. Assignment Submissions & Verification Log
CREATE TABLE IF NOT EXISTS assignment_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_code VARCHAR(15) NOT NULL REFERENCES courses(course_code) ON DELETE CASCADE,
    session_cycle VARCHAR(30) NOT NULL,
    s3_verified_key TEXT NOT NULL,
    file_size_bytes INT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 20971520),
    status VARCHAR(30) NOT NULL DEFAULT 'VERIFIED_FOR_SAMARTH',
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_courses_programme ON courses(programme);
CREATE INDEX IF NOT EXISTS idx_study_assets_course ON study_assets(course_code);
CREATE INDEX IF NOT EXISTS idx_payment_orders_user ON payment_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_assignment_submissions_user ON assignment_submissions(user_id);