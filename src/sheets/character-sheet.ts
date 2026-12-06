import { SYSTEM_PATH } from "../foundry/constants.js";
import { ACTOR_ITEM_TEMPLATES, SeptarisActorSheet } from "./actor-sheet.js";

export class SeptarisCharacterSheet extends SeptarisActorSheet {
  static override TABS = {
    primary: {
      ...SeptarisActorSheet.TABS.primary,

      tabs: [
        ...SeptarisActorSheet.TABS.primary.tabs,
        {
          id: "notes",
          label: "SEPTARIS.Inventory.Tab.Notes",
        },
      ],
    },
  };

  static PARTS = {
    form: {
      template: `${SYSTEM_PATH}/templates/actors/character-sheet.hbs`,

      templates: ACTOR_ITEM_TEMPLATES,

      scrollable: [".sheet-body"],
    },
  };
}
