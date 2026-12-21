export type Country = "BR" | "PY" | "AR" | "UY" | "CL" | "MX" | "CO" | "PT" | "ES" | "US";

export type Directory = {
  id: string;
  nome: string;
  dominios: readonly string[];
  countries: readonly Country[];
  cadastro: string;
};

const DIRETORIOS: readonly Directory[] = [
  { id: "facebook", nome: "Facebook", dominios: ["facebook.com"], countries: [], cadastro: "https://www.facebook.com/pages/create" },
  { id: "instagram", nome: "Instagram", dominios: ["instagram.com"], countries: [], cadastro: "https://www.instagram.com/accounts/emailsignup/" },
  { id: "bing", nome: "Bing Places", dominios: ["bing.com"], countries: [], cadastro: "https://www.bingplaces.com/" },
  { id: "apple", nome: "Apple Maps", dominios: ["maps.apple.com"], countries: [], cadastro: "https://businessconnect.apple.com/" },
  { id: "waze", nome: "Waze", dominios: ["waze.com"], countries: [], cadastro: "https://www.waze.com/business/" },
  { id: "foursquare", nome: "Foursquare", dominios: ["foursquare.com"], countries: [], cadastro: "https://foursquare.com/add-place" },
  { id: "tripadvisor", nome: "Tripadvisor", dominios: ["tripadvisor.com", "tripadvisor.com.br", "tripadvisor.com.py", "tripadvisor.com.ar", "tripadvisor.es", "tripadvisor.pt", "tripadvisor.com.mx", "tripadvisor.cl", "tripadvisor.co"], countries: [], cadastro: "https://www.tripadvisor.com/Owners" },
  { id: "yelp", nome: "Yelp", dominios: ["yelp.com", "yelp.com.br", "yelp.es", "yelp.pt", "yelp.com.mx", "yelp.cl"], countries: ["US", "MX", "ES", "PT", "CL"], cadastro: "https://biz.yelp.com/" },
  { id: "linkedin", nome: "LinkedIn", dominios: ["linkedin.com"], countries: [], cadastro: "https://www.linkedin.com/company/setup/new/" },
  { id: "cylex", nome: "Cylex", dominios: ["cylex.com.br", "cylex.com.py", "cylex.com.ar", "cylex.com.mx", "cylex.com.co", "cylex.cl", "cylex.es", "cylex.pt", "cylex.us.com"], countries: [], cadastro: "https://admin.cylex.com.br/" },
  { id: "hotfrog", nome: "Hotfrog", dominios: ["hotfrog.com.br", "hotfrog.com", "hotfrog.com.ar", "hotfrog.com.mx", "hotfrog.es", "hotfrog.cl"], countries: [], cadastro: "https://www.hotfrog.com.br/add" },
  { id: "apontador", nome: "Apontador", dominios: ["apontador.com.br"], countries: ["BR"], cadastro: "https://www.apontador.com.br/" },
  { id: "guiamais", nome: "Guia Mais", dominios: ["guiamais.com.br"], countries: ["BR"], cadastro: "https://www.guiamais.com.br/anuncie" },
  { id: "telelistas", nome: "TeleListas", dominios: ["telelistas.net"], countries: ["BR"], cadastro: "https://www.telelistas.net/" },
  { id: "solutudo", nome: "Solutudo", dominios: ["solutudo.com.br"], countries: ["BR"], cadastro: "https://www.solutudo.com.br/" },
  { id: "reclameaqui", nome: "Reclame Aqui", dominios: ["reclameaqui.com.br"], countries: ["BR"], cadastro: "https://www.reclameaqui.com.br/cadastrar-empresa/" },
  { id: "econodata", nome: "Econodata", dominios: ["econodata.com.br"], countries: ["BR"], cadastro: "https://www.econodata.com.br/" },
  { id: "paginasamarillas", nome: "Páginas Amarillas", dominios: ["paginasamarillas.com.py", "paginasamarillas.com.ar", "paginasamarillas.es", "paginasamarillas.com.co"], countries: ["PY", "AR", "ES", "CO"], cadastro: "https://www.paginasamarillas.com.py/" },
  { id: "guiatelefonica", nome: "Guía Telefónica", dominios: ["guiatelefonica.com.py", "guiaparaguaya.com.py"], countries: ["PY"], cadastro: "https://www.guiatelefonica.com.py/" },
  { id: "infoisinfo", nome: "Infoisinfo", dominios: ["infoisinfo.com.py", "infoisinfo.com.ar", "infoisinfo.com.mx", "infoisinfo.com.co", "infoisinfo.es"], countries: ["PY", "AR", "MX", "CO", "ES"], cadastro: "https://www.infoisinfo.com.py/" },
  { id: "amarillas", nome: "Amarillas", dominios: ["amarillas.cl", "amarillas.com.uy", "seccionamarilla.com.mx"], countries: ["CL", "UY", "MX"], cadastro: "https://www.amarillas.cl/" },
  { id: "paginasamarelas", nome: "Páginas Amarelas", dominios: ["pai.pt"], countries: ["PT"], cadastro: "https://www.pai.pt/" },
] as const;

export function allDirectories(): Directory[] {
  return [...DIRETORIOS];
}

export function countryDirectories(country: Country): Directory[] {
  return DIRETORIOS.filter((d) => d.countries.length === 0 || d.countries.includes(country));
}

function hostDe(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function urlDirectory(url: string, list: readonly Directory[] = DIRETORIOS): Directory | null {
  const host = hostDe(url);
  if (!host) return null;
  for (const d of list) {
    for (const domain of d.dominios) {
      if (host === domain || host.endsWith(`.${domain}`)) return d;
    }
  }
  return null;
}
