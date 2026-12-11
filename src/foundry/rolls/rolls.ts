import type { Token } from "@client/canvas/placeables/_module.mjs";
import { CharacterData } from "../../data/actor/character.js";
import { NPCData } from "../../data/actor/npc.js";
import { calculateDamage } from "../../rules/conflit/damage.js";
import {
  isValidDamageBonus,
  isValidWeaponDamage,
} from "../../rules/item/weapon.js";
import { calculateCharacteristicSkillBonus } from "../../rules/resolution/modifiers.js";
import { resolveAction } from "../../rules/resolution/resolution.js";
import type { AttackDialogConfig } from "../../sheets/dialogs/roll-dialog.js";
import {
  type RollDialogResult,
  SeptarisRollDialog,
} from "../../sheets/dialogs/roll-dialog.js";
import {
  type AttackFeatDie,
  type AttackMetadata,
  isAttackFeatDie,
} from "../combat/attack-metadata.js";
import type { ActionUsageDetails } from "../items/actions.js";
import {
  getAvailableWeapons,
  getInitialWeaponSelection,
  resolveAttackWeapon,
  type WeaponOption,
  weaponSelectionToUuid,
} from "../items/weapons.js";
import { requestDamageApplication } from "../network/damage-requests.js";
import { getRollMessageModeLabel } from "./chat-message-modes.js";
import { buildFormula } from "./roll-formula.js";

export type RollType = "default" | "attack";

export interface AttackRollOptions {
  weaponUuid?: string | null;

  action?: {
    name: string;

    prepare: () => Promise<ActionUsageDetails | null>;
  };
}

