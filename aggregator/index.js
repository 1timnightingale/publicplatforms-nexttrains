const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const ukStationsRaw = fs.readFileSync(path.join(__dirname, 'uk_stations.json'), 'utf8');
const ukStations = JSON.parse(ukStationsRaw);
const validCrsCodes = new Set(ukStations.map(s => s.crsCode));

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

async function runAggregator() {
  console.log('Starting aggregation run...', new Date().toISOString());

  const query = `
    SELECT 
      MAX(d.tiploc) as tiploc,
      MAX(s.name) as station_name,
      s.station_crs as crs,
      MAX(s.lat) as lat,
      MAX(s.long) as long,
      
      -- 2 hour window
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '2 hours') as dep_2h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '2 hours' AND d.had_platform = true) as assigned_2h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '2 hours' AND d.was_unhidden = true) as published_2h,
      
      -- 4 hour window
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '4 hours') as dep_4h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '4 hours' AND d.had_platform = true) as assigned_4h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '4 hours' AND d.was_unhidden = true) as published_4h,
      
      -- 6 hour window
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '6 hours') as dep_6h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '6 hours' AND d.had_platform = true) as assigned_6h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '6 hours' AND d.was_unhidden = true) as published_6h,
      
      -- 12 hour window
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '12 hours') as dep_12h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '12 hours' AND d.had_platform = true) as assigned_12h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '12 hours' AND d.was_unhidden = true) as published_12h,

      -- 24 hour window
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '24 hours') as dep_24h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '24 hours' AND d.had_platform = true) as assigned_24h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '24 hours' AND d.was_unhidden = true) as published_24h

    FROM departures d
    LEFT JOIN stations s ON (
      CASE d.tiploc
        WHEN 'WATRLMN' THEN 'WATRLOO'
        WHEN 'WATRLE'  THEN 'WLOE'
        WHEN 'VICTRIC' THEN 'VICTRIA'
        WHEN 'VICTRIE' THEN 'VICTRIA'
        WHEN 'LNDNBDE' THEN 'LNDNBDG'
        WHEN 'LNDNBDC' THEN 'LNDNBDG'
        WHEN 'CLPHMJM' THEN 'CLPHMJN'
        WHEN 'CLPHMJC' THEN 'CLPHMJN'
        WHEN 'VAUXHLM' THEN 'VAUXHAL'
        WHEN 'PADTLL'  THEN 'PADTON'
        WHEN 'LIVSTLL' THEN 'LIVST'
        WHEN 'STPXBOX' THEN 'STPX'
        WHEN 'FRNDXR'  THEN 'FRNDNLT'
        WHEN 'WCHAPXR' THEN 'WCHAPEL'
        WHEN 'HIGHBYA' THEN 'HGHI'
        WHEN 'WLSDJHL' THEN 'WLSD'
        WHEN 'WLSDNJL' THEN 'WLSD'
        ELSE d.tiploc
      END
    ) = s.tiploc
    WHERE d.scheduled_departure >= NOW() - INTERVAL '24 hours' 
      AND d.scheduled_departure <= NOW()
      AND EXISTS (SELECT 1 FROM stations dest_s WHERE dest_s.tiploc = d.destination)
    GROUP BY s.station_crs;
  `;

  try {
    const { rows } = await pool.query(query);
    console.log(`Queried metrics for ${rows.length} stations.`);

    const metricsData = {
      _metadata: {
        last_updated: new Date().toISOString()
      }
    };

    let processedCount = 0;
    for (const row of rows) {
      if (!row.tiploc) continue;
      if (!row.crs || !validCrsCodes.has(row.crs)) continue; // Filter out freight/invalid stations
      
      processedCount++;

      const calcPct = (subset, total) => {
        if (!total || total === 0) return 0;
        return parseFloat(((subset / total) * 100).toFixed(2));
      };

      metricsData[row.tiploc] = {
        name: row.station_name,
        lat: row.lat ? parseFloat(row.lat) : null,
        long: row.long ? parseFloat(row.long) : null,
        departures: {
          "2h": parseInt(row.dep_2h || 0),
          "4h": parseInt(row.dep_4h || 0),
          "6h": parseInt(row.dep_6h || 0),
          "12h": parseInt(row.dep_12h || 0),
          "24h": parseInt(row.dep_24h || 0)
        },
        assigned_pct: {
          "2h": calcPct(row.assigned_2h, row.dep_2h),
          "4h": calcPct(row.assigned_4h, row.dep_4h),
          "6h": calcPct(row.assigned_6h, row.dep_6h),
          "12h": calcPct(row.assigned_12h, row.dep_12h),
          "24h": calcPct(row.assigned_24h, row.dep_24h)
        },
        published_pct: {
          "2h": calcPct(row.published_2h, row.dep_2h),
          "4h": calcPct(row.published_4h, row.dep_4h),
          "6h": calcPct(row.published_6h, row.dep_6h),
          "12h": calcPct(row.published_12h, row.dep_12h),
          "24h": calcPct(row.published_24h, row.dep_24h)
        }
      };
    }
    
    console.log(`Filtered down to ${processedCount} valid UK passenger stations.`);

    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const namespaceId = process.env.CLOUDFLARE_NAMESPACE_ID;
    const apiToken = process.env.CLOUDFLARE_API_TOKEN;

    if (!accountId || !namespaceId || !apiToken) {
      console.warn("Cloudflare credentials not fully provided in .env. Skipping KV upload.");
      return;
    }

    // Push to Cloudflare KV
    // Cloudflare KV API: PUT /client/v4/accounts/{account_identifier}/storage/kv/namespaces/{namespace_identifier}/values/{key_name}
    const kvUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/values/platforms_data`;

    const response = await fetch(kvUrl, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${apiToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(metricsData)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Cloudflare KV upload failed: ${response.status} ${response.statusText} - ${errorText}`);
    }

    console.log('Successfully uploaded metrics to Cloudflare KV.');

  } catch (error) {
    console.error('Error in aggregation run:', error);
  }
}

