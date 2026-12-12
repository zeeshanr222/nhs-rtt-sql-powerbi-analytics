import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
export const DB_PATH = path.join(DATA_DIR, 'nhs_clinical.db');

function csvEscape(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function writeCsv(filePath, rows) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(','), ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(','))];
  fs.writeFileSync(filePath, lines.join('\n') + '\n', 'utf8');
}

export function buildDatabase({ silent = false } = {}) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
  const db = new DatabaseSync(DB_PATH);

  db.exec(`
    CREATE TABLE patients (
      patient_id INTEGER PRIMARY KEY,
      nhs_number TEXT,
      full_name TEXT NOT NULL,
      dob TEXT NOT NULL,
      gp_practice_code TEXT NOT NULL,
      imd_decile INTEGER,
      registered_date TEXT NOT NULL
    );

    CREATE TABLE rtt_pathways (
      pathway_id TEXT PRIMARY KEY,
      patient_id INTEGER NOT NULL,
      specialty TEXT NOT NULL,
      referral_date TEXT NOT NULL,
      first_seen_date TEXT,
      treatment_start_date TEXT,
      clock_stop_reason TEXT,
      status TEXT NOT NULL CHECK (status IN ('Active', 'Closed')),
      FOREIGN KEY (patient_id) REFERENCES patients(patient_id)
    );

    CREATE TABLE ed_attendances (
      attendance_id TEXT PRIMARY KEY,
      patient_id INTEGER NOT NULL,
      arrival_ts TEXT NOT NULL,
      triage_ts TEXT NOT NULL,
      discharge_ts TEXT NOT NULL,
      acuity_level INTEGER NOT NULL,
      icd10_primary TEXT NOT NULL,
      disposition TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(patient_id)
    );

    CREATE TABLE clinical_trial_labs (
      record_id INTEGER PRIMARY KEY,
      subject_id TEXT NOT NULL,
      visit_num INTEGER NOT NULL,
      visit_name TEXT NOT NULL,
      visit_date TEXT NOT NULL,
      lab_test TEXT NOT NULL,
      lab_value REAL,
      unit TEXT NOT NULL,
      flag TEXT
    );
  `);

  const insertPatient = db.prepare(`INSERT INTO patients (patient_id, nhs_number, full_name, dob, gp_practice_code, imd_decile, registered_date) VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const patients = [
    [1, '943 476 5919', 'Alice Davies', '1968-03-14', 'W97001', 3, '2021-01-10'],
    [2, '9434765919', 'Alice Davies', '1968-03-14', 'W97001', 3, '2025-05-12'],
    [3, '485-777-3456', 'Bryn Evans', '1954-11-02', 'W97002', 2, '2019-08-20'],
    [4, '485 777 3456', 'Bryn E. Evans', '1954-11-02', 'W97002', null, '2026-02-01'],
    [5, '612 904 1182', 'Chloe Patel', '1989-07-29', 'W97001', 7, '2022-09-01'],
    [6, '709 331 8420', 'David Morgan', '1972-01-19', 'W97003', 4, '2020-04-15'],
    [7, null, 'Eleri Thomas', '1949-06-08', 'W97002', 1, '2023-11-03'],
    [8, '882 145 9901', 'Farhan Ali', '1981-12-22', 'W97004', 5, '2024-03-18'],
    [9, '334 590 2217', 'Gareth Jones', '1961-09-30', 'W97003', 2, '2018-06-11'],
    [10, '519 802 4431', 'Hannah Williams', '1995-02-11', 'W97004', 8, '2024-07-22'],
    [11, '207 663 7714', 'Imran Khan', '1976-04-05', 'W97001', 3, '2022-01-30'],
    [12, '118 224 9005', 'Jane Pritchard', '1963-10-17', 'W97002', null, '2025-01-09'],
  ];
  for (const row of patients) insertPatient.run(...row);

  const insertRtt = db.prepare(`INSERT INTO rtt_pathways (pathway_id, patient_id, specialty, referral_date, first_seen_date, treatment_start_date, clock_stop_reason, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const rttRows = [
    ['RTT-1001', 1, 'Cardiology', '2026-09-20', '2026-10-12', null, null, 'Active'],
    ['RTT-1002', 3, 'Cardiology', '2026-06-15', '2026-07-20', null, null, 'Active'],
    ['RTT-1003', 5, 'Cardiology', '2026-10-25', '2026-11-10', '2026-12-01', 'First Definitive Treatment', 'Closed'],
    ['RTT-1004', 6, 'Orthopaedics', '2025-11-01', '2026-01-14', null, null, 'Active'],
    ['RTT-1005', 7, 'Orthopaedics', '2026-07-01', '2026-08-18', null, null, 'Active'],
    ['RTT-1006', 8, 'Orthopaedics', '2026-10-01', '2026-10-28', null, null, 'Active'],
    ['RTT-1007', 9, 'Orthopaedics', '2026-05-10', '2026-06-22', '2026-10-15', 'First Definitive Treatment', 'Closed'],
    ['RTT-1008', 10, 'Oncology', '2026-11-12', '2026-11-19', '2026-11-28', 'First Definitive Treatment', 'Closed'],
    ['RTT-1009', 11, 'Oncology', '2026-10-30', '2026-11-14', null, null, 'Active'],
    ['RTT-1010', 12, 'Oncology', '2026-11-18', '2026-12-02', null, null, 'Active'],
    ['RTT-1011', 1, 'Ophthalmology', '2026-06-20', '2026-08-02', null, null, 'Active'],
    ['RTT-1012', 3, 'Ophthalmology', '2026-10-10', '2026-11-05', null, null, 'Active'],
    ['RTT-1013', 6, 'Ophthalmology', '2026-08-01', '2026-09-12', '2026-11-20', 'Patient Declined Treatment', 'Closed'],
    ['RTT-1014', 8, 'Gastroenterology', '2026-07-14', '2026-09-01', null, null, 'Active'],
    ['RTT-1015', 9, 'Gastroenterology', '2026-11-01', '2026-11-25', null, null, 'Active'],
    ['RTT-1016', 11, 'Gastroenterology', '2026-04-01', '2026-05-19', null, null, 'Active'],
    ['RTT-1017', 5, 'Cardiology', '2026-11-20', null, null, null, 'Active'],
    ['RTT-1018', 12, 'Orthopaedics', '2026-09-01', '2026-10-03', '2026-11-29', 'First Definitive Treatment', 'Closed'],
  ];
  for (const row of rttRows) insertRtt.run(...row);

  const insertEd = db.prepare(`INSERT INTO ed_attendances (attendance_id, patient_id, arrival_ts, triage_ts, discharge_ts, acuity_level, icd10_primary, disposition) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const edRows = [
    ['ED-2001', 1, '2026-11-01 08:15:00', '2026-11-01 08:29:00', '2026-11-01 11:40:00', 2, 'R07.9', 'Discharged'],
    ['ED-2002', 1, '2026-11-18 19:10:00', '2026-11-18 19:22:00', '2026-11-18 23:45:00', 2, 'I21.9', 'Admitted'],
    ['ED-2003', 3, '2026-11-02 14:00:00', '2026-11-02 14:40:00', '2026-11-02 18:55:00', 3, 'J18.9', 'Admitted'],
    ['ED-2004', 5, '2026-11-03 09:30:00', '2026-11-03 09:48:00', '2026-11-03 12:15:00', 4, 'S93.4', 'Discharged'],
    ['ED-2005', 6, '2026-11-04 22:10:00', '2026-11-04 22:25:00', '2026-11-05 03:20:00', 2, 'N39.0', 'Discharged'],
    ['ED-2006', 6, '2026-11-10 10:00:00', '2026-11-10 10:12:00', '2026-11-10 15:10:00', 2, 'A41.9', 'Admitted'],
    ['ED-2007', 7, '2026-11-05 11:20:00', '2026-11-05 11:32:00', '2026-11-05 16:40:00', 1, 'I63.9', 'Admitted'],
    ['ED-2008', 8, '2026-11-06 16:05:00', '2026-11-06 16:35:00', '2026-11-06 19:20:00', 4, 'K59.0', 'Discharged'],
    ['ED-2009', 9, '2026-11-07 07:45:00', '2026-11-07 08:10:00', '2026-11-07 11:30:00', 3, 'J44.1', 'Discharged'],
    ['ED-2010', 9, '2026-12-09 13:00:00', '2026-12-09 13:18:00', '2026-12-09 17:35:00', 2, 'J44.1', 'Admitted'],
    ['ED-2011', 10, '2026-11-08 18:30:00', '2026-11-08 18:55:00', '2026-11-08 21:40:00', 4, 'L03.9', 'Discharged'],
    ['ED-2012', 11, '2026-11-09 12:15:00', '2026-11-09 12:25:00', '2026-11-09 16:30:00', 3, 'E11.1', 'Admitted'],
    ['ED-2013', 11, '2026-11-29 20:00:00', '2026-11-29 20:11:00', '2026-11-29 23:20:00', 2, 'E11.6', 'Discharged'],
    ['ED-2014', 12, '2026-11-11 09:05:00', '2026-11-11 09:20:00', '2026-11-11 12:45:00', 3, 'M54.5', 'Discharged'],
    ['ED-2015', 5, '2026-11-12 15:40:00', '2026-11-12 15:52:00', '2026-11-12 18:30:00', 4, 'S93.4', 'Discharged'],
    ['ED-2016', 8, '2026-11-14 11:00:00', '2026-11-14 11:18:00', '2026-11-14 14:25:00', 3, 'R10.4', 'Discharged'],
  ];
  for (const row of edRows) insertEd.run(...row);

  const insertLabs = db.prepare(`INSERT INTO clinical_trial_labs (subject_id, visit_num, visit_name, visit_date, lab_test, lab_value, unit, flag) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const labs = [
    ['SUBJ-001', 1, 'Screening', '2026-08-01', 'HbA1c', 8.6, '%', 'High'],
    ['SUBJ-001', 2, 'Week 4', '2026-08-29', 'HbA1c', 8.1, '%', 'High'],
    ['SUBJ-001', 3, 'Week 12', '2026-10-24', 'HbA1c', 7.3, '%', 'High'],
    ['SUBJ-001', 4, 'Week 24', '2026-12-05', 'HbA1c', 6.4, '%', 'Normal'],
    ['SUBJ-002', 1, 'Screening', '2026-08-03', 'HbA1c', 9.2, '%', 'Critical'],
    ['SUBJ-002', 2, 'Week 4', '2026-08-31', 'HbA1c', 8.9, '%', 'High'],
    ['SUBJ-002', 3, 'Week 12', '2026-10-26', 'HbA1c', null, '%', null],
    ['SUBJ-002', 4, 'Week 24', '2026-12-07', 'HbA1c', 7.8, '%', 'High'],
    ['SUBJ-003', 1, 'Screening', '2026-08-05', 'ALT', 32.0, 'U/L', 'Normal'],
    ['SUBJ-003', 2, 'Week 4', '2026-09-02', 'ALT', 48.0, 'U/L', 'High'],
    ['SUBJ-003', 3, 'Week 12', '2026-10-28', 'ALT', 112.0, 'U/L', 'Critical'],
    ['SUBJ-004', 1, 'Screening', '2026-08-10', 'eGFR', 78.0, 'mL/min', 'Normal'],
    ['SUBJ-004', 2, 'Week 4', '2026-09-07', 'eGFR', 74.0, 'mL/min', 'Normal'],
    ['SUBJ-004', 3, 'Week 12', '2026-11-02', 'eGFR', 61.0, 'mL/min', 'Normal'],
    ['SUBJ-005', 1, 'Screening', '2026-08-12', 'HbA1c', 7.5, '%', 'High'],
    ['SUBJ-005', 2, 'Week 4', '2026-09-09', 'HbA1c', 6.9, '%', 'Normal'],
  ];
  for (const row of labs) insertLabs.run(...row);

  writeCsv(path.join(DATA_DIR, 'nhs_rtt_sample.csv'), db.prepare(`
    SELECT r.pathway_id, r.patient_id, p.gp_practice_code, COALESCE(CAST(p.imd_decile AS TEXT), 'Unknown') AS imd_decile,
           r.specialty, r.referral_date, r.first_seen_date, r.treatment_start_date, r.status,
           COALESCE(r.clock_stop_reason, 'Active Clock') AS clock_stop_reason,
           CAST(julianday(COALESCE(r.treatment_start_date, '2026-12-11')) - julianday(r.referral_date) AS INTEGER) AS wait_days
    FROM rtt_pathways r JOIN patients p ON p.patient_id = r.patient_id ORDER BY r.pathway_id
  `).all());

  writeCsv(path.join(DATA_DIR, 'ed_attendances_sample.csv'), db.prepare(`
    SELECT attendance_id, patient_id, arrival_ts, triage_ts, discharge_ts, acuity_level, icd10_primary, disposition,
           ROUND((julianday(triage_ts) - julianday(arrival_ts)) * 1440.0, 1) AS triage_wait_mins,
           ROUND((julianday(discharge_ts) - julianday(arrival_ts)) * 1440.0, 1) AS total_ed_mins
    FROM ed_attendances ORDER BY arrival_ts
  `).all());

  if (!silent) console.log(`Built ${DB_PATH} and exported Power BI CSVs to ${DATA_DIR}`);
  return db;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const db = buildDatabase();
  db.close();
}
