const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("call", (op, a) =>
  ipcRenderer.invoke("call", op, a),
);

// Fixed, main-to-renderer navigation event. Don't expose ipcRenderer, event
// objects, dynamic event names or native menu mutation to page code.
contextBridge.exposeInMainWorld("onEditorPreferences", (callback) => {
  if (typeof callback !== "function") return;
  const handler = () => callback();
  ipcRenderer.on("editor:preferences", handler);
  return () => ipcRenderer.removeListener("editor:preferences", handler);
});
