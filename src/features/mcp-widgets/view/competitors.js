(() => {
  "use strict";

  const { start, say, number, date, el, heading, message } = chatWidget;

  function rating(place) {
    if (place.rating === null) return el("span", { class: "quiet" }, say("noRating"));
    const reviews = place.reviewCount === null ? null : el("span", { class: "quiet" }, `(${number(place.reviewCount)})`);
    const spoken = place.reviewCount === null ? say("ratingOnly", { rating: number(place.rating, 1) }) : say("ratingAndReviews", { rating: number(place.rating, 1), n: number(place.reviewCount) });
    return el("span", { class: "rating", role: "img", "aria-label": spoken }, el("b", {}, number(place.rating, 1)), el("span", { class: "stars" }, el("span", { class: "filled" }, "★")), reviews);
  }

  function row(place) {
    return el(
      "li",
      { class: "place", "data-you": place.you },
      el("span", { class: "rank" }, place.rank === null ? "–" : number(place.rank)),
      el("div", { class: "who" }, el("p", { class: "name" }, place.name, place.you ? el("span", { class: "you" }, say("you")) : null), place.detail ? el("p", { class: "quiet" }, place.detail) : null),
      rating(place),
    );
  }

  function ready(data) {
    const reading = "latest" in data ? data.latest : data;
    if (!reading) return message(say("noSearch"));
    const you = { ...reading.you, you: true, detail: reading.you.rank === null ? say("notListed", { n: number(reading.searched) }) : null };
    const others = reading.competitors.map((place) => ({ ...place, detail: [place.category, place.address].filter(Boolean).join(" · ") }));
    const places = [...others, you].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
    return [
      heading(say("title", { term: reading.term, city: reading.city }), say("found", { n: number(reading.searched) }), reading.readAt ? date(reading.readAt) : null),
      others.length === 0 ? message(say("noOthers")) : null,
      el("ol", { class: "places" }, places.map(row)),
    ];
  }

  start({ ready });
})();
