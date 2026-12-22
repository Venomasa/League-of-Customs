// ============================================================================
// League of Customs - Zoom and pan in the image viewer
// Click the image or turn the wheel to zoom at the pointer, drag to move.
// 1 = the whole image fits the window.
// ============================================================================

const IMAGE_ZOOM = { scale: 1, x: 0, y: 0, drag: null, dragged: false };
const IMAGE_ZOOM_CLICK = 2.5;

// Keeps the point (px, py) of the image under the pointer; px, py, x and y count from the middle of the window.
function zoomAtPoint(view, scale, px, py) {
  const k = scale / view.scale;
  return { scale, x: px - (px - view.x) * k, y: py - (py - view.y) * k };
}

// The image cannot be dragged out of the window; a side that fits stays in the middle.
function clampZoom(view, fit, stage) {
  const limit = (size, room) => Math.max(0, (size * view.scale - room) / 2);
  const keep = (v, max) => Math.max(-max, Math.min(max, v)) + 0; // no -0
  return { scale: view.scale, x: keep(view.x, limit(fit.w, stage.w)), y: keep(view.y, limit(fit.h, stage.h)) };
}

function imageZoomParts() {
  const img = document.getElementById("imageLightboxImg");
  return { img, stage: img && img.parentElement };
}

function applyImageZoom(view) {
  const { img, stage } = imageZoomParts();
  if (!img || !stage) return;
  Object.assign(IMAGE_ZOOM, clampZoom(view, { w: img.offsetWidth, h: img.offsetHeight }, { w: stage.clientWidth, h: stage.clientHeight }));
  img.style.transform = `translate(-50%, -50%) translate(${IMAGE_ZOOM.x}px, ${IMAGE_ZOOM.y}px) scale(${IMAGE_ZOOM.scale})`;
  img.classList.toggle("zoomed", IMAGE_ZOOM.scale > 1);
  const label = document.getElementById("imageLightboxZoom");
  if (label) label.textContent = Math.round(IMAGE_ZOOM.scale * 100) + "%";
}

function resetImageZoom() {
  IMAGE_ZOOM.drag = null;
  applyImageZoom({ scale: 1, x: 0, y: 0 });
}

// e: where the pointer is; the buttons and keys zoom at the middle.
function zoomImageBy(factor, e) {
  const { img, stage } = imageZoomParts();
  if (!img || !stage || !img.offsetWidth) return;
  const max = Math.max(4, (img.naturalWidth / img.offsetWidth) * 2); // up to twice its own pixels
  const scale = Math.max(1, Math.min(max, IMAGE_ZOOM.scale * factor));
  const box = stage.getBoundingClientRect();
  const px = e ? e.clientX - box.left - box.width / 2 : 0;
  const py = e ? e.clientY - box.top - box.height / 2 : 0;
  applyImageZoom(zoomAtPoint(IMAGE_ZOOM, scale, px, py));
}

function initImageZoom() {
  const { img, stage } = imageZoomParts();
  if (!img || !stage || !stage.addEventListener) return;
  stage.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoomImageBy(Math.exp(-e.deltaY * 0.002), e);
  }, { passive: false });
  img.addEventListener("dragstart", (e) => e.preventDefault());
  img.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    IMAGE_ZOOM.dragged = false;
    IMAGE_ZOOM.drag = { x: e.clientX - IMAGE_ZOOM.x, y: e.clientY - IMAGE_ZOOM.y, fromX: e.clientX, fromY: e.clientY };
    img.setPointerCapture(e.pointerId);
  });
  img.addEventListener("pointermove", (e) => {
    const d = IMAGE_ZOOM.drag;
    if (!d) return;
    if (Math.abs(e.clientX - d.fromX) + Math.abs(e.clientY - d.fromY) > 4) IMAGE_ZOOM.dragged = true;
    if (IMAGE_ZOOM.dragged && IMAGE_ZOOM.scale > 1) applyImageZoom({ scale: IMAGE_ZOOM.scale, x: e.clientX - d.x, y: e.clientY - d.y });
  });
  ["pointerup", "pointercancel"].forEach((name) => img.addEventListener(name, () => (IMAGE_ZOOM.drag = null)));
  img.addEventListener("click", (e) => {
    if (IMAGE_ZOOM.dragged) return; // the end of a drag
    if (IMAGE_ZOOM.scale > 1) resetImageZoom();
    else zoomImageBy(IMAGE_ZOOM_CLICK, e);
  });
  window.addEventListener("resize", () => applyImageZoom(IMAGE_ZOOM));
  window.addEventListener("keydown", (e) => {
    const modal = document.getElementById("imageLightboxModal");
    if (!modal || !modal.classList.contains("active")) return;
    if (e.key === "+" || e.key === "=") zoomImageBy(1.4);
    else if (e.key === "-") zoomImageBy(1 / 1.4);
    else if (e.key === "0") resetImageZoom();
  });
}

if (typeof document !== "undefined" && document.addEventListener) {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initImageZoom);
  else initImageZoom();
}
