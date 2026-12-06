import React, { useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';

import { PUBLIC_BRAND } from '../../brand/brands';
import { availableBucket, CALL_QUEUE_FILTERS, callSection, type CallQueueFilter, type CallQueueItem, type CallQueuePage, type CallQueueScope } from './callQueue';
import { CallQueueRow } from './CallQueueRow';
import { useCallQueue } from './useCallQueue';
import { CaughtUp } from '../gio/CaughtUp';
import { screenTop } from '../../lib/screenTop';

type Props = {
  scope: CallQueueScope;
  loanOfficerId?: string | null;
  bucket: CallQueueFilter;
  onBucketChange: (bucket: CallQueueFilter) => void;
  /** From the dashboard's list: undefined when the server has no separate check-ins. */
  checkInCount?: number;
  /** The Needs admin card, for a super admin. */
  adminCard?: React.ReactElement | null;
  onBack: () => void;
  onOpen: (item: CallQueueItem, action?: 'call' | 'text') => void;
};

export function TodayCallsScreen({ scope, loanOfficerId, bucket: chosenBucket, onBucketChange, checkInCount, adminCard, onBack, onOpen }: Props) {
  const bucket = availableBucket(chosenBucket, checkInCount);
  const checkingIn = bucket === 'check_in';
  const { page, loading, error, refresh, loadMore } = useCallQueue({ enabled: true, scope, loanOfficerId, bucket, pageSize: 50 });
  // Counts stay on screen while another category loads.
  const [counts, setCounts] = useState<{ all: number; by: CallQueuePage['counts'] } | null>(null);
  React.useEffect(() => {
    if (page) setCounts({ all: page.allTotal, by: page.counts });
  }, [page]);

  const items = page?.items ?? [];
  const checkIns = counts ? counts.by.check_in : checkInCount;
  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.back}>
          <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Who should I call today?</Text>
      </View>

      {checkIns === undefined ? null : (
        <View style={styles.tabs}>
          {([['all', 'Today', counts?.all], ['check_in', 'Check-ins', checkIns]] as const).map(([key, label, count]) => {
            const active = (key === 'check_in') === checkingIn;
            return (
              <TouchableOpacity
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.tab, active && styles.tabActive]}
                onPress={() => onBucketChange(key)}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {label}{count === undefined ? '' : `  ${count}`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {checkingIn ? (
        <Text style={styles.explain}>
          Optional follow-ups: quiet leads and callbacks missed more than 7 days ago. They do not count toward Today.
        </Text>
      ) : (
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {CALL_QUEUE_FILTERS.map(({ key, label }) => {
            const active = key === bucket;
            const count = counts ? (key === 'all' ? counts.all : counts.by[key]) : null;
            return (
              <TouchableOpacity
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => onBucketChange(key)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {label}{count === null ? '' : `  ${count}`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
      )}

      <FlatList
        data={items}
        keyExtractor={(item) => `${item.leadSource}-${item.leadId}`}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading && items.length > 0} onRefresh={() => void refresh()} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={adminCard ? <View style={styles.admin}>{adminCard}</View> : null}
        renderItem={({ item, index }) => {
          const section = callSection(item);
          const startsSection = index === 0 || section !== callSection(items[index - 1]);
          return (
            <View>
              {startsSection ? <Text style={styles.section}>{section}</Text> : null}
              <CallQueueRow
                item={item}
                first={startsSection}
                onOpen={() => onOpen(item)}
                onCall={() => onOpen(item, 'call')}
                onText={() => onOpen(item, 'text')}
              />
            </View>
          );
        }}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.state} color="#2563EB" />
          ) : error ? (
            <TouchableOpacity accessibilityRole="button" style={styles.state} onPress={() => void refresh()}>
              <Text style={styles.stateText}>Couldn't load the call list. Tap to retry.</Text>
            </TouchableOpacity>
          ) : bucket === 'all' ? (
            <CaughtUp />
          ) : checkingIn ? (
            <Text style={[styles.state, styles.stateText]}>No check-ins right now.</Text>
          ) : (
            <Text style={[styles.state, styles.stateText]}>No contacts in this category.</Text>
          )
        }
        ListFooterComponent={loading && items.length > 0 ? <ActivityIndicator style={styles.footer} color="#2563EB" /> : null}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PUBLIC_BRAND.colors.canvas },
  header: { backgroundColor: PUBLIC_BRAND.colors.primary, paddingTop: screenTop(58, 40), paddingBottom: 14, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '700', flex: 1 },
  chips: { paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF', paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  chipActive: { borderColor: '#BFD3FB', backgroundColor: '#E8F0FE' },
  chipText: { color: '#475569', fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#1D4ED8' },
  list: { paddingBottom: 24 },
  tabs: { flexDirection: 'row', gap: 4, marginHorizontal: 14, marginTop: 10, padding: 4, borderRadius: 12, backgroundColor: '#E2E8F0' },
  tab: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: '#FFFFFF' },
  tabText: { color: '#475569', fontSize: 14, fontWeight: '600' },
  tabTextActive: { color: '#1D4ED8' },
  explain: { color: '#64748B', fontSize: 13, paddingHorizontal: 14, paddingTop: 10 },
  admin: { paddingTop: 4 },
  section: { color: '#475569', fontSize: 12, fontWeight: '700', textTransform: 'uppercase', paddingHorizontal: 14, paddingTop: 14, paddingBottom: 6 },
  state: { marginTop: 48, alignSelf: 'center', paddingHorizontal: 24 },
  stateText: { color: '#64748B', fontSize: 14, textAlign: 'center' },
  footer: { padding: 16 },
});
