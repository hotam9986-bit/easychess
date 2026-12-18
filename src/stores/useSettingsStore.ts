import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { BoardThemeId, Language, PieceSetId } from '../../shared/types';

export type ThemeMode = 'dark' | 'light';

export interface SettingsState {
  language: Language;
  themeMode: ThemeMode;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  soundEnabled: boolean;
  showCoordinates: boolean;
  showLegalMoves: boolean;
  animatePieces: boolean;
  highContrast: boolean;
  reducedMotion: boolean;
  confirmResign: boolean;
  enablePremoves: boolean;
  moveInput: 'both' | 'click' | 'drag';
  notifyFriendRequests: boolean;
  notifyGameInvites: boolean;
  notifyTournaments: boolean;
  notifyAchievements: boolean;
  setLanguage: (language: Language) => void;
  setThemeMode: (themeMode: ThemeMode) => void;
  toggleThemeMode: () => void;
  setBoardTheme: (boardTheme: BoardThemeId) => void;
  setPieceSet: (pieceSet: PieceSetId) => void;
  update: (partial: Partial<SettingsState>) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      language: 'en',
      themeMode: 'dark',
      boardTheme: 'midnight',
      pieceSet: 'classic',
      soundEnabled: true,
      showCoordinates: true,
      showLegalMoves: true,
      animatePieces: true,
      highContrast: false,
      reducedMotion: false,
      confirmResign: true,
      enablePremoves: true,
      moveInput: 'both',
      notifyFriendRequests: true,
      notifyGameInvites: true,
      notifyTournaments: true,
      notifyAchievements: true,
      setLanguage: (language) => set({ language }),
      setThemeMode: (themeMode) => set({ themeMode }),
      toggleThemeMode: () =>
        set((state) => ({ themeMode: state.themeMode === 'dark' ? 'light' : 'dark' })),
      setBoardTheme: (boardTheme) => set({ boardTheme }),
      setPieceSet: (pieceSet) => set({ pieceSet }),
      update: (partial) => set(partial),
    }),
    {
      name: 'easychess-preferences',
      partialize: (state) => ({
        language: state.language,
        themeMode: state.themeMode,
        boardTheme: state.boardTheme,
        pieceSet: state.pieceSet,
        soundEnabled: state.soundEnabled,
        showCoordinates: state.showCoordinates,
        showLegalMoves: state.showLegalMoves,
        animatePieces: state.animatePieces,
        highContrast: state.highContrast,
        reducedMotion: state.reducedMotion,
        confirmResign: state.confirmResign,
        enablePremoves: state.enablePremoves,
        moveInput: state.moveInput,
        notifyFriendRequests: state.notifyFriendRequests,
        notifyGameInvites: state.notifyGameInvites,
        notifyTournaments: state.notifyTournaments,
        notifyAchievements: state.notifyAchievements,
      }),
    }
  )
);
