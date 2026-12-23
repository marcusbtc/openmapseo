(() => {
  "use strict";

  const { start, say, day, dateTime, el, status } = chatWidget;
  const TONES = { scheduled: "good", published: "good", approved: "good", failed: "bad", paused: "bad", draft: "pending" };

  function when(post) {
    if (post.publishedAt) return say("publishedOn", { date: dateTime(post.publishedAt, post.schedule?.timeZone) });
    if (post.status === "scheduled" && post.schedule) return say("goesOut", { date: dateTime(post.schedule.publishAt, post.schedule.timeZone), zone: post.schedule.timeZone });
    return say("plannedFor", { date: day(post.day) });
  }

  function photo(url) {
    const image = el("img", { class: "photo", src: url, alt: say("photo") });
    image.addEventListener("error", () => image.replaceWith(el("p", { class: "photo missing" }, say("photoHidden"))));
    return image;
  }

  function buttonHost(url) {
    try {
      return new URL(url).hostname;
    } catch {
      return "";
    }
  }

  function button({ kind, url }) {
    if (kind === "none") return null;
    return el("p", { class: "line start" }, el("span", { class: "cta" }, say(`cta.${kind}`)), url ? el("span", { class: "quiet" }, buttonHost(url)) : null);
  }

  function ready(data) {
    const post = data.post ?? data;
    const refusal = post.status === "paused" ? null : post.schedule?.error;
    return el(
      "article",
      { class: "post" },
      el("div", { class: "line" }, status(say(`status.${post.status}`), TONES[post.status]), el("span", { class: "quiet" }, when(post))),
      post.imageUrl ? photo(post.imageUrl) : null,
      el("p", { class: "label" }, say(`kind.${post.kind}`)),
      el("h1", {}, post.title),
      el("p", { class: "words" }, post.text),
      button(post.cta),
      refusal ? el("p", { class: "quiet" }, say("refused", { reason: refusal.text ?? refusal.code })) : null,
    );
  }

  start({ ready });
})();
