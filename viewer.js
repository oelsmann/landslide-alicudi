const canvas = document.querySelector("#view");
const status = document.querySelector("#status");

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

async function loadScene() {
  try {
    const [response] = await Promise.all([
      fetch("./assets/alicudi.spz"),
      import("./assets/atlas-viewer.bundle.js"),
    ]);
    if (!response.ok) throw new Error(`SPZ request returned HTTP ${response.status}.`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const viewer = await window.createAtlasViewer(canvas, bytes, startingView(), {
      fullscreen: true,
      onFirstFrame: () => { status.hidden = true; },
    });

    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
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
    status.textContent = "Couldn’t load the 3D scene. Refresh the page to try again.";
  }
}

void loadScene();
