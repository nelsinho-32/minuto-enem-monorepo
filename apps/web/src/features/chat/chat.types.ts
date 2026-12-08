import type {
  ChatCategory,
  ChatMessageItem,
  ChatRoomItem,
  ChatUserOption,
} from '@/store/useChatStore';

export type { ChatCategory, ChatMessageItem, ChatRoomItem, ChatUserOption };

export type ChatMainTab = 'CHATS' | 'FORUM';

export type RoleFilter = 'ALL' | 'STUDENT' | 'TEACHER' | 'SCHOOL' | 'CLASSROOM';

export interface ChatRouteParams {
  subject?: string;
  topic?: string;
  category?: string;
  tab?: string;
}

export interface ChatCategoryMeta {
  key: ChatCategory;
  label: string;
  color: string;
  bg: string;
  icon: string;
}

export interface RoleFilterTabMeta {
  key: RoleFilter;
  label: string;
  icon: string;
}

export interface RoleBadgeInfo {
  label: string;
  bg: string;
  color: string;
  icon: string;
}

export interface ContactWithRoom {
  user: ChatUserOption;
  room?: ChatRoomItem;
}

export interface ColleagueContactsGroup {
  added: ContactWithRoom[];
  discover: ContactWithRoom[];
}

export const FORUM_OPT_IN_KEY = '@minuto_enem:forum_opt_in_v1';
export const ADDED_COLLEAGUES_KEY = '@minuto_enem:added_colleagues_v1';

export const CATEGORIES: ChatCategoryMeta[] = [
  { key: 'GERAL', label: 'Geral', color: '#475569', bg: '#F1F5F9', icon: 'comments' },
  { key: 'DUVIDA', label: 'Dúvida', color: '#D97706', bg: '#FEF3C7', icon: 'question-circle' },
  { key: 'MACETE', label: 'Macete', color: '#16A34A', bg: '#DCFCE7', icon: 'lightbulb' },
  { key: 'QUESTAO', label: 'Questão', color: '#0284C7', bg: '#E0F2FE', icon: 'book-open' },
];

export const ROLE_FILTER_TABS: RoleFilterTabMeta[] = [
  { key: 'ALL', label: 'Todos', icon: 'layer-group' },
  { key: 'STUDENT', label: 'Colegas', icon: 'user-graduate' },
  { key: 'TEACHER', label: 'Professores', icon: 'chalkboard-teacher' },
  { key: 'SCHOOL', label: 'Coordenação', icon: 'user-shield' },
  { key: 'CLASSROOM', label: 'Turmas', icon: 'graduation-cap' },
];

export const MODAL_ROLE_FILTERS: Array<{ key: RoleFilter; label: string }> = [
  { key: 'ALL', label: 'Todos' },
  { key: 'TEACHER', label: 'Professores' },
  { key: 'SCHOOL', label: 'Escola' },
  { key: 'STUDENT', label: 'Colegas' },
];

export function getRoleBadge(role?: string): RoleBadgeInfo {
  switch (role) {
    case 'TEACHER':
      return { label: 'Professor(a)', bg: '#DBEAFE', color: '#1D4ED8', icon: 'chalkboard-teacher' };
    case 'SCHOOL':
      return { label: 'Escola', bg: '#F3E8FF', color: '#7E22CE', icon: 'school' };
    case 'ADMIN':
      return { label: 'Coordenação', bg: '#FEE2E2', color: '#B91C1C', icon: 'user-shield' };
    default:
      return { label: 'Colega', bg: '#DCFCE7', color: '#15803D', icon: 'user-graduate' };
  }
}

export function formatMessageTime(isoDate: string): string {
  try {
    const d = new Date(isoDate);
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}
