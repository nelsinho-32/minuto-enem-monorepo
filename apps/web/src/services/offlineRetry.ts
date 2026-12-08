/**
 * Política pura (sem dependências de React/Zustand) de retry com backoff exponencial
 * para a fila offline. Testável de forma determinística.
 */
export const OFFLINE_MAX_ATTEMPTS = 8;
export const OFFLINE_BASE_DELAY_MS = 2_000;
export const OFFLINE_MAX_DELAY_MS = 5 * 60_000;

export interface RetryMeta {
  attempts: number;
  nextRetryAt: number;
  lastError?: string;
}

export type OfflineSyncUiState = 'IDLE' | 'SYNCING' | 'PENDING' | 'WAITING_RETRY' | 'FAILED';

/** Atraso exponencial limitado: base * 2^(tentativa-1), com teto. */
export function computeBackoffDelayMs(attempts: number): number {
  const safe = Math.max(1, Math.floor(attempts));
  return Math.min(OFFLINE_MAX_DELAY_MS, OFFLINE_BASE_DELAY_MS * 2 ** (safe - 1));
}

export function registerFailure(
  previous: RetryMeta | undefined,
  now: number,
  error?: string
): RetryMeta {
  const attempts = (previous?.attempts ?? 0) + 1;
  return {
    attempts,
    nextRetryAt: now + computeBackoffDelayMs(attempts),
    lastError: error,
  };
}

export function isExhausted(meta: RetryMeta | undefined): boolean {
  return (meta?.attempts ?? 0) >= OFFLINE_MAX_ATTEMPTS;
}

export function isDue(meta: RetryMeta | undefined, now: number): boolean {
  if (!meta) return true;
  if (isExhausted(meta)) return false;
  return meta.nextRetryAt <= now;
}

/** Estado legível para exibir ao usuário. */
export function deriveSyncUiState(params: {
  queueSize: number;
  isSyncing: boolean;
  retryMeta: Record<string, RetryMeta>;
  now: number;
}): OfflineSyncUiState {
  if (params.isSyncing) return 'SYNCING';
  if (params.queueSize === 0) return 'IDLE';
  const metas = Object.values(params.retryMeta);
  if (metas.some(isExhausted)) return 'FAILED';
  if (metas.some((m) => m.nextRetryAt > params.now)) return 'WAITING_RETRY';
  return 'PENDING';
}

export const SYNC_UI_LABELS: Record<OfflineSyncUiState, string> = {
  IDLE: 'Tudo sincronizado',
  SYNCING: 'Sincronizando…',
  PENDING: 'Alterações pendentes de envio',
  WAITING_RETRY: 'Sem conexão estável — nova tentativa em instantes',
  FAILED: 'Falha ao sincronizar — toque para tentar novamente',
};
