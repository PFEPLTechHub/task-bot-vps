import React, { useState, useEffect, useRef } from 'react'
import { User, X } from 'lucide-react'

export function TeamMemberAvatar({ employee, onClick }) {
  const [isOpen, setIsOpen] = useState(false)
  const [imageError, setImageError] = useState(false)
  const modalRef = useRef(null)
  const buttonRef = useRef(null)

  // Close on escape or outside click
  useEffect(() => {
    if (!isOpen) return

    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false)
      }
    }

    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('keydown', handleEscape)
    }
  }, [isOpen])

  const getInitials = (name) => {
    const parts = name.trim().split(' ')
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    }
    return parts[0].substring(0, 2).toUpperCase()
  }

  const handleClick = () => {
    setIsOpen(true)
    if (onClick) onClick(employee)
  }

  // Don't show avatar for "No Person"
  if (employee.name === 'No Person' || employee.name === 'No') {
    return null
  }

  return (
    <>
      {/* Avatar Button */}
      <button
        ref={buttonRef}
        onClick={handleClick}
        className="flex-shrink-0 hover:opacity-80 transition-all hover:scale-105 active:scale-95"
        title={`View ${employee.name}'s profile`}
      >
        {employee.profile_image && !imageError ? (
          <img
            src={employee.profile_image}
            alt={employee.name}
            className="h-8 w-8 rounded-full object-cover border-2 border-white shadow-sm hover:shadow-md transition-shadow"
            onError={(e) => {
              console.error('Failed to load profile image for', employee.name, ':', employee.profile_image)
              setImageError(true)
            }}
          />
        ) : (
          <div className="h-8 w-8 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center border-2 border-white shadow-sm hover:shadow-md transition-shadow">
            <span className="text-white text-xs font-semibold">
              {getInitials(employee.name)}
            </span>
          </div>
        )}
      </button>

      {/* WhatsApp-style Image Viewer */}
      {isOpen && employee.profile_image && !imageError && (
        <>
          {/* Black backdrop - click to close */}
          <div 
            className="fixed inset-0 bg-black/95 z-50 flex items-center justify-center p-4"
            style={{ animation: 'fadeIn 0.2s ease-out' }}
            onClick={() => setIsOpen(false)}
          >
            {/* Close button */}
            <button
              onClick={() => setIsOpen(false)}
              className="absolute top-4 right-4 text-white/80 hover:text-white hover:bg-white/10 rounded-full p-2 transition-all z-10"
              title="Close"
            >
              <X size={24} />
            </button>

            {/* User name overlay */}
            <div className="absolute top-4 left-4 text-white z-10">
              <p className="text-lg font-semibold drop-shadow-lg">{employee.name}</p>
            </div>

            {/* Enlarged image */}
            <img
              ref={modalRef}
              src={employee.profile_image}
              alt={employee.name}
              className="max-w-full max-h-full object-contain rounded-lg shadow-2xl"
              style={{ animation: 'zoomIn 0.2s ease-out' }}
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </>
      )}

      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }

        @keyframes zoomIn {
          from {
            opacity: 0;
            transform: scale(0.8);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }
      `}</style>
    </>
  )
}

