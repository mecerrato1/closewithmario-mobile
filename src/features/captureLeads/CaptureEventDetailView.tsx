import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, RefreshControl, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TEXT_MAX_SCALE } from '../../brand/layout';
import { STATUS_DISPLAY_MAP } from '../../lib/leadsHelpers';
import type { CaptureLeadsError } from './captureLeadsApi';
import { CaptureErrorBox, asCaptureError, captureLeadsApi } from './captureLeadsClient';
import { captureLeadsStore, useCaptureLeadsState } from './captureLeadsStore';
import { CAPTURE_MAX_WIDTH, CAPTURE_STATE_COLORS, cs } from './captureLeadsStyles';
import type { CaptureAttendee, CaptureDetail, CaptureEvent, CaptureUnresolved } from './captureLeadsTypes';
import {
  CAPTURE_STATE_LABEL,
  captureLeadKey,
  keepSelectable,
  markContactedBatches,
  markContactedMessage,
  selectableAttendeeKeys,
} from './captureLeadsUi';

type Props = {
  eventId: string;
  onEdit: (event: CaptureEvent) => void;
  /** Leads changed (marked Contacted, linked or created): refresh counts and the lead list. */
  onChanged: () => void;
  onCanceled: () => void;
  onSignIn: () => void;
};

const statusLabel = (status: string | null) => (status ? STATUS_DISPLAY_MAP[status] || status : 'New');
const contactLine = (item: { email: string | null; phone: string | null }) => [item.email, item.phone].filter(Boolean).join(' · ');

