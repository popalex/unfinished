import { pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const theme = pgEnum("theme", ["system", "light", "dark"]);
export const owners = pgTable("owners", {
  id: uuid().defaultRandom().primaryKey(),
  localKey: text("local_key").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  theme: theme().default("system").notNull(),
});
