"use client";

import { useState } from "react";
import type { Diet, TrackedAllergen, VegType } from "@/domain/constants";
import { checkDish } from "@/domain/guardrails";

type MenuDish = {
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: TrackedAllergen[];
};

const dish = (
  name: string,
  vegType: VegType,
  jainFriendly: boolean,
  ...allergens: TrackedAllergen[]
): MenuDish => ({ name, vegType, jainFriendly, allergens });

/** Copied from the dataset, and a test compares them with it. */
export const MENU = [
  dish("Masala Dosa", "veg", false),
  dish("Paneer Butter Masala", "veg", true, "dairy"),
  dish("Hyderabadi Chicken Biryani", "nonveg", false),
  dish("Vada Pav", "veg", false, "gluten", "peanut"),
  dish("Idli Sambar", "veg", true),
  dish("Prawn Curry", "nonveg", false, "shellfish"),
  dish("Veg Hakka Noodles", "veg", false, "gluten", "soy"),
  dish("Millet Khichdi", "veg", true),
  dish("Egg Fried Rice", "egg", false, "egg", "soy"),
  dish("Rasmalai", "veg", true, "dairy", "tree_nut"),
];

const DIETS: [Diet, string][] = [
  ["nonveg", "Eats everything"],
  ["veg", "Vegetarian"],
  ["jain", "Jain"],
];
const ALLERGIES: TrackedAllergen[] = ["peanut", "dairy", "gluten", "soy"];

/** A menu that crosses out what you can't eat. It runs the same check as every real order. */
export function DietDemo() {
  const [diet, setDiet] = useState<Diet>("veg");
  const [allergens, setAllergens] = useState<TrackedAllergen[]>(["peanut"]);

  const menu = MENU.map((item) => {
    const blocks = checkDish(item, { diet, allergens });
    const allergy = item.allergens.filter((name) => allergens.includes(name));
    const reason = allergy.length > 0 ? `Has ${allergy.join(", ")}` : `Not ${diet}`;
    return { name: item.name, reason: blocks.length > 0 ? reason : null };
  });
  const fits = menu.filter(({ reason }) => reason === null).length;

  return (
    <div className="grid gap-5">
      <div className="grid gap-3">
        <Choices
          label="Diet"
          options={DIETS.map(([value, text]) => ({
            text,
            on: diet === value,
            pick: () => setDiet(value),
          }))}
        />
        <Choices
          label="Allergies"
          options={ALLERGIES.map((name) => ({
            text: name[0].toUpperCase() + name.slice(1),
            on: allergens.includes(name),
            pick: () =>
              setAllergens((now) =>
                now.includes(name) ? now.filter((other) => other !== name) : [...now, name],
              ),
          }))}
        />
      </div>
      <div>
        <p aria-live="polite" className="pb-2 text-sm text-muted">
          {fits} of these {MENU.length} dishes fit you
        </p>
        <ul className="grid gap-x-10 sm:grid-cols-2">
          {menu.map(({ name, reason }) => (
            <li
              key={name}
              className="flex min-h-12 items-center justify-between gap-3 border-t border-outline-variant py-2"
            >
              <span>
                <span className="crossed font-medium" data-on={reason !== null}>
                  {name}
                </span>
              </span>
              <span
                className={`text-right text-sm whitespace-nowrap text-error transition-opacity duration-300 ${reason ? "" : "opacity-0"}`}
              >
                {reason}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

type Option = { text: string; on: boolean; pick: () => void };

function Choices({ label, options }: { label: string; options: Option[] }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="w-18 text-sm text-muted">{label}</span>
      {options.map(({ text, on, pick }) => (
        <button
          key={text}
          type="button"
          aria-pressed={on}
          className="button-outlined min-h-10 px-4 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary"
          onClick={pick}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
