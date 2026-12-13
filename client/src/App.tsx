import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { GlassFilter } from './components/ui/GlassFilter';
import { IntroSplash } from './components/intro/IntroSplash';
import { PhoneFrame } from './components/ui/PhoneFrame';

const HomePage = lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage })));
const DinerPage = lazy(() => import('./pages/DinerPage').then((m) => ({ default: m.DinerPage })));
const StaffPage = lazy(() => import('./pages/StaffPage').then((m) => ({ default: m.StaffPage })));
const ChefPage = lazy(() => import('./pages/ChefPage').then((m) => ({ default: m.ChefPage })));

export function App() {
  const location = useLocation();

  return (
    <MotionConfig reducedMotion="user">
      <GlassFilter />
      <IntroSplash />
      <AnimatePresence mode="wait">
        <Suspense
          fallback={
            <div className="min-h-screen bg-steel" role="status" aria-label="Loading view" />
          }
        >
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<HomePage />} />
            <Route path="/table/:tableNumber" element={<PhoneFrame><DinerPage /></PhoneFrame>} />
            <Route path="/table" element={<Navigate to="/table/4" replace />} />
            <Route path="/staff" element={<StaffPage />} />
            {/* The waiter screen was replaced by the diner's AI assistant */}
            <Route path="/waiter" element={<Navigate to="/table/4" replace />} />
            <Route path="/chef" element={<ChefPage />} />
          </Routes>
        </Suspense>
      </AnimatePresence>
    </MotionConfig>
  );
}
