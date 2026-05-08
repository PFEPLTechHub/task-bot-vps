import React, { useState, useEffect } from 'react'
import { Header } from './components/Header'
import { EmployeeView } from './components/EmployeeView'
import { StatusView } from './components/StatusView'
import { ProjectView } from './components/ProjectView'
import { PriorityView } from './components/PriorityView'
import { NotesView } from './components/NotesView'
import { TaskModal } from './components/TaskModal'
import { NoteModal } from './components/NoteModal'
import { ToastContainer } from './components/ToastContainer'
import { SettingsMenu } from './components/SettingsMenu'
import { ProjectManagement } from './components/ProjectManagement'
import { TaskTrackerPage } from './components/TaskTrackerPage'
import { UserManagement } from './components/UserManagement'
import { BulkTaskCreation } from './components/BulkTaskCreation'
import { AdminPage } from './components/AdminPage'
import { ProfilePage } from './components/ProfilePage'
import { CompletedTasksDashboard } from './components/CompletedTasksDashboard'
import { RecentActivity } from './components/RecentActivity'
import { TaskApprovals } from './components/TaskApprovals'
import { EmployeeTaskSubmissions } from './components/EmployeeTaskSubmissions'
import DayUpdateModal from './components/DayUpdateModal'
import { MaintenancePage } from './components/MaintenancePage'
import { MaintenanceControl } from './components/MaintenanceControl'
import { WarningBanner } from './components/WarningBanner'
import Calendar from './components/Calendar'
import { UserGuide } from './components/UserGuide'
import { useToast } from './hooks/useToast'
import { fetchTasks, fetchNotes, fetchTeam, fetchProjects, fetchTaskById, distributeTask, getUserProfile, getMaintenanceStatus, searchTasks } from './services/api'
import { TaskSearchBar } from './components/TaskSearchBar'
import { arrayMove } from '@dnd-kit/sortable'

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'overdue', label: 'Overdue' }
]

const VIEW_OPTIONS = [
  { value: 'employee', label: 'Employee View' },
  { value: 'status', label: 'Status View' },
  { value: 'project', label: 'Project View' }
]

const TAB_OPTIONS = [
  { value: 'reports', label: 'Reports' },
  { value: 'notes', label: 'Notes' }
]

const DISPLAY_PREFS_KEY = 'taskbot_display_prefs_v1'
const FILTER_PREFS_KEY = 'taskbot_filter_prefs_v1'

