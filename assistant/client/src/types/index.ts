export type LocationId = 'putilkovo' | 'rokossovskogo';

export const LOCATION_TITLES: Record<LocationId, string> = {
  putilkovo: 'РАСПИСАНИЕ ПУТИЛКОВО',
  rokossovskogo: 'РАСПИСАНИЕ РОКОСОВСКОГО',
};

export interface ScheduleEntry {
  time: string;
  type: string;
  athletes: string;
  note: string;
}

export interface DaySchedule {
  dayName: string;
  date: string;
  dateFormatted: string;
  isDayOff?: boolean;
  entries: ScheduleEntry[];
}

export interface HistoryEntry {
  date: string;
  time: string;
  type: string;
  athletes: string;
  note: string;
}

export interface ApiResponse {
  success: boolean;
  message: string;
  schedule?: DaySchedule[];
  history?: HistoryEntry[];
  weekStart?: string;
  athletes?: Array<{ id: number; name: string }>;
  data?: HistoryEntry[];
}

export function getTypeRowClass(type: string): string {
  if (type === 'ИНД') return 'bg-white';
  if (type === 'ИНД/СОЛО') return 'bg-yellow-100';
  if (type === 'Прогон') return 'bg-green-100';
  if (type.startsWith('ГР')) return 'bg-blue-100';
  if (type === 'КОНФЛИКТ') return 'bg-red-200';
  if (type === 'ВЫХОДНОЙ') return 'bg-gray-50 text-gray-500 italic';
  return 'bg-white';
}
