import { existsSync } from "node:fs";

// Starts the same output as the Docker image: npm start, after npm run build.
if (existsSync(".env")) process.loadEnvFile(".env");
process.env.PORT ??= process.argv[2];
await import("../.next/standalone/server.js");
