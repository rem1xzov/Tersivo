const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("call", (op, a) =>
  ipcRenderer.invoke("call", op, a),
);
