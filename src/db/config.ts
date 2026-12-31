import { z } from "zod";

const databaseUrl = z.url({ protocol: /^postgres(ql)?$/ }).refine((value) => {
  const url = URL.parse(value);
  return Boolean(
    url?.hostname && url.username && url.password && url.pathname.length > 1,
  );
});

export function getDatabaseUrl(value: string | undefined) {
  const result = databaseUrl.safeParse(value);
  if (!result.success) throw new Error("Missing or invalid DATABASE_URL");
  return result.data;
}

export const localKey = "local";
