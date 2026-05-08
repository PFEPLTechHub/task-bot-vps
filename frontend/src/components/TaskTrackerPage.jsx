import React, { useState, useMemo, useEffect } from 'react'
import { CheckSquare, Plus, Edit2, X, ArrowLeft, Check, ArrowRight, Search, LayoutGrid, Table, ListTodo, FolderKanban } from 'lucide-react'
import { TaskManager } from './TaskManager'
import { getTaskManagers, saveTaskManager, deleteTaskManager } from '../services/api'

export function TaskTrackerPage({ onBack, token, showToast, currentUserRole, currentUserId }) {
  // Check if user is employee (read-only access)
  const isEmployee = currentUserRole === 3 || currentUserRole === 'employee' || currentUserRole === 'EMPLOYEE'
  const [taskManagers, setTaskManagers] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [showTasksModal, setShowTasksModal] = useState(false)
  const [selectedTaskManager, setSelectedTaskManager] = useState(null)
  const [editingTaskManager, setEditingTaskManager] = useState(null)
  const [formData, setFormData] = useState({ name: '', description: '' })
  const [viewMode, setViewMode] = useState('cards')
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchFocused, setIsSearchFocused] = useState(false)

  // Load task managers on mount
  useEffect(() => {
    loadTaskManagers()
  }, [])

  // Store stage ID for passing to TaskManager
  const [navigateStageId, setNavigateStageId] = useState(null)

  // Check for navigation from TaskModal and auto-open task manager
  useEffect(() => {
    const navigateData = sessionStorage.getItem('taskTrackerNavigate')
    if (navigateData && taskManagers.length > 0) {
      try {
        const { taskManagerId, stageId } = JSON.parse(navigateData)
        const taskManager = taskManagers.find(tm => tm.id === taskManagerId)
        if (taskManager) {
          setSelectedTaskManager(taskManager)
          setNavigateStageId(stageId)
          setShowTasksModal(true)
          // Clear the navigation data after using it
          sessionStorage.removeItem('taskTrackerNavigate')
        }
      } catch (error) {
        console.error('Error parsing task tracker navigation data:', error)
        sessionStorage.removeItem('taskTrackerNavigate')
      }
    }
  }, [taskManagers])

  const loadTaskManagers = async () => {
    try {
      setLoading(true)
      // Get auth token
      const authToken = token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
      
      // Fetch managers from backend (already includes stats)
      const managers = await getTaskManagers(authToken)
      setTaskManagers(managers)
    } catch (error) {
      console.error('Error loading task managers:', error)
      showToast?.('error', 'Loading Failed', error.message || 'Failed to load task managers')
    } finally {
      setLoading(false)
    }
  }

  // Filter task managers based on search query
  const filteredTaskManagers = useMemo(() => {
    if (!searchQuery.trim()) return taskManagers
    
    const query = searchQuery.toLowerCase().trim()
    return taskManagers.filter(tm => 
      tm.name.toLowerCase().includes(query) ||
      (tm.description && tm.description.toLowerCase().includes(query))
    )
  }, [taskManagers, searchQuery])

  const clearSearch = () => {
    setSearchQuery('')
  }

  const handleCreate = () => {
    setEditingTaskManager(null)
    setFormData({ name: '', description: '' })
    setShowModal(true)
  }

  const handleSave = async () => {
    if (!formData.name.trim()) {
      showToast?.('error', 'Validation Error', 'Task manager name is required')
      return
    }

    try {
      const authToken = token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
      
      if (editingTaskManager) {
        // Update existing
        const updated = await saveTaskManager({
          id: editingTaskManager.id,
          name: formData.name,
          description: formData.description
        }, authToken)
        
        // Reload managers to get updated stats
        await loadTaskManagers()
        showToast?.('success', 'Updated', 'Task manager updated successfully')
      } else {
        // Create new
        const newTaskManager = await saveTaskManager({
          name: formData.name,
          description: formData.description
        }, authToken)
        
        // Reload managers to get updated stats
        await loadTaskManagers()
        showToast?.('success', 'Created', 'Task manager created successfully')
      }

      setShowModal(false)
      setFormData({ name: '', description: '' })
      setEditingTaskManager(null)
    } catch (error) {
      console.error('Error saving task manager:', error)
      showToast?.('error', 'Save Failed', error.message || 'Failed to save task manager')
    }
  }

  const handleEdit = (taskManager, e) => {
    e.stopPropagation()
    setEditingTaskManager(taskManager)
    setFormData({ name: taskManager.name, description: taskManager.description || '' })
    setShowModal(true)
  }

  const handleDelete = async (taskManager, e) => {
    e.stopPropagation()
    if (!window.confirm(`Are you sure you want to delete "${taskManager.name}"? This will also delete all stages and tasks associated with it.`)) {
      return
    }

    try {
      const authToken = token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
      await deleteTaskManager(taskManager.id, authToken)
      setTaskManagers(prev => prev.filter(tm => tm.id !== taskManager.id))
      showToast?.('success', 'Deleted', 'Task manager deleted successfully')
    } catch (error) {
      console.error('Error deleting task manager:', error)
      showToast?.('error', 'Delete Failed', error.message || 'Failed to delete task manager')
    }
  }

  const handleCardClick = (taskManager) => {
    setSelectedTaskManager(taskManager)
    setShowTasksModal(true)
  }

  const highlightSearchTerm = (text, query) => {
    if (!query) return text
    const regex = new RegExp(`(${query})`, 'gi')
    return text.replace(regex, '<mark class="bg-yellow-200">$1</mark>')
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
              <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center">
                <FolderKanban size={24} className="text-white" />
              </div>
              <h1 className="text-2xl font-bold text-gray-900">Task Tracker</h1>
            </div>
          </div>
          
          {/* Search Bar and View Toggles */}
          <div className="flex items-center gap-4">
            {/* View Mode Toggle */}
            <div className="flex items-center border border-gray-300 rounded-lg overflow-hidden">
              <button
                onClick={() => setViewMode('cards')}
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
                onClick={() => setViewMode('table')}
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
                placeholder="Search task managers..."
                className={`w-64 pl-10 pr-10 py-2.5 border rounded-lg transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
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
            
            {!isEmployee && (
              <button
                onClick={handleCreate}
                className="btn btn-primary flex items-center gap-2"
              >
                <Plus size={16} />
                Create Task Manager
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="p-6">
        {loading ? (
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            <p className="mt-2 text-gray-600">Loading task managers...</p>
          </div>
        ) : filteredTaskManagers.length === 0 ? (
          <div className="text-center py-16">
            {searchQuery ? (
              <>
                <Search size={48} className="mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">No task managers found</h3>
                <p className="text-gray-500 mb-4">No task managers match your search for "{searchQuery}"</p>
                <button onClick={clearSearch} className="btn btn-secondary">
                  Clear Search
                </button>
              </>
            ) : (
              <>
                <ListTodo size={48} className="mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">No task managers yet</h3>
                <p className="text-gray-500 mb-4">Get started by creating your first task manager</p>
                {!isEmployee && (
                  <button onClick={handleCreate} className="btn btn-primary">
                    <Plus size={16} />
                    Create First Task Manager
                  </button>
                )}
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
                    Task Manager Name
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Last Completed Task
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Next Task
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
                {filteredTaskManagers.map(taskManager => {
                  const percentage = taskManager.progress || 0
                  return (
                    <tr 
                      key={taskManager.id} 
                      className="hover:bg-gray-50 cursor-pointer transition-colors"
                      onClick={() => handleCardClick(taskManager)}
                    >
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900">
                          {searchQuery ? (
                            <span dangerouslySetInnerHTML={{ 
                              __html: highlightSearchTerm(taskManager.name, searchQuery) 
                            }} />
                          ) : (
                            taskManager.name
                          )}
                        </div>
                        {taskManager.description && (
                          <div className="text-sm text-gray-500 truncate max-w-xs">
                            {taskManager.description}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <Check size={16} className="text-green-600" />
                          <span className="text-sm text-gray-900">Task {taskManager.completed_tasks}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        {taskManager.completed_tasks < taskManager.task_count ? (
                          <div className="flex items-center gap-2">
                            <ArrowRight size={16} className="text-gray-400" />
                            <span className="text-sm text-gray-900">Task {taskManager.completed_tasks + 1}</span>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-500">None</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-32 bg-gray-200 h-2 rounded-full overflow-hidden">
                            <div 
                              className="bg-blue-600 h-2 transition-all" 
                              style={{ width: `${Math.min(Math.max(percentage, 0), 100)}%` }} 
                            />
                          </div>
                          <span className="text-sm font-medium text-gray-700">{percentage}%</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-sm text-gray-900">{taskManager.task_count}</span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        {!isEmployee && (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={(e) => handleEdit(taskManager, e)}
                              className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                              title="Edit task manager"
                            >
                              <Edit2 size={16} />
                            </button>
                            <button
                              onClick={(e) => handleDelete(taskManager, e)}
                              className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                              title="Delete task manager"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        )}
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
            {filteredTaskManagers.map(taskManager => {
              const percentage = taskManager.progress || 0
              return (
                <div
                  key={taskManager.id}
                  className="card p-4 hover:shadow-md transition-shadow cursor-pointer"
                  onClick={() => handleCardClick(taskManager)}
                >
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1">
                      <h3 className="font-semibold text-gray-900 text-lg mb-1">
                        {searchQuery ? (
                          <span dangerouslySetInnerHTML={{ 
                            __html: highlightSearchTerm(taskManager.name, searchQuery) 
                          }} />
                        ) : (
                          taskManager.name
                        )}
                      </h3>
                      {taskManager.description && (
                        <p className="text-sm text-gray-500">{taskManager.description}</p>
                      )}
                    </div>
                    {!isEmployee && (
                      <div className="flex gap-1">
                        <button
                          onClick={(e) => handleEdit(taskManager, e)}
                          className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          title="Edit task manager"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          onClick={(e) => handleDelete(taskManager, e)}
                          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                          title="Delete task manager"
                        >
                          <X size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                  
                  {/* Tasks summary and progress */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      {taskManager.completed_tasks > 0 ? (
                        <div className="flex items-center gap-2">
                          <Check size={14} className="text-green-600" />
                          <span className="text-gray-700">Task {taskManager.completed_tasks}</span>
                        </div>
                      ) : (
                        <div className="p-2 bg-gray-50 border border-gray-200 rounded-lg">
                          <div className="flex items-center gap-2">
                            <span className="text-gray-500 text-sm">No completed tasks</span>
                          </div>
                        </div>
                      )}
                      
                      {taskManager.completed_tasks < taskManager.task_count ? (
                        <div className="flex items-center gap-2">
                          <ArrowRight size={14} className="text-gray-400" />
                          <span className="text-gray-500 text-sm">Task {taskManager.completed_tasks + 1}</span>
                        </div>
                      ) : taskManager.task_count > 0 ? (
                        <div className="p-2 bg-gray-50 border border-gray-200 rounded-lg">
                          <div className="flex items-center gap-2">
                            <span className="text-gray-500 text-sm">All tasks completed</span>
                          </div>
                        </div>
                      ) : null}
                    </div>
                    
                    <div className="w-full bg-gray-200 h-2 rounded-full overflow-hidden">
                      <div 
                        className="bg-blue-600 h-2 transition-all" 
                        style={{ width: `${Math.min(Math.max(percentage, 0), 100)}%` }} 
                      />
                    </div>
                    <div className="text-[11px] text-gray-500 mt-1">{Math.round(Math.min(Math.max(percentage, 0), 100))}% complete</div>
                  </div>

                  <div className="flex items-center justify-between pt-3 mt-2 border-t border-gray-100">
                    <div className="text-xs text-gray-500">{taskManager.task_count || 0} tasks</div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h2 className="text-xl font-bold mb-4">
              {editingTaskManager ? 'Edit Task Manager' : 'Create Task Manager'}
            </h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Name *
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Enter task manager name"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSave()
                    if (e.key === 'Escape') {
                      setShowModal(false)
                      setFormData({ name: '', description: '' })
                    }
                  }}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Description
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Enter description (optional)"
                  rows={3}
                />
              </div>
            </div>
            <div className="flex gap-2 mt-6">
              <button
                onClick={handleSave}
                className="btn btn-primary flex-1"
                disabled={!formData.name.trim()}
              >
                {editingTaskManager ? 'Update' : 'Create'}
              </button>
              <button
                onClick={() => {
                  setShowModal(false)
                  setFormData({ name: '', description: '' })
                  setEditingTaskManager(null)
                }}
                className="btn btn-secondary"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tasks Modal */}
      {showTasksModal && selectedTaskManager && (
        <TaskManager
          taskManager={selectedTaskManager}
          initialStageId={navigateStageId}
          onClose={() => {
            setShowTasksModal(false)
            setSelectedTaskManager(null)
            setNavigateStageId(null)
          }}
          onTasksUpdate={(updatedTasks) => {
            // Update task manager stats
            const completed = updatedTasks.filter(t => t.is_completed || t.status === 'completed').length
            const total = updatedTasks.length
            const progress = total > 0 ? Math.round((completed / total) * 100) : 0
            
            setTaskManagers(prev => prev.map(tm => 
              tm.id === selectedTaskManager.id 
                ? { 
                    ...tm, 
                    task_count: total, 
                    completed_tasks: completed,
                    progress 
                  }
                : tm
            ))
            
            // Update selected task manager
            setSelectedTaskManager(prev => ({
              ...prev,
              task_count: total,
              completed_tasks: completed,
              progress
            }))
          }}
          token={token}
          showToast={showToast}
          currentUserRole={currentUserRole}
          currentUserId={currentUserId}
        />
      )}
    </div>
  )
}

