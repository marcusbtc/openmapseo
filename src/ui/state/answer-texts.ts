type AnswerTextKey = "lost" | "opening" | "crashTitle" | "crashBody" | "retry" | "home";

export type AnswerTexts = Record<AnswerTextKey, string>;

export function answerTexts(t: (key: AnswerTextKey) => string): AnswerTexts {
  return { lost: t("lost"), opening: t("opening"), crashTitle: t("crashTitle"), crashBody: t("crashBody"), retry: t("retry"), home: t("home") };
}
