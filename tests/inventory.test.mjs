import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  getItemGroup,
  isSupportedItemType,
  prepareInventory,
} from "../scripts/foundry/items/inventory.js";

const translations = JSON.parse(
  readFileSync(new URL("../lang/fr.json", import.meta.url), "utf8"),
);

// --------------------------------------------------
// Helpers
// --------------------------------------------------

function createItem(type, system = {}, options = {}) {
  return {
    id: `${type}-test`,
    name: `Item ${type}`,
    img: "icons/svg/item-bag.svg",
    type,
    sort: 0,
    system,
    ...options,
  };
}

function getAllGroups(inventory) {
  return [
    ...inventory.inventoryGroups,
    ...inventory.abilityGroups,
    ...inventory.actionGroups,
  ];
}

function findGroup(inventory, id) {
  return getAllGroups(inventory).find((group) => group.id === id);
}

function getRow(item, groupId) {
  return findGroup(prepareInventory([item]), groupId).items[0];
}

// --------------------------------------------------
// Contrats des groupes
// --------------------------------------------------

const contracts = [
  ["weapons", "weapon", { weaponType: "manufactured" }],
  ["armors", "armor", {}],
  ["equipment", "equipment", {}],
  ["consumables", "consumable", {}],
  ["passiveAbilities", "ability", { activation: "passive" }],
  ["activeAbilities", "ability", { activation: "active" }],
  ["reactionAbilities", "ability", { activation: "reaction" }],
  ["actions-major", "action", { actionType: "major" }],
  ["actions-minor", "action", { actionType: "minor" }],
  ["actions-movement", "action", { actionType: "movement" }],
  ["actions-reaction", "action", { actionType: "reaction" }],
  ["actions-none", "action", { actionType: "none" }],
  ["naturalWeapons", "weapon", { weaponType: "natural" }],
];

describe("Inventaire — Définition des groupes", () => {
  it("reconnaît les six types d'Item", () => {
    for (const type of [
      "weapon",
      "armor",
      "equipment",
      "consumable",
      "ability",
      "action",
    ]) {
      assert.equal(isSupportedItemType(type), true);
    }
  });

  it("rejette les types inconnus", () => {
    for (const type of ["", "unknown", "base", "spell"]) {
      assert.equal(isSupportedItemType(type), false);
    }
  });

  it("ne retourne aucun groupe pour un identifiant inconnu", () => {
    assert.equal(getItemGroup("unknown"), undefined);
  });

  for (const [id, type, initialSystem] of contracts) {
    it(`configure correctement le groupe ${id}`, () => {
      const group = getItemGroup(id);

      assert.ok(group);
      assert.equal(group.id, id);
      assert.equal(group.type, type);
      assert.deepEqual(group.initialSystem, initialSystem);

      assert.ok(
        Object.hasOwn(translations, group.label),
        `Traduction manquante : ${group.label}`,
      );
    });
  }
});

// --------------------------------------------------
// Classement
// --------------------------------------------------

