const ACTIVE_LINE = 0.25;

function outline(toc: HTMLElement) {
  const links = [...toc.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
  const sections = links.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1)))).filter((heading): heading is HTMLElement => heading !== null);
  if (!sections.length) return;
  let frame = 0;
  const update = () => {
    frame = 0;
    const line = innerHeight * ACTIVE_LINE;
    const current = sections.filter((heading) => heading.getBoundingClientRect().top <= line).at(-1) ?? sections[0];
    for (const link of links) link.toggleAttribute("data-active", link.hash === `#${current.id}`);
  };
  update();
  addEventListener("scroll", () => {
    if (!frame) frame = requestAnimationFrame(update);
  }, { passive: true });
}

document.querySelectorAll<HTMLElement>("[data-toc]").forEach(outline);
