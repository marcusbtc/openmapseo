import type { ImageRecipe } from "./images/image-recipes";

export type ImageBrief = { recipe: ImageRecipe; category: string | null; references: number; logo: boolean };

const RECIPE_LINES: Record<ImageRecipe, string> = {
  auto: "",
  work: "Show the service while it is being done.",
  place: "Show the place itself, ready for customers.",
  product: "Show the product as the only subject.",
  offer: "Show what the offer gives the customer.",
  photo: "Improve the attached photo: better light, color and framing. Keep the same place, people, products and objects, and add nothing.",
};

const REFERENCE_LINE = "The attached photos show the real place, products and light. Take the look from them and create a new scene instead of copying one.";
const LOGO_LINE = "Keep the lower right corner calm and free of the main subject.";

export function imageDirection({ recipe, references, logo }: ImageBrief): string {
  return [RECIPE_LINES[recipe], references > 0 && recipe !== "photo" ? REFERENCE_LINE : "", logo ? LOGO_LINE : ""].filter(Boolean).join(" ");
}
