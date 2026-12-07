import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

// --------------------------------------------------
// Mocks DOM
// --------------------------------------------------

class MockElement {
  constructor(dataset = {}) {
    this.dataset = dataset;
    this.listeners = new Map();
    this.selectors = new Map();
    this.closestMatches = new Map();
    this.hidden = false;
    this.value = "";
    this.open = true;
  }

  addEventListener(type, callback) {
    const listeners = this.listeners.get(type) ?? [];

    listeners.push(callback);

    this.listeners.set(type, listeners);
  }

  querySelector(selector) {
    const elements = this.selectors.get(selector) ?? [];

    return elements[0] ?? null;
  }

  querySelectorAll(selector) {
    return this.selectors.get(selector) ?? [];
  }

  closest(selector) {
    return this.closestMatches.get(selector) ?? null;
  }

  async fire(type, properties = {}) {
    const event = {
      target: this,

      defaultPrevented: false,
      propagationStopped: false,

      preventDefault() {
        this.defaultPrevented = true;
      },

      stopPropagation() {
        this.propagationStopped = true;
      },

      ...properties,
    };

    for (const callback of this.listeners.get(type) ?? []) {
      await callback(event);
    }

    return event;
  }
}

globalThis.Element = MockElement;

class MockHTMLButtonElement extends MockElement {
  disabled = false;
}

globalThis.HTMLButtonElement = MockHTMLButtonElement;

// --------------------------------------------------
// Mocks Foundry
// --------------------------------------------------

class MockActorSheetV2 {
  nativeDrops = [];

  async _prepareContext() {
    return {
      nativeContext: true,
    };
  }

  _attachPartListeners() {}

  async _onDropItem(event, item) {
    this.nativeDrops.push({ event, item });

    return item;
  }
}

class MockEquipmentActor {}

class MockItem {
  constructor({
    id = "item-test",
    type = "equipment",
    name = "Item de test",
    img = null,
    sort = 0,
    system = {},
    isOwner = true,
    parent = null,
  } = {}) {
    this.id = id;
    this.type = type;
    this.name = name;
    this.img = img;
    this.sort = sort;
    this.system = system;
    this.isOwner = isOwner;
    this.parent = parent;

    this.renderCalls = [];

    this.sheet = {
      render: async (force) => {
        this.renderCalls.push(force);
      },
    };
  }

  toObject() {
    return {
      system: structuredClone(this.system),
    };
  }
}

let confirmHandler = async () => true;

const confirmCalls = [];

globalThis.foundry = {
  documents: {
    Actor: MockEquipmentActor,
  },

  applications: {
    api: {
      HandlebarsApplicationMixin: (Base) => Base,

      DialogV2: {
        async confirm(options) {
          confirmCalls.push(options);

          return confirmHandler(options);
        },
      },
    },

    sheets: {
      ActorSheetV2: MockActorSheetV2,
    },
  },
};

globalThis.Item = {
  implementation: MockItem,
};

globalThis.game = {
  i18n: {
    localize: (key) => key,

    format: (_key, data) => `Nouveau : ${data.type}`,
  },
};

const notifications = [];

globalThis.ui = {
  notifications: {
    error(message, options) {
      notifications.push({ message, options });
    },

    warn(message, options) {
      notifications.push({ message, options });
    },
  },
};

// --------------------------------------------------
// Isolation du module de résolution
// --------------------------------------------------

const rollCalls = [];

globalThis.__septarisTestRollCalls = rollCalls;

const actorSheetUrl = new URL(
  "../scripts/sheets/actor-sheet.js",
  import.meta.url,
).href;

const mockRollUrl = `data:text/javascript,${encodeURIComponent(`
    export async function roll(...args) {
      globalThis.__septarisTestRollCalls.push(args);
    }
  `)}`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      context.parentURL === actorSheetUrl &&
      specifier === "../foundry/rolls/rolls.js"
    ) {
      return {
        url: mockRollUrl,
        shortCircuit: true,
      };
    }

    return nextResolve(specifier, context);
  },
});

const { SeptarisActorSheet, ACTOR_ITEM_TEMPLATES } = await import(
  "../scripts/sheets/actor-sheet.js"
);

const { SeptarisCharacterSheet } = await import(
  "../scripts/sheets/character-sheet.js"
);

const { SeptarisNPCSheet } = await import("../scripts/sheets/npc-sheet.js");

hooks.deregister();

// --------------------------------------------------
// Helpers
// --------------------------------------------------

