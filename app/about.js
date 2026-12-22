// The About page's one living part: how things stand offline in this browser,
// and installing. Its words are the about-template in index.html.

import { el, icon } from "./ui.js";
import { installOffer, install, onOfflineChange, offlineSummary, installed, hasApp } from "./offline.js";
import { howToInstall } from "./install.js";
import { words } from "./pages.js";

export function aboutPage() {
  const page = words("about");
  const slot = page.querySelector(".offline-slot");
  const button = page.querySelector(".install-button");
  button.prepend(icon("install"));
  button.addEventListener("click", () => install());
  function show() {
    const offer = installOffer() && !hasApp();
    button.hidden = !offer;
    slot.replaceChildren(el("p", { class: "offline-state" }, offlineSummary()),
      el("p", {}, installed() ? "You're using dewcode as an installed app."
        : hasApp() ? "dewcode is installed on this computer: open it from your apps to work in a window of its own."
          : offer ? "To install it, press the button."
            : howToInstall().can ? `To install: ${howToInstall().steps}` : howToInstall().steps));
  }
  const stop = onOfflineChange(() => { if (slot.isConnected) show(); else stop(); });
  show();
  return page;
}
