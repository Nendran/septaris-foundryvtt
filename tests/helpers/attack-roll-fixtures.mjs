export function createMockWeapon(actor, damage = 0) {
  return {
    id: "test-weapon",
    uuid: `${actor.uuid}.Item.test-weapon`,

    name: "Arme de test",
    img: "icons/svg/sword.svg",
    sort: 0,

    type: "weapon",
    parent: actor,
    isOwner: true,

    system: {
      weaponType: "manufactured",
      attackType: "melee",

      quantity: 1,
      equipped: true,

      damage,
      range: null,
    },
  };
}

export function installAttackRollFixtures() {
  const documents = new Map();

  class MockRollActor {}

  class MockRollTokenDocument {
    constructor(uuid, actor) {
      this.uuid = uuid;
      this.actor = actor;
    }
  }

  globalThis.foundry.documents = {
    ...globalThis.foundry.documents,

    Actor: MockRollActor,

    TokenDocument: MockRollTokenDocument,
  };

  globalThis.foundry.utils = {
    ...globalThis.foundry.utils,

    async fromUuid(uuid) {
      return documents.get(uuid) ?? null;
    },
  };

  function registerActor(actor, weaponDamage = 0) {
    Object.setPrototypeOf(actor, MockRollActor.prototype);

    actor.isOwner = true;

    actor.items ??= {
      contents: [],
    };

    if (weaponDamage > 0) {
      actor.items.contents.push(createMockWeapon(actor, weaponDamage));
    }

    documents.set(actor.uuid, actor);

    return actor;
  }

  function target(actor) {
    const name = actor?.name ?? "empty";

    const document = new MockRollTokenDocument(
      `Scene.test.Token.${name}`,
      actor,
    );

    documents.set(document.uuid, document);

    return {
      id: `token-${name}`,
      actor,
      document,
    };
  }

  function completeResult(result, config) {
    if (!result) {
      return result;
    }

    return {
      weaponSelection: config.attack?.selectedWeapon ?? "",

      damageBonus: 0,

      ...result,
    };
  }

  return {
    registerActor,
    target,
    completeResult,
  };
}
