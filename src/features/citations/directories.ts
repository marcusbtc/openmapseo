export type Country = "BR" | "PY" | "AR" | "UY" | "CL" | "MX" | "CO" | "PT" | "ES" | "US";

export type Directory = {
  id: string;
  name: string;
  domains: readonly string[];
  countries: readonly Country[];
  signupUrl: string;
};

const DIRECTORIES: readonly Directory[] = [
  { id: "facebook", name: "Facebook", domains: ["facebook.com"], countries: [], signupUrl: "https://www.facebook.com/pages/create" },
  { id: "instagram", name: "Instagram", domains: ["instagram.com"], countries: [], signupUrl: "https://www.instagram.com/accounts/emailsignup/" },
  { id: "bing", name: "Bing Places", domains: ["bing.com"], countries: [], signupUrl: "https://www.bingplaces.com/" },
  { id: "apple", name: "Apple Maps", domains: ["maps.apple.com"], countries: [], signupUrl: "https://businessconnect.apple.com/" },
  { id: "waze", name: "Waze", domains: ["waze.com"], countries: [], signupUrl: "https://www.waze.com/business/" },
  { id: "foursquare", name: "Foursquare", domains: ["foursquare.com"], countries: [], signupUrl: "https://foursquare.com/add-place" },
  { id: "tripadvisor", name: "Tripadvisor", domains: ["tripadvisor.com", "tripadvisor.com.br", "tripadvisor.com.py", "tripadvisor.com.ar", "tripadvisor.es", "tripadvisor.pt", "tripadvisor.com.mx", "tripadvisor.cl", "tripadvisor.co"], countries: [], signupUrl: "https://www.tripadvisor.com/Owners" },
  { id: "yelp", name: "Yelp", domains: ["yelp.com", "yelp.com.br", "yelp.es", "yelp.pt", "yelp.com.mx", "yelp.cl"], countries: ["US", "MX", "ES", "PT", "CL"], signupUrl: "https://biz.yelp.com/" },
  { id: "linkedin", name: "LinkedIn", domains: ["linkedin.com"], countries: [], signupUrl: "https://www.linkedin.com/company/setup/new/" },
  { id: "cylex", name: "Cylex", domains: ["cylex.com.br", "cylex.com.py", "cylex.com.ar", "cylex.com.mx", "cylex.com.co", "cylex.cl", "cylex.es", "cylex.pt", "cylex.us.com"], countries: [], signupUrl: "https://admin.cylex.com.br/" },
  { id: "hotfrog", name: "Hotfrog", domains: ["hotfrog.com.br", "hotfrog.com", "hotfrog.com.ar", "hotfrog.com.mx", "hotfrog.es", "hotfrog.cl"], countries: [], signupUrl: "https://www.hotfrog.com.br/add" },
  { id: "apontador", name: "Apontador", domains: ["apontador.com.br"], countries: ["BR"], signupUrl: "https://www.apontador.com.br/" },
  { id: "guiamais", name: "Guia Mais", domains: ["guiamais.com.br"], countries: ["BR"], signupUrl: "https://www.guiamais.com.br/anuncie" },
  { id: "telelistas", name: "TeleListas", domains: ["telelistas.net"], countries: ["BR"], signupUrl: "https://www.telelistas.net/" },
  { id: "solutudo", name: "Solutudo", domains: ["solutudo.com.br"], countries: ["BR"], signupUrl: "https://www.solutudo.com.br/" },
  { id: "reclameaqui", name: "Reclame Aqui", domains: ["reclameaqui.com.br"], countries: ["BR"], signupUrl: "https://www.reclameaqui.com.br/cadastrar-empresa/" },
  { id: "econodata", name: "Econodata", domains: ["econodata.com.br"], countries: ["BR"], signupUrl: "https://www.econodata.com.br/" },
  { id: "paginasamarillas", name: "Páginas Amarillas", domains: ["paginasamarillas.com.py", "paginasamarillas.com.ar", "paginasamarillas.es", "paginasamarillas.com.co"], countries: ["PY", "AR", "ES", "CO"], signupUrl: "https://www.paginasamarillas.com.py/" },
  { id: "guiatelefonica", name: "Guía Telefónica", domains: ["guiatelefonica.com.py", "guiaparaguaya.com.py"], countries: ["PY"], signupUrl: "https://www.guiatelefonica.com.py/" },
  { id: "infoisinfo", name: "Infoisinfo", domains: ["infoisinfo.com.py", "infoisinfo.com.ar", "infoisinfo.com.mx", "infoisinfo.com.co", "infoisinfo.es"], countries: ["PY", "AR", "MX", "CO", "ES"], signupUrl: "https://www.infoisinfo.com.py/" },
  { id: "amarillas", name: "Amarillas", domains: ["amarillas.cl", "amarillas.com.uy", "seccionamarilla.com.mx"], countries: ["CL", "UY", "MX"], signupUrl: "https://www.amarillas.cl/" },
  { id: "paginasamarelas", name: "Páginas Amarelas", domains: ["pai.pt"], countries: ["PT"], signupUrl: "https://www.pai.pt/" },
] as const;

export function allDirectories(): Directory[] {
  return [...DIRECTORIES];
}

export function countryDirectories(country: Country): Directory[] {
  return DIRECTORIES.filter((d) => d.countries.length === 0 || d.countries.includes(country));
}

function hostOf(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function urlDirectory(url: string, list: readonly Directory[] = DIRECTORIES): Directory | null {
  const host = hostOf(url);
  if (!host) return null;
  for (const d of list) {
    for (const domain of d.domains) {
      if (host === domain || host.endsWith(`.${domain}`)) return d;
    }
  }
  return null;
}
