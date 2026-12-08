import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { KpiCard } from '@/components/b2b/KpiCard';
import { SchoolAiQuotaCard } from '@/components/b2b/SchoolAiQuotaCard';
import { AcademicCalendarSection } from '@/components/b2b/AcademicCalendarSection';
import type { SchoolDashboardStyles } from './school-dashboard.styles';
import type {
  SchoolAreaAccuracyStat,
  SchoolClassroomComparison,
  SchoolMetrics,
} from './school-dashboard.types';

export interface SchoolOverviewSectionProps {
  styles: SchoolDashboardStyles;
  metrics?: SchoolMetrics;
  areas: Array<[string, SchoolAreaAccuracyStat]>;
  overallAccuracy: number;
  totalQuestionsResolved: number;
  classrooms: SchoolClassroomComparison[];
  onOpenClassroomModal: () => void;
  onNavigateToClassroom: (classroomId: string) => void;
}

export function SchoolOverviewSection({
  styles,
  metrics,
  areas,
  overallAccuracy,
  totalQuestionsResolved,
  classrooms,
  onOpenClassroomModal,
  onNavigateToClassroom,
}: SchoolOverviewSectionProps) {
  return (
    <View style={styles.tabContent}>
      <View style={styles.kpiRow}>
        <KpiCard
          title="Alunos Ativos"
          value={metrics?.totalStudents || 0}
          subtitle={`${metrics?.activeStudentsWeekly || 0} ativos esta semana`}
          icon="user-graduate"
          color="#1CB0F6"
        />
        <KpiCard
          title="Engajamento Diário"
          value={`${metrics?.weeklyEngagementRate || 0}%`}
          subtitle="Streak ativo na semana"
          icon="fire"
          color="#FF9600"
        />
        <KpiCard
          title="Questões Resolvidas"
          value={totalQuestionsResolved}
          subtitle="Volume semanal consolidado"
          icon="check-circle"
          color="#58CC02"
        />
        <KpiCard
          title="Média de Acertos"
          value={`${overallAccuracy}%`}
          subtitle="Desempenho geral ENEM"
          icon="award"
          color="#9333EA"
        />
      </View>

      <SchoolAiQuotaCard />

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <View style={[styles.sectionIconCircle, { backgroundColor: '#F3E8FF' }]}>
              <FontAwesome5 name="chart-bar" size={15} color="#9333EA" />
            </View>
            <View>
              <Text style={styles.sectionTitle}>
                Desempenho por Área do Conhecimento
              </Text>
              <Text style={styles.sectionSubtitle}>
                Média de acertos da escola por disciplina para guiar intervenções
              </Text>
            </View>
          </View>
        </View>

        {areas.length === 0 ? (
          <Text style={styles.emptyInlineText}>
            Ainda não há dados suficientes de questões resolvidas pelos alunos.
          </Text>
        ) : (
          <View style={styles.areasGrid}>
            {areas.map(([areaName, stat]) => {
              const isCritical = stat.accuracyPercent < 50;
              return (
                <View key={areaName} style={styles.areaItem}>
                  <View style={styles.areaItemTop}>
                    <Text style={styles.areaName}>{areaName}</Text>
                    <Text
                      style={[
                        styles.areaPercent,
                        { color: isCritical ? '#EF4444' : '#10B981' },
                      ]}
                    >
                      {stat.accuracyPercent}%
                    </Text>
                  </View>
                  <View style={styles.areaProgressTrack}>
                    <View
                      style={[
                        styles.areaProgressFill,
                        {
                          width: `${Math.min(stat.accuracyPercent, 100)}%`,
                          backgroundColor: isCritical ? '#EF4444' : '#10B981',
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.areaAttempts}>
                    {stat.correctCount} acertos de {stat.totalAttempts} tentativas
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <View style={[styles.sectionIconCircle, { backgroundColor: '#E0F2FE' }]}>
              <FontAwesome5 name="users" size={15} color="#0284C7" />
            </View>
            <View>
              <Text style={styles.sectionTitle}>Ranking & Comparativo de Turmas</Text>
              <Text style={styles.sectionSubtitle}>
                Acompanhe o engajamento e a taxa de conclusão entre as salas
              </Text>
            </View>
          </View>
        </View>

        {classrooms.length === 0 ? (
          <View style={styles.emptyClassroomsBox}>
            <FontAwesome5 name="users" size={28} color="#9CA3AF" />
            <Text style={styles.emptyTitle}>Nenhuma turma cadastrada</Text>
            <Text style={styles.emptyDesc}>
              Crie turmas para começar a analisar o desempenho dos alunos.
            </Text>
            <TouchableOpacity
              style={styles.actionBtnPrimary}
              onPress={onOpenClassroomModal}
            >
              <Text style={styles.actionBtnPrimaryText}>+ Cadastrar Turma</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.classroomsList}>
            {classrooms.map((c, index) => (
              <View key={c.id} style={styles.classroomItemCard}>
                <View style={styles.classroomItemHeader}>
                  <View style={styles.rankBadge}>
                    <Text style={styles.rankBadgeText}>#{index + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.classroomName}>{c.name}</Text>
                    <Text style={styles.classroomTeacher}>
                      Prof. {c.teacherName} • Código: {c.code}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.viewAnalyticsBtn}
                    onPress={() => onNavigateToClassroom(c.id)}
                  >
                    <FontAwesome5
                      name="chart-line"
                      size={12}
                      color="#1CB0F6"
                      style={{ marginRight: 6 }}
                    />
                    <Text style={styles.viewAnalyticsBtnText}>Ver Turma</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.classroomMetricsRow}>
                  <View style={styles.classroomMetric}>
                    <Text style={styles.cMetricVal}>{c.studentsCount}</Text>
                    <Text style={styles.cMetricLabel}>Alunos</Text>
                  </View>
                  <View style={styles.classroomMetric}>
                    <Text style={styles.cMetricVal}>{c.tasksCount}</Text>
                    <Text style={styles.cMetricLabel}>Tarefas</Text>
                  </View>
                  <View style={styles.classroomMetric}>
                    <Text style={styles.cMetricVal}>{c.taskCompletionRate}%</Text>
                    <Text style={styles.cMetricLabel}>Conclusão</Text>
                  </View>
                  <View style={styles.classroomMetric}>
                    <Text
                      style={[
                        styles.cMetricVal,
                        { color: c.averageAccuracy < 50 ? '#EF4444' : '#10B981' },
                      ]}
                    >
                      {c.averageAccuracy}%
                    </Text>
                    <Text style={styles.cMetricLabel}>Média Acertos</Text>
                  </View>
                </View>
              </View>
            ))}
          </View>
        )}
      </View>

      <AcademicCalendarSection />
    </View>
  );
}
