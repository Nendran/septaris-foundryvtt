import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SYSTEM_PATH } from "../scripts/foundry/constants.js";
import {
  createUnarmedOption,
  getAvailableWeapons,
  getInitialWeaponSelection,
  resolveAttackWeapon,
  UNARMED_SELECTION,
  weaponSelectionToUuid,
} from "../scripts/foundry/items/weapons.js";

import { createMockWeapon } from "./helpers/attack-roll-fixtures.mjs";

globalThis.game = {
  i18n: {
    localize: (key) => key,
  },
};

function createActor(uuid = "Actor.test") {
  return {
    uuid,

    items: {
      contents: [],
    },
  };
}

function addWeapon(
  actor,
  { id = "weapon-1", name = "Épée", damage = 3, sort = 0, system = {} } = {},
) {
  const weapon = {
    ...createMockWeapon(actor, damage),

    id,
    uuid: `${actor.uuid}.Item.${id}`,
    name,
    sort,
  };

  Object.assign(weapon.system, system);

  actor.items.contents.push(weapon);

  return weapon;
}

describe("Armes Foundry — Mains nues", () => {
  it("crée une option virtuelle complète", () => {
    assert.deepEqual(createUnarmedOption(), {
      selection: "unarmed",
      weaponUuid: null,
      weaponType: null,

      name: "SEPTARIS.Attack.Unarmed",
      img: `${SYSTEM_PATH}/assets/icons/unarmed.webp`,
      damage: 0,

      attackType: "melee",
      range: null,
      hasRange: false,
    });
  });

  it("propose les mains nues à un acteur sans arme", () => {
    const actor = createActor();

    assert.deepEqual(getAvailableWeapons(actor), [createUnarmedOption()]);

    assert.deepEqual(actor.items.contents, []);
  });

  it("propose les mains nues sans collection de possessions", () => {
    assert.deepEqual(getAvailableWeapons({ uuid: "Actor.empty" }), [
      createUnarmedOption(),
    ]);
  });

  it("crée des options indépendantes", () => {
    const first = createUnarmedOption();
    first.damage = 10;

    assert.equal(createUnarmedOption().damage, 0);
  });

  it("résout explicitement une attaque à mains nues", () => {
    assert.deepEqual(
      resolveAttackWeapon(createActor(), null),
      createUnarmedOption(),
    );
  });
});

describe("Armes Foundry — Liste des armes disponibles", () => {
  it("sélectionne uniquement les armes utilisables", () => {
    const actor = createActor();

    const sword = addWeapon(actor, {
      id: "sword",
      name: "Épée",
      damage: 4,
      sort: 10,
    });

    addWeapon(actor, {
      id: "dagger",
      name: "Dague",

      system: {
        equipped: false,
      },
    });

    const claws = addWeapon(actor, {
      id: "claws",
      name: "Griffes",
      damage: 2,
      sort: 20,

      system: {
        weaponType: "natural",
        equipped: false,
      },
    });

    actor.items.contents.push({
      type: "armor",
      id: "armor",
      uuid: `${actor.uuid}.Item.armor`,
      name: "Armure",
      sort: 30,
      parent: actor,

      system: {
        quantity: 1,
        equipped: true,
        defenseBonus: 2,
      },
    });

    assert.deepEqual(
      getAvailableWeapons(actor).map((weapon) => weapon.selection),
      [sword.uuid, claws.uuid, UNARMED_SELECTION],
    );
  });

  it("distingue deux armes de même nom", () => {
    const actor = createActor();

    const first = addWeapon(actor, {
      id: "first",
      name: "Épée",
      damage: 2,
    });

    const second = addWeapon(actor, {
      id: "second",
      name: "Épée",
      damage: 4,
    });

    assert.equal(resolveAttackWeapon(actor, first.uuid).damage, 2);

    assert.equal(resolveAttackWeapon(actor, second.uuid).damage, 4);
  });

  it("trie les armes par sort puis par nom", () => {
    const actor = createActor();

    addWeapon(actor, {
      id: "sword",
      name: "Épée",
      sort: 20,
    });

    addWeapon(actor, {
      id: "dagger",
      name: "Dague",
      sort: 10,
    });

    addWeapon(actor, {
      id: "bow",
      name: "Arc",
      sort: 10,
    });

    assert.deepEqual(
      getAvailableWeapons(actor)
        .slice(0, -1)
        .map((weapon) => weapon.name),
      ["Arc", "Dague", "Épée"],
    );
  });

  it("ne modifie pas l'ordre des possessions", () => {
    const actor = createActor();

    addWeapon(actor, {
      id: "first",
      sort: 20,
    });

    addWeapon(actor, {
      id: "second",
      sort: 10,
    });

    const before = [...actor.items.contents];

    getAvailableWeapons(actor);

    assert.deepEqual(actor.items.contents, before);
  });

  it("ignore les armes sans identifiant", () => {
    const actor = createActor();
    const weapon = addWeapon(actor);

    weapon.id = null;

    assert.deepEqual(getAvailableWeapons(actor), [createUnarmedOption()]);
  });

  it("ignore les armes sans UUID", () => {
    const actor = createActor();
    const weapon = addWeapon(actor);

    weapon.uuid = null;

    assert.deepEqual(getAvailableWeapons(actor), [createUnarmedOption()]);
  });

  it("ignore les armes mondiales", () => {
    const actor = createActor();
    const weapon = addWeapon(actor);

    weapon.parent = null;

    assert.deepEqual(getAvailableWeapons(actor), [createUnarmedOption()]);

    assert.equal(resolveAttackWeapon(actor, weapon.uuid), null);
  });

  it("ignore les armes appartenant à un autre acteur", () => {
    const actor = createActor();
    const other = createActor("Actor.other");

    const weapon = addWeapon(other);

    actor.items.contents.push(weapon);

    assert.deepEqual(getAvailableWeapons(actor), [createUnarmedOption()]);

    assert.equal(resolveAttackWeapon(actor, weapon.uuid), null);
  });

  it("distingue les possessions des acteurs synthétiques", () => {
    const first = createActor("Scene.test.Token.first.Actor.base");

    const second = createActor("Scene.test.Token.second.Actor.base");

    const weaponA = addWeapon(first);
    const weaponB = addWeapon(second);

    assert.equal(weaponA.id, weaponB.id);
    assert.notEqual(weaponA.uuid, weaponB.uuid);

    assert.equal(resolveAttackWeapon(first, weaponB.uuid), null);

    assert.equal(resolveAttackWeapon(second, weaponA.uuid), null);
  });
});

