import React, { useState, useEffect, useRef, useCallback } from 'react'
import { User, Mail, Phone, Key, Lock, Camera, Trash2, Eye, EyeOff, AlertCircle, CheckCircle, Loader2, LogOut } from 'lucide-react'
import { getUserProfile, updateUserCredentials, uploadProfileImage, deleteProfileImage, checkWebUserIdAvailability } from '../services/api'

export function ProfilePage({ onBack, token, showToast }) {
  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState(null)
  const [editing, setEditing] = useState(false)
  const [formData, setFormData] = useState({
    web_user_id: '',
    web_password: ''
  })
  const [showPassword, setShowPassword] = useState(false)
  const [webIdError, setWebIdError] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [imagePreview, setImagePreview] = useState(null)
  const fileInputRef = useRef(null)
  const checkIdTimeoutRef = useRef(null)

  // Load profile on mount
  useEffect(() => {
    loadProfile()
  }, [token])

  const loadProfile = async () => {
    try {
      setLoading(true)
      const data = await getUserProfile(token)
      console.log('Profile loaded:', data.profile) // Debug log
      setProfile(data.profile)
      setFormData({
        web_user_id: data.profile?.web_user_id || '',
        web_password: data.profile?.web_password || ''
      })
      // Clear any errors
      setWebIdError('')
    } catch (err) {
      console.error('Profile load error:', err) // Debug log
      const errorMessage = err?.message || err?.error || 'Failed to load profile'
      showToast && showToast(errorMessage, 'error')
    } finally {
      setLoading(false)
    }
  }

  // Debounced ID availability check
  const checkWebUserId = useCallback(async (webUserId) => {
    if (checkIdTimeoutRef.current) {
      clearTimeout(checkIdTimeoutRef.current)
    }

    if (!webUserId || webUserId.trim() === '') {
      setWebIdError('')
      return
    }

    // If it's the same as current ID, no error
    if (webUserId.trim() === profile?.web_user_id) {
      setWebIdError('')
      return
    }

    checkIdTimeoutRef.current = setTimeout(async () => {
      try {
        console.log('Checking ID availability for:', webUserId.trim()) // Debug log
        const result = await checkWebUserIdAvailability(
          webUserId.trim(), 
          profile?.id, 
          'user', 
          token
        )
        console.log('ID check result:', result) // Debug log
        if (!result.available) {
          setWebIdError(result.message || 'This ID is already in use')
        } else {
          setWebIdError('')
        }
      } catch (err) {
        console.error('Error checking web user ID:', err)
        // Don't show error to user for availability check failures
        // This prevents "failed to check id" errors
        setWebIdError('')
      }
    }, 500) // 500ms debounce
  }, [profile, token])

  const handleSaveCredentials = async (e) => {
    e.preventDefault()

    if (webIdError) {
      showToast && showToast('Please fix the ID error before saving.', 'error')
      return
    }

    try {
      setSaving(true)
      const payload = {
        web_user_id: formData.web_user_id?.trim() || null,
        web_password: formData.web_password?.trim() || null
      }
      
      await updateUserCredentials(payload, token)
      await loadProfile() // Reload to get updated data
      setEditing(false)
      showToast && showToast('Credentials updated successfully!', 'success')
    } catch (err) {
      const errorMessage = err?.message || err?.error || 'Failed to update credentials'
      showToast && showToast(errorMessage, 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    // Validate file size (10MB max)
    if (file.size > 10 * 1024 * 1024) {
      showToast && showToast('Image too large. Max size: 10MB', 'error')
      return
    }

    // Validate file type
    if (!file.type.startsWith('image/')) {
      showToast && showToast('Please select an image file', 'error')
      return
    }

    try {
      setUploadingImage(true)

      // Read file as base64
      const reader = new FileReader()
      reader.onloadend = async () => {
        try {
          const base64 = reader.result.split(',')[1]
          const imageFile = {
            name: file.name,
            data: base64
          }

          // Upload to server
          const result = await uploadProfileImage(imageFile, token)
          
          // Update local state
          setProfile(prev => ({
            ...prev,
            profile_image: result.profile_image
          }))
          
          showToast && showToast('Profile image updated!', 'success')
        } catch (err) {
          const errorMessage = err?.message || err?.error || 'Failed to upload image'
          showToast && showToast(errorMessage, 'error')
        } finally {
          setUploadingImage(false)
        }
      }
      reader.readAsDataURL(file)
    } catch (err) {
      setUploadingImage(false)
      const errorMessage = err?.message || err?.error || 'Failed to upload image'
      showToast && showToast(errorMessage, 'error')
    }
  }

  const handleDeleteImage = async () => {
    if (!profile?.profile_image) return

    if (!window.confirm('Are you sure you want to remove your profile image?')) {
      return
    }

    try {
      setUploadingImage(true)
      await deleteProfileImage(token)
      
      setProfile(prev => ({
        ...prev,
        profile_image: null
      }))
      
      showToast && showToast('Profile image removed', 'success')
    } catch (err) {
      const errorMessage = err?.message || err?.error || 'Failed to delete image'
      showToast && showToast(errorMessage, 'error')
    } finally {
      setUploadingImage(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="animate-pulse space-y-4">
            <div className="h-8 bg-gray-200 rounded w-32" />
            <div className="bg-white rounded-2xl shadow-sm p-8 space-y-6">
              <div className="flex items-center gap-6">
                <div className="h-32 w-32 bg-gray-200 rounded-full" />
                <div className="flex-1 space-y-3">
                  <div className="h-6 bg-gray-200 rounded w-48" />
                  <div className="h-4 bg-gray-200 rounded w-64" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <button
            onClick={onBack}
            className="mb-6 flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back
          </button>
          <div className="bg-white rounded-2xl shadow-sm p-8 text-center text-gray-600">
            Profile not found
          </div>
        </div>
      </div>
    )
  }

  const getRoleName = (role) => {
    const roles = { 0: 'Admin', 1: 'Manager', 2: 'Team Lead', 3: 'Employee' }
    return roles[role] || 'User'
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <button
            onClick={onBack}
            className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back to Settings
          </button>
          <button
            onClick={() => {
              window.location.href = 'https://pfepl-synapse.vercel.app/'
            }}
            className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors flex items-center gap-2 font-medium text-sm"
          >
            <LogOut size={16} />
            Logout
          </button>
        </div>

        {/* Profile Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          {/* Header with gradient */}
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-8 py-6">
            <h1 className="text-2xl font-bold text-white flex items-center gap-3">
              <User size={28} />
              My Profile
            </h1>
            <p className="text-blue-100 text-sm mt-1">Manage your personal information and web access credentials</p>
          </div>

          {/* Profile Content */}
          <div className="p-8">
            {/* Profile Image Section */}
            <div className="mb-8 pb-8 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Camera size={20} className="text-gray-600" />
                Profile Picture
              </h2>
              <div className="flex items-center gap-6">
                <div className="relative">
                  {profile.profile_image ? (
                    <img
                      src={profile.profile_image}
                      alt="Profile"
                      className="h-32 w-32 rounded-full object-cover border-4 border-gray-200 shadow-md"
                    />
                  ) : (
                    <div className="h-32 w-32 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center border-4 border-gray-200 shadow-md">
                      <User size={48} className="text-white" />
                    </div>
                  )}
                  {uploadingImage && (
                    <div className="absolute inset-0 bg-black bg-opacity-50 rounded-full flex items-center justify-center">
                      <Loader2 size={32} className="text-white animate-spin" />
                    </div>
                  )}
                </div>
                <div className="flex-1">
                  <p className="text-sm text-gray-600 mb-3">Upload a professional photo to personalize your profile</p>
                  <div className="flex gap-3">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingImage}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2 disabled:bg-gray-300 disabled:cursor-not-allowed text-sm font-medium"
                    >
                      <Camera size={16} />
                      {profile.profile_image ? 'Change Photo' : 'Upload Photo'}
                    </button>
                    {profile.profile_image && (
                      <button
                        onClick={handleDeleteImage}
                        disabled={uploadingImage}
                        className="px-4 py-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors flex items-center gap-2 disabled:bg-gray-100 disabled:cursor-not-allowed text-sm font-medium"
                      >
                        <Trash2 size={16} />
                        Remove
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 mt-2">Recommended: Square image, at least 400x400px. Max 10MB.</p>
                </div>
              </div>
            </div>

            {/* Basic Information */}
            <div className="mb-8 pb-8 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Basic Information</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">First Name</label>
                  <div className="flex items-center gap-3 px-4 py-3 bg-gray-50 rounded-lg border border-gray-200">
                    <User size={18} className="text-gray-400" />
                    <span className="text-gray-900">{profile.first_name || 'N/A'}</span>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Last Name</label>
                  <div className="flex items-center gap-3 px-4 py-3 bg-gray-50 rounded-lg border border-gray-200">
                    <User size={18} className="text-gray-400" />
                    <span className="text-gray-900">{profile.last_name || 'N/A'}</span>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
                  <div className="flex items-center gap-3 px-4 py-3 bg-gray-50 rounded-lg border border-gray-200">
                    <Mail size={18} className="text-gray-400" />
                    <span className="text-gray-900">{profile.email || 'Not set'}</span>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Phone</label>
                  <div className="flex items-center gap-3 px-4 py-3 bg-gray-50 rounded-lg border border-gray-200">
                    <Phone size={18} className="text-gray-400" />
                    <span className="text-gray-900">{profile.phone || 'Not set'}</span>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Role</label>
                  <div className="flex items-center gap-3 px-4 py-3 bg-gray-50 rounded-lg border border-gray-200">
                    <div className={`h-2 w-2 rounded-full ${profile.role === 0 ? 'bg-purple-500' : profile.role === 1 ? 'bg-blue-500' : profile.role === 2 ? 'bg-green-500' : 'bg-gray-500'}`} />
                    <span className="text-gray-900">{getRoleName(profile.role)}</span>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Username</label>
                  <div className="flex items-center gap-3 px-4 py-3 bg-gray-50 rounded-lg border border-gray-200">
                    <User size={18} className="text-gray-400" />
                    <span className="text-gray-900">{profile.username || 'N/A'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Web Access Credentials */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                  <Lock size={20} className="text-gray-600" />
                  Web Access Credentials
                </h2>
                {!editing && (
                  <button
                    onClick={() => setEditing(true)}
                    className="px-4 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
                  >
                    Edit Credentials
                  </button>
                )}
              </div>

              {!editing ? (
                /* View Mode */
                <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl p-6 border border-blue-200">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
                        <Key size={16} className="text-gray-500" />
                        Web User ID
                      </label>
                      {profile.web_user_id ? (
                        <div className="flex items-center gap-3 px-4 py-3 bg-white rounded-lg border border-blue-200">
                          <code className="text-gray-900 font-mono text-sm">{'•'.repeat(profile.web_user_id.length)}</code>
                        </div>
                      ) : (
                        <div className="px-4 py-3 bg-white rounded-lg border border-dashed border-gray-300 text-gray-500 text-sm">
                          Not set
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
                        <Lock size={16} className="text-gray-500" />
                        Web Password
                      </label>
                      {profile.web_password ? (
                        <div className="flex items-center gap-3 px-4 py-3 bg-white rounded-lg border border-blue-200">
                          <code className="text-gray-900 font-mono text-sm">{'•'.repeat(profile.web_password.length)}</code>
                        </div>
                      ) : (
                        <div className="px-4 py-3 bg-white rounded-lg border border-dashed border-gray-300 text-gray-500 text-sm">
                          Not set
                        </div>
                      )}
                    </div>
                  </div>
                  {(!profile.web_user_id || !profile.web_password) && (
                    <div className="mt-4 flex items-start gap-3 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                      <AlertCircle size={20} className="text-yellow-600 flex-shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-yellow-900">Web credentials not set</p>
                        <p className="text-xs text-yellow-700 mt-1">Click "Edit Credentials" to set your web access ID and password for external integrations.</p>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Edit Mode */
                <form onSubmit={handleSaveCredentials} className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl p-6 border border-blue-200">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
                        <Key size={16} className="text-gray-500" />
                        Web User ID
                      </label>
                      <input
                        type="text"
                        value={formData.web_user_id}
                        onChange={e => {
                          const value = e.target.value
                          setFormData({ ...formData, web_user_id: value })
                          checkWebUserId(value)
                        }}
                        placeholder="Enter unique username"
                        className={`w-full px-4 py-3 rounded-lg border ${webIdError ? 'border-red-500' : 'border-gray-300'} focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-sm`}
                      />
                      {webIdError && (
                        <div className="flex items-center gap-2 mt-2 text-red-600 text-xs">
                          <AlertCircle size={14} />
                          {webIdError}
                        </div>
                      )}
                      {!webIdError && formData.web_user_id && formData.web_user_id !== profile.web_user_id && (
                        <div className="flex items-center gap-2 mt-2 text-green-600 text-xs">
                          <CheckCircle size={14} />
                          ID is available
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
                        <Lock size={16} className="text-gray-500" />
                        Web Password
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={formData.web_password}
                          onChange={e => setFormData({ ...formData, web_password: e.target.value })}
                          placeholder="Enter password"
                          className="w-full px-4 py-3 pr-12 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 hover:bg-gray-100 rounded transition-colors"
                          title={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff size={18} className="text-gray-500" /> : <Eye size={18} className="text-gray-500" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 p-4 bg-blue-100 border border-blue-200 rounded-lg mb-6">
                    <AlertCircle size={20} className="text-blue-600 flex-shrink-0" />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-blue-900">About Web Credentials</p>
                      <p className="text-xs text-blue-700 mt-1">These credentials allow you to access the web interface from external systems. Keep them secure and don't share with others.</p>
                    </div>
                  </div>

                  <div className="flex justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(false)
                        setFormData({
                          web_user_id: profile.web_user_id || '',
                          web_password: profile.web_password || ''
                        })
                        setWebIdError('')
                        setShowPassword(false)
                      }}
                      className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={
                        saving || 
                        webIdError ||
                        (!formData.web_user_id?.trim() && !formData.web_password?.trim())
                      }
                      className={`px-6 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 ${
                        saving || webIdError || (!formData.web_user_id?.trim() && !formData.web_password?.trim())
                          ? 'bg-gray-300 text-gray-600 cursor-not-allowed'
                          : 'bg-blue-600 text-white hover:bg-blue-700'
                      }`}
                      title={
                        webIdError ? 'Please fix the ID error first' :
                        (!formData.web_user_id?.trim() && !formData.web_password?.trim()) ? 'Enter at least ID or Password' : ''
                      }
                    >
                      {saving ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          Saving...
                        </>
                      ) : (
                        <>
                          <CheckCircle size={16} />
                          Save Credentials
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>

      
      </div>
    </div>
  )
}

