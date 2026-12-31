"use server";

import { writeTheme } from "../db/owner";
import { theme } from "../db/schema";
import { z } from "zod";

export async function saveTheme(input: unknown) {
  const result = z.enum(theme.enumValues).safeParse(input);
  if (!result.success) return false;
  try {
    return await writeTheme(result.data);
  } catch {
    return false;
  }
}
