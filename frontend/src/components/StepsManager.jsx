import React, { useState, useEffect, useRef } from 'react'
import { CheckSquare, Square, Plus, Trash2, Edit2, Check, X, GripVertical } from 'lucide-react'
import {
  DndContext,
  closestCenter,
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

// Sortable Step Item Component
function SortableStepItem({ 
  step, 
  index, 
  isProject, 
  label, 
  onToggle, 
  onStartEdit, 
  onDelete, 
  editingStep, 
  editingText, 
  setEditingText, 
  onSaveEdit, 
  onCancelEdit, 
  formatDate 
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: step.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-start gap-3 p-3 rounded-lg border transition-all ${
        step.is_completed ? 'bg-green-50 border-green-200' : 'bg-white border-gray-200'
      } hover:shadow-sm ${isDragging ? 'shadow-lg' : ''}`}
    >
      {/* Drag Handle - Enhanced for better mouse responsiveness */}
      <div
        {...attributes}
        {...listeners}
        className="mt-0.5 cursor-grab active:cursor-grabbing text-gray-400 hover:text-gray-600 transition-colors flex-shrink-0 p-1 hover:bg-gray-100 rounded"
        style={{ touchAction: 'none' }} // Prevents scrolling on touch devices
      >
        <GripVertical size={16} />
      </div>

      {/* Step Number */}
      <div className="flex-shrink-0 w-6 h-6 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center text-xs font-semibold mt-0.5">
        {index + 1}
      </div>

      {/* Toggle Button */}
      <button
        onClick={() => onToggle(step.id)}
        className="mt-0.5 text-gray-400 hover:text-blue-600 transition-colors flex-shrink-0"
      >
        {step.is_completed ? (
          <CheckSquare size={20} className="text-green-600" />
        ) : (
          <Square size={20} />
        )}
      </button>

      {/* Content */}
      <div className="flex-1 min-w-0">
        {editingStep === step.id ? (
          <div className="flex gap-2">
            <textarea
              value={editingText}
              onChange={(e) => setEditingText(e.target.value)}
              className="flex-1 px-2 py-1 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm resize-none min-h-[32px] max-h-[100px] overflow-y-auto"
              rows={1}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  onSaveEdit(step.id)
                }
                if (e.key === 'Escape') onCancelEdit()
              }}
              onInput={(e) => {
                // Auto-resize textarea based on content
                e.target.style.height = 'auto'
                e.target.style.height = Math.min(e.target.scrollHeight, 100) + 'px'
              }}
            />
            <div className="flex flex-col gap-1">
              <button
                onClick={() => onSaveEdit(step.id)}
                className="p-1 text-green-600 hover:bg-green-50 rounded transition-colors"
              >
                <Check size={16} />
              </button>
              <button
                onClick={onCancelEdit}
                className="p-1 text-red-600 hover:bg-red-50 rounded transition-colors"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className={`text-sm break-words whitespace-pre-wrap ${step.is_completed ? 'line-through text-gray-500' : 'text-gray-700'}`}>
              {step.description}
            </p>
            {step.is_completed && step.completed_at && (
              <p className="text-xs text-green-600 mt-1">
                ✓ Completed on {formatDate(step.completed_at)}
              </p>
            )}
          </>
        )}
      </div>

      {/* Action Buttons */}
      {editingStep !== step.id && (
        <div className="flex gap-1 flex-shrink-0">
          <button
            onClick={() => onStartEdit(step)}
            className="p-1 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
          >
            <Edit2 size={14} />
          </button>
          <button
            onClick={() => onDelete(step.id)}
            className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}
    </div>
  )
}

export function StepsManager({ entityId, entityType, token, showToast, onProgressUpdate, onStagesModified }) {
  const [steps, setSteps] = useState([])
  const [stats, setStats] = useState({ total: 0, completed: 0, percentage: 0 })
  const [newStep, setNewStep] = useState('')
  const [editingStep, setEditingStep] = useState(null)
  const [editingText, setEditingText] = useState('')
  const [loading, setLoading] = useState(true)
  const [activeId, setActiveId] = useState(null)
  const inputRef = useRef(null)

  // Drag and drop sensors - optimized for smooth mouse interaction
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 3, // Reduced from 8 to 3 for more responsive dragging
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const baseUrl = entityType === 'task' 
    ? `/api/tasks/${entityId}/steps` 
    : `/api/projects/${entityId}/steps`

  const isProject = entityType === 'project'
  const label = isProject ? 'Stage' : 'Step'

  // Handle drag start
  const handleDragStart = (event) => {
    setActiveId(event.active.id)
  }

  // Handle drag end
  const handleDragEnd = async (event) => {
    const { active, over } = event
    setActiveId(null)

    if (active.id !== over?.id) {
      const oldIndex = steps.findIndex((step) => step.id === active.id)
      const newIndex = steps.findIndex((step) => step.id === over.id)

      // Optimistically update UI immediately
      const newSteps = arrayMove(steps, oldIndex, newIndex)
      setSteps(newSteps)

      try {
        // Send reorder request to backend
        const res = await fetch(`${baseUrl}/reorder?token=${token}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            stepIds: newSteps.map(step => step.id)
          })
        })

        if (!res.ok) throw new Error('Failed to reorder steps')

        // Silent success - no toast notification needed
      } catch (error) {
        // Revert on error
        setSteps(steps)
        showToast?.('error', 'Error', `Failed to reorder ${label.toLowerCase()}s`)
      }
    }
  }

  // Inline edit for project title/description (Requirement #4)
  const [projectMeta, setProjectMeta] = useState({ name: '', description: '', _locked: true })
  const [loadingMeta, setLoadingMeta] = useState(isProject)

  useEffect(() => {
    const loadProjectMeta = async () => {
      if (!isProject) return
      try {
        setLoadingMeta(true)
        const res = await fetch(`/api/projects?token=${token}`)
        const data = await res.json()
        const list = data.projects || []
        const p = list.find(p => p.id === entityId)
        if (p) setProjectMeta({ name: p.name || '', description: p.description || '', _locked: true })
      } catch (_) {
      } finally {
        setLoadingMeta(false)
      }
    }
    loadProjectMeta()
  }, [entityId, isProject, token])

  useEffect(() => {
    if (entityId) {
      loadSteps()
    }
  }, [entityId])

  // Notify parent component of progress updates
  useEffect(() => {
    if (onProgressUpdate) {
      onProgressUpdate(stats)
    }
  }, [stats, onProgressUpdate])

  const loadSteps = async () => {
    try {
      setLoading(true)
      console.log('Loading steps from:', `${baseUrl}?token=${token}`)
      const res = await fetch(`${baseUrl}?token=${token}`)
      
      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`)
      }
      
      const data = await res.json()
      console.log('Loaded steps data:', data)
      setSteps(data.steps || [])
      setStats(data.stats || { total: 0, completed: 0, percentage: 0 })
    } catch (error) {
      console.error('Failed to load steps:', error)
      // Set empty state on error to prevent infinite loading
      setSteps([])
      setStats({ total: 0, completed: 0, percentage: 0 })
    } finally {
      setLoading(false)
    }
  }

  const addStep = async () => {
    if (!newStep.trim()) return

    const stepDescription = newStep.trim()
    
    // Create optimistic step object
    const optimisticStep = {
      id: Date.now(), // Temporary ID
      description: stepDescription,
      is_completed: false,
      completed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }

    // Update UI immediately (optimistic)
    setSteps(prev => [...prev, optimisticStep])
    setStats(prev => ({
      total: prev.total + 1,
      completed: prev.completed,
      percentage: Math.round((prev.completed / (prev.total + 1)) * 100)
    }))
    setNewStep('') // Clear input immediately
    
    // Refocus the input for fast consecutive entry
    setTimeout(() => inputRef.current?.focus(), 0)

    try {
      console.log('Sending step creation request:', { description: stepDescription, token });
      const res = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: stepDescription, token })
      })

      if (!res.ok) throw new Error('Failed to add step')

      const data = await res.json()
      console.log('Received response from server:', data);
      
      // Replace optimistic step with real step from server
      setSteps(prev => prev.map(step => 
        step.id === optimisticStep.id ? data.step : step
      ))
      
      showToast?.('success', `${label} Added`, `${label} added successfully`)
      
      // Notify parent component that stages were modified
      if (onStagesModified) {
        onStagesModified()
      }
    } catch (error) {
      // Revert on error
      setSteps(prev => prev.filter(step => step.id !== optimisticStep.id))
      setStats(prev => ({
        total: prev.total - 1,
        completed: prev.completed,
        percentage: prev.total - 1 > 0 ? Math.round((prev.completed / (prev.total - 1)) * 100) : 0
      }))
      setNewStep(stepDescription)
      showToast?.('error', 'Error', `Failed to add ${label.toLowerCase()}`)
    }
  }

  const toggleStep = async (stepId) => {
    const stepToToggle = steps.find(s => s.id === stepId)
    const wasCompleted = stepToToggle?.is_completed
    const newCompletedState = !wasCompleted
    const newCompletedAt = newCompletedState ? new Date().toISOString() : null
    
    // Update UI immediately (optimistic)
    setSteps(prev => prev.map(step => 
      step.id === stepId 
        ? { ...step, is_completed: newCompletedState, completed_at: newCompletedAt }
        : step
    ))
    setStats(prev => ({
      total: prev.total,
      completed: newCompletedState ? prev.completed + 1 : prev.completed - 1,
      percentage: Math.round(((newCompletedState ? prev.completed + 1 : prev.completed - 1) / prev.total) * 100)
    }))

    try {
      const res = await fetch(`${baseUrl}/${stepId}/toggle?token=${token}`, {
        method: 'PATCH'
      })

      if (!res.ok) throw new Error('Failed to toggle step')

      const data = await res.json()
      
      // Update with server response to ensure consistency
      setSteps(prev => prev.map(step => 
        step.id === stepId ? data.step : step
      ))
      
      // Notify parent component that stages were modified
      if (onStagesModified) {
        onStagesModified()
      }
    } catch (error) {
      // Revert on error
      setSteps(prev => prev.map(step => 
        step.id === stepId 
          ? { ...step, is_completed: wasCompleted, completed_at: stepToToggle?.completed_at }
          : step
      ))
      setStats(prev => ({
        total: prev.total,
        completed: wasCompleted ? prev.completed + 1 : prev.completed - 1,
        percentage: Math.round((wasCompleted ? prev.completed + 1 : prev.completed - 1) / prev.total * 100)
      }))
      showToast?.('error', 'Error', `Failed to toggle ${label.toLowerCase()}`)
    }
  }

  const startEdit = (step) => {
    setEditingStep(step.id)
    setEditingText(step.description)
  }

  const cancelEdit = () => {
    setEditingStep(null)
    setEditingText('')
  }

  const saveEdit = async (stepId) => {
    if (!editingText.trim()) return

    const newDescription = editingText.trim()
    const originalStep = steps.find(s => s.id === stepId)
    
    // Update UI immediately (optimistic)
    setSteps(prev => prev.map(step => 
      step.id === stepId 
        ? { ...step, description: newDescription }
        : step
    ))
    setEditingStep(null)
    setEditingText('')

    try {
      const res = await fetch(`${baseUrl}/${stepId}?token=${token}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: newDescription })
      })

      if (!res.ok) throw new Error('Failed to update step')
    } catch (error) {
      // Revert on error
      setSteps(prev => prev.map(step => 
        step.id === stepId 
          ? { ...step, description: originalStep?.description || '' }
          : step
      ))
      setEditingStep(stepId)
      setEditingText(originalStep?.description || '')
      showToast?.('error', 'Error', `Failed to update ${label.toLowerCase()}`)
    }
  }

  const deleteStep = async (stepId) => {
    if (!window.confirm(`Delete this ${label.toLowerCase()}?`)) return

    const stepToDelete = steps.find(s => s.id === stepId)
    const wasCompleted = stepToDelete?.is_completed
    
    // Update UI immediately (optimistic)
    setSteps(prev => prev.filter(step => step.id !== stepId))
    setStats(prev => ({
      total: prev.total - 1,
      completed: wasCompleted ? prev.completed - 1 : prev.completed,
      percentage: prev.total - 1 > 0 ? Math.round(((wasCompleted ? prev.completed - 1 : prev.completed) / (prev.total - 1)) * 100) : 0
    }))

    try {
      const res = await fetch(`${baseUrl}/${stepId}?token=${token}`, {
        method: 'DELETE'
      })

      if (!res.ok) throw new Error('Failed to delete step')

      showToast?.('success', `${label} Deleted`, `${label} deleted successfully`)
      
      // Notify parent component that stages were modified
      if (onStagesModified) {
        onStagesModified()
      }
    } catch (error) {
      // Revert on error
      setSteps(prev => [...prev, stepToDelete].sort((a, b) => a.id - b.id))
      setStats(prev => ({
        total: prev.total + 1,
        completed: wasCompleted ? prev.completed + 1 : prev.completed,
        percentage: Math.round(((wasCompleted ? prev.completed + 1 : prev.completed) / (prev.total + 1)) * 100)
      }))
      showToast?.('error', 'Error', `Failed to delete ${label.toLowerCase()}`)
    }
  }

  const formatDate = (dateString) => {
    if (!dateString) return ''
    const date = new Date(dateString)
    return date.toLocaleDateString('en-GB', { 
      day: '2-digit', 
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  if (loading) {
    return (
      <div className="text-center py-4">
        <div className="inline-block animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  return (
    <div className="space-y-4">

          {/* Stages/Steps List with Drag & Drop */}
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={steps.map(step => step.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {steps.map((step, index) => (
                  <SortableStepItem
                    key={step.id}
                    step={step}
                    index={index}
                    isProject={isProject}
                    label={label}
                    onToggle={toggleStep}
                    onStartEdit={startEdit}
                    onDelete={deleteStep}
                    editingStep={editingStep}
                    editingText={editingText}
                    setEditingText={setEditingText}
                    onSaveEdit={saveEdit}
                    onCancelEdit={cancelEdit}
                    formatDate={formatDate}
                  />
                ))}
              </div>
            </SortableContext>
            <DragOverlay>
              {activeId ? (
                <div className="opacity-95 shadow-2xl scale-105">
                  {(() => {
                    const activeStep = steps.find(step => step.id === activeId)
                    const activeIndex = steps.findIndex(step => step.id === activeId)
                    return activeStep ? (
                      <div className="flex items-start gap-3 p-3 rounded-lg border bg-white border-blue-300 shadow-xl">
                        {/* Drag Handle */}
                        <div className="mt-0.5 cursor-grabbing text-blue-500 flex-shrink-0 p-1">
                          <GripVertical size={16} />
                        </div>

                        {/* Step Number */}
                        <div className="flex-shrink-0 w-6 h-6 bg-blue-200 text-blue-800 rounded-full flex items-center justify-center text-xs font-semibold mt-0.5">
                          {activeIndex + 1}
                        </div>

                        {/* Toggle Button */}
                        <div className="mt-0.5 text-blue-500 flex-shrink-0">
                          {activeStep.is_completed ? (
                            <CheckSquare size={20} className="text-green-600" />
                          ) : (
                            <Square size={20} />
                          )}
                        </div>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm ${activeStep.is_completed ? 'line-through text-gray-500' : 'text-gray-700'}`}>
                            {activeStep.description}
                          </p>
                          {activeStep.is_completed && activeStep.completed_at && (
                            <p className="text-xs text-green-600 mt-1">
                              ✓ Completed on {formatDate(activeStep.completed_at)}
                            </p>
                          )}
                        </div>

                        {/* Action Buttons */}
                        <div className="flex gap-1 flex-shrink-0">
                          <div className="p-1 text-blue-500">
                            <Edit2 size={14} />
                          </div>
                          <div className="p-1 text-blue-500">
                            <Trash2 size={14} />
                          </div>
                        </div>
                      </div>
                    ) : null
                  })()}
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>

      {/* Add New Stage/Step */}
      <div className="flex gap-2 pt-2 border-t border-gray-200">
        <textarea
          value={newStep}
          onChange={(e) => setNewStep(e.target.value)}
          ref={inputRef}
          placeholder={isProject ? 'Add a new stage...' : 'Add a new step...'}
          className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm resize-none min-h-[40px] max-h-[120px] overflow-y-auto"
          rows={1}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              addStep()
            }
          }}
          onInput={(e) => {
            // Auto-resize textarea based on content
            e.target.style.height = 'auto'
            e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'
          }}
        />
        <button
          onClick={addStep}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2 text-sm font-medium"
        >
          <Plus size={16} />
          Add
        </button>
      </div>

      {steps.length === 0 && (
        <div className="text-center py-8 text-gray-400">
          <CheckSquare size={32} className="mx-auto mb-2 opacity-50" />
          <p className="text-sm">No {isProject ? 'stages' : 'steps'} yet. Add one to get started!</p>
        </div>
      )}
    </div>
  )
}

