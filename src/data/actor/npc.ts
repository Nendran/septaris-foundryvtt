import type { ModelPropsFromSchema } from "@common/data/fields.mjs";
import { calculateCharacteristicModifiers } from "../../rules/character/characteristics.js";
import { calculateNextSkillProficiency } from "../../rules/character/skill.js";
import { calculateSpeed } from "../../rules/character/speed.js";
import type {
  characteristicsModifiers,
  Proficiency,
} from "../../rules/character/types.js";
import { calculateArmorDefenseBonus } from "../../rules/item/armor.js";
import { defineSharedSchema, type SkillKey } from "./shared-fields.js";

function defineNPCSchema() {
  const sharedSchema = defineSharedSchema();

  return {
    ...sharedSchema,
    baseDefense: new fields.NumberField<number, number, true, false, true>({
      required: true,
      nullable: false,
      integer: true,
      min: 0,
      initial: 12,
    }),
  };
}

export type NPCSchema = ReturnType<typeof defineNPCSchema>;

type ActorParent = InstanceType<typeof Actor.implementation>;

type NPCProps = ModelPropsFromSchema<NPCSchema>;

const fields = foundry.data.fields;

export class NPCData extends foundry.abstract.TypeDataModel<
  ActorParent,
  NPCSchema
> {
  declare health: NPCProps["health"];

  declare level: NPCProps["level"];

  declare characteristics: NPCProps["characteristics"];

  declare baseDefense: NPCProps["baseDefense"];

  declare defenseAdjustment: NPCProps["defenseAdjustment"];

  declare skills: NPCProps["skills"];

  declare characteristicsModifiers: characteristicsModifiers;

  static override defineSchema = defineNPCSchema;

  get speed(): number {
    return calculateSpeed();
  }

  get weaponDamage(): number {
    return 0;
  }

  get armorDefenseBonus(): number {
    return calculateArmorDefenseBonus(this.parent?.items?.contents ?? []);
  }

  get defense(): number {
    return this.baseDefense + this.armorDefenseBonus + this.defenseAdjustment;
  }

  async takeDamage(damage: number) {
    const newHealth = this.health.value - damage;
    await this.parent.update({
      "system.health.value": Math.max(0, newHealth),
    });
  }

  /** @inheritDoc */
  override prepareDerivedData(): void {
    super.prepareDerivedData();

    this.characteristicsModifiers = calculateCharacteristicModifiers(
      this.characteristics.strength,
      this.characteristics.dexterity,
      this.characteristics.constitution,
      this.characteristics.intelligence,
      this.characteristics.instinct,
      this.characteristics.charisma,
    );

    this.health.value = Math.min(this.health.value, this.health.max);
  }

  getNextSkillProficiency(skillKey: SkillKey): Proficiency {
    return calculateNextSkillProficiency(this.skills[skillKey] as Proficiency);
  }
}
