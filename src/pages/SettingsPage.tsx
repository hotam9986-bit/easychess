import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  User,
  IdCard,
  EyeOff,
  Lock,
  Palette,
  Globe,
  Volume2,
  Grid,
  Bell,
  Accessibility,
  Moon,
  Sun,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { ChessBoard } from '../components/ChessBoard';
import { BOARD_THEMES, PIECE_SETS } from '../../shared/constants';
import type { BoardThemeId, Language, PieceSetId } from '../../shared/types';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useToastStore } from '../stores/useToastStore';
import { updatePrivacySettings } from '../services/firestoreService';
import { requestPasswordReset, sendVerification } from '../lib/firebase';
import { playChessSound } from '../chess/sound';
import { useT } from '../i18n/translations';
import { tBoardTheme, tPieceSet, useUiCopy } from '../i18n/uiCopy';

const PREVIEW_FEN = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';

type CategoryId =
  | 'chessboard'
  | 'language'
  | 'sound'
  | 'appearance'
  | 'notifications'
  | 'accessibility'
  | 'privacy'
  | 'account'
  | 'profile'
  | 'security';

export function SettingsPage() {
  const t = useT();
  const c = useUiCopy();
  const settings = useSettingsStore();
  const lang = settings.language;
  const { user, profile, privateInfo, setPrivateInfo } = useAuthStore();
  const pushToast = useToastStore((s) => s.push);

  const [active, setActive] = useState<CategoryId>('chessboard');
  const [allowFriendRequests, setAllowFriendRequests] = useState(true);
  const [allowMessages, setAllowMessages] = useState(true);
  const [showOnlineStatus, setShowOnlineStatus] = useState(true);
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  const categories: { id: CategoryId; label: string; icon: typeof Grid }[] = [
    { id: 'chessboard', label: c.settings.tabs.chessboard, icon: Grid },
    { id: 'language', label: c.settings.tabs.language, icon: Globe },
    { id: 'sound', label: c.settings.tabs.sound, icon: Volume2 },
    { id: 'appearance', label: c.settings.tabs.appearance, icon: Palette },
    { id: 'notifications', label: c.settings.tabs.notifications, icon: Bell },
    { id: 'accessibility', label: c.settings.tabs.accessibility, icon: Accessibility },
    { id: 'privacy', label: c.settings.tabs.privacy, icon: EyeOff },
    { id: 'account', label: c.settings.tabs.account, icon: User },
    { id: 'profile', label: c.settings.tabs.profile, icon: IdCard },
    { id: 'security', label: c.settings.tabs.security, icon: Lock },
  ];

  useEffect(() => {
    if (privateInfo) {
      setAllowFriendRequests(privateInfo.allowFriendRequests);
      setAllowMessages(privateInfo.allowMessages);
      setShowOnlineStatus(privateInfo.showOnlineStatus);
    }
  }, [privateInfo]);

  const handleSavePrivacy = async () => {
    if (!user || !privateInfo) return;
    setSavingPrivacy(true);
    try {
      const updates = { allowFriendRequests, allowMessages, showOnlineStatus };
      await updatePrivacySettings(user.uid, updates);
      setPrivateInfo({ ...privateInfo, ...updates });
      pushToast({ title: c.settings.privacy.saved, tone: 'success' });
    } catch {
      pushToast({ title: c.settings.saveFailed, tone: 'error' });
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleResetPassword = async () => {
    if (!user?.email) return;
    try {
      await requestPasswordReset(user.email);
      pushToast({ title: c.settings.security.resetSent, tone: 'success' });
    } catch {
      pushToast({ title: c.settings.saveFailed, tone: 'error' });
    }
  };

  const handleResendVerify = async () => {
    try {
      await sendVerification();
      pushToast({ title: c.settings.account.verificationSent, tone: 'success' });
    } catch {
      pushToast({ title: c.settings.saveFailed, tone: 'error' });
    }
  };

  const soundLabels: Record<'move' | 'capture' | 'check' | 'win', string> =
    lang === 'uz'
      ? { move: 'Yurish', capture: 'Yutish', check: 'Shoh', win: "G'alaba" }
      : lang === 'ru'
      ? { move: 'Ход', capture: 'Взятие', check: 'Шах', win: 'Победа' }
      : { move: 'Move', capture: 'Capture', check: 'Check', win: 'Win' };

  const inputMethodLabel =
    lang === 'uz' ? 'Yurish kiritish usuli' : lang === 'ru' ? 'Способ ввода хода' : 'Move input method';
  const inputOptions =
    lang === 'uz'
      ? { both: 'Bosish yoki sudrash', click: 'Faqat bosish', drag: 'Faqat sudrash' }
      : lang === 'ru'
      ? { both: 'Клик или перетаскивание', click: 'Только клик', drag: 'Только перетаскивание' }
      : { both: 'Click or drag', click: 'Click only', drag: 'Drag only' };

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F4F5FA]">{t.settings.title}</h1>
          <p className="text-sm text-[#9299AD] mt-1">{t.settings.subtitle}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] gap-6 items-start">
          {/* Category nav */}
          <nav
            aria-label={t.settings.title}
            className="bg-[#111522] border border-white/8 rounded-2xl p-2 flex md:flex-col gap-1 overflow-x-auto"
          >
            {categories.map((cat) => {
              const Icon = cat.icon;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`settings-tab-${cat.id}`}
                  onClick={() => setActive(cat.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    active === cat.id
                      ? 'bg-[#7657FF] text-white'
                      : 'text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Detail panel */}
          <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-6 space-y-6">
            {active === 'chessboard' && (
              <div className="space-y-6">
                <h2 className="text-lg font-bold text-[#F4F5FA]">{c.settings.chessboard.title}</h2>
                <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] gap-6 items-start">
                  <div className="w-full max-w-[220px]">
                    <ChessBoard
                      fen={PREVIEW_FEN}
                      interactive={false}
                      themeId={settings.boardTheme}
                      pieceSet={settings.pieceSet}
                      showCoordinates={settings.showCoordinates}
                      highContrast={settings.highContrast}
                      lastMove={{ from: 'f1', to: 'c4' }}
                    />
                  </div>
                  <div className="space-y-5">
                    <div>
                      <p className="text-xs font-semibold text-[#9299AD] mb-2">
                        {c.settings.chessboard.boardTheme}
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
                          const th = BOARD_THEMES[id];
                          const loc = tBoardTheme(lang, id, th.name);
                          const isSelected = settings.boardTheme === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => settings.setBoardTheme(id)}
                              className={`flex items-center gap-2.5 p-2 rounded-lg border text-xs font-medium ${
                                isSelected
                                  ? 'border-[#7657FF] bg-[#7657FF]/15 text-[#F4F5FA]'
                                  : 'border-white/8 bg-[#111522] text-[#9299AD] hover:text-[#F4F5FA]'
                              }`}
                            >
                              <span className="grid grid-cols-2 w-5 h-5 rounded overflow-hidden shrink-0">
                                <span style={{ backgroundColor: th.light }} />
                                <span style={{ backgroundColor: th.dark }} />
                                <span style={{ backgroundColor: th.dark }} />
                                <span style={{ backgroundColor: th.light }} />
                              </span>
                              <span className="truncate">{loc.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-[#9299AD] mb-2">
                        {c.settings.chessboard.pieceSet}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {PIECE_SETS.map((ps) => {
                          const loc = tPieceSet(lang, ps.id, ps.name, ps.description);
                          return (
                            <button
                              key={ps.id}
                              type="button"
                              onClick={() => settings.setPieceSet(ps.id as PieceSetId)}
                              className={`text-left p-2.5 rounded-lg border text-xs ${
                                settings.pieceSet === ps.id
                                  ? 'border-[#7657FF] bg-[#7657FF]/15 text-[#F4F5FA]'
                                  : 'border-white/8 bg-[#111522] text-[#9299AD]'
                              }`}
                            >
                              <p className="font-semibold text-[#F4F5FA]">{loc.name}</p>
                              <p className="text-[11px] text-[#9299AD] mt-0.5">{loc.desc}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 pt-4 border-t border-white/8 text-sm">
                  <label className="flex items-center justify-between gap-4">
                    <span>{c.settings.chessboard.showCoordinates}</span>
                    <input
                      type="checkbox"
                      checked={settings.showCoordinates}
                      onChange={(e) => settings.update({ showCoordinates: e.target.checked })}
                      className="accent-[#7657FF]"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4">
                    <span>{c.settings.chessboard.highlightLegalMoves}</span>
                    <input
                      type="checkbox"
                      checked={settings.showLegalMoves}
                      onChange={(e) => settings.update({ showLegalMoves: e.target.checked })}
                      className="accent-[#7657FF]"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4">
                    <span>{c.settings.chessboard.enablePremoves}</span>
                    <input
                      type="checkbox"
                      checked={settings.enablePremoves}
                      onChange={(e) => settings.update({ enablePremoves: e.target.checked })}
                      className="accent-[#7657FF]"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4">
                    <span>{c.settings.chessboard.confirmResign}</span>
                    <input
                      type="checkbox"
                      checked={settings.confirmResign}
                      onChange={(e) => settings.update({ confirmResign: e.target.checked })}
                      className="accent-[#7657FF]"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4">
                    <span>{inputMethodLabel}</span>
                    <select
                      value={settings.moveInput}
                      onChange={(e) =>
                        settings.update({ moveInput: e.target.value as 'both' | 'click' | 'drag' })
                      }
                      className="bg-[#111522] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-[#F4F5FA]"
                    >
                      <option value="both">{inputOptions.both}</option>
                      <option value="click">{inputOptions.click}</option>
                      <option value="drag">{inputOptions.drag}</option>
                    </select>
                  </label>
                </div>
              </div>
            )}

            {active === 'language' && (
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-[#F4F5FA]">{c.settings.language.title}</h2>
                <p className="text-xs text-[#9299AD]">{c.settings.language.desc}</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      { id: 'en', native: 'English', sub: 'EN' },
                      { id: 'uz', native: "O'zbekcha", sub: 'UZ' },
                      { id: 'ru', native: 'Русский', sub: 'RU' },
                    ] as { id: Language; native: string; sub: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => settings.setLanguage(item.id)}
                      className={`p-4 rounded-xl border text-left transition-colors ${
                        settings.language === item.id
                          ? 'bg-[#7657FF]/16 border-[#7657FF] text-[#F4F5FA]'
                          : 'bg-[#111522] border-white/8 text-[#9299AD] hover:text-[#F4F5FA]'
                      }`}
                    >
                      <p className="font-semibold text-sm text-[#F4F5FA]">{item.native}</p>
                      <p className="text-xs text-[#9299AD] mt-0.5 font-mono">{item.sub}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {active === 'sound' && (
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-[#F4F5FA]">{c.settings.sound.title}</h2>
                <p className="text-xs text-[#9299AD]">{c.settings.sound.desc}</p>
                <label className="flex items-center justify-between text-sm">
                  <span>{c.settings.sound.enableSound}</span>
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) => settings.update({ soundEnabled: e.target.checked })}
                    className="accent-[#7657FF]"
                  />
                </label>
                <div className="flex flex-wrap gap-2 pt-2">
                  {(['move', 'capture', 'check', 'win'] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => playChessSound(kind, true)}
                      className="px-3 py-1.5 rounded-lg bg-[#111522] border border-white/10 text-xs font-semibold text-[#F4F5FA] hover:border-white/25"
                    >
                      {soundLabels[kind]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {active === 'appearance' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-[#F4F5FA]">{t.settings.appearance}</h2>
                  <p className="text-xs text-[#9299AD] mt-1">{t.settings.appearanceDesc}</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => settings.setThemeMode('dark')}
                    className={`flex items-center gap-3 p-4 rounded-xl border text-left transition-colors ${
                      settings.themeMode === 'dark'
                        ? 'bg-[#7657FF]/16 border-[#7657FF] text-[#F4F5FA]'
                        : 'bg-[#111522] border-white/8 text-[#9299AD] hover:text-[#F4F5FA]'
                    }`}
                  >
                    <Moon className="w-5 h-5 text-[#7657FF] shrink-0" />
                    <div>
                      <p className="font-semibold text-sm text-[#F4F5FA]">{t.theme.dark}</p>
                      <p className="text-xs text-[#9299AD] mt-0.5">{c.settings.appearance.darkDesc}</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => settings.setThemeMode('light')}
                    className={`flex items-center gap-3 p-4 rounded-xl border text-left transition-colors ${
                      settings.themeMode === 'light'
                        ? 'bg-[#7657FF]/16 border-[#7657FF] text-[#F4F5FA]'
                        : 'bg-[#111522] border-white/8 text-[#9299AD] hover:text-[#F4F5FA]'
                    }`}
                  >
                    <Sun className="w-5 h-5 text-[#FFB547] shrink-0" />
                    <div>
                      <p className="font-semibold text-sm text-[#F4F5FA]">{t.theme.light}</p>
                      <p className="text-xs text-[#9299AD] mt-0.5">{c.settings.appearance.lightDesc}</p>
                    </div>
                  </button>
                </div>
                <label className="flex items-center justify-between text-sm pt-2 border-t border-white/8">
                  <span>{t.settings.animatePieces}</span>
                  <input
                    type="checkbox"
                    checked={settings.animatePieces}
                    onChange={(e) => settings.update({ animatePieces: e.target.checked })}
                    className="accent-[#7657FF]"
                  />
                </label>
              </div>
            )}

            {active === 'notifications' && (
              <div className="space-y-3 text-sm">
                <h2 className="text-lg font-bold text-[#F4F5FA] mb-2">{c.settings.notifications.title}</h2>
                {(
                  [
                    { key: 'notifyFriendRequests', label: c.settings.notifications.friendRequests },
                    { key: 'notifyGameInvites', label: c.settings.notifications.gameChallenges },
                    { key: 'notifyTournaments', label: c.settings.notifications.tournamentAlerts },
                    {
                      key: 'notifyAchievements',
                      label:
                        lang === 'uz'
                          ? 'Yutuqlar bildirishnomalari'
                          : lang === 'ru'
                          ? 'Уведомления о достижениях'
                          : 'Achievement unlocks',
                    },
                  ] as const
                ).map((item) => (
                  <label key={item.key} className="flex items-center justify-between gap-4">
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      checked={settings[item.key]}
                      onChange={(e) => settings.update({ [item.key]: e.target.checked })}
                      className="accent-[#7657FF]"
                    />
                  </label>
                ))}
              </div>
            )}

            {active === 'accessibility' && (
              <div className="space-y-3 text-sm">
                <h2 className="text-lg font-bold text-[#F4F5FA] mb-2">{c.settings.accessibility.title}</h2>
                <label className="flex items-center justify-between gap-4">
                  <span>{c.settings.accessibility.highContrast}</span>
                  <input
                    type="checkbox"
                    checked={settings.highContrast}
                    onChange={(e) => settings.update({ highContrast: e.target.checked })}
                    className="accent-[#7657FF]"
                  />
                </label>
                <label className="flex items-center justify-between gap-4">
                  <span>{c.settings.appearance.reducedMotion}</span>
                  <input
                    type="checkbox"
                    checked={settings.reducedMotion}
                    onChange={(e) => settings.update({ reducedMotion: e.target.checked })}
                    className="accent-[#7657FF]"
                  />
                </label>
              </div>
            )}

            {active === 'privacy' && (
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-[#F4F5FA]">{c.settings.privacy.title}</h2>
                {!user || !privateInfo ? (
                  <p className="text-xs text-[#9299AD]">{c.settings.account.notSignedIn}</p>
                ) : (
                  <div className="space-y-3 text-sm">
                    <label className="flex items-center justify-between gap-4">
                      <span>{c.settings.privacy.allowFriendRequests}</span>
                      <input
                        type="checkbox"
                        checked={allowFriendRequests}
                        onChange={(e) => setAllowFriendRequests(e.target.checked)}
                        className="accent-[#7657FF]"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-4">
                      <span>{c.settings.privacy.allowChat}</span>
                      <input
                        type="checkbox"
                        checked={allowMessages}
                        onChange={(e) => setAllowMessages(e.target.checked)}
                        className="accent-[#7657FF]"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-4">
                      <span>{c.settings.privacy.showOnlineStatus}</span>
                      <input
                        type="checkbox"
                        checked={showOnlineStatus}
                        onChange={(e) => setShowOnlineStatus(e.target.checked)}
                        className="accent-[#7657FF]"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={savingPrivacy}
                      onClick={() => void handleSavePrivacy()}
                      className="mt-2 px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {savingPrivacy ? c.common.saving : c.settings.privacy.saveBtn}
                    </button>
                  </div>
                )}
              </div>
            )}

            {active === 'account' && (
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-[#F4F5FA]">{c.settings.account.title}</h2>
                {!user ? (
                  <div className="space-y-3">
                    <p className="text-xs text-[#9299AD]">{c.settings.account.notSignedIn}</p>
                    <Link
                      to="/login"
                      className="inline-block px-4 py-2 rounded-lg bg-[#7657FF] text-xs font-semibold text-white"
                    >
                      {c.settings.account.signInBtn}
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-2 text-sm">
                    <p>
                      <span className="text-[#9299AD]">{c.settings.account.email}: </span>
                      <span className="font-mono text-xs">{user.email}</span>
                    </p>
                    <p>
                      <span className="text-[#9299AD]">{c.common.status}: </span>
                      <span className={user.emailVerified ? 'text-[#27D980]' : 'text-[#FFB547]'}>
                        {user.emailVerified
                          ? c.settings.account.verified
                          : c.settings.account.unverified}
                      </span>
                    </p>
                    {profile && (
                      <p>
                        <span className="text-[#9299AD]">{c.settings.account.userId}: </span>
                        <span className="font-mono text-xs">{profile.playerId}</span>
                      </p>
                    )}
                    {!user.emailVerified && (
                      <button
                        type="button"
                        onClick={() => void handleResendVerify()}
                        className="mt-2 px-4 py-2 rounded-lg bg-[#111522] border border-white/10 text-xs font-semibold text-[#F4F5FA]"
                      >
                        {c.settings.account.resendVerification}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {active === 'profile' && (
              <div className="space-y-3">
                <h2 className="text-lg font-bold text-[#F4F5FA]">{c.settings.profile.title}</h2>
                <p className="text-xs text-[#9299AD]">
                  {lang === 'uz'
                    ? "Avatar, foydalanuvchi nomi, mamlakat, tavsif va ochiqlik sozlamalarini profil sahifasidan o'zgartiring."
                    : lang === 'ru'
                    ? 'Измените аватар, имя пользователя, страну, описание и приватность на странице профиля.'
                    : 'Update your avatar, username, country, biography, and public visibility directly from your profile page.'}
                </p>
                <Link
                  to="/profile"
                  className="inline-block px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white"
                >
                  {c.profile.editProfile}
                </Link>
              </div>
            )}

            {active === 'security' && (
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-[#F4F5FA]">{c.settings.security.title}</h2>
                <p className="text-xs text-[#9299AD]">{c.settings.security.googleOnlyNote}</p>
                {user?.email ? (
                  <button
                    type="button"
                    onClick={() => void handleResetPassword()}
                    className="px-4 py-2 rounded-lg bg-[#111522] border border-white/10 hover:border-white/25 text-xs font-semibold text-[#F4F5FA]"
                  >
                    {c.settings.security.sendResetBtn}
                  </button>
                ) : (
                  <p className="text-xs text-[#9299AD]">{c.settings.account.notSignedIn}</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