function createSheet({
  type = "character",
  editable = true,
  isOwner = true,
  items = [],
} = {}) {
  rollCalls.length = 0;
  confirmCalls.length = 0;
  notifications.length = 0;

  confirmHandler = async () => true;

  const sheet =
    type === "character"
      ? new SeptarisCharacterSheet()
      : new SeptarisNPCSheet();

  const collection = new Map(items.map((item) => [item.id, item]));

  const created = [];
  const deleted = [];
  const updates = [];

  const actor = {
    type,
    isOwner,
    uuid: "Actor.test",

    system: {
      health: {
        value: 10,
        max: 15,
      },

      skills: {
        athletics: 1,
      },

      getNextSkillProficiency() {
        return 2;
      },
    },

    items: {
      get(id) {
        return collection.get(id);
      },

      get contents() {
        return [...collection.values()];
      },
    },

    async createEmbeddedDocuments(documentType, data) {
      created.push({
        documentType,
        data: structuredClone(data),
      });

      return data.map((source) => {
        const item = new MockItem({
          ...source,
          id: `created-${collection.size + 1}`,
          parent: actor,
        });

        collection.set(item.id, item);

        return item;
      });
    },

    async deleteEmbeddedDocuments(documentType, ids) {
      deleted.push({
        documentType,
        ids: [...ids],
      });

      for (const id of ids) {
        collection.delete(id);
      }

      return [];
    },

    async update(data) {
      updates.push(structuredClone(data));
    },
  };

  sheet.document = actor;
  sheet.isEditable = editable;

  return {
    sheet,
    actor,
    collection,
    created,
    deleted,
    updates,
  };
}

function attachListeners(sheet, selectors = {}) {
  const root = new MockElement();

  for (const [selector, elements] of Object.entries(selectors)) {
    root.selectors.set(selector, elements);
  }

  sheet._attachPartListeners("form", root, {});

  return root;
}

async function dispatchItemCommand(
  root,
  command,
  { itemId, groupId, weaponSelection } = {},
) {
  const control = new MockElement({
    itemCommand: command,
    groupId,
    weaponSelection,
  });

  control.closestMatches.set("[data-item-command]", control);

  if (itemId) {
    control.closestMatches.set("[data-item-id]", new MockElement({ itemId }));
  }

  return root.fire("click", {
    target: control,
  });
}

function readTemplate(path) {
  return readFileSync(new URL(`../templates/${path}`, import.meta.url), "utf8");
}

// --------------------------------------------------
// Configuration
// --------------------------------------------------

describe("Acteurs — Configuration commune", () => {
  it("mutualise les comportements des PJ et PNJ", () => {
    assert.ok(SeptarisActorSheet.prototype instanceof MockActorSheetV2);

    assert.ok(SeptarisCharacterSheet.prototype instanceof SeptarisActorSheet);

    assert.ok(SeptarisNPCSheet.prototype instanceof SeptarisActorSheet);
  });

  it("configure les onglets attendus", () => {
    assert.deepEqual(
      SeptarisCharacterSheet.TABS.primary.tabs.map((tab) => tab.id),
      ["resume", "actions", "abilities", "inventory", "notes"],
    );

    assert.deepEqual(
      SeptarisNPCSheet.TABS.primary.tabs.map((tab) => tab.id),
      ["resume", "actions", "abilities", "inventory"],
    );
  });

  it("charge les templates partagés dans les deux fiches", () => {
    for (const Sheet of [SeptarisCharacterSheet, SeptarisNPCSheet]) {
      assert.deepEqual(Sheet.PARTS.form.templates, ACTOR_ITEM_TEMPLATES);

      assert.ok(Sheet.PARTS.form.scrollable.includes(".sheet-body"));
    }

    for (const path of ACTOR_ITEM_TEMPLATES) {
      const relativePath = path.replace("systems/septaris/templates/", "");

      assert.ok(readTemplate(relativePath).length > 0);
    }
  });

  it("identifie les lignes d'Item pour le glisser-déposer", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.match(template, /data-item-id="\{\{id\}\}"/);
  });
});

// --------------------------------------------------
// Contexte
// --------------------------------------------------

describe("Acteurs — Contexte de rendu", () => {
  it("prépare l'inventaire des Item intégrés", async () => {
    const item = new MockItem({
      system: {
        quantity: 2,
        weight: 3,
      },
    });

    const { sheet, actor } = createSheet({
      items: [item],
    });

    const context = await sheet._prepareContext({});

    assert.equal(context.nativeContext, true);
    assert.equal(context.actor, actor);
    assert.equal(context.system, actor.system);
    assert.equal(context.canManageItems, true);
    assert.equal(context.inventory.totalWeight, 6);

    const row = context.inventory.inventoryGroups.find(
      (group) => group.id === "equipment",
    ).items[0];

    assert.equal(row.id, item.id);

    assert.equal(row.img, "icons/svg/item-bag.svg");
  });

  it("conserve l'image lorsqu'elle est renseignée", async () => {
    const item = new MockItem({
      img: "icons/svg/sword.svg",
    });

    const { sheet } = createSheet({
      items: [item],
    });

    const context = await sheet._prepareContext({});

    const row = context.inventory.inventoryGroups.find(
      (group) => group.id === "equipment",
    ).items[0];

    assert.equal(row.img, item.img);
  });

  it("ignore les Item dépourvus d'identifiant", async () => {
    const { sheet } = createSheet({
      items: [
        new MockItem({
          id: null,
          system: {
            quantity: 5,
            weight: 2,
          },
        }),
      ],
    });

    const context = await sheet._prepareContext({});

    assert.equal(context.inventory.itemCount, 0);
    assert.equal(context.inventory.totalWeight, 0);
  });

  it("distingue les permissions d'édition et de propriété", async () => {
    for (const [editable, isOwner, expected] of [
      [true, true, true],
      [false, true, false],
      [true, false, false],
      [false, false, false],
    ]) {
      const { sheet } = createSheet({
        editable,
        isOwner,
      });

      const context = await sheet._prepareContext({});

      assert.equal(context.canManageItems, expected);
    }
  });
});

