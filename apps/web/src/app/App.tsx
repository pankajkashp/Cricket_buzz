import { Route, Routes } from 'react-router';
import { AuthPage } from '../pages/AuthPage';
import { HomePage } from '../pages/HomePage';
import { MatchPage } from '../pages/MatchPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { TopBar } from './TopBar';

export function App() {
  return (
    <>
      <a href="#main" className="button fixed left-4 top-4 z-50 -translate-y-24 focus:translate-y-0">
        Skip to content
      </a>
      <TopBar />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<AuthPage key="login" mode="login" />} />
        <Route path="/signup" element={<AuthPage key="signup" mode="signup" />} />
        <Route path="/match/:id" element={<MatchPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
