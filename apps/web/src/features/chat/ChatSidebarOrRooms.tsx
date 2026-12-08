import React from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import type { ChatStyles } from './chat.styles';
import {
  getRoleBadge,
  ROLE_FILTER_TABS,
  type ChatRoomItem,
  type ChatUserOption,
  type ColleagueContactsGroup,
  type ContactWithRoom,
  type RoleFilter,
} from './chat.types';

export interface ChatSidebarOrRoomsProps {
  styles: ChatStyles;
  isWide: boolean;
  fullWidthMode?: boolean;
  activeRoom: ChatRoomItem | null;
  roleFilter: RoleFilter;
  onChangeRoleFilter: (next: RoleFilter) => void;
  userSearchQuery: string;
  onChangeSearchQuery: (query: string) => void;
  colleagueContacts: ColleagueContactsGroup;
  teacherContacts: ContactWithRoom[];
  coordinationContacts: ContactWithRoom[];
  filteredClassrooms: ChatRoomItem[];
  addedColleagueIds: string[];
  isSearchingUsers: boolean;
  onSelectRoom: (room: ChatRoomItem) => void;
  onStartDirect: (target: ChatUserOption, markAsAddedColleague?: boolean) => void;
  onToggleAddColleague: (targetUserId: string) => void;
}

