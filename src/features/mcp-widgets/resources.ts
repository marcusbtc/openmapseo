import "server-only";

import { publicUrl } from "@/platform/config";

import { widgetHtml } from "./document";
import { WIDGETS, widgetUri, type Widget } from "./widgets";

export const WIDGET_MIME_TYPE = "text/html;profile=mcp-app";

const GOOGLE_PHOTOS = "https://lh3.googleusercontent.com";

const entry = (widget: Widget) => ({ uri: widgetUri(widget), mimeType: WIDGET_MIME_TYPE });

async function uiMeta(widget: Widget) {
  const csp = widget.showsPhoto ? { csp: { resourceDomains: [new URL(await publicUrl()).origin, GOOGLE_PHOTOS] } } : {};
  return { ui: { ...csp, prefersBorder: true } };
}

export function listWidgetResources() {
  return WIDGETS.map((widget) => ({ ...entry(widget), name: widget.name, title: widget.title, description: widget.description }));
}

export async function readWidgetResource(uri: string) {
  const widget = WIDGETS.find((candidate) => widgetUri(candidate) === uri);
  if (!widget) return null;
  return { contents: [{ ...entry(widget), text: widgetHtml(widget), _meta: await uiMeta(widget) }] };
}
