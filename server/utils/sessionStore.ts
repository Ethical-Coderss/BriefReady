import { randomUUID } from 'node:crypto';
import {
  sessionSchema,
  type ProjectClassification,
  type ProjectSession,
  type RequirementExtraction
} from '../schemas/project.schema';
import { ConflictError, NotFoundError } from './errorHandler';

// Deliberately in-memory: sessions disappear on restart. See README.
const sessions = new Map<string, ProjectSession>();
const revisions = new Map<string, number>();
const tails = new Map<string, Promise<void>>();
export const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const TTL_MS = SESSION_TTL_MS;
const MAX_SESSIONS = 200;
const EXPIRED = 'This session is unknown or has expired. Analyse the project again.';

const writeGates = new Map<string, () => Promise<void>>();

/** Test hook for one session. Production leaves this unset. */
export function setSessionWriteGate(id: string, next: (() => Promise<void>) | null): void {
  if (next) writeGates.set(id, next);
  else writeGates.delete(id);
}

export async function awaitSessionWriteGate(id: string): Promise<void> {
  const gate = writeGates.get(id);
  if (gate) await gate();
}

/**
 * Run session work one request at a time.
 * A later request waits for the earlier one to finish, then reads the saved session.
 */
export function withSessionLock<T>(id: string, work: () => Promise<T>): Promise<T> {
  const previous = tails.get(id) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(work);
  const settled = run.then(() => undefined, () => undefined);
  tails.set(id, settled);
  // Do not retain one promise per session forever. Keep the tail while work is
  // queued, then remove only the latest tail so concurrent writes stay ordered.
  void settled.then(() => {
    if (tails.get(id) === settled) tails.delete(id);
  });
  return run;
}

/** Internal diagnostic used by regression tests; not exposed through the API. */
export function pendingSessionLockCount(): number {
  return tails.size;
}

function prune(): void {
  const cutoff = Date.now() - TTL_MS;
  for (const [id, session] of sessions) {
    if (Date.parse(session.updatedAt) < cutoff) {
      sessions.delete(id);
      revisions.delete(id);
    }
  }
  while (sessions.size > MAX_SESSIONS) {
    const oldest = [...sessions.entries()].sort(
      (a, b) => Date.parse(a[1].updatedAt) - Date.parse(b[1].updatedAt)
    )[0];
    if (!oldest) break;
    sessions.delete(oldest[0]);
    revisions.delete(oldest[0]);
  }
}

export function createSession(
  request: string,
  classification: ProjectClassification,
  requirements: RequirementExtraction
): ProjectSession {
  prune();
  const now = new Date().toISOString();
  const session = sessionSchema.parse({
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    originalRequest: request,
    classification,
    requirements
  });
  sessions.set(session.id, session);
  revisions.set(session.id, 0);
  return session;
}

export function currentRevision(id: string): number {
  return revisions.get(id) ?? 0;
}

export function getSession(id: string): ProjectSession {
  prune();
  const session = sessions.get(id);
  if (!session) throw new NotFoundError(EXPIRED);
  session.updatedAt = new Date().toISOString();
  return session;
}

/** Move a session into the past so the next read treats it as expired. */
export function ageSession(id: string, ageMs: number): void {
  const session = sessions.get(id);
  if (!session) throw new NotFoundError(EXPIRED);
  session.updatedAt = new Date(Date.now() - ageMs).toISOString();
}

export function deleteSession(id: string): boolean {
  revisions.delete(id);
  return sessions.delete(id);
}

export function saveSession(session: ProjectSession, expectedRevision?: number): ProjectSession {
  prune();
  const stored = sessions.get(session.id);
  if (!stored) throw new NotFoundError(EXPIRED);
  const revision = revisions.get(session.id) ?? 0;
  if (expectedRevision !== undefined && expectedRevision !== revision) {
    throw new ConflictError('This session was updated by a newer request. Submit the latest answer again.');
  }
  const updated = sessionSchema.parse({ ...session, updatedAt: new Date().toISOString() });
  sessions.set(updated.id, updated);
  revisions.set(updated.id, revision + 1);
  return updated;
}
