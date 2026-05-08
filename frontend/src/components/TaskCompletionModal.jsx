import React, { useState, useRef, useEffect } from 'react'
import { X, Image as ImageIcon, Trash2, Send, AlertCircle, CheckCircle } from 'lucide-react'

// Utility function to clean task descriptions by removing internal tags
const cleanTaskDescription = (description) => {
  if (!description || typeof description !== 'string') return description || ''
  // Remove [TaskManager:ID Stage:ID Task] tag from end of description
  return description.replace(/\s*\[TaskManager:\d+\s+Stage:\d+\s+Task\]\s*$/g, '').trim() || description
}

export function TaskCompletionModal({ 
  task, 
  onClose, 
  onSubmit, 
  token, 
  showToast,
  currentUserRole 
}) {
  const [formData, setFormData] = useState({
    completion_reply: '',
    completion_images: [] // Array of File objects
  })
  const [imagePreviews, setImagePreviews] = useState([]) // Array of preview URLs
  const [showImageModal, setShowImageModal] = useState(null) // Index of image to show in lightbox
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errors, setErrors] = useState({})
  const fileInputRef = useRef(null)
  const modalRef = useRef(null)
  const mouseDownTargetRef = useRef(null)
  
  // Check if current user is manager/admin
  const isManagerOrAdmin = currentUserRole === 0 || currentUserRole === 1 || currentUserRole === 'admin' || currentUserRole === 'manager'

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
        onClose()
      }
    }

    document.addEventListener('keydown', handleEscapeKey)
    return () => {
      document.removeEventListener('keydown', handleEscapeKey)
    }
  }, [onClose])

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({
      ...prev,
      [name]: value
    }))
    
    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: null
      }))
    }
  }

  const handleImageChange = (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return

    // Limit to 10 images max
    const remainingSlots = 10 - formData.completion_images.length
    const filesToAdd = files.slice(0, Math.max(0, remainingSlots))
    
    if (files.length > remainingSlots) {
      showToast?.('warning', 'Image Limit', `You can only add up to 10 images. Adding ${filesToAdd.length} image(s).`)
    }

    // Validate all files
    const validFiles = []
    const invalidFiles = []
    
    filesToAdd.forEach(file => {
      // Validate file size (max 10MB)
      if (file.size > 10 * 1024 * 1024) {
        invalidFiles.push(`${file.name}: Image size must be less than 10MB`)
        return
      }

      // Validate file type
      if (!file.type.startsWith('image/')) {
        invalidFiles.push(`${file.name}: Please select a valid image file`)
        return
      }

      validFiles.push(file)
    })

    if (invalidFiles.length > 0) {
      setErrors(prev => ({
        ...prev,
        completion_image: invalidFiles.join(', ')
      }))
    }

    if (validFiles.length > 0) {
      const newPreviews = validFiles.map(file => URL.createObjectURL(file))
      setFormData(prev => ({
        ...prev,
        completion_images: [...prev.completion_images, ...validFiles]
      }))
      setImagePreviews(prev => [...prev, ...newPreviews])
      
      // Clear image error if we have valid files
      if (errors.completion_image && validFiles.length > 0) {
        setErrors(prev => ({
          ...prev,
          completion_image: null
        }))
      }
    }

    // Reset input so same file can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const removeImage = (index) => {
    // Revoke object URL to prevent memory leak
    if (imagePreviews[index]) {
      URL.revokeObjectURL(imagePreviews[index])
    }
    
    setFormData(prev => ({
      ...prev,
      completion_images: prev.completion_images.filter((_, i) => i !== index)
    }))
    setImagePreviews(prev => prev.filter((_, i) => i !== index))
  }

  const removeAllImages = () => {
    // Revoke all object URLs
    imagePreviews.forEach(url => URL.revokeObjectURL(url))
    setFormData(prev => ({
      ...prev,
      completion_images: []
    }))
    setImagePreviews([])
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const validateForm = () => {
    // No validation needed for reply length; keep for future extensibility
    setErrors({})
    return true
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    e.stopPropagation()
    
    // Prevent submission if image lightbox is open
    if (showImageModal !== null) {
      return
    }
    
    if (!validateForm()) {
      showToast('error', 'Validation Error', 'Please fix the errors below')
      return
    }

    setIsSubmitting(true)
    
    try {
      // Prepare data for submission (using base64 like existing code)
      const submitData = {
        completion_reply: formData.completion_reply
          ? formData.completion_reply.trim()
          : ''
      }

      // Handle multiple images upload if provided
      if (formData.completion_images && formData.completion_images.length > 0) {
        // Process all images to base64
        const imagePromises = formData.completion_images.map(file => {
          return new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve({
              data: reader.result, // Base64 data URL
              name: file.name
            })
            reader.onerror = reject
            reader.readAsDataURL(file)
          })
        })
        
        const imagesData = await Promise.all(imagePromises)
        
        // Multiple images (new format)
        submitData.completion_images = imagesData
        
        // Backward compatibility: single image (if only one)
        if (imagesData.length === 1) {
          submitData.completion_image_data = imagesData[0].data
          submitData.completion_image_name = imagesData[0].name
        }
      }

      const response = await fetch(`/api/tasks/${task.id}/submit-completion?token=${token}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(submitData)
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to submit completion')
      }

      const result = await response.json()
      
      // Show different message based on whether it was auto-approved
      if (result.auto_approved) {
        showToast('success', 'Task Completed', 'Task has been completed successfully (auto-approved)')
      } else {
        showToast('success', 'Submission Successful', 'Task completion submitted for manager approval')
      }
      
      onSubmit(result.task)
      onClose()
    } catch (error) {
      console.error('Error submitting completion:', error)
      showToast('error', 'Submission Failed', error.message || 'Failed to submit task completion')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!task) return null

  return (
    <div 
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      onMouseDown={handleBackdropMouseDown}
      onClick={handleBackdropClick}
    >
      <div 
        ref={modalRef}
        className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center">
              <Send size={20} className="text-blue-600" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-gray-900">Submit for Completion</h2>
              <p className="text-sm text-gray-500">Provide details about your task completion</p>
            </div>
          </div>
          <button
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            onClick={onClose}
            disabled={isSubmitting}
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto max-h-[calc(90vh-140px)]">
          <form 
            onSubmit={handleSubmit} 
            className="space-y-6"
            onKeyDown={(e) => {
              // Prevent form submission on Enter key when lightbox is open
              if (e.key === 'Enter' && showImageModal !== null) {
                e.preventDefault()
                e.stopPropagation()
              }
            }}
          >
            {/* Task Info */}
            <div className="bg-gray-50 rounded-lg p-4">
              <h3 className="font-medium text-gray-900 mb-2">Task Details</h3>
              <p className="text-sm text-gray-700 line-clamp-3 whitespace-pre-wrap break-words">{cleanTaskDescription(task.description)}</p>
              <div className="mt-2 flex items-center gap-4 text-xs text-gray-500">
                <span>Due: {task.due_date ? new Date(task.due_date).toLocaleDateString() : 'No due date'}</span>
                <span>Priority: {task.priority || 'None'}</span>
              </div>
            </div>

            {/* Completion Reply */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Completion Reply
              </label>
              <textarea
                name="completion_reply"
                value={formData.completion_reply}
                onChange={handleChange}
                rows={4}
                className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none ${
                  errors.completion_reply ? 'border-red-300' : 'border-gray-300'
                }`}
                placeholder="Describe what you accomplished, any challenges faced, or additional details about the task completion..."
                disabled={isSubmitting}
              />
              {errors.completion_reply && (
                <p className="mt-1 text-sm text-red-600 flex items-center gap-1">
                  <AlertCircle size={14} />
                  {errors.completion_reply}
                </p>
              )}
              <p className="mt-1 text-xs text-gray-500">
                {isManagerOrAdmin 
                  ? 'This will be saved with the task completion record.' 
                  : 'This will be visible to your manager.'}
              </p>
            </div>

            {/* Image Upload - Multiple Images Support */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Completion Images (Optional) {imagePreviews.length > 0 && `(${imagePreviews.length}/10)`}
              </label>
              
              {/* Images Preview Area */}
              <div className="border-2 border-dashed border-gray-300 rounded-lg p-4 mb-4">
                {imagePreviews.length > 0 ? (
                  <div className="space-y-4">
                    {/* Images Grid */}
                    <div className="grid grid-cols-2 gap-3">
                      {imagePreviews.map((preview, index) => (
                        <div key={index} className="relative group">
                          <div className="aspect-square bg-gray-100 rounded-lg overflow-hidden">
                            <img
                              src={preview}
                              alt={`Completion image ${index + 1}`}
                              className="w-full h-full object-cover cursor-pointer hover:opacity-90 transition-opacity"
                              onClick={() => setShowImageModal(index)}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => removeImage(index)}
                            className="absolute top-1 right-1 p-1 bg-red-600 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-700"
                            title="Remove image"
                            disabled={isSubmitting}
                          >
                            <X size={14} />
                          </button>
                          <span className="absolute bottom-1 left-1 px-2 py-0.5 bg-blue-600 text-white text-xs rounded">
                            {formData.completion_images[index]?.name || `Image ${index + 1}`}
                          </span>
                        </div>
                      ))}
                    </div>
                    
                    {/* Add More Button */}
                    {imagePreviews.length < 10 && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        disabled={isSubmitting}
                      >
                        <ImageIcon size={18} />
                        Add More Images
                      </button>
                    )}
                    
                    {/* Remove All Button */}
                    <button
                      type="button"
                      onClick={removeAllImages}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      disabled={isSubmitting}
                    >
                      <Trash2 size={18} />
                      Remove All Images
                    </button>
                  </div>
                ) : (
                  <div className="text-center">
                    <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                      <ImageIcon size={32} className="text-gray-400" />
                    </div>
                    <p className="text-gray-500 text-sm mb-2">No images selected</p>
                    <p className="text-gray-400 text-xs mb-4">Click to add completion screenshot(s) or photo(s)</p>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      disabled={isSubmitting}
                    >
                      <ImageIcon size={18} />
                      Add Images
                    </button>
                  </div>
                )}
              </div>
              
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleImageChange}
                disabled={isSubmitting}
              />

              {errors.completion_image && (
                <p className="mt-1 text-sm text-red-600 flex items-center gap-1">
                  <AlertCircle size={14} />
                  {errors.completion_image}
                </p>
              )}
              
              <p className="mt-1 text-xs text-gray-500">
                Supported formats: JPG, PNG, GIF, WebP. Max size: 10MB per image. You can add up to 10 images.
              </p>
            </div>
            
            {/* Submission Info */}
            <div className={`border rounded-lg p-4 ${isManagerOrAdmin ? 'bg-green-50 border-green-200' : 'bg-blue-50 border-blue-200'}`}>
              <div className="flex items-start gap-3">
                <CheckCircle size={20} className={`mt-0.5 flex-shrink-0 ${isManagerOrAdmin ? 'text-green-600' : 'text-blue-600'}`} />
                <div>
                  <h4 className={`font-medium mb-1 ${isManagerOrAdmin ? 'text-green-900' : 'text-blue-900'}`}>What happens next?</h4>
                  {isManagerOrAdmin ? (
                    <ul className="text-sm text-green-800 space-y-1">
                      <li>• Your task will be marked as <strong>completed immediately</strong></li>
                      <li>• No manager approval is required</li>
                      <li>• Your reply and image will be saved with the task</li>
                      <li>• The task assigner will be notified (if different from you)</li>
                    </ul>
                  ) : (
                    <ul className="text-sm text-blue-800 space-y-1">
                      <li>• Your completion will be submitted for manager approval</li>
                      <li>• Your manager will review your reply and any attached image</li>
                      <li>• You'll be notified once the task is approved or if changes are needed</li>
                      <li>• The task will remain in "Pending Approval" status until approved</li>
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </form>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-200 bg-gray-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || !formData.completion_reply.trim()}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Submitting...
              </>
            ) : (
              <>
                <Send size={16} />
                {isManagerOrAdmin ? 'Complete Task' : 'Submit for Approval'}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Image Lightbox Modal - Outside form to prevent accidental submission */}
      {showImageModal !== null && imagePreviews[showImageModal] && (
        <div
          className="fixed inset-0 bg-black bg-opacity-95 flex items-center justify-center z-[100] p-2"
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setShowImageModal(null)
          }}
          onMouseDown={(e) => {
            e.preventDefault()
            e.stopPropagation()
          }}
        >
          <div 
            className="relative w-full h-full flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="absolute top-4 right-4 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setShowImageModal(null)
              }}
            >
              <X size={28} />
            </button>
            
            {/* Navigation Arrows */}
            {imagePreviews.length > 1 && (
              <>
                <button
                  type="button"
                  className="absolute left-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setShowImageModal(showImageModal > 0 ? showImageModal - 1 : imagePreviews.length - 1)
                  }}
                >
                  ←
                </button>
                <button
                  type="button"
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-white rounded-full hover:bg-gray-100 transition-colors z-10 shadow-lg text-2xl font-bold"
                  onClick={(e) => {
                    e.preventDefault()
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
              src={imagePreviews[showImageModal]}
              alt={`Completion image ${showImageModal + 1} full size`}
              className="max-w-[95vw] max-h-[95vh] w-auto h-auto object-contain rounded-lg mx-auto"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
              }}
              onMouseDown={(e) => {
                e.preventDefault()
                e.stopPropagation()
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