describe("Inventaire — Classement des Item", () => {
  it("crée tous les groupes même pour un inventaire vide", () => {
    const inventory = prepareInventory([]);

    assert.equal(inventory.inventoryGroups.length, 4);
    assert.equal(inventory.abilityGroups.length, 3);
    assert.equal(inventory.actionGroups.length, 6);
    assert.equal(inventory.itemCount, 0);
    assert.equal(inventory.totalWeight, 0);

    for (const group of getAllGroups(inventory)) {
      assert.deepEqual(group.items, []);
    }
  });

  for (const [id, type, system] of contracts) {
    it(`classe exclusivement un Item dans ${id}`, () => {
      const item = createItem(type, system);

      const inventory = prepareInventory([item]);
      const group = findGroup(inventory, id);

      assert.ok(group);
      assert.equal(group.items.length, 1);
      assert.equal(group.items[0].id, item.id);

      const allRows = getAllGroups(inventory).flatMap((entry) => entry.items);

      assert.equal(allRows.length, 1);
    });
  }

  it("ignore les types non supportés", () => {
    const inventory = prepareInventory([
      createItem("unknown", {
        quantity: 5,
        weight: 10,
      }),
    ]);

    assert.equal(inventory.itemCount, 0);
    assert.equal(inventory.totalWeight, 0);

    for (const group of getAllGroups(inventory)) {
      assert.equal(group.items.length, 0);
    }
  });

  it("conserve deux exemplaires du même objet indépendants", () => {
    const first = createItem(
      "equipment",
      { quantity: 2, weight: 1 },
      { id: "first", name: "Torche" },
    );

    const second = createItem(
      "equipment",
      { quantity: 3, weight: 1 },
      { id: "second", name: "Torche" },
    );

    const inventory = prepareInventory([first, second]);

    const rows = findGroup(inventory, "equipment").items;

    assert.equal(rows.length, 2);
    assert.equal(inventory.itemCount, 2);
    assert.equal(inventory.totalWeight, 5);

    assert.deepEqual(
      rows.map((row) => row.id),
      ["first", "second"],
    );
  });

  it("reclasse une arme lorsqu'elle devient naturelle", () => {
    const item = createItem("weapon", {
      weaponType: "manufactured",
      quantity: 1,
      weight: 2,
    });

    const before = prepareInventory([item]);

    assert.equal(findGroup(before, "weapons").items.length, 1);

    item.system.weaponType = "natural";

    const after = prepareInventory([item]);

    assert.equal(findGroup(after, "weapons").items.length, 0);

    assert.equal(findGroup(after, "naturalWeapons").items.length, 1);

    assert.equal(after.totalWeight, 0);
  });
});

// --------------------------------------------------
// Poids et quantités
// --------------------------------------------------

describe("Inventaire — Poids et quantités", () => {
  it("calcule le poids total des objets physiques", () => {
    const inventory = prepareInventory([
      createItem("weapon", {
        weaponType: "manufactured",
        quantity: 1,
        weight: 2,
      }),

      createItem("armor", {
        quantity: 1,
        weight: 5,
      }),

      createItem("equipment", {
        quantity: 3,
        weight: 0.5,
      }),

      createItem("consumable", {
        quantity: 2,
        weight: 0.25,
      }),
    ]);

    assert.equal(inventory.totalWeight, 9);
    assert.equal(inventory.itemCount, 4);
  });

  it("exclut les armes naturelles et les capacités du poids", () => {
    const inventory = prepareInventory([
      createItem("weapon", {
        weaponType: "natural",
        quantity: 1,
        weight: 20,
      }),

      createItem("ability", {
        activation: "passive",
        quantity: 5,
        weight: 10,
      }),

      createItem("action", {
        actionType: "major",
        quantity: 5,
        weight: 10,
      }),
    ]);

    assert.equal(inventory.totalWeight, 0);
    assert.equal(inventory.itemCount, 0);
  });

  it("conserve un consommable dont la quantité est nulle", () => {
    const item = createItem("consumable", {
      quantity: 0,
      weight: 2,
    });

    const inventory = prepareInventory([item]);

    const row = findGroup(inventory, "consumables").items[0];

    assert.equal(row.quantity, 0);
    assert.equal(row.totalWeight, 0);
    assert.equal(inventory.itemCount, 1);
  });

  it("utilise les valeurs par défaut pour les données absentes", () => {
    const row = getRow(createItem("equipment"), "equipment");

    assert.equal(row.quantity, 1);
    assert.equal(row.weight, 0);
    assert.equal(row.totalWeight, 0);
  });

  it("neutralise les poids et quantités négatifs", () => {
    const row = getRow(
      createItem("equipment", {
        quantity: -2,
        weight: -5,
      }),
      "equipment",
    );

    assert.equal(row.quantity, 0);
    assert.equal(row.weight, 0);
    assert.equal(row.totalWeight, 0);
  });

  it("neutralise les données numériques non valides", () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, "5", null]) {
      const row = getRow(
        createItem("equipment", {
          quantity: value,
          weight: value,
        }),
        "equipment",
      );

      assert.equal(row.quantity, 1);
      assert.equal(row.weight, 0);
      assert.equal(row.totalWeight, 0);
    }
  });

  it("inclut les objets équipés dans le poids total", () => {
    const inventory = prepareInventory([
      createItem("armor", {
        quantity: 1,
        weight: 5,
        equipped: true,
      }),
    ]);

    assert.equal(inventory.totalWeight, 5);
  });
});

