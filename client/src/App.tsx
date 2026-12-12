import { Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { HomePage } from './pages/HomePage';
import { WaiterPage } from './pages/WaiterPage';
import { ChefPage } from './pages/ChefPage';
import { GlassFilter } from './components/ui/GlassFilter';

export function App() {
  const location = useLocation();

  return (
    <MotionConfig reducedMotion="user">
      <GlassFilter />
      <AnimatePresence mode="wait">
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<HomePage />} />
          <Route path="/waiter" element={<WaiterPage />} />
          <Route path="/chef" element={<ChefPage />} />
        </Routes>
      </AnimatePresence>
    </MotionConfig>
  );
}
