import { Suspense, lazy } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { GlassFilter } from './components/ui/GlassFilter';

const HomePage = lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage })));
const WaiterPage = lazy(() =>
  import('./pages/WaiterPage').then((m) => ({ default: m.WaiterPage }))
);
const ChefPage = lazy(() => import('./pages/ChefPage').then((m) => ({ default: m.ChefPage })));

export function App() {
  const location = useLocation();

  return (
    <MotionConfig reducedMotion="user">
      <GlassFilter />
      <AnimatePresence mode="wait">
        <Suspense
          fallback={
            <div className="min-h-screen bg-steel" role="status" aria-label="Loading view" />
          }
        >
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<HomePage />} />
            <Route path="/waiter" element={<WaiterPage />} />
            <Route path="/chef" element={<ChefPage />} />
          </Routes>
        </Suspense>
      </AnimatePresence>
    </MotionConfig>
  );
}
