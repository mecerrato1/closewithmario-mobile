// src/screens/tabs/RealtorsTabScreen.tsx
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Alert, View, StyleSheet } from 'react-native';
import { Session } from '@supabase/supabase-js';
import RealtorsListScreen from '../realtors/RealtorsListScreen';
import RealtorDetailScreen from '../realtors/RealtorDetailScreen';
import AddRealtorScreen from '../realtors/AddRealtorScreen';
import { AssignedRealtor } from '../../lib/types/realtors';
import { supabase } from '../../lib/supabase';
import { getUserTeamMemberId, type UserRole } from '../../lib/roles';
import { useAndroidBack } from '../../lib/useAndroidBack';
import { fetchRealtorById } from '../../lib/supabase/realtors';
import { takePendingRealtor, useRealtorNavigation } from '../../features/realtors/realtorNavigation';

type ScreenState =
  | { screen: 'list' }
  | { screen: 'detail'; realtor: AssignedRealtor }
  | { screen: 'add' };

interface RealtorsTabScreenProps {
  session?: Session | null;
  onClose?: () => void;
  onNavigateToLead?: (leadId: string, source: 'lead' | 'meta') => void;
  userRole?: UserRole;
}

export default function RealtorsTabScreen({ session, onClose, onNavigateToLead, userRole }: RealtorsTabScreenProps) {
  const [screenState, setScreenState] = useState<ScreenState>({ screen: 'list' });
  useAndroidBack(screenState.screen !== 'list', () => setScreenState({ screen: 'list' }));
  const [refreshKey, setRefreshKey] = useState(0);
  const [currentLOInfo, setCurrentLOInfo] = useState<{ firstName: string; lastName: string; phone: string; email: string; aiDraftAccess?: boolean } | null>(null);

  const userId = session?.user?.id;

  // Another screen (Capture Leads) asked to open a Realtor, or said the list changed.
  const { pendingRealtorId, listVersion } = useRealtorNavigation();
  useEffect(() => {
    if (listVersion > 0) setRefreshKey((key) => key + 1);
  }, [listVersion]);
  const mountedRef = useRef(true);
  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    []
  );
  useEffect(() => {
    if (!pendingRealtorId || !userId) return;
    // Taking it clears the request, so this runs once per tap.
    const realtorId = takePendingRealtor();
    if (!realtorId) return;
    void fetchRealtorById(realtorId, userId).then(({ data }) => {
      if (!mountedRef.current) return;
      if (data) setScreenState({ screen: 'detail', realtor: data });
      else Alert.alert('Not on your list', 'This Realtor is no longer on your Realtors list.');
    });
  }, [pendingRealtorId, userId]);

  // Fetch LO info for templates (same approach as LeadDetailScreen)
  useEffect(() => {
    const fetchLOInfo = async () => {
      if (!userId || !session?.user?.email) return;
      
      try {
        // Hardcoded super admin contacts (same as LeadDetailScreen)
        const superAdminContacts: Record<string, { firstName: string; lastName: string; phone: string; email: string; aiDraftAccess: boolean }> = {
          'mcerrato@loandepot.com': { firstName: 'Mario', lastName: 'Cerrato', phone: '3052192788', email: 'mcerrato@loandepot.com', aiDraftAccess: true },
        };
        
        const emailLower = session.user.email.toLowerCase();
        
        // Check if this is a super admin with hardcoded contact info
        if (superAdminContacts[emailLower]) {
          setCurrentLOInfo(superAdminContacts[emailLower]);
          return;
        }
        
        // First try to get by user_id (for regular loan officers)
        let memberId = await getUserTeamMemberId(userId, 'loan_officer');
        
        // If no member ID found, try to find by email
        if (!memberId) {
          const { data: loByEmail } = await supabase
            .from('loan_officers')
            .select('id')
            .eq('email', emailLower)
            .eq('active', true)
            .maybeSingle();
          
          memberId = loByEmail?.id || null;
        }
        
        if (memberId) {
          const { data, error } = await supabase
            .from('loan_officers')
            .select('first_name, last_name, phone, email, ai_draft_access')
            .eq('id', memberId)
            .single();
          
          if (data && !error) {
            setCurrentLOInfo({
              firstName: data.first_name || '',
              lastName: data.last_name || '',
              phone: data.phone || '',
              email: data.email || '',
              aiDraftAccess: !!(data as any).ai_draft_access,
            });
          }
        }
      } catch (err) {
        console.error('Error fetching LO info:', err);
      }
    };
    
    fetchLOInfo();
  }, [userId, session?.user?.email]);

  const handleRealtorPress = useCallback((realtor: AssignedRealtor) => {
    setScreenState({ screen: 'detail', realtor });
  }, []);

  const handleAddPress = useCallback(() => {
    setScreenState({ screen: 'add' });
  }, []);

  const handleBack = useCallback(() => {
    setScreenState({ screen: 'list' });
  }, []);

  const handleUpdate = useCallback(() => {
    // Trigger refresh of the list when returning
    setRefreshKey((k) => k + 1);
  }, []);

  const handleAddSuccess = useCallback(() => {
    setRefreshKey((k) => k + 1);
    setScreenState({ screen: 'list' });
  }, []);

  if (screenState.screen === 'detail' && userId) {
    return (
      <RealtorDetailScreen
        realtor={screenState.realtor}
        userId={userId}
        onBack={handleBack}
        onUpdate={handleUpdate}
        onLeadSelect={onNavigateToLead}
        currentLOInfo={currentLOInfo}
        userRole={userRole}
      />
    );
  }

  if (screenState.screen === 'add' && userId) {
    return (
      <AddRealtorScreen
        userId={userId}
        onBack={handleBack}
        onSuccess={handleAddSuccess}
      />
    );
  }

  return (
    <View style={styles.container} key={refreshKey}>
      <RealtorsListScreen
        userId={userId}
        onRealtorPress={handleRealtorPress}
        onAddPress={handleAddPress}
        onClose={onClose}
        userRole={userRole}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
