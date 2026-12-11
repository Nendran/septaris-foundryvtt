import type { HandlebarsRenderOptions } from "@client/applications/api/_module.mjs";

import type { CharacterData } from "../data/actor/character.js";
import type { NPCData } from "../data/actor/npc.js";
import type { SkillKey } from "../data/actor/shared-fields.js";
import { ActionResolutions, ItemTypes } from "../data/item/types.js";
import { SYSTEM_PATH } from "../foundry/constants.js";
import { prepareAbilityDetails } from "../foundry/items/abilities.js";
import {
  prepareActionDetails,
  prepareActionUsage,
} from "../foundry/items/actions.js";
import {
  notifyEquipmentFailure,
  toggleItemEquipment,
} from "../foundry/items/equipment.js";
import {
  type InventoryItemSource,
  type ItemGroup,
  isSupportedItemType,
  prepareInventory,
} from "../foundry/items/inventory.js";
import { publishItemUsage } from "../foundry/items/usage-chat.js";
import {
  getAvailableWeapons,
  weaponSelectionToUuid,
} from "../foundry/items/weapons.js";
import { roll } from "../foundry/rolls/rolls.js";
import {
  canActivateAbility,
  getAbilityUsageAction,
} from "../rules/item/ability.js";
import { getActionUsage } from "../rules/item/action.js";
import { getConsumableQuantity } from "../rules/item/consumable.js";

import { readItemSystem } from "../rules/item/equipment.js";

const { HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

const { ActorSheetV2 } = foundry.applications.sheets;

type SeptarisActor = foundry.documents.Actor & {
  system: CharacterData | NPCData;
};

type SeptarisItem = InstanceType<typeof Item.implementation>;

export const ACTOR_ITEM_TEMPLATES = [
  `${SYSTEM_PATH}/templates/actors/parts/inventory.hbs`,
  `${SYSTEM_PATH}/templates/actors/parts/abilities.hbs`,
  `${SYSTEM_PATH}/templates/actors/parts/actions.hbs`,
  `${SYSTEM_PATH}/templates/actors/parts/item-group.hbs`,
  `${SYSTEM_PATH}/templates/actors/parts/item-row.hbs`,
  `${SYSTEM_PATH}/templates/actors/parts/attack-list.hbs`,
];

abstract class SeptarisActorSheetV2 extends ActorSheetV2<SeptarisActor> {}

const SeptarisActorSheetBase = HandlebarsApplicationMixin(SeptarisActorSheetV2);

export abstract class SeptarisActorSheet extends SeptarisActorSheetBase {
  static override DEFAULT_OPTIONS = {
    classes: ["septaris", "sheet", "actor", "septaris-actor-items"],
    tag: "form",
    position: {
      width: 1020,
      height: 720,
    },
    form: {
      submitOnChange: true,
      closeOnSubmit: false,
    },
    window: {
      resizable: true,
    },
  };

  static TABS = {
    primary: {
      initial: "resume",
      tabs: [
        {
          id: "resume",
          label: "SEPTARIS.Inventory.Tab.Resume",
        },
        {
          id: "actions",
          label: "SEPTARIS.Inventory.Tab.Actions",
        },
        {
          id: "abilities",
          label: "SEPTARIS.Inventory.Tab.Abilities",
        },
        {
          id: "inventory",
          label: "SEPTARIS.Inventory.Tab.Inventory",
        },
      ],
    },
  };

  private inventorySearch = "";

  private closedItemGroups = new Set<string>();

  private consumingItems = new Set<string>();

  private activatingAbilities = new Set<string>();

  private usingActions = new Set<string>();

  // ------------------------------------------------
  // Permissions et type d'acteur
  // ------------------------------------------------

  private get canManageItems(): boolean {
    return this.isEditable && this.document.isOwner;
  }

  private get withFeatDie(): boolean {
    return this.document.type === "character";
  }

  // ------------------------------------------------
  // Préparation du contexte
  // ------------------------------------------------

  override async _prepareContext(
    options: Parameters<SeptarisActorSheetV2["_prepareContext"]>[0],
  ) {
    const context = await super._prepareContext(options);

    const items: InventoryItemSource[] = this.document.items.contents.flatMap(
      (item) => {
        if (!item.id) return [];

        return [
          {
            id: item.id,
            name: item.name,
            img: item.img ?? "icons/svg/item-bag.svg",
            type: item.type,
            sort: item.sort,
            system: item.toObject().system as Record<string, unknown>,
          },
        ];
      },
    );

    const inventory = prepareInventory(items);

    const abilityGroups = await Promise.all(
      inventory.abilityGroups.map((group) => this.prepareAbilityGroup(group)),
    );

    const actionGroups = await Promise.all(
      inventory.actionGroups.map((group) => this.prepareActionGroup(group)),
    );

    const prepareGroupState = (groups: ItemGroup[]) =>
      groups.map((group) => ({
        ...group,
        closed: this.closedItemGroups.has(group.id),
      }));

    return {
      ...context,

      actor: this.document,
      system: this.document.system,

      canManageItems: this.canManageItems,
      inventorySearch: this.inventorySearch,
      attackWeapons: getAvailableWeapons(this.document),

      inventory: {
        ...inventory,

        inventoryGroups: prepareGroupState(inventory.inventoryGroups),

        abilityGroups: prepareGroupState(abilityGroups),

        actionGroups: prepareGroupState(actionGroups),
      },
    };
  }

  // ------------------------------------------------
  // Listeners
  // ------------------------------------------------

  override _attachPartListeners(
    partId: string,
    htmlElement: HTMLElement,
    options: HandlebarsRenderOptions,
  ): void {
    super._attachPartListeners(partId, htmlElement, options);

    if (partId !== "form") return;

    this.attachSkillListeners(htmlElement);
    this.attachRollListeners(htmlElement);
    this.attachHealthListeners(htmlElement);
    this.attachItemListeners(htmlElement);
    this.attachInventorySearch(htmlElement);
    this.attachGroupListeners(htmlElement);
  }

  // ------------------------------------------------
  // Compétences
  // ------------------------------------------------

  private attachSkillListeners(htmlElement: HTMLElement): void {
    htmlElement
      .querySelectorAll<HTMLElement>("[data-action='update-skill']")
      .forEach((element) => {
        element.addEventListener("click", async (event) => {
          event.preventDefault();

          if (!this.isEditable) return;

          const skillKey = element.dataset.skill as SkillKey | undefined;

          if (!skillKey) return;

          if (!Object.hasOwn(this.document.system.skills, skillKey)) {
            return;
          }

          const newProficiency =
            this.document.system.getNextSkillProficiency(skillKey);

          await this.document.update({
            [`system.skills.${skillKey}`]: newProficiency,
          });
        });
      });
  }

  // ------------------------------------------------
  // Résolutions et attaques
  // ------------------------------------------------

  private attachRollListeners(htmlElement: HTMLElement): void {
    htmlElement
      .querySelector<HTMLElement>("#roll")
      ?.addEventListener("click", async (event) => {
        event.preventDefault();

        await roll(this.document.system, this.withFeatDie);
      });

    htmlElement
      .querySelector<HTMLElement>("#attack")
      ?.addEventListener("click", async (event) => {
        event.preventDefault();

        if (!this.canManageItems) return;

        await roll(this.document.system, this.withFeatDie, "attack");
      });
  }

  // ------------------------------------------------
  // Points de vie
  // ------------------------------------------------

  private attachHealthListeners(htmlElement: HTMLElement): void {
    htmlElement
      .querySelectorAll<HTMLButtonElement>("[data-health-delta]")
      .forEach((button) => {
        button.addEventListener("click", async (event) => {
          event.preventDefault();

          if (!this.isEditable) return;

          const delta = Number(button.dataset.healthDelta);

          if (delta !== -1 && delta !== 1) return;

          const { value, max } = this.document.system.health;

          const newValue = Math.max(0, Math.min(max, value + delta));

          if (newValue === value) return;

          await this.document.update({
            "system.health.value": newValue,
          });
        });
      });
  }

  // ------------------------------------------------
  // Gestion des Item
  // ------------------------------------------------

  private attachItemListeners(htmlElement: HTMLElement): void {
    htmlElement.addEventListener("click", async (event) => {
      if (!(event.target instanceof Element)) {
        return;
      }

      const control = event.target.closest<HTMLElement>("[data-item-command]");

      if (!control) return;

      event.preventDefault();

      const button = control instanceof HTMLButtonElement ? control : undefined;

      if (button?.disabled) return;

      if (button) button.disabled = true;

      try {
        switch (control.dataset.itemCommand) {
          case "attack-weapon": {
            const selection = control.dataset.weaponSelection;

            if (typeof selection !== "string" || selection.trim() === "") {
              return;
            }

            await this.attackWithWeapon(weaponSelectionToUuid(selection));

            break;
          }

          case "open":
          case "delete":
          case "toggle-equipment":
          case "consume":
          case "activate-ability":
          case "use-action":
          case "attack-item": {
            const row = control.closest<HTMLElement>("[data-item-id]");

            const itemId = row?.dataset.itemId;

            if (!itemId) return;

            switch (control.dataset.itemCommand) {
              case "open":
                await this.openActorItem(itemId);
                break;

              case "delete":
                await this.deleteActorItem(itemId);
                break;

              case "toggle-equipment":
                await this.toggleActorItemEquipment(itemId);
                break;

              case "consume":
                await this.consumeActorItem(itemId);
                break;

              case "activate-ability":
                await this.activateActorAbility(itemId);
                break;

              case "use-action":
                await this.useActorAction(itemId);
                break;

              case "attack-item":
                await this.attackWithActorItem(itemId);
                break;
            }

            break;
          }
        }
      } catch (error) {
        console.error("SEPTARIS | Erreur de gestion d'un Item", error);

        ui.notifications.error("SEPTARIS.Inventory.OperationFailed", {
          localize: true,
        });
      } finally {
        if (button) button.disabled = false;
      }
    });
  }

  // ------------------------------------------------
  // Consultation et modification
  // ------------------------------------------------

  private async openActorItem(itemId: string): Promise<void> {
    const item = this.getActorItem(itemId);

    if (!item) return;

    await item.sheet?.render(true);
  }

  // ------------------------------------------------
  // Suppression
  // ------------------------------------------------

  private async deleteActorItem(itemId: string): Promise<void> {
    if (!this.canManageItems) return;

    const item = this.getActorItem(itemId);

    if (!item?.isOwner) return;

    const confirmed = await DialogV2.confirm({
      window: {
        title: game.i18n.localize("SEPTARIS.Inventory.DeleteItem"),
      },

      content: game.i18n.localize("SEPTARIS.Inventory.DeleteConfirm"),

      rejectClose: false,
      modal: true,
    });

    if (confirmed !== true) return;

    if (!this.canManageItems) return;

    const currentItem = this.getActorItem(itemId);

    if (!currentItem?.isOwner) return;

    await this.document.deleteEmbeddedDocuments("Item", [itemId]);
  }

  // ------------------------------------------------
  // Glisser-déposer natif
  // ------------------------------------------------

  protected override async _onDropItem(
    ...args: Parameters<SeptarisActorSheetV2["_onDropItem"]>
  ) {
    const [, item] = args;

    if (!this.canManageItems) return;

    if (!isSupportedItemType(item.type)) return;

    // Pas de duplication d'un Item déjà intégré.
    if (item.parent?.uuid === this.document.uuid) {
      return item;
    }

    const source = item.toObject();

    const system = readItemSystem(source.system);

    // Le mécanisme natif est suffisant si l'objet
    // n'est pas équipé.
    if (system.equipped !== true) {
      return super._onDropItem(...args);
    }

    // Création d'une nouvelle instance indépendante.
    const created = await this.document.createEmbeddedDocuments("Item", [
      {
        ...source,
        _id: undefined,
        folder: null,

        system: {
          ...system,
          equipped: false,
        },
      },
    ]);

    const copy = created[0];

    return copy instanceof Item.implementation ? copy : undefined;
  }

  // ------------------------------------------------
  // Recherche
  // ------------------------------------------------

  private normalizeSearch(value: string): string {
    return value
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .trim();
  }

  private attachInventorySearch(htmlElement: HTMLElement): void {
    const input = htmlElement.querySelector<HTMLInputElement>(
      "[data-inventory-search]",
    );

    if (!input) return;

    input.value = this.inventorySearch;

    input.addEventListener("input", () => {
      this.inventorySearch = input.value;

      this.filterInventory(htmlElement);
    });

    // La recherche ne fait pas partie des données
    // du document Actor.
    input.addEventListener("change", (event) => {
      event.stopPropagation();
    });

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
      }
    });

    this.filterInventory(htmlElement);
  }

  private filterInventory(htmlElement: HTMLElement): void {
    const panel = htmlElement.querySelector<HTMLElement>(
      "[data-inventory-panel]",
    );

    if (!panel) return;

    const search = this.normalizeSearch(this.inventorySearch);

    panel
      .querySelectorAll<HTMLElement>("[data-item-group]")
      .forEach((group) => {
        let visibleCount = 0;

        group.querySelectorAll<HTMLElement>("[data-item-id]").forEach((row) => {
          const name = this.normalizeSearch(row.dataset.itemName ?? "");

          const visible = name.includes(search);

          row.hidden = !visible;

          if (visible) visibleCount++;
        });

        const empty = group.querySelector<HTMLElement>("[data-item-empty]");

        if (empty) {
          empty.hidden = visibleCount > 0;
        }
      });
  }

  // ------------------------------------------------
  // Sections repliables
  // ------------------------------------------------

  private attachGroupListeners(htmlElement: HTMLElement): void {
    htmlElement
      .querySelectorAll<HTMLDetailsElement>("details[data-item-group]")
      .forEach((group) => {
        group.addEventListener("toggle", () => {
          const id = group.dataset.itemGroup;

          if (!id) return;

          if (group.open) {
            this.closedItemGroups.delete(id);
          } else {
            this.closedItemGroups.add(id);
          }
        });
      });
  }

  private getActorItem(itemId: string): SeptarisItem | undefined {
    const item = this.document.items.get(itemId);

    if (!(item instanceof Item.implementation)) {
      return undefined;
    }

    return item;
  }

  private async toggleActorItemEquipment(itemId: string): Promise<void> {
    if (!this.canManageItems) return;

    const item = this.getActorItem(itemId);

    if (!item) return;

    const result = await toggleItemEquipment(item);

    if (!result.ok) {
      notifyEquipmentFailure(result.reason);
    }
  }

  private async attackWithWeapon(weaponUuid: string | null): Promise<void> {
    if (!this.canManageItems) return;

    await roll(this.document.system, this.withFeatDie, "attack", {
      weaponUuid,
    });
  }

  private async attackWithActorItem(itemId: string): Promise<void> {
    if (!this.canManageItems) return;

    const item = this.getActorItem(itemId);

    if (!item) return;

    await this.attackWithWeapon(item.uuid);
  }

  // ------------------------------------------------
  // Consommation des Item
  // ------------------------------------------------

  private async consumeActorItem(itemId: string): Promise<void> {
    if (!this.canManageItems) return;

    if (this.consumingItems.has(itemId)) return;

    this.consumingItems.add(itemId);

    try {
      const item = this.getActorItem(itemId);

      if (!item?.isOwner) return;

      const quantity = getConsumableQuantity(item);

      if (quantity === null) return;

      if (quantity === 0) {
        ui.notifications.warn("SEPTARIS.Consumable.Empty", { localize: true });

        return;
      }

      const confirmed = await DialogV2.confirm({
        window: {
          title: game.i18n.localize("SEPTARIS.Consumable.Use"),
        },

        content: game.i18n.localize("SEPTARIS.Consumable.Confirm"),

        rejectClose: false,
        modal: true,
      });

      if (confirmed !== true) return;

      // Revérification après confirmation.

      if (!this.canManageItems) return;

      const currentItem = this.getActorItem(itemId);

      if (!currentItem?.isOwner) return;

      const currentQuantity = getConsumableQuantity(currentItem);

      if (currentQuantity === null) return;

      if (currentQuantity === 0) {
        ui.notifications.warn("SEPTARIS.Consumable.Empty", { localize: true });

        return;
      }

      const system = readItemSystem(currentItem.toObject().system);

      const remainingQuantity = currentQuantity - 1;

      const updated = await currentItem.update({
        "system.quantity": remainingQuantity,
      });

      if (!updated) {
        ui.notifications.warn("SEPTARIS.Consumable.UpdateFailed", {
          localize: true,
        });

        return;
      }

      // Publication après validation de la consommation.

      try {
        await this.publishConsumableUsage(
          currentItem,
          system,
          remainingQuantity,
        );
      } catch (error) {
        console.error("SEPTARIS | Erreur du message de consommation", error);

        ui.notifications.warn("SEPTARIS.Consumable.ChatFailed", {
          localize: true,
        });
      }
    } finally {
      this.consumingItems.delete(itemId);
    }
  }

  private async publishConsumableUsage(
    item: SeptarisItem,
    system: Record<string, unknown>,
    remainingQuantity: number,
  ): Promise<void> {
    const effect = await foundry.applications.ux.TextEditor.enrichHTML(
      typeof system.effect === "string" ? system.effect : "",
      {
        secrets: false,
        relativeTo: item,
      },
    );

    await publishItemUsage(this.document, "consumable", {
      name: item.name,
      img: item.img ?? "icons/svg/item-bag.svg",

      effect,

      actionType:
        typeof system.actionType === "string"
          ? `SEPTARIS.Item.ActionType.${system.actionType}`
          : "SEPTARIS.Item.ActionType.none",

      remainingQuantity,
    });
  }

  private async prepareAbilityGroup(group: ItemGroup) {
    const items = await Promise.all(
      group.items.map(async (row) => {
        const item = this.getActorItem(row.id);

        if (!item) return row;

        return {
          ...row,

          abilityDetails: await prepareAbilityDetails(item, item.isOwner),
        };
      }),
    );

    return {
      ...group,
      items,
    };
  }

  private async prepareActionGroup(group: ItemGroup) {
    if (group.type !== ItemTypes.ACTION) {
      return group;
    }

    const items = await Promise.all(
      group.items.map(async (row) => {
        const item = this.getActorItem(row.id);

        if (!item) return row;

        return {
          ...row,

          actionDetails: await prepareActionDetails(item, item.isOwner),
        };
      }),
    );

    return {
      ...group,
      items,
    };
  }

  // --------------------------------------------------
  // Activation des aptitudes
  // --------------------------------------------------

  private async activateActorAbility(itemId: string): Promise<void> {
    if (!this.canManageItems) return;

    if (this.activatingAbilities.has(itemId)) {
      return;
    }

    this.activatingAbilities.add(itemId);

    try {
      const item = this.getActorItem(itemId);

      if (!item?.isOwner) return;

      if (!canActivateAbility(item)) {
        ui.notifications.warn("SEPTARIS.Ability.InvalidConfiguration", {
          localize: true,
        });

        return;
      }

      const confirmed = await DialogV2.confirm({
        window: {
          title: game.i18n.localize("SEPTARIS.Ability.Activate"),
        },

        content: game.i18n.localize("SEPTARIS.Ability.Confirm"),

        rejectClose: false,
        modal: true,
      });

      if (confirmed !== true) return;

      // Revérification des permissions et de l'Item.

      if (!this.canManageItems) return;

      const currentItem = this.getActorItem(itemId);

      if (!currentItem?.isOwner) return;

      const actionType = getAbilityUsageAction(currentItem);

      if (actionType === null) {
        ui.notifications.warn("SEPTARIS.Ability.InvalidConfiguration", {
          localize: true,
        });

        return;
      }

      const system = readItemSystem(currentItem.toObject().system);

      const details = await prepareAbilityDetails(currentItem, false);

      // Aucune modification des ressources de l'acteur.

      await publishItemUsage(this.document, "ability", {
        name: currentItem.name,
        img: currentItem.img ?? "icons/svg/item-bag.svg",

        activation: `SEPTARIS.Item.Activation.${system.activation}`,

        actionType: `SEPTARIS.Item.ActionType.${actionType}`,

        ...details,
      });
    } finally {
      this.activatingAbilities.delete(itemId);
    }
  }

  private getUsableAction(itemId: string) {
    if (!this.canManageItems) {
      return null;
    }

    const item = this.getActorItem(itemId);

    if (!item?.isOwner) {
      return null;
    }

    const usage = getActionUsage(item);

    if (!usage) {
      ui.notifications.warn("SEPTARIS.Action.InvalidConfiguration", {
        localize: true,
      });

      return null;
    }

    return {
      item,
      usage,
    };
  }

  // --------------------------------------------------
  // Utilisation des actions
  // --------------------------------------------------

  private async useActorAction(itemId: string): Promise<void> {
    if (!this.canManageItems) return;

    if (this.usingActions.has(itemId)) {
      return;
    }

    this.usingActions.add(itemId);

    try {
      const initial = this.getUsableAction(itemId);

      if (!initial) return;

      const { item, usage } = initial;

      // Revérification après confirmation ou résolution.

      const prepare = async () => {
        const current = this.getUsableAction(itemId);

        if (!current) return null;

        if (
          current.usage.resolution !== usage.resolution ||
          current.usage.actionType !== usage.actionType
        ) {
          ui.notifications.warn("SEPTARIS.Action.ConfigurationChanged", {
            localize: true,
          });

          return null;
        }

        return prepareActionUsage(current.item, current.usage);
      };

      // ------------------------------------------------
      // Action sans résolution
      // ------------------------------------------------

      if (usage.resolution === ActionResolutions.NONE) {
        const confirmed = await DialogV2.confirm({
          window: {
            title: game.i18n.localize("SEPTARIS.Action.Use"),
          },

          content: game.i18n.localize("SEPTARIS.Action.Confirm"),

          rejectClose: false,
          modal: true,
        });

        if (confirmed !== true) return;

        const details = await prepare();

        if (!details) return;

        await publishItemUsage(this.document, "action", {
          ...details,
        });

        return;
      }

      // ------------------------------------------------
      // Test ou attaque
      // ------------------------------------------------

      const rollType =
        usage.resolution === ActionResolutions.ATTACK ? "attack" : "default";

      await roll(this.document.system, this.withFeatDie, rollType, {
        action: {
          name: item.name,
          prepare,
        },
      });
    } finally {
      this.usingActions.delete(itemId);
    }
  }
}
