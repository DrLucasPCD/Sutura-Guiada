import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const piper = resolve(root, ".venv/bin/piper");
const model = resolve(root, ".tts-model/model.onnx");
const config = resolve(root, ".tts-model/model.onnx.json");
const phrases = JSON.parse(
  readFileSync(resolve(root, "src/lib/voicePhrases.json"), "utf8"),
);
const outputDirectory = resolve(root, "public/audio");

if (![piper, model, config].every(existsSync)) {
  throw new Error(
    "Piper ou o modelo não foi encontrado. Consulte docs/VOICE_ASSETS.md.",
  );
}

mkdirSync(outputDirectory, { recursive: true });
for (const [id, phrase] of Object.entries(phrases)) {
  const result = spawnSync(
    piper,
    [
      "-m",
      model,
      "-c",
      config,
      "-f",
      resolve(outputDirectory, `${id}.wav`),
      "--length-scale",
      "1.08",
      "--sentence-silence",
      "0.15",
    ],
    { input: phrase, encoding: "utf8", stdio: ["pipe", "inherit", "inherit"] },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}
