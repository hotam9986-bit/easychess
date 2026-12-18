import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Copy, Check, Play, LogOut, UserX, Lock, Send } from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { useAuthStore } from '../stores/useAuthStore';
import {
  emitSocketAck,
  getLocalizedSocketError,
  useRealtimeStore,
} from '../stores/useRealtimeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useToastStore } from '../stores/useToastStore';
import { useT } from '../i18n/translations';
import { fmt, tCategory, useUiCopy } from '../i18n/uiCopy';
import type { ChatMessageItem, Language, LiveGameState, RoomDetail } from '../../shared/types';

const RW_EXTRA: Record<
  Language,
  {
    removedToast: string;
    copyFailed: string;
    startFailed: string;
    kickFailed: string;
    msgBlocked: string;
    signInTitle: string;
    signInDesc: string;
    passwordRequired: string;
    enterPassword: string;
    roomPassword: string;
    unlockRoom: string;
    connectingCode: string;
    unavailable: string;
    privateRoom: string;
    publicRoom: string;
    linkCopied: string;
    copyInviteUrl: string;
    waitingPlayer: string;
    kickAria: string;
    leaveRoom: string;
    waitingOpponent: string;
    waitingHost: string;
    spectatorsCount: string;
    roomChat: string;
    chatDisabledRoom: string;
    sendMsgAria: string;
  }
> = {
  en: {
    removedToast: 'You were removed from the room',
    copyFailed: 'Copy failed',
    startFailed: 'Could not start match',
    kickFailed: 'Could not remove player',
    msgBlocked: 'Message blocked',
    signInTitle: 'Sign in to join room {code}',
    signInDesc: 'Multiplayer rooms require a signed-in account for authoritative turn handling and ratings.',
    passwordRequired: 'Password required',
    enterPassword: 'Enter the password for room {code}.',
    roomPassword: 'Room password',
    unlockRoom: 'Unlock Room',
    connectingCode: 'Connecting to room {code}...',
    unavailable: 'Room unavailable',
    privateRoom: 'Private room',
    publicRoom: 'Public room',
    linkCopied: 'Link Copied',
    copyInviteUrl: 'Copy Invite URL',
    waitingPlayer: 'Waiting for player...',
    kickAria: 'Kick {name}',
    leaveRoom: 'Leave Room',
    waitingOpponent: 'Waiting for opponent...',
    waitingHost: 'Waiting for host ({name}) to start the match.',
    spectatorsCount: 'Spectators ({n})',
    roomChat: 'Room chat',
    chatDisabledRoom: 'Chat is disabled in this room.',
    sendMsgAria: 'Send message',
  },
  uz: {
    removedToast: 'Siz xonadan chiqarildingiz',
    copyFailed: "Nusxalab bo'lmadi",
    startFailed: "O'yinni boshlab bo'lmadi",
    kickFailed: "O'yinchini chiqarib bo'lmadi",
    msgBlocked: 'Xabar bloklandi',
    signInTitle: "{code} xonasiga kirish uchun tizimga kiring",
    signInDesc: "Ko'p o'yinchili xonalar uchun aniq yurish va reyting hisobi sababli tizimga kirish talab qilinadi.",
    passwordRequired: 'Parol talab qilinadi',
    enterPassword: '{code} xonasi uchun parolni kiriting.',
    roomPassword: 'Xona paroli',
    unlockRoom: 'Xonani ochish',
    connectingCode: '{code} xonasiga ulanmoqda...',
    unavailable: 'Xona mavjud emas',
    privateRoom: 'Yopiq xona',
    publicRoom: 'Ochiq xona',
    linkCopied: 'Havola nusxalandi',
    copyInviteUrl: 'Taklif havolasini nusxalash',
    waitingPlayer: "O'yinchi kutilmoqda...",
    kickAria: '{name} ni chiqarish',
    leaveRoom: 'Xonadan chiqish',
    waitingOpponent: 'Raqib kutilmoqda...',
    waitingHost: "Mezbon ({name}) o'yinni boshlashini kuting.",
    spectatorsCount: 'Tomoshabinlar ({n})',
    roomChat: 'Xona chati',
    chatDisabledRoom: "Bu xonada chat o'chirilgan.",
    sendMsgAria: 'Xabar yuborish',
  },
  ru: {
    removedToast: 'Вы были исключены из комнаты',
    copyFailed: 'Не удалось скопировать',
    startFailed: 'Не удалось начать партию',
    kickFailed: 'Не удалось исключить игрока',
    msgBlocked: 'Сообщение заблокировано',
    signInTitle: 'Войдите, чтобы зайти в комнату {code}',
    signInDesc: 'Для многопользовательских комнат нужен аккаунт — для серверной проверки ходов и рейтинга.',
    passwordRequired: 'Требуется пароль',
    enterPassword: 'Введите пароль для комнаты {code}.',
    roomPassword: 'Пароль комнаты',
    unlockRoom: 'Открыть комнату',
    connectingCode: 'Подключение к комнате {code}...',
    unavailable: 'Комната недоступна',
    privateRoom: 'Приватная комната',
    publicRoom: 'Открытая комната',
    linkCopied: 'Ссылка скопирована',
    copyInviteUrl: 'Копировать ссылку',
    waitingPlayer: 'Ожидание игрока...',
    kickAria: 'Исключить {name}',
    leaveRoom: 'Покинуть комнату',
    waitingOpponent: 'Ожидание соперника...',
    waitingHost: 'Ожидаем, пока хост ({name}) начнёт партию.',
    spectatorsCount: 'Зрители ({n})',
    roomChat: 'Чат комнаты',
    chatDisabledRoom: 'Чат в этой комнате отключён.',
    sendMsgAria: 'Отправить сообщение',
  },
};

