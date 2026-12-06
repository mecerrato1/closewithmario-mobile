import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text, TextInput } from '../../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TEXT_MAX_SCALE } from '../../brand/layout';
import { useAndroidBack } from '../../lib/useAndroidBack';
import type { CaptureLeadsError } from './captureLeadsApi';
import { CaptureErrorBox, asCaptureError, captureLeadsApi } from './captureLeadsClient';
import { captureLeadsStore, useCaptureLeadsState, type CaptureView } from './captureLeadsStore';
import { CAPTURE_STATE_COLORS, cs } from './captureLeadsStyles';
import { GENERAL_EVENT_ID, type CaptureEvent, type CaptureEventForm, type CaptureOverview } from './captureLeadsTypes';
import {
  CAPTURE_STATE_LABEL,
  REALTOR_CONNECT_PLACE_MAX,
  applyAddedCohost,
  eventFormFrom,
  newEventForm,
  plural,
  realtorAddBadge,
  realtorAddedLine,
  realtorConnectLink,
  shareText,
  type CaptureQrKind,
} from './captureLeadsUi';
import { CaptureEventDetailView } from './CaptureEventDetailView';
import { CaptureEventFormView } from './CaptureEventFormView';
import { QrCodeView } from './QrCodeView';
import { copyQrLink, saveQr, shareQr } from './qrActions';
import { openRealtorInRealtorsTab, realtorsListChanged } from '../realtors/realtorNavigation';

type Props = {
  userId: string;
  onClose: () => void;
  /** Leads were created or changed: refresh the lead list. */
  onLeadsChanged: () => void;
  /** The session expired: send the officer to sign in. */
  onSignIn: () => void;
};

const formIsDirty = (form: CaptureEventForm | null, original: CaptureEventForm | null) =>
  Boolean(
    form &&
      (!original
        ? form.name.trim().length > 0 || form.cohostRealtorId !== null
        : JSON.stringify({ ...form }) !== JSON.stringify({ ...original }))
  );

