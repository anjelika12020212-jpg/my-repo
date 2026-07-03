import { ApiResponse, LocationId } from '../types';

const API_BASE = '/api';

function withLocation(url: string, location: LocationId): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}location=${location}`;
}

/** Отправить команду на естественном языке */
export async function sendCommand(text: string, location: LocationId): Promise<ApiResponse> {
  const res = await fetch(`${API_BASE}/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, location }),
  });
  return res.json();
}

/** Загрузить расписание недели */
export async function fetchSchedule(
  location: LocationId,
  week?: 'prev' | 'current' | 'next'
): Promise<ApiResponse> {
  const params = week ? `?week=${week}` : '';
  const res = await fetch(withLocation(`${API_BASE}/schedule${params}`, location));
  return res.json();
}

/** Загрузить историю тренировок */
export async function fetchHistory(
  location: LocationId,
  from?: string,
  to?: string
): Promise<ApiResponse> {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const qs = params.toString();
  const res = await fetch(withLocation(`${API_BASE}/history${qs ? `?${qs}` : ''}`, location));
  return res.json();
}

/** Поиск спортсменов */
export async function searchAthletes(query: string): Promise<ApiResponse> {
  const res = await fetch(`${API_BASE}/athletes/search?q=${encodeURIComponent(query)}`);
  return res.json();
}

/** Расписание спортсмена за неделю */
export async function fetchAthleteSchedule(
  athleteId: number,
  location: LocationId
): Promise<ApiResponse> {
  const res = await fetch(withLocation(`${API_BASE}/athletes/${athleteId}/schedule`, location));
  return res.json();
}

/** Данные для экспорта */
export async function fetchExportData(location: LocationId): Promise<ApiResponse> {
  const res = await fetch(withLocation(`${API_BASE}/export`, location));
  return res.json();
}

/** Отменить последнее действие */
export async function undoLastAction(location: LocationId): Promise<ApiResponse> {
  const res = await fetch(`${API_BASE}/undo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ location }),
  });
  return res.json();
}
