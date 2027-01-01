import sharp from "sharp";
import { z } from "zod";

export const size = 1024;
const maxBytes = 6 * 1024 * 1024;

const response = z.object({
  images: z.tuple([
    z.object({
      type: z.literal("base64"),
      data: z
        .string()
        .min(1)
        .max((maxBytes * 4) / 3),
    }),
  ]),
  errors: z.array(z.never()).optional(),
  error: z.never().optional(),
});

// Ignore worker filenames. Decode the whole image and strip workflow metadata
// before saving it or sending it back as a reference.
export async function decodeImage(output: unknown) {
  const parsed = response.safeParse(output);
  if (!parsed.success) throw new Error("Expected one inline image");
  const encoded = parsed.data.images[0].data;
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.toString("base64") !== encoded) throw new Error("Invalid base64");
  const image = sharp(bytes, {
    limitInputPixels: size * size,
    failOn: "warning",
  });
  const info = await image.metadata();
  if (
    info.format !== "png" ||
    info.width !== size ||
    info.height !== size ||
    (info.pages ?? 1) !== 1
  )
    throw new Error("Expected a single 1024px square PNG");
  return image.png().toBuffer();
}

export function klein(prompt: string, seed: number, reference?: Buffer) {
  const text = z.string().trim().min(1).max(1000).parse(prompt);
  const validatedSeed = z.int().nonnegative().parse(seed);
  if (reference && (!reference.length || reference.length > maxBytes))
    throw new Error("Invalid reference size");

  return {
    prompt: text,
    seed: validatedSeed,
    operation: reference ? "edit" : "generate",
    ...(reference && { reference: reference.toString("base64") }),
  };
}
