const fs = require('fs');
const { pool, initDB } = require('./db');

async function populate() {
  await initDB();

  console.log('Reading uk_stations.json...');
  const stationsData = JSON.parse(fs.readFileSync('./uk_stations.json', 'utf8'));

  const client = await pool.connect();
  let count = 0;

  try {
    console.log(`Inserting ${stationsData.length} stations...`);
    for (const station of stationsData) {
      if (!station.crsCode) continue;

      const queryText = `
        INSERT INTO stations (station_crs, name, lat, long)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (station_crs) DO UPDATE SET
          name = EXCLUDED.name,
          lat = EXCLUDED.lat,
          long = EXCLUDED.long
      `;
      const values = [station.crsCode, station.stationName, station.lat, station.long];
      
      await client.query(queryText, values);
      count++;
    }
    console.log(`Successfully populated ${count} stations into the database.`);
  } catch (error) {
    console.error('Error populating stations:', error);
  } finally {
    client.release();
    pool.end();
  }
}

populate();
