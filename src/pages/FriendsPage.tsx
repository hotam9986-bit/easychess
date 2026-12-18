import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  UserPlus,
  Check,
  X,
  Swords,
  UserMinus,
  Ban,
  Users,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { PlayerAvatar } from '../components/PlayerAvatar';
import type { Language, PlayerProfile, RoomDetail } from '../../shared/types';
import {
  blockPlayer,
  fetchFriendsAndRequests,
  removeFriend,
  respondFriendRequest,
  searchPlayers,
  sendFriendRequest,
  sendGameInviteNotification,
  unblockPlayer,
} from '../services/firestoreService';
import { useAuthStore } from '../stores/useAuthStore';
import { useRealtimeStore, emitSocketAck } from '../stores/useRealtimeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useToastStore } from '../stores/useToastStore';
import { useT } from '../i18n/translations';
import { fmt, tCategory, useUiCopy } from '../i18n/uiCopy';

interface FriendRequestRow {
  id: string;
  fromUid?: string;
  fromUsername?: string;
  toUid?: string;
  toUsername?: string;
}

const FR_EXTRA: Record<
  Language,
  {
    verifyEmail: string;
    reqTitle: string;
    reqBody: string;
    reqSentTo: string;
    reqFailed: string;
    accTitle: string;
    accBody: string;
    friendAdded: string;
    connectFirst: string;
    challengeFailed: string;
    inviteTitle: string;
    inviteBody: string;
    inviteSentTo: string;
    removed: string;
    blocked: string;
    unblocked: string;
    signInDesc: string;
    subtitle: string;
    searchPlaceholder: string;
    searching: string;
    searchResults: string;
    noPublicMatch: string;
    blockedTab: string;
    noFriendsHint: string;
    removeAria: string;
    blockAria: string;
    incomingCount: string;
    noIncoming: string;
    sentCount: string;
    noOutgoing: string;
    awaiting: string;
    noBlocked: string;
    unblock: string;
  }
