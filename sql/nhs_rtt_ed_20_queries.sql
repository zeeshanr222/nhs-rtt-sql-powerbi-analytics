-- ============================================================================
-- NHS 18-WEEK RTT, A&E 4-HOUR PERFORMANCE & CLINICAL TRIALS SQL PORTFOLIO
-- Dialect: SQLite 3 (Snapshot Reference: 2026-12-11)
-- ============================================================================

-- === QUERY 01: Canonical Patient Deduplication (ROW_NUMBER + String Cleaning) ===
WITH normalized AS (
        SELECT
          patient_id,
          REPLACE(REPLACE(TRIM(nhs_number), ' ', ''), '-', '') AS clean_nhs,
          full_name,
          dob,
          gp_practice_code,
          imd_decile,
          registered_date,
          ROW_NUMBER() OVER (
            PARTITION BY REPLACE(REPLACE(TRIM(nhs_number), ' ', ''), '-', '')
            ORDER BY registered_date ASC, patient_id ASC
          ) AS rn
        FROM patients
        WHERE nhs_number IS NOT NULL
      )
      SELECT patient_id, clean_nhs, full_name, dob, gp_practice_code, registered_date
      FROM normalized
      WHERE rn = 1
      ORDER BY patient_id;

-- === QUERY 02: Single-Query Data Quality Missingness Audit ===
SELECT
        (SELECT COUNT(*) FROM patients WHERE nhs_number IS NULL) AS missing_nhs_number,
        (SELECT COUNT(*) FROM patients WHERE imd_decile IS NULL) AS missing_imd_decile,
        (SELECT COUNT(*) FROM clinical_trial_labs WHERE lab_value IS NULL) AS missing_lab_values,
        (SELECT COUNT(*) FROM clinical_trial_labs WHERE flag IS NULL) AS missing_lab_flags;

-- === QUERY 03: NHS 18-Week RTT Compliance by Specialty (Active Pathways) ===
WITH active_waits AS (
        SELECT
          specialty,
          CAST(julianday('2026-12-11') - julianday(referral_date) AS INTEGER) AS wait_days
        FROM rtt_pathways
        WHERE status = 'Active'
      )
      SELECT
        specialty,
        COUNT(*) AS active_count,
        SUM(CASE WHEN wait_days <= 126 THEN 1 ELSE 0 END) AS within_18w,
        SUM(CASE WHEN wait_days > 126 THEN 1 ELSE 0 END) AS over_18w_breaches,
        SUM(CASE WHEN wait_days >= 364 THEN 1 ELSE 0 END) AS over_52w_breaches,
        ROUND(100.0 * SUM(CASE WHEN wait_days <= 126 THEN 1 ELSE 0 END) / COUNT(*), 1) AS rtt_compliance_pct
      FROM active_waits
      GROUP BY specialty
      ORDER BY rtt_compliance_pct ASC, active_count DESC;

-- === QUERY 04: Unseen Referral Backlog Alert (first_seen_date IS NULL) ===
SELECT
        pathway_id,
        patient_id,
        specialty,
        referral_date,
        CAST(julianday('2026-12-11') - julianday(referral_date) AS INTEGER) AS days_unseen
      FROM rtt_pathways
      WHERE status = 'Active' AND first_seen_date IS NULL
      ORDER BY days_unseen DESC;

-- === QUERY 05: Active vs Closed Pathway Wait & Breach Comparison ===
SELECT
        status,
        COUNT(*) AS pathway_count,
        ROUND(AVG(julianday(COALESCE(treatment_start_date, '2026-12-11')) - julianday(referral_date)), 1) AS avg_wait_days,
        ROUND(100.0 * SUM(
          CASE WHEN (julianday(COALESCE(treatment_start_date, '2026-12-11')) - julianday(referral_date)) > 126 THEN 1 ELSE 0 END
        ) / COUNT(*), 1) AS breach_pct
      FROM rtt_pathways
      GROUP BY status
      ORDER BY status;

