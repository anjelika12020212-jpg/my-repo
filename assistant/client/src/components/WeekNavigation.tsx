interface Props {
  onPrev: () => void;
  onCurrent: () => void;
  onNext: () => void;
  weekStart?: string;
  loading?: boolean;
}

/** Навигация по неделям */
export default function WeekNavigation({ onPrev, onCurrent, onNext, weekStart, loading }: Props) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white rounded-lg border border-gray-200 p-3 md:p-4">
      <div className="flex flex-wrap gap-2">
        <button
          onClick={onPrev}
          disabled={loading}
          className="px-3 py-2 text-xs md:text-sm bg-gray-100 hover:bg-gray-200 rounded-lg disabled:opacity-50"
        >
          Предыдущая неделя
        </button>
        <button
          onClick={onCurrent}
          disabled={loading}
          className="px-3 py-2 text-xs md:text-sm bg-primary-600 text-white hover:bg-primary-700 rounded-lg disabled:opacity-50"
        >
          Текущая неделя
        </button>
        <button
          onClick={onNext}
          disabled={loading}
          className="px-3 py-2 text-xs md:text-sm bg-gray-100 hover:bg-gray-200 rounded-lg disabled:opacity-50"
        >
          Следующая неделя
        </button>
      </div>
      {weekStart && (
        <span className="text-xs md:text-sm text-gray-500">Неделя с {weekStart}</span>
      )}
    </div>
  );
}
