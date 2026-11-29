import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import { useTheme } from '@/hooks/use-theme';
import type {
  AiQuotaBucketMetric,
  SchoolAiUsageResponse,
} from '@minuto-enem/shared';

function formatNumber(n: number): string {
  return Number(n || 0).toLocaleString('pt-BR');
}

function getBarColor(bucket: AiQuotaBucketMetric): string {
  if (bucket.isExhausted) return '#DC2626';
  if (bucket.isNearLimit) return '#D97706';
  return '#10B981';
}

export function SchoolAiQuotaCard() {
  const theme = useTheme();

  const { data, isLoading, refetch, isFetching } =
    useQuery<SchoolAiUsageResponse>({
      queryKey: ['school-ai-usage'],
      queryFn: () => api.get<SchoolAiUsageResponse>('/ai/usage/school'),
    });

  if (isLoading) {
    return (
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.loadingBox}>
          <ActivityIndicator size="small" color="#7C3AED" />
          <Text style={[styles.loadingText, { color: theme.textMuted }]}>
            Carregando métricas de uso e cotas de IA...
          </Text>
        </View>
      </View>
    );
  }

  if (!data) return null;

  const quotaRows: Array<{
    key: string;
    label: string;
    icon: string;
    bucket: AiQuotaBucketMetric;
    unitLabel?: string;
  }> = [
    {
      key: 'essay',
      label: 'Pré-correção de Redações (HITL)',
      icon: 'pen-fancy',
      bucket: data.quotas.essayPregrade,
      unitLabel: 'redações',
    },
    {
      key: 'tutor',
      label: 'Consultas ao Tutor Socrático',
      icon: 'graduation-cap',
      bucket: data.quotas.tutorCalls,
      unitLabel: 'consultas',
    },
    {
      key: 'analyst',
      label: 'Diagnósticos Pedagógicos & Resumos',
      icon: 'chart-line',
      bucket: data.quotas.analystCalls,
      unitLabel: 'análises',
    },
    {
      key: 'tokens',
      label: 'Orçamento Mensal de Tokens',
      icon: 'microchip',
      bucket: data.quotas.tokenBudget,
      unitLabel: 'tokens',
    },
  ];

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: data.isAnyQuotaExhausted
            ? '#FCA5A5'
            : data.hasWarning80Percent
            ? '#FCD34D'
            : theme.border,
        },
      ]}
    >
      {/* Cabeçalho */}
      <View style={styles.headerRow}>
        <View style={styles.titleArea}>
          <View style={styles.iconCircle}>
            <FontAwesome5 name="robot" size={15} color="#7C3AED" />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={[styles.title, { color: theme.text }]}>
                Uso e Cotas de IA ({data.periodMonth})
              </Text>
              <View
                style={[
                  styles.planBadge,
                  {
                    backgroundColor:
                      data.aiPlanTier === 'PRO' ? '#EDE9FE' : '#E0F2FE',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.planBadgeText,
                    {
                      color: data.aiPlanTier === 'PRO' ? '#6D28D9' : '#0369A1',
                    },
                  ]}
                >
                  Plano {data.aiPlanTier}
                </Text>
              </View>
            </View>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Monitoramento em tempo real de chamadas, tokens, latência e limites mensais da instituição
            </Text>
          </View>
        </View>

        <TouchableOpacity
          onPress={() => refetch()}
          disabled={isFetching}
          style={[styles.refreshBtn, { backgroundColor: theme.surfaceMuted }]}
        >
          <FontAwesome5 name="sync-alt" size={12} color="#7C3AED" />
        </TouchableOpacity>
      </View>

      {/* Alerta visual ao atingir >= 80% ou 100% */}
      {(data.hasWarning80Percent || data.isAnyQuotaExhausted) && (
        <View
          style={[
            styles.alertBanner,
            {
              backgroundColor: data.isAnyQuotaExhausted ? '#FEF2F2' : '#FFFBEB',
              borderColor: data.isAnyQuotaExhausted ? '#FCA5A5' : '#FCD34D',
            },
          ]}
        >
          <FontAwesome5
            name="exclamation-triangle"
            size={14}
            color={data.isAnyQuotaExhausted ? '#DC2626' : '#D97706'}
            style={{ marginTop: 2 }}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text
              style={{
                fontSize: 12.5,
                fontWeight: '800',
                color: data.isAnyQuotaExhausted ? '#991B1B' : '#92400E',
              }}
            >
              {data.isAnyQuotaExhausted
                ? 'Limite de IA Atingido (100%) — Solicite Upgrade de Cota'
                : 'Alerta de Consumo de IA (Acima de 80% da Cota Mensal)'}
            </Text>
            {data.alerts.map((al, i) => (
              <Text
                key={`al-${i}`}
                style={{
                  fontSize: 11.5,
                  color: data.isAnyQuotaExhausted ? '#B91C1C' : '#B45309',
                }}
              >
                • {al}
              </Text>
            ))}
          </View>
        </View>
      )}

      {/* Resumo Rápido de Observabilidade */}
      <View style={styles.metricsStrip}>
        <View
          style={[
            styles.metricBox,
            { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.metricValue, { color: theme.text }]}>
            {formatNumber(data.totals.totalCalls)}
          </Text>
          <Text style={[styles.metricLabel, { color: theme.textMuted }]}>
            Chamadas no Mês
          </Text>
        </View>

        <View
          style={[
            styles.metricBox,
            { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.metricValue, { color: '#0284C7' }]}>
            {data.totals.avgLatencyMs} ms
          </Text>
          <Text style={[styles.metricLabel, { color: theme.textMuted }]}>
            Latência Média
          </Text>
        </View>

        <View
          style={[
            styles.metricBox,
            { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
          ]}
        >
          <Text
            style={[
              styles.metricValue,
              {
                color: data.totals.errorRatePercent > 5 ? '#DC2626' : '#16A34A',
              },
            ]}
          >
            {data.totals.errorRatePercent}%
          </Text>
          <Text style={[styles.metricLabel, { color: theme.textMuted }]}>
            Taxa de Erro
          </Text>
        </View>

        <View
          style={[
            styles.metricBox,
            { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.metricValue, { color: '#7C3AED' }]}>
            R$ {data.totals.estimatedCostBrl.toFixed(2)}
          </Text>
          <Text style={[styles.metricLabel, { color: theme.textMuted }]}>
            Custo Est. (US$ {data.totals.estimatedCostUsd.toFixed(3)})
          </Text>
        </View>
      </View>

      {/* Barras de Progresso por Cota */}
      <View style={styles.quotasGrid}>
        {quotaRows.map((row) => {
          const barColor = getBarColor(row.bucket);
          const clampedPct = Math.min(100, Math.max(0, row.bucket.usagePercent));
          return (
            <View
              key={row.key}
              style={[
                styles.quotaItem,
                { borderColor: theme.border, backgroundColor: theme.background },
              ]}
            >
              <View style={styles.quotaHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 }}>
                  <FontAwesome5 name={row.icon} size={11} color={barColor} />
                  <Text
                    style={[styles.quotaLabel, { color: theme.text }]}
                    numberOfLines={1}
                  >
                    {row.label}
                  </Text>
                </View>
                <Text style={[styles.quotaPct, { color: barColor }]}>
                  {row.bucket.usagePercent}%
                </Text>
              </View>

              <View
                style={[
                  styles.progressTrack,
                  { backgroundColor: theme.surfaceMuted },
                ]}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${clampedPct}%`,
                      backgroundColor: barColor,
                    },
                  ]}
                />
              </View>

              <Text style={[styles.quotaFoot, { color: theme.textMuted }]}>
                {formatNumber(row.bucket.used)} de {formatNumber(row.bucket.limit)}{' '}
                {row.unitLabel} utilizados
              </Text>
            </View>
          );
        })}
      </View>

      {/* Breakdown por Agente */}
      {data.byAgent.length > 0 && (
        <View style={[styles.breakdownSection, { borderTopColor: theme.border }]}>
          <Text style={[styles.breakdownTitle, { color: theme.textMuted }]}>
            DETALHAMENTO POR AGENTE NO MÊS
          </Text>
          {data.byAgent.map((ag) => (
            <View key={ag.agentName} style={styles.agentRow}>
              <Text
                style={[styles.agentNameText, { color: theme.text }]}
                numberOfLines={1}
              >
                {ag.agentName}
              </Text>
              <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
                {ag.totalCalls} cham. • {formatNumber(ag.totalTokens)} tok •{' '}
                {ag.avgLatencyMs}ms • R$ {ag.estimatedCostBrl.toFixed(2)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 18,
    marginBottom: 20,
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
  },
  loadingText: {
    fontSize: 13,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  titleArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  planBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  planBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  refreshBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  metricsStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  metricBox: {
    flex: 1,
    minWidth: 120,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  metricValue: {
    fontSize: 16,
    fontWeight: '900',
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  quotasGrid: {
    gap: 10,
  },
  quotaItem: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  quotaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  quotaLabel: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  quotaPct: {
    fontSize: 12.5,
    fontWeight: '900',
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  quotaFoot: {
    fontSize: 11,
    marginTop: 5,
  },
  breakdownSection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    gap: 6,
  },
  breakdownTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  agentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  agentNameText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
