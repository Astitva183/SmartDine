import React, { useEffect, useState } from 'react';
import { parseRoute } from './utils/router.js';
import LauncherScreen from './screens/LauncherScreen.jsx';
import CustomerScreen from './screens/CustomerScreen.jsx';
import DashboardScreen from './screens/DashboardScreen.jsx';

export default function App() {
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));

  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseRoute(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  if (route.screen === 'dashboard') {
    return <DashboardScreen />;
  }

  if (route.screen === 'table') {
    return <CustomerScreen tableId={route.tableId} activeTab={route.tab} />;
  }

  return <LauncherScreen />;
}
