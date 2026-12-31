import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { getDatabaseUrl, localKey } from "../src/db/config.ts";
import { owners } from "../src/db/schema.ts";

async function run() {
  const connectionString = getDatabaseUrl(process.env.DATABASE_URL);
  const password = process.env.APP_DB_PASSWORD;
  if (!password || !/^[a-f0-9]{64}$/.test(password))
    throw new Error("Missing or invalid APP_DB_PASSWORD");
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: "./drizzle" });
    await db
      .insert(owners)
      .values({ localKey })
      .onConflictDoNothing({ target: owners.localKey });
    await client.query("BEGIN");
    const role = await client.query(
      "SELECT 1 FROM pg_roles WHERE rolname='unfinished_web'",
    );
    if (!role.rowCount) await client.query("CREATE ROLE unfinished_web LOGIN");
    await client.query(`ALTER ROLE unfinished_web PASSWORD '${password}'`);
    await client.query(
      "GRANT SELECT (id, local_key, theme), UPDATE (theme) ON owners TO unfinished_web",
    );
    await client.query("COMMIT");
    console.log("Database ready for the local owner.");
  } finally {
    await client.end();
  }
}

try {
  await run();
} catch (error) {
  const reason =
    error instanceof Error &&
    /^Missing or invalid (DATABASE_URL|APP_DB_PASSWORD)$/.test(error.message)
      ? error.message
      : "Check database connectivity and the migration files.";
  console.error("Database setup failed.", reason);
  process.exitCode = 1;
}
