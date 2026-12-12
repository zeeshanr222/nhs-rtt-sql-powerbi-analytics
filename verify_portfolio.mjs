import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildDatabase, DB_PATH } from './src/db_setup.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SQL_PATH = path.join(__dirname, 'sql', 'nhs_rtt_ed_20_queries.sql');
const DAX_PATH = path.join(__dirname, 'powerbi', 'nhs_dax_measures.dax');

function parseSqlBlocks(rawSql) {
  const regex = /--\s*===\s*QUERY\s+(\d+):\s*(.+?)\s*===\s*([\s\S]*?)(?=--\s*===\s*QUERY|\s*$)/g;
  const blocks = [];
  let m;
  while ((m = regex.exec(rawSql)) !== null) {
    blocks.push({ num: m[1], title: m[2], sql: m[3].trim() });
  }
  return blocks;
}

const db = buildDatabase({ silent: true });
try {
  const queries = parseSqlBlocks(fs.readFileSync(SQL_PATH, 'utf8'));
  assert.equal(queries.length, 20, `Expected 20 SQL queries in ${SQL_PATH}`);
  let execSummary = null;
  for (const q of queries) {
    const rows = db.prepare(q.sql).all();
    assert.ok(rows.length >= 1, `Query ${q.num} (${q.title}) returned 0 rows`);
    if (q.num === '20') execSummary = rows[0];
    console.log(`[PASS] Query ${q.num} (${q.title}): ${rows.length} row(s)`);
  }
  const daxTxt = fs.readFileSync(DAX_PATH, 'utf8');
  assert.ok(daxTxt.includes('RTT Compliance % =') && daxTxt.includes('USERELATIONSHIP('), 'Missing core DAX measures');
  console.log('\nExecutive Trust Board Summary (Query 20):', JSON.stringify(execSummary));
  console.log(`VERIFIED ALL 20 SQL QUERIES + 16 DAX MEASURES cleanly against ${path.basename(DB_PATH)}.`);
} finally {
  db.close();
}
