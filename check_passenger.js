const { Kafka } = require('kafkajs');
require('dotenv').config();

async function run() {
  const kafka = new Kafka({
    clientId: 'test-consumer',
    brokers: [process.env.KAFKA_BROKERS],
    ssl: true,
    sasl: { mechanism: 'plain', username: process.env.KAFKA_USERNAME, password: process.env.KAFKA_PASSWORD }
  });
  const consumer = kafka.consumer({ groupId: 'test-group-' + Date.now() });
  await consumer.connect();
  await consumer.subscribe({ topic: process.env.KAFKA_TOPIC, fromBeginning: false });
  await consumer.run({
    eachMessage: async ({ message }) => {
      const data = JSON.parse(message.value.toString('utf-8'));
      const payload = data.bytes ? JSON.parse(data.bytes) : data;
      if (payload.uR && payload.uR.schedule) {
        console.log(JSON.stringify(payload.uR.schedule, null, 2));
        process.exit(0);
      }
    }
  });
}
run();
