(() => {
  "use strict";

  const { start, say, number, date, el, heading, status, message, stars } = chatWidget;
  const SHOWN = 10;
  const TONES = { published: "good", approved: "good", failed: "bad", awaiting_approval: "pending", publishing: "pending" };

  function repliesOf(review) {
    const published = review.phase === "published";
    const live = review.replyOnGoogle ?? (published ? review.draft : null);
    const next = published ? null : review.draft;
    return [
      live === null ? null : { label: say("googleReply"), text: live },
      next === null ? null : { label: say(review.phase === "approved" ? "approvedReply" : "draft"), text: next },
    ].filter(Boolean);
  }

  function statusOf(review) {
    if (review.phase === "no_draft") return review.replyOnGoogle === null ? status(say("noReply"), "pending") : status(say("phase.published"), "good");
    return status(say(`phase.${review.phase}`), TONES[review.phase]);
  }

  function card(review) {
    return el(
      "article",
      { class: "review" },
      el("div", { class: "line" }, el("p", { class: "name" }, review.author), stars(review.stars)),
      el("p", { class: "quiet" }, [review.profile?.name, date(review.createdAt)].filter(Boolean).join(" · ")),
      el("p", { class: review.text ? "words" : "words quiet" }, review.text || say("noText")),
      repliesOf(review).map(({ label, text }) => el("div", { class: "answer" }, el("p", { class: "label" }, label), el("p", { class: "words" }, text))),
      el("div", { class: "line" }, statusOf(review), review.publishedAt ? el("span", { class: "quiet" }, date(review.publishedAt)) : null),
      review.error ? el("p", { class: "quiet" }, say("refused", { reason: review.error.text ?? review.error.code })) : null,
    );
  }

  function ready(data) {
    if (!Array.isArray(data.reviews)) return card(data);
    if (data.reviews.length === 0) return message(say(data.needsSync ? "neverFetched" : "none"));
    const shown = data.reviews.slice(0, SHOWN);
    return [heading(say("title"), say("shown", { shown: number(shown.length), total: number(data.total) })), ...shown.map(card)];
  }

  start({ ready });
})();