// --------------------------------------------------
// État équipé
// --------------------------------------------------

describe("Inventaire — État équipé", () => {
  it("identifie les trois types d'objets équipables", () => {
    for (const [type, group, system] of [
      ["weapon", "weapons", { weaponType: "manufactured" }],
      ["armor", "armors", {}],
      ["equipment", "equipment", {}],
    ]) {
      const row = getRow(
        createItem(type, {
          ...system,
          equipped: true,
        }),
        group,
      );

      assert.equal(row.physical, true);
      assert.equal(row.equipable, true);
      assert.equal(row.equipped, true);
    }
  });

  it("distingue un objet équipé d'un objet non équipé", () => {
    const row = getRow(
      createItem("armor", {
        equipped: false,
      }),
      "armors",
    );

    assert.equal(row.equipable, true);
    assert.equal(row.equipped, false);
  });

  it("n'autorise pas de statut équipé aux consommables", () => {
    const row = getRow(
      createItem("consumable", {
        equipped: true,
      }),
      "consumables",
    );

    assert.equal(row.physical, true);
    assert.equal(row.equipable, false);
    assert.equal(row.equipped, false);
  });

  it("n'affiche pas de statut équipé aux armes naturelles", () => {
    const row = getRow(
      createItem("weapon", {
        weaponType: "natural",
        equipped: true,
      }),
      "naturalWeapons",
    );

    assert.equal(row.physical, false);
    assert.equal(row.equipable, false);
    assert.equal(row.equipped, false);
  });

  it("ignore les propriétés physiques des capacités", () => {
    for (const [type, group, system] of [
      ["ability", "activeAbilities", { activation: "active" }],
      ["action", "actions-major", { actionType: "major" }],
    ]) {
      const row = getRow(
        createItem(type, {
          ...system,
          equipped: true,
          quantity: 5,
          weight: 10,
        }),
        group,
      );

      assert.equal(row.physical, false);
      assert.equal(row.equipable, false);
      assert.equal(row.equipped, false);
      assert.equal(row.quantity, 0);
      assert.equal(row.weight, 0);
    }
  });
});

// --------------------------------------------------
// Propriétés affichées
// --------------------------------------------------

describe("Inventaire — Détails des Item", () => {
  it("présente les dégâts et le type d'attaque", () => {
    const row = getRow(
      createItem("weapon", {
        weaponType: "manufactured",
        damage: 4,
        attackType: "melee",
      }),
      "weapons",
    );

    assert.deepEqual(row.details, [
      {
        label: "SEPTARIS.Item.Field.Damage",
        value: 4,
        localized: false,
      },
      {
        label: "SEPTARIS.Item.Field.AttackType",
        value: "SEPTARIS.Item.AttackType.melee",
        localized: true,
      },
    ]);
  });

  it("présente le bonus et le type de protection", () => {
    const row = getRow(
      createItem("armor", {
        defenseBonus: 2,
        armorType: "shield",
      }),
      "armors",
    );

    assert.equal(row.details[0].value, 2);

    assert.equal(row.details[1].value, "SEPTARIS.Item.ArmorType.shield");
  });

  it("présente le type d'action d'un consommable", () => {
    const row = getRow(
      createItem("consumable", {
        actionType: "minor",
      }),
      "consumables",
    );

    assert.deepEqual(row.details, [
      {
        label: "SEPTARIS.Item.Field.ActionType",
        value: "SEPTARIS.Item.ActionType.minor",
        localized: true,
      },
    ]);
  });

  it("distingue un coût d'aptitude nul d'un coût non renseigné", () => {
    const item = createItem("ability", {
      activation: "passive",
      actionType: "none",
      cost: null,
    });

    const unspecified = getRow(item, "passiveAbilities").details[0];

    assert.equal(unspecified.value, "SEPTARIS.Item.Unspecified");

    assert.equal(unspecified.localized, true);

    item.system.cost = 0;

    const free = getRow(item, "passiveAbilities").details[0];

    assert.equal(free.value, 0);
    assert.equal(free.localized, false);
  });

  it("présente le mode de résolution d'une action", () => {
    const row = getRow(
      createItem("action", {
        actionType: "major",
        resolution: "attack",
      }),
      "actions-major",
    );

    assert.equal(row.details[0].value, "SEPTARIS.Item.Resolution.attack");
  });

  it("gère les détails manquants", () => {
    const row = getRow(
      createItem("weapon", {
        weaponType: "manufactured",
      }),
      "weapons",
    );

    for (const detail of row.details) {
      assert.equal(detail.value, "SEPTARIS.Item.Unspecified");

      assert.equal(detail.localized, true);
    }
  });

  it("ne crée pas de détails spécifiques aux équipements", () => {
    const row = getRow(createItem("equipment"), "equipment");

    assert.deepEqual(row.details, []);
  });
});

