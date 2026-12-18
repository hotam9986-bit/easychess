import { create } from 'zustand';
import type { User } from 'firebase/auth';
import type { PlayerProfile, PrivateUserInfo } from '../../shared/types';
import { isAdminEmail } from '../../shared/constants';

interface AuthState {
  ready: boolean;
  user: User | null;
  profile: PlayerProfile | null;
  privateInfo: PrivateUserInfo | null;
  isAdmin: boolean;
  setAuth: (data: {
    user: User | null;
    profile: PlayerProfile | null;
    privateInfo: PrivateUserInfo | null;
    isAdmin?: boolean;
  }) => void;
  setProfile: (profile: PlayerProfile | null) => void;
  setPrivateInfo: (privateInfo: PrivateUserInfo | null) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  ready: false,
  user: null,
  profile: null,
  privateInfo: null,
  isAdmin: false,
  setAuth: ({ user, profile, privateInfo }) =>
    set({
      ready: true,
      user,
      profile,
      privateInfo,
      isAdmin: isAdminEmail(user?.email, user?.emailVerified),
    }),
  setProfile: (profile) => set({ profile }),
  setPrivateInfo: (privateInfo) => set({ privateInfo }),
}));
