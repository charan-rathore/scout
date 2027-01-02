/**
 * The business setup form (the shop's name and area, then two optional links), as one list that both the form and Scout's voice
 * guide read: which boxes there are, their order, their labels and the buttons' words. No DOM and no imports, so the web app and
 * the API can both use it.
 */

/** In the order they appear on screen. `input` is the field's name in the form. */
export const SETUP_BOXES = [
  { id: "agency", input: "agency", label: "Agency name", optional: false },
  { id: "name", input: "shopName", label: "Shop name and area", optional: false },
  { id: "maps", input: "maps", label: "Google Maps link", optional: true },
  { id: "website", input: "source", label: "website", optional: true },
] as const;

export type SetupBox = (typeof SETUP_BOXES)[number]["id"];

export const SETUP_ACTIONS = {
  read: "Let Scout read it",
  mine: "Yes, this is my shop",
  notMine: "Not my shop",
} as const;

/** A name shorter than this is not looked up. */
export const MIN_SHOP_NAME = 3;