export function CaptureEventDetailView({ eventId, onEdit, onChanged, onCanceled, onSignIn }: Props) {
  const store = captureLeadsStore();
  const state = useCaptureLeadsState();
  const api = captureLeadsApi();
  const insets = useSafeAreaInsets();
  const detail: CaptureDetail | null = state.details[eventId] || null;
  const selected = useMemo(() => state.selection[eventId] || [], [state.selection, eventId]);
  const [loadError, setLoadError] = useState<CaptureLeadsError | null>(null);
  const [actionError, setActionError] = useState<CaptureLeadsError | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const lastAction = useRef<(() => void) | null>(null);

  const setSelected = useCallback((keys: string[]) => {
    store.set((current) => ({ selection: { ...current.selection, [eventId]: keys } }));
  }, [store, eventId]);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const next = await api.detail(eventId);
      store.set((current) => ({
        details: { ...current.details, [eventId]: next },
        selection: { ...current.selection, [eventId]: keepSelectable(current.selection[eventId] || [], next.attendees) },
      }));
    } catch (error) {
      setLoadError(asCaptureError(error));
    }
  }, [api, store, eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectable = useMemo(() => selectableAttendeeKeys(detail?.attendees || []), [detail]);
  const event = detail?.event || null;

  async function run(label: string, action: () => Promise<string>) {
    if (busy) return;
    lastAction.current = () => void run(label, action);
    setBusy(label);
    setMessage('');
    setActionError(null);
    try {
      setMessage(await action());
      lastAction.current = null;
      await load();
      onChanged();
    } catch (error) {
      setActionError(asCaptureError(error));
    } finally {
      setBusy('');
    }
  }

  function markContacted() {
    if (!detail) return;
    const batches = markContactedBatches(selected, detail.attendees);
    if (!batches.length) return;
    void run('contacted', async () => {
      let updated = 0;
      let skipped = 0;
      for (const leads of batches) {
        const result = await api.markContacted(eventId, leads);
        updated += result.updated;
        skipped += result.skipped;
      }
      setSelected([]);
      return markContactedMessage(updated, skipped);
    });
  }

  function confirmCancel(target: CaptureEvent) {
    Alert.alert(
      `Cancel ${target.name}?`,
      'Anyone on the sign-in form gets a message to start over, and your QR code goes back to the general sign-up. Sign-ups already saved stay.',
      [
        { text: 'Keep event', style: 'cancel' },
        {
          text: 'Cancel event',
          style: 'destructive',
          onPress: () => {
            lastAction.current = () => confirmCancel(target);
            setBusy('cancel');
            setActionError(null);
            api.cancelEvent(target.id)
              .then(() => {
                lastAction.current = null;
                onCanceled();
              })
              .catch((error) => setActionError(asCaptureError(error)))
              .finally(() => setBusy(''));
          },
        },
      ],
    );
  }

  function resolve(item: CaptureUnresolved, decision: 'link' | 'create' | 'dismiss', candidate?: CaptureUnresolved['candidates'][number]) {
    void run(`${decision}:${item.checkinId}`, async () => {
      await api.resolveCheckin({
        checkinId: item.checkinId,
        decision,
        ...(candidate ? { leadSource: candidate.leadSource, leadId: candidate.leadId } : {}),
      });
      if (decision === 'link' && candidate) return `${item.name} linked to ${candidate.name}.`;
      if (decision === 'create') return `New lead created for ${item.name}.`;
      return `${item.name} dismissed.`;
    });
  }

  if (!detail) {
    return (
      <View style={[cs.scroll, { flex: 1 }]}>
        {loadError ? (
          <CaptureErrorBox error={loadError} onRetry={() => void load()} onSignIn={onSignIn} />
        ) : (
          <View style={[cs.center, { paddingVertical: 48 }]} accessibilityRole="progressbar">
            <ActivityIndicator />
            <Text style={cs.muted}>Loading…</Text>
          </View>
        )}
        {loadError && !loadError.retryable && loadError.kind !== 'signin' ? (
          <TouchableOpacity accessibilityRole="button" style={[cs.button, cs.secondary]} onPress={() => void load()}>
            <Text style={cs.secondaryText}>Try again</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  const header = (
    <View style={{ gap: 16, marginBottom: 8 }}>
      <View style={{ gap: 6 }}>
        <Text style={cs.title} accessibilityRole="header" maxFontSizeMultiplier={TEXT_MAX_SCALE}>
          {event ? event.name : 'General sign-ups'}
        </Text>
        <Text style={cs.muted} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
          {event
            ? `${event.windowLabel}${event.cohostName ? ` · with ${event.cohostName}` : ''}`
            : 'People who signed up when no event was on, last 90 days.'}
        </Text>
        {event ? (
          <View style={[cs.badge, { backgroundColor: CAPTURE_STATE_COLORS[event.state].background, borderColor: CAPTURE_STATE_COLORS[event.state].border }]}>
            <Text style={[cs.badgeText, { color: CAPTURE_STATE_COLORS[event.state].text }]}>{CAPTURE_STATE_LABEL[event.state]}</Text>
          </View>
        ) : null}
        {event && event.state !== 'canceled' && event.state !== 'ended' ? (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
            <TouchableOpacity accessibilityRole="button" style={[cs.button, cs.secondary, { flex: 1 }]} onPress={() => onEdit(event)} disabled={Boolean(busy)}>
              <Ionicons name="create-outline" size={18} color="#334155" />
              <Text style={cs.secondaryText}>Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={[cs.button, cs.secondary, { flex: 1 }]} onPress={() => confirmCancel(event)} disabled={Boolean(busy)}>
              {busy === 'cancel' ? <ActivityIndicator color="#BE123C" /> : <Ionicons name="close-circle-outline" size={18} color="#BE123C" />}
              <Text style={cs.dangerOutlineText}>Cancel event</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      {loadError ? <CaptureErrorBox error={loadError} onRetry={() => void load()} onSignIn={onSignIn} /> : null}
      {message ? (
        <View style={cs.successBox} accessibilityLiveRegion="polite"><Text style={cs.successText}>{message}</Text></View>
      ) : null}
      {actionError ? (
        <CaptureErrorBox
          error={actionError}
          retrying={Boolean(busy)}
          onRetry={lastAction.current ? () => lastAction.current?.() : undefined}
          onSignIn={onSignIn}
        />
      ) : null}

      {detail.unresolved.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={[cs.sectionTitle, { color: '#92400E' }]} accessibilityRole="header">
            Needs review ({detail.unresolved.length})
          </Text>
          <Text style={cs.muted}>These sign-ups match more than one of your leads. Link the right one, create a new lead, or dismiss.</Text>
          {detail.unresolved.map((item) => (
            <View key={item.checkinId} style={[cs.row, { borderColor: '#FCD34D', backgroundColor: '#FFFBEB', gap: 8 }]}>
              <Text style={cs.rowTitle}>{item.name}</Text>
              {contactLine(item) ? <Text style={cs.muted}>{contactLine(item)}</Text> : null}
              {item.candidates.map((candidate) => (
                <View key={captureLeadKey(candidate)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 10, padding: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[cs.body, cs.strong]}>{candidate.name} <Text style={[cs.muted, { fontWeight: '400' }]}>· {statusLabel(candidate.status)}</Text></Text>
                    {contactLine(candidate) ? <Text style={cs.muted}>{contactLine(candidate)}</Text> : null}
                  </View>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Link ${item.name} to ${candidate.name}`}
                    style={[cs.button, cs.secondary, { minWidth: 72 }]}
                    disabled={Boolean(busy)}
                    onPress={() => resolve(item, 'link', candidate)}
                  >
                    {busy === `link:${item.checkinId}` ? <ActivityIndicator /> : <Text style={cs.secondaryText}>Link</Text>}
                  </TouchableOpacity>
                </View>
              ))}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity accessibilityRole="button" style={[cs.button, cs.secondary, { flex: 1 }]} disabled={Boolean(busy)} onPress={() => resolve(item, 'create')}>
                  {busy === `create:${item.checkinId}` ? <ActivityIndicator /> : <Text style={cs.secondaryText}>Create new lead</Text>}
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" style={[cs.button, cs.secondary, { flex: 1 }]} disabled={Boolean(busy)} onPress={() => resolve(item, 'dismiss')}>
                  {busy === `dismiss:${item.checkinId}` ? <ActivityIndicator /> : <Text style={cs.secondaryText}>Dismiss</Text>}
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Text style={cs.sectionTitle} accessibilityRole="header">Sign-ups ({detail.attendees.length})</Text>
        {selectable.size > 0 ? (
          <TouchableOpacity
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected.length === selectable.size }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}
            onPress={() => setSelected(selected.length === selectable.size ? [] : [...selectable])}
          >
            <Ionicons name={selected.length === selectable.size ? 'checkbox' : 'square-outline'} size={22} color="#2563EB" />
            <Text style={cs.muted}>Select all new</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {detail.attendees.length === 0 ? <Text style={cs.muted}>No sign-ups yet.</Text> : null}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={detail.attendees}
        keyExtractor={captureLeadKey}
        ListHeaderComponent={header}
        contentContainerStyle={[cs.scroll, { gap: 8 }]}
        refreshControl={(
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        )}
        renderItem={({ item }) => (
          <AttendeeRow
            attendee={item}
            canSelect={selectable.has(captureLeadKey(item))}
            checked={selected.includes(captureLeadKey(item))}
            onToggle={() => {
              const key = captureLeadKey(item);
              setSelected(selected.includes(key) ? selected.filter((value) => value !== key) : [...selected, key]);
            }}
          />
        )}
      />
      {selectable.size > 0 ? (
        <View style={[cs.stickyBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          <View style={{ width: '100%', maxWidth: CAPTURE_MAX_WIDTH, alignSelf: 'center', gap: 4 }}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: !selected.length || Boolean(busy), busy: busy === 'contacted' }}
              style={[cs.button, cs.primary, (!selected.length || Boolean(busy)) && cs.disabled]}
              disabled={!selected.length || Boolean(busy)}
              onPress={markContacted}
            >
              {busy === 'contacted' ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="checkmark" size={18} color="#FFFFFF" />}
              <Text style={cs.primaryText}>Mark Contacted{selected.length ? ` (${selected.length})` : ''}</Text>
            </TouchableOpacity>
            <Text style={[cs.muted, { textAlign: 'center', fontSize: 12 }]}>
              Only leads still at New or Attempting Contact can be selected. Nothing moves backward.
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function AttendeeRow({ attendee, canSelect, checked, onToggle }: {
  attendee: CaptureAttendee;
  canSelect: boolean;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <View style={[cs.row, { flexDirection: 'row', gap: 8 }]}>
      {canSelect ? (
        <TouchableOpacity
          accessibilityRole="checkbox"
          accessibilityLabel={`Select ${attendee.name}`}
          accessibilityState={{ checked }}
          style={cs.checkbox}
          onPress={onToggle}
        >
          <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={24} color="#2563EB" />
        </TouchableOpacity>
      ) : (
        <View style={cs.checkbox} accessibilityElementsHidden importantForAccessibility="no">
          <Ionicons name="square-outline" size={24} color="#CBD5E1" />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[cs.body, cs.strong]} maxFontSizeMultiplier={TEXT_MAX_SCALE}>{attendee.name}</Text>
        {attendee.accessible && contactLine(attendee) ? (
          <Text style={cs.muted} numberOfLines={1} maxFontSizeMultiplier={TEXT_MAX_SCALE}>{contactLine(attendee)}</Text>
        ) : null}
        <View style={cs.chipRow}>
          {attendee.accessible ? <Chip text={statusLabel(attendee.status)} /> : null}
          <Chip text={attendee.createdLead ? 'New lead' : 'Existing lead'} />
          {attendee.marketingOptIn ? <Chip text="Opted in to marketing" tone="green" /> : null}
          {attendee.sharedWithCohost ? <Chip text="Shared with co-host" tone="blue" /> : null}
        </View>
      </View>
    </View>
  );
}

function Chip({ text, tone }: { text: string; tone?: 'green' | 'blue' }) {
  return (
    <View style={[cs.chip, tone === 'green' && cs.chipGreen, tone === 'blue' && cs.chipBlue]}>
      <Text style={[cs.chipText, tone === 'green' && cs.chipGreenText, tone === 'blue' && cs.chipBlueText]} maxFontSizeMultiplier={1.4}>
        {text}
      </Text>
    </View>
  );
}

