import assert from "node:assert/strict";
import { describe, it } from "node:test";

class MockApplicationV2 {
  renderCalls = [];

  closeCalls = 0;

  async _prepareContext() {
    return {
      nativeContext: true,
    };
  }

  render(options) {
    this.renderCalls.push(options);
    return this;
  }

  async close() {
    this.closeCalls++;
    await this._preClose({});
  }

  async _preClose() {}
}

globalThis.foundry = {
  applications: {
    api: {
      ApplicationV2: MockApplicationV2,

      HandlebarsApplicationMixin: (Base) => Base,
    },
  },
};

globalThis.game = {
  i18n: {
    localize: (key) => key,
  },

  settings: {
    get: () => "public",
  },
};

globalThis.CONFIG = {
  ChatMessage: {
    modes: {
      public: {
        label: "Public",
      },

      gmroll: {
        label: "MJ",
      },

      blindroll: {
        label: "Aveugle",
      },

      ic: {
        label: "Personnage",
      },
    },
  },
};

const { SeptarisRollDialog } = await import(
  "../scripts/sheets/dialogs/roll-dialog.js"
);

function createAttackConfig(overrides = {}) {
  return {
    targetName: "Gobelin",
    targetDefense: 12,

    weapons: [],

    selectedWeapon: "unarmed",
    weaponLocked: false,
    lockedWeaponName: "",

    ...overrides,
  };
}

function createFormData(overrides = {}) {
  return {
    characteristic: "strength",
    skill: "handtohand",

    narration: "1",
    bonus: "2",

    difficulty: "12",
    mode: "normal",
    messageMode: "public",

    weaponSelection: "unarmed",
    damageBonus: "0",

    ...overrides,
  };
}

async function submitDialog(data, config = {}) {
  const dialog = new SeptarisRollDialog({
    type: "attack",
    attack: createAttackConfig(),
    ...config,
  });

  const pending = dialog.waitForResult();

  const handler = SeptarisRollDialog.DEFAULT_OPTIONS.form.handler;

  await handler.call(dialog, {}, {}, { object: data });

  const result = await pending;

  return {
    dialog,
    result,
  };
}

describe("Dialogue — Configuration", () => {
  it("hérite de l'application Foundry", () => {
    assert.ok(new SeptarisRollDialog() instanceof MockApplicationV2);
  });

  it("conserve le jet générique par défaut", () => {
    const dialog = new SeptarisRollDialog();

    assert.equal(dialog.rollConfig.type, "default");
    assert.equal(dialog.rollConfig.attack, undefined);
  });

  it("conserve les informations de l'attaque", () => {
    const attack = createAttackConfig();

    const dialog = new SeptarisRollDialog({
      type: "attack",
      attack,
    });

    assert.deepEqual(dialog.rollConfig.attack, attack);
  });

  it("prépare un contexte de rendu complet", async () => {
    const attack = createAttackConfig();

    const dialog = new SeptarisRollDialog({
      type: "attack",
      attack,
    });

    const context = await dialog._prepareContext({});

    assert.equal(context.nativeContext, true);

    assert.equal(context.rollConfig.attack.targetDefense, 12);

    assert.deepEqual(
      context.modes.map((mode) => mode.value),
      ["normal", "advantage", "disadvantage"],
    );

    assert.ok(context.messageModes.some((mode) => mode.value === "public"));

    assert.ok(!context.messageModes.some((mode) => mode.value === "ic"));
  });

  it("conserve une arme verrouillée dans le contexte", async () => {
    const dialog = new SeptarisRollDialog({
      type: "attack",

      attack: createAttackConfig({
        selectedWeapon: "Actor.test.Item.sword",

        weaponLocked: true,
        lockedWeaponName: "Épée (+4)",
      }),
    });

    const context = await dialog._prepareContext({});

    assert.equal(context.rollConfig.attack.weaponLocked, true);

    assert.equal(context.rollConfig.attack.lockedWeaponName, "Épée (+4)");
  });
});

