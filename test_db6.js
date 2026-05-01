const { Kafka } = require('kafkajs');
require('dotenv').config();

async function run() {
  const kafka = new Kafka({
    clientId: 'darwin-test2',
    brokers: [process.env.KAFKA_BROKERS],
    ssl: true,
    sasl: {
      mechanism: 'plain',
      username: process.env.KAFKA_USERNAME,
      password: process.env.KAFKA_PASSWORD
    }
  });

  const consumer = kafka.consumer({ groupId: process.env.KAFKA_GROUP_ID + "-test" });
  await consumer.connect();
  await consumer.subscribe({ topic: process.env.KAFKA_TOPIC, fromBeginning: false });

  let arraySchedules = 0;
  let singleSchedules = 0;

  await consumer.run({
    eachMessage: async ({ message }) => {
      const data = JSON.parse(message.value.toString('utf-8'));
      const innerPayload = data.bytes ? JSON.parse(data.bytes) : data;
      
      if (innerPayload.uR && innerPayload.uR.schedule) {
        if (Array.isArray(innerPayload.uR.schedule)) {
          arraySchedules++;
          console.log("Found Array Schedule!");
        } else {
          singleSchedules++;
        }
        
        if (arraySchedules > 0 || singleSchedules > 100) {
          console.log(`Array: ${arraySchedules}, Single: ${singleSchedules}`);
          process.exit();
        }
      }
    }
  });
}
run();
