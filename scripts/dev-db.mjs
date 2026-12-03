// Local PostgreSQL for development, no Docker or system install needed.
// Starts a real Postgres server from the embedded-postgres package and keeps it running.
//   npm run db:start   -> postgresql://masa:masa@localhost:5433/masa
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";

const databaseDir = ".pgdata";
const firstRun = !existsSync(databaseDir);

const pg = new EmbeddedPostgres({
  databaseDir,
  user: "masa",
  password: "masa",
  port: 5433,
  persistent: true,
  // Without these, initdb inherits the Windows code page (e.g. WIN1251) and rejects symbols like ₼ or →.
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
});

if (firstRun) await pg.initialise();
await pg.start();
if (firstRun) await pg.createDatabase("masa");

console.log("Postgres is running: postgresql://masa:masa@localhost:5433/masa (Ctrl+C to stop)");

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
