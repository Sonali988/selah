import { contextBridge } from "electron";

const apiArg = process.argv.find((a) => a.startsWith("--selah-api="));

contextBridge.exposeInMainWorld("sermonAssistant", {
  platform: process.platform,
  versions: {
    node: process.versions.node,
    electron: process.versions.electron,
  },
  apiBase: apiArg ? apiArg.slice("--selah-api=".length) : undefined,
});
