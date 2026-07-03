import { fetchExportData } from '../services/api';
import { LocationId } from '../types';

interface Props {
  location: LocationId;
  onMessage: (text: string, type: 'success' | 'error' | 'info') => void;
}

/** Кнопки экспорта расписания */
export default function ExportButtons({ location, onMessage }: Props) {
  const handlePrint = () => {
    window.print();
  };

  const handleExcel = async () => {
    try {
      const res = await fetchExportData(location);
      if (!res.data?.length) {
        onMessage('Нет данных для экспорта.', 'info');
        return;
      }

      const header = ['Дата', 'Время', 'Тип', 'Спортсмен(ы)', 'Примечание'];
      const rows = res.data.map((r) => [r.date, r.time, r.type, r.athletes, r.note]);
      const csv = [header, ...rows]
        .map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'))
        .join('\n');

      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `raspisanie_${location}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onMessage('Файл Excel (CSV) скачан.', 'success');
    } catch {
      onMessage('Ошибка экспорта.', 'error');
    }
  };

  const handlePdf = () => {
    onMessage('Для PDF используйте «Печать» → «Сохранить как PDF».', 'info');
    window.print();
  };

  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <button
        onClick={handleExcel}
        className="px-3 py-2 text-xs md:text-sm bg-green-600 text-white rounded-lg hover:bg-green-700"
      >
        Excel
      </button>
      <button
        onClick={handlePdf}
        className="px-3 py-2 text-xs md:text-sm bg-red-600 text-white rounded-lg hover:bg-red-700"
      >
        PDF
      </button>
      <button
        onClick={handlePrint}
        className="px-3 py-2 text-xs md:text-sm bg-gray-700 text-white rounded-lg hover:bg-gray-800"
      >
        Печать
      </button>
    </div>
  );
}
