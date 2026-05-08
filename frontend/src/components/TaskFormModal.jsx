import React, { useState, useEffect } from 'react'
import { X, Image as ImageIcon, Trash2, Calendar, CheckSquare, Loader2, Search, ChevronDown } from 'lucide-react'
import { StepsManager } from './StepsManager'
import { TaskCompletionModal } from './TaskCompletionModal'
import { fetchAllUsers } from '../services/api'

export function TaskFormModal({ 
  task, 
  onClose, 
  onSave, 
  onDelete, 
  taskNumber,
  team = [],
  projects = [],
  token,
  readOnly = false,
  currentUserRole,
  currentUserId,
  showToast
}) {
  const [formData, setFormData] = useState({
    description: '',
    assign_to: '',
    assign_to_id: null,
    due_date: '',
    priority: '',
    project_id: '',
    cc_user_ids: [],
    status: 'pending'
  })
  const [allUsers, setAllUsers] = useState([]) // All users for global assignment
  const [assignToOptions, setAssignToOptions] = useState([])
  const [assignToSearchQuery, setAssignToSearchQuery] = useState('')
  const [showAssignToDropdown, setShowAssignToDropdown] = useState(false)
  const [ccSearchQuery, setCCSearchQuery] = useState('')
  const [showCCDropdown, setShowCCDropdown] = useState(false)
  const [ccSelectedUsers, setCCSelectedUsers] = useState([])
  // Multiple images support
  const [imageFiles, setImageFiles] = useState([]) // Array of File objects
  const [imagePreviews, setImagePreviews] = useState([]) // Array of preview URLs/data URLs
  const [existingImages, setExistingImages] = useState([]) // Array of existing images from task (with IDs)
  const [imagesToRemove, setImagesToRemove] = useState([]) // Array of image IDs to remove
  const [showImagesTab, setShowImagesTab] = useState(false)
  const [showImageLightbox, setShowImageLightbox] = useState(null) // Index of image to show in lightbox
  const [showStepsTab, setShowStepsTab] = useState(true)
  const [saving, setSaving] = useState(false)
  const [createdTaskId, setCreatedTaskId] = useState(null)
  const [localSteps, setLocalSteps] = useState([]) // Steps created before task creation
  const [newStepText, setNewStepText] = useState('')
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [showCompletionModal, setShowCompletionModal] = useState(false)

  // Load all users on mount
  useEffect(() => {
    const loadAllUsers = async () => {
      try {
        setLoadingUsers(true)
        const authToken = token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
        console.log('TaskFormModal: Loading all users with token:', authToken ? 'present' : 'missing')
        const users = await fetchAllUsers(authToken)
        console.log('TaskFormModal: Fetched users:', users?.length || 0, 'users')
        // Normalize user data - handle different formats
        const normalizedUsers = users.map(user => ({
          id: user.id,
          name: user.name || `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username || 'Unknown',
          username: user.username,
          first_name: user.first_name,
          last_name: user.last_name
        }))
        console.log('TaskFormModal: Normalized users:', normalizedUsers.length, 'users')
        setAllUsers(normalizedUsers)
      } catch (error) {
        console.error('TaskFormModal: Error loading all users:', error)
        console.error('TaskFormModal: Error details:', error.message, error.stack)
        // Fallback to team if fetch fails
        console.log('TaskFormModal: Falling back to team members:', team.length)
        setAllUsers(team.map(m => ({
          id: m.id,
          name: m.name || m.username || 'Unknown',
          username: m.username
        })))
      } finally {
        setLoadingUsers(false)
      }
    }
    loadAllUsers()
  }, [token, team])

  useEffect(() => {
    // Reset createdTaskId and localSteps when task changes
    if (task) {
      setCreatedTaskId(null)
      setLocalSteps([])
      setNewStepText('')
      // Edit mode - populate form with task data
      // Extract CC user IDs from ccUsers array (like TaskModal does)
      const ccUserIds = Array.isArray(task.ccUsers) 
        ? task.ccUsers.map(u => u.user_id || u.id) 
        : (task.cc_user_ids || [])
      
      // Find CC user objects from allUsers array based on IDs
      const ccUsers = ccUserIds
        .map(userId => allUsers.find(m => m.id === userId))
        .filter(Boolean) // Remove any undefined entries
      
      // Get assignee name - try multiple sources
      let assignToName = task.assign_to_name || ''
      let assignToId = task.assign_to_id || null
      
      // If assign_to_name is empty but we have assign_to_id, find the name from allUsers
      if (!assignToName && assignToId && allUsers.length > 0) {
        const assignee = allUsers.find(m => m.id === assignToId)
        if (assignee) {
          assignToName = assignee.name || assignee.username || ''
        }
      }
      
      // Also try employee_id and employee_name as fallback
      if (!assignToId && task.employee_id) {
        assignToId = task.employee_id
        if (!assignToName) {
          const assignee = allUsers.find(m => m.id === task.employee_id)
          if (assignee) {
            assignToName = assignee.name || assignee.username || ''
          } else if (task.employee_name) {
            assignToName = task.employee_name
          }
        }
      }
      
      setFormData({
        description: task.description || '',
        assign_to: assignToName,
        assign_to_id: assignToId,
        due_date: task.due_date ? formatDateForInput(task.due_date) : '',
        priority: task.priority ? String(task.priority).toLowerCase() : '',
        project_id: task.project_id ? String(task.project_id) : '',
        cc_user_ids: ccUserIds,
        status: task.status || 'pending'
      })
      setCCSelectedUsers(ccUsers)
      // Reset image removal flags when task changes
      setImagesToRemove([])
      // Handle multiple images - check for images array (new format) or single image (backward compatibility)
      if (task.images && Array.isArray(task.images) && task.images.length > 0) {
        // New format: multiple images array
        const imageUrls = task.images.map(img => {
          const imagePath = img.thumbnail_path || img.image_path
          if (!imagePath) return null
          // If it's already a full URL, use it; otherwise prepend the base URL
          return imagePath.startsWith('http') 
            ? imagePath 
            : `${window.location.origin}${imagePath}`
        }).filter(Boolean)
        
        setExistingImages(task.images) // Store full image objects with IDs
        setImagePreviews(imageUrls)
        setImageFiles([]) // Reset new files
      } else if (task.image) {
        // Data URL from form (backward compatibility)
        setExistingImages([])
        setImagePreviews([task.image])
        setImageFiles([])
      } else if (task.image_path || task.image_thumbnail_path) {
        // Single image path from API (backward compatibility)
        const imagePath = task.image_thumbnail_path || task.image_path
        const imageUrl = imagePath.startsWith('http') 
          ? imagePath 
          : `${window.location.origin}${imagePath}`
        setExistingImages([{ id: null, image_path: task.image_path, thumbnail_path: task.image_thumbnail_path }])
        setImagePreviews([imageUrl])
        setImageFiles([])
      } else {
        setExistingImages([])
        setImagePreviews([])
        setImageFiles([])
      }
    } else {
      // Create mode - reset form
      setFormData({
        description: '',
        assign_to: '',
        assign_to_id: null,
        due_date: '',
        priority: '',
        project_id: '',
        cc_user_ids: [],
        status: 'pending'
      })
      setCCSelectedUsers([])
      setImageFiles([])
      setImagePreviews([])
      setExistingImages([])
      setImagesToRemove([])
    }
  }, [task, allUsers])

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.assign-to-dropdown') && !e.target.closest('.cc-dropdown')) {
        setShowAssignToDropdown(false)
        setShowCCDropdown(false)
      }
    }
    
    if (showAssignToDropdown || showCCDropdown) {
      document.addEventListener('click', handleClickOutside)
      return () => document.removeEventListener('click', handleClickOutside)
    }
  }, [showAssignToDropdown, showCCDropdown])


  // Get filtered CC users based on search
  const filteredCCUsers = allUsers.filter(user => 
    user.name?.toLowerCase().includes(ccSearchQuery.toLowerCase()) ||
    user.username?.toLowerCase().includes(ccSearchQuery.toLowerCase()) ||
    user.first_name?.toLowerCase().includes(ccSearchQuery.toLowerCase())
  )

  const formatDateForInput = (dateString) => {
    if (!dateString) return ''
    const date = new Date(dateString)
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

 
  const handleSelectAssignee = (user) => {
    setFormData(prev => ({
      ...prev,
      assign_to: user.name || user.username,
      assign_to_id: user.id
    }))
    setShowAssignToDropdown(false)
    setAssignToSearchQuery('')
  }

  // Update assignToOptions when search query changes
  useEffect(() => {
    if (assignToSearchQuery.trim()) {
      const filtered = allUsers.filter(user => 
        user.name?.toLowerCase().includes(assignToSearchQuery.toLowerCase()) ||
        user.username?.toLowerCase().includes(assignToSearchQuery.toLowerCase()) ||
        user.first_name?.toLowerCase().includes(assignToSearchQuery.toLowerCase())
      )
      setAssignToOptions(filtered)
    } else {
      setAssignToOptions(allUsers)
    }
  }, [assignToSearchQuery, allUsers])

  const handleClearAssignee = () => {
    setFormData(prev => ({
      ...prev,
      assign_to: '',
      assign_to_id: null
    }))
    setAssignToSearchQuery('')
    setShowAssignToDropdown(false)
  }

  const handleCCChange = (userId) => {
    const user = allUsers.find(m => m.id === userId)
    if (!user) return

    const isSelected = ccSelectedUsers.some(u => u.id === userId)
    if (isSelected) {
      setCCSelectedUsers(prev => prev.filter(u => u.id !== userId))
      setFormData(prev => ({
        ...prev,
        cc_user_ids: prev.cc_user_ids.filter(id => id !== userId)
      }))
    } else {
      setCCSelectedUsers(prev => [...prev, user])
      setFormData(prev => ({
        ...prev,
        cc_user_ids: [...prev.cc_user_ids, userId]
      }))
    }
  }

  const handleImageChange = (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return

    // Limit to 10 images max
    const remainingSlots = 10 - (imageFiles.length + existingImages.length - imagesToRemove.length)
    const filesToAdd = files.slice(0, Math.max(0, remainingSlots))
    
    if (files.length > remainingSlots) {
      alert(`You can only add up to 10 images. Adding ${filesToAdd.length} image(s).`)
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
          setImagePreviews(prev => {
            // Add new previews after existing images
            return [...prev, ...newPreviews]
          })
        }
      }
      reader.readAsDataURL(file)
    })
    
    // Reset input so same file can be selected again
    e.target.value = ''
  }

  const handleRemoveNewImage = (fileIndex) => {
    // Remove from files array
    setImageFiles(prev => prev.filter((_, i) => i !== fileIndex))
    // Remove from previews array (new images come after existing ones)
    setImagePreviews(prev => {
      const previewIndex = existingImages.length + fileIndex
      return prev.filter((_, i) => i !== previewIndex)
    })
  }

  const handleRemoveExistingImage = (imageId, index) => {
    // Mark existing image for removal
    setImagesToRemove(prev => [...prev, imageId])
    // Remove from previews
    setImagePreviews(prev => prev.filter((_, i) => i !== index))
    setExistingImages(prev => prev.filter(img => img.id !== imageId))
  }

  const handleRemoveAllImages = () => {
    // Mark all existing images for removal
    const allImageIds = existingImages.map(img => img.id).filter(Boolean)
    setImagesToRemove(prev => [...prev, ...allImageIds])
    // Clear everything
    setImageFiles([])
    setImagePreviews([])
    setExistingImages([])
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    e.stopPropagation()
    
    // Prevent multiple submissions
    if (saving) {
      console.log('Already saving, ignoring duplicate submission')
      return
    }
    
    console.log('handleSubmit called, formData:', formData)
    console.log('assign_to_id:', formData.assign_to_id)
    console.log('assign_to:', formData.assign_to)
    
    if (!formData.description.trim()) {
      console.warn('Form submission blocked: description is empty')
      alert('Description is required')
      return // Description is required
    }

    if (!formData.assign_to_id) {
      console.warn('Form submission blocked: assign_to_id is missing', formData)
      alert('Please select an assignee')
      return // Assign to is required
    }

    // Prepare image data for submission
    const imageFilesData = imageFiles.map((file, index) => {
      const preview = imagePreviews[existingImages.length + index]
      return {
        data: preview, // Base64 data URL
        name: file.name || `image-${index + 1}.jpg`
      }
    })

    const taskData = {
      ...formData,
      project_id: formData.project_id ? parseInt(formData.project_id, 10) : null,
      priority: formData.priority ? String(formData.priority).toLowerCase().trim() : null, // Normalize priority to lowercase
      // Multiple images (new format)
      imageFiles: imageFilesData.length > 0 ? imageFilesData : undefined,
      imageIdsToRemove: imagesToRemove.length > 0 ? imagesToRemove : undefined,
      imagesRemoved: imagesToRemove.length === existingImages.length && imageFiles.length === 0 ? true : undefined,
      // Backward compatibility: single image (if only one image)
      image: imagePreviews.length === 1 ? imagePreviews[0] : undefined,
      imageFile: imageFiles.length === 1 ? {
        data: imagePreviews[existingImages.length] || imagePreviews[0],
        name: imageFiles[0]?.name || 'image.jpg'
      } : undefined,
      imageRemoved: imagesToRemove.length === existingImages.length && imageFiles.length === 0 && existingImages.length > 0 ? true : undefined,
      cc_user_ids: ccSelectedUsers.map(u => u.id).filter(Boolean),
      cc_users: ccSelectedUsers
    }

    console.log('Submitting task data:', taskData)
    setSaving(true)
    try {
      const result = await onSave(taskData)
      
      // If creating a new task and we have local steps, create them after task creation
      if (!task && localSteps.length > 0 && result?.id) {
        const authToken = token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
        try {
          // Create all steps via API
          for (const step of localSteps) {
            await fetch(`/api/tasks/${result.id}/steps`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ 
                description: step.description,
                token: authToken
              })
            })
          }
          console.log(`Created ${localSteps.length} steps for new task`)
        } catch (stepError) {
          console.error('Error creating steps:', stepError)
          // Don't fail the whole operation if steps fail
        }
      }
      
      // onSave handles closing the modal on success
      // Don't reset saving here - let the modal close handle it
    } catch (error) {
      console.error('Error calling onSave:', error)
      setSaving(false) // Reset on error so user can retry
      alert('Error saving task: ' + (error.message || 'Unknown error'))
    }
  }
  
  // Reset saving state when modal closes or task changes
  useEffect(() => {
    setSaving(false)
  }, [task])
  
  // Reset saving state when modal is closed
  const handleClose = () => {
    setSaving(false)
    onClose()
  }

  const handleDelete = () => {
    if (window.confirm('Are you sure you want to delete this task?')) {
      onDelete()
    }
  }

  return (
    <div 
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose()
        }
      }}
    >
      <div className="bg-white rounded-lg shadow-xl w-full max-w-7xl h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 className="text-xl font-semibold text-gray-900">
            {task ? 'Edit Task' : 'Create Task'}
          </h2>
          <button
            onClick={handleClose}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors text-gray-400 hover:text-gray-600"
            disabled={saving}
          >
            <X size={20} />
          </button>
        </div>

        {/* Two Column Layout */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Left Column - Form */}
          <div className="flex-1 p-6 overflow-y-auto border-r border-gray-200">
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Description */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Description <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Enter task description..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                  rows={4}
                  required
                  disabled={readOnly}
                  readOnly={readOnly}
                />
              </div>

              {/* Assign To - Searchable Dropdown */}
              <div className="relative assign-to-dropdown">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Assigned to <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <div className="relative">
                    <Search size={16} className="absolute left-2 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                    <input
                      type="text"
                      value={showAssignToDropdown ? assignToSearchQuery : (formData.assign_to || '')}
                      onChange={(e) => {
                        if (!readOnly) {
                          setAssignToSearchQuery(e.target.value)
                          if (!showAssignToDropdown) {
                            setShowAssignToDropdown(true)
                          }
                        }
                      }}
                      onFocus={(e) => {
                        if (!readOnly) {
                          e.stopPropagation()
                          setShowAssignToDropdown(true)
                          // Clear the input when opening to allow fresh search
                          setAssignToSearchQuery('')
                        }
                      }}
                      onClick={(e) => {
                        if (!readOnly) {
                          e.stopPropagation()
                          setShowAssignToDropdown(true)
                          // Clear the input when opening to allow fresh search
                          setAssignToSearchQuery('')
                        }
                      }}
                      placeholder={showAssignToDropdown ? "Search users..." : "Search or select user..."}
                      className={`w-full px-3 py-2 pl-8 pr-8 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white ${readOnly ? 'cursor-not-allowed bg-gray-100' : ''}`}
                      disabled={readOnly}
                    />
                    <ChevronDown size={16} className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                  </div>
                  {showAssignToDropdown && !readOnly && (
                    <div 
                      className="absolute z-20 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-64 overflow-hidden"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {/* Options List - No separate search box, just the list */}
                      <div className="overflow-y-auto max-h-64">
                        {loadingUsers ? (
                          <div className="p-4 text-center text-gray-500">Loading users...</div>
                        ) : assignToOptions.length > 0 ? (
                          assignToOptions.map(user => (
                            <button
                              key={user.id}
                              type="button"
                              onClick={() => handleSelectAssignee(user)}
                              className="w-full px-3 py-2 text-left hover:bg-gray-100 transition-colors"
                            >
                              {user.name || user.username}
                            </button>
                          ))
                        ) : (
                          <div className="p-4 text-center text-gray-500">No users found</div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Form Fields Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Due Date */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Due Date
                    {task && (currentUserRole === 3 || currentUserRole === 'employee') && (
                      <span className="text-xs font-normal text-gray-500 ml-2">(Manager only)</span>
                    )}
                  </label>
                  <div className="relative">
                    <input
                      type="date"
                      value={formData.due_date}
                      onChange={(e) => setFormData(prev => ({ ...prev, due_date: e.target.value }))}
                      placeholder="mm/dd/yyyy"
                      className={`w-full px-3 py-2 pr-8 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                        (readOnly || (task && (currentUserRole === 3 || currentUserRole === 'employee'))) 
                          ? 'cursor-not-allowed bg-gray-100' 
                          : ''
                      }`}
                      disabled={readOnly || (task && (currentUserRole === 3 || currentUserRole === 'employee'))}
                      readOnly={readOnly || (task && (currentUserRole === 3 || currentUserRole === 'employee'))}
                    />
                    <Calendar size={18} className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                  </div>
                </div>

                {/* Priority */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Priority
                    {task && (currentUserRole === 3 || currentUserRole === 'employee') && (
                      <span className="text-xs font-normal text-gray-500 ml-2">(Manager only)</span>
                    )}
                  </label>
                  <select
                    value={formData.priority}
                    onChange={(e) => setFormData(prev => ({ ...prev, priority: e.target.value }))}
                    className={`w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                      (readOnly || (task && (currentUserRole === 3 || currentUserRole === 'employee'))) 
                        ? 'cursor-not-allowed bg-gray-100' 
                        : ''
                    }`}
                    disabled={readOnly || (task && (currentUserRole === 3 || currentUserRole === 'employee'))}
                  >
                    <option value="">None</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>

                {/* Project */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Project
                  </label>
                  <select
                    value={formData.project_id}
                    onChange={(e) => setFormData(prev => ({ ...prev, project_id: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    disabled={readOnly}
                  >
                    <option value="">None</option>
                    {projects.map(project => (
                      <option key={project.id} value={String(project.id)}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Status Field - Only show when editing existing task */}
              {task && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Status
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => {
                      const newStatus = e.target.value
                      const isEmployee = currentUserRole === 3 || currentUserRole === 'employee'
                      
                      // If employee is submitting for completion, show completion modal
                      if (isEmployee && newStatus === 'pending_approval' && !readOnly) {
                        setShowCompletionModal(true)
                        // Reset status back to current status
                        setFormData(prev => ({ ...prev, status: task.status || 'pending' }))
                      } else {
                        setFormData(prev => ({ ...prev, status: newStatus }))
                      }
                    }}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    disabled={readOnly}
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    {currentUserRole === 3 || currentUserRole === 'employee' ? (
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
                </div>
              )}

              {/* CC Users - Searchable Dropdown with Checkboxes */}
              <div className="relative cc-dropdown">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  CC Users
                </label>
                <div className="relative">
                  <div className="relative">
                    <Search size={16} className="absolute left-2 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                    <input
                      type="text"
                      value={showCCDropdown ? ccSearchQuery : (ccSelectedUsers.length > 0 
                        ? `${ccSelectedUsers.length} user${ccSelectedUsers.length > 1 ? 's' : ''} selected`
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
                          // Clear the input when opening to allow fresh search
                          setCCSearchQuery('')
                        }
                      }}
                      onClick={(e) => {
                        if (!readOnly) {
                          e.stopPropagation()
                          setShowCCDropdown(true)
                          // Clear the input when opening to allow fresh search
                          setCCSearchQuery('')
                        }
                      }}
                      placeholder={showCCDropdown ? "Search users..." : "Search or select CC users..."}
                      className={`w-full px-3 py-2 pl-8 pr-8 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white ${readOnly ? 'cursor-not-allowed bg-gray-100' : ''}`}
                      disabled={readOnly}
                    />
                    <ChevronDown size={16} className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                  </div>
                  {showCCDropdown && !readOnly && (
                    <div 
                      className="absolute z-20 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-64 overflow-hidden"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {/* Options List with Checkboxes - No separate search box, just the list */}
                      <div className="overflow-y-auto max-h-64">
                        {loadingUsers ? (
                          <div className="p-4 text-center text-gray-500">Loading users...</div>
                        ) : filteredCCUsers.length > 0 ? (
                          filteredCCUsers.map(user => {
                            const isSelected = ccSelectedUsers.some(u => u.id === user.id)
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
              </div>
            </form>
          </div>

          {/* Right Column - Images and Steps Tabs */}
          <div className="flex-1 p-6 bg-gray-50 overflow-hidden flex flex-col">
            {/* Tab Header */}
            <div className="flex gap-2 mb-6 flex-shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowImagesTab(true)
                  setShowStepsTab(false)
                }}
                className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors ${
                  showImagesTab 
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
                type="button"
                onClick={() => {
                  setShowStepsTab(true)
                  setShowImagesTab(false)
                }}
                className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors ${
                  showStepsTab 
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
            <div className="flex-1 min-h-0 overflow-hidden">
              {showStepsTab ? (
                <div className="h-full overflow-y-auto">
                  {(task?.id || createdTaskId) ? (
                    <StepsManager 
                      entityId={task?.id || createdTaskId} 
                      entityType="task" 
                      token={token || sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')}
                      showToast={() => {}}
                      onProgressUpdate={() => {}}
                    />
                  ) : (
                    <div className="h-full flex flex-col bg-white rounded-lg border-2 border-dashed border-gray-300 p-6">
                      {/* Local Steps Manager for Creating Tasks */}
                      <div className="flex-1 flex flex-col min-h-0">
                        {/* Add Step Input */}
                        <div className="flex gap-2 mb-4 flex-shrink-0">
                          <input
                            type="text"
                            value={newStepText}
                            onChange={(e) => setNewStepText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault()
                                if (newStepText.trim()) {
                                  const newStep = {
                                    id: Date.now() + Math.random(),
                                    description: newStepText.trim(),
                                    is_completed: false
                                  }
                                  setLocalSteps(prev => [...prev, newStep])
                                  setNewStepText('')
                                }
                              }
                            }}
                            placeholder="Add a new step..."
                            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (newStepText.trim()) {
                                const newStep = {
                                  id: Date.now() + Math.random(),
                                  description: newStepText.trim(),
                                  is_completed: false
                                }
                                setLocalSteps(prev => [...prev, newStep])
                                setNewStepText('')
                              }
                            }}
                            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2"
                          >
                            <CheckSquare size={16} />
                            Add
                          </button>
                        </div>

                        {/* Steps List */}
                        <div className="flex-1 overflow-y-auto">
                          {localSteps.length === 0 ? (
                            <div className="h-full flex flex-col items-center justify-center">
                              <CheckSquare size={48} className="text-gray-300 mb-4" />
                              <p className="text-gray-500 mb-2 text-center">No steps yet. Add one to get started!</p>
                              <p className="text-xs text-gray-400 text-center">Steps will be created when you save the task</p>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {localSteps.map((step, index) => (
                                <div
                                  key={step.id}
                                  className="flex items-start gap-3 p-3 rounded-lg border border-gray-200 bg-white hover:shadow-sm transition-all"
                                >
                                  <div className="flex-shrink-0 w-6 h-6 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center text-xs font-semibold mt-0.5">
                                    {index + 1}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLocalSteps(prev => prev.map(s => 
                                        s.id === step.id ? { ...s, is_completed: !s.is_completed } : s
                                      ))
                                    }}
                                    className="mt-0.5 text-gray-400 hover:text-blue-600 transition-colors flex-shrink-0"
                                  >
                                    {step.is_completed ? (
                                      <CheckSquare size={20} className="text-green-600" />
                                    ) : (
                                      <CheckSquare size={20} className="text-gray-400" />
                                    )}
                                  </button>
                                  <div className="flex-1 min-w-0">
                                    <p className={`text-sm text-gray-900 ${step.is_completed ? 'line-through text-gray-500' : ''}`}>
                                      {step.description}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLocalSteps(prev => prev.filter(s => s.id !== step.id))
                                    }}
                                    className="p-1 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors flex-shrink-0"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Progress Stats */}
                        {localSteps.length > 0 && (
                          <div className="mt-4 pt-4 border-t border-gray-200 flex-shrink-0">
                            <div className="flex items-center justify-between text-sm mb-2">
                              <span className="text-gray-600">
                                {localSteps.filter(s => s.is_completed).length} of {localSteps.length} completed
                              </span>
                              <span className="text-gray-600 font-medium">
                                {Math.round((localSteps.filter(s => s.is_completed).length / localSteps.length) * 100)}%
                              </span>
                            </div>
                            <div className="w-full bg-gray-200 h-2 rounded-full overflow-hidden">
                              <div
                                className="bg-blue-600 h-2 transition-all"
                                style={{ width: `${Math.round((localSteps.filter(s => s.is_completed).length / localSteps.length) * 100)}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-full flex flex-col">
                  <div className="flex-1 bg-white rounded-lg border-2 border-dashed border-gray-300 p-4 overflow-y-auto">
                    {imagePreviews.length > 0 ? (
                      <div className="space-y-4">
                        {/* Images Grid */}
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
                                    onClick={() => setShowImageLightbox(index)}
                          />
                        </div>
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
                        </div>
                            )
                          })}
                        </div>
                        
                        {/* Add More Images Button */}
                        {(imageFiles.length + existingImages.length - imagesToRemove.length) < 10 && (
                          <label className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg cursor-pointer hover:bg-blue-700 transition-colors w-full">
                            <ImageIcon size={18} />
                            <span>Add More Images ({imageFiles.length + existingImages.length - imagesToRemove.length}/10)</span>
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              onChange={handleImageChange}
                              className="hidden"
                            />
                          </label>
                        )}
                        
                        {/* Remove All Button */}
                        {imagePreviews.length > 0 && (
                          <button
                            type="button"
                            onClick={handleRemoveAllImages}
                            className="w-full px-4 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          >
                            Remove All Images
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center">
                        <ImageIcon size={48} className="text-gray-300 mb-4" />
                        <p className="text-gray-500 mb-4">No images uploaded</p>
                        <label className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg cursor-pointer hover:bg-blue-700 transition-colors">
                          <ImageIcon size={18} />
                          <span>Add Images</span>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={handleImageChange}
                            className="hidden"
                          />
                        </label>
                        <p className="text-xs text-gray-400 mt-2">You can add up to 10 images</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-200 bg-gray-50">
          <div className="flex items-center gap-2">
            {task && (
              <button
                type="button"
                onClick={handleDelete}
                className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                title="Delete task"
              >
                <Trash2 size={18} />
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={saving}
              className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {readOnly ? 'Close' : 'Cancel'}
            </button>
            {!readOnly && task && onDelete && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Delete
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                onClick={(e) => {
                  console.log('Update button clicked')
                  console.log('Current formData:', formData)
                  console.log('assign_to_id:', formData.assign_to_id)
                  console.log('Button disabled?', !formData.description.trim() || !formData.assign_to_id || saving)
                  handleSubmit(e)
                }}
                disabled={!formData.description.trim() || !formData.assign_to_id || saving}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {saving ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    {task ? 'Updating...' : 'Creating...'}
                  </>
                ) : (
                  task ? 'Update' : 'Create'
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Task Completion Modal */}
      {showCompletionModal && task && (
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

      {/* Image Lightbox Modal - Multiple Images Support */}
      {showImageLightbox !== null && imagePreviews[showImageLightbox] && (
        <div
          className="fixed inset-0 bg-black bg-opacity-95 flex items-center justify-center z-[100] p-2"
          onClick={() => setShowImageLightbox(null)}
        >
          <div className="relative w-full h-full flex items-center justify-center">
            <button
              className="absolute top-4 right-4 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg"
              onClick={() => setShowImageLightbox(null)}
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
                    setShowImageLightbox(showImageLightbox > 0 ? showImageLightbox - 1 : imagePreviews.length - 1)
                  }}
                >
                  ←
                </button>
                <button
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  onClick={(e) => {
                    e.stopPropagation()
                    setShowImageLightbox(showImageLightbox < imagePreviews.length - 1 ? showImageLightbox + 1 : 0)
                  }}
                >
                  →
                </button>
              </>
            )}
            
            {/* Image Counter */}
            {imagePreviews.length > 1 && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 px-6 py-3 bg-black bg-opacity-70 text-white rounded-lg z-10 text-lg font-semibold">
                {showImageLightbox + 1} / {imagePreviews.length}
              </div>
            )}
            
            <img
              src={(() => {
                // Get full-size image URL for lightbox
                const index = showImageLightbox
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
              alt={`Task image ${showImageLightbox + 1}`}
              className="max-w-[95vw] max-h-[95vh] w-auto h-auto object-contain rounded-lg mx-auto"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  )
}


