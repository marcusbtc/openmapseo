import { goalAnswer, type GoalTemplates } from "@/features/review-goal/goal-text";

function start(box: HTMLElement) {
  const templates = JSON.parse(box.dataset.templates ?? "null") as GoalTemplates | null;
  const locale = box.dataset.locale;
  const result = box.querySelector<HTMLElement>("[data-review-goal-result]");
  const number = result?.querySelector<HTMLElement>(".rg-number");
  const text = result?.querySelector<HTMLElement>("[data-review-goal-text]");
  if (!templates || !locale || !result || !number || !text) return;
  const value = (name: string) => box.querySelector<HTMLInputElement>(`[data-review-goal-field="${name}"]`)?.value ?? "";
  const update = () => {
    const answer = goalAnswer({ rating: value("rating"), count: value("count"), target: value("target") }, templates, locale);
    result.dataset.reviewGoalResult = answer.ok ? "ok" : "error";
    number.hidden = answer.number === null;
    number.textContent = answer.number;
    text.textContent = answer.text;
  };
  box.addEventListener("input", update);
  update();
}

document.querySelectorAll<HTMLElement>("[data-review-goal]").forEach(start);
