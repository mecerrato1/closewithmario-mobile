// src/screens/realtors/AddRealtorScreen.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  View,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Switch,
  Modal,
  FlatList,
  Image,
} from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text, TextInput } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { useThemeColors } from '../../styles/theme';
import { createRealtorAndAssign, fetchBrokerages } from '../../lib/supabase/realtors';
import { supabase } from '../../lib/supabase';
import {
  addRealtorToMyList,
  findRealtorByEmail,
  realtorDisplayName,
  type ExistingRealtor,
} from '../../features/realtors/realtorDirectoryLink';
import { RelationshipStage, STAGE_CONFIG, LanguageCode, LANGUAGE_OPTIONS } from '../../lib/types/realtors';
import { formatPhoneNumber } from '../../lib/textTemplates';
import { 
  pickProfileImage, 
  requestMediaLibraryPermission, 
  uploadRealtorProfilePicture 
} from '../../utils/profilePicture';
import { getDeviceContacts, PickedContact } from '../../utils/vcard';
import { screenTop } from '../../lib/screenTop';

export type AddedRealtor = { id: string; name: string };

/** How the screen saves. The default writes with the officer's own session; tests and sample data swap it. */
export type AddRealtorDeps = {
  findByEmail: (email: string) => Promise<ExistingRealtor | null>;
  addToMyList: (realtorId: string, userId: string) => Promise<void>;
  create: typeof createRealtorAndAssign;
  uploadPicture: typeof uploadRealtorProfilePicture;
};

const defaultDeps: AddRealtorDeps = {
  findByEmail: (email) => findRealtorByEmail(supabase, email),
  addToMyList: (realtorId, userId) => addRealtorToMyList(supabase, realtorId, userId),
  create: createRealtorAndAssign,
  uploadPicture: uploadRealtorProfilePicture,
};

interface AddRealtorScreenProps {
  userId: string;
  onBack: () => void;
  /** Called with the Realtor now on the officer's list, whether new or already in the system. */
  onSuccess: (realtor: AddedRealtor) => void;
  deps?: AddRealtorDeps;
}

const STAGES: RelationshipStage[] = ['hot', 'warm', 'cold'];

