import React from 'react';
import { CreateTeacherModal } from '@/components/b2b/CreateTeacherModal';
import {
  CreateClassroomModal,
  type TeacherOption,
} from '@/components/b2b/CreateClassroomModal';
import {
  ReassignStudentsModal,
  TransferTeacherModal,
} from '@/components/b2b/SchoolTransferModals';
import type {
  ReassignStudentItem,
  SchoolClassroomComparison,
  TeacherItem,
  TransferClassroomTarget,
} from './school-dashboard.types';

export interface SchoolManagementModalsProps {
  teacherModalVisible: boolean;
  onCloseTeacherModal: () => void;
  onTeacherCreated: () => void;

  classroomModalVisible: boolean;
  teacherOptions: TeacherOption[];
  onCloseClassroomModal: () => void;
  onClassroomCreated: () => void;
  onOpenCreateTeacher: () => void;

  transferClassroom: TransferClassroomTarget | null;
  teachers: TeacherItem[];
  selectedNewTeacherId: string;
  onSelectNewTeacher: (id: string) => void;
  isTransferring: boolean;
  onCloseTransferModal: () => void;
  onConfirmTransfer: () => void;

  reassignModalVisible: boolean;
  classrooms: SchoolClassroomComparison[];
  reassignFromId: string;
  reassignToId: string;
  reassignStudents: ReassignStudentItem[];
  selectedStudentIds: string[];
  loadingReassignStudents: boolean;
  isReassigning: boolean;
  onSelectReassignFrom: (id: string) => void;
  onSelectReassignTo: (id: string) => void;
  onToggleReassignStudent: (id: string) => void;
  onCloseReassignModal: () => void;
  onConfirmReassign: () => void;
}

export function SchoolManagementModals({
  teacherModalVisible,
  onCloseTeacherModal,
  onTeacherCreated,
  classroomModalVisible,
  teacherOptions,
  onCloseClassroomModal,
  onClassroomCreated,
  onOpenCreateTeacher,
  transferClassroom,
  teachers,
  selectedNewTeacherId,
  onSelectNewTeacher,
  isTransferring,
  onCloseTransferModal,
  onConfirmTransfer,
  reassignModalVisible,
  classrooms,
  reassignFromId,
  reassignToId,
  reassignStudents,
  selectedStudentIds,
  loadingReassignStudents,
  isReassigning,
  onSelectReassignFrom,
  onSelectReassignTo,
  onToggleReassignStudent,
  onCloseReassignModal,
  onConfirmReassign,
}: SchoolManagementModalsProps) {
  return (
    <>
      <CreateTeacherModal
        visible={teacherModalVisible}
        onClose={onCloseTeacherModal}
        onSuccess={onTeacherCreated}
      />

      <CreateClassroomModal
        visible={classroomModalVisible}
        teachers={teacherOptions}
        onClose={onCloseClassroomModal}
        onSuccess={onClassroomCreated}
        onOpenCreateTeacher={onOpenCreateTeacher}
      />

      <TransferTeacherModal
        transferClassroom={transferClassroom}
        teachers={teachers}
        selectedNewTeacherId={selectedNewTeacherId}
        onSelectTeacher={onSelectNewTeacher}
        isTransferring={isTransferring}
        onClose={onCloseTransferModal}
        onConfirm={onConfirmTransfer}
      />

      <ReassignStudentsModal
        visible={reassignModalVisible}
        classrooms={classrooms}
        reassignFromId={reassignFromId}
        reassignToId={reassignToId}
        reassignStudents={reassignStudents}
        selectedStudentIds={selectedStudentIds}
        loadingReassignStudents={loadingReassignStudents}
        isReassigning={isReassigning}
        onSelectFrom={onSelectReassignFrom}
        onSelectTo={onSelectReassignTo}
        onToggleStudent={onToggleReassignStudent}
        onClose={onCloseReassignModal}
        onConfirm={onConfirmReassign}
      />
    </>
  );
}
