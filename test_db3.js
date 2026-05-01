const { pool } = require('./db');
async function run() {
  const res = await pool.query("SELECT count(*) FROM departures WHERE toc IS NOT NULL AND date = '2026-05-01'");
  console.log("Has toc count today:", res.rows[0]);
  process.exit();
}
run();