// --------------------------------------------------
// Tri et intégrité des données
// --------------------------------------------------

describe("Inventaire — Tri et intégrité", () => {
  it("trie les Item par sort puis par nom", () => {
    const items = [
      createItem("equipment", {}, { id: "z", name: "Z", sort: 100 }),

      createItem("equipment", {}, { id: "b", name: "B", sort: 0 }),

      createItem("equipment", {}, { id: "a", name: "A", sort: 0 }),
    ];

    const inventory = prepareInventory(items);

    assert.deepEqual(
      findGroup(inventory, "equipment").items.map((item) => item.id),
      ["a", "b", "z"],
    );

    // L'ordre de la collection d'origine est préservé.
    assert.deepEqual(
      items.map((item) => item.id),
      ["z", "b", "a"],
    );
  });

  it("ne modifie pas les données sources", () => {
    const items = [
      createItem("equipment", {
        quantity: 2,
        weight: 3,
        equipped: true,
      }),
    ];

    const snapshot = structuredClone(items);

    prepareInventory(items);

    assert.deepEqual(items, snapshot);
  });

  it("crée de nouvelles lignes à chaque préparation", () => {
    const items = [
      createItem("equipment", {
        quantity: 2,
        weight: 3,
      }),
    ];

    const first = prepareInventory(items);
    const second = prepareInventory(items);

    assert.deepEqual(first, second);

    assert.notStrictEqual(
      findGroup(first, "equipment").items[0],
      findGroup(second, "equipment").items[0],
    );
  });
});

describe("Inventaire — Utilisation des consommables", () => {
  it("identifie un consommable disponible", () => {
    const row = getRow(
      createItem("consumable", {
        quantity: 3,
      }),
      "consumables",
    );

    assert.equal(row.isConsumable, true);
    assert.equal(row.canUseConsumable, true);
  });

  it("identifie un consommable épuisé", () => {
    const row = getRow(
      createItem("consumable", {
        quantity: 0,
      }),
      "consumables",
    );

    assert.equal(row.isConsumable, true);
    assert.equal(row.canUseConsumable, false);
  });

  it("refuse l'utilisation d'une quantité invalide", () => {
    const row = getRow(
      createItem("consumable", {
        quantity: -1,
      }),
      "consumables",
    );

    assert.equal(row.isConsumable, true);
    assert.equal(row.canUseConsumable, false);
  });

  it("refuse l'utilisation lorsque la quantité est absente", () => {
    const row = getRow(createItem("consumable"), "consumables");

    assert.equal(row.canUseConsumable, false);
  });

  for (const [type, group, system] of [
    ["weapon", "weapons", { weaponType: "manufactured" }],
    ["armor", "armors", {}],
    ["equipment", "equipment", {}],
    ["ability", "activeAbilities", { activation: "active" }],
    ["action", "actions-major", { actionType: "major" }],
  ]) {
    it(`ne permet pas de consommer un Item ${type}`, () => {
      const row = getRow(
        createItem(type, {
          ...system,
          quantity: 1,
        }),
        group,
      );

      assert.equal(row.isConsumable, false);
      assert.equal(row.canUseConsumable, false);
    });
  }

  it("actualise le poids après consommation", () => {
    const item = createItem("consumable", {
      quantity: 3,
      weight: 0.25,
    });

    assert.equal(prepareInventory([item]).totalWeight, 0.75);

    item.system.quantity = 2;

    assert.equal(prepareInventory([item]).totalWeight, 0.5);

    item.system.quantity = 0;

    const inventory = prepareInventory([item]);

    assert.equal(inventory.totalWeight, 0);
    assert.equal(inventory.itemCount, 1);
  });
});

