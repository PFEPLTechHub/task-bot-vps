import React, { useState, useEffect } from 'react'
import { Plus, X, GripVertical, Trash2, ArrowLeft } from 'lucide-react'
import {
  DndContext,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import {
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { TaskFormModal } from './TaskFormModal'
import {
  getTaskManagerStages,
  saveTaskManagerStage,
  deleteTaskManagerStage,
  getTaskManagerTasks,
  createTaskManagerTask,
  updateTaskManagerTask,
  deleteTaskManagerTask,
  getStageName,
  fetchTeam,
  fetchProjects,
  fetchTasks
} from '../services/api'
import { submitTaskCompletion } from '../services/api'

// Utility function to clean task descriptions by removing internal tags
const cleanTaskDescription = (description) => {
  if (!description || typeof description !== 'string') return description || ''
  // Remove [TaskManager:ID Stage:ID Task] tag from end of description
  return description.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/g, '').trim() || description
}

// Sortable Task Row Component (for table)
function SortableTaskRow({ 
  task, 
  index, 
  onToggle, 
  onEdit, 
  formatDate,
  isEmployee = false,
  currentUserId = null
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const handleRowClick = (e) => {
    // Don't trigger edit if clicking on drag handle
    if (e.target.closest('[data-drag-handle]')) {
      return
    }
    // For employees: only allow editing their own tasks, but allow viewing all
    // For managers: allow editing all tasks
    if (isEmployee && currentUserId && task.employee_id !== currentUserId) {
      // Employee viewing someone else's task - view only
      onEdit(task)
    } else {
      // Employee's own task or manager - allow edit
      onEdit(task)
    }
  }

  // Check if employee can interact with this task
  const canInteract = !isEmployee || !currentUserId || task.employee_id === currentUserId

  return (
    <tr
      ref={setNodeRef}
      style={style}
      onClick={handleRowClick}
      className={`border-b border-gray-200 transition-all ${
        canInteract ? 'cursor-pointer hover:bg-gray-50' : 'cursor-default opacity-75'
      } ${
        task.is_completed ? 'bg-green-50' : 'bg-white'
      } ${isDragging ? 'shadow-lg' : ''} ${
        !canInteract ? 'bg-gray-50' : ''
      }`}
    >
      {/* Drag Handle */}
      <td className="px-4 py-4 w-12 align-top">
        {!isEmployee && (
          <div
            {...attributes}
            {...listeners}
            data-drag-handle
            className="cursor-grab active:cursor-grabbing text-gray-400 hover:text-gray-600 transition-colors p-1 hover:bg-gray-100 rounded inline-block"
            style={{ touchAction: 'none' }}
          >
            <GripVertical size={16} />
          </div>
        )}
      </td>

      {/* Task Number */}
      <td className="px-4 py-4 w-16 text-center align-top">
        <div className="w-6 h-6 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center text-xs font-semibold mx-auto">
          {index + 1}
        </div>
      </td>

      {/* Description */}
      <td className="px-4 py-4 align-top min-w-[400px]">
        <div className="flex items-start gap-2">
          <span className={`text-sm whitespace-pre-line ${task.is_completed ? 'text-gray-500 line-through' : 'text-gray-900 font-medium'}`}>
            {cleanTaskDescription(task.description)}
          </span>
          {!canInteract && (
            <span className="text-xs text-gray-400 bg-gray-200 px-2 py-0.5 rounded" title="View only - This task is assigned to someone else">
              View Only
            </span>
          )}
        </div>
      </td>

      {/* Person Name (Assign To) */}
      <td className="px-4 py-4 align-top min-w-[150px]">
        <span className="text-sm text-gray-700">{task.assign_to_name || '-'}</span>
      </td>

      {/* Completion Date */}
      <td className="px-4 py-4 align-top min-w-[150px]">
        {task.is_completed && task.completed_at ? (
          <span className="text-sm text-green-600">
            {formatDate(task.completed_at)}
          </span>
        ) : (
          <span className="text-sm text-gray-400">-</span>
        )}
      </td>
    </tr>
  )
}

// Stage Component (Vertical layout with table)
function StageSection({ 
  stage, 
  tasks, 
  onAddTask, 
  onEditTask, 
  onToggleTask, 
  onDeleteTask,
  onDeleteStage,
  onToggleTracker,
  formatDate,
  activeId,
  isEmployee = false,
  currentUserId = null
}) {
  // Sort tasks by task_order within the stage, then by id as fallback
  // Treat task_order 0 as "unset" and put it at the end
  const stageTasks = tasks
    .filter(t => t.stage_id === stage.id)
    .sort((a, b) => {
      const orderA = a.task_order && a.task_order > 0 ? a.task_order : 999999
      const orderB = b.task_order && b.task_order > 0 ? b.task_order : 999999
      if (orderA !== orderB) {
        return orderA - orderB
      }
      // Fallback to id if task_order is same (for tasks with order 0, newer tasks come last)
      return (a.id || 0) - (b.id || 0)
    })
  const {
    setNodeRef,
    isOver,
  } = useSortable({ 
    id: `stage-${stage.id}`,
    data: { type: 'stage', stage }
  })
  
  return (
    <div 
      id={`stage-${stage.id}`}
      ref={setNodeRef}
      className={`mb-6 bg-white rounded-lg border border-gray-200 transition-colors ${
        isOver ? 'border-blue-300 shadow-md' : ''
      }`}
    >
      {/* Stage Header */}
      <div className="bg-gray-50 px-6 py-4 border-b border-gray-200">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h3 className="text-lg font-semibold text-gray-900">{stage.name}</h3>
            {/* Tracker Toggle - Hidden for now as it's not being used */}
            {/* <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={stage.enable_tracker !== undefined ? (stage.enable_tracker === 1 || stage.enable_tracker === true) : true}
                onChange={(e) => onToggleTracker?.(stage.id, e.target.checked)}
                className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
              />
              <span className="text-xs text-gray-600">Tracker</span>
            </label> */}
          </div>
          <div className="flex items-center gap-2 mr-4">
            {!isEmployee && (
              <button
                onClick={() => onAddTask(stage.id)}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2"
              >
                <Plus size={16} />
                Add Task
              </button>
            )}
            <span className="text-sm text-gray-500 bg-white px-4 py-2 rounded border border-gray-200">
              {stageTasks.length} task{stageTasks.length !== 1 ? 's' : ''}
            </span>
            {!isEmployee && stageTasks.length === 0 && onDeleteStage && (
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onDeleteStage(stage.id)
                }}
                className="px-3 py-2 text-red-600 border border-red-300 rounded-lg hover:bg-red-50 transition-colors flex items-center gap-2"
                title="Delete empty stage"
              >
                <Trash2 size={16} />
                Delete
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tasks Table */}
      <div className="overflow-x-auto overflow-y-visible">
        <table className="w-full table-auto" style={{ minWidth: '800px' }}>
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-12"></th>
              <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider w-16">#</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider min-w-[400px]">Description</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider min-w-[150px]">Person Name</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider min-w-[150px]">Completion Date</th>
            </tr>
          </thead>
          <tbody>
            <SortableContext
              items={stageTasks.map(task => task.id)}
              strategy={verticalListSortingStrategy}
            >
              {stageTasks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-400">
                    No tasks yet. Click "Add Task" to create one.
                  </td>
                </tr>
              ) : (
                stageTasks.map((task, index) => (
                  <SortableTaskRow
                    key={task.id}
                    task={task}
                    index={index}
                    onToggle={onToggleTask}
                    onEdit={onEditTask}
                    formatDate={formatDate}
                    isEmployee={isEmployee}
                    currentUserId={currentUserId}
                  />
                ))
              )}
            </SortableContext>
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function TaskManager({ taskManager, onClose, onTasksUpdate, team = [], projects = [], token, showToast, initialStageId = null, currentUserRole, currentUserId }) {
  // Check if user is employee (read-only access)
  const isEmployee = currentUserRole === 3 || currentUserRole === 'employee' || currentUserRole === 'EMPLOYEE'
  const [stages, setStages] = useState([])
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [teamData, setTeamData] = useState([])
  const [projectsData, setProjectsData] = useState([])
  const [showTaskForm, setShowTaskForm] = useState(false)
  const [editingTask, setEditingTask] = useState(null)
  const [selectedStageId, setSelectedStageId] = useState(null)
  const [activeId, setActiveId] = useState(null)

  // Get auth token helper
  const getAuthToken = () => {
    return token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
  }

  // Track stages changes for debugging
  useEffect(() => {
    console.log('Stages state changed:', stages.length, 'stages', stages.map(s => ({ id: s.id, name: s.name })))
  }, [stages])

  // Scroll to initial stage when stages are loaded
  useEffect(() => {
    if (initialStageId && stages.length > 0 && !loading) {
      // Small delay to ensure DOM is rendered
      setTimeout(() => {
        const stageElement = document.getElementById(`stage-${initialStageId}`)
        if (stageElement) {
          stageElement.scrollIntoView({ behavior: 'smooth', block: 'start' })
          // Highlight the stage briefly
          stageElement.classList.add('ring-2', 'ring-blue-500', 'ring-offset-2')
          setTimeout(() => {
            stageElement.classList.remove('ring-2', 'ring-blue-500', 'ring-offset-2')
          }, 2000)
        }
      }, 300)
    }
  }, [initialStageId, stages, loading])

  // Prevent body scroll when TaskManager is open
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  // Load data on mount
  useEffect(() => {
    // Only load if taskManager and taskManager.id exist
    if (taskManager && taskManager.id) {
      console.log('TaskManager mounted/updated, taskManager.id:', taskManager.id)
      loadData()
      loadTeamAndProjects()
    } else {
      console.warn('TaskManager: taskManager or taskManager.id is missing', taskManager)
    }
  }, [taskManager?.id])

  const loadData = async () => {
    try {
      console.log('loadData called, taskManager:', taskManager)
      setLoading(true)
      
      // Ensure taskManager.id exists
      if (!taskManager || !taskManager.id) {
        console.error('TaskManager: taskManager.id is missing', taskManager)
        showToast?.('error', 'Invalid Task Manager', 'Task manager ID is missing')
        setLoading(false)
        return
      }

      const authToken = getAuthToken()
      if (!authToken) {
        console.warn('No auth token, but will still try to load stages from localStorage')
        // Don't return early - we can still load stages from localStorage
      }

      // Load existing stages from backend
      let stagesData = []
      if (authToken) {
        try {
          stagesData = await getTaskManagerStages(taskManager.id, authToken)
        } catch (error) {
          console.error('Error loading stages from backend:', error)
          // Fallback to empty array if backend fails
          stagesData = []
        }
      }
      
      // Debug: Check localStorage directly
      const debugKey = `task_manager_${taskManager.id}_stages`
      const debugRaw = localStorage.getItem(debugKey)
      console.log('DEBUG localStorage check:')
      console.log('  Key:', debugKey)
      console.log('  Raw value:', debugRaw)
      console.log('  Parsed stages:', stagesData)
      console.log('  Stages count:', stagesData.length)
      
      console.log('Loaded stages from localStorage:', stagesData.length, 'stages for taskManager.id:', taskManager.id)

      // Load tasks to extract stage IDs from task tags
      // If this fails, we still have the stages from localStorage
      let tasksData = []
      if (authToken) {
        try {
          tasksData = await getTaskManagerTasks(taskManager.id, authToken)
          setTasks(tasksData)
        } catch (taskError) {
          console.error('Error loading tasks, but preserving stages:', taskError)
          // Don't throw - we still want to show the stages even if tasks fail to load
          setTasks([])
        }
      } else {
        console.warn('No auth token, skipping task load but keeping stages')
        setTasks([])
      }

      // Extract unique stage IDs from tasks
      const stageIdsFromTasks = new Set()
      tasksData.forEach(task => {
        if (task.stage_id) {
          stageIdsFromTasks.add(task.stage_id)
        }
      })
      console.log('Stage IDs found in tasks:', Array.from(stageIdsFromTasks))

      // Create stages for any stage IDs found in tasks that don't exist yet
      const existingStageIds = new Set(stagesData.map(s => s.id))
      const stagesToCreate = []
      
      console.log('Existing stage IDs in localStorage:', Array.from(existingStageIds))
      
      stageIdsFromTasks.forEach(stageId => {
        if (!existingStageIds.has(stageId)) {
          // Find the highest order number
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
          console.log('Will create stage for task reference:', newStage)
        } else {
          console.log('Stage ID', stageId, 'already exists in localStorage')
        }
      })

      // Save any new stages
      if (authToken) {
        for (const stage of stagesToCreate) {
          try {
            const savedStage = await saveTaskManagerStage(taskManager.id, stage, authToken)
            stagesData.push(savedStage)
            console.log('Created and saved stage:', savedStage.id, savedStage.name)
          } catch (error) {
            console.error('Error saving stage:', error)
            // Still add to local state even if save fails
            stagesData.push(stage)
          }
        }
      }
      
      // IMPORTANT: For employees, show ALL stages in the task manager (even if they don't have tasks in them)
      // This gives them context of what comes before and after their tasks
      // For managers/admins, we also show all stages to manage the task manager properly
      // So we NEVER filter out stages - always show all stages from the backend
      console.log('Keeping all', stagesData.length, 'stages from backend (no filtering)')

      // If no stages exist at all (and no tasks with stage IDs), create a default stage
      if (stagesData.length === 0 && stageIdsFromTasks.size === 0 && authToken) {
        try {
          const defaultStage = {
            name: 'Stage 1',
            order: 1,
            enable_tracker: true
          }
          const savedStage = await saveTaskManagerStage(taskManager.id, defaultStage, authToken)
          stagesData = [savedStage]
          console.log('Created default stage (no existing stages found):', savedStage)
        } catch (error) {
          console.error('Error creating default stage:', error)
        }
      }

      // Sort stages by order
      const sortedStages = stagesData.sort((a, b) => (a.order || 0) - (b.order || 0))
      console.log('Final stages to set:', sortedStages.length, 'stages', sortedStages.map(s => ({ id: s.id, name: s.name })))
      
      // CRITICAL: Always set stages, even if empty (this ensures React state is updated)
      // This is important - if we don't call setStages, React won't re-render
      setStages(sortedStages)
      
      // Verify stages were set
      console.log('Stages state updated. Total stages:', sortedStages.length)
      console.log('Stage IDs:', sortedStages.map(s => s.id))
      
      // Double-check: If stages are empty but we had stages in localStorage, log a warning
      if (sortedStages.length === 0 && debugRaw) {
        console.warn('WARNING: Stages were loaded from localStorage but are now empty!')
        console.warn('  Original localStorage value:', debugRaw)
        console.warn('  Parsed stages:', stagesData)
      }
    } catch (error) {
      console.error('Error loading task manager data:', error)
      
      // Even if there's an error, try to load stages from backend as a fallback
      if (taskManager && taskManager.id) {
        try {
          const authToken = getAuthToken()
          if (authToken) {
            const fallbackStages = await getTaskManagerStages(taskManager.id, authToken)
            if (fallbackStages.length > 0) {
              console.log('Fallback: Loaded stages from backend after error:', fallbackStages.length, 'stages')
              setStages(fallbackStages.sort((a, b) => (a.order || 0) - (b.order || 0)))
            }
          }
        } catch (fallbackError) {
          console.error('Even fallback stage loading failed:', fallbackError)
        }
      }
      
      if (error.message === 'UNAUTHORIZED') {
        showToast?.('error', 'Session Expired', 'Your session has expired. Please get a new link from Telegram.')
      } else {
        showToast?.('error', 'Loading Failed', error.message || 'Failed to load tasks')
      }
    } finally {
      setLoading(false)
    }
  }

  const loadTeamAndProjects = async () => {
    try {
      const authToken = getAuthToken()
      if (!authToken) return

      const [team, projectsData] = await Promise.all([
        fetchTeam(authToken).catch(() => []),
        fetchProjects(authToken).catch(() => [])
      ])

      setTeamData(team || [])
      setProjectsData(projectsData || [])
    } catch (error) {
      console.error('Error loading team/projects:', error)
      setTeamData([])
      setProjectsData([])
    }
  }
  
  // Use provided team/projects or loaded data
  const finalTeam = team.length > 0 ? team : teamData
  const finalProjects = projects.length > 0 ? projects : projectsData

  // Calculate stats across all stages
  const stats = {
    total: tasks.length,
    completed: tasks.filter(t => t.is_completed).length,
    percentage: tasks.length > 0 ? Math.round((tasks.filter(t => t.is_completed).length / tasks.length) * 100) : 0
  }

  // Sensors for drag and drop
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  // Notify parent of task updates
  useEffect(() => {
    if (onTasksUpdate) {
      onTasksUpdate(tasks)
    }
  }, [tasks, onTasksUpdate])

  const handleDragStart = (event) => {
    setActiveId(event.active.id)
  }

  const handleDragEnd = async (event) => {
    const { active, over } = event
    setActiveId(null)

    if (!over) return

    const activeTask = tasks.find(t => t.id === active.id)
    if (!activeTask) return

    const authToken = getAuthToken()
    if (!authToken) {
      showToast?.('error', 'Authentication Required', 'Please authenticate to reorder tasks')
      return
    }

    // Check if dropped on a stage column (stage-{id} format)
    if (typeof over.id === 'string' && over.id.startsWith('stage-')) {
      const stageId = parseInt(over.id.replace('stage-', ''), 10)
      const targetStage = stages.find(s => s.id === stageId)
      if (targetStage && activeTask.stage_id !== stageId) {
        // Moving to a different stage - update stage tag and persist
        try {
          const cleanDescription = activeTask.description?.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/, '').trim() || activeTask.description || ''
          const tag = ` [TaskManager:${taskManager.id} Stage:${stageId} Task]`
          const newDescription = cleanDescription + tag

          await updateTaskManagerTask(taskManager.id, activeTask.id, {
            description: newDescription
          }, authToken)

          // Update UI
          setTasks(prev => prev.map(task => 
            task.id === active.id 
              ? { ...task, stage_id: stageId, description: newDescription }
              : task
          ))

          const targetStageName = targetStage.name || 'new stage'
          showToast?.('success', 'Task Moved', `Task moved to ${targetStageName}`)
          
          // Reload to get updated order
          await loadData()
        } catch (error) {
          console.error('Error moving task to stage:', error)
          showToast?.('error', 'Move Failed', error.message || 'Failed to move task')
          await loadData() // Reload to revert
        }
      }
      return
    }

    // Check if dropped on another task (reordering within same stage or moving to task's stage)
    const overTask = tasks.find(t => t.id === over.id)
    if (overTask) {
      if (activeTask.stage_id === overTask.stage_id) {
        // Reordering within same stage - persist order
        const stageTasks = tasks.filter(t => t.stage_id === activeTask.stage_id)
        const oldIndex = stageTasks.findIndex(t => t.id === active.id)
        const newIndex = stageTasks.findIndex(t => t.id === over.id)

        if (oldIndex !== newIndex) {
          const reorderedTasks = arrayMove(stageTasks, oldIndex, newIndex)
          
          // Optimistically update UI
          setTasks(prev => {
            const otherTasks = prev.filter(t => t.stage_id !== activeTask.stage_id)
            return [...otherTasks, ...reorderedTasks]
          })

          try {
            // Persist task_order for all tasks in this stage
            // Update task_order for each task based on its new position within the stage
            // Note: task_order is per employee, but we're ordering within stage regardless of employee
            // So we'll update task_order for each task individually
            const updatePromises = reorderedTasks.map((task, index) => 
              fetch(`/api/tasks/${task.id}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  task_order: index + 1,
                  token: authToken
                })
              })
            )

            await Promise.all(updatePromises)
            
            // Reload to ensure consistency
            await loadData()
          } catch (error) {
            console.error('Error persisting task order:', error)
            showToast?.('error', 'Reorder Failed', error.message || 'Failed to save task order')
            // Reload to revert
            await loadData()
          }
        }
      } else {
        // Moving to different stage (dropped on task in another stage) - update stage tag
        try {
          const cleanDescription = activeTask.description?.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/, '').trim() || activeTask.description || ''
          const tag = ` [TaskManager:${taskManager.id} Stage:${overTask.stage_id} Task]`
          const newDescription = cleanDescription + tag

          await updateTaskManagerTask(taskManager.id, activeTask.id, {
            description: newDescription
          }, authToken)

          // Update UI
          setTasks(prev => prev.map(task => 
            task.id === active.id 
              ? { ...task, stage_id: overTask.stage_id, description: newDescription }
              : task
          ))

          const targetStageName = stages.find(s => s.id === overTask.stage_id)?.name || 'new stage'
          showToast?.('success', 'Task Moved', `Task moved to ${targetStageName}`)
          
          // Reload to get updated order
          await loadData()
        } catch (error) {
          console.error('Error moving task between stages:', error)
          showToast?.('error', 'Move Failed', error.message || 'Failed to move task')
          await loadData() // Reload to revert
        }
      }
    }
  }

  const handleAddStage = async () => {
    try {
      const authToken = getAuthToken()
      if (!authToken) {
        showToast?.('error', 'Authentication Required', 'Please authenticate to add stages')
        return
      }
      
      const newStage = {
        name: `Stage ${stages.length + 1}`,
        order: stages.length + 1,
        enable_tracker: true
      }
      const savedStage = await saveTaskManagerStage(taskManager.id, newStage, authToken)
      setStages(prev => [...prev, savedStage].sort((a, b) => (a.order || 0) - (b.order || 0)))
      showToast?.('success', 'Stage Added', 'New stage created successfully')
    } catch (error) {
      console.error('Error adding stage:', error)
      showToast?.('error', 'Failed', error.message || 'Failed to add stage')
    }
  }

  const handleDeleteStage = async (stageId) => {
    try {
      const authToken = getAuthToken()
      if (!authToken) {
        showToast?.('error', 'Authentication Required', 'Please authenticate to delete stages')
        return
      }

      // Check if stage has tasks
      const stageTasks = tasks.filter(t => t.stage_id === stageId)
      if (stageTasks.length > 0) {
        showToast?.('error', 'Cannot Delete', 'Cannot delete stage with tasks. Please remove all tasks first.')
        return
      }

      // Confirm deletion
      if (!window.confirm('Are you sure you want to delete this empty stage?')) {
        return
      }

      await deleteTaskManagerStage(taskManager.id, stageId, authToken)
      setStages(prev => prev.filter(s => s.id !== stageId))
      showToast?.('success', 'Stage Deleted', 'Empty stage deleted successfully')
    } catch (error) {
      console.error('Error deleting stage:', error)
      showToast?.('error', 'Failed', error.message || 'Failed to delete stage')
    }
  }

  const handleCreateTask = (stageId) => {
    setEditingTask(null)
    setSelectedStageId(stageId)
    setShowTaskForm(true)
  }

  const handleEditTask = (task) => {
    // Remove the tag from description for editing
    const taskWithoutTag = {
      ...task,
      description: task.description?.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/, '').trim() || task.description
    }
    
    // Check if employee can edit this task
    const isReadOnly = isEmployee && currentUserId && task.employee_id !== currentUserId
    
    setEditingTask({
      ...taskWithoutTag,
      _readOnly: isReadOnly // Pass readOnly flag to TaskFormModal
    })
    setSelectedStageId(task.stage_id)
    setShowTaskForm(true)
  }

  const handleSaveTask = async (taskData) => {
    try {
      console.log('handleSaveTask called with:', taskData)
      
      // Check if employee is trying to edit someone else's task
      if (isEmployee && editingTask && currentUserId) {
        const taskEmployeeId = editingTask.employee_id || editingTask.assign_to_id
        if (taskEmployeeId !== currentUserId) {
          showToast?.('error', 'Permission Denied', 'You can only edit your own tasks')
          return
        }
      }
      
      const authToken = getAuthToken()
      if (!authToken) {
        showToast?.('error', 'Authentication Required', 'Please authenticate to save tasks')
        return
      }

      // Get assign_to_name from team if assign_to_id exists
      const assignToId = taskData.assign_to_id || null
      let assignToName = null
      if (assignToId) {
        const assignee = finalTeam.find(m => m.id === assignToId)
        assignToName = assignee ? (assignee.name || assignee.username) : null
        console.log('Found assignee:', assignee, 'Name:', assignToName)
      } else {
        console.warn('No assign_to_id provided in taskData')
      }

      // Handle multiple images (new format) and backward compatibility (single image)
      let imageFilesPayload = null
      let imageFilePayload = null
      
      // Multiple images (new format)
      if (taskData.imageFiles && Array.isArray(taskData.imageFiles) && taskData.imageFiles.length > 0) {
        imageFilesPayload = taskData.imageFiles.map(img => {
          // Extract base64 data from data URL if needed
          let base64Data = img.data
          const match = img.data?.match(/^data:image\/(.*?);base64,(.*)$/)
          if (match) {
            base64Data = match[2] // Base64 data without data URL prefix
          }
          return {
            name: img.name || 'task-image.jpg',
            data: base64Data
          }
        })
      }
      
      // Backward compatibility: single image
      if (taskData.imageFile && taskData.image) {
        // Extract base64 data from image (data URL)
        const match = taskData.image.match(/^data:image\/(.*?);base64,(.*)$/)
        if (match) {
          imageFilePayload = {
            name: taskData.imageFile.name || 'task-image',
            data: match[2] // Base64 data without data URL prefix
          }
        }
      }

      if (editingTask) {
        // Update existing task - preserve the tag
        const stageId = editingTask.stage_id
        const tag = ` [TaskManager:${taskManager.id} Stage:${stageId} Task]`
        const descriptionWithTag = taskData.description.trim() + tag

        // Backend expects employee_id, not assign_to_id
        const updatePayload = {
          description: descriptionWithTag,
          employee_id: assignToId, // Backend expects employee_id
          due_date: taskData.due_date || null,
          priority: taskData.priority && taskData.priority.trim() ? taskData.priority.trim().toLowerCase() : null, // Normalize priority
          project_id: taskData.project_id || null,
          status: taskData.status || null,
          // Multiple images (new format)
          imageFiles: imageFilesPayload || undefined,
          imageIdsToRemove: taskData.imageIdsToRemove || undefined,
          imagesRemoved: taskData.imagesRemoved || undefined,
          // Backward compatibility: single image
          imageRemoved: taskData.imageRemoved || false
        }
        
        // Add imageFile only if there's a new single image (and no multiple images)
        if (imageFilePayload && !imageFilesPayload) {
          updatePayload.imageFile = imageFilePayload
        }
        
        console.log('Updating task with payload:', updatePayload)
        await updateTaskManagerTask(taskManager.id, editingTask.id, updatePayload, authToken)
        
        // Update CC users separately via dedicated endpoint
        const ccUserIds = Array.isArray(taskData.cc_user_ids) ? taskData.cc_user_ids : []
        // Always update CC users (even if empty array to clear them)
        try {
          console.log('Updating CC users:', ccUserIds)
          const ccResponse = await fetch(`/api/tasks/${editingTask.id}/cc`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              cc_user_ids: ccUserIds,
              token: authToken
            })
          })
          
          if (!ccResponse.ok) {
            const ccError = await ccResponse.json().catch(() => ({}))
            console.warn('CC update failed:', ccError)
            showToast?.('warning', 'CC Update Warning', 'Task updated but CC users may not have been updated')
            // Don't fail the whole update if CC update fails
          } else {
            console.log('CC users updated successfully')
          }
        } catch (ccError) {
          console.error('Error updating CC users:', ccError)
          showToast?.('warning', 'CC Update Warning', 'Task updated but CC users may not have been updated')
          // Don't fail the whole update if CC update fails
        }
        
        // Reload tasks to get updated data
        await loadData()
        showToast?.('success', 'Updated', 'Task updated successfully')
      } else {
        // Create new task in selected stage
        const createPayload = {
          description: taskData.description,
          assign_to_id: assignToId,
          assign_to_name: assignToName,
          due_date: taskData.due_date || null,
          priority: taskData.priority && taskData.priority.trim() ? taskData.priority.trim().toLowerCase() : null, // Normalize priority
          project_id: taskData.project_id || null,
          cc_user_ids: Array.isArray(taskData.cc_user_ids) ? taskData.cc_user_ids : [],
          // Multiple images (new format)
          imageFiles: imageFilesPayload || undefined,
          // Backward compatibility: single image
          image: taskData.image || null, // Full data URL format
          image_name: taskData.imageFile?.name || null
        }
        
        const newTask = await createTaskManagerTask(taskManager.id, selectedStageId, createPayload, authToken)
        
        // Reload tasks to get new task
        await loadData()
        showToast?.('success', 'Created', 'Task created successfully')
        
        // Return the created task so TaskFormModal can create steps
        return newTask
      }
      
      setShowTaskForm(false)
      setEditingTask(null)
      setSelectedStageId(null)
    } catch (error) {
      console.error('Error saving task:', error)
      console.error('Error details:', {
        message: error.message,
        stack: error.stack,
        taskData: taskData,
        editingTask: editingTask
      })
      showToast?.('error', 'Save Failed', error.message || 'Failed to save task')
      // Re-throw error so TaskFormModal can catch it and reset saving state
      throw error
    }
  }

  const handleDeleteTask = async () => {
    if (!editingTask) return

    try {
      const authToken = getAuthToken()
      if (!authToken) {
        showToast?.('error', 'Authentication Required', 'Please authenticate to delete tasks')
        return
      }

      await deleteTaskManagerTask(taskManager.id, editingTask.id, authToken)
      await loadData()
      setShowTaskForm(false)
      setEditingTask(null)
      setSelectedStageId(null)
      showToast?.('success', 'Deleted', 'Task deleted successfully')
    } catch (error) {
      console.error('Error deleting task:', error)
      showToast?.('error', 'Delete Failed', error.message || 'Failed to delete task')
    }
  }

  const toggleTask = async (taskId) => {
    try {
      const authToken = getAuthToken()
      if (!authToken) {
        showToast?.('error', 'Authentication Required', 'Please authenticate to toggle tasks')
        return
      }

      const task = tasks.find(t => t.id === taskId)
      if (!task) return

      // Check if employee can interact with this task
      if (isEmployee && currentUserId && task.employee_id !== currentUserId) {
        showToast?.('error', 'Permission Denied', 'You can only complete your own tasks')
        return
      }

      if (!task.is_completed) {
        // Submit for completion
        await submitTaskCompletion(taskId, {
          completion_reply: 'Task completed from Task Tracker',
          completion_image: null
        }, authToken)
        showToast?.('success', 'Submitted', 'Task submitted for approval')
      } else {
        // Reopen task - update status back to pending
        await updateTaskManagerTask(taskManager.id, taskId, {
          status: 'pending'
        }, authToken)
        showToast?.('success', 'Reopened', 'Task reopened')
      }

      // Reload tasks to get updated status
      await loadData()
    } catch (error) {
      console.error('Error toggling task:', error)
      showToast?.('error', 'Failed', error.message || 'Failed to toggle task')
    }
  }

  const deleteTask = async (taskId) => {
    if (!window.confirm('Delete this task?')) return

    try {
      const authToken = getAuthToken()
      if (!authToken) {
        showToast?.('error', 'Authentication Required', 'Please authenticate to delete tasks')
        return
      }

      // Check if employee is trying to delete someone else's task
      const task = tasks.find(t => t.id === taskId)
      if (isEmployee && task && currentUserId && task.employee_id !== currentUserId) {
        showToast?.('error', 'Permission Denied', 'You can only delete your own tasks')
        return
      }

      await deleteTaskManagerTask(taskManager.id, taskId, authToken)
      await loadData()
      showToast?.('success', 'Deleted', 'Task deleted successfully')
    } catch (error) {
      console.error('Error deleting task:', error)
      showToast?.('error', 'Delete Failed', error.message || 'Failed to delete task')
    }
  }

  const handleToggleTracker = async (stageId, enabled) => {
    try {
      const stage = stages.find(s => s.id === stageId)
      if (!stage) return

      const authToken = getAuthToken()
      if (!authToken) {
        showToast?.('error', 'Authentication Required', 'Please authenticate to update stages')
        return
      }

      const updatedStage = {
        ...stage,
        enable_tracker: enabled
      }
      const savedStage = await saveTaskManagerStage(taskManager.id, updatedStage, authToken)
      setStages(prev => prev.map(s => s.id === stageId ? savedStage : s))
      showToast?.('success', 'Updated', `Tracker ${enabled ? 'enabled' : 'disabled'} for stage`)
    } catch (error) {
      console.error('Error toggling tracker:', error)
      showToast?.('error', 'Failed', error.message || 'Failed to toggle tracker')
    }
  }

  const formatDate = (dateString) => {
    if (!dateString) return ''
    const date = new Date(dateString)
    return date.toLocaleDateString('en-GB', { 
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    })
  }

  if (loading) {
    return (
      <div className="fixed inset-0 bg-white z-50 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          <p className="mt-2 text-gray-600">Loading tasks...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 bg-white z-50 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-col p-6 border-b border-gray-200 bg-white shadow-sm flex-shrink-0">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <button
                        onClick={onClose}
                        className="p-2 hover:bg-gray-100 rounded-lg transition-colors text-gray-600 hover:text-gray-900 flex-shrink-0"
                        title="Back"
                      >
                        <ArrowLeft size={20} />
                      </button>
                      <div className="flex items-center gap-3">
                        <h2 className="text-xl font-bold text-gray-900">{taskManager.name}</h2>
                        {taskManager.description && (
                          <span className="text-sm text-gray-500">- {taskManager.description}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {!isEmployee && (
                        <button
                          onClick={handleAddStage}
                          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2"
                        >
                          <Plus size={16} />
                          Add Stage
                        </button>
                      )}
                      <button
                        onClick={onClose}
                        className="p-2 hover:bg-gray-100 rounded-lg transition-colors text-gray-400 hover:text-gray-600"
                        title="Close"
                      >
                        <X size={20} />
                      </button>
                    </div>
                  </div>
          {/* Progress Bar */}
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-gray-700 whitespace-nowrap">
              Progress {stats.completed} / {stats.total} ({stats.percentage}%)
            </span>
            <div className="flex-1 bg-gray-200 h-2 rounded-full overflow-hidden">
              <div 
                className="bg-blue-600 h-2 transition-all" 
                style={{ width: `${stats.percentage}%` }} 
              />
            </div>
          </div>
      </div>

      {/* Stages (Vertical Layout) */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-6 bg-gray-50 scroll-area" style={{ minHeight: 0 }}>
          {!isEmployee ? (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <div className="space-y-6">
                {stages.length > 0 ? (
                  stages.map((stage, stageIndex) => (
                    <StageSection
                      key={stage.id}
                      stage={stage}
                      tasks={tasks}
                      onAddTask={handleCreateTask}
                      onEditTask={handleEditTask}
                      onToggleTask={toggleTask}
                      onDeleteTask={deleteTask}
                      onDeleteStage={handleDeleteStage}
                      onToggleTracker={handleToggleTracker}
                      formatDate={formatDate}
                      activeId={activeId}
                      isEmployee={isEmployee}
                      currentUserId={currentUserId}
                    />
                  ))
                ) : (
                  <div className="text-center py-12">
                    <p className="text-gray-500 mb-4">No stages found</p>
                    <button
                      onClick={handleAddStage}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2 mx-auto"
                    >
                      <Plus size={16} />
                      Create First Stage
                    </button>
                  </div>
                )}
              </div>
              <DragOverlay>
                {activeId ? (
                  <div className="opacity-95 shadow-2xl scale-105 bg-white border border-gray-200 rounded">
                    {(() => {
                      const task = tasks.find(t => t.id === activeId)
                      if (!task) return null
                      return (
                        <table className="w-full">
                          <tbody>
                            <tr className="bg-white">
                              <td className="px-4 py-3 w-12">
                                <GripVertical size={16} className="text-gray-400" />
                              </td>
                              <td className="px-4 py-3 w-16">
                                <div className="w-6 h-6 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center text-xs font-semibold">
                                  1
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <span className="text-sm text-gray-900 font-medium">{task.description}</span>
                              </td>
                              <td className="px-4 py-3">
                                <span className="text-sm text-gray-700">{task.assign_to_name || '-'}</span>
                              </td>
                              <td className="px-4 py-3">
                                {task.is_completed && task.completed_at ? (
                                  <span className="text-sm text-green-600">{formatDate(task.completed_at)}</span>
                                ) : (
                                  <span className="text-sm text-gray-400">-</span>
                                )}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      )
                    })()}
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          ) : (
            <div className="space-y-6">
              {stages.length > 0 ? (
                stages.map((stage, stageIndex) => (
                  <StageSection
                    key={stage.id}
                    stage={stage}
                    tasks={tasks}
                    onAddTask={handleCreateTask}
                    onEditTask={handleEditTask}
                    onToggleTask={toggleTask}
                    onDeleteTask={deleteTask}
                    onDeleteStage={handleDeleteStage}
                    onToggleTracker={handleToggleTracker}
                    formatDate={formatDate}
                    activeId={activeId}
                    isEmployee={isEmployee}
                    currentUserId={currentUserId}
                  />
                ))
              ) : (
                <div className="text-center py-12">
                  <p className="text-gray-500 mb-4">No stages found</p>
                </div>
              )}
            </div>
          )}
      </div>

      {/* Task Form Modal */}
      {showTaskForm && (
        <TaskFormModal
          task={editingTask}
          onClose={() => {
            setShowTaskForm(false)
            setEditingTask(null)
            setSelectedStageId(null)
          }}
          onSave={handleSaveTask}
          onDelete={handleDeleteTask}
          taskNumber={editingTask ? tasks.filter(t => t.stage_id === editingTask.stage_id).findIndex(t => t.id === editingTask.id) + 1 : (tasks.filter(t => t.stage_id === selectedStageId).length + 1)}
          team={finalTeam}
          projects={finalProjects}
          token={getAuthToken()}
          readOnly={(() => {
            // Check if _readOnly flag was set (for employees viewing others' tasks)
            if (editingTask && editingTask._readOnly !== undefined) {
              return editingTask._readOnly
            }
            // If employee, check if task belongs to them
            if (isEmployee && editingTask && currentUserId) {
              // Task belongs to user if employee_id matches currentUserId
              const taskEmployeeId = editingTask.employee_id || editingTask.assign_to_id
              return taskEmployeeId !== currentUserId
            }
            // For non-employees or if no task, use role-based readOnly
            return isEmployee
          })()}
          currentUserRole={currentUserRole}
          currentUserId={currentUserId}
          showToast={showToast}
        />
      )}
    </div>
  )
}
