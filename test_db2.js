const { pool } = require('./db');
async function run() {
  const res = await pool.query("SELECT * FROM departures WHERE uid = 'W02420' AND toc IS NOT NULL");
  console.log("Has toc count:", res.rows.length);
  process.exit();
}
run();
