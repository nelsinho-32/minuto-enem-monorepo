import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Badge } from '@/components/b2b/Badge';
import type { SchoolDashboardStyles } from './school-dashboard.styles';
import type {
  SchoolClassroomComparison,
  TeacherItem,
  TransferClassroomTarget,
} from './school-dashboard.types';

export interface SchoolClassroomsSectionProps {
  styles: SchoolDashboardStyles;
  classrooms: SchoolClassroomComparison[];
  onOpenReassignModal: () => void;
  onOpenClassroomModal: () => void;
  onOpenTransferModal: (target: TransferClassroomTarget) => void;
  onNavigateToClassroom: (classroomId: string) => void;
}

export function SchoolClassroomsSection({
  styles,
  classrooms,
  onOpenReassignModal,
  onOpenClassroomModal,
  onOpenTransferModal,
  onNavigateToClassroom,
}: SchoolClassroomsSectionProps) {
  return (
    <View style={styles.tabContent}>
      <View style={styles.tabHeaderActionRow}>
        <Text style={styles.tabHeadingText}>Turmas da Instituição</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {classrooms.length >= 2 && (
            <TouchableOpacity
              style={[styles.actionBtnOutline, { borderColor: '#0284C7' }]}
              onPress={onOpenReassignModal}
            >
              <FontAwesome5
                name="people-arrows"
                size={12}
                color="#0284C7"
                style={{ marginRight: 6 }}
              />
              <Text style={[styles.actionBtnOutlineText, { color: '#0284C7' }]}>
                Remanejar Alunos
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.actionBtnPrimary}
            onPress={onOpenClassroomModal}
          >
            <FontAwesome5
              name="plus"
              size={12}
              color="#FFFFFF"
              style={{ marginRight: 6 }}
            />
            <Text style={styles.actionBtnPrimaryText}>Nova Turma</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.classroomsList}>
        {classrooms.map((c) => (
          <View key={c.id} style={styles.classroomManageCard}>
            <View style={styles.classroomItemHeader}>
              <View style={styles.schoolIconSmall}>
                <FontAwesome5 name="users" size={16} color="#1CB0F6" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.classroomName}>{c.name}</Text>
                <Text style={styles.classroomTeacher}>
                  Código de Acesso: <Text style={{ fontWeight: '700' }}>{c.code}</Text>
                </Text>
                <Text style={styles.classroomTeacher}>
                  Docente Responsável: Prof. {c.teacherName}
                </Text>
              </View>

              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <TouchableOpacity
                  style={[
                    styles.viewAnalyticsBtn,
                    { borderColor: '#C4B5FD', backgroundColor: '#F5F3FF' },
                  ]}
                  onPress={() =>
                    onOpenTransferModal({
                      id: c.id,
                      name: c.name,
                      teacherId: c.teacherId,
                      teacherName: c.teacherName,
                    })
                  }
                >
                  <FontAwesome5
                    name="exchange-alt"
                    size={11}
                    color="#7C3AED"
                    style={{ marginRight: 6 }}
                  />
                  <Text style={[styles.viewAnalyticsBtnText, { color: '#6D28D9' }]}>
                    Transferir Prof.
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.viewAnalyticsBtn}
                  onPress={() => onNavigateToClassroom(c.id)}
                >
                  <Text style={styles.viewAnalyticsBtnText}>Acessar Painel</Text>
                  <FontAwesome5
                    name="arrow-right"
                    size={11}
                    color="#1CB0F6"
                    style={{ marginLeft: 6 }}
                  />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export interface SchoolTeachersSectionProps {
  styles: SchoolDashboardStyles;
  teachers: TeacherItem[];
  onOpenTeacherModal: () => void;
}

export function SchoolTeachersSection({
  styles,
  teachers,
  onOpenTeacherModal,
}: SchoolTeachersSectionProps) {
  return (
    <View style={styles.tabContent}>
      <View style={styles.tabHeaderActionRow}>
        <Text style={styles.tabHeadingText}>Corpo Docente Vinculado</Text>
        <TouchableOpacity
          style={styles.actionBtnPrimary}
          onPress={onOpenTeacherModal}
        >
          <FontAwesome5
            name="user-plus"
            size={12}
            color="#FFFFFF"
            style={{ marginRight: 6 }}
          />
          <Text style={styles.actionBtnPrimaryText}>Cadastrar Professor</Text>
        </TouchableOpacity>
      </View>

      {teachers.length === 0 ? (
        <View style={styles.emptyClassroomsBox}>
          <FontAwesome5 name="chalkboard-teacher" size={32} color="#9CA3AF" />
          <Text style={styles.emptyTitle}>Nenhum professor cadastrado</Text>
          <Text style={styles.emptyDesc}>
            Vincule os professores da escola para que eles possam assumir turmas.
          </Text>
          <TouchableOpacity
            style={styles.actionBtnPrimary}
            onPress={onOpenTeacherModal}
          >
            <Text style={styles.actionBtnPrimaryText}>
              + Cadastrar Primeiro Professor
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.teachersGrid}>
          {teachers.map((teacher) => (
            <View key={teacher.id} style={styles.teacherCard}>
              <View style={styles.teacherCardHeader}>
                <View style={styles.teacherAvatarCircle}>
                  <FontAwesome5 name="user" size={16} color="#1CB0F6" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.teacherCardName}>{teacher.name}</Text>
                  <Text style={styles.teacherCardEmail}>{teacher.email}</Text>
                </View>
                <Badge label="Professor" variant="info" dot={false} />
              </View>
              <View style={styles.teacherStats}>
                <FontAwesome5
                  name="chalkboard"
                  size={12}
                  color="#6B7280"
                  style={{ marginRight: 6 }}
                />
                <Text style={styles.teacherStatsText}>
                  {teacher.classroomsCount} turma(s) sob gestão
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
