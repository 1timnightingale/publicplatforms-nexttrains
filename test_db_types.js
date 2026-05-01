const { pool } = require('./db');
async function run() {
  const res = await pool.query("SELECT scheduled_departure::text, updated_at::text, created_at::text FROM departures WHERE id = 3430127");
  console.log(res.rows[0]);
  process.exit();
}
run();
