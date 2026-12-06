import { SYSTEM_PATH } from "../foundry/constants.js";
import { ACTOR_ITEM_TEMPLATES, SeptarisActorSheet } from "./actor-sheet.js";

export class SeptarisNPCSheet extends SeptarisActorSheet {
  static PARTS = {
    form: {
      template: `${SYSTEM_PATH}/templates/actors/npc-sheet.hbs`,

      templates: ACTOR_ITEM_TEMPLATES,

      scrollable: [".sheet-body"],
    },
  };
}
