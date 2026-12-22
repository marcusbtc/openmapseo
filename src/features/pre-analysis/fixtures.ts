import type { Review, Competitor, Listing, Post, SegmentReading, Weekday } from "./types";

export const SAMPLE_PLACE_ID = "ChIJpetshopdolago";

export const FIXTURE: {
  ficha: Listing;
  posts: Post[];
  avaliacoes: Review[];
  concorrentes: Competitor[];
  segment: SegmentReading;
  readAt: string;
} = {
  ficha: {
    nome: "Pet Shop do Lago",
    endereco: "Rua das Cataratas, 120, Foz do Iguaçu",
    telefone: "(45) 3521-0140",
    site: "https://petshopdolago.example",
    categoria: "Pet shop",
    reivindicado: true,
    descricao: "Banho, tosa e ração para cães e gatos, com hora marcada.",
    servicos: ["Banho", "Tosa", "Ração"],
    atributos: [],
    horario: [0, 1, 2, 3, 4, 5].map((day) => ({ day: day as Weekday, bands: [{ opens: 8 * 60, closes: 19 * 60 }] })),
    faqNoSite: false,
    nota: 4.7,
    totalAvaliacoes: 128,
    totalFotos: 34,
    hasCover: true,
    hasLogo: true,
  },
  posts: [{ data: "2026-11-12T15:00:00.000Z", tipo: "Novidade", texto: "Horário especial na semana da ponte." }],
  avaliacoes: [
    { data: "2026-11-02T15:00:00.000Z", nota: 5, texto: "Tosa calma com o Thor.", respondida: true },
    { data: "2026-10-18T15:00:00.000Z", nota: 2, texto: "Esperei quarenta minutos.", respondida: false },
  ],
  concorrentes: [
    { posicao: 1, nome: "Pet Center Três Fronteiras", categoria: "Pet shop", nota: 4.8 },
    { posicao: 2, nome: "Banho e Tosa Iguaçu", categoria: "Tosador de animais", nota: 4.4 },
  ],
  segment: {
    own: { latitude: -25.5469, longitude: -54.5882 },
    places: [
      { name: "Pet Center Três Fronteiras", rating: 4.8, reviewCount: 412, coordinate: { latitude: -25.5402, longitude: -54.5829 } },
      { name: "Banho e Tosa Iguaçu", rating: 4.4, reviewCount: 96, coordinate: { latitude: -25.5528, longitude: -54.5961 } },
      { name: "Bicho Feliz da Vila", rating: 4.6, reviewCount: 203, coordinate: { latitude: -25.5441, longitude: -54.6013 } },
      { name: "Ração do Bairro", rating: null, reviewCount: 0, coordinate: { latitude: -25.5587, longitude: -54.5794 } },
    ],
  },
  readAt: "2026-11-20T12:00:00.000Z",
};
