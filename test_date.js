const ssd = "2026-05-01";
const scheduledDeparture = new Date(ssd);
scheduledDeparture.setHours(13);
scheduledDeparture.setMinutes(30);
scheduledDeparture.setSeconds(0);
console.log(scheduledDeparture.toISOString());
process.exit();