// --------------------------------------------------
// Jets et Prouesse
// --------------------------------------------------

describe("Acteurs — Jets et Prouesse", () => {
  for (const [type, withFeatDie] of [
    ["character", true],
    ["npc", false],
  ]) {
    it(`transmet le bon mode de Prouesse pour ${type}`, async () => {
      const { sheet, actor } = createSheet({ type });

      const rollButton = new MockElement();
      const attackButton = new MockElement();

      attachListeners(sheet, {
        "#roll": [rollButton],
        "#attack": [attackButton],
      });

      await rollButton.fire("click");
      await attackButton.fire("click");

      assert.deepEqual(rollCalls, [
        [actor.system, withFeatDie],
        [actor.system, withFeatDie, "attack"],
      ]);
    });
  }
});

// --------------------------------------------------
// Compétences et PV
// --------------------------------------------------

describe("Acteurs — Compétences et santé", () => {
  it("modifie une maîtrise existante", async () => {
    const { sheet, updates } = createSheet();

    const skill = new MockElement({
      skill: "athletics",
    });

    attachListeners(sheet, {
      "[data-action='update-skill']": [skill],
    });

    await skill.fire("click");

    assert.deepEqual(updates, [{ "system.skills.athletics": 2 }]);
  });

  it("ignore les maîtrises inconnues ou absentes", async () => {
    const { sheet, updates } = createSheet();

    const unknown = new MockElement({
      skill: "unknown",
    });

    const missing = new MockElement();

    attachListeners(sheet, {
      "[data-action='update-skill']": [unknown, missing],
    });

    await unknown.fire("click");
    await missing.fire("click");

    assert.deepEqual(updates, []);
  });

  it("modifie les PV de plus ou moins un", async () => {
    const { sheet, updates } = createSheet();

    const plus = new MockElement({
      healthDelta: "1",
    });

    const minus = new MockElement({
      healthDelta: "-1",
    });

    attachListeners(sheet, {
      "[data-health-delta]": [plus, minus],
    });

    await plus.fire("click");
    await minus.fire("click");

    assert.deepEqual(updates, [
      { "system.health.value": 11 },
      { "system.health.value": 9 },
    ]);
  });

  it("respecte les limites des PV", async () => {
    const { sheet, actor, updates } = createSheet();

    const plus = new MockElement({
      healthDelta: "1",
    });

    const minus = new MockElement({
      healthDelta: "-1",
    });

    attachListeners(sheet, {
      "[data-health-delta]": [plus, minus],
    });

    actor.system.health.value = 15;

    await plus.fire("click");

    actor.system.health.value = 0;

    await minus.fire("click");

    assert.deepEqual(updates, []);
  });

  it("ignore une variation de PV invalide", async () => {
    const { sheet, updates } = createSheet();

    const button = new MockElement({
      healthDelta: "10",
    });

    attachListeners(sheet, {
      "[data-health-delta]": [button],
    });

    await button.fire("click");

    assert.deepEqual(updates, []);
  });

  it("interdit les modifications en lecture seule", async () => {
    const { sheet, updates } = createSheet({
      editable: false,
    });

    const skill = new MockElement({
      skill: "athletics",
    });

    const health = new MockElement({
      healthDelta: "1",
    });

    attachListeners(sheet, {
      "[data-action='update-skill']": [skill],
      "[data-health-delta]": [health],
    });

    await skill.fire("click");
    await health.fire("click");

    assert.deepEqual(updates, []);
  });
});

// --------------------------------------------------
// Création
// --------------------------------------------------

describe("Acteurs — Création d'Item", () => {
  for (const [groupId, type, initialSystem] of [
    ["equipment", "equipment", {}],
    ["weapons", "weapon", { weaponType: "manufactured" }],
    ["naturalWeapons", "weapon", { weaponType: "natural" }],
    ["activeAbilities", "ability", { activation: "active" }],
    ["actions-reaction", "action", { actionType: "reaction" }],
  ]) {
    it(`crée un Item dans ${groupId} et ouvre sa fiche`, async () => {
      const { sheet, created, collection } = createSheet();

      const root = attachListeners(sheet);

      await dispatchItemCommand(root, "create", {
        groupId,
      });

      assert.deepEqual(created, [
        {
          documentType: "Item",
          data: [
            {
              name: `Nouveau : TYPES.Item.${type}`,
              type,
              system: initialSystem,
            },
          ],
        },
      ]);

      const item = [...collection.values()][0];

      assert.ok(item);

      assert.deepEqual(item.renderCalls, [true]);
    });
  }

  it("ignore les groupes inconnus", async () => {
    const { sheet, created } = createSheet();

    await dispatchItemCommand(attachListeners(sheet), "create", {
      groupId: "unknown",
    });

    assert.deepEqual(created, []);
  });

  it("interdit la création sans permission", async () => {
    for (const options of [{ editable: false }, { isOwner: false }]) {
      const { sheet, created } = createSheet(options);

      await dispatchItemCommand(attachListeners(sheet), "create", {
        groupId: "equipment",
      });

      assert.deepEqual(created, []);
    }
  });
});

