import React from 'react';
import {
  ActivityIndicator,
  Modal,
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
  MODAL_ROLE_FILTERS,
  type ChatUserOption,
  type RoleFilter,
} from './chat.types';

export interface ChatModalsProps {
  styles: ChatStyles;
  isNewDmOpen: boolean;
  onCloseNewDm: () => void;
  roleFilter: RoleFilter;
  onChangeRoleFilter: (role: RoleFilter) => void;
  userSearchQuery: string;
  onChangeSearchQuery: (query: string) => void;
  isSearchingUsers: boolean;
  filteredDirectoryUsers: ChatUserOption[];
  onStartDirect: (target: ChatUserOption) => void;
}

export function ChatModals({
  styles,
  isNewDmOpen,
  onCloseNewDm,
  roleFilter,
  onChangeRoleFilter,
  userSearchQuery,
  onChangeSearchQuery,
  isSearchingUsers,
  filteredDirectoryUsers,
  onStartDirect,
}: ChatModalsProps) {
  return (
    <Modal
      visible={isNewDmOpen}
      transparent
      animationType="fade"
      onRequestClose={onCloseNewDm}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              Nova Conversa (Colegas, Professores & Escola)
            </Text>
            <TouchableOpacity onPress={onCloseNewDm}>
              <FontAwesome5 name="times" size={16} color="#64748B" />
            </TouchableOpacity>
          </View>

          <View style={styles.roleFiltersRow}>
            {MODAL_ROLE_FILTERS.map((rf) => {
              const active = roleFilter === rf.key;
              return (
                <TouchableOpacity
                  key={rf.key}
                  style={[
                    styles.roleFilterChip,
                    active && styles.roleFilterChipActive,
                  ]}
                  onPress={() => onChangeRoleFilter(rf.key)}
                >
                  <Text
                    style={[
                      styles.roleFilterText,
                      active && styles.roleFilterTextActive,
                    ]}
                  >
                    {rf.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.modalSearchBox}>
            <FontAwesome5 name="search" size={13} color="#94A3B8" />
            <TextInput
              style={styles.modalSearchInput}
              placeholder="Buscar por nome ou e-mail..."
              placeholderTextColor="#94A3B8"
              value={userSearchQuery}
              onChangeText={onChangeSearchQuery}
              autoFocus
            />
          </View>

          {isSearchingUsers ? (
            <ActivityIndicator
              style={{ marginVertical: 24 }}
              color="#0284C7"
            />
          ) : (
            <ScrollView style={{ maxHeight: 340 }}>
              {filteredDirectoryUsers.length === 0 ? (
                <Text style={styles.emptyUsersText}>
                  Nenhum contato encontrado neste filtro.
                </Text>
              ) : (
                filteredDirectoryUsers.map((u) => {
                  const badge = getRoleBadge(u.role);
                  return (
                    <TouchableOpacity
                      key={u.id}
                      style={styles.userRow}
                      onPress={() => onStartDirect(u)}
                      activeOpacity={0.75}
                    >
                      <View
                        style={[
                          styles.userAvatar,
                          { backgroundColor: badge.bg },
                        ]}
                      >
                        <FontAwesome5
                          name={badge.icon}
                          size={14}
                          color={badge.color}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <Text style={styles.userName}>{u.name}</Text>
                          <View
                            style={[
                              styles.rolePill,
                              { backgroundColor: badge.bg },
                            ]}
                          >
                            <Text
                              style={[
                                styles.rolePillText,
                                { color: badge.color },
                              ]}
                            >
                              {badge.label}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.userEmail}>{u.email}</Text>
                      </View>
                      <FontAwesome5
                        name="comment-dots"
                        size={15}
                        color="#0284C7"
                      />
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}
