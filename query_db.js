const { pool } = require('./db');
async function run() {
  const res = await pool.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'departures'");
  console.log(res.rows);
  const res2 = await pool.query("SELECT * FROM departures WHERE id = 3430127");
  console.log(res2.rows);
  process.exit();
}
run();
