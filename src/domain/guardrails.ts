import { TRACKED_ALLERGENS, type Diet, type VegType } from "./constants";

export type DietaryNeeds = {
  diet: Diet;
  /** Names from normalizeAllergens. */
  allergens: readonly string[];
};

export type DishFacts = {
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: readonly string[];
};

export type DishBlock = {
  code: "DIET_CONFLICT" | "ALLERGEN_CONFLICT" | "ALLERGEN_UNVERIFIABLE";
  message: string;
};

const TRACKED: ReadonlySet<string> = new Set(TRACKED_ALLERGENS);

/** The dataset has no fish allergen, and lists none for Fish Fry, so seafood is found by name. */
const SEAFOOD_NAME = /fish|prawn|crab|shrimp|lobster|seafood/i;

const DIET_LABEL: Record<Diet, string> = {
  veg: "vegetarian",
  jain: "Jain",
  eggetarian: "eggetarian",
  nonveg: "non-vegetarian",
};

/** Lower is stricter. Each diet allows everything the stricter ones allow. */
const DIET_RANK: Record<Diet, number> = { jain: 0, veg: 1, eggetarian: 2, nonveg: 3 };

export function dietAllows(diet: Diet, dish: Pick<DishFacts, "vegType" | "jainFriendly">) {
  switch (diet) {
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
    case "veg":
      return dish.vegType === "veg";
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return true;
  }
}

/** Every reason this user can't have this dish. An empty list means it is allowed. */
export function checkDish(dish: DishFacts, needs: DietaryNeeds): DishBlock[] {
  const blocks: DishBlock[] = [];

  if (!dietAllows(needs.diet, dish)) {
    blocks.push({
      code: "DIET_CONFLICT",
      message: `${dish.name} does not fit a ${DIET_LABEL[needs.diet]} diet.`,
    });
  }

  const isConflict = (allergen: string) =>
    dish.allergens.includes(allergen) || (allergen === "fish" && SEAFOOD_NAME.test(dish.name));
  const conflicts = needs.allergens.filter(isConflict);
  if (conflicts.length > 0) {
    blocks.push({
      code: "ALLERGEN_CONFLICT",
      message: `${dish.name} contains or may contain ${listNames(conflicts)}, which you are allergic to.`,
    });
  }

  const unverifiable = needs.allergens.filter((a) => !TRACKED.has(a) && !isConflict(a));
  if (unverifiable.length > 0) {
    blocks.push({
      code: "ALLERGEN_UNVERIFIABLE",
      message: `Restaurants don't tell us about ${listNames(unverifiable)}, so we can't confirm ${dish.name} is safe for you.`,
    });
  }

  return blocks;
}

/** Applies a one-off request such as "no dairy today". It can only make the rules stricter. */
export function narrowNeeds(needs: DietaryNeeds, extra: Partial<DietaryNeeds>): DietaryNeeds {
  const diet =
    extra.diet && DIET_RANK[extra.diet] < DIET_RANK[needs.diet] ? extra.diet : needs.diet;
  return { diet, allergens: [...new Set([...needs.allergens, ...(extra.allergens ?? [])])] };
}

/** Shown as soon as an allergy we can't check is saved, not dish by dish. Null when all are fine. */
export function allergyWarning(allergens: readonly string[]): string | null {
  const unverifiable = allergens.filter((a) => !TRACKED.has(a));
  if (unverifiable.length === 0) return null;
  const names = listNames(unverifiable);
  const [noun, pronoun] =
    unverifiable.length === 1 ? ["allergy", "it's"] : ["allergies", "they're"];
  return `We've saved your ${names} ${noun}. Restaurants don't give us ${names} information, so we can't confirm any dish is safe, and we won't be able to take orders while ${pronoun} on your profile.`;
}

function listNames(allergens: readonly string[]) {
  return allergens.map((a) => a.replaceAll("_", " ")).join(", ");
}
