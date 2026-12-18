import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastHost } from './components/ToastHost';
import { auth } from './lib/firebase';
import { ensureUserProfile } from './services/firestoreService';
import { useAuthStore } from './stores/useAuthStore';
import { useRealtimeStore } from './stores/useRealtimeStore';
import { useSettingsStore } from './stores/useSettingsStore';
import { useToastStore } from './stores/useToastStore';
import { playChessSound } from './chess/sound';

import { LandingPage } from './pages/LandingPage';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages';
import { LobbyPage } from './pages/LobbyPage';
import { MatchmakingPage } from './pages/MatchmakingPage';
import { RoomsPage } from './pages/RoomsPage';
import { RoomWaitingPage } from './pages/RoomWaitingPage';
import { AiPlayPage } from './pages/AiPlayPage';
import { PassPlayPage } from './pages/PassPlayPage';
import { GamePage } from './pages/GamePage';
import { PuzzlesPage } from './pages/PuzzlesPage';
import { AnalysisPage } from './pages/AnalysisPage';
import { TournamentDetailPage, TournamentsPage } from './pages/TournamentsPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { FriendsPage } from './pages/FriendsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminPage } from './pages/AdminPage';

function AppBootstrap() {
  const setAuth = useAuthStore((s) => s.setAuth);
  const ready = useAuthStore((s) => s.ready);
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const socket = useRealtimeStore((s) => s.socket);
  const connect = useRealtimeStore((s) => s.connect);
  const language = useSettingsStore((s) => s.language);
  const themeMode = useSettingsStore((s) => s.themeMode);
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const pushToast = useToastStore((s) => s.push);

  // Sync HTML lang attribute with localization store
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  // Sync light/dark theme attribute and meta theme-color
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = themeMode;
    root.classList.toggle('light', themeMode === 'light');
    root.classList.toggle('dark', themeMode === 'dark');
    root.style.colorScheme = themeMode;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', themeMode === 'light' ? '#F4F6FB' : '#090B12');
    }
  }, [themeMode]);

  // Sync reduced motion setting class
  useEffect(() => {
    document.documentElement.classList.toggle('ec-reduced-motion', reducedMotion);
  }, [reducedMotion]);

  // Subscribe to Firebase Auth state and bootstrap Firestore profile
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setAuth({ user: null, profile: null, privateInfo: null, isAdmin: false });
        return;
      }
      try {
        const res = await ensureUserProfile(fbUser);
        setAuth({
          user: fbUser,
          profile: res.profile,
          privateInfo: res.privateInfo,
          isAdmin: res.isAdmin,
        });
      } catch (err) {
        console.error('Profile bootstrap failed:', err);
        setAuth({ user: fbUser, profile: null, privateInfo: null, isAdmin: false });
      }
    });
    return () => unsub();
  }, [setAuth]);

  // Connect Socket.IO (authenticated when signed in, anonymous for live stats & spectating)
  useEffect(() => {
    if (!ready) return;
    let active = true;
    const establish = async () => {
      if (user) {
        try {
          const token = await user.getIdToken();
          if (!active) return;
          connect({
            uid: user.uid,
            token,
            getToken: () => user.getIdToken(),
            username: profile?.username ?? user.displayName ?? undefined,
            rating: profile?.ratings?.blitz ?? 1200,
            avatar: profile?.avatar ?? 'indigo-knight',
          });
          return;
        } catch {
          // Fall through to anonymous connection if token retrieval fails
        }
      }
      if (active) connect();
    };
    void establish();
    return () => {
      active = false;
    };
  }, [connect, profile?.avatar, profile?.ratings?.blitz, profile?.username, ready, user]);

  // Real-time notification pings
  useEffect(() => {
    if (!socket) return;
    const onNotif = (payload: { title?: string; body?: string; link?: string }) => {
      if (!payload?.title) return;
      pushToast({
        title: payload.title,
        description: payload.body,
        link: payload.link && payload.link.startsWith('/') ? payload.link : undefined,
        tone: 'info',
        durationMs: 6000,
      });
      playChessSound('notify', useSettingsStore.getState().soundEnabled);
    };
    socket.on('notification:new', onNotif);
    return () => {
      socket.off('notification:new', onNotif);
    };
  }, [pushToast, socket]);

  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppBootstrap />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/lobby" element={<LobbyPage />} />
          <Route path="/play" element={<Navigate to="/matchmaking" replace />} />
          <Route path="/matchmaking" element={<MatchmakingPage />} />
          <Route path="/play/ai" element={<AiPlayPage />} />
          <Route path="/play/local" element={<PassPlayPage />} />
          <Route path="/rooms" element={<RoomsPage />} />
          <Route path="/room/:code" element={<RoomWaitingPage />} />
          <Route path="/game/:id" element={<GamePage />} />
          <Route path="/puzzles" element={<PuzzlesPage />} />
          <Route path="/analysis" element={<AnalysisPage />} />
          <Route path="/tournaments" element={<TournamentsPage />} />
          <Route path="/tournaments/:id" element={<TournamentDetailPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/friends" element={<FriendsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/profile/:uid" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <ToastHost />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
