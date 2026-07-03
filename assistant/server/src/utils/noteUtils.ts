import { parseTimeFlexible } from './dateUtils.js';

/** Допустимое примечание для индивидуальных тренировок */
export type TrainingNote = 'ВСЕГДА';

const NOTE_PATTERN = /\s+всегда\s*$/i;

/** Распознать ключевое слово примечания (только ВСЕГДА) */
export function parseTrainingNoteKeyword(word: string): TrainingNote | null {
  return word.trim().toLowerCase() === 'всегда' ? 'ВСЕГДА' : null;
}

/** Извлечь время и примечание из хвоста команды */
export function parseTimeAndNote(timePart: string): {
  time: string | null;
  note: TrainingNote | null;
} {
  let rest = timePart.trim();
  let note: TrainingNote | null = null;

  const noteMatch = rest.match(NOTE_PATTERN);
  if (noteMatch) {
    note = 'ВСЕГДА';
    rest = rest.replace(NOTE_PATTERN, '').trim();
  }

  const time = parseTimeFlexible(rest);
  return { time, note };
}

/** Проверка примечания для индивидуальной тренировки */
export function validateIndividualNote(note: TrainingNote | null): string | null {
  if (note === 'ВСЕГДА') return null;
  return null;
}

/** Запретить примечания групповых/прогона в индивидуальных командах */
export function rejectGroupNoteInInput(timePart: string): string | null {
  if (/\s+(групповая|прогон)\s*$/i.test(timePart.trim())) {
    return 'Групповые тренировки и прогон общие для всех спортсменов. Имена к ним указывать нельзя.';
  }
  return null;
}

/** Примечание означает постоянную тренировку */
export function isAlwaysNote(note: TrainingNote | null | undefined): boolean {
  return note === 'ВСЕГДА';
}

/** Отображаемое примечание слота */
export function getSlotNoteDisplay(note: string | null | undefined, isAlways: number): string {
  if (note && note.trim()) return note;
  return isAlways ? 'ВСЕГДА' : '';
}

/** Очистить недопустимые примечания групповых из БД (только ВСЕГДА или пусто) */
export function sanitizeStoredNote(note: string | null | undefined, isAlways: number): string {
  if (note === 'Групповая' || note === 'Прогон') return '';
  return getSlotNoteDisplay(note, isAlways);
}
