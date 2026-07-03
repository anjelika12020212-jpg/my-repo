import { getDb } from '../db/database.js';
import { Athlete } from '../models/types.js';

/** Форматировать имя спортсмена для отображения */
export function formatAthleteName(lastName: string, firstName: string): string {
  return [lastName, firstName].filter(Boolean).join(' ');
}

/** Репозиторий для работы со спортсменами */
export class AthleteRepository {
  /** Найти или создать спортсмена (фамилия может быть пустой — только имя) */
  findOrCreate(lastName: string, firstName: string): Athlete {
    const db = getDb();
    const ln = lastName.trim();
    const fn = firstName.trim();

    let row = db
      .prepare('SELECT id, last_name, first_name FROM athletes WHERE last_name = ? AND first_name = ?')
      .get(ln, fn) as { id: number; last_name: string; first_name: string } | undefined;

    if (!row) {
      const result = db.prepare('INSERT INTO athletes (last_name, first_name) VALUES (?, ?)').run(ln, fn);
      row = { id: Number(result.lastInsertRowid), last_name: ln, first_name: fn };
    }

    return { id: row.id, lastName: row.last_name, firstName: row.first_name };
  }

  /** Найти спортсмена по фамилии (частичное совпадение) */
  findByLastName(lastName: string): Athlete | null {
    const db = getDb();
    const row = db
      .prepare('SELECT id, last_name, first_name FROM athletes WHERE last_name LIKE ? LIMIT 1')
      .get(`${lastName}%`) as { id: number; last_name: string; first_name: string } | undefined;
    if (!row) return null;
    return { id: row.id, lastName: row.last_name, firstName: row.first_name };
  }

  /** Найти спортсмена по записи из команды */
  findByEntry(entry: { lastName: string; firstName: string }): Athlete | null {
    const db = getDb();
    const row = db
      .prepare('SELECT id, last_name, first_name FROM athletes WHERE last_name = ? AND first_name = ?')
      .get(entry.lastName.trim(), entry.firstName.trim()) as
      | { id: number; last_name: string; first_name: string }
      | undefined;
    if (!row) return null;
    return { id: row.id, lastName: row.last_name, firstName: row.first_name };
  }

  /**
   * Найти спортсмена по ссылке из команды:
   * «Петров», «Иван», «Петров Иван»
   */
  findByReference(nameRef: string): Athlete | null {
    const trimmed = nameRef.trim();
    const twoWords = trimmed.match(/^([а-яёА-ЯЁ-]+)\s+([а-яёА-ЯЁ-]+)$/i);
    if (twoWords) {
      const db = getDb();
      const row = db
        .prepare(
          `SELECT id, last_name, first_name FROM athletes
           WHERE last_name LIKE ? AND first_name LIKE ?
           LIMIT 1`
        )
        .get(`${this.capitalize(twoWords[1])}%`, `${this.capitalize(twoWords[2])}%`) as
        | { id: number; last_name: string; first_name: string }
        | undefined;
      if (row) {
        return { id: row.id, lastName: row.last_name, firstName: row.first_name };
      }
    }

    // Одно слово: сначала точное совпадение по имени, затем по фамилии
    const db = getDb();
    const byFirstExact = db
      .prepare('SELECT id, last_name, first_name FROM athletes WHERE first_name = ? COLLATE NOCASE')
      .all(this.capitalize(trimmed)) as Array<{
      id: number;
      last_name: string;
      first_name: string;
    }>;

    if (byFirstExact.length === 1) {
      const row = byFirstExact[0];
      return { id: row.id, lastName: row.last_name, firstName: row.first_name };
    }
    if (byFirstExact.length > 1) return null;

    const byLast = this.findByLastName(trimmed);
    if (byLast) return byLast;

    const byFirstPrefix = db
      .prepare('SELECT id, last_name, first_name FROM athletes WHERE first_name LIKE ?')
      .all(`${this.capitalize(trimmed)}%`) as Array<{
      id: number;
      last_name: string;
      first_name: string;
    }>;

    if (byFirstPrefix.length === 1) {
      const row = byFirstPrefix[0];
      return { id: row.id, lastName: row.last_name, firstName: row.first_name };
    }

    return null;
  }

  /** Найти спортсмена для команды расписания (имя, фамилия, «Фамилия Имя», родительный падеж) */
  resolveScheduleReference(nameRef: string): { athlete: Athlete } | { error: string } {
    const trimmed = nameRef.trim();
    const direct = this.resolveReference(trimmed);
    if ('athlete' in direct) return direct;

    if (!trimmed.includes(' ')) {
      const normalized = this.normalizeGenitiveLastName(trimmed);
      if (normalized !== trimmed) {
        return this.resolveReference(normalized);
      }
    }

    return direct;
  }

  /** Найти спортсмена или вернуть сообщение об ошибке (неоднозначность) */
  resolveReference(nameRef: string): { athlete: Athlete } | { error: string } {
    const trimmed = nameRef.trim();
    const athlete = this.findByReference(trimmed);
    if (athlete) return { athlete };

    const db = getDb();
    const byFirst = db
      .prepare('SELECT id, last_name, first_name FROM athletes WHERE first_name LIKE ?')
      .all(`${this.capitalize(trimmed)}%`);

    if (byFirst.length > 1) {
      return {
        error: 'Найдено несколько спортсменов с таким именем. Укажите фамилию и имя.',
      };
    }

    return { error: 'Спортсмен не найден.' };
  }

  /** Обновить имя спортсмена */
  updateName(id: number, lastName: string, firstName: string): void {
    const db = getDb();
    db.prepare('UPDATE athletes SET last_name = ?, first_name = ? WHERE id = ?').run(
      lastName.trim(),
      firstName.trim(),
      id
    );
  }

  /** Получить спортсмена по ID */
  findById(id: number): Athlete | null {
    const db = getDb();
    const row = db
      .prepare('SELECT id, last_name, first_name FROM athletes WHERE id = ?')
      .get(id) as { id: number; last_name: string; first_name: string } | undefined;
    if (!row) return null;
    return { id: row.id, lastName: row.last_name, firstName: row.first_name };
  }

  /** Поиск спортсменов по фамилии или имени */
  search(query: string): Athlete[] {
    const db = getDb();
    const q = `%${query.trim()}%`;
    const rows = db
      .prepare(
        `SELECT id, last_name, first_name FROM athletes
         WHERE last_name LIKE ? OR first_name LIKE ?
         ORDER BY last_name, first_name
         LIMIT 20`
      )
      .all(q, q) as Array<{ id: number; last_name: string; first_name: string }>;

    return rows.map((r) => ({ id: r.id, lastName: r.last_name, firstName: r.first_name }));
  }

  private capitalize(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  }

  /** Иванова → Иванов (не трогает короткие имена вроде «Иван») */
  private normalizeGenitiveLastName(name: string): string {
    let n = name.trim();
    const lower = n.toLowerCase();
    if (lower.endsWith('ова') || lower.endsWith('ева') || lower.endsWith('ина')) {
      n = n.slice(0, -1);
    } else if (lower.endsWith('ого') || lower.endsWith('ому')) {
      n = n.slice(0, -2) + 'ов';
    } else if (lower.endsWith('а') && n.length > 4) {
      n = n.slice(0, -1);
    }
    return this.capitalize(n);
  }
}

export const athleteRepo = new AthleteRepository();
