(() => {
  "use strict";

  const { start, say, number, date, el, heading, status, message, stars, control, redraw, canCall, callTool, tellModel } = chatWidget;
  const SHOWN = 10;
  const TONES = { published: "good", approved: "good", failed: "bad", awaiting_approval: "pending", publishing: "pending" };

  const APPROVABLE = new Set(["awaiting_approval", "approved", "failed"]);
  const LONGEST_REPLY = 4000;

  const changes = new Map();
  let onlyWaiting = false;

  const changeOf = (review) => changes.get(review.id) ?? { text: review.draft ?? "", step: "write", problem: null };

  function change(review, next) {
    changes.set(review.id, { ...changeOf(review), ...next });
    redraw();
  }

  async function publish(review) {
    const text = changeOf(review).text.trim();
    change(review, { step: "sending", problem: null });
    try {
      const answer = await callTool("approve_review_replies_bulk", { items: [{ id: review.id, text }], confirm: true });
      const result = answer.results[0];
      if (result.status !== "published") return change(review, { step: "write", problem: result.status === "queued" ? say("queued") : say("refused", { reason: result.error?.message ?? result.error?.code ?? "" }) });
      change(review, { step: "published", text: result.text ?? text });
      tellModel(`In the card, the person published this reply on Google to the review of ${review.author} (${review.id}): ${text}`);
    } catch (error) {
      change(review, { step: "write", problem: say("refused", { reason: error.message }) });
    }
  }

  function editor(review) {
    const { text, step, problem } = changeOf(review);
    const sending = step === "sending";
    const field = el("textarea", { "data-key": `text-${review.id}`, "aria-label": say("replyTo", { name: review.author }), rows: 4, maxlength: LONGEST_REPLY, disabled: step === "write" ? null : "" });
    field.value = text;
    field.addEventListener("input", () => changes.set(review.id, { ...changeOf(review), text: field.value }));
    const asks = step !== "write";
    return el(
      "div",
      { class: "answer" },
      el("p", { class: "label" }, say("draft")),
      field,
      asks ? el("p", { class: "quiet", role: "status" }, say(sending ? "publishing" : "goesPublic")) : null,
      problem ? el("p", { class: "quiet", role: "alert" }, problem) : null,
      el(
        "div",
        { class: "line start" },
        asks
          ? [control(`publish-${review.id}`, () => publish(review), { class: "button", disabled: sending ? "" : null }, say("publish")), control(`back-${review.id}`, () => change(review, { step: "write" }), { class: "button plain", disabled: sending ? "" : null }, say("back"))]
          : control(`publish-${review.id}`, () => changeOf(review).text.trim() && change(review, { step: "confirm" }), { class: "button" }, say("publishOnGoogle")),
      ),
    );
  }

  const isEditable = (review) => canCall() && APPROVABLE.has(review.phase) && review.replyOnGoogle === null && changeOf(review).step !== "published";
  const current = (review) => (changeOf(review).step === "published" ? { ...review, phase: "published", replyOnGoogle: changeOf(review).text } : review);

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

  function card(read) {
    const review = current(read);
    const editable = isEditable(read);
    return el(
      "article",
      { class: "review" },
      el("div", { class: "line" }, el("p", { class: "name" }, review.author), stars(review.stars)),
      el("p", { class: "quiet" }, [review.profile?.name, date(review.createdAt)].filter(Boolean).join(" · ")),
      el("p", { class: review.text ? "words" : "words quiet" }, review.text || say("noText")),
      editable ? editor(read) : null,
      (editable ? [] : repliesOf(review)).map(({ label, text }) => el("div", { class: "answer" }, el("p", { class: "label" }, label), el("p", { class: "words" }, text))),
      el("div", { class: "line" }, statusOf(review), review.publishedAt ? el("span", { class: "quiet" }, date(review.publishedAt)) : null),
      review.error ? el("p", { class: "quiet" }, say("refused", { reason: review.error.text ?? review.error.code })) : null,
    );
  }

  function ready(data) {
    if (!Array.isArray(data.reviews)) return card(data);
    if (data.reviews.length === 0) return message(say(data.needsSync ? "neverFetched" : "none"));
    const waiting = data.reviews.filter((review) => current(review).replyOnGoogle === null);
    const mixed = waiting.length > 0 && waiting.length < data.reviews.length;
    const shown = (onlyWaiting && mixed ? waiting : data.reviews).slice(0, SHOWN);
    const show = (key, value, text) => control(key, () => { onlyWaiting = value; redraw(); }, { class: "switch", "aria-pressed": String(onlyWaiting === value) }, text);
    return [
      heading(say("title"), say("shown", { shown: number(shown.length), total: number(data.total) })),
      mixed ? el("div", { class: "switches", role: "group", "aria-label": say("title") }, show("all", false, say("all")), show("waiting", true, say("waitingReply", { n: number(waiting.length) }))) : null,
      ...shown.map(card),
    ];
  }

  start({ ready });
})();
