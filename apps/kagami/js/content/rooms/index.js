// All KAGAMI regions and rooms (WS-4).
import { SHRINE_REGION } from './shrine.js';
import { BAMBOO_REGION } from './bamboo.js';
import { INKWELL_REGION } from './inkwell.js';
import { SANCTUM_REGION } from './sanctum.js';
import { HUB_ROOM } from './hub.js';

export const REGIONS = [SHRINE_REGION, BAMBOO_REGION, INKWELL_REGION, SANCTUM_REGION];

const allRooms = [HUB_ROOM, ...REGIONS.flatMap((r) => r.rooms)];

export const ROOMS = Object.fromEntries(allRooms.map((r) => [r.id, r]));

export const ROOM_IDS = allRooms.map((r) => r.id);

export const REGION_BY_ID = Object.fromEntries(REGIONS.map((r) => [r.id, r]));

export function regionOfRoom(roomId) {
  const room = ROOMS[roomId];
  if (!room) return null;
  return room.region ?? null;
}

export { HUB_ROOM, SHRINE_REGION, BAMBOO_REGION, INKWELL_REGION, SANCTUM_REGION };
