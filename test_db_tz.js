const { pool } = require('./db');
async function run() {
  const res = await pool.query("SHOW TIMEZONE");
  console.log("Postgres TZ:", res.rows[0]);
  process.exit();
}
run();
