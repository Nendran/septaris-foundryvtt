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
// Mocks des messages de chat
// --------------------------------------------------

const chatMessages = [];
const renderedTemplates = [];
const appliedChatModes = [];

let chatMode = "public";
let chatHandler = async () => ({ id: "chat-test" });

globalThis.CONFIG ??= {};

globalThis.CONFIG.ChatMessage = {
  modes: {
    public: { label: "Public" },
    blind: { label: "Blind" },
  },
};

globalThis.CONST ??= {};

globalThis.CONST.CHAT_MESSAGE_STYLES = {
  OTHER: 0,
};

globalThis.game.settings = {
  get: () => chatMode,
};

globalThis.foundry.applications.handlebars = {
  async renderTemplate(path, data) {
    renderedTemplates.push({
      path,
      data: structuredClone(data),
    });

    return "<div>Consommable utilisé</div>";
  },
};

globalThis.ChatMessage = {
  getSpeaker({ actor }) {
    return {
      actor: actor.uuid,
    };
  },

  applyMode(_data, mode) {
    appliedChatModes.push(mode);
  },

  async create(data) {
    chatMessages.push(structuredClone(data));

    return chatHandler(data);
  },
};

const enrichCalls = [];

globalThis.foundry.applications.ux = {
  TextEditor: {
    async enrichHTML(content, options) {
      enrichCalls.push({
        content,
        options,
      });

      return content;
    },
  },
};

// --------------------------------------------------
// Isolation du module de résolution
// --------------------------------------------------

const rollCalls = [];

globalThis.__septarisTestRollCalls = rollCalls;

globalThis.__septarisTestRollHandler = async () => undefined;

const actorSheetUrl = new URL(
  "../scripts/sheets/actor-sheet.js",
  import.meta.url,
).href;

