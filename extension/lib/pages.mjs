const TLDS = ["com", "com.br", "com.py", "com.ar", "pt", "es", "com.mx"];

export function allowedPages() {
  const list = [];
  for (const tld of TLDS) {
    list.push(`https://www.google.${tld}/search*`);
    list.push(`https://www.google.${tld}/maps*`);
    list.push(`https://maps.google.${tld}/*`);
  }
  list.push("https://business.google.com/*");
  return list;
}

export function allowedOrigins() {
  const list = [];
  for (const tld of TLDS) {
    list.push(`https://www.google.${tld}/*`);
    list.push(`https://maps.google.${tld}/*`);
  }
  list.push("https://business.google.com/*");
  return list;
}
