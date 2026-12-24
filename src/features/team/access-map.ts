import { asksClients, type TeamRole } from "./roles";

export type MapMember = { id: string; name: string; photo: string | null; role: TeamRole; clientIds: readonly string[] };
export type MapClient = { id: string; name: string; city: string | null };
export type MapPerson = MapMember & { total: number };
export type MapLink = { from: number; to: number; role: TeamRole | "all" };

export type AccessMap = {
  seesAll: MapMember[];
  people: MapPerson[];
  clients: Array<MapClient & { seenBy: string[] }>;
  links: MapLink[];
  hiddenPeople: number;
  hiddenClients: number;
};

export const MAP_LIMITS = { people: 5, clients: 7 };

function pickClients(people: readonly MapPerson[], clients: readonly MapClient[], limit: number): MapClient[] {
  const byId = new Map(clients.map((client) => [client.id, client]));
  const picked = new Set<string>();
  const longest = Math.max(0, ...people.map((person) => person.clientIds.length));
  for (let turn = 0; turn < longest; turn += 1) {
    for (const person of people) {
      const id = person.clientIds[turn];
      if (id && picked.size < limit) picked.add(id);
    }
  }
  for (const client of clients) {
    if (picked.size >= limit) break;
    picked.add(client.id);
  }
  return [...picked].flatMap((id) => byId.get(id) ?? []);
}

function middleOf(client: MapClient, people: readonly MapPerson[]): number {
  const rows = people.flatMap((person, index) => (person.clientIds.includes(client.id) ? [index] : []));
  return rows.length ? rows.reduce((sum, row) => sum + row, 0) / rows.length : people.length;
}

export function accessMap(members: readonly MapMember[], clients: readonly MapClient[], limits = MAP_LIMITS): AccessMap {
  const active = new Set(clients.map((client) => client.id));
  const seesAll = members.filter((member) => !asksClients(member.role));
  const limited = members
    .filter((member) => asksClients(member.role))
    .map((member) => {
      const clientIds = member.clientIds.filter((id) => active.has(id));
      return { ...member, clientIds, total: clientIds.length };
    });
  const people = limited.slice(0, limits.people);
  const shown = pickClients(people, clients, limits.clients)
    .map((client) => ({ client, middle: middleOf(client, people) }))
    .sort((a, b) => a.middle - b.middle)
    .map(({ client }) => ({ ...client, seenBy: limited.filter((person) => person.clientIds.includes(client.id)).map((person) => person.name) }));
  const firstPerson = seesAll.length ? 1 : 0;
  const links: MapLink[] = shown.flatMap((client, to) => [
    ...(seesAll.length ? [{ from: 0, to, role: "all" as const }] : []),
    ...people.flatMap((person, index) => (person.clientIds.includes(client.id) ? [{ from: index + firstPerson, to, role: person.role }] : [])),
  ]);
  return { seesAll, people, clients: shown, links, hiddenPeople: limited.length - people.length, hiddenClients: clients.length - shown.length };
}
