import { randomUUID } from "node:crypto";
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

function node(class_type: string, inputs: Record<string, unknown>) {
  return { class_type, inputs };
}

export function klein(prompt: string, seed: number, reference?: Buffer) {
  const text = z.string().trim().min(1).max(1000).parse(prompt);
  const noise_seed = z.int().nonnegative().parse(seed);
  if (reference && (!reference.length || reference.length > maxBytes))
    throw new Error("Invalid reference size");

  const id = randomUUID();
  const dimensions = { width: size, height: size };
  const workflow = {
    "1": node("UNETLoader", {
      unet_name: "flux-2-klein-4b-fp8.safetensors",
      weight_dtype: "default",
    }),
    "2": node("CLIPLoader", {
      clip_name: "qwen_3_4b.safetensors",
      type: "flux2",
      device: "default",
    }),
    "3": node("VAELoader", { vae_name: "flux2-vae.safetensors" }),
    "4": node("CLIPTextEncode", { text, clip: ["2", 0] }),
    "5": node("ConditioningZeroOut", { conditioning: ["4", 0] }),
    "6": node("EmptyFlux2LatentImage", { ...dimensions, batch_size: 1 }),
    "7": node("Flux2Scheduler", { ...dimensions, steps: 4 }),
    "8": node("KSamplerSelect", { sampler_name: "euler" }),
    "9": node("RandomNoise", { noise_seed }),
    "10": node("CFGGuider", {
      model: ["1", 0],
      cfg: 1,
      positive: [reference ? "16" : "4", 0],
      negative: [reference ? "17" : "5", 0],
    }),
    "11": node("SamplerCustomAdvanced", {
      noise: ["9", 0],
      guider: ["10", 0],
      sampler: ["8", 0],
      sigmas: ["7", 0],
      latent_image: ["6", 0],
    }),
    "12": node("VAEDecode", { samples: ["11", 0], vae: ["3", 0] }),
    "13": node("SaveImage", { images: ["12", 0], filename_prefix: id }),
    ...(reference && {
      "14": node("LoadImage", { image: `${id}.png` }),
      "15": node("VAEEncode", { pixels: ["14", 0], vae: ["3", 0] }),
      "16": node("ReferenceLatent", {
        conditioning: ["4", 0],
        latent: ["15", 0],
      }),
      "17": node("ReferenceLatent", {
        conditioning: ["5", 0],
        latent: ["15", 0],
      }),
    }),
  };
  return {
    workflow,
    ...(reference && {
      images: [{ name: `${id}.png`, image: reference.toString("base64") }],
    }),
  };
}
