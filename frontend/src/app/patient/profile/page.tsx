'use client';

import React, { useEffect, useState } from 'react';
import type { PatientProfile } from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { useToast } from '@/components/ToastProvider';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError } from '@/lib/api-client';
import { patientService } from '@/services/patient.service';

const UNSET_VALUE = '__UNSET__';

export default function PatientProfilePage() {
  const { session, refreshSession } = useAuth();
  const toast = useToast();
  const [profile, setProfile] = useState<PatientProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('en');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void patientService
      .getMyProfile()
      .then((data) => {
        setProfile(data);
        setFullName(data.fullName);
        setPhone(session?.user.phone ?? '');
        setDateOfBirth(data.dateOfBirth ?? '');
        setGender(data.gender ?? '');
        setBloodGroup(data.bloodGroup ?? '');
        setAddressLine(data.addressLine ?? '');
        setCity(data.city ?? '');
        setStateName(data.state ?? '');
        setPostalCode(data.postalCode ?? '');
        setPreferredLanguage(data.preferredLanguage || 'en');
        setEmergencyContactName(data.emergencyContactName ?? '');
        setEmergencyContactPhone(data.emergencyContactPhone ?? '');
      })
      .catch((err) => {
        setError(err instanceof ApiClientError ? err.message : 'Unable to load profile');
      })
      .finally(() => setIsLoading(false));
  }, [session?.user.phone]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setIsSaving(true);
    try {
      const updated = await patientService.updateMyProfile({
        fullName,
        phone: phone || undefined,
        dateOfBirth: dateOfBirth || null,
        gender: (gender || null) as 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY' | null,
        bloodGroup: (bloodGroup || null) as
          | 'A+'
          | 'A-'
          | 'B+'
          | 'B-'
          | 'AB+'
          | 'AB-'
          | 'O+'
          | 'O-'
          | null,
        addressLine: addressLine || null,
        city: city || null,
        state: stateName || null,
        postalCode: postalCode || null,
        preferredLanguage,
        emergencyContactName: emergencyContactName || null,
        emergencyContactPhone: emergencyContactPhone || null,
      });
      setProfile(updated);
      setMessage('Personal information saved successfully.');
      toast.success('Profile saved', 'Your personal details have been updated.');
      await refreshSession();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.getReadableMessage() : 'Failed to save profile';
      setError(msg);
      toast.error('Failed to save profile', msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AuthGuard allowedRoles={['PATIENT']}>
      <PortalShell
        title="Patient Profile"
        subtitle="Manage your personal information, address, and emergency contact details."
      >
        {isLoading ? (
          <Skeleton className="h-72 w-full rounded-xl" />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Personal &amp; Contact Information</CardTitle>
              <CardDescription>
                {profile ? `Patient ID: ${profile.id}` : 'Keep your contact details current.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {message && (
                <Alert variant="success" className="mb-4">
                  <AlertDescription>{message}</AlertDescription>
                </Alert>
              )}
              {error && (
                <Alert variant="destructive" className="mb-4">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
                <FormField label="Full Name" htmlFor="patient-full-name" required>
                  <Input
                    id="patient-full-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </FormField>

                <FormField label="Phone Number" htmlFor="patient-phone">
                  <Input
                    id="patient-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+919876543210"
                  />
                </FormField>

                <FormField label="Date of Birth" htmlFor="patient-dob">
                  <Input
                    id="patient-dob"
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                  />
                </FormField>

                <FormField label="Gender" htmlFor="patient-gender">
                  <Select
                    value={gender || UNSET_VALUE}
                    onValueChange={(val) => setGender(val === UNSET_VALUE ? '' : val)}
                  >
                    <SelectTrigger id="patient-gender">
                      <SelectValue placeholder="Select gender" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={UNSET_VALUE}>Select gender</SelectItem>
                      <SelectItem value="MALE">Male</SelectItem>
                      <SelectItem value="FEMALE">Female</SelectItem>
                      <SelectItem value="OTHER">Other</SelectItem>
                      <SelectItem value="PREFER_NOT_TO_SAY">Prefer not to say</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField label="Blood Group" htmlFor="patient-blood-group">
                  <Select
                    value={bloodGroup || UNSET_VALUE}
                    onValueChange={(val) => setBloodGroup(val === UNSET_VALUE ? '' : val)}
                  >
                    <SelectTrigger id="patient-blood-group">
                      <SelectValue placeholder="Select blood group" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={UNSET_VALUE}>Select blood group</SelectItem>
                      {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                        <SelectItem key={bg} value={bg}>
                          {bg}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>

                <FormField label="Preferred Language" htmlFor="patient-language">
                  <Input
                    id="patient-language"
                    type="text"
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value)}
                  />
                </FormField>

                <div className="sm:col-span-2">
                  <Separator className="my-2" />
                </div>

                <FormField label="Address Line" htmlFor="patient-address" className="sm:col-span-2">
                  <Input
                    id="patient-address"
                    type="text"
                    value={addressLine}
                    onChange={(e) => setAddressLine(e.target.value)}
                  />
                </FormField>

                <FormField label="City" htmlFor="patient-city">
                  <Input
                    id="patient-city"
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </FormField>

                <FormField label="State" htmlFor="patient-state">
                  <Input
                    id="patient-state"
                    type="text"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                  />
                </FormField>

                <FormField label="Postal Code" htmlFor="patient-postal">
                  <Input
                    id="patient-postal"
                    type="text"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                  />
                </FormField>

                <div className="hidden sm:block" />

                <div className="sm:col-span-2">
                  <Separator className="my-2" />
                </div>

                <FormField label="Emergency Contact Name" htmlFor="emergency-name">
                  <Input
                    id="emergency-name"
                    type="text"
                    value={emergencyContactName}
                    onChange={(e) => setEmergencyContactName(e.target.value)}
                  />
                </FormField>

                <FormField label="Emergency Contact Phone" htmlFor="emergency-phone">
                  <Input
                    id="emergency-phone"
                    type="tel"
                    value={emergencyContactPhone}
                    onChange={(e) => setEmergencyContactPhone(e.target.value)}
                    placeholder="+919876543210"
                  />
                </FormField>

                <div className="pt-2 sm:col-span-2">
                  <Button type="submit" disabled={isSaving}>
                    {isSaving ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </PortalShell>
    </AuthGuard>
  );
}
