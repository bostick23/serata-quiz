import { db } from "./index";
import { Timestamp } from "firebase-admin/firestore";

// ---------- Document types ----------

export interface UserDoc {
  email: string;
  passwordHash: string;
  displayName: string;
  role: "host" | "admin";
  emailVerified: boolean;
  createdAt: Timestamp;
  /** Bumped to revoke every existing session (see lib/auth/session-version). Absent = 0. */
  sessionVersion?: number;
  /** Consecutive wrong passwords since the last successful login. */
  failedLogins?: number;
  /** Login refused until this time after too many wrong passwords. */
  lockedUntil?: Timestamp | null;
}

export interface VerificationTokenDoc {
  code: string;
  expiresAt: Timestamp;
  createdAt: Timestamp;
  /** Wrong guesses so far (see lib/auth/one-time-code). */
  attempts?: number;
  /** Credentials chosen by the registration that sent this code, applied when it is verified. */
  passwordHash?: string;
  displayName?: string;
}

export interface PasswordResetTokenDoc {
  code: string;
  expiresAt: Timestamp;
  createdAt: Timestamp;
  /** Wrong guesses so far (see lib/auth/one-time-code). */
  attempts?: number;
}

export interface QuestionDoc {
  ownerId: string | null;
  category: string | null;
  language: string;
  text: string;
  choices: string[];
  correctIndex: number;
  createdAt: Timestamp;
}

export interface GameDoc {
  hostId: string;
  joinCode: string;
  status: "lobby" | "playing" | "finished" | "cancelled";
  language: string;
  numQuestions: number;
  currentQuestionIndex: number;
  createdAt: Timestamp;
  /** Question ids used by the game (lets "avoid repeats" run without N+1 queries). Absent on older games. */
  questionIds?: string[];
}

export interface GameQuestionDoc {
  questionId: string;
  position: number;
  startedAt: Timestamp | null;
  /**
   * Snapshot of the question taken when the game is created, so a game never
   * depends on later edits/deletions of the question bank. Absent on older games.
   */
  category?: string | null;
  text?: string;
  choices?: string[];
  correctIndex?: number;
}

export interface TeamDoc {
  name: string;
  photoUrl: string | null;
  socketId: string | null;
  createdAt: Timestamp;
  /** Secret that lets a player reclaim the team after a reconnect/refresh. Absent on older teams. */
  rejoinToken?: string;
}

export interface AnswerDoc {
  gameQuestionId: string;
  teamId: string;
  chosenIndex: number | null;
  answeredAt: Timestamp;
  score: number;
}

export interface UniqueEmailDoc {
  userId: string;
}

export interface UniqueJoinCodeDoc {
  gameId: string;
}

// ---------- Collection helpers ----------

export const usersCol = () =>
  db.collection("users") as FirebaseFirestore.CollectionReference<UserDoc>;

export const questionsCol = () =>
  db.collection("questions") as FirebaseFirestore.CollectionReference<QuestionDoc>;

export const gamesCol = () =>
  db.collection("games") as FirebaseFirestore.CollectionReference<GameDoc>;

export const gameQuestionsCol = (gameId: string) =>
  db.collection(`games/${gameId}/gameQuestions`) as FirebaseFirestore.CollectionReference<GameQuestionDoc>;

export const teamsCol = (gameId: string) =>
  db.collection(`games/${gameId}/teams`) as FirebaseFirestore.CollectionReference<TeamDoc>;

export const answersCol = (gameId: string) =>
  db.collection(`games/${gameId}/answers`) as FirebaseFirestore.CollectionReference<AnswerDoc>;

export const uniqueEmailsCol = () =>
  db.collection("uniqueEmails") as FirebaseFirestore.CollectionReference<UniqueEmailDoc>;

export const uniqueJoinCodesCol = () =>
  db.collection("uniqueJoinCodes") as FirebaseFirestore.CollectionReference<UniqueJoinCodeDoc>;

export const verificationTokensCol = (userId: string) =>
  db.collection(`users/${userId}/verificationTokens`) as FirebaseFirestore.CollectionReference<VerificationTokenDoc>;

export const passwordResetTokensCol = (userId: string) =>
  db.collection(`users/${userId}/passwordResetTokens`) as FirebaseFirestore.CollectionReference<PasswordResetTokenDoc>;
