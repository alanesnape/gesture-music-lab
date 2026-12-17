// Fullscreen follows the mounted station, including a pending native request.
export function bindFullscreen(station, signal) {
  const toggle = station.querySelector("#fullscreenToggle");
  const label = toggle.querySelector("span");
  const root = document.documentElement;
  const nativeElement = () => document.fullscreenElement || document.webkitFullscreenElement;
  const advanced = station.querySelector("#advancedControls");
  let restoreAdvanced = false;
  let overlay = false;
  let background = [];
  let entryScroll = { left: 0, top: 0 };

  function syncMode() {
    const active = overlay || nativeElement() === station;
    const wasActive = station.classList.contains("is-performing");
    if (active && !wasActive) {
      restoreAdvanced = advanced.open;
      advanced.open = false;
    } else if (!active && wasActive) {
      advanced.open = restoreAdvanced;
    }
    station.classList.toggle("is-performing", active);
    toggle.setAttribute("aria-pressed", String(active));
    label.textContent = active ? "Exit Fullscreen" : "Fullscreen";
    if (wasActive && !active) {
      toggle.focus({ preventScroll: true });
      window.scrollTo(entryScroll);
      // Some browsers finish restoring the document viewport after fullscreenchange.
      requestAnimationFrame(() => {
        if (!signal.aborted && !overlay && !nativeElement()) window.scrollTo(entryScroll);
      });
    }
  }

  function setOverlay(active) {
    // Some mobile browsers can fullscreen a video, but cannot fullscreen its controls.
    overlay = active;
    root.classList.toggle("performance-overlay", active);
    if (active) {
      for (let node = station; node !== document.body; node = node.parentElement) {
        for (const sibling of node.parentElement.children) {
          if (sibling !== node && !sibling.inert) {
            sibling.inert = true;
            background.push(sibling);
          }
        }
      }
      toggle.focus({ preventScroll: true });
    } else {
      for (const element of background) element.inert = false;
      background = [];
    }
    syncMode();
  }

  async function exitPerformance() {
    if (overlay) {
      setOverlay(false);
    } else if (nativeElement() === station) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      try {
        await exit.call(document);
      } catch (error) {
        // The browser can also process Escape itself while the request is pending.
        if (nativeElement() === station) console.warn("Fullscreen exit was interrupted.", error);
      }
      syncMode();
    }
  }

  toggle.addEventListener("click", async () => {
    if (overlay || nativeElement() === station) {
      await exitPerformance();
      return;
    }
    entryScroll = { left: window.scrollX, top: window.scrollY, behavior: "instant" };
    const request = station.requestFullscreen || station.webkitRequestFullscreen;
    const enabled = document.fullscreenEnabled ?? document.webkitFullscreenEnabled;
    if (request && enabled !== false) {
      try {
        await request.call(station);
        if (signal.aborted) return exitPerformance();
        syncMode();
        return;
      } catch {
        // A denied element-fullscreen request can still use the browser viewport.
      }
    }
    if (!signal.aborted && !overlay) setOverlay(true);
  }, {signal});
  // Older WebKit implementations signal a refused request with an event only.
  station.addEventListener("webkitfullscreenerror", () => {
    if (!signal.aborted && !overlay && !nativeElement()) setOverlay(true);
  }, {signal});
  document.addEventListener("fullscreenchange", syncMode, {signal});
  document.addEventListener("webkitfullscreenchange", syncMode, {signal});
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented && (overlay || nativeElement() === station)) {
      event.preventDefault();
      void exitPerformance();
    }
  }, {signal});
  signal.addEventListener("abort", exitPerformance, {once:true});
}
