const fs = require('fs');
const { pool } = require('./db');

async function updateTiplocs() {
  console.log('Reading NWR CORPUS Extract.json...');
  const data = JSON.parse(fs.readFileSync('./NWR CORPUS Extract.json', 'utf8'));
  
  const client = await pool.connect();
  let count = 0;

  try {
    console.log(`Processing ${data.TIPLOCDATA.length} records...`);
    
    // Begin a transaction for faster updates
    await client.query('BEGIN');

    for (const record of data.TIPLOCDATA) {
      const crs = record['3ALPHA'] ? record['3ALPHA'].trim() : '';
      const tiploc = record['TIPLOC'] ? record['TIPLOC'].trim() : '';
      
      if (crs && tiploc) {
        // Only update if the station exists in our lookup table
        const result = await client.query(`
          UPDATE stations
          SET tiploc = $1
          WHERE station_crs = $2 AND tiploc IS NULL
        `, [tiploc, crs]);
        
        if (result.rowCount > 0) {
          count++;
        }
      }
    }
    
    await client.query('COMMIT');
    console.log(`Successfully updated ${count} stations with TIPLOC codes.`);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error updating tiplocs:', error);
  } finally {
    client.release();
    pool.end();
  }
}

updateTiplocs();
