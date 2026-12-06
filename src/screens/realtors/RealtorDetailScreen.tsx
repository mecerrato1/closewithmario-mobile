// src/screens/realtors/RealtorDetailScreen.tsx
import React, { useState, useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  View,
  ScrollView,
  StyleSheet,
  Linking,
  Alert,
  ActivityIndicator,
  Platform,
  Switch,
  Modal,
  FlatList,
  Image,
} from 'react-native';
import { hapticWarning } from '../../lib/haptics';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text, TextInput } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { useThemeColors } from '../../styles/theme';
import { formatPhoneNumber } from '../../lib/textTemplates';
import {
  REALTOR_TEXT_TEMPLATES,
  fetchRealtorTemplates,
  fillRealtorTemplate,
  getRealtorTemplateText,
  getRealtorTemplateName,
  getRealtorTemplateSubject,
  type RealtorTextTemplate,
  type RealtorTemplateVariables,
} from '../../lib/realtorTextTemplates';
import {
  AssignedRealtor,
  RelationshipStage,
  RealtorActivity,
  getRealtorFullName,
  getRealtorInitials,
  STAGE_CONFIG,
  LANGUAGE_OPTIONS,
} from '../../lib/types/realtors';
import {
  updateAssignment,
  updateRealtor,
  logRealtorActivity,
  fetchRealtorActivity,
  touchRealtor,
} from '../../lib/supabase/realtors';
import { authenticatedFetch } from '../../lib/authenticatedFetch';
import { CRM_API_BASE_URL } from '../../features/leads/crmLeadApi';
import { removeRealtorFromMyList, type RemoveRealtorFetch } from '../../features/realtors/realtorListApi';
import type { UserRole } from '../../lib/roles';
import { useRealtorLeads } from '../../features/realtors/useRealtorLeads';
import { LanguageCode } from '../../lib/types/realtors';
import RealtorStageBadge from '../../components/realtors/RealtorStageBadge';
import { saveContact } from '../../utils/vcard';
import { FLORIDA_COUNTIES } from '../../utils/floridaCounties';
import { AiRewriteToolbar, AiRewriteToolbarRef } from '../../components/AiRewriteToolbar';
import { 
  pickProfileImage, 
  requestMediaLibraryPermission, 
  uploadRealtorProfilePicture, 
  removeRealtorProfilePicture 
} from '../../utils/profilePicture';
import { screenTop } from '../../lib/screenTop';

const INK = '#0B1220';

interface RealtorDetailScreenProps {
  realtor: AssignedRealtor;
  userId: string;
  onBack: () => void;
  onUpdate: () => void;
  onLeadSelect?: (leadId: string, source: 'lead' | 'meta') => void;
  currentLOInfo?: { firstName: string; lastName: string; phone: string; email: string; aiDraftAccess?: boolean } | null;
  /** Only loan officers have a Realtors list to remove a Realtor from. */
  userRole?: UserRole;
}

const STAGES: RelationshipStage[] = ['hot', 'warm', 'cold'];

// Lead status configuration for display
const LEAD_STATUS_CONFIG: Record<string, { label: string; color: string; bgColor: string }> = {
  new: { label: 'New', color: '#2563EB', bgColor: '#E8F0FE' },
  attempting_contact: { label: 'Attempting Contact', color: '#D97706', bgColor: '#FEF3C7' },
  contacted: { label: 'Contacted', color: '#3B82F6', bgColor: '#DBEAFE' },
  gathering_docs: { label: 'Docs Requested', color: '#F97316', bgColor: '#FFEDD5' },
  working_on_credit: { label: 'Working on Credit', color: '#DC2626', bgColor: '#FEE2E2' },
  qualified: { label: 'Pre-Approved', color: '#10B981', bgColor: '#D1FAE5' },
  in_process: { label: 'In Process', color: '#2563EB', bgColor: '#DBEAFE' },
  nurturing: { label: 'Nurturing', color: '#0D9488', bgColor: '#CCFBF1' },
  closed: { label: 'Closed', color: '#059669', bgColor: '#D1FAE5' },
  unqualified: { label: 'Unqualified', color: '#6B7280', bgColor: '#F3F4F6' },
  lost_deal: { label: 'Lost Deal', color: '#616161', bgColor: '#F5F5F5' },
};

const getLeadStatusDisplay = (status: string | null) => {
  if (!status) return { label: 'No Status', color: '#64748B', bgColor: '#F3F4F6' };
  const normalized = status.toLowerCase();
  return LEAD_STATUS_CONFIG[normalized] || { 
    label: status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()), 
    color: '#6B7280', 
    bgColor: '#F3F4F6' 
  };
};

