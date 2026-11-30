#!/usr/bin/env node
/**
 * Download Xenova Whisper ONNX model into public/models for offline browser transcription.
 * Default: whisper-base.en (better accuracy). Override: WHISPER_BROWSER_MODEL=whisper-tiny.en
 *
 * Run once on good internet: npm run cache:whisper-model
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

const modelShort = process.env.WHISPER_BROWSER_MODEL ?? "whisper-base.en";
const repoId = `Xenova/${modelShort}`;
const outDir = path.join(root, "public", "models", "Xenova", modelShort);

const HOSTS = ["https://huggingface.co", "https://hf-mirror.com"];

const FILES = [
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "preprocessor_config.json",
  "generation_config.json",
  "onnx/encoder_model_quantized.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
  "onnx/decoder_with_past_model_quantized.onnx",
];

async function download(host, relPath, dest) {
  const url = `${host}/${repoId}/resolve/main/${relPath}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.slice(0, 15).toString().includes("<!DOCTYPE") || buf.slice(0, 5).toString() === "<html") {
    throw new Error(`Got HTML instead of model file: ${url}`);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
  console.log("ok", relPath, `(${(buf.length / 1024).toFixed(1)} KB)`);
}

async function main() {
  console.log(`Caching ${repoId} (~150MB for base, ~70MB for tiny)…\n`);
  fs.mkdirSync(outDir, { recursive: true });
  let host = null;
  for (const h of HOSTS) {
    try {
      await download(h, "config.json", path.join(outDir, "config.json"));
      host = h;
      console.log("Using host:", host);
      break;
    } catch (e) {
      console.warn("Skip host", h, e.message);
    }
  }
  if (!host) {
    console.error("Could not reach Hugging Face or hf-mirror. Try another network.");
    process.exit(1);
  }

  for (const rel of FILES) {
    if (rel === "config.json") continue;
    await download(host, rel, path.join(outDir, rel));
  }

  console.log(`\nModel cached at public/models/Xenova/${modelShort}`);
  console.log("Restart npm run dev — Listen/Upload use local files.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});