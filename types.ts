export type Player = { id: string; name: string; avatar: string; ready: boolean; connected: boolean; score: number; streak: number; answered: boolean };
export type RoomState = {
  code: string; phase: 'lobby' | 'question' | 'reveal' | 'over'; hostId: string; players: Player[];
  settings: { rounds: number; seconds: number }; round: number; total: number; serverNow: number;
  question?: { audio: string; choices: string[]; category: string; endsAt: number };
  reveal?: { correct: number; answer: string; results: Record<string, { choice: number; points: number; streak: number }> };
};