export default function RealtorDetailScreen({
  realtor,
  userId,
  onBack,
  onUpdate,
  onLeadSelect,
  currentLOInfo,
  userRole,
}: RealtorDetailScreenProps) {
  const { colors } = useThemeColors();
  const [stage, setStage] = useState<RelationshipStage>(realtor.relationship_stage);
  const [notes, setNotes] = useState(realtor.assignment_notes || '');
  const [saving, setSaving] = useState(false);
  const [activities, setActivities] = useState<RealtorActivity[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(true);
  const [showAllLeads, setShowAllLeads] = useState(false);
  const {
    items: leads,
    loading: loadingLeads,
    loadingMore: loadingMoreLeads,
    hasMore: hasMoreLeads,
    totalCount: leadCount,
    error: leadError,
    loadMore: loadMoreLeads,
    retry: retryLeads,
  } = useRealtorLeads(realtor.realtor_id);

  useEffect(() => {
    setShowAllLeads(false);
  }, [realtor.realtor_id]);

  // Editable realtor settings
  const [active, setActive] = useState(realtor.active);
  const [campaignEligible, setCampaignEligible] = useState(realtor.campaign_eligible);
  const [emailOptOut, setEmailOptOut] = useState(realtor.email_opt_out);
  const [leadEligible, setLeadEligible] = useState(realtor.lead_eligible);
  const [aiDraftAccess, setAiDraftAccess] = useState(realtor.ai_draft_access);
  const [countyFilter, setCountyFilter] = useState<string[]>(realtor.county_filter || []);
  const [showCountyPicker, setShowCountyPicker] = useState(false);
  const [primaryLanguage, setPrimaryLanguage] = useState<LanguageCode>(realtor.preferred_language);
  const [secondaryLanguage, setSecondaryLanguage] = useState<LanguageCode | 'none'>(realtor.secondary_language || 'none');
  
  // Language picker modals
  const [showPrimaryLanguagePicker, setShowPrimaryLanguagePicker] = useState(false);
  const [showSecondaryLanguagePicker, setShowSecondaryLanguagePicker] = useState(false);
  
  // Profile picture state
  const [profilePictureUrl, setProfilePictureUrl] = useState<string | null>(realtor.profile_picture_url);
  const [uploadingPicture, setUploadingPicture] = useState(false);
  
  // Text template state
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [templateMode, setTemplateMode] = useState<'text' | 'email'>('text');
  const [realtorTemplates, setRealtorTemplates] = useState<RealtorTextTemplate[]>(REALTOR_TEXT_TEMPLATES);
  const [useSpanishTemplates, setUseSpanishTemplates] = useState(false);
  const [showCustomMessage, setShowCustomMessage] = useState(false);
  const [customMessageText, setCustomMessageText] = useState('');
  const customMsgAiRef = useRef<AiRewriteToolbarRef>(null);

  const fullName = getRealtorFullName(realtor);
  const initials = getRealtorInitials(realtor);
  const touchCurrentAssignment = async () => {
    if (realtor.assignment_id) {
      await touchRealtor(realtor.assignment_id);
    }
  };

  // Fetch activity on mount. Linked leads use the focused paginated API hook.
  useEffect(() => {
    const loadData = async () => {
      const { data: activityData } = await fetchRealtorActivity(realtor.realtor_id, userId);
      setActivities(activityData || []);
      setLoadingActivities(false);
    };
    loadData();
  }, [realtor.realtor_id, userId]);

  useEffect(() => {
    let isMounted = true;

    const loadTemplates = async () => {
      const remoteTemplates = await fetchRealtorTemplates(true);
      if (isMounted && remoteTemplates.length > 0) {
        setRealtorTemplates(remoteTemplates);
      }
    };

    loadTemplates();

    return () => {
      isMounted = false;
    };
  }, [realtor.realtor_id]);

  const handleStageChange = async (newStage: RelationshipStage) => {
    if (!realtor.assignment_id) return;
    setStage(newStage);
    setSaving(true);
    const { error } = await updateAssignment(realtor.assignment_id, {
      relationship_stage: newStage,
    });
    setSaving(false);
    if (error) {
      Alert.alert('Error', 'Failed to update stage');
      setStage(realtor.relationship_stage);
    } else {
      onUpdate();
    }
  };

  // Handlers for realtor settings
  const handleActiveChange = async (value: boolean) => {
    setActive(value);
    const { error } = await updateRealtor(realtor.realtor_id, { active: value });
    if (error) {
      Alert.alert('Error', 'Failed to update active status');
      setActive(realtor.active);
    } else {
      onUpdate();
    }
  };

  const handleCampaignEligibleChange = async (value: boolean) => {
    setCampaignEligible(value);
    const { error } = await updateRealtor(realtor.realtor_id, { campaign_eligible: value });
    if (error) {
      Alert.alert('Error', 'Failed to update campaign eligibility');
      setCampaignEligible(realtor.campaign_eligible);
    } else {
      onUpdate();
    }
  };

  const handleEmailOptOutChange = async (value: boolean) => {
    setEmailOptOut(value);
    const { error } = await updateRealtor(realtor.realtor_id, { email_opt_out: value });
    if (error) {
      Alert.alert('Error', 'Failed to update email preference');
      setEmailOptOut(realtor.email_opt_out);
    } else {
      onUpdate();
    }
  };

  const handleLeadEligibleChange = async (value: boolean) => {
    setLeadEligible(value);
    if (!value) {
      setCountyFilter([]);
      setShowCountyPicker(false);
    }
    const { error } = await updateRealtor(realtor.realtor_id, { 
      lead_eligible: value,
      ...(!value ? { county_filter: null } : {}),
    });
    if (error) {
      Alert.alert('Error', 'Failed to update lead eligibility');
      setLeadEligible(realtor.lead_eligible);
      setCountyFilter(realtor.county_filter || []);
    } else {
      onUpdate();
    }
  };

  const handleAiDraftAccessChange = async (value: boolean) => {
    setAiDraftAccess(value);
    const { error } = await updateRealtor(realtor.realtor_id, { ai_draft_access: value });
    if (error) {
      Alert.alert('Error', 'Failed to update AI draft access');
      setAiDraftAccess(realtor.ai_draft_access);
    } else {
      onUpdate();
    }
  };

  const handleCountyToggle = async (county: string) => {
    const isSelected = countyFilter.includes(county);
    const updated = isSelected
      ? countyFilter.filter(c => c !== county)
      : [...countyFilter, county];
    setCountyFilter(updated);
    const { error } = await updateRealtor(realtor.realtor_id, { 
      county_filter: updated.length > 0 ? updated : null 
    });
    if (error) {
      Alert.alert('Error', 'Failed to update county filter');
      setCountyFilter(realtor.county_filter || []);
    } else {
      onUpdate();
    }
  };

  const handleClearCounties = async () => {
    setCountyFilter([]);
    const { error } = await updateRealtor(realtor.realtor_id, { county_filter: null });
    if (error) {
      Alert.alert('Error', 'Failed to clear county filter');
      setCountyFilter(realtor.county_filter || []);
    } else {
      onUpdate();
    }
  };

  const handlePrimaryLanguageChange = async (value: LanguageCode) => {
    setPrimaryLanguage(value);
    setShowPrimaryLanguagePicker(false);
    const { error } = await updateRealtor(realtor.realtor_id, { preferred_language: value });
    if (error) {
      Alert.alert('Error', 'Failed to update language');
      setPrimaryLanguage(realtor.preferred_language);
    } else {
      onUpdate();
    }
  };

  const handleSecondaryLanguageChange = async (value: LanguageCode | 'none') => {
    setSecondaryLanguage(value);
    setShowSecondaryLanguagePicker(false);
    const { error } = await updateRealtor(realtor.realtor_id, { 
      secondary_language: value === 'none' ? null : value 
    });
    if (error) {
      Alert.alert('Error', 'Failed to update language');
      setSecondaryLanguage(realtor.secondary_language || 'none');
    } else {
      onUpdate();
    }
  };

  const handleSaveNotes = async () => {
    if (!realtor.assignment_id) return;
    setSaving(true);
    const { error } = await updateAssignment(realtor.assignment_id, { notes });
    setSaving(false);
    if (error) {
      Alert.alert('Error', 'Failed to save notes');
    } else {
      onUpdate();
    }
  };

  const handleCall = async () => {
    if (realtor.phone) {
      Linking.openURL(`tel:${realtor.phone}`);
      await logRealtorActivity(realtor.realtor_id, userId, 'call');
      await touchCurrentAssignment();
      onUpdate();
    } else {
      Alert.alert('No Phone', 'This realtor has no phone number on file.');
    }
  };

  const handleText = async () => {
    if (realtor.phone) {
      setTemplateMode('text');
      setShowTemplateModal(true);
    } else {
      Alert.alert('No Phone', 'This realtor has no phone number on file.');
    }
  };

  const handleEmail = async () => {
    if (realtor.email) {
      setTemplateMode('email');
      setShowTemplateModal(true);
    } else {
      Alert.alert('No Email', 'This realtor has no email on file.');
    }
  };

  const handleTemplateSelect = async (templateId: string) => {
    const template = realtorTemplates.find(t => t.id === templateId);
    if (!template) return;

    const variables: RealtorTemplateVariables = {
      realtorFname: realtor.first_name || 'there',
      brokerage: realtor.brokerage || '[Brokerage]',
      loFullname: currentLOInfo 
        ? `${currentLOInfo.firstName} ${currentLOInfo.lastName}`.trim() 
        : '[Loan Officer]',
      loFname: currentLOInfo?.firstName || '[LO First Name]',
      loPhone: currentLOInfo?.phone || '[LO Phone]',
      loEmail: currentLOInfo?.email || '[LO Email]',
    };

    const templateText = getRealtorTemplateText(template, useSpanishTemplates);
    const messageBody = fillRealtorTemplate(templateText, variables);
    
    setShowTemplateModal(false);

    if (templateMode === 'text') {
      const encodedBody = encodeURIComponent(messageBody);
      await logRealtorActivity(realtor.realtor_id, userId, 'text');
      await touchCurrentAssignment();
      onUpdate();
      Linking.openURL(`sms:${realtor.phone}?body=${encodedBody}`);
    } else if (templateMode === 'email') {
      const subject = encodeURIComponent(getRealtorTemplateSubject(template, useSpanishTemplates));
      const body = encodeURIComponent(messageBody);
      await logRealtorActivity(realtor.realtor_id, userId, 'email');
      await touchCurrentAssignment();
      onUpdate();
      
      // Try Outlook first, fallback to mailto
      const outlookUrl = `ms-outlook://compose?to=${realtor.email}&subject=${subject}&body=${body}`;
      const mailtoUrl = `mailto:${realtor.email}?subject=${subject}&body=${body}`;

      try {
        const canOpenOutlook = await Linking.canOpenURL(outlookUrl);
        if (canOpenOutlook) {
          await Linking.openURL(outlookUrl);
        } else {
          await Linking.openURL(mailtoUrl);
        }
      } catch (error) {
        console.error('Error opening email client:', error);
        try {
          await Linking.openURL(mailtoUrl);
        } catch (e) {
          console.error('Error opening mailto:', e);
        }
      }
    }
  };

  const handleCustomMessageSend = async () => {
    if (!customMessageText.trim()) return;

    const realtorFname = realtor.first_name || 'there';
    const loPhone = currentLOInfo?.phone || '[LO Phone]';
    const loEmail = currentLOInfo?.email || '[LO Email]';
    
    const messageBody = `Hi ${realtorFname} 👋\n\n${customMessageText.trim()}\n\nYou can reach me at:\n☎️ ${formatPhoneNumber(loPhone)}\n📧 ${loEmail}`;
    
    setShowTemplateModal(false);
    setShowCustomMessage(false);
    setCustomMessageText('');

    if (templateMode === 'text') {
      const encodedBody = encodeURIComponent(messageBody);
      await logRealtorActivity(realtor.realtor_id, userId, 'text');
      await touchCurrentAssignment();
      onUpdate();
      Linking.openURL(`sms:${realtor.phone}?body=${encodedBody}`);
    } else if (templateMode === 'email') {
      const subject = encodeURIComponent('Quick message');
      const body = encodeURIComponent(messageBody);
      await logRealtorActivity(realtor.realtor_id, userId, 'email');
      await touchCurrentAssignment();
      onUpdate();
      
      // Try Outlook first, fallback to mailto
      const outlookUrl = `ms-outlook://compose?to=${realtor.email}&subject=${subject}&body=${body}`;
      const mailtoUrl = `mailto:${realtor.email}?subject=${subject}&body=${body}`;

      try {
        const canOpenOutlook = await Linking.canOpenURL(outlookUrl);
        if (canOpenOutlook) {
          await Linking.openURL(outlookUrl);
        } else {
          await Linking.openURL(mailtoUrl);
        }
      } catch (error) {
        console.error('Error opening email client:', error);
        try {
          await Linking.openURL(mailtoUrl);
        } catch (e) {
          console.error('Error opening mailto:', e);
        }
      }
    }
  };

  const handleSaveContact = async () => {
    if (!realtor.phone && !realtor.email) {
      Alert.alert('Missing Info', 'This realtor has no phone or email to save.');
      return;
    }

    try {
      await saveContact({
        firstName: realtor.first_name,
        lastName: realtor.last_name,
        phone: realtor.phone || undefined,
        email: realtor.email || undefined,
        company: 'Realtor',
        notes: realtor.brokerage ? `Brokerage: ${realtor.brokerage}` : undefined,
        imageUri: realtor.profile_picture_url || undefined,
      });
    } catch (error) {
      console.error('[Contacts] Failed to save realtor contact:', error);
      Alert.alert('Error', 'Could not save contact. Please try again.');
    }
  };

  // "Remove from my list": the website removes only this officer's own link to the Realtor.
  // The shared Realtor record stays in the directory and on leads.
  const canRemoveFromList = userRole === 'loan_officer';
  const [removing, setRemoving] = useState(false);

  const removeFromList = async () => {
    setRemoving(true);
    const result = await removeRealtorFromMyList(
      realtor.realtor_id,
      authenticatedFetch as unknown as RemoveRealtorFetch,
      CRM_API_BASE_URL
    );
    setRemoving(false);
    if (result.ok) {
      onUpdate();
      onBack();
      return;
    }
    // Already off the list (for example removed on the website): the list needs to catch up.
    if (result.kind === 'not_on_list') onUpdate();
    if (result.kind === 'signin') {
      Alert.alert('Sign in again', result.message);
      return;
    }
    Alert.alert(
      'Could not remove',
      result.message,
      result.retryable
        ? [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Retry', onPress: () => void removeFromList() },
          ]
        : undefined
    );
  };

  const handleRemoveFromList = () => {
    if (removing) return;
    Alert.alert('Remove from your list?', 'They stay in the shared directory and on your leads.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { hapticWarning(); void removeFromList(); } },
    ]);
  };

  // Handle profile picture change
  const handleChangeProfilePicture = async () => {
    Alert.alert(
      'Profile Picture',
      'Choose an option',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Choose from Library',
          onPress: async () => {
            const hasPermission = await requestMediaLibraryPermission();
            if (!hasPermission) {
              Alert.alert('Permission Required', 'Please allow access to your photo library to upload a profile picture.');
              return;
            }
            
            const result = await pickProfileImage();
            if (result && !result.canceled && result.assets[0]) {
              setUploadingPicture(true);
              const uploadResult = await uploadRealtorProfilePicture(realtor.realtor_id, result.assets[0].uri);
              setUploadingPicture(false);
              
              if (uploadResult.success && uploadResult.url) {
                setProfilePictureUrl(uploadResult.url);
                onUpdate();
              } else {
                Alert.alert('Upload Failed', uploadResult.error || 'Failed to upload picture');
              }
            }
          },
        },
        ...(profilePictureUrl ? [{
          text: 'Remove Picture',
          style: 'destructive' as const,
          onPress: async () => {
            setUploadingPicture(true);
            const result = await removeRealtorProfilePicture(realtor.realtor_id, profilePictureUrl);
            setUploadingPicture(false);
            
            if (result.success) {
              setProfilePictureUrl(null);
              onUpdate();
            } else {
              Alert.alert('Error', result.error || 'Failed to remove picture');
            }
          },
        }] : []),
      ]
    );
  };

  const formatActivityDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'call':
        return 'call-outline';
      case 'text':
        return 'chatbubble-outline';
      case 'email':
        return 'mail-outline';
      case 'meeting':
        return 'people-outline';
      case 'note':
      default:
        return 'document-text-outline';
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: INK }]}>
        <StatusBar style="light" />
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" style={styles.backButton} onPress={onBack}>
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {fullName}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Profile Card */}
        <View style={[styles.profileCard, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
          <TouchableOpacity onPress={handleChangeProfilePicture} disabled={uploadingPicture}>
            {uploadingPicture ? (
              <View style={styles.avatar}>
                <ActivityIndicator size="small" color="#FFFFFF" />
              </View>
            ) : profilePictureUrl ? (
              <Image 
                source={{ uri: profilePictureUrl }} 
                style={styles.avatarImage}
              />
            ) : (
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initials}</Text>
              </View>
            )}
            <View style={styles.avatarEditBadge}>
              <Ionicons name="camera" size={12} color="#FFFFFF" />
            </View>
          </TouchableOpacity>
          <Text style={[styles.name, { color: colors.textPrimary }]}>{fullName}</Text>
          {realtor.brokerage && (
            <Text style={[styles.brokerage, { color: colors.textSecondary }]}>
              {realtor.brokerage}
            </Text>
          )}

          {/* Contact Actions */}
          <View style={styles.contactActions}>
            <TouchableOpacity style={styles.contactButton} onPress={handleCall}>
              <View style={[styles.contactIcon, { backgroundColor: '#10B981' }]}>
                <Ionicons name="call" size={20} color="#FFFFFF" />
              </View>
              <Text style={[styles.contactLabel, { color: colors.textSecondary }]}>Call</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.contactButton} onPress={handleText}>
              <View style={[styles.contactIcon, { backgroundColor: INK }]}>
                <Ionicons name="chatbubble" size={20} color="#FFFFFF" />
              </View>
              <Text style={[styles.contactLabel, { color: colors.textSecondary }]}>Text</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.contactButton} onPress={handleEmail}>
              <View style={[styles.contactIcon, { backgroundColor: '#3B82F6' }]}>
                <Ionicons name="mail" size={20} color="#FFFFFF" />
              </View>
              <Text style={[styles.contactLabel, { color: colors.textSecondary }]}>Email</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.contactButton} onPress={handleSaveContact}>
              <View style={[styles.contactIcon, { backgroundColor: '#F59E0B' }]}>
                <Ionicons name="person-add" size={20} color="#FFFFFF" />
              </View>
              <Text style={[styles.contactLabel, { color: colors.textSecondary }]}>Save</Text>
            </TouchableOpacity>
          </View>

          {/* Contact Info */}
          <View style={[styles.infoSection, { borderTopColor: colors.border }]}>
            {realtor.phone && (
              <View style={styles.infoRow}>
                <Ionicons name="call-outline" size={16} color={colors.textSecondary} />
                <Text style={[styles.infoText, { color: colors.textPrimary }]}>{formatPhoneNumber(realtor.phone)}</Text>
              </View>
            )}
            {realtor.email && (
              <View style={styles.infoRow}>
                <Ionicons name="mail-outline" size={16} color={colors.textSecondary} />
                <Text style={[styles.infoText, { color: colors.textPrimary }]}>{realtor.email}</Text>
              </View>
            )}
          </View>
        </View>

        {/* Settings Section */}
        <View style={[styles.section, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Settings
          </Text>
          
          {/* Active Toggle */}
          <View style={styles.toggleRow}>
            <View style={styles.toggleInfo}>
              <View style={[styles.toggleIconContainer, { backgroundColor: active ? '#DCFCE7' : '#FEE2E2' }]}>
                <Ionicons name="checkmark-circle" size={20} color={active ? '#10B981' : '#EF4444'} />
              </View>
              <View style={styles.toggleTextContainer}>
                <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>Active</Text>
              </View>
            </View>
            <Switch
              value={active}
              onValueChange={handleActiveChange}
              trackColor={{ false: '#E5E7EB', true: '#BFD3FB' }}
              thumbColor={active ? INK : '#9CA3AF'}
            />
          </View>

          {/* Campaign Eligible Toggle */}
          <View style={styles.toggleRow}>
            <View style={styles.toggleInfo}>
              <View style={[styles.toggleIconContainer, { backgroundColor: campaignEligible ? '#E8F0FE' : '#F3F4F6' }]}>
                <Ionicons name="megaphone" size={20} color={campaignEligible ? '#2563EB' : '#9CA3AF'} />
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
              onValueChange={handleCampaignEligibleChange}
              trackColor={{ false: '#E5E7EB', true: '#BFD3FB' }}
              thumbColor={campaignEligible ? INK : '#9CA3AF'}
            />
          </View>

          {/* Email Opt Out Toggle */}
          <View style={styles.toggleRow}>
            <View style={styles.toggleInfo}>
              <View style={[styles.toggleIconContainer, { backgroundColor: emailOptOut ? '#FEE2E2' : '#F3F4F6' }]}>
                <Ionicons name="close-circle" size={20} color={emailOptOut ? '#EF4444' : '#9CA3AF'} />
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
              onValueChange={handleEmailOptOutChange}
              trackColor={{ false: '#E5E7EB', true: '#FCA5A5' }}
              thumbColor={emailOptOut ? '#EF4444' : '#9CA3AF'}
            />
          </View>

          {/* Lead Eligible Toggle */}
          <View style={styles.toggleRow}>
            <View style={styles.toggleInfo}>
              <View style={[styles.toggleIconContainer, { backgroundColor: leadEligible ? '#DBEAFE' : '#F3F4F6' }]}>
                <Ionicons name="people" size={20} color={leadEligible ? '#2563EB' : '#9CA3AF'} />
              </View>
              <View style={styles.toggleTextContainer}>
                <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>Lead Eligible (round-robin)</Text>
                <Text style={[styles.toggleHelper, { color: colors.textSecondary }]}>
                  When enabled, this realtor can receive leads from the round-robin system.
                </Text>
              </View>
            </View>
            <Switch
              value={leadEligible}
              onValueChange={handleLeadEligibleChange}
              trackColor={{ false: '#E5E7EB', true: '#93C5FD' }}
              thumbColor={leadEligible ? '#2563EB' : '#9CA3AF'}
            />
          </View>

          {/* Eligible Counties (only when lead eligible) */}
          {leadEligible && (
            <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
              <Text style={[styles.toggleLabel, { color: colors.textPrimary, marginBottom: 4 }]}>Eligible Counties</Text>
              <Text style={[styles.toggleHelper, { color: colors.textSecondary, marginBottom: 8 }]}>
                Select which counties this realtor receives leads from. Leave empty for all counties.
              </Text>
              <TouchableOpacity
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 8,
                  padding: 12,
                  backgroundColor: colors.background,
                  marginBottom: 4,
                }}
                onPress={() => setShowCountyPicker(!showCountyPicker)}
              >
                <Text style={{ color: countyFilter.length > 0 ? colors.textPrimary : colors.textSecondary, fontSize: 14 }}>
                  {countyFilter.length > 0
                    ? `${countyFilter.length} selected: ${countyFilter.join(', ')}`
                    : 'All counties (tap to select specific ones)'}
                </Text>
              </TouchableOpacity>
              {countyFilter.length > 0 && (
                <TouchableOpacity onPress={handleClearCounties} style={{ marginBottom: 8 }}>
                  <Text style={{ color: '#DC2626', fontSize: 12 }}>Clear county filter</Text>
                </TouchableOpacity>
              )}
              {showCountyPicker && (
                <View style={{ maxHeight: 200, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.background }}>
                  <ScrollView nestedScrollEnabled={true}>
                    {FLORIDA_COUNTIES.map((county) => {
                      const isSelected = countyFilter.includes(county);
                      return (
                        <TouchableOpacity
                          key={county}
                          onPress={() => handleCountyToggle(county)}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingVertical: 10,
                            paddingHorizontal: 12,
                            borderBottomWidth: 1,
                            borderBottomColor: colors.border,
                            backgroundColor: isSelected ? '#EFF6FF' : 'transparent',
                          }}
                        >
                          <View style={{
                            width: 20,
                            height: 20,
                            borderRadius: 4,
                            borderWidth: 2,
                            borderColor: isSelected ? '#2563EB' : '#D1D5DB',
                            backgroundColor: isSelected ? '#2563EB' : 'transparent',
                            justifyContent: 'center',
                            alignItems: 'center',
                            marginRight: 10,
                          }}>
                            {isSelected && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                          </View>
                          <Text style={{ fontSize: 14, color: colors.textPrimary }}>{county}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              )}
            </View>
          )}

          {/* AI Draft Access Toggle */}
          <View style={styles.toggleRow}>
            <View style={styles.toggleInfo}>
              <View style={[styles.toggleIconContainer, { backgroundColor: aiDraftAccess ? '#FEF3C7' : '#F3F4F6' }]}>
                <Ionicons name="sparkles" size={20} color={aiDraftAccess ? '#D97706' : '#9CA3AF'} />
              </View>
              <View style={styles.toggleTextContainer}>
                <Text style={[styles.toggleLabel, { color: colors.textPrimary }]}>AI Draft Access</Text>
                <Text style={[styles.toggleHelper, { color: colors.textSecondary }]}>
                  When enabled, AI can draft messages for leads assigned to this realtor.
                </Text>
              </View>
            </View>
            <Switch
              value={aiDraftAccess}
              onValueChange={handleAiDraftAccessChange}
              trackColor={{ false: '#E5E7EB', true: '#FCD34D' }}
              thumbColor={aiDraftAccess ? '#D97706' : '#9CA3AF'}
            />
          </View>
        </View>

        {/* Languages Section */}
        <View style={[styles.section, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
          <View style={styles.languageHeader}>
            <Ionicons name="globe-outline" size={20} color={'#2563EB'} />
            <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 0, marginLeft: 8 }]}>
              Languages
            </Text>
          </View>
          <Text style={[styles.languageHelperText, { color: colors.textSecondary }]}>
            Select the realtor's preferred languages.
          </Text>
          
          <View style={styles.languagePickerRow}>
            <View style={styles.languagePickerContainer}>
              <Text style={[styles.languagePickerLabel, { color: colors.textSecondary }]}>Primary</Text>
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
              <Text style={[styles.languagePickerLabel, { color: colors.textSecondary }]}>Secondary</Text>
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
              <FlatList
                data={LANGUAGE_OPTIONS.filter(o => o.value !== 'none')}
                keyExtractor={(item) => item.value}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[
                      styles.modalOption,
                      primaryLanguage === item.value && styles.modalOptionSelected,
                    ]}
                    onPress={() => handlePrimaryLanguageChange(item.value as LanguageCode)}
                  >
                    <Text style={[
                      styles.modalOptionText,
                      { color: primaryLanguage === item.value ? '#2563EB' : colors.textPrimary },
                    ]}>
                      {item.label}
                    </Text>
                    {primaryLanguage === item.value && (
                      <Ionicons name="checkmark" size={20} color={'#2563EB'} />
                    )}
                  </TouchableOpacity>
                )}
              />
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
              <FlatList
                data={LANGUAGE_OPTIONS}
                keyExtractor={(item) => item.value}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[
                      styles.modalOption,
                      secondaryLanguage === item.value && styles.modalOptionSelected,
                    ]}
                    onPress={() => handleSecondaryLanguageChange(item.value as LanguageCode | 'none')}
                  >
                    <Text style={[
                      styles.modalOptionText,
                      { color: secondaryLanguage === item.value ? '#2563EB' : colors.textPrimary },
                    ]}>
                      {item.label}
                    </Text>
                    {secondaryLanguage === item.value && (
                      <Ionicons name="checkmark" size={20} color={'#2563EB'} />
                    )}
                  </TouchableOpacity>
                )}
              />
            </View>
          </TouchableOpacity>
        </Modal>

        {/* Text Template Modal */}
        <Modal
          visible={showTemplateModal}
          transparent={true}
          animationType="slide"
          onRequestClose={() => {
            setShowTemplateModal(false);
            setShowCustomMessage(false);
            setCustomMessageText('');
          }}
        >
          <View style={styles.modalOverlay}>
            <View style={[styles.templateModalContent, { backgroundColor: colors.cardBackground }]}>
              <View style={styles.templateModalHeader}>
                <Text style={[styles.templateModalTitle, { color: colors.textPrimary }]}>
                  {showCustomMessage
                    ? 'Write Custom Message'
                    : templateMode === 'text'
                      ? (useSpanishTemplates ? 'Elegir Plantilla de Texto' : 'Choose a Text Template')
                      : (useSpanishTemplates ? 'Elegir Plantilla de Correo' : 'Choose an Email Template')}
                </Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" 
                  onPress={() => {
                    setShowTemplateModal(false);
                    setShowCustomMessage(false);
                    setCustomMessageText('');
                  }}
                  style={styles.templateModalClose}
                >
                  <Text style={styles.templateModalCloseText}>✕</Text>
                </TouchableOpacity>
              </View>

              {!showCustomMessage ? (
                <>
                  {/* Language Toggle */}
                  <View style={styles.languageToggleContainer}>
                    <TouchableOpacity
                      style={[
                        styles.languageToggleButton,
                        !useSpanishTemplates && styles.languageToggleButtonActive
                      ]}
                      onPress={() => setUseSpanishTemplates(false)}
                    >
                      <Text style={[
                        styles.languageToggleText,
                        !useSpanishTemplates && styles.languageToggleTextActive
                      ]}>
                        English
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.languageToggleButton,
                        useSpanishTemplates && styles.languageToggleButtonActive
                      ]}
                      onPress={() => setUseSpanishTemplates(true)}
                    >
                      <Text style={[
                        styles.languageToggleText,
                        useSpanishTemplates && styles.languageToggleTextActive
                      ]}>
                        Español
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Custom Message Button at Top */}
                  <TouchableOpacity
                    style={styles.writeCustomButton}
                    onPress={() => setShowCustomMessage(true)}
                  >
                    <Ionicons name="create-outline" size={20} color="#FFFFFF" />
                    <Text style={styles.writeCustomButtonText}>
                      {useSpanishTemplates ? '✏️ Escribir Mensaje Personalizado' : '✏️ Write Custom Message'}
                    </Text>
                  </TouchableOpacity>

                  <ScrollView style={styles.templateList} showsVerticalScrollIndicator={false}>
                    {realtorTemplates.map((template) => (
                      <TouchableOpacity
                        key={template.id}
                        style={[styles.templateOption, { borderColor: colors.border }]}
                        onPress={() => handleTemplateSelect(template.id)}
                      >
                        <Text style={[styles.templateOptionTitle, { color: colors.textPrimary }]}>
                          {getRealtorTemplateName(template, useSpanishTemplates)}
                        </Text>
                        <Text style={[styles.templateOptionPreview, { color: colors.textSecondary }]} numberOfLines={2}>
                          {getRealtorTemplateText(template, useSpanishTemplates).substring(0, 80)}...
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </>
              ) : (
                /* Custom Message Input - matches Lead Detail style */
                <ScrollView style={{ maxHeight: 600 }} contentContainerStyle={{ paddingBottom: 30 }} showsVerticalScrollIndicator={true}>
                  <TouchableOpacity
                    style={styles.backToTemplatesButton}
                    onPress={() => {
                      setShowCustomMessage(false);
                      setCustomMessageText('');
                    }}
                  >
                    <Text style={styles.backToTemplatesButtonText}>
                      {useSpanishTemplates ? '← Volver a Plantillas' : '← Back to Templates'}
                    </Text>
                  </TouchableOpacity>

                  <Text style={[styles.customMessagePreview, { color: colors.textPrimary }]}>
                    Hi {realtor.first_name || 'there'} 👋{'\n\n'}
                  </Text>

                  <TextInput
                    style={[styles.customMessageInput, { color: colors.textPrimary, borderColor: colors.border }]}
                    placeholder={useSpanishTemplates ? "Escribe tu mensaje aquí..." : "Type your message here..."}
                    placeholderTextColor="#999"
                    value={customMessageText}
                    onChangeText={(text) => {
                      setCustomMessageText(text);
                      customMsgAiRef.current?.resetBadge();
                    }}
                    multiline
                    autoFocus
                  />

                  <AiRewriteToolbar
                    ref={customMsgAiRef}
                    text={customMessageText}
                    onTextRewritten={setCustomMessageText}
                    context="realtor_message"
                    hasAccess={!!currentLOInfo?.aiDraftAccess}
                  />

                  <Text style={[styles.customMessagePreview, { color: colors.textPrimary }]}>
                    {'\n'}You can reach me at:{'\n'}
                    📞 {currentLOInfo?.phone ? formatPhoneNumber(currentLOInfo.phone) : '[Phone]'}{'\n'}
                    📧 {currentLOInfo?.email || '[Email]'}
                  </Text>

                  <TouchableOpacity
                    style={[
                      styles.sendCustomMessageButton,
                      !customMessageText.trim() && styles.sendCustomMessageButtonDisabled
                    ]}
                    onPress={handleCustomMessageSend}
                    disabled={!customMessageText.trim()}
                  >
                    <Text style={styles.sendCustomMessageButtonText}>
                      {useSpanishTemplates ? 'Enviar' : 'Send'}
                    </Text>
                  </TouchableOpacity>
                </ScrollView>
              )}
            </View>
          </View>
        </Modal>

        {realtor.assignment_id ? (
          <>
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
                      onPress={() => handleStageChange(s)}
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
                placeholder="Add notes about this realtor..."
                placeholderTextColor={colors.textSecondary}
                value={notes}
                onChangeText={setNotes}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
              />
              <TouchableOpacity
                style={[styles.saveButton, saving && styles.saveButtonDisabled]}
                onPress={handleSaveNotes}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveButtonText}>Save Notes</Text>
                )}
              </TouchableOpacity>
            </View>
          </>
        ) : null}

        {/* Activity Timeline */}
        <View style={[styles.section, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Activity Timeline
          </Text>
          {loadingActivities ? (
            <ActivityIndicator size="small" color={'#2563EB'} />
          ) : activities.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              No activity recorded yet
            </Text>
          ) : (
            activities.slice(0, 10).map((activity) => (
              <View key={activity.id} style={styles.activityItem}>
                <View style={[styles.activityIcon, { backgroundColor: colors.border }]}>
                  <Ionicons
                    name={getActivityIcon(activity.activity_type) as any}
                    size={14}
                    color={colors.textSecondary}
                  />
                </View>
                <View style={styles.activityContent}>
                  <Text style={[styles.activityType, { color: colors.textPrimary }]}>
                    {activity.activity_type.charAt(0).toUpperCase() + activity.activity_type.slice(1)}
                  </Text>
                  <Text style={[styles.activityDate, { color: colors.textSecondary }]}>
                    {formatActivityDate(activity.created_at)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Linked Leads */}
        <View style={[styles.section, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Linked Leads{leadCount > 0 ? ` (${leadCount})` : ''}
          </Text>
          {loadingLeads ? (
            <ActivityIndicator size="small" color={'#2563EB'} />
          ) : leadError && leads.length === 0 ? (
            <View style={{ alignItems: 'center', gap: 10 }}>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                {leadError}
              </Text>
              <TouchableOpacity onPress={() => void retryLeads()}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: '#2563EB' }}>
                  Retry
                </Text>
              </TouchableOpacity>
            </View>
          ) : leads.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              No leads linked to this realtor yet
            </Text>
          ) : (
            <>
              {(showAllLeads ? leads : leads.slice(0, 5)).map((lead) => (
                <TouchableOpacity 
                  key={`${lead.source}:${lead.id}`}
                  style={styles.leadItem}
                  onPress={() => onLeadSelect?.(lead.id, lead.source || 'lead')}
                  disabled={!onLeadSelect}
                >
                  <View style={styles.leadInfo}>
                    <Text style={[styles.leadName, { color: colors.textPrimary }]}>
                      {lead.first_name} {lead.last_name}
                    </Text>
                    <View style={[
                      styles.leadStatusBadge, 
                      { backgroundColor: getLeadStatusDisplay(lead.status).bgColor }
                    ]}>
                      <Text style={[
                        styles.leadStatusText, 
                        { color: getLeadStatusDisplay(lead.status).color }
                      ]}>
                        {getLeadStatusDisplay(lead.status).label}
                      </Text>
                    </View>
                  </View>
                  {onLeadSelect && (
                    <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
                  )}
                </TouchableOpacity>
              ))}
              {!showAllLeads && leadCount > 5 && (
                <TouchableOpacity
                  onPress={() => setShowAllLeads(true)}
                  style={{ paddingVertical: 10, alignItems: 'center' }}
                  activeOpacity={0.7}
                >
                  <Text style={{ fontSize: 13, fontWeight: '600', color: '#2563EB' }}>
                    Show All {leadCount} Leads
                  </Text>
                </TouchableOpacity>
              )}
              {showAllLeads && hasMoreLeads && (
                <TouchableOpacity
                  onPress={() => void loadMoreLeads()}
                  disabled={loadingMoreLeads}
                  style={{ paddingVertical: 10, alignItems: 'center' }}
                  activeOpacity={0.7}
                >
                  {loadingMoreLeads ? (
                    <ActivityIndicator size="small" color={'#2563EB'} />
                  ) : (
                    <Text style={{ fontSize: 13, fontWeight: '600', color: '#2563EB' }}>
                      Load More ({leads.length} of {leadCount})
                    </Text>
                  )}
                </TouchableOpacity>
              )}
              {showAllLeads && leads.length > 5 && (
                <TouchableOpacity
                  onPress={() => setShowAllLeads(false)}
                  style={{ paddingVertical: 8, alignItems: 'center' }}
                  activeOpacity={0.7}
                >
                  <Text style={{ fontSize: 13, fontWeight: '600', color: '#2563EB' }}>
                    Show Less
                  </Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>

        {/* Share Tools Placeholder */}
        <View style={[styles.section, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Share Tools
          </Text>
          <View style={styles.comingSoon}>
            <Ionicons name="share-outline" size={24} color={colors.textSecondary} />
            <Text style={[styles.comingSoonText, { color: colors.textSecondary }]}>
              Share Scenario - Coming Soon
            </Text>
          </View>
        </View>

        {canRemoveFromList && (
          <TouchableOpacity
            style={[styles.removeButton, removing && { opacity: 0.6 }]}
            onPress={handleRemoveFromList}
            disabled={removing}
            accessibilityRole="button"
            accessibilityState={{ busy: removing, disabled: removing }}
            accessibilityHint="Takes this Realtor off your Realtors list. They stay in the shared directory."
          >
            {removing ? (
              <ActivityIndicator size="small" color="#DC2626" />
            ) : (
              <Ionicons name="person-remove-outline" size={18} color="#DC2626" />
            )}
            <Text style={styles.removeButtonText}>Remove from my list</Text>
          </TouchableOpacity>
        )}

        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Sticky Footer */}
      <View style={[styles.stickyFooter, { backgroundColor: colors.cardBackground, borderTopColor: colors.border }]}>
        <TouchableOpacity
          style={styles.footerSaveButton}
          onPress={() => {
            onUpdate();
            Alert.alert('Saved', 'All changes have been saved.', [
              { text: 'OK', onPress: onBack },
            ]);
          }}
        >
          <Ionicons name="checkmark-circle" size={20} color="#FFFFFF" />
          <Text style={styles.footerSaveText}>Save</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.footerCloseButton}
          onPress={onBack}
        >
          <Ionicons name="arrow-back-circle" size={20} color={'#2563EB'} />
          <Text style={styles.footerCloseText}>Close</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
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
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  headerSpacer: {
    width: 40,
  },
  removeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    marginHorizontal: 16,
    marginTop: 8,
    paddingVertical: 12,
  },
  removeButtonText: {
    color: '#DC2626',
    fontSize: 16,
    fontWeight: '600',
  },
  content: {
    flex: 1,
  },
  profileCard: {
    margin: 16,
    padding: 20,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: INK,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '700',
  },
  avatarImage: {
    width: 80,
    height: 80,
    borderRadius: 40,
    marginBottom: 12,
  },
  avatarEditBadge: {
    position: 'absolute',
    bottom: 8,
    right: -4,
    backgroundColor: INK,
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  name: {
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 4,
  },
  brokerage: {
    fontSize: 14,
    marginBottom: 16,
  },
  contactActions: {
    flexDirection: 'row',
    gap: 32,
    marginBottom: 16,
  },
  contactButton: {
    alignItems: 'center',
  },
  contactIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  contactLabel: {
    fontSize: 12,
  },
  infoSection: {
    width: '100%',
    borderTopWidth: 1,
    paddingTop: 16,
    gap: 8,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  infoText: {
    fontSize: 14,
  },
  section: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  settingsRow: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 12,
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  settingLabel: {
    fontSize: 13,
  },
  languagesRow: {
    flexDirection: 'row',
    gap: 24,
    paddingTop: 12,
    marginTop: 4,
    borderTopWidth: 1,
  },
  languageItem: {
    flex: 1,
  },
  languageLabel: {
    fontSize: 11,
    marginBottom: 2,
  },
  languageValue: {
    fontSize: 14,
    fontWeight: '500',
  },
  stageButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  stageButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  stageButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    minHeight: 100,
    fontSize: 14,
    marginBottom: 12,
  },
  saveButton: {
    backgroundColor: INK,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  saveButtonDisabled: {
    opacity: 0.7,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  emptyText: {
    fontSize: 13,
    fontStyle: 'italic',
  },
  activityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  activityIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  activityContent: {
    flex: 1,
  },
  activityType: {
    fontSize: 14,
    fontWeight: '500',
  },
  activityDate: {
    fontSize: 12,
  },
  leadItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0,0,0,0.08)',
  },
  leadInfo: {
    flex: 1,
  },
  leadName: {
    fontSize: 14,
    fontWeight: '500',
  },
  leadStatusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  leadStatusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  comingSoon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  comingSoonText: {
    fontSize: 14,
  },
  bottomSpacer: {
    height: 32,
  },
  // Toggle styles
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0,0,0,0.08)',
  },
  toggleInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  toggleIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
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
    marginTop: 2,
  },
  // Language styles
  languageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  languageHelperText: {
    fontSize: 13,
    marginBottom: 12,
  },
  languagePickerRow: {
    flexDirection: 'row',
    gap: 12,
  },
  languagePickerContainer: {
    flex: 1,
  },
  languagePickerLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  languageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  languageButtonText: {
    fontSize: 14,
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
    maxHeight: '60%',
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
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  modalOptionSelected: {
    backgroundColor: '#E8F0FE',
  },
  modalOptionText: {
    fontSize: 16,
  },
  // Template Modal styles
  templateModalContent: {
    width: '100%',
    maxHeight: '80%',
    borderRadius: 16,
    padding: 16,
  },
  templateModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  templateModalTitle: {
    fontSize: 18,
    fontWeight: '700',
    flex: 1,
  },
  templateModalClose: {
    padding: 4,
  },
  templateModalCloseText: {
    fontSize: 20,
    color: '#64748B',
  },
  languageToggleContainer: {
    flexDirection: 'row',
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    padding: 4,
    marginBottom: 16,
  },
  languageToggleButton: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 6,
  },
  languageToggleButtonActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  languageToggleText: {
    fontSize: 14,
    color: '#6B7280',
  },
  languageToggleTextActive: {
    color: '#2563EB',
    fontWeight: '600',
  },
  templateList: {
    maxHeight: 400,
  },
  templateOption: {
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10,
  },
  templateOptionTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  templateOptionPreview: {
    fontSize: 13,
    lineHeight: 18,
  },
  customTemplateOption: {
    borderStyle: 'dashed',
  },
  customTemplateHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  customMessageContainer: {
    flex: 1,
  },
  writeCustomButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: INK,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 10,
    marginBottom: 16,
    gap: 8,
  },
  writeCustomButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  backToTemplatesButton: {
    marginBottom: 16,
  },
  backToTemplatesButtonText: {
    color: '#2563EB',
    fontSize: 15,
    fontWeight: '500',
  },
  customMessagePreview: {
    fontSize: 15,
    lineHeight: 22,
  },
  customMessageInput: {
    minHeight: 180,
    borderRadius: 10,
    borderWidth: 1,
    padding: 14,
    fontSize: 15,
    lineHeight: 22,
    backgroundColor: '#F9FAFB',
  },
  sendCustomMessageButton: {
    backgroundColor: '#2563EB',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 16,
  },
  sendCustomMessageButtonDisabled: {
    backgroundColor: '#D1D5DB',
  },
  sendCustomMessageButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  stickyFooter: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 12,
    borderTopWidth: 1,
    gap: 12,
  },
  footerSaveButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: INK,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  footerSaveText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  footerCloseButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  footerCloseText: {
    color: '#2563EB',
    fontSize: 16,
    fontWeight: '600',
  },
});