// --------------------------------------------------
// Consultation
// --------------------------------------------------

describe("Acteurs — Consultation des Item", () => {
  it("ouvre la fiche d'un Item intégré", async () => {
    const item = new MockItem();

    const { sheet } = createSheet({
      items: [item],
    });

    await dispatchItemCommand(attachListeners(sheet), "open", {
      itemId: item.id,
    });

    assert.deepEqual(item.renderCalls, [true]);
  });

  it("autorise la consultation en lecture seule", async () => {
    const item = new MockItem({
      isOwner: false,
    });

    const { sheet } = createSheet({
      editable: false,
      isOwner: false,
      items: [item],
    });

    await dispatchItemCommand(attachListeners(sheet), "open", {
      itemId: item.id,
    });

    assert.deepEqual(item.renderCalls, [true]);
  });

  it("ignore un Item absent ou non conforme au type client", async () => {
    const { sheet } = createSheet({
      items: [{ id: "invalid" }],
    });

    const root = attachListeners(sheet);

    for (const itemId of ["missing", "invalid"]) {
      await dispatchItemCommand(root, "open", {
        itemId,
      });
    }

    assert.deepEqual(notifications, []);
  });
});

// --------------------------------------------------
// Suppression
// --------------------------------------------------

describe("Acteurs — Suppression des Item", () => {
  it("supprime un Item après confirmation", async () => {
    const item = new MockItem();

    const { sheet, deleted, collection } = createSheet({ items: [item] });

    await dispatchItemCommand(attachListeners(sheet), "delete", {
      itemId: item.id,
    });

    assert.equal(confirmCalls.length, 1);

    assert.deepEqual(deleted, [
      {
        documentType: "Item",
        ids: [item.id],
      },
    ]);

    assert.equal(collection.has(item.id), false);
  });

  it("conserve l'Item si la suppression est annulée", async () => {
    const item = new MockItem();

    const { sheet, deleted, collection } = createSheet({ items: [item] });

    confirmHandler = async () => false;

    await dispatchItemCommand(attachListeners(sheet), "delete", {
      itemId: item.id,
    });

    assert.equal(confirmCalls.length, 1);
    assert.deepEqual(deleted, []);
    assert.equal(collection.has(item.id), true);
  });

  it("interdit la suppression sans permission", async () => {
    for (const options of [{ editable: false }, { isOwner: false }]) {
      const item = new MockItem();

      const { sheet, deleted } = createSheet({
        ...options,
        items: [item],
      });

      await dispatchItemCommand(attachListeners(sheet), "delete", {
        itemId: item.id,
      });

      assert.equal(confirmCalls.length, 0);
      assert.deepEqual(deleted, []);
    }
  });

  it("interdit la suppression d'un Item non possédé", async () => {
    const item = new MockItem({
      isOwner: false,
    });

    const { sheet, deleted } = createSheet({
      items: [item],
    });

    await dispatchItemCommand(attachListeners(sheet), "delete", {
      itemId: item.id,
    });

    assert.equal(confirmCalls.length, 0);
    assert.deepEqual(deleted, []);
  });

  it("revérifie les permissions après confirmation", async () => {
    const item = new MockItem();

    const { sheet, actor, deleted } = createSheet({
      items: [item],
    });

    confirmHandler = async () => {
      actor.isOwner = false;

      return true;
    };

    await dispatchItemCommand(attachListeners(sheet), "delete", {
      itemId: item.id,
    });

    assert.deepEqual(deleted, []);
  });

  it("ne supprime pas un Item disparu pendant la confirmation", async () => {
    const item = new MockItem();

    const { sheet, collection, deleted } = createSheet({ items: [item] });

    confirmHandler = async () => {
      collection.delete(item.id);

      return true;
    };

    await dispatchItemCommand(attachListeners(sheet), "delete", {
      itemId: item.id,
    });

    assert.deepEqual(deleted, []);
  });
});

// --------------------------------------------------
// Glisser-déposer
// --------------------------------------------------

describe("Acteurs — Glisser-déposer", () => {
  it("délègue un dépôt valide au mécanisme natif", async () => {
    const { sheet } = createSheet();

    const item = new MockItem();
    const event = {};

    await sheet._onDropItem(event, item);

    assert.deepEqual(sheet.nativeDrops, [{ event, item }]);
  });

  it("ne duplique pas un Item du même acteur", async () => {
    const { sheet, actor } = createSheet();

    const item = new MockItem({
      parent: actor,
    });

    const result = await sheet._onDropItem({}, item);

    assert.equal(result, item);
    assert.deepEqual(sheet.nativeDrops, []);
  });

  it("distingue deux acteurs synthétiques par leurs UUID", async () => {
    const { sheet, actor } = createSheet();

    actor.uuid = "Scene.test.Token.first.Actor.shared";

    const item = new MockItem({
      parent: {
        uuid: "Scene.test.Token.second.Actor.shared",
      },
    });

    await sheet._onDropItem({}, item);

    assert.equal(sheet.nativeDrops.length, 1);
  });

  it("rejette les types d'Item inconnus", async () => {
    const { sheet } = createSheet();

    const item = new MockItem({
      type: "unknown",
    });

    await sheet._onDropItem({}, item);

    assert.deepEqual(sheet.nativeDrops, []);
  });

  it("rejette un dépôt sans permission", async () => {
    const { sheet } = createSheet({
      editable: false,
    });

    await sheet._onDropItem({}, new MockItem());

    assert.deepEqual(sheet.nativeDrops, []);
  });
});

