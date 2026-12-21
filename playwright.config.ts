import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

// Next.js never reads this file, so the test database's URL stays out of the normal app.
// In CI there is no file and the variable comes from a repository secret.
config({ path: ".env.e2e.local", quiet: true });

// The test writes mocks to the database. Stopping here means it can never fall back to the real one.
const databaseUrl = process.env.E2E_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("E2E_DATABASE_URL is not set. Put the e2e Neon branch's URL in .env.e2e.local.");
}

// Not 3000, so a running `npm run dev` (which uses the real database) is never the server under test.
const baseURL = "http://localhost:3100";

export default defineConfig({
  testDir: "./e2e",
  // One test drafts a whole mock against a remote database, which takes longer than the 30s default.
  timeout: 120_000,
  // How long one `expect` keeps retrying. A pick also runs the CPU picks, so allow more than 5s.
  expect: { timeout: 20_000 },
  reporter: "list",
  // A trace is a replayable recording of the run, kept only when something fails.
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Playwright starts this server before the tests and stops it afterwards.
  webServer: {
    command: "npm run build && npm run start -- -p 3100",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
    // These win over .env.local. An empty API key makes lib/llm/client.ts use the template messages.
    env: { DATABASE_URL: databaseUrl, ANTHROPIC_API_KEY: "" },
  },
});
