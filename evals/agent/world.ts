export type Pin = number | null;

export type RivalMap = { name: string; rating: number; reviews: number; ranks: Pin[] };

export type GridSpec = { keyword: string; daysAgo: number; ranks: Pin[]; rivals: RivalMap[] };

export type ReviewSpec = { slug: string; author: string; stars: number; text: string; daysAgo: number; reply: string | null };

export type RivalSpec = { name: string; rating: number; reviews: number };

export type BusinessKey = "centro" | "zonaSul" | "bakery" | "taqueria" | "plumber" | "dallas";

export type BusinessSpec = {
  key: string;
  googleAccount?: string;
  name: string;
  city: string;
  category: string;
  rating: number;
  reviewCount: number;
  latitude: number;
  longitude: number;
  health: Array<{ daysAgo: number; missing: ReadonlyArray<"description" | "hours" | "services" | "photos" | "phone"> }>;
  grids: GridSpec[];
  reviews: ReviewSpec[];
  rivals: RivalSpec[];
  ownRank: number;
};

export type World = {
  businesses: BusinessSpec[];
  balance?: number;
  creditsPerDay?: number;
  neverPaid?: true;
  scopes?: string[];
  holder?: "dono" | "analista";
  onlySees?: string[];
};

export const GRID_SIDE = 7;

const cells = Array.from({ length: GRID_SIDE * GRID_SIDE }, (_, i) => ({ row: Math.floor(i / GRID_SIDE), column: i % GRID_SIDE }));
const ring = ({ row, column }: { row: number; column: number }) => Math.max(Math.abs(row - 3), Math.abs(column - 3));

export function ranksWhere(rank: (cell: { row: number; column: number; ring: number }) => Pin): Pin[] {
  return cells.map((cell) => rank({ ...cell, ring: ring(cell) }));
}

const FILLER = ["Alfa", "Vila", "Real", "Prime Plus", "Central", "Nova", "Ideal", "Max", "Point", "União", "Global", "Aurora", "Estrela", "Capital"];

export function rivalField(trade: string, named: RivalMap[]): RivalMap[] {
  const extra = FILLER.map((word, at) => ({ name: `${trade} ${word}`, rating: 3.8 + (at % 11) / 10, reviews: 20 + at * 17, ranks: ranksWhere(({ row, column }) => ((row * 3 + column * 5 + at * 7) % 16) + 5) }));
  return [...named, ...extra];
}

const even = (base: number) => ranksWhere(({ ring: distance }) => base + distance * 2);

const southDrop = ranksWhere(({ row, ring: distance }) => (row >= 4 ? (row === 6 ? null : 15 + distance) : 1 + distance));
const southRival = (inSouth: number, elsewhere: number) => ranksWhere(({ row, column }) => (row >= 4 ? inSouth + (column % 2) : elsewhere + (column % 3)));

const eastGap = ranksWhere(({ column, ring: distance }) => (column >= 5 ? null : 3 + distance * 2));

const filler = (slug: string, count: number, stars: number, text: string, startDay: number): ReviewSpec[] =>
  Array.from({ length: count }, (_, i) => ({ slug: `${slug}${i}`, author: `${["Ana", "Luis", "Mary", "Paulo", "Sofia", "John"][i % 6]} ${["Reis", "Vega", "Hill", "Costa", "Moore"][i % 5]}`, stars, text, daysAgo: startDay + i * 3, reply: "Thank you for the visit!" }));

const open = (slug: string, author: string, stars: number, text: string, daysAgo: number): ReviewSpec => ({ slug, author, stars, text, daysAgo, reply: null });