export function CaptureLeadsScreen({ userId, onClose, onLeadsChanged, onSignIn }: Props) {
  const store = captureLeadsStore();
  const state = useCaptureLeadsState();
  const api = captureLeadsApi();
  const insets = useSafeAreaInsets();
  const [loadError, setLoadError] = useState<CaptureLeadsError | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { overview, view } = state;

  /** Resolves true when a fresh overview arrived. */
  const loadOverview = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const next = await api.overview();
      store.set({ overview: next });
      return true;
    } catch (error) {
      setLoadError(asCaptureError(error));
      return false;
    } finally {
      setLoading(false);
    }
  }, [api, store]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    []
  );

  const showNotice = (text: string) => {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 3000);
  };

  const setView = (next: CaptureView) => store.set({ view: next });
  const liveEvent = overview?.events.find((event) => event.state === 'live') || null;
  const connectUrl = overview?.connectUrl || null;
  // The Realtor tab only exists when the server sent a Realtor QR link.
  const qrTab = connectUrl ? state.qrTab : 'buyer';
  const realtorLink = connectUrl ? realtorConnectLink(connectUrl, state.realtorPlace) : '';
  const showingRealtorQr = qrTab === 'realtor' && Boolean(connectUrl);

  const originalForm = (form: CaptureEventForm | null): CaptureEventForm | null => {
    if (!form?.eventId) return null;
    const saved = overview?.events.find((event) => event.id === form.eventId);
    return saved ? eventFormFrom(saved) : null;
  };

  /** Leaving the form drops what was typed, so ask first when there is something to lose. */
  const leaveForm = (then: () => void) => {
    if (!formIsDirty(state.form, originalForm(state.form))) {
      store.set({ form: null });
      then();
      return;
    }
    Alert.alert('Discard this event?', 'What you typed will not be saved.', [
      { text: 'Keep editing', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          store.set({ form: null });
          then();
        },
      },
    ]);
  };

  const closeAll = () => {
    const finish = () => {
      store.set({
        open: false,
        view: { kind: 'home' },
        showQr: false,
        form: null,
        selection: {},
      });
      onClose();
    };
    if (view.kind === 'form') leaveForm(finish);
    else finish();
  };

  const goBack = () => {
    if (state.showQr) {
      store.set({ showQr: false });
      return;
    }
    if (view.kind === 'form') {
      leaveForm(() => setView(view.returnTo === 'home' ? { kind: 'home' } : { kind: 'detail', eventId: view.returnTo.eventId }));
    } else if (view.kind === 'detail') {
      setView({ kind: 'home' });
    } else {
      closeAll();
    }
  };
  useAndroidBack(true, goBack);

  const openNewEvent = () => {
    // An unsaved new event comes back as it was left.
    if (!state.form || state.form.eventId) store.set({ form: newEventForm(new Date()) });
    setView({ kind: 'form', returnTo: 'home' });
  };

  const openEditEvent = (event: CaptureEvent) => {
    if (state.form?.eventId !== event.id) store.set({ form: eventFormFrom(event) });
    setView({ kind: 'form', returnTo: { eventId: event.id } });
  };

  async function runQrAction(label: string, action: () => Promise<string | void>) {
    if (busyAction) return;
    setBusyAction(label);
    try {
      const message = await action();
      if (message) showNotice(message);
    } catch {
      showNotice(label === 'copy' ? 'Could not copy the link.' : 'That did not work. Try again.');
    } finally {
      setBusyAction('');
    }
  }

  const title = view.kind === 'form' ? (state.form?.eventId ? 'Edit event' : 'Set up an event') : 'Capture Leads';

  return (
    <View style={cs.screen}>
      <StatusBar style="light" />
      <View style={[cs.header, { paddingTop: insets.top + 6 }]}>
        {view.kind !== 'home' ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" style={cs.headerButton} onPress={goBack}>
            <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
          </TouchableOpacity>
        ) : (
          <View style={cs.headerButton} />
        )}
        <Text style={cs.headerTitle} accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {title}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Close Capture Leads"
          style={cs.headerButton}
          onPress={closeAll}
        >
          <Ionicons name="close" size={26} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {!overview ? (
        <ScrollView contentContainerStyle={cs.scroll}>
          {loadError ? (
            <CaptureErrorBox error={loadError} retrying={loading} onRetry={() => void loadOverview()} onSignIn={onSignIn} />
          ) : (
            <View style={[cs.center, { paddingVertical: 48 }]} accessibilityRole="progressbar">
              <ActivityIndicator />
              <Text style={cs.muted}>Loading…</Text>
            </View>
          )}
          {loadError && !loadError.retryable && loadError.kind !== 'signin' ? (
            <TouchableOpacity accessibilityRole="button" style={[cs.button, cs.secondary]} onPress={() => void loadOverview()}>
              <Text style={cs.secondaryText}>Try again</Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      ) : view.kind === 'form' && state.form ? (
        <CaptureEventFormView
          userId={userId}
          overview={overview}
          form={state.form}
          onChange={(form) => store.set({ form })}
          onCohostAdded={(option) =>
            store.set((current) =>
              current.overview && current.form ? applyAddedCohost(current.overview, current.form, option) : {}
            )
          }
          onCancel={goBack}
          onSaved={(savedId) => {
            store.set({
              form: null,
              view: view.kind === 'form' && view.returnTo !== 'home' ? { kind: 'detail', eventId: savedId } : { kind: 'home' },
            });
            void loadOverview();
          }}
          onSignIn={onSignIn}
        />
      ) : view.kind === 'detail' ? (
        <CaptureEventDetailView
          key={view.eventId}
          eventId={view.eventId}
          onEdit={openEditEvent}
          onChanged={() => {
            void loadOverview();
            onLeadsChanged();
          }}
          onCanceled={() => {
            setView({ kind: 'home' });
            void loadOverview();
          }}
          onSignIn={onSignIn}
        />
      ) : (
        <ScrollView contentContainerStyle={cs.scroll} keyboardShouldPersistTaps="handled">
          {loadError ? (
            <CaptureErrorBox error={loadError} retrying={loading} onRetry={() => void loadOverview()} onSignIn={onSignIn} />
          ) : null}
          {connectUrl ? (
            <View style={cs.segment} accessibilityRole="tablist">
              {(
                [
                  ['buyer', 'Buyer QR', 'home-outline'],
                  ['realtor', 'Realtor QR', 'briefcase-outline'],
                ] as const
              ).map(([key, label, icon]) => {
                const selected = qrTab === key;
                return (
                  <TouchableOpacity
                    key={key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    style={[cs.segmentItem, selected && cs.segmentActive]}
                    onPress={() => store.set({ qrTab: key })}
                  >
                    <Ionicons name={icon} size={16} color={selected ? '#0F172A' : '#475569'} />
                    <Text style={[cs.segmentText, selected && cs.segmentTextActive]} maxFontSizeMultiplier={1.3}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}

          {qrTab === 'realtor' && connectUrl ? (
            <>
              <QrCard
                link={realtorLink}
                kind="realtor"
                qrLabel="Your Realtor QR code"
                linkLabel="Your Realtor link"
                busyAction={busyAction}
                notice={notice}
                onShowFullScreen={() => store.set({ showQr: true })}
                onAction={runQrAction}
                shareTitle={`Connect with ${overview.officerName}`}
                shareMessage={`Add yourself to ${overview.officerName}'s Realtor list`}
                top={
                  <View>
                    <Text style={cs.label} nativeID="realtorPlaceLabel" maxFontSizeMultiplier={TEXT_MAX_SCALE}>
                      Where are you? <Text style={cs.optional}>(optional)</Text>
                    </Text>
                    <TextInput
                      style={cs.input}
                      value={state.realtorPlace}
                      onChangeText={(realtorPlace) => store.set({ realtorPlace })}
                      placeholder="Doral Chamber mixer"
                      placeholderTextColor="#94A3B8"
                      accessibilityLabelledBy="realtorPlaceLabel"
                      accessibilityLabel="Where are you? Optional"
                      maxLength={REALTOR_CONNECT_PLACE_MAX * 2}
                      autoCapitalize="words"
                      returnKeyType="done"
                      maxFontSizeMultiplier={TEXT_MAX_SCALE}
                    />
                  </View>
                }
                note="Realtors who send the form go straight onto your Realtors list, with the date, time and the place above. A Realtor already in the directory is added to your list without changing their details."
              />
              <RealtorAddsList
                overview={overview}
                refreshing={loading}
                onRefresh={() => {
                  // New Realtors also show on the Realtors tab.
                  void loadOverview().then((ok) => ok && realtorsListChanged());
                }}
                onOpen={(realtorId) => openRealtorInRealtorsTab(realtorId)}
              />
            </>
          ) : (
            <>
              <QrCard
                link={overview.signupUrl}
                kind="buyer"
                qrLabel="Your sign-up QR code"
                linkLabel="Your permanent sign-up link"
                busyAction={busyAction}
                notice={notice}
                onShowFullScreen={() => store.set({ showQr: true })}
                onAction={runQrAction}
                shareTitle={liveEvent ? liveEvent.name : `Sign up with ${overview.officerName}`}
                shareMessage={shareText(overview, liveEvent?.name ?? null)}
                caption={
                  liveEvent ? (
                    <>
                      Now signing in: <Text style={cs.strong}>{liveEvent.name}</Text>
                    </>
                  ) : (
                    'No event right now. The code opens a general sign-up.'
                  )
                }
                note="This code and link never change. They always open the sign-in for your event that is on now, so printed or shared copies follow whichever event is active."
              />

              <TouchableOpacity accessibilityRole="button" style={[cs.button, cs.primary]} onPress={openNewEvent}>
                <Ionicons name="calendar-outline" size={18} color="#FFFFFF" />
                <Text style={cs.primaryText}>
                  {state.form && !state.form.eventId ? 'Continue setting up event' : 'Set Up Event'}
                </Text>
              </TouchableOpacity>

              <View style={{ gap: 8 }}>
                <Text style={cs.sectionTitle} accessibilityRole="header">
                  Recent events
                </Text>
                {overview.events.map((event) => {
                  const colors = CAPTURE_STATE_COLORS[event.state];
                  return (
                    <TouchableOpacity
                      key={event.id}
                      accessibilityRole="button"
                      accessibilityHint="Opens who signed up"
                      style={cs.row}
                      onPress={() => setView({ kind: 'detail', eventId: event.id })}
                    >
                      <View style={cs.rowTop}>
                        <Text style={cs.rowTitle} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
                          {event.name}
                        </Text>
                        <View
                          style={[
                            cs.badge,
                            {
                              backgroundColor: colors.background,
                              borderColor: colors.border,
                            },
                          ]}
                        >
                          <Text style={[cs.badgeText, { color: colors.text }]}>{CAPTURE_STATE_LABEL[event.state]}</Text>
                        </View>
                      </View>
                      <Text style={cs.muted} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
                        {event.windowLabel}
                        {event.cohostName ? ` · with ${event.cohostName}` : ''}
                      </Text>
                      <Text style={[cs.muted, { color: '#334155' }]} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
                        {plural(event.signups, 'sign-up')}
                        {event.needsReview > 0 ? <Text style={cs.review}>{`  ${event.needsReview} to review`}</Text> : null}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity
                  accessibilityRole="button"
                  style={[cs.row, cs.rowDashed]}
                  onPress={() => setView({ kind: 'detail', eventId: GENERAL_EVENT_ID })}
                >
                  <Text style={cs.rowTitle}>General sign-ups</Text>
                  <Text style={cs.muted} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
                    Outside any event, last 90 days · {plural(overview.general.signups, 'sign-up')}
                    {overview.general.needsReview > 0 ? (
                      <Text style={cs.review}>{`  ${overview.general.needsReview} to review`}</Text>
                    ) : null}
                  </Text>
                </TouchableOpacity>
                {overview.events.length === 0 ? (
                  <Text style={cs.muted}>No events yet. Set one up so sign-ups show the event name and date.</Text>
                ) : null}
              </View>
            </>
          )}
        </ScrollView>
      )}

      {overview ? (
        <FullScreenQr
          visible={state.showQr}
          value={showingRealtorQr ? realtorLink : overview.signupUrl}
          title={
            showingRealtorQr
              ? `Connect with ${overview.officerName}`
              : liveEvent
              ? liveEvent.name
              : `Sign up with ${overview.officerName}`
          }
          subtitle={
            showingRealtorQr
              ? 'Realtors: scan with your phone camera to join my Realtors list.'
              : 'Scan with your phone camera to sign in.'
          }
          qrLabel={showingRealtorQr ? 'Realtor QR code' : 'Sign-up QR code'}
          onClose={() => store.set({ showQr: false })}
        />
      ) : null}
    </View>
  );
}

function QrCard({
  link,
  kind,
  qrLabel,
  linkLabel,
  caption,
  top,
  note,
  busyAction,
  notice,
  shareTitle,
  shareMessage,
  onShowFullScreen,
  onAction,
}: {
  link: string;
  kind: CaptureQrKind;
  qrLabel: string;
  linkLabel: string;
  caption?: React.ReactNode;
  top?: React.ReactNode;
  note: string;
  busyAction: string;
  notice: string;
  shareTitle: string;
  shareMessage: string;
  onShowFullScreen: () => void;
  onAction: (label: string, action: () => Promise<string | void>) => Promise<void>;
}) {
  return (
    <View style={cs.card}>
      {top}
      <View style={cs.center}>
        <QrCodeView value={link} size={200} label={qrLabel} />
        {caption ? (
          <Text style={cs.liveLine} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
            {caption}
          </Text>
        ) : null}
      </View>
      <View>
        <Text style={[cs.muted, { marginBottom: 4 }]} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
          {linkLabel}
        </Text>
        <View style={cs.linkBox}>
          <Text style={cs.linkText} selectable numberOfLines={3} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
            {link}
          </Text>
        </View>
      </View>
      <View style={cs.grid}>
        <QrButton icon="expand-outline" label="Show QR Code" primary onPress={onShowFullScreen} />
        <QrButton
          icon="share-outline"
          label="Share"
          busy={busyAction === 'share'}
          onPress={() => void onAction('share', () => shareQr({ link, kind, title: shareTitle, text: shareMessage }))}
        />
        <QrButton
          icon="copy-outline"
          label="Copy Link"
          busy={busyAction === 'copy'}
          onPress={() =>
            void onAction('copy', async () => {
              await copyQrLink(link);
              return 'Link copied';
            })
          }
        />
        <QrButton
          icon="download-outline"
          label="Save Image"
          busy={busyAction === 'save'}
          onPress={() =>
            void onAction('save', async () => {
              const result = await saveQr(link, kind);
              return result === 'saved' ? 'QR code saved' : undefined;
            })
          }
        />
      </View>
      {notice ? (
        <Text style={cs.notice} accessibilityLiveRegion="polite">
          {notice}
        </Text>
      ) : null}
      <View style={cs.warning}>
        <Ionicons name="information-circle-outline" size={18} color="#B45309" />
        <Text style={cs.warningText} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
          {note}
        </Text>
      </View>
    </View>
  );
}

function RealtorAddsList({
  overview,
  refreshing,
  onRefresh,
  onOpen,
}: {
  overview: CaptureOverview;
  refreshing: boolean;
  onRefresh: () => void;
  onOpen: (realtorId: string) => void;
}) {
  const adds = overview.recentRealtors ?? [];
  return (
    <View style={{ gap: 8 }}>
      <View style={cs.sectionHeader}>
        <Text style={[cs.sectionTitle, { flex: 1 }]} accessibilityRole="header" maxFontSizeMultiplier={TEXT_MAX_SCALE}>
          Added from your Realtor QR
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Refresh the list of Realtors added from your QR"
          accessibilityState={{ busy: refreshing }}
          style={cs.smallButton}
          onPress={onRefresh}
          disabled={refreshing}
        >
          {refreshing ? <ActivityIndicator size="small" /> : <Ionicons name="refresh" size={18} color="#1D4ED8" />}
          <Text style={cs.linkButtonText} maxFontSizeMultiplier={1.3}>
            Refresh
          </Text>
        </TouchableOpacity>
      </View>
      {overview.recentRealtorsUnavailable ? (
        <Text style={cs.muted} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
          This list could not load. Tap Refresh to try again.
        </Text>
      ) : adds.length === 0 ? (
        <Text style={cs.muted} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
          No Realtors yet. Show the code to a Realtor you meet.
        </Text>
      ) : (
        adds.map((add) => (
          <TouchableOpacity
            key={add.realtorId}
            accessibilityRole="button"
            accessibilityHint="Opens this Realtor on your Realtors list"
            style={cs.row}
            onPress={() => onOpen(add.realtorId)}
          >
            <View style={cs.rowTop}>
              <Text style={cs.rowTitle} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
                {add.name}
              </Text>
              <View style={[cs.chip, add.created ? cs.chipGreen : cs.chipBlue]}>
                <Text style={[cs.chipText, add.created ? cs.chipGreenText : cs.chipBlueText]} maxFontSizeMultiplier={1.3}>
                  {realtorAddBadge(add)}
                </Text>
              </View>
            </View>
            <Text style={cs.muted} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
              {realtorAddedLine(add)}
            </Text>
          </TouchableOpacity>
        ))
      )}
    </View>
  );
}

function QrButton({
  icon,
  label,
  onPress,
  primary = false,
  busy = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  primary?: boolean;
  busy?: boolean;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ busy }}
      style={[cs.button, cs.gridItem, primary ? cs.primary : cs.secondary]}
      onPress={onPress}
      disabled={busy}
    >
      {busy ? (
        <ActivityIndicator color={primary ? '#FFFFFF' : '#334155'} />
      ) : (
        <Ionicons name={icon} size={18} color={primary ? '#FFFFFF' : '#334155'} />
      )}
      <Text style={primary ? cs.primaryText : cs.secondaryText} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function FullScreenQr({
  visible,
  value,
  title,
  subtitle,
  qrLabel,
  onClose,
}: {
  visible: boolean;
  value: string;
  title: string;
  subtitle: string;
  qrLabel: string;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const size = Math.min(width * 0.88, height * 0.6, 720);
  // SafeAreaView can't measure itself inside a Modal, so pad with the screen's own insets.
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View
        style={{
          flex: 1,
          backgroundColor: '#FFFFFF',
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
      >
        <StatusBar style="dark" />
        <View style={{ alignItems: 'flex-end', padding: 12 }}>
          <TouchableOpacity accessibilityRole="button" style={[cs.button, cs.secondary]} onPress={onClose}>
            <Ionicons name="close" size={18} color="#334155" />
            <Text style={cs.secondaryText}>Close</Text>
          </TouchableOpacity>
        </View>
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 16,
            padding: 24,
          }}
        >
          <QrCodeView value={value} size={size} label={qrLabel} />
          <Text
            style={{
              fontSize: 22,
              fontWeight: '700',
              color: '#0F172A',
              textAlign: 'center',
            }}
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
          >
            {title}
          </Text>
          <Text style={{ fontSize: 15, color: '#475569', textAlign: 'center' }} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
            {subtitle}
          </Text>
        </View>
      </View>
    </Modal>
  );
}
