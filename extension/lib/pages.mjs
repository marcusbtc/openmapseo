const TLDS = ["com", "com.br", "com.py", "com.ar", "pt", "es", "com.mx"];

export function allowedPages() {
  return TLDS.flatMap((tld) => [`https://www.google.${tld}/search*`, `https://www.google.${tld}/maps*`, `https://maps.google.${tld}/*`]);
}

export function allowedOrigins() {
  return TLDS.flatMap((tld) => [`https://www.google.${tld}/*`, `https://maps.google.${tld}/*`]);
}
