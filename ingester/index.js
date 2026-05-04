const { Kafka } = require('kafkajs');
const { initDB, query } = require('./db');
require('dotenv').config();

const ignoredRids = new Set();
const ignoredRidsQueue = [];
const MAX_IGNORED_RIDS = 10000;
const IGNORED_TOCS = new Set((process.env.IGNORED_TOCS || 'TW,LU,LT').split(',').map(t => t.trim()));

function addIgnoredRid(rid) {
  if (!ignoredRids.has(rid)) {
    ignoredRids.add(rid);
    ignoredRidsQueue.push(rid);
    if (ignoredRidsQueue.length > MAX_IGNORED_RIDS) {
      const oldest = ignoredRidsQueue.shift();
      ignoredRids.delete(oldest);
    }
  }
}

async function processMessage(messageData) {
  try {
    const data = JSON.parse(messageData);
    const innerPayload = data.bytes ? JSON.parse(data.bytes) : data;

    if (innerPayload.uR && innerPayload.uR.schedule) {
      let schedules = innerPayload.uR.schedule;
      if (!Array.isArray(schedules)) schedules = [schedules];

      for (const sched of schedules) {
        const rid = sched.rid;
        const uid = sched.uid;
        const ssd = sched.ssd;
        const toc = sched.toc;

        if (IGNORED_TOCS.has(toc)) {
          addIgnoredRid(rid);
          // Delete any TS messages that might have been inserted before the schedule arrived
          await query('DELETE FROM departures WHERE rid = $1', [rid]);
          continue;
        }

        let destination = null;
        if (sched.DT) {
          destination = Array.isArray(sched.DT) ? sched.DT[0].tpl : sched.DT.tpl;
        } else if (sched.OPDT) {
          destination = Array.isArray(sched.OPDT) ? sched.OPDT[0].tpl : sched.OPDT.tpl;
        }

        const locations = [];
        const addLocs = (locs) => {
          if (!locs) return;

          const processLoc = (l) => {
            let schedTime = l.ptd;
            if (!schedTime) return; // Skip if there is no public departure time (filters out freight/ECS/operational)
            let scheduledDeparture = null;

            // Convert HH:MM to a full timestamp using ssd (Scheduled Start Date)
            if (schedTime && ssd) {
              const timeParts = schedTime.split(':');
              scheduledDeparture = new Date(ssd);
              scheduledDeparture.setHours(parseInt(timeParts[0], 10));
              scheduledDeparture.setMinutes(parseInt(timeParts[1], 10));
              if (timeParts.length > 2) {
                scheduledDeparture.setSeconds(parseInt(timeParts[2], 10));
              }
            }

            locations.push({ tpl: l.tpl, scheduledDeparture });
          };

          if (Array.isArray(locs)) locs.forEach(processLoc);
          else processLoc(locs);
        };

        addLocs(sched.OR);
        addLocs(sched.OPOR);
        addLocs(sched.IP);
        addLocs(sched.OPIP);
        addLocs(sched.PP);
        addLocs(sched.DT);
        addLocs(sched.OPDT);

        for (const loc of locations) {
          if (!loc.tpl) continue;
          const queryText = `
            INSERT INTO departures (tiploc, rid, uid, date, toc, destination, scheduled_departure)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (tiploc, rid) DO UPDATE SET
              toc = EXCLUDED.toc,
              destination = EXCLUDED.destination,
              scheduled_departure = COALESCE(departures.scheduled_departure, EXCLUDED.scheduled_departure),
              updated_at = CURRENT_TIMESTAMP
          `;
          await query(queryText, [
            loc.tpl,
            rid,
            uid,
            ssd,
            toc,
            destination,
            loc.scheduledDeparture ? loc.scheduledDeparture.toISOString() : null
          ]);
        }
      }
    } else if (innerPayload.uR && innerPayload.uR.TS) {
      let tss = innerPayload.uR.TS;
      if (!Array.isArray(tss)) tss = [tss];

      for (const ts of tss) {
        const rid = ts.rid;

        if (ignoredRids.has(rid)) {
          continue;
        }

        const uid = ts.uid;
        const ssd = ts.ssd;
        const messageTime = new Date(innerPayload.ts || Date.now());

        let locations = ts.Location;
        if (!locations) continue;
        if (!Array.isArray(locations)) locations = [locations];

        for (const loc of locations) {
          const tiploc = loc.tpl;
          if (!tiploc) continue;

          let platform = null;
          let platsup = false;

          if (loc.plat) {
            if (typeof loc.plat === 'object') {
              platform = loc.plat[""];
              platsup = loc.plat.platsup === 'true' || loc.plat.platsup === true;
            } else {
              platform = loc.plat;
            }
          }

          // Calculate delay and scheduled time
          let delayDurationMinutes = null;
          let scheduledDepartureStr = loc.ptd;
          if (!scheduledDepartureStr) continue; // Skip if there is no public departure time

          let scheduledDeparture = null;

          if (scheduledDepartureStr) {
            const schedParts = scheduledDepartureStr.split(':');
            if (schedParts.length >= 2 && ssd) {
              scheduledDeparture = new Date(ssd);
              scheduledDeparture.setHours(parseInt(schedParts[0], 10));
              scheduledDeparture.setMinutes(parseInt(schedParts[1], 10));
              if (schedParts.length > 2) {
                scheduledDeparture.setSeconds(parseInt(schedParts[2], 10));
              }
            }

            if (loc.dep && loc.dep.at) {
              const actualParts = loc.dep.at.split(':');
              if (schedParts.length >= 2 && actualParts.length >= 2) {
                const schedMins = parseInt(schedParts[0], 10) * 60 + parseInt(schedParts[1], 10);
                const actualMins = parseInt(actualParts[0], 10) * 60 + parseInt(actualParts[1], 10);

                let diff = actualMins - schedMins;
                if (diff < -720) diff += 1440;
                if (diff > 720) diff -= 1440;

                delayDurationMinutes = diff;
              }
            }
          }

          let hadPlatform = platform !== null ? true : null;
          let wasUnhidden = platform !== null ? !platsup : null;
          let isHidden = platform !== null ? platsup : null;

          const queryText = `
            INSERT INTO departures (
              tiploc, rid, uid, date, final_platform, 
              platform_assigned_time, platform_unhidden_time, delay_duration_minutes,
              had_platform, was_unhidden, is_hidden, scheduled_departure
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
            ON CONFLICT (tiploc, rid) DO UPDATE SET
              platform_assigned_time = CASE 
                WHEN departures.final_platform IS NULL AND EXCLUDED.final_platform IS NOT NULL THEN EXCLUDED.platform_assigned_time
                ELSE departures.platform_assigned_time
              END,
              platform_unhidden_time = CASE
                WHEN departures.platform_unhidden_time IS NULL AND EXCLUDED.platform_unhidden_time IS NOT NULL THEN EXCLUDED.platform_unhidden_time
                ELSE departures.platform_unhidden_time
              END,
              final_platform = COALESCE(EXCLUDED.final_platform, departures.final_platform),
              delay_duration_minutes = COALESCE(EXCLUDED.delay_duration_minutes, departures.delay_duration_minutes),
              scheduled_departure = COALESCE(departures.scheduled_departure, EXCLUDED.scheduled_departure),
              had_platform = COALESCE(EXCLUDED.had_platform, false) OR COALESCE(departures.had_platform, false),
              was_unhidden = COALESCE(EXCLUDED.was_unhidden, false) OR COALESCE(departures.was_unhidden, false),
              is_hidden = COALESCE(EXCLUDED.is_hidden, departures.is_hidden),
              updated_at = CURRENT_TIMESTAMP
          `;

          const values = [
            tiploc,
            rid,
            uid,
            ssd,
            platform,
            platform ? messageTime.toISOString() : null, // Assigned time
            (platform && !platsup) ? messageTime.toISOString() : null, // Unhidden time
            delayDurationMinutes,
            hadPlatform,
            wasUnhidden,
            isHidden,
            scheduledDeparture ? scheduledDeparture.toISOString() : null
          ];

          await query(queryText, values);
        }
      }
    }
  } catch (error) {
    console.error('Error processing message:', error);
  }
}