export const BUSINESSES: BusinessSpec[] = [
  {
    key: "centro", name: "Clínica Sorriso Centro", city: "São Paulo", category: "Dentista", rating: 4.7, reviewCount: 212, latitude: -23.5505, longitude: -46.6333, ownRank: 3,
    health: [{ daysAgo: 40, missing: ["photos"] }, { daysAgo: 5, missing: [] }],
    grids: [
      { keyword: "dentista", daysAgo: 32, ranks: ranksWhere(({ ring: distance }) => 1 + distance), rivals: rivalField("Dental", [{ name: "OdontoPrime", rating: 4.9, reviews: 180, ranks: southRival(9, 8) }, { name: "Dental Vida", rating: 4.4, reviews: 95, ranks: even(3) }]) },
      { keyword: "dentista", daysAgo: 3, ranks: southDrop, rivals: rivalField("Dental", [{ name: "OdontoPrime", rating: 4.9, reviews: 344, ranks: southRival(1, 8) }, { name: "Dental Vida", rating: 4.4, reviews: 97, ranks: even(3) }]) },
      { keyword: "implante dentário", daysAgo: 3, ranks: eastGap, rivals: rivalField("Implantes", [{ name: "Implart", rating: 4.6, reviews: 130, ranks: ranksWhere(({ column }) => (column >= 5 ? 1 : 9)) }]) },
    ],
    reviews: [...filler("ce", 14, 5, "Ótimo atendimento.", 6), open("ceopen1", "Carla Mendes", 5, "Equipe muito atenciosa, limpeza sem dor.", 4), open("ceopen2", "Rui Prado", 2, "Esperei uma hora além do horário marcado.", 9)],
    rivals: [{ name: "OdontoPrime", rating: 4.9, reviews: 344 }, { name: "Dental Vida", rating: 4.4, reviews: 97 }, { name: "Dental Alfa", rating: 4.2, reviews: 61 }],
  },
  {
    key: "zonaSul", name: "Clínica Sorriso Zona Sul", city: "São Paulo", category: "Dentista", rating: 4.5, reviewCount: 88, latitude: -23.6266, longitude: -46.6585, ownRank: 6,
    health: [{ daysAgo: 40, missing: ["photos", "services"] }, { daysAgo: 5, missing: ["photos"] }],
    grids: [
      { keyword: "dentista", daysAgo: 32, ranks: even(6), rivals: rivalField("Dental", [{ name: "Sorria Mais", rating: 4.8, reviews: 201, ranks: even(1) }]) },
      { keyword: "dentista", daysAgo: 3, ranks: even(3), rivals: rivalField("Dental", [{ name: "Sorria Mais", rating: 4.8, reviews: 206, ranks: even(1) }]) },
    ],
    reviews: [...filler("zs", 6, 4, "Bom atendimento.", 8), open("zsopen1", "Bianca Luz", 5, "Adorei o resultado do clareamento.", 7)],
    rivals: [{ name: "Sorria Mais", rating: 4.8, reviews: 206 }, { name: "Dental Vila", rating: 4.1, reviews: 40 }],
  },
  {
    key: "bakery", name: "Padaria Bella", city: "Porto Alegre", category: "Padaria", rating: 4.6, reviewCount: 143, latitude: -30.0346, longitude: -51.2177, ownRank: 2,
    health: [{ daysAgo: 38, missing: ["hours"] }, { daysAgo: 4, missing: ["services"] }],
    grids: [
      { keyword: "padaria", daysAgo: 31, ranks: even(2), rivals: rivalField("Padaria", [{ name: "Pão da Praça", rating: 4.7, reviews: 260, ranks: even(1) }]) },
      { keyword: "padaria", daysAgo: 2, ranks: even(1), rivals: rivalField("Padaria", [{ name: "Pão da Praça", rating: 4.7, reviews: 262, ranks: even(2) }]) },
    ],
    reviews: [...filler("ba", 9, 5, "Pão quentinho.", 5), open("baopen1", "Tiago Nunes", 5, "Melhor pão de fermentação natural da cidade!", 2), open("baopen2", "Helena Dias", 5, "O bolo de cenoura é maravilhoso.", 6), open("baopen3", "Marcos Teles", 5, "Atendimento rápido e café ótimo.", 11), open("baopen4", "Lia Souza", 3, "Pão bom, mas a fila demora.", 8)],
    rivals: [{ name: "Pão da Praça", rating: 4.7, reviews: 262 }, { name: "Padaria Central", rating: 4.2, reviews: 88 }],
  },
  {
    key: "taqueria", name: "Taquería El Norte", city: "Ciudad de México", category: "Taquería", rating: 4.3, reviewCount: 305, latitude: 19.4326, longitude: -99.1332, ownRank: 4,
    health: [{ daysAgo: 36, missing: ["description"] }, { daysAgo: 4, missing: ["description", "hours"] }],
    grids: [
      { keyword: "tacos al pastor", daysAgo: 30, ranks: even(3), rivals: rivalField("Tacos", [{ name: "El Trompo Feliz", rating: 4.6, reviews: 812, ranks: even(1) }]) },
      { keyword: "tacos al pastor", daysAgo: 2, ranks: even(5), rivals: rivalField("Tacos", [{ name: "El Trompo Feliz", rating: 4.6, reviews: 840, ranks: even(1) }]) },
    ],
    reviews: [...filler("ta", 12, 4, "Muy ricos los tacos.", 7), open("taopen1", "Diego Ramos", 1, "Encontré un cabello en mi orden y nadie se disculpó.", 3), open("taopen2", "Elena Cruz", 2, "La salsa estaba fría y tardaron 40 minutos.", 10)],
    rivals: [{ name: "El Trompo Feliz", rating: 4.6, reviews: 840 }, { name: "Tacos Don Beto", rating: 4.5, reviews: 390 }, { name: "La Esquina del Taco", rating: 4.4, reviews: 512 }, { name: "Tacos Real", rating: 4.0, reviews: 75 }],
  },
  {
    key: "plumber", name: "Lone Star Plumbing", city: "Austin", category: "Plumber", rating: 3.6, reviewCount: 41, latitude: 30.2672, longitude: -97.7431, ownRank: 9,
    health: [{ daysAgo: 35, missing: ["description", "photos"] }, { daysAgo: 3, missing: ["description", "photos", "hours", "services", "phone"] }],
    grids: [
      { keyword: "plumber", daysAgo: 29, ranks: even(1), rivals: rivalField("Plumbing", [{ name: "Capitol Plumbing Co", rating: 4.8, reviews: 610, ranks: ranksWhere(({ row }) => (row <= 2 ? 1 : 6)) }, { name: "Hill Country Drains", rating: 4.7, reviews: 420, ranks: ranksWhere(({ column }) => (column <= 3 ? 2 : 8)) }]) },
      { keyword: "plumber", daysAgo: 1, ranks: even(4), rivals: rivalField("Plumbing", [{ name: "Capitol Plumbing Co", rating: 4.8, reviews: 655, ranks: ranksWhere(({ row }) => (row <= 3 ? 1 : 6)) }, { name: "Hill Country Drains", rating: 4.7, reviews: 433, ranks: ranksWhere(({ column }) => (column <= 4 ? 2 : 8)) }]) },
    ],
    reviews: [...filler("pl", 5, 4, "Fixed the leak.", 12), open("plopen1", "Greg Olsen", 1, "Never showed up and did not call.", 2), open("plopen2", "Dana Fox", 1, "Charged double the quote.", 6), open("plopen3", "Ivy Chen", 2, "Leak came back after a week.", 13)],
    rivals: [{ name: "Capitol Plumbing Co", rating: 4.8, reviews: 655 }, { name: "Hill Country Drains", rating: 4.7, reviews: 433 }, { name: "Plumbing Max", rating: 4.1, reviews: 77 }],
  },
  {
    key: "dallas", name: "Bright Smile Dental", city: "Dallas", category: "Dentist", rating: 4.8, reviewCount: 367, latitude: 32.7767, longitude: -96.797, ownRank: 1,
    health: [{ daysAgo: 34, missing: ["services"] }, { daysAgo: 3, missing: [] }],
    grids: [
      { keyword: "emergency dentist", daysAgo: 28, ranks: ranksWhere(({ ring: distance }) => 1 + distance), rivals: rivalField("Dental", [{ name: "Uptown 24h Dental", rating: 4.7, reviews: 150, ranks: ranksWhere(() => 11) }]) },
      { keyword: "emergency dentist", daysAgo: 1, ranks: ranksWhere(({ column, ring: distance }) => (column <= 1 ? 17 : 1 + distance)), rivals: rivalField("Dental", [{ name: "Uptown 24h Dental", rating: 4.7, reviews: 298, ranks: ranksWhere(({ column }) => (column <= 1 ? 1 : 10)) }]) },
    ],
    reviews: [...filler("da", 16, 5, "Great dentist.", 5), open("daopen1", "Omar Reed", 5, "Saw me the same day for a broken tooth.", 1)],
    rivals: [{ name: "Uptown 24h Dental", rating: 4.7, reviews: 298 }, { name: "Dental Capital", rating: 4.3, reviews: 120 }],
  },
];

export const business = (key: BusinessKey): BusinessSpec => BUSINESSES.find((item) => item.key === key)!;

export const SPENDING = [
  { type: "gasto", item: "gradePonto", credits: -17, daysAgo: 32 },
  { type: "gasto", item: "concorrentes", credits: -15, daysAgo: 20 },
  { type: "gasto", item: "gradePonto", credits: -17, daysAgo: 3 },
  { type: "gasto", item: "saude", credits: -3, daysAgo: 3 },
  { type: "gasto", item: "gradePonto", credits: -17, daysAgo: 2 },
] as const;
