import { checkWav, maxWav } from "./wav";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { props3d } from "./character3d";
import { keyForAsset } from "./asset-registry";
import { worldAsset } from "./world-assets";
const dim = z.number().positive().max(10000);
// Optional, *declared* metadata in a project's model or glTF asset.extras.tersivo.
// Ignore unrecognised glTF extras, but reject malformed opted-in metadata.
const assetMetadata = z
  .object({
    tags: z.array(z.string().trim().min(1).max(28)).max(8).optional(),
    size: z.tuple([dim, dim, dim]).optional(),
    placement: z.enum(["ground", "asset-origin"]).optional(),
    collider: props3d.collider3d,
  })
  .strict();
const media = z.object({
  name: z.string().max(255),
  type: z.enum(["Model", "Texture"]),
  metadata: assetMetadata.optional(),
  data: z
    .string()
    .max(100000000)
    .regex(
      /^data:(model\/gltf(-binary|[+]json)|image\/(png|jpeg));base64,[A-Za-z0-9+/=]+$/,
    ),
});
const sound = z
  .object({
    name: z.string().max(255),
    type: z.literal("Audio"),
    data: z
      .string()
      .max(32 + 4 * Math.ceil(maxWav / 3))
      .regex(/^data:audio\/wav;base64,[A-Za-z0-9+/]+={0,2}$/),
  })
  .superRefine((a, ctx) => {
    try {
      const body = a.data.slice("data:audio/wav;base64,".length);
      const bytes = Buffer.from(body, "base64");
      if (bytes.toString("base64") !== body) throw Error();
      checkWav(bytes);
    } catch {
      ctx.addIssue({ code: "custom", message: "Invalid PCM WAV" });
    }
  });
export const library = z
  .record(z.string().uuid(), z.union([media, sound]))
  .superRefine((assets, ctx) => {
    // A reserved catalog ID may not silently supply geometry for a different
    // subject. Verify when reading a library, not on each provider context query.
    for (const [id, a] of Object.entries(assets))
      if (
        keyForAsset(id) &&
        (a.type !== "Model" || worldAsset(id).data !== a.data)
      )
        ctx.addIssue({
          code: "custom",
          path: [id],
          message: "Reserved catalog ID does not match the bundled model.",
        });
  });
function read(f) {
  if (fs.statSync(f).size > 48 * 1024 * 1024)
    throw Error("Maximum file size is 48 MiB");
  return fs.readFileSync(f);
}
export function loadAsset(f, type) {
  const ext = path.extname(f).toLowerCase();
  if (type === "Audio") {
    if (ext !== ".wav" || fs.statSync(f).size > maxWav)
      throw Error("Use a PCM WAV up to 4 MiB and 120 seconds");
    const bytes = fs.readFileSync(f);
    checkWav(bytes);
    return {
      name: path.basename(f),
      data: "data:audio/wav;base64," + bytes.toString("base64"),
      type,
    };
  }
  if (
    !(
      type === "Model" ? [".glb", ".gltf"] : [".png", ".jpg", ".jpeg"]
    ).includes(ext)
  )
    throw Error("Unsupported file type");
  let bytes = read(f);
  let metadata: z.infer<typeof assetMetadata> | undefined;
  const mime =
    ext === ".png"
      ? "image/png"
      : type === "Texture"
        ? "image/jpeg"
        : ext === ".glb"
          ? "model/gltf-binary"
          : "model/gltf+json";
  if (ext === ".gltf") {
    const json = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
    const declared = json.asset?.extras?.tersivo;
    if (declared !== undefined) metadata = assetMetadata.parse(declared);
    const dir = fs.realpathSync(path.dirname(f));
    let total = bytes.length;
    for (const ref of [...(json.buffers || []), ...(json.images || [])]) {
      if (!ref.uri || ref.uri.startsWith("data:")) continue;
      const local = decodeURIComponent(ref.uri);
      if (
        /[:\\]/.test(local) ||
        path.isAbsolute(local) ||
        local.split("/").includes("..") ||
        !/[.](bin|png|jpe?g)$/i.test(local)
      )
        throw Error(
          "Only local BIN, PNG and JPEG sidecars under the model folder are supported",
        );
      const file = fs.realpathSync(path.resolve(dir, local));
      if (!file.startsWith(dir + path.sep))
        throw Error("External sidecar rejected");
      const data = read(file);
      total += data.length;
      if (total > 48 * 1024 * 1024) throw Error("Model exceeds 48 MiB");
      const mime = /\.bin$/i.test(file)
        ? "application/octet-stream"
        : /\.png$/i.test(file)
          ? "image/png"
          : "image/jpeg";
      ref.uri = "data:" + mime + ";base64," + data.toString("base64");
    }
    bytes = Buffer.from(JSON.stringify(json));
  }
  return {
    name: path.basename(f),
    data: "data:" + mime + ";base64," + bytes.toString("base64"),
    type,
    ...(metadata ? { metadata } : {}),
  };
}
