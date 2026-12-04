import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/600.css';
import '@fontsource/caveat/400.css';
import '@fontsource/caveat/600.css';
import './styles.css';
import Landing from './pages/Landing';
import Analyze from './pages/Analyze';
import Compare from './pages/Compare';
import Library from './pages/Library';
import View from './pages/View';
import History from './pages/History';
import About from './pages/About';
import { useGlobalModes } from './lib/settings';

function Shell() {
  useGlobalModes();
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <div id="main">
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/analyze" element={<Analyze />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/library" element={<Library />} />
          <Route path="/library/:id" element={<View />} />
          <Route path="/history" element={<History />} />
          <Route path="/about" element={<About />} />
          <Route path="*" element={<Landing />} />
        </Routes>
      </div>
    </>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  </StrictMode>,
);
