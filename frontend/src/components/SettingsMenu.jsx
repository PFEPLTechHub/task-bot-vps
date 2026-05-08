import React, { useState, useEffect, useRef } from 'react'
import {
  Settings,
  X,
  Users,
  FolderKanban,
  ChevronRight,
  Hash,
  BarChart3,
  Clock,
  CheckCircle,
  Flag,
  Image as ImageIcon,
  LayoutGrid,
  SlidersHorizontal,
  ChevronDown,
  Table,
  User,
  Activity
} from 'lucide-react'

export function SettingsMenu({
  isOpen,
  onClose,
  onNavigate,
  canManageUsers,
  canManageProjects,
  showTaskNumbers,
  onToggleTaskNumbers,
  canViewAdmin,
  canApproveCreatedTasks,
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
  userProfile,
  isManager
}) {
  if (!isOpen) return null

  const [openSections, setOpenSections] = useState({
    display: false,
    // account: false, // COMMENTED OUT - using header avatar menu instead
    management: false,
    reports: false
  })
  const [showDisplayOptions, setShowDisplayOptions] = useState(false)
  const displayOptionsRef = useRef(null)

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!showDisplayOptions) return
      if (displayOptionsRef.current && !displayOptionsRef.current.contains(event.target)) {
        setShowDisplayOptions(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showDisplayOptions])

  // Account section - COMMENTED OUT (now using Avatar Menu in header instead)
  // Keeping code for reference if needed later
  /*
  const accountItems = [
    {
      id: 'profile',
      icon: User,
      title: 'My Profile',
      description: 'Manage web credentials and profile picture',
      onClick: () => onNavigate('profile'),
      showAvatar: true  // Special flag to show user's actual avatar
    }
  ]
  */

  const managementItems = []

  if (canManageProjects) {
    managementItems.push({
      id: 'projects',
      icon: FolderKanban,
      title: 'Project Management',
      description: 'Create and manage projects',
      onClick: () => onNavigate('projects')
    })
  }

  if (canManageUsers) {
    managementItems.push({
      id: 'users',
      icon: Users,
      title: 'User Management',
      description: 'Manage users, roles, and permissions',
      onClick: () => onNavigate('users')
    })
  }

  if (canViewAdmin) {
    managementItems.push({
      id: 'admin',
      icon: Users,
      title: 'Admin',
      description: 'Managers, employees, and invites',
      onClick: () => onNavigate('admin')
    })
  }

  const reportsItems = []

  if (canManageUsers || canManageProjects) {
    reportsItems.push({
      id: 'dashboard',
      icon: BarChart3,
      title: 'Dashboard',
      description: 'Completed task insights and reports',
      onClick: () => onNavigate('dashboard')
    })

    reportsItems.push({
      id: 'recent_activity',
      icon: Clock,
      title: 'Recent Activity',
      description: 'Latest updates from your workspace',
      onClick: () => onNavigate('recent_activity')
    })
  }

  if (canManageUsers || canManageProjects || canApproveCreatedTasks) {
    reportsItems.push({
      id: 'task_approvals',
      icon: CheckCircle,
      title: 'Task Approvals',
      description: 'Review and approve task completions',
      onClick: () => onNavigate('task_approvals')
    })
  }

  const hasManagement = managementItems.length > 0
  const hasReports = reportsItems.length > 0

  useEffect(() => {
    setOpenSections(prev => ({
      display: prev.display,
      // account: prev.account, // COMMENTED OUT - using header avatar menu instead
      management: hasManagement ? prev.management : false,
      reports: hasReports ? prev.reports : false
    }))
  }, [hasManagement, hasReports])

  const toggleSection = (section) => {
    setOpenSections((prev) => {
      const next = {
        ...prev,
        [section]: !prev[section]
      }

      if (section === 'management' && next.management) {
        next.reports = false
        // next.account = false // COMMENTED OUT
      } else if (section === 'reports' && next.reports) {
        next.management = false
        // next.account = false // COMMENTED OUT
      }
      // COMMENTED OUT - account section removed from settings
      /* else if (section === 'account' && next.account) {
        next.management = false
        next.reports = false
      } */

      return next
    })
  }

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

  const renderLinkItem = (item) => {
    const Icon = item.icon
    
    // Special rendering for profile with user's avatar
    if (item.showAvatar && userProfile) {
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => {
            item.onClick()
            onClose()
          }}
          className="w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-left shadow-sm transition-all hover:border-blue-300 hover:bg-blue-50/80 hover:shadow group"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {/* Show actual profile image or gradient avatar */}
              <div className="h-10 w-10 rounded-full flex-shrink-0 overflow-hidden ring-2 ring-blue-100 group-hover:ring-blue-300 transition-all shadow-sm">
                {userProfile.profile_image ? (
                  <img
                    src={userProfile.profile_image}
                    alt="Profile"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="h-full w-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center">
                    <User size={20} className="text-white" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900">{item.title}</p>
                <p className="text-xs text-gray-500 truncate">{item.description}</p>
                {userProfile.first_name && (
                  <p className="text-xs text-blue-600 font-medium mt-0.5">
                    {userProfile.first_name} {userProfile.last_name || ''}
                  </p>
                )}
              </div>
            </div>
            <ChevronRight size={16} className="text-gray-300 transition group-hover:text-blue-500 flex-shrink-0" />
          </div>
        </button>
      )
    }
    
    // Default rendering for other items
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          item.onClick()
          onClose()
        }}
        className="w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-left shadow-sm transition-all hover:border-blue-300 hover:bg-blue-50/80 hover:shadow group"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Icon size={16} strokeWidth={2} />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-900">{item.title}</p>
              <p className="text-xs text-gray-500">{item.description}</p>
            </div>
          </div>
          <ChevronRight size={16} className="text-gray-300 transition group-hover:text-blue-500" />
        </div>
      </button>
    )
  }

  const displayBadges = [
    showTaskNumbers ? 'Task numbering' : null,
    showPriorityColors ? 'Priority highlights' : null,
    showImageTags ? 'Image badges' : null,
    isManager && showUserAvatars ? 'User images' : null,
    projectViewMode === 'table' ? 'Project table view' : null,
    showTaskTracker ? 'Task tracker' : null,
    showStageTags ? 'Stage tags' : null,
    showNonTeamMemberTag ? 'Non-team member tags' : null
  ].filter(Boolean)

  const DisplayOptionsPopover = () => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-50 text-blue-600">
            <Hash size={16} />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-900">Task numbering</p>
            <p className="text-xs text-gray-500">Show index on task cards</p>
          </div>
        </div>
        <ToggleSwitch
          value={showTaskNumbers}
          onToggle={onToggleTaskNumbers}
          activeColor="bg-blue-600"
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-red-50 text-red-600">
            <Flag size={16} />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-900">Priority highlights</p>
            <p className="text-xs text-gray-500">Color cards by priority</p>
          </div>
        </div>
        <ToggleSwitch
          value={showPriorityColors}
          onToggle={onTogglePriorityColors}
          activeColor="bg-red-500"
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-green-50 text-green-600">
            <ImageIcon size={16} />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-900">Image badges</p>
            <p className="text-xs text-gray-500">Indicate tasks with attachments</p>
          </div>
        </div>
        <ToggleSwitch
          value={showImageTags}
          onToggle={onToggleImageTags}
          activeColor="bg-green-500"
        />
      </div>

      {/* User avatars toggle - Only visible to managers */}
      {isManager && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-indigo-50 text-indigo-600">
              <User size={16} />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-900">User images</p>
              <p className="text-xs text-gray-500">Show team member avatars</p>
            </div>
          </div>
          <ToggleSwitch
            value={showUserAvatars}
            onToggle={onToggleUserAvatars}
            activeColor="bg-indigo-500"
          />
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-purple-50 text-purple-600">
            <Table size={16} />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-900">Project table view</p>
            <p className="text-xs text-gray-500">View projects as a table</p>
          </div>
        </div>
        <ToggleSwitch
          value={projectViewMode === 'table'}
          onToggle={onToggleProjectViewMode}
          activeColor="bg-purple-500"
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-teal-50 text-teal-600">
            <Activity size={16} />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-900">Task tracker</p>
            <p className="text-xs text-gray-500">Show progress timeline in task modal</p>
          </div>
        </div>
        <ToggleSwitch
          value={showTaskTracker}
          onToggle={onToggleTaskTracker}
          activeColor="bg-teal-500"
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-orange-50 text-orange-600">
            <Hash size={16} />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-900">Stage tags</p>
            <p className="text-xs text-gray-500">Show stage numbers in task tracker</p>
          </div>
        </div>
        <ToggleSwitch
          value={showStageTags}
          onToggle={onToggleStageTags}
          activeColor="bg-orange-500"
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-purple-50 text-purple-600">
            <Users size={16} />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-900">Non-team member tags</p>
            <p className="text-xs text-gray-500">Show labels for external assignments</p>
          </div>
        </div>
        <ToggleSwitch
          value={showNonTeamMemberTag}
          onToggle={onToggleNonTeamMemberTag}
          activeColor="bg-purple-500"
        />
      </div>
    </div>
  )

  const AccordionSection = ({ id, title, description, icon: Icon, children, className }) => (
    <div className={`flex flex-col rounded-2xl border border-gray-200 bg-white shadow-sm transition ${className || ''}`}>
      <button
        type="button"
        onClick={() => toggleSection(id)}
        className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gray-100 text-gray-600">
            <Icon size={18} strokeWidth={2} />
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-900">{title}</p>
            <p className="text-xs text-gray-500">{description}</p>
          </div>
        </div>
        <ChevronDown
          size={16}
          className={`text-gray-400 transition-transform ${openSections[id] ? 'rotate-180' : ''}`}
        />
      </button>
      {openSections[id] && (
        <div className="border-t border-gray-100 bg-gray-50/60">
          <div className="p-4">
            {children}
          </div>
        </div>
      )}
    </div>
  )

  return (
    <>
      {/* Backdrop */}
      <div 
        className="fixed inset-0 z-40 bg-black/40 transition-opacity"
        onClick={onClose}
      />
      
      {/* Settings Panel */}
      <div className="fixed right-0 top-0 z-50 h-full w-full max-w-xl overflow-hidden bg-white shadow-2xl">
        <div className="flex h-full flex-col">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-5">
            <div className="flex items-center gap-4 flex-1">
              {/* User Profile Avatar */}
              {userProfile && (
                <div className="h-12 w-12 rounded-full flex-shrink-0 overflow-hidden ring-2 ring-gray-200 shadow-sm">
                  {userProfile.profile_image ? (
                    <img
                      src={userProfile.profile_image}
                      alt="Profile"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center">
                      <User size={24} className="text-white" />
                    </div>
                  )}
                </div>
              )}
              
              <div className="flex flex-col flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <Settings size={20} className="text-gray-500 flex-shrink-0" />
                  <h2 className="text-lg font-semibold text-gray-900 truncate">Workspace Settings</h2>
                </div>
                <p className="mt-1 text-xs text-gray-500 truncate">
                  {userProfile?.first_name 
                    ? `${userProfile.first_name}${userProfile.last_name ? ' ' + userProfile.last_name : ''} • Tune your experience`
                    : 'Tune your experience without leaving the app'
                  }
                </p>
              </div>
            </div>
            
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-200 bg-white p-2 text-gray-500 transition hover:bg-gray-100 flex-shrink-0"
            >
              <X size={16} />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto bg-gray-50">
            <div className="px-6 py-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 items-start">
                {/* COMMENTED OUT - My Account section now in header avatar menu instead */}
                {/* This reduces clutter and provides consistent access for all users including employees */}
                {/*
                <AccordionSection
                  id="account"
                  title="My Account"
                  description="Profile and credentials"
                  icon={User}
                  className="md:col-span-2"
                >
                  <div className="space-y-2">
                    {accountItems.map(renderLinkItem)}
                  </div>
                </AccordionSection>
                */}

                <AccordionSection
                  id="display"
                  title="Display Settings"
                  description="Customize how task cards appear"
                  icon={LayoutGrid}
                  className="md:col-span-2"
                >
                  <div
                    ref={displayOptionsRef}
                    className="relative rounded-2xl border border-gray-200 bg-white shadow-sm"
                  >
                    <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                          <LayoutGrid size={18} />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-gray-900">Display options</h3>
                          <p className="text-xs text-gray-500">Control the visual cues on every task card</p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {displayBadges.length > 0 ? (
                              displayBadges.map((badge) => (
                                <span
                                  key={badge}
                                  className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-600"
                                >
                                  {badge}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs text-gray-400">All visual markers are hidden</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowDisplayOptions((prev) => !prev)}
                        className="inline-flex items-center gap-2 self-start rounded-lg border border-blue-100 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-600 transition hover:bg-blue-100"
                      >
                        <SlidersHorizontal size={14} />
                        Customize
                      </button>
                    </div>

                    {showDisplayOptions && (
                      <div className="absolute right-4 top-full z-50 mt-3 w-80 rounded-xl border border-gray-200 bg-white p-4 shadow-xl">
                        <div className="mb-3 flex items-center justify-between">
                          <p className="text-sm font-semibold text-gray-900">Display options</p>
                          <button
                            type="button"
                            onClick={() => setShowDisplayOptions(false)}
                            className="text-xs text-gray-400 transition hover:text-gray-600"
                          >
                            Close
                          </button>
                        </div>
                        <DisplayOptionsPopover />
                      </div>
                    )}
                  </div>
                </AccordionSection>

                {hasManagement && (
                  <AccordionSection
                    id="management"
                    title="Management"
                    description="Manage people and projects"
                    icon={FolderKanban}
                  >
            <div className="space-y-2">
                      {managementItems.map(renderLinkItem)}
                    </div>
                  </AccordionSection>
                )}

                {hasReports && (
                  <AccordionSection
                    id="reports"
                    title="Reports & Activity"
                    description="Stay on top of team progress"
                    icon={BarChart3}
                  >
                    <div className="space-y-2">
                      {reportsItems.map(renderLinkItem)}
                    </div>
                  </AccordionSection>
                )}
                  </div>
            </div>
          </div>

          {/* Footer */}
          <div className="border-t border-gray-200 bg-white px-6 py-4">
            <p className="text-center text-xs text-gray-400">Task Management System v1.0</p>
          </div>
        </div>
      </div>
    </>
  )
}

