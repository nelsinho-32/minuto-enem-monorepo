import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { useThemedStyles } from '@/hooks/use-theme';
import { useUserStore } from '@/store/useUserStore';
import { useOfflineQueueStore } from '@/store/useOfflineQueueStore';
import { deriveSyncUiState, SYNC_UI_LABELS } from '@/services/offlineRetry';

/**
 * Barra discreta que exibe o estado real de sincronização offline
 * (pendente, sincronizando, aguardando backoff ou falha com opção de retry manual).
 */
export function OfflineSyncStatusBanner() {
  const styles = useThemedStyles(baseStyles);
  const token = useUserStore((state) => state.token);
  const queue = useOfflineQueueStore((state) => state.queue);
  const isSyncing = useOfflineQueueStore((state) => state.isSyncing);
  const retryMeta = useOfflineQueueStore((state) => state.retryMeta);
  const retryFailedActions = useOfflineQueueStore((state) => state.retryFailedActions);
  const flushQueue = useOfflineQueueStore((state) => state.flushQueue);

  const uiState = useMemo(
    () =>
      deriveSyncUiState({
        queueSize: queue.length,
        isSyncing,
        retryMeta,
        now: Date.now(),
      }),
    [queue.length, isSyncing, retryMeta]
  );

  if (!token || uiState === 'IDLE') {
    return null;
  }

  const label = SYNC_UI_LABELS[uiState];
  const isFailed = uiState === 'FAILED';
  const isWaiting = uiState === 'WAITING_RETRY';

  const handleRetryPress = () => {
    if (isSyncing) return;
    retryFailedActions();
    void flushQueue();
  };

  return (
    <TouchableOpacity
      activeOpacity={isSyncing ? 1 : 0.85}
      onPress={handleRetryPress}
      style={[
        styles.banner,
        isFailed ? styles.bannerFailed : isWaiting ? styles.bannerWarning : styles.bannerInfo,
      ]}
    >
      <View style={styles.leftRow}>
        {isSyncing ? (
          <ActivityIndicator size="small" color="#0284C7" />
        ) : (
          <FontAwesome5
            name={isFailed ? 'exclamation-triangle' : 'cloud-upload-alt'}
            size={13}
            color={isFailed ? '#DC2626' : isWaiting ? '#B45309' : '#0284C7'}
          />
        )}
        <Text
          style={[
            styles.text,
            isFailed ? styles.textFailed : isWaiting ? styles.textWarning : styles.textInfo,
          ]}
          numberOfLines={1}
        >
          {label} ({queue.length})
        </Text>
      </View>
      {!isSyncing && <Text style={styles.actionText}>Sincronizar</Text>}
    </TouchableOpacity>
  );
}

const baseStyles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  bannerInfo: {
    backgroundColor: '#F0F9FF',
    borderTopColor: '#BAE6FD',
  },
  bannerWarning: {
    backgroundColor: '#FEF3C7',
    borderTopColor: '#FDE68A',
  },
  bannerFailed: {
    backgroundColor: '#FEE2E2',
    borderTopColor: '#FECACA',
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  textInfo: { color: '#0369A1' },
  textWarning: { color: '#92400E' },
  textFailed: { color: '#B91C1C' },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
    marginLeft: 8,
  },
});
