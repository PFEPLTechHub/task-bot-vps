import React, { useState, useEffect, useRef } from 'react'
import { User, ChevronDown, UserCircle, LogOut, BarChart3, FileText, CheckCircle, Settings, Clock, Zap, ToggleLeft, Hash, Flag, Image as ImageIcon, Table, Activity, Users, FolderKanban, BarChart, ListTodo, ClipboardCheck, Shield, Calendar as CalendarIcon, Book } from 'lucide-react'

export function AvatarMenu({ 
  userProfile, 
  onNavigateToProfile, 
  className = '',
  // Menu options
  activeTab,
  setActiveTab,
  onNavigateToApprovals,
  onSettingsClick,
  showSettings,
  onNavigateToRecentActivity,
  onAutomate,
  showAutomate,
  disabled,
  // Navigation
  onNavigateToProjects,
  onNavigateToUsers,
  onNavigateToDashboard,
  onNavigateToTaskTracker,
  onNavigateToCalendar,
  canManageProjects,
  canManageUsers,
  canViewAdmin,
  onNavigateToAdmin,
  onNavigateToGuide,
  showEmployeeSubmissionsButton,
  onOpenEmployeeSubmissions,
  // Toggles
  showTaskNumbers,
  onToggleTaskNumbers,
  showPriorityColors,
  onTogglePriorityColors,
  showImageTags,
  onToggleImageTags,
  showUserAvatars,
  onToggleUserAvatars,
  projectViewMode,
  onToggleProjectViewMode,
  showTaskTracker,
  onToggleTaskTracker,
  showStageTags,
  onToggleStageTags,
  showNonTeamMemberTag,
  onToggleNonTeamMemberTag,
  isManager,
  isEmployee = false
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [showTogglePanel, setShowTogglePanel] = useState(false)
  const [togglePanelPosition, setTogglePanelPosition] = useState({ top: 0, left: 0 })
  const menuRef = useRef(null)
  const toggleButtonRef = useRef(null)
  const menuHeaderRef = useRef(null)
  const toggleTimeoutRef = useRef(null)

  const isEmployeeUser = Boolean(isEmployee && !isManager)

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  // Close on escape key
  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false)
        setShowTogglePanel(false)
      }
    }

    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [isOpen])

  // Cleanup toggle timeout
  useEffect(() => {
    return () => {
      if (toggleTimeoutRef.current) {
        clearTimeout(toggleTimeoutRef.current)
      }
    }
  }, [])

  const ToggleSwitch = ({ value, onToggle, activeColor }) => (
    <button
      type="button"
      onClick={onToggle}
      className={`relative inline-flex h-6 w-10 items-center rounded-full transition-colors ${
        value ? activeColor : 'bg-gray-300'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          value ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  )

  if (!userProfile) {
    // Loading state or no profile - show placeholder
    return (
      <div className={`flex items-center gap-2 ${className}`}>
        <div className="h-9 w-9 rounded-full bg-gray-200 animate-pulse" />
      </div>
    )
  }

  const getRoleName = (role) => {
    const roles = { 0: 'Admin', 1: 'Manager', 2: 'Team Lead', 3: 'Employee' }
    return roles[role] || 'User'
  }

  const getRoleColor = (role) => {
    const colors = {
      0: 'bg-purple-100 text-purple-700 border-purple-200',
      1: 'bg-blue-100 text-blue-700 border-blue-200',
      2: 'bg-green-100 text-green-700 border-green-200',
      3: 'bg-gray-100 text-gray-700 border-gray-200'
    }
    return colors[role] || 'bg-gray-100 text-gray-700 border-gray-200'
  }

  const renderTaskTrackerButton = () => {
    if (!onNavigateToTaskTracker) return null
    return (
      <button
        onClick={() => {
          onNavigateToTaskTracker()
          setIsOpen(false)
        }}
        className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
      >
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
          <ListTodo size={18} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-900">Task Tracker</p>
        </div>
      </button>
    )
  }

  const renderEmployeeSubmissionButton = () => {
    // For employees, always show if onOpenEmployeeSubmissions exists
    // For non-employees, check showEmployeeSubmissionsButton
    if (!onOpenEmployeeSubmissions) return null
    if (!isEmployeeUser && !showEmployeeSubmissionsButton) return null
    
    return (
      <button
        onClick={() => {
          onOpenEmployeeSubmissions()
          setIsOpen(false)
        }}
        className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
      >
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
          <ClipboardCheck size={18} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-900">My Task Submissions</p>
        </div>
      </button>
    )
  }

  const renderHomePageButton = () => (
    <button
      onClick={() => {
        setActiveTab('reports')
        setIsOpen(false)
      }}
      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
    >
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
        <BarChart3 size={18} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-900">HomePage</p>
      </div>
    </button>
  )

  const renderNotesButton = () => (
    <button
      onClick={() => {
        setActiveTab('notes')
        setIsOpen(false)
      }}
      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
    >
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
        <FileText size={18} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-900">Notes</p>
      </div>
    </button>
  )

  const renderLogoutButton = () => (
    <button
      onClick={() => {
        window.location.href = 'https://pfepl-synapse.pfepltech.com/'
      }}
      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-red-50 transition-colors text-left group"
    >
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-600 group-hover:bg-red-100 flex-shrink-0">
        <LogOut size={18} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-gray-900">Logout</p>
      </div>
    </button>
  )

  return (
    <div ref={menuRef} className={`relative inline-flex ${className}`}>
      {/* Avatar Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 hover:opacity-80 transition-opacity group"
        title="Open profile menu"
      >
        <div className="relative">
          {userProfile.profile_image ? (
            <img
              src={userProfile.profile_image}
              alt="Profile"
              className="h-9 w-9 rounded-full object-cover border-2 border-gray-200 group-hover:border-blue-400 transition-colors shadow-sm"
            />
          ) : (
            <div className="h-9 w-9 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center border-2 border-gray-200 group-hover:border-blue-400 transition-colors shadow-sm">
              <User size={18} className="text-white" />
            </div>
          )}
          <div className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-green-500 border-2 border-white" />
        </div>
        <ChevronDown 
          size={16} 
          className={`text-gray-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div 
          className="absolute top-full mt-2 w-64 rounded-xl border border-gray-200 bg-white shadow-xl z-50 flex flex-col max-h-[95vh] overflow-visible" 
          style={{ 
            left: '0px',
            minWidth: '256px'
          }}
        >
          {/* User Info Header */}
          <div ref={menuHeaderRef} className="bg-gradient-to-r from-blue-500 to-indigo-600 px-3 py-3 flex-shrink-0">
            <button
              onClick={() => {
                onNavigateToProfile()
                setIsOpen(false)
              }}
              className="w-full flex items-center gap-2 hover:opacity-90 transition-opacity cursor-pointer text-left"
            >
              {/* Larger avatar in dropdown */}
              {userProfile.profile_image ? (
                <img
                  src={userProfile.profile_image}
                  alt="Profile"
                  className="h-12 w-12 rounded-full object-cover border-2 border-white shadow-md flex-shrink-0"
                />
              ) : (
                <div className="h-12 w-12 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center border-2 border-white shadow-md flex-shrink-0">
                  <User size={24} className="text-white" />
                </div>
              )}
              
              <div className="flex flex-col items-start min-w-0">
                <p className="text-white font-semibold text-sm truncate">
                  {userProfile.first_name} {userProfile.last_name || ''}
                </p>
                <div className="mt-1">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getRoleColor(userProfile.role)}`}>
                    {getRoleName(userProfile.role)}
                  </span>
                </div>
              </div>
            </button>
          </div>

          {/* Menu Items - Scrollable */}
          <div 
            className="py-1 relative flex-1 overflow-y-auto menu-scrollable" 
            style={{ 
              maxHeight: 'calc(95vh - 100px)',
              overflowX: 'visible'
            }}
          >
            {/* Admin - Show for all users with admin access (including employees) */}
            {canViewAdmin && onNavigateToAdmin && (
              <button
                onClick={() => {
                  onNavigateToAdmin()
                  setIsOpen(false)
                }}
                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
                  <Shield size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Admin</p>
                </div>
              </button>
            )}

            {!isEmployeeUser && (
              <>
            {/* Approvals */}
            {onNavigateToApprovals && (
              <button
                onClick={() => {
                  onNavigateToApprovals()
                  setIsOpen(false)
                }}
                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
                  <CheckCircle size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Approvals</p>
                </div>
              </button>
            )}

            {/* Automate */}
            {showAutomate && (
            <button
              onClick={() => {
                  onAutomate()
                setIsOpen(false)
              }}
                disabled={disabled}
                className={`w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group ${
                  disabled ? 'opacity-50 cursor-not-allowed' : ''
                }`}
            >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
                  <Zap size={18} />
              </div>
              <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Automate</p>
              </div>
            </button>
            )}

            {/* Dashboard */}
            {onNavigateToDashboard && (
            <button
              onClick={() => {
                  onNavigateToDashboard()
                  setIsOpen(false)
                }}
                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
                  <BarChart size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Dashboard</p>
                </div>
              </button>
            )}

            {/* Toggle Icon */}
            <div
              ref={toggleButtonRef}
              className="relative"
              onMouseEnter={(e) => {
                e.stopPropagation()
                if (toggleButtonRef.current && menuHeaderRef.current) {
                  const headerRect = menuHeaderRef.current.getBoundingClientRect()
                  const panelWidth = 384 // w-96 = 384px (increased width for toggles)
                  const gap = 8
                  let rightPos = headerRect.right + gap // Position to the right of menu
                  // Ensure it doesn't go off the right edge of the screen
                  if (rightPos + panelWidth > window.innerWidth - 8) {
                    rightPos = window.innerWidth - panelWidth - 8
                  }
                  const maxPanelHeight = 500
                  // Align top with the blue header section
                  let topPos = headerRect.top
                  if (topPos + maxPanelHeight > window.innerHeight - 8) {
                    topPos = window.innerHeight - maxPanelHeight - 8
                  }
                  topPos = Math.max(8, topPos)
                  setTogglePanelPosition({
                    top: topPos,
                    left: rightPos
                  })
                }
                if (toggleTimeoutRef.current) {
                  clearTimeout(toggleTimeoutRef.current)
                  toggleTimeoutRef.current = null
                }
                setShowTogglePanel(true)
              }}
              onMouseLeave={() => {
                toggleTimeoutRef.current = setTimeout(() => {
                  setShowTogglePanel(false)
                }, 200)
              }}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  if (toggleButtonRef.current && menuHeaderRef.current) {
                    const headerRect = menuHeaderRef.current.getBoundingClientRect()
                    const panelWidth = 384 // w-96 = 384px (increased width for toggles)
                    const gap = 8
                    let rightPos = headerRect.right + gap // Position to the right of menu
                    // Ensure it doesn't go off the right edge of the screen
                    if (rightPos + panelWidth > window.innerWidth - 8) {
                      rightPos = window.innerWidth - panelWidth - 8
                    }
                    const maxPanelHeight = 500
                    // Align top with the blue header section
                    let topPos = headerRect.top
                    if (topPos + maxPanelHeight > window.innerHeight - 8) {
                      topPos = window.innerHeight - maxPanelHeight - 8
                    }
                    topPos = Math.max(8, topPos)
                    setTogglePanelPosition({
                      top: topPos,
                      left: rightPos
                    })
                    setShowTogglePanel(!showTogglePanel)
                  } else {
                    // Fallback if ref not set
                    setShowTogglePanel(!showTogglePanel)
                  }
                }}
                onMouseEnter={(e) => {
                  e.stopPropagation()
                  if (toggleButtonRef.current && menuHeaderRef.current) {
                    const headerRect = menuHeaderRef.current.getBoundingClientRect()
                    const panelWidth = 384 // w-96 = 384px (increased width for toggles)
                    const gap = 8
                    let rightPos = headerRect.right + gap // Position to the right of menu
                    // Ensure it doesn't go off the right edge of the screen
                    if (rightPos + panelWidth > window.innerWidth - 8) {
                      rightPos = window.innerWidth - panelWidth - 8
                    }
                    const maxPanelHeight = 500
                    // Align top with the blue header section
                    let topPos = headerRect.top
                    if (topPos + maxPanelHeight > window.innerHeight - 8) {
                      topPos = window.innerHeight - maxPanelHeight - 8
                    }
                    topPos = Math.max(8, topPos)
                    setTogglePanelPosition({
                      top: topPos,
                      left: rightPos
                    })
                  }
                  if (toggleTimeoutRef.current) {
                    clearTimeout(toggleTimeoutRef.current)
                    toggleTimeoutRef.current = null
                  }
                  setShowTogglePanel(true)
                }}
                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
                  <ToggleLeft size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Display Options</p>
                </div>
              </button>
            </div>

            {renderHomePageButton()}
            {renderNotesButton()}

            {/* Project Management */}
            {canManageProjects && onNavigateToProjects && (
              <button
                onClick={() => {
                  onNavigateToProjects()
                  setIsOpen(false)
                }}
                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
            >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
                  <FolderKanban size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Project Management</p>
                </div>
              </button>
            )}

            {/* Recent Activity */}
            {onNavigateToRecentActivity && (
              <button
                onClick={() => {
                  onNavigateToRecentActivity()
                  setIsOpen(false)
                }}
                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
                  <Clock size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Recent Activity</p>
                </div>
              </button>
            )}

            {/* Task Tracker */}
            {onNavigateToTaskTracker && (
              <button
                onClick={() => {
                  onNavigateToTaskTracker()
                  setIsOpen(false)
                }}
                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
                  <ListTodo size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Task Tracker</p>
                </div>
              </button>
            )}

            {/* Calendar - Manager Only (role 0 or 1) */}
            {onNavigateToCalendar && userProfile && (userProfile.role === 0 || userProfile.role === 1) && (
              <button
                onClick={() => {
                  onNavigateToCalendar()
                  setIsOpen(false)
                }}
                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
                  <CalendarIcon size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Calendar</p>
                </div>
              </button>
            )}

            {/* User Management */}
            {canManageUsers && onNavigateToUsers && (
              <button
                onClick={() => {
                  onNavigateToUsers()
                  setIsOpen(false)
                }}
                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
                  <Users size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">User Management</p>
                </div>
              </button>
            )}

            {/* User Guide - Available to all users */}
            {onNavigateToGuide && (
              <div className="border-t border-gray-200 my-1" />
            )}
            {onNavigateToGuide && (
              <button
                onClick={() => {
                  onNavigateToGuide()
                  setIsOpen(false)
                }}
                className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
                  <Book size={18} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">User Guide</p>
                </div>
              </button>
            )}

            {renderLogoutButton()}
              </>
            )}

            {isEmployeeUser && (
              <>
                {renderHomePageButton()}
                {renderNotesButton()}
                {renderEmployeeSubmissionButton()}
                {renderTaskTrackerButton()}
                
                {/* User Guide - Available to employees too */}
                {onNavigateToGuide && (
                  <>
                    <div className="border-t border-gray-200 my-1" />
                    <button
                      onClick={() => {
                        onNavigateToGuide()
                        setIsOpen(false)
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-blue-50 transition-colors text-left group"
                    >
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 group-hover:bg-blue-100 flex-shrink-0">
                        <Book size={18} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900">User Guide</p>
                      </div>
                    </button>
                  </>
                )}
                
                {renderLogoutButton()}
              </>
            )}

          </div>
              </div>
      )}
      
      {/* Toggle Panel - rendered outside menu to avoid overflow clipping */}
      {showTogglePanel && isOpen && (
        <div 
          className="fixed w-96 rounded-xl border border-gray-200 bg-white shadow-xl z-[60] flex flex-col max-h-[95vh] overflow-visible"
          style={{ 
            left: `${togglePanelPosition.left}px`,
            top: `${togglePanelPosition.top}px`,
            minWidth: '384px'
          }}
          onMouseEnter={() => {
            if (toggleTimeoutRef.current) {
              clearTimeout(toggleTimeoutRef.current)
              toggleTimeoutRef.current = null
            }
            setShowTogglePanel(true)
          }}
          onMouseLeave={() => {
            toggleTimeoutRef.current = setTimeout(() => {
              setShowTogglePanel(false)
            }, 200)
          }}
        >
          {/* Header - Same style as main menu */}
          <div className="bg-gradient-to-r from-blue-500 to-indigo-600 px-3 py-3 flex-shrink-0">
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-white font-semibold text-sm">Display Options</p>
                <p className="text-blue-100 text-xs mt-0.5">Customize your view</p>
              </div>
            </div>
          </div>

          {/* Content - Scrollable */}
          <div 
            className="py-1 relative flex-1 overflow-y-auto menu-scrollable" 
            style={{ 
              maxHeight: 'calc(95vh - 100px)',
              scrollbarWidth: 'thin',
              scrollbarColor: '#cbd5e1 #f1f5f9'
            }}
          >
            <div className="p-4 space-y-4">
            
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-50 text-blue-600 flex-shrink-0">
                  <Hash size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Task numbering</p>
                  <p className="text-xs text-gray-500">Show index on task cards</p>
                </div>
              </div>
              <div className="flex-shrink-0">
                <ToggleSwitch
                  value={showTaskNumbers}
                  onToggle={onToggleTaskNumbers}
                  activeColor="bg-blue-600"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-red-50 text-red-600 flex-shrink-0">
                  <Flag size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Priority highlights</p>
                  <p className="text-xs text-gray-500">Color cards by priority</p>
                </div>
              </div>
              <div className="flex-shrink-0">
                <ToggleSwitch
                  value={showPriorityColors}
                  onToggle={onTogglePriorityColors}
                  activeColor="bg-red-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="flex h-8 w-8 items-center justify-center rounded-md flex-shrink-0 bg-green-50 text-green-600">
                  <ImageIcon size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Image badges</p>
                  <p className="text-xs text-gray-500">Indicate tasks with attachments</p>
                </div>
              </div>
              <div className="flex-shrink-0">
                <ToggleSwitch
                  value={showImageTags}
                  onToggle={onToggleImageTags}
                  activeColor="bg-green-500"
                />
              </div>
            </div>

            {isManager && (
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-indigo-50 text-indigo-600 flex-shrink-0">
                    <User size={16} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900">User images</p>
                    <p className="text-xs text-gray-500">Show team member avatars</p>
                  </div>
                </div>
                <div className="flex-shrink-0">
                  <ToggleSwitch
                    value={showUserAvatars}
                    onToggle={onToggleUserAvatars}
                    activeColor="bg-indigo-500"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="flex h-8 w-8 items-center justify-center rounded-md flex-shrink-0 bg-purple-50 text-purple-600">
                  <Table size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Project table view</p>
                  <p className="text-xs text-gray-500">View projects as a table</p>
                </div>
              </div>
              <div className="flex-shrink-0">
                <ToggleSwitch
                  value={projectViewMode === 'table'}
                  onToggle={onToggleProjectViewMode}
                  activeColor="bg-purple-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="flex h-8 w-8 items-center justify-center rounded-md flex-shrink-0 bg-teal-50 text-teal-600">
                  <Activity size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Task tracker</p>
                  <p className="text-xs text-gray-500">Show progress timeline in task modal</p>
                </div>
              </div>
              <div className="flex-shrink-0">
                <ToggleSwitch
                  value={showTaskTracker}
                  onToggle={onToggleTaskTracker}
                  activeColor="bg-teal-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="flex h-8 w-8 items-center justify-center rounded-md flex-shrink-0 bg-orange-50 text-orange-600">
                  <Hash size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Stage tags</p>
                  <p className="text-xs text-gray-500">Show stage numbers in task tracker</p>
                </div>
              </div>
              <div className="flex-shrink-0">
                <ToggleSwitch
                  value={showStageTags}
                  onToggle={onToggleStageTags}
                  activeColor="bg-orange-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="flex h-8 w-8 items-center justify-center rounded-md flex-shrink-0 bg-purple-50 text-purple-600">
                  <Users size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Non-team member tags</p>
                  <p className="text-xs text-gray-500">Show labels for external assignments</p>
                </div>
              </div>
              <div className="flex-shrink-0">
                <ToggleSwitch
                  value={showNonTeamMemberTag}
                  onToggle={onToggleNonTeamMemberTag}
                  activeColor="bg-purple-500"
                />
              </div>
            </div>
            </div>
          </div>
        </div>
      )}
      
      <style>{`
        .menu-scrollable {
          scrollbar-width: none;
        }
        .menu-scrollable::-webkit-scrollbar {
          width: 0;
          height: 0;
        }
        .toggle-panel-scrollable::-webkit-scrollbar {
          width: 6px;
        }
        .toggle-panel-scrollable::-webkit-scrollbar-track {
          background: #f1f5f9;
          border-radius: 3px;
        }
        .toggle-panel-scrollable::-webkit-scrollbar-thumb {
          background: #cbd5e1;
          border-radius: 3px;
        }
        .toggle-panel-scrollable::-webkit-scrollbar-thumb:hover {
          background: #94a3b8;
        }
      `}</style>
    </div>
  )
}

