/** Типы данных приложения */

export type TrainingNote = 'ВСЕГДА';

export interface Athlete {
  id: number;
  lastName: string;
  firstName: string;
}

export interface ScheduleEntry {
  time: string;
  type: string;
  athletes: string;
  note: string;
  startTime: string;
  endTime: string;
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
}

export interface TimeSlot {
  startTime: string;
  endTime: string;
  dayOfWeek: number;
  date: string;
}

export type ParsedCommand =
  | {
      action: 'add';
      athletes: Array<{ lastName: string; firstName: string }>;
      dayOfWeek: number;
      startTime: string;
      note: TrainingNote | null;
      targetDate?: string;
    }
  | { action: 'change_note'; lastName: string; note: TrainingNote; dayOfWeek?: number; startTime?: string }
  | { action: 'clear_note'; lastName: string; dayOfWeek?: number; startTime?: string }
  | { action: 'change'; athletes: Array<{ lastName: string; firstName: string }>; fromDay: number; fromTime: string; toDay: number; toTime: string }
  | { action: 'move'; athletes: Array<{ lastName: string; firstName: string }>; fromDay: number; fromTime: string; toDay: number; toTime: string }
  | { action: 'change_time'; athletes: Array<{ lastName: string; firstName: string }>; dayOfWeek: number; fromTime: string; toTime: string }
  | { action: 'toggle_always'; lastName: string }
  | { action: 'change_name'; lastName: string; newLastName?: string; newFirstName?: string }
  | { action: 'delete'; lastName: string; dayOfWeek?: number; startTime?: string; isRecurring?: boolean }
  | { action: 'history_week' }
  | { action: 'history_month' }
  | { action: 'history_period'; from: string; to: string }
  | { action: 'athlete_schedule_period'; nameRef: string; from: string; to: string }
  | { action: 'show_schedule' };
