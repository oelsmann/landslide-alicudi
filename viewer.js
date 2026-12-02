const canvas = document.querySelector("#view");
const status = document.querySelector("#status");
const loadStage = document.querySelector("#load-stage");
const loadProgress = document.querySelector("#load-progress");
const loadDetails = document.querySelector(".loading-details");
const loadEta = document.querySelector("#load-eta");
const loadBytes = document.querySelector("#load-bytes");
const loadSlow = document.querySelector("#load-slow");
const loadSlowLocal = document.querySelector("#load-slow-local");
const about = document.querySelector(".about");
const panControls = document.querySelector(".camera-pan");
const locationMap = document.querySelector("#location-map");
const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const slowStages = ["Simulating an earthquake…", "Shaking an island…", "Staging a virtual rockfall…"];
const slowNotes = {
  de: "Langsame Verbindung. Bist du auf einer Insel?",
  es: "Conexión lenta. ¿Estás en una isla?",
  fr: "Connexion lente. Tu es sur une île ?",
  it: "Connessione lenta. Sei su un’isola?",
  nl: "Trage verbinding. Zit je op een eiland?",
  pt: "Conexão lenta. Você está em uma ilha?",
};
const numberFormat = new Intl.NumberFormat(navigator.language, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const language = navigator.language.split("-")[0];
if (Object.hasOwn(slowNotes, language)) {
  loadSlowLocal.textContent = slowNotes[language];
  loadSlowLocal.lang = language;
  loadSlowLocal.hidden = false;
}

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

function showDownloadProgress(received, total) {
  const downloaded = numberFormat.format(received / 1_000_000);
  if (total) {
    const fraction = received / total;
    loadProgress.style.setProperty("--download-progress", `${fraction}turn`);
    loadProgress.setAttribute("aria-valuenow", Math.floor(fraction * 100));
    loadBytes.textContent = `${downloaded} of ${numberFormat.format(total / 1_000_000)} MB`;
  } else {
    loadBytes.textContent = `${downloaded} MB downloaded`;
  }
}

function showDownloadComplete(size) {
  showDownloadProgress(size, size);
  loadEta.textContent = "Download complete";
  loadSlow.hidden = true;
  loadStage.textContent = "Preparing 3D scene…";
}

async function downloadScene(signal) {
  const response = await fetch("./assets/alicudi.spz", { signal });
  if (!response.ok) throw new Error(`SPZ request returned HTTP ${response.status}.`);
  const size = Number(response.headers.get("Content-Length"));
  const encoding = response.headers.get("Content-Encoding");
  const total = Number.isSafeInteger(size) && size > 0 && (!encoding || encoding === "identity") ? size : 0;
  showDownloadProgress(0, total);
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    showDownloadComplete(bytes.byteLength);
    return bytes;
  }

  let bytes = total ? new Uint8Array(total) : null;
  const chunks = [];
  const reader = response.body.getReader();
  let received = 0;
  let slowSince = null;
  const speedWindowMs = 6000;
  const samples = [{ time: performance.now(), received: 0 }];
  const timer = setInterval(() => {
    const now = performance.now();
    samples.push({ time: now, received });
    while (samples.length > 1 && now - samples[1].time >= speedWindowMs) samples.shift();
    const oldest = samples[0];
    const elapsed = now - oldest.time;
    const speed = (received - oldest.received) * 1000 / elapsed;

    showDownloadProgress(received, total);
    if (total && speed > 0 && elapsed >= 1500) {
      const seconds = Math.ceil((total - received) / speed);
      const remaining = seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
      loadEta.textContent = `About ${remaining} left`;
    } else {
      loadEta.textContent = total ? "Estimating time remaining…" : "Time estimate unavailable";
    }

    const slow = elapsed >= speedWindowMs && speed < 1_000_000;
    slowSince = slow ? (slowSince ?? now) : null;
    const stage = slowSince === null ? "Downloading 3D model…"
      : slowStages[Math.floor((now - slowSince) / 3000) % slowStages.length];
    if (loadStage.textContent !== stage) loadStage.textContent = stage;
    loadSlow.hidden = !slow;
  }, 500);

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (bytes) bytes.set(value, received);
      else chunks.push(value);
      received += value.byteLength;
    }
    if (!received || (total && received !== total)) throw new Error("The Atlas model download was incomplete.");
    if (!bytes) {
      bytes = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
    }
    showDownloadComplete(received);
    return bytes;
  } finally {
    clearInterval(timer);
    reader.releaseLock();
  }
}

async function loadScene() {
  const controller = new AbortController();
  try {
    const [bytes] = await Promise.all([
      downloadScene(controller.signal),
      import("./assets/atlas-viewer.bundle.js?v=3"),
    ]);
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
    controller.abort();
    console.error(error);
    loadStage.textContent = "Couldn’t load the 3D scene. Refresh the page to try again.";
    loadProgress.hidden = loadDetails.hidden = loadSlow.hidden = true;
  }
}

void loadScene();
