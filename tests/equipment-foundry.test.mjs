import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import {
  canManageEquipment,
  isEmbeddedActorItem,
  notifyEquipmentFailure,
  prepareItemEquipment,
  registerEquipmentHooks,
  setItemEquipped,
  toggleItemEquipment,
} from "../scripts/foundry/items/equipment.js";

// --------------------------------------------------
// Mocks Foundry
// --------------------------------------------------

class MockActor {
  constructor({ uuid = "Actor.test", isOwner = true } = {}) {
    this.uuid = uuid;
    this.isOwner = isOwner;
    this.items = new Map();
  }
}

class MockItem {
  constructor({
    id = "item-test",
    type = "equipment",
    system = {
      quantity: 1,
      equipped: false,
    },
    parent = null,
    isOwner = true,
  } = {}) {
    this.id = id;
    this.type = type;
    this.system = system;
    this.parent = parent;
    this.isOwner = isOwner;

    this.updateCalls = [];
    this.rejectUpdate = false;
    this.updateError = null;
  }

  get uuid() {
    return this.parent
      ? `${this.parent.uuid}.Item.${this.id}`
      : `Item.${this.id}`;
  }

  toObject() {
    return {
      system: structuredClone(this.system),
    };
  }

  async update(changes) {
    this.updateCalls.push(structuredClone(changes));

    if (this.updateError) {
      throw this.updateError;
    }

    if (this.rejectUpdate) {
      return undefined;
    }

    if (Object.hasOwn(changes, "system.equipped")) {
      this.system.equipped = changes["system.equipped"];
    }

    return this;
  }
}

const notifications = [];
const registeredHooks = new Map();

globalThis.foundry = {
  documents: {
    Actor: MockActor,
  },
};

globalThis.Item = {
  implementation: MockItem,
};

globalThis.ui = {
  notifications: {
    warn(message, options) {
      notifications.push({
        message,
        options,
      });
    },
  },
};

globalThis.Hooks = {
  on(name, callback) {
    registeredHooks.set(name, callback);
  },
};

beforeEach(() => {
  notifications.length = 0;
  registeredHooks.clear();
});

// --------------------------------------------------
// Helpers
// --------------------------------------------------

function createEmbeddedItem({
  actorOwner = true,
  itemOwner = true,
  type = "equipment",
  system = {
    quantity: 1,
    equipped: false,
  },
} = {}) {
  const actor = new MockActor({
    isOwner: actorOwner,
  });

  const item = new MockItem({
    type,
    system,
    parent: actor,
    isOwner: itemOwner,
  });

  actor.items.set(item.id, item);

  return { actor, item };
}

// --------------------------------------------------
// Identification et permissions
// --------------------------------------------------

describe("Équipement Foundry — Permissions", () => {
  it("identifie un Item intégré à un acteur", () => {
    const { item } = createEmbeddedItem();

    assert.equal(isEmbeddedActorItem(item), true);

    assert.equal(canManageEquipment(item), true);
  });

  it("distingue un Item mondial", () => {
    const item = new MockItem();

    assert.equal(isEmbeddedActorItem(item), false);

    assert.equal(canManageEquipment(item), false);
  });

  it("ignore un parent qui n'est pas un acteur", () => {
    const item = new MockItem({
      parent: { uuid: "Other.test" },
    });

    assert.equal(isEmbeddedActorItem(item), false);
  });

  it("refuse un acteur non possédé", () => {
    const { item } = createEmbeddedItem({
      actorOwner: false,
    });

    assert.equal(canManageEquipment(item), false);
  });

  it("refuse un Item non possédé", () => {
    const { item } = createEmbeddedItem({
      itemOwner: false,
    });

    assert.equal(canManageEquipment(item), false);
  });

  it("refuse un Item dépourvu d'identifiant", () => {
    const { item } = createEmbeddedItem();

    item.id = null;

    assert.equal(canManageEquipment(item), false);
  });

  it("refuse un Item absent de la collection", () => {
    const { actor, item } = createEmbeddedItem();

    actor.items.delete(item.id);

    assert.equal(canManageEquipment(item), false);
  });

  it("refuse un Item dont l'UUID diffère de la possession réelle", () => {
    const { actor, item } = createEmbeddedItem();

    actor.items.set(item.id, {
      uuid: "Actor.other.Item.test",
    });

    assert.equal(canManageEquipment(item), false);
  });
});

// --------------------------------------------------
// Modification
// --------------------------------------------------