describe("Armes Foundry — Propriétés affichées", () => {
  for (const attackType of ["melee", "ranged", "both"]) {
    it(`conserve le type d'attaque ${attackType}`, () => {
      const actor = createActor();

      const weapon = addWeapon(actor, {
        system: {
          attackType,
        },
      });

      assert.equal(
        resolveAttackWeapon(actor, weapon.uuid).attackType,
        attackType,
      );
    });
  }

  it("refuse un type d'attaque inconnu", () => {
    const actor = createActor();

    const weapon = addWeapon(actor, {
      system: {
        attackType: "unknown",
      },
    });

    assert.equal(resolveAttackWeapon(actor, weapon.uuid), null);
  });

  for (const range of [0, 1.5, 30]) {
    it(`conserve une portée valide de ${range} m`, () => {
      const actor = createActor();

      const weapon = addWeapon(actor, {
        system: {
          range,
        },
      });

      const option = resolveAttackWeapon(actor, weapon.uuid);

      assert.equal(option.range, range);
      assert.equal(option.hasRange, true);
    });
  }

  for (const range of [
    null,
    undefined,
    -1,
    "30",
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ]) {
    it(`neutralise la portée ${range}`, () => {
      const actor = createActor();

      const weapon = addWeapon(actor, {
        system: {
          range,
        },
      });

      const option = resolveAttackWeapon(actor, weapon.uuid);

      assert.equal(option.range, null);
      assert.equal(option.hasRange, false);
    });
  }

  it("utilise une image par défaut si nécessaire", () => {
    const actor = createActor();
    const weapon = addWeapon(actor);

    weapon.img = null;

    assert.equal(
      resolveAttackWeapon(actor, weapon.uuid).img,
      "icons/svg/sword.svg",
    );
  });
});

describe("Armes Foundry — Actualisation et sélection", () => {
  it("actualise les armes disponibles après équipement", () => {
    const actor = createActor();

    const weapon = addWeapon(actor, {
      system: {
        equipped: false,
      },
    });

    assert.equal(getAvailableWeapons(actor).length, 1);

    weapon.system.equipped = true;

    assert.equal(getAvailableWeapons(actor).length, 2);

    weapon.system.equipped = false;

    assert.equal(getAvailableWeapons(actor).length, 1);
    assert.equal(resolveAttackWeapon(actor, weapon.uuid), null);
  });

  it("relit les dégâts fixes de l'arme", () => {
    const actor = createActor();
    const weapon = addWeapon(actor, { damage: 3 });

    const first = resolveAttackWeapon(actor, weapon.uuid);

    weapon.system.damage = 5;

    const second = resolveAttackWeapon(actor, weapon.uuid);

    assert.equal(first.damage, 3);
    assert.equal(second.damage, 5);
  });

  it("ne remplace pas une arme supprimée par les mains nues", () => {
    const actor = createActor();
    const weapon = addWeapon(actor);

    actor.items.contents.length = 0;

    assert.equal(resolveAttackWeapon(actor, weapon.uuid), null);
  });

  it("refuse une sélection vide", () => {
    assert.equal(resolveAttackWeapon(createActor(), ""), null);
  });

  it("présélectionne les mains nues sans autre arme", () => {
    assert.equal(
      getInitialWeaponSelection(getAvailableWeapons(createActor())),
      UNARMED_SELECTION,
    );
  });

  it("présélectionne une arme unique", () => {
    const actor = createActor();
    const weapon = addWeapon(actor);

    assert.equal(
      getInitialWeaponSelection(getAvailableWeapons(actor)),
      weapon.uuid,
    );
  });

  it("impose un choix lorsque plusieurs armes sont disponibles", () => {
    const actor = createActor();

    addWeapon(actor, { id: "first" });
    addWeapon(actor, { id: "second" });

    assert.equal(getInitialWeaponSelection(getAvailableWeapons(actor)), "");
  });

  it("distingue les mains nues d'une sélection vide", () => {
    assert.equal(weaponSelectionToUuid(UNARMED_SELECTION), null);

    assert.equal(weaponSelectionToUuid(""), "");

    assert.equal(
      weaponSelectionToUuid("Actor.test.Item.weapon"),
      "Actor.test.Item.weapon",
    );
  });
});
