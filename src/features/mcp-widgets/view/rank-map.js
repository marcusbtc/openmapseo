(() => {
  "use strict";

  const { say, number, kilometers, percent, date, el, heading, status, message, fact, facts, grid, control, redraw, canCall, callTool } = chatWidget;
  const BANDS = ["top", "middle", "bottom", "outside"];
  const AHEAD_SHOWN = 6;
  const RIVALS_SHOWN = 5;
  const LAST_RANK = { top: 3, middle: 10, bottom: 20 };
  const KM_PER_DEGREE = 111.32;

  const bandOf = (rank) => BANDS.find((band) => rank !== null && rank <= LAST_RANK[band]) ?? "outside";
  const middleOf = (side) => (side - 1) / 2;

  const distances = (total, step, radius) => fact(say("radius"), say("kilometers", { n: kilometers(radius) }), say("radiusNote", { total: number(total), step: kilometers(step) }));

  function ownPosition(data) {
    const from = data.gridCenter ?? data.center;
    const south = (from.latitude - data.center.latitude) * KM_PER_DEGREE;
    const east = (data.center.longitude - from.longitude) * KM_PER_DEGREE * Math.cos((from.latitude * Math.PI) / 180);
    return { south, east, km: Math.hypot(south, east) };
  }

  function place(side, row, column) {
    return { left: `${((column + 0.5) / side) * 100}%`, top: `${((row + 0.5) / side) * 100}%` };
  }

  const isInside = (business, side) => [business.row, business.column].every((at) => at > -0.5 && at < side - 0.5);

  function pinNode(pin, properties) {
    return pin.press ? control(`pin-${pin.row}-${pin.column}`, pin.press, { ...properties, "aria-label": pin.title, "aria-pressed": String(pin.chosen) }, pin.text) : el("span", { ...properties, title: pin.title }, pin.text);
  }

  function map({ side, reach, pins, business, label }) {
    const diameter = `${((reach * 2) / side) * 100}%`;
    const inside = business && isInside(business, side);
    const onPin = inside && pins.some((pin) => pin.row === business.row && pin.column === business.column);
    return el(
      "div",
      { class: "map", role: pins.some((pin) => pin.press) ? "group" : "img", "aria-label": label, style: { "--side": side } },
      reach > 0 ? el("span", { class: "circle", style: { width: diameter, height: diameter } }) : null,
      pins.map((pin) =>
        pinNode(pin, { class: "pin", "data-band": pin.band, "data-business": onPin && pin.row === business.row && pin.column === business.column, "data-chosen": pin.chosen, style: place(side, pin.row, pin.column) }),
      ),
      inside && !onPin ? el("span", { class: "business", style: place(side, business.row, business.column) }) : null,
    );
  }

  const caption = (reach) => (reach > 0 ? el("p", { class: "quiet caption" }, say("caption", { km: kilometers(reach) })) : null);

  function planned(args) {
    const offsets = Array.isArray(args.pins) ? args.pins : null;
    const step = Number(args.spacing_km ?? grid.spacingKm);
    const side = offsets ? 2 * Math.max(1, ...offsets.flat().map(Math.abs)) + 1 : Number(args.size ?? grid.size);
    if (!(side >= 1 && side <= grid.largestSide)) return null;
    const every = Array.from({ length: side * side }, (_, index) => ({ row: Math.floor(index / side), column: index % side }));
    const cells = offsets ? offsets.map(([row, column]) => ({ row: row + middleOf(side), column: column + middleOf(side) })) : every;
    const reach = Math.max(0, ...cells.flatMap(({ row, column }) => [Math.abs(row - middleOf(side)), Math.abs(column - middleOf(side))]));
    return { side, step, cells, reach };
  }

  function waiting(args) {
    const plan = typeof args.keyword === "string" ? planned(args) : null;
    if (!plan) return null;
    const { side, step, cells, reach } = plan;
    return [
      heading(`“${args.keyword}”`, say("running")),
      el(
        "div",
        { class: "split" },
        el("figure", {}, map({ side, reach, pins: cells.map((cell) => ({ ...cell, band: "planned" })), label: say("planned", { total: number(cells.length) }) }), caption(reach * step)),
        facts(distances(cells.length, step, reach * step)),
      ),
    ];
  }

  function started(data, args) {
    const plan = typeof args.keyword === "string" ? planned(args) : null;
    return [
      heading(plan ? `“${args.keyword}”` : say("ready"), say("askForMap")),
      status(say(data.repeated ? "repeated" : "ready"), "good"),
      facts(...(plan ? [distances(plan.cells.length, plan.step, plan.reach * plan.step)] : []), fact(say("credits"), number(data.creditsCharged))),
    ];
  }

  function pinOf(point, depth) {
    const where = { row: point.row + 1, col: point.column + 1 };
    const found = point.rank !== null;
    return {
      row: point.row,
      column: point.column,
      band: bandOf(point.rank),
      text: found ? String(point.rank) : say("outsidePin", { n: depth }),
      title: found ? say("pinRank", { ...where, n: point.rank }) : say("pinOutside", { ...where, n: depth }),
    };
  }

  function legend(pins, showsBusiness) {
    return el(
      "ul",
      { class: "legend" },
      BANDS.map((band) => el("li", {}, el("span", { class: "swatch", "data-band": band }), say(`legend.${band}`), el("b", {}, number(pins.filter((pin) => pin.band === band).length)))),
      showsBusiness ? el("li", {}, el("span", { class: "swatch", "data-business": true }), say("business")) : null,
    );
  }

  const readout = (pins) => el("ul", { class: "unseen" }, pins.map((pin) => el("li", {}, pin.title)));

  const top3Of = (ranks) => ranks.filter((rank) => rank !== null && rank <= LAST_RANK.top).length;
  const averageOf = (ranks, depth) => ranks.reduce((sum, rank) => sum + (rank ?? depth + 1), 0) / ranks.length;

  let answer = null;
  let choice = {};

  function choose(changes) {
    choice = { ...choice, ...changes };
    redraw();
  }

  function stateOf(data) {
    if (answer !== data) {
      answer = data;
      choice = { before: null, showsBefore: false, rival: null, pin: null, waits: false, failed: false };
    }
    return choice;
  }

  async function showBefore(data) {
    if (choice.before) return choose({ showsBefore: true });
    choose({ waits: true, failed: false });
    try {
      choose({ before: await callTool("get_grid", { id: data.previous.id }), showsBefore: true, waits: false });
    } catch {
      choose({ waits: false, failed: true });
    }
  }

  function switches(data, reading) {
    const option = (key, chosen, press, text) => control(key, press, { class: "switch", "aria-pressed": String(chosen), disabled: choice.waits ? "" : null }, text);
    const times = data.previous && canCall()
      ? el("div", { class: "switches", role: "group", "aria-label": say("when") }, option("before", choice.showsBefore, () => showBefore(data), date(data.previous.readAt)), option("now", !choice.showsBefore, () => choose({ showsBefore: false }), date(data.readAt)))
      : null;
    const strongest = [...reading.competitors].sort((one, other) => top3Of(other.ranks) - top3Of(one.ranks) || averageOf(one.ranks, reading.depth) - averageOf(other.ranks, reading.depth)).slice(0, RIVALS_SHOWN);
    const whose = strongest.length
      ? el(
          "div",
          { class: "switches", role: "group", "aria-label": say("whose") },
          option("own", choice.rival === null, () => choose({ rival: null }), reading.profileName),
          strongest.map((rival, index) => option(`rival-${index}`, choice.rival === rival.name, () => choose({ rival: rival.name }), rival.name)),
        )
      : null;
    return [times, choice.failed ? el("p", { class: "quiet", role: "status" }, say("beforeFailed")) : null, whose];
  }

  function pinDetail(reading) {
    if (choice.pin === null || !reading.points[choice.pin]) return reading.competitors.length ? el("p", { class: "quiet" }, say("pinHint")) : null;
    const point = reading.points[choice.pin];
    const everyone = [{ name: reading.profileName, rank: point.rank, you: true }, ...reading.competitors.map((rival) => ({ name: rival.name, rank: rival.ranks[choice.pin] }))];
    const placed = everyone.filter((item) => item.rank !== null).sort((one, other) => one.rank - other.rank);
    const first = placed.slice(0, AHEAD_SHOWN);
    const shown = first.some((item) => item.you) ? first : [...first, everyone[0]];
    return el(
      "div",
      { class: "at-pin", role: "status" },
      el("p", { class: "label" }, say("atPin", { row: point.row + 1, col: point.column + 1 })),
      el("ol", {}, shown.map((item) => el("li", { "data-you": item.you }, el("span", { class: "rank" }, item.rank === null ? say("outsidePin", { n: reading.depth }) : number(item.rank)), el("span", {}, item.name)))),
    );
  }

  function measured(data) {
    if (data.points.length === 0) return [heading(`“${data.keyword}”`, data.profileName), message(say("noPins"))];
    const state = stateOf(data);
    const reading = state.showsBefore && state.before ? state.before : data;
    const rival = state.rival ? reading.competitors.find((item) => item.name === state.rival) : null;
    const missing = state.rival !== null && !rival;
    const ranks = missing ? reading.points.map(() => null) : (rival?.ranks ?? reading.points.map((point) => point.rank));
    const own = ownPosition(reading);
    const pins = reading.points.map((point, index) => ({
      ...pinOf({ ...point, rank: ranks[index] }, reading.depth),
      chosen: state.pin === index,
      press: reading.competitors.length ? () => choose({ pin: state.pin === index ? null : index }) : null,
    }));
    const middle = middleOf(reading.size);
    const business = { row: middle + (reading.gridCenter ? own.south / reading.spacingKm : 0), column: middle + (reading.gridCenter ? own.east / reading.spacingKm : 0) };
    const found = ranks.some((rank) => rank !== null);
    const average = found ? fact(say("average"), number(averageOf(ranks, reading.depth), 1), say("averageNote")) : fact(say("average"), say("notFound"), say("notFoundNote", { n: reading.depth }));
    const inTop3 = top3Of(ranks);
    const share = percent(Math.round((inTop3 / ranks.length) * 100));
    const top3 = fact(say("top3"), share, say("top3Note", { top3: number(inTop3), total: number(reading.total) }));
    const label = [say("average"), found ? number(averageOf(ranks, reading.depth), 1) : say("notFound"), say("top3"), share].join(" ");
    return [
      heading(`“${reading.keyword}”`, state.rival ?? reading.profileName, date(reading.readAt)),
      ...switches(data, reading),
      el(
        "div",
        { class: "split" },
        el(
          "figure",
          {},
          map({ side: reading.size, reach: reading.radiusKm / reading.spacingKm, pins, business, label }),
          caption(reading.radiusKm),
          reading.gridCenter ? el("p", { class: "quiet caption" }, say("centerMoved", { km: kilometers(own.km) })) : null,
        ),
        el("div", { class: "side" }, facts(average, top3, distances(reading.total, reading.spacingKm, reading.radiusKm)), pinDetail(reading), legend(pins, isInside(business, reading.size))),
      ),
      reading.competitors.length ? null : readout(pins),
    ];
  }

  chatWidget.start({ waiting, ready: (data, args) => (Array.isArray(data.points) ? measured(data) : started(data, args)) });
})();
