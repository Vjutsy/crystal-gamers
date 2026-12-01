import { tr } from "./i18n.ts";

const $ = (id: string) => document.getElementById(id) as HTMLElement;

/**
 * Esc menu (SPEC-0008): resume, the controls, sound and quality, back to the lobby. Solo play
 * stops while it is open; online the game goes on and the others see that we are away.
 */
export class PauseMenu {
  private isOpen = false;

  constructor(
    online: boolean,
    private readonly onChange: (open: boolean) => void,
    private readonly canOpen: () => boolean,
  ) {
    $("pause-title").textContent = tr.pause.title;
    $("pause-note").textContent = online ? tr.pause.onlineNote : tr.pause.soloNote;
    const keys = $("pause-keys");
    for (const [key, what] of tr.pause.keys) {
      const row = document.createElement("tr");
      for (const text of [key, what]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        row.appendChild(cell);
      }
      keys.appendChild(row);
    }
    const resume = $("pause-resume");
    resume.textContent = tr.pause.resume;
    resume.addEventListener("click", () => this.set(false));
    const settings = $("pause-settings");
    settings.textContent = tr.pause.settings;
    settings.addEventListener("click", () => {
      const panel = $("audio-panel");
      panel.hidden = !panel.hidden;
    });
    const lobby = $("pause-lobby");
    lobby.textContent = tr.pause.lobby;
    lobby.addEventListener("click", () => {
      const url = new URL(location.href);
      url.searchParams.delete("room");
      location.href = url.toString();
    });
    window.addEventListener("keydown", (e) => {
      if (e.code !== "Escape" || e.repeat || e.target instanceof HTMLInputElement) return;
      e.preventDefault();
      if (this.isOpen) this.set(false);
      else if (this.canOpen()) this.set(true);
    });
  }

  get open() {
    return this.isOpen;
  }

  set(open: boolean) {
    if (open === this.isOpen) return;
    this.isOpen = open;
    $("pause").hidden = !open;
    if (!open) {
      $("audio-panel").hidden = true;
      (document.getElementById("game") as HTMLCanvasElement).focus();
    }
    this.onChange(open);
  }
}