describe("Inventaire — Activation des aptitudes", () => {
  for (const [activation, actionType, group, activatable, available] of [
    ["passive", "none", "passiveAbilities", false, false],
    ["active", "major", "activeAbilities", true, true],
    ["active", "minor", "activeAbilities", true, true],
    ["active", "movement", "activeAbilities", true, true],
    ["active", "none", "activeAbilities", true, false],
    ["active", "reaction", "activeAbilities", true, false],
    ["reaction", "reaction", "reactionAbilities", true, true],
    ["reaction", "none", "reactionAbilities", true, false],
  ]) {
    it(`prépare une aptitude ${activation} avec ${actionType}`, () => {
      const row = getRow(
        createItem("ability", {
          activation,
          actionType,
        }),
        group,
      );

      assert.equal(row.isActivatableAbility, activatable);

      assert.equal(row.canActivateAbility, available);
    });
  }

  for (const [type, group, system] of [
    ["weapon", "weapons", { weaponType: "manufactured" }],
    ["armor", "armors", {}],
    ["equipment", "equipment", {}],
    ["consumable", "consumables", {}],
    ["action", "actions-major", { actionType: "major" }],
  ]) {
    it(`ne permet pas d'activer un Item ${type}`, () => {
      const row = getRow(
        createItem(type, {
          ...system,
          activation: "active",
          actionType: "major",
        }),
        group,
      );

      assert.equal(row.isActivatableAbility, false);
      assert.equal(row.canActivateAbility, false);
    });
  }

  it("ne donne ni poids ni quantité à une aptitude activable", () => {
    const row = getRow(
      createItem("ability", {
        activation: "active",
        actionType: "major",
        weight: 5,
        quantity: 3,
      }),
      "activeAbilities",
    );

    assert.equal(row.physical, false);
    assert.equal(row.quantity, 0);
    assert.equal(row.totalWeight, 0);
    assert.equal(row.canActivateAbility, true);
  });
});

describe("Inventaire — Utilisation des actions", () => {
  for (const actionType of ["none", "major", "minor", "movement", "reaction"]) {
    for (const resolution of ["none", "test", "attack"]) {
      it(`prépare une action ${actionType}/${resolution}`, () => {
        const row = getRow(
          createItem("action", {
            actionType,
            resolution,
          }),
          `actions-${actionType}`,
        );

        assert.equal(row.isAction, true);
        assert.equal(row.canUseAction, true);
        assert.equal(row.physical, false);
        assert.equal(row.totalWeight, 0);
        assert.equal(row.canAttack, false);
      });
    }
  }

  it("désactive une action dont la résolution est invalide", () => {
    const row = getRow(
      createItem("action", {
        actionType: "major",
        resolution: "invalid",
      }),
      "actions-major",
    );

    assert.equal(row.isAction, true);
    assert.equal(row.canUseAction, false);
  });

  it("désactive une action sans résolution renseignée", () => {
    const row = getRow(
      createItem("action", {
        actionType: "major",
      }),
      "actions-major",
    );

    assert.equal(row.isAction, true);
    assert.equal(row.canUseAction, false);
  });

  for (const [type, group, system] of [
    ["weapon", "weapons", { weaponType: "manufactured" }],
    ["weapon", "naturalWeapons", { weaponType: "natural" }],
    ["armor", "armors", {}],
    ["equipment", "equipment", {}],
    ["consumable", "consumables", {}],
    ["ability", "activeAbilities", { activation: "active" }],
  ]) {
    it(`ne confond pas ${group} avec les actions`, () => {
      const row = getRow(
        createItem(type, {
          ...system,
          actionType: "major",
          resolution: "attack",
        }),
        group,
      );

      assert.equal(row.isAction, false);
      assert.equal(row.canUseAction, false);
    });
  }
});
