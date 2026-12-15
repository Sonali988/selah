/// <reference types="vite/client" />

interface Window {
  sermonAssistant?: {
    platform: string;
    versions: { node: string; electron: string };
    /** Set by the installed app, which runs its API on a free port. */
    apiBase?: string;
  };
  SpeechRecognition?: new () => SpeechRecognition;
  webkitSpeechRecognition?: new () => SpeechRecognition;
}