describe("Équipement Foundry — Modification", () => {
  for (const [type, system] of [
    [
      "weapon",
      {
        weaponType: "manufactured",
        quantity: 1,
        equipped: false,
      },
    ],
    [
      "armor",
      {
        quantity: 1,
        equipped: false,
      },
    ],
    [
      "equipment",
      {
        quantity: 1,
        equipped: false,
      },
    ],
  ]) {
    it(`équipe et déséquipe un Item ${type}`, async () => {
      const { item } = createEmbeddedItem({
        type,
        system: structuredClone(system),
      });

      assert.deepEqual(await setItemEquipped(item, true), {
        ok: true,
        equipped: true,
      });

      assert.equal(item.system.equipped, true);

      assert.deepEqual(await setItemEquipped(item, false), {
        ok: true,
        equipped: false,
      });

      assert.deepEqual(item.updateCalls, [
        { "system.equipped": true },
        { "system.equipped": false },
      ]);
    });
  }

  it("bascule l'état équipé", async () => {
    const { item } = createEmbeddedItem();

    await toggleItemEquipment(item);

    assert.equal(item.system.equipped, true);

    await toggleItemEquipment(item);

    assert.equal(item.system.equipped, false);
  });

  it("n'écrit rien lorsque l'état est déjà correct", async () => {
    const { item } = createEmbeddedItem();

    assert.deepEqual(await setItemEquipped(item, false), {
      ok: true,
      equipped: false,
    });

    assert.deepEqual(item.updateCalls, []);
  });

  it("refuse l'équipement d'un Item mondial", async () => {
    const item = new MockItem();

    assert.deepEqual(await setItemEquipped(item, true), {
      ok: false,
      reason: "notEmbedded",
    });

    assert.deepEqual(item.updateCalls, []);
  });

  it("refuse une opération sans permission", async () => {
    for (const options of [{ actorOwner: false }, { itemOwner: false }]) {
      const { item } = createEmbeddedItem(options);

      assert.deepEqual(await setItemEquipped(item, true), {
        ok: false,
        reason: "permission",
      });

      assert.deepEqual(item.updateCalls, []);
    }
  });

  it("refuse l'équipement d'une arme naturelle", async () => {
    const { item } = createEmbeddedItem({
      type: "weapon",

      system: {
        weaponType: "natural",
        quantity: 1,
        equipped: false,
      },
    });

    assert.deepEqual(await setItemEquipped(item, true), {
      ok: false,
      reason: "naturalWeapon",
    });

    assert.deepEqual(item.updateCalls, []);
  });

  it("refuse un type non équipable", async () => {
    for (const type of ["consumable", "ability", "action"]) {
      const { item } = createEmbeddedItem({
        type,
      });

      assert.deepEqual(await setItemEquipped(item, true), {
        ok: false,
        reason: "unsupported",
      });

      assert.deepEqual(item.updateCalls, []);
    }
  });

  it("refuse une quantité différente de 1", async () => {
    for (const quantity of [0, 2, 5]) {
      const { item } = createEmbeddedItem({
        system: {
          quantity,
          equipped: false,
        },
      });

      assert.deepEqual(await setItemEquipped(item, true), {
        ok: false,
        reason: "invalidQuantity",
      });

      assert.deepEqual(item.updateCalls, []);
    }
  });

  it("autorise le déséquipement d'un état incohérent", async () => {
    const { item } = createEmbeddedItem({
      system: {
        quantity: 3,
        equipped: true,
      },
    });

    assert.deepEqual(await setItemEquipped(item, false), {
      ok: true,
      equipped: false,
    });

    assert.equal(item.system.equipped, false);
  });

  it("signale une mise à jour documentaire annulée", async () => {
    const { item } = createEmbeddedItem();

    item.rejectUpdate = true;

    assert.deepEqual(await setItemEquipped(item, true), {
      ok: false,
      reason: "updateRejected",
    });

    assert.equal(item.system.equipped, false);
  });

  it("propage une exception documentaire", async () => {
    const { item } = createEmbeddedItem();

    item.updateError = new Error("Échec de stockage");

    await assert.rejects(setItemEquipped(item, true), /Échec de stockage/);

    assert.equal(item.system.equipped, false);
  });
});

// --------------------------------------------------
// Contexte d'affichage
// --------------------------------------------------

