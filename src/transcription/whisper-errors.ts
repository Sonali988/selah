export function humanizeWhisperLoadError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (
    msg.includes("<!DOCTYPE") ||
    msg.includes("Unexpected token '<'") ||
    msg.toLowerCase().includes("is not valid json")
  ) {
    return (
      "Speech model download failed — the network returned a login or block page instead of the model. " +
      "At home, run: npm run cache:whisper-model — then restart the app (uses local files, no Hugging Face in church). " +
      "Or use reliable Wi‑Fi once, then try Listen again."
    );
  }
  if (msg.toLowerCase().includes("failed to fetch") || msg.toLowerCase().includes("networkerror")) {
    return "No network for speech model download. Connect to Wi‑Fi, then try again.";
  }
  return msg;
}