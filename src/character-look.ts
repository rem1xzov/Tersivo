// Drag to look rather than taking OS pointer lock. Works with both mouse and touch;
// coalescing limits IPC to one update per rendered frame in the editor.
export function bindCharacterLook(
  canvas: HTMLElement,
  enabled: () => boolean,
  send: (yaw: number, pitch: number) => void,
) {
  let pid: number | null = null,
    x = 0,
    y = 0,
    yaw = 0,
    pitch = 0,
    raf = 0;
  const clear = () => {
    pid = null;
    yaw = pitch = 0;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (!enabled() || pid !== null || e.button !== 0) return;
    pid = e.pointerId;
    x = e.clientX;
    y = e.clientY;
    canvas.setPointerCapture(pid);
  });
  const flush = () => {
    raf = 0;
    if (enabled() && (yaw || pitch)) send(yaw, pitch);
    yaw = pitch = 0;
  };
  canvas.addEventListener("pointermove", (e) => {
    if (!enabled() || pid !== e.pointerId) return;
    yaw -= (e.clientX - x) * 0.005;
    pitch -= (e.clientY - y) * 0.005;
    x = e.clientX;
    y = e.clientY;
    if (!raf) raf = requestAnimationFrame(flush);
  });
  canvas.addEventListener("pointerup", (e) => {
    if (pid === e.pointerId) {
      if (raf) cancelAnimationFrame(raf);
      flush();
      clear();
    }
  });
  for (const event of ["pointercancel", "lostpointercapture"])
    canvas.addEventListener(event, (e) => {
      if ((e as PointerEvent).pointerId === pid) clear();
    });
  window.addEventListener("blur", clear);
}
