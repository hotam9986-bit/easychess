import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Home,
  LayoutGrid,
  Swords,
  Cpu,
  DoorOpen,
  Users,
  Trophy,
  BarChart3,
  Puzzle,
  Microscope,
  Settings,
  Shield,
  Bell,
  LogOut,
  Menu,
  X,
  Smartphone,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { NavbarControls } from '../components/NavbarControls';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { useAuthStore } from '../stores/useAuthStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useRealtimeStore } from '../stores/useRealtimeStore';
import { useT } from '../i18n/translations';
import { fmt, tCategory, useUiCopy } from '../i18n/uiCopy';
import { logOut, sendVerification } from '../lib/firebase';
import { fetchNotifications, markNotificationRead } from '../services/firestoreService';
import { useToastStore } from '../stores/useToastStore';

interface NotificationRow {
  id: string;
  title?: string;
  body?: string;
  link?: string;
  read?: boolean;
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const t = useT();
  const c = useUiCopy();
  const navigate = useNavigate();
  const { user, profile, isAdmin, ready } = useAuthStore();
  const language = useSettingsStore((s) => s.language);
  const onlinePlayers = useRealtimeStore((s) => s.onlinePlayers);
  const pushToast = useToastStore((s) => s.push);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);

  useEffect(() => {
    if (!ready || !user) {
      setNotifications([]);
      return;
    }
    void fetchNotifications(user.uid).then((rows) => setNotifications(rows as NotificationRow[]));
  }, [ready, user]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const navItems = [
    { to: '/lobby', label: t.nav.lobby, icon: LayoutGrid },
    { to: '/matchmaking', label: t.nav.matchmaking, icon: Swords },
    { to: '/play/ai', label: t.nav.ai, icon: Cpu },
    { to: '/play/local', label: t.nav.passPlay ?? c.nav.passPlay, icon: Smartphone },
    { to: '/rooms', label: t.nav.rooms, icon: DoorOpen },
    { to: '/puzzles', label: t.nav.puzzles, icon: Puzzle },
    { to: '/analysis', label: t.nav.analysis, icon: Microscope },
    { to: '/tournaments', label: t.nav.tournaments, icon: Trophy },
    { to: '/leaderboard', label: t.nav.leaderboard, icon: BarChart3 },
    { to: '/friends', label: t.nav.friends, icon: Users },
    { to: '/settings', label: t.nav.settings, icon: Settings },
  ];

  const handleLogout = async () => {
    await logOut();
    pushToast({ title: c.nav.signedOut, tone: 'info' });
    navigate('/');
  };

  const handleResendVerify = async () => {
    try {
      await sendVerification();
      pushToast({ title: c.settings.account.verificationSent, tone: 'success' });
    } catch {
      pushToast({ title: c.friends.actionFailed, tone: 'error' });
    }
  };

  const handleOpenNotif = async (n: NotificationRow) => {
    if (!n.read) {
      await markNotificationRead(n.id);
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    }
    setNotifOpen(false);
    if (n.link && n.link.startsWith('/')) navigate(n.link);
  };

  return (
    <div className="min-h-screen bg-[#090B12] text-[#F4F5FA] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#111522] border-r border-white/8 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/8">
          <Link to="/" aria-label={`EASYCHESS — ${c.nav.home}`}>
            <BrandMark size="md" />
          </Link>
        </div>

        <nav
          className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5"
          aria-label={language === 'uz' ? 'Asosiy navigatsiya' : language === 'ru' ? 'Основная навигация' : 'Primary navigation'}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#7657FF] text-white'
                      : 'text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/5'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
          {isAdmin && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#7657FF] text-white'
                    : 'text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/5'
                }`
              }
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span>{t.nav.admin}</span>
            </NavLink>
          )}
        </nav>

        <div className="p-4 border-t border-white/8 space-y-3">
          <div className="flex items-center justify-between text-xs text-[#9299AD]">
            <Link to="/" className="inline-flex items-center gap-1.5 hover:text-[#F4F5FA]">
              <Home className="w-3.5 h-3.5" />
              {t.nav.home}
            </Link>
          </div>

          {user && profile ? (
            <div className="flex items-center gap-3 pt-1">
              <Link to="/profile" className="flex items-center gap-2.5 min-w-0 flex-1 group">
                <PlayerAvatar avatar={profile.avatar} username={profile.username} size="sm" online />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F4F5FA] truncate group-hover:text-[#7657FF] transition-colors">
                    {profile.username}
                  </p>
                  <p className="text-xs font-mono text-[#9299AD] tabular-nums">
                    {profile.ratings.blitz} {tCategory(language, 'blitz')}
                  </p>
                </div>
              </Link>
              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label={t.nav.signOut}
                className="p-2 rounded-lg text-[#9299AD] hover:text-[#FF526B] hover:bg-white/5"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Link
                to="/login"
                className="flex items-center justify-center text-center leading-tight py-2 px-2.5 rounded-lg text-xs font-semibold bg-[#171C2B] border border-white/10 hover:border-white/20 text-[#F4F5FA]"
              >
                {t.nav.signIn}
              </Link>
              <Link
                to="/register"
                className="flex items-center justify-center text-center leading-tight py-2 px-2.5 rounded-lg text-xs font-semibold bg-[#7657FF] hover:bg-[#876BFF] text-white"
              >
                {t.nav.register}
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact top utility bar */}
        <header className="h-14 lg:h-16 px-4 lg:px-8 border-b border-white/8 bg-[#090B12]/90 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={c.nav.openMenu}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#9299AD] hover:text-[#F4F5FA]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link to="/" className="lg:hidden" aria-label="EASYCHESS">
              <BrandMark size="sm" />
            </Link>
            <span className="hidden lg:inline text-xs text-[#9299AD] tabular-nums">
              {onlinePlayers}{' '}
              {language === 'en' && onlinePlayers === 1
                ? 'online player'
                : t.landing.stats.online.toLowerCase()}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <NavbarControls compact />
            {user && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  aria-label={c.nav.notifications}
                  aria-expanded={notifOpen}
                  className="relative p-2 rounded-lg text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/5"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#7657FF]" />
                  )}
                </button>
                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-[#171C2B] border border-white/12 rounded-xl shadow-2xl overflow-hidden z-40">
                    <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#F4F5FA]">{c.nav.notifications}</span>
                      <span className="text-xs text-[#9299AD] tabular-nums">
                        {fmt(c.nav.unreadCount, { n: unreadCount })}
                      </span>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-white/6">
                      {notifications.length === 0 ? (
                        <p className="px-4 py-6 text-xs text-[#9299AD] text-center">
                          {c.nav.noNotifications}
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => void handleOpenNotif(n)}
                            className={`w-full text-left px-4 py-3 hover:bg-white/5 transition-colors ${
                              n.read ? 'opacity-65' : 'bg-[#7657FF]/8'
                            }`}
                          >
                            <p className="text-xs font-semibold text-[#F4F5FA]">{n.title}</p>
                            <p className="text-xs text-[#9299AD] mt-0.5 line-clamp-2">{n.body}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <Link
              to="/matchmaking"
              className="hidden sm:inline-flex px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors"
            >
              {t.nav.playNow}
            </Link>
          </div>
        </header>

        {/* Email verification notice */}
        {user && !user.emailVerified && (
          <div className="px-4 lg:px-8 py-2.5 bg-[#FFB547]/12 border-b border-[#FFB547]/25 flex flex-wrap items-center justify-between gap-2 text-xs text-[#FFD58A]">
            <span>{t.auth.verifyBanner}</span>
            <button
              type="button"
              onClick={() => void handleResendVerify()}
              className="font-semibold underline hover:text-white"
            >
              {t.auth.resendVerify}
            </button>
          </div>
        )}

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-20 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/65" onClick={() => setMobileOpen(false)} />
          <div className="relative w-72 max-w-[82vw] bg-[#111522] border-r border-white/10 h-full flex flex-col z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-white/8">
              <BrandMark size="sm" />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label={c.nav.closeMenu}
                className="p-2 text-[#9299AD] hover:text-[#F4F5FA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                        isActive ? 'bg-[#7657FF] text-white' : 'text-[#9299AD] hover:text-[#F4F5FA]'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
              {isAdmin && (
                <NavLink
                  to="/admin"
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      isActive ? 'bg-[#7657FF] text-white' : 'text-[#9299AD]'
                    }`
                  }
                >
                  <Shield className="w-4 h-4" />
                  <span>{t.nav.admin}</span>
                </NavLink>
              )}
            </nav>
            <div className="p-4 border-t border-white/8 flex items-center justify-between">
              <Link
                to="/"
                onClick={() => setMobileOpen(false)}
                className="inline-flex items-center gap-1.5 text-xs text-[#9299AD] hover:text-[#F4F5FA]"
              >
                <Home className="w-3.5 h-3.5" />
                {t.nav.home}
              </Link>
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void handleLogout();
                  }}
                  className="text-xs font-semibold text-[#FF8A9B]"
                >
                  {t.nav.signOut}
                </button>
              ) : (
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="text-xs font-semibold text-[#7657FF]"
                >
                  {t.nav.signIn}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compact mobile bottom navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 h-14 bg-[#111522]/95 border-t border-white/10 grid grid-cols-5 z-30"
        aria-label={language === 'uz' ? 'Mobil navigatsiya' : language === 'ru' ? 'Мобильная навигация' : 'Mobile navigation'}
      >
        {[
          { to: '/lobby', label: t.nav.lobby, icon: LayoutGrid },
          { to: '/matchmaking', label: t.nav.play, icon: Swords },
          { to: '/play/ai', label: t.nav.ai, icon: Cpu },
          { to: '/puzzles', label: t.nav.puzzles, icon: Puzzle },
          { to: user ? '/profile' : '/login', label: user ? t.nav.profile : t.nav.signIn, icon: Users },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  isActive ? 'text-[#7657FF]' : 'text-[#9299AD]'
                }`
              }
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
