import {
  AbilityActivations,
  ActionResolutions,
  ActionTypes,
  ArmorTypes,
  AttackTypes,
  Handedness,
  type ItemType,
  ItemTypes,
  WeaponTypes,
} from "../data/item/types.js";
import { SYSTEM_PATH } from "../foundry/constants.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;
const { TextEditor } = foundry.applications.ux;

type SeptarisItem = InstanceType<typeof Item.implementation>;

const TEMPLATE_PATH = `${SYSTEM_PATH}/templates/items`;

const ITEM_TEMPLATES = {
  [ItemTypes.WEAPON]: `${TEMPLATE_PATH}/weapon.hbs`,
  [ItemTypes.ARMOR]: `${TEMPLATE_PATH}/armor.hbs`,
  [ItemTypes.EQUIPMENT]: `${TEMPLATE_PATH}/equipment.hbs`,
  [ItemTypes.CONSUMABLE]: `${TEMPLATE_PATH}/consumable.hbs`,
  [ItemTypes.ABILITY]: `${TEMPLATE_PATH}/ability.hbs`,
  [ItemTypes.ACTION]: `${TEMPLATE_PATH}/action.hbs`,
} satisfies Record<ItemType, string>;

const ITEM_LABELS = {
  [ItemTypes.WEAPON]: "SEPTARIS.Sheet.Weapon",
  [ItemTypes.ARMOR]: "SEPTARIS.Sheet.Armor",
  [ItemTypes.EQUIPMENT]: "SEPTARIS.Sheet.Equipment",
  [ItemTypes.CONSUMABLE]: "SEPTARIS.Sheet.Consumable",
  [ItemTypes.ABILITY]: "SEPTARIS.Sheet.Ability",
  [ItemTypes.ACTION]: "SEPTARIS.Sheet.Action",
} satisfies Record<ItemType, string>;

const ITEM_HTML_FIELDS = {
  [ItemTypes.WEAPON]: ["description", "properties"],
  [ItemTypes.ARMOR]: ["description", "properties"],
  [ItemTypes.EQUIPMENT]: ["description"],
  [ItemTypes.CONSUMABLE]: ["description", "effect"],
  [ItemTypes.ABILITY]: ["description", "requirements", "condition", "effect"],
  [ItemTypes.ACTION]: ["description", "condition", "effect"],
} satisfies Record<ItemType, string[]>;

function createChoices(
  values: Record<string, string | number>,
  translationPrefix: string,
): Record<string, string> {
  return Object.fromEntries(
    Object.values(values).map((value) => [
      String(value),
      `${translationPrefix}.${value}`,
    ]),
  );
}

function isItemType(type: string): type is ItemType {
  return Object.hasOwn(ITEM_TEMPLATES, type);
}

abstract class SeptarisItemSheetV2 extends ItemSheetV2<SeptarisItem> {}

const SeptarisItemSheetBase = HandlebarsApplicationMixin(SeptarisItemSheetV2);

export class SeptarisItemSheet extends SeptarisItemSheetBase {
  static override DEFAULT_OPTIONS = {
    classes: ["septaris", "sheet", "item", "septaris-item"],
    tag: "form",
    position: {
      width: 520,
      height: 680,
    },
    form: {
      submitOnChange: true,
      closeOnSubmit: false,
    },
    window: {
      resizable: true,
    },
  };

  static PARTS = {
    form: {
      template: `${TEMPLATE_PATH}/item-sheet.hbs`,
      templates: [
        `${TEMPLATE_PATH}/item-header.hbs`,
        `${TEMPLATE_PATH}/item-rich-text.hbs`,
        ...Object.values(ITEM_TEMPLATES),
      ],
      scrollable: [".item-sheet-body"],
    },
  };

  override async _prepareContext(
    options: Parameters<SeptarisItemSheetV2["_prepareContext"]>[0],
  ) {
    const context = await super._prepareContext(options);

    const item = this.document;
    const type = item.type;

    if (!isItemType(type)) {
      throw new Error(`SEPTARIS | Type d'Item non supporté : ${type}`);
    }

    const system = item.toObject().system as Record<string, unknown>;

    const enriched: Record<string, string> = {};

    for (const field of ITEM_HTML_FIELDS[type]) {
      const value = system[field];

      enriched[field] = await TextEditor.enrichHTML(
        typeof value === "string" ? value : "",
        {
          secrets: item.isOwner,
          relativeTo: item,
        },
      );
    }

    return {
      ...context,

      item,
      system,
      enriched,

      editable: this.isEditable,
      itemType: type,
      typeLabel: ITEM_LABELS[type],
      bodyTemplate: ITEM_TEMPLATES[type],

      selectedHandedness: String(system.handedness ?? ""),

      choices: {
        weaponType: createChoices(WeaponTypes, "SEPTARIS.Item.WeaponType"),

        attackType: createChoices(AttackTypes, "SEPTARIS.Item.AttackType"),

        handedness: createChoices(Handedness, "SEPTARIS.Item.Handedness"),

        armorType: createChoices(ArmorTypes, "SEPTARIS.Item.ArmorType"),

        activation: createChoices(
          AbilityActivations,
          "SEPTARIS.Item.Activation",
        ),

        actionType: createChoices(ActionTypes, "SEPTARIS.Item.ActionType"),

        resolution: createChoices(
          ActionResolutions,
          "SEPTARIS.Item.Resolution",
        ),
      },
    };
  }

  override _prepareSubmitData(
    ...args: Parameters<SeptarisItemSheetV2["_prepareSubmitData"]>
  ) {
    const [, form, formData] = args;

    const extendedFormData = formData as typeof formData & {
      set(name: string, value: null): void;
    };

    for (const name of ["system.range", "system.cost"]) {
      const input = form.elements.namedItem(name);

      if (
        input instanceof HTMLInputElement &&
        !input.disabled &&
        input.value.trim() === ""
      ) {
        extendedFormData.set(name, null);
      }
    }

    return super._prepareSubmitData(...args);
  }
}