const mockRollUrl = `data:text/javascript,${encodeURIComponent(`
    export async function roll(...args) {
      globalThis.__septarisTestRollCalls.push(args);

      return globalThis.__septarisTestRollHandler(...args);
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
  globalThis.__septarisTestRollHandler = async () => undefined;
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

// --------------------------------------------------
// Ajout des Item
// --------------------------------------------------

describe("Acteurs — Ajout des Item", () => {
  it("n'affiche aucun bouton de création dans les groupes", () => {
    const template = readTemplate("actors/parts/item-group.hbs");

    assert.ok(!template.includes('data-item-command="create"'));
    assert.ok(!template.includes("actor-item-add"));
    assert.ok(!template.includes("SEPTARIS.Inventory.AddItem"));
  });

  for (const type of ["character", "npc"]) {
    it(`ignore les anciennes commandes de création pour ${type}`, async () => {
      const { sheet, created } = createSheet({ type });

      await dispatchItemCommand(attachListeners(sheet), "create", {
        groupId: "equipment",
      });

      assert.deepEqual(created, []);
    });
  }

  for (const type of ["character", "npc"]) {
    for (const itemType of [
      "weapon",
      "armor",
      "equipment",
      "consumable",
      "ability",
      "action",
    ]) {
      it(`accepte le dépôt d'un Item ${itemType} pour ${type}`, async () => {
        const { sheet } = createSheet({ type });

        const item = new MockItem({
          type: itemType,
        });

        const event = {};

        await sheet._onDropItem(event, item);

        assert.deepEqual(sheet.nativeDrops, [{ event, item }]);
      });
    }
  }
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
// --------------------------------------------------
// Helpers spécifiques aux consommables
// --------------------------------------------------

function createConsumableSheet({
  quantity = 3,
  itemOwner = true,
  itemType = "consumable",
  ...options
} = {}) {
  const itemUpdates = [];

  chatMessages.length = 0;
  renderedTemplates.length = 0;
  appliedChatModes.length = 0;

  chatMode = "public";
  chatHandler = async () => ({ id: "chat-test" });

  const item = new MockItem({
    type: itemType,
    name: "Potion de test",
    isOwner: itemOwner,

    system: {
      quantity,
      weight: 0.25,
      effect: "<p>Effet de test.</p>",
      actionType: "minor",
    },
  });

  const context = createSheet({
    ...options,
    items: [item],
  });

  item.parent = context.actor;

  item.update = async (data) => {
    itemUpdates.push(structuredClone(data));

    item.system.quantity = data["system.quantity"];

    return item;
  };

  return {
    ...context,
    item,
    itemUpdates,
    root: attachListeners(context.sheet),
  };
}
describe("Acteurs — Utilisation des consommables", () => {
  for (const type of ["character", "npc"]) {
    it(`utilise un consommable pour ${type}`, async () => {
      const { root, item, itemUpdates } = createConsumableSheet({ type });

      await dispatchItemCommand(root, "consume", {
        itemId: item.id,
      });

      assert.equal(item.system.quantity, 2);
      assert.equal(confirmCalls.length, 1);

      assert.deepEqual(itemUpdates, [{ "system.quantity": 2 }]);

      assert.equal(chatMessages.length, 1);
    });
  }

  it("conserve le consommable après utilisation du dernier exemplaire", async () => {
    const { root, item, collection, deleted } = createConsumableSheet({
      quantity: 1,
    });

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.equal(item.system.quantity, 0);
    assert.equal(collection.get(item.id), item);
    assert.deepEqual(deleted, []);
    assert.equal(chatMessages.length, 1);
  });

  it("refuse un consommable épuisé", async () => {
    const { root, item, itemUpdates } = createConsumableSheet({ quantity: 0 });

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.deepEqual(itemUpdates, []);
    assert.deepEqual(chatMessages, []);
    assert.deepEqual(confirmCalls, []);

    assert.ok(
      notifications.some(
        ({ message }) => message === "SEPTARIS.Consumable.Empty",
      ),
    );
  });

  it("refuse une quantité invalide", async () => {
    const { root, item, itemUpdates } = createConsumableSheet({ quantity: -1 });

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.deepEqual(itemUpdates, []);
    assert.deepEqual(chatMessages, []);
  });

  it("refuse un Item non consommable", async () => {
    const { root, item, itemUpdates } = createConsumableSheet({
      itemType: "equipment",
    });

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.deepEqual(itemUpdates, []);
    assert.deepEqual(chatMessages, []);
  });

  it("ignore un Item introuvable", async () => {
    const { root, itemUpdates } = createConsumableSheet();

    await dispatchItemCommand(root, "consume", {
      itemId: "unknown",
    });

    assert.deepEqual(itemUpdates, []);
    assert.deepEqual(chatMessages, []);
  });

  it("ne consomme rien lorsque la confirmation est annulée", async () => {
    const { root, item, itemUpdates } = createConsumableSheet();

    confirmHandler = async () => false;

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.equal(item.system.quantity, 3);
    assert.deepEqual(itemUpdates, []);
    assert.deepEqual(chatMessages, []);
  });

  it("actualise le poids de l'inventaire", async () => {
    const { root, sheet, item } = createConsumableSheet();

    const before = await sheet._prepareContext({});

    assert.equal(before.inventory.totalWeight, 0.75);

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    const after = await sheet._prepareContext({});

    assert.equal(after.inventory.totalWeight, 0.5);
  });
});

describe("Acteurs — Sécurité de la consommation", () => {
  for (const options of [
    { editable: false },
    { isOwner: false },
    { itemOwner: false },
  ]) {
    it(`refuse une consommation sans permission : ${JSON.stringify(options)}`, async () => {
      const { root, item, itemUpdates } = createConsumableSheet(options);

      await dispatchItemCommand(root, "consume", {
        itemId: item.id,
      });

      assert.deepEqual(itemUpdates, []);
      assert.deepEqual(chatMessages, []);
      assert.deepEqual(confirmCalls, []);
    });
  }

  it("revérifie les permissions après confirmation", async () => {
    const { root, sheet, item, itemUpdates } = createConsumableSheet();

    confirmHandler = async () => {
      sheet.isEditable = false;

      return true;
    };

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.deepEqual(itemUpdates, []);
    assert.deepEqual(chatMessages, []);
  });

  it("ignore un consommable supprimé pendant la confirmation", async () => {
    const { root, item, collection, itemUpdates } = createConsumableSheet();

    confirmHandler = async () => {
      collection.delete(item.id);

      return true;
    };

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.deepEqual(itemUpdates, []);
    assert.deepEqual(chatMessages, []);
  });

  it("relit la quantité après confirmation", async () => {
    const { root, item, itemUpdates } = createConsumableSheet();

    confirmHandler = async () => {
      item.system.quantity = 1;

      return true;
    };

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.deepEqual(itemUpdates, [{ "system.quantity": 0 }]);
  });

  it("refuse un consommable épuisé pendant la confirmation", async () => {
    const { root, item, itemUpdates } = createConsumableSheet();

    confirmHandler = async () => {
      item.system.quantity = 0;

      return true;
    };

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.deepEqual(itemUpdates, []);
    assert.deepEqual(chatMessages, []);
  });

  it("empêche deux consommations simultanées depuis la même fiche", async () => {
    const { root, item, itemUpdates } = createConsumableSheet();

    const { promise, resolve } = Promise.withResolvers();

    confirmHandler = () => promise;

    const first = dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    const second = dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    resolve(true);

    await Promise.all([first, second]);

    assert.equal(confirmCalls.length, 1);
    assert.equal(itemUpdates.length, 1);
    assert.equal(item.system.quantity, 2);
    assert.equal(chatMessages.length, 1);
  });

  it("libère le verrou après annulation", async () => {
    const { root, item } = createConsumableSheet();

    confirmHandler = async () => false;

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    confirmHandler = async () => true;

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.equal(item.system.quantity, 2);
    assert.equal(confirmCalls.length, 2);
    assert.equal(chatMessages.length, 1);
  });
});
describe("Acteurs — Messages de consommation", () => {
  it("transmet les informations du consommable au template", async () => {
    const { root, item } = createConsumableSheet();

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.deepEqual(renderedTemplates, [
      {
        path: "systems/septaris/templates/chat/consumable.hbs",
        data: {
          name: "Potion de test",
          img: "icons/svg/item-bag.svg",
          effect: "<p>Effet de test.</p>",
          actionType: "SEPTARIS.Item.ActionType.minor",
          remainingQuantity: 2,
        },
      },
    ]);
  });

  it("respecte le mode de visibilité configuré", async () => {
    const { root, item } = createConsumableSheet();

    chatMode = "blind";

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.deepEqual(appliedChatModes, ["blind"]);
    assert.equal(chatMessages.length, 1);
  });

  it("ne publie aucun message si la modification est refusée", async () => {
    const { root, item } = createConsumableSheet();

    item.update = async () => undefined;

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.equal(item.system.quantity, 3);
    assert.deepEqual(chatMessages, []);

    assert.ok(
      notifications.some(
        ({ message }) => message === "SEPTARIS.Consumable.UpdateFailed",
      ),
    );
  });

  it("conserve la consommation si le message est refusé", async () => {
    const { root, item } = createConsumableSheet();

    chatHandler = async () => undefined;

    await dispatchItemCommand(root, "consume", {
      itemId: item.id,
    });

    assert.equal(item.system.quantity, 2);

    assert.ok(
      notifications.some(
        ({ message }) => message === "SEPTARIS.Consumable.ChatFailed",
      ),
    );
  });
});
describe("Acteurs — Interface des consommables", () => {
  it("affiche une commande dédiée aux consommables", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.match(template, /data-item-command="consume"/);
    assert.ok(template.includes("{{#if isConsumable}}"));
  });

  it("désactive la commande lorsque le consommable est épuisé", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.match(
      template,
      /{{#unless canUseConsumable}}\s*disabled\s*{{\/unless}}/,
    );
  });

  it("dispose d'un template de message de consommation", () => {
    const template = readTemplate("chat/consumable.hbs");

    assert.ok(template.includes("{{name}}"));
    assert.ok(template.includes("{{{effect}}}"));
    assert.ok(template.includes("{{localize actionType}}"));
    assert.ok(template.includes("{{remainingQuantity}}"));
  });
});

// --------------------------------------------------
// Helpers spécifiques aux aptitudes
// --------------------------------------------------

function createAbilitySheet({
  activation = "active",
  actionType = "major",
  itemOwner = true,
  itemType = "ability",
  system = {},
  ...options
} = {}) {
  const itemUpdates = [];

  chatMessages.length = 0;
  renderedTemplates.length = 0;
  appliedChatModes.length = 0;
  enrichCalls.length = 0;

  chatMode = "public";
  chatHandler = async () => ({ id: "chat-test" });

  const item = new MockItem({
    type: itemType,
    name: "Aptitude de test",
    isOwner: itemOwner,

    system: {
      activation,
      actionType,

      cost: 8,
      usageCost: "Une ressource de test",

      condition: "<p>Condition de test.</p>",
      effect: "<p>Effet de test.</p>",

      ...system,
    },
  });

  const context = createSheet({
    ...options,
    items: [item],
  });

  item.parent = context.actor;

  item.update = async (data) => {
    itemUpdates.push(structuredClone(data));

    return item;
  };

  return {
    ...context,
    item,
    itemUpdates,
    root: attachListeners(context.sheet),
  };
}

describe("Acteurs — Consultation des aptitudes", () => {
  for (const type of ["character", "npc"]) {
    for (const [activation, actionType, groupId] of [
      ["passive", "none", "passiveAbilities"],
      ["active", "major", "activeAbilities"],
      ["reaction", "reaction", "reactionAbilities"],
    ]) {
      it(`prépare les détails ${activation} pour ${type}`, async () => {
        const { sheet, item } = createAbilitySheet({
          type,
          activation,
          actionType,
        });

        const context = await sheet._prepareContext({});

        const group = context.inventory.abilityGroups.find(
          (entry) => entry.id === groupId,
        );

        const row = group.items.find((entry) => entry.id === item.id);

        assert.equal(row.abilityDetails.condition, "<p>Condition de test.</p>");

        assert.equal(row.abilityDetails.effect, "<p>Effet de test.</p>");

        assert.deepEqual(row.abilityDetails.properties, [
          {
            label: "SEPTARIS.Item.Field.UsageCost",
            value: "Une ressource de test",
          },
        ]);
      });
    }
  }

  it("permet la consultation en lecture seule", async () => {
    const { sheet } = createAbilitySheet({
      editable: false,
      isOwner: false,
      itemOwner: false,
    });

    const context = await sheet._prepareContext({});

    const group = context.inventory.abilityGroups.find(
      (entry) => entry.id === "activeAbilities",
    );

    assert.equal(context.canManageItems, false);
    assert.ok(group.items[0].abilityDetails);

    assert.equal(enrichCalls.length, 2);

    for (const call of enrichCalls) {
      assert.equal(call.options.secrets, false);
    }
  });

  it("respecte les permissions de lecture des sections secrètes", async () => {
    const { sheet, item } = createAbilitySheet();

    await sheet._prepareContext({});

    assert.equal(enrichCalls.length, 2);

    for (const call of enrichCalls) {
      assert.equal(call.options.secrets, true);
      assert.equal(call.options.relativeTo, item);
    }
  });
});

describe("Acteurs — Activation des aptitudes", () => {
  for (const type of ["character", "npc"]) {
    for (const [activation, actionType] of [
      ["active", "major"],
      ["active", "minor"],
      ["active", "movement"],
      ["reaction", "reaction"],
    ]) {
      it(`active une aptitude ${activation}/${actionType} pour ${type}`, async () => {
        const { root, item, itemUpdates, updates, created, deleted } =
          createAbilitySheet({
            type,
            activation,
            actionType,
          });

        const original = structuredClone(item.system);

        await dispatchItemCommand(root, "activate-ability", {
          itemId: item.id,
        });

        assert.equal(confirmCalls.length, 1);
        assert.equal(chatMessages.length, 1);

        assert.deepEqual(item.system, original);

        assert.deepEqual(itemUpdates, []);
        assert.deepEqual(updates, []);
        assert.deepEqual(created, []);
        assert.deepEqual(deleted, []);
        assert.deepEqual(rollCalls, []);
      });
    }
  }

  for (const [activation, actionType] of [
    ["passive", "none"],
    ["active", "none"],
    ["active", "reaction"],
    ["reaction", "major"],
    ["unknown", "major"],
  ]) {
    it(`refuse une aptitude ${activation}/${actionType}`, async () => {
      const { root, item } = createAbilitySheet({
        activation,
        actionType,
      });

      await dispatchItemCommand(root, "activate-ability", {
        itemId: item.id,
      });

      assert.deepEqual(confirmCalls, []);
      assert.deepEqual(chatMessages, []);

      assert.ok(
        notifications.some(
          ({ message }) => message === "SEPTARIS.Ability.InvalidConfiguration",
        ),
      );
    });
  }

  it("refuse l'activation d'un Item non aptitude", async () => {
    const { root, item } = createAbilitySheet({
      itemType: "equipment",
    });

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.deepEqual(confirmCalls, []);
    assert.deepEqual(chatMessages, []);
  });

  it("ignore un Item introuvable", async () => {
    const { root } = createAbilitySheet();

    await dispatchItemCommand(root, "activate-ability", {
      itemId: "unknown",
    });

    assert.deepEqual(confirmCalls, []);
    assert.deepEqual(chatMessages, []);
  });

  it("ne publie rien lorsque la confirmation est annulée", async () => {
    const { root, item } = createAbilitySheet();

    confirmHandler = async () => false;

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.equal(confirmCalls.length, 1);
    assert.deepEqual(chatMessages, []);
  });
});

describe("Acteurs — Sécurité de l'activation", () => {
  for (const options of [
    { editable: false },
    { isOwner: false },
    { itemOwner: false },
  ]) {
    it(`refuse une activation sans permission : ${JSON.stringify(options)}`, async () => {
      const { root, item } = createAbilitySheet(options);

      await dispatchItemCommand(root, "activate-ability", {
        itemId: item.id,
      });

      assert.deepEqual(confirmCalls, []);
      assert.deepEqual(chatMessages, []);
    });
  }

  it("revérifie les permissions de l'acteur après confirmation", async () => {
    const { root, sheet, item } = createAbilitySheet();

    confirmHandler = async () => {
      sheet.isEditable = false;

      return true;
    };

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.deepEqual(chatMessages, []);
  });

  it("revérifie les permissions de l'Item après confirmation", async () => {
    const { root, item } = createAbilitySheet();

    confirmHandler = async () => {
      item.isOwner = false;

      return true;
    };

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.deepEqual(chatMessages, []);
  });

  it("ignore une aptitude supprimée pendant la confirmation", async () => {
    const { root, item, collection } = createAbilitySheet();

    confirmHandler = async () => {
      collection.delete(item.id);

      return true;
    };

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.deepEqual(chatMessages, []);
  });

  it("revérifie le mode de fonctionnement après confirmation", async () => {
    const { root, item } = createAbilitySheet();

    confirmHandler = async () => {
      item.system.activation = "passive";
      item.system.actionType = "none";

      return true;
    };

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.deepEqual(chatMessages, []);
  });

  it("relit la ressource d'action après confirmation", async () => {
    const { root, item } = createAbilitySheet();

    confirmHandler = async () => {
      item.system.actionType = "minor";

      return true;
    };

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.equal(chatMessages.length, 1);

    assert.equal(
      renderedTemplates[0].data.actionType,
      "SEPTARIS.Item.ActionType.minor",
    );
  });
});

describe("Acteurs — Verrouillage des aptitudes", () => {
  it("empêche deux activations simultanées de la même aptitude", async () => {
    const { root, item } = createAbilitySheet();

    const { promise, resolve } = Promise.withResolvers();

    confirmHandler = () => promise;

    const first = dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    const second = dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    resolve(true);

    await Promise.all([first, second]);

    assert.equal(confirmCalls.length, 1);
    assert.equal(chatMessages.length, 1);
  });

  it("libère le verrou après annulation", async () => {
    const { root, item } = createAbilitySheet();

    confirmHandler = async () => false;

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    confirmHandler = async () => true;

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.equal(confirmCalls.length, 2);
    assert.equal(chatMessages.length, 1);
  });

  it("autorise deux utilisations successives", async () => {
    const { root, item } = createAbilitySheet();

    for (let index = 0; index < 2; index++) {
      await dispatchItemCommand(root, "activate-ability", {
        itemId: item.id,
      });
    }

    assert.equal(confirmCalls.length, 2);
    assert.equal(chatMessages.length, 2);
  });
});

describe("Acteurs — Messages d'utilisation des aptitudes", () => {
  it("transmet les informations d'utilisation au template", async () => {
    const { root, item } = createAbilitySheet({
      activation: "reaction",
      actionType: "reaction",

      system: {
        trigger: "Déclencheur de test",
        frequency: "Une fois par cycle",
        duration: "Un cycle",
      },
    });

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.deepEqual(renderedTemplates, [
      {
        path: "systems/septaris/templates/chat/ability.hbs",

        data: {
          name: "Aptitude de test",
          img: "icons/svg/item-bag.svg",

          activation: "SEPTARIS.Item.Activation.reaction",

          actionType: "SEPTARIS.Item.ActionType.reaction",

          condition: "<p>Condition de test.</p>",
          effect: "<p>Effet de test.</p>",

          properties: [
            {
              label: "SEPTARIS.Item.Field.Trigger",
              value: "Déclencheur de test",
            },
            {
              label: "SEPTARIS.Item.Field.UsageCost",
              value: "Une ressource de test",
            },
            {
              label: "SEPTARIS.Item.Field.Frequency",
              value: "Une fois par cycle",
            },
            {
              label: "SEPTARIS.Item.Field.Duration",
              value: "Un cycle",
            },
          ],
        },
      },
    ]);
  });

  it("respecte le mode de visibilité configuré", async () => {
    const { root, item } = createAbilitySheet();

    chatMode = "blind";

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.deepEqual(appliedChatModes, ["blind"]);
    assert.equal(chatMessages.length, 1);
  });

  it("demande l'exclusion des sections secrètes dans le chat", async () => {
    const { root, item } = createAbilitySheet();

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.equal(enrichCalls.length, 2);

    for (const call of enrichCalls) {
      assert.equal(call.options.secrets, false);
      assert.equal(call.options.relativeTo, item);
    }
  });

  it("signale un échec de publication", async () => {
    const { root, item, updates, itemUpdates } = createAbilitySheet();

    chatHandler = async () => undefined;

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.deepEqual(updates, []);
    assert.deepEqual(itemUpdates, []);

    assert.ok(
      notifications.some(
        ({ message }) => message === "SEPTARIS.Inventory.OperationFailed",
      ),
    );
  });

  it("libère le verrou après un échec de publication", async () => {
    const { root, item } = createAbilitySheet();

    chatHandler = async () => undefined;

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    chatHandler = async () => ({ id: "chat-test" });

    await dispatchItemCommand(root, "activate-ability", {
      itemId: item.id,
    });

    assert.equal(confirmCalls.length, 2);
    assert.equal(chatMessages.length, 2);
  });
});

describe("Acteurs — Interface des aptitudes", () => {
  it("dispose d'une commande dédiée à l'activation", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.ok(template.includes("{{#if isActivatableAbility}}"));

    assert.match(template, /data-item-command="activate-ability"/);
  });

  it("désactive les aptitudes mal configurées", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.match(
      template,
      /{{#unless canActivateAbility}}\s*disabled\s*{{\/unless}}/,
    );
  });

  it("affiche les informations d'utilisation", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.ok(template.includes("{{#if abilityDetails}}"));

    assert.ok(template.includes("{{#each abilityDetails.properties}}"));

    assert.ok(template.includes("{{{abilityDetails.condition}}}"));

    assert.ok(template.includes("{{{abilityDetails.effect}}}"));
  });

  it("n'utilise plus les anciens détails passifs", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.ok(!template.includes("passiveDetails"));
  });

  it("dispose d'un template de publication complet", () => {
    const template = readTemplate("chat/ability.hbs");

    assert.ok(template.includes("{{name}}"));
    assert.ok(template.includes("{{localize activation}}"));
    assert.ok(template.includes("{{localize actionType}}"));
    assert.ok(template.includes("{{#each properties}}"));
    assert.ok(template.includes("{{{condition}}}"));
    assert.ok(template.includes("{{{effect}}}"));

    assert.ok(template.includes("SEPTARIS.Ability.ManualApplication"));
  });

  it("mutualise les classes des cartes de chat", () => {
    for (const path of ["chat/ability.hbs", "chat/consumable.hbs"]) {
      const template = readTemplate(path);

      for (const className of [
        "septaris-item-use-card",
        "septaris-item-use-header",
        "septaris-item-use-name",
        "septaris-item-use-body",
        "septaris-item-use-footer",
      ]) {
        assert.ok(template.includes(className));
      }
    }
  });
});

// --------------------------------------------------
// Helpers spécifiques aux actions
// --------------------------------------------------

function createActionSheet({
  actionType = "major",
  resolution = "none",
  itemOwner = true,
  itemType = "action",
  system = {},
  ...options
} = {}) {
  const itemUpdates = [];

  chatMessages.length = 0;
  renderedTemplates.length = 0;
  appliedChatModes.length = 0;
  enrichCalls.length = 0;

  chatMode = "public";
  chatHandler = async () => ({ id: "chat-test" });

  const item = new MockItem({
    type: itemType,
    name: "Action de test",
    isOwner: itemOwner,

    system: {
      actionType,
      resolution,

      condition: "<p>Condition de test.</p>",
      effect: "<p>Effet de test.</p>",

      ...system,
    },
  });

  const context = createSheet({
    ...options,
    items: [item],
  });

  item.parent = context.actor;

  item.update = async (data) => {
    itemUpdates.push(structuredClone(data));

    return item;
  };

  const root = attachListeners(context.sheet);

  return {
    ...context,
    item,
    itemUpdates,
    root,

    use: () =>
      dispatchItemCommand(root, "use-action", {
        itemId: item.id,
      }),
  };
}

describe("Acteurs — Consultation des actions", () => {
  for (const type of ["character", "npc"]) {
    for (const actionType of [
      "none",
      "major",
      "minor",
      "movement",
      "reaction",
    ]) {
      it(`prépare une action ${actionType} pour ${type}`, async () => {
        const { sheet, item } = createActionSheet({
          type,
          actionType,
        });

        const context = await sheet._prepareContext({});

        const group = context.inventory.actionGroups.find(
          (entry) => entry.id === `actions-${actionType}`,
        );

        const row = group.items.find((entry) => entry.id === item.id);

        assert.deepEqual(row.actionDetails, {
          condition: "<p>Condition de test.</p>",
          effect: "<p>Effet de test.</p>",
        });

        assert.equal(row.canUseAction, true);
      });
    }
  }

  it("permet la consultation en lecture seule", async () => {
    const { sheet } = createActionSheet({
      editable: false,
      isOwner: false,
      itemOwner: false,
    });

    const context = await sheet._prepareContext({});

    const group = context.inventory.actionGroups.find(
      (entry) => entry.id === "actions-major",
    );

    assert.equal(context.canManageItems, false);
    assert.ok(group.items[0].actionDetails);

    assert.equal(enrichCalls.length, 2);

    for (const call of enrichCalls) {
      assert.equal(call.options.secrets, false);
    }
  });

  it("respecte les permissions de consultation des secrets", async () => {
    const { sheet, item } = createActionSheet();

    await sheet._prepareContext({});

    assert.equal(enrichCalls.length, 2);

    for (const call of enrichCalls) {
      assert.equal(call.options.secrets, true);
      assert.equal(call.options.relativeTo, item);
    }
  });

  it("ne prépare pas de détails d'action pour une arme naturelle", async () => {
    const { sheet } = createActionSheet({
      itemType: "weapon",

      system: {
        weaponType: "natural",
        quantity: 1,
        equipped: false,
        damage: 2,
      },
    });

    const context = await sheet._prepareContext({});

    const group = context.inventory.actionGroups.find(
      (entry) => entry.id === "naturalWeapons",
    );

    assert.equal(group.items.length, 1);
    assert.equal(group.items[0].actionDetails, undefined);
    assert.equal(group.items[0].isAction, false);
    assert.equal(enrichCalls.length, 0);
  });
});

describe("Acteurs — Actions sans résolution", () => {
  for (const type of ["character", "npc"]) {
    it(`publie une action sans jet pour ${type}`, async () => {
      const { use, item, itemUpdates, updates, created, deleted } =
        createActionSheet({ type });

      const original = structuredClone(item.system);

      await use();

      assert.equal(confirmCalls.length, 1);
      assert.equal(chatMessages.length, 1);

      assert.deepEqual(rollCalls, []);
      assert.deepEqual(itemUpdates, []);
      assert.deepEqual(updates, []);
      assert.deepEqual(created, []);
      assert.deepEqual(deleted, []);

      assert.deepEqual(item.system, original);
    });
  }

  it("ne publie rien après annulation", async () => {
    const { use } = createActionSheet();

    confirmHandler = async () => false;

    await use();

    assert.equal(confirmCalls.length, 1);
    assert.deepEqual(chatMessages, []);
    assert.deepEqual(rollCalls, []);
  });

  it("transmet les informations de l'action au template", async () => {
    const { use } = createActionSheet({
      actionType: "minor",
    });

    await use();

    assert.deepEqual(renderedTemplates, [
      {
        path: "systems/septaris/templates/chat/action.hbs",

        data: {
          name: "Action de test",
          img: "icons/svg/item-bag.svg",

          actionType: "SEPTARIS.Item.ActionType.minor",
          resolution: "SEPTARIS.Item.Resolution.none",

          condition: "<p>Condition de test.</p>",
          effect: "<p>Effet de test.</p>",
        },
      },
    ]);
  });

  it("respecte le mode de visibilité configuré", async () => {
    const { use } = createActionSheet();

    chatMode = "blind";

    await use();

    assert.deepEqual(appliedChatModes, ["blind"]);
    assert.equal(chatMessages.length, 1);
  });

  it("demande l'exclusion des secrets dans le chat", async () => {
    const { use, item } = createActionSheet();

    await use();

    assert.equal(enrichCalls.length, 2);

    for (const call of enrichCalls) {
      assert.equal(call.options.secrets, false);
      assert.equal(call.options.relativeTo, item);
    }
  });

  it("signale un échec de publication", async () => {
    const { use, updates, itemUpdates } = createActionSheet();

    chatHandler = async () => undefined;

    await use();

    assert.deepEqual(updates, []);
    assert.deepEqual(itemUpdates, []);

    assert.ok(
      notifications.some(
        ({ message }) => message === "SEPTARIS.Inventory.OperationFailed",
      ),
    );
  });
});

describe("Acteurs — Actions avec résolution", () => {
  for (const type of ["character", "npc"]) {
    for (const [resolution, expectedRollType] of [
      ["test", "default"],
      ["attack", "attack"],
    ]) {
      it(`lance ${resolution} pour ${type}`, async () => {
        const { use, actor, updates, itemUpdates } = createActionSheet({
          type,
          resolution,
        });

        await use();

        assert.equal(rollCalls.length, 1);

        const [system, withFeatDie, rollType, options] = rollCalls[0];

        assert.equal(system, actor.system);
        assert.equal(withFeatDie, type === "character");
        assert.equal(rollType, expectedRollType);

        assert.equal(options.action.name, "Action de test");

        assert.equal(typeof options.action.prepare, "function");

        assert.equal(options.weaponUuid, undefined);

        assert.deepEqual(confirmCalls, []);
        assert.deepEqual(chatMessages, []);
        assert.deepEqual(updates, []);
        assert.deepEqual(itemUpdates, []);
      });
    }
  }

  for (const resolution of ["test", "attack"]) {
    it(`prépare le contexte de résolution ${resolution}`, async () => {
      const { use, item } = createActionSheet({
        resolution,
      });

      let context;

      globalThis.__septarisTestRollHandler = async (...args) => {
        context = await args[3].action.prepare();
      };

      await use();

      assert.deepEqual(context, {
        name: "Action de test",
        img: "icons/svg/item-bag.svg",

        actionType: "SEPTARIS.Item.ActionType.major",

        resolution: `SEPTARIS.Item.Resolution.${resolution}`,

        condition: "<p>Condition de test.</p>",
        effect: "<p>Effet de test.</p>",
      });

      assert.equal(enrichCalls.length, 2);

      for (const call of enrichCalls) {
        assert.equal(call.options.secrets, false);
        assert.equal(call.options.relativeTo, item);
      }
    });
  }

  it("ne verrouille aucune arme pour une action d'attaque", async () => {
    const { use } = createActionSheet({
      resolution: "attack",
    });

    await use();

    assert.equal(rollCalls.length, 1);
    assert.equal(rollCalls[0][3].weaponUuid, undefined);
  });

  it("ne publie pas de carte supplémentaire après résolution", async () => {
    const { use } = createActionSheet({
      resolution: "test",
    });

    globalThis.__septarisTestRollHandler = async (...args) => {
      await args[3].action.prepare();

      return {
        roll: { total: 15 },
      };
    };

    await use();

    assert.equal(rollCalls.length, 1);

    // La publication appartient au moteur de résolution.
    assert.deepEqual(chatMessages, []);
    assert.deepEqual(renderedTemplates, []);
  });
});

describe("Acteurs — Sécurité des actions", () => {
  for (const options of [
    { editable: false },
    { isOwner: false },
    { itemOwner: false },
    { itemType: "equipment" },
    { actionType: "invalid" },
    { resolution: "invalid" },
  ]) {
    it(`refuse une utilisation invalide : ${JSON.stringify(options)}`, async () => {
      const { use } = createActionSheet(options);

      await use();

      assert.deepEqual(confirmCalls, []);
      assert.deepEqual(rollCalls, []);
      assert.deepEqual(chatMessages, []);
    });
  }

  it("ignore une action introuvable", async () => {
    const { root } = createActionSheet();

    await dispatchItemCommand(root, "use-action", {
      itemId: "unknown",
    });

    assert.deepEqual(confirmCalls, []);
    assert.deepEqual(rollCalls, []);
    assert.deepEqual(chatMessages, []);
  });

  for (const resolution of ["none", "test", "attack"]) {
    for (const [label, change] of [
      [
        "perte des permissions de modification",
        ({ sheet }) => {
          sheet.isEditable = false;
        },
      ],
      [
        "perte des permissions de l'Item",
        ({ item }) => {
          item.isOwner = false;
        },
      ],
      [
        "suppression de l'Item",
        ({ collection, item }) => {
          collection.delete(item.id);
        },
      ],
      [
        "changement de ressource",
        ({ item }) => {
          item.system.actionType = "minor";
        },
      ],
      [
        "changement de résolution",
        ({ item }) => {
          item.system.resolution =
            item.system.resolution === "attack" ? "test" : "attack";
        },
      ],
    ]) {
      it(`revérifie ${label} pour ${resolution}`, async () => {
        const context = createActionSheet({
          resolution,
        });

        let prepared;

        if (resolution === "none") {
          confirmHandler = async () => {
            change(context);

            return true;
          };
        } else {
          globalThis.__septarisTestRollHandler = async (...args) => {
            change(context);

            prepared = await args[3].action.prepare();
          };
        }

        await context.use();

        assert.deepEqual(chatMessages, []);
        assert.deepEqual(renderedTemplates, []);

        if (resolution !== "none") {
          assert.equal(prepared, null);
        }
      });
    }
  }

  it("relit les effets de l'action après confirmation", async () => {
    const { use, item } = createActionSheet();

    confirmHandler = async () => {
      item.system.effect = "<p>Nouvel effet.</p>";

      return true;
    };

    await use();

    assert.equal(renderedTemplates[0].data.effect, "<p>Nouvel effet.</p>");
  });

  it("signale un changement de configuration", async () => {
    const { use, item } = createActionSheet();

    confirmHandler = async () => {
      item.system.actionType = "minor";

      return true;
    };

    await use();

    assert.ok(
      notifications.some(
        ({ message }) => message === "SEPTARIS.Action.ConfigurationChanged",
      ),
    );

    assert.deepEqual(chatMessages, []);
  });
});

describe("Acteurs — Verrouillage des actions", () => {
  for (const resolution of ["none", "test", "attack"]) {
    it(`empêche deux utilisations simultanées pour ${resolution}`, async () => {
      const { use } = createActionSheet({
        resolution,
      });

      const { promise, resolve } = Promise.withResolvers();

      if (resolution === "none") {
        confirmHandler = () => promise;
      } else {
        globalThis.__septarisTestRollHandler = () => promise;
      }

      const first = use();
      const second = use();

      resolve(resolution === "none" ? true : undefined);

      await Promise.all([first, second]);

      if (resolution === "none") {
        assert.equal(confirmCalls.length, 1);
        assert.equal(chatMessages.length, 1);
      } else {
        assert.equal(rollCalls.length, 1);
      }
    });
  }

  it("libère le verrou après annulation", async () => {
    const { use } = createActionSheet();

    confirmHandler = async () => false;

    await use();

    confirmHandler = async () => true;

    await use();

    assert.equal(confirmCalls.length, 2);
    assert.equal(chatMessages.length, 1);
  });

  it("libère le verrou après annulation d'une résolution", async () => {
    const { use } = createActionSheet({
      resolution: "test",
    });

    await use();
    await use();

    assert.equal(rollCalls.length, 2);
  });

  it("libère le verrou après une erreur de publication", async () => {
    const { use } = createActionSheet();

    chatHandler = async () => undefined;

    await use();

    chatHandler = async () => ({ id: "chat-test" });

    await use();

    assert.equal(confirmCalls.length, 2);
    assert.equal(chatMessages.length, 2);
  });

  it("libère le verrou après une erreur de résolution", async () => {
    const { use } = createActionSheet({
      resolution: "attack",
    });

    globalThis.__septarisTestRollHandler = async () => {
      throw new Error("Erreur de test");
    };

    await use();

    globalThis.__septarisTestRollHandler = async () => undefined;

    await use();

    assert.equal(rollCalls.length, 2);

    assert.ok(
      notifications.some(
        ({ message }) => message === "SEPTARIS.Inventory.OperationFailed",
      ),
    );
  });
});

describe("Acteurs — Interface des actions", () => {
  it("dispose d'une commande dédiée aux actions", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.ok(template.includes("{{#if isAction}}"));

    assert.match(template, /data-item-command="use-action"/);
  });

  it("désactive les actions mal configurées", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.match(
      template,
      /{{#unless canUseAction}}\s*disabled\s*{{\/unless}}/,
    );
  });

  it("affiche les conditions et effets", () => {
    const template = readTemplate("actors/parts/item-row.hbs");

    assert.ok(template.includes("{{#if actionDetails}}"));

    assert.ok(template.includes("{{{actionDetails.condition}}}"));

    assert.ok(template.includes("{{{actionDetails.effect}}}"));
  });

  it("dispose d'une carte pour les actions sans résolution", () => {
    const template = readTemplate("chat/action.hbs");

    assert.ok(template.includes("{{name}}"));
    assert.ok(template.includes("{{localize actionType}}"));
    assert.ok(template.includes("{{localize resolution}}"));
    assert.ok(template.includes("{{{condition}}}"));
    assert.ok(template.includes("{{{effect}}}"));

    assert.ok(template.includes("SEPTARIS.Action.ManualApplication"));
  });

  it("intègre facultativement l'action dans la carte de résolution", () => {
    const template = readTemplate("chat/roll.hbs");

    assert.ok(template.includes("{{#if actionContext}}"));

    assert.ok(template.includes("{{actionContext.name}}"));

    assert.ok(template.includes("{{localize actionContext.actionType}}"));

    assert.ok(template.includes("{{{actionContext.condition}}}"));

    assert.ok(template.includes("{{{actionContext.effect}}}"));
  });

  it("réutilise les classes communes des cartes d'utilisation", () => {
    const template = readTemplate("chat/action.hbs");

    for (const className of [
      "septaris-item-use-card",
      "septaris-item-use-header",
      "septaris-item-use-name",
      "septaris-item-use-body",
      "septaris-item-use-footer",
    ]) {
      assert.ok(template.includes(className));
    }
  });
});
