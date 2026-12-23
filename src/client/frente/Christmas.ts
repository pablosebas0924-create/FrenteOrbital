/**
 * Frente Orbital — the Christmas edition (1 December to 6 January, Three
 * Kings' Day). The inline script at the top of <body> in index.html checks the
 * date and the player's setting before the first paint; everything else asks
 * the page, so there is one place that decides. Looks only: nothing here
 * reaches the simulation.
 */
export const CHRISTMAS_CLASS = "christmas-theme";
/** On <body> while a game is on a world without snow (the Moon, Mars). */
export const NO_SNOW_CLASS = "fo-no-snow";

/** Whether the date is right, whatever the player's setting. */
export function isChristmasSeason(): boolean {
  return document.body.dataset.christmasSeason !== undefined;
}

/** Whether the Christmas edition is showing. */
export function christmasOn(): boolean {
  return document.body.classList.contains(CHRISTMAS_CLASS);
}

export function applyChristmas(wanted: boolean): void {
  document.body.classList.toggle(
    CHRISTMAS_CLASS,
    wanted && isChristmasSeason(),
  );
}

/** Call back when <body>'s classes change; returns how to stop. */
export function onBodyClassChange(callback: () => void): () => void {
  const observer = new MutationObserver(callback);
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
}
