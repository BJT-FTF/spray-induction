import { today } from "./model.mjs";

export function signaturePad(canvas, initial, onChange) {
  const context = canvas.getContext("2d");
  let stored = initial;
  let pointer;
  let previous;
  let loading = false;
  let revision = 0;
  let pendingResize = false;

  function resize() {
    if (pointer !== undefined) {
      pendingResize = true;
      return;
    }
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (pixelWidth === canvas.width && pixelHeight === canvas.height && !pendingResize) return;
    pendingResize = false;
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = context.fillStyle = "#152c21";
    const currentRevision = ++revision;
    loading = Boolean(stored?.png);
    if (!loading) return;
    const image = new Image();
    image.onload = () => {
      if (currentRevision !== revision) return;
      const scale = Math.min(width / image.width, height / image.height);
      const drawnWidth = image.width * scale;
      const drawnHeight = image.height * scale;
      context.drawImage(image, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight);
      loading = false;
    };
    image.onerror = () => {
      if (currentRevision === revision) loading = false;
    };
    image.src = stored.png;
  }

  function point(event) {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: event.clientX - bounds.left - canvas.clientLeft,
      y: event.clientY - bounds.top - canvas.clientTop,
      width: event.pointerType === "pen" ? 1.1 + Math.max(0.05, event.pressure) * 4 : 2.8,
    };
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (pointer !== undefined || event.button !== 0 || loading) return;
    event.preventDefault();
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    previous = point(event);
    context.beginPath();
    context.arc(previous.x, previous.y, previous.width / 2, 0, Math.PI * 2);
    context.fill();
  });

  function paint(event) {
    const next = point(event);
    context.beginPath();
    context.moveTo(previous.x, previous.y);
    context.lineTo(next.x, next.y);
    context.lineWidth = (previous.width + next.width) / 2;
    context.stroke();
    previous = next;
  }

  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointer) return;
    const events = event.getCoalescedEvents?.();
    for (const sample of events?.length ? events : [event]) paint(sample);
  });

  function finish(event) {
    if (event.pointerId !== pointer) return;
    if (event.type === "pointerup") paint(event);
    pointer = undefined;
    stored = { png: canvas.toDataURL("image/png"), date: today() };
    onChange(stored);
    if (pendingResize) resize();
  }

  canvas.addEventListener("pointerup", finish);
  canvas.addEventListener("pointercancel", finish);
  canvas.addEventListener("lostpointercapture", finish);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  pendingResize = true;
  resize();

  return {
    clear() {
      pointer = undefined;
      revision++;
      stored = null;
      loading = false;
      context.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    },
    disconnect() { observer.disconnect(); },
  };
}