export default function AddRealtorScreen({ userId, onBack, onSuccess, deps = defaultDeps }: AddRealtorScreenProps) {
  const { colors } = useThemeColors();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [brokerage, setBrokerage] = useState('');
  const [notes, setNotes] = useState('');
  const [stage, setStage] = useState<RelationshipStage>('warm');
  const [saving, setSaving] = useState(false);
  // A Realtor already in the system with this email, offered instead of a duplicate.
  const [existingRealtor, setExistingRealtor] = useState<ExistingRealtor | null>(null);
  
  // New fields
  const [active, setActive] = useState(true);
  const [campaignEligible, setCampaignEligible] = useState(true);
  const [emailOptOut, setEmailOptOut] = useState(false);
  const [primaryLanguage, setPrimaryLanguage] = useState<LanguageCode>('en');
  const [secondaryLanguage, setSecondaryLanguage] = useState<LanguageCode | 'none'>('none');

  // Brokerage autocomplete
  const [allBrokerages, setAllBrokerages] = useState<string[]>([]);
  const [showBrokerageSuggestions, setShowBrokerageSuggestions] = useState(false);

  // Language picker modals
  const [showPrimaryLanguagePicker, setShowPrimaryLanguagePicker] = useState(false);
  const [showSecondaryLanguagePicker, setShowSecondaryLanguagePicker] = useState(false);
  
  // Profile picture state
  const [profilePictureUri, setProfilePictureUri] = useState<string | null>(null);
  const [uploadingPicture, setUploadingPicture] = useState(false);

  // Contact picker state
  const [showContactPicker, setShowContactPicker] = useState(false);
  const [deviceContacts, setDeviceContacts] = useState<PickedContact[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [loadingContacts, setLoadingContacts] = useState(false);

  // Fetch brokerages on mount
  useEffect(() => {
    const loadBrokerages = async () => {
      const { data } = await fetchBrokerages();
      if (data) {
        setAllBrokerages(data);
      }
    };
    loadBrokerages();
  }, []);

  // Filter brokerages based on input
  const filteredBrokerages = useMemo(() => {
    if (!brokerage.trim()) return allBrokerages;
    const searchLower = brokerage.toLowerCase();
    return allBrokerages.filter((b) => b.toLowerCase().includes(searchLower));
  }, [brokerage, allBrokerages]);

  // Validation helpers
  const isValidEmail = (emailStr: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(emailStr.trim());
  };

  const isValidPhone = (phoneStr: string) => {
    const digits = phoneStr.replace(/\D/g, '');
    return digits.length === 10;
  };

  // Handle profile picture selection
  const handleSelectProfilePicture = async () => {
    const hasPermission = await requestMediaLibraryPermission();
    if (!hasPermission) {
      Alert.alert('Permission Required', 'Please allow access to your photo library to upload a profile picture.');
      return;
    }
    
    const result = await pickProfileImage();
    if (result && !result.canceled && result.assets[0]) {
      setProfilePictureUri(result.assets[0].uri);
    }
  };

  // Get initials for avatar placeholder
  const getInitials = () => {
    const first = firstName.trim()[0] || '';
    const last = lastName.trim()[0] || '';
    return `${first}${last}`.toUpperCase() || '?';
  };

  // Handle importing from device contacts
  const handleImportFromContacts = async () => {
    setLoadingContacts(true);
    const contacts = await getDeviceContacts();
    setLoadingContacts(false);
    if (contacts && contacts.length > 0) {
      setDeviceContacts(contacts);
      setContactSearch('');
      setShowContactPicker(true);
    }
  };

  // Handle selecting a contact from the picker
  const handleContactSelected = (contact: PickedContact) => {
    setFirstName(contact.firstName || '');
    setLastName(contact.lastName || '');
    if (contact.email) {
      setEmail(contact.email);
    }
    if (contact.phone) {
      const digits = contact.phone.replace(/\D/g, '');
      // Handle US numbers with country code prefix
      const normalizedDigits = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
      setPhone(formatPhoneNumber(normalizedDigits) || normalizedDigits);
    }
    if (contact.imageUri) {
      setProfilePictureUri(contact.imageUri);
    }
    setShowContactPicker(false);
  };

  // Filter device contacts based on search
  const filteredContacts = useMemo(() => {
    if (!contactSearch.trim()) return deviceContacts;
    const search = contactSearch.toLowerCase();
    return deviceContacts.filter((c) => {
      const fullName = `${c.firstName} ${c.lastName}`.toLowerCase();
      return fullName.includes(search) || c.email?.toLowerCase().includes(search) || c.phone?.includes(search);
    });
  }, [contactSearch, deviceContacts]);

  // All required fields must be filled
  const isValid = 
    firstName.trim().length > 0 && 
    lastName.trim().length > 0 && 
    email.trim().length > 0 &&
    phone.trim().length > 0 &&
    brokerage.trim().length > 0 &&
    primaryLanguage.length > 0 &&
    isValidEmail(email) &&
    isValidPhone(phone);

  const handleSave = async () => {
    // Check required fields
    if (!firstName.trim() || !lastName.trim() || !email.trim() || !phone.trim() || !brokerage.trim()) {
      Alert.alert('Missing Fields', 'Please fill in all required fields: First Name, Last Name, Email, Phone, and Brokerage.');
      return;
    }

    // Validate email format
    if (!isValidEmail(email)) {
      Alert.alert('Invalid Email', 'Please enter a valid email address.');
      return;
    }

    // Validate phone format (10 digits)
    if (!isValidPhone(phone)) {
      Alert.alert('Invalid Phone', 'Please enter a valid 10-digit phone number.');
      return;
    }

    setSaving(true);
    // A Realtor already in the system can be added to this officer's list instead.
    try {
      const match = await deps.findByEmail(email);
      if (match) {
        setExistingRealtor(match);
        setSaving(false);
        return;
      }
    } catch (lookupError) {
      setSaving(false);
      Alert.alert('Could not check this email', (lookupError as Error).message || 'Please try again.');
      return;
    }

    const { data, error } = await deps.create(userId, {
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      email: email.trim(),
      phone: phone.replace(/\D/g, '') || undefined, // Strip formatting, save digits only
      brokerage: brokerage.trim() || undefined,
      active,
      campaign_eligible: campaignEligible,
      email_opt_out: emailOptOut,
      preferred_language: primaryLanguage,
      secondary_language: secondaryLanguage === 'none' ? null : secondaryLanguage,
      notes: notes.trim() || undefined,
      relationship_stage: stage,
    });

    if (error) {
      setSaving(false);
      Alert.alert('Error', error.message || 'Failed to create realtor');
      return;
    }

    // Upload profile picture if one was selected
    if (profilePictureUri && data) {
      setUploadingPicture(true);
      const uploadResult = await deps.uploadPicture(data.realtor_id, profilePictureUri);
      setUploadingPicture(false);
      
      if (!uploadResult.success) {
        // Realtor was created but picture upload failed - still proceed but warn user
        Alert.alert('Note', 'Realtor created but profile picture upload failed. You can add it later from the realtor detail screen.');
      }
    }

    setSaving(false);
    if (!data) {
      Alert.alert('Error', 'The Realtor could not be confirmed. Refresh your Realtors list.');
      return;
    }
    onSuccess({ id: data.realtor_id, name: `${firstName.trim()} ${lastName.trim()}`.trim() });
  };

  const handleAddExisting = async () => {
    if (!existingRealtor || saving) return;
    setSaving(true);
    try {
      await deps.addToMyList(existingRealtor.id, userId);
      setSaving(false);
      onSuccess({ id: existingRealtor.id, name: realtorDisplayName(existingRealtor) });
    } catch {
      setSaving(false);
      Alert.alert('Not added', 'Could not add this Realtor to your Realtors list. Please try again.');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.headerBackground }]}>
        <StatusBar style="light" />
        <TouchableOpacity style={styles.backButton} onPress={onBack}>
          <Ionicons name="close" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Add Realtor</Text>
        <TouchableOpacity
          style={[styles.saveHeaderButton, !isValid && styles.saveHeaderButtonDisabled]}
          onPress={handleSave}
          disabled={!isValid || saving}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.saveHeaderButtonText}>Save</Text>
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView style={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {existingRealtor && (
            <View style={styles.existingBox} accessibilityRole="alert">
              <Text style={styles.existingText}>
                <Text style={styles.existingName}>{realtorDisplayName(existingRealtor)}</Text>
                {existingRealtor.brokerage ? ` (${existingRealtor.brokerage})` : ''} is already in the system with this email.
                {existingRealtor.active === false ? ' This Realtor is inactive. Ask an administrator to reactivate them.' : ''}
              </Text>
              {existingRealtor.active !== false && (
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.existingButton}
                  onPress={() => void handleAddExisting()}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.existingButtonText}>Add to my Realtors</Text>
                  )}
                </TouchableOpacity>
              )}
            </View>
          )}
          {/* Profile Picture Section */}
          <View style={[styles.section, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Profile Picture
            </Text>
            <View style={styles.profilePictureContainer}>
              <TouchableOpacity onPress={handleSelectProfilePicture} disabled={uploadingPicture}>
                {uploadingPicture ? (
                  <View style={styles.avatarPlaceholder}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  </View>
                ) : profilePictureUri ? (
                  <Image source={{ uri: profilePictureUri }} style={styles.avatarImage} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Text style={styles.avatarText}>{getInitials()}</Text>
                  </View>
                )}
                <View style={styles.avatarEditBadge}>
                  <Ionicons name="camera" size={12} color="#FFFFFF" />
                </View>
              </TouchableOpacity>
              <Text style={[styles.profilePictureHint, { color: colors.textSecondary }]}>
                Tap to add a photo
              </Text>
            </View>
          </View>

          {/* Import from Contacts Button */}
          <TouchableOpacity
            style={[styles.importContactsButton, { backgroundColor: colors.cardBackground, borderColor: '#2563EB' }]}
            onPress={handleImportFromContacts}
            disabled={loadingContacts}
          >
            {loadingContacts ? (
              <ActivityIndicator size="small" color="#2563EB" />
            ) : (
              <Ionicons name="person-add-outline" size={20} color="#2563EB" />
            )}
            <Text style={styles.importContactsText}>
              {loadingContacts ? 'Loading Contacts...' : 'Import from Contacts'}
            </Text>
          </TouchableOpacity>

          {/* Name Section */}
          <View style={[styles.section, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Contact Information
            </Text>

            <View style={styles.row}>
              <View style={styles.inputHalf}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>
                  First Name <Text style={styles.required}>*</Text>
                </Text>
                <TextInput
                  style={[styles.input, { color: colors.textPrimary, borderColor: colors.border }]}
                  placeholder="John"
                  placeholderTextColor={colors.textSecondary}
                  value={firstName}
                  onChangeText={setFirstName}
                  autoCapitalize="words"
                />
              </View>
              <View style={styles.inputHalf}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>
                  Last Name <Text style={styles.required}>*</Text>
                </Text>
                <TextInput
                  style={[styles.input, { color: colors.textPrimary, borderColor: colors.border }]}
                  placeholder="Smith"
                  placeholderTextColor={colors.textSecondary}
                  value={lastName}
                  onChangeText={setLastName}
                  autoCapitalize="words"
                />
              </View>
            </View>

            <View style={styles.inputFull}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>
                Email <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={[styles.input, { color: colors.textPrimary, borderColor: colors.border }]}
                placeholder="john@example.com"
                placeholderTextColor={colors.textSecondary}
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (existingRealtor) setExistingRealtor(null);
                }}
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <Text style={[styles.helperText, { color: '#2563EB' }]}>
                Email is required for realtors
              </Text>
            </View>

            <View style={styles.inputFull}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>
                Phone <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={[styles.input, { color: colors.textPrimary, borderColor: colors.border }]}
                placeholder="(555) 123-4567"
                placeholderTextColor={colors.textSecondary}
                value={phone}
                onChangeText={(text) => {
                  // Format phone as user types
                  const digits = text.replace(/\D/g, '');
                  setPhone(formatPhoneNumber(digits) || digits);
                }}
                keyboardType="phone-pad"
              />
            </View>

            <View style={styles.inputFull}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>
                Brokerage <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={[styles.input, { color: colors.textPrimary, borderColor: colors.border }]}
                placeholder="Type to search or enter new..."
                placeholderTextColor={colors.textSecondary}
                value={brokerage}
                onChangeText={(text) => {
                  setBrokerage(text);
                  setShowBrokerageSuggestions(true);
                }}
                onFocus={() => setShowBrokerageSuggestions(true)}
                autoCapitalize="words"
              />
              {/* Brokerage Suggestions Dropdown */}
              {showBrokerageSuggestions && allBrokerages.length > 0 && (
                <View style={[styles.suggestionsContainer, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
                  <Text style={[styles.suggestionsLabel, { color: colors.textSecondary }]}>
                    Select existing brokerage:
                  </Text>
                  {filteredBrokerages.slice(0, 10).map((b) => (
                    <TouchableOpacity
                      key={b}
                      style={[styles.suggestionItem, { borderBottomColor: colors.border }]}
                      onPress={() => {
                        setBrokerage(b);
                        setShowBrokerageSuggestions(false);
                      }}
                    >
                      <Text style={[styles.suggestionText, { color: colors.textPrimary }]}>{b}</Text>
                    </TouchableOpacity>
                  ))}
                  <TouchableOpacity
                    style={styles.dismissSuggestions}
                    onPress={() => setShowBrokerageSuggestions(false)}
                  >
                    <Text style={[styles.dismissText, { color: colors.textSecondary }]}>Dismiss</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>

          {/* Settings Section */}
          <View style={[styles.section, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
            {/* Active Toggle */}
            <View style={styles.toggleRow}>
              <View style={styles.toggleInfo}>
                <View style={styles.toggleIconContainer}>
                  <Ionicons name="checkmark-circle" size={20} color={active ? '#10B981' : colors.textSecondary} />
                </View>
                <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>Active</Text>
              </View>
              <Switch
                value={active}
                onValueChange={setActive}
                trackColor={{ false: colors.border, true: '#2563EB' }}
                thumbColor="#FFFFFF"
              />
            </View>

            {/* Campaign Eligible Toggle */}
            <View style={styles.toggleRow}>
              <View style={styles.toggleInfo}>
                <View style={styles.toggleIconContainer}>
                  <Ionicons name="mail" size={20} color={campaignEligible ? '#2563EB' : colors.textSecondary} />
                </View>
                <View style={styles.toggleTextContainer}>
                  <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>Eligible for email campaigns</Text>
                  <Text style={[styles.toggleHelper, { color: colors.textSecondary }]}>
                    When checked, this realtor will receive email campaigns sent to realtors.
                  </Text>
                </View>
              </View>
              <Switch
                value={campaignEligible}
                onValueChange={setCampaignEligible}
                trackColor={{ false: colors.border, true: '#2563EB' }}
                thumbColor="#FFFFFF"
              />
            </View>

            {/* Email Opt Out Toggle */}
            <View style={styles.toggleRow}>
              <View style={styles.toggleInfo}>
                <View style={styles.toggleIconContainer}>
                  <Ionicons name="close-circle" size={20} color={emailOptOut ? '#DC2626' : colors.textSecondary} />
                </View>
                <View style={styles.toggleTextContainer}>
                  <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>Unsubscribed from emails</Text>
                  <Text style={[styles.toggleHelper, { color: colors.textSecondary }]}>
                    When checked, this realtor is unsubscribed and will NOT receive email campaigns.
                  </Text>
                </View>
              </View>
              <Switch
                value={emailOptOut}
                onValueChange={setEmailOptOut}
                trackColor={{ false: colors.border, true: '#DC2626' }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>

          {/* Languages Section */}
          <View style={[styles.section, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
            <View style={styles.languageHeader}>
              <Ionicons name="globe-outline" size={20} color="#2563EB" />
              <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 0, marginLeft: 8 }]}>
                Languages
              </Text>
            </View>
            <Text style={[styles.languageHelper, { color: colors.textSecondary }]}>
              Primary language is English. Select a secondary language if applicable.
            </Text>
            
            <View style={styles.languageRow}>
              <View style={styles.languagePickerContainer}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>
                  Primary <Text style={styles.required}>*</Text>
                </Text>
                <TouchableOpacity
                  style={[styles.languageButton, { borderColor: colors.border, backgroundColor: colors.background }]}
                  onPress={() => setShowPrimaryLanguagePicker(true)}
                >
                  <Text style={[styles.languageButtonText, { color: colors.textPrimary }]}>
                    {LANGUAGE_OPTIONS.find(o => o.value === primaryLanguage)?.label || 'English'}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
              <View style={styles.languagePickerContainer}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Secondary</Text>
                <TouchableOpacity
                  style={[styles.languageButton, { borderColor: colors.border, backgroundColor: colors.background }]}
                  onPress={() => setShowSecondaryLanguagePicker(true)}
                >
                  <Text style={[styles.languageButtonText, { color: colors.textPrimary }]}>
                    {LANGUAGE_OPTIONS.find(o => o.value === secondaryLanguage)?.label || 'None'}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* Primary Language Picker Modal */}
          <Modal visible={showPrimaryLanguagePicker} transparent animationType="fade">
            <TouchableOpacity
              style={styles.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowPrimaryLanguagePicker(false)}
            >
              <View style={[styles.modalContent, { backgroundColor: colors.cardBackground }]}>
                <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Select Primary Language</Text>
                {LANGUAGE_OPTIONS.filter(opt => opt.value !== 'none').map((opt) => (
                  <TouchableOpacity
                    key={opt.value}
                    style={[
                      styles.modalOption,
                      { borderBottomColor: colors.border },
                      primaryLanguage === opt.value && styles.modalOptionSelected,
                    ]}
                    onPress={() => {
                      setPrimaryLanguage(opt.value as LanguageCode);
                      setShowPrimaryLanguagePicker(false);
                    }}
                  >
                    <Text style={[
                      styles.modalOptionText,
                      { color: primaryLanguage === opt.value ? '#2563EB' : colors.textPrimary },
                    ]}>
                      {opt.label}
                    </Text>
                    {primaryLanguage === opt.value && (
                      <Ionicons name="checkmark" size={20} color="#2563EB" />
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            </TouchableOpacity>
          </Modal>

          {/* Secondary Language Picker Modal */}
          <Modal visible={showSecondaryLanguagePicker} transparent animationType="fade">
            <TouchableOpacity
              style={styles.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowSecondaryLanguagePicker(false)}
            >
              <View style={[styles.modalContent, { backgroundColor: colors.cardBackground }]}>
                <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Select Secondary Language</Text>
                {LANGUAGE_OPTIONS.map((opt) => (
                  <TouchableOpacity
                    key={opt.value}
                    style={[
                      styles.modalOption,
                      { borderBottomColor: colors.border },
                      secondaryLanguage === opt.value && styles.modalOptionSelected,
                    ]}
                    onPress={() => {
                      setSecondaryLanguage(opt.value as LanguageCode | 'none');
                      setShowSecondaryLanguagePicker(false);
                    }}
                  >
                    <Text style={[
                      styles.modalOptionText,
                      { color: secondaryLanguage === opt.value ? '#2563EB' : colors.textPrimary },
                    ]}>
                      {opt.label}
                    </Text>
                    {secondaryLanguage === opt.value && (
                      <Ionicons name="checkmark" size={20} color="#2563EB" />
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            </TouchableOpacity>
          </Modal>

          {/* Relationship Stage */}
          <View style={[styles.section, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Relationship Stage
            </Text>
            <View style={styles.stageButtons}>
              {STAGES.map((s) => {
                const config = STAGE_CONFIG[s];
                const isSelected = stage === s;
                return (
                  <TouchableOpacity
                    key={s}
                    style={[
                      styles.stageButton,
                      { borderColor: colors.border },
                      isSelected && { backgroundColor: config.bgColor, borderColor: config.color },
                    ]}
                    onPress={() => setStage(s)}
                  >
                    <Text
                      style={[
                        styles.stageButtonText,
                        { color: isSelected ? config.color : colors.textSecondary },
                      ]}
                    >
                      {config.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Notes */}
          <View style={[styles.section, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Notes</Text>
            <TextInput
              style={[
                styles.notesInput,
                { color: colors.textPrimary, borderColor: colors.border },
              ]}
              placeholder="Add any notes about this realtor..."
              placeholderTextColor={colors.textSecondary}
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
            />
          </View>

          {/* Save Button */}
          <TouchableOpacity
            style={[styles.saveButton, (!isValid || saving) && styles.saveButtonDisabled]}
            onPress={handleSave}
            disabled={!isValid || saving}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="checkmark" size={20} color="#FFFFFF" />
                <Text style={styles.saveButtonText}>Add Realtor</Text>
              </>
            )}
          </TouchableOpacity>

          <View style={styles.bottomSpacer} />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Contact Picker Modal */}
      <Modal visible={showContactPicker} animationType="slide" presentationStyle="pageSheet">
        <View style={[styles.contactPickerContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.contactPickerHeader, { backgroundColor: colors.headerBackground }]}>
            <TouchableOpacity onPress={() => setShowContactPicker(false)}>
              <Ionicons name="close" size={24} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={styles.contactPickerTitle}>Select Contact</Text>
            <View style={{ width: 24 }} />
          </View>
          <View style={[styles.contactSearchContainer, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
            <Ionicons name="search" size={18} color={colors.textSecondary} />
            <TextInput
              style={[styles.contactSearchInput, { color: colors.textPrimary }]}
              placeholder="Search contacts..."
              placeholderTextColor={colors.textSecondary}
              value={contactSearch}
              onChangeText={setContactSearch}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {contactSearch.length > 0 && (
              <TouchableOpacity onPress={() => setContactSearch('')}>
                <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
          <FlatList
            data={filteredContacts}
            keyExtractor={(_, index) => index.toString()}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.contactItem, { borderBottomColor: colors.border }]}
                onPress={() => handleContactSelected(item)}
              >
                {item.imageUri ? (
                  <Image source={{ uri: item.imageUri }} style={styles.contactAvatar} />
                ) : (
                  <View style={styles.contactAvatarPlaceholder}>
                    <Text style={styles.contactAvatarText}>
                      {((item.firstName?.[0] || '') + (item.lastName?.[0] || '')).toUpperCase() || '?'}
                    </Text>
                  </View>
                )}
                <View style={styles.contactInfo}>
                  <Text style={[styles.contactName, { color: colors.textPrimary }]}>
                    {`${item.firstName} ${item.lastName}`.trim() || 'No Name'}
                  </Text>
                  {item.phone && (
                    <Text style={[styles.contactDetail, { color: colors.textSecondary }]}>{item.phone}</Text>
                  )}
                  {item.email && (
                    <Text style={[styles.contactDetail, { color: colors.textSecondary }]}>{item.email}</Text>
                  )}
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
            ListEmptyComponent={
              <View style={styles.contactEmptyContainer}>
                <Text style={[styles.contactEmptyText, { color: colors.textSecondary }]}>
                  No contacts found
                </Text>
              </View>
            }
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  existingBox: {
    margin: 16,
    marginBottom: 0,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FCD34D',
    backgroundColor: '#FFFBEB',
    gap: 10,
  },
  existingText: { fontSize: 14, color: '#78350F', lineHeight: 20 },
  existingName: { fontWeight: '700' },
  existingButton: {
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  existingButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: screenTop(60, 40),
    paddingBottom: 16,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  saveHeaderButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  saveHeaderButtonDisabled: {
    opacity: 0.5,
  },
  saveHeaderButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  keyboardView: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  section: {
    margin: 16,
    marginBottom: 0,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  inputHalf: {
    flex: 1,
    marginBottom: 12,
  },
  inputFull: {
    marginBottom: 12,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 6,
  },
  required: {
    color: '#DC2626',
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  stageButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  stageButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  stageButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  helperText: {
    fontSize: 12,
    marginTop: 4,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
  },
  toggleInfo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flex: 1,
    marginRight: 12,
  },
  toggleIconContainer: {
    width: 24,
    marginRight: 12,
  },
  toggleTextContainer: {
    flex: 1,
  },
  toggleLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
  toggleHelper: {
    fontSize: 12,
    marginTop: 4,
    lineHeight: 16,
  },
  languageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  languageHelper: {
    fontSize: 13,
    marginBottom: 16,
  },
  languageRow: {
    flexDirection: 'row',
    gap: 12,
  },
  languagePickerContainer: {
    flex: 1,
  },
  pickerWrapper: {
    borderWidth: 1,
    borderRadius: 8,
    overflow: 'hidden',
  },
  picker: {
    height: 50,
  },
  // Brokerage suggestions styles
  suggestionsContainer: {
    marginTop: 8,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
  },
  suggestionsLabel: {
    fontSize: 12,
    marginBottom: 8,
  },
  suggestionItem: {
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  suggestionText: {
    fontSize: 15,
  },
  dismissSuggestions: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  dismissText: {
    fontSize: 13,
  },
  // Language button styles
  languageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  languageButtonText: {
    fontSize: 15,
  },
  // Modal styles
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
    padding: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 16,
    textAlign: 'center',
  },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  modalOptionSelected: {
    backgroundColor: 'rgba(37, 99, 235, 0.1)',
  },
  modalOptionText: {
    fontSize: 16,
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    minHeight: 100,
    fontSize: 14,
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2563EB',
    marginHorizontal: 16,
    marginTop: 16,
    paddingVertical: 14,
    borderRadius: 12,
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  bottomSpacer: {
    height: 32,
  },
  profilePictureContainer: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  avatarPlaceholder: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#2563EB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarImage: {
    width: 80,
    height: 80,
    borderRadius: 40,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '700',
  },
  avatarEditBadge: {
    position: 'absolute',
    bottom: 0,
    right: -4,
    backgroundColor: '#2563EB',
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  profilePictureHint: {
    fontSize: 13,
    marginTop: 8,
  },
  // Import from Contacts button
  importContactsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  importContactsText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2563EB',
  },
  // Contact Picker Modal
  contactPickerContainer: {
    flex: 1,
  },
  contactPickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: screenTop(60, 40),
    paddingBottom: 16,
    paddingHorizontal: 16,
  },
  contactPickerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  contactSearchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  contactSearchInput: {
    flex: 1,
    fontSize: 15,
    padding: 0,
  },
  contactItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  contactAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  contactAvatarPlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#2563EB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  contactAvatarText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  contactInfo: {
    flex: 1,
  },
  contactName: {
    fontSize: 15,
    fontWeight: '600',
  },
  contactDetail: {
    fontSize: 13,
    marginTop: 2,
  },
  contactEmptyContainer: {
    padding: 32,
    alignItems: 'center',
  },
  contactEmptyText: {
    fontSize: 15,
  },
});
