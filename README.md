# NHS 18-Week RTT, A&E Performance & Clinical Trial Analytics (SQL + Power BI)

Production-grade **SQL (SQLite CTEs & Window Functions)** and **Power BI Star Schema (DAX)** analytical portfolio solving authentic UK NHS Hospital Trust BI & Clinical Trials Data QA scenarios across `patients`, `rtt_pathways`, `ed_attendances`, and `clinical_trial_labs`.

---

## Star Schema & Data Model (`Power BI + SQLite`)

```mermaid
erDiagram
  DimDate ||--o{ FactRTT : "referral_date (active) / first_seen_date (USERELATIONSHIP)"
  DimDate ||--o{ FactED : "arrival_date"
  DimGP ||--o{ FactRTT : "gp_practice_code"
  FactPatients ||--o{ FactRTT : "patient_id"
  FactPatients ||--o{ FactED : "patient_id"
```

---

## Key Analytical Highlights (20 SQL Queries + 16 DAX Measures)
1. **Canonical NHS Number Deduplication (`ROW_NUMBER`):** Normalizes hyphens/spaces in `nhs_number`, drops NULL identifiers, and keeps earliest patient registration deterministically (`Query 01`).
2. **NHS 18-Week (`126d`) & 52-Week (`364d`) Statutory RTT Compliance:** Computes specialty-level compliance against the `92%` NHS operational standard, unseen clock checks (`first_seen_date IS NULL`), and quartile waiting stratification via `NTILE(4)` (`Queries 03–05, 13, 16, 18`).
3. **Emergency Department 4-Hour (`240m`) & 30-Day Re-Attendance Cohorting:** Computes minute-level acuity turnarounds, rolling 7-day visit demand (`ROWS BETWEEN 6 PRECEDING`), and same-patient 30-day ED returns via `LAG(arrival_ts)` (`Queries 06–09, 14, 17`).
4. **Clinical Trial Protocol & Pharmacovigilance QA:** Tracks longitudinal `HbA1c` / `ALT` / `eGFR` lab deltas from baseline (`FIRST_VALUE`), flags `>1.5x` enzyme safety jumps, and surfaces `>45`-day protocol visit deviations (`Queries 02, 11–12, 19`).
5. **Executive Power BI DAX Library ([measures.dax](./powerbi/nhs_dax_measures.dax)):** Covers zero-safe `DIVIDE()`, `CALCULATE()` filter context overrides, `REMOVEFILTERS()`, `DISTINCTCOUNT()` unique patient headcounts, `SUMX()` row-by-row iterators, `RANKX()`, `TOTALYTD()`, `SAMEPERIODLASTYEAR()`, `USERELATIONSHIP()`, and dynamic `SWITCH(TRUE())` RAG KPIs.

---

## Live Executive Scorecard Output (Snapshot `2026-12-11`)
Run locally in Node `22+` (`zero external npm dependencies` — uses built-in `node:sqlite`):

```bash
npm run build   # Builds SQLite nhs_clinical.db + exports clean Power BI CSVs to data/
npm test        # Executes and verifies all 20 analytical SQL queries cleanly
```

---

## Author
**Dr. Muhammad Zeeshan Raza (MBBS, MSc Data Science & Analytics — Distinction)**  
[Portfolio (arzelai.com)](https://arzelai.com) · [LinkedIn](https://www.linkedin.com/in/dr-zeeshan-raza-2689522a4) · [GitHub](https://github.com/zeeshanr222)