// --------------------------------------------------
// Recherche et sections repliables
// --------------------------------------------------

describe("Acteurs — Recherche et affichage", () => {
  it("filtre les noms sans distinction de casse ou d'accent", async () => {
    const { sheet } = createSheet();

    const input = new MockElement();

    const sword = new MockElement({
      itemName: "Épée longue",
    });

    const dagger = new MockElement({
      itemName: "Dague",
    });

    const empty = new MockElement();
    const group = new MockElement();
    const panel = new MockElement();

    group.selectors.set("[data-item-id]", [sword, dagger]);

    group.selectors.set("[data-item-empty]", [empty]);

    panel.selectors.set("[data-item-group]", [group]);

    attachListeners(sheet, {
      "[data-inventory-search]": [input],
      "[data-inventory-panel]": [panel],
    });

    input.value = " EPEE ";

    await input.fire("input");

    assert.equal(sword.hidden, false);
    assert.equal(dagger.hidden, true);
    assert.equal(empty.hidden, true);

    input.value = "inconnu";

    await input.fire("input");

    assert.equal(sword.hidden, true);
    assert.equal(dagger.hidden, true);
    assert.equal(empty.hidden, false);

    input.value = "";

    await input.fire("input");

    assert.equal(sword.hidden, false);
    assert.equal(dagger.hidden, false);
    assert.equal(empty.hidden, true);
  });

  it("conserve la recherche lors d'un nouveau rendu", async () => {
    const { sheet } = createSheet();

    const firstInput = new MockElement();

    attachListeners(sheet, {
      "[data-inventory-search]": [firstInput],
    });

    firstInput.value = "Potion";

    await firstInput.fire("input");

    const context = await sheet._prepareContext({});

    assert.equal(context.inventorySearch, "Potion");

    const secondInput = new MockElement();

    attachListeners(sheet, {
      "[data-inventory-search]": [secondInput],
    });

    assert.equal(secondInput.value, "Potion");
  });

  it("empêche la recherche de soumettre le formulaire", async () => {
    const { sheet } = createSheet();

    const input = new MockElement();

    attachListeners(sheet, {
      "[data-inventory-search]": [input],
    });

    const change = await input.fire("change");

    const enter = await input.fire("keydown", {
      key: "Enter",
    });

    assert.equal(change.propagationStopped, true);
    assert.equal(enter.defaultPrevented, true);
  });

  it("conserve l'état des sections repliables", async () => {
    const { sheet } = createSheet();

    const group = new MockElement({
      itemGroup: "weapons",
    });

    attachListeners(sheet, {
      "details[data-item-group]": [group],
    });

    group.open = false;

    await group.fire("toggle");

    const closed = await sheet._prepareContext({});

    assert.equal(
      closed.inventory.inventoryGroups.find((entry) => entry.id === "weapons")
        .closed,
      true,
    );

    group.open = true;

    await group.fire("toggle");

    const reopened = await sheet._prepareContext({});

    assert.equal(
      reopened.inventory.inventoryGroups.find((entry) => entry.id === "weapons")
        .closed,
      false,
    );
  });
});

// --------------------------------------------------
// Helpers spécifiques à l'équipement
// --------------------------------------------------

function createEquipmentSheet({
  type = "armor",
  system = {
    quantity: 1,
    equipped: false,
    defenseBonus: 2,
  },
  editable = true,
  isOwner = true,
  itemOwner = true,
} = {}) {
  const item = new MockItem({
    type,
    system,
    isOwner: itemOwner,
  });

  const context = createSheet({
    editable,
    isOwner,
    items: [item],
  });

  Object.setPrototypeOf(context.actor, MockEquipmentActor.prototype);

  item.parent = context.actor;
  item.uuid = `${context.actor.uuid}.Item.${item.id}`;

  assert.equal(globalThis.foundry.documents?.Actor, MockEquipmentActor);

  assert.ok(item.parent instanceof foundry.documents.Actor);

  assert.equal(context.actor.items.get(item.id), item);

  const itemUpdates = [];

  item.update = async (changes) => {
    itemUpdates.push(structuredClone(changes));

    item.system.equipped = changes["system.equipped"];

    return item;
  };

  return {
    ...context,
    item,
    itemUpdates,
  };
}

// --------------------------------------------------
// Commandes d'équipement
// --------------------------------------------------

