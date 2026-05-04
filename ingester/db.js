const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

pool.on('error', (err, client) => {
  console.error('Unexpected error on idle client', err);
  process.exit(-1);
});

async function initDB() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS stations (
        station_crs VARCHAR(3) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        tiploc VARCHAR(10),
        lat DECIMAL(9,6),
        long DECIMAL(9,6),
        managed_by VARCHAR(255)
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS departures (
        id SERIAL PRIMARY KEY,
        tiploc VARCHAR(10),
        rid VARCHAR(255) NOT NULL,
        uid VARCHAR(255) NOT NULL,
        scheduled_departure TIMESTAMP,
        date DATE,
        toc VARCHAR(5),
        destination VARCHAR(10),
        platform_assigned_time TIMESTAMP,
        platform_unhidden_time TIMESTAMP,
        final_platform VARCHAR(10),
        delay_duration_minutes INTEGER,
        had_platform BOOLEAN DEFAULT FALSE,
        was_unhidden BOOLEAN DEFAULT FALSE,
        is_hidden BOOLEAN,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (tiploc, rid)
      );
    `);

    console.log('Database initialized');
  } catch (err) {
    console.error('Error initializing database', err);
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  initDB,
  query: (text, params) => pool.query(text, params),
};