async function cleanupOldData() {
  try {
    const retentionHours = parseInt(process.env.CLEANUP_RETENTION_HOURS || '48', 10);
    const result = await query(
      `DELETE FROM departures WHERE updated_at < NOW() - $1::interval`,
      [`${retentionHours} hours`]
    );
    if (result.rowCount > 0) {
      console.log(`Cleaned up ${result.rowCount} old departures`);
    }
  } catch (error) {
    console.error('Error cleaning up old data:', error);
  }
}

async function start() {
  await initDB();

  // Run cleanup every hour
  setInterval(cleanupOldData, 60 * 60 * 1000);
  cleanupOldData();

  const kafka = new Kafka({
    clientId: 'darwin-consumer',
    brokers: [process.env.KAFKA_BROKERS],
    ssl: true,
    sasl: {
      mechanism: 'plain',
      username: process.env.KAFKA_USERNAME,
      password: process.env.KAFKA_PASSWORD
    },
    retry: {
      initialRetryTime: 1000,
      retries: 30 // Allow plenty of retries for transient connection drops
    }
  });

  const consumer = kafka.consumer({ groupId: process.env.KAFKA_GROUP_ID || 'trains-data-group' });

  const runConsumer = async () => {
    try {
      await consumer.connect();
      console.log('Connected to Darwin Kafka Push Port');

      await consumer.subscribe({ topic: process.env.KAFKA_TOPIC, fromBeginning: false });

      await consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          const body = message.value.toString('utf-8');
          processMessage(body);
        },
      });
    } catch (error) {
      console.error('Kafka consumer encountered a fatal error:', error.message);
      console.log('Attempting to reconnect in 10 seconds...');
      setTimeout(runConsumer, 10000);
    }
  };

  runConsumer();
}

start().catch(console.error);
