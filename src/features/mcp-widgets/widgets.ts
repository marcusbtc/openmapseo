export type Widget = {
  name: string;
  title: string;
  description: string;
  tools: readonly string[];
  previewTools?: readonly string[];
  sharedTexts: Readonly<Record<string, string>>;
  showsPhoto?: true;
};

export const WIDGETS: readonly Widget[] = [
  {
    name: "rank-map",
    title: "Rank map",
    description: "The pins of one rank grid colored by rank, with the average position, the share of pins in the top 3 and the radius.",
    tools: ["get_grid", "run_grid"],
    sharedTexts: {
      average: "app.rankings.averageLabel",
      top3Note: "app.grid.top3Count",
      running: "app.grid.running",
      ready: "app.grid.done",
      repeated: "app.grid.repeated",
      "legend.top": "app.gridShare.legendTop",
      "legend.middle": "app.gridShare.legendMid",
      "legend.bottom": "app.gridShare.legendLow",
      "legend.outside": "app.gridShare.legendOut",
      outsidePin: "app.gridShare.outPin",
      business: "app.grid.businessPin",
      pinRank: "app.gridShare.pinRank",
      pinOutside: "app.gridShare.pinOut",
      centerMoved: "app.gridShare.centerNote",
    },
  },
  {
    name: "competitors",
    title: "Competitor list",
    description: "The businesses Google Maps shows for the category in the city, in order, with the person's own business marked.",
    tools: ["get_competitors", "run_competitors"],
    sharedTexts: {},
  },
  {
    name: "reviews",
    title: "Reviews and replies",
    description: "One review or a list of reviews, each with its reply and the status of that reply.",
    tools: ["get_review", "list_reviews", "approve_review_reply", "reject_review_reply"],
    previewTools: ["suggest_review_replies"],
    sharedTexts: {
      outOfFive: "app.reviewsInbox.outOfFive",
      noText: "app.reviewsInbox.noText",
      "phase.no_draft": "app.reviewsInbox.state.none",
      "phase.awaiting_approval": "app.reviewsInbox.state.awaiting",
      "phase.approved": "app.reviewsInbox.state.approved",
      "phase.publishing": "app.reviewsInbox.state.publishing",
      "phase.published": "app.reviewsInbox.state.published",
      "phase.failed": "app.reviewsInbox.state.failed",
      googleReply: "app.reviewsInbox.googleReply",
      noReply: "app.reviews.noGoogleReply",
      draft: "app.reviewsInbox.draftLabel",
      approvedReply: "app.reviews.approvedReply",
    },
  },
  {
    name: "post",
    title: "Post preview",
    description: "One Google post with its photo, text, button and status.",
    tools: ["get_post", "create_post_draft", "update_post_draft", "approve_post", "reopen_post", "schedule_post", "cancel_scheduled_post", "write_post_draft"],
    showsPhoto: true,
    sharedTexts: {
      "kind.update": "app.calendario.type.novidade",
      "kind.offer": "app.calendario.type.oferta",
      "kind.event": "app.calendario.type.evento",
      "cta.call": "app.calendario.cta.ligar",
      "cta.learn_more": "app.calendario.cta.saber_mais",
      "cta.book": "app.calendario.cta.reservar",
      "cta.order": "app.calendario.cta.pedir",
      "status.draft": "app.calendario.status.draft",
      "status.approved": "app.calendario.status.approved",
      "status.scheduled": "app.calendario.status.scheduled",
      "status.published": "app.calendario.status.published",
      "status.failed": "app.calendario.status.failed",
      "status.paused": "app.calendario.status.paused",
    },
  },
];

export const widgetUri = (widget: Widget): string => `ui://openmapseo/${widget.name}.html`;

const URI_BY_TOOL = new Map(WIDGETS.flatMap((widget) => [...widget.tools, ...(widget.previewTools ?? [])].map((tool) => [tool, widgetUri(widget)] as const)));

export function toolUi(tool: string): { _meta: { ui: { resourceUri: string } } } | null {
  const resourceUri = URI_BY_TOOL.get(tool);
  return resourceUri ? { _meta: { ui: { resourceUri } } } : null;
}
