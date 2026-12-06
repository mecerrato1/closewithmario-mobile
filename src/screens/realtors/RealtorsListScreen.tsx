// src/screens/realtors/RealtorsListScreen.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  View,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Platform,
  Modal,
} from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text, TextInput } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { useThemeColors } from '../../styles/theme';
import { useRealtors } from '../../hooks/useRealtors';
import { AssignedRealtor, RelationshipStage } from '../../lib/types/realtors';
import type { UserRole } from '../../lib/roles';
import RealtorCard from '../../components/realtors/RealtorCard';
import { screenTop } from '../../lib/screenTop';
import { fetchRealtorsByIds } from '../../lib/supabase/realtors';
import { useRealtorQrAdds } from '../../features/realtors/useRealtorQrAdds';
import { realtorQrIds, realtorQrRows, showRealtorQrChip } from '../../features/realtors/realtorQrFilter';

const INK = '#0B1220';

interface RealtorsListScreenProps {
  userId: string | undefined;
  onRealtorPress: (realtor: AssignedRealtor) => void;
  onAddPress: () => void;
  onClose?: () => void;
  userRole?: UserRole;
}

export default function RealtorsListScreen({
  userId,
  onRealtorPress,
  onAddPress,
  onClose,
  userRole,
}: RealtorsListScreenProps) {
  const { colors } = useThemeColors();
  const {
    realtors,
    loading,
    loadingMore,
    refreshing,
    hasMore,
    totalCount,
    error,
    searchQuery,
    setSearchQuery,
    stageFilter,
    setStageFilter,
    loadMore,
    retry,
    onRefresh,
  } = useRealtors({ userId, userRole });

  const [showStageInfo, setShowStageInfo] = useState(false);

  // "From your Realtor QR": loan officers only. If the call fails the chip and tags just stay hidden.
  const { adds: qrAdds, reload: reloadQrAdds } = useRealtorQrAdds(userRole === 'loan_officer');
  const qrIds = useMemo(() => realtorQrIds(qrAdds), [qrAdds]);
  const showQrChip = showRealtorQrChip(qrAdds);
  const [qrOnly, setQrOnly] = useState(false);
  const qrActive = qrOnly && showQrChip;
  const [qrFetched, setQrFetched] = useState<AssignedRealtor[]>([]);
  const [qrLoading, setQrLoading] = useState(false);

  // The list loads 50 at a time, so the QR Realtors are read by ID rather than picked from what's loaded.
  useEffect(() => {
    if (!qrActive || !userId || !qrAdds) return;
    let active = true;
    setQrLoading(true);
    void fetchRealtorsByIds(
      qrAdds.map((add) => add.realtorId),
      userId
    ).then(({ data }) => {
      if (!active) return;
      setQrFetched(data ?? []);
      setQrLoading(false);
    });
    return () => {
      active = false;
    };
  }, [qrActive, qrAdds, userId]);

  const qrRows = useMemo(
    () =>
      qrActive && qrAdds
        ? realtorQrRows(qrAdds, qrFetched, realtors, {
            search: searchQuery,
            stage: stageFilter,
          })
        : [],
    [qrActive, qrAdds, qrFetched, realtors, searchQuery, stageFilter]
  );
  const listData = qrActive ? qrRows : realtors;

  const handleRefresh = () => {
    onRefresh();
    void reloadQrAdds();
  };

  const FILTER_OPTIONS: { key: RelationshipStage | 'all'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'hot', label: 'Hot' },
    { key: 'warm', label: 'Warm' },
    { key: 'cold', label: 'Cold' },
  ];

  const renderHeader = () => (
    <View style={styles.listHeader}>
      {/* Inline minimal filters */}
      <View style={styles.filterRow}>
        {FILTER_OPTIONS.map((option) => {
          const isSelected = stageFilter === option.key;
          return (
            <TouchableOpacity
              key={option.key}
              style={[styles.filterTab, isSelected && styles.filterTabActive]}
              onPress={() => setStageFilter(option.key)}
            >
              <Text
                style={[
                  styles.filterTabText,
                  { color: isSelected ? '#2563EB' : colors.textSecondary },
                ]}
              >
                {option.label}
              </Text>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity
          style={styles.infoButton}
          onPress={() => setShowStageInfo(true)}
        >
          <Ionicons
            name="information-circle-outline"
            size={20}
            color={colors.textSecondary}
          />
        </TouchableOpacity>
      </View>
      {showQrChip && (
        <View style={styles.qrChipRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ selected: qrActive }}
            accessibilityHint="Shows only Realtors added from your Realtor QR"
            style={[styles.qrChip, qrActive && styles.qrChipActive]}
            onPress={() => setQrOnly((value) => !value)}
          >
            <Ionicons
              name={qrActive ? 'checkmark-circle' : 'qr-code-outline'}
              size={15}
              color={qrActive ? '#FFFFFF' : '#15803D'}
            />
            <Text
              style={[styles.qrChipText, qrActive && styles.qrChipTextActive]}
              maxFontSizeMultiplier={1.3}
            >
              From your Realtor QR ({qrAdds?.length ?? 0})
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );

  const renderEmptyState = () => {
    if (loading) return null;
    if (qrActive) {
      return (
        <View style={styles.emptyContainer}>
          {qrLoading ? (
            <ActivityIndicator color={'#2563EB'} />
          ) : (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              {searchQuery || stageFilter !== 'all'
                ? 'No Realtors from your QR match. Try adjusting your search or filters.'
                : 'None of the Realtors from your QR are on your list right now.'}
            </Text>
          )}
        </View>
      );
    }

    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyIcon}>🤝</Text>
        <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
          {searchQuery || stageFilter !== 'all'
            ? 'No realtors found'
            : 'No realtors yet'}
        </Text>
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
          {searchQuery || stageFilter !== 'all'
            ? 'Try adjusting your search or filters'
            : 'Add your first realtor to start building your partner network'}
        </Text>
        {!searchQuery && stageFilter === 'all' && (
          <TouchableOpacity style={styles.emptyButton} onPress={onAddPress}>
            <Ionicons name="add" size={20} color="#FFFFFF" />
            <Text style={styles.emptyButtonText}>Add Realtor</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  const renderItem = ({ item }: { item: AssignedRealtor }) => (
    <RealtorCard
      realtor={item}
      onPress={() => onRealtorPress(item)}
      fromQr={qrIds.has(item.realtor_id)}
    />
  );

  const displayedCount = qrActive ? qrRows.length : totalCount;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: INK }]}>
        <StatusBar style="light" />
        <View style={styles.headerContent}>
          <Text style={styles.headerTitle}>
            Realtors <Text style={styles.headerCount}>({displayedCount})</Text>
          </Text>
          <View style={styles.headerActions}>
            <TouchableOpacity style={styles.addButton} onPress={onAddPress}>
              <Ionicons name="add" size={24} color="#FFFFFF" />
            </TouchableOpacity>
            {onClose && (
              <TouchableOpacity style={styles.closeButton} onPress={onClose}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Search Bar */}
        <View
          style={[
            styles.searchContainer,
            { backgroundColor: 'rgba(255,255,255,0.15)' },
          ]}
        >
          <Ionicons name="search" size={18} color="rgba(255,255,255,0.7)" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by name, brokerage, phone..."
            placeholderTextColor="rgba(255,255,255,0.5)"
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            autoCorrect={false}
            cursorColor="#FFFFFF"
            selectionColor="rgba(255,255,255,0.4)"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons
                name="close-circle"
                size={18}
                color="rgba(255,255,255,0.7)"
              />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Error State */}
      {error && (
        <TouchableOpacity
          style={[styles.errorBanner, { backgroundColor: '#FEE2E2' }]}
          onPress={() => void retry()}
        >
          <Ionicons name="alert-circle" size={18} color="#DC2626" />
          <Text style={styles.errorText}>{error}</Text>
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      )}

      {/* Loading State */}
      {loading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={'#2563EB'} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
            Loading realtors...
          </Text>
        </View>
      ) : (
        <FlatList
          data={listData}
          keyExtractor={(item) => item.realtor_id}
          renderItem={renderItem}
          ListHeaderComponent={renderHeader}
          ListEmptyComponent={renderEmptyState}
          ListFooterComponent={
            qrActive ? null : loadingMore ? (
              <View style={styles.footerLoading}>
                <ActivityIndicator size="small" color={'#2563EB'} />
              </View>
            ) : hasMore && !error ? (
              <TouchableOpacity
                style={styles.footerLoading}
                onPress={() => void loadMore()}
              >
                <Text style={styles.loadMoreText}>Load more realtors</Text>
              </TouchableOpacity>
            ) : null
          }
          contentContainerStyle={
            listData.length === 0 ? styles.emptyList : styles.list
          }
          onEndReached={() => {
            if (!qrActive) void loadMore();
          }}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor="#2563EB"
              colors={['#2563EB']}
            />
          }
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Stage Info Modal */}
      <Modal visible={showStageInfo} transparent animationType="fade">
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowStageInfo(false)}
        >
          <View
            style={[
              styles.modalContent,
              { backgroundColor: colors.cardBackground },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              Relationship Stages
            </Text>
            <Text
              style={[styles.modalSubtitle, { color: colors.textSecondary }]}
            >
              Stages are automatically updated based on lead assignments, but
              can be manually overridden in the realtor detail screen.
            </Text>

            <View style={styles.stageExplanation}>
              <View style={[styles.stageDot, { backgroundColor: '#DC2626' }]} />
              <View style={styles.stageTextContainer}>
                <Text
                  style={[styles.stageLabel, { color: colors.textPrimary }]}
                >
                  Hot
                </Text>
                <Text
                  style={[
                    styles.stageDescription,
                    { color: colors.textSecondary },
                  ]}
                >
                  2 or more leads assigned
                </Text>
              </View>
            </View>

            <View style={styles.stageExplanation}>
              <View style={[styles.stageDot, { backgroundColor: '#D97706' }]} />
              <View style={styles.stageTextContainer}>
                <Text
                  style={[styles.stageLabel, { color: colors.textPrimary }]}
                >
                  Warm
                </Text>
                <Text
                  style={[
                    styles.stageDescription,
                    { color: colors.textSecondary },
                  ]}
                >
                  1 lead assigned
                </Text>
              </View>
            </View>

            <View style={styles.stageExplanation}>
              <View style={[styles.stageDot, { backgroundColor: '#2563EB' }]} />
              <View style={styles.stageTextContainer}>
                <Text
                  style={[styles.stageLabel, { color: colors.textPrimary }]}
                >
                  Cold
                </Text>
                <Text
                  style={[
                    styles.stageDescription,
                    { color: colors.textSecondary },
                  ]}
                >
                  No leads assigned
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => setShowStageInfo(false)}
            >
              <Text style={styles.modalCloseButtonText}>Got it</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingTop: screenTop(60, 40),
    paddingBottom: 16,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  headerCount: {
    fontSize: 20,
    fontWeight: '500',
    opacity: 0.7,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: '#FFFFFF',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 8,
  },
  errorText: {
    color: '#DC2626',
    fontSize: 13,
    flex: 1,
  },
  retryText: {
    color: '#991B1B',
    fontSize: 13,
    fontWeight: '700',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
  },
  list: {
    paddingBottom: 24,
  },
  footerLoading: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  loadMoreText: {
    color: '#2563EB',
    fontSize: 14,
    fontWeight: '700',
  },
  emptyList: {
    flexGrow: 1,
  },
  listHeader: {
    paddingTop: 8,
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingBottom: 8,
    gap: 4,
  },
  filterTab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  filterTabActive: {
    borderBottomWidth: 2,
    borderBottomColor: INK,
  },
  qrChipRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 10,
  },
  qrChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#86EFAC',
    backgroundColor: '#F0FDF4',
  },
  qrChipActive: {
    backgroundColor: '#15803D',
    borderColor: '#15803D',
  },
  qrChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#15803D',
  },
  qrChipTextActive: {
    color: '#FFFFFF',
  },
  filterTabText: {
    fontSize: 14,
    fontWeight: '500',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingBottom: 100,
  },
  emptyIcon: {
    fontSize: 64,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  emptyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: INK,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
  },
  emptyButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  infoButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 16,
    padding: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 20,
  },
  stageExplanation: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  stageDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    marginRight: 12,
  },
  stageTextContainer: {
    flex: 1,
  },
  stageLabel: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  stageDescription: {
    fontSize: 13,
  },
  modalCloseButton: {
    backgroundColor: INK,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  modalCloseButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