describe("Équipement Foundry — Présentation", () => {
  it("affiche les commandes pour un propriétaire", () => {
    const { item } = createEmbeddedItem();

    assert.deepEqual(prepareItemEquipment(item, true), {
      equipable: true,
      equipped: false,
      canToggleEquipment: true,
      equipmentBlocked: false,
      show: true,
      canManage: true,
    });
  });

  it("conserve le statut en lecture seule", () => {
    const { item } = createEmbeddedItem({
      system: {
        quantity: 1,
        equipped: true,
      },
    });

    const state = prepareItemEquipment(item, false);

    assert.equal(state.show, true);
    assert.equal(state.equipped, true);
    assert.equal(state.canManage, false);
  });

  it("masque les commandes des Item mondiaux", () => {
    const state = prepareItemEquipment(new MockItem(), true);

    assert.equal(state.show, false);
    assert.equal(state.canManage, false);
  });

  it("masque les commandes des armes naturelles", () => {
    const { item } = createEmbeddedItem({
      type: "weapon",

      system: {
        weaponType: "natural",
        quantity: 1,
        equipped: false,
      },
    });

    assert.equal(prepareItemEquipment(item, true).show, false);
  });

  it("bloque la commande pour un équipement empilé", () => {
    const { item } = createEmbeddedItem({
      system: {
        quantity: 3,
        equipped: false,
      },
    });

    const state = prepareItemEquipment(item, true);

    assert.equal(state.show, true);
    assert.equal(state.canManage, true);
    assert.equal(state.canToggleEquipment, false);
    assert.equal(state.equipmentBlocked, true);
  });
});

// --------------------------------------------------
// Hooks documentaires
// --------------------------------------------------

describe("Équipement Foundry — Hooks", () => {
  it("enregistre les deux hooks documentaires", () => {
    registerEquipmentHooks();

    assert.deepEqual(
      [...registeredHooks.keys()],
      ["preCreateItem", "preUpdateItem"],
    );
  });

  it("refuse la création d'un Item mondial équipé", () => {
    registerEquipmentHooks();

    const item = new MockItem({
      system: {
        quantity: 1,
        equipped: true,
      },
    });

    const result = registeredHooks.get("preCreateItem")(item);

    assert.equal(result, false);

    assert.deepEqual(notifications, [
      {
        message: "SEPTARIS.Equipment.Error.notEmbedded",

        options: {
          localize: true,
        },
      },
    ]);
  });

  it("autorise la création d'un Item mondial non équipé", () => {
    registerEquipmentHooks();

    const result = registeredHooks.get("preCreateItem")(new MockItem());

    assert.notEqual(result, false);
    assert.deepEqual(notifications, []);
  });

  it("autorise les possessions intégrées déjà équipées", () => {
    registerEquipmentHooks();

    const { item } = createEmbeddedItem({
      system: {
        quantity: 1,
        equipped: true,
      },
    });

    const result = registeredHooks.get("preCreateItem")(item);

    assert.notEqual(result, false);
    assert.deepEqual(notifications, []);
  });

  it("refuse une mise à jour plate équipant un Item mondial", () => {
    registerEquipmentHooks();

    const result = registeredHooks.get("preUpdateItem")(new MockItem(), {
      "system.equipped": true,
    });

    assert.equal(result, false);
  });

  it("refuse une mise à jour imbriquée équipant un Item mondial", () => {
    registerEquipmentHooks();

    const result = registeredHooks.get("preUpdateItem")(new MockItem(), {
      system: {
        equipped: true,
      },
    });

    assert.equal(result, false);
  });

  it("autorise les autres mises à jour d'un Item mondial", () => {
    registerEquipmentHooks();

    for (const changes of [
      { name: "Nouveau nom" },
      { "system.equipped": false },
      { system: { equipped: false } },
      { system: { quantity: 5 } },
    ]) {
      const result = registeredHooks.get("preUpdateItem")(
        new MockItem(),
        changes,
      );

      assert.notEqual(result, false);
    }

    assert.deepEqual(notifications, []);
  });

  it("laisse les modèles valider les possessions intégrées", () => {
    registerEquipmentHooks();

    const { item } = createEmbeddedItem();

    const result = registeredHooks.get("preUpdateItem")(item, {
      "system.equipped": true,
    });

    assert.notEqual(result, false);
    assert.deepEqual(notifications, []);
  });

  it("ignore les documents non conformes", () => {
    registerEquipmentHooks();

    assert.notEqual(registeredHooks.get("preCreateItem")({}), false);

    assert.notEqual(registeredHooks.get("preUpdateItem")({}, {}), false);
  });

  it("utilise une notification localisée", () => {
    notifyEquipmentFailure("invalidQuantity");

    assert.deepEqual(notifications, [
      {
        message: "SEPTARIS.Equipment.Error.invalidQuantity",

        options: {
          localize: true,
        },
      },
    ]);
  });
});