export function ChatSidebarOrRooms({
  styles,
  isWide,
  fullWidthMode = false,
  activeRoom,
  roleFilter,
  onChangeRoleFilter,
  userSearchQuery,
  onChangeSearchQuery,
  colleagueContacts,
  teacherContacts,
  coordinationContacts,
  filteredClassrooms,
  addedColleagueIds,
  isSearchingUsers,
  onSelectRoom,
  onStartDirect,
  onToggleAddColleague,
}: ChatSidebarOrRoomsProps) {
  const renderRoomItem = (room: ChatRoomItem) => {
    const isActive = activeRoom?.id === room.id;
    const isClassroom = room.type === 'CLASSROOM';
    const roleInfo = getRoleBadge(room.peer?.role);

    return (
      <TouchableOpacity
        key={room.id}
        style={[styles.roomItem, isActive && styles.roomItemActive]}
        onPress={() => onSelectRoom(room)}
        activeOpacity={0.8}
      >
        <View
          style={[
            styles.roomIconCircle,
            {
              backgroundColor: isClassroom ? '#DCFCE7' : roleInfo.bg,
            },
          ]}
        >
          <FontAwesome5
            name={isClassroom ? 'graduation-cap' : roleInfo.icon}
            size={14}
            color={isClassroom ? '#16A34A' : roleInfo.color}
          />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text
              style={[styles.roomName, isActive && styles.roomNameActive]}
              numberOfLines={1}
            >
              {room.name}
            </Text>
            {!isClassroom && room.peer?.role && (
              <View style={[styles.rolePill, { backgroundColor: roleInfo.bg }]}>
                <Text style={[styles.rolePillText, { color: roleInfo.color }]}>
                  {roleInfo.label}
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.roomLastMsg} numberOfLines={1}>
            {room.lastMessage
              ? `${room.lastMessage.senderName}: ${room.lastMessage.content}`
              : isClassroom
              ? 'Toque para conversar com a turma'
              : 'Toque para enviar mensagem'}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderContactOrRoomRow = (
    item: ContactWithRoom,
    isColleagueSection = false,
    isDiscoverColleague = false
  ) => {
    const { user: contact, room } = item;
    const isActive = Boolean(room && activeRoom?.id === room.id);
    const roleInfo = getRoleBadge(contact.role);
    const isAddedColleague =
      addedColleagueIds.includes(contact.id) || Boolean(room);

    return (
      <TouchableOpacity
        key={room ? `room-${room.id}` : `user-${contact.id}`}
        style={[styles.roomItem, isActive && styles.roomItemActive]}
        onPress={() =>
          room ? onSelectRoom(room) : onStartDirect(contact, true)
        }
        activeOpacity={0.8}
      >
        <View
          style={[
            styles.roomIconCircle,
            {
              backgroundColor: roleInfo.bg,
            },
          ]}
        >
          <FontAwesome5 name={roleInfo.icon} size={14} color={roleInfo.color} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text
              style={[styles.roomName, isActive && styles.roomNameActive]}
              numberOfLines={1}
            >
              {contact.name}
            </Text>
            <View style={[styles.rolePill, { backgroundColor: roleInfo.bg }]}>
              <Text style={[styles.rolePillText, { color: roleInfo.color }]}>
                {roleInfo.label}
              </Text>
            </View>
          </View>
          <Text style={styles.roomLastMsg} numberOfLines={1}>
            {room?.lastMessage
              ? `${room.lastMessage.senderName}: ${room.lastMessage.content}`
              : room
              ? 'Conversa aberta • Toque para enviar mensagem'
              : isDiscoverColleague
              ? 'Toque para adicionar como colega e conversar'
              : 'Toque para iniciar conversa direta'}
          </Text>
        </View>

        {isColleagueSection && (
          <TouchableOpacity
            style={[
              styles.colleagueActionPill,
              isAddedColleague
                ? styles.colleagueActionPillAdded
                : styles.colleagueActionPillAdd,
            ]}
            onPress={() => {
              if (!isAddedColleague) {
                onStartDirect(contact, true);
              } else {
                onToggleAddColleague(contact.id);
              }
            }}
            activeOpacity={0.8}
          >
            <FontAwesome5
              name={isAddedColleague ? 'user-check' : 'user-plus'}
              size={10}
              color={isAddedColleague ? '#15803D' : '#0284C7'}
            />
            <Text
              style={[
                styles.colleagueActionPillText,
                { color: isAddedColleague ? '#15803D' : '#0284C7' },
              ]}
            >
              {isAddedColleague ? 'Colega' : '+ Colega'}
            </Text>
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View
      style={[
        styles.sidebar,
        fullWidthMode
          ? { flex: 1, borderRightWidth: 0 }
          : isWide
          ? styles.sidebarWide
          : styles.sidebarMobile,
      ]}
    >
      <View style={styles.sidebarHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sidebarTitle}>Conversas por Perfil (Role)</Text>
          <Text style={styles.sidebarSubtitle}>
            Selecione uma role e toque direto na pessoa para conversar
          </Text>
        </View>
      </View>

      <View style={styles.inlineRoleFilterBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.inlineRoleFilterScroll}
        >
          {ROLE_FILTER_TABS.map((tab) => {
            const active = roleFilter === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[
                  styles.inlineRoleChip,
                  active && styles.inlineRoleChipActive,
                ]}
                onPress={() => onChangeRoleFilter(tab.key)}
                activeOpacity={0.8}
              >
                <FontAwesome5
                  name={tab.icon}
                  size={11}
                  color={active ? '#FFFFFF' : '#475569'}
                />
                <Text
                  style={[
                    styles.inlineRoleChipText,
                    active && styles.inlineRoleChipTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.inlineSearchBox}>
        <FontAwesome5 name="search" size={12} color="#94A3B8" />
        <TextInput
          style={styles.inlineSearchInput}
          placeholder="Filtrar colega, professor, coordenação ou turma..."
          placeholderTextColor="#94A3B8"
          value={userSearchQuery}
          onChangeText={onChangeSearchQuery}
        />
        {userSearchQuery.length > 0 && (
          <TouchableOpacity onPress={() => onChangeSearchQuery('')}>
            <FontAwesome5 name="times-circle" size={14} color="#94A3B8" />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        {(roleFilter === 'ALL' || roleFilter === 'STUDENT') && (
          <View style={styles.roomGroup}>
            <Text style={styles.roomGroupTitle}>
              MEUS COLEGAS ({colleagueContacts.added.length})
            </Text>
            {colleagueContacts.added.length === 0 ? (
              <Text style={styles.emptyGroupHint}>
                Você ainda não adicionou colegas à sua lista rápida. Toque em "+ Colega" em um estudante abaixo para iniciar a conversa!
              </Text>
            ) : (
              colleagueContacts.added.map((item) =>
                renderContactOrRoomRow(item, true, false)
              )
            )}

            {colleagueContacts.discover.length > 0 && (
              <View style={{ marginTop: 10 }}>
                <Text style={styles.roomGroupTitle}>
                  ESTUDANTES PARA ADICIONAR COMO COLEGA (
                  {colleagueContacts.discover.length})
                </Text>
                {colleagueContacts.discover.map((item) =>
                  renderContactOrRoomRow(item, true, true)
                )}
              </View>
            )}
          </View>
        )}

        {(roleFilter === 'ALL' || roleFilter === 'TEACHER') && (
          <View style={styles.roomGroup}>
            <Text style={styles.roomGroupTitle}>
              PROFESSORES ({teacherContacts.length})
            </Text>
            {teacherContacts.length === 0 ? (
              <Text style={styles.emptyGroupHint}>
                Nenhum professor encontrado para o filtro atual.
              </Text>
            ) : (
              teacherContacts.map((item) =>
                renderContactOrRoomRow(item, false, false)
              )
            )}
          </View>
        )}

        {(roleFilter === 'ALL' || roleFilter === 'SCHOOL') && (
          <View style={styles.roomGroup}>
            <Text style={styles.roomGroupTitle}>
              COORDENAÇÃO & ESCOLA ({coordinationContacts.length})
            </Text>
            {coordinationContacts.length === 0 ? (
              <Text style={styles.emptyGroupHint}>
                Nenhum contato da coordenação ou escola encontrado.
              </Text>
            ) : (
              coordinationContacts.map((item) =>
                renderContactOrRoomRow(item, false, false)
              )
            )}
          </View>
        )}

        {(roleFilter === 'ALL' || roleFilter === 'CLASSROOM') && (
          <View style={styles.roomGroup}>
            <Text style={styles.roomGroupTitle}>
              MINHAS TURMAS ({filteredClassrooms.length})
            </Text>
            {filteredClassrooms.length === 0 ? (
              <Text style={styles.emptyGroupHint}>
                Entre em uma turma na tela inicial para conversar com sua sala.
              </Text>
            ) : (
              filteredClassrooms.map((cr) => renderRoomItem(cr))
            )}
          </View>
        )}

        {isSearchingUsers && (
          <View style={{ paddingVertical: 14, alignItems: 'center' }}>
            <ActivityIndicator size="small" color="#0284C7" />
          </View>
        )}
      </ScrollView>
    </View>
  );
}
