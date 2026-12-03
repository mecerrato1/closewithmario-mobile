import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TEXT_MAX_SCALE } from '../../brand/layout';
import { useAndroidBack } from '../../lib/useAndroidBack';
import type { CaptureLeadsError } from './captureLeadsApi';
import { CaptureErrorBox, asCaptureError, captureLeadsApi } from './captureLeadsClient';
import { captureLeadsStore, useCaptureLeadsState, type CaptureView } from './captureLeadsStore';
import { CAPTURE_STATE_COLORS, cs } from './captureLeadsStyles';
import { GENERAL_EVENT_ID, type CaptureEvent, type CaptureEventForm } from './captureLeadsTypes';
import { CAPTURE_STATE_LABEL, eventFormFrom, newEventForm, plural, shareText, applyAddedCohost } from './captureLeadsUi';
import { CaptureEventDetailView } from './CaptureEventDetailView';
import { CaptureEventFormView } from './CaptureEventFormView';
import { QrCodeView } from './QrCodeView';
import { copySignupLink, saveSignupQr, shareSignupQr } from './qrActions';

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

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const next = await api.overview();
      store.set({ overview: next });
    } catch (error) {
      setLoadError(asCaptureError(error));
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
        <ScrollView contentContainerStyle={cs.scroll}>
          {loadError ? (
            <CaptureErrorBox error={loadError} retrying={loading} onRetry={() => void loadOverview()} onSignIn={onSignIn} />
          ) : null}
          <View style={cs.card}>
            <View style={cs.center}>
              <QrCodeView value={overview.signupUrl} size={200} label="Your sign-up QR code" />
              <Text style={cs.liveLine} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
                {liveEvent ? (
                  <>
                    Now signing in: <Text style={cs.strong}>{liveEvent.name}</Text>
                  </>
                ) : (
                  'No event right now. The code opens a general sign-up.'
                )}
              </Text>
            </View>
            <View>
              <Text style={[cs.muted, { marginBottom: 4 }]}>Your permanent sign-up link</Text>
              <View style={cs.linkBox}>
                <Text style={cs.linkText} selectable numberOfLines={2}>
                  {overview.signupUrl}
                </Text>
              </View>
            </View>
            <View style={cs.grid}>
              <QrButton icon="expand-outline" label="Show QR Code" primary onPress={() => store.set({ showQr: true })} />
              <QrButton
                icon="share-outline"
                label="Share"
                busy={busyAction === 'share'}
                onPress={() =>
                  void runQrAction('share', () =>
                    shareSignupQr({
                      signupUrl: overview.signupUrl,
                      title: liveEvent ? liveEvent.name : `Sign up with ${overview.officerName}`,
                      text: shareText(overview, liveEvent?.name ?? null),
                    })
                  )
                }
              />
              <QrButton
                icon="copy-outline"
                label="Copy Link"
                busy={busyAction === 'copy'}
                onPress={() =>
                  void runQrAction('copy', async () => {
                    await copySignupLink(overview.signupUrl);
                    return 'Link copied';
                  })
                }
              />
              <QrButton
                icon="download-outline"
                label="Save Image"
                busy={busyAction === 'save'}
                onPress={() =>
                  void runQrAction('save', async () => {
                    const result = await saveSignupQr(overview.signupUrl);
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
                This code and link never change. They always open the sign-in for your event that is on now, so printed or shared
                copies follow whichever event is active.
              </Text>
            </View>
          </View>

          <TouchableOpacity accessibilityRole="button" style={[cs.button, cs.primary]} onPress={openNewEvent}>
            <Ionicons name="calendar-outline" size={18} color="#FFFFFF" />
            <Text style={cs.primaryText}>{state.form && !state.form.eventId ? 'Continue setting up event' : 'Set Up Event'}</Text>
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
        </ScrollView>
      )}

      {overview ? (
        <FullScreenQr
          visible={state.showQr}
          signupUrl={overview.signupUrl}
          title={liveEvent ? liveEvent.name : `Sign up with ${overview.officerName}`}
          onClose={() => store.set({ showQr: false })}
        />
      ) : null}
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
  signupUrl,
  title,
  onClose,
}: {
  visible: boolean;
  signupUrl: string;
  title: string;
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
          <QrCodeView value={signupUrl} size={size} label="Sign-up QR code" />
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
            Scan with your phone camera to sign in.
          </Text>
        </View>
      </View>
    </Modal>
  );
}
