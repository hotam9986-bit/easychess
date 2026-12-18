export type Language = 'en' | 'uz' | 'ru';

export type TimeCategory = 'bullet' | 'blitz' | 'rapid' | 'classical';

export type PieceColor = 'w' | 'b';

export type BoardThemeId =
  | 'classic'
  | 'wood'
  | 'marble'
  | 'ocean'
  | 'midnight'
  | 'purple-neon';

export type PieceSetId = 'classic' | 'modern' | 'minimal' | 'tournament';

export type AiDifficultyId =
  | 'beginner'
  | 'easy'
  | 'intermediate'
  | 'advanced'
  | 'expert'
  | 'master';

export type TournamentFormat = 'arena' | 'swiss' | 'knockout';

export interface TimeControl {
  id: string;
  label: string;
  initialMs: number;
  incrementMs: number;
  category: TimeCategory;
}

export interface RatingsMap {
  bullet: number;
  blitz: number;
  rapid: number;
  classical: number;
}

export interface PlayerProfile {
  uid: string;
  username: string;
  usernameLower: string;
  playerId: string;
  avatar: string;
  country: string;
  bio: string;
  ratings: RatingsMap;
  highestRating: number;
  totalGames: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  puzzleRating: number;
  puzzleStreak: number;
  isPublic: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PrivateUserInfo {
  uid: string;
  email: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended' | 'banned';
  allowFriendRequests: boolean;
  allowMessages: boolean;
  showOnlineStatus: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoomPlayer {
  uid: string;
  username: string;
  rating: number;
  avatar: string;
  color: PieceColor | 'spectator' | 'unassigned';
  ready: boolean;
  connected: boolean;
}

export interface RoomSummary {
  code: string;
  name: string;
  hostUid: string;
  hostUsername: string;
  hostRating: number;
  timeControl: TimeControl;
  isPrivate: boolean;
  hasPassword: boolean;
  allowSpectators: boolean;
  allowChat: boolean;
  friendsOnly: boolean;
  maxPlayers: number;
  playerCount: number;
  spectatorCount: number;
  status: 'waiting' | 'playing' | 'finished';
  gameId: string | null;
  createdAt: number;
}

export interface RoomDetail extends RoomSummary {
  white: RoomPlayer | null;
  black: RoomPlayer | null;
  spectators: RoomPlayer[];
  colorPreference: 'random' | 'w' | 'b';
  expiresAt: number;
}

export interface MoveRecord {
  ply: number;
  san: string;
  from: string;
  to: string;
  promotion?: string;
  fen: string;
  timestamp: number;
  whiteMs: number;
  blackMs: number;
}

export interface GamePlayerInfo {
  uid: string;
  username: string;
  rating: number;
  avatar: string;
  connected: boolean;
  disconnectedAt: number | null;
}

export type GameResultReason =
  | 'checkmate'
  | 'resignation'
  | 'timeout'
  | 'stalemate'
  | 'threefold_repetition'
  | 'insufficient_material'
  | 'fifty_move_rule'
  | 'draw_agreement'
  | 'abandonment';

export interface LiveGameState {
  id: string;
  roomCode: string | null;
  mode: 'multiplayer' | 'matchmaking' | 'tournament';
  rated: boolean;
  timeControl: TimeControl;
  fen: string;
  pgn: string;
  turn: PieceColor;
  ply: number;
  moves: MoveRecord[];
  white: GamePlayerInfo;
  black: GamePlayerInfo;
  whiteMs: number;
  blackMs: number;
  clockRunning: boolean;
  lastTickAt: number;
  status: 'active' | 'finished';
  winner: 'white' | 'black' | 'draw' | null;
  reason: GameResultReason | null;
  drawOfferFrom: PieceColor | null;
  rematchVotes: string[];
  allowChat: boolean;
  allowSpectators: boolean;
  spectatorCount: number;
  whiteRatingDelta: number;
  blackRatingDelta: number;
  startedAt: number;
  finishedAt: number | null;
  resultSignature?: string;
}

export interface ChatMessageItem {
  id: string;
  roomId: string;
  uid: string;
  username: string;
  text: string;
  isSpectator: boolean;
  timestamp: number;
}

export interface RecordedGame {
  id: string;
  mode: 'multiplayer' | 'ai' | 'tournament';
  category: TimeCategory;
  timeControl: string;
  whiteUid: string;
  whiteUsername: string;
  whiteRating: number;
  blackUid: string;
  blackUsername: string;
  blackRating: number;
  winner: 'white' | 'black' | 'draw';
  reason: string;
  status: 'finished';
  pgn: string;
  finalFen: string;
  moveCount: number;
  whiteRatingDelta: number;
  blackRatingDelta: number;
  isPublic: boolean;
  ownerUid: string;
  createdAt?: unknown;
}

export interface PuzzleDefinition {
  id: string;
  title: string;
  theme: 'mate' | 'fork' | 'pin' | 'skewer' | 'discovered' | 'tactics';
  difficulty: 'beginner' | 'intermediate' | 'advanced' | 'master';
  rating: number;
  fen: string;
  /** UCI moves alternating [playerMove, opponentReply, playerMove, ...] */
  solution: string[];
  description: string;
}

export interface MoveAnalysis {
  ply: number;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  evalBeforeCp: number;
  evalAfterCp: number;
  mateBefore: number | null;
  mateAfter: number | null;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  cpLoss: number;
  classification:
    | 'best'
    | 'excellent'
    | 'good'
    | 'inaccuracy'
    | 'mistake'
    | 'blunder'
    | 'book';
}

export interface TournamentParticipant {
  uid: string;
  username: string;
  rating: number;
  score: number;
  wins: number;
  draws: number;
  losses: number;
  buchholz: number;
  joinedAt?: unknown;
}

export interface TournamentPairing {
  board: number;
  whiteUid: string;
  whiteUsername: string;
  whiteRating: number;
  blackUid: string | null; // null = BYE
  blackUsername: string;
  blackRating: number;
  result: 'pending' | '1-0' | '0-1' | '1/2-1/2' | 'bye';
  gameId: string | null;
}

export interface TournamentDoc {
  id: string;
  name: string;
  description: string;
  format: TournamentFormat;
  timeControl: string;
  category: TimeCategory;
  maxParticipants: number;
  participantCount: number;
  isPrivate: boolean;
  status: 'open' | 'active' | 'finished';
  ownerUid: string;
  ownerUsername: string;
  currentRound: number;
  totalRounds: number;
  startsAt: string;
  winnerUsername: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  category: 'wins' | 'games' | 'streak' | 'puzzles' | 'rating' | 'tournaments';
}

export interface PlatformStats {
  registeredPlayers: number;
  onlinePlayers: number;
  activeGames: number;
  completedMatches: number;
}
