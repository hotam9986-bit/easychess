import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Lock, Globe } from 'lucide-react';
import { TIME_CONTROLS } from '../../shared/constants';
import { emitSocketAck, useRealtimeStore } from '../stores/useRealtimeStore';
import { useToastStore } from '../stores/useToastStore';
import { useT } from '../i18n/translations';
import { useUiCopy } from '../i18n/uiCopy';
import { useSettingsStore } from '../stores/useSettingsStore';
import type { RoomDetail } from '../../shared/types';

interface CreateRoomModalProps {
  open: boolean;
  onClose: () => void;
  defaultPrivate?: boolean;
}

export function CreateRoomModal({ open, onClose, defaultPrivate = true }: CreateRoomModalProps) {
  const navigate = useNavigate();
  const t = useT();
  const c = useUiCopy();
  const lang = useSettingsStore((s) => s.language);
  const socket = useRealtimeStore((s) => s.socket);
  const pushToast = useToastStore((s) => s.push);

  const defaultName =
    lang === 'uz' ? "Klub o'yini" : lang === 'ru' ? 'Клубная партия' : 'Club Match';
  const [name, setName] = useState(defaultName);
  const [timeControlId, setTimeControlId] = useState('3+2');
  const [customMin, setCustomMin] = useState(5);
  const [customInc, setCustomInc] = useState(0);
  const [useCustom, setUseCustom] = useState(false);
  const [colorPreference, setColorPreference] = useState<'random' | 'w' | 'b'>('random');
  const [isPrivate, setIsPrivate] = useState(defaultPrivate);
  const [password, setPassword] = useState('');
  const [allowSpectators, setAllowSpectators] = useState(true);
  const [allowChat, setAllowChat] = useState(true);
  const [friendsOnly, setFriendsOnly] = useState(false);
  const [maxPlayers, setMaxPlayers] = useState(10);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError(
        lang === 'uz'
          ? "Xona nomi kamida 2 ta belgidan iborat bo'lishi kerak."
          : lang === 'ru'
          ? 'Название комнаты должно содержать минимум 2 символа.'
          : 'Room name must be at least 2 characters.'
      );
      return;
    }
    setSubmitting(true);
    const tc = useCustom ? `${customMin}+${customInc}` : timeControlId;
    const res = await emitSocketAck<{ room: RoomDetail }>(socket, 'room:create', {
      name: name.trim(),
      timeControlId: tc,
      colorPreference,
      isPrivate,
      password,
      allowSpectators,
      allowChat,
      friendsOnly,
      maxPlayers,
    });
    setSubmitting(false);
    if (!res.ok || !res.room) {
      setError(res.error ?? c.rooms.createFailed);
      return;
    }
    pushToast({ title: `${c.rooms.createdToast} (${res.room.code})`, tone: 'success' });
    onClose();
    navigate(`/room/${res.room.code}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-room-title"
    >
      <div className="bg-[#171C2B] border border-white/12 rounded-xl w-full max-w-lg shadow-2xl my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/8">
          <h2 id="create-room-title" className="text-lg font-bold text-[#F4F5FA]">
            {t.lobby.createRoom}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={c.common.close}
            className="p-1.5 rounded-lg text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="px-3.5 py-2.5 rounded-lg bg-[#FF526B]/12 border border-[#FF526B]/30 text-xs text-[#FF8A9B]">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="room-name" className="block text-xs font-semibold text-[#9299AD] mb-1.5">
              {lang === 'uz' ? 'Xona nomi' : lang === 'ru' ? 'Название комнаты' : 'Room name'}
            </label>
            <input
              id="room-name"
              type="text"
              maxLength={48}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm text-[#F4F5FA] focus:border-[#7657FF] focus:outline-none"
              placeholder={c.tournaments.namePlaceholder}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-[#9299AD]">{c.common.timeControl}</span>
              <button
                type="button"
                onClick={() => setUseCustom((v) => !v)}
                className="text-xs font-medium text-[#28C5FF] hover:underline"
              >
                {useCustom
                  ? lang === 'uz'
                    ? 'Tayyor turlar'
                    : lang === 'ru'
                    ? 'Шаблоны'
                    : 'Use presets'
                  : c.lobby.customRoom}
              </button>
            </div>
            {useCustom ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="custom-min" className="block text-[11px] text-[#9299AD] mb-1">
                    {c.common.minutes} (1–180)
                  </label>
                  <input
                    id="custom-min"
                    type="number"
                    min={1}
                    max={180}
                    value={customMin}
                    onChange={(e) => setCustomMin(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-[#111522] border border-white/10 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="custom-inc" className="block text-[11px] text-[#9299AD] mb-1">
                    +{c.common.seconds} (0–60)
                  </label>
                  <input
                    id="custom-inc"
                    type="number"
                    min={0}
                    max={60}
                    value={customInc}
                    onChange={(e) => setCustomInc(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-[#111522] border border-white/10 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {TIME_CONTROLS.slice(0, 12).map((tc) => (
                  <button
                    key={tc.id}
                    type="button"
                    onClick={() => setTimeControlId(tc.id)}
                    className={`py-2 px-2 rounded-lg text-xs font-mono font-semibold border transition-colors ${
                      timeControlId === tc.id
                        ? 'bg-[#7657FF] border-[#7657FF] text-white'
                        : 'bg-[#111522] border-white/8 text-[#F4F5FA] hover:border-white/20'
                    }`}
                  >
                    {tc.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-semibold text-[#9299AD] mb-1.5">{c.common.side}</span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#111522] border border-white/8">
                {(
                  [
                    { id: 'w', label: t.common.white },
                    { id: 'random', label: t.common.random },
                    { id: 'b', label: t.common.black },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setColorPreference(opt.id)}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      colorPreference === opt.id
                        ? 'bg-[#7657FF] text-white'
                        : 'text-[#9299AD] hover:text-[#F4F5FA]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#9299AD] mb-1.5">{c.rooms.roomType}</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#111522] border border-white/8">
                <button
                  type="button"
                  onClick={() => setIsPrivate(true)}
                  className={`py-1.5 text-xs font-medium rounded-md flex items-center justify-center gap-1.5 transition-colors ${
                    isPrivate ? 'bg-[#7657FF] text-white' : 'text-[#9299AD] hover:text-[#F4F5FA]'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" /> {c.common.private}
                </button>
                <button
                  type="button"
                  onClick={() => setIsPrivate(false)}
                  className={`py-1.5 text-xs font-medium rounded-md flex items-center justify-center gap-1.5 transition-colors ${
                    !isPrivate ? 'bg-[#7657FF] text-white' : 'text-[#9299AD] hover:text-[#F4F5FA]'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" /> {c.common.public}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="room-password" className="block text-xs font-semibold text-[#9299AD] mb-1.5">
                {lang === 'uz'
                  ? 'Parol (ixtiyoriy)'
                  : lang === 'ru'
                  ? 'Пароль (необязательно)'
                  : 'Password (optional)'}
              </label>
              <input
                id="room-password"
                type="password"
                maxLength={64}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  lang === 'uz'
                    ? "Bo'sh qoldiring"
                    : lang === 'ru'
                    ? 'Оставьте пустым'
                    : 'Leave blank for open code'
                }
                className="w-full px-3.5 py-2 rounded-lg bg-[#111522] border border-white/10 text-sm text-[#F4F5FA]"
              />
            </div>
            <div>
              <label htmlFor="room-max" className="block text-xs font-semibold text-[#9299AD] mb-1.5">
                {lang === 'uz'
                  ? "Maks. sig'im (2–20)"
                  : lang === 'ru'
                  ? 'Макс. участников (2–20)'
                  : 'Max capacity (2–20)'}
              </label>
              <input
                id="room-max"
                type="number"
                min={2}
                max={20}
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-lg bg-[#111522] border border-white/10 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center justify-between text-sm text-[#F4F5FA]">
              <span>
                {lang === 'uz'
                  ? 'Tomoshabinlarga ruxsat berish'
                  : lang === 'ru'
                  ? 'Разрешить зрителей'
                  : 'Allow spectators'}
              </span>
              <input
                type="checkbox"
                checked={allowSpectators}
                onChange={(e) => setAllowSpectators(e.target.checked)}
                className="w-4 h-4 accent-[#7657FF]"
              />
            </label>
            <label className="flex items-center justify-between text-sm text-[#F4F5FA]">
              <span>
                {lang === 'uz'
                  ? 'Xona chatini yoqish'
                  : lang === 'ru'
                  ? 'Включить чат комнаты'
                  : 'Enable room chat'}
              </span>
              <input
                type="checkbox"
                checked={allowChat}
                onChange={(e) => setAllowChat(e.target.checked)}
                className="w-4 h-4 accent-[#7657FF]"
              />
            </label>
            <label className="flex items-center justify-between text-sm text-[#F4F5FA]">
              <span>
                {lang === 'uz'
                  ? "Faqat do'stlar uchun"
                  : lang === 'ru'
                  ? 'Только для друзей'
                  : 'Friends only'}
              </span>
              <input
                type="checkbox"
                checked={friendsOnly}
                onChange={(e) => setFriendsOnly(e.target.checked)}
                className="w-4 h-4 accent-[#7657FF]"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/8">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[#9299AD] hover:text-[#F4F5FA]"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] disabled:opacity-50 text-sm font-semibold text-white transition-colors"
            >
              {submitting ? c.rooms.creating : t.lobby.createRoom}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
