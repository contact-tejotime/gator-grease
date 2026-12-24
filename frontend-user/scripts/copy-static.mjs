import { cpSync } from "node:fs";

// The standalone output leaves out the browser files: put them beside it, so
// .next/standalone is the whole app. The Docker image copies only that.
cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
