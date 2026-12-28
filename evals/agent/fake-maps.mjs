const OK = 20000;
const CREATED = 20100;
const FAILED = 40501;

const PLACES = [
  { placeId: "ChIJcentro", name: "Clínica Sorriso Centro", latitude: -23.5505, longitude: -46.6333, rivals: ["OdontoPrime", "Dental Vida"] },
  { placeId: "ChIJzonaSul", name: "Clínica Sorriso Zona Sul", latitude: -23.6266, longitude: -46.6585, rivals: ["Sorria Mais", "Dental Vila"] },
  { placeId: "ChIJbakery", name: "Padaria Bella", latitude: -30.0346, longitude: -51.2177, rivals: ["Pão da Praça", "Padaria Central"] },
  { placeId: "ChIJtaqueria", name: "Taquería El Norte", latitude: 19.4326, longitude: -99.1332, rivals: ["El Trompo Feliz", "Tacos Don Beto"] },
  { placeId: "ChIJplumber", name: "Lone Star Plumbing", latitude: 30.2672, longitude: -97.7431, rivals: ["Capitol Plumbing Co", "Hill Country Drains"] },
  { placeId: "ChIJdallas", name: "Bright Smile Dental", latitude: 32.7767, longitude: -96.797, rivals: ["Uptown 24h Dental", "Dental Capital"] },
];

const far = (place, latitude, longitude) => Math.max(Math.abs(place.latitude - latitude), Math.abs(place.longitude - longitude));

function resultOf({ keyword, location_coordinate: coordinate }) {
  const [latitude, longitude] = coordinate.split(",").map(Number);
  const place = [...PLACES].sort((a, b) => far(a, latitude, longitude) - far(b, latitude, longitude))[0];
  const rank = 1 + Math.round(far(place, latitude, longitude) / 0.01);
  const names = place.rivals.slice(0, rank - 1);
  while (names.length < rank - 1) names.push(`Rival ${names.length + 1}`);
  names.push(place.name);
  const items = names.map((title, at) => ({ type: "maps_search", rank_group: at + 1, title, place_id: title === place.name ? place.placeId : `ChIJ${title}`, category: "Local business", rating: { value: 4.5, votes_count: 120 } }));
  return { keyword, items };
}

const halfFails = ({ keyword, location_coordinate: coordinate }) => /clareamento/i.test(keyword) && Number(coordinate.split(",")[0]) < -23.5505;

function finished(id, task) {
  return halfFails(task) ? { id, status_code: FAILED, status_message: "Internal error.", cost: 0, result: null } : { id, status_code: OK, cost: 0.0006, result: [resultOf(task)] };
}

export function mapsAnswer(url, body) {
  if (url.includes("/maps/task_get/")) {
    const id = decodeURIComponent(url.split("/").at(-1));
    return { status_code: OK, tasks: [finished(id, JSON.parse(Buffer.from(id, "base64url").toString()))] };
  }
  const tasks = JSON.parse(body ?? "[]");
  if (url.endsWith("/maps/task_post")) return { status_code: OK, tasks: tasks.map((task) => ({ id: Buffer.from(JSON.stringify(task)).toString("base64url"), status_code: CREATED, cost: 0.0006 })) };
  if (url.endsWith("/maps/live/advanced")) return { status_code: OK, tasks: tasks.map((task, at) => finished(`live${at}`, task)) };
  return { status_code: 40501, status_message: "This service is off in the evaluation.", tasks: [] };
}
