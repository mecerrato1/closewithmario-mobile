import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  View,
} from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text, TextInput } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TEXT_MAX_SCALE } from '../../brand/layout';
import AddRealtorScreen, { type AddRealtorDeps } from '../../screens/realtors/AddRealtorScreen';
import type { CaptureLeadsError } from './captureLeadsApi';
import { CaptureErrorBox, asCaptureError, captureFixtures, captureLeadsApi, fixtureCaptureApi } from './captureLeadsClient';
import { cs } from './captureLeadsStyles';
import type { CaptureCohostOption, CaptureEventForm, CaptureOverview } from './captureLeadsTypes';
import {
  CAPTURE_EVENT_NAME_MAX,
  captureTimeZoneOptions,
  cohostChoices,
  cohostLabel,
  deviceTimeZone,
  eventFormProblem,
  saveEventBody,
  timeZoneLabel,
} from './captureLeadsUi';
import { mergeWall, wallLabel, wallToPickerDate } from './zonedTime';

type Props = {
  userId: string;
  overview: CaptureOverview;
  form: CaptureEventForm;
  onChange: (form: CaptureEventForm) => void;
  onCohostAdded: (option: CaptureCohostOption) => void;
  onCancel: () => void;
  onSaved: (eventId: string) => void;
  onSignIn: () => void;
};

export function CaptureEventFormView({ userId, overview, form, onChange, onCohostAdded, onCancel, onSaved, onSignIn }: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<CaptureLeadsError | null>(null);
  const [problem, setProblem] = useState('');
  const [picker, setPicker] = useState<'zone' | 'cohost' | null>(null);
  const [addingRealtor, setAddingRealtor] = useState(false);
  const update = (patch: Partial<CaptureEventForm>) => {
    setProblem('');
    onChange({ ...form, ...patch });
  };
  const zones = useMemo(() => captureTimeZoneOptions([deviceTimeZone(), form.savedTimeZone]), [form.savedTimeZone]);

  async function save() {
    if (saving) return;
    const issue = eventFormProblem(form);
    if (issue) {
      setProblem(issue);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await captureLeadsApi().saveEvent(saveEventBody(form));
      onSaved(result.id || form.eventId || '');
    } catch (saveError) {
      setError(asCaptureError(saveError));
    } finally {
      setSaving(false);
    }
  }

  const sample = captureFixtures();
  const realtorDeps: AddRealtorDeps | undefined = sample
    ? sample.fixtureAddRealtorDeps((id, name) => fixtureCaptureApi().addCohost(id, name))
    : undefined;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={cs.scroll} keyboardShouldPersistTaps="handled">
        <View>
          <Text style={cs.label} nativeID="capture-event-name">
            Event name
          </Text>
          <TextInput
            style={cs.input}
            value={form.name}
            onChangeText={(name) => update({ name })}
            maxLength={CAPTURE_EVENT_NAME_MAX}
            placeholder="Open house at 123 Main St"
            placeholderTextColor="#94A3B8"
            accessibilityLabelledBy="capture-event-name"
            accessibilityLabel="Event name"
            returnKeyType="done"
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
          />
        </View>

        <WallTimeField label="Starts" value={form.startsLocal} onChange={(startsLocal) => update({ startsLocal })} />
        <WallTimeField label="Ends" value={form.endsLocal} onChange={(endsLocal) => update({ endsLocal })} />

        <View>
          <Text style={cs.label}>Time zone</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Time zone, ${timeZoneLabel(form.timeZone)}`}
            style={cs.select}
            onPress={() => setPicker('zone')}
          >
            <Text style={cs.selectText} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
              {timeZoneLabel(form.timeZone)}
            </Text>
            <Ionicons name="chevron-down" size={18} color="#64748B" />
          </TouchableOpacity>
        </View>

        <View>
          <Text style={cs.label}>
            Co-host Realtor <Text style={cs.optional}>(optional)</Text>
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Co-host Realtor, ${cohostLabel(overview.cohostOptions, form)}`}
            style={cs.select}
            onPress={() => setPicker('cohost')}
          >
            <Text style={cs.selectText} numberOfLines={1} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
              {cohostLabel(overview.cohostOptions, form)}
            </Text>
            <Ionicons name="chevron-down" size={18} color="#64748B" />
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={cs.linkButton} onPress={() => setAddingRealtor(true)}>
            <Text style={cs.muted} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
              Not on your list? <Text style={cs.linkButtonText}>Add a new Realtor</Text>
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={cs.muted} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
          Sign-in opens 30 minutes before the start. A co-host gets a new lead only when the attendee agrees to share and is not
          already working with a Realtor.
        </Text>

        {problem ? (
          <View style={cs.errorBox} accessibilityRole="alert">
            <Text style={cs.errorText}>{problem}</Text>
          </View>
        ) : null}
        {error ? <CaptureErrorBox error={error} retrying={saving} onRetry={() => void save()} onSignIn={onSignIn} /> : null}

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity accessibilityRole="button" style={[cs.button, cs.secondary]} onPress={onCancel} disabled={saving}>
            <Text style={cs.secondaryText}>Back</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{
              busy: saving,
              disabled: saving || !form.name.trim(),
            }}
            style={[cs.button, cs.primary, { flex: 1 }, (saving || !form.name.trim()) && cs.disabled]}
            onPress={() => void save()}
            disabled={saving || !form.name.trim()}
          >
            {saving ? <ActivityIndicator color="#FFFFFF" /> : null}
            <Text style={cs.primaryText}>{form.eventId ? 'Save changes' : 'Create event'}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <OptionSheet
        visible={picker === 'zone'}
        title="Time zone"
        options={zones.map((zone) => ({
          id: zone.value,
          label: zone.label,
          disabled: false,
        }))}
        selectedId={form.timeZone}
        onPick={(id) => {
          if (id) update({ timeZone: id });
          setPicker(null);
        }}
        onClose={() => setPicker(null)}
      />
      <CohostSheet
        visible={picker === 'cohost'}
        overview={overview}
        form={form}
        onPick={(id) => {
          update({ cohostRealtorId: id });
          setPicker(null);
        }}
        onClose={() => setPicker(null)}
      />
      <Modal
        visible={addingRealtor}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setAddingRealtor(false)}
      >
        <AddRealtorScreen
          userId={userId}
          deps={realtorDeps}
          onBack={() => setAddingRealtor(false)}
          onSuccess={(realtor) => {
            // The new Realtor joins the picker and becomes the co-host; the rest of the form stays as typed.
            onCohostAdded({ id: realtor.id, name: realtor.name });
            setAddingRealtor(false);
          }}
        />
      </Modal>
    </KeyboardAvoidingView>
  );
}

function WallTimeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const { day, time } = wallLabel(value);
  const date = wallToPickerDate(value);

  if (Platform.OS === 'ios') {
    return (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Text style={[cs.label, { marginBottom: 0 }]}>{label}</Text>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <DateTimePicker
            value={date}
            mode="date"
            display="compact"
            accessibilityLabel={`${label} date`}
            onChange={(_event, picked) => picked && onChange(mergeWall(value, picked, 'date'))}
          />
          <DateTimePicker
            value={date}
            mode="time"
            display="compact"
            minuteInterval={5}
            accessibilityLabel={`${label} time`}
            onChange={(_event, picked) => picked && onChange(mergeWall(value, picked, 'time'))}
          />
        </View>
      </View>
    );
  }

  const open = (mode: 'date' | 'time') =>
    DateTimePickerAndroid.open({
      value: date,
      mode,
      onChange: (event, picked) => {
        if (event.type === 'set' && picked) onChange(mergeWall(value, picked, mode));
      },
    });

  return (
    <View>
      <Text style={cs.label}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`${label} date, ${day}`}
          style={[cs.select, { flex: 1 }]}
          onPress={() => open('date')}
        >
          <Ionicons name="calendar-outline" size={18} color="#64748B" />
          <Text style={cs.selectText}>{day}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`${label} time, ${time}`}
          style={[cs.select, { flex: 1 }]}
          onPress={() => open('time')}
        >
          <Ionicons name="time-outline" size={18} color="#64748B" />
          <Text style={cs.selectText}>{time}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

type SheetOption = { id: string | null; label: string; disabled: boolean };

function SheetFrame({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  // Android Back reaches the Modal's onRequestClose while it is open.
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }} edges={['top', 'bottom']}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderBottomColor: '#E2E8F0',
          }}
        >
          <Text style={[cs.title, { flex: 1 }]} accessibilityRole="header">
            {title}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Close ${title}`}
            style={cs.headerButton}
            onPress={onClose}
          >
            <Ionicons name="close" size={24} color="#334155" />
          </TouchableOpacity>
        </View>
        {children}
      </SafeAreaView>
    </Modal>
  );
}

function OptionRow({
  option,
  selected,
  onPick,
}: {
  option: SheetOption;
  selected: boolean;
  onPick: (id: string | null) => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: option.disabled }}
      disabled={option.disabled}
      onPress={() => onPick(option.id)}
      style={{
        minHeight: 48,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9',
      }}
    >
      <Text style={[cs.body, { flex: 1 }, option.disabled && { color: '#94A3B8' }]} maxFontSizeMultiplier={TEXT_MAX_SCALE}>
        {option.label}
      </Text>
      {selected ? <Ionicons name="checkmark" size={20} color="#2563EB" /> : null}
    </TouchableOpacity>
  );
}

function OptionSheet({
  visible,
  title,
  options,
  selectedId,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: SheetOption[];
  selectedId: string | null;
  onPick: (id: string | null) => void;
  onClose: () => void;
}) {
  return (
    <SheetFrame visible={visible} title={title} onClose={onClose}>
      <FlatList
        data={options}
        keyExtractor={(item) => item.id ?? 'none'}
        renderItem={({ item }) => <OptionRow option={item} selected={item.id === selectedId} onPick={onPick} />}
      />
    </SheetFrame>
  );
}

function CohostSheet({
  visible,
  overview,
  form,
  onPick,
  onClose,
}: {
  visible: boolean;
  overview: CaptureOverview;
  form: CaptureEventForm;
  onPick: (id: string | null) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const choices = useMemo(() => cohostChoices(overview.cohostOptions, form, query), [overview.cohostOptions, form, query]);
  const close = () => {
    setQuery('');
    onClose();
  };
  return (
    <SheetFrame visible={visible} title="Co-host Realtor" onClose={close}>
      <View style={{ padding: 12 }}>
        <TextInput
          style={cs.input}
          value={query}
          onChangeText={setQuery}
          placeholder={`Search ${overview.cohostOptions.length} Realtors`}
          placeholderTextColor="#94A3B8"
          accessibilityLabel="Search Realtors"
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
      </View>
      <FlatList
        data={choices}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => item.id ?? 'none'}
        initialNumToRender={20}
        renderItem={({ item }) => (
          <OptionRow
            option={item}
            selected={item.id === form.cohostRealtorId}
            onPick={(id) => {
              setQuery('');
              onPick(id);
            }}
          />
        )}
        ListEmptyComponent={<Text style={[cs.muted, { padding: 16 }]}>No Realtor matches “{query.trim()}”.</Text>}
      />
    </SheetFrame>
  );
}
