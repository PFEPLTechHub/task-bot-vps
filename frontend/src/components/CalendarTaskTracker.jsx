import React, { useMemo, useState, useEffect, useCallback } from 'react'
import { ArrowLeft, Edit2, ListTodo, Search, Trash2, X, ArrowRight, Check, Plus, Trash } from 'lucide-react'
import { TaskFormModal } from './TaskFormModal'
import * as api from '../services/api'

export function CalendarTaskTracker({
  onClose,
  tasks,
  teamMembers,
  projects,
  onTaskUpdate,
  onTaskDelete,
  token,
  showToast
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchFocused, setIsSearchFocused] = useState(false)
  const [selectedTaskId, setSelectedTaskId] = useState(null)
  const [editingTask, setEditingTask] = useState(null)
  const [showTaskForm, setShowTaskForm] = useState(false)
  const [tasksWithStages, setTasksWithStages] = useState({})
  const [loadingStages, setLoadingStages] = useState(null)
  
  // Debug: Log tasks to verify we're getting real data
  useEffect(() => {
    console.log('CalendarTaskTracker: Received tasks from Calendar:', tasks)
    console.log('CalendarTaskTracker: Number of tasks:', tasks?.length || 0)
  }, [tasks])

  // Ensure we're using the latest tasks prop
  useEffect(() => {
    if (tasks && tasks.length > 0) {
      console.log('CalendarTaskTracker: Tasks updated, count:', tasks.length)
      // Clear cached stages if task list changes significantly
      const currentTaskIds = new Set(tasks.map(t => t.id))
      setTasksWithStages(prev => {
        const filtered = {}
        Object.keys(prev).forEach(taskId => {
          if (currentTaskIds.has(Number(taskId))) {
            filtered[taskId] = prev[taskId]
          }
        })
        return filtered
      })
    }
  }, [tasks])

  const filteredTasks = useMemo(() => {
    if (!searchQuery.trim()) return tasks || []
    const query = searchQuery.toLowerCase().trim()
    return (tasks || []).filter(
      (task) =>
        task.title?.toLowerCase().includes(query) ||
        (task.description ? task.description.toLowerCase().includes(query) : false)
    )
  }, [tasks, searchQuery])

  const loadTaskStages = useCallback(async (taskId) => {
    try {
      setLoadingStages(taskId)
      const authToken = token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
      
      if (!authToken) {
        console.warn('CalendarTaskTracker: No auth token available')
        setLoadingStages(null)
        return
      }

      // Load existing stages from backend (same as TaskManager)
      let stagesData = []
      try {
        stagesData = await api.getTaskManagerStages(taskId, authToken)
      } catch (error) {
        console.error('Error loading stages from backend:', error)
        stagesData = []
      }

      // Load tasks (same as TaskManager)
      let tasksData = []
      try {
        tasksData = await api.getTaskManagerTasks(taskId, authToken)
      } catch (taskError) {
        console.error('Error loading tasks:', taskError)
        tasksData = []
      }

      // Extract unique stage IDs from tasks (same as TaskManager)
      const stageIdsFromTasks = new Set()
      tasksData.forEach(task => {
        if (task.stage_id) {
          stageIdsFromTasks.add(task.stage_id)
        }
      })

      // Create stages for any stage IDs found in tasks that don't exist yet (same as TaskManager)
      const existingStageIds = new Set(stagesData.map(s => s.id))
      const stagesToCreate = []
      
      stageIdsFromTasks.forEach(stageId => {
        if (!existingStageIds.has(stageId)) {
          const maxOrder = stagesData.length > 0 
            ? Math.max(...stagesData.map(s => s.order || 0))
            : 0
          
          const newStage = {
            id: stageId,
            name: `Stage ${stagesData.length + stagesToCreate.length + 1}`,
            order: maxOrder + stagesToCreate.length + 1,
            enable_tracker: true
          }
          stagesToCreate.push(newStage)
        }
      })

      // Save any new stages (same as TaskManager)
      if (authToken && stagesToCreate.length > 0) {
        for (const stage of stagesToCreate) {
          try {
            const savedStage = await api.saveTaskManagerStage(taskId, stage, authToken)
            stagesData.push(savedStage)
          } catch (error) {
            console.error('Error saving stage:', error)
            stagesData.push(stage)
          }
        }
      }

      // If no stages exist at all, create a default stage (same as TaskManager)
      if (stagesData.length === 0 && stageIdsFromTasks.size === 0 && authToken) {
        try {
          const defaultStage = {
            name: 'Stage 1',
            order: 1,
            enable_tracker: true
          }
          const savedStage = await api.saveTaskManagerStage(taskId, defaultStage, authToken)
          stagesData = [savedStage]
        } catch (error) {
          console.error('Error creating default stage:', error)
        }
      }

      // Sort stages by order (same as TaskManager)
      const sortedStages = stagesData.sort((a, b) => (a.order || 0) - (b.order || 0))

      // Group tasks by stage using stage_id (same as TaskManager)
      const stagesWithTasks = sortedStages.map(stage => {
        // Filter tasks by stage_id (same as TaskManager uses)
        const stageTasks = tasksData
          .filter(task => task.stage_id === stage.id)
          .map(task => {
            // Clean description (same as TaskManager)
            const cleanDescription = task.description?.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/, '').trim() || task.description
            return {
              id: task.id,
              description: cleanDescription,
              assign_to_id: task.employee_id,
              assign_to_name: task.employee_name || task.employee_first_name || task.employee_username,
              due_date: task.due_date,
              status: task.status,
              priority: task.priority,
              completed_at: task.completed_at,
              is_completed: task.is_completed || (task.status || '').toLowerCase() === 'completed',
              cc_user_ids: task.ccUsers?.map(u => u.id) || [],
              stage_id: task.stage_id
            }
          })
        
        return {
          id: stage.id,
          label: stage.name,
          name: stage.name,
          due_date: '',
          completed: stageTasks.length > 0 && stageTasks.every(t => t.is_completed || (t.status || '').toLowerCase() === 'completed'),
          tasks: stageTasks
        }
      })
      
      const taskWithStages = {
        ...tasks.find(t => t.id === taskId),
        stages: stagesWithTasks
      }
      
      setTasksWithStages((prev) => ({
        ...prev,
        [taskId]: taskWithStages
      }))
      
      onTaskUpdate(taskWithStages)
    } catch (error) {
      console.error('Error loading task stages:', error)
      showToast?.('error', 'Load Failed', 'Failed to load task stages')
    } finally {
      setLoadingStages(null)
    }
  }, [token, tasks, onTaskUpdate, showToast])

  useEffect(() => {
    if (selectedTaskId) {
      const task = tasks.find((t) => t.id === selectedTaskId)
      if (task && (!task.stages || task.stages.length === 0)) {
        if (!tasksWithStages[selectedTaskId]) {
          loadTaskStages(selectedTaskId)
        }
      }
    }
  }, [selectedTaskId, tasks, tasksWithStages, loadTaskStages])

  const selectedTask = useMemo(() => {
    if (!selectedTaskId) return null
    const task = tasks.find((task) => task.id === selectedTaskId)
    if (!task) return null
    return tasksWithStages[selectedTaskId] || task
  }, [selectedTaskId, tasks, tasksWithStages])

  const handleStageDataUpdate = useCallback(
    (updatedStages) => {
      if (!selectedTaskId) return

      setTasksWithStages((prev) => {
        const existing = prev[selectedTaskId]
        const baseTask = existing || selectedTask || tasks.find((task) => task.id === selectedTaskId)
        if (!baseTask) {
          return prev
        }
        const updatedTask = {
          ...baseTask,
          stages: updatedStages
        }
        onTaskUpdate(updatedTask)
        return {
          ...prev,
          [selectedTaskId]: updatedTask
        }
      })
    },
    [selectedTaskId, selectedTask, tasks, onTaskUpdate]
  )

  const handleDragStart = (event, task) => {
    console.log('CalendarTaskTracker: Drag start for task:', task.id, task.title)
    event.dataTransfer.setData('tracker-task-id', String(task.id))
    event.dataTransfer.effectAllowed = 'move'
    // Also set as text/plain for better compatibility
    event.dataTransfer.setData('text/plain', String(task.id))
  }

  const handleEditTask = (task) => {
    setEditingTask(task)
    setShowTaskForm(true)
  }

  const handleCreateTask = () => {
    setEditingTask(null)
    setShowTaskForm(true)
  }

  const handleTaskModalClose = () => {
    setShowTaskForm(false)
    setEditingTask(null)
  }

  const handleTaskSave = (data) => {
    if (editingTask) {
      const updatedTask = {
        ...editingTask,
        description: data.description,
        assign_to_id: data.assign_to_id ?? editingTask.assign_to_id,
        assign_to_name: data.assign_to || editingTask.assign_to_name,
        due_date: data.due_date || editingTask.due_date,
        priority: data.priority || editingTask.priority,
        project_id: data.project_id ? Number(data.project_id) : editingTask.project_id,
        cc_user_ids: data.cc_user_ids || editingTask.cc_user_ids
      }
      onTaskUpdate(updatedTask)
      setSelectedTaskId(updatedTask.id)
    } else {
      const newTask = {
        id: Date.now(),
        title: data.description?.slice(0, 40) || 'New Task',
        description: data.description,
        status: 'in_progress',
        assign_to_id: data.assign_to_id ?? undefined,
        assign_to_name: data.assign_to || undefined,
        due_date: data.due_date || undefined,
        priority: data.priority || 'medium',
        project_id: data.project_id ? Number(data.project_id) : undefined,
        cc_user_ids: data.cc_user_ids || [],
        stages: []
      }
      onTaskUpdate(newTask)
      setSelectedTaskId(newTask.id)
    }
    handleTaskModalClose()
  }

  const handleTaskRemove = (taskId) => {
    if (window.confirm('Delete this task?')) {
      onTaskDelete(taskId)
      if (selectedTaskId === taskId) {
        setSelectedTaskId(null)
      }
    }
  }

  const statsForTask = (task) => {
    // First, try to use the stats from the API if available (same as TaskManager approach)
    // These are calculated server-side and are always accurate
    if (task.task_count !== undefined && task.completed_tasks !== undefined) {
      const totalCount = task.task_count || 0
      const completedCount = task.completed_tasks || 0
      const progress = task.progress !== undefined ? task.progress : (totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0)
      return { completedCount, totalCount, progress, lastCompleted: null, nextTask: null }
    }
    
    // Fallback: Calculate from loaded stages (if available)
    const stages = task.stages || []
    if (!stages.length) {
      return { completedCount: 0, totalCount: 0, progress: task.status === 'completed' ? 100 : 0, lastCompleted: null, nextTask: null }
    }
    
    // Calculate stats based on TASKS, not stages (same as TaskManager)
    // Get all tasks from all stages
    const allTasks = stages.flatMap(stage => stage.tasks || [])
    const totalCount = allTasks.length
    const completedCount = allTasks.filter(t => t.is_completed || (t.status || '').toLowerCase() === 'completed').length
    const progress = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0
    
    // Find last completed stage and next incomplete stage
    const completedStages = stages.filter((stage) => {
      const stageTasks = stage.tasks || []
      return stageTasks.length > 0 && stageTasks.every(t => t.is_completed || (t.status || '').toLowerCase() === 'completed')
    })
    const lastCompleted = completedStages[completedStages.length - 1] || null
    const nextTask = stages.find((stage) => {
      const stageTasks = stage.tasks || []
      return stageTasks.length > 0 && !stageTasks.every(t => t.is_completed || (t.status || '').toLowerCase() === 'completed')
    }) || null
    
    return { completedCount, totalCount, progress, lastCompleted, nextTask }
  }

  if (selectedTaskId && selectedTask) {
    const isLoading = loadingStages === selectedTask.id && (!selectedTask.stages || selectedTask.stages.length === 0)
    return (
      <TaskDetailView
        task={selectedTask}
        teamMembers={teamMembers}
        projects={projects}
        onBack={() => setSelectedTaskId(null)}
        onEdit={() => handleEditTask(selectedTask)}
        onDelete={() => handleTaskRemove(selectedTask.id)}
        onStageUpdate={handleStageDataUpdate}
        isLoading={isLoading}
        token={token}
        showToast={showToast}
      />
    )
  }

  return (
    <div className="flex max-h-[600px] flex-col bg-gray-50">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <ListTodo size={20} className="text-blue-600" />
          <h2 className="text-lg font-bold text-gray-900">Task Tracker</h2>
          {tasks && tasks.length > 0 && (
            <span className="text-xs text-gray-500">({tasks.length} task manager{tasks.length !== 1 ? 's' : ''})</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-2">
              <Search size={16} className={isSearchFocused ? 'text-blue-600' : 'text-gray-400'} />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => setIsSearchFocused(false)}
              placeholder="Search tasks..."
              className={`w-48 rounded-lg border px-8 py-1.5 text-xs outline-none transition-all ${
                isSearchFocused
                  ? 'border-blue-300 bg-white shadow'
                  : 'border-gray-300 bg-gray-50 hover:bg-white'
              }`}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute inset-y-0 right-0 flex items-center rounded-r-lg px-2 text-gray-500 transition hover:text-gray-700"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
          <button
            onClick={onClose}
            className="rounded-full border border-gray-300 p-1.5 text-gray-600 transition-all duration-200 hover:bg-gray-100 hover:scale-110 active:scale-95"
          >
            <ArrowLeft size={16} />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4">
        {!tasks || tasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-gray-500">
            <ListTodo size={48} className="mb-4 text-gray-300" />
            <p className="text-sm">No task managers found</p>
            <p className="text-xs text-gray-400 mt-1">Create task managers in the Task Tracker page</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {filteredTasks.map((task) => {
              const stats = statsForTask(task)
              return (
                <div
                  key={task.id}
                  draggable
                  onDragStart={(event) => {
                    handleDragStart(event, task)
                    event.currentTarget.classList.add('opacity-50', 'scale-95')
                  }}
                  onDragEnd={(event) => {
                    event.currentTarget.classList.remove('opacity-50', 'scale-95')
                  }}
                  onClick={() => setSelectedTaskId(task.id)}
                  className="group cursor-pointer rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-all duration-200 hover:scale-[1.02] hover:shadow-md active:cursor-grabbing"
                >
                  <div className="mb-3">
                    <h3 className="text-base font-bold text-gray-900">{task.title}</h3>
                    {task.description && (
                      <p className="mt-1 text-sm text-gray-500">{task.description}</p>
                    )}
                  </div>

                  <div className="mb-3 flex items-center justify-between">
                    {stats.completedCount > 0 ? (
                      <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
                        <Check size={14} className="text-green-600" />
                        <span className="text-sm text-gray-700">{stats.completedCount} completed</span>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
                        <span className="text-sm text-gray-500">No completed tasks</span>
                      </div>
                    )}
                    {stats.totalCount > 0 && (
                      <div className="flex items-center gap-2 text-sm text-gray-700">
                        <span>{stats.totalCount} total</span>
                      </div>
                    )}
                  </div>

                  <div className="mb-2">
                    <div className="mb-1 h-2 w-full rounded-full bg-gray-200">
                      <div
                        className="h-2 rounded-full bg-blue-600 transition-all duration-500"
                        style={{ width: `${stats.progress}%` }}
                      />
                    </div>
                    <p className="text-xs text-gray-500">{stats.progress}% complete</p>
                  </div>

                  <div className="flex items-center justify-between">
                    <p className="text-xs text-gray-500">{stats.totalCount} tasks</p>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          handleEditTask(task)
                        }}
                        className="rounded-full p-1.5 text-gray-400 transition-all duration-200 hover:bg-blue-50 hover:text-blue-600 hover:scale-110 active:scale-95"
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          handleTaskRemove(task.id)
                        }}
                        className="rounded-full p-1.5 text-gray-400 transition-all duration-200 hover:bg-red-50 hover:text-red-600 hover:scale-110 active:scale-95"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {showTaskForm && (
        <TaskFormModal
          task={editingTask ? {
            description: editingTask.description || '',
            assign_to: editingTask.assign_to_name || '',
            assign_to_id: editingTask.assign_to_id || null,
            due_date: editingTask.due_date || '',
            priority: editingTask.priority || 'medium',
            project_id: editingTask.project_id || null,
            cc_user_ids: editingTask.cc_user_ids || []
          } : null}
          onClose={handleTaskModalClose}
          onSave={handleTaskSave}
          onDelete={editingTask ? () => handleTaskRemove(editingTask.id) : null}
          taskNumber={editingTask?.id}
          team={teamMembers}
          projects={projects}
          token={token}
        />
      )}
    </div>
  )
}

function TaskDetailView({
  task,
  teamMembers,
  projects,
  onBack,
  onEdit,
  onDelete,
  onStageUpdate,
  isLoading = false,
  token,
  showToast
}) {
  const [stagesData, setStagesData] = useState(task.stages || [])
  const [stageModal, setStageModal] = useState(null)

  useEffect(() => {
    setStagesData(task.stages || [])
  }, [task])

  const updateStages = useCallback(
    (updater) => {
      setStagesData((prev) => {
        const next = updater(prev)
        onStageUpdate?.(next)
        return next
      })
    },
    [onStageUpdate]
  )

  const totalTasks = stagesData.reduce((sum, stage) => sum + (stage.tasks?.length || 0), 0)
  const completedTasks = stagesData.reduce(
    (sum, stage) => sum + (stage.tasks?.filter((t) => t.is_completed || (t.status || '').toLowerCase() === 'completed').length || 0),
    0
  )
  const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0

  const handleAddStage = () => {
    alert('Adding stages is not available yet. Please use the Task Tracker page.')
  }

  const handleRemoveStage = (stageId) => {
    alert('Removing stages is not available yet. Please use the Task Tracker page.')
  }

  const openStageTaskModal = (stageId, stageTask, isNew = false) => {
    setStageModal({
      stageId,
      task: stageTask,
      isNew
    })
  }

  const handleAddTaskToStage = (stageId) => {
    alert('Creating new tracker tasks from this module is coming soon.')
  }

  const handleStageTaskSave = async (formData) => {
    if (!stageModal) return
    if (stageModal.isNew) {
      alert('Creating new tracker tasks is not available yet.')
      return
    }

    const authToken = token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
    const stageNumber = stageModal.stageId || 0
    const cleanDescription = (formData.description || '').trim()
    
    // The API function will add the tag if missing, but we need to ensure it's there
    const stageTag = `[TaskManager:${task.id} Stage:${stageNumber} Task]`
    const descriptionWithTag = cleanDescription.includes('[TaskManager:') 
      ? cleanDescription 
      : `${cleanDescription} ${stageTag}`.trim()

    const payload = {
      description: descriptionWithTag,
      employee_id: formData.assign_to_id ?? null,
      assign_to_id: formData.assign_to_id ?? null,
      due_date: formData.due_date || null,
      priority: formData.priority || stageModal.task.priority || 'medium',
      status: formData.status || stageModal.task.status || 'pending',
      project_id: formData.project_id ? Number(formData.project_id) : null,
      cc_user_ids: formData.cc_user_ids || stageModal.task.cc_user_ids || []
    }

    try {
      const saved = await api.updateTaskManagerTask(task.id, stageModal.task.id, payload, authToken)
      const updatedTask = {
        ...stageModal.task,
        id: saved.id,
        description: cleanDescription,
        assign_to_id: saved.employee_id ?? payload.assign_to_id ?? null,
        assign_to_name: formData.assign_to || stageModal.task.assign_to_name,
        due_date: saved.due_date || payload.due_date || '',
        status: saved.status || payload.status,
        priority: saved.priority || payload.priority,
        cc_user_ids: payload.cc_user_ids,
        is_completed: saved.is_completed || (saved.status || '').toLowerCase() === 'completed' || false
      }

      updateStages((prev) =>
        prev.map((stage) => {
          if (stage.id !== stageModal.stageId) return stage
          const tasks = stage.tasks ? [...stage.tasks] : []
          const idx = tasks.findIndex((t) => t.id === stageModal.task.id)
          if (idx >= 0) {
            tasks[idx] = { ...tasks[idx], ...updatedTask }
          } else {
            tasks.push(updatedTask)
          }
          // Stage is completed if all tasks are completed (same as TaskManager logic)
          const completed = tasks.length > 0 && tasks.every((t) => t.is_completed || (t.status || '').toLowerCase() === 'completed')
          return {
            ...stage,
            tasks,
            completed
          }
        })
      )
      setStageModal(null)
      showToast?.('success', 'Saved', 'Task updated successfully')
      
      // Trigger parent to refresh task data
      if (onStageUpdate) {
        // The updateStages callback already calls onStageUpdate, so this will propagate
        // But we also want to make sure the main task list refreshes
        onStageUpdate(stagesData)
      }
    } catch (error) {
      console.error('Failed to save tracker task:', error)
      showToast?.('error', 'Save Failed', error?.message || 'Failed to save task. Please try again.')
    }
  }

  const handleStageTaskDelete = async () => {
    if (!stageModal) return
    if (!window.confirm('Delete this task?')) return
    try {
      const authToken = token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
      await api.deleteTaskManagerTask(task.id, stageModal.task.id, authToken)
      updateStages((prev) =>
        prev.map((stage) => {
          if (stage.id !== stageModal.stageId) return stage
          const tasks = (stage.tasks || []).filter((t) => t.id !== stageModal.task.id)
          return {
            ...stage,
            tasks,
            completed: tasks.length > 0 && tasks.every((t) => (t.status || '').toLowerCase() === 'completed')
          }
        })
      )
      setStageModal(null)
      showToast?.('success', 'Deleted', 'Task deleted successfully')
    } catch (error) {
      console.error('Failed to delete tracker task:', error)
      showToast?.('error', 'Delete Failed', error?.message || 'Failed to delete task. Please try again.')
    }
  }

  const formatDate = (value) => {
    if (!value) return '—'
    const date = new Date(value)
    if (isNaN(date.getTime())) return '—'
    return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
  }

  const getAssigneeName = (stageTask) => {
    if (stageTask.assign_to_name) return stageTask.assign_to_name
    if (stageTask.assign_to_id) {
      const member = teamMembers.find((m) => m.id === stageTask.assign_to_id)
      if (member) return member.name || member.username || `User ${member.id}`
    }
    return '—'
  }

  if (isLoading) {
    return (
      <div className="flex max-h-[600px] flex-col bg-white">
        <header className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="rounded-full p-2 text-gray-600 transition-all duration-200 hover:bg-gray-100 hover:scale-110 active:scale-95"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h2 className="text-xl font-bold text-gray-900">{task.title}</h2>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleAddStage}
              className="flex items-center gap-2 rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition-all duration-200 hover:bg-blue-500 hover:scale-105"
            >
              <Plus size={14} /> Add Stage
            </button>
            <button
              onClick={onBack}
              className="rounded-full p-2 text-gray-600 transition-all duration-200 hover:bg-gray-100 hover:scale-110 active:scale-95"
            >
              <X size={18} />
            </button>
          </div>
        </header>
        <div className="flex flex-1 items-center justify-center p-8">
          <div className="text-center">
            <div className="mb-4 inline-block h-8 w-8 animate-spin rounded-full border-b-2 border-blue-600"></div>
            <p className="text-gray-600">Loading stages...</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex max-h-[600px] flex-col bg-white">
      <header className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="rounded-full p-2 text-gray-600 transition-all duration-200 hover:bg-gray-100 hover:scale-110 active:scale-95"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <p className="text-xs uppercase tracking-widest text-gray-400">{task.title}</p>
            <h2 className="text-xl font-bold text-gray-900">{task.description || 'Untitled task'}</h2>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleAddStage}
            className="flex items-center gap-2 rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition-all duration-200 hover:bg-blue-500 hover:scale-105"
          >
            <Plus size={14} /> Add Stage
          </button>
          <button
            onClick={onBack}
            className="rounded-full p-2 text-gray-600 transition-all duration-200 hover:bg-gray-100 hover:scale-110 active:scale-95"
          >
            <X size={18} />
          </button>
        </div>
      </header>

      <div className="border-b border-gray-200 bg-gray-50 px-6 py-3">
        <div className="mb-2 flex items-center justify-between text-sm font-semibold text-gray-700">
          <span>
            Progress {completedTasks} / {totalTasks} ({progress}%)
          </span>
          <button
            onClick={onEdit}
            className="text-xs font-semibold text-blue-600 transition hover:text-blue-500"
          >
            Edit task details
          </button>
        </div>
        <div className="h-2 w-full rounded-full bg-gray-200">
          <div
            className="h-2 rounded-full bg-blue-600 transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        {stagesData.length === 0 && (
          <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-center text-sm text-gray-500">
            No stages yet. Click "Add Stage" to create one.
          </div>
        )}
        {stagesData.map((stage, index) => {
          const tasks = stage.tasks || []
          return (
            <div key={stage.id} className="mb-5 rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">
                    Stage {index + 1}
                  </p>
                  <h3 className="text-lg font-bold text-gray-900">{stage.label || `Stage ${index + 1}`}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                    {tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}
                  </span>
                  <button
                    onClick={() => handleAddTaskToStage(stage.id)}
                    className="flex items-center gap-1 rounded-full border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-600 transition-all duration-200 hover:bg-blue-50"
                  >
                    <Plus size={14} /> Add Task
                  </button>
                  <button
                    onClick={() => handleRemoveStage(stage.id)}
                    className="flex items-center gap-1 rounded-full border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 transition-all duration-200 hover:bg-red-50"
                  >
                    <Trash size={14} /> Delete
                  </button>
                </div>
              </div>

              {tasks.length === 0 ? (
                <div className="px-5 py-6 text-sm text-gray-500">
                  No tasks yet. Click "Add Task" to create one.
                </div>
              ) : (
                <div className="overflow-hidden rounded-b-2xl">
                  <table className="min-w-full divide-y divide-gray-100">
                    <thead className="bg-gray-50 text-left text-[11px] font-semibold uppercase tracking-widest text-gray-500">
                      <tr>
                        <th className="px-4 py-3">#</th>
                        <th className="px-4 py-3">Description</th>
                        <th className="px-4 py-3">Person Name</th>
                        <th className="px-4 py-3">Due Date</th>
                        <th className="px-4 py-3">Completion Date</th>
                        <th className="px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 bg-white text-sm text-gray-700">
                      {tasks.map((taskItem, idx) => {
                        const completionDate =
                          taskItem.completed_at ||
                          ((taskItem.status || '').toLowerCase() === 'completed' ? taskItem.due_date : null)
                        
                        const dueDate = taskItem.due_date || taskItem.dueDate || taskItem.date || null
                        
                        return (
                          <tr
                            key={taskItem.id}
                            className="transition-colors hover:bg-gray-50"
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className="text-gray-400">⋮⋮</span>
                                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700">
                                  {idx + 1}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-sm font-medium text-gray-900">
                              {taskItem.description || 'Untitled task'}
                            </td>
                            <td className="px-4 py-3">{getAssigneeName(taskItem)}</td>
                            <td className="px-4 py-3">{formatDate(dueDate)}</td>
                            <td className="px-4 py-3">{formatDate(completionDate)}</td>
                            <td className="px-4 py-3">
                              <button
                                onClick={() => openStageTaskModal(stage.id, taskItem, false)}
                                className="rounded-full p-1.5 text-gray-400 transition-all duration-200 hover:bg-blue-50 hover:text-blue-600"
                              >
                                <Edit2 size={14} />
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {stageModal && (
        <TaskFormModal
          task={{
            description: stageModal.task.description || '',
            assign_to: stageModal.task.assign_to_name || '',
            assign_to_id: stageModal.task.assign_to_id || null,
            due_date: stageModal.task.due_date || '',
            priority: stageModal.task.priority || 'medium',
            project_id: null,
            cc_user_ids: stageModal.task.cc_user_ids || []
          }}
          onClose={() => setStageModal(null)}
          onSave={handleStageTaskSave}
          {...(!stageModal.isNew ? { onDelete: handleStageTaskDelete } : {})}
          taskNumber={stageModal.task.id}
          team={teamMembers}
          projects={projects}
          token={token}
        />
      )}
    </div>
  )
}

