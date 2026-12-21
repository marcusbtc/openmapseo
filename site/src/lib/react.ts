import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";

export function staticMarkup<P extends object>(component: ComponentType<P>, props: P): string {
  return renderToStaticMarkup(createElement(component, props));
}
