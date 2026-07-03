import type { KeyboardEvent } from 'react';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  onEdit: () => void;
  onUndo: () => void;
  loading: boolean;
}

/** Панель ввода команд на естественном языке */
export default function CommandInput({
  value,
  onChange,
  onSubmit,
  onClear,
  onEdit,
  onUndo,
  loading,
}: Props) {
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
    if (e.ctrlKey && e.key === 'z') {
      e.preventDefault();
      onUndo();
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-3 md:p-4">
      <label htmlFor="command" className="block text-sm font-medium text-gray-700 mb-2">
        Команда на естественном языке
      </label>
      <textarea
        id="command"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Например: Добавить Иван Петров понедельник 9:00"
        rows={3}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none resize-y text-sm"
      />
      <div className="flex flex-wrap gap-2 md:gap-3 mt-3">
        <button
          onClick={onSubmit}
          disabled={loading || !value.trim()}
          className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 text-sm font-medium"
        >
          {loading ? 'Обработка...' : 'Отправить'}
        </button>
        <button
          onClick={onClear}
          className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 text-sm font-medium"
        >
          Очистить
        </button>
        <button
          onClick={onEdit}
          className="px-4 py-2 bg-amber-100 text-amber-800 rounded-lg hover:bg-amber-200 text-sm font-medium"
        >
          Изменить
        </button>
        <button
          onClick={onUndo}
          className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 text-sm font-medium"
          title="Ctrl+Z"
        >
          Отменить
        </button>
      </div>
      <details className="mt-4">
        <summary className="text-xs text-gray-500 cursor-pointer hover:text-gray-700">
          Примеры команд
        </summary>
        <ul className="mt-2 text-xs text-gray-500 space-y-1 list-disc list-inside">
          <li>Добавить Иван Петров понедельник 9:00</li>
          <li>Добавить Сергей Смирнов среда 18:00 ВСЕГДА</li>
          <li>Изменить Иванов среда 18:00 на среда 19:00</li>
          <li>Перенести Петров пятница 10:00 на понедельник 12:00</li>
          <li>Удалить Иванов среда 18:00</li>
          <li>Показать прошлую неделю</li>
          <li>Показать период 01.05.2026–31.05.2026</li>
        </ul>
      </details>
    </div>
  );
}