-- === QUERY 06: ED 4-Hour Target Performance by Acuity Level ===
WITH durations AS (
        SELECT
          acuity_level,
          (julianday(triage_ts) - julianday(arrival_ts)) * 1440.0 AS triage_wait_mins,
          (julianday(discharge_ts) - julianday(arrival_ts)) * 1440.0 AS total_ed_mins
        FROM ed_attendances
      )
      SELECT
        acuity_level,
        COUNT(*) AS attendances,
        ROUND(AVG(triage_wait_mins), 1) AS avg_triage_mins,
        ROUND(AVG(total_ed_mins), 1) AS avg_total_ed_mins,
        ROUND(100.0 * SUM(CASE WHEN total_ed_mins > 240.0 THEN 1 ELSE 0 END) / COUNT(*), 1) AS four_hour_breach_pct
      FROM durations
      GROUP BY acuity_level
      ORDER BY acuity_level ASC;

-- === QUERY 07: True 30-Day ED Re-Attendance Detection (LAG) ===
WITH lagged AS (
        SELECT
          attendance_id,
          patient_id,
          arrival_ts,
          LAG(arrival_ts) OVER (PARTITION BY patient_id ORDER BY arrival_ts) AS prev_arrival_ts,
          ROUND(julianday(arrival_ts) - julianday(LAG(arrival_ts) OVER (PARTITION BY patient_id ORDER BY arrival_ts)), 1) AS days_since_prev
        FROM ed_attendances
      )
      SELECT
        attendance_id,
        patient_id,
        prev_arrival_ts,
        arrival_ts,
        days_since_prev,
        CASE WHEN days_since_prev IS NOT NULL AND days_since_prev <= 30.0 THEN 1 ELSE 0 END AS is_30d_reattendance
      FROM lagged
      WHERE days_since_prev IS NOT NULL AND days_since_prev <= 30.0
      ORDER BY days_since_prev ASC;

-- === QUERY 08: Overall 30-Day Re-Attendance Rate Summary ===
WITH lagged AS (
        SELECT
          attendance_id,
          julianday(arrival_ts) - julianday(LAG(arrival_ts) OVER (PARTITION BY patient_id ORDER BY arrival_ts)) AS days_since_prev
        FROM ed_attendances
      )
      SELECT
        COUNT(*) AS total_attendances,
        SUM(CASE WHEN days_since_prev IS NOT NULL AND days_since_prev <= 30.0 THEN 1 ELSE 0 END) AS repeat_within_30d,
        ROUND(100.0 * SUM(CASE WHEN days_since_prev IS NOT NULL AND days_since_prev <= 30.0 THEN 1 ELSE 0 END) / COUNT(*), 2) AS repeat_30d_rate_pct
      FROM lagged;

-- === QUERY 09: 7-Row Rolling ED Attendance Window Trend ===
WITH daily AS (
        SELECT DATE(arrival_ts) AS visit_date, COUNT(*) AS daily_visits
        FROM ed_attendances
        GROUP BY DATE(arrival_ts)
      )
      SELECT
        visit_date,
        daily_visits,
        SUM(daily_visits) OVER (
          ORDER BY visit_date
          ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
        ) AS rolling_7_visit_days_sum
      FROM daily
      ORDER BY visit_date;

-- === QUERY 10: GP Practice Active Wait Ranking (COALESCE + DENSE_RANK) ===
WITH active_gp AS (
        SELECT
          p.gp_practice_code,
          COUNT(*) AS active_pathways,
          AVG(julianday('2026-12-11') - julianday(r.referral_date)) AS avg_wait_days,
          ROUND(AVG(COALESCE(p.imd_decile, 5)), 1) AS avg_imd_imputed
        FROM rtt_pathways r
        JOIN patients p ON p.patient_id = r.patient_id
        WHERE r.status = 'Active'
        GROUP BY p.gp_practice_code
      )
      SELECT
        gp_practice_code,
        active_pathways,
        ROUND(avg_wait_days, 1) AS avg_wait_days,
        avg_imd_imputed,
        DENSE_RANK() OVER (ORDER BY avg_wait_days DESC) AS wait_burden_rank
      FROM active_gp
      ORDER BY wait_burden_rank;

