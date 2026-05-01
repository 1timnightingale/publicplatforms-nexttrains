const { pool } = require('./db');
async function run() {
  const res = await pool.query("SELECT min(created_at), max(created_at), count(*) FROM departures WHERE toc IS NULL AND date = '2026-05-01'");
  console.log("Missing TOC:", res.rows[0]);
  
  const res2 = await pool.query("SELECT min(created_at), max(created_at), count(*) FROM departures WHERE toc IS NOT NULL AND date = '2026-05-01'");
  console.log("Has TOC:", res2.rows[0]);
  process.exit();
}
run();