export function RoomWaitingPage() {
  const { code = '' } = useParams();
  const normalizedCode = code.trim().toUpperCase();
  const navigate = useNavigate();
  const { user, ready } = useAuthStore();
  const { socket, authenticated, authFailed } = useRealtimeStore();
  const language = useSettingsStore((s) => s.language);
  const t = useT();
  const u = useUiCopy();
  const ex = RW_EXTRA[language] ?? RW_EXTRA.en;
  const pushToast = useToastStore((s) => s.push);

  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState<'code' | 'url' | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [chatText, setChatText] = useState('');

  const attemptJoin = async (pwd = '') => {
    setLoading(true);
    setError('');
    const res = await emitSocketAck<{ room: RoomDetail }>(socket, 'room:join', {
      code: normalizedCode,
      password: pwd,
    });
    setLoading(false);
    if (!res.ok || !res.room) {
      if (res.error?.toLowerCase().includes('password')) {
        setNeedsPassword(true);
        setError(pwd ? res.error : '');
      } else {
        setError(res.error ?? u.rooms.joinFailed);
      }
      return;
    }
    setNeedsPassword(false);
    setRoom(res.room);
    if (res.room.status === 'playing' && res.room.gameId) {
      navigate(`/game/${res.room.gameId}`, { replace: true });
    }
  };

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      setLoading(false);
      return;
    }
    if (!authenticated || !socket) return;
    void attemptJoin(password);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user, authenticated, socket, normalizedCode]);

  useEffect(() => {
    if (!ready || !user || authenticated || room) return;
    if (authFailed) {
      setError(getLocalizedSocketError('auth'));
      setLoading(false);
      return;
    }
    const timer = setTimeout(() => {
      if (!useRealtimeStore.getState().authenticated) {
        setError(getLocalizedSocketError('disconnected'));
        setLoading(false);
      }
    }, 7000);
    return () => clearTimeout(timer);
  }, [ready, user, authenticated, authFailed, room]);

  useEffect(() => {
    if (!socket) return;
    const onUpdated = (p: { room: RoomDetail }) => {
      if (p.room.code === normalizedCode) setRoom(p.room);
    };
    const onJoined = (p: { room: RoomDetail }) => {
      if (p.room.code === normalizedCode) setRoom(p.room);
    };
    const onStart = (p: { game: LiveGameState }) => {
      if (p.game.roomCode === normalizedCode) {
        navigate(`/game/${p.game.id}`);
      }
    };
    const onKicked = (p: { code: string }) => {
      if (p.code === normalizedCode) {
        pushToast({ title: ex.removedToast, tone: 'warning' });
        navigate('/rooms');
      }
    };
    const onHistory = (p: { roomId: string; messages: ChatMessageItem[] }) => {
      if (p.roomId === `room:${normalizedCode}`) setMessages(p.messages);
    };
    const onChat = (p: { message: ChatMessageItem }) => {
      if (p.message.roomId === `room:${normalizedCode}`) {
        setMessages((prev) =>
          prev.some((m) => m.id === p.message.id) ? prev : [...prev, p.message]
        );
      }
    };

    socket.on('room:updated', onUpdated);
    socket.on('room:joined', onJoined);
    socket.on('game:start', onStart);
    socket.on('room:kicked', onKicked);
    socket.on('chat:history', onHistory);
    socket.on('chat:message', onChat);
    return () => {
      socket.off('room:updated', onUpdated);
      socket.off('room:joined', onJoined);
      socket.off('game:start', onStart);
      socket.off('room:kicked', onKicked);
      socket.off('chat:history', onHistory);
      socket.off('chat:message', onChat);
    };
  }, [socket, normalizedCode, navigate, pushToast, ex.removedToast]);

  const handleCopy = async (kind: 'code' | 'url') => {
    const value =
      kind === 'code'
        ? normalizedCode
        : `${window.location.origin}/room/${normalizedCode}`;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1800);
      pushToast({
        title: kind === 'code' ? u.rooms.codeCopied : u.rooms.inviteCopied,
        tone: 'success',
      });
    } catch {
      pushToast({ title: ex.copyFailed, tone: 'error' });
    }
  };

  const handleStart = async () => {
    const res = await emitSocketAck<{ game: LiveGameState }>(socket, 'room:start', {
      code: normalizedCode,
    });
    if (!res.ok) {
      pushToast({ title: res.error ?? ex.startFailed, tone: 'error' });
      return;
    }
    if (res.game) navigate(`/game/${res.game.id}`);
  };

  const handleKick = async (targetUid: string) => {
    const res = await emitSocketAck(socket, 'room:kick', { code: normalizedCode, targetUid });
    if (!res.ok) pushToast({ title: res.error ?? ex.kickFailed, tone: 'error' });
  };

  const handleLeave = async () => {
    await emitSocketAck(socket, 'room:leave', { code: normalizedCode });
    navigate('/rooms');
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    const res = await emitSocketAck(socket, 'chat:message', {
      roomId: `room:${normalizedCode}`,
      text: chatText.trim(),
    });
    if (res.ok) setChatText('');
    else pushToast({ title: res.error ?? ex.msgBlocked, tone: 'error' });
  };

  if (!user && ready) {
    return (
      <AppLayout>
        <div className="max-w-md mx-auto bg-[#171C2B] border border-white/10 rounded-xl p-8 text-center space-y-4">
          <h1 className="text-xl font-bold">{fmt(ex.signInTitle, { code: normalizedCode })}</h1>
          <p className="text-sm text-[#9299AD]">{ex.signInDesc}</p>
          <Link
            to="/login"
            className="inline-block px-5 py-2.5 rounded-lg bg-[#7657FF] text-sm font-semibold text-white"
          >
            {t.nav.signIn}
          </Link>
        </div>
      </AppLayout>
    );
  }

  if (needsPassword) {
    return (
      <AppLayout>
        <div className="max-w-md mx-auto bg-[#171C2B] border border-white/10 rounded-xl p-8 space-y-4">
          <div className="flex items-center gap-2 text-[#FFB547]">
            <Lock className="w-5 h-5" />
            <h1 className="text-lg font-bold text-[#F4F5FA]">{ex.passwordRequired}</h1>
          </div>
          <p className="text-sm text-[#9299AD]">{fmt(ex.enterPassword, { code: normalizedCode })}</p>
          {error && <p className="text-xs text-[#FF8A9B]">{error}</p>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void attemptJoin(password);
            }}
            className="space-y-3"
          >
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm"
              placeholder={ex.roomPassword}
              autoFocus
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-[#7657FF] text-sm font-semibold text-white"
            >
              {ex.unlockRoom}
            </button>
          </form>
        </div>
      </AppLayout>
    );
  }

  if (loading || (!room && !error)) {
    return (
      <AppLayout>
        <div className="max-w-3xl mx-auto bg-[#171C2B] border border-white/8 rounded-xl p-12 text-center text-sm text-[#9299AD]">
          {fmt(ex.connectingCode, { code: normalizedCode })}
        </div>
      </AppLayout>
    );
  }

  if (error || !room) {
    const handleRetry = async () => {
      setError('');
      setLoading(true);
      const st = useRealtimeStore.getState();
      if (user && (!st.connected || st.authFailed || !st.authenticated)) {
        const token = await user.getIdToken(true).catch(() => undefined);
        st.connect(
          {
            uid: user.uid,
            token,
            getToken: () => user.getIdToken(),
          },
          true
        );
      }
      await attemptJoin(password);
    };
    return (
      <AppLayout>
        <div className="max-w-md mx-auto bg-[#171C2B] border border-white/10 rounded-xl p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-[#F4F5FA]">{ex.unavailable}</h1>
          <p className="text-sm text-[#9299AD]">{error || u.rooms.roomExpired}</p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void handleRetry()}
              className="px-5 py-2.5 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white transition-colors"
            >
              {u.common.retry}
            </button>
            <Link
              to="/rooms"
              className="inline-block px-5 py-2.5 rounded-lg bg-[#111522] border border-white/12 hover:border-white/25 text-sm font-semibold text-[#F4F5FA] transition-colors"
            >
              {u.rooms.backToRooms}
            </Link>
          </div>
        </div>
      </AppLayout>
    );
  }

  const isHost = user?.uid === room.hostUid;
  const bothReady = Boolean(room.white && room.black);

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-[#171C2B] border border-white/8 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/8 pb-5">
              <div>
                <p className="text-xs text-[#9299AD]">
                  {room.isPrivate ? ex.privateRoom : ex.publicRoom} · {room.timeControl.label}{' '}
                  {tCategory(language, room.timeControl.category)}
                </p>
                <h1 className="text-2xl font-bold text-[#F4F5FA] mt-1">{room.name}</h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('code')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#111522] border border-white/12 text-sm font-mono font-bold text-[#F4F5FA]"
                >
                  {room.code}
                  {copied === 'code' ? <Check className="w-4 h-4 text-[#27D980]" /> : <Copy className="w-4 h-4 text-[#9299AD]" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy('url')}
                  className="px-3.5 py-2 rounded-lg bg-[#111522] border border-white/12 text-xs font-semibold text-[#28C5FF] hover:border-[#28C5FF]/50"
                >
                  {copied === 'url' ? ex.linkCopied : ex.copyInviteUrl}
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              {(
                [
                  { label: u.common.white, seat: room.white },
                  { label: u.common.black, seat: room.black },
                ] as const
              ).map((slot) => (
                <div
                  key={slot.label}
                  className="p-5 rounded-xl bg-[#111522] border border-white/8 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-xs text-[#9299AD] mb-2">{slot.label}</p>
                    {slot.seat ? (
                      <div className="flex items-center gap-3">
                        <PlayerAvatar
                          avatar={slot.seat.avatar}
                          username={slot.seat.username}
                          size="md"
                          online={slot.seat.connected}
                        />
                        <div>
                          <p className="text-sm font-bold text-[#F4F5FA]">
                            {slot.seat.username}
                            {slot.seat.uid === room.hostUid && (
                              <span className="text-xs font-normal text-[#7657FF] ml-1.5">
                                {u.rooms.host}
                              </span>
                            )}
                          </p>
                          <p className="text-xs font-mono text-[#9299AD] tabular-nums">
                            {slot.seat.rating}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-[#9299AD]">{ex.waitingPlayer}</p>
                    )}
                  </div>
                  {isHost && slot.seat && slot.seat.uid !== user?.uid && (
                    <button
                      type="button"
                      onClick={() => void handleKick(slot.seat!.uid)}
                      aria-label={fmt(ex.kickAria, { name: slot.seat.username })}
                      className="p-2 rounded-lg text-[#9299AD] hover:text-[#FF526B] hover:bg-white/5"
                    >
                      <UserX className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => void handleLeave()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm font-medium text-[#9299AD] hover:text-[#FF8A9B]"
              >
                <LogOut className="w-4 h-4" />
                {ex.leaveRoom}
              </button>

              {isHost ? (
                <button
                  type="button"
                  disabled={!bothReady}
                  onClick={() => void handleStart()}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] disabled:opacity-45 text-sm font-semibold text-white"
                >
                  <Play className="w-4 h-4" />
                  {bothReady ? u.ai.startMatch : ex.waitingOpponent}
                </button>
              ) : (
                <span className="text-xs text-[#9299AD]">
                  {fmt(ex.waitingHost, { name: room.hostUsername })}
                </span>
              )}
            </div>
          </div>

          {room.spectators.length > 0 && (
            <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
              <h2 className="text-xs font-semibold text-[#9299AD] mb-2">
                {fmt(ex.spectatorsCount, { n: room.spectators.length })}
              </h2>
              <p className="text-sm text-[#F4F5FA]">
                {room.spectators.map((s) => s.username).join(', ')}
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-[#171C2B] border border-white/8 rounded-xl flex flex-col h-[420px]">
          <div className="px-4 py-3 border-b border-white/8 text-xs font-semibold text-[#F4F5FA]">
            {ex.roomChat}
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5 text-xs">
            {!room.allowChat ? (
              <p className="text-[#9299AD]">{ex.chatDisabledRoom}</p>
            ) : messages.length === 0 ? (
              <p className="text-[#9299AD]">{u.game.noMessages}</p>
            ) : (
              messages.map((m) => (
                <div key={m.id}>
                  <span className="font-semibold text-[#28C5FF]">{m.username}: </span>
                  <span className="text-[#F4F5FA] break-words">{m.text}</span>
                </div>
              ))
            )}
          </div>
          {room.allowChat && (
            <form onSubmit={handleSendChat} className="p-3 border-t border-white/8 flex gap-2">
              <input
                type="text"
                maxLength={400}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder={u.game.chatPlaceholder}
                className="min-w-0 flex-1 px-3 py-2 rounded-lg bg-[#111522] border border-white/10 text-xs"
              />
              <button
                type="submit"
                aria-label={ex.sendMsgAria}
                className="p-2 rounded-lg bg-[#7657FF] text-white"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
