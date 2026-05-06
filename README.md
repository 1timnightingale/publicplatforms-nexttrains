# Public Platforms: Real-Time Rail Performance Map

Public Platforms is a full-stack, real-time data ingestion and visualization platform for the UK National Rail network. It consumes live train movement data to analyze "Platform Visibility" metrics (such as the percentage of platforms assigned and published before departure) and renders them on an interactive, responsive map.

## Concept

The core goal of this project is to provide a transparent, live view of train station performance across the UK. By hooking into the official National Rail Darwin push feed, the system tracks the lifecycle of every train journey and calculates real-time metrics. These metrics help identify which stations consistently publish platform information early, and which leave passengers waiting until the last minute.

## Architecture

The project is split into three decoupled components to ensure high performance, separation of concerns, and scalability:

1. **Ingester (`/ingester`)**: 
   - A Node.js worker that connects to the National Rail Darwin Kafka stream.
   - It continuously consumes push messages, filtering for schedule updates, delays, and platform assignments.
   - Granular train movement data is normalized and stored securely in a PostgreSQL database.

2. **Aggregator (`/aggregator`)**:
   - A Node.js cron job designed to run frequently (e.g., every minute) to query the PostgreSQL database.
   - It calculates rolling performance metrics (e.g., Last 2 Hours, 24 Hours) for every station (excluding non-passenger journeys like ferries).
   - The aggregated results are then pushed as a JSON payload directly to a Cloudflare KV namespace. This keeps the frontend entirely independent of the relational database, ensuring maximum read performance.

3. **Frontend Worker (`/frontend-worker`)**:
   - A blazing-fast Cloudflare Worker that serves the front-end web application.
   - Exposes an `/api/data` endpoint that fetches the pre-compiled JSON payload from the Cloudflare KV store.
   - The front-end utilizes `Leaflet.js` to render the data on a beautiful, dark-themed interactive map. It features a responsive, glassmorphic UI that adapts perfectly to both desktop and mobile devices.

## Setup & Implementation

### Prerequisites
- Node.js (v20+)
- PostgreSQL Database
- Cloudflare Account (for Workers & KV)
- National Rail Open Data account (for Kafka credentials)

### 1. Database Setup
Create a PostgreSQL database and configure the tables required by the ingester. Use the connection details in the `.env` files for both the ingester and aggregator.

### 2. Ingester Setup
Navigate to the `ingester` directory:
```bash
cd ingester
npm install
cp .env.example .env
```
Fill in the `.env` with your PostgreSQL and Darwin Kafka credentials. Start the ingestion process:
```bash
npm start
```

### 3. Aggregator Setup
Navigate to the `aggregator` directory:
```bash
cd ../aggregator
npm install
cp .env.example .env
```
Fill in the `.env` with your DB credentials and Cloudflare API token/Account ID. You can run it manually or configure a system cron job to run it every minute:
```bash
node index.js
```

### 4. Frontend Worker Setup
Navigate to the `frontend-worker` directory:
```bash
cd ../frontend-worker
npm install
cp wrangler.toml.example wrangler.toml
```
Update `wrangler.toml` with your specific Cloudflare KV Namespace IDs. 

To run the frontend locally:
```bash
npm run dev
```

To deploy to Cloudflare:
```bash
npm run deploy
```

## Security & Repository Publishing

This repository is designed to be safely made public. The `.gitignore` has been thoroughly configured to prevent any sensitive credentials or large data dumps from being tracked. It automatically ignores:
- All `.env` files
- `.wrangler` local state directories
- `node_modules/`
- Local `data/` reference files and `test_scripts/`

**Note**: When deploying your own version, ensure you copy the `.example` configuration files and **never** commit your actual `.env` files or `wrangler.toml` secrets to source control.
