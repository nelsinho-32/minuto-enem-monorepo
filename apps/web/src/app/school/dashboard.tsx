import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import { FontAwesome5 } from '@expo/vector-icons';
import { RoleGuard } from '@/components/RoleGuard';
import { KpiCard } from '@/components/b2b/KpiCard';
import { SkeletonLoader } from '@/components/b2b/SkeletonLoader';
import { useSchoolDashboardStyles } from '@/features/school-dashboard/school-dashboard.styles';
import { useSchoolDashboard } from '@/features/school-dashboard/useSchoolDashboard';
import { SchoolOverviewSection } from '@/features/school-dashboard/SchoolOverviewSection';
import {
  SchoolClassroomsSection,
  SchoolTeachersSection,
} from '@/features/school-dashboard/SchoolClassroomsAndTeachersSection';
import { SchoolAnnouncementsSection } from '@/features/school-dashboard/SchoolAnnouncementsSection';
import { SchoolManagementModals } from '@/features/school-dashboard/SchoolManagementModals';

export default function SchoolDashboardScreen() {
  const styles = useSchoolDashboardStyles();
  const router = useRouter();
  const dashboard = useSchoolDashboard();

  const navigateToClassroom = (classroomId: string) => {
    router.push(`/teacher/classrooms/${classroomId}` as Href);
  };

  return (
    <RoleGuard allowedRoles={['SCHOOL', 'ADMIN']}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* Top Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
              activeOpacity={0.7}
            >
              <FontAwesome5 name="arrow-left" size={15} color="#4B5563" />
            </TouchableOpacity>
            <View>
              <View style={styles.schoolBadgeRow}>
                <View style={styles.schoolRoleBadge}>
                  <FontAwesome5
                    name="school"
                    size={11}
                    color="#0284C7"
                    style={{ marginRight: 5 }}
                  />
                  <Text style={styles.schoolRoleBadgeText}>Gestão Escolar B2B</Text>
                </View>
                {dashboard.school?.code ? (
                  <Text style={styles.headerCodeText}>
                    Código: {dashboard.school.code}
                  </Text>
                ) : null}
              </View>
              <Text style={styles.headerTitle}>
                {dashboard.school?.name || 'Dashboard da Escola'}
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[
                styles.actionBtnOutline,
                { borderColor: '#FECACA', backgroundColor: '#FEF2F2' },
              ]}
              onPress={dashboard.handleExportExecutivePdf}
              disabled={dashboard.isExportingExecPdf}
              activeOpacity={0.8}
            >
              <FontAwesome5
                name="file-pdf"
                size={12}
                color="#DC2626"
                style={{ marginRight: 6 }}
              />
              <Text style={[styles.actionBtnOutlineText, { color: '#DC2626' }]}>
                {dashboard.isExportingExecPdf ? 'Gerando...' : 'Boletim PDF'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionBtnOutline}
              onPress={() => dashboard.setActiveTab('ANNOUNCEMENTS')}
              activeOpacity={0.8}
            >
              <FontAwesome5
                name="bullhorn"
                size={12}
                color="#2563EB"
                style={{ marginRight: 6 }}
              />
              <Text style={[styles.actionBtnOutlineText, { color: '#2563EB' }]}>
                + Comunicado
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionBtnOutline}
              onPress={() => dashboard.setTeacherModalVisible(true)}
              activeOpacity={0.8}
            >
              <FontAwesome5
                name="chalkboard-teacher"
                size={13}
                color="#4B5563"
                style={{ marginRight: 6 }}
              />
              <Text style={styles.actionBtnOutlineText}>+ Professor</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionBtnPrimary}
              onPress={() => dashboard.setClassroomModalVisible(true)}
              activeOpacity={0.8}
            >
              <FontAwesome5
                name="plus"
                size={13}
                color="#FFFFFF"
                style={{ marginRight: 6 }}
              />
              <Text style={styles.actionBtnPrimaryText}>Nova Turma</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Tab Switcher */}
        <View style={styles.tabsContainer}>
          <TouchableOpacity
            style={[
              styles.tabButton,
              dashboard.activeTab === 'OVERVIEW' && styles.tabButtonActive,
            ]}
            onPress={() => dashboard.setActiveTab('OVERVIEW')}
          >
            <FontAwesome5
              name="chart-pie"
              size={13}
              color={dashboard.activeTab === 'OVERVIEW' ? '#1CB0F6' : '#6B7280'}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.tabButtonText,
                dashboard.activeTab === 'OVERVIEW' && styles.tabButtonTextActive,
              ]}
            >
              Visão Geral Pedagógica
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabButton,
              dashboard.activeTab === 'CLASSROOMS' && styles.tabButtonActive,
            ]}
            onPress={() => dashboard.setActiveTab('CLASSROOMS')}
          >
            <FontAwesome5
              name="users"
              size={13}
              color={dashboard.activeTab === 'CLASSROOMS' ? '#1CB0F6' : '#6B7280'}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.tabButtonText,
                dashboard.activeTab === 'CLASSROOMS' && styles.tabButtonTextActive,
              ]}
            >
              Turmas ({dashboard.classrooms.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabButton,
              dashboard.activeTab === 'TEACHERS' && styles.tabButtonActive,
            ]}
            onPress={() => dashboard.setActiveTab('TEACHERS')}
          >
            <FontAwesome5
              name="chalkboard-teacher"
              size={13}
              color={dashboard.activeTab === 'TEACHERS' ? '#1CB0F6' : '#6B7280'}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.tabButtonText,
                dashboard.activeTab === 'TEACHERS' && styles.tabButtonTextActive,
              ]}
            >
              Professores ({dashboard.teachers.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabButton,
              dashboard.activeTab === 'ANNOUNCEMENTS' && styles.tabButtonActive,
            ]}
            onPress={() => dashboard.setActiveTab('ANNOUNCEMENTS')}
          >
            <FontAwesome5
              name="bullhorn"
              size={13}
              color={dashboard.activeTab === 'ANNOUNCEMENTS' ? '#1CB0F6' : '#6B7280'}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.tabButtonText,
                dashboard.activeTab === 'ANNOUNCEMENTS' && styles.tabButtonTextActive,
              ]}
            >
              Mural de Comunicados ({dashboard.announcements.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.tabButton}
            onPress={() => router.push('/school/operations' as Href)}
          >
            <FontAwesome5
              name="cogs"
              size={13}
              color="#7C3AED"
              style={{ marginRight: 6 }}
            />
            <Text style={[styles.tabButtonText, { color: '#7C3AED' }]}>
              Simulados, Importação & Alertas
            </Text>
          </TouchableOpacity>
        </View>

        {/* Main Content Area */}
        <ScrollView
          style={styles.contentScroll}
          contentContainerStyle={styles.contentInner}
          showsVerticalScrollIndicator={false}
        >
          {dashboard.loadingOverview ? (
            <View style={styles.loadingContainer}>
              <View style={styles.kpiRow}>
                {[1, 2, 3, 4].map((i) => (
                  <KpiCard key={i} title="" value="" icon="circle" loading />
                ))}
              </View>
              <SkeletonLoader
                width="100%"
                height={260}
                borderRadius={16}
                style={{ marginTop: 20 }}
              />
            </View>
          ) : dashboard.errorOverview ? (
            <View style={styles.errorBox}>
              <FontAwesome5 name="exclamation-triangle" size={32} color="#EF4444" />
              <Text style={styles.errorTitle}>Erro ao carregar dados da escola</Text>
              <Text style={styles.errorDesc}>
                Não conseguimos obter o relatório consolidado da sua instituição.
              </Text>
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={dashboard.retryLoadAll}
              >
                <FontAwesome5
                  name="sync-alt"
                  size={13}
                  color="#FFFFFF"
                  style={{ marginRight: 6 }}
                />
                <Text style={styles.retryBtnText}>Recarregar</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {dashboard.activeTab === 'OVERVIEW' && (
                <SchoolOverviewSection
                  styles={styles}
                  metrics={dashboard.metrics}
                  areas={dashboard.areas}
                  overallAccuracy={dashboard.overallAccuracy}
                  totalQuestionsResolved={dashboard.totalQuestionsResolved}
                  classrooms={dashboard.classrooms}
                  onOpenClassroomModal={() =>
                    dashboard.setClassroomModalVisible(true)
                  }
                  onNavigateToClassroom={navigateToClassroom}
                />
              )}

              {dashboard.activeTab === 'CLASSROOMS' && (
                <SchoolClassroomsSection
                  styles={styles}
                  classrooms={dashboard.classrooms}
                  onOpenReassignModal={dashboard.openReassignModal}
                  onOpenClassroomModal={() =>
                    dashboard.setClassroomModalVisible(true)
                  }
                  onOpenTransferModal={dashboard.openTransferClassroomModal}
                  onNavigateToClassroom={navigateToClassroom}
                />
              )}

              {dashboard.activeTab === 'TEACHERS' && (
                <SchoolTeachersSection
                  styles={styles}
                  teachers={dashboard.teachers}
                  onOpenTeacherModal={() => dashboard.setTeacherModalVisible(true)}
                />
              )}

              {dashboard.activeTab === 'ANNOUNCEMENTS' && (
                <SchoolAnnouncementsSection
                  styles={styles}
                  classrooms={dashboard.classrooms}
                  announcements={dashboard.announcements}
                  loadingAnnouncements={dashboard.loadingAnnouncements}
                  isGeneratingAiDigest={dashboard.isGeneratingAiDigest}
                  aiWeeklySummaryText={dashboard.aiWeeklySummaryText}
                  onGenerateAiDigest={dashboard.handleGenerateAiWeeklyDigest}
                  announcementTitle={dashboard.announcementTitle}
                  onChangeTitle={dashboard.setAnnouncementTitle}
                  announcementContent={dashboard.announcementContent}
                  onChangeContent={dashboard.setAnnouncementContent}
                  announcementAudience={dashboard.announcementAudience}
                  onChangeAudience={dashboard.setAnnouncementAudience}
                  announcementClassroomId={dashboard.announcementClassroomId}
                  onChangeClassroomId={dashboard.setAnnouncementClassroomId}
                  announcementScheduleMode={dashboard.announcementScheduleMode}
                  onChangeScheduleMode={dashboard.setAnnouncementScheduleMode}
                  announcementScheduleInput={dashboard.announcementScheduleInput}
                  onChangeScheduleInput={dashboard.setAnnouncementScheduleInput}
                  isSubmittingAnnouncement={dashboard.isSubmittingAnnouncement}
                  announcementFormError={dashboard.announcementFormError}
                  onClearFormError={() => dashboard.setAnnouncementFormError(null)}
                  announcementSuccessMsg={dashboard.announcementSuccessMsg}
                  onSubmitAnnouncement={dashboard.handleCreateAnnouncement}
                  onDeleteAnnouncement={dashboard.handleDeleteAnnouncement}
                />
              )}
            </>
          )}
        </ScrollView>

        <SchoolManagementModals
          teacherModalVisible={dashboard.teacherModalVisible}
          onCloseTeacherModal={() => dashboard.setTeacherModalVisible(false)}
          onTeacherCreated={dashboard.handleTeacherCreated}
          classroomModalVisible={dashboard.classroomModalVisible}
          teacherOptions={dashboard.teacherOptions}
          onCloseClassroomModal={() => dashboard.setClassroomModalVisible(false)}
          onClassroomCreated={dashboard.handleClassroomCreated}
          onOpenCreateTeacher={() => dashboard.setTeacherModalVisible(true)}
          transferClassroom={dashboard.transferClassroom}
          teachers={dashboard.teachers}
          selectedNewTeacherId={dashboard.selectedNewTeacherId}
          onSelectNewTeacher={dashboard.setSelectedNewTeacherId}
          isTransferring={dashboard.isTransferring}
          onCloseTransferModal={() => dashboard.setTransferClassroom(null)}
          onConfirmTransfer={dashboard.handleTransferClassroom}
          reassignModalVisible={dashboard.reassignModalVisible}
          classrooms={dashboard.classrooms}
          reassignFromId={dashboard.reassignFromId}
          reassignToId={dashboard.reassignToId}
          reassignStudents={dashboard.reassignStudents}
          selectedStudentIds={dashboard.selectedStudentIds}
          loadingReassignStudents={dashboard.loadingReassignStudents}
          isReassigning={dashboard.isReassigning}
          onSelectReassignFrom={dashboard.loadStudentsForReassign}
          onSelectReassignTo={dashboard.setReassignToId}
          onToggleReassignStudent={dashboard.toggleReassignStudent}
          onCloseReassignModal={() => dashboard.setReassignModalVisible(false)}
          onConfirmReassign={dashboard.handleConfirmReassignStudents}
        />
      </SafeAreaView>
    </RoleGuard>
  );
}