-- === QUERY 11: Longitudinal Clinical Trial Lab Delta vs Previous Visit & Screening Baseline ===
SELECT
        subject_id,
        lab_test,
        visit_num,
        visit_name,
        lab_value,
        LAG(lab_value) OVER (PARTITION BY subject_id, lab_test ORDER BY visit_num) AS prev_value,
        ROUND(lab_value - LAG(lab_value) OVER (PARTITION BY subject_id, lab_test ORDER BY visit_num), 2) AS delta_from_prev,
        ROUND(lab_value - FIRST_VALUE(lab_value) OVER (PARTITION BY subject_id, lab_test ORDER BY visit_num), 2) AS delta_from_baseline
      FROM clinical_trial_labs
      WHERE lab_value IS NOT NULL
      ORDER BY subject_id, lab_test, visit_num;

-- === QUERY 12: Pharmacovigilance Signal Detection (Critical Flag or >50% ALT Spike) ===
WITH lab_steps AS (
        SELECT
          subject_id,
          visit_num,
          lab_test,
          lab_value,
          flag,
          LAG(lab_value) OVER (PARTITION BY subject_id, lab_test ORDER BY visit_num) AS prev_val
        FROM clinical_trial_labs
        WHERE lab_value IS NOT NULL
      )
      SELECT DISTINCT subject_id, lab_test, visit_num, lab_value, flag
      FROM lab_steps
      WHERE flag = 'Critical'
         OR (lab_test = 'ALT' AND prev_val IS NOT NULL AND lab_value > prev_val * 1.5)
      ORDER BY subject_id, visit_num;

-- === QUERY 13: Top Longest-Waiting Active Pathway per Specialty ===
WITH ranked AS (
        SELECT
          r.specialty,
          r.pathway_id,
          p.full_name,
          CAST(julianday('2026-12-11') - julianday(r.referral_date) AS INTEGER) AS wait_days,
          DENSE_RANK() OVER (
            PARTITION BY r.specialty
            ORDER BY julianday('2026-12-11') - julianday(r.referral_date) DESC
          ) AS specialty_rank
        FROM rtt_pathways r
        JOIN patients p ON p.patient_id = r.patient_id
        WHERE r.status = 'Active'
      )
      SELECT specialty, pathway_id, full_name, wait_days
      FROM ranked
      WHERE specialty_rank = 1
      ORDER BY wait_days DESC;

-- === QUERY 14: ICD-10 Disposition & Admission Conversion Pivot ===
SELECT
        icd10_primary,
        COUNT(*) AS total_cases,
        SUM(CASE WHEN disposition = 'Admitted' THEN 1 ELSE 0 END) AS admitted_count,
        SUM(CASE WHEN disposition = 'Discharged' THEN 1 ELSE 0 END) AS discharged_count,
        ROUND(100.0 * SUM(CASE WHEN disposition = 'Admitted' THEN 1 ELSE 0 END) / COUNT(*), 1) AS admission_rate_pct
      FROM ed_attendances
      GROUP BY icd10_primary
      ORDER BY admitted_count DESC, total_cases DESC, icd10_primary ASC;

-- === QUERY 15: Month-over-Month Referral Volume & Delta (STRFTIME + LAG) ===
WITH monthly AS (
        SELECT STRFTIME('%Y-%m', referral_date) AS ref_month, COUNT(*) AS referrals
        FROM rtt_pathways
        GROUP BY STRFTIME('%Y-%m', referral_date)
      )
      SELECT
        ref_month,
        referrals,
        LAG(referrals) OVER (ORDER BY ref_month) AS prev_month_referrals,
        referrals - LAG(referrals) OVER (ORDER BY ref_month) AS mom_delta
      FROM monthly
      ORDER BY ref_month ASC;

