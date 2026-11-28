/** Carbon 아이콘. */
import { toSVG } from "@carbon/icon-helpers";
import add from "@carbon/icons/es/add/16.js";
import caretUp from "@carbon/icons/es/caret--up/16.js";
import centerToFit from "@carbon/icons/es/center-to-fit/16.js";
import checkmark from "@carbon/icons/es/checkmark--filled/16.js";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import close from "@carbon/icons/es/close/16.js";
import error from "@carbon/icons/es/error--filled/20.js";
import fire from "@carbon/icons/es/fire/16.js";
import flag from "@carbon/icons/es/flag--filled/16.js";
import folder from "@carbon/icons/es/folder/16.js";
import information from "@carbon/icons/es/information--filled/20.js";
import pause from "@carbon/icons/es/pause--filled/16.js";
import play from "@carbon/icons/es/play--filled/16.js";
import skipBack from "@carbon/icons/es/skip--back--filled/16.js";
import skipForward from "@carbon/icons/es/skip--forward--filled/16.js";
import warning from "@carbon/icons/es/warning--alt--filled/20.js";

const ICONS = {
  add,
  caretUp,
  centerToFit,
  checkmark,
  chevronDown,
  close,
  error,
  fire,
  flag,
  folder,
  information,
  pause,
  play,
  skipBack,
  skipForward,
  warning,
};

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, className = ""): SVGElement {
  const node = toSVG(ICONS[name]);
  node.setAttribute("aria-hidden", "true");
  if (className) node.setAttribute("class", className);
  return node;
}

/** HTML 의 `data-icon` 자리에 아이콘을 넣는다. */
export function mountIcons(root: ParentNode) {
  for (const slot of root.querySelectorAll<HTMLElement>("[data-icon]")) {
    const name = slot.dataset.icon as IconName;
    slot.replaceWith(icon(name, slot.className));
  }
}
