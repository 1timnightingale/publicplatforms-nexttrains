const { pool } = require('./db');
async function run() {
  const res = await pool.query("SELECT DISTINCT uid FROM departures WHERE toc IS NULL AND date = '2026-05-01' LIMIT 10");
  console.log("UIDs missing TOC:", res.rows.map(r => r.uid));
  process.exit();
}
run();
