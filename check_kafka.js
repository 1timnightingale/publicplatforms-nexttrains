const { Kafka } = require('kafkajs');
require('dotenv').config();

async function run() {
  const kafka = new Kafka({
    clientId: 'darwin-test',
    brokers: [process.env.KAFKA_BROKERS],
    ssl: true,
    sasl: {
      mechanism: 'plain',
      username: process.env.KAFKA_USERNAME,
      password: process.env.KAFKA_PASSWORD
    }
  });

  const consumer = kafka.consumer({ groupId: process.env.KAFKA_GROUP_ID });
  await consumer.connect();
  // Fetch from the latest so we don't interfere with the main consumer? 
  // No, the main consumer is running. If we use the same group ID, Kafka will rebalance!
  // We shouldn't disrupt the live consumer. Let's just query the database for the missing records.
  process.exit();
}
run();
