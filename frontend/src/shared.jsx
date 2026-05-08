const { useState, useEffect } = React;

// Extract share token from URL path
function getShareTokenFromPath() {
  const path = window.location.pathname
  const match = path.match(/\/shared\/([a-f0-9]+)/)
  return match ? match[1] : null
}

// Simple SharedView component
function SharedView({ shareToken }) {
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [ownerName, setOwnerName] = useState('')
  const [selectedProject, setSelectedProject] = useState(null)
  const [showStepsModal, setShowStepsModal] = useState(false)
  const [projectSteps, setProjectSteps] = useState([])
  const [loadingSteps, setLoadingSteps] = useState(false)
  
  // Add restricted access states
  const [permission, setPermission] = useState(null)
  const [isAuthenticated, setIsAuthenticated] = useState(false)

  useEffect(() => {
    loadSharedData()
  }, [shareToken])

  const loadSharedData = async () => {
    try {
      setLoading(true)
      
      // Validate share token
      const validateResponse = await fetch(`/api/share/validate/${shareToken}`)
      if (!validateResponse.ok) {
        throw new Error('Invalid share token')
      }
      
      const validateData = await validateResponse.json()
      
      setPermission(validateData.permission)
      setOwnerName(validateData.permission.owner_name || 'Unknown')
      
      // Check if this is a restricted share
      if (validateData.permission.share_type === 'restricted') {
        setLoading(false)
        return
      }
      
      // For public shares, proceed normally
      await loadProjects()

    } catch (err) {
      console.error('Error loading shared data:', err)
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }
  
  const loadProjects = async () => {
    try {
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
      setProjects(projectsData.projects || [])

    } catch (err) {
      console.error('Error loading projects:', err)
      setError(err.message)
    }
  }

  const loadProjectSteps = async (projectId) => {
    setLoadingSteps(true)
    try {
      const response = await fetch(`/api/share/project-steps/${shareToken}/${projectId}`)
      if (!response.ok) {
        throw new Error('Failed to load project steps')
      }
      
      const data = await response.json()
      setProjectSteps(data.steps || [])
    } catch (err) {
      console.error('Error loading project steps:', err)
      setProjectSteps([])
    } finally {
      setLoadingSteps(false)
    }
  }


  const handleProjectClick = (project) => {
    setSelectedProject(project)
    setShowStepsModal(true)
    loadProjectSteps(project.id)
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-600 text-6xl mb-4">🔒</div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Access Denied</h1>
          <p className="text-gray-600 mb-4">{error}</p>
        </div>
      </div>
    )
  }

  // Show restricted access message for restricted shares
  if (permission && permission.share_type === 'restricted' && !isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="max-w-lg w-full bg-white rounded-lg shadow-lg p-8">
          <div className="text-center">
            <div className="text-red-600 text-6xl mb-6">🔒</div>
            <h1 className="text-3xl font-bold text-gray-900 mb-4">Access Restricted</h1>
            <p className="text-lg text-gray-600 mb-6">
              This content has been restricted by <strong>{ownerName}</strong>.
            </p>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
              <p className="text-blue-800 font-medium">
                To access this content, please contact <strong>{ownerName}</strong> to request access.
              </p>
            </div>
            <div className="text-sm text-gray-500">
              <p>This is a private shared link that requires explicit permission from the owner.</p>
            </div>
          </div>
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

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-6 h-6 bg-blue-600 rounded flex items-center justify-center">
              <div className="w-4 h-4 bg-white rounded-sm"></div>
            </div>
            <h1 className="text-2xl font-bold text-gray-900">Project Management</h1>
          </div>
          <p className="text-sm text-gray-600">
            Shared by {ownerName} • View Only
          </p>
        </div>
      </div>

      {/* Content */}
      <div className="p-6">
        {projects.length === 0 ? (
          <div className="text-center py-16">
            <div className="text-gray-300 text-6xl mb-4">📁</div>
            <h3 className="text-lg font-medium text-gray-900 mb-2">No projects available</h3>
            <p className="text-gray-500">No projects are available in this shared view</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {projects.map(project => {
              const lastCompleted = project.last_completed_stage || null
              const nextStage = project.next_stage || null
              const percentage = typeof project.stage_percentage === 'number' ? project.stage_percentage : 0
              
              return (
                <div key={project.id} className="card p-4 hover:shadow-md transition-shadow cursor-pointer" onClick={() => handleProjectClick(project)}>
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1">
                      <h3 className="font-semibold text-gray-900 text-lg mb-1">{project.name}</h3>
                    </div>
                  </div>
                  
                  {/* Stages summary and progress - distinguished layout */}
                  <div className="mt-2">
                    <div className="space-y-2 mb-3">
                      {lastCompleted ? (
                        <div className="p-2 bg-green-50 border border-green-200 rounded-lg">
                          <div className="flex items-center gap-2 mb-1">
                            <div className="w-3.5 h-3.5 bg-green-600 rounded flex items-center justify-center">
                              <div className="w-2 h-2 bg-white rounded-sm"></div>
                            </div>
                            <span className="text-green-700 font-semibold text-sm">Last Completed</span>
                          </div>
                          <div className="text-green-800 font-medium text-sm line-clamp-2 ml-6">{lastCompleted}</div>
                        </div>
                      ) : (
                        <div className="p-2 bg-gray-50 border border-gray-200 rounded-lg">
                          <div className="flex items-center gap-2">
                            <div className="w-3.5 h-3.5 bg-gray-400 rounded flex items-center justify-center">
                              <div className="w-2 h-2 bg-white rounded-sm"></div>
                            </div>
                            <span className="text-gray-500 text-sm">No completed stages yet</span>
                          </div>
                        </div>
                      )}
                      
                      {nextStage ? (
                        <div className="p-2 bg-blue-50 border border-blue-200 rounded-lg">
                          <div className="flex items-center gap-2 mb-1">
                            <div className="w-3.5 h-3.5 bg-blue-600 rounded flex items-center justify-center">
                              <div className="w-2 h-2 bg-white rounded-sm transform rotate-45"></div>
                            </div>
                            <span className="text-blue-700 font-semibold text-sm">Next Stage</span>
                          </div>
                          <div className="text-blue-800 font-medium text-sm line-clamp-2 ml-6">{nextStage}</div>
                        </div>
                      ) : (
                        <div className="p-2 bg-gray-50 border border-gray-200 rounded-lg">
                          <div className="flex items-center gap-2">
                            <div className="w-3.5 h-3.5 bg-gray-400 rounded flex items-center justify-center">
                              <div className="w-2 h-2 bg-white rounded-sm transform rotate-45"></div>
                            </div>
                            <span className="text-gray-500 text-sm">No upcoming stages</span>
                          </div>
                        </div>
                      )}
                    </div>
                    
                    <div className="w-full bg-gray-200 h-2 rounded-full overflow-hidden">
                      <div className="bg-blue-600 h-2" style={{ width: `${Math.min(Math.max(percentage,0),100)}%` }} />
                    </div>
                    <div className="text-[11px] text-gray-500 mt-1">{Math.round(Math.min(Math.max(percentage,0),100))}% complete</div>
                  </div>

                  <div className="flex items-center justify-between pt-3 mt-2 border-t border-gray-100">
                    <div className="text-xs text-gray-500">{project.task_count || 0} tasks</div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="bg-gray-50 border-t border-gray-200 px-6 py-4">
        <div className="text-center text-sm text-gray-500">
          This is a shared project view. You have view-only access.
        </div>
      </div>

      {/* Steps Modal */}
      {showStepsModal && selectedProject && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-hidden">
            {/* Modal Header */}
            <div className="bg-white border-b border-gray-200 px-6 py-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-blue-600 rounded flex items-center justify-center">
                    <div className="w-4 h-4 bg-white rounded-sm"></div>
                  </div>
                  <h2 className="text-xl font-bold text-gray-900">{selectedProject.name}</h2>
                </div>
                <button
                  onClick={() => {
                    setShowStepsModal(false)
                    setSelectedProject(null)
                    setProjectSteps([])
                  }}
                  className="text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <div className="w-6 h-6 flex items-center justify-center">
                    <div className="w-4 h-4 bg-gray-400 rounded-sm transform rotate-45"></div>
                  </div>
                </button>
              </div>
              <p className="text-sm text-gray-600 mt-1">View project stages and progress (Read-only)</p>
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto max-h-[calc(90vh-120px)]">
              {loadingSteps ? (
                <div className="text-center py-8">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
                  <p className="text-gray-600">Loading project stages...</p>
                </div>
              ) : projectSteps.length === 0 ? (
                <div className="text-center py-8">
                  <div className="text-gray-300 text-4xl mb-4">📋</div>
                  <h3 className="text-lg font-medium text-gray-900 mb-2">No stages defined</h3>
                  <p className="text-gray-500">This project doesn't have any stages yet.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {projectSteps.map((step, index) => (
                    <div
                      key={step.id || index}
                      className={`flex items-start gap-3 p-3 rounded-lg border transition-all ${
                        step.is_completed ? 'bg-green-50 border-green-200' : 'bg-white border-gray-200'
                      } hover:shadow-sm`}
                    >
                      {/* Step Number */}
                      <div className="flex-shrink-0 w-6 h-6 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center text-xs font-semibold mt-0.5">
                        {index + 1}
                      </div>

                      {/* Toggle Button (Read-only) */}
                      <div className="mt-0.5 text-gray-400 flex-shrink-0">
                        {step.is_completed ? (
                          <div className="w-5 h-5 bg-green-600 rounded flex items-center justify-center">
                            <div className="w-3 h-3 bg-white rounded-sm"></div>
                          </div>
                        ) : (
                          <div className="w-5 h-5 border-2 border-gray-300 rounded"></div>
                        )}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm break-words whitespace-pre-wrap ${
                          step.is_completed ? 'line-through text-gray-500' : 'text-gray-700'
                        }`}>
                          {step.description}
                        </p>
                        {step.is_completed && step.completed_at && (
                          <p className="text-xs text-green-600 mt-1">
                            ✓ Completed on {new Date(step.completed_at).toLocaleDateString()}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="bg-gray-50 border-t border-gray-200 px-6 py-4">
              <div className="flex items-center justify-between">
                <div className="text-sm text-gray-500">
                  {projectSteps.filter(step => step.is_completed).length} of {projectSteps.length} stages completed
                </div>
                <button
                  onClick={() => {
                    setShowStepsModal(false)
                    setSelectedProject(null)
                    setProjectSteps([])
                  }}
                  className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function App() {
  const shareToken = getShareTokenFromPath()
  
  if (!shareToken) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-600 text-6xl mb-4">🔒</div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Invalid Share Link</h1>
          <p className="text-gray-600 mb-4">This share link is invalid or malformed.</p>
          <p className="text-sm text-gray-500">
            Please check the link and try again.
          </p>
        </div>
      </div>
    )
  }

  return <SharedView shareToken={shareToken} />
}

ReactDOM.render(<App />, document.getElementById('root'))
