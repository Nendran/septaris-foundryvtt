import type { ModelPropsFromSchema } from "@common/data/fields.mjs";

const fields = foundry.data.fields;

export function defineSharedSchema() {
  return {
    description: new fields.HTMLField({
      required: true,
      nullable: false,
      initial: "",
    }),
  };
}

export function definePhysicalItemSchema() {
  const sharedSchema = defineSharedSchema();
  return {
    ...sharedSchema,
    weight: new fields.NumberField<number, number, true, false, true>({
      required: true,
      nullable: false,
      integer: false,
      min: 0,
      initial: 0,
    }),
    quantity: new fields.NumberField<number, number, true, false, true>({
      required: true,
      nullable: false,
      integer: true,
      min: 0,
      initial: 1,
    }),
  };
}

export function defineEquipableItemSchema() {
  const physicalItemSchema = definePhysicalItemSchema();
  return {
    ...physicalItemSchema,
    equipped: new fields.BooleanField<boolean, boolean, true, false, true>({
      required: true,
      nullable: false,
      initial: false,
    }),
  };
}

type SharedSchema = ReturnType<typeof defineSharedSchema>;

export type SharedProps = ModelPropsFromSchema<SharedSchema>;

type PhysicalItemSchema = ReturnType<typeof definePhysicalItemSchema>;

export type PhysicalItemProps = ModelPropsFromSchema<PhysicalItemSchema>;

type EquipableItemSchema = ReturnType<typeof defineEquipableItemSchema>;

export type EquipableItemProps = ModelPropsFromSchema<EquipableItemSchema>;
