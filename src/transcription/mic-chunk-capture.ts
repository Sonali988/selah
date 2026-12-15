import { ROOM_MIC_CHUNK_MS } from "@/transcription/whisper-config";

/** Fraction of 100 ms frames that were louder than room noise during a clip. */
export type ChunkInfo = { voicedRatio: number };

/**
 * Capture laptop mic audio as standalone clips. The recorder restarts for every clip so each
 * file has its own container header (timeslice chunks after the first cannot be decoded alone).
 */
export class MicChunkCapture {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private meterTimer: ReturnType<typeof setInterval> | null = null;
  private clipTimer: ReturnType<typeof setTimeout> | null = null;
  private active = false;
  private frames = 0;
  private voicedFrames = 0;
  private quietRun = 0;
  private clipStartedAt = 0;
  /** When set, a clip ends at the first pause after this many ms instead of at the full length. */
  private pauseAfterMs: number | null = null;

  async start(
    onChunk: (file: File, info: ChunkInfo) => void | Promise<void>,
    chunkMs = ROOM_MIC_CHUNK_MS,
    options: { pauseAfterMs?: number } = {}
  ): Promise<void> {
    this.pauseAfterMs = options.pauseAfterMs ?? null;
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
    this.stream = stream;
    this.active = true;
    this.startMeter(stream);

    const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";

    const recordClip = () => {
      if (!this.active || !this.stream) return;
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const parts: Blob[] = [];
      this.frames = 0;
      this.voicedFrames = 0;
      this.quietRun = 0;
      this.clipStartedAt = Date.now();

      recorder.ondataavailable = (event) => {
        if (event.data.size) parts.push(event.data);
      };
      recorder.onstop = () => {
        const info = { voicedRatio: this.frames ? this.voicedFrames / this.frames : 1 };
        recordClip();
        const blob = new Blob(parts, { type: parts[0]?.type || mimeType || "audio/webm" });
        if (blob.size < 400) return;
        void onChunk(new File([blob], `room-chunk-${Date.now()}.webm`, { type: blob.type }), info);
      };

      recorder.start();
      this.recorder = recorder;
      this.clipTimer = setTimeout(() => {
        if (recorder.state !== "inactive") recorder.stop();
      }, chunkMs);
    };

    recordClip();
  }

  private startMeter(stream: MediaStream): void {
    try {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let noiseFloor = 0.004;
      this.audioContext = ctx;
      this.meterTimer = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const s of samples) sum += s * s;
        const rms = Math.sqrt(sum / samples.length);
        // Track room noise slowly so a fan or AC does not count as speech.
        noiseFloor = rms < noiseFloor ? rms : noiseFloor * 0.995 + rms * 0.005;
        this.frames += 1;
        if (rms > Math.max(0.01, noiseFloor * 2.5)) {
          this.voicedFrames += 1;
          this.quietRun = 0;
        } else {
          this.quietRun += 1;
        }
        // End the clip at a breath (≥ 0.4 s quiet) once it is long enough, so lines arrive sooner.
        const recorder = this.recorder;
        if (
          this.pauseAfterMs != null &&
          recorder?.state === "recording" &&
          this.voicedFrames > 0 &&
          this.quietRun >= 4 &&
          Date.now() - this.clipStartedAt >= this.pauseAfterMs
        ) {
          if (this.clipTimer) clearTimeout(this.clipTimer);
          recorder.stop();
        }
      }, 100);
    } catch {
      this.audioContext = null;
    }
  }

  stop(): void {
    this.active = false;
    if (this.clipTimer) clearTimeout(this.clipTimer);
    this.clipTimer = null;
    if (this.recorder && this.recorder.state !== "inactive") {
      try {
        this.recorder.stop();
      } catch {
        // ignore
      }
    }
    this.recorder = null;
    if (this.meterTimer) clearInterval(this.meterTimer);
    this.meterTimer = null;
    void this.audioContext?.close().catch(() => undefined);
    this.audioContext = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  isActive(): boolean {
    return this.active;
  }
}

let shared: MicChunkCapture | null = null;

export function getMicChunkCapture(): MicChunkCapture {
  if (!shared) shared = new MicChunkCapture();
  return shared;
}