function App() {
  // Check if accessing the special maintenance control page
  if (window.location.pathname === '/maintence12121') {
    return <MaintenanceControl />
  }

  const [activeTab, setActiveTab] = useState('reports')
  const [view, setView] = useState('employee')
  const [status, setStatus] = useState('all')
  const [memberFilter, setMemberFilter] = useState(true) // Filter for team member tasks
  const [globalFilter, setGlobalFilter] = useState(true) // Filter for global/external tasks
  const [filterPrefsLoaded, setFilterPrefsLoaded] = useState(false)
  const [tasks, setTasks] = useState([])
  const [noPersonCount, setNoPersonCount] = useState(0)
  const [team, setTeam] = useState([])
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearching, setIsSearching] = useState(false)
  const [searchMeta, setSearchMeta] = useState({
    total: 0,
    returned: 0,
    hasMore: false,
    offset: 0,
    limit: 100
  })
  const [searchError, setSearchError] = useState(null)
  const [editing, setEditing] = useState(null)
  const [canAutomate, setCanAutomate] = useState(false)
  const [canEditTasks, setCanEditTasks] = useState(false)
  
  // Maintenance mode state
  const [maintenanceMode, setMaintenanceMode] = useState(null)
  const [maintenanceMessage, setMaintenanceMessage] = useState('')
  const [bypassMaintenance, setBypassMaintenance] = useState(false)
  const [isWarning, setIsWarning] = useState(false)
  const [scheduledStart, setScheduledStart] = useState(null)
  
  // Notes state
  const [notes, setNotes] = useState([])
  const [notesLoading, setNotesLoading] = useState(false)
  const [editingNote, setEditingNote] = useState(null)
  
  // Settings and Management state
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [currentPage, setCurrentPage] = useState('main') // 'main', 'projects', 'users', 'bulk_create', 'guide'
  const [canManageUsers, setCanManageUsers] = useState(false)
  const [canManageProjects, setCanManageProjects] = useState(false)
  const [canViewAdmin, setCanViewAdmin] = useState(false)
  
  // Debug: Log when canViewAdmin changes
  useEffect(() => {
    console.log('[App] canViewAdmin state changed to:', canViewAdmin)
  }, [canViewAdmin])
  const [showTaskNumbers, setShowTaskNumbers] = useState(true) // Task numbering toggle
  const [showPriorityColors, setShowPriorityColors] = useState(false)
  const [showImageTags, setShowImageTags] = useState(true)
  const [showUserAvatars, setShowUserAvatars] = useState(true) // User avatar toggle (managers only)
  const [projectViewMode, setProjectViewMode] = useState('cards') // 'cards' or 'table'
  const [showTaskTracker, setShowTaskTracker] = useState(true) // Task tracker toggle
  const [showStageTags, setShowStageTags] = useState(true) // Stage tags toggle
  const [showNonTeamMemberTag, setShowNonTeamMemberTag] = useState(true) // Non-team member tag toggle
  const [displayPrefsLoaded, setDisplayPrefsLoaded] = useState(false)
  
  // Load filter preferences from localStorage
  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const raw = window.localStorage.getItem(FILTER_PREFS_KEY)
      if (raw) {
        const prefs = JSON.parse(raw)
        if (prefs && typeof prefs === 'object') {
          if (typeof prefs.memberFilter === 'boolean') {
            setMemberFilter(prefs.memberFilter)
          }
          if (typeof prefs.globalFilter === 'boolean') {
            setGlobalFilter(prefs.globalFilter)
          }
        }
      }
    } catch (err) {
      console.warn('Failed to load filter preferences', err)
    } finally {
      setFilterPrefsLoaded(true)
    }
  }, [])
  
  // Save filter preferences to localStorage
  useEffect(() => {
    if (!filterPrefsLoaded) return
    if (typeof window === 'undefined') return
    try {
      const prefs = {
        memberFilter,
        globalFilter
      }
      window.localStorage.setItem(FILTER_PREFS_KEY, JSON.stringify(prefs))
    } catch (err) {
      console.warn('Failed to save filter preferences', err)
    }
  }, [memberFilter, globalFilter, filterPrefsLoaded])
  
  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const raw = window.localStorage.getItem(DISPLAY_PREFS_KEY)
      if (raw) {
        const prefs = JSON.parse(raw)
        if (prefs && typeof prefs === 'object') {
          if (typeof prefs.showTaskNumbers === 'boolean') {
            setShowTaskNumbers(prefs.showTaskNumbers)
          }
          if (typeof prefs.showPriorityColors === 'boolean') {
            setShowPriorityColors(prefs.showPriorityColors)
          }
          if (typeof prefs.showImageTags === 'boolean') {
            setShowImageTags(prefs.showImageTags)
          }
          if (typeof prefs.showUserAvatars === 'boolean') {
            setShowUserAvatars(prefs.showUserAvatars)
          }
          if (typeof prefs.projectViewMode === 'string') {
            setProjectViewMode(prefs.projectViewMode)
          }
          if (typeof prefs.showTaskTracker === 'boolean') {
            setShowTaskTracker(prefs.showTaskTracker)
          }
          if (typeof prefs.showStageTags === 'boolean') {
            setShowStageTags(prefs.showStageTags)
          }
          if (typeof prefs.showNonTeamMemberTag === 'boolean') {
            setShowNonTeamMemberTag(prefs.showNonTeamMemberTag)
          }
        }
      }
    } catch (err) {
      console.warn('Failed to load display preferences', err)
    } finally {
      setDisplayPrefsLoaded(true)
    }
  }, [])

  useEffect(() => {
    if (!displayPrefsLoaded) return
    if (typeof window === 'undefined') return
    try {
      const prefs = {
        showTaskNumbers,
        showPriorityColors,
        showImageTags,
        showUserAvatars,
        projectViewMode,
        showTaskTracker,
        showStageTags,
        showNonTeamMemberTag
      }
      window.localStorage.setItem(DISPLAY_PREFS_KEY, JSON.stringify(prefs))
    } catch (err) {
      console.warn('Failed to save display preferences', err)
    }
  }, [showTaskNumbers, showPriorityColors, showImageTags, showUserAvatars, projectViewMode, showTaskTracker, showStageTags, showNonTeamMemberTag, displayPrefsLoaded])
  const [canBulkCreate, setCanBulkCreate] = useState(false)
  const [selectedEmployee, setSelectedEmployee] = useState('all')
  const [canApproveCreatedTasks, setCanApproveCreatedTasks] = useState(false)
  const [currentUserId, setCurrentUserId] = useState(null)
  const [currentUserRole, setCurrentUserRole] = useState(null)
  const [userProfile, setUserProfile] = useState(null)

  const getShowExternalApprovalsButton = () => {
    if (!currentUserRole) return false
    const role = typeof currentUserRole === 'string' ? currentUserRole.toLowerCase() : currentUserRole
    return role === 3 || role === 'employee'
  }

  const getShowEmployeeSubmissionsButton = () => {
    if (!currentUserRole) return false
    const role = typeof currentUserRole === 'string' ? currentUserRole.toLowerCase() : currentUserRole
    return role === 3 || role === 'employee'
  }

  const getDisplayTeam = () => {
    // For 'cc' view, build team from tasks
    if (view === 'cc') {
      const map = new Map()

      tasks.forEach(task => {
        if (!task || task.employee_id === null || task.employee_id === undefined) {
          return
        }

        if (!map.has(task.employee_id)) {
          const name = (task.employee_name || task.employee_username || `Employee ${task.employee_id}`).trim()
          const role = task.employee_role || task.employeeRole || task.assignee_role || 'external'
          map.set(task.employee_id, {
            id: task.employee_id,
            name,
            role,
            username: task.employee_username,
            profile_image: task.employee_profile_image || null
          })
        }
      })

      return Array.from(map.values())
    }

    // For unified scope, use team from API (includes both team and non-team members)
    return team
  }

  const displayTeam = getDisplayTeam()
  const showExternalApprovalsButton = getShowExternalApprovalsButton()
  const showEmployeeSubmissionsButton = getShowEmployeeSubmissionsButton()

  // Note: Filtering is now done at the card level in EmployeeView, not at task level
  // This allows team member cards to show all their tasks (including external ones)
  // while only hiding non-team member cards when Global filter is off
  const getFilteredTasks = (taskList) => {
    // Don't filter tasks here - let EmployeeView handle card-level filtering
    return taskList
  }

  // Search handler
  const handleSearch = (query) => {
    setSearchQuery(query)
    // Reset search metadata when query changes
    setSearchMeta({
      total: 0,
      returned: 0,
      hasMore: false,
      offset: 0,
      limit: 100
    })
    setSearchError(null)
    // loadData will be triggered by useEffect when searchQuery changes
  }
  
  // Load more search results
  const handleLoadMore = async () => {
    if (isSearching || loading || !searchMeta.hasMore) return
    
    const token = getAuthToken()
    if (!token) return
    
    setIsSearching(true)
    setLoading(true)
    
    try {
      const effectiveScope = view === 'cc' ? 'cc' : 'unified'
      const nextOffset = searchMeta.offset + searchMeta.limit
      
      const searchData = await searchTasks(token, {
        q: searchQuery.trim(),
        status: status,
        scope: effectiveScope,
        limit: searchMeta.limit,
        offset: nextOffset
      })
      
      const tasksArray = Array.isArray(searchData.tasks) ? searchData.tasks : []
      const cleanedTasks = cleanTasksDescriptions(tasksArray)
      
      // Append new tasks
      setTasks(prevTasks => [...prevTasks, ...cleanedTasks])
      
      // Update search metadata
      setSearchMeta(prev => ({
        total: searchData.total || prev.total,
        returned: prev.returned + cleanedTasks.length,
        hasMore: searchData.hasMore || false,
        offset: nextOffset,
        limit: searchData.limit || prev.limit
      }))
      
      setLoading(false)
      setIsSearching(false)
    } catch (err) {
      console.error('Failed to load more tasks:', err)
      showToast('error', 'Load More Failed', err.message || 'Failed to load more results. Please try again.')
      setLoading(false)
      setIsSearching(false)
    }
  }

  // Helper function to get token from sessionStorage or URL (fallback for compatibility)
  const getAuthToken = () => {
    return sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
  }

  // Utility function to clean task descriptions by removing internal tags
  const cleanTaskDescription = (description) => {
    if (!description || typeof description !== 'string') return description
    // Remove [TaskManager:ID Stage:ID Task] tag from end of description
    return description.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/g, '').trim() || description
  }

  // Helper to extract stage number from task description before cleaning
  const extractStageNumberFromDescription = (description) => {
    if (!description || typeof description !== 'string') return null
    const match = description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
    if (!match) return null
    
    const taskManagerId = parseInt(match[1], 10)
    const stageId = parseInt(match[2], 10)
    
    try {
      // Get stages for this task manager from localStorage
      const key = `task_manager_${taskManagerId}_stages`
      const stored = localStorage.getItem(key)
      if (!stored) return null
      
      const stages = JSON.parse(stored)
      if (!Array.isArray(stages) || stages.length === 0) return null
      
      // Find the stage with this ID
      const stage = stages.find(s => s.id === stageId)
      if (!stage) return null
      
      // Sort stages by order and find the stage number (1-indexed)
      const sortedStages = [...stages].sort((a, b) => (a.order || 0) - (b.order || 0))
      const stageIndex = sortedStages.findIndex(s => s.id === stageId)
      
      // Return stage number (1, 2, 3...) based on order
      return stageIndex >= 0 ? stageIndex + 1 : null
    } catch (error) {
      console.error('Error extracting stage number:', error)
      return null
    }
  }

  // Clean task descriptions in a tasks array
  const cleanTasksDescriptions = (tasksArray) => {
    if (!Array.isArray(tasksArray)) return tasksArray
    return tasksArray.map(task => {
      // Preserve existing hasTaskTrackerTag flag if it exists (for cached tasks)
      // Otherwise, check if task has TaskManager tag before cleaning
      const hasTaskTrackerTag = task.hasTaskTrackerTag !== undefined 
        ? task.hasTaskTrackerTag 
        : (task.description && /\[TaskManager:\d+\s+Stage:\d+\s+Task\]/.test(task.description))
      
      // Preserve existing stage_number if it exists, otherwise extract it
      const stageNumber = task.stage_number !== null && task.stage_number !== undefined
        ? task.stage_number
        : extractStageNumberFromDescription(task.description)
      
      return {
        ...task,
        description: cleanTaskDescription(task.description),
        stage_number: stageNumber, // Store stage number for use in EmployeeView
        hasTaskTrackerTag: hasTaskTrackerTag // Store flag to indicate TaskManager task
      }
    })
  }

  // Check maintenance mode on app load
  useEffect(() => {
    const checkMaintenanceMode = async () => {
      try {
        const status = await getMaintenanceStatus()
        setMaintenanceMode(status.is_enabled)
        setMaintenanceMessage(status.message)
        setIsWarning(status.is_warning)
        setScheduledStart(status.scheduled_start)
        
        // Auto-save before maintenance kicks in (when warning is active and less than 1 minute left)
        if (status.is_warning && status.scheduled_start) {
          const timeLeft = new Date(status.scheduled_start).getTime() - new Date().getTime()
          if (timeLeft > 0 && timeLeft < 60000) { // Less than 1 minute
            // Save any unsaved work to localStorage
            try {
              localStorage.setItem('taskbot_emergency_save', JSON.stringify({
                timestamp: new Date().toISOString(),
                editing: editing,
                message: 'Work saved before maintenance'
              }))
            } catch (e) {
              console.error('Failed to auto-save:', e)
            }
          }
        }
      } catch (error) {
        console.error('Error checking maintenance mode:', error)
        // If we can't check, assume not in maintenance mode
        setMaintenanceMode(false)
      }
    }
    
    checkMaintenanceMode()
    
    // Poll maintenance status every 5 seconds for real-time updates
    const interval = setInterval(checkMaintenanceMode, 5000)
    return () => clearInterval(interval)
  }, [editing])

  // URL-based routing functions
  const getCurrentPageFromURL = () => {
    const url = new URL(window.location.href)
    const page = url.searchParams.get('page')
    return page || 'main'
  }

  const updateURL = (page) => {
    const url = new URL(window.location.href)
    if (page === 'main') {
      url.searchParams.delete('page')
    } else {
      url.searchParams.set('page', page)
    }
    window.history.replaceState({}, '', url.toString())
  }

  const navigateToPage = (page) => {
    setCurrentPage(page)
    updateURL(page)
  }
  const openExternalApprovals = () => {
    setCurrentPage('task_approvals')
    updateURL('task_approvals')
  }

  const openEmployeeSubmissions = () => {
    setCurrentPage('employee_submissions')
    updateURL('employee_submissions')
  }
  
  // Cache state to avoid unnecessary API calls
  const [dataCache, setDataCache] = useState({
    tasks: {},
    notes: null,
    team: null,
    projects: null
  })
  // Marks that cached lists may be stale after a mutation
  const [dataDirty, setDataDirty] = useState(false)
  const [initialLoad, setInitialLoad] = useState(true)

  const { toasts, showToast, removeToast } = useToast()
  const [showDayUpdate, setShowDayUpdate] = useState(false)

  // Initialize token from URL and store in sessionStorage
  useEffect(() => {
    const url = new URL(window.location.href)
    const tokenFromUrl = url.searchParams.get('token')
    
    // If token in URL, store it in sessionStorage and clean URL
    if (tokenFromUrl) {
      sessionStorage.setItem('auth_token', tokenFromUrl)
      // Clean URL by removing token parameter
      const cleanUrl = new URL(window.location.href)
      cleanUrl.searchParams.delete('token')

      const search = cleanUrl.searchParams.toString()
      const hash = cleanUrl.hash || ''
      let sanitizedPath = cleanUrl.pathname.replace(/^\/+/,'/')
      if (!sanitizedPath) sanitizedPath = '/'
      if (!sanitizedPath.startsWith('/')) sanitizedPath = `/${sanitizedPath}`
      const finalUrl = `${sanitizedPath}${search ? `?${search}` : ''}${hash}`

      try {
        window.history.replaceState({}, document.title, finalUrl)
      } catch (err) {
        console.warn('Failed to clean token from URL:', err)
      }
    }
  }, [])

  // Initialize page from URL and handle hash changes
  useEffect(() => {
    // Initialize current page from URL
    const initialPage = getCurrentPageFromURL()
    setCurrentPage(initialPage)

    const applyHash = () => {
      const hash = window.location.hash || ''
      if (hash.toLowerCase() === '#bulk_create') {
        setCurrentPage('bulk_create')
      }
    }
    applyHash()
    window.addEventListener('hashchange', applyHash)
    return () => window.removeEventListener('hashchange', applyHash)
  }, [])

  // Token validation on window focus to prevent stale data display
  useEffect(() => {
    const handleFocus = async () => {
      const token = getAuthToken()
      
      if (!token) return
      
      try {
        // Try to validate token by making a simple API call
        const response = await fetch(`/api/tasks?status=pending&token=${token}`)
        if (response.status === 401) {
          // Token invalid or expired - clear all data
          showToast('error', 'Session Expired', 'Your session has expired or is invalid. Please get a new link from Telegram.')
          setTasks([])
          setTeam([])
          setProjects([])
          setNotes([])
          setDataCache({ tasks: {}, notes: null, team: null, projects: null })
        }
      } catch (err) {
        console.error('Token validation error:', err)
      }
    }

    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [showToast])

  // Handle view changes - reset status for priority view if needed
  useEffect(() => {
    if (view === 'priority') {
      // PriorityView only supports: all, overdue, pending, in_progress
      // Reset to 'all' if status is not supported (e.g., completed, pending_approval)
      const validStatuses = ['all', 'overdue', 'pending', 'in_progress']
      if (!validStatuses.includes(status)) {
        setStatus('all') // Default to all for priority view
      }
    }
  }, [view, status, setStatus])

  useEffect(() => {
    const token = getAuthToken()
    
    const loadData = async () => {
      if (activeTab === 'reports') {
        // Determine the actual scope to fetch: if view is 'cc', use 'cc' scope, otherwise use 'unified'
        const effectiveScope = view === 'cc' ? 'cc' : 'unified'
        
        // Check if we're searching
        const hasSearchQuery = searchQuery && searchQuery.trim().length >= 2
        
        if (hasSearchQuery) {
          // Use search endpoint
          setIsSearching(true)
          setLoading(true)
          setSearchError(null)
          
          // Always start from offset 0 for new searches (offset is only used for "Load More")
          const currentOffset = 0
          
          try {
            const searchData = await searchTasks(token, {
              q: searchQuery.trim(),
              status: status,
              scope: effectiveScope,
              limit: 100,
              offset: currentOffset
            })
            
            // Validate that searchData.tasks is an array
            const tasksArray = Array.isArray(searchData.tasks) ? searchData.tasks : []
            if (!Array.isArray(searchData.tasks)) {
              console.error('⚠️ Search API returned non-array tasks:', searchData.tasks)
            }
            
            // Clean task descriptions (remove internal tags)
            const cleanedTasks = cleanTasksDescriptions(tasksArray)
            
            // Update search metadata
            setSearchMeta({
              total: searchData.total || 0,
              returned: searchData.returned || cleanedTasks.length,
              hasMore: searchData.hasMore || false,
              offset: searchData.offset || 0,
              limit: searchData.limit || 100
            })
            
            // If loading more, append to existing tasks; otherwise replace
            if (currentOffset > 0) {
              setTasks(prevTasks => [...prevTasks, ...cleanedTasks])
            } else {
              setTasks(cleanedTasks)
            }
            
            setLoading(false)
            setIsSearching(false)
          } catch (err) {
            console.error('Failed to search tasks:', err)
            setSearchError(err.message || 'Search failed')
            
            // Handle token expiration
            if (err.message === 'UNAUTHORIZED') {
              showToast('error', 'Session Expired', 'Your session has expired or is invalid. Please get a new link from Telegram.')
              setTasks([])
              setLoading(false)
              setIsSearching(false)
              setSearchError(null)
              return
            }
            
            // Show user-friendly error message
            const errorMessage = err.message || 'Failed to search tasks. Please try again.'
            showToast('error', 'Search Failed', errorMessage)
            setLoading(false)
            setIsSearching(false)
            
            // Clear tasks on error (unless it's a network error and we have cached results)
            if (!err.message.includes('network') && !err.message.includes('fetch')) {
              setTasks([])
            }
          }
          return
        }
        
        // Reset search metadata when not searching
        if (!hasSearchQuery) {
          setSearchMeta({
            total: 0,
            returned: 0,
            hasMore: false,
            offset: 0,
            limit: 100
          })
          setSearchError(null)
        }
        
        // Not searching - use regular endpoint
        setIsSearching(false)
        
        // Check cache first
        const cacheKey = `tasks_${effectiveScope}_${status}`
        if (dataCache.tasks[cacheKey] && !initialLoad && !dataDirty) {
          console.log('Using cached tasks data for status:', status)
          const cachedData = dataCache.tasks[cacheKey]
          // Ensure cached tasks is an array
          const cachedTasks = Array.isArray(cachedData.tasks) ? cachedData.tasks : []
          if (!Array.isArray(cachedData.tasks)) {
            console.error('⚠️ Cached tasks is not an array:', cachedData.tasks)
          }
          // Clean task descriptions (remove internal tags)
          const cleanedCachedTasks = cleanTasksDescriptions(cachedTasks)
          setTasks(cleanedCachedTasks)
          setNoPersonCount((cachedData.meta && cachedData.meta.noPersonCount) || 0)
          setCanAutomate(cachedData.meta && cachedData.meta.canAutomate === true)
          setCanEditTasks(cachedData.meta && cachedData.meta.canEditTasks === true)
          setLoading(false)
          return
        }

        setLoading(true)
        try {
          let data
          if (view === 'priority' || view === 'cc') {
            // For priority and CC views, fetch tasks based on effective scope
            console.log(`${view === 'cc' ? 'CC' : 'Priority'} view - fetching tasks for status:`, status)
            data = await fetchTasks(status, token, effectiveScope)
            console.log('Tasks data received:', data)
          } else {
            data = await fetchTasks(status, token, effectiveScope)
            console.log('Tasks data received:', data)
          }
          
          // Validate that data.tasks is an array
          const tasksArray = Array.isArray(data.tasks) ? data.tasks : []
          if (!Array.isArray(data.tasks)) {
            console.error('⚠️ API returned non-array tasks:', data.tasks)
          }
          
          // Clean task descriptions (remove internal tags)
          const cleanedTasks = cleanTasksDescriptions(tasksArray)
          
          // Cache the data (with cleaned descriptions)
          setDataCache(prev => ({
            ...prev,
            tasks: {
              ...prev.tasks,
              [cacheKey]: { ...data, tasks: cleanedTasks }
            }
          }))
          
          setTasks(cleanedTasks)
          setNoPersonCount((data.meta && data.meta.noPersonCount) || 0)
          setCanAutomate(data.meta && data.meta.canAutomate === true)
          setCanEditTasks(data.meta && data.meta.canEditTasks === true)
          setCanManageUsers(data.meta && data.meta.canManageUsers === true)
          setCanManageProjects(data.meta && data.meta.canManageProjects === true)
          setCanBulkCreate(data.meta && data.meta.canEditTasks === true)
          setCurrentUserRole(data.meta && data.meta.userRole)
          setCanApproveCreatedTasks(data.meta && data.meta.canApproveCreatedTasks === true)
          setCurrentUserId(data.meta && typeof data.meta.currentUserId === 'number' ? data.meta.currentUserId : null)
          setLoading(false)
          setDataDirty(false)
        } catch (err) {
          console.error('Failed to fetch tasks:', err)
          
          // Handle token expiration
          if (err.message === 'UNAUTHORIZED') {
            showToast('error', 'Session Expired', 'Your session has expired or is invalid. Please get a new link from Telegram.')
            setTasks([])
            setDataCache({ tasks: {}, notes: null, team: null, projects: null })
            setLoading(false)
            return
          }
          
          showToast('error', 'Loading Failed', 'Failed to load tasks. Please refresh the page.')
          setLoading(false)
        }
      } else if (activeTab === 'notes') {
        // Check cache first
        if (dataCache.notes && !initialLoad) {
          console.log('Using cached notes data')
          setNotes(dataCache.notes)
          setNotesLoading(false)
          return
        }

        setNotesLoading(true)
        try {
          const notesData = await fetchNotes(token)
          
          // Cache the data
          setDataCache(prev => ({
            ...prev,
            notes: notesData
          }))
          
          setNotes(notesData)
          setNotesLoading(false)
        } catch (err) {
          console.error('Failed to fetch notes:', err)
          
          // Handle token expiration
          if (err.message === 'UNAUTHORIZED') {
            showToast('error', 'Session Expired', 'Your session has expired or is invalid. Please get a new link from Telegram.')
            setNotes([])
            setDataCache({ tasks: {}, notes: null, team: null, projects: null })
            setNotesLoading(false)
            return
          }
          
          showToast('error', 'Loading Failed', 'Failed to load notes. Please refresh the page.')
          setNotesLoading(false)
        }
      }
    }

    loadData()
    setInitialLoad(false)
  }, [activeTab, status, view, showToast, initialLoad, dataDirty, searchQuery])

  useEffect(() => {
    const loadTeamAndProjects = async () => {
      const token = getAuthToken()
      
      // Check cache first
      if (dataCache.team && dataCache.projects) {
        console.log('Using cached team and projects data')
        setTeam(dataCache.team)
        setProjects(dataCache.projects)
        return
      }
      
      console.log('Loading team and projects with token:', token)
      
      try {
        const [teamData, projectsData] = await Promise.all([
          fetchTeam(token),
          fetchProjects(token)
        ])
        console.log('Team data received:', teamData)
        console.log('Projects data received:', projectsData)
        
        // Cache the data
        setDataCache(prev => ({
          ...prev,
          team: teamData,
          projects: projectsData
        }))
        
        setTeam(teamData)
        setProjects(projectsData)
      } catch (err) {
        console.error('Failed to load team/projects:', err)
        
        // Handle token expiration
        if (err.message === 'UNAUTHORIZED') {
          showToast('error', 'Session Expired', 'Your session has expired or is invalid. Please get a new link from Telegram.')
          setTeam([])
          setProjects([])
          setDataCache({ tasks: {}, notes: null, team: null, projects: null })
          return
        }
        
        showToast('error', 'Loading Failed', 'Failed to load team data. Please check your authentication.')
      }
    }

    loadTeamAndProjects()
  }, [dataCache.team, dataCache.projects, showToast])

  // Periodic refresh of team data to get updated profile images (every 2 minutes)
  useEffect(() => {
    const refreshTeamData = async () => {
      const token = getAuthToken()
      if (!token) return
      
      try {
        const [teamData, projectsData] = await Promise.all([
          fetchTeam(token),
          fetchProjects(token)
        ])
        
        console.log('Auto-refreshed team data for profile images')
        
        // Update cache silently (no loading state or toast)
        setDataCache(prev => ({
          ...prev,
          team: teamData,
          projects: projectsData
        }))
        
        setTeam(teamData)
        setProjects(projectsData)
      } catch (err) {
        console.error('Failed to auto-refresh team data:', err)
        // Silently fail - don't show error to user
      }
    }
    
    // Refresh every 2 minutes (120000ms)
    const interval = setInterval(refreshTeamData, 120000)
    
    return () => clearInterval(interval)
  }, [showToast])

  const onItemClick = async (task) => {
    if (canEditTasks) {
      try {
        // Fetch fresh task data from database
        const token = getAuthToken()
        const freshTask = await fetchTaskById(task.id, token)
        setEditing(freshTask)
      } catch (error) {
        console.error('Failed to fetch fresh task data:', error)
        
        // Handle token expiration
        if (error.message === 'UNAUTHORIZED') {
          showToast('error', 'Session Expired', 'Your session has expired or is invalid. Please get a new link from Telegram.')
          setDataCache({ tasks: {}, notes: null, team: null, projects: null })
          return
        }
        
        // Fallback to using the task from the list
        setEditing(task)
        showToast('warning', 'Warning', 'Using cached data. Some fields might not be up to date.')
      }
    } else {
      // For employees, show a toast message explaining they can only complete tasks
      showToast('info', 'View Only', 'You can only complete tasks. Contact your manager to edit task details.')
    }
  }

  const onAutomate = async () => {
    const token = getAuthToken()
    
    if (!window.confirm('This will automatically assign all unassigned tasks to available employees. Continue?')) return
    
    try {
      const res = await fetch('/api/automate-tasks', { 
        method: 'POST', 
        headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify({ token }) 
      })
      const data = await res.json()
      if (!res.ok) {
        showToast('error', 'Automation Failed', data.error || 'Automation failed')
        if (data.details) {
          console.log('Automation details:', data.details)
        }
        return
      }
      
      // Show success message
      showToast('success', 'Tasks Automated', data.message || 'Tasks automated successfully!')
      
      // Refresh the task list
      setLoading(true)
      const effectiveScope = view === 'cc' ? 'cc' : 'unified'
      const updatedData = await fetchTasks(status, token, effectiveScope)
      setTasks(cleanTasksDescriptions(updatedData.tasks || []))
      setNoPersonCount((updatedData.meta && updatedData.meta.noPersonCount) || 0)
      setDataDirty(true)
      
      // Update automation availability
      const hasNoPersonTasks = (updatedData.meta && updatedData.meta.noPersonCount) > 0
      setCanAutomate(updatedData.meta && updatedData.meta.canAutomate === true)
      
      // Set edit permissions
      setCanEditTasks(updatedData.meta && updatedData.meta.canEditTasks === true)
      setCanApproveCreatedTasks(updatedData.meta && updatedData.meta.canApproveCreatedTasks === true)
      setCurrentUserId(updatedData.meta && typeof updatedData.meta.currentUserId === 'number' ? updatedData.meta.currentUserId : currentUserId)
      setLoading(false)
    } catch (e) {
      // Handle token expiration
      if (e.message === 'UNAUTHORIZED') {
        showToast('error', 'Session Expired', 'Your session has expired. Please get a new link from Telegram.')
        setTasks([])
        setDataCache({ tasks: {}, notes: null, team: null, projects: null })
        setLoading(false)
        return
      }
      
      showToast('error', 'Automation Failed', 'Automation failed: ' + e.message)
    }
  }

  const onRefresh = async () => {
    const token = getAuthToken()
    const effectiveScope = view === 'cc' ? 'cc' : 'unified'
    
    setLoading(true)
    try {
      // Clear team cache to fetch fresh data (including updated profile images)
      setDataCache(prev => ({
        ...prev,
        team: null,
        projects: null
      }))
      
      const [data, teamData, projectsData] = await Promise.all([
        fetchTasks(status, token, effectiveScope),
        fetchTeam(token),
        fetchProjects(token)
      ])
      
          // Update cache
          const cacheKey = `tasks_${effectiveScope}_${status}`
      setDataCache(prev => ({
        ...prev,
        tasks: {
          ...prev.tasks,
          [cacheKey]: data
        },
        team: teamData,
        projects: projectsData
      }))
      
      setTasks(cleanTasksDescriptions(data.tasks || []))
      setTeam(teamData)
      setProjects(projectsData)
      setNoPersonCount((data.meta && data.meta.noPersonCount) || 0)
      setCanAutomate(data.meta && data.meta.canAutomate === true)
      setCanEditTasks(data.meta && data.meta.canEditTasks === true)
      setCanBulkCreate(data.meta && data.meta.canEditTasks === true)
      setCurrentUserRole(data.meta && data.meta.userRole)
      setCanApproveCreatedTasks(data.meta && data.meta.canApproveCreatedTasks === true)
      setCurrentUserId(data.meta && typeof data.meta.currentUserId === 'number' ? data.meta.currentUserId : currentUserId)
      
      showToast('success', 'Refreshed', 'All data updated successfully!')
    } catch (e) {
      // Handle token expiration
      if (e.message === 'UNAUTHORIZED') {
        showToast('error', 'Session Expired', 'Your session has expired. Please get a new link from Telegram.')
        setTasks([])
        setDataCache({ tasks: {}, notes: null, team: null, projects: null })
        setLoading(false)
        return
      }
      
      showToast('error', 'Refresh Failed', 'Failed to refresh data: ' + e.message)
    } finally {
      setLoading(false)
    }
  }

  const onDropAssign = async (taskId, targetId) => {
    const token = getAuthToken()
    const effectiveScope = view === 'cc' ? 'cc' : 'unified'
    
    // Check if this is a priority update (targetId is a priority level)
    if (['none', 'low', 'medium', 'high'].includes(targetId)) {
      const currentTask = tasks.find(t => t.id === taskId)
      if (!currentTask) return
      
      // Update UI optimistically
      setTasks(prevTasks => 
        prevTasks.map(task => 
          task.id === taskId 
            ? { ...task, priority: targetId === 'none' ? null : targetId.charAt(0).toUpperCase() + targetId.slice(1) }
            : task
        )
      )
      
      try {
        await fetch(`/api/tasks/${taskId}`, { 
          method: 'POST', 
          headers: { 'Content-Type': 'application/json' }, 
          body: JSON.stringify({ priority: targetId === 'none' ? null : targetId.charAt(0).toUpperCase() + targetId.slice(1), token }) 
        })
        
        showToast('success', 'Priority Updated', `Task priority set to ${targetId === 'none' ? 'None' : targetId.charAt(0).toUpperCase() + targetId.slice(1)}.`)
        
        // Update cache with the new priority using callback to get current state
        const cacheKey = `tasks_${effectiveScope}_${status}`
        setDataCache(prev => ({
          ...prev,
          tasks: {
            ...prev.tasks,
            [cacheKey]: { 
              tasks: prev.tasks[cacheKey]?.tasks?.map(task => 
                task.id === taskId 
                  ? { ...task, priority: targetId === 'none' ? null : targetId.charAt(0).toUpperCase() + targetId.slice(1) }
                  : task
              ) || [], 
              meta: prev.tasks[cacheKey]?.meta 
            }
          }
        }))
        // Don't set dataDirty for priority updates to prevent refresh
      } catch (e) {
        // On error, revert the optimistic update
        setTasks(prevTasks => 
          prevTasks.map(task => 
            task.id === taskId 
              ? { ...task, priority: currentTask.priority }
              : task
          )
        )
        showToast('error', 'Update Failed', 'Failed to update task priority: ' + e.message)
      }
      return
    }
    
    // Original employee assignment logic
    const currentTask = tasks.find(t => t.id === taskId)
    const isReorder = currentTask && currentTask.employee_id === parseInt(targetId, 10)
    
    // For cross-person assignment, update UI optimistically to prevent flickering
    if (!isReorder && currentTask) {
      // Immediately update the task's employee_id in the UI
      setTasks(prevTasks => 
        prevTasks.map(task => 
          task.id === taskId 
            ? { ...task, employee_id: parseInt(targetId, 10) }
            : task
        )
      )
    }
    
    try {
      await fetch(`/api/tasks/${taskId}/assign`, { 
        method: 'POST', 
        headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify({ to_employee_id: parseInt(targetId, 10), token }) 
      })
      
      // Show notification only for actual assignments, not reordering
      if (!isReorder) {
        showToast('success', 'Task Assigned', 'Task has been successfully assigned.')
      }
      
      // Update cache with current state (no need to refetch)
      const cacheKey = `tasks_${effectiveScope}_${status}`
      setDataCache(prev => ({
        ...prev,
        tasks: {
          ...prev.tasks,
          [cacheKey]: { tasks, meta: prev.tasks[cacheKey]?.meta }
        }
      }))
      setDataDirty(true)
    } catch (e) {
      // On error, revert the optimistic update
      if (!isReorder && currentTask) {
        setTasks(prevTasks => 
          prevTasks.map(task => 
            task.id === taskId 
              ? { ...task, employee_id: currentTask.employee_id }
              : task
          )
        )
      }
      showToast('error', 'Operation Failed', 'Failed to update task: ' + e.message)
    }
  }

  const onReorderTasks = async (employeeId, taskIds) => {
    const token = getAuthToken()
    const effectiveScope = view === 'cc' ? 'cc' : 'unified'
    
    // Store original order for potential rollback
    const originalTasks = [...tasks]
    
    // Update UI optimistically - reorder tasks immediately
    let reorderedTasks = []
    setTasks(prevTasks => {
      const employeeTasks = prevTasks.filter(t => t.employee_id === employeeId)
      const otherTasks = prevTasks.filter(t => t.employee_id !== employeeId)
      
      // Create new order based on taskIds
      const reorderedEmployeeTasks = taskIds.map(id => 
        employeeTasks.find(t => t.id === parseInt(id, 10))
      ).filter(Boolean)
      
      reorderedTasks = [...otherTasks, ...reorderedEmployeeTasks]
      return reorderedTasks
    })
    
    try {
      await fetch('/api/tasks/reorder', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskIds, employeeId, token })
      })
      
      // Update cache with the new order (no need to refetch)
      const cacheKey = `tasks_${effectiveScope}_${status}`
      setDataCache(prev => ({
        ...prev,
        tasks: {
          ...prev.tasks,
          [cacheKey]: { tasks: reorderedTasks, meta: prev.tasks[cacheKey]?.meta }
        }
      }))
      setDataDirty(true)
    } catch (e) {
      // On error, revert to original order
      setTasks(originalTasks)
      showToast('error', 'Reorder Failed', 'Failed to reorder tasks: ' + e.message)
    }
  }

  const onReorderPriorityTasks = async (activeId, overId, priorityCard) => {
    // For priority view, reordering within the same priority level
    // This is just a visual reordering - no backend call needed
    // The order within the same priority doesn't affect functionality
    
    // Update the tasks state to reflect the new order
    setTasks(prevTasks => {
      const priorityTasks = prevTasks.filter(task => {
        const taskPriority = (task.priority || 'none').toLowerCase()
        return taskPriority === priorityCard
      })
      
      const otherTasks = prevTasks.filter(task => {
        const taskPriority = (task.priority || 'none').toLowerCase()
        return taskPriority !== priorityCard
      })
      
      // Find the active and over task indices
      const activeIndex = priorityTasks.findIndex(t => t.id === activeId)
      const overIndex = priorityTasks.findIndex(t => t.id === overId)
      
      if (activeIndex !== -1 && overIndex !== -1 && activeIndex !== overIndex) {
        // Reorder the tasks within the same priority level
        const reorderedTasks = arrayMove(priorityTasks, activeIndex, overIndex)
        return [...otherTasks, ...reorderedTasks]
      }
      
      return prevTasks
    })
  }

  let content = null
  
  if (activeTab === 'notes') {
    if (notesLoading) {
      content = <div className="tv-loading">Loading notes...</div>
    } else {
      content = (
        <NotesView 
          notes={notes.notes || notes} 
          onNoteClick={setEditingNote}
          onDeleteNote={async (noteId) => {
            try {
              const token = getAuthToken()
              const res = await fetch(`/api/notes/${noteId}`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token })
              })
              if (!res.ok) throw new Error('Failed to delete note')
              showToast('success', 'Note Deleted', 'Note has been deleted successfully.')
              // Refresh notes
              const notesData = await fetchNotes(token)
              setNotes(notesData)
            } catch (e) {
              showToast('error', 'Delete Failed', e.message || 'Failed to delete note')
            }
          }}
          onTogglePin={async (noteId) => {
            try {
              const token = getAuthToken()
              const res = await fetch(`/api/notes/${noteId}/toggle-pin`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token })
              })
              if (!res.ok) {
                const errorData = await res.json().catch(() => ({}))
                throw new Error(errorData.error || 'Failed to toggle pin status')
              }
              showToast('success', 'Pin Updated', 'Note pin status updated.')
              // Refresh notes
              const notesData = await fetchNotes(token)
              setNotes(notesData)
            } catch (e) {
              showToast('error', 'Update Failed', e.message || 'Failed to toggle pin status')
            }
          }}
          onCreateNote={() => setEditingNote({})}
          canCreate={!!(notes.meta && notes.meta.canCreate)}
          readOnly={!(notes.meta && notes.meta.canManage)}
        />
      )
    }
  } else {
    if (loading) {
      content = <div className="tv-loading">Loading...</div>
    } else if (view === 'employee') {
      const filteredTasks = getFilteredTasks(tasks)
      content = (
        <EmployeeView 
          tasks={filteredTasks} 
          onItemClick={onItemClick} 
          team={displayTeam} 
          onDropAssign={onDropAssign}
          showTaskNumbers={showTaskNumbers}
          showPriorityColors={showPriorityColors}
          showImageTags={showImageTags}
          showUserAvatars={showUserAvatars}
          showStageTags={showStageTags}
          onReorderTasks={onReorderTasks}
          currentUserId={currentUserId}
          showNonTeamMemberTag={showNonTeamMemberTag}
          memberFilter={memberFilter}
          globalFilter={globalFilter}
          searchQuery={searchQuery}
          status={status}
        />
      )
    } else if (view === 'status') {
      const filteredTasks = getFilteredTasks(tasks)
      content = <StatusView tasks={filteredTasks} onItemClick={onItemClick} showImageTags={showImageTags} searchQuery={searchQuery} />
    } else if (view === 'priority') {
      // Ensure tasks is always an array before passing to PriorityView
      const safeTasks = Array.isArray(tasks) ? tasks : []
      let filteredTasks = getFilteredTasks(safeTasks)
      
      // When status is "all", exclude completed and pending_approval tasks from PriorityView
      // PriorityView should only show overdue, pending, and in_progress tasks
      if (status === 'all') {
        filteredTasks = filteredTasks.filter(task => 
          task.status !== 'completed' && task.status !== 'pending_approval'
        )
      }
      
      content = (
        <PriorityView 
          key={`priority-${status}-${selectedEmployee}-unified`}
          tasks={filteredTasks} 
          onItemClick={onItemClick} 
          team={displayTeam} 
          onDropAssign={onDropAssign}
          showTaskNumbers={showTaskNumbers}
          showPriorityColors={showPriorityColors}
          showImageTags={showImageTags}
          onReorderTasks={onReorderPriorityTasks}
          selectedEmployee={selectedEmployee}
          setSelectedEmployee={setSelectedEmployee}
        />
      )
    } else {
      const filteredTasks = getFilteredTasks(tasks)
      content = <ProjectView tasks={filteredTasks} onItemClick={onItemClick} projects={projects} showPriorityColors={showPriorityColors} showImageTags={showImageTags} view={view} searchQuery={searchQuery} />
    }
  }

  // Probe admin access once
  useEffect(() => {
    const check = async () => {
      console.log('[Admin Check] Starting admin access check...')
      try {
        const token = getAuthToken()
        if (!token) {
          console.log('[Admin Check] No token found')
          setCanViewAdmin(false)
          return
        }
        
        console.log('[Admin Check] Checking backend API...')
        // First check backend API
        const res = await fetch(`/api/admin/overview?token=${encodeURIComponent(token)}`)
        console.log('[Admin Check] Backend API response status:', res.status, 'ok:', res.ok)
        if (res.ok) {
          console.log('[Admin Check] Backend API granted access - setting canViewAdmin to true')
          setCanViewAdmin(true)
          return
        }
        
        console.log('[Admin Check] Backend API denied access, checking Telegram ID from profile...')
        // If backend check fails, also check Telegram ID from profile
        try {
          const data = await getUserProfile(token)
          console.log('[Admin Check] Profile data loaded:', data)
          console.log('[Admin Check] Profile object:', data?.profile)
          if (data?.profile) {
            const allowedAdminIds = [6420716855, 7159557860]
            const telegramId = data.profile.telegram_id
            console.log('[Admin Check] User telegram_id:', telegramId, 'Type:', typeof telegramId)
            console.log('[Admin Check] Allowed admin IDs:', allowedAdminIds)
            console.log('[Admin Check] Number(telegramId):', Number(telegramId))
            console.log('[Admin Check] Includes Number(telegramId):', allowedAdminIds.includes(Number(telegramId)))
            console.log('[Admin Check] Includes telegramId:', allowedAdminIds.includes(telegramId))
            // Handle both number and string types
            if (telegramId && (allowedAdminIds.includes(Number(telegramId)) || allowedAdminIds.includes(telegramId))) {
              console.log('[Admin Check] Telegram ID matches allowed admin IDs - setting canViewAdmin to true')
              setCanViewAdmin(true)
              return
            } else {
              console.log('[Admin Check] Telegram ID does NOT match allowed admin IDs')
            }
          } else {
            console.log('[Admin Check] No profile data found in response')
          }
        } catch (profileErr) {
          console.log('[Admin Check] Failed to load profile for admin check:', profileErr)
        }
        
        console.log('[Admin Check] Setting canViewAdmin to false')
        setCanViewAdmin(false)
      } catch (err) {
        console.log('[Admin Check] Admin access check failed:', err)
        setCanViewAdmin(false)
      }
    }
    check()
  }, [])

  // Also check admin access based on Telegram ID when userProfile is loaded (as backup)
  useEffect(() => {
    console.log('[Admin Check Backup] userProfile changed:', userProfile)
    if (!userProfile) {
      console.log('[Admin Check Backup] No userProfile yet')
      return
    }
    
    const allowedAdminIds = [6420716855, 7159557860]
    const telegramId = userProfile.telegram_id
    console.log('[Admin Check Backup] User telegram_id:', telegramId, 'Type:', typeof telegramId)
    console.log('[Admin Check Backup] Allowed admin IDs:', allowedAdminIds)
    console.log('[Admin Check Backup] Number(telegramId):', Number(telegramId))
    console.log('[Admin Check Backup] Includes Number(telegramId):', allowedAdminIds.includes(Number(telegramId)))
    console.log('[Admin Check Backup] Includes telegramId:', allowedAdminIds.includes(telegramId))
    // Handle both number and string types
    if (telegramId && (allowedAdminIds.includes(Number(telegramId)) || allowedAdminIds.includes(telegramId))) {
      console.log('[Admin Check Backup] Telegram ID matches - setting canViewAdmin to true')
      setCanViewAdmin(true)
    } else {
      console.log('[Admin Check Backup] Telegram ID does NOT match')
    }
  }, [userProfile])

  // Load user profile for Settings menu avatar
  useEffect(() => {
    const loadUserProfile = async () => {
      try {
        const token = getAuthToken()
        if (!token) return
        
        const data = await getUserProfile(token)
        if (data?.profile) {
          setUserProfile(data.profile)
        }
      } catch (err) {
        // Silently fail - profile is optional for settings menu
        console.log('Could not load user profile for settings menu')
      }
    }
    
    loadUserProfile()
  }, [])

  // Reload profile and team data when returning from profile page (to show updates)
  useEffect(() => {
    if (currentPage === 'main') {
      const loadUserProfile = async () => {
        try {
          const token = getAuthToken()
          if (!token) return
          
          const data = await getUserProfile(token)
          if (data?.profile) {
            setUserProfile(data.profile)
          }
        } catch (err) {
          // Silently fail
        }
      }
      
      // Clear team cache to force refresh of profile images
      setDataCache(prev => ({
        ...prev,
        team: null,
        projects: null
      }))
      
      loadUserProfile()
    }
  }, [currentPage])

  // Render different pages based on currentPage state
  if (currentPage === 'projects') {
    return (
      <div className="min-h-screen bg-gray-50">
        <ProjectManagement
          onBack={() => navigateToPage('main')}
          token={getAuthToken()}
          showToast={showToast}
          viewMode={projectViewMode}
          onViewModeChange={setProjectViewMode}
        />
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    )
  }

  if (currentPage === 'users') {
    return (
      <div className="min-h-screen bg-gray-50">
        <UserManagement
          onBack={() => navigateToPage('main')}
          token={getAuthToken()}
          showToast={showToast}
          currentUserRole={currentUserRole}
        />
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    )
  }

  if (currentPage === 'dashboard') {
    return (
      <div className="min-h-screen bg-gray-50">
        <CompletedTasksDashboard
          onBack={() => navigateToPage('main')}
          token={getAuthToken()}
          showToast={showToast}
          team={team}
        />
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    )
  }

  if (currentPage === 'bulk_create') {
    return (
      <div className="min-h-screen bg-gray-50">
        <BulkTaskCreation
          onBack={() => {
            navigateToPage('main')
            // Refresh tasks after returning from bulk creation (with small delay to ensure page transition)
            setTimeout(() => {
              onRefresh()
            }, 100)
          }}
          token={getAuthToken()}
          showToast={showToast}
          team={team}
          projects={projects}
          currentUserRole={currentUserRole}
          currentUserId={currentUserId}
          onDirty={() => setDataDirty(true)}
        />
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    )
  }

  if (currentPage === 'recent_activity') {
    return (
      <div className="min-h-screen bg-gray-50">
        <RecentActivity
          onBack={() => navigateToPage('main')}
          token={getAuthToken()}
          showToast={showToast}
        />
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    )
  }

  if (currentPage === 'admin') {
    return (
      <div className="min-h-screen bg-gray-50">
        <AdminPage
          onBack={() => navigateToPage('main')}
          token={getAuthToken()}
          showToast={showToast}
        />
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    )
  }

  if (currentPage === 'profile') {
    return (
      <div className="min-h-screen bg-gray-50">
        <ProfilePage
          onBack={() => navigateToPage('main')}
          token={getAuthToken()}
          showToast={showToast}
        />
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    )
  }

  if (currentPage === 'task_approvals') {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="mb-6">
            <button
              onClick={() => navigateToPage('main')}
              className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              Back to Main
            </button>
          </div>
          <TaskApprovals
            token={getAuthToken()}
            showToast={showToast}
            team={team}
            projects={projects}
            currentUserRole={currentUserRole}
          />
        </div>
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    )
  }

  if (currentPage === 'task_tracker') {
    return (
      <div className="min-h-screen bg-gray-50">
        <TaskTrackerPage
          onBack={() => navigateToPage('main')}
          token={getAuthToken()}
          showToast={showToast}
          currentUserRole={currentUserRole}
          currentUserId={currentUserId}
        />
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    )
  }

  if (currentPage === 'employee_submissions') {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="mb-6">
            <button
              onClick={() => navigateToPage('main')}
              className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              Back to Main
            </button>
          </div>
          <EmployeeTaskSubmissions
            token={getAuthToken()}
            showToast={showToast}
            team={team}
            projects={projects}
            currentUserRole={currentUserRole}
          />
        </div>
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </div>
    )
  }

  if (currentPage === 'calendar') {
    return (
      <Calendar
        token={getAuthToken()}
        showToast={showToast}
        onBack={() => navigateToPage('main')}
        currentUserRole={currentUserRole}
        currentUserId={currentUserId}
      />
    )
  }

  if (currentPage === 'guide') {
    return (
      <div className="min-h-screen bg-gray-50">
        <UserGuide
          onBack={() => navigateToPage('main')}
          currentUserRole={currentUserRole}
        />
      </div>
    )
  }

  // Show maintenance page if maintenance mode is enabled (unless bypassed by specific admins)
  if (maintenanceMode && !bypassMaintenance) {
    // Only specific admin IDs can bypass maintenance mode
    const allowedAdminIds = [1344633224, 7159557860]
    const canBypass = userProfile && allowedAdminIds.includes(userProfile.telegram_id)
    
    return (
      <MaintenancePage 
        message={maintenanceMessage}
        showBypass={canBypass}
        onBypass={() => setBypassMaintenance(true)}
      />
    )
  }

  // Main page render
  return (
    <div className="tv-container">
      {/* Warning Banner - Shows when maintenance is scheduled */}
      {isWarning && scheduledStart && !bypassMaintenance && (
        <WarningBanner 
          scheduledStart={scheduledStart}
          onDismiss={() => {/* Banner will reappear on refresh */}}
        />
      )}
      
      <Header 
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        view={view}
        setView={setView}
        status={status}
        setStatus={setStatus}
        onAutomate={onAutomate}
        disabled={!canAutomate || noPersonCount === 0}
        onRefresh={onRefresh}
        onSettingsClick={() => setSettingsOpen(true)}
        showSettings={canManageUsers || canManageProjects}
        onBulkCreate={() => navigateToPage('bulk_create')}
        canBulkCreate={canBulkCreate}
        showAutomate={canAutomate}
        team={displayTeam}
        selectedEmployee={selectedEmployee}
        setSelectedEmployee={setSelectedEmployee}
        onOpenDayUpdate={() => setShowDayUpdate(true)}
        showDayUpdate={currentUserRole === 'employee' || currentUserRole === 'EMPLOYEE' || currentUserRole === 3}
        showExternalApprovalsButton={showExternalApprovalsButton}
        onOpenExternalApprovals={openExternalApprovals}
        showEmployeeSubmissionsButton={showEmployeeSubmissionsButton}
        onOpenEmployeeSubmissions={openEmployeeSubmissions}
        userProfile={userProfile}
        onNavigateToProfile={() => navigateToPage('profile')}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        onNavigateToTaskTracker={() => navigateToPage('task_tracker')}
        onNavigateToCalendar={() => navigateToPage('calendar')}
        memberFilter={memberFilter}
        setMemberFilter={setMemberFilter}
        globalFilter={globalFilter}
        setGlobalFilter={setGlobalFilter}
        tasks={tasks}
        searchQuery={searchQuery}
        onSearch={handleSearch}
        onNavigateToRecentActivity={() => navigateToPage('recent_activity')}
        onNavigateToApprovals={() => navigateToPage('task_approvals')}
        onNavigateToProjects={() => navigateToPage('projects')}
        onNavigateToUsers={() => navigateToPage('users')}
        onNavigateToDashboard={() => navigateToPage('dashboard')}
        canManageProjects={canManageProjects}
        canManageUsers={canManageUsers}
        canViewAdmin={canViewAdmin}
        onNavigateToAdmin={() => navigateToPage('admin')}
        onNavigateToGuide={() => navigateToPage('guide')}
        showTaskNumbers={showTaskNumbers}
        onToggleTaskNumbers={() => setShowTaskNumbers(!showTaskNumbers)}
        showPriorityColors={showPriorityColors}
        onTogglePriorityColors={() => setShowPriorityColors(!showPriorityColors)}
        showImageTags={showImageTags}
        onToggleImageTags={() => setShowImageTags(!showImageTags)}
        showUserAvatars={showUserAvatars}
        onToggleUserAvatars={() => setShowUserAvatars(!showUserAvatars)}
        projectViewMode={projectViewMode}
        onToggleProjectViewMode={() => setProjectViewMode(projectViewMode === 'cards' ? 'table' : 'cards')}
        showTaskTracker={showTaskTracker}
        onToggleTaskTracker={() => setShowTaskTracker(!showTaskTracker)}
        showStageTags={showStageTags}
        onToggleStageTags={() => setShowStageTags(!showStageTags)}
        showNonTeamMemberTag={showNonTeamMemberTag}
        onToggleNonTeamMemberTag={() => setShowNonTeamMemberTag(!showNonTeamMemberTag)}
        isManager={canManageUsers || canManageProjects}
      />
      
      {/* Search Results Info - Only show on main page, reports tab */}
      {currentPage === 'main' && activeTab === 'reports' && (
        <div className="bg-white px-6 py-2">
          {isSearching && searchQuery.trim().length >= 2 && (
            <div className="mt-3 space-y-2">
              {/* Loading Indicator */}
              {loading && (
                <div className="flex items-center justify-center gap-2 text-sm text-gray-600">
                  <svg className="animate-spin h-4 w-4 text-blue-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  <span>Searching...</span>
                </div>
              )}
              
              {/* Results Count */}
              {!loading && tasks.length > 0 && (
                <div className="text-sm text-gray-600 text-center">
                  Found {searchMeta.total > 0 ? searchMeta.total : tasks.length} task{searchMeta.total !== 1 ? 's' : ''}
                  {searchMeta.total > tasks.length && (
                    <span className="text-gray-500">
                      {' '}(showing {tasks.length} of {searchMeta.total})
                    </span>
                  )}
                </div>
              )}
              
              {/* No Results */}
              {!loading && tasks.length === 0 && !searchError && (
                <div className="text-sm text-gray-500 text-center">
                  No tasks match your search "{searchQuery}"
                </div>
              )}
              
              {/* Error Message */}
              {searchError && (
                <div className="text-sm text-red-600 text-center bg-red-50 border border-red-200 rounded px-3 py-2">
                  <strong>Error:</strong> {searchError}
                  <button
                    onClick={async () => {
                      setSearchError(null)
                      // Retry search by triggering the search again
                      const token = getAuthToken()
                      if (!token) return
                      
                      setIsSearching(true)
                      setLoading(true)
                      
                      try {
                        const effectiveScope = view === 'cc' ? 'cc' : 'unified'
                        const searchData = await searchTasks(token, {
                          q: searchQuery.trim(),
                          status: status,
                          scope: effectiveScope,
                          limit: 100,
                          offset: 0
                        })
                        
                        const tasksArray = Array.isArray(searchData.tasks) ? searchData.tasks : []
                        const cleanedTasks = cleanTasksDescriptions(tasksArray)
                        
                        setSearchMeta({
                          total: searchData.total || 0,
                          returned: searchData.returned || cleanedTasks.length,
                          hasMore: searchData.hasMore || false,
                          offset: searchData.offset || 0,
                          limit: searchData.limit || 100
                        })
                        
                        setTasks(cleanedTasks)
                        setLoading(false)
                        setIsSearching(false)
                      } catch (err) {
                        setSearchError(err.message || 'Search failed')
                        setLoading(false)
                        setIsSearching(false)
                      }
                    }}
                    className="ml-2 text-red-700 underline hover:text-red-900"
                  >
                    Retry
                  </button>
                </div>
              )}
              
              {/* Load More Button */}
              {!loading && searchMeta.hasMore && tasks.length > 0 && (
                <div className="flex justify-center mt-3">
                  <button
                    onClick={handleLoadMore}
                    disabled={isSearching}
                    className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
                  >
                    {isSearching ? (
                      <>
                        <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Loading...
                      </>
                    ) : (
                      `Load More (${searchMeta.total - tasks.length} remaining)`
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      
      {content}
      {showDayUpdate && (
        <DayUpdateModal
          open={showDayUpdate}
          onClose={() => setShowDayUpdate(false)}
          token={getAuthToken()}
          currentUser={null}
          toast={{ success: (m)=>showToast('success','Success',m), error: (m)=>showToast('error','Error',m) }}
        />
      )}
      {editing !== null && (() => {
        // Determine if user is only CC'd (not assignee or creator) - should be read-only
        const isOnlyCCd = editing && currentUserId && (
          // User is CC'd
          editing.ccUsers?.some(cc => cc.user_id === currentUserId || cc.id === currentUserId) &&
          // User is NOT the assignee
          editing.employee_id !== currentUserId &&
          // User is NOT the creator
          editing.assigned_by !== currentUserId &&
          editing.creator_user_id !== currentUserId
        )
        
        return (
          <TaskModal 
            task={editing}
            team={team}
            projects={projects}
            tasks={tasks}
            currentUserRole={currentUserRole}
            token={getAuthToken()}
            showToast={showToast}
            showImageTags={showImageTags}
            showTaskTracker={showTaskTracker}
            readOnly={isOnlyCCd}
            onNavigateToTaskTracker={() => navigateToPage('task_tracker')}
            onClose={() => setEditing(null)}
          onDelete={async (taskId) => {
            try {
              const token = getAuthToken()
              
              const res = await fetch(`/api/tasks/${taskId}`, { 
                method: 'DELETE', 
                headers: { 'Content-Type': 'application/json' }, 
                body: JSON.stringify({ token }) 
              })
              const data = await res.json().catch(() => ({}))
              if (!res.ok) throw new Error(data.error || 'Failed to delete task')
              
              showToast('success', 'Task Deleted', 'Task has been deleted successfully.')
              
              // Close the modal and refresh the task list
              setEditing(null)
              setLoading(true)
              const effectiveScope = view === 'cc' ? 'cc' : 'unified'
              const updatedData = await fetchTasks(status, token, effectiveScope)
              setTasks(cleanTasksDescriptions(updatedData.tasks || []))
              setCanEditTasks(updatedData.meta && updatedData.meta.canEditTasks === true)
              setCanApproveCreatedTasks(updatedData.meta && updatedData.meta.canApproveCreatedTasks === true)
              setCurrentUserId(updatedData.meta && typeof updatedData.meta.currentUserId === 'number' ? updatedData.meta.currentUserId : currentUserId)
              setLoading(false)
            } catch (e) {
              showToast('error', 'Delete Failed', e.message || 'Failed to delete task')
            }
          }}
          onSave={async (fields) => {
            try {
              const token = getAuthToken()
              
              // Check if this is a distribute task operation
              if (fields.distribute_task && fields.distribute_to && fields.distribute_to.length > 0) {
                // Distribute task to multiple employees
                const data = await distributeTask({
                  description: fields.description,
                  due_date: fields.due_date,
                  priority: fields.priority,
                  project_id: fields.project_id,
                  status: fields.status,
                  cc_user_ids: fields.cc_user_ids,
                  distribute_to: fields.distribute_to,
                  imageFile: fields.imageFile,
                  imageRemoved: fields.imageRemoved
                }, token)
                
                showToast('success', 'Tasks Distributed', `Task has been distributed to ${fields.distribute_to.length} employee${fields.distribute_to.length !== 1 ? 's' : ''}.`)
                
                setEditing(null)
              } else {
                // Normal task update
                const res = await fetch(`/api/tasks/${editing.id}`, { 
                  method: 'POST', 
                  headers: { 'Content-Type': 'application/json' }, 
                  body: JSON.stringify({ ...fields, token }) 
                })
                const data = await res.json().catch(() => ({}))
                if (!res.ok) throw new Error(data.error || 'Failed to save')
                
                // Update CC if provided
                if (fields.cc_user_ids !== undefined) {
                  const ccRes = await fetch(`/api/tasks/${editing.id}/cc`, { 
                    method: 'POST', 
                    headers: { 'Content-Type': 'application/json' }, 
                    body: JSON.stringify({ cc_user_ids: fields.cc_user_ids, token }) 
                  })
                  const ccData = await ccRes.json().catch(() => ({}))
                  if (!ccRes.ok) {
                    console.warn('Failed to update CC:', ccData.error)
                  }
                }
                
                showToast('success', 'Task Updated', 'Task has been updated successfully.')
                
                // Find and update the editing task with fresh data
                const effectiveScope = view === 'cc' ? 'cc' : 'unified'
                const updatedTask = (await fetchTasks(status, token, effectiveScope)).tasks.find(t => t.id === editing.id)
                if (updatedTask) {
                  setEditing(updatedTask)
                } else {
                  setEditing(null)
                }
              }
              
              // Refresh task list to get updated data
              setLoading(true)
              const effectiveScope = view === 'cc' ? 'cc' : 'unified'
              const updatedData = await fetchTasks(status, token, effectiveScope)
              setTasks(cleanTasksDescriptions(updatedData.tasks || []))
              setCanEditTasks(updatedData.meta && updatedData.meta.canEditTasks === true)
              setCanApproveCreatedTasks(updatedData.meta && updatedData.meta.canApproveCreatedTasks === true)
              setLoading(false)
            } catch (e) {
              showToast('error', 'Update Failed', e.message || 'Failed to update task')
            }
          }}
        />
        )
      })()}
      {editingNote !== null && (
        <NoteModal 
          note={editingNote}
          onClose={() => setEditingNote(null)}
          onSave={async (fields) => {
            try {
              const token = getAuthToken()
              
              // Check if we're editing (editingNote has an id) or creating (editingNote is empty object)
              const isEditing = editingNote && editingNote.id
              const endpoint = isEditing ? `/api/notes/${editingNote.id}` : '/api/notes'
              const method = isEditing ? 'PUT' : 'POST'
              
              const res = await fetch(endpoint, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...fields, token })
              })
              
              const data = await res.json().catch(() => ({}))
              if (!res.ok) throw new Error(data.error || 'Failed to save note')
              
              showToast('success', 'Note Saved', isEditing ? 'Note updated successfully.' : 'Note created successfully.')
              setEditingNote(null)
              
              // Refresh notes
              const notesData = await fetchNotes(token)
              setNotes(notesData)
            } catch (e) {
              showToast('error', 'Save Failed', e.message || 'Failed to save note')
            }
          }}
        />
      )}
      <SettingsMenu
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onNavigate={(page) => navigateToPage(page)}
        canManageUsers={canManageUsers}
        canManageProjects={canManageProjects}
        canViewAdmin={canViewAdmin}
        showTaskNumbers={showTaskNumbers}
        onToggleTaskNumbers={() => setShowTaskNumbers(!showTaskNumbers)}
        showPriorityColors={showPriorityColors}
        onTogglePriorityColors={() => setShowPriorityColors(!showPriorityColors)}
        showImageTags={showImageTags}
        onToggleImageTags={() => setShowImageTags(!showImageTags)}
        showUserAvatars={showUserAvatars}
        onToggleUserAvatars={() => setShowUserAvatars(!showUserAvatars)}
        projectViewMode={projectViewMode}
        onToggleProjectViewMode={() => setProjectViewMode(projectViewMode === 'cards' ? 'table' : 'cards')}
        showTaskTracker={showTaskTracker}
        onToggleTaskTracker={() => setShowTaskTracker(!showTaskTracker)}
        showStageTags={showStageTags}
        onToggleStageTags={() => setShowStageTags(!showStageTags)}
        showNonTeamMemberTag={showNonTeamMemberTag}
        onToggleNonTeamMemberTag={() => setShowNonTeamMemberTag(!showNonTeamMemberTag)}
        canApproveCreatedTasks={canApproveCreatedTasks}
        userProfile={userProfile}
        isManager={canManageProjects || canManageUsers}
      />
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  )
}

export default App
