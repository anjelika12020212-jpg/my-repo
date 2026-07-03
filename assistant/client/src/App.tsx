import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import SchedulePage from './pages/SchedulePage';

/** Маршрутизация приложения */
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/putilkovo" replace />} />
        <Route path="/putilkovo" element={<SchedulePage location="putilkovo" />} />
        <Route path="/rokossovskogo" element={<SchedulePage location="rokossovskogo" />} />
      </Routes>
    </BrowserRouter>
  );
}
