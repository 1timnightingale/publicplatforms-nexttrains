const { pool } = require('./db');
async function run() {
  const res = await pool.query("SELECT * FROM departures WHERE uid = 'W02420' ORDER BY id ASC");
  console.log(res.rows);
  process.exit();
}
run();
