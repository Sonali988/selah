import { ROOM_MIC_CHUNK_MS } from "@/transcription/whisper-config";

/** Capture laptop mic audio in short chunks for browser Whisper (no Python). */

export class MicChunkCapture {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;

  async start(onChunk: (file: File) => void | Promise<void>, chunkMs = ROOM_MIC_CHUNK_MS): Promise<void> {
    this.stop();

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone capture is not available in this window.");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: true,
      },
      video: false,
    });

    const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";

    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);

    recorder.ondataavailable = (event) => {
      if (event.data.size < 400) return;
      const type = event.data.type || mimeType || "audio/webm";
      const file = new File([event.data], `room-chunk-${Date.now()}.webm`, { type });
      void onChunk(file);
    };

    recorder.start(chunkMs);
    this.recorder = recorder;
    this.stream = stream;
  }

  stop(): void {
    if (this.recorder && this.recorder.state !== "inactive") {
      try {
        this.recorder.stop();
      } catch {
        // ignore
      }
    }
    this.recorder = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  isActive(): boolean {
    return this.recorder !== null && this.recorder.state === "recording";
  }
}

let shared: MicChunkCapture | null = null;

export function getMicChunkCapture(): MicChunkCapture {
  if (!shared) shared = new MicChunkCapture();
  return shared;
}