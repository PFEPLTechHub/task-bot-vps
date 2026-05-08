import React, { useState, useEffect } from 'react'
import { FolderKanban, Plus, CheckSquare, ArrowRight, Search, X } from 'lucide-react'
import { ToastContainer } from './components/ToastContainer'
import { useToast } from './hooks/useToast'

console.log('DEBUG: SharedView.jsx file is being loaded!')

// No status or view options needed for project view

export function SharedView({ shareToken }) {
  console.log('DEBUG: SharedView component is loading with shareToken:', shareToken)
  alert('DEBUG: SharedView component is loading!')
  
  // Simple test to see if component is working
  if (!shareToken) {
    return <div style={{color: 'red', fontSize: '20px', padding: '20px'}}>ERROR: No shareToken provided!</div>
  }
  
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [permission, setPermission] = useState(null)
  const [ownerName, setOwnerName] = useState('')
  const [error, setError] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchFocused, setIsSearchFocused] = useState(false)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [loginForm, setLoginForm] = useState({ username: '', password: '' })
  const [loginLoading, setLoginLoading] = useState(false)

  const { toasts, showToast, removeToast } = useToast()

  useEffect(() => {
    if (shareToken) {
      loadSharedData()
    }
  }, [shareToken])

  // Periodic check for share type changes (every 10 seconds)
  useEffect(() => {
    if (!shareToken) return

    const interval = setInterval(async () => {
      try {
        const validateResponse = await fetch(`/api/share/validate/${shareToken}`)
        if (validateResponse.ok) {
          const validateData = await validateResponse.json()
          
          // If share type changed to restricted and user is not authenticated, show login
          if (validateData.permission.share_type === 'restricted' && !isAuthenticated) {
            setPermission(validateData.permission)
            setOwnerName(validateData.permission.owner_name)
            setIsAuthenticated(false)
            setProjects([])
            showToast('warning', 'Access Changed', 'This share is now restricted. Please log in to continue.')
          }
        }
      } catch (err) {
        console.error('Error checking share status:', err)
      }
    }, 5000) // Check every 5 seconds

    return () => clearInterval(interval)
  }, [shareToken, isAuthenticated])

  // Check access when user focuses on window (catches immediate changes)
  useEffect(() => {
    const handleFocus = () => {
      if (shareToken) {
        checkAccess()
      }
    }

    const handleMouseMove = () => {
      if (shareToken) {
        checkAccess()
      }
    }

    const handleScroll = () => {
      if (shareToken) {
        checkAccess()
      }
    }

    const handleVisibilityChange = () => {
      if (shareToken && !document.hidden) {
        checkAccess()
      }
    }

    window.addEventListener('focus', handleFocus)
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('scroll', handleScroll)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    
    return () => {
      window.removeEventListener('focus', handleFocus)
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('scroll', handleScroll)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [shareToken])

  const loadSharedData = async () => {
    setLoading(true)
    try {
      // Validate share token and get permission info
      const validateResponse = await fetch(`/api/share/validate/${shareToken}`)
      if (!validateResponse.ok) {
        const errorData = await validateResponse.json()
        throw new Error(errorData.error || 'Invalid share link')
      }

      const validateData = await validateResponse.json()
  console.log('Validation data received:', validateData)
  console.log('Share type:', validateData.permission.share_type)
  console.log('Is restricted?', validateData.permission.share_type === 'restricted')
  
  // Also show alert for debugging
  alert(`DEBUG: Share type = ${validateData.permission.share_type}, Is restricted = ${validateData.permission.share_type === 'restricted'}`)
      
      setPermission(validateData.permission)
      setOwnerName(validateData.permission.owner_name)

      // Check if this is a restricted share
      if (validateData.permission.share_type === 'restricted') {
        console.log('Share is restricted, showing login form')
        alert('DEBUG: Share is restricted, should show login form')
        // For restricted shares, we need user authentication
        setLoading(false)
        return
      }

      // For public shares, proceed normally
      await loadProjects()
      
      // Add an immediate check after loading to catch any changes
      setTimeout(async () => {
        await checkAccess()
      }, 1000) // Check after 1 second

    } catch (err) {
      console.error('Error loading shared data:', err)
      setError(err.message)
      showToast('error', 'Access Denied', err.message)
      setLoading(false)
    }
  }

  const loadProjects = async () => {
    try {
      // Re-validate share token to check if access type has changed
      const validateResponse = await fetch(`/api/share/validate/${shareToken}`)
      if (!validateResponse.ok) {
        const errorData = await validateResponse.json()
        throw new Error(errorData.error || 'Invalid share link')
      }

      const validateData = await validateResponse.json()
      console.log('loadProjects - Share type:', validateData.permission.share_type)
      console.log('loadProjects - Is authenticated:', isAuthenticated)
      
      // Check if share type has changed to restricted
      if (validateData.permission.share_type === 'restricted' && !isAuthenticated) {
        console.log('loadProjects - Blocking access, share is restricted')
        setPermission(validateData.permission)
        setOwnerName(validateData.permission.owner_name)
        setLoading(false)
        return
      }

      // Log access
      await fetch(`/api/share/access/${shareToken}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      })

      // Load projects data
      const projectsResponse = await fetch(`/api/share/projects/${shareToken}`)
      if (!projectsResponse.ok) {
        throw new Error('Failed to load projects')
      }

      const projectsData = await projectsResponse.json()
      console.log('Loading projects - this should not happen for restricted shares!')
      console.log('Projects data:', projectsData)
      setProjects(projectsData.projects || [])
    } catch (err) {
      console.error('Error loading projects:', err)
      setError(err.message)
      showToast('error', 'Failed to Load', err.message)
    } finally {
      setLoading(false)
    }
  }

  // Filter projects based on search query
  const filteredProjects = projects.filter(project => {
    if (!searchQuery.trim()) return true
    
    const query = searchQuery.toLowerCase().trim()
    return project.name.toLowerCase().includes(query) ||
           (project.description && project.description.toLowerCase().includes(query))
  })

  // Clear search function
  const clearSearch = async () => {
    const hasAccess = await checkAccess()
    if (!hasAccess) return
    setSearchQuery('')
  }

  // Check if user still has access (called before any action)
  const checkAccess = async () => {
    try {
      const validateResponse = await fetch(`/api/share/validate/${shareToken}`)
      if (!validateResponse.ok) {
        throw new Error('Access denied')
      }

      const validateData = await validateResponse.json()
      console.log('CheckAccess - Share type:', validateData.permission.share_type)
      console.log('CheckAccess - Is authenticated:', isAuthenticated)
      
      // If share type is restricted and user is not authenticated
      if (validateData.permission.share_type === 'restricted' && !isAuthenticated) {
        console.log('Access denied - restricted share without authentication')
        setPermission(validateData.permission)
        setOwnerName(validateData.permission.owner_name)
        setIsAuthenticated(false)
        setProjects([])
        setLoading(false)
        showToast('warning', 'Access Changed', 'This share is now restricted. Please log in to continue.')
        return false
      }
      
      // If share type is public, allow access
      if (validateData.permission.share_type === 'public') {
        return true
      }
      
      // If share type is restricted and user is authenticated, allow access
      if (validateData.permission.share_type === 'restricted' && isAuthenticated) {
        return true
      }
      
      return false
    } catch (err) {
      console.error('Access check failed:', err)
      setError('Access denied')
      return false
    }
  }

  // Handle login for restricted shares
  const handleLogin = async (e) => {
    e.preventDefault()
    setLoginLoading(true)
    
    try {
      const response = await fetch(`/api/share/restricted-login/${shareToken}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loginForm)
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Login failed')
      }

      const data = await response.json()
      setIsAuthenticated(true)
      showToast('success', 'Access Granted', 'You now have access to this shared content')
      await loadProjects()
    } catch (err) {
      console.error('Login error:', err)
      showToast('error', 'Login Failed', err.message)
    } finally {
      setLoginLoading(false)
    }
  }

  // Highlight search terms in text
  const highlightSearchTerm = (text, searchTerm) => {
    if (!searchTerm.trim()) return text
    
    const regex = new RegExp(`(${searchTerm})`, 'gi')
    return text.replace(regex, '<mark class="bg-yellow-200 px-1 rounded">$1</mark>')
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-600 text-6xl mb-4">🔒</div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Access Denied</h1>
          <p className="text-gray-600 mb-4">{error}</p>
          <p className="text-sm text-gray-500">
            This share link may have expired or been revoked.
          </p>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading shared view...</p>
        </div>
      </div>
    )
  }

  // Show login form for restricted shares
  console.log('Render check - permission:', permission)
  console.log('Render check - share_type:', permission?.share_type)
  console.log('Render check - isAuthenticated:', isAuthenticated)
  console.log('Render check - should show login:', permission && permission.share_type === 'restricted' && !isAuthenticated)
  
  // Also show alert for debugging
  alert(`DEBUG RENDER: permission=${!!permission}, share_type=${permission?.share_type}, isAuthenticated=${isAuthenticated}, shouldShowLogin=${permission && permission.share_type === 'restricted' && !isAuthenticated}`)
  
  if (permission && permission.share_type === 'restricted' && !isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="max-w-md w-full bg-white rounded-lg shadow-md p-6">
          <div className="text-center mb-6">
            <div className="text-blue-600 text-4xl mb-4">🔒</div>
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Restricted Access</h1>
            <p className="text-gray-600">
              This content is shared by <strong>{ownerName}</strong> and requires authentication.
            </p>
          </div>
          
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="username" className="block text-sm font-medium text-gray-700 mb-1">
                Username
              </label>
              <input
                type="text"
                id="username"
                value={loginForm.username}
                onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Enter your username"
                required
              />
            </div>
            
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
                Password
              </label>
              <input
                type="password"
                id="password"
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Enter your password"
                required
              />
            </div>
            
            <button
              type="submit"
              disabled={loginLoading}
              className="w-full bg-blue-600 text-white py-2 px-4 rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
            >
              {loginLoading ? 'Authenticating...' : 'Access Content'}
            </button>
          </form>
          
          <p className="text-xs text-gray-500 mt-4 text-center">
            Only users specifically granted access by {ownerName} can view this content.
          </p>
        </div>
      </div>
    )
  }

  let content = null

  if (loading) {
    content = <div className="tv-loading">Loading...</div>
  } else if (filteredProjects.length === 0) {
    content = (
      <div className="text-center py-16">
        {searchQuery ? (
          <>
            <Search size={48} className="mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No projects found</h3>
            <p className="text-gray-500 mb-4">No projects match your search for "{searchQuery}"</p>
            <button onClick={clearSearch} className="btn btn-secondary">
              Clear Search
            </button>
          </>
        ) : (
          <>
            <FolderKanban size={48} className="mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No projects yet</h3>
            <p className="text-gray-500 mb-4">No projects are available in this shared view</p>
          </>
        )}
      </div>
    )
  } else {
    content = (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredProjects.map(project => {
          const lastCompleted = project.last_completed_stage || null
          const nextStage = project.next_stage || null
          const percentage = typeof project.stage_percentage === 'number' ? project.stage_percentage : 0
          
          return (
            <div
              key={project.id}
              className="card p-4 hover:shadow-md transition-shadow cursor-default"
              onClick={async () => {
                const hasAccess = await checkAccess()
                if (!hasAccess) return
                // Project is read-only in shared view, so no action needed
              }}
            >
              <div className="flex items-start justify-between mb-3">
                <div className="flex-1">
                  <h3 className="font-semibold text-gray-900 text-lg mb-1">
                    {searchQuery ? (
                      <span dangerouslySetInnerHTML={{ 
                        __html: highlightSearchTerm(project.name, searchQuery) 
                      }} />
                    ) : (
                      project.name
                    )}
                  </h3>
                </div>
              </div>
              
              {/* Stages summary and progress */}
              <div className="mt-2">
                <div className="space-y-2 mb-3">
                  {lastCompleted ? (
                    <div className="p-2 bg-green-50 border border-green-200 rounded-lg">
                      <div className="flex items-center gap-2 mb-1">
                        <CheckSquare size={14} className="text-green-600" />
                        <span className="text-green-700 font-semibold text-sm">Last Completed</span>
                      </div>
                      <div className="text-green-800 font-medium text-sm line-clamp-2 ml-6">{lastCompleted}</div>
                    </div>
                  ) : (
                    <div className="p-2 bg-gray-50 border border-gray-200 rounded-lg">
                      <div className="flex items-center gap-2">
                        <CheckSquare size={14} className="text-gray-400" />
                        <span className="text-gray-500 text-sm">No completed stages yet</span>
                      </div>
                    </div>
                  )}
                  
                  {nextStage ? (
                    <div className="p-2 bg-blue-50 border border-blue-200 rounded-lg">
                      <div className="flex items-center gap-2 mb-1">
                        <ArrowRight size={14} className="text-blue-600" />
                        <span className="text-blue-700 font-semibold text-sm">Next Stage</span>
                      </div>
                      <div className="text-blue-800 font-medium text-sm line-clamp-2 ml-6">{nextStage}</div>
                    </div>
                  ) : (
                    <div className="p-2 bg-gray-50 border border-gray-200 rounded-lg">
                      <div className="flex items-center gap-2">
                        <ArrowRight size={14} className="text-gray-400" />
                        <span className="text-gray-500 text-sm">All stages completed</span>
                      </div>
                    </div>
                  )}
                </div>
                
                {/* Progress bar */}
                <div className="mb-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-medium text-gray-700">Progress</span>
                    <span className="text-sm text-gray-500">{percentage}%</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div 
                      className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                      style={{ width: `${percentage}%` }}
                    ></div>
                  </div>
                </div>
                
                {/* Task count */}
                <div className="text-sm text-gray-500">
                  {project.task_count || 0} task{(project.task_count || 0) !== 1 ? 's' : ''}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  // Simple test return first
  if (loading) {
    return (
      <div style={{backgroundColor: 'red', color: 'white', padding: '20px', fontSize: '20px'}}>
        DEBUG: Component is loading! ShareToken: {shareToken}
      </div>
    )
  }

  return (
    <div className="tv-container">
      {/* DEBUG INDICATOR */}
      <div className="bg-red-500 text-white p-2 text-center font-bold">
        DEBUG: Component is rendering! ShareType: {permission?.share_type || 'null'}, Auth: {isAuthenticated ? 'true' : 'false'}
      </div>
      
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          {/* Title and Info */}
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-3">
              <FolderKanban size={24} className="text-blue-600" />
              <h1 className="text-2xl font-bold text-gray-900">Project Management</h1>
            </div>
            <p className="text-sm text-gray-600">
              Shared by {ownerName} • {permission?.permission_type === 'view' ? 'View Only' : 
              permission?.permission_type === 'comment' ? 'View & Comment' : 'View, Comment & Edit'}
            </p>
          </div>
          
          {/* Search Bar */}
          <div className="flex items-center gap-4">
            <div className="relative">
              <div className={`relative flex items-center transition-all duration-200 ${
                isSearchFocused ? 'w-80' : 'w-64'
              }`}>
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Search size={18} className={`transition-colors ${
                    isSearchFocused ? 'text-blue-600' : 'text-gray-400'
                  }`} />
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={async (e) => {
                    const hasAccess = await checkAccess()
                    if (!hasAccess) return
                    setSearchQuery(e.target.value)
                  }}
                  onFocus={() => setIsSearchFocused(true)}
                  onBlur={() => setIsSearchFocused(false)}
                  placeholder="Search projects..."
                  className={`w-full pl-10 pr-10 py-2.5 border rounded-lg transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                    isSearchFocused 
                      ? 'border-blue-300 bg-white shadow-md' 
                      : 'border-gray-300 bg-gray-50 hover:bg-white'
                  }`}
                />
                {searchQuery && (
                  <button
                    onClick={clearSearch}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center hover:bg-gray-100 rounded-r-lg transition-colors"
                  >
                    <X size={16} className="text-gray-400 hover:text-gray-600" />
                  </button>
                )}
              </div>
              
              {/* Search Results Count */}
              {searchQuery && (
                <div className="absolute top-full left-0 mt-1 px-2 py-1 bg-gray-100 text-xs text-gray-600 rounded">
                  {filteredProjects.length} project{filteredProjects.length !== 1 ? 's' : ''} found
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      {content}

      {/* Footer */}
      <div className="bg-gray-50 border-t border-gray-200 px-6 py-4">
        <div className="text-center text-sm text-gray-500">
          This is a shared project view. You have {permission?.permission_type === 'view' ? 'view-only' : 
          permission?.permission_type === 'comment' ? 'view and comment' : 'view, comment and edit'} access.
        </div>
      </div>

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  )
}
