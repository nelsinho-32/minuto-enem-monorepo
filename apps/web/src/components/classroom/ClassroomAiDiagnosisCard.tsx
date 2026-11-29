import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { FontAwesome5 } from '@expo/vector-icons';
import { api } from '@/services/api';
import { useTheme } from '@/hooks/use-theme';
import type { ClassroomInterventionResponse } from '@minuto-enem/shared';

interface ClassroomAiDiagnosisCardProps {
  classroomId: string;
}

export function ClassroomAiDiagnosisCard({
  classroomId,
}: ClassroomAiDiagnosisCardProps) {
  const theme = useTheme();
  const router = useRouter();

  const [loading, setLoading] = useState(false);
  const [diagnosis, setDiagnosis] =
    useState<ClassroomInterventionResponse | null>(null);

  const handleGenerateDiagnosis = async () => {
    if (!classroomId || loading) return;
    setLoading(true);
    try {
      const res = await api.post<ClassroomInterventionResponse>(
        `/ai/classrooms/${classroomId}/intervention`,
        {}
      );
      setDiagnosis(res);
    } catch (err: any) {
      Alert.alert(
        'Erro no Diagnóstico Inteligente',
        err?.message ||
          'Não foi possível gerar o diagnóstico pedagógico da turma no momento.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleOpenTaskBuilderWithSuggestions = () => {
    if (!diagnosis) return;
    const { suggestedTaskDraft } = diagnosis;
    router.push({
      pathname: '/classes/tasks' as any,
      params: {
        classId: classroomId,
        openNewTask: '1',
        suggestedTitle: suggestedTaskDraft.suggestedTitle,
        suggestedSubject: suggestedTaskDraft.suggestedSubject,
        suggestedTopic: suggestedTaskDraft.suggestedTopic,
        suggestedQuestionIds: suggestedTaskDraft.questionIds.join(','),
      },
    });
  };

  const getStatusBadge = (
    status?: ClassroomInterventionResponse['overallHealthStatus']
  ) => {
    switch (status) {
      case 'EXCELLENT':
        return { label: 'Excelente', bg: '#DCFCE7', color: '#15803D' };
      case 'GOOD':
        return { label: 'Bom Ritmo', bg: '#E0F2FE', color: '#0369A1' };
      case 'CRITICAL':
        return { label: 'Atenção Crítica', bg: '#FEE2E2', color: '#B91C1C' };
      default:
        return { label: 'Monitoramento', bg: '#FEF3C7', color: '#B45309' };
    }
  };

  const statusBadge = getStatusBadge(diagnosis?.overallHealthStatus);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.isDark ? '#1E293B' : '#FAF5FF',
          borderColor: theme.isDark ? '#6D28D9' : '#D8B4FE',
        },
      ]}
    >
      {/* Cabeçalho do Card */}
      <View style={styles.headerRow}>
        <View style={styles.iconCircle}>
          <FontAwesome5 name="brain" size={16} color="#7C3AED" />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text style={[styles.title, { color: theme.text }]}>
              Diagnóstico Inteligente (IA)
            </Text>
            {diagnosis && (
              <View style={[styles.statusPill, { backgroundColor: statusBadge.bg }]}>
                <Text style={[styles.statusPillText, { color: statusBadge.color }]}>
                  {statusBadge.label}
                </Text>
              </View>
            )}
          </View>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Analisa gargalos da turma, alunos em risco de evasão e seleciona questões de reforço.
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.generateBtn, loading && { opacity: 0.7 }]}
          onPress={handleGenerateDiagnosis}
          disabled={loading}
          activeOpacity={0.85}
        >
          {loading ? (
            <>
              <ActivityIndicator size="small" color="#FFFFFF" />
              <Text style={styles.generateBtnText}>Analisando...</Text>
            </>
          ) : (
            <>
              <FontAwesome5
                name={diagnosis ? 'sync-alt' : 'magic'}
                size={12}
                color="#FFFFFF"
              />
              <Text style={styles.generateBtnText}>
                {diagnosis ? 'Atualizar IA' : 'Gerar Diagnóstico'}
              </Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Resultado Estruturado do Diagnóstico */}
      {diagnosis && (
        <View style={styles.resultContainer}>
          {/* 1. Resumo Executivo */}
          <View
            style={[
              styles.sectionBox,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={styles.sectionTitle}>Resumo Executivo da Turma</Text>
            <Text style={[styles.executiveText, { color: theme.text }]}>
              {diagnosis.executiveSummary}
            </Text>
          </View>

          {/* 2. Os 3 Principais Gargalos */}
          {diagnosis.topBottlenecks.length > 0 && (
            <View
              style={[
                styles.sectionBox,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={styles.sectionTitle}>
                3 Principais Gargalos Pedagógicos
              </Text>
              {diagnosis.topBottlenecks.map((b, idx) => (
                <View key={`bn-${idx}`} style={styles.bottleneckRow}>
                  <View style={styles.bottleneckHeader}>
                    <Text style={[styles.bottleneckTopic, { color: theme.text }]}>
                      {idx + 1}. {b.subject} — {b.topic}
                    </Text>
                    <View style={styles.errorBadge}>
                      <Text style={styles.errorBadgeText}>
                        {b.errorRatePercent}% erro
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.bottleneckRec, { color: theme.textMuted }]}>
                    {b.pedagogicalRecommendation}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* 3. Alunos em Risco */}
          <View
            style={[
              styles.sectionBox,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={styles.sectionTitle}>
              Alunos em Risco / Queda de Ritmo ({diagnosis.atRiskStudents.length})
            </Text>
            {diagnosis.atRiskStudents.length === 0 ? (
              <Text style={{ fontSize: 12, color: '#16A34A', fontWeight: '700' }}>
                ✓ Nenhum aluno com alerta crítico de inatividade ou baixa acurácia.
              </Text>
            ) : (
              diagnosis.atRiskStudents.slice(0, 5).map((st) => (
                <View key={st.studentId} style={styles.riskStudentRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.riskStudentName, { color: theme.text }]}>
                      {st.name}
                    </Text>
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>
                      {st.reasons.join(' • ')}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.riskLevelPill,
                      {
                        backgroundColor:
                          st.riskLevel === 'HIGH' ? '#FEE2E2' : '#FEF3C7',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: '800',
                        color: st.riskLevel === 'HIGH' ? '#B91C1C' : '#B45309',
                      }}
                    >
                      {st.riskLevel === 'HIGH' ? 'ALTO RISCO' : 'ATENÇÃO'}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>

          {/* 4. Questões Sugeridas & Botão de Criação de Tarefa Pré-populada */}
          <View
            style={[
              styles.suggestedTaskBox,
              {
                backgroundColor: theme.isDark ? '#0F172A' : '#F3E8FF',
                borderColor: '#C4B5FD',
              },
            ]}
          >
            <View style={{ marginBottom: 10 }}>
              <Text style={styles.suggestedTaskLabel}>
                LISTA DE INTERVENÇÃO RECOMENDADA ({diagnosis.suggestedTaskDraft.questions.length} QUESTÕES)
              </Text>
              <Text style={[styles.suggestedTaskTitle, { color: theme.text }]}>
                {diagnosis.suggestedTaskDraft.suggestedTitle}
              </Text>
              {diagnosis.suggestedTaskDraft.questions.slice(0, 3).map((q, qIdx) => (
                <Text
                  key={q.id}
                  numberOfLines={1}
                  style={{ fontSize: 11.5, color: theme.textMuted, marginTop: 3 }}
                >
                  • [{q.subject} {q.year || ''}] {q.topic}: {q.text}
                </Text>
              ))}
            </View>

            <TouchableOpacity
              style={styles.createTaskBtn}
              onPress={handleOpenTaskBuilderWithSuggestions}
              activeOpacity={0.85}
            >
              <FontAwesome5 name="tasks" size={13} color="#FFFFFF" />
              <Text style={styles.createTaskBtnText}>
                Criar Tarefa com Questões Sugeridas
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 16,
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#EDE9FE',
    borderWidth: 1,
    borderColor: '#C4B5FD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  generateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#7C3AED',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  generateBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  resultContainer: {
    marginTop: 14,
    gap: 10,
  },
  sectionBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6D28D9',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  executiveText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  bottleneckRow: {
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148,163,184,0.2)',
    gap: 3,
  },
  bottleneckHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bottleneckTopic: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '800',
  },
  errorBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  errorBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B91C1C',
  },
  bottleneckRec: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  riskStudentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148,163,184,0.2)',
  },
  riskStudentName: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  riskLevelPill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  suggestedTaskBox: {
    borderRadius: 12,
    borderWidth: 1.5,
    padding: 12,
  },
  suggestedTaskLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6D28D9',
    letterSpacing: 0.5,
  },
  suggestedTaskTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    marginTop: 2,
  },
  createTaskBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#7C3AED',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  createTaskBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
