import React, { useState, useEffect, useRef } from 'react'
import { X, Copy, Globe, Users, Settings, Check, ChevronDown, Search, UserPlus, Trash2 } from 'lucide-react'

const PERMISSION_OPTIONS = [
  { value: 'view', label: 'Viewer', description: 'Can view only' }
]

const ACCESS_TYPE_OPTIONS = [
  { value: 'public', label: 'Anyone with the link', description: 'Anyone on the internet with the link can view' },
  { value: 'restricted', label: 'Restricted', description: 'Only people you select can view' }
]

export function ShareDialog({ isOpen, onClose, token, showToast, project = null }) {
  const [shareToken, setShareToken] = useState('')
  const [permissionType, setPermissionType] = useState('view')
  const [shareType, setShareType] = useState('public') // 'public' or 'restricted'
  const [isLoading, setIsLoading] = useState(false)
  const [shareUrl, setShareUrl] = useState('')
  const [isCopied, setIsCopied] = useState(false)
  const [showPermissionDropdown, setShowPermissionDropdown] = useState(false)
  const [showAccessTypeDropdown, setShowAccessTypeDropdown] = useState(false)
  
  // User search and management
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [showSearchResults, setShowSearchResults] = useState(false)
  const [shareUsers, setShareUsers] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  
  // Track current project to prevent unnecessary resets
  const [currentProjectId, setCurrentProjectId] = useState(null)
  
  // Project-specific state storage with localStorage persistence
  const [projectStates, setProjectStates] = useState(() => {
    try {
      const saved = localStorage.getItem('shareDialogStates')
      if (saved) {
        const parsed = JSON.parse(saved)
        console.log('Loaded project states from localStorage:', parsed)
        return parsed
      }
    } catch (error) {
      console.error('Error loading project states from localStorage:', error)
    }
    return {}
  })
  
  // Ref to track if we're currently loading state to prevent conflicts
  const isLoadingState = useRef(false)
  const stateLoaded = useRef(false)
  
  // Save projectStates to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem('shareDialogStates', JSON.stringify(projectStates))
      console.log('Saved project states to localStorage:', projectStates)
    } catch (error) {
      console.error('Error saving project states to localStorage:', error)
    }
  }, [projectStates])

  // Handle project switching - FIRST load state, then create share if needed
  useEffect(() => {
    if (isOpen && project && !isLoadingState.current) {
      const projectId = project.id
      
      // Only proceed if this is a different project
      if (currentProjectId !== projectId) {
        isLoadingState.current = true
        stateLoaded.current = false
        
        // Load state for the current project
        const savedState = projectStates[projectId]
        
        if (savedState) {
          // Restore saved state from when we last closed this project's dialog
          console.log(`Loading saved state for project ${projectId}:`, savedState)
          setShareToken(savedState.shareToken || '')
          setShareUrl(savedState.shareUrl || '')
          setShareUsers(savedState.shareUsers || [])
          setPermissionType(savedState.permissionType || 'view')
          setShareType(savedState.shareType || 'public')
          setSearchQuery(savedState.searchQuery || '')
          setSearchResults(savedState.searchResults || [])
          setShowSearchResults(savedState.showSearchResults || false)
          setIsCopied(savedState.isCopied || false)
          setShowPermissionDropdown(savedState.showPermissionDropdown || false)
          setShowAccessTypeDropdown(savedState.showAccessTypeDropdown || false)
        } else {
          // New project - reset to defaults (but don't save this!)
          console.log(`No saved state for project ${projectId}, using defaults - will create share`)
          setShareToken('')
          setShareUrl('')
          setShareUsers([])
          setSearchQuery('')
          setSearchResults([])
          setShowSearchResults(false)
          setIsCopied(false)
          setShowPermissionDropdown(false)
          setShowAccessTypeDropdown(false)
        }
        
        setCurrentProjectId(projectId)
        
        // Reset loading flag and mark state as loaded
        setTimeout(() => {
          isLoadingState.current = false
          stateLoaded.current = true
          
          // Create share link ONLY if no saved state exists
          if (!savedState) {
            console.log(`Creating new share for project ${projectId}`)
            createShareLink()
          }
        }, 50)
      }
    }
  }, [project?.id, isOpen])

  useEffect(() => {
    if (shareToken) {
      loadShareUsers()
    }
  }, [shareToken])

  // ONLY save state when dialog actually closes (not when switching projects)
  useEffect(() => {
    if (!isOpen && currentProjectId) {
      // Save current state only when user closes the dialog
      setProjectStates(prev => {
        const newState = {
          ...prev,
          [currentProjectId]: {
            shareToken,
            shareUrl,
            shareUsers,
            permissionType,
            shareType,
            searchQuery,
            searchResults,
            showSearchResults,
            isCopied,
            showPermissionDropdown,
            showAccessTypeDropdown
          }
        }
        console.log(`Saving state for project ${currentProjectId}:`, newState[currentProjectId])
        return newState
      })
    }
  }, [isOpen])

  // Search users with debounce
  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults([])
      setShowSearchResults(false)
      return
    }

    const timeoutId = setTimeout(() => {
      searchUsers()
    }, 300)

    return () => clearTimeout(timeoutId)
  }, [searchQuery])

  const createShareLink = async () => {
    setIsLoading(true)
    try {
      console.log('Creating share for project:', project)
      const response = await fetch('/api/share/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          token,
          permission_type: permissionType,
          share_type: shareType,
          project_id: project ? project.id : null
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to create share link')
      }

      const data = await response.json()
      setShareToken(data.share_token)
      
      // Create the full share URL
      const baseUrl = window.location.origin
      const shareUrl = `${baseUrl}/shared/${data.share_token}`
      setShareUrl(shareUrl)
    } catch (error) {
      console.error('Error creating share link:', error)
      showToast('error', 'Share Failed', error.message)
    } finally {
      setIsLoading(false)
    }
  }

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setIsCopied(true)
      showToast('success', 'Copied!', 'Share link copied to clipboard')
      setTimeout(() => setIsCopied(false), 2000)
    } catch (error) {
      console.error('Failed to copy:', error)
      showToast('error', 'Copy Failed', 'Failed to copy link to clipboard')
    }
  }

  const updatePermission = async (newPermissionType) => {
    if (newPermissionType === permissionType) return

    setIsLoading(true)
    try {
      const response = await fetch('/api/share/update', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          token,
          share_token: shareToken,
          permission_type: newPermissionType 
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to update permission')
      }

      setPermissionType(newPermissionType)
      showToast('success', 'Permission Updated', 'Share permission updated successfully')
    } catch (error) {
      console.error('Error updating permission:', error)
      showToast('error', 'Update Failed', error.message)
    } finally {
      setIsLoading(false)
    }
  }

  const updateShareType = async (newShareType) => {
    if (newShareType === shareType) return

    setIsLoading(true)
    try {
      const response = await fetch('/api/share/update', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          token,
          share_token: shareToken,
          share_type: newShareType 
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to update share type')
      }

      setShareType(newShareType)
      showToast('success', 'Access Updated', 'Share access type updated successfully')
    } catch (error) {
      console.error('Error updating share type:', error)
      showToast('error', 'Update Failed', error.message)
    } finally {
      setIsLoading(false)
    }
  }

  const revokeShare = async () => {
    if (!window.confirm('Are you sure you want to revoke this share link? This will prevent anyone from accessing the shared view.')) {
      return
    }

    setIsLoading(true)
    try {
      const response = await fetch('/api/share/revoke', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          token,
          share_token: shareToken 
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to revoke share')
      }

      // Reset all share-related state after successful revocation
      setShareToken('')
      setShareUrl('')
      setShareUsers([])
      setPermissionType('view')
      setShareType('public')
      setSearchQuery('')
      setSearchResults([])
      setShowSearchResults(false)
      setIsCopied(false)
      setShowPermissionDropdown(false)
      setShowAccessTypeDropdown(false)

      showToast('success', 'Share Revoked', 'Share link has been revoked. You can create a new share link anytime.')
    } catch (error) {
      console.error('Error revoking share:', error)
      showToast('error', 'Revoke Failed', error.message)
    } finally {
      setIsLoading(false)
    }
  }

  const searchUsers = async () => {
    if (searchQuery.trim().length < 2) return

    setIsSearching(true)
    try {
      const response = await fetch(`/api/share/search-users?query=${encodeURIComponent(searchQuery)}&token=${token}`)
      if (!response.ok) throw new Error('Failed to search users')
      
      const data = await response.json()
      setSearchResults(data.users || [])
      setShowSearchResults(true)
    } catch (error) {
      console.error('Error searching users:', error)
      showToast('error', 'Search Failed', 'Failed to search users')
    } finally {
      setIsSearching(false)
    }
  }

  const loadShareUsers = async () => {
    try {
      const response = await fetch(`/api/share/users/${shareToken}?token=${token}`)
      if (!response.ok) throw new Error('Failed to load share users')
      
      const data = await response.json()
      setShareUsers(data.users || [])
    } catch (error) {
      console.error('Error loading share users:', error)
    }
  }

  const addUserToShare = async (userId, userName) => {
    setIsLoading(true)
    try {
      const response = await fetch('/api/share/add-user', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          token,
          share_token: shareToken,
          user_id: userId,
          permission_type: permissionType
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to add user')
      }

      showToast('success', 'User Added', `${userName} has been added to the share`)
      setSearchQuery('')
      setSearchResults([])
      setShowSearchResults(false)
      loadShareUsers()
    } catch (error) {
      console.error('Error adding user:', error)
      showToast('error', 'Add Failed', error.message)
    } finally {
      setIsLoading(false)
    }
  }

  const removeUserFromShare = async (userId, userName) => {
    if (!window.confirm(`Are you sure you want to remove ${userName} from this share?`)) {
      return
    }

    setIsLoading(true)
    try {
      console.log('Removing user from share:', { token, shareToken, userId })
      
      const response = await fetch('/api/share/remove-user', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          token,
          share_token: shareToken,
          user_id: userId
        })
      })

      console.log('Remove user response:', response.status, response.statusText)

      if (!response.ok) {
        const errorData = await response.json()
        console.error('Remove user error:', errorData)
        throw new Error(errorData.error || 'Failed to remove user')
      }

      showToast('success', 'User Removed', `${userName} has been removed from the share`)
      loadShareUsers()
    } catch (error) {
      console.error('Error removing user:', error)
      showToast('error', 'Remove Failed', error.message)
    } finally {
      setIsLoading(false)
    }
  }

  if (!isOpen) return null

  const currentPermission = PERMISSION_OPTIONS.find(p => p.value === permissionType)

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md mx-4">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <h2 className="text-xl font-semibold text-gray-900">
            {project ? `Share "${project.name}"` : 'Share Project Management'}
          </h2>
          <div className="flex items-center gap-2">
            <button 
              onClick={onClose}
              className="p-1 hover:bg-gray-100 rounded-full"
            >
              <X size={16} className="text-gray-600" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6">
          {/* Add People Section - Only show when there's an active share link */}
          {shareUrl && (
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Add people, groups, spaces, and calendar events
              </label>
              <div className="relative">
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Search size={18} className="text-gray-400" />
                  </div>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onFocus={() => setShowSearchResults(true)}
                    placeholder="Search for users to add..."
                    className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                  {isSearching && (
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                    </div>
                  )}
                </div>
                
                {/* Search Results Dropdown */}
                {showSearchResults && searchResults.length > 0 && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-md shadow-lg z-10 max-h-60 overflow-y-auto">
                    {searchResults.map((user) => (
                      <div
                        key={user.id}
                        className="flex items-center justify-between p-3 hover:bg-gray-50 cursor-pointer"
                        onClick={() => addUserToShare(user.id, user.first_name || user.username)}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center text-white text-sm font-medium">
                            {(user.first_name || user.username || 'U').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-medium text-gray-900">
                              {user.first_name || user.username || `User ${user.id}`}
                            </div>
                            <div className="text-sm text-gray-500">
                              {user.username && `@${user.username}`}
                            </div>
                          </div>
                        </div>
                        <UserPlus size={16} className="text-gray-400" />
                      </div>
                    ))}
                  </div>
                )}
                
                {showSearchResults && searchResults.length === 0 && searchQuery.trim().length >= 2 && !isSearching && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-md shadow-lg z-10 p-3">
                    <div className="text-center text-gray-500">
                      <Search size={24} className="mx-auto mb-2 text-gray-300" />
                      <p>No users found</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* People with Access - Only show when there's an active share link */}
          {shareUrl && (
            <div className="mb-6">
              <h3 className="text-sm font-medium text-gray-700 mb-3">People with access</h3>
              
              {/* Owner */}
              <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg mb-2">
                <div className="w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center text-white text-sm font-medium">
                  Y
                </div>
                <div className="flex-1">
                  <div className="text-sm font-medium text-gray-900">You (owner)</div>
                  <div className="text-xs text-gray-500">Owner</div>
                </div>
              </div>
              
              {/* Shared Users */}
              {shareUsers.map((user) => (
                <div key={user.id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg mb-2">
                  <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center text-white text-sm font-medium">
                    {(user.first_name || user.username || 'U').charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-medium text-gray-900">
                      {user.first_name || user.username || `User ${user.id}`}
                    </div>
                    <div className="text-xs text-gray-500 capitalize">
                      {user.permission_type}
                    </div>
                  </div>
                  <button
                    onClick={() => removeUserFromShare(user.user_id, user.first_name || user.username)}
                    className="p-1 hover:bg-red-100 rounded-full transition-colors"
                    title="Remove user"
                  >
                    <Trash2 size={16} className="text-red-500" />
                  </button>
                </div>
              ))}
              
              {shareUsers.length === 0 && (
                <div className="text-center py-4 text-gray-500">
                  <Users size={24} className="mx-auto mb-2 text-gray-300" />
                  <p className="text-sm">No additional users have access</p>
                </div>
              )}
            </div>
          )}

          {/* General Access - Only show when there's an active share link */}
          {shareUrl && (
            <div className="mb-6">
              <h3 className="text-sm font-medium text-gray-700 mb-3">General access</h3>
              <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {shareType === 'public' ? (
                      <Globe size={16} className="text-gray-600" />
                    ) : (
                      <Users size={16} className="text-gray-600" />
                    )}
                    <div>
                      <div className="text-sm font-medium text-gray-900">
                        {shareType === 'public' ? 'Anyone with the link' : 'Restricted'}
                      </div>
                      <div className="text-xs text-gray-500">
                        {shareType === 'public' 
                          ? 'Anyone on the internet with the link can view'
                          : 'Only people you select can view'
                        }
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Access Type Dropdown */}
                    <div className="relative">
                      <button
                        onClick={() => setShowAccessTypeDropdown(!showAccessTypeDropdown)}
                        className="flex items-center gap-1 px-3 py-1 border border-gray-300 rounded-md hover:bg-gray-50"
                        disabled={isLoading}
                      >
                        <span className="text-sm">
                          {ACCESS_TYPE_OPTIONS.find(opt => opt.value === shareType)?.label}
                        </span>
                        <ChevronDown size={14} />
                      </button>
                      
                      {showAccessTypeDropdown && (
                        <div className="absolute right-0 top-full mt-1 w-64 bg-white border border-gray-200 rounded-md shadow-lg z-10">
                          {ACCESS_TYPE_OPTIONS.map((option) => (
                            <button
                              key={option.value}
                              onClick={() => {
                                updateShareType(option.value)
                                setShowAccessTypeDropdown(false)
                              }}
                              className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-3"
                            >
                              {shareType === option.value && (
                                <Check size={16} className="text-blue-600" />
                              )}
                              <div>
                                <div className="text-sm font-medium">{option.label}</div>
                                <div className="text-xs text-gray-500">{option.description}</div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    
                    {/* Permission Dropdown */}
                    <div className="relative">
                      <button
                        onClick={() => setShowPermissionDropdown(!showPermissionDropdown)}
                        className="flex items-center gap-1 px-3 py-1 border border-gray-300 rounded-md hover:bg-gray-50"
                        disabled={isLoading}
                      >
                        <span className="text-sm">{currentPermission?.label}</span>
                        <ChevronDown size={14} />
                      </button>
                      
                      {showPermissionDropdown && (
                        <div className="absolute right-0 top-full mt-1 w-48 bg-white border border-gray-200 rounded-md shadow-lg z-10">
                          {PERMISSION_OPTIONS.map((option) => (
                            <button
                              key={option.value}
                              onClick={() => {
                                updatePermission(option.value)
                                setShowPermissionDropdown(false)
                              }}
                              className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-3"
                            >
                              {permissionType === option.value && (
                                <Check size={16} className="text-blue-600" />
                              )}
                              <div>
                                <div className="text-sm font-medium">{option.label}</div>
                                <div className="text-xs text-gray-500">{option.description}</div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-between">
            {shareUrl ? (
              <button
                onClick={copyToClipboard}
                className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-md hover:bg-gray-50 text-gray-700"
                disabled={!shareUrl || isLoading}
              >
                <Copy size={16} />
                {isCopied ? 'Copied!' : 'Copy link'}
              </button>
            ) : (
              <button
                onClick={createShareLink}
                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700"
                disabled={isLoading}
              >
                <Globe size={16} />
                Create share link
              </button>
            )}
            
            <div className="flex items-center gap-2">
              {shareUrl && (
                <button
                  onClick={revokeShare}
                  className="px-4 py-2 text-red-600 hover:bg-red-50 rounded-md text-sm"
                  disabled={isLoading}
                >
                  Revoke access
                </button>
              )}
              <button
                onClick={onClose}
                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
                disabled={isLoading}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