describe("Acteurs — Équipement des Item", () => {
  it("équipe une protection depuis l'inventaire", async () => {
    const { sheet, item, itemUpdates } = createEquipmentSheet();

    await dispatchItemCommand(attachListeners(sheet), "toggle-equipment", {
      itemId: item.id,
    });

    assert.equal(item.system.equipped, true);

    assert.deepEqual(itemUpdates, [{ "system.equipped": true }]);
  });

  it("déséquipe une protection depuis l'inventaire", async () => {
    const { sheet, item, itemUpdates } = createEquipmentSheet({
      system: {
        quantity: 1,
        equipped: true,
      },
    });

    await dispatchItemCommand(attachListeners(sheet), "toggle-equipment", {
      itemId: item.id,
    });

    assert.equal(item.system.equipped, false);

    assert.deepEqual(itemUpdates, [{ "system.equipped": false }]);
  });

  it("refuse l'équipement d'une pile", async () => {
    const { sheet, item, itemUpdates } = createEquipmentSheet({
      type: "equipment",

      system: {
        quantity: 3,
        equipped: false,
      },
    });

    await dispatchItemCommand(attachListeners(sheet), "toggle-equipment", {
      itemId: item.id,
    });

    assert.equal(item.system.equipped, false);
    assert.deepEqual(itemUpdates, []);

    assert.deepEqual(notifications, [
      {
        message: "SEPTARIS.Equipment.Error.invalidQuantity",

        options: {
          localize: true,
        },
      },
    ]);
  });

  it("refuse l'équipement d'une arme naturelle", async () => {
    const { sheet, item, itemUpdates } = createEquipmentSheet({
      type: "weapon",

      system: {
        weaponType: "natural",
        quantity: 1,
        equipped: false,
      },
    });

    await dispatchItemCommand(attachListeners(sheet), "toggle-equipment", {
      itemId: item.id,
    });

    assert.deepEqual(itemUpdates, []);

    assert.equal(
      notifications[0].message,
      "SEPTARIS.Equipment.Error.naturalWeapon",
    );
  });

  it("interdit l'équipement en lecture seule", async () => {
    const { sheet, item, itemUpdates } = createEquipmentSheet({
      editable: false,
    });

    await dispatchItemCommand(attachListeners(sheet), "toggle-equipment", {
      itemId: item.id,
    });

    assert.deepEqual(itemUpdates, []);
  });

  it("interdit l'équipement d'un Item non possédé", async () => {
    const { sheet, item, itemUpdates } = createEquipmentSheet({
      itemOwner: false,
    });

    await dispatchItemCommand(attachListeners(sheet), "toggle-equipment", {
      itemId: item.id,
    });

    assert.deepEqual(itemUpdates, []);

    assert.equal(
      notifications[0].message,
      "SEPTARIS.Equipment.Error.permission",
    );
  });

  it("ignore un Item introuvable", async () => {
    const { sheet, itemUpdates } = createEquipmentSheet();

    await dispatchItemCommand(attachListeners(sheet), "toggle-equipment", {
      itemId: "unknown",
    });

    assert.deepEqual(itemUpdates, []);
  });

  it("actualise l'état d'équipement dans le contexte", async () => {
    const { sheet, item } = createEquipmentSheet();

    const root = attachListeners(sheet);

    await dispatchItemCommand(root, "toggle-equipment", { itemId: item.id });

    const context = await sheet._prepareContext({});

    const armor = context.inventory.inventoryGroups.find(
      (group) => group.id === "armors",
    ).items[0];

    assert.equal(armor.equipped, true);
    assert.equal(armor.canToggleEquipment, true);

    assert.equal(armor.equipmentBlocked, false);
  });

  it("signale une exception lors de l'équipement", async () => {
    const { sheet, item } = createEquipmentSheet();

    item.update = async () => {
      throw new Error("Échec simulé");
    };

    const originalConsoleError = console.error;

    try {
      console.error = () => {};

      await dispatchItemCommand(attachListeners(sheet), "toggle-equipment", {
        itemId: item.id,
      });
    } finally {
      console.error = originalConsoleError;
    }

    assert.equal(item.system.equipped, false);

    assert.deepEqual(notifications, [
      {
        message: "SEPTARIS.Inventory.OperationFailed",

        options: {
          localize: true,
        },
      },
    ]);
  });
});

// --------------------------------------------------
// Copies d'objets
// --------------------------------------------------

describe("Acteurs — Copie des Item équipés", () => {
  it("crée une copie non équipée sans modifier l'original", async () => {
    const { sheet, created } = createSheet();

    const source = new MockItem({
      id: "original",
      name: "Armure de cuir",
      type: "armor",

      parent: {
        uuid: "Actor.other",
      },

      system: {
        quantity: 1,
        equipped: true,
        defenseBonus: 2,
      },
    });

    source.toObject = () => ({
      _id: source.id,
      name: source.name,
      type: source.type,
      img: source.img,
      system: structuredClone(source.system),
    });

    const copy = await sheet._onDropItem({}, source);

    assert.ok(copy instanceof MockItem);

    assert.notEqual(copy.id, source.id);

    assert.equal(copy.system.equipped, false);
    assert.equal(copy.system.defenseBonus, 2);

    assert.equal(source.system.equipped, true);

    assert.equal(created.length, 1);

    assert.equal(created[0].documentType, "Item");

    assert.equal(created[0].data[0]._id, undefined);

    assert.equal(created[0].data[0].folder, null);

    assert.deepEqual(sheet.nativeDrops, []);

    copy.system.defenseBonus = 5;

    assert.equal(source.system.defenseBonus, 2);
  });

  it("conserve l'état équipé lors d'un dépôt sur le même acteur", async () => {
    const { sheet, actor, created } = createSheet();

    const item = new MockItem({
      parent: actor,

      system: {
        quantity: 1,
        equipped: true,
      },
    });

    const result = await sheet._onDropItem({}, item);

    assert.equal(result, item);
    assert.equal(item.system.equipped, true);
    assert.deepEqual(created, []);
    assert.deepEqual(sheet.nativeDrops, []);
  });
});

