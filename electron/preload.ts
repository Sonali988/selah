import { contextBridge } from "electron";

contextBridge.exposeInMainWorld("sermonAssistant", {
  platform: process.platform,
  versions: {
    node: process.versions.node,
    electron: process.versions.electron,
  },
});