import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '../../data');
const dbPath = path.join(dataDir, 'trainer.db');
const backupDir = path.join(dataDir, 'backups');

/** Создать резервную копию базы данных при запуске */
export function createStartupBackup(): void {
  if (!fs.existsSync(dbPath)) return;

  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupPath = path.join(backupDir, `trainer_${stamp}.db`);
  fs.copyFileSync(dbPath, backupPath);

  // Хранить не более 30 последних копий
  const backups = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('trainer_') && f.endsWith('.db'))
    .sort()
    .reverse();

  for (const old of backups.slice(30)) {
    fs.unlinkSync(path.join(backupDir, old));
  }
}

/** Восстановить базу из последней резервной копии */
export function restoreLatestBackup(): { success: boolean; message: string } {
  if (!fs.existsSync(backupDir)) {
    return { success: false, message: 'Резервные копии не найдены.' };
  }

  const backups = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('trainer_') && f.endsWith('.db'))
    .sort()
    .reverse();

  if (backups.length === 0) {
    return { success: false, message: 'Резервные копии не найдены.' };
  }

  const latest = path.join(backupDir, backups[0]);
  fs.copyFileSync(latest, dbPath);
  return { success: true, message: `База восстановлена из ${backups[0]}.` };
}
