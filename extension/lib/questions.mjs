export function draftOf(text) {
  const question = text.trim().replace(/\s+/g, " ");
  return `Thanks for asking. ${question} We will answer from the shop.`;
}

export function prepareQuestions(questions) {
  return questions
    .filter((item) => item && typeof item.text === "string" && item.text.trim() && !/<[a-z!/]/i.test(item.text))
    .map((item) => ({
      id: item.id,
      question: item.text.trim(),
      draft: draftOf(item.text),
      action: "copy",
    }));
}
