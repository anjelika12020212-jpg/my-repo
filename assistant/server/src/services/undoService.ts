import { getDb } from '../db/database.js';
import { LocationId } from '../config/constants.js';

export interface UndoPayload {
  type: string;
  data: Record<string, unknown>;
}

/** Сервис отмены последнего действия */
export class UndoService {
  /** Сохранить операцию для отмены */
  push(location: LocationId, payload: UndoPayload): void {
    const db = getDb();
    db.prepare('DELETE FROM undo_stack WHERE location = ?').run(location);
    db.prepare('INSERT INTO undo_stack (location, payload) VALUES (?, ?)').run(
      location,
      JSON.stringify(payload)
    );
  }

  /** Получить последнюю операцию */
  peek(location: LocationId): UndoPayload | null {
    const db = getDb();
    const row = db
      .prepare('SELECT payload FROM undo_stack WHERE location = ? ORDER BY id DESC LIMIT 1')
      .get(location) as { payload: string } | undefined;
    if (!row) return null;
    return JSON.parse(row.payload) as UndoPayload;
  }

  /** Удалить последнюю операцию из стека */
  pop(location: LocationId): void {
    const db = getDb();
    db.prepare('DELETE FROM undo_stack WHERE location = ?').run(location);
  }
}

export const undoService = new UndoService();
