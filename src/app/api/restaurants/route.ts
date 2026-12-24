import { NextResponse } from "next/server";
import { searchInput, searchRestaurants } from "@/domain/catalog";
import { readQuery, userRoute } from "@/http/handler";

const FIELDS = {
  numbers: [
    "max_price",
    "min_rating",
    "max_eta_minutes",
    "min_spice",
    "max_spice",
    "limit",
    "offset",
  ],
  lists: ["exclude_allergens"],
};

export const GET = userRoute(async ({ request, db, userId }) => {
  const input = readQuery(request, searchInput, FIELDS);
  return NextResponse.json(await searchRestaurants(db, userId, input));
});