> = {
  en: {
    verifyEmail: 'Verify your email to add friends',
    reqTitle: 'Friend request',
    reqBody: '{name} sent you a friend request.',
    reqSentTo: 'Request sent to {name}',
    reqFailed: 'Could not send request',
    accTitle: 'Friend request accepted',
    accBody: '{name} accepted your friend request.',
    friendAdded: 'Friend added',
    connectFirst: 'Connect to the game server first',
    challengeFailed: 'Could not create challenge room',
    inviteTitle: 'Match invitation',
    inviteBody: '{name} invited you to room {code} (5+0).',
    inviteSentTo: 'Invite sent to {name}',
    removed: 'Removed {name}',
    blocked: 'Blocked {name}',
    unblocked: 'Player unblocked',
    signInDesc: 'Sign in to add friends, see who is online, and send instant match invitations.',
    subtitle: 'Find players by username or player ID, manage requests, and launch private challenges.',
    searchPlaceholder: 'Search by username or EC-XXXXXX...',
    searching: 'Searching...',
    searchResults: 'Search results',
    noPublicMatch: 'No public players matched that query.',
    blockedTab: 'Blocked ({n})',
    noFriendsHint: 'No friends added yet. Use the search bar above to connect with players.',
    removeAria: 'Remove {name}',
    blockAria: 'Block {name}',
    incomingCount: 'Incoming ({n})',
    noIncoming: 'No pending incoming requests.',
    sentCount: 'Sent ({n})',
    noOutgoing: 'No outgoing requests.',
    awaiting: 'Awaiting response',
    noBlocked: 'No blocked players.',
    unblock: 'Unblock',
  },
  uz: {
    verifyEmail: "Do'st qo'shish uchun elektron pochtangizni tasdiqlang",
    reqTitle: "Do'stlik so'rovi",
    reqBody: "{name} sizga do'stlik so'rovi yubordi.",
    reqSentTo: "{name} ga so'rov yuborildi",
    reqFailed: "So'rovni yuborib bo'lmadi",
    accTitle: "Do'stlik so'rovi qabul qilindi",
    accBody: "{name} do'stlik so'rovingizni qabul qildi.",
    friendAdded: "Do'st qo'shildi",
    connectFirst: "Avval o'yin serveriga ulaning",
    challengeFailed: "Taklif xonasini yaratib bo'lmadi",
    inviteTitle: "O'yinga taklif",
    inviteBody: "{name} sizni {code} xonasiga (5+0) taklif qildi.",
    inviteSentTo: '{name} ga taklif yuborildi',
    removed: "{name} do'stlardan o'chirildi",
    blocked: '{name} bloklandi',
    unblocked: "O'yinchi blokdan chiqarildi",
    signInDesc: "Do'stlar qo'shish, kim onlaynligini ko'rish va tezkor taklif yuborish uchun tizimga kiring.",
    subtitle: "Foydalanuvchi nomi yoki ID bo'yicha o'yinchi toping, so'rovlarni boshqaring va taklif yuboring.",
    searchPlaceholder: "Foydalanuvchi nomi yoki EC-XXXXXX bo'yicha qidiring...",
    searching: 'Qidirilmoqda...',
    searchResults: 'Qidiruv natijalari',
    noPublicMatch: "So'rovga mos ochiq o'yinchilar topilmadi.",
    blockedTab: 'Bloklangan ({n})',
    noFriendsHint: "Hali do'stlar qo'shilmagan. O'yinchilarni topish uchun yuqoridagi qidiruvdan foydalaning.",
    removeAria: "{name} ni olib tashlash",
    blockAria: '{name} ni bloklash',
    incomingCount: 'Kiruvchi ({n})',
    noIncoming: "Kutilayotgan kiruvchi so'rovlar yo'q.",
    sentCount: 'Yuborilgan ({n})',
    noOutgoing: "Yuborilgan so'rovlar yo'q.",
    awaiting: 'Javob kutilmoqda',
    noBlocked: "Bloklangan o'yinchilar yo'q.",
    unblock: 'Blokdan chiqarish',
  },
  ru: {
    verifyEmail: 'Подтвердите email, чтобы добавлять друзей',
    reqTitle: 'Запрос в друзья',
    reqBody: '{name} отправил(а) вам запрос в друзья.',
    reqSentTo: 'Запрос отправлен: {name}',
    reqFailed: 'Не удалось отправить запрос',
    accTitle: 'Запрос в друзья принят',
    accBody: '{name} принял(а) ваш запрос в друзья.',
    friendAdded: 'Друг добавлен',
    connectFirst: 'Сначала подключитесь к игровому серверу',
    challengeFailed: 'Не удалось создать комнату вызова',
    inviteTitle: 'Приглашение на партию',
    inviteBody: '{name} приглашает вас в комнату {code} (5+0).',
    inviteSentTo: 'Приглашение отправлено: {name}',
    removed: '{name} удалён(а) из друзей',
    blocked: '{name} заблокирован(а)',
    unblocked: 'Игрок разблокирован',
    signInDesc: 'Войдите, чтобы добавлять друзей, видеть кто в сети и отправлять приглашения на партию.',
    subtitle: 'Находите игроков по имени или ID, управляйте заявками и отправляйте приватные вызовы.',
    searchPlaceholder: 'Поиск по имени или EC-XXXXXX...',
    searching: 'Поиск...',
    searchResults: 'Результаты поиска',
    noPublicMatch: 'Подходящие публичные игроки не найдены.',
    blockedTab: 'Заблокированы ({n})',
    noFriendsHint: 'Друзей пока нет. Используйте поиск выше, чтобы найти игроков.',
    removeAria: 'Удалить {name}',
    blockAria: 'Заблокировать {name}',
    incomingCount: 'Входящие ({n})',
    noIncoming: 'Нет входящих заявок.',
    sentCount: 'Отправленные ({n})',
    noOutgoing: 'Нет исходящих заявок.',
    awaiting: 'Ожидает ответа',
    noBlocked: 'Нет заблокированных игроков.',
    unblock: 'Разблокировать',
  },
};

