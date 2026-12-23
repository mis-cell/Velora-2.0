# Velora 2.0 — PostgreSQL Database Schema & Data Dictionary

- **Database Name:** `velora2` (completely isolated from existing `velora` database)
- **Database Role:** `velora2_app` (least privilege)
- **Schema File:** `database/velora2_schema.sql`

> **Note:** In the current live app runtime (built without Cloud SQL enabled), data is stored locally in `data/velora2-store.json`. On your Ubuntu 24.04 LTS server, PostgreSQL tables only appear after you create `velora2` and run `database/velora2_schema.sql`.

## Entity Relationship Summary

- `users` ↔ `user_roles` ↔ `roles` (many-to-many role assignment)
- `roles` ↔ `role_permissions` ↔ `modules` & `permissions` (13-action matrix per module)
- `users` ↔ `user_permission_overrides` (explicit `allow` / `deny` overrides)
- `users` → `active_sessions` (**1:1 unique constraint** on `user_id` enforces single active login)
- `users` → `login_history` & `audit_logs` (`ON DELETE SET NULL` preserves history)
- `composition_batch_warp` → `composition_batch_warp_items` (1:N blend lines)
- `composition_batch_weft` → `composition_batch_weft_items` (1:N blend lines)
- `qualities` links to all 12 composition masters via `p_code`, `f_code`, `was_code`, `wfs_code`, `t_code`, `wad_code`, `wfd_code`, `waf_code`, `wff_code`, `wab_code`, `wfb_code`, `b_code`
- `qualities` → `quality_buyer_descriptions` (1:N buyer descriptions)

## Complete Table List (27 Tables)

### Authentication, RBAC & System (11 Tables)
| Table | Key Fields |
|---|---|
| `users` | `id`, `username` (UNIQUE), `full_name`, `email` (UNIQUE), `department`, `password_hash`, `status`, `failed_login_attempts`, `locked_until`, `last_login_at`, `is_archived`, audit timestamps |
| `roles` | `id`, `name` (UNIQUE), `description`, `is_system`, `created_at`, `updated_at` |
| `modules` | `key` (PK), `label`, `description` |
| `permissions` | `key` (PK), `label` |
| `role_permissions` | `(role_id, module_key, permission_key)` PK, `allowed` |
| `user_roles` | `(user_id, role_id)` PK, `assigned_at` |
| `user_permission_overrides` | `(user_id, module_key, permission_key)` PK, `state` (`allow` / `deny`) |
| `active_sessions` | `id`, `user_id` (**UNIQUE**), `token_hash` (UNIQUE), `ip_address`, `user_agent`, `created_at`, `last_activity_at`, `expires_at` |
| `login_history` | `id`, `user_id`, `username`, `outcome`, `ip_address`, `user_agent`, `reason`, `occurred_at` |
| `audit_logs` | `id`, `user_id`, `username`, `module_key`, `action`, `record_ref`, `details`, `ip_address`, `occurred_at` |
| `app_settings` | `id` (=1), `organization_name`, `plant_location`, `session_timeout_minutes` (15), `session_warning_minutes` (2), `max_failed_login_attempts`, `lockout_duration_minutes`, `default_standard_moisture` |

### Composition Masters (14 Tables)
| Table | Key Fields |
|---|---|
| `composition_packing` (`P`) | `code_no`, `quantity`, `uom`, `quality_type`, `package_form`, `is_active` |
| `composition_count_warp` (`WAS`) | `code_no`, `warp_count`, `number_of_ply`, `is_active` |
| `composition_count_weft` (`WFS`) | `code_no`, `weft_count`, `number_of_ply`, `is_active` |
| `composition_fabric` (`F`) | `code_no`, `quality`, `no_of_threads`, `cgs_width`, `cgs_ends`, `cgs_picks`, `cgs_gsm`, `cgs_gms_mtr`, `fps_width`, `fps_ends`, `fps_picks`, `fps_ozs_yd`, `weight_oz`, `length_inch`, `warp_pct`, `weft_pct`, `is_active` |
| `composition_finisher_drawing_warp` (`WAD`) | `code_no`, `warp_count`, `sliver_weight_lbs`, `is_active` |
| `composition_finisher_drawing_weft` (`WFD`) | `code_no`, `weft_count`, `sliver_weight_lbs`, `is_active` |
| `composition_ply` (`T`) | `code_no`, `count`, `ply`, `is_active` |
| `composition_finisher_card_warp` (`WAF`) | `code_no`, `warp_count`, `sliver_weight_lbs`, `is_active` |
| `composition_finisher_card_weft` (`WFF`) | `code_no`, `weft_count`, `sliver_weight_lbs`, `is_active` |
| `composition_batch_warp` (`WAB`) | `code_no`, `warp_count`, `batch_name`, `total_percentage`, `total_jute_reqd`, `is_active` |
| `composition_batch_warp_items` | `batch_id` (FK), `batch_grade`, `percentage`, `jute_reqd` |
| `composition_batch_weft` (`WFB`) | `code_no`, `weft_count`, `batch_name`, `total_percentage`, `total_jute_reqd`, `is_active` |
| `composition_batch_weft_items` | `batch_id` (FK), `batch_grade`, `percentage`, `jute_reqd` |
| `composition_bag` (`B`) | `code_no`, `bag_type`, `cgs_length_cms`, `cgs_width1_cms`, `cgs_width2_cms`, `gms_per_bag`, `fps_length_inch`, `fps_width1_inch`, `fps_width2_inch`, `ozs_per_bag`, `is_active` |

### Quality & Buyer Descriptions (2 Tables)
| Table | Key Fields |
|---|---|
| `qualities` | `quality_code`, `old_quality_code`, `end_product`, `odd_quality`, `quality_group`, `group_description`, `bale_weight_kgs`, `packsheet_weight_kgs`, `quality_name_cgs`, `quality_name_fps`, `hsn_code`, `batch_code`, `standard_moisture`, `no_of_chatak`, `chatak_conversion_rate`, `twist_per_inch`, `target_efficiency`, `delivery_speed_rpm`, `calculation_shot`, `rate`, `effective_from`, `target_production_doff_kg`, `target_prod_per_machine_kg`, `standard_production`, `standard_spindles`, `input_output_ratio`, `factor`, `sw_tw_reqd_per_yard`, `finisher_length`, `p_code..b_code`, `code_description`, `status`, `approval_reason`, `approved_by`, `approved_at` |
| `quality_buyer_descriptions` | `id`, `quality_id` (FK), `description`, `created_at`, `updated_at`, `created_by`, `updated_by` |
