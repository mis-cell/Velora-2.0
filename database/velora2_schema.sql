-- Velora 2.0 — Independent PostgreSQL Database Schema
-- Target database: velora2 (MUST NOT touch existing 'velora' or any other database)
-- Recommended role: velora2_app (least privilege)
--
-- Example isolated creation (run by DBA / postgres superuser after verifying no conflicts):
--   CREATE ROLE velora2_app WITH LOGIN PASSWORD '<STRONG_GENERATED_PASSWORD>';
--   CREATE DATABASE velora2 OWNER velora2_app;
--   \c velora2
--   REVOKE ALL ON DATABASE velora2 FROM PUBLIC;
--   GRANT CONNECT, TEMPORARY ON DATABASE velora2 TO velora2_app;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ==================== AUTHENTICATION & RBAC ====================

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(40) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  department VARCHAR(100) NOT NULL DEFAULT 'Operations',
  password_hash TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended')),
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(80) NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS modules (
  key VARCHAR(50) PRIMARY KEY,
  label VARCHAR(100) NOT NULL,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS permissions (
  key VARCHAR(30) PRIMARY KEY,
  label VARCHAR(60) NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  module_key VARCHAR(50) NOT NULL REFERENCES modules(key) ON DELETE CASCADE,
  permission_key VARCHAR(30) NOT NULL REFERENCES permissions(key) ON DELETE CASCADE,
  allowed BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (role_id, module_key, permission_key)
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS user_permission_overrides (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module_key VARCHAR(50) NOT NULL REFERENCES modules(key) ON DELETE CASCADE,
  permission_key VARCHAR(30) NOT NULL REFERENCES permissions(key) ON DELETE CASCADE,
  state VARCHAR(10) NOT NULL CHECK (state IN ('allow', 'deny')),
  PRIMARY KEY (user_id, module_key, permission_key)
);

-- Strict single active session per user enforced at database level via UNIQUE (user_id)
CREATE TABLE IF NOT EXISTS active_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  ip_address VARCHAR(64) NOT NULL,
  user_agent VARCHAR(240) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_active_sessions_expires_at ON active_sessions (expires_at);

CREATE TABLE IF NOT EXISTS login_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  username VARCHAR(60) NOT NULL,
  outcome VARCHAR(30) NOT NULL CHECK (outcome IN ('SUCCESS','FAILED','DUPLICATE_BLOCKED','LOCKED','LOGOUT','TIMEOUT','FORCED_LOGOUT')),
  ip_address VARCHAR(64) NOT NULL,
  user_agent VARCHAR(240) NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_history_occurred_at ON login_history (occurred_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  username VARCHAR(60) NOT NULL,
  module_key VARCHAR(50) NOT NULL,
  action VARCHAR(60) NOT NULL,
  record_ref VARCHAR(120) NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  ip_address VARCHAR(64) NOT NULL DEFAULT '',
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_occurred_at ON audit_logs (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_module ON audit_logs (module_key, occurred_at DESC);

CREATE TABLE IF NOT EXISTS app_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  organization_name VARCHAR(150) NOT NULL,
  plant_location VARCHAR(150) NOT NULL,
  session_timeout_minutes INTEGER NOT NULL DEFAULT 15 CHECK (session_timeout_minutes BETWEEN 5 AND 60),
  session_warning_minutes INTEGER NOT NULL DEFAULT 2 CHECK (session_warning_minutes BETWEEN 1 AND 10),
  max_failed_login_attempts INTEGER NOT NULL DEFAULT 5,
  lockout_duration_minutes INTEGER NOT NULL DEFAULT 5,
  default_standard_moisture NUMERIC(6,2) NOT NULL DEFAULT 17.50,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(60)
);

-- ==================== 12 COMPOSITION MASTERS ====================

CREATE TABLE IF NOT EXISTS composition_packing (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_no INTEGER NOT NULL UNIQUE,
  quantity NUMERIC(12,3) NOT NULL CHECK (quantity >= 0),
  uom VARCHAR(30) NOT NULL,
  quality_type VARCHAR(40) NOT NULL,
  package_form VARCHAR(50) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS composition_count_warp (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_no INTEGER NOT NULL UNIQUE,
  warp_count NUMERIC(10,3) NOT NULL CHECK (warp_count > 0),
  number_of_ply INTEGER,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS composition_count_weft (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_no INTEGER NOT NULL UNIQUE,
  weft_count NUMERIC(10,3) NOT NULL CHECK (weft_count > 0),
  number_of_ply INTEGER,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS composition_fabric (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_no INTEGER NOT NULL UNIQUE,
  quality VARCHAR(80) NOT NULL,
  no_of_threads INTEGER,
  cgs_width NUMERIC(10,3),
  cgs_ends NUMERIC(10,3),
  cgs_picks NUMERIC(10,3),
  cgs_gsm NUMERIC(10,3),
  cgs_gms_mtr NUMERIC(12,4),
  fps_width NUMERIC(10,3),
  fps_ends NUMERIC(10,3),
  fps_picks NUMERIC(10,3),
  fps_ozs_yd NUMERIC(10,4),
  weight_oz NUMERIC(10,4),
  length_inch NUMERIC(10,3),
  warp_pct NUMERIC(6,2),
  weft_pct NUMERIC(6,2),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS composition_finisher_drawing_warp (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_no INTEGER NOT NULL UNIQUE,
  warp_count NUMERIC(10,3) NOT NULL,
  sliver_weight_lbs NUMERIC(10,3) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS composition_finisher_drawing_weft (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_no INTEGER NOT NULL UNIQUE,
  weft_count NUMERIC(10,3) NOT NULL,
  sliver_weight_lbs NUMERIC(10,3) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS composition_ply (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_no INTEGER NOT NULL UNIQUE,
  count NUMERIC(10,3) NOT NULL,
  ply INTEGER NOT NULL CHECK (ply > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS composition_finisher_card_warp (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_no INTEGER NOT NULL UNIQUE,
  warp_count NUMERIC(10,3) NOT NULL,
  sliver_weight_lbs NUMERIC(10,3) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS composition_finisher_card_weft (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_no INTEGER NOT NULL UNIQUE,
  weft_count NUMERIC(10,3) NOT NULL,
  sliver_weight_lbs NUMERIC(10,3) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS composition_batch_warp (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_no INTEGER NOT NULL UNIQUE,
  warp_count NUMERIC(10,3) NOT NULL,
  batch_name VARCHAR(80) NOT NULL,
  total_percentage NUMERIC(6,2) NOT NULL DEFAULT 0,
  total_jute_reqd NUMERIC(12,3) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS composition_batch_warp_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES composition_batch_warp(id) ON DELETE CASCADE,
  batch_grade VARCHAR(100) NOT NULL,
  percentage NUMERIC(6,2) NOT NULL,
  jute_reqd NUMERIC(12,3) NOT NULL
);

CREATE TABLE IF NOT EXISTS composition_batch_weft (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_no INTEGER NOT NULL UNIQUE,
  weft_count NUMERIC(10,3) NOT NULL,
  batch_name VARCHAR(80) NOT NULL,
  total_percentage NUMERIC(6,2) NOT NULL DEFAULT 0,
  total_jute_reqd NUMERIC(12,3) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE TABLE IF NOT EXISTS composition_batch_weft_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES composition_batch_weft(id) ON DELETE CASCADE,
  batch_grade VARCHAR(100) NOT NULL,
  percentage NUMERIC(6,2) NOT NULL,
  jute_reqd NUMERIC(12,3) NOT NULL
);

CREATE TABLE IF NOT EXISTS composition_bag (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_no INTEGER NOT NULL UNIQUE,
  bag_type VARCHAR(20) NOT NULL CHECK (bag_type IN ('Normal', 'Square', 'Rectangular')),
  cgs_length_cms NUMERIC(10,3) NOT NULL,
  cgs_width1_cms NUMERIC(10,3) NOT NULL,
  cgs_width2_cms NUMERIC(10,3),
  gms_per_bag NUMERIC(10,3) NOT NULL,
  fps_length_inch NUMERIC(10,4) NOT NULL,
  fps_width1_inch NUMERIC(10,4) NOT NULL,
  fps_width2_inch NUMERIC(10,4),
  ozs_per_bag NUMERIC(10,4) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

-- ==================== QUALITY & BUYER DESCRIPTIONS ====================

CREATE TABLE IF NOT EXISTS qualities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quality_code INTEGER NOT NULL UNIQUE,
  old_quality_code VARCHAR(40) NOT NULL DEFAULT '',
  end_product VARCHAR(40) NOT NULL,
  odd_quality BOOLEAN NOT NULL DEFAULT FALSE,
  quality_group VARCHAR(80) NOT NULL,
  group_description TEXT NOT NULL,
  bale_weight_kgs NUMERIC(12,3),
  packsheet_weight_kgs NUMERIC(12,3),
  quality_name_cgs TEXT NOT NULL,
  quality_name_fps TEXT NOT NULL,
  hsn_code VARCHAR(20) NOT NULL,
  batch_code VARCHAR(80) NOT NULL DEFAULT '',
  standard_moisture NUMERIC(8,3),
  no_of_chatak NUMERIC(10,3),
  chatak_conversion_rate NUMERIC(10,4),
  twist_per_inch NUMERIC(10,3),
  target_efficiency NUMERIC(8,3),
  delivery_speed_rpm NUMERIC(10,2),
  calculation_shot NUMERIC(10,3),
  rate NUMERIC(12,4),
  effective_from DATE,
  target_production_doff_kg NUMERIC(12,3),
  target_prod_per_machine_kg NUMERIC(12,3),
  standard_production NUMERIC(12,3),
  standard_spindles NUMERIC(10,2),
  input_output_ratio NUMERIC(10,4),
  factor NUMERIC(10,4),
  sw_tw_reqd_per_yard NUMERIC(10,4),
  finisher_length NUMERIC(10,3),
  cgs_quality_warp TEXT NOT NULL DEFAULT '',
  fps_quality_warp TEXT NOT NULL DEFAULT '',
  cgs_quality_weft TEXT NOT NULL DEFAULT '',
  fps_quality_weft TEXT NOT NULL DEFAULT '',
  cut_length NUMERIC(10,3),
  total_ends NUMERIC(10,3),
  p_code INTEGER NOT NULL DEFAULT 0,
  f_code INTEGER NOT NULL DEFAULT 0,
  was_code INTEGER NOT NULL DEFAULT 0,
  wfs_code INTEGER NOT NULL DEFAULT 0,
  t_code INTEGER NOT NULL DEFAULT 0,
  wad_code INTEGER NOT NULL DEFAULT 0,
  wfd_code INTEGER NOT NULL DEFAULT 0,
  waf_code INTEGER NOT NULL DEFAULT 0,
  wff_code INTEGER NOT NULL DEFAULT 0,
  wab_code INTEGER NOT NULL DEFAULT 0,
  wfb_code INTEGER NOT NULL DEFAULT 0,
  b_code INTEGER NOT NULL DEFAULT 0,
  code_description VARCHAR(200) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
  approval_reason TEXT NOT NULL DEFAULT '',
  approved_by VARCHAR(60),
  approved_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);

CREATE INDEX IF NOT EXISTS idx_qualities_status ON qualities (status);
CREATE INDEX IF NOT EXISTS idx_qualities_end_product ON qualities (end_product);
CREATE INDEX IF NOT EXISTS idx_qualities_hsn ON qualities (hsn_code);

CREATE TABLE IF NOT EXISTS quality_buyer_descriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quality_id UUID NOT NULL REFERENCES qualities(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by VARCHAR(60),
  updated_by VARCHAR(60)
);