export function FriendsPage() {
  const navigate = useNavigate();
  const { user, profile } = useAuthStore();
  const { socket, onlineUids } = useRealtimeStore();
  const language = useSettingsStore((s) => s.language);
  const t = useT();
  const u = useUiCopy();
  const ex = FR_EXTRA[language] ?? FR_EXTRA.en;
  const pushToast = useToastStore((s) => s.push);

  const [tab, setTab] = useState<'friends' | 'requests' | 'blocked'>('friends');
  const [friends, setFriends] = useState<PlayerProfile[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestRow[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestRow[]>([]);
  const [blocks, setBlocks] = useState<{ blockedUid: string; blockedUsername: string }[]>([]);
  const [loading, setLoading] = useState(true);

  const [queryText, setQueryText] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<PlayerProfile[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const data = await fetchFriendsAndRequests(user.uid);
    setFriends(data.friends);
    setIncoming(data.incoming as FriendRequestRow[]);
    setOutgoing(data.outgoing as FriendRequestRow[]);
    setBlocks(data.blocks);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (queryText.trim().length < 2) return;
    setSearching(true);
    setHasSearched(true);
    try {
      const found = await searchPlayers(queryText, user?.uid);
      setResults(found);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async (target: PlayerProfile) => {
    if (!profile || !user?.emailVerified) {
      pushToast({ title: ex.verifyEmail, tone: 'warning' });
      return;
    }
    try {
      await sendFriendRequest(profile, target);
      if (socket?.connected) {
        socket.emit('notification:ping', {
          targetUid: target.uid,
          title: ex.reqTitle,
          body: fmt(ex.reqBody, { name: profile.username }),
          link: '/friends',
        });
      }
      pushToast({ title: fmt(ex.reqSentTo, { name: target.username }), tone: 'success' });
      await load();
    } catch {
      pushToast({ title: ex.reqFailed, tone: 'error' });
    }
  };

  const handleRespond = async (req: FriendRequestRow, accept: boolean) => {
    if (!profile || !req.fromUid) return;
    try {
      await respondFriendRequest(req.id, req.fromUid, profile.uid, profile.username, accept);
      if (accept && socket?.connected) {
        socket.emit('notification:ping', {
          targetUid: req.fromUid,
          title: ex.accTitle,
          body: fmt(ex.accBody, { name: profile.username }),
          link: '/friends',
        });
      }
      pushToast({ title: accept ? ex.friendAdded : u.friends.requestDeclined, tone: 'info' });
      await load();
    } catch {
      pushToast({ title: u.friends.actionFailed, tone: 'error' });
    }
  };

  const handleChallenge = async (friend: PlayerProfile) => {
    if (!profile || !socket?.connected) {
      pushToast({ title: ex.connectFirst, tone: 'warning' });
      return;
    }
    const res = await emitSocketAck<{ room?: RoomDetail }>(socket, 'room:create', {
      name: `${profile.username} ${u.common.vs} ${friend.username}`,
      timeControlId: '5+0',
      colorPreference: 'random',
      isPrivate: true,
      allowSpectators: true,
      allowChat: true,
      friendsOnly: false,
      maxPlayers: 4,
    });
    if (!res.ok || !res.room) {
      pushToast({ title: res.error ?? ex.challengeFailed, tone: 'error' });
      return;
    }
    await sendGameInviteNotification(profile, friend.uid, res.room.code);
    socket.emit('notification:ping', {
      targetUid: friend.uid,
      title: ex.inviteTitle,
      body: fmt(ex.inviteBody, { name: profile.username, code: res.room.code }),
      link: `/room/${res.room.code}`,
    });
    pushToast({ title: fmt(ex.inviteSentTo, { name: friend.username }), tone: 'success' });
    navigate(`/room/${res.room.code}`);
  };

  const handleRemove = async (friend: PlayerProfile) => {
    if (!user) return;
    await removeFriend(user.uid, friend.uid);
    pushToast({ title: fmt(ex.removed, { name: friend.username }), tone: 'info' });
    await load();
  };

  const handleBlock = async (target: { uid: string; username: string }) => {
    if (!user) return;
    await blockPlayer(user.uid, target);
    pushToast({ title: fmt(ex.blocked, { name: target.username }), tone: 'info' });
    await load();
  };

  const handleUnblock = async (blockedUid: string) => {
    if (!user) return;
    await unblockPlayer(user.uid, blockedUid);
    pushToast({ title: ex.unblocked, tone: 'info' });
    await load();
  };

  if (!user) {
    return (
      <AppLayout>
        <div className="max-w-md mx-auto mt-16 bg-[#171C2B] border border-white/10 rounded-2xl p-8 text-center space-y-4">
          <Users className="w-8 h-8 text-[#9299AD] mx-auto" />
          <h1 className="text-xl font-bold text-[#F4F5FA]">{u.friends.title}</h1>
          <p className="text-sm text-[#9299AD]">{ex.signInDesc}</p>
          <div className="flex justify-center gap-3">
            <Link
              to="/login"
              className="px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white"
            >
              {t.nav.signIn}
            </Link>
            <Link
              to="/register"
              className="px-4 py-2 rounded-lg bg-[#111522] border border-white/10 text-sm font-semibold text-[#F4F5FA]"
            >
              {t.nav.register}
            </Link>
          </div>
        </div>
      </AppLayout>
    );
  }

  const onlineSet = new Set(onlineUids);
  const friendUids = new Set(friends.map((f) => f.uid));
  const pendingOutUids = new Set(outgoing.map((r) => r.toUid));

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F4F5FA]">{u.friends.title}</h1>
          <p className="text-sm text-[#9299AD] mt-1">{ex.subtitle}</p>
        </div>

        {/* Search */}
        <form onSubmit={(e) => void handleSearch(e)} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#9299AD] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={ex.searchPlaceholder}
              className="w-full bg-[#171C2B] border border-white/10 rounded-xl pl-9 pr-3 py-2.5 text-sm text-[#F4F5FA] placeholder:text-[#9299AD]"
            />
          </div>
          <button
            type="submit"
            disabled={searching || queryText.trim().length < 2}
            className="px-5 py-2.5 rounded-xl bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white disabled:opacity-50"
          >
            {searching ? ex.searching : u.friends.searchBtn}
          </button>
        </form>

        {hasSearched && (
          <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-4 space-y-2">
            <p className="text-xs font-semibold text-[#9299AD]">{ex.searchResults}</p>
            {results.length === 0 ? (
              <p className="text-xs text-[#9299AD] py-3">{ex.noPublicMatch}</p>
            ) : (
              <div className="divide-y divide-white/6">
                {results.map((p) => {
                  const isFriend = friendUids.has(p.uid);
                  const isPending = pendingOutUids.has(p.uid);
                  return (
                    <div key={p.uid} className="py-2.5 flex items-center justify-between gap-3">
                      <Link to={`/profile/${p.uid}`} className="flex items-center gap-3 min-w-0">
                        <PlayerAvatar avatar={p.avatar} username={p.username} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#F4F5FA] truncate">{p.username}</p>
                          <p className="text-xs font-mono text-[#9299AD]">
                            {p.playerId} · {p.ratings.blitz} {tCategory(language, 'blitz')}
                          </p>
                        </div>
                      </Link>
                      {isFriend ? (
                        <span className="text-xs text-[#27D980] font-semibold">
                          {u.profile.friendsBadge}
                        </span>
                      ) : isPending ? (
                        <span className="text-xs text-[#9299AD]">{u.friends.pending}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleSendRequest(p)}
                          className="px-3 py-1.5 rounded-lg bg-[#111522] border border-white/10 hover:border-[#7657FF] text-xs font-semibold text-[#F4F5FA] inline-flex items-center gap-1.5"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          {u.friends.addFriend}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tabs */}
        <div className="flex items-center gap-1 bg-[#111522] p-1 rounded-xl border border-white/8 w-fit">
          {(
            [
              { id: 'friends', label: fmt(u.friends.friendsTab, { n: friends.length }) },
              {
                id: 'requests',
                label: fmt(u.friends.requestsTab, { n: incoming.length + outgoing.length }),
              },
              { id: 'blocked', label: fmt(ex.blockedTab, { n: blocks.length }) },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.id ? 'bg-[#7657FF] text-white' : 'text-[#9299AD] hover:text-[#F4F5FA]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5">
          {loading ? (
            <div className="h-32 animate-pulse bg-[#111522] rounded-xl" />
          ) : tab === 'friends' ? (
            friends.length === 0 ? (
              <p className="text-sm text-[#9299AD] text-center py-8">{ex.noFriendsHint}</p>
            ) : (
              <div className="divide-y divide-white/6">
                {friends.map((f) => (
                  <div key={f.uid} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <Link to={`/profile/${f.uid}`} className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar
                        avatar={f.avatar}
                        username={f.username}
                        size="md"
                        online={onlineSet.has(f.uid)}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F4F5FA] truncate">{f.username}</p>
                        <p className="text-xs text-[#9299AD]">
                          {onlineSet.has(f.uid) ? u.common.online : u.common.offline} ·{' '}
                          <span className="font-mono">
                            {f.ratings.blitz} {tCategory(language, 'blitz')}
                          </span>
                        </p>
                      </div>
                    </Link>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleChallenge(f)}
                        className="px-3 py-1.5 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white inline-flex items-center gap-1.5"
                      >
                        <Swords className="w-3.5 h-3.5" />
                        {u.friends.challenge}
                      </button>
                      <button
                        type="button"
                        aria-label={fmt(ex.removeAria, { name: f.username })}
                        onClick={() => void handleRemove(f)}
                        className="p-2 rounded-lg text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/6"
                      >
                        <UserMinus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={fmt(ex.blockAria, { name: f.username })}
                        onClick={() => void handleBlock({ uid: f.uid, username: f.username })}
                        className="p-2 rounded-lg text-[#9299AD] hover:text-[#FF526B] hover:bg-white/6"
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : tab === 'requests' ? (
            <div className="space-y-6">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9299AD] mb-2">
                  {fmt(ex.incomingCount, { n: incoming.length })}
                </h2>
                {incoming.length === 0 ? (
                  <p className="text-xs text-[#9299AD] py-3">{ex.noIncoming}</p>
                ) : (
                  <div className="divide-y divide-white/6">
                    {incoming.map((r) => (
                      <div key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                        <span className="text-sm font-semibold text-[#F4F5FA]">{r.fromUsername}</span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleRespond(r, true)}
                            className="px-3 py-1.5 rounded-lg bg-[#27D980] text-[#090B12] text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" /> {u.friends.accept}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRespond(r, false)}
                            className="px-3 py-1.5 rounded-lg bg-[#111522] text-[#F4F5FA] text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <X className="w-3.5 h-3.5" /> {u.friends.decline}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9299AD] mb-2">
                  {fmt(ex.sentCount, { n: outgoing.length })}
                </h2>
                {outgoing.length === 0 ? (
                  <p className="text-xs text-[#9299AD] py-3">{ex.noOutgoing}</p>
                ) : (
                  <div className="divide-y divide-white/6">
                    {outgoing.map((r) => (
                      <div key={r.id} className="py-2.5 flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#F4F5FA]">{r.toUsername}</span>
                        <span className="text-[#9299AD]">{ex.awaiting}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : blocks.length === 0 ? (
            <p className="text-sm text-[#9299AD] text-center py-8">{ex.noBlocked}</p>
          ) : (
            <div className="divide-y divide-white/6">
              {blocks.map((b) => (
                <div key={b.blockedUid} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="font-semibold text-[#F4F5FA]">{b.blockedUsername}</span>
                  <button
                    type="button"
                    onClick={() => void handleUnblock(b.blockedUid)}
                    className="px-3 py-1.5 rounded-lg bg-[#111522] border border-white/10 text-xs font-semibold text-[#F4F5FA]"
                  >
                    {ex.unblock}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
