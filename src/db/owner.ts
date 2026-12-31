import "server-only";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getDatabaseUrl, localKey } from "./config";
import { owners } from "./schema";

type Theme = typeof owners.$inferSelect.theme;
const scope = globalThis as typeof globalThis & { ownerPool?: Pool };

function database() {
  if (!scope.ownerPool) {
    scope.ownerPool = new Pool({
      connectionString: getDatabaseUrl(process.env.DATABASE_URL),
      max: 4,
      connectionTimeoutMillis: 3000,
      statement_timeout: 3500,
      query_timeout: 4000,
    });
    scope.ownerPool.on("error", () =>
      console.warn("Lost an idle database connection."),
    );
  }
  return drizzle(scope.ownerPool);
}

export async function readTheme(): Promise<Theme> {
  const db = database();
  const [owner] = await db
    .select({ theme: owners.theme })
    .from(owners)
    .where(eq(owners.localKey, localKey));
  if (!owner) throw new Error("Missing local owner");
  return owner.theme;
}

export async function writeTheme(theme: Theme) {
  const [saved] = await database()
    .update(owners)
    .set({ theme })
    .where(eq(owners.localKey, localKey))
    .returning({ id: owners.id });
  return Boolean(saved);
}
