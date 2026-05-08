import React, { useState, useRef, useEffect } from 'react'
import { Settings, CheckCircle, ClipboardCheck, ListTodo, Filter, RefreshCw } from 'lucide-react'
import { AvatarMenu } from './AvatarMenu'
import { TaskSearchBar } from './TaskSearchBar'

const TAB_OPTIONS = [
  { value: 'reports', label: 'Reports' },
  { value: 'notes', label: 'Notes' }
]

const VIEW_OPTIONS = [
  { value: 'employee', label: 'Employee View' },
  { value: 'status', label: 'Status View' },
  { value: 'project', label: 'Project View' },
  { value: 'priority', label: 'Priority View' },
  { value: 'cc', label: 'CC View' }
]

const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'overdue', label: 'Overdue' }
]

// Priority view shows all, overdue, pending, and in_progress statuses
// When "all" is selected, it shows overdue, pending, and in_progress (excludes completed and pending_approval)
const PRIORITY_STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In Progress' }
]

export function Header({ 
  activeTab, 
  setActiveTab, 
  view, 
  setView, 
  status, 
  setStatus, 
  onAutomate, 
  disabled, 
  onRefresh, 
  onSettingsClick, 
  showSettings, 
  onBulkCreate, 
  canBulkCreate, 
  showAutomate, 
  team, 
  selectedEmployee, 
  setSelectedEmployee, 
  onOpenDayUpdate, 
  showDayUpdate, 
  onOpenExternalApprovals, 
  showExternalApprovalsButton, 
  userProfile, 
  onNavigateToProfile, 
  currentUserId, 
  currentUserRole, 
  onOpenEmployeeSubmissions, 
  showEmployeeSubmissionsButton, 
  onNavigateToTaskTracker, 
  memberFilter, 
  setMemberFilter, 
  globalFilter, 
  setGlobalFilter, 
  tasks = [], 
  searchQuery, 
  onSearch,
  onNavigateToRecentActivity,
  onNavigateToApprovals,
  onNavigateToProjects,
  onNavigateToUsers,
  onNavigateToDashboard,
  onNavigateToCalendar,
  canManageProjects,
  canManageUsers,
  canViewAdmin,
  onNavigateToAdmin,
  onNavigateToGuide,
  // Toggle props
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
  isManager
}) {
  const [showFilterMenu, setShowFilterMenu] = useState(false)
  const filterMenuRef = useRef(null)
  const roleLower = typeof currentUserRole === 'string' ? currentUserRole.toLowerCase() : ''
  const isEmployeeUser = currentUserRole === 3 || currentUserRole === '3' || roleLower === 'employee'

  // Close filter menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(event.target)) {
        setShowFilterMenu(false)
      }
    }

    if (showFilterMenu) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [showFilterMenu])

  return (
    <div className="bg-white border-b border-gray-200" style={{ borderTop: 'none' }}>
      <div className="px-6 py-1.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        {/* Title and Tabs on the left */}
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3">
            {/* Avatar Menu - Always visible for all users */}
            <AvatarMenu 
              userProfile={userProfile}
              onNavigateToProfile={onNavigateToProfile}
              className="ml-2"
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              onNavigateToApprovals={onNavigateToApprovals}
              onSettingsClick={onSettingsClick}
              showSettings={showSettings}
              onNavigateToRecentActivity={onNavigateToRecentActivity}
              onAutomate={onAutomate}
              showAutomate={showAutomate}
              disabled={disabled}
              onNavigateToProjects={onNavigateToProjects}
              onNavigateToUsers={onNavigateToUsers}
              onNavigateToDashboard={onNavigateToDashboard}
              canManageProjects={canManageProjects}
              canManageUsers={canManageUsers}
              canViewAdmin={canViewAdmin}
              onNavigateToAdmin={onNavigateToAdmin}
              onNavigateToGuide={onNavigateToGuide}
              showTaskNumbers={showTaskNumbers}
              onToggleTaskNumbers={onToggleTaskNumbers}
              showPriorityColors={showPriorityColors}
              onTogglePriorityColors={onTogglePriorityColors}
              showImageTags={showImageTags}
              onToggleImageTags={onToggleImageTags}
              showUserAvatars={showUserAvatars}
              onToggleUserAvatars={onToggleUserAvatars}
              projectViewMode={projectViewMode}
              onToggleProjectViewMode={onToggleProjectViewMode}
              showTaskTracker={showTaskTracker}
              onToggleTaskTracker={onToggleTaskTracker}
              showStageTags={showStageTags}
              onToggleStageTags={onToggleStageTags}
              showNonTeamMemberTag={showNonTeamMemberTag}
              onToggleNonTeamMemberTag={onToggleNonTeamMemberTag}
              isManager={isManager}
              onNavigateToTaskTracker={onNavigateToTaskTracker}
              onNavigateToCalendar={onNavigateToCalendar}
              showEmployeeSubmissionsButton={showEmployeeSubmissionsButton}
              onOpenEmployeeSubmissions={onOpenEmployeeSubmissions}
              isEmployee={isEmployeeUser}
            />
            
            {/* Refresh Button */}
              <button
              onClick={onRefresh}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors text-gray-600 hover:text-blue-600"
              title="Refresh"
              >
              <RefreshCw size={20} />
              </button>

            {/* Bulk Add Button */}
            {canBulkCreate && (
              <button
                className="btn btn-primary flex items-center gap-1"
                onClick={onBulkCreate}
                title="Create multiple tasks at once"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                
              </button>
            )}
            
            {/* Filter Icon - only show for reports tab */}
            {activeTab === 'reports' && (
              <div className="relative" ref={filterMenuRef}>
                <button
                  onClick={() => setShowFilterMenu(!showFilterMenu)}
                  className={`p-2 rounded-lg transition-colors duration-200 ${
                    showFilterMenu || (memberFilter !== globalFilter)
                      ? 'bg-blue-100 text-blue-600 hover:bg-blue-200'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                  title="Filter tasks"
                >
                  <Filter size={18} />
                </button>
                
                {showFilterMenu && (
                  <div className="absolute left-0 top-full mt-2 w-48 rounded-lg border border-gray-200 bg-white shadow-lg z-50">
                    <div className="p-3">
                      <div className="mb-2 text-xs font-semibold text-gray-700 uppercase tracking-wide">
                        Filter Tasks
                      </div>
                      <div className="space-y-2">
                        <label className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-2 rounded">
                          <input
                            type="checkbox"
                            checked={memberFilter}
                            onChange={(e) => setMemberFilter(e.target.checked)}
                            className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                          />
                          <span className="text-sm text-gray-700">Member</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-2 rounded">
                          <input
                            type="checkbox"
                            checked={globalFilter}
                            onChange={(e) => setGlobalFilter(e.target.checked)}
                            className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                          />
                          <span className="text-sm text-gray-700">Global</span>
                        </label>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {showDayUpdate && (
              <button
                onClick={onOpenDayUpdate}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors text-gray-600 hover:text-blue-600"
                title="Day Update"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3M12 22a10 10 0 110-20 10 10 0 010 20z"/></svg>
              </button>
            )}
            {showEmployeeSubmissionsButton && !isEmployeeUser && (
              <button
                onClick={onOpenEmployeeSubmissions}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors text-gray-600 hover:text-blue-600"
                title="My Task Submissions"
              >
                <ClipboardCheck size={20} />
              </button>
            )}
          </div>
        </div>
        
        {/* Search Bar - only show for reports tab */}
        {activeTab === 'reports' && onSearch && (
          <div className="flex-1 max-w-lg mx-4 min-w-0">
            <TaskSearchBar 
              onSearch={onSearch}
              searchQuery={searchQuery || ''}
              debounceMs={500}
            />
          </div>
        )}
        
        {/* Controls - only show for reports tab, positioned on the right */}
        {activeTab === 'reports' && (
          <div className="flex flex-wrap items-center gap-4">
            {/* External approvals temporarily disabled */}
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium text-gray-700">View:</label>
              <select
                value={view}
                onChange={(e) => setView(e.target.value)}
                className="select text-sm"
              >
                {VIEW_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            
            {/* Employee filter - only show for priority view */}
            {view === 'priority' && team && (() => {
              const isEmployee = currentUserRole === 3 || currentUserRole === 'employee'
              const isManager = currentUserRole === 2 || currentUserRole === 'manager'
              
              // Extract users that the current user has assigned tasks to
              const assignedUserIds = new Set()
              const assignedUsersMap = new Map()
              
              if (Array.isArray(tasks) && currentUserId) {
                tasks.forEach(task => {
                  if (!task || !task.employee_id) return
                  
                  // Check if current user created or assigned this task
                  // Use both creator_user_id and assigned_by for compatibility
                  const isCreator = (task.creator_user_id === currentUserId || task.assigned_by === currentUserId)
                  
                  if (isCreator) {
                    // Add the assignee to our list
                    assignedUserIds.add(task.employee_id)
                    
                    // Store user info if available from task
                    if (!assignedUsersMap.has(task.employee_id)) {
                      // Try to get name from various possible fields
                      let name = null
                      if (task.employee_name) {
                        name = task.employee_name
                      } else if (task.employee_first_name || task.employee_last_name) {
                        const parts = [task.employee_first_name, task.employee_last_name].filter(Boolean)
                        name = parts.join(' ').trim()
                      } else if (task.employee_username) {
                        name = task.employee_username
                      }
                      
                      if (name) {
                        assignedUsersMap.set(task.employee_id, {
                          id: task.employee_id,
                          name: name.trim()
                        })
                      }
                    }
                  }
                })
              }
              
              // Build filtered team list
              let filteredTeam = []
              
              if (isManager) {
                // Manager: Show only their direct employees + themselves + non-team members they've assigned tasks to
                // Filter out other managers from the team list
                const teamMemberIds = new Set()
                
                // Start with filtered team members: only direct employees (not other managers) + themselves
                filteredTeam = team.filter(member => {
                  // Include the current manager themselves
                  if (member.id === currentUserId) {
                    teamMemberIds.add(member.id)
                    return true
                  }
                  
                  // Exclude other managers (role 1 or 2) unless they've been assigned tasks to
                  // Role 1 = MANAGER, Role 2 = TEAM_LEAD (both are managers)
                  const isOtherManager = member.role === 1 || member.role === 2 || 
                                        member.role === 'manager' || member.role === 'MANAGER' ||
                                        member.role === 'team_lead' || member.role === 'TEAM_LEAD'
                  if (isOtherManager) {
                    // Don't include other managers at all - they shouldn't appear in the filter
                    // Even if tasks were assigned to them, managers shouldn't see other managers
                    console.log(`Header - Filtering out manager: ${member.name} (id: ${member.id}, role: ${member.role})`)
                    return false
                  }
                  
                  // Include employees (check if they're under this manager by checking manager_id or role)
                  // For unified scope, team members should be direct employees
                  teamMemberIds.add(member.id)
                  return true
                })
                
                // Add non-team members they've assigned tasks to (but exclude other managers)
                assignedUserIds.forEach(userId => {
                  if (!teamMemberIds.has(userId)) {
                    // First try to get user info from team list (has role info), then from tasks
                    let userInfo = team.find(m => m.id === userId)
                    if (!userInfo) {
                      userInfo = assignedUsersMap.get(userId)
                    }
                    
                    // Only add if it's not another manager
                    if (userInfo) {
                      // Role 1 = MANAGER, Role 2 = TEAM_LEAD (both are managers)
                      // Check role from team list if available, otherwise assume it's an employee
                      const role = userInfo.role !== undefined ? userInfo.role : null
                      const isOtherManager = role === 1 || role === 2 || 
                                              role === 'manager' || role === 'MANAGER' ||
                                              role === 'team_lead' || role === 'TEAM_LEAD'
                      
                      // Exclude other managers - only include employees
                      if (!isOtherManager && !filteredTeam.find(m => m.id === userId)) {
                        filteredTeam.push(userInfo)
                        teamMemberIds.add(userId)
                      }
                    } else {
                      // If user not found in team list and not in tasks, skip (shouldn't happen often)
                      // This means they're not in unified scope team, so probably shouldn't be shown
                    }
                  }
                })
              } else if (isEmployee && currentUserId) {
                // Employee: Show themselves + users they've assigned tasks to
                const self = team.find(m => m.id === currentUserId)
                if (self) {
                  filteredTeam = [self]
                } else {
                  // If self not found in team, create minimal entry
                  filteredTeam = [{
                    id: currentUserId,
                    name: `You`
                  }]
                }
                
                // Add users they've assigned tasks to
                assignedUserIds.forEach(userId => {
                  if (userId !== currentUserId) {
                    // First try to get user info from tasks, then from team list
                    let userInfo = assignedUsersMap.get(userId)
                    if (!userInfo) {
                      userInfo = team.find(m => m.id === userId)
                    }
                    
                    if (userInfo && !filteredTeam.find(m => m.id === userId)) {
                      filteredTeam.push(userInfo)
                    } else if (!userInfo) {
                      // Create minimal entry if user info not available
                      filteredTeam.push({
                        id: userId,
                        name: `User ${userId}`
                      })
                    }
                  }
                })
              } else {
                // Fallback: show all team members
                filteredTeam = team
              }
              
              return (
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-gray-700">Employee:</label>
                <select
                  value={selectedEmployee}
                  onChange={(e) => setSelectedEmployee(e.target.value)}
                  className="select text-sm"
                >
                  <option value="all">All Employees</option>
                    {filteredTeam.map(member => (
                    <option key={member.id} value={member.id}>{member.name}</option>
                  ))}
                </select>
              </div>
              )
            })()}
            
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium text-gray-700">Status:</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="select text-sm"
              >
                {(view === 'priority' ? PRIORITY_STATUS_OPTIONS : STATUS_OPTIONS).map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            
          </div>
        )}
        </div>
      </div>
    </div>
  )
}