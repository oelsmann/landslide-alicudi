const canvas = document.querySelector("#view");
const status = document.querySelector("#status");
const loadStage = document.querySelector("#load-stage");
const loadPercent = document.querySelector("#load-percent");
const loadProgress = document.querySelector("#load-progress");
const about = document.querySelector(".about");
const panControls = document.querySelector(".camera-pan");
const locationMap = document.querySelector("#location-map");
const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

about.addEventListener("toggle", () => {
  if (about.open && !locationMap.hasAttribute("src")) {
    locationMap.src = locationMap.dataset.src;
  }
});

function startingView() {
  const target = [8, -15, 4];
  const azimuth = 100 * Math.PI / 180;
  const radius = 56;
  return [
    target[0] + radius * Math.sin(azimuth),
    32,
    target[2] + radius * Math.cos(azimuth),
    ...target,
  ];
}

async function downloadScene() {
  const response = await fetch("./assets/alicudi.spz");
  if (!response.ok) throw new Error(`SPZ request returned HTTP ${response.status}.`);
  const size = Number(response.headers.get("Content-Length"));
  const encoding = response.headers.get("Content-Encoding");
  if (!response.body || !Number.isSafeInteger(size) || size <= 0 || (encoding && encoding !== "identity")) {
    return new Uint8Array(await response.arrayBuffer());
  }

  const bytes = new Uint8Array(size);
  const reader = response.body.getReader();
  loadProgress.max = size;
  loadProgress.value = 0;
  loadPercent.textContent = "0%";
  loadPercent.hidden = false;
  let received = 0;
  try {
    while (received < size) {
      const { done, value } = await reader.read();
      if (done) throw new Error("The Atlas model download was incomplete.");
      bytes.set(value, received);
      received += value.byteLength;
      loadProgress.value = received;
      loadPercent.textContent = `${Math.floor(100 * received / size)}%`;
    }
    return bytes;
  } finally {
    reader.releaseLock();
  }
}

async function loadScene() {
  try {
    const [bytes] = await Promise.all([
      downloadScene(),
      import("./assets/atlas-viewer.bundle.js?v=3"),
    ]);
    loadStage.textContent = "Preparing 3D scene…";
    loadPercent.hidden = true;
    loadProgress.removeAttribute("value");
    const arrows = document.querySelectorAll("[data-pan]");
    const reset = document.querySelector("#reset-view");
    const viewer = await window.createAtlasViewer(canvas, bytes, startingView(), {
      fullscreen: true,
      initialPan: directions.ArrowUp,
      flyIn: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? undefined
        : { distanceScale: 2.3, durationMs: 2800 },
      onFirstFrame: () => {
        status.hidden = true;
        about.hidden = false;
        panControls.hidden = false;
        for (const button of arrows) button.disabled = false;
        reset.disabled = false;
      },
    });

    for (const button of arrows) {
      button.addEventListener("click", () => viewer.pan(...directions[button.dataset.pan]));
    }
    reset.addEventListener("click", () => viewer.reset());
    canvas.addEventListener("keydown", event => {
      if (event.key === "Home") {
        viewer.reset();
      } else if (Object.hasOwn(directions, event.key)) {
        viewer.pan(...directions[event.key]);
      } else {
        return;
      }
      event.preventDefault();
    });
  } catch (error) {
    console.error(error);
    loadStage.textContent = "Couldn’t load the 3D scene. Refresh the page to try again.";
    loadProgress.hidden = loadPercent.hidden = true;
  }
}

void loadScene();