async function runUpdatesAggregator() {
  console.log('Starting updates aggregation run...', new Date().toISOString());

  const query = `
    SELECT 
      MAX(d.tiploc) as tiploc,
      MAX(s.name) as station_name,
      s.station_crs as crs,
      
      -- past 2 hour window
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '2 hours' AND d.scheduled_departure <= NOW()) as total_past_2h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '2 hours' AND d.scheduled_departure <= NOW() AND d.updated_at > d.created_at) as updated_past_2h,
      
      -- past 4 hour window
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '4 hours' AND d.scheduled_departure <= NOW()) as total_past_4h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '4 hours' AND d.scheduled_departure <= NOW() AND d.updated_at > d.created_at) as updated_past_4h,
      
      -- past 6 hour window
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '6 hours' AND d.scheduled_departure <= NOW()) as total_past_6h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '6 hours' AND d.scheduled_departure <= NOW() AND d.updated_at > d.created_at) as updated_past_6h,
      
      -- past 12 hour window
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '12 hours' AND d.scheduled_departure <= NOW()) as total_past_12h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '12 hours' AND d.scheduled_departure <= NOW() AND d.updated_at > d.created_at) as updated_past_12h,

      -- past 24 hour window
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '24 hours' AND d.scheduled_departure <= NOW()) as total_past_24h,
      COUNT(*) FILTER (WHERE d.scheduled_departure >= NOW() - INTERVAL '24 hours' AND d.scheduled_departure <= NOW() AND d.updated_at > d.created_at) as updated_past_24h,

      -- next 2 hour window
      COUNT(*) FILTER (WHERE d.scheduled_departure > NOW() AND d.scheduled_departure <= NOW() + INTERVAL '2 hours') as total_next_2h,
      COUNT(*) FILTER (WHERE d.scheduled_departure > NOW() AND d.scheduled_departure <= NOW() + INTERVAL '2 hours' AND d.updated_at > d.created_at) as updated_next_2h

    FROM departures d
    LEFT JOIN stations s ON (
      CASE d.tiploc
        WHEN 'WATRLMN' THEN 'WATRLOO'
        WHEN 'WATRLE'  THEN 'WLOE'
        WHEN 'VICTRIC' THEN 'VICTRIA'
        WHEN 'VICTRIE' THEN 'VICTRIA'
        WHEN 'LNDNBDE' THEN 'LNDNBDG'
        WHEN 'LNDNBDC' THEN 'LNDNBDG'
        WHEN 'CLPHMJM' THEN 'CLPHMJN'
        WHEN 'CLPHMJC' THEN 'CLPHMJN'
        WHEN 'VAUXHLM' THEN 'VAUXHAL'
        WHEN 'PADTLL'  THEN 'PADTON'
        WHEN 'LIVSTLL' THEN 'LIVST'
        WHEN 'STPXBOX' THEN 'STPX'
        WHEN 'FRNDXR'  THEN 'FRNDNLT'
        WHEN 'WCHAPXR' THEN 'WCHAPEL'
        WHEN 'HIGHBYA' THEN 'HGHI'
        WHEN 'WLSDJHL' THEN 'WLSD'
        WHEN 'WLSDNJL' THEN 'WLSD'
        ELSE d.tiploc
      END
    ) = s.tiploc
    WHERE d.scheduled_departure >= NOW() - INTERVAL '24 hours' 
      AND d.scheduled_departure <= NOW() + INTERVAL '2 hours'
      AND d.scheduled_departure IS NOT NULL
      AND EXISTS (SELECT 1 FROM stations dest_s WHERE dest_s.tiploc = d.destination)
    GROUP BY s.station_crs;
  `;

  try {
    const { rows } = await pool.query(query);
    console.log(`Queried updates metrics for ${rows.length} stations.`);

    const metricsData = {
      _metadata: {
        last_updated: new Date().toISOString()
      }
    };

    let processedCount = 0;
    for (const row of rows) {
      if (!row.tiploc) continue;
      if (!row.crs || !validCrsCodes.has(row.crs)) continue;
      
      processedCount++;

      const calcPct = (subset, total) => {
        if (!total || total === 0) return 0;
        return parseFloat(((subset / total) * 100).toFixed(2));
      };

      metricsData[row.tiploc] = {
        name: row.station_name,
        departures: {
          "past_2h": parseInt(row.total_past_2h || 0),
          "past_4h": parseInt(row.total_past_4h || 0),
          "past_6h": parseInt(row.total_past_6h || 0),
          "past_12h": parseInt(row.total_past_12h || 0),
          "past_24h": parseInt(row.total_past_24h || 0),
          "next_2h": parseInt(row.total_next_2h || 0)
        },
        updates_pct: {
          "past_2h": calcPct(row.updated_past_2h, row.total_past_2h),
          "past_4h": calcPct(row.updated_past_4h, row.total_past_4h),
          "past_6h": calcPct(row.updated_past_6h, row.total_past_6h),
          "past_12h": calcPct(row.updated_past_12h, row.total_past_12h),
          "past_24h": calcPct(row.updated_past_24h, row.total_past_24h),
          "next_2h": calcPct(row.updated_next_2h, row.total_next_2h)
        }
      };
    }
    
    console.log(`Filtered down to ${processedCount} valid UK passenger stations for updates.`);

    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const namespaceId = process.env.CLOUDFLARE_NAMESPACE_ID;
    const apiToken = process.env.CLOUDFLARE_API_TOKEN;

    if (!accountId || !namespaceId || !apiToken) {
      console.warn("Cloudflare credentials not fully provided in .env. Skipping KV upload.");
      return;
    }

    const kvUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/values/darwin_updates_data`;

    const response = await fetch(kvUrl, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${apiToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(metricsData)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Cloudflare KV upload failed for updates: ${response.status} ${response.statusText} - ${errorText}`);
    }

    console.log('Successfully uploaded updates metrics to Cloudflare KV.');

  } catch (error) {
    console.error('Error in updates aggregation run:', error);
  }
}

async function runAll() {
  await runAggregator();
  await runUpdatesAggregator();
  // If run as a one-off script (e.g. via cron), end the pool.
  await pool.end();
}

runAll();