describe("Dialogue — Soumission", () => {
  it("lit les paramètres du formulaire", async () => {
    const { result } = await submitDialog(
      createFormData({
        weaponSelection: "Actor.test.Item.sword",
        damageBonus: "3",
      }),
    );

    assert.deepEqual(result, {
      characteristic: "strength",
      skill: "handtohand",

      narration: 1,
      bonus: 2,

      difficulty: 12,
      mode: "normal",
      messageMode: "public",

      weaponSelection: "Actor.test.Item.sword",
      damageBonus: 3,
    });
  });

  it("distingue le bonus au jet du bonus de dégâts", async () => {
    const { result } = await submitDialog(
      createFormData({
        bonus: "4",
        damageBonus: "-2",
      }),
    );

    assert.equal(result.bonus, 4);
    assert.equal(result.damageBonus, -2);
  });

  for (const mode of ["normal", "advantage", "disadvantage"]) {
    it(`conserve le mode ${mode}`, async () => {
      const { result } = await submitDialog(createFormData({ mode }));

      assert.equal(result.mode, mode);
    });
  }

  it("normalise un mode inconnu", async () => {
    const { result } = await submitDialog(
      createFormData({
        mode: "unknown",
      }),
    );

    assert.equal(result.mode, "normal");
  });

  it("conserve la visibilité MJ", async () => {
    const { result } = await submitDialog(
      createFormData({
        messageMode: "gmroll",
      }),
    );

    assert.equal(result.messageMode, "gmroll");
  });

  it("normalise une visibilité inconnue", async () => {
    const { result } = await submitDialog(
      createFormData({
        messageMode: "unknown",
      }),
    );

    assert.equal(result.messageMode, "public");
  });

  it("conserve une sélection d'arme vide pour validation", async () => {
    const { result } = await submitDialog(
      createFormData({
        weaponSelection: "",
      }),
    );

    assert.equal(result.weaponSelection, "");
  });

  it("neutralise une référence d'arme non textuelle", async () => {
    const { result } = await submitDialog(
      createFormData({
        weaponSelection: 123,
      }),
    );

    assert.equal(result.weaponSelection, "");
  });

  for (const [value, expected] of [
    [0, 0],
    [3, 3],
    ["4", 4],
    ["-3", -3],
    [" 2 ", 2],
    [undefined, 0],
    [null, 0],
  ]) {
    it(`lit le bonus de dégâts ${value}`, async () => {
      const { result } = await submitDialog(
        createFormData({
          damageBonus: value,
        }),
      );

      assert.equal(result.damageBonus, expected);
    });
  }

  for (const value of ["", "   ", "invalid", true, {}]) {
    it(`conserve un bonus invalide comme NaN : ${String(value)}`, async () => {
      const { result } = await submitDialog(
        createFormData({
          damageBonus: value,
        }),
      );

      assert.ok(Number.isNaN(result.damageBonus));
    });
  }

  it("laisse le moteur refuser les valeurs fractionnaires", async () => {
    const { result } = await submitDialog(
      createFormData({
        damageBonus: "1.5",
      }),
    );

    assert.equal(result.damageBonus, 1.5);
  });

  it("conserve le jet générique sans sélection d'arme", async () => {
    const { result } = await submitDialog(
      {
        characteristic: "strength",
        difficulty: "15",
      },
      {
        type: "default",
        attack: undefined,
      },
    );

    assert.equal(result.difficulty, 15);
    assert.equal(result.weaponSelection, "");
    assert.equal(result.damageBonus, 0);
  });
});

describe("Dialogue — Cycle de vie", () => {
  it("ouvre le dialogue en attendant une réponse", async () => {
    const dialog = new SeptarisRollDialog();

    const pending = dialog.waitForResult();

    assert.deepEqual(dialog.renderCalls, [{ force: true }]);

    await dialog.close();

    assert.equal(await pending, null);
  });

  it("résout une annulation à null", async () => {
    const dialog = new SeptarisRollDialog();

    const pending = dialog.waitForResult();

    const cancel = SeptarisRollDialog.DEFAULT_OPTIONS.actions["cancel-roll"];

    await cancel.call(dialog);

    assert.equal(dialog.closeCalls, 1);
    assert.equal(await pending, null);
  });

  it("conserve le résultat après soumission puis fermeture", async () => {
    const { dialog, result } = await submitDialog(
      createFormData({
        damageBonus: "2",
      }),
    );

    await dialog.close();

    assert.equal(result.damageBonus, 2);
    assert.equal(dialog.closeCalls, 1);
  });
});
