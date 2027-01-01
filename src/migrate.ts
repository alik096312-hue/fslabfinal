import { readFileSync } from "node:fs";
import { DataSource } from "typeorm";
export async function migrate(db: DataSource) {
  await db.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(731488,2)");
    await tx.query(readFileSync("ops/schema.sql", "utf8"));
  });
}
if (require.main === module) {
  if (!process.env.DATABASE_URL) throw Error("Set DATABASE_URL");
  const source = new DataSource({
    type: "postgres",
    url: process.env.DATABASE_URL,
  });
  source
    .initialize()
    .then(() => migrate(source))
    .finally(() => source.destroy());
}