// --------------------------------------------------
// Contrats des interfaces
// --------------------------------------------------

describe("Acteurs — Contrats de défense", () => {
  it("réserve la modification de la défense de base aux PNJ", () => {
    const character = readTemplate("actors/character-sheet.hbs");

    const npc = readTemplate("actors/npc-sheet.hbs");

    assert.doesNotMatch(character, /name=["']system\.baseDefense["']/);

    assert.match(npc, /name=["']system\.baseDefense["']/);
  });

  it("affiche les trois composantes de la défense", () => {
    for (const path of ["actors/character-sheet.hbs", "actors/npc-sheet.hbs"]) {
      const template = readTemplate(path);

      assert.match(template, /\{\{system\.defense\}\}/);

      assert.match(template, /\{\{system\.baseDefense\}\}/);

      assert.match(template, /\{\{system\.armorDefenseBonus\}\}/);

      assert.match(template, /name=["']system\.defenseAdjustment["']/);
    }
  });

  it("ne permet plus de modifier directement la défense finale", () => {
    for (const path of ["actors/character-sheet.hbs", "actors/npc-sheet.hbs"]) {
      const template = readTemplate(path);

      assert.doesNotMatch(template, /name=["']system\.defense["']/);

      assert.doesNotMatch(template, /name=["']system\.defenseBonus["']/);
    }
  });

  it("utilise une commande d'équipement dédiée", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.match(template, /data-item-command=["']toggle-equipment["']/);

    assert.match(template, /\{\{#unless canToggleEquipment\}\}/);

    assert.match(template, /aria-pressed=/);
  });
});

function createAttackSheet({
  type = "character",
  editable = true,
  isOwner = true,
  equipped = true,
  weaponType = "manufactured",
} = {}) {
  const item = new MockItem({
    id: "sword",
    name: "Épée",
    type: "weapon",

    system: {
      quantity: 1,
      weight: 2,
      damage: 4,
      weaponType,
      attackType: "melee",
      range: null,
      equipped,
    },
  });

  const context = createSheet({
    type,
    editable,
    isOwner,
    items: [item],
  });

  item.parent = context.actor;
  item.uuid = `${context.actor.uuid}.Item.${item.id}`;

  return {
    ...context,
    item,
  };
}

describe("Acteurs — Attaques disponibles", () => {
  it("propose les mains nues sans arme", async () => {
    const { sheet } = createSheet();

    const context = await sheet._prepareContext({});

    assert.deepEqual(
      context.attackWeapons.map((weapon) => weapon.selection),
      ["unarmed"],
    );
  });

  it("propose une arme manufacturée équipée", async () => {
    const { sheet, item } = createAttackSheet();

    const context = await sheet._prepareContext({});

    assert.deepEqual(
      context.attackWeapons.map((weapon) => weapon.selection),
      [item.uuid, "unarmed"],
    );
  });

  it("exclut une arme manufacturée non équipée", async () => {
    const { sheet } = createAttackSheet({
      equipped: false,
    });

    const context = await sheet._prepareContext({});

    assert.deepEqual(
      context.attackWeapons.map((weapon) => weapon.selection),
      ["unarmed"],
    );
  });

  it("propose les armes naturelles", async () => {
    const { sheet, item } = createAttackSheet({
      weaponType: "natural",
      equipped: false,
    });

    const context = await sheet._prepareContext({});

    assert.deepEqual(
      context.attackWeapons.map((weapon) => weapon.selection),
      [item.uuid, "unarmed"],
    );
  });

  it("actualise la liste après déséquipement", async () => {
    const { sheet, item } = createAttackSheet();

    const before = await sheet._prepareContext({});

    assert.equal(before.attackWeapons.length, 2);

    item.system.equipped = false;

    const after = await sheet._prepareContext({});

    assert.equal(after.attackWeapons.length, 1);
  });

  it("actualise la disponibilité dans l'inventaire", async () => {
    const { sheet, item } = createAttackSheet();

    const before = await sheet._prepareContext({});

    const groupBefore = before.inventory.inventoryGroups.find(
      (group) => group.id === "weapons",
    );

    assert.equal(groupBefore.items[0].canAttack, true);

    item.system.equipped = false;

    const after = await sheet._prepareContext({});

    const groupAfter = after.inventory.inventoryGroups.find(
      (group) => group.id === "weapons",
    );

    assert.equal(groupAfter.items[0].canAttack, false);
  });
});

describe("Acteurs — Commandes d'attaque", () => {
  for (const [type, withFeatDie] of [
    ["character", true],
    ["npc", false],
  ]) {
    it(`attaque depuis l'inventaire pour ${type}`, async () => {
      const { sheet, actor, item } = createAttackSheet({ type });

      const event = await dispatchItemCommand(
        attachListeners(sheet),
        "attack-item",
        {
          itemId: item.id,
        },
      );

      assert.equal(event.defaultPrevented, true);

      assert.deepEqual(rollCalls, [
        [
          actor.system,
          withFeatDie,
          "attack",
          {
            weaponUuid: item.uuid,
          },
        ],
      ]);
    });

    it(`attaque depuis l'onglet Actions pour ${type}`, async () => {
      const { sheet, actor, item } = createAttackSheet({ type });

      await dispatchItemCommand(attachListeners(sheet), "attack-weapon", {
        weaponSelection: item.uuid,
      });

      assert.deepEqual(rollCalls, [
        [
          actor.system,
          withFeatDie,
          "attack",
          {
            weaponUuid: item.uuid,
          },
        ],
      ]);
    });

    it(`attaque à mains nues pour ${type}`, async () => {
      const { sheet, actor } = createAttackSheet({ type });

      await dispatchItemCommand(attachListeners(sheet), "attack-weapon", {
        weaponSelection: "unarmed",
      });

      assert.deepEqual(rollCalls, [
        [
          actor.system,
          withFeatDie,
          "attack",
          {
            weaponUuid: null,
          },
        ],
      ]);
    });
  }

  it("ignore une sélection vide", async () => {
    const { sheet } = createAttackSheet();

    await dispatchItemCommand(attachListeners(sheet), "attack-weapon", {
      weaponSelection: "",
    });

    assert.deepEqual(rollCalls, []);
  });

  it("ignore une sélection absente", async () => {
    const { sheet } = createAttackSheet();

    await dispatchItemCommand(attachListeners(sheet), "attack-weapon");

    assert.deepEqual(rollCalls, []);
  });

  it("ignore un Item introuvable", async () => {
    const { sheet } = createAttackSheet();

    await dispatchItemCommand(attachListeners(sheet), "attack-item", {
      itemId: "unknown",
    });

    assert.deepEqual(rollCalls, []);
  });

  for (const permissions of [{ editable: false }, { isOwner: false }]) {
    it(`refuse les attaques sans permission : ${JSON.stringify(permissions)}`, async () => {
      const { sheet, item } = createAttackSheet(permissions);

      const attackButton = new MockElement();

      const root = attachListeners(sheet, {
        "#attack": [attackButton],
      });

      await attackButton.fire("click");

      await dispatchItemCommand(root, "attack-item", {
        itemId: item.id,
      });

      await dispatchItemCommand(root, "attack-weapon", {
        weaponSelection: item.uuid,
      });

      assert.deepEqual(rollCalls, []);
    });
  }

  it("ignore une commande d'attaque désactivée", async () => {
    const { sheet, item } = createAttackSheet();

    const control = new MockHTMLButtonElement({
      itemCommand: "attack-weapon",
      weaponSelection: item.uuid,
    });

    control.disabled = true;

    control.closestMatches.set("[data-item-command]", control);

    await attachListeners(sheet).fire("click", {
      target: control,
    });

    assert.deepEqual(rollCalls, []);
    assert.equal(control.disabled, true);
  });

  it("réactive le bouton après une attaque", async () => {
    const { sheet, item } = createAttackSheet();

    const control = new MockHTMLButtonElement({
      itemCommand: "attack-weapon",
      weaponSelection: item.uuid,
    });

    control.closestMatches.set("[data-item-command]", control);

    await attachListeners(sheet).fire("click", {
      target: control,
    });

    assert.equal(rollCalls.length, 1);
    assert.equal(control.disabled, false);
  });
});

describe("Acteurs — Contrats des interfaces d'attaque", () => {
  it("enregistre le template des attaques disponibles", () => {
    assert.ok(
      ACTOR_ITEM_TEMPLATES.includes(
        "systems/septaris/templates/actors/parts/attack-list.hbs",
      ),
    );
  });

  it("intègre les attaques disponibles à l'onglet Actions", () => {
    const template = readTemplate("actors/parts/actions.hbs");

    assert.match(template, /attack-list\.hbs/);
  });

  it("utilise une commande d'attaque par arme disponible", () => {
    const template = readTemplate("actors/parts/attack-list.hbs");

    assert.match(template, /data-item-command="attack-weapon"/);

    assert.match(template, /data-weapon-selection="{{selection}}"/);

    assert.ok(template.includes("{{#if ../canManageItems}}"));
  });

  it("conditionne les attaques depuis l'inventaire", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.match(template, /{{#if canAttack}}/);

    assert.match(template, /data-item-command="attack-item"/);
  });

  it("ne déclenche pas la soumission du formulaire pour une attaque", () => {
    for (const path of ["actors/character-sheet.hbs", "actors/npc-sheet.hbs"]) {
      const template = readTemplate(path);

      assert.match(template, /<button\s+type="button"\s+id="attack"/);
    }
  });

  it("utilise des boutons pour ouvrir les fiches Item", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.doesNotMatch(template, /href=["']#["']/);

    const buttons = [
      ...template.matchAll(/<button\b[^>]*data-item-command="open"/g),
    ];

    assert.equal(buttons.length, 2);

    for (const button of buttons) {
      assert.match(button[0], /type="button"/);
    }
  });

  it("n'ajoute aucune commande d'attaque aux fiches Item", () => {
    for (const path of ["items/item-sheet.hbs", "items/weapon.hbs"]) {
      const template = readTemplate(path);

      assert.doesNotMatch(template, /data-item-command="attack-(item|weapon)"/);
    }
  });
});
