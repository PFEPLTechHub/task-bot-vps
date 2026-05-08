import React, { useRef, useState, useEffect, useCallback } from 'react'
import { ArrowLeft, Plus, Trash2, Save, Image as ImageIcon, X as CloseIcon, Upload } from 'lucide-react'
import { createBulkTasks, searchUsers } from '../services/api'

export function BulkTaskCreation({
  onBack,
  token,
  showToast,
  team = [],
  projects = [],
  currentUserRole,
  onDirty,
  currentUserId: providedCurrentUserId
}) {
  const currentUserId = providedCurrentUserId ?? (team && team.length > 0 ? team[team.length - 1]?.id : null)
  const isEmployee = currentUserRole === 3 || currentUserRole === 'employee'

  const [tasks, setTasks] = useState([
    {
      id: 1,
      employee_id: currentUserId,
      assignee: null,
      assignee_query: '',
      assignee_options: [],
      assignee_dropdown_open: false,
      assignee_loading: false,
      description: '',
      due_date: '',
      priority: '',
      project_id: null,
      cc_users: [],
      cc_dropdown_open: false,
      image_files: [], // Array of File objects
      image_previews: [], // Array of preview URLs/data URLs
      isDragging: false
    }
  ])

  const searchTimeoutRef = useRef({})
  const assigneeInputRefs = useRef({})
  const ccButtonRefs = useRef({})
  const fileInputsRef = useRef({})
  const dragCounterRef = useRef(0)

  const [submitting, setSubmitting] = useState(false)
  const [imageModal, setImageModal] = useState({ show: false, taskId: null, imageIndex: null })
  const [dropdownPositions, setDropdownPositions] = useState({})
  const [focusedTaskId, setFocusedTaskId] = useState(null)
  const [globalDragActive, setGlobalDragActive] = useState(false)
  const [showHelp, setShowHelp] = useState(true)
  const [blinkingTaskId, setBlinkingTaskId] = useState(null)

  const formatUserLabel = (user) => {
    if (!user) return 'Unknown User'
    if (user.name) return user.name
    const parts = [user.first_name, user.last_name].filter(Boolean)
    if (parts.length > 0) return parts.join(' ')
    return user.username || `User ${user.id}`
  }

  const buildAssigneeOption = (user) => {
    if (!user) return null
    return {
      id: user.id,
      name: formatUserLabel(user),
      role: user.role,
      manager_name: user.manager_name || null,
      relationship: user.relationship || 'none'
    }
  }

  const calculateDropdownPosition = (triggerElement, dropdownMaxHeight = 256) => {
    if (!triggerElement) return null
    const rect = triggerElement.getBoundingClientRect()
    const viewportHeight = window.innerHeight
    const spaceBelow = viewportHeight - rect.bottom
    const spaceAbove = rect.top
    const shouldShowAbove = spaceBelow < dropdownMaxHeight && spaceAbove > spaceBelow

    return {
      position: shouldShowAbove ? 'above' : 'below',
      top: shouldShowAbove ? rect.top - 4 : rect.bottom + 4,
      left: rect.left,
      width: rect.width,
      maxHeight: shouldShowAbove ? Math.min(spaceAbove - 8, dropdownMaxHeight) : Math.min(spaceBelow - 8, dropdownMaxHeight)
    }
  }

  // default assignee on load/when team changes
  useEffect(() => {
    const uid = currentUserId || (team && team.length > 0 ? team[team.length - 1]?.id : null)
    if (!uid || !team || team.length === 0) return
    const currentUser = team.find(u => u.id === uid)
    if (!currentUser) return
    const defaultAssignee = buildAssigneeOption(currentUser)
    const defaultLabel = defaultAssignee ? defaultAssignee.name : ''
    
    if (!defaultLabel) return
    
    setTasks(prev => prev.map(t => {
      // Set assignee if both assignee and assignee_query are empty/null
      // This ensures the current user is shown by default
      if ((!t.assignee || t.assignee === null) && (!t.assignee_query || t.assignee_query.trim() === '')) {
        return {
          ...t,
          employee_id: uid,
          assignee: defaultAssignee,
          assignee_query: defaultLabel
        }
      }
      // Also update if employee_id matches but assignee is not set
      if (t.employee_id === uid && (!t.assignee || t.assignee === null)) {
        return {
          ...t,
          assignee: defaultAssignee,
          assignee_query: defaultLabel
        }
      }
      return t
    }))
  }, [team, currentUserRole, currentUserId])

  // ========================
  // Image helpers
  // ========================
  const isValidImageFile = (file) => {
    if (!file) return false
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 'image/bmp', 'image/svg+xml']
    const maxSize = 10 * 1024 * 1024
    if (!validTypes.includes(file.type)) {
      showToast('error', 'Invalid File Type', 'Please upload a valid image file (JPEG, PNG, GIF, WebP, BMP, SVG)')
      return false
    }
    if (file.size > maxSize) {
      showToast('error', 'File Too Large', 'Image size must be less than 10MB')
      return false
    }
    return true
  }

  const triggerBlink = (taskId) => {
    setBlinkingTaskId(taskId)
    setTimeout(() => {
      setBlinkingTaskId(null)
    }, 2000) // Blink for 2 seconds
  }

  const processImageFile = (taskId, file) => {
    if (!file || !isValidImageFile(file)) return
    
    const task = tasks.find(t => t.id === taskId)
    if (!task) return
    
    // Limit to 10 images max
    if (task.image_files.length >= 10) {
      showToast('warning', 'Image Limit', 'You can only add up to 10 images per task')
      return
    }
    
    const reader = new FileReader()
    reader.onload = () => {
      updateTask(taskId, 'image_previews', [...task.image_previews, reader.result])
      updateTask(taskId, 'image_files', [...task.image_files, file])
      triggerBlink(taskId)
      showToast('success', 'Image Added', 'Image has been attached to the task')
    }
    reader.onerror = () => {
      showToast('error', 'Upload Failed', 'Failed to read the image file')
    }
    reader.readAsDataURL(file)
  }
  
  const processMultipleImageFiles = (taskId, files) => {
    const task = tasks.find(t => t.id === taskId)
    if (!task) return
    
    const validFiles = Array.from(files).filter(file => isValidImageFile(file))
    if (validFiles.length === 0) return
    
    // Limit to 10 images max
    const remainingSlots = 10 - task.image_files.length
    const filesToAdd = validFiles.slice(0, Math.max(0, remainingSlots))
    
    if (validFiles.length > remainingSlots) {
      showToast('warning', 'Image Limit', `You can only add up to 10 images. Adding ${filesToAdd.length} image(s).`)
    }
    
    let loadedCount = 0
    const newPreviews = []
    const newFiles = []
    
    filesToAdd.forEach((file, index) => {
      const reader = new FileReader()
      reader.onload = () => {
        newPreviews[index] = reader.result
        newFiles[index] = file
        loadedCount++
        
        if (loadedCount === filesToAdd.length) {
          updateTask(taskId, 'image_previews', [...task.image_previews, ...newPreviews])
          updateTask(taskId, 'image_files', [...task.image_files, ...newFiles])
          triggerBlink(taskId)
          showToast('success', 'Images Added', `${filesToAdd.length} image(s) have been attached to the task`)
        }
      }
      reader.onerror = () => {
        showToast('error', 'Upload Failed', `Failed to read image file: ${file.name}`)
      }
      reader.readAsDataURL(file)
    })
  }

  const getTargetTaskId = () => (focusedTaskId ? focusedTaskId : (tasks.length > 0 ? tasks[0].id : null))

  // ========================
  // Paste handlers
  // ========================
  useEffect(() => {
    const handlePaste = async (e) => {
      const target = e.target
      const isTextInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'
      const items = e.clipboardData?.items
      if (!items) return
      let hasImage = false
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        if (item.type.indexOf('image') !== -1) {
          hasImage = true
          e.preventDefault()
          const file = item.getAsFile()
          if (file) {
            const targetTaskId = getTargetTaskId()
            if (targetTaskId) processImageFile(targetTaskId, file)
            else showToast('error', 'No Task Found', 'Please create at least one task to paste an image')
          }
          break
        }
      }
      if (isTextInput && !hasImage) return
    }
    window.addEventListener('paste', handlePaste)
    return () => window.removeEventListener('paste', handlePaste)
  }, [tasks, focusedTaskId])

  // ========================
  // Drag & drop handlers
  // ========================
  const handleDragEnter = (e, taskId) => {
    e.preventDefault(); e.stopPropagation()
    if (taskId) updateTask(taskId, 'isDragging', true)
    else { dragCounterRef.current++; setGlobalDragActive(true) }
  }
  const handleDragLeave = (e, taskId) => {
    e.preventDefault(); e.stopPropagation()
    if (taskId) updateTask(taskId, 'isDragging', false)
    else { dragCounterRef.current--; if (dragCounterRef.current === 0) setGlobalDragActive(false) }
  }
  const handleDragOver = (e) => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy' }
  const handleDrop = async (e, taskId) => {
    e.preventDefault(); e.stopPropagation()
    if (taskId) updateTask(taskId, 'isDragging', false)
    else { dragCounterRef.current = 0; setGlobalDragActive(false) }
    const files = e.dataTransfer?.files
    if (!files || files.length === 0) return
    const imageFiles = Array.from(files).filter(f => f.type.startsWith('image/'))
    if (imageFiles.length === 0) { showToast('warning', 'No Image Found', 'Please drop image file(s)'); return }
    const targetTaskId = taskId || getTargetTaskId()
    if (targetTaskId) {
      if (imageFiles.length === 1) {
        processImageFile(targetTaskId, imageFiles[0])
      } else {
        processMultipleImageFiles(targetTaskId, imageFiles)
      }
    } else {
      showToast('error', 'No Task Found', 'Please create at least one task to drop an image')
    }
  }

  useEffect(() => {
    const handleGlobalDragEnter = (e) => { if (e.dataTransfer?.types?.includes('Files')) handleDragEnter(e, null) }
    const handleGlobalDragLeave = (e) => { if (e.dataTransfer?.types?.includes('Files')) handleDragLeave(e, null) }
    const handleGlobalDragOver = (e) => { if (e.dataTransfer?.types?.includes('Files')) handleDragOver(e) }
    const handleGlobalDrop = (e) => { if (e.dataTransfer?.types?.includes('Files')) handleDrop(e, null) }

    document.addEventListener('dragenter', handleGlobalDragEnter)
    document.addEventListener('dragleave', handleGlobalDragLeave)
    document.addEventListener('dragover', handleGlobalDragOver)
    document.addEventListener('drop', handleGlobalDrop)
    return () => {
      document.removeEventListener('dragenter', handleGlobalDragEnter)
      document.removeEventListener('dragleave', handleGlobalDragLeave)
      document.removeEventListener('dragover', handleGlobalDragOver)
      document.removeEventListener('drop', handleGlobalDrop)
    }
  }, [tasks, focusedTaskId])

  // ========================
  // Task row operations
  // ========================
  const addTask = useCallback(() => {
    setTasks(prevTasks => {
      const newId = Math.max(...prevTasks.map(t => t.id), 0) + 1
      const uid = currentUserId || (team && team.length > 0 ? team[team.length - 1]?.id : null)
      const currentUser = team && uid ? team.find(u => u.id === uid) : null
      const defaultAssignee = currentUser ? buildAssigneeOption(currentUser) : null
      const defaultLabel = defaultAssignee ? defaultAssignee.name : ''
      return [...prevTasks, {
        id: newId,
        employee_id: defaultAssignee ? defaultAssignee.id : currentUserId,
        assignee: defaultAssignee,
        assignee_query: defaultLabel,
        assignee_options: [],
        assignee_dropdown_open: false,
        assignee_loading: false,
        description: '',
        due_date: '',
        priority: '',
        project_id: null,
        cc_users: [],
        cc_dropdown_open: false,
        image_files: [],
        image_previews: [],
        isDragging: false
      }]
    })
  }, [currentUserId, team])

  const removeTask = (id) => {
    if (tasks.length === 1) {
      showToast('warning', 'Cannot Remove', 'At least one task row is required'); return
    }
    if (searchTimeoutRef.current[id]) { clearTimeout(searchTimeoutRef.current[id]); delete searchTimeoutRef.current[id] }
    setTasks(tasks.filter(t => t.id !== id))
  }

  const updateTask = (id, field, value) => {
    setTasks(prev => prev.map(t => (t.id === id ? { ...t, [field]: value } : t)))
  }

  // ========================
  // Assignee search + validation
  // ========================
  const handleAssigneeInputChange = (taskId, value) => {
    setTasks(prev => prev.map(t => (
      t.id === taskId
        ? { ...t, assignee_query: value, assignee_dropdown_open: true, assignee_loading: true }
        : t
    )))
    if (searchTimeoutRef.current[taskId]) clearTimeout(searchTimeoutRef.current[taskId])
    searchTimeoutRef.current[taskId] = setTimeout(() => performAssigneeSearch(taskId, value), 250)
  }

  const performAssigneeSearch = async (taskId, queryValue) => {
    try {
      const data = await searchUsers(queryValue || '', token, 15)
      const options = (data.users || []).map(buildAssigneeOption).filter(Boolean)
      setTasks(prev => prev.map(t => (t.id === taskId ? { ...t, assignee_options: options, assignee_loading: false } : t)))
    } catch (error) {
      console.error('Assignee search failed:', error)
      setTasks(prev => prev.map(t => (t.id === taskId ? { ...t, assignee_options: [], assignee_loading: false } : t)))
      showToast('error', 'Search Failed', 'Unable to search users right now')
    }
  }

  const openAssigneeDropdown = (taskId) => {
    const triggerElement = assigneeInputRefs.current[taskId]
    let position = null
    if (triggerElement) position = calculateDropdownPosition(triggerElement, 256)

    setTasks(prev => prev.map(t => (t.id === taskId ? { ...t, assignee_dropdown_open: true, assignee_loading: (!t.assignee_options || t.assignee_options.length === 0) ? true : t.assignee_loading } : t)))

    if (position) {
      setDropdownPositions(prev => ({ ...prev, [`assignee_${taskId}`]: position }))
    }

    const targetTask = tasks.find(t => t.id === taskId)
    if (targetTask && (!targetTask.assignee_options || targetTask.assignee_options.length === 0)) {
      setTimeout(() => performAssigneeSearch(taskId, targetTask.assignee_query || ''), 0)
    }
  }

  const selectAssignee = (taskId, option) => {
    setTasks(prev => prev.map(t => (t.id === taskId
      ? { ...t, employee_id: option ? option.id : null, assignee: option, assignee_query: option ? option.name : '', assignee_dropdown_open: false, assignee_loading: false }
      : t
    )))
  }

  const clearAssignee = (taskId) => {
    setTasks(prev => prev.map(t => (t.id === taskId ? { ...t, employee_id: null, assignee: null, assignee_query: '', assignee_dropdown_open: false, assignee_loading: false } : t)))
  }

  // try match typed name to option or team member
  const findAssigneeOptionByName = (task, name) => {
    if (!name || !name.trim()) return null
    const normalized = name.trim().toLowerCase()
    const fromOptions = (task.assignee_options || []).find(o => o && o.name && o.name.toLowerCase() === normalized)
    if (fromOptions) return fromOptions
    const fromTeam = (team || []).find(u => formatUserLabel(u).toLowerCase() === normalized)
    if (fromTeam) return buildAssigneeOption(fromTeam)
    if (!isEmployee && normalized === 'no person') return { id: 0, name: 'No Person', role: 'unassigned', relationship: 'none' }
    return null
  }

  // onBlur validation (keeps what user typed visible if no match)
  const handleAssigneeBlur = (taskId) => {
    // small delay to allow click/mousedown handlers to run first (but we also use onMouseDown on options)
    setTimeout(() => {
      const task = tasks.find(t => t.id === taskId)
      if (!task) return
      const typed = (task.assignee_query || '').trim()
      if (!typed) {
        updateTask(taskId, 'assignee', null)
        updateTask(taskId, 'employee_id', null)
        updateTask(taskId, 'assignee_dropdown_open', false)
        return
      }
      const matched = findAssigneeOptionByName(task, typed)
      if (matched) selectAssignee(taskId, matched)
      else {
        updateTask(taskId, 'assignee', null)
        updateTask(taskId, 'employee_id', null)
        updateTask(taskId, 'assignee_dropdown_open', false)
      }
    }, 120)
  }

  const toggleCCDropdown = (taskId, isOpen) => {
    if (isOpen) {
      const triggerElement = ccButtonRefs.current[taskId]
      if (triggerElement) {
        const position = calculateDropdownPosition(triggerElement, 192)
        if (position) setDropdownPositions(prev => ({ ...prev, [`cc_${taskId}`]: position }))
      }
    }
    updateTask(taskId, 'cc_dropdown_open', isOpen)
  }

  // close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!event.target.closest('.cc-dropdown')) setTasks(prev => prev.map(t => ({ ...t, cc_dropdown_open: false })))
      if (!event.target.closest('.assignee-dropdown')) setTasks(prev => prev.map(t => ({ ...t, assignee_dropdown_open: false })))
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // recalc dropdown positions on scroll/resize
  useEffect(() => {
    const updateDropdownPositions = () => {
      const newPositions = {}
      tasks.forEach(task => {
        if (task.assignee_dropdown_open) {
          const triggerElement = assigneeInputRefs.current[task.id]
          if (triggerElement) {
            const position = calculateDropdownPosition(triggerElement, 256)
            if (position) newPositions[`assignee_${task.id}`] = position
          }
        }
        if (task.cc_dropdown_open) {
          const triggerElement = ccButtonRefs.current[task.id]
          if (triggerElement) {
            const position = calculateDropdownPosition(triggerElement, 192)
            if (position) newPositions[`cc_${task.id}`] = position
          }
        }
      })
      if (Object.keys(newPositions).length > 0) setDropdownPositions(prev => ({ ...prev, ...newPositions }))
    }
    window.addEventListener('scroll', updateDropdownPositions, true)
    window.addEventListener('resize', updateDropdownPositions)
    return () => {
      window.removeEventListener('scroll', updateDropdownPositions, true)
      window.removeEventListener('resize', updateDropdownPositions)
    }
  }, [tasks])

  useEffect(() => {
    return () => {
      Object.values(searchTimeoutRef.current || {}).forEach(timeoutId => { if (timeoutId) clearTimeout(timeoutId) })
    }
  }, [])

  // Keyboard shortcut: Ctrl+Enter (or Cmd+Enter on Mac) to add new row
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Check for Ctrl+Enter (Windows/Linux) or Cmd+Enter (Mac)
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        // Don't trigger if user is submitting
        if (!submitting) {
          e.preventDefault()
          addTask()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [submitting, addTask])

  const onPickImage = (id, file) => {
    if (!file) return
    if (file instanceof FileList) {
      // Multiple files selected
      processMultipleImageFiles(id, file)
    } else {
      // Single file
      processImageFile(id, file)
    }
  }

  const removeImage = (taskId, imageIndex) => {
    const task = tasks.find(t => t.id === taskId)
    if (!task) return
    
    const newPreviews = task.image_previews.filter((_, i) => i !== imageIndex)
    const newFiles = task.image_files.filter((_, i) => i !== imageIndex)
    updateTask(taskId, 'image_previews', newPreviews)
    updateTask(taskId, 'image_files', newFiles)
    setImageModal({ show: false, taskId: null, imageIndex: null })
  }
  
  const removeAllImages = (taskId) => {
    updateTask(taskId, 'image_previews', [])
    updateTask(taskId, 'image_files', [])
    setImageModal({ show: false, taskId: null, imageIndex: null })
  }

  const showImageModal = (taskId, imageIndex) => setImageModal({ show: true, taskId, imageIndex })
  const closeImageModal = () => setImageModal({ show: false, taskId: null, imageIndex: null })
  const handleChangeImage = (taskId) => {
    fileInputsRef.current[taskId]?.click()
    setImageModal({ show: false, taskId: null, imageIndex: null })
  }

  const handleSubmit = async () => {
    const validTasks = tasks.filter(t => t.description && t.description.trim() !== '')
    if (validTasks.length === 0) {
      showToast('error', 'Validation Error', 'Please add at least one task with a description'); return
    }

    const invalidAssigneeRows = validTasks
      .map((t) => ({ task: t, rowIndex: tasks.indexOf(t) + 1 }))
      .filter(({ task }) => !(task.assignee && (typeof task.assignee.id === 'number' || task.assignee.id === 0)))

    if (invalidAssigneeRows.length > 0) {
      const rows = invalidAssigneeRows.map(r => r.rowIndex).join(', ')
      showToast('error', 'Invalid Assignee', `Please select a valid name from the dropdown for row(s): ${rows}`); return
    }

    if (!window.confirm(`Are you sure you want to create ${validTasks.length} task(s)?`)) return

    setSubmitting(true)
    try {
      const tasksToCreate = validTasks.map(t => ({
        assignee_user_id: typeof t.assignee?.id === 'number' ? t.assignee.id : (t.employee_id !== null && t.employee_id !== undefined && t.employee_id !== '' ? parseInt(t.employee_id, 10) : null),
        assignee_name: t.assignee?.name || null,
        employee_id: typeof t.assignee?.id === 'number' ? t.assignee.id : (t.employee_id !== null && t.employee_id !== undefined && t.employee_id !== '' ? parseInt(t.employee_id, 10) : null),
        description: t.description.trim(),
        due_date: t.due_date || null,
        priority: t.priority || null,
        project_id: t.project_id !== null && t.project_id !== undefined && t.project_id !== '' ? parseInt(t.project_id, 10) : null,
        cc_users: t.cc_users || [],
        // Multiple images (new format)
        images: t.image_previews && t.image_previews.length > 0 ? t.image_previews.map((preview, index) => ({
          data: preview, // Base64 data URL
          name: t.image_files[index]?.name || `image-${index + 1}.jpg`
        })) : undefined,
        // Backward compatibility: single image
        image_data: t.image_previews && t.image_previews.length === 1 ? t.image_previews[0] : null,
        image_name: t.image_files && t.image_files.length === 1 ? t.image_files[0].name : null
      }))

      const data = await createBulkTasks(tasksToCreate, token)
      showToast('success', 'Tasks Created', data.message || `Successfully created ${data.created} task(s)`)
      if (data.errors && data.errors.length > 0) showToast('warning', 'Partial Success', `${data.failed} task(s) failed to create`)

      setTimeout(() => { if (onDirty) onDirty(); onBack() }, 1500)
    } catch (error) {
      console.error('Bulk creation error:', error)
      showToast('error', 'Creation Failed', error.message || 'Failed to create tasks')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <style>{`
        @keyframes blink-row {
          0%, 100% { background-color: transparent; }
          25% { background-color: rgba(59, 130, 246, 0.2); }
          50% { background-color: rgba(59, 130, 246, 0.4); }
          75% { background-color: rgba(59, 130, 246, 0.2); }
        }
        .blink-row-animation {
          animation: blink-row 2s ease-in-out;
        }
      `}</style>
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={onBack} className="p-2 hover:bg-gray-100 rounded-lg transition-colors" disabled={submitting}>
              <ArrowLeft size={24} />
            </button>
            <h1 className="text-2xl font-bold text-gray-900">Bulk Task Creation</h1>
          </div>
          <div className="flex gap-3">
            <button onClick={addTask} className="btn btn-secondary flex items-center gap-2" disabled={submitting}>
              <Plus size={18} /> Add Row
            </button>
            <button onClick={handleSubmit} className="btn btn-primary flex items-center gap-2" disabled={submitting}>
              <Save size={18} /> {submitting ? 'Creating...' : 'Submit All'}
            </button>
          </div>
        </div>
      </div>

      <div className="p-6">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">#</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Description *</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Assign To</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Due Date</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Priority</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Project</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">CC Users</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Images</th>
                  <th className="px-3 py-2 text-center text-xs font-semibold text-gray-700 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>

              <tbody className="bg-white divide-y divide-gray-100">
                {tasks.map((task, index) => (
                  <tr
                    key={task.id}
                    className={`hover:bg-gray-50 transition-colors relative ${task.isDragging ? 'bg-blue-50 ring-2 ring-blue-400 ring-inset' : ''} ${blinkingTaskId === task.id ? 'blink-row-animation' : ''}`}
                    onDragEnter={(e) => handleDragEnter(e, task.id)}
                    onDragLeave={(e) => handleDragLeave(e, task.id)}
                    onDragOver={handleDragOver}
                    onDrop={(e) => handleDrop(e, task.id)}
                    onFocus={() => setFocusedTaskId(task.id)}
                    onBlur={() => { if (focusedTaskId === task.id) setFocusedTaskId(null) }}
                  >
                    {task.isDragging && (
                      <td colSpan="9" className="absolute inset-0 pointer-events-none z-10">
                        <div className="absolute inset-0 bg-blue-100 bg-opacity-30 flex items-center justify-center border-2 border-dashed border-blue-400 rounded">
                          <div className="bg-blue-500 text-white px-4 py-2 rounded-lg shadow-lg flex items-center gap-2">
                            <Upload size={20} /> <span className="font-medium">Drop image here</span>
                          </div>
                        </div>
                      </td>
                    )}

                    <td className="px-3 py-2 text-sm text-gray-500">{index + 1}</td>

                    <td className="px-3 py-2">
                      <textarea
                        value={task.description}
                        onChange={(e) => updateTask(task.id, 'description', e.target.value)}
                        onFocus={() => setFocusedTaskId(task.id)}
                        placeholder="Enter task description..."
                        className="textarea text-sm w-full min-w-[300px]"
                        rows={2}
                        disabled={submitting}
                      />
                    </td>

                    <td className="px-3 py-2">
                      <div className="assignee-dropdown relative">
                        <div className="relative">
                          <input
                            ref={(el) => { assigneeInputRefs.current[task.id] = el }}
                            type="text"
                            value={task.assignee_query || ''}
                            onChange={(e) => handleAssigneeInputChange(task.id, e.target.value)}
                            onFocus={() => { setFocusedTaskId(task.id); openAssigneeDropdown(task.id) }}
                            onBlur={() => handleAssigneeBlur(task.id)}
                            placeholder="Search users..."
                            className="input text-sm w-full pr-8"
                            disabled={submitting}
                          />
                          {task.assignee_query && (
                            <button
                              type="button"
                              onClick={() => clearAssignee(task.id)}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                              disabled={submitting}
                              title="Clear assignee"
                            >
                              <CloseIcon className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        {task.assignee_dropdown_open && (() => {
                          const position = dropdownPositions[`assignee_${task.id}`]
                          if (!position) return null
                          return (
                            <>
                              <div className="fixed inset-0 z-[9998]" onClick={() => updateTask(task.id, 'assignee_dropdown_open', false)} />
                              <div
                                className="fixed z-[10000] bg-white border border-gray-300 rounded-md shadow-xl overflow-y-auto"
                                style={{
                                  width: `${position.width}px`,
                                  maxHeight: `${position.maxHeight}px`,
                                  ...(position.position === 'above' ? { bottom: `${window.innerHeight - position.top}px` } : { top: `${position.top}px` }),
                                  left: `${position.left}px`
                                }}
                              >
                                {!isEmployee && (
                                  <>
                                    <button
                                      type="button"
                                      onMouseDown={() => selectAssignee(task.id, { id: 0, name: 'No Person', role: 'unassigned', relationship: 'none' })}
                                      onClick={() => selectAssignee(task.id, { id: 0, name: 'No Person', role: 'unassigned', relationship: 'none' })}
                                      className="w-full text-left px-3 py-2 text-sm hover:bg-gray-100"
                                      disabled={submitting}
                                    >
                                      No Person
                                    </button>
                                    <div className="border-t border-gray-200" />
                                  </>
                                )}

                                {task.assignee_loading ? (
                                  <div className="px-3 py-2 text-sm text-gray-500">Searching...</div>
                                ) : (
                                  <>
                                    {(task.assignee_options || []).map(option => (
                                      <button
                                        key={option.id}
                                        type="button"
                                        onMouseDown={() => selectAssignee(task.id, option)}
                                        onClick={() => selectAssignee(task.id, option)}
                                        className="w-full text-left px-3 py-2 hover:bg-gray-100"
                                        disabled={submitting}
                                      >
                                        <div className="text-sm font-medium text-gray-900">{option.name}</div>
                                      </button>
                                    ))}
                                    {(!task.assignee_options || task.assignee_options.length === 0) && (
                                      <div className="px-3 py-2 text-sm text-gray-500">No users found</div>
                                    )}
                                  </>
                                )}
                              </div>
                            </>
                          )
                        })()}
                      </div>
                    </td>

                    <td className="px-3 py-2">
                      <input type="date" value={task.due_date} onChange={(e) => updateTask(task.id, 'due_date', e.target.value)} onFocus={() => setFocusedTaskId(task.id)} className="input text-sm w-full" disabled={submitting} />
                    </td>

                    <td className="px-3 py-2">
                      <select value={task.priority} onChange={(e) => updateTask(task.id, 'priority', e.target.value)} onFocus={() => setFocusedTaskId(task.id)} className="select text-sm w-full" disabled={submitting}>
                        <option value="">None</option>
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </td>

                    <td className="px-3 py-2">
                      <select value={task.project_id || ''} onChange={(e) => updateTask(task.id, 'project_id', e.target.value)} onFocus={() => setFocusedTaskId(task.id)} className="select text-sm w-full" disabled={submitting}>
                        <option value="">None</option>
                        {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </td>

                    <td className="px-3 py-2">
                      <div className="relative cc-dropdown">
                        <button ref={(el) => { ccButtonRefs.current[task.id] = el }} type="button" onClick={() => toggleCCDropdown(task.id, !task.cc_dropdown_open)} className="w-full text-left px-3 py-2 text-sm border border-gray-300 rounded-md bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500" disabled={submitting}>
                          <div className="flex items-center justify-between">
                            <span className="truncate">{task.cc_users && task.cc_users.length > 0 ? `${task.cc_users.length} user(s) selected` : 'Select CC users...'}</span>
                            <svg className={`w-4 h-4 transition-transform ${task.cc_dropdown_open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                          </div>
                        </button>

                        {task.cc_dropdown_open && (() => {
                          const position = dropdownPositions[`cc_${task.id}`]
                          if (!position) return null
                          return (
                            <>
                              <div className="fixed inset-0 z-[9998]" onClick={() => toggleCCDropdown(task.id, false)} />
                              <div className="fixed z-[9999] bg-white border border-gray-300 rounded-md shadow-xl overflow-y-auto" style={{
                                width: `${position.width}px`,
                                maxHeight: `${position.maxHeight}px`,
                                ...(position.position === 'above' ? { bottom: `${window.innerHeight - position.top}px` } : { top: `${position.top}px` }),
                                left: `${position.left}px`
                              }}>
                                {team.map(u => (
                                  <label key={u.id} className="flex items-center px-3 py-2 hover:bg-gray-50 cursor-pointer">
                                    <input type="checkbox" checked={task.cc_users && task.cc_users.includes(u.id)} onChange={(e) => {
                                      const currentCC = task.cc_users || []
                                      let newCC
                                      if (e.target.checked) newCC = Array.from(new Set([...currentCC, u.id]))
                                      else newCC = currentCC.filter(id => id !== u.id)
                                      updateTask(task.id, 'cc_users', newCC)
                                    }} className="mr-2 rounded border-gray-300 text-blue-600 focus:ring-blue-500" disabled={submitting} />
                                    <span className="text-sm text-gray-700">{u.name || u.username || `Employee ${u.id}`}</span>
                                  </label>
                                ))}
                              </div>
                            </>
                          )
                        })()}
                      </div>
                    </td>

                    <td className="px-3 py-2 text-center">
                      <div className="flex items-center justify-center gap-2 flex-wrap">
                        {task.image_previews && task.image_previews.length > 0 ? (
                          <>
                            <div className="flex items-center gap-1 flex-wrap justify-center">
                              {task.image_previews.map((preview, index) => (
                                <div key={index} className="relative group">
                                  <img 
                                    src={preview} 
                                    alt={`preview ${index + 1}`} 
                                    className="w-10 h-10 object-cover rounded border cursor-pointer hover:ring-2 hover:ring-blue-400 transition-all" 
                                    onClick={() => showImageModal(task.id, index)} 
                                    title={`Click to view image ${index + 1} of ${task.image_previews.length}`} 
                                  />
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      removeImage(task.id, index)
                                    }}
                                    className="absolute -top-1 -right-1 p-0.5 bg-red-600 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-700"
                                    title="Remove image"
                                  >
                                    <CloseIcon size={10} />
                                  </button>
                                  {task.image_previews.length > 1 && index === 0 && (
                                    <span className="absolute -bottom-1 -right-1 px-1 py-0.5 bg-blue-600 text-white text-[10px] rounded">
                                      +{task.image_previews.length - 1}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                            {task.image_previews.length < 10 && (
                              <button 
                                type="button" 
                                className="inline-flex items-center gap-1 text-xs text-blue-600 hover:bg-blue-50 px-2 py-1 rounded transition-colors" 
                                onClick={() => fileInputsRef.current[task.id]?.click()} 
                                disabled={submitting} 
                                title={`Add more images (${task.image_previews.length}/10)`}
                              >
                                <ImageIcon size={14} /> <span>+</span>
                              </button>
                            )}
                          </>
                        ) : (
                          <div className="relative">
                            <button type="button" className="inline-flex items-center gap-1 text-xs text-blue-600 hover:bg-blue-50 px-2 py-1 rounded transition-colors" onClick={() => fileInputsRef.current[task.id]?.click()} disabled={submitting} title="Click to select, drag & drop, or paste (Ctrl+V) image(s)">
                              <ImageIcon size={14} /> <span>Add</span>
                            </button>
                            {task.isDragging && <div className="absolute -top-1 -right-1 w-2 h-2 bg-blue-500 rounded-full animate-ping" />}
                          </div>
                        )}
                        <input 
                          ref={(el) => { fileInputsRef.current[task.id] = el }} 
                          type="file" 
                          accept="image/*" 
                          multiple
                          className="hidden" 
                          onChange={(e) => onPickImage(task.id, e.target.files)} 
                          disabled={submitting} 
                        />
                      </div>
                    </td>

                    <td className="px-3 py-2 text-center">
                      <div className="flex items-center justify-center gap-3">
                        <button onClick={() => removeTask(task.id)} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors" disabled={submitting} title="Delete row">
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>

            </table>
          </div>
        </div>
      </div>

      {imageModal.show && (() => {
        const task = tasks.find(t => t.id === imageModal.taskId)
        if (!task || !task.image_previews || task.image_previews.length === 0) return null
        const currentImage = task.image_previews[imageModal.imageIndex]
        const totalImages = task.image_previews.length
        
        return (
          <div className="fixed inset-0 bg-black bg-opacity-95 flex items-center justify-center z-50 p-2" onClick={closeImageModal}>
            <div className="relative w-full h-full flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
              <button
                className="absolute top-4 right-4 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg"
                onClick={closeImageModal}
              >
                <CloseIcon size={28} />
              </button>
              
              {totalImages > 1 && (
                <>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      const prevIndex = imageModal.imageIndex > 0 ? imageModal.imageIndex - 1 : totalImages - 1
                      setImageModal({ ...imageModal, imageIndex: prevIndex })
                    }}
                    className="absolute left-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  >
                    ←
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      const nextIndex = imageModal.imageIndex < totalImages - 1 ? imageModal.imageIndex + 1 : 0
                      setImageModal({ ...imageModal, imageIndex: nextIndex })
                    }}
                    className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  >
                    →
                  </button>
                  <div className="absolute top-4 left-1/2 -translate-x-1/2 px-6 py-3 bg-black bg-opacity-70 text-white rounded-lg z-10 text-lg font-semibold">
                    {imageModal.imageIndex + 1} / {totalImages}
                  </div>
                </>
              )}
              
              <img 
                src={currentImage} 
                alt={`Full size preview ${imageModal.imageIndex + 1}`} 
                className="max-w-[95vw] max-h-[95vh] w-auto h-auto object-contain rounded-lg shadow-lg" 
              />
            </div>
          </div>
        )
      })()}

      {globalDragActive && (
        <div className="fixed inset-0 bg-blue-600 bg-opacity-90 z-[10000] flex items-center justify-center pointer-events-none">
          <div className="bg-white rounded-2xl shadow-2xl px-12 py-16 flex flex-col items-center gap-6 max-w-md">
            <div className="bg-blue-100 p-6 rounded-full"><Upload size={64} className="text-blue-600" /></div>
            <div className="text-center">
              <h3 className="text-2xl font-bold text-gray-900 mb-2">Drop Image Here</h3>
              <p className="text-gray-600 text-lg">{focusedTaskId ? `Image will be added to the focused task` : `Image will be added to the first task`}</p>
            </div>
            <div className="flex items-center gap-4 text-sm text-gray-500">
              <div className="flex items-center gap-2"><Upload size={16} /><span>Drag & Drop</span></div>
              <div className="w-px h-4 bg-gray-300" />
              <div className="flex items-center gap-2"><span className="font-mono bg-gray-100 px-2 py-1 rounded">Ctrl+V</span><span>Paste</span></div>
            </div>
          </div>
        </div>
      )}

      {showHelp ? (
        <div className="fixed bottom-4 right-4 bg-white border border-gray-200 rounded-lg shadow-lg p-4 max-w-xs z-[9990] animate-slide-in">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-sm font-semibold text-gray-900 flex items-center gap-2"><ImageIcon size={16} /> Image Upload Tips</h4>
            <button onClick={() => setShowHelp(false)} className="text-gray-400 hover:text-gray-600 transition-colors" title="Dismiss help"><CloseIcon size={16} /></button>
          </div>
          <ul className="text-xs text-gray-600 space-y-1">
            <li className="flex items-start gap-2"><span className="text-blue-600 mt-0.5">•</span><span><strong>Click</strong> "Add image" button</span></li>
            <li className="flex items-start gap-2"><span className="text-blue-600 mt-0.5">•</span><span><strong>Drag & drop</strong> image onto a row</span></li>
            <li className="flex items-start gap-2"><span className="text-blue-600 mt-0.5">•</span><span><strong>Paste</strong> with <kbd className="font-mono bg-gray-100 px-1 rounded">Ctrl+V</kbd></span></li>
            <li className="flex items-start gap-2"><span className="text-blue-600 mt-0.5">•</span><span>Focus a row to target that specific task</span></li>
          </ul>
        </div>
      ) : (
        <button onClick={() => setShowHelp(true)} className="fixed bottom-4 right-4 bg-blue-600 hover:bg-blue-700 text-white p-3 rounded-full shadow-lg z-[9990] transition-all hover:scale-110" title="Show image upload tips">
          <ImageIcon size={20} />
        </button>
      )}
    </div>
  )
}
