import React, { useState, useEffect, useRef } from 'react'
import { X, Image as ImageIcon, Trash2, CheckSquare, Send, CheckCircle, XCircle, Eye, Loader2, FolderKanban, Search, ChevronDown } from 'lucide-react'
import { StepsManager } from './StepsManager'
import { TaskCompletionModal } from './TaskCompletionModal'
import { TaskApprovalModal } from './TaskApprovalModal'
import { TaskTracker } from './TaskTracker'
import { fetchAllUsers } from '../services/api'

export function TaskModal({ task, onClose, onSave, onDelete, readOnly, team, projects, tasks = [], currentUserRole, token, showToast, hideStatusButton = false, showImageTags = true, showTaskTracker = true, onNavigateToTaskTracker }) {
  const [formData, setFormData] = useState({
    description: '',
    employee_id: null,
    due_date: '',
    due_time_hour: '',
    due_time_minute: '00',
    due_time_ampm: 'AM',
    priority: null,
    project_id: null,
    status: 'pending',
    cc_user_ids: [],
    distribute_task: false,
    distribute_to: []
  })
  const [showImageModal, setShowImageModal] = useState(null) // Index of image to show, or null
  const [showCompletionImageModal, setShowCompletionImageModal] = useState(null) // { index, images } or null
  const [showCompletionModal, setShowCompletionModal] = useState(false)
  const [showApprovalModal, setShowApprovalModal] = useState(false)
  // Multiple images support
  const [imageFiles, setImageFiles] = useState([]) // Array of File objects
  const [imagePreviews, setImagePreviews] = useState([]) // Array of preview URLs/data URLs
  const [existingImages, setExistingImages] = useState([]) // Array of existing images from task
  const [imagesToRemove, setImagesToRemove] = useState([]) // Array of image IDs to remove
  const [showSteps, setShowSteps] = useState(true)
  const [saving, setSaving] = useState(false)
  const [originalTaskTag, setOriginalTaskTag] = useState(null) // Store original tag to preserve it
  const [allUsers, setAllUsers] = useState([]) // All users for global assignment
  const [assignToSearchQuery, setAssignToSearchQuery] = useState('')
  const [showAssignToDropdown, setShowAssignToDropdown] = useState(false)
  const [ccSearchQuery, setCCSearchQuery] = useState('')
  const [showCCDropdown, setShowCCDropdown] = useState(false)
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [showTimePicker, setShowTimePicker] = useState(false)
  const fileInputRef = useRef(null)
  const modalRef = useRef(null)
  const mouseDownTargetRef = useRef(null)
  const timePickerRef = useRef(null)
  const hourPickerRef = useRef(null)
  const minutePickerRef = useRef(null)

  // Load all users on mount
  useEffect(() => {
    const loadAllUsers = async () => {
      try {
        setLoadingUsers(true)
        const authToken = token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
        console.log('Loading all users with token:', authToken ? 'present' : 'missing')
        const users = await fetchAllUsers(authToken)
        console.log('Fetched users:', users?.length || 0, 'users')
        // Normalize user data - handle different formats
        const normalizedUsers = users.map(user => ({
          id: user.id,
          name: user.name || `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username || 'Unknown',
          username: user.username,
          first_name: user.first_name,
          last_name: user.last_name,
          role: user.role
        }))
        console.log('Normalized users:', normalizedUsers.length, 'users')
        setAllUsers(normalizedUsers)
      } catch (error) {
        console.error('Error loading all users:', error)
        console.error('Error details:', error.message, error.stack)
        // Fallback to team if fetch fails
        console.log('Falling back to team members:', team.length)
        setAllUsers(team.map(m => ({
          id: m.id,
          name: m.name || m.username || 'Unknown',
          username: m.username,
          role: m.role
        })))
      } finally {
        setLoadingUsers(false)
      }
    }
    loadAllUsers()
  }, [token, team])

  // Filter users based on search query for Assign To
  const filteredAssignToUsers = allUsers.filter(user => 
    user.name?.toLowerCase().includes(assignToSearchQuery.toLowerCase()) ||
    user.username?.toLowerCase().includes(assignToSearchQuery.toLowerCase()) ||
    user.first_name?.toLowerCase().includes(assignToSearchQuery.toLowerCase())
  )

  // Get filtered CC users based on search (exclude managers/admins and No Person)
  const filteredCCUsers = allUsers.filter(user => {
    const role = user.role
    const isManagerOrAdmin = role === 0 || role === 1 || role === 'admin' || role === 'manager'
    const isNoPerson = user.username === 'no_person' || user.id === 0
    const matchesSearch = user.name?.toLowerCase().includes(ccSearchQuery.toLowerCase()) ||
      user.username?.toLowerCase().includes(ccSearchQuery.toLowerCase()) ||
      user.first_name?.toLowerCase().includes(ccSearchQuery.toLowerCase())
    return !isManagerOrAdmin && !isNoPerson && matchesSearch
  })

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.assign-to-dropdown-modal') && !e.target.closest('.cc-dropdown-modal')) {
        setShowAssignToDropdown(false)
        setShowCCDropdown(false)
      }
      if (!e.target.closest('.time-picker-container') && showTimePicker) {
        setShowTimePicker(false)
      }
    }
    
    if (showAssignToDropdown || showCCDropdown || showTimePicker) {
      document.addEventListener('click', handleClickOutside)
      return () => document.removeEventListener('click', handleClickOutside)
    }
  }, [showAssignToDropdown, showCCDropdown, showTimePicker])

  // Track where mouse down occurs to prevent closing modal on drag release
  const handleBackdropMouseDown = (e) => {
    mouseDownTargetRef.current = e.target
  }

  // Handle clicking outside modal to close
  const handleBackdropClick = (e) => {
    // Only close if both mousedown and click happened on the backdrop
    // This prevents closing when dragging from inside the modal and releasing outside
    if (e.target === e.currentTarget && mouseDownTargetRef.current === e.currentTarget) {
      onClose()
    }
    // Reset the ref
    mouseDownTargetRef.current = null
  }

  // Handle Escape key to close modal
  useEffect(() => {
    const handleEscapeKey = (e) => {
      if (e.key === 'Escape') {
        if (showImageModal) {
          setShowImageModal(false)
        } else if (showCompletionImageModal) {
          setShowCompletionImageModal(null)
        } else if (showCompletionModal) {
          setShowCompletionModal(false)
        } else if (showApprovalModal) {
          setShowApprovalModal(false)
        } else {
          onClose()
        }
      }
    }

    document.addEventListener('keydown', handleEscapeKey)
    return () => {
      document.removeEventListener('keydown', handleEscapeKey)
    }
  }, [onClose, showImageModal, showCompletionImageModal, showCompletionModal, showApprovalModal])

  // Normalize an ISO date string to YYYY-MM-DD in local timezone for <input type="date">
  const toDateInputValue = (isoString) => {
    if (!isoString) return ''
    const d = new Date(isoString)
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  // Extract time from ISO datetime string
  const extractTimeFromISO = (isoString) => {
    if (!isoString) return { hour: '', minute: '00', ampm: 'AM' }
    const d = new Date(isoString)
    let hours = d.getHours()
    const minutes = d.getMinutes()
    const ampm = hours >= 12 ? 'PM' : 'AM'
    hours = hours % 12
    hours = hours ? hours : 12 // 0 should be 12
    return {
      hour: String(hours),
      minute: String(minutes).padStart(2, '0'),
      ampm: ampm
    }
  }

  // Combine date and time into ISO datetime string
  const combineDateTime = (dateStr, hour, minute, ampm) => {
    if (!dateStr) return ''
    if (!hour) return dateStr // If no time selected, return just date
    
    // Convert 12-hour to 24-hour
    let hours24 = parseInt(hour)
    if (ampm === 'PM' && hours24 !== 12) {
      hours24 += 12
    } else if (ampm === 'AM' && hours24 === 12) {
      hours24 = 0
    }
    
    const [year, month, day] = dateStr.split('-')
    const date = new Date(year, month - 1, day, hours24, parseInt(minute))
    return date.toISOString()
  }

  // Utility function to clean task descriptions by removing internal tags
  const cleanTaskDescription = (description) => {
    if (!description || typeof description !== 'string') return description || ''
    // Remove [TaskManager:ID Stage:ID Task] tag from end of description
    return description.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/g, '').trim() || description
  }

  // Extract tag from description
  const extractTag = (description) => {
    if (!description || typeof description !== 'string') return null
    const match = description.match(/\[TaskManager:\d+\s+Stage:\d+\s+Task\]/)
    return match ? match[0] : null
  }

  // Extract task manager ID and stage ID from task description
  const extractTaskManagerInfo = (description) => {
    if (!description || typeof description !== 'string') return null
    const match = description.match(/\[TaskManager:(\d+)\s+Stage:(\d+)\s+Task\]/)
    if (!match) return null
    return {
      taskManagerId: parseInt(match[1], 10),
      stageId: parseInt(match[2], 10)
    }
  }

  // Handle click on task tracker label
  const handleTaskTrackerClick = () => {
    if (!task || !task.description) return
    
    const info = extractTaskManagerInfo(task.description)
    if (!info) {
      showToast?.('error', 'Error', 'Task tracker information not found')
      return
    }

    // Store task manager and stage info for navigation
    sessionStorage.setItem('taskTrackerNavigate', JSON.stringify({
      taskManagerId: info.taskManagerId,
      stageId: info.stageId
    }))

    // Navigate to task tracker page
    if (onNavigateToTaskTracker) {
      onNavigateToTaskTracker()
    } else {
      // Fallback: update URL if no callback provided
      const url = new URL(window.location.href)
      url.searchParams.set('page', 'task_tracker')
      window.location.href = url.toString()
    }
  }

  useEffect(() => {
    if (task) {
      // Extract and store the original tag if present
      const tag = extractTag(task.description)
      setOriginalTaskTag(tag)
      
      // Extract time from due_date if present
      const timeData = extractTimeFromISO(task.due_date)
      
      setFormData({
        description: cleanTaskDescription(task.description) || '',
        employee_id: (task.employee_id === 0 ? 0 : (task.employee_id || null)),
        // Convert DB/ISO string to local YYYY-MM-DD to avoid off-by-one
        due_date: toDateInputValue(task.due_date),
        due_time_hour: timeData.hour,
        due_time_minute: timeData.minute,
        due_time_ampm: timeData.ampm,
        // Normalize priority casing to match option values
        priority: task.priority ? String(task.priority).toLowerCase() : '',
        project_id: task.project_id || null,
        status: task.status || 'pending',
        cc_user_ids: Array.isArray(task.ccUsers) ? task.ccUsers.map(u => u.user_id || u.id) : [],
        distribute_task: false,
        distribute_to: []
      })
      // Reset image edit flags when task changes
      setImageFiles([])
      setImagePreviews([])
      setExistingImages([])
      setImagesToRemove([])
      setShowTimePicker(false)
      
      // Load task images (new format: images array or backward compatibility: single image)
      // Debug: Log task images to help diagnose issues
      if (process.env.NODE_ENV === 'development') {
        console.log('TaskModal: Loading task images', {
          taskId: task.id,
          hasImagesArray: !!task.images,
          imagesArrayLength: task.images?.length || 0,
          imagesArray: task.images,
          hasImagePath: !!task.image_path,
          imagePath: task.image_path
        })
      }
      
      if (task.images && Array.isArray(task.images) && task.images.length > 0) {
        // New format: multiple images
        const imageUrls = task.images.map(img => {
          const imagePath = img.thumbnail_path || img.image_path
          if (!imagePath) return null
          return imagePath.startsWith('http') 
            ? imagePath 
            : `${window.location.origin}${imagePath}`
        }).filter(Boolean)
        setExistingImages(task.images)
        setImagePreviews(imageUrls)
        
        if (process.env.NODE_ENV === 'development') {
          console.log('TaskModal: Set images from array', {
            existingImagesCount: task.images.length,
            imageUrlsCount: imageUrls.length
          })
        }
      } else if (task.image_path || task.image_thumbnail_path) {
        // Backward compatibility: single image
        const imagePath = task.image_thumbnail_path || task.image_path
        const imageUrl = imagePath.startsWith('http') 
          ? imagePath 
          : `${window.location.origin}${imagePath}`
        setExistingImages([{ id: null, image_path: task.image_path, thumbnail_path: task.image_thumbnail_path }])
        setImagePreviews([imageUrl])
        
        if (process.env.NODE_ENV === 'development') {
          console.log('TaskModal: Set single image from image_path (backward compat)')
        }
      } else {
        setExistingImages([])
        setImagePreviews([])
        
        if (process.env.NODE_ENV === 'development') {
          console.log('TaskModal: No images found for task')
        }
      }
    }
  }, [task])

  // Scroll to selected values when time picker opens
  useEffect(() => {
    if (showTimePicker) {
      // Scroll to selected hour
      if (hourPickerRef.current && formData.due_time_hour) {
        const hourIndex = parseInt(formData.due_time_hour) - 1
        const hourButton = hourPickerRef.current.children[hourIndex]
        if (hourButton) {
          hourButton.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }
      // Scroll to selected minute
      if (minutePickerRef.current && formData.due_time_minute) {
        const minuteIndex = parseInt(formData.due_time_minute)
        const minuteButton = minutePickerRef.current.children[minuteIndex]
        if (minuteButton) {
          minuteButton.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }
    }
  }, [showTimePicker, formData.due_time_hour, formData.due_time_minute])

  // Normalize role: backend sends numeric (0=admin,1=manager,2=team_lead,3=employee)
  // Some flows may provide string role names. Treat both consistently.
  const isEmployee = currentUserRole === 3 || currentUserRole === 'employee'
  const canApproveCompletion = task?.can_current_user_approve !== undefined
    ? task.can_current_user_approve
    : !isEmployee
  const isAdminOrManager = currentUserRole === 0 || currentUserRole === 1 || currentUserRole === 'admin' || currentUserRole === 'manager'

  const handleSubmit = async (e) => {
    e.preventDefault()
    
    // Prevent multiple submissions
    if (saving) return
    
    // Validate distribute task
    if (formData.distribute_task) {
      if (!formData.distribute_to || formData.distribute_to.length === 0) {
        showToast?.('Please select at least one employee to distribute the task to', 'error')
        return
      }
    }
    
    // Build multiple images payload
    const imageFilesData = imageFiles.map((file, index) => {
      const preview = imagePreviews[existingImages.length + index]
      if (!preview || typeof preview !== 'string') return null
      const match = preview.match(/^data:.*?;base64,(.*)$/)
      const base64 = match ? match[1] : preview
      return {
        data: base64,
        name: file.name || `image-${index + 1}.jpg`
      }
    }).filter(Boolean)
    
    // Backward compatibility: single image payload
    let imagePayload = null
    if (imageFiles.length === 1 && imagePreviews.length === 1) {
      const preview = imagePreviews[existingImages.length] || imagePreviews[0]
      if (preview && typeof preview === 'string') {
        const match = preview.match(/^data:.*?;base64,(.*)$/)
        const base64 = match ? match[1] : preview
        imagePayload = { name: imageFiles[0]?.name || 'task-image', data: base64 }
      }
    }

    // Combine date and time into datetime string
    const normalizedDue = combineDateTime(
      formData.due_date,
      formData.due_time_hour,
      formData.due_time_minute,
      formData.due_time_ampm
    )

    // Preserve the original tag if it existed
    let descriptionToSave = formData.description.trim()
    if (originalTaskTag && !descriptionToSave.includes('[TaskManager:')) {
      descriptionToSave = descriptionToSave + ' ' + originalTaskTag
    }

    const payload = {
      ...formData,
      description: descriptionToSave,
      due_date: normalizedDue,
      // Multiple images (new format)
      imageFiles: imageFilesData.length > 0 ? imageFilesData : undefined,
      imageIdsToRemove: imagesToRemove.length > 0 ? imagesToRemove : undefined,
      imagesRemoved: imagesToRemove.length === existingImages.length && imageFiles.length === 0 && existingImages.length > 0 ? true : undefined,
      // Backward compatibility: single image
      imageRemoved: imagesToRemove.length === existingImages.length && imageFiles.length === 0 && existingImages.length === 1 ? true : undefined,
      ...(imagePayload ? { imageFile: imagePayload } : {})
    }

    setSaving(true)
    try {
      await onSave(payload)
    } catch (error) {
      // Error handling is done by the parent component
      console.error('Save error:', error)
    } finally {
      setSaving(false)
    }
  }

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({
      ...prev,
      [name]: (name === 'employee_id' || name === 'project_id')
        ? ((value === '' || value === undefined || value === null) ? null : parseInt(value, 10))
        : value
    }))

    // Show time picker when date is selected (only if not an employee editing existing task)
    if (name === 'due_date' && value && !readOnly && !(task && isEmployee)) {
      setShowTimePicker(true)
    }

    // Handle special case for "Submit for Completion" status (employees)
    if (name === 'status' && value === 'pending_approval' && isEmployee && !readOnly) {
      // Show completion modal instead of just changing status
      setShowCompletionModal(true)
      // Reset status back to current status
      setFormData(prev => ({ ...prev, status: task.status }))
    }

    // Handle special case for managers/admins completing their own tasks
    // If is_own_task is not set, we still show the modal - backend will determine if auto-approval is needed
    if (name === 'status' && value === 'completed' && isAdminOrManager && !readOnly) {
      // Only show completion modal if task is not already completed and if it's their own task or is_own_task is undefined
      const isOwnTask = task.is_own_task !== false; // Show modal if true or undefined
      const notAlreadyCompleted = task.status !== 'completed' && task.status !== 'pending_approval';
      
      if (isOwnTask && notAlreadyCompleted) {
        // Show completion modal for managers completing their own tasks
        setShowCompletionModal(true)
        // Reset status back to current status
        setFormData(prev => ({ ...prev, status: task.status }))
      }
    }
  }

  const handleTimeChange = (field, value) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const handleSelectAssignee = (user) => {
    setFormData(prev => ({
      ...prev,
      employee_id: user.id
    }))
    setShowAssignToDropdown(false)
    setAssignToSearchQuery('')
  }

  const handleCCChange = (userId) => {
    const isSelected = formData.cc_user_ids.includes(userId)
    if (isSelected) {
      setFormData(prev => ({
        ...prev,
        cc_user_ids: prev.cc_user_ids.filter(id => id !== userId)
      }))
    } else {
      setFormData(prev => ({
        ...prev,
        cc_user_ids: [...prev.cc_user_ids, userId]
      }))
    }
  }

  // Get selected assignee name for display
  const getAssigneeName = () => {
    if (formData.employee_id === null || formData.employee_id === undefined || formData.employee_id === '') {
      return ''
    }
    if (formData.employee_id === 0) {
      return 'No Person'
    }
    const assignee = allUsers.find(u => u.id === formData.employee_id)
    if (assignee) {
      return assignee.name || assignee.username || `User ${assignee.id}`
    }
    // Fallback to team
    const teamAssignee = team.find(t => t.id === formData.employee_id)
    if (teamAssignee) {
      return teamAssignee.name || teamAssignee.username || `Employee ${teamAssignee.id}`
    }
    return ''
  }

  const handleImageChange = (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return

    // Limit to 10 images max
    const remainingSlots = 10 - (imageFiles.length + existingImages.length - imagesToRemove.length)
    const filesToAdd = files.slice(0, Math.max(0, remainingSlots))
    
    if (files.length > remainingSlots) {
      showToast?.('You can only add up to 10 images. Adding ' + filesToAdd.length + ' image(s).', 'warning')
    }

    // Read all files and create previews
    const newFiles = [...filesToAdd]
    const newPreviews = []
    let loadedCount = 0

    filesToAdd.forEach((file, index) => {
      const reader = new FileReader()
      reader.onloadend = () => {
        newPreviews[index] = reader.result
        loadedCount++
        
        // When all files are loaded, update state
        if (loadedCount === filesToAdd.length) {
          setImageFiles(prev => [...prev, ...newFiles])
          setImagePreviews(prev => [...prev, ...newPreviews])
        }
      }
      reader.readAsDataURL(file)
    })
    
    // Reset input so same file can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleRemoveNewImage = (fileIndex) => {
    setImageFiles(prev => prev.filter((_, i) => i !== fileIndex))
    setImagePreviews(prev => {
      const previewIndex = existingImages.length + fileIndex
      return prev.filter((_, i) => i !== previewIndex)
    })
  }

  const handleRemoveExistingImage = (imageId, index) => {
    setImagesToRemove(prev => [...prev, imageId])
    setImagePreviews(prev => prev.filter((_, i) => i !== index))
    setExistingImages(prev => prev.filter(img => img.id !== imageId))
  }

  const removeAllImages = () => {
    const allImageIds = existingImages.map(img => img.id).filter(Boolean)
    setImagesToRemove(prev => [...prev, ...allImageIds])
    setImageFiles([])
    setImagePreviews([])
    setExistingImages([])
  }

  if (!task) return null

  return (
    <>
      <div 
        className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
        onMouseDown={handleBackdropMouseDown}
        onClick={handleBackdropClick}
      >
        <div className="bg-white rounded-xl shadow-xl w-full max-w-7xl max-h-[90vh] overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
            <div className="flex items-center gap-3 flex-1">
              <h2 className="text-xl font-semibold text-gray-900">
                {readOnly ? 'View Task' : 'Edit Task'}
              </h2>
              
              {/* Task Tracker - Compact inline version */}
              {showTaskTracker && <TaskTracker task={task} team={team} />}
              
              {/* Task Tracker Label - Clickable */}
              {(() => {
                const trackerInfo = extractTaskManagerInfo(task?.description || '')
                return trackerInfo ? (
                  <button
                    onClick={handleTaskTrackerClick}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-orange-100 text-orange-800 hover:bg-orange-200 transition-colors cursor-pointer"
                    title="Click to view in Task Tracker"
                  >
                    <FolderKanban size={14} />
                    task tracker
                  </button>
                ) : null
              })()}
              
              <div className="flex items-center gap-2">
                {task && task.isSelfAssigned && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                    Self Assigned
                  </span>
                )}
                {showImageTags && task && (imagePreviews.length > 0 || (task.images && task.images.length > 0) || (task.image_path && task.image_path !== task.completion_image_path)) && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                    📷 {imagePreviews.length > 1 || (task.images && task.images.length > 1) ? `${imagePreviews.length || task.images.length} Images` : 'Has Image'}
                  </span>
                )}
              </div>
            </div>
            <button
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              onClick={onClose}
            >
              <X size={20} />
            </button>
          </div>
          
          <div className="flex h-[calc(90vh-140px)]">
            {/* Left Side - Task Details */}
            <div className="flex-1 p-6 overflow-y-auto">
              <form onSubmit={handleSubmit} className="space-y-6">

                {/* Completion section - Show for both 'completed' and 'pending_approval' status */}
                {task && (task.status === 'completed' || task.status === 'pending_approval') && (task.completion_reply || (task.completion_images && task.completion_images.length > 0) || task.completion_image_path) && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Completion Details {task.status === 'pending_approval' && <span className="text-xs font-normal text-yellow-600">(Pending Approval)</span>}
                    </label>
                    <div className="space-y-3">
                      {task.completion_reply && (
                        <div className="p-3 rounded-lg border border-gray-200 bg-gray-50">
                          <div className="text-xs font-semibold text-gray-700 mb-1">Employee Reply</div>
                          <div className="text-sm text-gray-800 whitespace-pre-wrap break-words">{task.completion_reply}</div>
                        </div>
                      )}
                      {((task.completion_images && task.completion_images.length > 0) || task.completion_image_path) && (
                        <div>
                          <div className="text-xs font-semibold text-gray-700 mb-2">
                            Completion Attachments {task.completion_images && task.completion_images.length > 0 ? `(${task.completion_images.length})` : ''}
                          </div>
                          {task.completion_images && task.completion_images.length > 0 ? (
                            <div className="grid grid-cols-2 gap-3">
                              {task.completion_images.map((img, index) => {
                                const imagePath = img.thumbnail_path || img.image_path
                                const fullImagePath = img.image_path
                                const imageUrl = imagePath.startsWith('http') 
                                  ? imagePath 
                                  : `${window.location.origin}${imagePath}`
                                const fullImageUrl = fullImagePath.startsWith('http')
                                  ? fullImagePath
                                  : `${window.location.origin}${fullImagePath}`
                                
                                return (
                                  <div
                                    key={img.id || index}
                                    className="relative rounded-lg overflow-hidden border border-gray-200 cursor-pointer hover:opacity-90 transition-opacity group"
                                    onClick={() => {
                                      setShowCompletionImageModal({ index, images: task.completion_images })
                                    }}
                                  >
                                    <img
                                      src={imageUrl}
                                      alt={`Completion attachment ${index + 1}`}
                                      className="w-full h-48 object-cover"
                                    />
                                    <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-10 transition-all flex items-center justify-center">
                                      <span className="text-white font-medium opacity-0 group-hover:opacity-100">
                                        Click to view full size
                                      </span>
                                    </div>
                                    {task.completion_images.length > 1 && (
                                      <span className="absolute top-2 right-2 px-2 py-1 bg-blue-600 text-white text-xs rounded">
                                        {index + 1} / {task.completion_images.length}
                                      </span>
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                          ) : task.completion_image_path ? (
                          <div
                            className="relative rounded-lg overflow-hidden border border-gray-200 cursor-pointer hover:opacity-90 transition-opacity"
                              onClick={() => setShowCompletionImageModal({ index: 0, images: [{ image_path: task.completion_image_path, thumbnail_path: task.completion_image_thumbnail_path }] })}
                          >
                            <img
                              src={task.completion_image_thumbnail_path || task.completion_image_path}
                              alt="Completion attachment"
                              className="w-full h-48 object-cover"
                            />
                            <div className="absolute inset-0 bg-black bg-opacity-0 hover:bg-opacity-10 transition-all flex items-center justify-center">
                              <span className="text-white font-medium opacity-0 hover:opacity-100">
                                Click to view full size
                              </span>
                            </div>
                          </div>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Description *
                  </label>
                  <div className="relative">
                    <textarea
                      name="description"
                      value={formData.description}
                      onChange={handleChange}
                      disabled={readOnly}
                      required
                      rows={4}
                      className="textarea"
                      placeholder="Enter task description..."
                    />
                    {task && task.id && (
                      <div className="absolute bottom-2 right-2 group">
                        <Eye 
                          size={16} 
                          className="text-gray-400 hover:text-gray-600 cursor-help transition-colors"
                        />
                        {/* Tooltip */}
                        <div className="absolute right-0 bottom-full mb-2 w-72 bg-gray-900 text-white text-xs rounded-lg py-2.5 px-3 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 shadow-lg">
                          <div className="space-y-1.5">
                            <div>
                              <span className="font-semibold">Created:</span>
                              <span className="ml-1">
                                {task.created_at 
                                  ? new Date(task.created_at).toLocaleString('en-US', {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit'
                                    })
                                  : 'N/A'}
                              </span>
                            </div>
                            <div>
                              <span className="font-semibold">Last Updated:</span>
                              <span className="ml-1">
                                {task.updated_at 
                                  ? new Date(task.updated_at).toLocaleString('en-US', {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit'
                                    })
                                  : 'N/A'}
                              </span>
                            </div>
                            <div>
                              <span className="font-semibold">Assigned To:</span>
                              <span className="ml-1">
                                {(() => {
                                  // Try to find assignee from team list
                                  const assignee = team.find(t => t.id === task.employee_id);
                                  if (assignee) {
                                    return assignee.name || assignee.username || `User ${assignee.id}`;
                                  }
                                  // Fallback to task properties - try to build full name
                                  if (task.employee_name) {
                                    return task.employee_name;
                                  }
                                  if (task.employee_first_name && task.employee_last_name) {
                                    return `${task.employee_first_name} ${task.employee_last_name}`;
                                  }
                                  if (task.employee_first_name) {
                                    return task.employee_first_name;
                                  }
                                  return task.employee_username || 'Unknown';
                                })()}
                              </span>
                            </div>
                            {task.assigned_by && (
                              <div>
                                <span className="font-semibold">Created By:</span>
                                <span className="ml-1">
                                  {(() => {
                                    // Try multiple approaches to find creator name
                                    
                                    // 1. Try to find creator from team list by assigned_by ID
                                    const creator = team.find(t => t.id === task.assigned_by);
                                    if (creator) {
                                      return creator.name || creator.username || `User ${creator.id}`;
                                    }
                                    
                                    // 2. Try to find by creator_user_id (alternative field)
                                    if (task.creator_user_id) {
                                      const creatorById = team.find(t => t.id === task.creator_user_id);
                                      if (creatorById) {
                                        return creatorById.name || creatorById.username || `User ${creatorById.id}`;
                                      }
                                    }
                                    
                                    // 3. Check various task creator name properties
                                    if (task.creator_name) {
                                      return task.creator_name;
                                    }
                                    
                                    if (task.creator_first_name) {
                                      return task.creator_last_name 
                                        ? `${task.creator_first_name} ${task.creator_last_name}`
                                        : task.creator_first_name;
                                    }
                                    
                                    if (task.creator_username) {
                                      return task.creator_username;
                                    }
                                    
                                    // 3.5. Fall back to assigned_by name (computed from database)
                                    if (task.assigned_by_name) {
                                      return task.assigned_by_name;
                                    }
                                    
                                    if (task.assigned_by_first_name) {
                                      return task.assigned_by_last_name 
                                        ? `${task.assigned_by_first_name} ${task.assigned_by_last_name}`
                                        : task.assigned_by_first_name;
                                    }
                                    
                                    if (task.assigned_by_username) {
                                      return task.assigned_by_username;
                                    }
                                    
                                    // 4. If assigned_by equals employee_id, it's self-assigned
                                    if (task.assigned_by === task.employee_id) {
                                      const assignee = team.find(t => t.id === task.employee_id);
                                      if (assignee) {
                                        return `${assignee.name || assignee.username || 'User'} (Self)`;
                                      }
                                    }
                                    
                                    return 'Unknown';
                                  })()}
                                </span>
                              </div>
                            )}
                          </div>
                          {/* Arrow pointer */}
                          <div className="absolute right-4 top-full w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-900"></div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Assign To - Searchable Dropdown */}
                <div className="relative assign-to-dropdown-modal">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {isEmployee ? 'Assign to *' : 'Assigned to *'}
                  </label>
                  <div className="relative">
                    <div className="relative">
                      <Search size={16} className="absolute left-2 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                      <input
                        type="text"
                        value={showAssignToDropdown ? assignToSearchQuery : getAssigneeName()}
                        onChange={(e) => {
                          if (!readOnly && !formData.distribute_task) {
                            setAssignToSearchQuery(e.target.value)
                            if (!showAssignToDropdown) {
                              setShowAssignToDropdown(true)
                            }
                          }
                        }}
                        onFocus={(e) => {
                          if (!readOnly && !formData.distribute_task) {
                            e.stopPropagation()
                            setShowAssignToDropdown(true)
                            setAssignToSearchQuery('')
                          }
                        }}
                        onClick={(e) => {
                          if (!readOnly && !formData.distribute_task) {
                            e.stopPropagation()
                            setShowAssignToDropdown(true)
                            setAssignToSearchQuery('')
                          }
                        }}
                        placeholder={showAssignToDropdown ? "Search users..." : (isEmployee ? 'Select who to assign to...' : 'Select employee...')}
                        disabled={readOnly || formData.distribute_task}
                        className={`w-full px-3 py-2 pl-8 pr-8 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent ${readOnly || formData.distribute_task ? 'bg-gray-100 cursor-not-allowed' : 'bg-white'}`}
                      />
                      <ChevronDown size={16} className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                    </div>
                    {showAssignToDropdown && !readOnly && !formData.distribute_task && (
                      <div 
                        className="absolute z-30 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-64 overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {/* Options List - No separate search box, just the list */}
                        <div className="overflow-y-auto max-h-64">
                          {loadingUsers ? (
                            <div className="p-4 text-center text-gray-500">Loading users...</div>
                          ) : (
                            <>
                              {!isEmployee && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormData(prev => ({ ...prev, employee_id: 0 }))
                                    setShowAssignToDropdown(false)
                                    setAssignToSearchQuery('')
                                  }}
                                  className={`w-full px-3 py-2 text-left hover:bg-gray-100 transition-colors ${formData.employee_id === 0 ? 'bg-blue-50 font-medium' : ''}`}
                                >
                                  No Person
                                </button>
                              )}
                              {filteredAssignToUsers.map(user => (
                                <button
                                  key={user.id}
                                  type="button"
                                  onClick={() => handleSelectAssignee(user)}
                                  className={`w-full px-3 py-2 text-left hover:bg-gray-100 transition-colors ${formData.employee_id === user.id ? 'bg-blue-50 font-medium' : ''}`}
                                >
                                  {user.name || user.username} {user.role === 1 ? '(Manager)' : user.role === 0 ? '(Admin)' : ''}
                                </button>
                              ))}
                              {filteredAssignToUsers.length === 0 && (
                                <div className="p-4 text-center text-gray-500">No users found</div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  {isEmployee && allUsers.length > 1 && (
                    <p className="mt-1 text-xs text-blue-600">
                      💡 You can assign tasks to your manager to remind them about important items
                    </p>
                  )}
                </div>

                {/* Distribute Task Section - Manager/Admin Only */}
                {isAdminOrManager && !readOnly && (
                  <div className="border border-blue-200 rounded-lg p-4 bg-blue-50">
                    <div className="flex items-center gap-3 mb-3">
                      <input
                        type="checkbox"
                        id="distribute_task"
                        checked={formData.distribute_task}
                        onChange={(e) => {
                          const isChecked = e.target.checked
                          setFormData(prev => ({
                            ...prev,
                            distribute_task: isChecked,
                            distribute_to: isChecked ? [] : []
                            // Keep employee_id as is - don't clear it
                          }))
                        }}
                        className="h-5 w-5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                      <label htmlFor="distribute_task" className="text-sm font-semibold text-blue-900 cursor-pointer">
                        📤 Distribute Task to Multiple Employees
                      </label>
                    </div>
                    
                    {formData.distribute_task && (
                      <div>
                        <p className="text-xs text-blue-700 mb-3">
                          Select employees to distribute this task. Each employee will get their own independent copy to complete.
                        </p>
                        {task?.employee_id && task.employee_id !== 0 && (
                          <p className="text-xs text-amber-700 mb-3 bg-amber-50 p-2 rounded border border-amber-200">
                            ⚠️ Currently assigned to: <strong>{team.find(t => t.id === task.employee_id)?.name || team.find(t => t.id === task.employee_id)?.username || 'Employee'}</strong> (already has this task)
                          </p>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-3 bg-white border border-blue-200 rounded-lg">
                          {(() => {
                            // Get the current employee who already has this task
                            const currentEmployeeId = task?.employee_id
                            
                            // Get the current task description (use formData if changed, otherwise task description)
                            const currentDescription = formData.description || task?.description || ''
                            
                            // Find all employees who already have a task with the same description
                            const employeesWithSameTask = new Set()
                            if (currentDescription.trim()) {
                              (tasks || []).forEach(t => {
                                if (t.description && t.description.trim().toLowerCase() === currentDescription.trim().toLowerCase()) {
                                  if (t.employee_id) {
                                    employeesWithSameTask.add(t.employee_id)
                                  }
                                }
                              })
                            }
                            
                            // Filter to show only employees under this manager
                            const filteredTeam = (team || []).filter(u => {
                              const role = u.role
                              const isManagerOrAdmin = role === 0 || role === 1 || role === 'admin' || role === 'manager'
                              const isNoPerson = u.username === 'no_person' || u.id === 0
                              const alreadyHasTask = employeesWithSameTask.has(u.id)
                              
                              // Exclude managers, admins, no_person, and employees who already have this task
                              return !isManagerOrAdmin && !isNoPerson && !alreadyHasTask
                            })
                            return filteredTeam.length > 0 ? (
                              filteredTeam.map(u => {
                                const id = u.id
                                const label = u.name || u.username || `Employee ${u.id}`
                                const checked = formData.distribute_to.includes(id)
                                return (
                                  <label key={id} className="flex items-center gap-2 text-sm hover:bg-blue-50 p-2 rounded">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) => {
                                        const isChecked = e.target.checked
                                        setFormData(prev => {
                                          const current = new Set(prev.distribute_to || [])
                                          if (isChecked) current.add(id); else current.delete(id)
                                          return { ...prev, distribute_to: Array.from(current) }
                                        })
                                      }}
                                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                    />
                                    <span>{label}</span>
                                  </label>
                                )
                              })
                            ) : (
                              <div className="text-xs text-gray-500 col-span-2 text-center py-2">
                                {(() => {
                                  const currentDescription = formData.description || task?.description || ''
                                  const employeesWithSameTask = new Set()
                                  if (currentDescription.trim()) {
                                    (tasks || []).forEach(t => {
                                      if (t.description && t.description.trim().toLowerCase() === currentDescription.trim().toLowerCase()) {
                                        if (t.employee_id) {
                                          employeesWithSameTask.add(t.employee_id)
                                        }
                                      }
                                    })
                                  }
                                  
                                  if (employeesWithSameTask.size > 0) {
                                    return 'All employees already have this task'
                                  } else if (currentEmployeeId && currentEmployeeId !== 0) {
                                    return 'No other employees available to distribute to'
                                  } else {
                                    return 'No employees available to distribute to'
                                  }
                                })()}
                              </div>
                            )
                          })()}
                        </div>
                        {(() => {
                          // Calculate how many employees were filtered out due to already having the task
                          const currentDescription = formData.description || task?.description || ''
                          const employeesWithSameTask = new Set()
                          if (currentDescription.trim()) {
                            (tasks || []).forEach(t => {
                              if (t.description && t.description.trim().toLowerCase() === currentDescription.trim().toLowerCase()) {
                                if (t.employee_id) {
                                  employeesWithSameTask.add(t.employee_id)
                                }
                              }
                            })
                          }
                          
                          // Get filtered employees (exclude the current one and No Person)
                          const filteredEmployeeIds = Array.from(employeesWithSameTask).filter(empId => {
                            return empId !== 0 && empId !== task?.employee_id
                          })
                          
                          // Get employee names for the filtered list
                          const filteredEmployeeNames = filteredEmployeeIds
                            .map(empId => {
                              const emp = team.find(t => t.id === empId)
                              return emp ? (emp.name || emp.username || `Employee ${empId}`) : null
                            })
                            .filter(Boolean)
                          
                          return (
                            <>
                              {filteredEmployeeNames.length > 0 && (
                                <p className="text-xs text-amber-700 mt-2 bg-amber-50 p-2 rounded border border-amber-200">
                                  ℹ️ Already has this task: <strong>{filteredEmployeeNames.join(', ')}</strong> {filteredEmployeeNames.length === 1 ? 'is' : 'are'} not shown
                                </p>
                              )}
                              {formData.distribute_to.length > 0 && (
                                <p className="text-xs text-blue-700 mt-2 font-medium">
                                  ✓ Task will be distributed to {formData.distribute_to.length} employee{formData.distribute_to.length !== 1 ? 's' : ''}
                                </p>
                              )}
                            </>
                          )
                        })()}
                      </div>
                    )}
                  </div>
                )}

                <div className="relative">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Due Date
                    {task && isEmployee && (
                      <span className="text-xs font-normal text-gray-500 ml-2">(Manager only)</span>
                    )}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      name="due_date"
                      value={formData.due_date}
                      onChange={handleChange}
                      disabled={readOnly || (task && isEmployee)}
                      className={`input flex-1 ${(readOnly || (task && isEmployee)) ? 'cursor-not-allowed bg-gray-100' : ''}`}
                    />
                    {(formData.due_date || formData.due_time_hour) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          if (!readOnly && !(task && isEmployee) && formData.due_date) {
                            setShowTimePicker(!showTimePicker)
                          }
                        }}
                        disabled={readOnly || (task && isEmployee) || !formData.due_date}
                        className="px-4 py-2 border border-gray-300 rounded-lg bg-white hover:bg-gray-50 disabled:bg-gray-100 disabled:cursor-not-allowed text-sm font-medium text-gray-700"
                      >
                        {formData.due_time_hour 
                          ? `${formData.due_time_hour}:${formData.due_time_minute} ${formData.due_time_ampm}`
                          : 'Set Time'}
                      </button>
                    )}
                  </div>
                  
                  {/* Time Picker */}
                  {showTimePicker && formData.due_date && !readOnly && !(task && isEmployee) && (
                    <div 
                      ref={timePickerRef}
                      className="time-picker-container absolute z-50 mt-2 bg-white border border-gray-300 rounded-lg shadow-xl p-4"
                      onClick={(e) => e.stopPropagation()}
                      style={{ minWidth: '320px', maxWidth: '400px' }}
                    >
                      <div className="flex gap-3">
                        {/* Hour Picker */}
                        <div className="flex-1">
                          <div className="text-xs font-semibold text-gray-600 mb-2 text-center">Hour</div>
                          <div ref={hourPickerRef} className="border border-gray-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto scroll-area--thin">
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((hour) => (
                              <button
                                key={hour}
                                type="button"
                                onClick={() => handleTimeChange('due_time_hour', String(hour))}
                                className={`w-full px-4 py-2.5 text-center hover:bg-blue-50 transition-colors border-b border-gray-100 last:border-b-0 ${
                                  formData.due_time_hour === String(hour)
                                    ? 'bg-blue-600 text-white font-semibold border-blue-700'
                                    : 'text-gray-700 bg-white'
                                }`}
                              >
                                {String(hour).padStart(2, '0')}
                              </button>
                            ))}
                          </div>
                        </div>
                        
                        {/* Minute Picker */}
                        <div className="flex-1">
                          <div className="text-xs font-semibold text-gray-600 mb-2 text-center">Minute</div>
                          <div ref={minutePickerRef} className="border border-gray-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto scroll-area--thin">
                            {Array.from({ length: 60 }, (_, i) => i).map((minute) => (
                              <button
                                key={minute}
                                type="button"
                                onClick={() => handleTimeChange('due_time_minute', String(minute).padStart(2, '0'))}
                                className={`w-full px-3 py-1.5 text-center hover:bg-blue-50 transition-colors text-sm border-b border-gray-100 last:border-b-0 ${
                                  formData.due_time_minute === String(minute).padStart(2, '0')
                                    ? 'bg-blue-600 text-white font-semibold border-blue-700'
                                    : 'text-gray-700 bg-white'
                                }`}
                              >
                                {String(minute).padStart(2, '0')}
                              </button>
                            ))}
                          </div>
                        </div>
                        
                        {/* AM/PM Picker */}
                        <div className="flex-1">
                          <div className="text-xs font-semibold text-gray-600 mb-2 text-center">Period</div>
                          <div className="border border-gray-200 rounded-lg overflow-hidden">
                            <button
                              type="button"
                              onClick={() => handleTimeChange('due_time_ampm', 'AM')}
                              className={`w-full px-4 py-3 text-center hover:bg-blue-50 transition-colors font-medium ${
                                formData.due_time_ampm === 'AM'
                                  ? 'bg-blue-600 text-white font-semibold'
                                  : 'text-gray-700 bg-white'
                              }`}
                            >
                              AM
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTimeChange('due_time_ampm', 'PM')}
                              className={`w-full px-4 py-3 text-center hover:bg-blue-50 transition-colors border-t border-gray-200 font-medium ${
                                formData.due_time_ampm === 'PM'
                                  ? 'bg-blue-600 text-white font-semibold'
                                  : 'text-gray-700 bg-white'
                              }`}
                            >
                              PM
                            </button>
                          </div>
                        </div>
                      </div>
                      <div className="mt-4 pt-3 border-t border-gray-200">
                        <button
                          type="button"
                          onClick={() => setShowTimePicker(false)}
                          className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                 <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Priority
                    {task && isEmployee && (
                      <span className="text-xs font-normal text-gray-500 ml-2">(Manager only)</span>
                    )}
                  </label>
                  <select
                    name="priority"
                    value={formData.priority || ''}
                    onChange={handleChange}
                    disabled={readOnly || (task && isEmployee)}
                    className={`select ${(readOnly || (task && isEmployee)) ? 'cursor-not-allowed bg-gray-100' : ''}`}
                  >
                    <option value="">None</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>

                 <div>
                   <label className="block text-sm font-medium text-gray-700 mb-2">
                     Project
                   </label>
                   <select
                     name="project_id"
                     value={formData.project_id || ''}
                     onChange={handleChange}
                     disabled={readOnly}
                     className="select"
                   >
                     <option value="">None</option>
                     {(projects || []).map(p => (
                       <option key={p.id} value={p.id}>{p.name}</option>
                     ))}
                   </select>
                 </div>

                

                {!hideStatusButton && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Status
                    </label>
                    <div className="space-y-2">
                      <select
                        name="status"
                        value={formData.status}
                        onChange={handleChange}
                        disabled={readOnly}
                        className="select"
                      >
                        <option value="pending">Pending</option>
                        <option value="in_progress">In Progress</option>
                        {isEmployee ? (
                          <>
                            <option value="pending_approval">Submit for Completion</option>
                            <option value="overdue">Overdue</option>
                          </>
                        ) : (
                          <>
                            <option value="completed">Completed</option>
                            <option value="overdue">Overdue</option>
                          </>
                        )}
                      </select>
                    

                    {/* Manager approval section */}
                {canApproveCompletion && !readOnly && formData.status === 'pending_approval' && task.completion_reply && (
                      <div className="mt-3 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                        <div className="space-y-3">
                          <div>
                            <h4 className="text-sm font-medium text-yellow-900">Task Completion Pending Approval</h4>
                            <p className="text-xs text-yellow-700 mt-1">
                              Employee has submitted completion details for your review
                            </p>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setShowApprovalModal(true)}
                              className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-yellow-700 bg-yellow-100 border border-yellow-300 rounded-lg hover:bg-yellow-200 transition-colors"
                            >
                              <CheckCircle size={16} />
                              Review & Decide
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                    </div>
                  </div>
                )}

                {/* CC Users - Searchable Dropdown with Checkboxes */}
                {!isEmployee && (
                  <div className="relative cc-dropdown-modal">
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      CC Users
                    </label>
                    <div className="relative">
                      <div className="relative">
                        <Search size={16} className="absolute left-2 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                        <input
                          type="text"
                          value={showCCDropdown ? ccSearchQuery : (formData.cc_user_ids.length > 0 
                            ? `${formData.cc_user_ids.length} user${formData.cc_user_ids.length > 1 ? 's' : ''} selected`
                            : '')}
                          onChange={(e) => {
                            if (!readOnly) {
                              setCCSearchQuery(e.target.value)
                              if (!showCCDropdown) {
                                setShowCCDropdown(true)
                              }
                            }
                          }}
                          onFocus={(e) => {
                            if (!readOnly) {
                              e.stopPropagation()
                              setShowCCDropdown(true)
                              setCCSearchQuery('')
                            }
                          }}
                          onClick={(e) => {
                            if (!readOnly) {
                              e.stopPropagation()
                              setShowCCDropdown(true)
                              setCCSearchQuery('')
                            }
                          }}
                          placeholder={showCCDropdown ? "Search users..." : "Search or select CC users..."}
                          disabled={readOnly}
                          className={`w-full px-3 py-2 pl-8 pr-8 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white ${readOnly ? 'cursor-not-allowed bg-gray-100' : ''}`}
                        />
                        <ChevronDown size={16} className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                      </div>
                      {showCCDropdown && !readOnly && (
                        <div 
                          className="absolute z-30 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-64 overflow-hidden"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {/* Options List with Checkboxes - No separate search box, just the list */}
                          <div className="overflow-y-auto max-h-64">
                            {loadingUsers ? (
                              <div className="p-4 text-center text-gray-500">Loading users...</div>
                            ) : filteredCCUsers.length > 0 ? (
                              filteredCCUsers.map(user => {
                                const isSelected = formData.cc_user_ids.includes(user.id)
                                return (
                                  <label
                                    key={user.id}
                                    className="flex items-center px-3 py-2 hover:bg-gray-100 cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={() => handleCCChange(user.id)}
                                      className="mr-2 w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                                    />
                                    <span className="text-sm">{user.name || user.username}</span>
                                  </label>
                                )
                              })
                            ) : (
                              <div className="p-4 text-center text-gray-500">No users found</div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 mt-1">Select users to notify on updates.</p>
                  </div>
                )}

                {!readOnly && (
                  <div className="flex justify-between pt-4 border-t border-gray-200">
                    <div>
                      {isAdminOrManager && onDelete && (
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => {
                            if (window.confirm('Are you sure you want to delete this task? This action cannot be undone.')) {
                              onDelete(task.id)
                            }
                          }}
                        >
                          <Trash2 size={16} className="mr-2" />
                          Delete Task
                        </button>
                      )}
                    </div>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={onClose}
                        disabled={saving}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={saving}
                      >
                        {saving ? (
                          <>
                            <Loader2 size={16} className="mr-2 animate-spin" />
                            Saving...
                          </>
                        ) : (
                          'Save Changes'
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </form>
            </div>

            {/* Right Side - Image Section and Steps */}
            <div className="flex-1 p-6 bg-gray-50 border-l border-gray-200 overflow-y-auto">
              <div className="h-full min-h-0 flex flex-col">
                {/* Tab Headers */}
                <div className="flex gap-2 mb-6">
                  <button
                    onClick={() => setShowSteps(false)}
                    className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors ${
                      !showSteps 
                        ? 'bg-white text-blue-600 shadow-sm' 
                        : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-2">
                      <ImageIcon size={16} />
                      Images
                    </div>
                  </button>
                  <button
                    onClick={() => setShowSteps(true)}
                    className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors ${
                      showSteps 
                        ? 'bg-white text-blue-600 shadow-sm' 
                        : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-2">
                      <CheckSquare size={16} />
                      Steps
                    </div>
                  </button>
                </div>

                {/* Content Area */}
                {showSteps ? (
                  <div className="flex-1 overflow-y-auto">
                    <StepsManager 
                      entityId={task?.id} 
                      entityType="task" 
                      token={token}
                      showToast={showToast}
                      onProgressUpdate={() => {}} // Not used in TaskModal
                    />
                  </div>
                ) : (
                  <>
                    <h3 className="text-lg font-semibold text-gray-900 mb-6">Images</h3>
                
                <div className="flex-1 min-h-0 flex flex-col">
                  {/* Images Grid */}
                  <div className="flex-1 bg-white rounded-lg border-2 border-dashed border-gray-300 p-4 mb-4 overflow-y-auto">
                    {imagePreviews.length > 0 ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-3">
                          {imagePreviews.map((preview, index) => {
                            const isExisting = index < existingImages.length
                            const imageId = isExisting ? existingImages[index]?.id : null
                            const imageIndex = isExisting ? index : index - existingImages.length
                            
                            return (
                              <div key={isExisting ? `existing-${imageId || index}` : `new-${imageIndex}`} className="relative group">
                                <div className="aspect-square bg-gray-100 rounded-lg overflow-hidden">
                          <img
                                    src={preview}
                                    alt={`Task image ${index + 1}`}
                                    className="w-full h-full object-cover cursor-pointer hover:opacity-90 transition-opacity"
                                    onClick={() => setShowImageModal(index)}
                          />
                        </div>
                                {!readOnly && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isExisting && imageId) {
                                        handleRemoveExistingImage(imageId, index)
                                      } else {
                                        handleRemoveNewImage(imageIndex)
                                      }
                                    }}
                                    className="absolute top-1 right-1 p-1 bg-red-600 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-700"
                                    title="Remove image"
                                  >
                                    <X size={14} />
                                  </button>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center">
                        <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4">
                          <ImageIcon size={32} className="text-gray-400" />
                        </div>
                        <p className="text-gray-500 text-sm mb-2">No images attached</p>
                        <p className="text-gray-400 text-xs">Click "Add Images" to attach photos</p>
                      </div>
                    )}
                  </div>
                  
                  {/* Action Buttons */}
                  {!readOnly && (
                  <div className="sticky bottom-0 bg-gray-50 pt-0 pb-0">
                      <div className="flex gap-3 flex-wrap">
                        <label className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer">
                        <ImageIcon size={18} />
                          {imagePreviews.length > 0 ? 'Add More Images' : 'Add Images'}
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                            multiple
                        className="hidden"
                        onChange={handleImageChange}
                      />
                        </label>
                        {imagePreviews.length > 0 && (
                        <button
                          type="button"
                            onClick={removeAllImages}
                          className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                        >
                          <Trash2 size={18} />
                            Remove All
                        </button>
                      )}
                    </div>
                      {imagePreviews.length > 0 && (
                        <p className="text-xs text-gray-500 mt-2 text-center">
                          {imagePreviews.length} / 10 images
                        </p>
                      )}
                  </div>
                  )}
                </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    
      {/* Image Lightbox Modal - Multiple Images Support */}
      {showImageModal !== null && imagePreviews[showImageModal] && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-95 flex items-center justify-center z-[60] p-2"
          onClick={() => setShowImageModal(null)}
        >
          <div className="relative w-full h-full flex items-center justify-center">
            <button
              className="absolute top-4 right-4 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg"
              onClick={() => setShowImageModal(null)}
            >
              <X size={28} />
            </button>
            
            {/* Navigation Arrows */}
            {imagePreviews.length > 1 && (
              <>
                <button
                  className="absolute left-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  onClick={(e) => {
                    e.stopPropagation()
                    setShowImageModal(showImageModal > 0 ? showImageModal - 1 : imagePreviews.length - 1)
                  }}
                >
                  ←
                </button>
                <button
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  onClick={(e) => {
                    e.stopPropagation()
                    setShowImageModal(showImageModal < imagePreviews.length - 1 ? showImageModal + 1 : 0)
                  }}
                >
                  →
                </button>
              </>
            )}
            
            {/* Image Counter */}
            {imagePreviews.length > 1 && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 px-6 py-3 bg-black bg-opacity-70 text-white rounded-lg z-10 text-lg font-semibold">
                {showImageModal + 1} / {imagePreviews.length}
              </div>
            )}
            
            <img
              src={(() => {
                // Get full-size image URL for lightbox
                const index = showImageModal
                const isExisting = index < existingImages.length
                
                if (isExisting && existingImages[index]) {
                  // Use full-size image_path instead of thumbnail
                  const imagePath = existingImages[index].image_path || existingImages[index].thumbnail_path
                  if (imagePath) {
                    return imagePath.startsWith('http') 
                      ? imagePath 
                      : `${window.location.origin}${imagePath}`
                  }
                }
                // For new images (data URLs) or fallback, use preview
                return imagePreviews[index]
              })()}
              alt={`Task attachment ${showImageModal + 1} full size`}
              className="max-w-[95vw] max-h-[95vh] w-auto h-auto object-contain rounded-lg mx-auto"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}

      {/* Completion Image Lightbox Modal */}
      {showCompletionImageModal && showCompletionImageModal.images && showCompletionImageModal.images.length > 0 && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-95 flex items-center justify-center z-[60] p-2"
          onClick={() => setShowCompletionImageModal(null)}
        >
          <div className="relative w-full h-full flex items-center justify-center">
            <button
              className="absolute top-4 right-4 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg"
              onClick={() => setShowCompletionImageModal(null)}
            >
              <X size={28} />
            </button>
            
            {/* Navigation Arrows */}
            {showCompletionImageModal.images.length > 1 && (
              <>
                <button
                  className="absolute left-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  onClick={(e) => {
                    e.stopPropagation()
                    const prevIndex = showCompletionImageModal.index > 0 
                      ? showCompletionImageModal.index - 1 
                      : showCompletionImageModal.images.length - 1
                    setShowCompletionImageModal({ ...showCompletionImageModal, index: prevIndex })
                  }}
                >
                  ←
                </button>
                <button
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  onClick={(e) => {
                    e.stopPropagation()
                    const nextIndex = showCompletionImageModal.index < showCompletionImageModal.images.length - 1 
                      ? showCompletionImageModal.index + 1 
                      : 0
                    setShowCompletionImageModal({ ...showCompletionImageModal, index: nextIndex })
                  }}
                >
                  →
                </button>
              </>
            )}
            
            {/* Image Counter */}
            {showCompletionImageModal.images.length > 1 && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 px-6 py-3 bg-black bg-opacity-70 text-white rounded-lg z-10 text-lg font-semibold">
                {showCompletionImageModal.index + 1} / {showCompletionImageModal.images.length}
              </div>
            )}
            
            {(() => {
              const currentImage = showCompletionImageModal.images[showCompletionImageModal.index]
              const imagePath = currentImage.image_path
              const imageUrl = imagePath.startsWith('http')
                ? imagePath
                : `${window.location.origin}${imagePath}`
              
              return (
                <img 
                  src={imageUrl} 
                  alt={`Completion attachment ${showCompletionImageModal.index + 1} full size`}
                  className="max-w-[95vw] max-h-[95vh] w-auto h-auto object-contain rounded-lg mx-auto"
              onClick={(e) => e.stopPropagation()}
            />
              )
            })()}
          </div>
        </div>
      )}

      {/* Task Completion Modal */}
      {showCompletionModal && (
        <TaskCompletionModal
          task={task}
          onClose={() => setShowCompletionModal(false)}
          onSubmit={(updatedTask) => {
            // Refresh the task data
            onSave({ ...task, ...updatedTask })
            setShowCompletionModal(false)
          }}
          token={token}
          showToast={showToast}
          currentUserRole={currentUserRole}
        />
      )}

      {/* Task Approval Modal */}
      {showApprovalModal && (
        <TaskApprovalModal
          task={task}
          onClose={() => setShowApprovalModal(false)}
          onApprove={() => {
            // Refresh the task data
            onSave({ ...task, status: 'completed' })
            setShowApprovalModal(false)
          }}
          onReject={() => {
            // Refresh the task data
            onSave({ ...task, status: 'rejected' })
            setShowApprovalModal(false)
          }}
          token={token}
          showToast={showToast}
        />
      )}
    </>
  )
}