export const roll = async (
  character: CharacterData | NPCData,
  withFeatDie: boolean = true,
  type: RollType = "default",
  attackOptions: AttackRollOptions = {},
) => {
  let actor = character.parent;

  let currentSystem = character;

  let attackConfig: AttackDialogConfig | undefined;

  let targetTokenUuid: string | undefined;
  let targetActorUuid: string | undefined;

  let defender: foundry.documents.Actor | null = null;

  let weapon: WeaponOption | null = null;

  // ------------------------------------------------
  // Préparation de l'attaque
  // ------------------------------------------------

  if (type === "attack") {
    if (!game.user.isGM && !actor.isOwner) {
      ui.notifications.error("SEPTARIS.Attack.Permission", { localize: true });

      return;
    }

    const targets: Token[] = Array.from(game.user.targets);

    if (targets.length === 0) {
      ui.notifications.error("SEPTARIS.Roll.NoTarget", { localize: true });

      return;
    }

    if (targets.length > 1) {
      ui.notifications.error("SEPTARIS.Roll.TooManyTargets", {
        localize: true,
      });

      return;
    }

    const target = targets[0];

    const targetSystem = target.actor?.system;

    if (
      !target.actor ||
      (!(targetSystem instanceof CharacterData) &&
        !(targetSystem instanceof NPCData))
    ) {
      ui.notifications.error("SEPTARIS.Roll.InvalidTargets", {
        localize: true,
      });

      return;
    }

    if (!isValidWeaponDamage(targetSystem.defense)) {
      ui.notifications.error("SEPTARIS.Roll.InvalidDefense", {
        localize: true,
      });

      return;
    }

    targetTokenUuid = target.document.uuid;
    targetActorUuid = target.actor.uuid;

    const weapons = getAvailableWeapons(actor);

    const weaponLocked = attackOptions.weaponUuid !== undefined;

    let selectedWeapon = getInitialWeaponSelection(weapons);

    let lockedWeaponName = "";

    if (weaponLocked) {
      const lockedWeapon = resolveAttackWeapon(
        actor,
        attackOptions.weaponUuid ?? null,
      );

      if (!lockedWeapon) {
        ui.notifications.error("SEPTARIS.Attack.WeaponUnavailable", {
          localize: true,
        });

        return;
      }

      selectedWeapon = lockedWeapon.selection;

      lockedWeaponName = `${lockedWeapon.name} (+${lockedWeapon.damage})`;
    }

    attackConfig = {
      targetName: target.actor.name,
      targetDefense: targetSystem.defense,

      weapons,

      selectedWeapon,
      weaponLocked,
      lockedWeaponName,
    };
  }

  // ------------------------------------------------
  // Dialogue de résolution
  // ------------------------------------------------

  const dialog = new SeptarisRollDialog({
    ...(attackOptions.action ? { title: attackOptions.action.name } : {}),
    characteristics: currentSystem.characteristicsModifiers,

    skills: currentSystem.skills,

    withFeatDie,

    type,
    attack: attackConfig,
  });

  const rollOptions = await dialog.waitForResult();

  if (!rollOptions) {
    return;
  }

  let difficulty = rollOptions.difficulty;

  let damageBonus = 0;

  // ------------------------------------------------
  // Revalidation après le dialogue
  // ------------------------------------------------

  if (type === "attack") {
    const currentActor = await foundry.utils.fromUuid(actor.uuid);

    if (
      !(currentActor instanceof foundry.documents.Actor) ||
      (!(currentActor.system instanceof CharacterData) &&
        !(currentActor.system instanceof NPCData))
    ) {
      ui.notifications.error("SEPTARIS.Attack.InvalidAttacker", {
        localize: true,
      });

      return;
    }

    if (!game.user.isGM && !currentActor.isOwner) {
      ui.notifications.error("SEPTARIS.Attack.Permission", { localize: true });

      return;
    }

    actor = currentActor as typeof actor;
    currentSystem = currentActor.system;

    if (!targetTokenUuid || !targetActorUuid) {
      return;
    }

    const targetDocument = await foundry.utils.fromUuid(targetTokenUuid);

    if (
      !(targetDocument instanceof foundry.documents.TokenDocument) ||
      !targetDocument.actor ||
      targetDocument.actor.uuid !== targetActorUuid
    ) {
      ui.notifications.error("SEPTARIS.Roll.InvalidTargets", {
        localize: true,
      });

      return;
    }

    defender = targetDocument.actor;

    const defenderSystem = defender.system;

    if (
      !(defenderSystem instanceof CharacterData) &&
      !(defenderSystem instanceof NPCData)
    ) {
      ui.notifications.error("SEPTARIS.Roll.InvalidTargets", {
        localize: true,
      });

      return;
    }

    difficulty = defenderSystem.defense;

    if (!isValidWeaponDamage(difficulty)) {
      ui.notifications.error("SEPTARIS.Roll.InvalidDefense", {
        localize: true,
      });

      return;
    }

    const selection = rollOptions.weaponSelection;

    // Une sélection vide ne représente pas
    // une attaque à mains nues.
    if (typeof selection !== "string" || selection.trim() === "") {
      ui.notifications.error("SEPTARIS.Attack.SelectWeapon", {
        localize: true,
      });

      return;
    }

    // Une arme verrouillée ne peut pas être remplacée
    // en modifiant les données du formulaire.
    if (
      attackConfig?.weaponLocked &&
      selection !== attackConfig.selectedWeapon
    ) {
      ui.notifications.error("SEPTARIS.Attack.WeaponUnavailable", {
        localize: true,
      });

      return;
    }

    const selectedUuid = weaponSelectionToUuid(selection);

    // L'arme doit également figurer parmi les choix
    // présentés lors de l'ouverture du dialogue.
    if (
      !attackConfig?.weapons.some((option) => option.selection === selection)
    ) {
      ui.notifications.error("SEPTARIS.Attack.WeaponUnavailable", {
        localize: true,
      });

      return;
    }

    weapon = resolveAttackWeapon(actor, selectedUuid);

    if (!weapon) {
      ui.notifications.error("SEPTARIS.Attack.WeaponUnavailable", {
        localize: true,
      });

      return;
    }

    if (!isValidDamageBonus(rollOptions.damageBonus)) {
      ui.notifications.error("SEPTARIS.Attack.InvalidDamageBonus", {
        localize: true,
      });

      return;
    }

    damageBonus = rollOptions.damageBonus;
  }

  // --------------------------------------------------
  // Revalidation de l'action générique
  // --------------------------------------------------

  const actionContext = attackOptions.action
    ? await attackOptions.action.prepare()
    : null;

  if (attackOptions.action && !actionContext) {
    return;
  }

  // ------------------------------------------------
  // Modificateurs du jet
  // ------------------------------------------------

  const messageMode = rollOptions.messageMode;

  const characteristicValue = Reflect.get(
    currentSystem.characteristicsModifiers,
    rollOptions.characteristic,
  );

  const proficiencyValue = Reflect.get(currentSystem.skills, rollOptions.skill);

  const characteristicModifier =
    typeof characteristicValue === "number" ? characteristicValue : 0;

  const proficiency =
    typeof proficiencyValue === "number" ? proficiencyValue : 1;

  const characteristicSkillBonus = calculateCharacteristicSkillBonus(
    characteristicModifier,
    proficiency,
  );

  const formula = buildFormula(
    rollOptions.mode,
    rollOptions.narration,
    rollOptions.bonus,
    characteristicSkillBonus,
  );

  const flavor = buildRollFlavor(rollOptions, currentSystem);

  // ------------------------------------------------
  // Capture du dé de Prouesse
  // ------------------------------------------------

  let featDie: AttackFeatDie | null = null;

  if (withFeatDie && currentSystem instanceof CharacterData) {
    if (!isAttackFeatDie(currentSystem.featDice)) {
      ui.notifications.error("SEPTARIS.Attack.InvalidFeatDie", {
        localize: true,
      });

      return;
    }

    featDie = currentSystem.featDice;
  }

  // ------------------------------------------------
  // Jets de dés
  // ------------------------------------------------

  const mainRoll = await new Roll(formula, getRollData()).evaluate();

  let featRoll: Roll | undefined;

  let featSuccess: boolean | undefined;

  if (featDie !== null) {
    featRoll = await new Roll(`1d${featDie}`, getRollData()).evaluate();

    featSuccess = Number(featRoll.total) === featDie;
  }

  // ------------------------------------------------
  // Résolution
  // ------------------------------------------------

  const result = resolveAction({
    total: mainRoll.total,
    target: difficulty,
    featSuccess: featSuccess ?? false,
  });

  let damage = 0;

  if (type === "attack" && weapon) {
    if (
      !Number.isSafeInteger(mainRoll.total) ||
      !Number.isSafeInteger(result.finalMargin)
    ) {
      ui.notifications.error("SEPTARIS.Attack.InvalidDamage", {
        localize: true,
      });

      return;
    }

    if (result.success) {
      damage = calculateDamage(result.finalMargin, weapon.damage, damageBonus);
    }

    if (!isValidWeaponDamage(damage)) {
      ui.notifications.error("SEPTARIS.Attack.InvalidDamage", {
        localize: true,
      });

      return;
    }
  }

  // ------------------------------------------------
  // Métadonnées de l'attaque
  // ------------------------------------------------

  let attackMetadata: AttackMetadata | null = null;

  if (type === "attack" && weapon && targetTokenUuid && targetActorUuid) {
    attackMetadata = {
      kind: "attack",

      attackerUuid: actor.uuid,
      targetTokenUuid,
      targetActorUuid,

      targetDefense: difficulty,

      weaponUuid: weapon.weaponUuid,
      weaponType: weapon.weaponType,
      weaponDamage: weapon.damage,

      damageBonus,

      featDie,

      expectedDamage: damage,
    };
  }

  // ------------------------------------------------
  // Carte de chat
  // ------------------------------------------------

  const templateData = {
    actorName: actor.name,
    actorImg: actor.img,

    ...(actionContext ? { actionContext } : {}),

    characteristic: rollOptions.characteristic,
    skill: rollOptions.skill,

    modifier: characteristicSkillBonus,
    narration: rollOptions.narration,
    bonus: rollOptions.bonus,

    modeLabel: rollOptions.mode,
    modeClass: `roll-card__mode--${rollOptions.mode}`,

    roll: mainRoll,

    withFeatDie,
    featRoll,
    featDie: featDie ?? undefined,
    featSuccess,

    hasDifficulty: true,
    difficulty,

    marginLabel: result.margin,
    finalMarginLabel: result.finalMargin,

    outcomeLabel: game.i18n.localize(`SEPTARIS.Resolution.${result.outcome}`),

    outcomeDetail: featSuccess
      ? game.i18n.localize("SEPTARIS.Roll.FeatSuccess")
      : null,

    outcomeClass: `roll-card__outcome--${
      result.success ? "success" : "failure"
    }`,

    formula: mainRoll.formula,

    rollType: type,

    defender: type === "attack" ? defender : "",

    weapon,
    weaponDamage: weapon?.damage ?? 0,
    damageBonus,

    attackSuccess: result.success,

    damage,
  };

  const content = await foundry.applications.handlebars.renderTemplate(
    "systems/septaris/templates/chat/roll.hbs",
    templateData,
  );

  const rolls = [JSON.stringify(mainRoll.toJSON())];

  if (featRoll) {
    rolls.push(JSON.stringify(featRoll.toJSON()));
  }

  const chatData = {
    author: game.user.id,

    speaker: ChatMessage.getSpeaker({
      actor,
      token: actor.token ?? undefined,
    }),

    flavor,
    content,
    rolls,

    style: CONST.CHAT_MESSAGE_STYLES.OTHER,

    flags: attackMetadata
      ? {
          septaris: {
            attack: attackMetadata,
          },
        }
      : {},
  };

  ChatMessage.applyMode(chatData, messageMode);

  const message = await ChatMessage.create(chatData);

  // ------------------------------------------------
  // Application automatique des dégâts
  // ------------------------------------------------

  if (type === "attack" && damage > 0) {
    try {
      if (!message?.uuid) {
        throw new Error("SEPTARIS | Message d'attaque non enregistré");
      }

      const application = await requestDamageApplication(message.uuid);

      if (application.reason) {
        const key =
          application.reason === "defenseChanged"
            ? "SEPTARIS.Roll.DefenseChanged"
            : `SEPTARIS.Attack.Refused.${application.reason}`;

        ui.notifications.warn(key, { localize: true });
      } else if (!application.applied && !application.alreadyApplied) {
        ui.notifications.warn("SEPTARIS.Attack.DamageNotApplied", {
          localize: true,
        });
      }
    } catch (error) {
      console.error("SEPTARIS | Erreur d'application des dégâts :", error);

      ui.notifications.error("SEPTARIS.Attack.ApplicationFailed", {
        localize: true,
      });
    }
  }

  return {
    roll: mainRoll,
    featRoll,
  };
};

export const rollInitiative = async (character: CharacterData) => {
  const formula = buildFormula(
    "normal",
    0,
    0,
    character.characteristicsModifiers.dexterity,
  );

  // Jet principal
  const roll = await new Roll(formula, getRollData()).evaluate();

  return {
    roll,
  };
};

const getRollData = (): Record<string, unknown> => {
  return {};
};

const buildRollFlavor = (
  rollOptions: RollDialogResult,
  character: CharacterData | NPCData,
): string => {
  const parts: string[] = [];

  const visibilityLabel = getRollMessageModeLabel(rollOptions.messageMode);

  if (visibilityLabel) {
    parts.push(visibilityLabel);
  }

  return `${character.parent.name} — ${parts.join(" • ")}`;
};
