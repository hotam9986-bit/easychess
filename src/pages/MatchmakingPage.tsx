import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Swords, X, CheckCircle2 } from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { TIME_CONTROLS } from '../../shared/constants';
import { allowedRatingSpread } from '../../shared/chessLogic';
import { useAuthStore } from '../stores/useAuthStore';
import { emitSocketAck, useRealtimeStore } from '../stores/useRealtimeStore';
import { useToastStore } from '../stores/useToastStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useT } from '../i18n/translations';
import { tCategory, useUiCopy } from '../i18n/uiCopy';
import type { Language, TimeCategory } from '../../shared/types';

const CATEGORIES: TimeCategory[] = ['bullet', 'blitz', 'rapid', 'classical'];

const MM_EXTRA: Record<Language, { unavailable: string; secUnit: string; pairedBefore: string; pairedMid: string; pairedAfter: string }> = {
  en: {
    unavailable: 'Matchmaking unavailable',
    secUnit: 's',
    pairedBefore: 'Paired against ',
    pairedMid: ' as ',
    pairedAfter: '.',
  },
  uz: {
    unavailable: 'Raqib qidirish vaqtincha mavjud emas',
    secUnit: 'son',
    pairedBefore: 'Raqib: ',
    pairedMid: ' · sizning rangingiz: ',
    pairedAfter: '.',
  },
  ru: {
    unavailable: 'Поиск соперника недоступен',
    secUnit: 'с',
    pairedBefore: 'Соперник: ',
    pairedMid: ' · вы играете за: ',
    pairedAfter: '.',
  },
};

export function MatchmakingPage() {
  const t = useT();
  const u = useUiCopy();
  const language = useSettingsStore((s) => s.language);
  const ex = MM_EXTRA[language];
  const navigate = useNavigate();
  const { user, profile } = useAuthStore();
  const { socket, searching, matchFound, setSearching, setMatchFound } = useRealtimeStore();
  const pushToast = useToastStore((s) => s.push);

  const [rated, setRated] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!searching) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - searching.startedAt) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [searching]);

  useEffect(() => {
    if (!matchFound) return;
    const timer = setTimeout(() => {
      const id = matchFound.gameId;
      setMatchFound(null);
      navigate(`/game/${id}`);
    }, 1100);
    return () => clearTimeout(timer);
  }, [matchFound, navigate, setMatchFound]);

  const handleJoin = async (tcId: string) => {
    if (!user || !profile) {
      pushToast({ title: u.matchmaking.signInRequired, tone: 'warning', link: '/login' });
      navigate('/login');
      return;
    }
    const res = await emitSocketAck<{ gameId?: string }>(socket, 'matchmaking:join', {
      timeControlId: tcId,
      rated,
    });
    if (!res.ok) {
      if (res.gameId) {
        navigate(`/game/${res.gameId}`);
        return;
      }
      pushToast({ title: res.error ?? ex.unavailable, tone: 'error' });
      return;
    }
    setSearching({ timeControlId: tcId, rated, startedAt: Date.now() });
  };

  const handleCancel = async () => {
    await emitSocketAck(socket, 'matchmaking:cancel', {});
    setSearching(null);
  };

  const spread = allowedRatingSpread(elapsedSec * 1000);

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-bold text-[#F4F5FA]">{t.matchmaking.title}</h1>
            <p className="text-sm text-[#9299AD] mt-1">{t.matchmaking.subtitle}</p>
          </div>
          <div className="inline-flex p-1 rounded-lg bg-[#171C2B] border border-white/10 self-start">
            <button
              type="button"
              onClick={() => setRated(true)}
              className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                rated ? 'bg-[#7657FF] text-white' : 'text-[#9299AD] hover:text-[#F4F5FA]'
              }`}
            >
              {t.matchmaking.rated}
            </button>
            <button
              type="button"
              onClick={() => setRated(false)}
              className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                !rated ? 'bg-[#7657FF] text-white' : 'text-[#9299AD] hover:text-[#F4F5FA]'
              }`}
            >
              {t.matchmaking.casual}
            </button>
          </div>
        </div>

        <AnimatePresence mode="wait">
          {matchFound ? (
            <motion.div
              key="found"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="bg-[#171C2B] border border-[#27D980]/40 rounded-xl p-12 text-center space-y-4"
            >
              <CheckCircle2 className="w-12 h-12 text-[#27D980] mx-auto" />
              <h2 className="text-2xl font-bold text-[#F4F5FA]">{t.matchmaking.found}</h2>
              <p className="text-sm text-[#9299AD]">
                {ex.pairedBefore}
                <span className="font-semibold text-[#F4F5FA]">{matchFound.opponent.username}</span> ({matchFound.opponent.rating})
                {ex.pairedMid}
                {matchFound.color === 'w' ? u.common.white : u.common.black}
                {ex.pairedAfter}
              </p>
            </motion.div>
          ) : searching ? (
            <motion.div
              key="searching"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="bg-[#171C2B] border border-white/10 rounded-xl p-12 text-center space-y-5"
            >
              <div className="w-16 h-16 mx-auto rounded-full border-2 border-[#7657FF]/30 border-t-[#7657FF] animate-spin" />
              <div>
                <h2 className="text-2xl font-bold text-[#F4F5FA]">{t.matchmaking.finding}</h2>
                <p className="text-sm text-[#9299AD] mt-1 font-mono tabular-nums">
                  {searching.timeControlId} · {searching.rated ? t.matchmaking.rated : t.matchmaking.casual} · ±{spread} Elo
                </p>
              </div>
              <p className="text-xs font-mono text-[#9299AD] tabular-nums">
                {t.matchmaking.elapsed}: {elapsedSec} {ex.secUnit}
              </p>
              <button
                type="button"
                onClick={() => void handleCancel()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#111522] border border-white/12 hover:border-[#FF526B] text-sm font-semibold text-[#F4F5FA]"
              >
                <X className="w-4 h-4" />
                {t.matchmaking.cancel}
              </button>
            </motion.div>
          ) : (
            <motion.div
              key="grid"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="space-y-6"
            >
              {CATEGORIES.map((catId) => {
                const catLabel = tCategory(language, catId);
                const items = TIME_CONTROLS.filter((tc) => tc.category === catId);
                const myRating = profile?.ratings[catId] ?? 1200;
                return (
                  <div key={catId} className="space-y-3">
                    <div className="flex items-baseline justify-between">
                      <h2 className="text-sm font-bold text-[#F4F5FA]">{catLabel}</h2>
                      {profile && (
                        <span className="text-xs font-mono text-[#9299AD] tabular-nums">
                          {u.puzzles.yourRating}: {myRating}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                      {items.map((tc) => (
                        <button
                          key={tc.id}
                          type="button"
                          onClick={() => void handleJoin(tc.id)}
                          className="p-5 rounded-xl bg-[#171C2B] hover:bg-[#7657FF] border border-white/8 hover:border-[#7657FF] transition-colors text-left group"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-2xl font-mono font-bold text-[#F4F5FA] tabular-nums">
                              {tc.label}
                            </span>
                            <Swords className="w-4 h-4 text-[#9299AD] group-hover:text-white" />
                          </div>
                          <p className="text-xs text-[#9299AD] group-hover:text-white/85 mt-1">
                            {catLabel} · {rated ? t.matchmaking.rated : t.matchmaking.casual}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </AppLayout>
  );
}
