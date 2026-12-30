import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { apiCall, getTenantSlug } from '../../../api/client';
import EditProfileModal from './EditProfileModal';
import ConsentRequests from '../../joining/ConsentRequests';
import MyChildren from '../../joining/MyChildren';
import { formatDay } from '../../joining/dates';

const tenantDisplayName = (slug) => {
  if (slug === 'demo-circle') return 'Demo-Circle';
  if (slug === 'demo-bhis') return 'Demo-BHIS';
  return slug || '—';
};

const ProfilePage = () => {
  const { profile, loading, error } = useSelector((state) => state.dashboard);
  const { user, token } = useSelector((state) => state.auth);
  const [parent, setParent] = useState(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  useEffect(() => {
    if (token && user?.role === 'student') apiCall('/users/me/parent').then(setParent).catch(() => setParent(null));
  }, [token, user?.role]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
          <p className="mt-4 text-gray-600">Loading profile...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-800">Error loading profile: {error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">My Profile</h1>
        <p className="text-gray-600">Manage your account information and relationships</p>
      </div>

      {/* User Profile Section */}
      <div className="bg-white shadow-lg rounded-lg overflow-hidden mb-6">
        <div className="p-6 border-b border-gray-200">
          <h2 className="text-xl font-semibold text-gray-800">Personal Information</h2>
        </div>
        <div className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
              <p className="text-gray-900">{profile?.full_name || user?.name || 'N/A'}</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <p className="text-gray-900">{profile?.email || user?.email || 'N/A'}</p>
            </div>
            {profile?.phone && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
                <p className="text-gray-900">{profile.phone}</p>
              </div>
            )}
            {profile?.dob && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Date of Birth</label>
                <p className="text-gray-900">{formatDay(profile.dob)}</p>
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
              <p className="text-gray-900 capitalize">{profile?.role || user?.role || 'N/A'}</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Current tenant</label>
              <p className="text-gray-900">{tenantDisplayName(getTenantSlug())}</p>
              <p className="text-xs text-gray-500 mt-1">Switch tenant in the navbar to change context.</p>
            </div>
          </div>
          <div className="mt-6">
            <button 
              onClick={() => setIsEditModalOpen(true)}
              className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700 transition-colors"
            >
              Edit Profile
            </button>
          </div>
        </div>
      </div>

      {/* Parent-Student Relationships */}
      {user?.role === 'parent' && <><ConsentRequests /><MyChildren /></>}

      {user?.role === 'student' && parent && (
        <div className="bg-white shadow-lg rounded-lg overflow-hidden mb-6">
          <div className="p-6 border-b border-gray-200">
            <h2 className="text-xl font-semibold text-gray-800">Parent Information</h2>
          </div>
          <div className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Parent Name</label>
                <p className="text-gray-900">{parent.full_name || 'N/A'}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Parent Email</label>
                <p className="text-gray-900">{parent.email || 'N/A'}</p>
              </div>
              {parent.phone && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Parent Phone</label>
                  <p className="text-gray-900">{parent.phone}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <EditProfileModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        profile={profile}
      />
    </div>
  );
};

export default ProfilePage;