-- === QUERY 16: Cumulative Running Total of Active 18W Breaches by Specialty ===
WITH spec_breaches AS (
        SELECT
          specialty,
          SUM(CASE WHEN (julianday('2026-12-11') - julianday(referral_date)) > 126 THEN 1 ELSE 0 END) AS breach_count
        FROM rtt_pathways
        WHERE status = 'Active'
        GROUP BY specialty
      )
      SELECT
        specialty,
        breach_count,
        SUM(breach_count) OVER (
          ORDER BY breach_count DESC, specialty ASC
          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS cumulative_breaches
      FROM spec_breaches
      ORDER BY breach_count DESC, specialty ASC;

-- === QUERY 17: High-Risk Patients: Active RTT Breach AND ED Attendance ===
WITH ed_counts AS (
        SELECT patient_id, COUNT(*) AS ed_visits
        FROM ed_attendances
        GROUP BY patient_id
      )
      SELECT DISTINCT
        p.patient_id,
        p.full_name,
        r.specialty,
        e.ed_visits
      FROM rtt_pathways r
      JOIN patients p ON p.patient_id = r.patient_id
      JOIN ed_counts e ON e.patient_id = r.patient_id
      WHERE r.status = 'Active'
        AND (julianday('2026-12-11') - julianday(r.referral_date)) > 126
      ORDER BY e.ed_visits DESC, p.patient_id ASC, r.specialty ASC;

-- === QUERY 18: Quartile Stratification of ED Length of Stay (NTILE) ===
WITH stays AS (
        SELECT
          attendance_id,
          icd10_primary,
          ROUND((julianday(discharge_ts) - julianday(arrival_ts)) * 1440.0, 1) AS total_ed_mins
        FROM ed_attendances
      ),
      ranked AS (
        SELECT
          attendance_id,
          icd10_primary,
          total_ed_mins,
          NTILE(4) OVER (ORDER BY total_ed_mins ASC, attendance_id ASC) AS los_quartile
        FROM stays
      )
      SELECT attendance_id, icd10_primary, total_ed_mins, los_quartile
      FROM ranked
      WHERE los_quartile = 4
      ORDER BY total_ed_mins DESC, attendance_id ASC;

-- === QUERY 19: Clinical Trial Protocol Deviation Check (Visit Gaps > 45 Days) ===
WITH gaps AS (
        SELECT
          subject_id,
          lab_test,
          visit_num,
          visit_date,
          CAST(
            julianday(visit_date) - julianday(LAG(visit_date) OVER (PARTITION BY subject_id, lab_test ORDER BY visit_num))
            AS INTEGER
          ) AS days_between_visits
        FROM clinical_trial_labs
      )
      SELECT subject_id, lab_test, visit_num, visit_date, days_between_visits
      FROM gaps
      WHERE days_between_visits > 45
      ORDER BY subject_id ASC, visit_num ASC;

-- === QUERY 20: Executive Trust Board KPI Summary (Single-Row Multi-Table) ===
WITH rtt_kpi AS (
        SELECT
          COUNT(*) AS active_rtt_count,
          ROUND(100.0 * SUM(CASE WHEN (julianday('2026-12-11') - julianday(referral_date)) <= 126 THEN 1 ELSE 0 END) / COUNT(*), 1) AS rtt_18w_compliance_pct
        FROM rtt_pathways
        WHERE status = 'Active'
      ),
      ed_kpi AS (
        SELECT
          COUNT(*) AS ed_total_attendances,
          ROUND(100.0 * SUM(CASE WHEN (julianday(discharge_ts) - julianday(arrival_ts)) * 1440.0 <= 240.0 THEN 1 ELSE 0 END) / COUNT(*), 1) AS ed_4hr_compliance_pct
        FROM ed_attendances
      )
      SELECT r.active_rtt_count, r.rtt_18w_compliance_pct, e.ed_total_attendances, e.ed_4hr_compliance_pct
      FROM rtt_kpi r CROSS JOIN ed_kpi e;
