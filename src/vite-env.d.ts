/// <reference types="vite/client" />

interface Window {
  sermonAssistant?: {
    platform: string;
    versions: { node: string; electron: string };
  };
  SpeechRecognition?: new () => SpeechRecognition;
  webkitSpeechRecognition?: new () => SpeechRecognition;
}