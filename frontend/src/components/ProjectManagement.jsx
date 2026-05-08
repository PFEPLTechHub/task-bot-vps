import React, { useState, useEffect, useMemo } from 'react'
import { FolderKanban, Plus, Edit2, X, ArrowLeft, Check, CheckSquare, ArrowRight, Search, Share2, LayoutGrid, Table } from 'lucide-react'
import { StepsManager } from './StepsManager'
import { ShareDialog } from './ShareDialog'
import { createProject } from '../services/api'

export function ProjectManagement({ onBack, token, showToast, viewMode = 'cards', onViewModeChange }) {
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [showStepsModal, setShowStepsModal] = useState(false)
  const [selectedProject, setSelectedProject] = useState(null)
  const [editingProject, setEditingProject] = useState(null)
  const [formData, setFormData] = useState({ name: '', description: '' })
  const [showProjectEdit, setShowProjectEdit] = useState(false)
  const [progressStats, setProgressStats] = useState({ total: 0, completed: 0, percentage: 0 })
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchFocused, setIsSearchFocused] = useState(false)
  const [shareDialogOpen, setShareDialogOpen] = useState(false)
  
  // Debug function to log progress updates
  const handleProgressUpdate = (stats) => {
    console.log('Progress updated:', stats)
    setProgressStats(stats)
  }

  // Function to refresh project list when stages are modified
  const handleStagesModified = () => {
    console.log('Stages modified, refreshing project list...')
    loadProjects()
  }

  // Filter projects based on search query
  const filteredProjects = useMemo(() => {
    if (!searchQuery.trim()) return projects
    
    const query = searchQuery.toLowerCase().trim()
    return projects.filter(project => 
      project.name.toLowerCase().includes(query) ||
      (project.description && project.description.toLowerCase().includes(query))
    )
  }, [projects, searchQuery])

  // Clear search function
  const clearSearch = () => {
    setSearchQuery('')
  }

  // Highlight search terms in text
  const highlightSearchTerm = (text, searchTerm) => {
    if (!searchTerm.trim()) return text
    
    const regex = new RegExp(`(${searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi')
    return text.replace(regex, '<mark class="bg-yellow-200 px-1 rounded">$1</mark>')
  }

  useEffect(() => {
    loadProjects()
  }, [])

  const loadProjects = async () => {
    try {
      setLoading(true)
      const res = await fetch(`/api/projects?token=${token}`)
      const data = await res.json()
      setProjects(data.projects || [])
    } catch (error) {
      showToast('error', 'Load Failed', 'Failed to load projects')
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    
    if (!formData.name.trim()) {
      showToast('error', 'Validation Error', 'Project name is required')
      return
    }

    try {
      const isEditing = editingProject && editingProject.id
      
      if (isEditing) {
        // Handle editing existing project
        const res = await fetch(`/api/projects/${editingProject.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...formData, token })
        })

        if (!res.ok) throw new Error('Failed to update project')

        showToast('success', 'Success', 'Project updated successfully')
        setShowModal(false)
        setFormData({ name: '', description: '' })
        setEditingProject(null)
        loadProjects()
      } else {
        // Handle creating new project
        const newProject = await createProject(formData, token)
        
        showToast('success', 'Success', 'Project created successfully')
        setShowModal(false)
        setFormData({ name: '', description: '' })
        setEditingProject(null)
        
        // Refresh projects list
        await loadProjects()
      }
    } catch (error) {
      showToast('error', 'Save Failed', error.message || 'Failed to save project')
    }
  }

  const handleEdit = (project) => {
    setEditingProject(project)
    setFormData({ name: project.name, description: project.description || '' })
    setShowModal(true)
  }

  const handleDelete = async (projectId) => {
    if (!window.confirm('Are you sure you want to delete this project?')) return

    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token })
      })

      if (!res.ok) throw new Error('Failed to delete project')

      showToast('success', 'Project Deleted', 'Project has been deleted successfully')
      loadProjects()
    } catch (error) {
      showToast('error', 'Delete Failed', error.message || 'Failed to delete project')
    }
  }

  const handleCreate = () => {
    setEditingProject(null)
    setFormData({ name: '', description: '' })
    setShowModal(true)
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={onBack}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <ArrowLeft size={20} />
            </button>
            <div className="flex items-center gap-3">
              <FolderKanban size={24} className="text-blue-600" />
              <h1 className="text-2xl font-bold text-gray-900">Project Management</h1>
            </div>
          </div>
          
          {/* Professional Search Bar and View Toggles */}
          <div className="flex items-center gap-4">
            {/* View Mode Toggle */}
            <div className="flex items-center border border-gray-300 rounded-lg overflow-hidden">
              <button
                onClick={() => onViewModeChange && onViewModeChange('cards')}
                className={`p-2 transition-colors ${
                  viewMode === 'cards' 
                    ? 'bg-blue-600 text-white' 
                    : 'bg-white text-gray-600 hover:bg-gray-100'
                }`}
                title="Card View"
              >
                <LayoutGrid size={18} />
              </button>
              <button
                onClick={() => onViewModeChange && onViewModeChange('table')}
                className={`p-2 transition-colors ${
                  viewMode === 'table' 
                    ? 'bg-blue-600 text-white' 
                    : 'bg-white text-gray-600 hover:bg-gray-100'
                }`}
                title="Table View"
              >
                <Table size={18} />
              </button>
            </div>
            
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
                  onChange={(e) => setSearchQuery(e.target.value)}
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
            
            <button
              onClick={handleCreate}
              className="btn btn-primary"
            >
              <Plus size={16} />
              Create Project
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="p-6">
        {loading ? (
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            <p className="mt-2 text-gray-600">Loading projects...</p>
          </div>
        ) : filteredProjects.length === 0 ? (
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
                <p className="text-gray-500 mb-4">Get started by creating your first project</p>
                <button onClick={handleCreate} className="btn btn-primary">
                  <Plus size={16} />
                  Create First Project
                </button>
              </>
            )}
          </div>
        ) : viewMode === 'table' ? (
          /* Table View */
          <div className="bg-white rounded-lg shadow overflow-hidden">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Project Name
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Last Completed Stage
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Next Stage
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Progress
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Tasks
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredProjects.map(project => {
                  const lastCompleted = project.last_completed_stage || null
                  const nextStage = project.next_stage || null
                  const percentage = typeof project.stage_percentage === 'number' ? project.stage_percentage : 0
                  return (
                    <tr 
                      key={project.id} 
                      className="hover:bg-gray-50 cursor-pointer transition-colors"
                      onClick={() => { setSelectedProject(project); setShowStepsModal(true) }}
                    >
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900">
                          {searchQuery ? (
                            <span dangerouslySetInnerHTML={{ 
                              __html: highlightSearchTerm(project.name, searchQuery) 
                            }} />
                          ) : (
                            project.name
                          )}
                        </div>
                        {project.description && (
                          <div className="text-sm text-gray-500 truncate max-w-xs">
                            {project.description}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {lastCompleted ? (
                          <div className="flex items-center gap-2">
                            <CheckSquare size={14} className="text-green-600 flex-shrink-0" />
                            <span className="text-sm text-gray-900 truncate max-w-xs">{lastCompleted}</span>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400">None</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {nextStage ? (
                          <div className="flex items-center gap-2">
                            <ArrowRight size={14} className="text-blue-600 flex-shrink-0" />
                            <span className="text-sm text-gray-900 truncate max-w-xs">{nextStage}</span>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400">None</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex-1 bg-gray-200 h-2 rounded-full overflow-hidden min-w-[80px]">
                            <div 
                              className="bg-blue-600 h-2 transition-all" 
                              style={{ width: `${Math.min(Math.max(percentage,0),100)}%` }} 
                            />
                          </div>
                          <span className="text-sm text-gray-600 font-medium min-w-[45px]">
                            {Math.round(Math.min(Math.max(percentage,0),100))}%
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="text-sm text-gray-900">{project.task_count || 0}</span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedProject(project)
                            setShareDialogOpen(true)
                          }}
                          className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          title="Share this project"
                        >
                          <Share2 size={16} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Card View */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredProjects.map(project => {
              // Derive stage summary if backend provides stages in future; fallback to empty
              const lastCompleted = project.last_completed_stage || null
              const nextStage = project.next_stage || null
              const percentage = typeof project.stage_percentage === 'number' ? project.stage_percentage : 0
              return (
              <div
                key={project.id}
                className="card p-4 hover:shadow-md transition-shadow cursor-pointer"
                onClick={() => { setSelectedProject(project); setShowStepsModal(true) }}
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
                
                 {/* Stages summary and progress - distinguished layout */}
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
                  <div className="flex items-center gap-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedProject(project)
                        setShareDialogOpen(true)
                      }}
                      className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                      title="Share this project"
                    >
                      <Share2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            )})}
          </div>
        )}
      </div>

      {/* Create/Edit Modal (converted to inline when stages modal is open later) */}
      {showModal && (
        <>
          <div className="fixed inset-0 bg-black bg-opacity-50 z-40" onClick={() => setShowModal(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-lg shadow-xl max-w-md w-full">
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
                <h2 className="text-xl font-semibold text-gray-900">
                  {editingProject ? 'Edit Project' : 'Create Project'}
                </h2>
                <button
                  onClick={() => setShowModal(false)}
                  className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-6">
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Project Name *
                    </label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="Enter project name"
                      required
                    />
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Description
                    </label>
                    <textarea
                      value={formData.description}
                      onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                      placeholder="Enter project description (optional)"
                      rows={3}
                    />
                  </div>
                </div>

                <div className="flex gap-3 mt-6">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 btn btn-primary"
                  >
                    <Check size={16} />
                    {editingProject ? 'Update' : 'Create'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </>
      )}

      {/* Steps Modal */}
      {showStepsModal && selectedProject && (
        <>
          <div className="fixed inset-0 bg-black bg-opacity-50 z-40" onClick={() => setShowStepsModal(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[80vh] flex flex-col">
               <div className="flex items-center justify-between px-4 py-2 border-b border-gray-200">
                 <div className="flex items-center gap-4 flex-1">
                   {/* Progress Stats */}
                   <div className="text-sm text-gray-600">
                     <span className="font-medium">Progress</span>
                     <span className="ml-2">{progressStats.completed || 0} / {progressStats.total || 0} ({progressStats.percentage || 0}%)</span>
                   </div>
                   <div className="flex-1 bg-gray-200 rounded-full h-2 mx-4">
                     <div 
                       className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                       style={{ width: `${progressStats.percentage || 0}%` }}
                     />
                   </div>
                 </div>
                 <div className="flex items-center gap-1">
                   <button
                     onClick={() => {
                       // Toggle project edit mode
                       setShowProjectEdit(!showProjectEdit)
                     }}
                     className="p-1.5 hover:bg-gray-100 rounded transition-colors"
                     title="Edit Project"
                   >
                     <Edit2 size={16} />
                   </button>
                   <button
                     onClick={() => setShowStepsModal(false)}
                     className="p-1.5 hover:bg-gray-100 rounded transition-colors"
                   >
                     <X size={16} />
                   </button>
                 </div>
               </div>

              <div className="p-6 overflow-y-auto flex-1">
                {/* Project Edit Form - shown when Edit Project is clicked */}
                {showProjectEdit && (
                  <div className="mb-6 p-4 bg-gray-50 rounded-lg border">
                    <h3 className="text-lg font-medium text-gray-900 mb-4">Edit Project Details</h3>
                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Project Name</label>
                        <input
                          type="text"
                          value={selectedProject.name}
                          onChange={(e) => setSelectedProject(prev => ({ ...prev, name: e.target.value }))}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          placeholder="Project name"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                        <textarea
                          value={selectedProject.description || ''}
                          onChange={(e) => setSelectedProject(prev => ({ ...prev, description: e.target.value }))}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-y"
                          placeholder="Description (optional)"
                          rows={3}
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={async () => {
                            try {
                              const res = await fetch(`/api/projects/${selectedProject.id}`, {
                                method: 'PUT',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ 
                                  name: selectedProject.name, 
                                  description: selectedProject.description, 
                                  token 
                                })
                              })
                              if (res.ok) {
                                showToast('success', 'Project Updated', 'Project details updated successfully')
                                setShowProjectEdit(false)
                                loadProjects() // Refresh the project list
                              } else {
                                throw new Error('Failed to update project')
                              }
                            } catch (error) {
                              showToast('error', 'Update Failed', error.message || 'Failed to update project')
                            }
                          }}
                          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                        >
                          Save Changes
                        </button>
                        <button
                          onClick={() => setShowProjectEdit(false)}
                          className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <StepsManager 
                  entityId={selectedProject.id} 
                  entityType="project" 
                  token={token}
                  showToast={showToast}
                  onProgressUpdate={handleProgressUpdate}
                  onStagesModified={handleStagesModified}
                />
              </div>
            </div>
          </div>
        </>
      )}
      
      {/* Share Dialog */}
      <ShareDialog
        isOpen={shareDialogOpen}
        onClose={() => setShareDialogOpen(false)}
        token={token}
        showToast={showToast}
        project={selectedProject}
      />
    </div>
  )
}

