const { pool } = require('./db');
async function run() {
  const res = await pool.query("SELECT count(*) FROM departures WHERE destination IS NULL");
  console.log("Missing destination:", res.rows[0]);
  const res2 = await pool.query("SELECT count(*) FROM departures WHERE destination IS NOT NULL");
  console.log("Has destination:", res2.rows[0]);
  
  const res3 = await pool.query("SELECT * FROM departures WHERE destination IS NULL AND toc IS NULL LIMIT 5");
  console.log("Some missing:", res3.rows.map(r => r.uid));
  
  process.exit();
}
run();
