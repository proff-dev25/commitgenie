import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { CreatorPage } from './pages/CreatorPage';
import { DocsPage } from './pages/DocsPage';
import { SplitPage } from './pages/SplitPage';
import { WorkspacePage } from './pages/WorkspacePage';

export function App() {
  return (
    <BrowserRouter>
      <Shell>
        <Routes>
          <Route path="/" element={<WorkspacePage />} />
          <Route path="/split" element={<SplitPage />} />
          <Route path="/docs" element={<DocsPage />} />
          <Route path="/creator" element={<CreatorPage />} />
          <Route path="/about" element={<CreatorPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </BrowserRouter>
  );
}
