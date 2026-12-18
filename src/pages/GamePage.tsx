import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import {
  Flag,
  Handshake,
  RotateCcw,
  Volume2,
  VolumeX,
  Grid,
  Copy,
  Check,
  Send,
  Eye,
  Microscope,
  RefreshCw,
  ChevronFirst,
  ChevronLeft,
  ChevronRight,
  ChevronLast,
  MessageSquareOff,
  MessageSquare,
  AlertTriangle,
  Ban,
  WifiOff,
  Loader2,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { ChessBoard, type PremoveSpec } from '../components/ChessBoard';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { CapturedStrip } from '../components/CapturedStrip';
import { OpeningBadge } from '../components/OpeningBadge';
import { formatClock, getCapturedPieces } from '../../shared/chessLogic';
import { detectOpening } from '../../shared/openings';
import { ACHIEVEMENTS, QUICK_CHAT_MESSAGES } from '../../shared/constants';
import type {
  ChatMessageItem,
  LiveGameState,
  MoveRecord,
  PieceColor,
} from '../../shared/types';
import { useAuthStore } from '../stores/useAuthStore';
import { useRealtimeStore, emitSocketAck } from '../stores/useRealtimeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useToastStore } from '../stores/useToastStore';
import { playChessSound } from '../chess/sound';
import {
  blockPlayer,
  recordCompletedGame,
  submitReport,
} from '../services/firestoreService';
import { useT } from '../i18n/translations';
import { fmt, tAchievement, tCategory, tReason, useUiCopy } from '../i18n/uiCopy';

const START_FEN = new Chess().fen();

export function GamePage() {
  const { id: gameId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const t = useT();
  const c = useUiCopy();
  const { user, profile, setProfile } = useAuthStore();
  const { socket, connected } = useRealtimeStore();
  const settings = useSettingsStore();
  const lang = settings.language;
  const pushToast = useToastStore((s) => s.push);

  const [game, setGame] = useState<LiveGameState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<PieceColor>('w');
  const [orientationLocked, setOrientationLocked] = useState(false);
  const [viewPly, setViewPly] = useState<number>(0);

  // Smooth local clock interpolation
  const [displayWhiteMs, setDisplayWhiteMs] = useState(0);
  const [displayBlackMs, setDisplayBlackMs] = useState(0);
  const clockSyncRef = useRef<{
    whiteMs: number;
    blackMs: number;
    at: number;
    turn: PieceColor;
    running: boolean;
  }>({ whiteMs: 0, blackMs: 0, at: Date.now(), turn: 'w', running: false });

  // Side panel & chat
  const [tab, setTab] = useState<'moves' | 'chat'>('moves');
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatMuted, setChatMuted] = useState(false);
  const [blockedUids, setBlockedUids] = useState<Set<string>>(new Set());

  // Controls state
  const [confirmResign, setConfirmResign] = useState(false);
  const [rematchWaiting, setRematchWaiting] = useState(false);
  const [rematchOfferedBy, setRematchOfferedBy] = useState<string | null>(null);
  const [copiedPgn, setCopiedPgn] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('cheating');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [queuedPremove, setQueuedPremove] = useState<PremoveSpec | null>(null);

  const savedGameIdRef = useRef<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const queuedPremoveRef = useRef<PremoveSpec | null>(null);
  const handleMoveRef = useRef<
    (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => Promise<void>
  >(async () => {});

  const setPremoveSync = useCallback((next: PremoveSpec | null) => {
    queuedPremoveRef.current = next;
    setQueuedPremove(next);
  }, []);

  const myColor: PieceColor | null = useMemo(() => {
    if (!game || !user) return null;
    if (game.white.uid === user.uid) return 'w';
    if (game.black.uid === user.uid) return 'b';
    return null;
  }, [game, user]);

  const isSpectator = Boolean(game && !myColor);
  const opponent = useMemo(() => {
    if (!game || !myColor) return null;
    return myColor === 'w' ? game.black : game.white;
  }, [game, myColor]);

  const syncClocks = useCallback((whiteMs: number, blackMs: number, turn: PieceColor, running: boolean) => {
    clockSyncRef.current = { whiteMs, blackMs, at: Date.now(), turn, running };
    setDisplayWhiteMs(whiteMs);
    setDisplayBlackMs(blackMs);
  }, []);

  const persistFinishedGame = useCallback(
    async (finished: LiveGameState) => {
      if (savedGameIdRef.current === finished.id) return;
      if (!user?.emailVerified || !profile) return;
      const isWhite = finished.white.uid === profile.uid;
      const isBlack = finished.black.uid === profile.uid;
      if (!isWhite && !isBlack) return;
      if (!finished.winner || !finished.reason) return;
      savedGameIdRef.current = finished.id;

      const outcome: 'win' | 'loss' | 'draw' =
        finished.winner === 'draw'
          ? 'draw'
          : (finished.winner === 'white' && isWhite) || (finished.winner === 'black' && isBlack)
          ? 'win'
          : 'loss';

      const delta = isWhite ? finished.whiteRatingDelta : finished.blackRatingDelta;
      try {
        const { updatedProfile, newAchievements } = await recordCompletedGame(
          profile,
          {
            id: finished.id,
            mode: finished.mode === 'tournament' ? 'tournament' : 'multiplayer',
            category: finished.timeControl.category,
            timeControl: finished.timeControl.label,
            whiteUid: finished.white.uid,
            whiteUsername: finished.white.username,
            whiteRating: finished.white.rating,
            blackUid: finished.black.uid,
            blackUsername: finished.black.username,
            blackRating: finished.black.rating,
            winner: finished.winner,
            reason: finished.reason,
            status: 'finished',
            pgn: finished.pgn || '*',
            finalFen: finished.fen,
            moveCount: finished.ply,
            whiteRatingDelta: finished.whiteRatingDelta,
            blackRatingDelta: finished.blackRatingDelta,
            isPublic: profile.isPublic,
          },
          {
            playerDelta: delta,
            category: finished.timeControl.category,
            outcome,
            wonByCheckmate: outcome === 'win' && finished.reason === 'checkmate',
          }
        );
        setProfile(updatedProfile);
        if (newAchievements.length > 0 && useSettingsStore.getState().notifyAchievements) {
          const def = ACHIEVEMENTS.find((a) => a.id === newAchievements[0]);
          if (def) {
            const loc = tAchievement(useSettingsStore.getState().language, def.id, def.title, def.description);
            pushToast({ title: fmt(c.game.achievementUnlocked, { title: loc.title }), tone: 'success' });
          }
        }
      } catch {
        // Non-fatal
      }
    },
    [c.game.achievementUnlocked, profile, pushToast, setProfile, user]
  );

  // Load initial game state and attach Socket.IO listeners
  useEffect(() => {
    if (!gameId) {
      setError('Missing game identifier.');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setRematchWaiting(false);
    setRematchOfferedBy(null);
    setConfirmResign(false);
    setOrientationLocked(false);
    setPremoveSync(null);

    const applySnapshot = (snapshot: LiveGameState) => {
      if (cancelled) return;
      setGame(snapshot);
      setViewPly(snapshot.moves.length);
      syncClocks(
        snapshot.whiteMs,
        snapshot.blackMs,
        snapshot.turn,
        snapshot.clockRunning && snapshot.status === 'active'
      );
      if (snapshot.status === 'finished') {
        void persistFinishedGame(snapshot);
      }
      setLoading(false);
    };

    const load = async () => {
      if (socket && connected) {
        const res = await emitSocketAck<{ game?: LiveGameState }>(socket, 'game:state', { gameId });
        if (res.ok && res.game) {
          applySnapshot(res.game);
          return;
        }
        if (!cancelled) {
          setError(res.error ?? 'Game not found.');
          setLoading(false);
        }
        return;
      }

      // REST fallback while socket connects
      try {
        const r = await fetch(`/api/games/${encodeURIComponent(gameId)}`);
        if (!r.ok) {
          if (!cancelled) {
            setError('Game not found or no longer live.');
            setLoading(false);
          }
          return;
        }
        const data = (await r.json()) as { game?: LiveGameState };
        if (data.game) applySnapshot(data.game);
      } catch {
        if (!cancelled) {
          setError('Unable to reach game server.');
          setLoading(false);
        }
      }
    };

    void load();

    if (!socket) {
      return () => {
        cancelled = true;
      };
    }

    const onState = (payload: { game: LiveGameState }) => {
      if (payload.game?.id === gameId) applySnapshot(payload.game);
    };

    const onMoveConfirmed = (payload: {
      gameId: string;
      move: MoveRecord;
      fen: string;
      pgn: string;
      turn: PieceColor;
      ply: number;
      whiteMs: number;
      blackMs: number;
      clockRunning: boolean;
    }) => {
      if (payload.gameId !== gameId) return;
      setGame((prev) => {
        if (!prev) return prev;
        if (prev.moves.some((m) => m.ply === payload.move.ply)) return prev;
        const nextMoves = [...prev.moves, payload.move];
        return {
          ...prev,
          fen: payload.fen,
          pgn: payload.pgn,
          turn: payload.turn,
          ply: payload.ply,
          whiteMs: payload.whiteMs,
          blackMs: payload.blackMs,
          clockRunning: payload.clockRunning,
          drawOfferFrom: null,
          moves: nextMoves,
        };
      });
      setViewPly(payload.ply);
      syncClocks(payload.whiteMs, payload.blackMs, payload.turn, payload.clockRunning);
      const soundOn = useSettingsStore.getState().soundEnabled;
      if (payload.move.san.includes('+') || payload.move.san.includes('#')) {
        playChessSound('check', soundOn);
      } else if (payload.move.san.includes('O-O')) {
        playChessSound('castle', soundOn);
      } else if (payload.move.san.includes('x')) {
        playChessSound('capture', soundOn);
      } else {
        playChessSound('move', soundOn);
      }
    };

    const onClock = (payload: {
      gameId: string;
      whiteMs: number;
      blackMs: number;
      turn: PieceColor;
      clockRunning: boolean;
    }) => {
      if (payload.gameId !== gameId) return;
      syncClocks(payload.whiteMs, payload.blackMs, payload.turn, payload.clockRunning);
    };

    const onDrawOffer = (payload: { gameId: string; from: PieceColor; username: string }) => {
      if (payload.gameId !== gameId) return;
      setGame((prev) => (prev ? { ...prev, drawOfferFrom: payload.from } : prev));
      pushToast({ title: `${payload.username} — ${c.game.drawIncoming}`, tone: 'info' });
    };

    const onDrawResponse = (payload: { gameId: string; accepted: boolean }) => {
      if (payload.gameId !== gameId) return;
      setGame((prev) => (prev ? { ...prev, drawOfferFrom: null } : prev));
      if (!payload.accepted) {
        pushToast({ title: c.common.declined, tone: 'info' });
      }
    };

    const onFinished = (payload: { game: LiveGameState }) => {
      if (payload.game?.id !== gameId) return;
      setGame(payload.game);
      syncClocks(payload.game.whiteMs, payload.game.blackMs, payload.game.turn, false);
      setConfirmResign(false);
      setPremoveSync(null);
      const soundOn = useSettingsStore.getState().soundEnabled;
      const u = useAuthStore.getState().user;
      if (payload.game.winner === 'draw') playChessSound('draw', soundOn);
      else if (
        u &&
        ((payload.game.winner === 'white' && payload.game.white.uid === u.uid) ||
          (payload.game.winner === 'black' && payload.game.black.uid === u.uid))
      ) {
        playChessSound('win', soundOn);
      } else {
        playChessSound('loss', soundOn);
      }
      void persistFinishedGame(payload.game);
    };

    const onDisconnected = (payload: { gameId: string; uid: string; username: string }) => {
      if (payload.gameId !== gameId) return;
      setGame((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          white:
            prev.white.uid === payload.uid ? { ...prev.white, connected: false } : prev.white,
          black:
            prev.black.uid === payload.uid ? { ...prev.black, connected: false } : prev.black,
        };
      });
      pushToast({ title: `${payload.username}: ${c.game.disconnected}`, description: c.game.reconnecting, tone: 'warning' });
    };

    const onReconnected = (payload: { gameId: string; uid: string; username: string }) => {
      if (payload.gameId !== gameId) return;
      setGame((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          white:
            prev.white.uid === payload.uid ? { ...prev.white, connected: true } : prev.white,
          black:
            prev.black.uid === payload.uid ? { ...prev.black, connected: true } : prev.black,
        };
      });
    };

    const onRematchOffered = (payload: { gameId: string; byUid: string; byUsername: string }) => {
      if (payload.gameId !== gameId) return;
      if (payload.byUid !== useAuthStore.getState().user?.uid) {
        setRematchOfferedBy(payload.byUsername);
        pushToast({ title: `${payload.byUsername} — ${c.game.rematchIncoming}`, tone: 'info' });
      }
    };

    const onRematchStarted = (payload: { game: LiveGameState }) => {
      if (payload.game?.id) {
        navigate(`/game/${payload.game.id}`);
      }
    };

    const onChatHistory = (payload: { roomId: string; messages: ChatMessageItem[] }) => {
      if (payload.roomId === `game:${gameId}`) {
        setMessages(payload.messages ?? []);
      }
    };

    const onChatMessage = (payload: { message: ChatMessageItem }) => {
      if (payload.message?.roomId === `game:${gameId}`) {
        setMessages((prev) => [...prev.slice(-149), payload.message]);
      }
    };

    socket.on('game:state', onState);
    socket.on('game:move-confirmed', onMoveConfirmed);
    socket.on('game:clock', onClock);
    socket.on('game:draw-offer', onDrawOffer);
    socket.on('game:draw-response', onDrawResponse);
    socket.on('game:finished', onFinished);
    socket.on('player:disconnected', onDisconnected);
    socket.on('player:reconnected', onReconnected);
    socket.on('game:rematch-offered', onRematchOffered);
    socket.on('game:rematch-started', onRematchStarted);
    socket.on('chat:history', onChatHistory);
    socket.on('chat:message', onChatMessage);

    return () => {
      cancelled = true;
      socket.off('game:state', onState);
      socket.off('game:move-confirmed', onMoveConfirmed);
      socket.off('game:clock', onClock);
      socket.off('game:draw-offer', onDrawOffer);
      socket.off('game:draw-response', onDrawResponse);
      socket.off('game:finished', onFinished);
      socket.off('player:disconnected', onDisconnected);
      socket.off('player:reconnected', onReconnected);
      socket.off('game:rematch-offered', onRematchOffered);
      socket.off('game:rematch-started', onRematchStarted);
      socket.off('chat:history', onChatHistory);
      socket.off('chat:message', onChatMessage);
    };
  }, [connected, gameId, navigate, persistFinishedGame, pushToast, socket, syncClocks]);

  // Orient board toward player's color once known
  useEffect(() => {
    if (myColor && !orientationLocked) {
      setOrientation(myColor);
      setOrientationLocked(true);
    }
  }, [myColor, orientationLocked]);

  // Smooth local clock interpolation between server 250ms ticks
  useEffect(() => {
    const id = window.setInterval(() => {
      const s = clockSyncRef.current;
      if (!s.running) return;
      const elapsed = Math.max(0, Date.now() - s.at);
      if (s.turn === 'w') setDisplayWhiteMs(Math.max(0, s.whiteMs - elapsed));
      else setDisplayBlackMs(Math.max(0, s.blackMs - elapsed));
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (tab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, tab]);

  const handleMove = async (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => {
    if (!game || !myColor || game.status !== 'active' || !socket) return;
    if (game.turn !== myColor || viewPly !== game.moves.length) return;
    setPremoveSync(null);
    const res = await emitSocketAck(socket, 'game:move', {
      gameId: game.id,
      from,
      to,
      promotion,
      expectedPly: game.ply,
    });
    if (!res.ok && res.error) {
      pushToast({ title: res.error, tone: 'error' });
    }
  };
  handleMoveRef.current = handleMove;

  // Auto-execute queued premove when turn returns to player
  useEffect(() => {
    if (!game || !myColor || game.status !== 'active' || game.turn !== myColor) return;
    const pm = queuedPremoveRef.current;
    if (!pm) return;
    setPremoveSync(null);
    try {
      const ch = new Chess();
      ch.load(game.fen);
      const legal = ch.move({ from: pm.from, to: pm.to, promotion: pm.promotion ?? 'q' });
      if (legal) {
        void handleMoveRef.current(pm.from, pm.to, pm.promotion ?? 'q');
      }
    } catch {
      // Clear illegal premove silently
    }
  }, [game?.id, game?.ply, game?.turn, game?.status, game?.fen, myColor, setPremoveSync]);

  const handleResign = async () => {
    if (!game || !socket || game.status !== 'active') return;
    if (settings.confirmResign && !confirmResign) {
      setConfirmResign(true);
      return;
    }
    const res = await emitSocketAck(socket, 'game:resign', { gameId: game.id });
    setConfirmResign(false);
    if (!res.ok) pushToast({ title: res.error ?? c.friends.actionFailed, tone: 'error' });
  };

  const handleOfferDraw = async () => {
    if (!game || !socket || game.status !== 'active') return;
    const res = await emitSocketAck(socket, 'game:draw-offer', { gameId: game.id });
    if (res.ok) pushToast({ title: c.game.drawOffered, tone: 'info' });
    else pushToast({ title: res.error ?? c.friends.actionFailed, tone: 'error' });
  };

  const handleRespondDraw = async (accept: boolean) => {
    if (!game || !socket) return;
    const res = await emitSocketAck(socket, 'game:draw-response', { gameId: game.id, accept });
    if (!res.ok) pushToast({ title: res.error ?? c.friends.actionFailed, tone: 'error' });
  };

  const handleRematch = async () => {
    if (!game || !socket) return;
    setRematchWaiting(true);
    const res = await emitSocketAck<{ game?: LiveGameState }>(socket, 'game:rematch', {
      gameId: game.id,
    });
    if (!res.ok) {
      setRematchWaiting(false);
      pushToast({ title: res.error ?? c.friends.actionFailed, tone: 'error' });
    } else if (res.game?.id) {
      navigate(`/game/${res.game.id}`);
    }
  };

  const sendChat = async (text: string) => {
    if (!game || !socket || !user) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    const res = await emitSocketAck(socket, 'chat:message', {
      roomId: `game:${game.id}`,
      text: trimmed,
    });
    if (res.ok) setChatInput('');
    else pushToast({ title: res.error ?? c.friends.actionFailed, tone: 'warning' });
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendChat(chatInput);
  };

  const handleBlockOpponent = async () => {
    if (!user || !opponent) return;
    try {
      await blockPlayer(user.uid, { uid: opponent.uid, username: opponent.username });
      setBlockedUids((prev) => new Set(prev).add(opponent.uid));
      const msg =
        lang === 'uz'
          ? `${opponent.username} bloklandi`
          : lang === 'ru'
          ? `${opponent.username} заблокирован`
          : `Blocked ${opponent.username}`;
      pushToast({ title: msg, tone: 'info' });
    } catch {
      pushToast({ title: c.friends.actionFailed, tone: 'error' });
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !opponent || !game) return;
    setSubmittingReport(true);
    try {
      await submitReport({
        reporterUid: user.uid,
        reportedUid: opponent.uid,
        reportedUsername: opponent.username,
        reason: reportReason,
        details: reportDetails,
        contextType: 'game',
        contextId: game.id,
      });
      pushToast({ title: c.game.reportSent, tone: 'success' });
      setReportOpen(false);
      setReportDetails('');
    } catch {
      pushToast({ title: c.game.reportFailed, tone: 'error' });
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleCopyPgn = async () => {
    if (!game?.pgn) return;
    try {
      await navigator.clipboard.writeText(game.pgn);
      setCopiedPgn(true);
      setTimeout(() => setCopiedPgn(false), 1800);
    } catch {
      pushToast({ title: c.game.copyPgnFailed, tone: 'error' });
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-[#9299AD]">
          <Loader2 className="w-6 h-6 animate-spin text-[#7657FF]" />
          <p className="text-sm">{c.common.loading}</p>
        </div>
      </AppLayout>
    );
  }

  if (error || !game) {
    return (
      <AppLayout>
        <div className="max-w-md mx-auto mt-16 bg-[#171C2B] border border-white/10 rounded-2xl p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-[#F4F5FA]">{c.game.gameNotFound}</h1>
          <p className="text-sm text-[#9299AD]">{c.game.gameNotFoundDesc}</p>
          <div className="flex justify-center gap-3">
            <Link
              to="/lobby"
              className="px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white"
            >
              {t.game.backLobby}
            </Link>
            <Link
              to="/rooms"
              className="px-4 py-2 rounded-lg bg-[#111522] border border-white/10 text-sm font-semibold text-[#F4F5FA]"
            >
              {c.rooms.title}
            </Link>
          </div>
        </div>
      </AppLayout>
    );
  }

  const displayedFen =
    viewPly === 0 ? START_FEN : game.moves[viewPly - 1]?.fen ?? game.fen;
  const displayedLastMove = viewPly > 0 ? game.moves[viewPly - 1] : null;
  const captured = getCapturedPieces(displayedFen);
  const isAtLive = viewPly === game.moves.length;

  const movePairs: { num: number; white?: MoveRecord; black?: MoveRecord }[] = [];
  for (let i = 0; i < game.moves.length; i += 2) {
    movePairs.push({
      num: Math.floor(i / 2) + 1,
      white: game.moves[i],
      black: game.moves[i + 1],
    });
  }

  const topColor: PieceColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: PieceColor = orientation;

  const renderStrip = (color: PieceColor) => {
    const p = color === 'w' ? game.white : game.black;
    const ms = color === 'w' ? displayWhiteMs : displayBlackMs;
    const delta = color === 'w' ? game.whiteRatingDelta : game.blackRatingDelta;
    const activeTurn = game.status === 'active' && game.turn === color;
    const isLow = game.status === 'active' && ms < 20_000;
    const pieces = color === 'w' ? captured.whiteCaptured : captured.blackCaptured;
    const adv = color === 'w' ? captured.materialDiff : -captured.materialDiff;

    return (
      <div className="flex items-center justify-between gap-3 py-2">
        <div className="flex items-center gap-3 min-w-0">
          <PlayerAvatar avatar={p.avatar} username={p.username} size="sm" online={p.connected} />
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm">
              <Link
                to={`/profile/${p.uid}`}
                className="font-semibold text-[#F4F5FA] hover:text-[#7657FF] truncate"
              >
                {p.username}
              </Link>
              <span className="font-mono text-xs text-[#9299AD] tabular-nums shrink-0">
                {p.rating}
              </span>
              {game.status === 'finished' && delta !== 0 && (
                <span
                  className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                    delta > 0 ? 'text-[#27D980]' : 'text-[#FF526B]'
                  }`}
                >
                  {delta > 0 ? `+${delta}` : delta}
                </span>
              )}
              {!p.connected && game.status === 'active' && (
                <span className="inline-flex items-center gap-1 text-xs text-[#FFB547] shrink-0">
                  <WifiOff className="w-3 h-3" />
                  {c.common.offline}
                </span>
              )}
            </div>
            <CapturedStrip
              pieces={pieces}
              pieceColor={color === 'w' ? 'b' : 'w'}
              advantage={adv}
              pieceSet={settings.pieceSet}
            />
          </div>
        </div>
        <div
          className={`px-3 py-1.5 rounded-lg font-mono text-base font-bold tabular-nums border shrink-0 transition-colors ${
            isLow
              ? 'bg-[#FF526B]/20 border-[#FF526B]/50 text-[#FF8A9B]'
              : activeTurn
              ? 'bg-[#F4F5FA] border-white text-[#090B12]'
              : 'bg-[#171C2B] border-white/10 text-[#9299AD]'
          }`}
        >
          {formatClock(ms)}
        </div>
      </div>
    );
  };

  const visibleMessages = chatMuted
    ? []
    : messages.filter((m) => !blockedUids.has(m.uid));

  const incomingDrawOffer =
    game.status === 'active' && myColor && game.drawOfferFrom && game.drawOfferFrom !== myColor;

  return (
    <AppLayout>
      {isSpectator && (
        <div className="mb-4 px-4 py-2 rounded-xl bg-[#171C2B] border border-white/8 flex items-center justify-between text-xs text-[#9299AD]">
          <span className="inline-flex items-center gap-2 text-[#F4F5FA] font-medium">
            <Eye className="w-4 h-4 text-[#28C5FF]" />
            {t.game.spectating} · {fmt(c.game.spectators, { n: game.spectatorCount })}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        {/* Board column */}
        <div className="w-full max-w-[min(640px,calc(100vh-230px))] mx-auto">
          {renderStrip(topColor)}
          <div className="relative">
            <ChessBoard
              fen={displayedFen}
              orientation={orientation}
              interactive={Boolean(myColor && game.status === 'active' && isAtLive)}
              allowedColor={myColor ?? 'w'}
              themeId={settings.boardTheme}
              pieceSet={settings.pieceSet}
              showCoordinates={settings.showCoordinates}
              showLegalMoves={settings.showLegalMoves}
              highContrast={settings.highContrast}
              moveInput={settings.moveInput}
              lastMove={
                displayedLastMove
                  ? { from: displayedLastMove.from, to: displayedLastMove.to }
                  : null
              }
              allowPremove={Boolean(settings.enablePremoves && myColor && game.status === 'active' && isAtLive)}
              premove={isAtLive ? queuedPremove : null}
              onPremove={setPremoveSync}
              onMove={(from, to, promo) => {
                void handleMove(from, to, promo);
              }}
            />

            {game.status === 'finished' && game.winner && game.reason && (
              <div
                className="absolute inset-0 z-20 bg-black/65 flex items-center justify-center p-4"
                role="dialog"
                aria-modal="true"
                aria-label={c.game.gameOver}
              >
                <div className="bg-[#171C2B] border border-white/15 rounded-2xl p-6 max-w-xs w-full text-center shadow-2xl space-y-4">
                  <div>
                    <h2 className="text-xl font-bold text-[#F4F5FA]">
                      {game.winner === 'draw'
                        ? t.game.draw
                        : game.winner === 'white'
                        ? t.game.whiteWins
                        : t.game.blackWins}
                    </h2>
                    <p className="text-xs text-[#9299AD] mt-1">
                      {tReason(lang, game.reason)} · {game.rated ? c.common.rated : c.common.casual}
                    </p>
                  </div>
                  {myColor && (
                    <div className="text-sm font-mono tabular-nums text-[#F4F5FA]">
                      {c.common.rating}:{' '}
                      {(myColor === 'w' ? game.whiteRatingDelta : game.blackRatingDelta) >= 0
                        ? `+${myColor === 'w' ? game.whiteRatingDelta : game.blackRatingDelta}`
                        : myColor === 'w'
                        ? game.whiteRatingDelta
                        : game.blackRatingDelta}
                    </div>
                  )}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => navigate('/analysis', { state: { pgn: game.pgn } })}
                      className="w-full py-2.5 px-4 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                    >
                      <Microscope className="w-4 h-4" />
                      {t.game.analyze}
                    </button>
                    {myColor && (
                      <button
                        type="button"
                        disabled={rematchWaiting}
                        onClick={() => void handleRematch()}
                        className="w-full py-2.5 px-4 rounded-lg bg-[#111522] border border-white/10 hover:border-white/25 text-sm font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-2 disabled:opacity-60"
                      >
                        <RefreshCw className="w-4 h-4" />
                        {rematchWaiting
                          ? c.common.waiting
                          : rematchOfferedBy
                          ? c.game.acceptRematch
                          : t.game.rematch}
                      </button>
                    )}
                    <Link
                      to="/lobby"
                      className="block w-full py-2 text-xs text-[#9299AD] hover:text-[#F4F5FA]"
                    >
                      {t.game.backLobby}
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>
          {renderStrip(bottomColor)}
        </div>

        {/* Right Panel */}
        <aside className="bg-[#171C2B] border border-white/8 rounded-2xl overflow-hidden flex flex-col lg:self-stretch lg:min-h-[600px] lg:max-h-[calc(100vh-120px)]">
          <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between text-xs text-[#9299AD]">
            <span>
              <span className="font-mono font-semibold text-[#F4F5FA]">{game.timeControl.label}</span>{' '}
              · {tCategory(lang, game.timeControl.category)} · {game.rated ? c.common.rated : c.common.casual}
            </span>
            {game.roomCode && <span className="font-mono text-[#28C5FF]">{game.roomCode}</span>}
          </div>

          <div className="grid grid-cols-2 border-b border-white/8 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab('moves')}
              className={`py-2.5 border-b-2 transition-colors ${
                tab === 'moves'
                  ? 'border-[#7657FF] text-[#F4F5FA]'
                  : 'border-transparent text-[#9299AD] hover:text-[#F4F5FA]'
              }`}
            >
              {t.game.moves} ({game.ply})
            </button>
            <button
              type="button"
              onClick={() => setTab('chat')}
              className={`py-2.5 border-b-2 transition-colors ${
                tab === 'chat'
                  ? 'border-[#7657FF] text-[#F4F5FA]'
                  : 'border-transparent text-[#9299AD] hover:text-[#F4F5FA]'
              }`}
            >
              {t.game.chat} ({messages.length})
            </button>
          </div>

          {tab === 'moves' ? (
            <>
              {(() => {
                const opening = detectOpening(game.moves.slice(0, viewPly).map((m) => m.san));
                return opening ? (
                  <div className="px-3 pt-3">
                    <OpeningBadge opening={opening} />
                  </div>
                ) : null;
              })()}
              <div className="flex-1 overflow-y-auto p-3 min-h-[200px]">
                {movePairs.length === 0 ? (
                  <p className="text-xs text-[#9299AD] text-center py-8">
                    {game.status === 'active' ? c.game.whitesTurn : c.common.noMovesYet}
                  </p>
                ) : (
                  <div className="space-y-0.5 font-mono text-xs">
                    {movePairs.map((pair) => (
                      <div key={pair.num} className="grid grid-cols-[32px_1fr_1fr] items-center">
                        <span className="text-[#9299AD] tabular-nums">{pair.num}.</span>
                        {pair.white && (
                          <button
                            type="button"
                            onClick={() => setViewPly(pair.white!.ply)}
                            className={`text-left px-2 py-1 rounded ${
                              viewPly === pair.white.ply
                                ? 'bg-[#7657FF] text-white font-semibold'
                                : 'text-[#F4F5FA] hover:bg-white/6'
                            }`}
                          >
                            {pair.white.san}
                          </button>
                        )}
                        {pair.black && (
                          <button
                            type="button"
                            onClick={() => setViewPly(pair.black!.ply)}
                            className={`text-left px-2 py-1 rounded ${
                              viewPly === pair.black.ply
                                ? 'bg-[#7657FF] text-white font-semibold'
                                : 'text-[#F4F5FA] hover:bg-white/6'
                            }`}
                          >
                            {pair.black.san}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="px-3 py-2 border-t border-white/8 grid grid-cols-4 gap-1 bg-[#111522]/60">
                <button
                  type="button"
                  aria-label={c.game.firstMove}
                  disabled={viewPly === 0}
                  onClick={() => setViewPly(0)}
                  className="py-1.5 rounded hover:bg-white/8 disabled:opacity-35 flex justify-center text-[#F4F5FA]"
                >
                  <ChevronFirst className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={c.game.prevMove}
                  disabled={viewPly === 0}
                  onClick={() => setViewPly((v) => Math.max(0, v - 1))}
                  className="py-1.5 rounded hover:bg-white/8 disabled:opacity-35 flex justify-center text-[#F4F5FA]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={c.game.nextMove}
                  disabled={viewPly >= game.moves.length}
                  onClick={() => setViewPly((v) => Math.min(game.moves.length, v + 1))}
                  className="py-1.5 rounded hover:bg-white/8 disabled:opacity-35 flex justify-center text-[#F4F5FA]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={c.game.lastMove}
                  disabled={viewPly >= game.moves.length}
                  onClick={() => setViewPly(game.moves.length)}
                  className="py-1.5 rounded hover:bg-white/8 disabled:opacity-35 flex justify-center text-[#F4F5FA]"
                >
                  <ChevronLast className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col min-h-[240px]">
              <div className="px-3 py-2 border-b border-white/6 flex items-center justify-between text-xs text-[#9299AD]">
                <span>{game.allowChat ? c.game.chat : c.game.chatDisabled}</span>
                <button
                  type="button"
                  onClick={() => setChatMuted((m) => !m)}
                  className="inline-flex items-center gap-1 hover:text-[#F4F5FA]"
                >
                  {chatMuted ? (
                    <>
                      <MessageSquare className="w-3.5 h-3.5" /> {t.game.unmuteChat}
                    </>
                  ) : (
                    <>
                      <MessageSquareOff className="w-3.5 h-3.5" /> {t.game.muteChat}
                    </>
                  )}
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {chatMuted ? (
                  <p className="text-xs text-[#9299AD] text-center py-6">{c.game.chatMuted}</p>
                ) : visibleMessages.length === 0 ? (
                  <p className="text-xs text-[#9299AD] text-center py-6">{c.game.noMessages}</p>
                ) : (
                  visibleMessages.map((m) => (
                    <div key={m.id} className="text-xs leading-relaxed">
                      <span className="font-semibold text-[#F4F5FA]">{m.username}</span>
                      {m.isSpectator && (
                        <span className="text-[#9299AD] ml-1">
                          ({lang === 'uz' ? 'tomoshabin' : lang === 'ru' ? 'зритель' : 'spectator'})
                        </span>
                      )}
                      <span className="text-[#9299AD]">: </span>
                      <span className="text-[#E2E6F3] break-words">{m.text}</span>
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>
              {game.allowChat && user && !chatMuted && (
                <div className="p-2.5 border-t border-white/8 space-y-2">
                  <div className="flex flex-wrap gap-1">
                    {QUICK_CHAT_MESSAGES.map((qm) => {
                      const label =
                        c.game.quickChat[qm as keyof typeof c.game.quickChat] ?? qm;
                      return (
                        <button
                          key={qm}
                          type="button"
                          onClick={() => void sendChat(label)}
                          className="px-2 py-1 rounded bg-[#111522] border border-white/8 text-[11px] text-[#9299AD] hover:text-[#F4F5FA]"
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <form onSubmit={handleChatSubmit} className="flex gap-1.5">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      maxLength={400}
                      placeholder={c.game.chatPlaceholder}
                      className="flex-1 min-w-0 bg-[#111522] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-[#F4F5FA] placeholder:text-[#9299AD]"
                    />
                    <button
                      type="submit"
                      aria-label={t.game.send}
                      className="px-3 py-1.5 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-white"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* Bottom Controls */}
          <div className="p-3 border-t border-white/8 space-y-2">
            {incomingDrawOffer && (
              <div className="p-2.5 rounded-lg bg-[#28C5FF]/12 border border-[#28C5FF]/30 flex items-center justify-between gap-2 text-xs">
                <span className="text-[#F4F5FA] font-medium">{t.game.drawOffered}</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleRespondDraw(true)}
                    className="px-2.5 py-1 rounded bg-[#27D980] text-[#090B12] font-semibold"
                  >
                    {t.game.acceptDraw}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRespondDraw(false)}
                    className="px-2 py-1 rounded bg-[#111522] text-[#F4F5FA]"
                  >
                    {t.game.declineDraw}
                  </button>
                </div>
              </div>
            )}

            {confirmResign && game.status === 'active' && (
              <div className="p-2.5 rounded-lg bg-[#FF526B]/12 border border-[#FF526B]/30 flex items-center justify-between gap-2 text-xs">
                <span className="text-[#FF8A9B]">{c.game.confirmResignTitle}</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleResign()}
                    className="px-2.5 py-1 rounded bg-[#FF526B] text-white font-semibold"
                  >
                    {t.game.resign}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResign(false)}
                    className="px-2 py-1 rounded text-[#9299AD]"
                  >
                    {t.common.cancel}
                  </button>
                </div>
              </div>
            )}

            {myColor && game.status === 'active' && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={game.drawOfferFrom === myColor}
                  onClick={() => void handleOfferDraw()}
                  className="py-2 px-3 rounded-lg bg-[#111522] border border-white/10 hover:border-white/25 text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Handshake className="w-3.5 h-3.5" />
                  {game.drawOfferFrom === myColor ? c.game.drawOffered : t.game.offerDraw}
                </button>
                <button
                  type="button"
                  onClick={() => void handleResign()}
                  className="py-2 px-3 rounded-lg bg-[#111522] border border-white/10 hover:border-[#FF526B]/50 hover:text-[#FF8A9B] text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1.5"
                >
                  <Flag className="w-3.5 h-3.5" />
                  {t.game.resign}
                </button>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={t.game.flipBoard}
                  onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                  className="p-2 rounded-lg text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/6"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={settings.soundEnabled ? t.game.soundOn : t.game.soundOff}
                  onClick={() => settings.update({ soundEnabled: !settings.soundEnabled })}
                  className="p-2 rounded-lg text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/6"
                >
                  {settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  aria-label={t.game.coords}
                  onClick={() => settings.update({ showCoordinates: !settings.showCoordinates })}
                  className={`p-2 rounded-lg hover:bg-white/6 ${
                    settings.showCoordinates ? 'text-[#28C5FF]' : 'text-[#9299AD]'
                  }`}
                >
                  <Grid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={t.game.copyPgn}
                  disabled={!game.pgn}
                  onClick={() => void handleCopyPgn()}
                  className="p-2 rounded-lg text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/6 disabled:opacity-35"
                >
                  {copiedPgn ? <Check className="w-4 h-4 text-[#27D980]" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              {opponent && user && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title={c.game.reportPlayer}
                    aria-label={c.game.reportPlayer}
                    onClick={() => setReportOpen(true)}
                    className="p-2 rounded-lg text-[#9299AD] hover:text-[#FFB547] hover:bg-white/6"
                  >
                    <AlertTriangle className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title={lang === 'uz' ? 'Bloklash' : lang === 'ru' ? 'Заблокировать' : 'Block player'}
                    aria-label={lang === 'uz' ? 'Bloklash' : lang === 'ru' ? 'Заблокировать' : 'Block player'}
                    onClick={() => void handleBlockOpponent()}
                    className="p-2 rounded-lg text-[#9299AD] hover:text-[#FF526B] hover:bg-white/6"
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Report Modal */}
      {reportOpen && opponent && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={c.game.reportTitle}
        >
          <form
            onSubmit={(e) => void handleSubmitReport(e)}
            className="bg-[#171C2B] border border-white/12 rounded-2xl p-6 max-w-md w-full space-y-4"
          >
            <h2 className="text-lg font-bold text-[#F4F5FA]">
              {c.game.reportTitle}: {opponent.username}
            </h2>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#9299AD]">{c.game.reportReason}</span>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F4F5FA]"
              >
                <option value="cheating">{c.game.reportReasons.cheating}</option>
                <option value="harassment">{c.game.reportReasons.harassment}</option>
                <option value="stalling">{c.game.reportReasons.stalling}</option>
                <option value="inappropriate">{c.game.reportReasons.inappropriate}</option>
                <option value="other">{c.game.reportReasons.other}</option>
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#9299AD]">{c.game.reportDetails}</span>
              <textarea
                rows={3}
                maxLength={1000}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F4F5FA]"
                placeholder={c.game.reportDetailsPlaceholder}
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-[#9299AD] hover:text-[#F4F5FA]"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="px-4 py-2 rounded-lg bg-[#FF526B] hover:bg-[#ff667c] text-xs font-semibold text-white disabled:opacity-50"
              >
                {submittingReport ? c.auth.sending : c.game.reportSubmit}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppLayout>
  );
}
