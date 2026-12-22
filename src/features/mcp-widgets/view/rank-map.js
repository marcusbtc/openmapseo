(() => {
  "use strict";

  const { say, number, kilometers, percent, date, el, heading, status, message, fact, facts, grid } = chatWidget;
  const BANDS = ["top", "middle", "bottom", "outside"];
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

  function map({ side, reach, pins, business, label }) {
    const diameter = `${((reach * 2) / side) * 100}%`;
    const inside = business && isInside(business, side);
    const onPin = inside && pins.some((pin) => pin.row === business.row && pin.column === business.column);
    return el(
      "div",
      { class: "map", role: "img", "aria-label": label, style: { "--side": side } },
      reach > 0 ? el("span", { class: "circle", style: { width: diameter, height: diameter } }) : null,
      pins.map((pin) =>
        el("span", { class: "pin", "data-band": pin.band, "data-business": onPin && pin.row === business.row && pin.column === business.column, title: pin.title, style: place(side, pin.row, pin.column) }, pin.text),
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

  function measured(data) {
    if (data.points.length === 0) return [heading(`“${data.keyword}”`, data.profileName), message(say("noPins"))];
    const own = ownPosition(data);
    const pins = data.points.map((point) => pinOf(point, data.depth));
    const business = { row: middleOf(data.size) + (data.gridCenter ? own.south / data.spacingKm : 0), column: middleOf(data.size) + (data.gridCenter ? own.east / data.spacingKm : 0) };
    const average = data.arp === null ? fact(say("average"), say("notFound"), say("notFoundNote", { n: data.depth })) : fact(say("average"), number(data.average, 1), say("averageNote"));
    const top3 = fact(say("top3"), percent(data.top3Percent), say("top3Note", { top3: number(data.inTop3), total: number(data.total) }));
    const label = [say("average"), data.arp === null ? say("notFound") : number(data.average, 1), say("top3"), percent(data.top3Percent)].join(" ");
    return [
      heading(`“${data.keyword}”`, data.profileName, date(data.readAt)),
      el(
        "div",
        { class: "split" },
        el(
          "figure",
          {},
          map({ side: data.size, reach: data.radiusKm / data.spacingKm, pins, business, label }),
          caption(data.radiusKm),
          data.gridCenter ? el("p", { class: "quiet caption" }, say("centerMoved", { km: kilometers(own.km) })) : null,
        ),
        el("div", { class: "side" }, facts(average, top3, distances(data.total, data.spacingKm, data.radiusKm)), legend(pins, isInside(business, data.size))),
      ),
      readout(pins),
    ];
  }

  chatWidget.start({ waiting, ready: (data, args) => (Array.isArray(data.points) ? measured(data) : started(data, args)) });
})();
