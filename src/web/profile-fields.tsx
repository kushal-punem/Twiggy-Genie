import { CITIES, DIETS, TRACKED_ALLERGENS } from "@/domain/constants";
import type { Profile } from "./api";

const DIET_LABEL: Record<(typeof DIETS)[number], string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-vegetarian",
};

const isTracked = (name: string) => (TRACKED_ALLERGENS as readonly string[]).includes(name);

/** The food profile, used when signing up and when editing it later. */
export function ProfileFields({ profile }: { profile?: Profile }) {
  const allergens = profile?.allergens ?? [];
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">
          Diet
          <select name="diet" required defaultValue={profile?.diet ?? ""} className="field">
            <option value="" disabled>
              Choose one
            </option>
            {DIETS.map((diet) => (
              <option key={diet} value={diet}>
                {DIET_LABEL[diet]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          City
          <select name="city" required defaultValue={profile?.city ?? ""} className="field">
            <option value="" disabled>
              Choose one
            </option>
            {CITIES.map((city) => (
              <option key={city}>{city}</option>
            ))}
          </select>
        </label>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">Allergies</legend>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {TRACKED_ALLERGENS.map((name) => (
            <label key={name} className="flex min-h-8 items-center gap-2">
              <input
                type="checkbox"
                name="allergens"
                value={name}
                defaultChecked={allergens.includes(name)}
                className="size-4 accent-primary"
              />
              {name.replace("_", " ")}
            </label>
          ))}
        </div>
        <label className="mt-2 grid gap-1 text-sm">
          Any others, separated by commas
          <input
            name="other_allergens"
            maxLength={100}
            defaultValue={allergens.filter((name) => !isTracked(name)).join(", ")}
            className="field"
          />
        </label>
      </fieldset>
      <label className="grid gap-1 text-sm font-medium">
        Delivery address
        <input
          name="address"
          required
          minLength={5}
          maxLength={300}
          autoComplete="street-address"
          defaultValue={profile?.address}
          className="field"
        />
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Food budget per order, in ₹ (optional)
        <input
          name="budget"
          type="number"
          min={1}
          max={1_000_000}
          step={1}
          defaultValue={profile?.budget ?? ""}
          className="field"
        />
      </label>
    </>
  );
}

export function readProfileFields(form: FormData) {
  const budget = String(form.get("budget") ?? "").trim();
  return {
    diet: String(form.get("diet")),
    city: String(form.get("city")),
    address: String(form.get("address")).trim(),
    allergens: [...form.getAll("allergens"), form.get("other_allergens") ?? ""]
      .map((name) => String(name).trim())
      .filter(Boolean),
    budget: budget === "" ? null : Number(budget),
  };
}
